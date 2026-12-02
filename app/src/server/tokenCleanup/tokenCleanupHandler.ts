/**
 * tokenCleanupHandler — SERVER-ONLY. `POST /api/burn-execute`.
 *
 * Returns an UNSIGNED transaction that burns tokens WealthSmith does not count and closes their accounts (kind
 * "burn"), or closes accounts a sale has emptied (kind "close"), and the terms it was checked against. It never
 * signs, never submits, never sees a private key, and never takes a URL, an account, an amount or a destination from
 * the caller: the body names an action, a wallet and the tokens; everything else is read from the chain.
 *
 * VERIFIED BEFORE IT IS OFFERED. The transaction passes the shared rule set (only BurnChecked + CloseAccount of the
 * stated accounts, rent to the wallet), and its simulation must show the wallet's SOL rising by exactly the rent of
 * the closed accounts less the fee, and every account gone.
 *
 * KILL SWITCH. `BURN_EXECUTION_ENABLED` must be explicitly "true"; anything else answers 503 — before any work. It is
 * separate from the swap, lend and stake switches on purpose. Default OFF (Ashot, 2026-12-02).
 */
import { VersionedTransaction } from "@solana/web3.js";
import { TOKEN_CLEANUP_MAX_MINTS, type TokenCleanupPlan } from "../../suggestions/tokenCleanup/tokenCleanupContracts";
import { TOKEN_CLEANUP_VERIFICATION_VERSION, decodeTokenCleanupTransaction, tokenCleanupNetworkFeeLamports } from "../../suggestions/tokenCleanup/tokenCleanupVerification";
import { buildTokenCleanupTransaction, type TokenCleanupBuildRpc, type TokenCleanupRefusal } from "../../suggestions/tokenCleanup/tokenCleanupBuilder";
import type { EnvReader } from "../swapQuote/providerConfig";

export const BURN_EXECUTION_ENABLED_KEY = "BURN_EXECUTION_ENABLED" as const;
export const TOKEN_CLEANUP_PLAN_VERIFICATION_VERSION = "token_cleanup_plan_verification_1.0.0" as const;
/** As staking: no quote to go stale, only the blockhash (about a minute). */
export const TOKEN_CLEANUP_PLAN_TTL_MS = 40_000;

export interface TokenCleanupSimulationRpc {
  /** The wallet's lamports now. */
  getLamports(address: string): Promise<bigint>;
  /** Simulate; report each named address's lamports afterwards (null = the account would not exist). */
  simulate(params: { transaction: VersionedTransaction; addresses: string[] }): Promise<{ err: unknown; lamports: Array<bigint | null> | null }>;
}

export type TokenCleanupError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_mints" | "invalid_wallet"
  | TokenCleanupRefusal | "unavailable";

export type TokenCleanupHttpResponse =
  | { status: 200; body: TokenCleanupPlan }
  | { status: 400 | 405 | 422 | 503; body: { error: TokenCleanupError } };

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** Fields that would let a caller say which accounts, how much, or where the rent goes. Never accepted. */
const DESTINATION_FIELDS = ["destination", "owner", "authority", "accounts", "account", "tokenAccounts", "amount", "amountRaw", "recipient"] as const;

function validate(req: { method?: string; body?: unknown }): TokenCleanupError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  if (DESTINATION_FIELDS.some((f) => f in b)) return "destination_not_selectable";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (b.kind !== "burn" && b.kind !== "close") return "invalid_kind";
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  const mints = b.mints;
  if (!Array.isArray(mints) || mints.length === 0 || mints.length > TOKEN_CLEANUP_MAX_MINTS) return "invalid_mints";
  if (!mints.every((m) => typeof m === "string" && PUBKEY_RE.test(m)) || new Set(mints).size !== mints.length || mints.includes(b.walletPublicKey)) return "invalid_mints";
  return null;
}

export function isBurnExecutionEnabled(env: EnvReader): boolean {
  return env(BURN_EXECUTION_ENABLED_KEY) === "true";
}

/** PURE: what the simulation must show. Separate from the RPC so it can be tested on plain values. */
export function judgeTokenCleanupSimulation(p: { walletBefore: bigint; walletAfter: bigint | null; accountsAfter: Array<bigint | null>; reclaimLamports: bigint; networkFeeLamports: bigint }): string | null {
  if (p.walletAfter == null) return "wallet_missing";
  if (p.walletAfter - p.walletBefore !== p.reclaimLamports - p.networkFeeLamports) return "wallet_delta_mismatch";
  if (p.accountsAfter.some((l) => l != null && l !== 0n)) return "account_not_closed";
  return null;
}

export function createTokenCleanupHandler(deps: {
  env: EnvReader;
  /** Build + simulate against the chain. Absent → no plan is offered (503). */
  rpc?: (TokenCleanupBuildRpc & TokenCleanupSimulationRpc) | null;
  now?: () => number;
  planId?: () => string;
  /** SOL's USD price, display-only; never blocks a plan. */
  solUsdPrice?: () => Promise<number | null>;
}) {
  return async function handleTokenCleanupRequest(req: { method?: string; body?: unknown }): Promise<TokenCleanupHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isBurnExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.rpc == null) return { status: 503, body: { error: "unavailable" } };

    const b = req.body as { actionId: string; kind: "burn" | "close"; walletPublicKey: string; mints: string[] };
    const now = deps.now ?? Date.now;
    const built = await buildTokenCleanupTransaction({ kind: b.kind, walletPublicKey: b.walletPublicKey, mints: b.mints }, { rpc: deps.rpc, now });
    if (built.kind === "refused") return { status: 422, body: { error: built.reason } };
    if (built.kind === "unavailable") return { status: 503, body: { error: "unavailable" } };

    const decoded = decodeTokenCleanupTransaction(built.unsignedTransaction);
    const networkFee = decoded.ok ? tokenCleanupNetworkFeeLamports(decoded.instructions) : null;
    if (networkFee == null) return { status: 503, body: { error: "unavailable" } };

    // VERIFY BEFORE OFFERING: the simulation must show the stated effect, to the lamport.
    let transaction: VersionedTransaction;
    try {
      transaction = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(built.unsignedTransaction, "base64")));
    } catch {
      return { status: 503, body: { error: "unavailable" } };
    }
    try {
      const walletBefore = await deps.rpc.getLamports(b.walletPublicKey);
      // The fee is paid before anything comes back: a wallet that cannot pay it is not offered a plan.
      if (walletBefore < networkFee) return { status: 503, body: { error: "unavailable" } };
      const sim = await deps.rpc.simulate({ transaction, addresses: [b.walletPublicKey, ...built.accounts.map((a) => a.address)] });
      if (sim.err != null || sim.lamports == null || sim.lamports.length !== built.accounts.length + 1) return { status: 503, body: { error: "unavailable" } };
      const problem = judgeTokenCleanupSimulation({ walletBefore, walletAfter: sim.lamports[0], accountsAfter: sim.lamports.slice(1), reclaimLamports: built.reclaimLamports, networkFeeLamports: networkFee });
      if (problem != null) return { status: 503, body: { error: "unavailable" } };
    } catch {
      return { status: 503, body: { error: "unavailable" } };
    }

    let solPriceUsd: number | null = null;
    try {
      const p = deps.solUsdPrice ? await deps.solUsdPrice() : null;
      if (typeof p === "number" && Number.isFinite(p) && p > 0) solPriceUsd = p;
    } catch { solPriceUsd = null; }

    const plan: TokenCleanupPlan = {
      planId: (deps.planId ?? (() => `cleanup_${now()}`))(),
      actionId: b.actionId,
      unsignedTransaction: built.unsignedTransaction,
      terms: {
        kind: b.kind,
        accounts: built.accounts,
        reclaimLamports: built.reclaimLamports.toString(),
        networkFeeLamports: networkFee.toString(),
        solPriceUsd,
      },
      verification: {
        simulatedWalletDeltaLamports: (built.reclaimLamports - networkFee).toString(),
        checkedAt: new Date(now()).toISOString(),
        methodologyVersion: `${TOKEN_CLEANUP_VERIFICATION_VERSION}+${TOKEN_CLEANUP_PLAN_VERIFICATION_VERSION}`,
      },
      lastValidBlockHeight: built.lastValidBlockHeight,
      builtAt: built.builtAt,
      expiresAt: new Date(now() + TOKEN_CLEANUP_PLAN_TTL_MS).toISOString(),
    };
    return { status: 200, body: plan };
  };
}
