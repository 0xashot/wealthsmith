/**
 * meteoraAddApi — the browser's half of a Meteora Add (2026-12-12).
 *
 *   meteoraAddLimits      the most the wallet may put in, per token — SPARE FUNDS ONLY (Ashot, 2026-12-12): USDC above
 *                         the Safety Buffer (none when the buffer can't be sized), SOL less the 0.1 SOL fee reserve,
 *                         any other token its wallet balance.
 *   fetchMeteoraAdd       POST /api/meteora-add — a quote (the other amount follows; Max) or a plan — shape-checked.
 *   checkMeteoraAddPlan   BEFORE THE WALLET IS ASKED: the plan is for what was asked (this wallet, this position, these
 *                         limits, the typed amount), its tokens are the row's own two, and its transaction passes the
 *                         rule set the server ran (meteoraAddVerification) — again, here.
 *   parseTokenInput       the amount fields: a token amount as typed → raw base units.
 */
import { resolveLendApiBase } from "../lendExecution/lendExecutionClient";
import { STAKE_ENTRY_FEE_RESERVE_LAMPORTS } from "../stakeExecution/stakeAmountEntry";
import type { WalletPosition } from "../../wallet/walletPosition";
import { METEORA_ADD_ROUTE, type MeteoraAddPlan, type MeteoraAddQuote, type MeteoraAddRequest } from "./meteoraAddContracts";
import { verifyMeteoraAddPlan } from "./meteoraAddVerification";

const WSOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type MeteoraAddClientError =
  | "disabled" | "no_position" | "over_limit" | "wrong_side" | "nothing_to_add" | "unavailable" | "rejected_request" | "invalid_answer" | "aborted";

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isRaw = (v: unknown): v is string => typeof v === "string" && /^-?[0-9]+$/.test(v);

/** The wallet's own balance of a token (raw): direct balances of the exact mint; SOL is the native balance. */
export function walletRawOf(positions: readonly WalletPosition[], mint: string): bigint {
  let raw = 0n;
  for (const p of positions) {
    const own = mint === WSOL_MINT ? p.type === "native" : p.mint === mint && p.type === "token" && p.detection === "direct_wallet_balance";
    if (!own) continue;
    try { raw += BigInt(p.amount); } catch { /* malformed base units → ignore */ }
  }
  return raw;
}

/** PURE. The most each side may put in — spare funds only. `aboveBufferRaw`: the wallet's USDC above the Safety Buffer (null = not known → none). */
export function meteoraAddLimits(mints: readonly [string, string], positions: readonly WalletPosition[], aboveBufferRaw: string | null): { a: string; b: string } {
  const spare = (mint: string): bigint => {
    const held = walletRawOf(positions, mint);
    if (mint === WSOL_MINT) return held > STAKE_ENTRY_FEE_RESERVE_LAMPORTS ? held - STAKE_ENTRY_FEE_RESERVE_LAMPORTS : 0n;
    if (mint === USDC_MINT) {
      const above = aboveBufferRaw != null && /^[0-9]+$/.test(aboveBufferRaw) ? BigInt(aboveBufferRaw) : 0n;
      return above < held ? above : held;
    }
    return held;
  };
  return { a: spare(mints[0]).toString(), b: spare(mints[1]).toString() };
}

/** PURE. A token amount as typed ("1.25") → raw base units, or null when it is not a usable amount. */
export function parseTokenInput(text: string, decimals: number): bigint | null {
  if (!/^[0-9]+(\.[0-9]*)?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  if (frac.length > decimals) return null;
  const raw = BigInt(whole + frac.padEnd(decimals, "0"));
  return raw > 0n ? raw : null;
}

/** PURE. The amount field: digits and one decimal point, at most `decimals` decimals. */
export function sanitizeTokenInput(input: string, decimals: number): string {
  const cleaned = input.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length > 0 ? `${whole}.${rest.join("").slice(0, decimals)}` : whole;
}

/** PURE. Raw base units → the text a field shows ("0.05"), trailing zeros dropped. */
export function rawToInput(raw: string | bigint, decimals: number): string {
  const s = BigInt(raw).toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

const STABLE_MINTS = new Set([USDC_MINT, "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
/**
 * PURE. Raw → the text a field SHOWS, rounded DOWN (Ashot, 2026-12-12: "0.724999999" was noise): cents for USDC / USDT,
 * 4 decimals for anything else. Never more than the raw amount.
 */
export function rawToDisplayInput(raw: string | bigint, decimals: number, mint: string): string {
  const places = Math.min(decimals, STABLE_MINTS.has(mint) ? 2 : 4);
  const step = 10n ** BigInt(decimals - places);
  return rawToInput((BigInt(raw) / step) * step, decimals);
}

export function validateMeteoraAddQuoteShape(body: unknown): boolean {
  const q = body as Partial<MeteoraAddQuote> | null;
  if (q == null || typeof q !== "object") return false;
  if ((q.poolType !== "dlmm" && q.poolType !== "damm_v2") || !isStr(q.position)) return false;
  if (q.sides !== "both" && q.sides !== "a_only" && q.sides !== "b_only") return false;
  if (!isRaw(q.amountA) || !isRaw(q.amountB)) return false;
  return [q.tokenA, q.tokenB].every((t) => isStr(t?.mint) && isStr(t?.program) && typeof t?.decimals === "number");
}

export function validateMeteoraAddPlanShape(body: unknown): boolean {
  const p = body as Partial<MeteoraAddPlan> | null;
  if (!validateMeteoraAddQuoteShape(body) || p == null) return false;
  if (!isStr(p.planId) || !isStr(p.actionId) || !isStr(p.pool) || !isStr(p.expiresAt) || !isStr(p.verificationVersion)) return false;
  if (!Array.isArray(p.transactions) || p.transactions.length !== 1 || !p.transactions.every(isStr)) return false;
  if (!Array.isArray(p.spend) || !p.spend.every((s) => isStr(s?.mint) && isRaw(s?.raw) && typeof s?.decimals === "number" && (s?.priceUsd === null || typeof s?.priceUsd === "number"))) return false;
  if (!(p.solPriceUsd === null || typeof p.solPriceUsd === "number") || !isRaw(p.networkFeeLamports) || !isRaw(p.solDeltaLamports)) return false;
  const e = p.expectation;
  return e != null && isStr(e.walletPublicKey) && isStr(e.position) && isStr(e.pool) && isRaw(e.maxA) && isRaw(e.maxB) && isStr(e.reserveA) && isStr(e.reserveB);
}

export type MeteoraAddQuoteResult = { ok: true; quote: MeteoraAddQuote } | { ok: false; error: MeteoraAddClientError };
export type MeteoraAddPlanResult = { ok: true; plan: MeteoraAddPlan } | { ok: false; error: MeteoraAddClientError };

/** POST the request; a quote or a plan back, shape-checked. */
export async function fetchMeteoraAdd(request: MeteoraAddRequest, opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string } = {}): Promise<MeteoraAddQuoteResult | MeteoraAddPlanResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  try {
    res = await fetchImpl(`${base}${METEORA_ADD_ROUTE}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actionId: request.actionId, walletPublicKey: request.walletPublicKey, poolType: request.poolType, position: request.position, mode: request.mode, input: request.input, limits: request.limits }),
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return { ok: false, error: "aborted" };
    return { ok: false, error: "unavailable" };
  }
  if (res.status === 503 || res.status === 422) {
    let reason: unknown = null;
    try { reason = ((await res.json()) as { error?: unknown })?.error; } catch { reason = null; }
    if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : "unavailable" };
    if (reason === "no_position" || reason === "over_limit" || reason === "wrong_side" || reason === "nothing_to_add") return { ok: false, error: reason };
    return { ok: false, error: "unavailable" };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  let json: unknown;
  try { json = await res.json(); } catch { return { ok: false, error: "invalid_answer" }; }
  if (request.mode === "plan") return validateMeteoraAddPlanShape(json) ? { ok: true, plan: json as MeteoraAddPlan } : { ok: false, error: "invalid_answer" };
  return validateMeteoraAddQuoteShape(json) ? { ok: true, quote: json as MeteoraAddQuote } : { ok: false, error: "invalid_answer" };
}

/** PURE. A quote is for what was asked: this position, the row's tokens, within the limits, the typed amount kept. */
export function checkMeteoraAddQuote(quote: MeteoraAddQuote, request: MeteoraAddRequest, rowMints: readonly string[]): boolean {
  if (quote.position !== request.position || quote.poolType !== request.poolType) return false;
  if (rowMints.length !== 2 || quote.tokenA.mint !== rowMints[0] || quote.tokenB.mint !== rowMints[1]) return false;
  if (BigInt(quote.amountA) > BigInt(request.limits.a) || BigInt(quote.amountB) > BigInt(request.limits.b)) return false;
  if (!("max" in request.input) && (request.input.side === "a" ? quote.amountA : quote.amountB) !== request.input.raw) return false;
  return true;
}

/**
 * PURE. The plan is the one asked for, about the row's own tokens, within the limits, and passes the rule set here
 * too. Anything else → false: the wallet is never asked.
 */
export function checkMeteoraAddPlan(plan: MeteoraAddPlan, request: MeteoraAddRequest, rowMints: readonly string[]): boolean {
  const e = plan.expectation;
  if (!checkMeteoraAddQuote(plan, request, rowMints)) return false;
  if (e.walletPublicKey !== request.walletPublicKey || e.position !== request.position || e.poolType !== request.poolType || plan.pool !== e.pool) return false;
  if (e.tokenA.mint !== plan.tokenA.mint || e.tokenB.mint !== plan.tokenB.mint || e.maxA !== plan.amountA || e.maxB !== plan.amountB) return false;
  if (!plan.spend.every((s) => s.mint === e.tokenA.mint || s.mint === e.tokenB.mint)) return false;
  return verifyMeteoraAddPlan(plan.transactions, e).ok;
}
