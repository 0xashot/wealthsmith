/**
 * kaminoVaultExecutionHandler — SERVER-ONLY. `POST /api/kamino-vault-execute`.
 *
 * Returns an UNSIGNED Kamino Vault deposit or withdraw transaction — any Kamino USDC vault the wallet already holds
 * (Ashot, 2026-12-10, "option 1") — and the terms it was checked against. It never signs, never submits, never sees
 * a private key, and never takes a URL from the caller.
 *
 * THE CALLER NAMES THE VAULT, AND ONLY THE VAULT. An action, an amount, a wallet and `vault`. The vault is read from
 * the chain here (parseKaminoVaultState): anything that is not a Kamino USDC vault is refused (400 invalid_vault),
 * and every account the transaction uses is derived from it — a caller names no farm, table, mint or reserve.
 *
 * EXISTING POSITIONS ONLY. No Kamino vault passed vetting, so the app never suggests one; users may only act on a
 * position they already hold (Ashot, 2026-12-01). A wallet that holds no shares of THAT vault — in the wallet or
 * staked in its farm — is refused with `no_position`, here on the server, whatever a client shows.
 *
 * A WITHDRAWAL IS STATED IN USDC AND SENT IN SHARES. The vault's instruction burns shares. For a stated amount the
 * handler MEASURES: it simulates a withdrawal of as many shares as the USDC asked for (never more than the wallet
 * holds), reads what that pays, and from that one rate asks for the shares that pay the amount. The final
 * transaction is then simulated and judged like every other plan — the measurement decides nothing by itself.
 *
 * KILL SWITCH. `KAMINO_VAULT_EXECUTION_ENABLED` must be explicitly "true"; anything else answers 503. Its own
 * switch: it can be turned off without touching Kamino lending, Jupiter Lend, swaps or staking. Default OFF.
 */
import { VersionedTransaction } from "@solana/web3.js";
import { LEND_WITHDRAW_ALL, decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { rawToDecimalString } from "../../suggestions/lendExecution/lendExecutionContracts";
import { KAMINO_VAULT_USDC_MINT, KAMINO_VAULT_VERIFICATION_VERSION, kaminoVaultWalletAccounts, parseKaminoVaultState, type KaminoVaultIdentity } from "../../suggestions/lendExecution/kaminoVaultVerification";
import { KAMINO_VAULT_WITHDRAW_TOLERANCE_BPS, vaultSharesForUsdc, type KaminoVaultExecutionPlan } from "../../suggestions/lendExecution/kaminoVaultContracts";
import { buildKaminoVaultTransaction, type KaminoVaultBuildResult, type KaminoVaultBuildRpc } from "./kaminoVaultClient";
import {
  KAMINO_VAULT_PLAN_VERIFICATION_VERSION,
  simulateAndVerifyKaminoVault,
  simulateKaminoVault,
  totalVaultShares,
  type KaminoVaultBalances,
  type KaminoVaultSimulationRpc,
} from "./kaminoVaultPlanVerification";
import type { EnvReader } from "../swapQuote/providerConfig";

export const KAMINO_VAULT_EXECUTION_ENABLED_KEY = "KAMINO_VAULT_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves INSIDE this window. Same as the other lanes. */
export const KAMINO_VAULT_PLAN_TTL_MS = 25_000;
/** 1 USDC. Below this the network fee is a meaningful share of the amount. */
export const KAMINO_VAULT_MIN_AMOUNT_RAW = 1_000_000n;
/** 10,000,000 USDC — a sanity ceiling on input, not a product limit. */
export const KAMINO_VAULT_MAX_AMOUNT_RAW = 10_000_000_000_000n;

export interface KaminoVaultExecuteHttpRequest {
  method?: string;
  body?: unknown;
}

export type KaminoVaultExecuteError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_amount" | "invalid_wallet" | "invalid_vault"
  | "insufficient_balance" | "insufficient_sol" | "no_position" | "unavailable";

export type KaminoVaultExecuteHttpResponse =
  | { status: 200; body: KaminoVaultExecutionPlan }
  | {
      status: 400 | 405 | 422 | 503;
      /** `availableRaw` only with the two shortfalls a user can fix: USDC (raw) or SOL (lamports) the wallet held. */
      body: { error: KaminoVaultExecuteError; availableRaw?: string };
    };

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isKind = (v: unknown): v is LendActionKind => v === "deposit" || v === "withdraw";

function validate(req: KaminoVaultExecuteHttpRequest): KaminoVaultExecuteError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  // The vault is named; nothing else about where the money goes is the caller's to say.
  if ("market" in b || "reserve" in b || "mint" in b || "assetMint" in b || "asset" in b || "kvault" in b || "pool" in b || "farm" in b || "lookupTable" in b || "shareMint" in b) return "destination_not_selectable";
  if (typeof b.vault !== "string" || !PUBKEY_RE.test(b.vault)) return "invalid_vault";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (!isKind(b.kind)) return "invalid_kind";
  if (b.amountRaw === LEND_WITHDRAW_ALL) {
    if (b.kind !== "withdraw") return "invalid_amount";
  } else {
    if (typeof b.amountRaw !== "string" || !/^[1-9][0-9]{0,19}$/.test(b.amountRaw)) return "invalid_amount";
    const amount = BigInt(b.amountRaw);
    if (amount < KAMINO_VAULT_MIN_AMOUNT_RAW || amount > KAMINO_VAULT_MAX_AMOUNT_RAW) return "invalid_amount";
  }
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

export function isKaminoVaultExecutionEnabled(env: EnvReader): boolean {
  return env(KAMINO_VAULT_EXECUTION_ENABLED_KEY) === "true";
}

export function createKaminoVaultExecuteHandler(deps: {
  env: EnvReader;
  /** Build + simulate against the chain. Absent → no plan is offered (503). */
  rpc?: (KaminoVaultBuildRpc & KaminoVaultSimulationRpc) | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
  planId?: () => string;
  /** SOL's USD price for the dollar figures under the SOL costs. Display-only; it never blocks a plan. */
  solUsdPrice?: () => Promise<number | null>;
  /** Kamino's transactions API base — tests only. */
  apiBase?: string;
}) {
  return async function handleKaminoVaultExecuteRequest(req: KaminoVaultExecuteHttpRequest): Promise<KaminoVaultExecuteHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isKaminoVaultExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };

    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    const rpc = deps.rpc;
    if (rpc == null) return { status: 503, body: { error: "unavailable" } };
    const down: KaminoVaultExecuteHttpResponse = { status: 503, body: { error: "unavailable" } };

    const b = req.body as { actionId: string; kind: LendActionKind; amountRaw: string; walletPublicKey: string; vault: string };
    const now = deps.now ?? Date.now;
    const withdrawAll = b.amountRaw === LEND_WITHDRAW_ALL;

    // The vault, from the chain: a Kamino USDC vault, every address its own derived one, or nothing is done.
    let vault: KaminoVaultIdentity;
    try {
      const parsed = parseKaminoVaultState(b.vault, await rpc.getVaultAccount(b.vault));
      if (!parsed.ok) return { status: 400, body: { error: "invalid_vault" } };
      vault = parsed.identity;
    } catch {
      return down;
    }
    const own = kaminoVaultWalletAccounts(b.walletPublicKey, vault);
    if (own == null) return { status: 400, body: { error: "invalid_wallet" } };
    const farmState = vault.farm?.state ?? null;

    // What the wallet holds, read BEFORE anything is built: it decides who may act at all.
    let before: KaminoVaultBalances | null;
    try {
      before = await rpc.getBalances({ walletPublicKey: b.walletPublicKey, farmState, ...own });
    } catch {
      before = null;
    }
    if (before == null) return down;
    const held = totalVaultShares(before);
    // Existing positions only — for a deposit as much as for a withdrawal.
    if (held <= 0n) return { status: 422, body: { error: "no_position" } };
    if (b.kind === "deposit" && before.usdcRaw < BigInt(b.amountRaw)) {
      return { status: 422, body: { error: "insufficient_balance", availableRaw: before.usdcRaw.toString() } };
    }

    const ctx = { rpc, now, fetchImpl: deps.fetchImpl, apiBase: deps.apiBase };
    const decode = (built: Extract<KaminoVaultBuildResult, { kind: "built" }>): VersionedTransaction | null => {
      try { return VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(built.unsignedTransaction, "base64"))); } catch { return null; }
    };
    const shortOfSol = (detail: string | null): KaminoVaultExecuteHttpResponse =>
      ({ status: 422, body: detail != null && /^[0-9]{1,20}$/.test(detail) ? { error: "insufficient_sol", availableRaw: detail } : { error: "insufficient_sol" } });

    let built: KaminoVaultBuildResult;
    if (b.kind === "deposit") {
      built = await buildKaminoVaultTransaction({ kind: "deposit", vault, walletPublicKey: b.walletPublicKey, amountRaw: b.amountRaw }, ctx);
    } else if (withdrawAll) {
      built = await buildKaminoVaultTransaction({ kind: "withdraw", vault, walletPublicKey: b.walletPublicKey, amountRaw: LEND_WITHDRAW_ALL, sharesRaw: LEND_WITHDRAW_ALL }, ctx);
    } else {
      // MEASURE: as many shares as the USDC asked for (a share is worth at least 1 USDC), never more than held.
      const want = BigInt(b.amountRaw);
      const probeShares = want < held ? want : held;
      const probe = await buildKaminoVaultTransaction({ kind: "withdraw", vault, walletPublicKey: b.walletPublicKey, amountRaw: b.amountRaw, sharesRaw: probeShares.toString() }, ctx);
      if (probe.kind === "unavailable") return down;
      const probeTx = decode(probe);
      if (probeTx == null) return down;
      const measured = await simulateKaminoVault({ transaction: probeTx, walletPublicKey: b.walletPublicKey, own, farmState, before }, rpc);
      if (!measured.ok) return measured.reason === "insufficient_sol" ? shortOfSol(measured.detail) : down;
      if (measured.usdcDeltaRaw <= 0n || measured.shareDeltaRaw !== -probeShares) return down;
      // Every share the wallet holds pays less than the amount asked for: the position is smaller than that.
      const band = (want * KAMINO_VAULT_WITHDRAW_TOLERANCE_BPS) / 10_000n + 2n;
      if (probeShares === held && measured.usdcDeltaRaw < want - band) {
        return { status: 422, body: { error: "insufficient_balance", availableRaw: measured.usdcDeltaRaw.toString() } };
      }
      const shares = vaultSharesForUsdc(want, { sharesRaw: probeShares, usdcRaw: measured.usdcDeltaRaw }, held);
      if (shares == null) return down;
      // The measured transaction is the one to offer when it already burns exactly those shares.
      built = shares === probeShares ? probe
        : await buildKaminoVaultTransaction({ kind: "withdraw", vault, walletPublicKey: b.walletPublicKey, amountRaw: b.amountRaw, sharesRaw: shares.toString() }, ctx);
    }
    // The reason is for operators' logs, not for the caller.
    if (built.kind === "unavailable") return down;

    // VERIFY BEFORE OFFERING: the simulation must show the stated effect and a bounded SOL cost.
    const transaction = decode(built);
    if (transaction == null) return down;
    const value = await simulateAndVerifyKaminoVault(
      { kind: b.kind, transaction, walletPublicKey: b.walletPublicKey, own, farmState, amountRaw: withdrawAll ? 0n : BigInt(b.amountRaw), all: withdrawAll, opensFarmAccount: built.opensFarmAccount, before },
      rpc,
    );
    if (!value.ok) return value.reason === "insufficient_sol" ? shortOfSol(value.detail) : down;

    // Split the SOL cost into the fee (read from the transaction itself) and the rent that is left.
    const decoded = decodeKaminoLendTransaction(built.unsignedTransaction);
    const networkFee = decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null;
    if (networkFee == null) return down;
    const rent = value.solCostLamports - networkFee;
    // Rent below zero is SOL coming back — only a withdrawal of everything does that (the closed share account).
    if (rent < 0n && !withdrawAll) return down;

    // The stated amount. For a withdrawal of everything it is what the simulation saw arrive.
    const amountRaw = withdrawAll ? value.usdcDeltaRaw.toString() : b.amountRaw;
    const amountTokens = rawToDecimalString(amountRaw, 6);
    if (amountTokens == null) return down;

    let solPriceUsd: number | null = null;
    try {
      const price = deps.solUsdPrice ? await deps.solUsdPrice() : null;
      if (typeof price === "number" && Number.isFinite(price) && price > 0) solPriceUsd = price;
    } catch {
      solPriceUsd = null;
    }

    const plan: KaminoVaultExecutionPlan = {
      planId: (deps.planId ?? (() => `kvault_${now()}`))(),
      actionId: b.actionId,
      unsignedTransaction: built.unsignedTransaction,
      terms: {
        kind: b.kind,
        providerId: "kamino_vault",
        venueName: "Kamino Vault",
        assetSymbol: "USDC",
        assetMint: KAMINO_VAULT_USDC_MINT,
        assetDecimals: 6,
        amountRaw,
        amountTokens,
        withdrawAll,
        // Opening the wallet's farm account or a token account is in accountRentLamports, as plain rent.
        firstTimeSetup: false,
        solCostLamports: value.solCostLamports.toString(),
        networkFeeLamports: networkFee.toString(),
        accountRentLamports: rent.toString(),
        solPriceUsd,
        shareMint: vault.sharesMint,
        shareDecimals: 6,
        shareDeltaRaw: value.shareDeltaRaw.toString(),
        vaultAddress: vault.vaultState,
        vaultFarm: farmState,
        vaultLookupTable: vault.lookupTable,
      },
      verification: {
        simulatedAssetDeltaRaw: value.usdcDeltaRaw.toString(),
        simulatedSolCostLamports: value.solCostLamports.toString(),
        checkedAt: new Date(now()).toISOString(),
        methodologyVersion: `${KAMINO_VAULT_VERIFICATION_VERSION}+${KAMINO_VAULT_PLAN_VERIFICATION_VERSION}`,
      },
      lastValidBlockHeight: built.lastValidBlockHeight,
      builtAt: built.builtAt,
      expiresAt: new Date(now() + KAMINO_VAULT_PLAN_TTL_MS).toISOString(),
    };
    return { status: 200, body: plan };
  };
}
