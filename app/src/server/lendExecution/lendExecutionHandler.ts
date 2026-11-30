/**
 * lendExecutionHandler — SERVER-ONLY. `POST /api/lend-execute`.
 *
 * Returns an UNSIGNED Kamino deposit or withdraw transaction and the terms it was checked against.
 * It never signs, never submits, never sees a private key, and never takes a URL from the caller.
 *
 * THE CALLER DOES NOT CHOOSE THE DESTINATION. The body names an action, an amount and a wallet.
 * A body that names a market, a reserve or a token is refused — there is one approved destination
 * and it lives in POSITION_IDENTITY.
 *
 * KILL SWITCH. `LEND_EXECUTION_ENABLED` must be explicitly "true"; anything else answers 503. It is
 * separate from the swap switch on purpose: lending can be turned off without touching swaps, by an
 * env change and a restart. Default OFF — a fresh environment does not quietly start building deposits.
 */
import { VersionedTransaction } from "@solana/web3.js";
import { POSITION_IDENTITY } from "../../suggestions/klendDirectLendingPosition";
import { associatedTokenAddress } from "../../suggestions/swapExecution/executionVerification";
import { KAMINO_LEND_VERIFICATION_VERSION, LEND_WITHDRAW_ALL, decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { rawToDecimalString, type LendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionContracts";
import { buildKaminoLendTransaction, type KaminoLendBuildRpc } from "./kaminoLendClient";
import { LEND_PLAN_VERIFICATION_VERSION, simulateAndVerifyLend, type LendSimulationRpc } from "./lendPlanVerification";
import type { EnvReader } from "../swapQuote/providerConfig";

export const LEND_EXECUTION_ENABLED_KEY = "LEND_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves INSIDE this window. Same as swaps. */
export const LEND_PLAN_TTL_MS = 25_000;
/** 1 USDC. Below this the network fee is a meaningful share of the amount. */
export const LEND_MIN_AMOUNT_RAW = 1_000_000n;
/** 10,000,000 USDC — a sanity ceiling on input, not a product limit. */
export const LEND_MAX_AMOUNT_RAW = 10_000_000_000_000n;

export interface LendExecuteHttpRequest {
  method?: string;
  body?: unknown;
}

export type LendExecuteError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_amount" | "invalid_wallet"
  | "insufficient_balance" | "insufficient_sol" | "no_position" | "unavailable";

export type LendExecuteHttpResponse =
  | { status: 200; body: LendExecutionPlan }
  | {
      status: 400 | 405 | 422 | 503;
      /**
       * `availableRaw` only with the two shortfalls a user can fix — what the wallet held when the
       * request was refused: USDC (raw) with insufficient_balance, SOL (lamports) with insufficient_sol.
       */
      body: { error: LendExecuteError; availableRaw?: string };
    };

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isKind = (v: unknown): v is LendActionKind => v === "deposit" || v === "withdraw";

function validate(req: LendExecuteHttpRequest): LendExecuteError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  // Where the money goes is not the caller's to say.
  if ("market" in b || "reserve" in b || "mint" in b || "assetMint" in b || "vault" in b) return "destination_not_selectable";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (!isKind(b.kind)) return "invalid_kind";
  // "all" is a withdrawal of the whole position. There is no such thing as a deposit of "all".
  if (b.amountRaw === LEND_WITHDRAW_ALL) {
    if (b.kind !== "withdraw") return "invalid_amount";
  } else {
    if (typeof b.amountRaw !== "string" || !/^[1-9][0-9]{0,19}$/.test(b.amountRaw)) return "invalid_amount";
    const amount = BigInt(b.amountRaw);
    if (amount < LEND_MIN_AMOUNT_RAW || amount > LEND_MAX_AMOUNT_RAW) return "invalid_amount";
  }
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

export function isLendExecutionEnabled(env: EnvReader): boolean {
  return env(LEND_EXECUTION_ENABLED_KEY) === "true";
}

export function createLendExecuteHandler(deps: {
  env: EnvReader;
  /** Build + simulate against the chain. Absent → no plan is offered (503), as with no RPC for swaps. */
  rpc?: (KaminoLendBuildRpc & LendSimulationRpc) | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
  planId?: () => string;
  apiBase?: string;
  /**
   * SOL's USD price, for the dollar figures the app shows under the SOL costs. Best-effort and
   * display-only: absent, slow or failing → the plan simply states no price. It never blocks a plan.
   */
  solUsdPrice?: () => Promise<number | null>;
}) {
  return async function handleLendExecuteRequest(req: LendExecuteHttpRequest): Promise<LendExecuteHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isLendExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };

    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.rpc == null) return { status: 503, body: { error: "unavailable" } };

    const b = req.body as { actionId: string; kind: LendActionKind; amountRaw: string; walletPublicKey: string };
    const now = deps.now ?? Date.now;
    const tokenAccount = associatedTokenAddress(b.walletPublicKey, POSITION_IDENTITY.liquidityMint);
    const withdrawAll = b.amountRaw === LEND_WITHDRAW_ALL;
    if (tokenAccount == null) return { status: 400, body: { error: "invalid_wallet" } };

    const built = await buildKaminoLendTransaction(
      { kind: b.kind, walletPublicKey: b.walletPublicKey, amountRaw: b.amountRaw },
      { rpc: deps.rpc, fetchImpl: deps.fetchImpl, now, apiBase: deps.apiBase },
    );
    if (built.kind === "no_position") return { status: 422, body: { error: "no_position" } };
    // The reason is for operators' logs, not for the caller: every one of them has the same answer.
    if (built.kind === "unavailable") return { status: 503, body: { error: "unavailable" } };

    // VERIFY BEFORE OFFERING: the simulation must show the stated effect and a bounded SOL cost.
    let transaction: VersionedTransaction;
    try {
      transaction = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(built.unsignedTransaction, "base64")));
    } catch {
      return { status: 503, body: { error: "unavailable" } };
    }
    const value = await simulateAndVerifyLend(
      { kind: b.kind, transaction, walletPublicKey: b.walletPublicKey, tokenAccount, amountRaw: withdrawAll ? 0n : BigInt(b.amountRaw), firstTimeSetup: built.firstTimeSetup, all: withdrawAll },
      deps.rpc,
    );
    if (!value.ok) {
      // Two failures are the user's to act on, so they are named. Everything else is "unavailable".
      // A short balance — of USDC, or of SOL for the setup — is stated with what the wallet does hold:
      // a public figure, and the one the user needs.
      if (value.reason === "insufficient_balance" || value.reason === "insufficient_sol") {
        return { status: 422, body: value.detail != null && /^[0-9]{1,20}$/.test(value.detail) ? { error: value.reason, availableRaw: value.detail } : { error: value.reason } };
      }
      return { status: 503, body: { error: "unavailable" } };
    }

    // Split the SOL cost into the fee (read from the transaction itself) and the rent that is left.
    // A fee we cannot read, or one larger than the whole cost, is a plan we do not understand.
    const decoded = decodeKaminoLendTransaction(built.unsignedTransaction);
    const networkFee = decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null;
    if (networkFee == null) return { status: 503, body: { error: "unavailable" } };
    // Rent is what is left after the fee. It can be negative only where SOL is allowed to arrive at
    // all — a withdrawal of everything, which the simulation check has already bounded.
    const withdrawAllRequested = (req.body as { amountRaw?: unknown }).amountRaw === LEND_WITHDRAW_ALL;
    if (value.solCostLamports - networkFee < 0n && !withdrawAllRequested) return { status: 503, body: { error: "unavailable" } };

    // The stated amount. For a withdrawal of everything it is what the simulation saw arrive — the
    // only honest figure there is, and the one the user approves.
    const amountRaw = withdrawAll ? value.assetDeltaRaw.toString() : b.amountRaw;
    const amountTokens = rawToDecimalString(amountRaw, POSITION_IDENTITY.liquidityDecimals);
    if (amountTokens == null) return { status: 503, body: { error: "unavailable" } };

    let solPriceUsd: number | null = null;
    try {
      const price = deps.solUsdPrice ? await deps.solUsdPrice() : null;
      if (typeof price === "number" && Number.isFinite(price) && price > 0) solPriceUsd = price;
    } catch {
      solPriceUsd = null;
    }

    const plan: LendExecutionPlan = {
      planId: (deps.planId ?? (() => `lend_${now()}`))(),
      actionId: b.actionId,
      unsignedTransaction: built.unsignedTransaction,
      terms: {
        kind: b.kind,
        providerId: "kamino",
        venueName: "Kamino",
        assetSymbol: "USDC",
        assetMint: POSITION_IDENTITY.liquidityMint,
        assetDecimals: 6,
        amountRaw,
        amountTokens,
        withdrawAll,
        firstTimeSetup: built.firstTimeSetup,
        solCostLamports: value.solCostLamports.toString(),
        networkFeeLamports: networkFee.toString(),
        accountRentLamports: (value.solCostLamports - networkFee).toString(),
        solPriceUsd,
      },
      verification: {
        simulatedAssetDeltaRaw: value.assetDeltaRaw.toString(),
        simulatedSolCostLamports: value.solCostLamports.toString(),
        checkedAt: new Date(now()).toISOString(),
        methodologyVersion: `${KAMINO_LEND_VERIFICATION_VERSION}+${LEND_PLAN_VERIFICATION_VERSION}`,
      },
      lastValidBlockHeight: built.lastValidBlockHeight,
      builtAt: built.builtAt,
      expiresAt: new Date(now() + LEND_PLAN_TTL_MS).toISOString(),
    };
    return { status: 200, body: plan };
  };
}
