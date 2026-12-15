/**
 * orcaAmounts — the amounts of an Orca Withdraw / Add, PURE (2026-12-15). The server plans with these; the browser
 * shows the same figures before a plan exists (orcaRowAmounts); the fixtures pin them. No RPC, no WASM
 * (wallet/orcaMath).
 *
 *   orcaWithdrawLiquidity   a share (basis points) of a position's liquidity; 10,000 = all of it.
 *   orcaWithdrawQuote       what that share pays per token at the pool's price, and the floors a plan carries.
 *   orcaAddSides            which tokens the range takes now: both in range, one outside it.
 *   orcaAddQuote            an Add from ONE typed amount (the other follows) or Max, within the caller's limits.
 */
import {
  orcaDecreaseLiquidityQuote, orcaIncreaseLiquidityQuoteA, orcaIncreaseLiquidityQuoteB, orcaPositionRange, type OrcaIncreaseQuote, type OrcaRange,
} from "../../wallet/orcaMath";
import { ORCA_SLIPPAGE_BPS, ORCA_WITHDRAW_ALL_BPS, type OrcaAddSides } from "./orcaContracts";

const BPS = 10_000n;
const U64_MAX = 18_446_744_073_709_551_615n;

/** PURE. `bps` of a position's liquidity, rounded down; all of it at 10,000. Null for a share that is not one. */
export function orcaWithdrawLiquidity(liquidity: bigint, bps: number): bigint | null {
  if (!Number.isInteger(bps) || bps < 1 || bps > ORCA_WITHDRAW_ALL_BPS || liquidity < 0n) return null;
  return bps === ORCA_WITHDRAW_ALL_BPS ? liquidity : (liquidity * BigInt(bps)) / BPS;
}

export interface OrcaWithdrawQuote {
  liquidity: bigint;
  /** What the share pays at the pool's price now (fees not included). */
  estA: bigint;
  estB: bigint;
  /** The floors: the estimate less ORCA_SLIPPAGE_BPS. */
  minA: bigint;
  minB: bigint;
}

/** PURE. What `bps` of the position pays out and the floors its plan carries. Null when the share or range is unusable. */
export function orcaWithdrawQuote(p: { liquidity: bigint; sqrtPrice: bigint; tickLower: number; tickUpper: number }, bps: number, slippageBps: number = ORCA_SLIPPAGE_BPS): OrcaWithdrawQuote | null {
  const liquidity = orcaWithdrawLiquidity(p.liquidity, bps);
  if (liquidity == null || orcaPositionRange(p.sqrtPrice, p.tickLower, p.tickUpper) == null) return null;
  try {
    const q = orcaDecreaseLiquidityQuote(liquidity, slippageBps, p.sqrtPrice, p.tickLower, p.tickUpper);
    return { liquidity, estA: q.tokenEstA, estB: q.tokenEstB, minA: q.tokenMinA, minB: q.tokenMinB };
  } catch {
    return null;
  }
}

/** PURE. Which tokens an Add takes: below the range only token A, above it only token B, inside it both. */
export function orcaAddSides(range: OrcaRange): OrcaAddSides {
  return range === "below" ? "a_only" : range === "above" ? "b_only" : "both";
}

export type OrcaAddQuoteError = "wrong_side" | "over_limit" | "nothing_to_add" | "invalid_position";

export interface OrcaAddAmounts {
  sides: OrcaAddSides;
  range: OrcaRange;
  /** The liquidity the instruction adds. 0n only for a Max quote with nothing spare. */
  liquidity: bigint;
  /** The estimate per token; the typed side is exactly what was typed. */
  amountA: bigint;
  amountB: bigint;
  /** The caps: the estimate plus the tolerance, never above the limits. */
  maxA: bigint;
  maxB: bigint;
}

export type OrcaAddQuoteResult = { ok: true; quote: OrcaAddAmounts } | { ok: false; error: OrcaAddQuoteError; /** over_limit: the token that ran over. */ side?: "a" | "b" };

export interface OrcaAddQuoteInput {
  sqrtPrice: bigint;
  tickLower: number;
  tickUpper: number;
  input: { side: "a" | "b"; raw: bigint } | { max: true };
  /** The most of each token that may go in (spare funds). Never exceeded — by the estimate or by the cap. */
  limits: { a: bigint; b: bigint };
  slippageBps?: number;
}

/** The largest estimate whose cap (estimate + tolerance, rounded up) still fits the limit. */
function estimateUnderCap(limit: bigint, slippageBps: number): bigint {
  return (limit * BPS) / (BPS + BigInt(slippageBps));
}

/**
 * PURE. An Add's amounts.
 *   - One typed amount: the liquidity it buys at the pool's price (core's increaseLiquidityQuoteA / B), the other
 *     token's amount from that liquidity. A side the range does not take → wrong_side; an amount above its limit, or
 *     whose other side is → over_limit (naming the side); too little to buy any liquidity → nothing_to_add.
 *   - Max: the largest add whose CAPS fit both limits — token A leads when token B's limit covers it, else token B.
 *     Nothing spare → an OK quote of zeros (the dialog says which token is missing); a plan of it is refused.
 *   - Caps = estimate + ORCA_SLIPPAGE_BPS, cut to the limit: the wallet never puts in more than its spare funds, even
 *     when the price moves against the estimate.
 */
export function orcaAddQuote(i: OrcaAddQuoteInput): OrcaAddQuoteResult {
  const slippage = i.slippageBps ?? ORCA_SLIPPAGE_BPS;
  const range = orcaPositionRange(i.sqrtPrice, i.tickLower, i.tickUpper);
  if (range == null) return { ok: false, error: "invalid_position" };
  const sides = orcaAddSides(range);
  const limitA = i.limits.a < 0n ? 0n : i.limits.a;
  const limitB = i.limits.b < 0n ? 0n : i.limits.b;
  const takesA = sides !== "b_only";
  const takesB = sides !== "a_only";
  const min = (x: bigint, y: bigint) => (x < y ? x : y);
  const quoteFrom = (side: "a" | "b", raw: bigint): OrcaIncreaseQuote | null => {
    try {
      return side === "a" ? orcaIncreaseLiquidityQuoteA(raw, slippage, i.sqrtPrice, i.tickLower, i.tickUpper) : orcaIncreaseLiquidityQuoteB(raw, slippage, i.sqrtPrice, i.tickLower, i.tickUpper);
    } catch {
      return null;
    }
  };
  const zeros: OrcaAddAmounts = { sides, range, liquidity: 0n, amountA: 0n, amountB: 0n, maxA: 0n, maxB: 0n };
  /** A lead amount → the amounts and caps, or which side ran over. */
  const from = (side: "a" | "b", raw: bigint): OrcaAddQuoteResult => {
    if (raw <= 0n || raw > U64_MAX) return { ok: false, error: "nothing_to_add" };
    if (raw > (side === "a" ? limitA : limitB)) return { ok: false, error: "over_limit", side };
    const q = quoteFrom(side, raw);
    if (q == null || q.liquidityDelta === 0n) return { ok: false, error: "nothing_to_add" };
    // The typed side shows what was typed (the liquidity it buys needs that much or a base unit less).
    const amountA = side === "a" ? raw : q.tokenEstA;
    const amountB = side === "b" ? raw : q.tokenEstB;
    if (amountA > limitA) return { ok: false, error: "over_limit", side: "a" };
    if (amountB > limitB) return { ok: false, error: "over_limit", side: "b" };
    const capA = takesA ? min(q.tokenMaxA > amountA ? q.tokenMaxA : amountA, limitA) : 0n;
    const capB = takesB ? min(q.tokenMaxB > amountB ? q.tokenMaxB : amountB, limitB) : 0n;
    return { ok: true, quote: { sides, range, liquidity: q.liquidityDelta, amountA: takesA ? amountA : 0n, amountB: takesB ? amountB : 0n, maxA: capA, maxB: capB } };
  };

  if (!("max" in i.input)) {
    const { side, raw } = i.input;
    if ((side === "a" && !takesA) || (side === "b" && !takesB)) return { ok: false, error: "wrong_side" };
    return from(side, raw);
  }
  // Max.
  const leadA = estimateUnderCap(limitA, slippage);
  const leadB = estimateUnderCap(limitB, slippage);
  if (sides === "a_only") { const r = from("a", leadA); return r.ok ? r : { ok: true, quote: zeros }; }
  if (sides === "b_only") { const r = from("b", leadB); return r.ok ? r : { ok: true, quote: zeros }; }
  const byA = leadA > 0n ? quoteFrom("a", leadA) : null;
  if (byA != null && byA.liquidityDelta > 0n && byA.tokenMaxB <= limitB) {
    const r = from("a", leadA);
    if (r.ok) return r;
  }
  const byB = leadB > 0n ? quoteFrom("b", leadB) : null;
  if (byB != null && byB.liquidityDelta > 0n && byB.tokenMaxA <= limitA) {
    const r = from("b", leadB);
    if (r.ok) return r;
  }
  return { ok: true, quote: zeros };
}
