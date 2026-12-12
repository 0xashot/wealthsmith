/**
 * meteoraAddHandler — SERVER-ONLY. `POST /api/meteora-add` (2026-12-12).
 *
 * Adds to a Meteora DLMM or DAMM v2 position the wallet ALREADY HOLDS, keeping its range. Two modes on one route:
 *   quote — the amounts only (the other token follows from the range; Max = the most within both limits).
 *   plan  — the UNSIGNED transaction, checked against the rule set (meteoraAddVerification — the same the browser runs)
 *           and SIMULATED: it must succeed, and the wallet may lose no more of each token than planned (SOL: the SOL
 *           side plus the fee and new token accounts' deposits). What the simulation took is the plan's `spend`.
 * It never signs, never submits, never sees a private key, and never takes a URL or an account from the caller.
 *
 * THE CALLER NAMES THE POSITION, what it typed, and its two spending limits (spare funds only, Ashot 2026-12-12) — never
 * the pool, a token account or a reserve (400 destination_not_selectable). An amount above a limit: 422 over_limit.
 *
 * KILL SWITCH. Shares Withdraw's: `METEORA_EXECUTION_ENABLED` must be explicitly "true" — one switch per venue, covering
 * both directions, as every lane does (Ashot, 2026-12-12: "check how we did on other cases").
 */
import { Buffer } from "buffer";
import type { VersionedTransaction } from "@solana/web3.js";
import { METEORA_ADD_PLAN_TTL_MS, type MeteoraAddExpectation, type MeteoraAddPlan, type MeteoraAddQuote, type MeteoraAddRequest } from "../../suggestions/meteoraExecution/meteoraAddContracts";
import { METEORA_ADD_VERIFICATION_VERSION, verifyMeteoraAddPlan } from "../../suggestions/meteoraExecution/meteoraAddVerification";
import { walletTokenAccount } from "../../suggestions/meteoraExecution/meteoraRemoveVerification";
import { isMeteoraExecutionEnabled } from "./meteoraRemoveHandler";
import type { EnvReader } from "../swapQuote/providerConfig";

/** A new token account's deposit (rent), at most. */
const TOKEN_ACCOUNT_RENT_MAX_LAMPORTS = 2_100_000n;
const SOL_MINT = "So11111111111111111111111111111111111111112";
const PRICE_TIMEOUT_MS = 2_000;
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const RAW_RE = /^(0|[1-9][0-9]{0,19})$/;

export interface MeteoraAddHttpRequest { method?: string; body?: unknown }

export type MeteoraAddError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request" | "destination_not_selectable"
  | "invalid_action" | "invalid_pool_type" | "invalid_position" | "invalid_mode" | "invalid_amount" | "invalid_limits" | "invalid_wallet"
  | "no_position" | "over_limit" | "wrong_side" | "nothing_to_add" | "unavailable";

export type MeteoraAddHttpResponse =
  | { status: 200; body: MeteoraAddQuote | MeteoraAddPlan }
  | { status: 400 | 405 | 422 | 503; body: { error: MeteoraAddError } };

type BuildError = "no_position" | "invalid_position" | "over_limit" | "wrong_side" | "nothing_to_add" | "unavailable";
export type MeteoraAddQuoteAnswer = { ok: true; quote: MeteoraAddQuote } | { ok: false; error: BuildError };
export type MeteoraAddBuildAnswer = { ok: true; quote: MeteoraAddQuote; expectation: MeteoraAddExpectation; transactions: VersionedTransaction[] } | { ok: false; error: BuildError };
export interface MeteoraAddSimulation { ok: boolean; lamportsDelta: bigint; tokenDelta: Map<string, bigint>; reserveDelta: { a: bigint; b: bigint } }

export interface MeteoraAddDeps {
  env: EnvReader;
  quote?: ((req: MeteoraAddRequest) => Promise<MeteoraAddQuoteAnswer>) | null;
  build?: ((req: MeteoraAddRequest) => Promise<MeteoraAddBuildAnswer>) | null;
  simulate?: ((tx: VersionedTransaction, wallet: string, tokens: Array<{ mint: string; account: string }>, reserves: { a: string; b: string }) => Promise<MeteoraAddSimulation>) | null;
  now?: () => number;
  planId?: () => string;
  tokenUsdPrice?: ((mint: string) => Promise<number | null>) | null;
}

function validate(req: MeteoraAddHttpRequest): MeteoraAddError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  for (const k of ["pool", "lbPair", "pair", "mint", "mintA", "mintB", "tokenA", "tokenB", "reserve", "reserveX", "reserveY", "vault", "tokenAccount", "source", "nftMint", "positionNftAccount"]) {
    if (k in b) return "destination_not_selectable";
  }
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (b.poolType !== "dlmm" && b.poolType !== "damm_v2") return "invalid_pool_type";
  if (typeof b.position !== "string" || !PUBKEY_RE.test(b.position)) return "invalid_position";
  if (b.mode !== "quote" && b.mode !== "plan") return "invalid_mode";
  const input = b.input as Record<string, unknown> | undefined;
  const isMax = input != null && input.max === true && Object.keys(input).length === 1;
  const isTyped = input != null && (input.side === "a" || input.side === "b") && typeof input.raw === "string" && RAW_RE.test(input.raw) && input.raw !== "0";
  if (!isMax && !isTyped) return "invalid_amount";
  const limits = b.limits as Record<string, unknown> | undefined;
  if (limits == null || typeof limits.a !== "string" || typeof limits.b !== "string" || !RAW_RE.test(limits.a) || !RAW_RE.test(limits.b)) return "invalid_limits";
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

function requestOf(b: MeteoraAddRequest): MeteoraAddRequest {
  return {
    actionId: b.actionId, walletPublicKey: b.walletPublicKey, poolType: b.poolType, position: b.position, mode: b.mode,
    input: "max" in b.input ? { max: true } : { side: b.input.side, raw: b.input.raw },
    limits: { a: b.limits.a, b: b.limits.b },
  };
}

const refusal = (error: BuildError): MeteoraAddHttpResponse =>
  error === "unavailable" ? { status: 503, body: { error } } : error === "invalid_position" ? { status: 400, body: { error } } : { status: 422, body: { error } };

export function createMeteoraAddHandler(deps: MeteoraAddDeps) {
  return async function handleMeteoraAddRequest(req: MeteoraAddHttpRequest): Promise<MeteoraAddHttpResponse> {
    if (!isMeteoraExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    const down: MeteoraAddHttpResponse = { status: 503, body: { error: "unavailable" } };
    const request = requestOf(req.body as MeteoraAddRequest);
    const sameAsked = (q: MeteoraAddQuote) => q.position === request.position && q.poolType === request.poolType
      && BigInt(q.amountA) <= BigInt(request.limits.a) && BigInt(q.amountB) <= BigInt(request.limits.b);

    if (request.mode === "quote") {
      if (deps.quote == null) return down;
      let answer: MeteoraAddQuoteAnswer;
      try { answer = await deps.quote(request); } catch { return down; }
      if (!answer.ok) return refusal(answer.error);
      return sameAsked(answer.quote) ? { status: 200, body: answer.quote } : down;
    }

    if (deps.build == null || deps.simulate == null) return down;
    let built: MeteoraAddBuildAnswer;
    try { built = await deps.build(request); } catch { return down; }
    if (!built.ok) return refusal(built.error);
    const e = built.expectation;
    // The builder answers for what the caller asked, within its limits — never anything else.
    if (!sameAsked(built.quote) || e.walletPublicKey !== request.walletPublicKey || e.position !== request.position || e.poolType !== request.poolType) return down;
    if (e.maxA !== built.quote.amountA || e.maxB !== built.quote.amountB) return down;
    const encoded = built.transactions.map((t) => Buffer.from(t.serialize()).toString("base64"));
    const verdict = verifyMeteoraAddPlan(encoded, e);
    if (!verdict.ok) return down;

    // Simulate: it succeeds. WHAT WENT IN is what the pool's reserves gained — never more than planned per side. The
    // wallet: no token arrives, no token leaves beyond its planned amount, and SOL drops by no more than the SOL side,
    // the fee and new token accounts' deposits. (A wallet already holding wrapped SOL gets it back unwrapped, so its
    // SOL balance alone cannot say what went in — the reserves can.)
    const tokens = [e.tokenA, e.tokenB].map((t) => ({ mint: t.mint, account: walletTokenAccount(request.walletPublicKey, t.mint, t.program) }));
    if (tokens.some((t) => t.account == null)) return down;
    let sim: MeteoraAddSimulation;
    try { sim = await deps.simulate(built.transactions[0], request.walletPublicKey, tokens as Array<{ mint: string; account: string }>, { a: e.reserveA, b: e.reserveB }); } catch { return down; }
    if (!sim.ok) return down;
    const maxA = BigInt(e.maxA);
    const maxB = BigInt(e.maxB);
    const inA = sim.reserveDelta.a;
    const inB = sim.reserveDelta.b;
    if (inA < 0n || inB < 0n || inA > maxA || inB > maxB || inA + inB === 0n) return down;
    const planned = new Map([[e.tokenA.mint, maxA], [e.tokenB.mint, maxB]]);
    for (const [mint, delta] of sim.tokenDelta) {
      if (mint === SOL_MINT) continue; // wrapped and unwrapped within the transaction
      if (delta > 0n || -delta > (planned.get(mint) ?? 0n)) return down;
    }
    const solSide = planned.get(SOL_MINT) ?? 0n;
    if (-sim.lamportsDelta > solSide + verdict.networkFeeLamports + TOKEN_ACCOUNT_RENT_MAX_LAMPORTS * 3n) return down;

    const now = deps.now ?? Date.now;
    const priceOf = async (mint: string): Promise<number | null> => {
      if (!deps.tokenUsdPrice) return null;
      try {
        const price = await Promise.race([deps.tokenUsdPrice(mint), new Promise<null>((r) => setTimeout(() => r(null), PRICE_TIMEOUT_MS))]);
        return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
      } catch {
        return null;
      }
    };
    const mints = [e.tokenA.mint, e.tokenB.mint];
    const [solPriceUsd, priceA, priceB] = await Promise.all([priceOf(SOL_MINT), priceOf(mints[0]), priceOf(mints[1])]);
    const plan: MeteoraAddPlan = {
      ...built.quote,
      planId: deps.planId ? deps.planId() : `meteora-add-${now()}`,
      actionId: request.actionId,
      pool: e.pool,
      transactions: encoded,
      spend: [
        { mint: e.tokenA.mint, raw: inA.toString(), decimals: e.tokenA.decimals, priceUsd: priceA },
        { mint: e.tokenB.mint, raw: inB.toString(), decimals: e.tokenB.decimals, priceUsd: priceB },
      ],
      solPriceUsd,
      networkFeeLamports: verdict.networkFeeLamports.toString(),
      solDeltaLamports: sim.lamportsDelta.toString(),
      expectation: e,
      expiresAt: new Date(now() + METEORA_ADD_PLAN_TTL_MS).toISOString(),
      verificationVersion: METEORA_ADD_VERIFICATION_VERSION,
    };
    return { status: 200, body: plan };
  };
}
