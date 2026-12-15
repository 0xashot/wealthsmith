/**
 * orcaApi — the browser's half of an Orca Withdraw / Add (2026-12-15, orcaExecutionDecision).
 *
 *   fetchOrcaWithdraw / fetchOrcaAdd   POST /api/orca-execute (same server as the other execution routes), shape-checked;
 *                                      the server's refusals mapped to our own keys.
 *   checkOrcaAddQuote                  a quote is for what was asked: this position, the row's own two tokens, within
 *                                      the limits (the caps too), the typed amount kept — and its caps and liquidity
 *                                      no more than the BROWSER's own math gives for that amount (orcaMath, the row's
 *                                      range and price as last read).
 *   checkOrcaPlan                      BEFORE THE WALLET IS ASKED: the plan is for what was asked (this wallet, this
 *                                      position, this action, this share or these caps), about the ROW's own position —
 *                                      its NFT, its pool, its two tokens, its range — and its one transaction passes the
 *                                      rule set the server ran (orcaVerification) — again, here.
 *
 * The amount fields reuse Meteora's helpers unchanged (parseTokenInput, rawToDisplayInput, withdrawPercentToBps …).
 */
import { resolveLendApiBase } from "../lendExecution/lendExecutionClient";
import type { OrcaPositionIdentity } from "../../wallet/walletPosition";
import {
  ORCA_EXECUTE_ROUTE, ORCA_MAX_TRANSACTIONS, ORCA_SLIPPAGE_BPS, ORCA_WITHDRAW_ALL_BPS,
  type OrcaAddQuote, type OrcaAddRequest, type OrcaPlan, type OrcaRequest, type OrcaToken, type OrcaWithdrawRequest,
} from "./orcaContracts";
import { verifyOrcaPlan } from "./orcaVerification";
import { orcaWithdrawLiquidity } from "./orcaAmounts";
import { orcaRowWithdrawQuote } from "./orcaRowAmounts";
import { orcaIncreaseLiquidityQuoteA, orcaIncreaseLiquidityQuoteB, orcaMaxWithSlippage } from "../../wallet/orcaMath";

/** What can come back instead of a plan or a quote — the server's 422 reasons, and our own. */
export type OrcaClientError =
  | "disabled" | "no_position" | "bundled" | "locked" | "nft_outside_wallet_account" | "unsupported_token" | "rewards_do_not_fit"
  | "nothing_to_withdraw" | "over_limit" | "wrong_side" | "nothing_to_add" | "price_moved" | "not_enough_funds" | "simulation_failed"
  | "unavailable" | "rejected_request" | "invalid_answer" | "aborted";

/** The server's 422 reasons, kept as they are. */
export const ORCA_REFUSALS: readonly OrcaClientError[] = [
  "no_position", "bundled", "locked", "nft_outside_wallet_account", "unsupported_token", "rewards_do_not_fit", "nothing_to_withdraw",
  "over_limit", "wrong_side", "nothing_to_add", "price_moved", "not_enough_funds", "simulation_failed",
];

type OrcaClientFailure = { ok: false; error: OrcaClientError; /** over_limit: the token that ran over. */ side?: "a" | "b" };
export type OrcaPlanResult = { ok: true; plan: OrcaPlan } | OrcaClientFailure;
export type OrcaQuoteResult = { ok: true; quote: OrcaAddQuote } | OrcaClientFailure;

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isRaw = (v: unknown): v is string => typeof v === "string" && /^[0-9]{1,40}$/.test(v);
const isSigned = (v: unknown): v is string => typeof v === "string" && /^-?[0-9]{1,30}$/.test(v);
const isToken = (t: Partial<OrcaToken> | null | undefined): boolean => t != null && isStr(t.mint) && isStr(t.program) && typeof t.decimals === "number";
const isPrice = (v: unknown): boolean => v === null || typeof v === "number";

/** PURE. Every field of a quote the app reads, present and of the right kind. */
export function validateOrcaQuoteShape(body: unknown): boolean {
  const q = body as Partial<OrcaAddQuote> | null;
  if (q == null || typeof q !== "object") return false;
  if (!isStr(q.position) || !isToken(q.tokenA) || !isToken(q.tokenB)) return false;
  if (q.sides !== "both" && q.sides !== "a_only" && q.sides !== "b_only") return false;
  return isRaw(q.amountA) && isRaw(q.amountB) && isRaw(q.maxA) && isRaw(q.maxB) && isRaw(q.liquidity);
}

/** PURE. Every field of a plan the app reads, present and of the right kind. */
export function validateOrcaPlanShape(body: unknown): boolean {
  const p = body as Partial<OrcaPlan> | null;
  if (p == null || typeof p !== "object") return false;
  if (!isStr(p.planId) || !isStr(p.actionId) || !isStr(p.position) || !isStr(p.whirlpool) || !isStr(p.expiresAt) || !isStr(p.verificationVersion)) return false;
  if (p.action !== "withdraw" && p.action !== "add") return false;
  if (!Array.isArray(p.transactions) || p.transactions.length !== ORCA_MAX_TRANSACTIONS || !p.transactions.every(isStr)) return false;
  if (!(p.bps === null || (typeof p.bps === "number" && Number.isInteger(p.bps))) || typeof p.closes !== "boolean") return false;
  if (!Array.isArray(p.receive) || !p.receive.every((r) => isStr(r?.mint) && isRaw(r?.raw) && typeof r?.decimals === "number" && isPrice(r?.priceUsd) && (r?.kind === "pool_token" || r?.kind === "reward"))) return false;
  if (!(p.fees === null || (p.fees != null && isRaw(p.fees.a) && isRaw(p.fees.b)))) return false;
  if (!(p.quote === null || validateOrcaQuoteShape(p.quote))) return false;
  if (!Array.isArray(p.spend) || !p.spend.every((s) => isStr(s?.mint) && isRaw(s?.raw) && typeof s?.decimals === "number" && isPrice(s?.priceUsd))) return false;
  if (p.range !== "in" && p.range !== "below" && p.range !== "above") return false;
  if (!isPrice(p.solPriceUsd) || !isRaw(p.networkFeeLamports) || !isSigned(p.solDeltaLamports)) return false;
  const e = p.expectation;
  if (e == null || typeof e !== "object") return false;
  if (!isStr(e.walletPublicKey) || !isStr(e.position) || !isStr(e.positionMint) || !isStr(e.positionMintProgram) || !isStr(e.whirlpool)) return false;
  if (!isToken(e.tokenA) || !isToken(e.tokenB) || !isStr(e.vaultA) || !isStr(e.vaultB) || !isRaw(e.liquidity)) return false;
  if (typeof e.tickLower !== "number" || typeof e.tickUpper !== "number" || typeof e.tickSpacing !== "number") return false;
  if (e.action !== "withdraw" && e.action !== "add") return false;
  const w = e.withdraw, a = e.add;
  if (!(w === null || (w != null && typeof w.bps === "number" && typeof w.closes === "boolean" && isRaw(w.minA) && isRaw(w.minB) && Array.isArray(w.rewards)
    && w.rewards.every((r) => typeof r?.index === "number" && isStr(r?.mint) && isStr(r?.program) && isStr(r?.vault) && typeof r?.decimals === "number")))) return false;
  return a === null || (a != null && isRaw(a.maxA) && isRaw(a.maxB));
}

/** What goes to the server: the position, the action, the wallet — and the share, or one amount and the limits. Never a destination. */
function bodyOf(request: OrcaRequest): Record<string, unknown> {
  const base = { actionId: request.actionId, walletPublicKey: request.walletPublicKey, position: request.position, action: request.action };
  if (request.action === "withdraw") return { ...base, bps: request.bps };
  return {
    ...base, mode: request.mode,
    input: "max" in request.input ? { max: true } : { side: request.input.side, raw: request.input.raw },
    limits: { a: request.limits.a, b: request.limits.b },
  };
}

type FetchOptions = { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string };

async function post(request: OrcaRequest, opts: FetchOptions): Promise<{ ok: true; json: unknown } | OrcaClientFailure> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  try {
    res = await fetchImpl(`${base}${ORCA_EXECUTE_ROUTE}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(bodyOf(request)),
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return { ok: false, error: "aborted" };
    return { ok: false, error: "unavailable" };
  }
  if (res.status === 503 || res.status === 422) {
    let body: { error?: unknown; side?: unknown } | null = null;
    try { body = (await res.json()) as { error?: unknown; side?: unknown }; } catch { body = null; }
    const reason = body?.error;
    if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : "unavailable" };
    if (!ORCA_REFUSALS.includes(reason as OrcaClientError)) return { ok: false, error: "unavailable" };
    const side = body?.side === "a" || body?.side === "b" ? body.side : undefined;
    return { ok: false, error: reason as OrcaClientError, ...(reason === "over_limit" && side ? { side } : {}) };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  try { return { ok: true, json: await res.json() }; } catch { return { ok: false, error: "invalid_answer" }; }
}

/** A Withdraw's plan: this share of the position (10,000 = all, which also closes it). */
export async function fetchOrcaWithdraw(request: OrcaWithdrawRequest, opts: FetchOptions = {}): Promise<OrcaPlanResult> {
  const res = await post(request, opts);
  if (!res.ok) return res;
  return validateOrcaPlanShape(res.json) ? { ok: true, plan: res.json as OrcaPlan } : { ok: false, error: "invalid_answer" };
}

/** An Add: the amounts only (mode "quote"), or the plan (mode "plan"). */
export async function fetchOrcaAdd(request: OrcaAddRequest, opts: FetchOptions = {}): Promise<OrcaQuoteResult | OrcaPlanResult> {
  const res = await post(request, opts);
  if (!res.ok) return res;
  if (request.mode === "plan") return validateOrcaPlanShape(res.json) ? { ok: true, plan: res.json as OrcaPlan } : { ok: false, error: "invalid_answer" };
  return validateOrcaQuoteShape(res.json) ? { ok: true, quote: res.json as OrcaAddQuote } : { ok: false, error: "invalid_answer" };
}

const sameToken = (t: OrcaToken, row: OrcaPositionIdentity["tokenA"]) => t.mint === row.mint && t.program === row.program && t.decimals === row.decimals;
const big = (s: string): bigint | null => (/^[0-9]{1,40}$/.test(s) ? BigInt(s) : null);

/**
 * ADD — how far the pool's PRICE may have moved since the row was read, in basis points of the price (2%), before the
 * browser stops trusting a server's Add figures.
 *
 * Why a tolerance on the PRICE and not on the amounts: in a concentrated range the second token's amount and the
 * liquidity are very sensitive to the price (in a ±10% range a 0.2% price move already changes the liquidity one
 * typed amount buys by several percent), so a flat "a few percent of the amount" would refuse honest plans whenever
 * the row was a minute old. Instead the browser quotes the typed amount itself (orcaMath) at the row's price AND at
 * that price moved by this much in the direction that makes the add larger, and takes the larger figures as the bound.
 * 2%: the row is read when the portfolio loads and SOL-class pairs rarely move that far within the minutes a dialog
 * is open; a server answering beyond it is refused (the dialog says the check failed; a refresh re-reads the price).
 * What a server can still do inside the bound is limited to what a real 2% price move would do.
 */
export const ORCA_ADD_PRICE_DRIFT_BPS = 200;

/**
 * WITHDRAW — the least the plan's two floors may be worth, valued at the row's price, against the browser's own
 * estimate of the share (orcaRowWithdrawQuote), in basis points: 97%. An honest plan's floors are the estimate less
 * ORCA_SLIPPAGE_BPS (99%); the other 2% is room for the price having moved since the row was read (the VALUE of what
 * a share pays changes only slightly with the price, unlike its split between the two tokens).
 */
export const ORCA_WITHDRAW_FLOOR_MIN_BPS = 9_700;

/**
 * PURE. The most an Add led by `raw` of one side may be, by the browser's own math from the row's range and price:
 * the liquidity that amount buys and the caps (estimate plus ORCA_SLIPPAGE_BPS) of both tokens — the larger of the
 * figures at the row's price and at that price moved ORCA_ADD_PRICE_DRIFT_BPS the way that makes the add larger
 * (token A leads: up; token B leads: down). Null when the range does not take that side at either price.
 */
function orcaAddBound(side: "a" | "b", raw: bigint, identity: OrcaPositionIdentity): { liquidity: bigint; maxA: bigint; maxB: bigint; open: boolean } | null {
  const price = big(identity.sqrtPrice);
  if (price == null || price === 0n || raw <= 0n) return null;
  // The sqrt price moves half as far as the price: ±(drift / 2), written over 20,000.
  const drift = BigInt(ORCA_ADD_PRICE_DRIFT_BPS);
  const moved = side === "a" ? (price * (20_000n + drift)) / 20_000n : (price * (20_000n - drift)) / 20_000n;
  let bound: { liquidity: bigint; maxA: bigint; maxB: bigint; open: boolean } | null = null;
  for (const at of [price, moved]) {
    let got = false;
    try {
      const q = (side === "a" ? orcaIncreaseLiquidityQuoteA : orcaIncreaseLiquidityQuoteB)(raw, ORCA_SLIPPAGE_BPS, at, identity.tickLower, identity.tickUpper);
      if (q.liquidityDelta !== 0n) {
        got = true;
        const larger = (x: bigint, y: bigint) => (x > y ? x : y);
        bound = bound == null ? { liquidity: q.liquidityDelta, maxA: q.tokenMaxA, maxB: q.tokenMaxB, open: false }
          : { liquidity: larger(bound.liquidity, q.liquidityDelta), maxA: larger(bound.maxA, q.tokenMaxA), maxB: larger(bound.maxB, q.tokenMaxB), open: bound.open };
      }
    } catch {
      // Past what the program can hold at this price: no bound from it.
    }
    // AMENDED 2026-12-15 (verification of review finding 1): the row's price takes this side but the moved price has
    // left the range. Towards that edge the liquidity one typed amount buys grows without limit, so no finite figure
    // bounds an honest answer there — the bound is OPEN, and the caller falls back to the rules that always hold.
    if (at === moved && !got && bound != null) bound = { ...bound, open: true };
  }
  return bound;
}

/**
 * PURE. A quote is for what was asked: this position, the row's own two tokens (in the pool's order), nothing above
 * the limits — neither the amounts nor the caps the instruction would carry — and the typed amount kept as typed.
 *
 * AND IT IS NO LARGER THAN WHAT WAS ASKED FOR (2026-12-15): the server states the caps and the liquidity, and the
 * wallet would sign them, so the browser bounds them itself —
 *   - each cap ≤ its own amount plus ORCA_SLIPPAGE_BPS, rounded up (for the typed side: the typed amount plus 1%);
 *   - one typed amount: the liquidity and the OTHER token's cap ≤ the browser's own quote of that amount (orcaAddBound);
 *   - Max (the limits are what was asked for): the liquidity ≤ what the quote's own amounts buy by the same math.
 */
export function checkOrcaAddQuote(quote: OrcaAddQuote, request: OrcaAddRequest, identity: OrcaPositionIdentity): boolean {
  if (quote.position !== request.position || request.position !== identity.position) return false;
  if (!sameToken(quote.tokenA, identity.tokenA) || !sameToken(quote.tokenB, identity.tokenB)) return false;
  const [amountA, amountB, maxA, maxB, limitA, limitB] = [quote.amountA, quote.amountB, quote.maxA, quote.maxB, request.limits.a, request.limits.b].map(big);
  if (amountA == null || amountB == null || maxA == null || maxB == null || limitA == null || limitB == null) return false;
  if (maxA > limitA || maxB > limitB || amountA > maxA || amountB > maxB) return false;
  // A side the range does not take carries nothing.
  if ((quote.sides === "a_only" && (amountB !== 0n || maxB !== 0n)) || (quote.sides === "b_only" && (amountA !== 0n || maxA !== 0n))) return false;
  if (!("max" in request.input) && (request.input.side === "a" ? quote.amountA : quote.amountB) !== request.input.raw) return false;
  // Each cap is its amount plus the tolerance at most — never the whole limit behind a small amount.
  const liquidity = big(quote.liquidity);
  if (liquidity == null) return false;
  try {
    if (maxA > orcaMaxWithSlippage(amountA, ORCA_SLIPPAGE_BPS) || maxB > orcaMaxWithSlippage(amountB, ORCA_SLIPPAGE_BPS)) return false;
  } catch {
    return false;
  }
  if (!("max" in request.input)) {
    // One typed amount: the other token's cap and the liquidity follow from it, by the browser's own math.
    const side = request.input.side;
    const bound = orcaAddBound(side, side === "a" ? amountA : amountB, identity);
    if (bound == null) return false;
    // Within ORCA_ADD_PRICE_DRIFT_BPS of the range's edge the bound is open (orcaAddBound): refusing on the row's price
    // alone refused every honest plan whose price had moved at all that way. What still holds there: the typed amount
    // is as typed, each cap is its own SHOWN amount plus 1% at most, nothing exceeds the spare-funds limits, and the
    // program itself refuses a liquidity those caps cannot pay for — so the wallet can never spend more than the two
    // amounts the review shows, plus 1%.
    if (!bound.open) {
      if (liquidity > bound.liquidity) return false;
      if (side === "a" ? maxB > bound.maxB : maxA > bound.maxA) return false;
    }
  } else {
    // Max: the amounts may reach the limits (that is what was asked); the liquidity must be what those amounts buy.
    const byA = orcaAddBound("a", amountA, identity)?.liquidity ?? 0n;
    const byB = orcaAddBound("b", amountB, identity)?.liquidity ?? 0n;
    if (liquidity > (byA > byB ? byA : byB)) return false;
  }
  return true;
}

/**
 * PURE. The plan is the one asked for, about the row's own position, and passes the rule set here too. Anything
 * else → false: the wallet is never asked.
 */
export function checkOrcaPlan(plan: OrcaPlan, request: OrcaRequest, identity: OrcaPositionIdentity): boolean {
  const e = plan.expectation;
  // Echoes what was asked: this wallet, this position, this action.
  if (e.walletPublicKey !== request.walletPublicKey || e.position !== request.position || e.action !== request.action) return false;
  if (plan.actionId !== request.actionId || plan.action !== request.action || plan.position !== request.position) return false;
  // …and it is the ROW's position: its account, its NFT, its pool, its two tokens, its range. The rules derive every
  // other account (the wallet's token accounts, the tick arrays) from these.
  if (request.position !== identity.position || e.positionMint !== identity.positionMint || e.whirlpool !== identity.whirlpool || plan.whirlpool !== identity.whirlpool) return false;
  if (identity.positionMintProgram != null && e.positionMintProgram !== identity.positionMintProgram) return false;
  if (!sameToken(e.tokenA, identity.tokenA) || !sameToken(e.tokenB, identity.tokenB)) return false;
  if (e.tickLower !== identity.tickLower || e.tickUpper !== identity.tickUpper || e.tickSpacing !== identity.tickSpacing) return false;
  // A locked or bundled position is never acted on here.
  if (identity.locked || identity.bundled) return false;
  const liquidity = big(e.liquidity);
  if (liquidity == null) return false;
  const poolMints = [e.tokenA.mint, e.tokenB.mint];

  if (request.action === "withdraw") {
    const w = e.withdraw;
    const closes = request.bps === ORCA_WITHDRAW_ALL_BPS;
    if (w == null || e.add != null || plan.quote != null || plan.spend.length > 0) return false;
    if (w.bps !== request.bps || plan.bps !== request.bps || w.closes !== closes || plan.closes !== closes) return false;
    // Never more of the position than the share asked for, by the row's own liquidity.
    const rowLiquidity = big(identity.liquidity);
    const share = rowLiquidity == null ? null : orcaWithdrawLiquidity(rowLiquidity, request.bps);
    if (share == null || liquidity > share) return false;
    // The floors are there: liquidity never leaves with both floors at nothing.
    const minA = big(w.minA), minB = big(w.minB);
    if (minA == null || minB == null || (liquidity > 0n && minA === 0n && minB === 0n)) return false;
    // …and they are worth what the share is: valued at the row's price (token A × price + token B, kept exact as
    // A × sqrtPrice² + B × 2^128), the two floors are at least ORCA_WITHDRAW_FLOOR_MIN_BPS of the browser's own estimate.
    const own = orcaRowWithdrawQuote(identity, request.bps);
    const sqrtPrice = big(identity.sqrtPrice);
    if (own == null || sqrtPrice == null) return false;
    const worth = (tokenA: bigint, tokenB: bigint) => tokenA * sqrtPrice * sqrtPrice + (tokenB << 128n);
    if (worth(minA, minB) * 10_000n < worth(own.estA, own.estB) * BigInt(ORCA_WITHDRAW_FLOOR_MIN_BPS)) return false;
    // A partial withdrawal collects no rewards.
    if (!closes && w.rewards.length > 0) return false;
    // What it pays: the pool's two tokens, once each, in the pool's order; then only rewards the plan collects.
    const pool = plan.receive.filter((r) => r.kind === "pool_token");
    if (pool.length !== 2 || pool[0].mint !== poolMints[0] || pool[1].mint !== poolMints[1]) return false;
    if (pool[0].decimals !== e.tokenA.decimals || pool[1].decimals !== e.tokenB.decimals) return false;
    if (!plan.receive.filter((r) => r.kind === "reward").every((r) => w.rewards.some((x) => x.mint === r.mint && x.decimals === r.decimals))) return false;
  } else {
    const a = e.add;
    if (a == null || e.withdraw != null || plan.quote == null || plan.receive.length > 0 || plan.bps !== null || plan.closes) return false;
    if (request.mode !== "plan" || !checkOrcaAddQuote(plan.quote, request, identity)) return false;
    // The instruction carries exactly the quote's caps and liquidity — which checkOrcaAddQuote has just bounded
    // against the amount asked for, by the browser's own math.
    if (a.maxA !== plan.quote.maxA || a.maxB !== plan.quote.maxB || e.liquidity !== plan.quote.liquidity || liquidity === 0n) return false;
    // What the review shows going in: only the pool's tokens, never above the caps.
    for (const s of plan.spend) {
      const cap = s.mint === poolMints[0] ? big(a.maxA) : s.mint === poolMints[1] ? big(a.maxB) : null;
      const raw = big(s.raw);
      if (cap == null || raw == null || raw > cap) return false;
    }
    if (plan.spend.length === 0 || new Set(plan.spend.map((s) => s.mint)).size !== plan.spend.length) return false;
  }

  const verdict = verifyOrcaPlan(plan.transactions, e);
  return verdict.ok && verdict.closes === plan.closes && verdict.rewards === (e.withdraw ? e.withdraw.rewards.length : 0)
    && verdict.networkFeeLamports.toString() === plan.networkFeeLamports;
}
