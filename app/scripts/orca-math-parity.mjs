/**
 * orca-math-parity — DEVELOPER-ONLY. Holds src/wallet/orcaMath.ts (plain bigint) equal to @orca-so/whirlpools-core
 * (the WASM it stands in for on the server, in the browser's review screens and in the fixtures).
 *
 *   Run: node scripts/orca-math-parity.mjs [cases]      (default 200,000 random cases; about a minute)
 *
 * Checks EVERY tick's sqrt price, then random cases of: range status, decrease / increase quotes (by liquidity, by
 * token A, by token B), fees and rewards owed, tick-array starts, the slippage bounds — including where core FAILS
 * (ours must fail on the same inputs). Exits non-zero on any difference. Run it before changing orcaMath or the
 * installed core version. No network, no keys. Not part of `npm test`: the fixture bundle cannot carry the WASM —
 * which is why orcaMath exists; the fixtures pin vectors taken from this comparison instead.
 */
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = join(appDir, "node_modules", ".cache", "wealthsmith-orca-parity");
mkdirSync(cacheDir, { recursive: true });
const outfile = join(cacheDir, "orcaMath.mjs");
await build({ entryPoints: [join(appDir, "src/wallet/orcaMath.ts")], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error" });
const m = await import(pathToFileURL(outfile).href);
const core = createRequire(import.meta.url)("@orca-so/whirlpools-core");

let bad = 0;
const note = (kind, ...detail) => { if (bad++ < 20) console.log("MISMATCH", kind, ...detail.map(String)); };
const S = (v) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));
const attempt = (f) => { try { return f(); } catch { return "ERR"; } };
const rnd = (bytes) => { let x = 0n; for (let i = 0; i < bytes; i++) x = (x << 8n) | BigInt(Math.floor(Math.random() * 256)); return x; };
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const same = (kind, a, b, ...ctx) => { const x = attempt(a), y = attempt(b); if (S(x) !== S(y)) note(kind, S(x), S(y), ...ctx); };

for (let t = -443636; t <= 443636; t++) if (m.orcaTickIndexToSqrtPrice(t) !== core.tickIndexToSqrtPrice(t)) note("tick", t);
console.log(`ticks: all ${443636 * 2 + 1} compared, ${bad} differences`);

const N = Number(process.argv[2] ?? 200_000);
for (let i = 0; i < N; i++) {
  const spacing = [1, 2, 4, 8, 16, 64, 96, 128, 256][ri(0, 8)];
  let t1, t2;
  if (Math.random() < 0.2) { t1 = ri(-443636, 443636); t2 = ri(-443636, 443636); } else { const c = ri(-200000, 200000); t1 = c - ri(1, 20000); t2 = c + ri(1, 20000); }
  if (t1 === t2) continue;
  const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
  const tp = Math.random() < 0.6 ? ri(lo, hi) : ri(Math.max(-443636, lo - 5000), Math.min(443636, hi + 5000));
  let sp = core.tickIndexToSqrtPrice(tp);
  if (Math.random() < 0.5) sp += rnd(3) % (sp / 10000n + 1n);
  if (Math.random() < 0.02) sp = core.tickIndexToSqrtPrice(Math.random() < 0.5 ? lo : hi);
  const slip = [0, 1, 50, 100, 500, 10000][ri(0, 5)];
  const liq = rnd(ri(1, 9)), amt = rnd(ri(1, 7));
  const status = { priceInRange: "in", priceBelowRange: "below", priceAboveRange: "above", invalid: null }[core.positionStatus(sp, t1, t2)];
  if (m.orcaPositionRange(sp, t1, t2) !== status) note("status", sp, t1, t2);
  same("decrease", () => core.decreaseLiquidityQuote(liq, slip, sp, t1, t2), () => m.orcaDecreaseLiquidityQuote(liq, slip, sp, t1, t2), liq, slip, sp, t1, t2);
  same("increase", () => core.increaseLiquidityQuote(liq, slip, sp, t1, t2), () => m.orcaIncreaseLiquidityQuote(liq, slip, sp, t1, t2), liq, slip, sp, t1, t2);
  same("increaseA", () => core.increaseLiquidityQuoteA(amt, slip, sp, t1, t2), () => m.orcaIncreaseLiquidityQuoteA(amt, slip, sp, t1, t2), amt, slip, sp, t1, t2);
  same("increaseB", () => core.increaseLiquidityQuoteB(amt, slip, sp, t1, t2), () => m.orcaIncreaseLiquidityQuoteB(amt, slip, sp, t1, t2), amt, slip, sp, t1, t2);

  const g = () => rnd(ri(1, 16));
  const small = Math.random() < 0.7;
  const tc = ri(lo - 100, hi + 100);
  const now = BigInt(ri(1_700_000_000, 1_800_000_000));
  const pool = {
    feeTierIndexSeed: new Uint8Array([spacing & 255, spacing >> 8]), tickSpacing: spacing, feeRate: 400, protocolFeeRate: 1300, liquidity: Math.random() < 0.05 ? 0n : rnd(8), sqrtPrice: sp, tickCurrentIndex: tc,
    feeGrowthGlobalA: g(), feeGrowthGlobalB: g(), rewardLastUpdatedTimestamp: now - BigInt(ri(0, 100_000)),
    rewardInfos: [0, 1, 2].map(() => ({ emissionsPerSecondX64: Math.random() < 0.4 ? 0n : rnd(ri(1, 10)), growthGlobalX64: rnd(ri(1, 14)) })),
  };
  const position = {
    liquidity: small ? rnd(ri(1, 4)) : rnd(ri(1, 8)), tickLowerIndex: lo, tickUpperIndex: hi, feeGrowthCheckpointA: g(), feeOwedA: rnd(ri(0, 5)), feeGrowthCheckpointB: g(), feeOwedB: rnd(ri(0, 5)),
    rewardInfos: [0, 1, 2].map(() => ({ growthInsideCheckpoint: rnd(ri(1, 14)), amountOwed: rnd(ri(0, 5)) })),
  };
  const tick = () => ({ initialized: true, liquidityNet: 0n, liquidityGross: 0n, feeGrowthOutsideA: g(), feeGrowthOutsideB: g(), rewardGrowthsOutside: [g() >> 16n, g() >> 16n, g() >> 16n] });
  const lower = tick(), upper = tick();
  same("fees", () => core.collectFeesQuote(pool, position, lower, upper),
    () => m.orcaCollectFeesQuote({ tickCurrentIndex: tc, feeGrowthGlobalA: pool.feeGrowthGlobalA, feeGrowthGlobalB: pool.feeGrowthGlobalB, position, tickLower: lower, tickUpper: upper }));
  same("rewards", () => core.collectRewardsQuote(pool, position, lower, upper, now).rewards.map((r) => r.rewardsOwed),
    () => m.orcaCollectRewardsQuote({
      tickCurrentIndex: tc, poolLiquidity: pool.liquidity, rewardLastUpdatedTimestamp: pool.rewardLastUpdatedTimestamp, currentTimestamp: now, rewards: pool.rewardInfos,
      position: { liquidity: position.liquidity, tickLowerIndex: lo, tickUpperIndex: hi, rewards: position.rewardInfos }, tickLower: lower, tickUpper: upper,
    }));
  if (i % 100 === 0) {
    const t = ri(-443636, 443636);
    if (m.orcaTickArrayStartIndex(t, spacing) !== core.getTickArrayStartTickIndex(t, spacing)) note("array start", t, spacing);
    same("min", () => core.tryGetMinAmountWithSlippageTolerance(amt, slip), () => m.orcaMinWithSlippage(amt, slip), amt, slip);
    same("max", () => core.tryGetMaxAmountWithSlippageTolerance(amt, slip), () => m.orcaMaxWithSlippage(amt, slip), amt, slip);
  }
}
console.log(`random: ${N} cases, ${bad} differences in all`);
process.exit(bad === 0 ? 0 : 1);
