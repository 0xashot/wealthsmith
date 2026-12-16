/**
 * decisions20261216.fixtures — the three owner decisions of 2026-12-16.
 *   D16-1 EXIT LIQUIDITY ("A for convert"): an `lst_convert` to SOL is not held to the $100k route-pool minimum — decided
 *         on the server from the category AND the pair; every other limit stays; `lst_add` and every other category keep
 *         the rule; the cache never serves one category's answer to another; the execution boundary agrees, and the
 *         execution server applies no liquidity rule of its own.
 *   D16-2 HIDE THE NOTE: a PRICED Sanctum-list token row shows no completeness note; unpriced keeps it; mSOL unchanged.
 *   D16-3 BANNER: covered by the amended LSW-5 (lstSwap.fixtures) — the LST dialog's banner sits under the description.
 *   D16-4 EXIT COST ("A", AMENDED 2026-12-16): an exit may cost up to 1.0% (total cost ≤ 1.0%, impact < 1.0%); a buy-in
 *         keeps 0.5%; the review states the exit's total cost before Approve; a Convert refused for its market says so
 *         (not "too small"); the exit card's review shows its banner under the description. The execution server's
 *         own ceiling is covered by SWXS-19j (swapExecutionServer.fixtures).
 *   D16-5 LP LINKS ("link all LP rows to the position page"): an Orca, Meteora DLMM or DAMM v2 row links to its POSITION's
 *         Solscan account page (not the position NFT's token page, not nothing); a DAMM v1 row — whose position IS its LP
 *         token — keeps the token page; a Hubble loan row links to its loan account (same day: "can we add USDH link as
 *         well?"); every other row is unchanged.
 *   D16-6 HUBBLE CLOSE (found in the owner's real test): a close empties the loan and Hubble deletes the loan account
 *         (rent refunded) — that reads as "nothing owed" (0), not "unreadable"; a present non-loan account or a missing
 *         one stays unreadable (null), so the handler still refuses those.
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
import { SWAP_EXIT_COST_POLICY, priceImpactCeilingPct, totalCostCapPct } from "../swapQuote/swapQuotePolicy";
import { formatRefusalPct, lstSwapRefusal } from "../swapExecution/lstSwapEntry";
import { explorerUrl } from "../../components/deployTable";
import { hubbleDebtAfter } from "../../server/hubbleExecution/hubbleClient";
import type { SwapQuoteComparisonAssessment } from "../swapQuote/swapQuoteContracts";
import { LST_TOO_COSTLY_HEADING, LST_TOO_SMALL_HEADING, SWAP_CONFIRM_TOTAL_COST_LABEL, lstTooCostlyBody } from "../../state/approvedCopy";
import { showsExitTotalCost, termsTotalCostPct } from "../../components/swapExecution/swapConfirmPresentation";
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
/** AMENDED 2026-12-16 (D16-4): a deep pool, so a buy-in can be judged on its cost alone. */
const DEEP_POOL = "deep_sol_hsol";
const DEEP_LEG: ProviderRouteLeg = { poolId: DEEP_POOL, venue: "Raydium CLMM", legKind: "clmm_pool" };

const prices: Record<string, number> = { [SOL]: 150, [HSOL]: 180.2, [USDC]: 1 };
const priceSource: PriceSource = { sourceId: "d16_price", async getUsdPrice(mint): Promise<MintUsdPrice | null> { const usd = prices[mint]; return usd == null ? null : { usd, observedAtMs: FIXED, sourceId: "d16_price" }; } };
const liquiditySource: PoolLiquiditySource = { sourceId: "d16_liq", async getPoolLiquidity(poolId): Promise<PoolLiquidityReading | null> {
  // AMENDED 2026-12-16 (D16-4): DEEP_POOL added ($5M); THIN_POOL unchanged.
  return poolId === THIN_POOL ? { poolId, liquidityUsd: 32_814, observedAtMs: FIXED } : poolId === DEEP_POOL ? { poolId, liquidityUsd: 5_000_000, observedAtMs: FIXED } : null;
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

  // AMENDED 2026-12-16 (SWAP_EXIT_COST_POLICY, "A"): an exit's cost cap is now 1.0%, so 0.992 SOL out (~0.88%) passes —
  // the case is now 0.985 SOL out (~1.58%), over the exit's cap. Was: 0.992 SOL against the minor pair's 0.5% cap.
  const costly = await compare("lst_convert", HSOL_IN, { ...SOL_OUT, raw: "985000000" });
  add("D16-1: a Convert whose cost breaks the exit's 1.0% cap → still refused (estimated_cost_high), liquidity not the reason",
    costly.selectedProviderId === null && reasonsOf(costly).includes("estimated_cost_high") && !reasonsOf(costly).includes("liquidity_low") && (costly.estimatedTotalCostPct == null),
    `reasons=${reasonsOf(costly).join(",")}`);

  // AMENDED 2026-12-16 (SWAP_EXIT_COST_POLICY): an exit's impact ceiling is now 1.0% (exclusive) — was 0.5.
  const impact = await compare("lst_convert", HSOL_IN, SOL_OUT, { over: { priceImpactPct: 1.0 } });
  const unreadable = await compare("lst_convert", HSOL_IN, SOL_OUT, { legs: [UNKNOWN_LEG] });
  add("D16-1: every other limit stays on an exit — impact at the exit's 1.00% ceiling is refused; an unreadable pool is still liquidity_unresolved (the minimum is waived, the reading is not)",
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
      // AMENDED 2026-12-16: the handler's ceiling is priceImpactCeilingPct (0.5%, or 1.0% for an exit) — was maxPriceImpactPctExclusive.
      && !/minRouteLegLiquidityUsd|liquidity_low|assessRouteLiquidity|resolveRouteLiquidity/.test(execCode) && /priceImpactCeilingPct\(isExit\)/.test(execCode),
    `executable=${elig.executable} reasons=${elig.blockReasons.join(",")}`);

  const policySrc = readFileSync(join(root, "suggestions/swapQuote/swapQuotePolicy.ts"), "utf8");
  // AMENDED 2026-12-16: the version moved again (1.4.0, SWAP_EXIT_COST_POLICY) — was 1.3.0.
  add("D16-1: recorded as a dated amendment quoting the owner; the $100k rule itself is unchanged; the policy version moved (1.4.0)",
    /AMENDED 2026-12-16/.test(policySrc) && policySrc.includes("\"A for convert\"") && SWAP_EXIT_LIQUIDITY_POLICY.exemptCategory === "lst_convert"
      && SWAP_EXIT_LIQUIDITY_POLICY.exitOutputMint === SOL && SWAP_COST_THRESHOLDS.minRouteLegLiquidityUsd === 100_000 && SWAP_COST_THRESHOLDS.minorMaxTotalCostPct === 0.5
      && SWAP_QUOTE_POLICY_VERSION === "swap_quote_policy_1.4.0",
    SWAP_QUOTE_POLICY_VERSION);

  /* ---- D16-4 EXIT COST ("A") ---- */
  // The real test: 0.878 hSOL → SOL refused at ~0.83–0.89% impact at any size. Here: 0.833 hSOL at 0.89% impact and ~0.89% cost.
  const exit89 = await compare("lst_convert", HSOL_IN, { ...SOL_OUT, raw: "991871008" }, { over: { priceImpactPct: 0.89 } });
  const exit89Elig = deriveExecutionEligibility({ assessment: exit89, handoffType: "in_app_confirm", totalLegs: 1, nowMs: FIXED, allowSingleRoute: SINGLE_ROUTE_EXECUTION_CATEGORIES.includes("lst_convert") });
  add("D16-4: an exit at 0.89% price impact and ~0.89% total cost → SELECTED and executable (the Execution Boundary agrees)",
    exit89.selectedProviderId === "raydium" && reasonsOf(exit89).length === 0 && exit89.estimatedTotalCostPct != null
      && exit89.estimatedTotalCostPct > 0.85 && exit89.estimatedTotalCostPct <= 1.0 && exit89Elig.executable === true,
    `status=${exit89.status} cost=${exit89.estimatedTotalCostPct} reasons=${reasonsOf(exit89).join(",")} exec=${exit89Elig.blockReasons.join(",")}`);

  const solIn89: Side = { mint: SOL, symbol: "SOL", decimals: 9, raw: "999800000" };
  const add89 = await compare("lst_add", solIn89, { mint: HSOL, symbol: "hSOL", decimals: 9, raw: "824890493" }, { over: { priceImpactPct: 0.89 }, legs: [DEEP_LEG] });
  const add89Elig = deriveExecutionEligibility({ assessment: add89, handoffType: "in_app_confirm", totalLegs: 1, nowMs: FIXED, allowSingleRoute: true });
  add("D16-4: Add (lst_add) at the same 0.89% through a $5M pool → refused (price_impact_high + estimated_cost_high) and not executable — buying in keeps 0.5%",
    add89.selectedProviderId === null && reasonsOf(add89).includes("price_impact_high") && reasonsOf(add89).includes("estimated_cost_high")
      && !reasonsOf(add89).includes("liquidity_low") && add89Elig.executable === false,
    `reasons=${reasonsOf(add89).join(",")}`);

  const exit12 = await compare("lst_convert", HSOL_IN, { ...SOL_OUT, raw: "988768805" }, { over: { priceImpactPct: 1.2 } });
  const exit12Leg = { ...action("lst_convert", HSOL_IN, SOL_OUT), inputAmountUsd: 0.833 * 180.2 };
  const r12 = lstSwapRefusal(exit12Leg, exit12);
  const body12 = r12?.kind === "too_costly" ? lstTooCostlyBody("hSOL", formatRefusalPct(r12.costPct), formatRefusalPct(r12.capPct)) : "";
  add("D16-4: an exit at 1.2% → refused, and says why honestly: “Converting now would cost too much” with the real figures (about 1.2%, above our 1% limit) — not “too small”",
    exit12.selectedProviderId === null && reasonsOf(exit12).includes("price_impact_high") && reasonsOf(exit12).includes("estimated_cost_high")
      && r12?.kind === "too_costly" && body12 === "Selling hSOL right now would cost about 1.2% of its value, above our 1% limit. Its market is trading below its value; try again later. No transaction was submitted."
      && LST_TOO_COSTLY_HEADING === "Converting now would cost too much"
      && lstTooCostlyBody("hSOL", null, null) === "Selling hSOL right now would cost more than our limit allows. Its market is trading below its value; try again later. No transaction was submitted.",
    `kind=${r12?.kind} body=${body12}`);

  // A $3.50 Convert refused on total cost alone, with a negligible price impact: the network fee drove it → still too small.
  const smallAssessment = { ...exit12, pairClass: "minor", blockingReasons: ["estimated_cost_high"],
    candidates: exit12.candidates.map((c) => ({ ...c, priceImpactPct: 0.02 })) } as SwapQuoteComparisonAssessment;
  const rSmall = lstSwapRefusal({ ...exit12Leg, inputAmountUsd: 3.5 }, smallAssessment);
  const rSmallImpact = lstSwapRefusal({ ...exit12Leg, inputAmountUsd: 3.5 }, { ...smallAssessment, blockingReasons: ["price_impact_high"] } as SwapQuoteComparisonAssessment);
  const rLarge = lstSwapRefusal({ ...exit12Leg, inputAmountUsd: 150 }, smallAssessment);
  const rAdd = lstSwapRefusal({ ...action("lst_add", solIn89, HSOL_IN), inputAmountUsd: 150 }, add89);
  add("D16-4: a $3.50 Convert refused mainly for the network fee → still “This amount is too small to swap”; refused on impact, or at a larger amount → the honest message; Add keeps too-small; no cost refusal → none",
    rSmall?.kind === "too_small" && LST_TOO_SMALL_HEADING === "This amount is too small to swap"
      && rSmallImpact?.kind === "too_costly" && rLarge?.kind === "too_costly" && rAdd?.kind === "too_small"
      && lstSwapRefusal(exit12Leg, exit89) === null && lstSwapRefusal(exit12Leg, null) === null,
    `small=${rSmall?.kind} impact=${rSmallImpact?.kind} large=${rLarge?.kind} add=${rAdd?.kind}`);

  const modalSrc = readFileSync(join(root, "components/lst/LstSwapModal.tsx"), "utf8");
  const footerSrc = readFileSync(join(root, "components/lst/LstExitFooter.tsx"), "utf8");
  add("D16-4: both places a Convert can be refused use it — the row's dialog and the exit card's review run the same LstLegRunner, which asks lstSwapRefusal",
    /const refusal = lstSwapRefusal\(leg, assessment\);/.test(modalSrc) && /LST_TOO_COSTLY_HEADING/.test(modalSrc) && /<LstLegRunner/.test(footerSrc),
    "one rule, two doors");

  const T = { inputAmountUsd: 150.1066, expectedOutputUsd: 148.79, estimatedNetworkFeeUsd: 0.01 };
  const sheetSrc = readFileSync(join(root, "components/swapExecution/SwapConfirmSheet.tsx"), "utf8");
  const sectionSrc = readFileSync(join(root, "components/swapExecution/SwapExecutionSection.tsx"), "utf8");
  const iImpact = sheetSrc.indexOf("{SWAP_CONFIRM_PRICE_IMPACT_LABEL}");
  const iCost = sheetSrc.indexOf("{SWAP_CONFIRM_TOTAL_COST_LABEL}");
  const iApprove = sheetSrc.indexOf("{SWAP_CONFIRM_APPROVE_LABEL}");
  add("D16-4: the exit's review states its total cost before Approve — a “Total cost” row right after Price impact, for an exit only, from the plan's own terms (else the comparison's)",
    SWAP_CONFIRM_TOTAL_COST_LABEL === "Total cost" && iImpact > 0 && iCost > iImpact && iApprove > iCost
      && Math.abs((termsTotalCostPct(T, null) ?? 0) - 0.8838) < 0.001 && termsTotalCostPct({ ...T, expectedOutputUsd: null }, 0.88) === 0.88 && termsTotalCostPct(null, null) === null
      // AMENDED 2026-12-16 (real test showed −1.9%): never below the route's price impact, never negative.
      && termsTotalCostPct({ ...T, expectedOutputUsd: (T.inputAmountUsd as number) * 1.02 }, null, 0.89) === 0.89
      && termsTotalCostPct({ ...T, expectedOutputUsd: (T.inputAmountUsd as number) * 1.02 }, null) === null
      && showsExitTotalCost(action("lst_convert", HSOL_IN, SOL_OUT)) && !showsExitTotalCost(action("lst_add", solIn89, HSOL_IN)) && !showsExitTotalCost(action("trim", HSOL_IN, { mint: USDC, symbol: "USDC", decimals: 6, raw: "1" }))
      && (sectionSrc.match(/showsExitTotalCost\(action\) \? \{ totalCostPct: termsTotalCostPct\(/g) ?? []).length === 2 && (sectionSrc.match(/\?\.priceImpactPct\)/g) ?? []).length >= 2,
    `cost=${termsTotalCostPct(T, null)}`);

  const reviewSrc = readFileSync(join(root, "components/SuggestionReviewModal.tsx"), "utf8");
  const iReason = reviewSrc.indexOf("{summary.reason}");
  const iBanner = reviewSrc.indexOf("{details.lstExit && lstExitNotice && !swapStepActive && (");
  const iProtocol = reviewSrc.indexOf("{details.protocolSelectionDisplay && !details.focusedLayout && (");
  add("D16-4: the exit card's review (lstExit) shows its banner directly under the description, above the figures — the footer reports it, no longer draws it",
    iReason > 0 && iBanner > iReason && iProtocol > iBanner && /onNotice=\{setLstExitNotice\}/.test(reviewSrc)
      && /\{shownNotice && !onNotice && <InfoBanner/.test(footerSrc) && /onNotice\?\.\(shownNotice\)/.test(footerSrc),
    `reason=${iReason} banner=${iBanner} protocol=${iProtocol}`);

  add("D16-4: recorded — a dated AMENDED block quoting “A” and the hSOL evidence; exit caps 1.0% (cost inclusive, impact exclusive); everyone else 0.5%; version 1.4.0",
    policySrc.includes("AMENDED 2026-12-16 — EXIT COST (owner decision, option \"A\": \"A\")") && /0\.878 hSOL → SOL/.test(policySrc) && /0\.83–0\.89%/.test(policySrc)
      && SWAP_EXIT_COST_POLICY.maxTotalCostPctInclusive === 1.0 && SWAP_EXIT_COST_POLICY.maxPriceImpactPctExclusive === 1.0
      && priceImpactCeilingPct(true) === 1.0 && priceImpactCeilingPct(false) === 0.5 && totalCostCapPct(true, "minor") === 1.0
      && totalCostCapPct(false, "minor") === 0.5 && totalCostCapPct(false, "major") === 0.3 && SWAP_QUOTE_POLICY_VERSION === "swap_quote_policy_1.4.0",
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

  /* ---- D16-5 LP LINKS ---- */
  const lp = (extra: Partial<WalletPosition>): WalletPosition => ({ id: "lp", source: "wallet", type: "lp", symbol: "SOL/USDC", amount: "0", uiAmount: 0, decimals: 0, detection: "recognized_lp", priceUsd: undefined, valueUsd: 2, apy: null, ...extra } as WalletPosition);
  const SC = "https://solscan.io/";
  const orcaUrl = explorerUrl(lp({ mint: "NftMint1111111111111111111111111111111111111", orcaPosition: { venue: "orca_whirlpool", position: "OrcaPos11111111111111111111111111111111111111" } as WalletPosition["orcaPosition"] }));
  const dlmmUrl = explorerUrl(lp({ lpPosition: { poolType: "dlmm", position: "DlmmPos11111111111111111111111111111111111111", pool: "Pool" } }));
  const v2Url = explorerUrl(lp({ mint: "NftMint2222222222222222222222222222222222222", lpPosition: { poolType: "damm_v2", position: "V2Pos111111111111111111111111111111111111111", pool: "Pool" } }));
  const v1Url = explorerUrl(lp({ mint: "LpMint11111111111111111111111111111111111111", lpPosition: { poolType: "damm_v1", position: "LpMint11111111111111111111111111111111111111", pool: "Pool" } }));
  add("D16-5: every LP row links to its position's own page — Orca, DLMM (which had no link) and DAMM v2 open the position account; DAMM v1 keeps its LP token page",
    orcaUrl === `${SC}account/OrcaPos11111111111111111111111111111111111111` && dlmmUrl === `${SC}account/DlmmPos11111111111111111111111111111111111111`
      && v2Url === `${SC}account/V2Pos111111111111111111111111111111111111111` && v1Url === `${SC}token/LpMint11111111111111111111111111111111111111`,
    `orca=${orcaUrl} dlmm=${dlmmUrl} v2=${v2Url} v1=${v1Url}`);
  const hubbleUrl = explorerUrl(lp({ symbol: "USDH", hubbleLoan: { metadata: "HubLoan1111111111111111111111111111111111111", market: "M", debtRaw: "1005000", collateral: [] } as WalletPosition["hubbleLoan"] }));
  add("D16-5: a Hubble loan row links to its loan account page (\"can we add USDH link as well?\")",
    hubbleUrl === `${SC}account/HubLoan1111111111111111111111111111111111111`, String(hubbleUrl));
  add("D16-5: non-LP rows are unchanged — a token by its mint, native SOL by the SOL page, a row's own explorer link wins",
    explorerUrl(priced) === `${SC}token/${priced.mint}` && explorerUrl(solPos()) === `${SC}token/So11111111111111111111111111111111111111111`
      && explorerUrl(lp({ explorerUrl: "https://example.org/x", orcaPosition: { position: "P" } as WalletPosition["orcaPosition"] })) === "https://example.org/x",
    `${explorerUrl(priced)} ${explorerUrl(solPos())}`);

  /* ---- D16-6 HUBBLE CLOSE ---- */
  const SYS = "11111111111111111111111111111111";
  const deleted = hubbleDebtAfter({ lamports: 0, owner: SYS, data: ["", "base64"] });
  const notDeleted = hubbleDebtAfter({ lamports: 0, owner: "HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T", data: ["", "base64"] });
  const withRent = hubbleDebtAfter({ lamports: 2_889_150, owner: SYS, data: ["", "base64"] });
  const garbage = hubbleDebtAfter({ lamports: 2_889_150, owner: "HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T", data: [Buffer.alloc(994).toString("base64"), "base64"] });
  add("D16-6: a loan account the close DELETED (0 lamports, no data, System Program) reads as nothing owed (0) — the real-test close that was refused",
    deleted === 0n, String(deleted));
  add("D16-6: anything else that is not a readable loan stays unreadable (null) — missing, still owned by another program, still holding rent, or not a loan",
    hubbleDebtAfter(null) === null && notDeleted === null && withRent === null && garbage === null, `${notDeleted} ${withRent} ${garbage}`);
  const clientSrc = readFileSync(join(root, "server/hubbleExecution/hubbleClient.ts"), "utf8");
  add("D16-6: the simulation reads the loan through that one function; the handler's close rule (`debtAfterRaw !== 0n` → refused) is unchanged",
    clientSrc.includes("const debtAfterRaw = hubbleDebtAfter(after[1] ?? null);") && readFileSync(join(root, "server/hubbleExecution/hubbleHandler.ts"), "utf8").includes('if (e.action === "close" && sim.debtAfterRaw !== 0n) return down;'),
    "source");

  return checks;
}
