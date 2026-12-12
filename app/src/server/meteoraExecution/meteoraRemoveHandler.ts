/**
 * meteoraRemoveHandler — SERVER-ONLY. `POST /api/meteora-remove` (2026-12-11).
 *
 * Returns the UNSIGNED transactions of a Meteora Remove — DLMM, DAMM v2 or DAMM v1 — for a position the wallet already holds,
 * and what they pay. It never signs, never submits, never sees a private key, and never takes a URL from the caller.
 *
 * THE CALLER NAMES THE POSITION, AND ONLY THE POSITION: a pool type, a position, an amount (bps) and a wallet. The
 * pool, its tokens and every destination account are read from the chain by the builder (meteoraRemoveClient);
 * a caller naming any of them is refused (400 destination_not_selectable).
 *
 * EXISTING POSITIONS ONLY (meteoraExecutionDecision): a wallet that does not hold the named position is refused
 * (422 no_position); a DAMM v2 position with liquidity still vesting or permanently locked cannot be removed whole
 * (422 locked).
 *
 * EVERY PLAN IS CHECKED TWICE BEFORE IT IS OFFERED: its bytes against the rule set (meteoraRemoveVerification — the
 * same the browser runs), then each transaction SIMULATED: it must succeed, no token of the pool may leave the wallet,
 * and the wallet's SOL may drop by no more than the network fee and the new token accounts' deposits. What the
 * simulations paid in is the plan's `receive`.
 *
 * KILL SWITCH. `METEORA_EXECUTION_ENABLED` must be explicitly "true"; anything else answers 503. Its own switch:
 * it can be turned off without touching any other lane. Default OFF.
 */
import { Buffer } from "buffer";
import type { VersionedTransaction } from "@solana/web3.js";
import {
  METEORA_EXECUTION_ENABLED_KEY, METEORA_REMOVE_ALL_BPS, METEORA_REMOVE_MAX_TRANSACTIONS, METEORA_REMOVE_PLAN_TTL_MS,
  type MeteoraRemoveExpectation, type MeteoraRemovePlan, type MeteoraRemoveRequest,
} from "../../suggestions/meteoraExecution/meteoraRemoveContracts";
import { METEORA_REMOVE_VERIFICATION_VERSION, verifyMeteoraRemovePlan, walletTokenAccount } from "../../suggestions/meteoraExecution/meteoraRemoveVerification";
import type { EnvReader } from "../swapQuote/providerConfig";

/** A new token account's deposit (rent), at most — an upper bound for the SOL a plan may take beyond its fee. */
const TOKEN_ACCOUNT_RENT_MAX_LAMPORTS = 2_100_000n;

export interface MeteoraRemoveHttpRequest {
  method?: string;
  body?: unknown;
}

export type MeteoraRemoveError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_pool_type" | "invalid_position" | "invalid_amount"
  | "invalid_wallet" | "no_position" | "locked" | "too_many_transactions" | "unavailable";

export type MeteoraRemoveHttpResponse =
  | { status: 200; body: MeteoraRemovePlan }
  | { status: 400 | 405 | 422 | 503; body: { error: MeteoraRemoveError } };

/** The builder's answer (meteoraRemoveClient.buildMeteoraRemove), as the handler needs it. */
export type MeteoraRemoveBuild =
  | { ok: true; expectation: MeteoraRemoveExpectation; transactions: VersionedTransaction[] }
  | { ok: false; error: "no_position" | "locked" | "invalid_position" | "unavailable" };

/** One transaction's simulation (meteoraRemoveClient.simulateMeteoraRemove). */
export interface MeteoraRemoveSimulation {
  ok: boolean;
  lamportsDelta: bigint;
  tokenDelta: Map<string, bigint>;
}

export interface MeteoraRemoveDeps {
  env: EnvReader;
  /** Build from the chain. Absent → no plan is offered (503). */
  build?: ((req: MeteoraRemoveRequest) => Promise<MeteoraRemoveBuild>) | null;
  simulate?: ((tx: VersionedTransaction, wallet: string, tokens: Array<{ mint: string; account: string }>) => Promise<MeteoraRemoveSimulation>) | null;
  now?: () => number;
  planId?: () => string;
  /** USD per token, for the dollar figures under the amounts. Best-effort and display-only: it never blocks a plan. */
  tokenUsdPrice?: ((mint: string) => Promise<number | null>) | null;
}

const SOL_MINT = "So11111111111111111111111111111111111111112";
/** How long the dollar figures may hold up a plan. */
const PRICE_TIMEOUT_MS = 2_000;

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function validate(req: MeteoraRemoveHttpRequest): MeteoraRemoveError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  // The position is named; where the tokens go is never the caller's to say.
  for (const k of ["pool", "lbPair", "pair", "mint", "mintA", "mintB", "tokenA", "tokenB", "destination", "receiver", "tokenAccount", "nftMint", "positionNftAccount"]) {
    if (k in b) return "destination_not_selectable";
  }
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (b.poolType !== "dlmm" && b.poolType !== "damm_v2" && b.poolType !== "damm_v1") return "invalid_pool_type";
  if (typeof b.position !== "string" || !PUBKEY_RE.test(b.position)) return "invalid_position";
  if (typeof b.bps !== "number" || !Number.isInteger(b.bps) || b.bps < 1 || b.bps > METEORA_REMOVE_ALL_BPS) return "invalid_amount";
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

export function isMeteoraExecutionEnabled(env: EnvReader): boolean {
  return env(METEORA_EXECUTION_ENABLED_KEY) === "true";
}

export function createMeteoraRemoveHandler(deps: MeteoraRemoveDeps) {
  return async function handleMeteoraRemoveRequest(req: MeteoraRemoveHttpRequest): Promise<MeteoraRemoveHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isMeteoraExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.build == null || deps.simulate == null) return { status: 503, body: { error: "unavailable" } };
    const down: MeteoraRemoveHttpResponse = { status: 503, body: { error: "unavailable" } };
    const b = req.body as MeteoraRemoveRequest;
    const request: MeteoraRemoveRequest = { actionId: b.actionId, walletPublicKey: b.walletPublicKey, poolType: b.poolType, position: b.position, bps: b.bps };

    let built: MeteoraRemoveBuild;
    try {
      built = await deps.build(request);
    } catch {
      return down;
    }
    if (!built.ok) {
      if (built.error === "no_position" || built.error === "locked") return { status: 422, body: { error: built.error } };
      if (built.error === "invalid_position") return { status: 400, body: { error: "invalid_position" } };
      return down;
    }
    const e = built.expectation;
    // The builder answers for what the caller asked, never something else.
    if (e.walletPublicKey !== request.walletPublicKey || e.position !== request.position || e.poolType !== request.poolType || e.bps !== request.bps) return down;
    if (built.transactions.length === 0) return down;
    if (built.transactions.length > METEORA_REMOVE_MAX_TRANSACTIONS) return { status: 422, body: { error: "too_many_transactions" } };

    const encoded = built.transactions.map((t) => Buffer.from(t.serialize()).toString("base64"));
    const verdict = verifyMeteoraRemovePlan(encoded, e);
    if (!verdict.ok) return down;

    // Simulate each transaction: it succeeds, no pool token leaves the wallet, and SOL drops by no more than the
    // fee and the new token accounts' deposits.
    const tokens = [e.tokenA, e.tokenB].map((t) => ({ mint: t.mint, account: walletTokenAccount(request.walletPublicKey, t.mint, t.program) }));
    if (tokens.some((t) => t.account == null)) return down;
    const watched = tokens as Array<{ mint: string; account: string }>;
    const receive = new Map<string, bigint>(watched.map((t) => [t.mint, 0n]));
    let lamports = 0n;
    for (const tx of built.transactions) {
      let sim: MeteoraRemoveSimulation;
      try {
        sim = await deps.simulate(tx, request.walletPublicKey, watched);
      } catch {
        return down;
      }
      if (!sim.ok) return down;
      for (const [mint, delta] of sim.tokenDelta) {
        if (delta < 0n) return down;
        receive.set(mint, (receive.get(mint) ?? 0n) + delta);
      }
      lamports += sim.lamportsDelta;
    }
    const maxSolOut = verdict.networkFeeLamports + TOKEN_ACCOUNT_RENT_MAX_LAMPORTS * 4n * BigInt(built.transactions.length);
    if (-lamports > maxSolOut) return down;
    // SOL paid out (a wrapped-SOL side unwrapped to the wallet, or a closed position's deposit) shows as lamports.
    const now = deps.now ?? Date.now;
    // The dollar figures: best-effort, bounded; a missing price leaves its line out, never invents one.
    const priceOf = async (mint: string): Promise<number | null> => {
      if (!deps.tokenUsdPrice) return null;
      try {
        const price = await Promise.race([deps.tokenUsdPrice(mint), new Promise<null>((r) => setTimeout(() => r(null), PRICE_TIMEOUT_MS))]);
        return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
      } catch {
        return null;
      }
    };
    const mints = [...receive.keys()];
    const [solPriceUsd, ...tokenPrices] = await Promise.all([priceOf(SOL_MINT), ...mints.map(priceOf)]);
    const priceByMint = new Map(mints.map((m, i) => [m, tokenPrices[i]]));
    const plan: MeteoraRemovePlan = {
      planId: deps.planId ? deps.planId() : `meteora-remove-${now()}`,
      actionId: request.actionId,
      poolType: request.poolType,
      position: request.position,
      pool: e.pool,
      bps: request.bps,
      closes: verdict.closes,
      transactions: encoded,
      receive: [...receive].map(([mint, raw]) => ({ mint, raw: raw.toString(), decimals: mint === e.tokenA.mint ? e.tokenA.decimals : e.tokenB.decimals, priceUsd: priceByMint.get(mint) ?? null })),
      solPriceUsd,
      networkFeeLamports: verdict.networkFeeLamports.toString(),
      solDeltaLamports: lamports.toString(),
      expectation: e,
      expiresAt: new Date(now() + METEORA_REMOVE_PLAN_TTL_MS).toISOString(),
      verificationVersion: METEORA_REMOVE_VERIFICATION_VERSION,
    };
    return { status: 200, body: plan };
  };
}
