/**
 * jupiterLendExecutionHandler — SERVER-ONLY. `POST /api/jupiter-lend-execute`.
 *
 * Returns an UNSIGNED Jupiter Lend USDC deposit or withdraw transaction and the terms it was checked against.
 * It never signs, never submits, never sees a private key, never takes a URL from the caller, and calls no
 * provider: the one instruction is written from pinned accounts (jupiterLendClient).
 *
 * THE CALLER DOES NOT CHOOSE THE DESTINATION — an action, an amount and a wallet, nothing else.
 *
 * EXISTING POSITIONS ONLY. Jupiter Lend did not pass vetting, so the app never suggests it; users may only act
 * on a position they already hold (Ashot, 2026-12-01). A deposit for a wallet that holds no jlUSDC is refused
 * with `no_position`, here on the server, whatever a client shows. A withdrawal needs a position by nature.
 *
 * KILL SWITCH. `JUPITER_LEND_EXECUTION_ENABLED` must be explicitly "true"; anything else answers 503. Its own
 * switch: it can be turned off without touching Kamino, swaps or staking. Default OFF.
 */
import { VersionedTransaction } from "@solana/web3.js";
import { LEND_WITHDRAW_ALL, decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { rawToDecimalString } from "../../suggestions/lendExecution/lendExecutionContracts";
import { JUPITER_LEND_USDC_ACCOUNTS, JUPITER_LEND_VERIFICATION_VERSION, jupiterLendWalletAccounts } from "../../suggestions/lendExecution/jupiterLendVerification";
import type { JupiterLendExecutionPlan } from "../../suggestions/lendExecution/jupiterLendContracts";
import { buildJupiterLendTransaction, type JupiterLendBuildRpc } from "./jupiterLendClient";
import { JUPITER_LEND_PLAN_VERIFICATION_VERSION, simulateAndVerifyJupiterLend, type JupiterLendBalances, type JupiterLendSimulationRpc } from "./jupiterLendPlanVerification";
import type { EnvReader } from "../swapQuote/providerConfig";

export const JUPITER_LEND_EXECUTION_ENABLED_KEY = "JUPITER_LEND_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves INSIDE this window. Same as the other lanes. */
export const JUPITER_LEND_PLAN_TTL_MS = 25_000;
/** 1 USDC. Below this the network fee is a meaningful share of the amount. */
export const JUPITER_LEND_MIN_AMOUNT_RAW = 1_000_000n;
/** 10,000,000 USDC — a sanity ceiling on input, not a product limit. */
export const JUPITER_LEND_MAX_AMOUNT_RAW = 10_000_000_000_000n;

export interface JupiterLendExecuteHttpRequest {
  method?: string;
  body?: unknown;
}

export type JupiterLendExecuteError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_amount" | "invalid_wallet"
  | "insufficient_balance" | "insufficient_sol" | "no_position" | "unavailable";

export type JupiterLendExecuteHttpResponse =
  | { status: 200; body: JupiterLendExecutionPlan }
  | {
      status: 400 | 405 | 422 | 503;
      /** `availableRaw` only with the two shortfalls a user can fix: USDC (raw) or SOL (lamports) the wallet held. */
      body: { error: JupiterLendExecuteError; availableRaw?: string };
    };

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isKind = (v: unknown): v is LendActionKind => v === "deposit" || v === "withdraw";

function validate(req: JupiterLendExecuteHttpRequest): JupiterLendExecuteError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  // Where the money goes is not the caller's to say.
  if ("market" in b || "reserve" in b || "mint" in b || "assetMint" in b || "asset" in b || "vault" in b || "pool" in b) return "destination_not_selectable";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (!isKind(b.kind)) return "invalid_kind";
  if (b.amountRaw === LEND_WITHDRAW_ALL) {
    if (b.kind !== "withdraw") return "invalid_amount";
  } else {
    if (typeof b.amountRaw !== "string" || !/^[1-9][0-9]{0,19}$/.test(b.amountRaw)) return "invalid_amount";
    const amount = BigInt(b.amountRaw);
    if (amount < JUPITER_LEND_MIN_AMOUNT_RAW || amount > JUPITER_LEND_MAX_AMOUNT_RAW) return "invalid_amount";
  }
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

export function isJupiterLendExecutionEnabled(env: EnvReader): boolean {
  return env(JUPITER_LEND_EXECUTION_ENABLED_KEY) === "true";
}

export function createJupiterLendExecuteHandler(deps: {
  env: EnvReader;
  /** Build + simulate against the chain. Absent → no plan is offered (503). */
  rpc?: (JupiterLendBuildRpc & JupiterLendSimulationRpc) | null;
  now?: () => number;
  planId?: () => string;
  /** SOL's USD price for the dollar figures under the SOL costs. Display-only; it never blocks a plan. */
  solUsdPrice?: () => Promise<number | null>;
}) {
  return async function handleJupiterLendExecuteRequest(req: JupiterLendExecuteHttpRequest): Promise<JupiterLendExecuteHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isJupiterLendExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };

    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.rpc == null) return { status: 503, body: { error: "unavailable" } };

    const b = req.body as { actionId: string; kind: LendActionKind; amountRaw: string; walletPublicKey: string };
    const now = deps.now ?? Date.now;
    const withdrawAll = b.amountRaw === LEND_WITHDRAW_ALL;
    const own = jupiterLendWalletAccounts(b.walletPublicKey);
    if (own == null) return { status: 400, body: { error: "invalid_wallet" } };

    // What the wallet holds, read BEFORE anything is built: it decides who may act at all.
    let before: JupiterLendBalances | null;
    try {
      before = await deps.rpc.getBalances({ walletPublicKey: b.walletPublicKey, usdcAccount: own.usdcAccount, shareAccount: own.shareAccount });
    } catch {
      before = null;
    }
    if (before == null) return { status: 503, body: { error: "unavailable" } };
    // Existing positions only — for a deposit as much as for a withdrawal.
    if (before.shareRaw <= 0n) return { status: 422, body: { error: "no_position" } };
    if (b.kind === "deposit" && before.usdcRaw < BigInt(b.amountRaw)) {
      return { status: 422, body: { error: "insufficient_balance", availableRaw: before.usdcRaw.toString() } };
    }

    const built = await buildJupiterLendTransaction({ kind: b.kind, walletPublicKey: b.walletPublicKey, amountRaw: b.amountRaw }, { rpc: deps.rpc, now });
    // The reason is for operators' logs, not for the caller.
    if (built.kind === "unavailable") return { status: 503, body: { error: "unavailable" } };

    // VERIFY BEFORE OFFERING: the simulation must show the stated effect and a bounded SOL cost.
    let transaction: VersionedTransaction;
    try {
      transaction = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(built.unsignedTransaction, "base64")));
    } catch {
      return { status: 503, body: { error: "unavailable" } };
    }
    const value = await simulateAndVerifyJupiterLend(
      { kind: b.kind, transaction, walletPublicKey: b.walletPublicKey, usdcAccount: own.usdcAccount, shareAccount: own.shareAccount, amountRaw: withdrawAll ? 0n : BigInt(b.amountRaw), all: withdrawAll, before },
      deps.rpc,
    );
    if (!value.ok) {
      if (value.reason === "insufficient_sol") {
        return { status: 422, body: value.detail != null && /^[0-9]{1,20}$/.test(value.detail) ? { error: value.reason, availableRaw: value.detail } : { error: value.reason } };
      }
      return { status: 503, body: { error: "unavailable" } };
    }

    // Split the SOL cost into the fee (read from the transaction itself) and the rent that is left.
    const decoded = decodeKaminoLendTransaction(built.unsignedTransaction);
    const networkFee = decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null;
    if (networkFee == null || value.solCostLamports - networkFee < 0n) return { status: 503, body: { error: "unavailable" } };

    // The stated amount. For a withdrawal of everything it is what the simulation saw arrive.
    const amountRaw = withdrawAll ? value.usdcDeltaRaw.toString() : b.amountRaw;
    const amountTokens = rawToDecimalString(amountRaw, 6);
    if (amountTokens == null) return { status: 503, body: { error: "unavailable" } };

    let solPriceUsd: number | null = null;
    try {
      const price = deps.solUsdPrice ? await deps.solUsdPrice() : null;
      if (typeof price === "number" && Number.isFinite(price) && price > 0) solPriceUsd = price;
    } catch {
      solPriceUsd = null;
    }

    const plan: JupiterLendExecutionPlan = {
      planId: (deps.planId ?? (() => `jlend_${now()}`))(),
      actionId: b.actionId,
      unsignedTransaction: built.unsignedTransaction,
      terms: {
        kind: b.kind,
        providerId: "jupiter_lend",
        venueName: "Jupiter Lend",
        assetSymbol: "USDC",
        assetMint: JUPITER_LEND_USDC_ACCOUNTS.mint,
        assetDecimals: 6,
        amountRaw,
        amountTokens,
        withdrawAll,
        // No account is opened with Jupiter itself. A token account opened for the wallet is in accountRentLamports.
        firstTimeSetup: false,
        solCostLamports: value.solCostLamports.toString(),
        networkFeeLamports: networkFee.toString(),
        accountRentLamports: (value.solCostLamports - networkFee).toString(),
        solPriceUsd,
        shareSymbol: "jlUSDC",
        shareMint: JUPITER_LEND_USDC_ACCOUNTS.fTokenMint,
        shareDecimals: 6,
        shareDeltaRaw: value.shareDeltaRaw.toString(),
      },
      verification: {
        simulatedAssetDeltaRaw: value.usdcDeltaRaw.toString(),
        simulatedSolCostLamports: value.solCostLamports.toString(),
        checkedAt: new Date(now()).toISOString(),
        methodologyVersion: `${JUPITER_LEND_VERIFICATION_VERSION}+${JUPITER_LEND_PLAN_VERIFICATION_VERSION}`,
      },
      lastValidBlockHeight: built.lastValidBlockHeight,
      builtAt: built.builtAt,
      expiresAt: new Date(now() + JUPITER_LEND_PLAN_TTL_MS).toISOString(),
    };
    return { status: 200, body: plan };
  };
}
