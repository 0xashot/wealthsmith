/**
 * decisions20261216.fixtures — the three owner decisions of 2026-12-16.
 *   D16-1 EXIT LIQUIDITY ("A for convert"): an `lst_convert` to SOL is not held to the $100k route-pool minimum — decided
 *         on the server from the category AND the pair; every other limit stays; `lst_add` and every other category keep
 *         the rule; the cache never serves one category's answer to another; the execution boundary agrees, and the
 *         execution server applies no liquidity rule of its own.
 *   D16-2 HIDE THE NOTE: a PRICED Sanctum-list token row shows no completeness note; unpriced keeps it; mSOL unchanged.
 *   D16-3 BANNER: covered by the amended LSW-5 (lstSwap.fixtures) — the LST dialog's banner sits under the description.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import type { SwapActionContext, SwapQuoteCandidate, SwapProviderId, SuggestionSwapCategory } from "../swapQuote/swapQuoteContracts";
import { collectSwapQuoteSnapshot } from "../../server/swapQuote/swapQuoteOrchestrator";
import { SwapQuoteCache } from "../../server/swapQuote/swapQuoteCache";
import type { LiveSwapQuoteProvider, ProviderQuoteResult, ProviderRouteLeg } from "../../server/swapQuote/providerContracts";
import type { PriceSource, MintUsdPrice } from "../../server/swapQuote/priceSnapshot";
import type { PoolLiquiditySource, PoolLiquidityReading } from "../../server/swapQuote/liquidityResolver";
import type { SanctumListAllowance } from "../swapQuote/sanctumListSwapRule";
import { SWAP_COST_THRESHOLDS, SWAP_EXIT_LIQUIDITY_POLICY, SWAP_QUOTE_POLICY_VERSION, isExitLiquidityExempt } from "../swapQuote/swapQuotePolicy";
import { deriveExecutionEligibility } from "../swapExecution/executionEligibility";
import { SINGLE_ROUTE_EXECUTION_CATEGORIES } from "../swapExecution/executionOffer";
import { computePortfolioCompleteness } from "../../wallet/portfolioCompleteness";
import { positionCompletenessNote } from "../../components/portfolioCompletenessUi";
import type { WalletPosition } from "../../wallet/walletPosition";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const HSOL = "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A";
const MSOL = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So";
const FIXED = Date.parse("2026-12-16T00:00:00.000Z");

/** The production evidence: hSOL → SOL, 0.833 hSOL, one Raydium CLMM pool with $32,814, impact 0.25%, out 0.9998 SOL. */
const THIN_POOL = "hsol_sol_clmm";
const THIN_LEG: ProviderRouteLeg = { poolId: THIN_POOL, venue: "Raydium CLMM", legKind: "clmm_pool" };
const UNKNOWN_LEG: ProviderRouteLeg = { poolId: "unreadable", venue: "Raydium CLMM", legKind: "clmm_pool" };

const prices: Record<string, number> = { [SOL]: 150, [HSOL]: 180.2, [USDC]: 1 };
const priceSource: PriceSource = { sourceId: "d16_price", async getUsdPrice(mint): Promise<MintUsdPrice | null> { const usd = prices[mint]; return usd == null ? null : { usd, observedAtMs: FIXED, sourceId: "d16_price" }; } };
const liquiditySource: PoolLiquiditySource = { sourceId: "d16_liq", async getPoolLiquidity(poolId): Promise<PoolLiquidityReading | null> {
  return poolId === THIN_POOL ? { poolId, liquidityUsd: 32_814, observedAtMs: FIXED } : null;
} };

interface Side { mint: string; symbol: string; decimals: number; raw: string }
const HSOL_IN: Side = { mint: HSOL, symbol: "hSOL", decimals: 9, raw: "833000000" };
const SOL_OUT: Side = { mint: SOL, symbol: "SOL", decimals: 9, raw: "999800000" };

function action(category: SuggestionSwapCategory, input: Side, output: Side): SwapActionContext {
  return {
    actionId: `${category}:d16`, suggestionId: "d16", suggestionCategory: category, legId: `${category}:d16:0`, legIndex: 0, totalLegs: 1,
    inputAsset: { symbol: input.symbol, mint: input.mint, decimals: input.decimals }, outputAsset: { symbol: output.symbol, mint: output.mint, decimals: output.decimals },
    inputAmountRaw: input.raw, inputAmountTokens: "0", inputAmountUsd: null, sourceAvailability: "wallet_transferable", generatedAt: new Date(FIXED).toISOString(),
  };
}

function quote(providerId: SwapProviderId, input: Side, output: Side, over: Partial<SwapQuoteCandidate>, legs: ProviderRouteLeg[]): LiveSwapQuoteProvider {
  const expectedOutputUsd = (Number(output.raw) / 10 ** output.decimals) * (prices[output.mint] ?? 0);
  const candidate: SwapQuoteCandidate = {
    providerId, providerName: providerId === "jupiter" ? "Jupiter" : "Raydium", executionSurface: providerId, underlyingVenues: ["Raydium CLMM"],
    inputMint: input.mint, outputMint: output.mint, inputAmountRaw: input.raw, expectedOutputRaw: output.raw,
    minimumOutputRaw: String(BigInt(output.raw) * 995n / 1000n), expectedOutputTokens: String(Number(output.raw) / 10 ** output.decimals), expectedOutputUsd,
    quotedAt: new Date(FIXED).toISOString(), expiresAt: null, quoteLatencyMs: 100, priceImpactPct: 0.25, includedSwapFeeUsd: null, explicitPlatformFeeUsd: null,
    estimatedNetworkFeeUsd: 0.01, estimatedRentFeeUsd: 0, liquidityAssessment: { status: "unresolved", minimumRouteLegLiquidityUsd: null, legs: [] },
    freshness: "fresh", eligible: false, exclusionReasons: [], ...over,
  };
  return { providerId, async quoteExactIn(): Promise<ProviderQuoteResult> { return { kind: "success", candidate, routeLegs: legs, latencyMs: 100 }; } };
}
const noRoute = (providerId: SwapProviderId): LiveSwapQuoteProvider => ({ providerId, async quoteExactIn(): Promise<ProviderQuoteResult> { return { kind: "no_route", latencyMs: 5 }; } });

async function compare(category: SuggestionSwapCategory, input: Side, output: Side, opts: { over?: Partial<SwapQuoteCandidate>; legs?: ProviderRouteLeg[]; allowance?: SanctumListAllowance | null; cache?: SwapQuoteCache } = {}) {
  return collectSwapQuoteSnapshot(action(category, input, output), {
    slippageBps: 50, priceSource, liquiditySource, now: () => FIXED, env: () => undefined, cache: opts.cache,
    // The production case: Raydium has the one route; Jupiter finds none.
    providers: { jupiter: noRoute("jupiter"), raydium: quote("raydium", input, output, opts.over ?? {}, opts.legs ?? [THIN_LEG]) },
    sanctumList: opts.allowance === undefined ? { mint: HSOL, convert: true, add: true } : opts.allowance,
  });
}

const listPos = (over: Partial<WalletPosition> = {}): WalletPosition => ({
  id: `mint-${HSOL}`, source: "sanctum", type: "lst", symbol: "hSOL", name: "Helius Staked SOL", mint: HSOL, protocol: "Sanctum", lstProgram: "SanctumSpl",
  amount: "833000000", uiAmount: 0.833, decimals: 9, detection: "recognized_lst_mint", priceUsd: 180.2, valueUsd: 0.833 * 180.2, apy: null, ...over,
});
const msolPos = (): WalletPosition => ({ id: "ms", source: "wallet", type: "lst", symbol: "mSOL", mint: MSOL, amount: "1000000000", uiAmount: 1, decimals: 9, detection: "recognized_lst_mint", priceUsd: 260, valueUsd: 260, apy: null, lstProductId: "msol", lstNormalizationState: "unsupported" } as WalletPosition);
const solPos = (): WalletPosition => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", amount: "1000000000", uiAmount: 1, decimals: 9, detection: "direct_wallet_balance", priceUsd: 150, valueUsd: 150, apy: null } as WalletPosition);

export async function runDecisions20261216FixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const reasonsOf = (a: Awaited<ReturnType<typeof compare>>, p: SwapProviderId = "raydium") => a.candidates.find((c) => c.providerId === p)?.exclusionReasons ?? [];

  /* ---- D16-1 EXIT LIQUIDITY ---- */
  const exit = await compare("lst_convert", HSOL_IN, SOL_OUT);
  const exitRay = exit.candidates.find((c) => c.providerId === "raydium");
  add("D16-1: hSOL → SOL Convert through one $32,814 Raydium CLMM pool at 0.25% impact → SELECTED (the pool minimum does not apply to an exit)",
    exit.selectedProviderId === "raydium" && exitRay?.eligible === true && !reasonsOf(exit).includes("liquidity_low")
      && exitRay.liquidityAssessment.status === "verified" && exitRay.liquidityAssessment.minimumWaivedFor === "lst_convert_exit"
      && exitRay.liquidityAssessment.minimumRouteLegLiquidityUsd === 32_814 && exit.expectedOutputTokens === "0.9998",
    `status=${exit.status} sel=${exit.selectedProviderId} reasons=${reasonsOf(exit).join(",")} liq=${exitRay?.liquidityAssessment.status}`);

  const solIn: Side = { mint: SOL, symbol: "SOL", decimals: 9, raw: "999800000" };
  const hsolOut: Side = { mint: HSOL, symbol: "hSOL", decimals: 9, raw: "830000000" };
  const buyIn = await compare("lst_add", solIn, hsolOut);
  add("D16-1: the same $32,814 pool for Add (lst_add, SOL → hSOL) → still liquidity_low, no route — buying in keeps the $100k rule",
    buyIn.selectedProviderId === null && reasonsOf(buyIn).includes("liquidity_low") && buyIn.blockingReasons.includes("liquidity_low"),
    `status=${buyIn.status} reasons=${reasonsOf(buyIn).join(",")}`);

  const costly = await compare("lst_convert", HSOL_IN, { ...SOL_OUT, raw: "992000000" });
  add("D16-1: a Convert whose cost breaks the minor pair's 0.5% cap → still refused (estimated_cost_high), liquidity not the reason",
    costly.selectedProviderId === null && reasonsOf(costly).includes("estimated_cost_high") && !reasonsOf(costly).includes("liquidity_low") && (costly.estimatedTotalCostPct == null),
    `reasons=${reasonsOf(costly).join(",")}`);

  const impact = await compare("lst_convert", HSOL_IN, SOL_OUT, { over: { priceImpactPct: 0.5 } });
  const unreadable = await compare("lst_convert", HSOL_IN, SOL_OUT, { legs: [UNKNOWN_LEG] });
  add("D16-1: every other limit stays on an exit — impact at the 0.50% ceiling is refused; an unreadable pool is still liquidity_unresolved (the minimum is waived, the reading is not)",
    impact.selectedProviderId === null && reasonsOf(impact).includes("price_impact_high")
      && unreadable.selectedProviderId === null && reasonsOf(unreadable).includes("liquidity_unresolved") && !reasonsOf(unreadable).includes("liquidity_low"),
    `impact=${reasonsOf(impact).join(",")} unreadable=${reasonsOf(unreadable).join(",")}`);

  const others: SuggestionSwapCategory[] = ["rebalance", "trim", "dca"];
  const otherRuns = await Promise.all(others.map((c) => compare(c, HSOL_IN, SOL_OUT)));
  add("D16-1: any category other than lst_convert — the same hSOL → SOL swap and pool — is unchanged: liquidity_low",
    otherRuns.every((r) => r.selectedProviderId === null && reasonsOf(r).includes("liquidity_low")),
    otherRuns.map((r, i) => `${others[i]}=${reasonsOf(r).join("+")}`).join(" "));

  // A browser that labels another swap lst_convert gets nothing: USDC → SOL is MAJOR, X → USDC has output USDC.
  const usdcIn: Side = { mint: USDC, symbol: "USDC", decimals: 6, raw: "150000000" };
  const forgedMajor = await compare("lst_convert", usdcIn, SOL_OUT, { allowance: null });
  add("D16-1: the exemption is decided on the server from the pair, not the label — lst_convert on USDC → SOL (a major pair) keeps the minimum; the rule needs output SOL and a minor pair",
    reasonsOf(forgedMajor).includes("liquidity_low")
      && isExitLiquidityExempt({ suggestionCategory: "lst_convert", inputMint: HSOL, outputMint: SOL, pairClass: "minor" })
      && !isExitLiquidityExempt({ suggestionCategory: "lst_convert", inputMint: USDC, outputMint: SOL, pairClass: "major" })
      && !isExitLiquidityExempt({ suggestionCategory: "lst_convert", inputMint: HSOL, outputMint: USDC, pairClass: "minor" })
      && !isExitLiquidityExempt({ suggestionCategory: "lst_convert", inputMint: SOL, outputMint: HSOL, pairClass: "minor" })
      && !isExitLiquidityExempt({ suggestionCategory: "lst_convert", inputMint: HSOL, outputMint: SOL, pairClass: "unresolved" })
      && !isExitLiquidityExempt({ suggestionCategory: "lst_add", inputMint: HSOL, outputMint: SOL, pairClass: "minor" })
      && !isExitLiquidityExempt({ suggestionCategory: undefined, inputMint: HSOL, outputMint: SOL, pairClass: "minor" }),
    `forged=${reasonsOf(forgedMajor).join(",")}`);

  const cache = new SwapQuoteCache(15_000, () => FIXED);
  const cachedExit = await compare("lst_convert", HSOL_IN, SOL_OUT, { cache });
  const cachedTrim = await compare("trim", HSOL_IN, SOL_OUT, { cache });
  add("D16-1: the cache key carries the category — an exit's answer is never served to the same pair under another category",
    cachedExit.selectedProviderId === "raydium" && cachedTrim.selectedProviderId === null && reasonsOf(cachedTrim).includes("liquidity_low"),
    `exit=${cachedExit.selectedProviderId} trim=${cachedTrim.selectedProviderId}`);

  const elig = deriveExecutionEligibility({ assessment: exit, handoffType: "in_app_confirm", totalLegs: 1, nowMs: FIXED, allowSingleRoute: SINGLE_ROUTE_EXECUTION_CATEGORIES.includes("lst_convert") });
  const root = join(process.cwd(), "src");
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const execCode = ["server/swapExecution/executionHandler.ts", "server/swapExecution/planVerification.ts"].map((f) => strip(readFileSync(join(root, f), "utf8"))).join("\n");
  add("D16-1: the execution side agrees — the waived exit passes the Execution Boundary (no liquidity_unverified), and the execution server re-applies no liquidity rule (only the impact ceiling on its own quote)",
    elig.executable === true && !elig.blockReasons.includes("liquidity_unverified")
      && !/minRouteLegLiquidityUsd|liquidity_low|assessRouteLiquidity|resolveRouteLiquidity/.test(execCode) && /maxPriceImpactPctExclusive/.test(execCode),
    `executable=${elig.executable} reasons=${elig.blockReasons.join(",")}`);

  const policySrc = readFileSync(join(root, "suggestions/swapQuote/swapQuotePolicy.ts"), "utf8");
  add("D16-1: recorded as a dated amendment quoting the owner; the $100k rule itself is unchanged; the policy version moved (1.3.0)",
    /AMENDED 2026-12-16/.test(policySrc) && policySrc.includes("\"A for convert\"") && SWAP_EXIT_LIQUIDITY_POLICY.exemptCategory === "lst_convert"
      && SWAP_EXIT_LIQUIDITY_POLICY.exitOutputMint === SOL && SWAP_COST_THRESHOLDS.minRouteLegLiquidityUsd === 100_000 && SWAP_COST_THRESHOLDS.minorMaxTotalCostPct === 0.5
      && SWAP_QUOTE_POLICY_VERSION === "swap_quote_policy_1.3.0",
    SWAP_QUOTE_POLICY_VERSION);

  /* ---- D16-2 HIDE THE NOTE ---- */
  const priced = listPos();
  const unpriced = listPos({ id: "unpriced", priceUsd: undefined, valueUsd: null });
  const R = computePortfolioCompleteness([solPos(), priced, msolPos()], { requiredBufferUsd: 0 });
  const RU = computePortfolioCompleteness([solPos(), unpriced], { requiredBufferUsd: 0 });
  const a = R.positionAssessments.find((x) => x.positionId === priced.id)!;
  add("D16-2: a PRICED Sanctum-list token row (hSOL) shows no note — neither “Underlying SOL could not be refreshed” nor “Position type is not fully supported”",
    a.positionClass === "layered_receipt" && a.valueState === "complete" && a.exposureState === "not_applicable" && a.identityState === "complete"
      && positionCompletenessNote(R, priced.id) === null && !a.blockingDecisionKinds.includes("sol_exposure"),
    `note=${positionCompletenessNote(R, priced.id)} exposure=${a.exposureState} identity=${a.identityState}`);
  add("D16-2: an UNPRICED list token keeps its note, as before; mSOL keeps “Underlying SOL could not be refreshed”",
    positionCompletenessNote(RU, "unpriced") === "Current value could not be verified"
      && RU.positionAssessments.find((x) => x.positionId === "unpriced")!.identityState === "unsupported"
      && RU.positionAssessments.find((x) => x.positionId === "unpriced")!.exposureState === "unresolved"
      && positionCompletenessNote(R, "ms") === "Underlying SOL could not be refreshed" && R.solExposureState === "unsupported",
    `unpriced=${positionCompletenessNote(RU, "unpriced")} msol=${positionCompletenessNote(R, "ms")}`);
  const Rp = computePortfolioCompleteness([solPos(), priced], { requiredBufferUsd: 0 });
  add("D16-2: nothing else moves for the priced row — net worth complete, still a layered_receipt (Rebalance never sells it), not a staking-class row",
    Rp.netWorthState === "complete" && Rp.walletWideState === "complete" && Rp.positionAssessments.find((x) => x.positionId === priced.id)!.positionClass === "layered_receipt"
      && Rp.stakingSuggestionState === computePortfolioCompleteness([solPos()], { requiredBufferUsd: 0 }).stakingSuggestionState,
    `nw=${Rp.netWorthState} wide=${Rp.walletWideState}`);

  return checks;
}
