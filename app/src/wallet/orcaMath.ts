/**
 * orcaMath — Orca Whirlpool position math in plain bigint (2026-12-15). PURE: no RPC, no WASM, no imports.
 *
 * WHY NOT THE WASM. `@orca-so/whirlpools-core` is WebAssembly: its Node build opens a .wasm file next to itself, which
 * neither single-file server bundle carries, and its browser build is a top-level-await module the production host
 * has never loaded. The execution server, the browser's review screens, the fixtures and the reader all need the same
 * few formulas, so they are written out here once and held equal to core 2.0.0 by test: every tick's sqrt price
 * (all 887,273 of them) and 200,000 random cases per function — quotes, fees, rewards, range, and where core fails —
 * matched the WASM exactly on 2026-12-15 (`node scripts/orca-math-parity.mjs` runs the comparison again; run it
 * before changing this file or the installed core). The fixtures pin vectors taken from the WASM (ORX-3).
 *
 * The formulas are Orca's own (whirlpools rust-sdk/core: math/tick.rs, math/token.rs, quote/liquidity.rs,
 * quote/fees.rs). Prices are sqrt prices in Q64.64; amounts are token base units.
 */

export const ORCA_TICK_ARRAY_SIZE = 88;
export const ORCA_MIN_TICK_INDEX = -443636;
export const ORCA_MAX_TICK_INDEX = 443636;
const U64_MAX = (1n << 64n) - 1n;
const U128_MASK = (1n << 128n) - 1n;
const BPS = 10_000n;

const POSITIVE_TICK_FACTORS: readonly bigint[] = [
  79236085330515764027303304731n, 79244008939048815603706035061n, 79259858533276714757314932305n, 79291567232598584799939703904n,
  79355022692464371645785046466n, 79482085999252804386437311141n, 79736823300114093921829183326n, 80248749790819932309965073892n,
  81282483887344747381513967011n, 83390072131320151908154831281n, 87770609709833776024991924138n, 97234110755111693312479820773n,
  119332217159966728226237229890n, 179736315981702064433883588727n, 407748233172238350107850275304n, 2098478828474011932436660412517n,
  55581415166113811149459800483533n, 38992368544603139932233054999993551n,
];
const NEGATIVE_TICK_FACTORS: readonly bigint[] = [
  18444899583751176498n, 18443055278223354162n, 18439367220385604838n, 18431993317065449817n, 18417254355718160513n,
  18387811781193591352n, 18329067761203520168n, 18212142134806087854n, 17980523815641551639n, 17526086738831147013n,
  16651378430235024244n, 15030750278693429944n, 12247334978882834399n, 8131365268884726200n, 3584323654723342297n,
  696457651847595233n, 26294789957452057n, 37481735321082n,
];

/** PURE. A tick's sqrt price (Q64.64). Throws outside the program's tick range. */
export function orcaTickIndexToSqrtPrice(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < ORCA_MIN_TICK_INDEX || tick > ORCA_MAX_TICK_INDEX) throw new Error("tick out of range");
  if (tick >= 0) {
    let ratio = (tick & 1) !== 0 ? 79232123823359799118286999567n : 79228162514264337593543950336n;
    for (let i = 0; i < POSITIVE_TICK_FACTORS.length; i++) if ((tick & (2 << i)) !== 0) ratio = (ratio * POSITIVE_TICK_FACTORS[i]) >> 96n;
    return ratio >> 32n;
  }
  const abs = -tick;
  let ratio = (abs & 1) !== 0 ? 18445821805675392311n : 18446744073709551616n;
  for (let i = 0; i < NEGATIVE_TICK_FACTORS.length; i++) if ((abs & (2 << i)) !== 0) ratio = (ratio * NEGATIVE_TICK_FACTORS[i]) >> 64n;
  return ratio;
}

/** PURE. The first tick of the tick array that holds `tick` (floor to a multiple of 88 × spacing). */
export function orcaTickArrayStartIndex(tick: number, tickSpacing: number): number {
  const span = ORCA_TICK_ARRAY_SIZE * tickSpacing;
  return Math.floor(tick / span) * span;
}

export type OrcaRange = "in" | "below" | "above";

/**
 * PURE. Where the pool's price sits against a position's range — core's positionStatus. "below": the price is at or
 * under the lower bound (the position is all token A); "above": at or over the upper bound (all token B). Null for a
 * range that is not one (equal or unusable ticks).
 */
export function orcaPositionRange(sqrtPrice: bigint, tickLower: number, tickUpper: number): OrcaRange | null {
  if (tickLower === tickUpper) return null;
  let lower: bigint, upper: bigint;
  try {
    lower = orcaTickIndexToSqrtPrice(Math.min(tickLower, tickUpper));
    upper = orcaTickIndexToSqrtPrice(Math.max(tickLower, tickUpper));
  } catch {
    return null;
  }
  if (sqrtPrice <= lower) return "below";
  if (sqrtPrice >= upper) return "above";
  return "in";
}

function u64(v: bigint): bigint {
  if (v < 0n || v > U64_MAX) throw new Error("amount exceeds u64");
  return v;
}

/** Token A between two sqrt prices for `liquidity`. */
function amountDeltaA(sqrt1: bigint, sqrt2: bigint, liquidity: bigint, roundUp: boolean): bigint {
  const [lower, upper] = sqrt1 < sqrt2 ? [sqrt1, sqrt2] : [sqrt2, sqrt1];
  if (lower === 0n) throw new Error("zero price");
  const numerator = (liquidity * (upper - lower)) << 64n;
  const denominator = upper * lower;
  const q = numerator / denominator;
  return u64(roundUp && numerator % denominator !== 0n ? q + 1n : q);
}

/** Token B between two sqrt prices for `liquidity`. */
function amountDeltaB(sqrt1: bigint, sqrt2: bigint, liquidity: bigint, roundUp: boolean): bigint {
  const [lower, upper] = sqrt1 < sqrt2 ? [sqrt1, sqrt2] : [sqrt2, sqrt1];
  const product = liquidity * (upper - lower);
  const q = product >> 64n;
  return u64(roundUp && (product & U64_MAX) !== 0n ? q + 1n : q);
}

/** PURE. The two token amounts `liquidity` stands for at this price and range (core's token estimates). */
export function orcaTokensForLiquidity(liquidity: bigint, sqrtPrice: bigint, tickLower: number, tickUpper: number, roundUp: boolean): { a: bigint; b: bigint } {
  if (liquidity === 0n) return { a: 0n, b: 0n };
  const lower = orcaTickIndexToSqrtPrice(Math.min(tickLower, tickUpper));
  const upper = orcaTickIndexToSqrtPrice(Math.max(tickLower, tickUpper));
  const range = orcaPositionRange(sqrtPrice, tickLower, tickUpper);
  if (range === "below") return { a: amountDeltaA(lower, upper, liquidity, roundUp), b: 0n };
  if (range === "in") return { a: amountDeltaA(sqrtPrice, upper, liquidity, roundUp), b: amountDeltaB(lower, sqrtPrice, liquidity, roundUp) };
  if (range === "above") return { a: 0n, b: amountDeltaB(lower, upper, liquidity, roundUp) };
  return { a: 0n, b: 0n };
}

const slippageOk = (bps: number) => Number.isInteger(bps) && bps >= 0 && bps <= 10_000;

/** PURE. The least a withdrawal may pay: the estimate less the tolerance (rounded down). */
export function orcaMinWithSlippage(amount: bigint, slippageBps: number): bigint {
  if (!slippageOk(slippageBps)) throw new Error("Invalid slippage tolerance");
  return (amount * (BPS - BigInt(slippageBps))) / BPS;
}

/** PURE. The most an add may take: the estimate plus the tolerance (rounded up). Throws past u64, as core does. */
export function orcaMaxWithSlippage(amount: bigint, slippageBps: number): bigint {
  if (!slippageOk(slippageBps)) throw new Error("Invalid slippage tolerance");
  const product = amount * (BPS + BigInt(slippageBps));
  return u64(product / BPS + (product % BPS !== 0n ? 1n : 0n));
}

export interface OrcaDecreaseQuote { liquidityDelta: bigint; tokenEstA: bigint; tokenEstB: bigint; tokenMinA: bigint; tokenMinB: bigint }
export interface OrcaIncreaseQuote { liquidityDelta: bigint; tokenEstA: bigint; tokenEstB: bigint; tokenMaxA: bigint; tokenMaxB: bigint }

/** PURE. Core's decreaseLiquidityQuote for tokens with no transfer fee: what `liquidityDelta` pays out, and its floors. */
export function orcaDecreaseLiquidityQuote(liquidityDelta: bigint, slippageBps: number, sqrtPrice: bigint, tickLower: number, tickUpper: number): OrcaDecreaseQuote {
  if (!slippageOk(slippageBps)) throw new Error("Invalid slippage tolerance");
  if (liquidityDelta === 0n) return { liquidityDelta: 0n, tokenEstA: 0n, tokenEstB: 0n, tokenMinA: 0n, tokenMinB: 0n };
  const est = orcaTokensForLiquidity(liquidityDelta, sqrtPrice, tickLower, tickUpper, false);
  return { liquidityDelta, tokenEstA: est.a, tokenEstB: est.b, tokenMinA: orcaMinWithSlippage(est.a, slippageBps), tokenMinB: orcaMinWithSlippage(est.b, slippageBps) };
}

/** PURE. Core's increaseLiquidityQuote for tokens with no transfer fee: what `liquidityDelta` takes, and its caps. */
export function orcaIncreaseLiquidityQuote(liquidityDelta: bigint, slippageBps: number, sqrtPrice: bigint, tickLower: number, tickUpper: number): OrcaIncreaseQuote {
  if (!slippageOk(slippageBps)) throw new Error("Invalid slippage tolerance");
  if (liquidityDelta === 0n) return { liquidityDelta: 0n, tokenEstA: 0n, tokenEstB: 0n, tokenMaxA: 0n, tokenMaxB: 0n };
  const est = orcaTokensForLiquidity(liquidityDelta, sqrtPrice, tickLower, tickUpper, true);
  return { liquidityDelta, tokenEstA: est.a, tokenEstB: est.b, tokenMaxA: orcaMaxWithSlippage(est.a, slippageBps), tokenMaxB: orcaMaxWithSlippage(est.b, slippageBps) };
}

/** PURE. Core's increaseLiquidityQuoteA: the liquidity `amountA` of token A buys. Zero when the range takes no A. */
export function orcaIncreaseLiquidityQuoteA(amountA: bigint, slippageBps: number, sqrtPrice: bigint, tickLower: number, tickUpper: number): OrcaIncreaseQuote {
  const zero = orcaIncreaseLiquidityQuote(0n, slippageBps, sqrtPrice, tickLower, tickUpper);
  const range = orcaPositionRange(sqrtPrice, tickLower, tickUpper);
  if (amountA === 0n || range == null || range === "above") return zero;
  const lower = orcaTickIndexToSqrtPrice(Math.min(tickLower, tickUpper));
  const upper = orcaTickIndexToSqrtPrice(Math.max(tickLower, tickUpper));
  const from = range === "below" ? lower : sqrtPrice;
  const liquidity = ((amountA * from * upper) / (upper - from)) >> 64n;
  if (liquidity > U128_MASK) throw new Error("liquidity exceeds u128");
  return orcaIncreaseLiquidityQuote(liquidity, slippageBps, sqrtPrice, tickLower, tickUpper);
}

/** PURE. Core's increaseLiquidityQuoteB: the liquidity `amountB` of token B buys. Zero when the range takes no B. */
export function orcaIncreaseLiquidityQuoteB(amountB: bigint, slippageBps: number, sqrtPrice: bigint, tickLower: number, tickUpper: number): OrcaIncreaseQuote {
  const zero = orcaIncreaseLiquidityQuote(0n, slippageBps, sqrtPrice, tickLower, tickUpper);
  const range = orcaPositionRange(sqrtPrice, tickLower, tickUpper);
  if (amountB === 0n || range == null || range === "below") return zero;
  const lower = orcaTickIndexToSqrtPrice(Math.min(tickLower, tickUpper));
  const upper = orcaTickIndexToSqrtPrice(Math.max(tickLower, tickUpper));
  const to = range === "above" ? upper : sqrtPrice;
  const liquidity = (amountB << 64n) / (to - lower);
  if (liquidity > U128_MASK) throw new Error("liquidity exceeds u128");
  return orcaIncreaseLiquidityQuote(liquidity, slippageBps, sqrtPrice, tickLower, tickUpper);
}

/** What the fee formula reads: the pool, the position, and the two ticks at the position's bounds. */
export interface OrcaFeeInputs {
  tickCurrentIndex: number;
  feeGrowthGlobalA: bigint;
  feeGrowthGlobalB: bigint;
  position: { liquidity: bigint; tickLowerIndex: number; tickUpperIndex: number; feeGrowthCheckpointA: bigint; feeOwedA: bigint; feeGrowthCheckpointB: bigint; feeOwedB: bigint };
  tickLower: { feeGrowthOutsideA: bigint; feeGrowthOutsideB: bigint };
  tickUpper: { feeGrowthOutsideA: bigint; feeGrowthOutsideB: bigint };
}

const wrapSub = (a: bigint, b: bigint) => (a - b) & U128_MASK;

/**
 * PURE. Core's collectFeesQuote for tokens with no transfer fee: the fees a position could collect NOW — what the
 * account already records as owed plus what has grown inside its range since its last checkpoint.
 */
export function orcaCollectFeesQuote(i: OrcaFeeInputs): { feeOwedA: bigint; feeOwedB: bigint } {
  const p = i.position;
  const side = (global: bigint, lowerOutside: bigint, upperOutside: bigint, checkpoint: bigint, owed: bigint): bigint => {
    const below = i.tickCurrentIndex < p.tickLowerIndex ? wrapSub(global, lowerOutside) : lowerOutside;
    const above = i.tickCurrentIndex < p.tickUpperIndex ? upperOutside : wrapSub(global, upperOutside);
    const inside = wrapSub(wrapSub(global, below), above);
    // As core: a growth share past a u64 fails, and the sum wraps — both reachable with corrupt inputs only.
    return (owed + u64((wrapSub(inside, checkpoint) * p.liquidity) >> 64n)) & U64_MAX;
  };
  return {
    feeOwedA: side(i.feeGrowthGlobalA, i.tickLower.feeGrowthOutsideA, i.tickUpper.feeGrowthOutsideA, p.feeGrowthCheckpointA, p.feeOwedA),
    feeOwedB: side(i.feeGrowthGlobalB, i.tickLower.feeGrowthOutsideB, i.tickUpper.feeGrowthOutsideB, p.feeGrowthCheckpointB, p.feeOwedB),
  };
}

/** What the reward formula reads, per reward slot (three of them), beside the fee inputs' pool and position fields. */
export interface OrcaRewardInputs {
  tickCurrentIndex: number;
  /** The pool's total in-range liquidity, and when its reward growth was last brought up to date (unix seconds). */
  poolLiquidity: bigint;
  rewardLastUpdatedTimestamp: bigint;
  /** Now (unix seconds) — emissions since the last update are counted in. */
  currentTimestamp: bigint;
  rewards: Array<{ emissionsPerSecondX64: bigint; growthGlobalX64: bigint }>;
  position: { liquidity: bigint; tickLowerIndex: number; tickUpperIndex: number; rewards: Array<{ growthInsideCheckpoint: bigint; amountOwed: bigint }> };
  tickLower: { rewardGrowthsOutside: bigint[] };
  tickUpper: { rewardGrowthsOutside: bigint[] };
}

/** PURE. Core's collectRewardsQuote for tokens with no transfer fee: what each reward slot would pay NOW. */
export function orcaCollectRewardsQuote(i: OrcaRewardInputs): bigint[] {
  const p = i.position;
  const elapsed = i.currentTimestamp - i.rewardLastUpdatedTimestamp;
  return [0, 1, 2].map((slot) => {
    const info = i.rewards[slot] ?? { emissionsPerSecondX64: 0n, growthGlobalX64: 0n };
    let growth = info.growthGlobalX64;
    if (i.poolLiquidity !== 0n) growth = (growth + (info.emissionsPerSecondX64 * (elapsed > 0n ? elapsed : 0n)) / i.poolLiquidity) & U128_MASK;
    const lowerOutside = i.tickLower.rewardGrowthsOutside[slot] ?? 0n;
    const upperOutside = i.tickUpper.rewardGrowthsOutside[slot] ?? 0n;
    const below = i.tickCurrentIndex < p.tickLowerIndex ? wrapSub(growth, lowerOutside) : lowerOutside;
    const above = i.tickCurrentIndex < p.tickUpperIndex ? upperOutside : wrapSub(growth, upperOutside);
    const inside = wrapSub(wrapSub(growth, below), above);
    const mine = p.rewards[slot] ?? { growthInsideCheckpoint: 0n, amountOwed: 0n };
    // As core: a share past a u64 counts as nothing, and the sum wraps — both reachable with corrupt inputs only.
    const delta = (wrapSub(inside, mine.growthInsideCheckpoint) * p.liquidity) >> 64n;
    return (mine.amountOwed + (delta > U64_MAX ? 0n : delta)) & U64_MAX;
  });
}
