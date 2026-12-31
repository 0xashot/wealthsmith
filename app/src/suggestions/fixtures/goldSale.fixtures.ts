/**
 * The RWA target, stage 6 — THE SUGGESTED GOLD SALE (PAXG -> USDC), for a user WITH an RWA target only: the amount
 * (suggestions/goldSaleSizing.ts), the 1% quote lane (swapQuote/goldSaleSwapRule.ts, SWAP_GOLD_SALE_COST_POLICY), the card and
 * the review (goldSaleSuggestion.ts), its place among the other cards, and the hook that asks the quotes.
 *
 * THE GOLD CLASS AND BOTH SALE SWITCHES ARE OFF IN THE PRODUCT; they are on here only through the scopes made for fixtures.
 * The sale itself is GT-* (goldTrade.fixtures.ts); SL-4 checks that nothing can sell with the server's switch off.
 *
 * Round fixture figures (PAXG $3,600, SOL $150) and MADE-UP costs, except SL-2, which replays the five sale quotes recorded on
 * 2026-12-22 (tools/paxg-build-prep-2026-12-22/purchase-path-records, sell_*.json). No network. No real wallet address.
 */
import { existsSync, readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { GOLD_FIXTURE_ROWS } from "./goldClass.fixtures";
import { liquidRowNote } from "../../components/portfolioCompletenessUi";
import { COUNTED_RWA_RECORD, COUNTED_RWA_TOKENS, deriveGoldValue, deriveRwaValue, holdsUnvaluedCountedRwa, isUnpricedGold, withoutUnpricedGold, isCountedRwaMint, isRwaPosition, GOLD_SALE_CANNOT_MOVE_RECORD, GOLD_SALE_ORDER_RECORD, RWA_OFF_SALE_BESIDE_RECORD, RWA_OFF_SALE_UNPRICED_RECORD, APPROVED_GOLD_MINT, GOLD_CLASS_ENABLED, GOLD_SALE_STAGE6_RECORD, GOLD_STAGES_5_6_REVIEW_RECORD, validateGoldPlanStage5Record, validateGoldRwaAnswersRecord, validateGoldSaleStage6Record, validateGoldStages56ReviewRecord, withGoldClass } from "../../wallet/goldClass";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";
import { DEMO_GOAL } from "../demoContributionScenario";
import { deriveRwaAllocationCard } from "../rwaAllocationCard";
import { GOLD_SALE_MAX_QUOTES, goldSaleQuoteAction, readGoldSaleQuote, stepGoldSale, type GoldSaleQuoteAnswer, type GoldSaleRequest, type GoldSaleSizing } from "../goldSaleSizing";
import { besideHeldIds, besideHolds, GOLD_SALE_SUGGESTION_ID, goldSaleOutcome, isBesideRebalanceCard, rebalanceGoesFirst } from "../goldSaleSuggestion";
import { clearGoldSaleSent, getGoldSaleSent, goldSaleRefused, goldSaleSentFrom, goldSaleUnsettled, markGoldSaleSent } from "../goldSaleSent";
import { REBALANCE_SUGGESTION_ID } from "../rebalanceSuggestion";
import { GOLD_SALE_IMPACT_TEXT, GOLD_SALE_IMPACT_TEXT_NO_AMOUNT, GOLD_SALE_OFF_DESCRIPTION, GOLD_SALE_OFF_PARTIAL_DESCRIPTION, GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION, REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION, REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT, REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION } from "../../state/approvedCopy";
import { rebalanceInput } from "../rebalanceSent";
import { rebalanceRefused, type RebalanceSent } from "../rebalanceSent";
import { goldTopUpEnded, goldTopUpRefused, goldTopUpSentFrom, goldTopUpUnsettled } from "../goldSaleSent";
import { noteWalletReadAt, resetContributionPeriodRecords, sentOnReadClock } from "../contributionPeriodStore";
import { sentAfterOpening } from "../sentSwaps";
import { SOL_SWAP_CONFIRM_WINDOW_MS } from "../contributionSchedule";
import { isCleanupCandidate } from "../../tokenCleanup/leftOutCleanupRail";
import { isProtectedFromBurn } from "../tokenCleanup/tokenCleanupBuilder";
import { splitCountedPositions } from "../../wallet/verifiedTokenIdentity";
import type { CanonicalTargetAllocation } from "../canonicalTargetAllocation";
import { deriveRebalanceAssessment } from "../rebalanceAssessment";
import { GOLD_TOP_UP_SUGGESTION_ID } from "../goldTopUpSuggestion";
import { withGoldPurchaseButton } from "../swapQuote/goldPurchaseSwapRule";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { buildOnTrackCardsFromAssessment } from "../onTrackSuggestion";
import { deriveOnTrackAssessment, type OnTrackCandidateContext } from "../onTrackAssessment";
import type { SafetyBufferAssessment } from "../safetyBufferAssessment";
import { runGoldSaleSizing } from "../useGoldSaleSizing";
import { GOLD_SALE_LANE_POLICY, GOLD_SALE_SUGGESTION_ENABLED, goldSaleAllowance, goldSaleApproves, isGoldSaleExecutionEnabled, isGoldSaleSuggestionEnabled, withGoldSaleSuggestion } from "../swapQuote/goldSaleSwapRule";
import { SWAP_GOLD_SALE_COST_POLICY } from "../swapQuote/swapQuotePolicy";
import { compareSwapQuotes } from "../swapQuote/swapQuoteComparison";
import { fetchSwapQuoteComparison, type SwapQuoteFetcher } from "../swapQuote/swapQuoteClient";
import { isGoldPurchaseRefusal } from "../goldPurchaseRefused";
import type { SwapQuoteComparisonAssessment } from "../swapQuote/swapQuoteContracts";
import { createSwapQuoteHandler } from "../../server/swapQuote/httpHandler";
import { createSwapExecuteHandler } from "../../server/swapExecution/executionHandler";
import { jupiterQuoteClient } from "../../server/swapQuote/jupiterQuoteClient";
import { SWAP_RATE_LIMIT_CONFIG } from "../../server/swapQuote/rateLimit";
import { RWA_SALE_SCENARIOS, runRailWithSale, runRwaSaleRail, sizeFromFixtureCost, type FixtureCost, type RwaSaleStateKey } from "../../pages/rwaSaleTestingScenarios";

const { sol, usdc, paxg: paxgRow } = GOLD_FIXTURE_ROWS;
/** The row the wallet read really builds for the token (fixture GC-7), not a hand-made one. */
const paxg = (tokens: number, priced = true): WalletPosition => paxgRow(true, tokens, priced);
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const GLDX = "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re";
const NOW = Date.parse("2026-12-07T10:00:00Z");
const OPTED_IN: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };

const scenario = (key: RwaSaleStateKey) => {
  const sc = RWA_SALE_SCENARIOS.find((s) => s.key === key);
  if (!sc) throw new Error(`no gallery case ${key}`);
  return { sc, ...runRwaSaleRail(sc) };
};
const saleCard = (r: { cards: Array<{ id: string }> }) => r.cards.find((c) => c.id === GOLD_SALE_SUGGESTION_ID) as ReturnType<typeof runRailWithSale>["cards"][number] | undefined;
const requestOf = (goal: SavedGoal, ps: WalletPosition[]) => runRailWithSale(goal, ps, undefined).goldSaleRequest ?? null;
const usdOf = (raw: string) => (Number(raw) / 1e6) * 3600;
/** Crypto's distance from its target on this rail, in points, from the crypto / stablecoin card's own review (SL-29). */
const deriveRailDelta = (r: { reviewDetailsById: Record<string, { metrics: Array<{ label: string; value: unknown }> } | undefined> }): number | null => {
  const m = r.reviewDetailsById.rebalance_to_plan?.metrics ?? [], now = m.find((x) => x.label === "Current crypto allocation")?.value, then = m.find((x) => x.label === "Crypto allocation after swap")?.value;
  return typeof now === "number" && typeof then === "number" ? now - then : null;
};

/** Recorded 2026-12-22, shortened to the fields our client reads: [pool, label, in, out, amount in, amount out, percent]. */
type Hop = [string, string, string, string, string, string, number];
const ORCA_PAXG = "FVPtVD8MxN3bU9f8rFyMeyACrYNx31gagRRHKDLwQ2i9", ORCA_PAXG_SMALL = "65Q16s3Pxqb1D9j5fLpDeUXgEpeYg8AbgD9iBAjxdKC5", ORCA_USDC = "5tGLudhm9pHtqbtfymvdarbD59AyMyYimXXwbFfzETV9", RAYDIUM_USDC = "78ReVNMLGRWmjtf2HmBoHUe2pRcsctXTTbxJnbhchyze";
const recorded = (inAmount: string, outAmount: string, minimum: string, impact: string, hops: Hop[]) => ({
  inputMint: APPROVED_GOLD_MINT, inAmount, outputMint: USDC, outAmount, otherAmountThreshold: minimum, swapMode: "ExactIn", slippageBps: 50, platformFee: null, priceImpactPct: impact,
  routePlan: hops.map(([ammKey, label, inputMint, outputMint, a, b, percent]) => ({ swapInfo: { ammKey, label, inputMint, outputMint, inAmount: a, outAmount: b }, percent })),
});
const G = APPROVED_GOLD_MINT;
const RECORDED: Record<string, unknown> = {
  "27782": recorded("27782", "99498452", "99000960", "0.0053232010479142823313675358", [[ORCA_PAXG, "Whirlpool", G, GLDX, "27782", "30162905", 100], [ORCA_USDC, "Whirlpool", GLDX, USDC, "30162905", "99498452", 100]]),
  "138908": recorded("138908", "497442294", "494955083", "0.0053855105644916053053540767", [[ORCA_PAXG, "Whirlpool", G, GLDX, "138908", "150808652", 100], [ORCA_USDC, "Whirlpool", GLDX, USDC, "150808652", "497442294", 100]]),
  "277816": recorded("277816", "994790371", "989816420", "0.0054797019857694523539033293", [[ORCA_PAXG, "Whirlpool", G, GLDX, "277816", "301610471", 100], [ORCA_USDC, "Whirlpool", GLDX, USDC, "301610471", "994790371", 100]]),
  "555632": recorded("555632", "1989340388", "1979393687", "0.0055998463592361072543299097", [[ORCA_PAXG, "Whirlpool", G, GLDX, "555632", "603187329", 100], [ORCA_USDC, "Whirlpool", GLDX, USDC, "434294876", "1432327953", 72], [RAYDIUM_USDC, "Raydium CLMM", GLDX, USDC, "168892453", "557012435", 28]]),
  "1389080": recorded("1389080", "4968957729", "4944112941", "0.0064782560173787143112636232", [[ORCA_PAXG, "Whirlpool", G, GLDX, "1333516", "1447097108", 96], [ORCA_PAXG_SMALL, "Whirlpool", G, GLDX, "55564", "60281761", 4], [ORCA_USDC, "Whirlpool", GLDX, USDC, "889353532", "2931908946", 59], [RAYDIUM_USDC, "Raydium CLMM", GLDX, USDC, "618025337", "2037048783", 41]]),
};
const RECORDED_PRICES: Record<string, number> = { [APPROVED_GOLD_MINT]: 3599.5042752446684, [USDC]: 0.999705162967104 };

/** Our quote route on `bodies`, with the gold class and the server's switch as given. Counts every provider call. */
function quoteServer(opts: { classOn?: boolean; env?: string | undefined; bodies?: Record<string, unknown>; raydiumPoolUsd?: number } = {}) {
  const calls = { n: 0 };
  const handler = createSwapQuoteHandler({
    now: () => NOW, env: (k) => (k === "GOLD_SALE_EXECUTION_ENABLED" ? ("env" in opts ? opts.env : "true") : undefined),
    providers: { jupiter: jupiterQuoteClient, raydium: { providerId: "raydium", async quoteExactIn() { calls.n += 1; return { kind: "no_route", latencyMs: 1 }; } } },
    priceSource: { sourceId: "recorded", async getUsdPrice(mint) { const usd = RECORDED_PRICES[mint]; return usd ? { usd, observedAtMs: NOW, sourceId: "recorded" } : null; } },
    // Raydium's own list: its GLDx/USDC pool is in it ($528,477 that day), the Orca pools are not.
    liquiditySource: { sourceId: "raydium_list", async getPoolLiquidity(poolId) { return poolId === RAYDIUM_USDC ? { poolId, liquidityUsd: opts.raydiumPoolUsd ?? 528_477, observedAtMs: NOW } : null; } },
    fetchImpl: (async (url: string) => { calls.n += 1; const body = (opts.bodies ?? RECORDED)[new URL(url).searchParams.get("amount") ?? ""]; return { ok: body != null, status: body != null ? 200 : 404, json: async () => body }; }) as unknown as typeof fetch,
  });
  const ask = (raw: string, over: Record<string, unknown> = {}) => withGoldClass(opts.classOn ?? true, () => handler({ method: "POST", category: "gold_sale", suggestionId: GOLD_SALE_SUGGESTION_ID, inputMint: APPROVED_GOLD_MINT, outputMint: USDC, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: raw, slippageBps: 50, ...over } as never));
  return { calls, ask };
}
/** One recorded quote with a different USDC output and price impact: made up, to stand on either side of a limit. */
const madeUp = (outUsd: number, impactPct: number) => ({ "277816": { ...(RECORDED["277816"] as object), outAmount: String(Math.round((outUsd / RECORDED_PRICES[USDC]) * 1e6)), otherAmountThreshold: "1", priceImpactPct: String(impactPct / 100) } });
const IN_USD = 0.277816 * RECORDED_PRICES[APPROVED_GOLD_MINT];

export async function runGoldSaleFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = async (name: string, fn: () => boolean | string | Promise<boolean | string>) => {
    try { const r = await fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  // ---------------- The amount ----------------
  await add("SL-1: HOW MUCH — \"C\" and \"Agree\": down to the target, only at 10% or more on the exact share. $29,520 with 1 PAXG: $2,419. At exactly 10%: a sale; at 9.99%: none. PROPOSED: the target is the card's buffer-first figure ($5,000 with $600 of PAXG and a $3,000 Safety Buffer → down to $123, not $200), and no sale under $50. Never more than is held", () => {
    const at = (rest: number) => requestOf(OPTED_IN, [sol(rest / 2), usdc(rest / 2), paxg(1)]);
    const a = requestOf(OPTED_IN, [sol(16470), usdc(9450), paxg(1)]);
    const small = requestOf(OPTED_IN, [sol(1400), usdc(3000), paxg(600 / 3600)]);
    // $520 with $52 of PAXG: 10% is reached and a sale is indicated, but it would be about $31.
    const tinyWallet = [sol(300), usdc(167), paxg(53 / 3600)], tinyGoal = { ...OPTED_IN, expenses_monthly: 20 };
    const tiny = requestOf(tinyGoal, tinyWallet), tinyIndicated = runRailWithSale(tinyGoal, tinyWallet, undefined).rwaMeasurement?.goldSaleIndicated;
    return (a !== null && Math.abs(usdOf(a.fullRaw) - 2419.2) < 0.01 && usdOf(a.minRaw) >= 50 && usdOf(a.minRaw) < 50.01 && a.targetRwaPct > 3.99
      && at(32400) !== null && at(32404) === null
      && small !== null && Math.abs(600 - usdOf(small.fullRaw) - 123.15) < 0.5 && small.targetRwaPct < 2.5 && tiny === null && tinyIndicated === true) || JSON.stringify({ a, small, tiny, ten: at(32400), under: at(32404) });
  });
  await add("SL-2: THE 1% LANE, on the five sale quotes recorded 2026-12-22 — $100, $500, $1,000, $2,000 and $5,000 all pass (cost 0.54% to 0.66%), through GLDx; asked under any other category the same five are refused by the ordinary 0.50% limits, as before", async () => {
    const s = quoteServer(), costs: number[] = [];
    for (const raw of Object.keys(RECORDED)) {
      const r = await s.ask(raw), asTrim = await s.ask(raw, { category: "trim" });
      if (r.status !== 200 || asTrim.status !== 200) return `${raw}: ${r.status} ${asTrim.status} ${JSON.stringify(r.body)}`;
      const a = r.body as SwapQuoteComparisonAssessment, t = asTrim.body as SwapQuoteComparisonAssessment;
      if (a.selectedProviderId !== "jupiter" || a.estimatedTotalCostPct === null) return `${raw}: ${JSON.stringify(a.blockingReasons)}`;
      if (t.selectedProviderId !== null || !t.blockingReasons.includes("price_impact_high") || !t.blockingReasons.includes("estimated_cost_high")) return `${raw} as trim: ${JSON.stringify(t.blockingReasons)}`;
      costs.push(a.estimatedTotalCostPct);
    }
    return (costs.length === 5 && costs.every((c) => c > 0.5 && c < 0.7) && costs[4] === Math.max(...costs)) || costs.join(", ");
  });
  await add("SL-3: \"1% is ok\" — THE LIMIT, BOTH SIDES (made-up quotes): a cost of 0.99% passes and 1.01% does not; PROPOSED: price impact 0.99% passes and 1.00% does not; a pool that can be read is still held to the $100,000 minimum (the blind spot is only for the ones that cannot)", async () => {
    // $0.01 of network fee is part of the cost, as in every comparison.
    const at = async (costPct: number, impact = 0.5) => { const r = await quoteServer({ bodies: madeUp(IN_USD * (1 - costPct / 100) + 0.01, impact) }).ask("277816"); return (r.body as SwapQuoteComparisonAssessment).blockingReasons.join() || "ok"; };
    const got = [await at(0.99), await at(1.01), await at(0.6, 0.99), await at(0.6, 1)];
    const thin = await quoteServer({ raydiumPoolUsd: 99_999 }).ask("555632");
    const p = GOLD_SALE_LANE_POLICY.poolRuleBlindSpot;
    return (got[0] === "ok" && /^estimated_cost_high/.test(got[1]) && got[2] === "ok" && /^price_impact_high/.test(got[3]) && (thin.body as SwapQuoteComparisonAssessment).blockingReasons.includes("liquidity_low")
      && SWAP_GOLD_SALE_COST_POLICY.maxTotalCostPctInclusive === 1 && p.unreadPool === ORCA_PAXG && p.poolUsdOn20261222 < p.poolMinimumUsd) || JSON.stringify({ got, thin: (thin.body as SwapQuoteComparisonAssessment).blockingReasons });
  });
  await add("SL-4: NOTHING CAN SELL PAXG TODAY (AMENDED 2026-12-24: selling is built, GT-*) — with the sale's own server switch unset and every other one on, the server that builds transactions refuses the category \"gold_sale\", and a PAXG sale under any other name (his answer 1; while the gold class is on, AMENDED 2026-12-29), (503) before any call; the quote route does not know the category with the class off or the switch unset, \"TRUE\" or \"1\", nor for another mint, direction or decimals, and asks no provider; both browser switches are ON in the build since 2026-12-30 (owner: \"got it. turn on for everyone. I'll test one more time on real website\"; they were off), each can still be forced off, and with the class off the sale's switch alone opens nothing", async () => {
    let built = 0;
    const execute = createSwapExecuteHandler({ quoteEndpoint: "https://example.invalid/quote", env: (k) => (k === "GOLD_SALE_EXECUTION_ENABLED" ? undefined : "true"), fetchImpl: (async () => { built += 1; throw new Error("no network in fixtures"); }) as unknown as typeof fetch });
    const r = await withGoldClass(true, () => withGoldSaleSuggestion(true, () => execute({ method: "POST", body: { actionId: GOLD_SALE_SUGGESTION_ID, legId: "x", inputMint: APPROVED_GOLD_MINT, outputMint: USDC, inputSymbol: "PAXG", outputSymbol: "USDC", inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "277816", slippageBps: 50, takerPublicKey: "11111111111111111111111111111111", category: "gold_sale" } })));
    // His answer 1 (2026-12-24): any PAXG sale, whatever it calls itself. AMENDED 2026-12-29 (owner: "yes, let PAXG sell as today until
    // gold is released"; PAXG_SALE_AS_TODAY_RECORD): only while the gold class is on. Off, it is the ordinary swap — checked in GT-54.
    for (const classOn of [true]) for (const category of ["trim", "dca", "rebalance", "lst_convert", undefined]) for (const outputMint of [USDC, "So11111111111111111111111111111111111111112"]) {
      const s = await withGoldClass(classOn, () => execute({ method: "POST", body: { actionId: "x", legId: "x", inputMint: APPROVED_GOLD_MINT, outputMint, inputSymbol: "PAXG", outputSymbol: "X", inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "27782", slippageBps: 50, takerPublicKey: "11111111111111111111111111111111", ...(category ? { category } : {}) } }));
      if (s.status !== 503 || (s.body as { error?: string }).error !== "execution_disabled") return `${category} ${outputMint}: ${s.status} ${JSON.stringify(s.body)}`;
    }
    const builtWhileOn = built;
    // Class off: the provider is asked (it throws here, so "unavailable"); never "execution_disabled".
    const asToday = await withGoldClass(false, () => execute({ method: "POST", body: { actionId: "x", legId: "x", inputMint: APPROVED_GOLD_MINT, outputMint: USDC, inputSymbol: "PAXG", outputSymbol: "USDC", inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "27782", slippageBps: 50, takerPublicKey: "11111111111111111111111111111111", category: "trim" } }));
    if ((asToday.body as { error?: string }).error === "execution_disabled" || built === builtWhileOn) return `class off: ${asToday.status} ${JSON.stringify(asToday.body)}, ${built - builtWhileOn} calls`;
    const off = [quoteServer({ classOn: false }), quoteServer({ env: undefined }), quoteServer({ env: "TRUE" }), quoteServer({ env: "1" })];
    for (const s of off) { const a = await s.ask("277816"); if (a.status !== 400 || (a.body as { error?: string }).error !== "invalid_category" || s.calls.n !== 0) return `switch off: ${a.status} ${JSON.stringify(a.body)} ${s.calls.n}`; }
    const on = quoteServer();
    for (const over of [{ inputMint: GLDX }, { inputMint: USDC, outputMint: APPROVED_GOLD_MINT }, { outputDecimals: 9 }]) { const a = await on.ask("277816", over); if (a.status !== 400) return `${JSON.stringify(over)}: ${a.status}`; }
    return (r.status === 503 && (r.body as { error?: string }).error === "execution_disabled" && builtWhileOn === 0 && on.calls.n === 0
      // 2026-12-30: both browser switches are ON in the build (GOLD_TURN_ON_RECORD; they were off). Each can still be forced off, and
      // with the class off the sale's switch alone opens nothing — the state before, and the one a switch-off goes back to.
      && GOLD_CLASS_ENABLED === true && GOLD_SALE_SUGGESTION_ENABLED === true && isGoldSaleSuggestionEnabled() === true && withGoldSaleSuggestion(false, () => isGoldSaleSuggestionEnabled()) === false
      && withGoldClass(false, () => isGoldSaleSuggestionEnabled() === false && withGoldSaleSuggestion(true, () => isGoldSaleSuggestionEnabled()) === false)) || JSON.stringify({ r, built });
  });

  // ---------------- The stepping ----------------
  await add("SL-5: THE STEPPING (PROPOSED) — the full amount first, alone when it passes; then $50, and with $50 too costly that is the end after two quotes; then between the two, never over 8 quotes; the answer is always an amount that was itself asked and passed, and lands within 15% of the true limit on sales of $500 to $100,000", () => {
    const request = (usd: number): GoldSaleRequest => { const full = String(Math.floor((usd / 3600) * 1e6)); return { key: full, fullRaw: full, minRaw: "13889", reachesTarget: true, priceUsd: 3600, goldUsd: usd, wholeUsd: usd * 2, currentRwaPct: 50, targetRwaPct: 4 }; };
    const fits = sizeFromFixtureCost(request(2000), () => 0.6), never = sizeFromFixtureCost(request(2000), () => 1.01), silent = sizeFromFixtureCost(request(2000), () => null);
    if (fits.asked.length !== 1 || fits.sizing.outcome !== "ready" || !fits.sizing.full || fits.sizing.amountRaw !== request(2000).fullRaw) return `fits: ${JSON.stringify(fits)}`;
    if (never.asked.length !== 2 || never.sizing.outcome !== "none_within_limit" || silent.asked.length !== 1 || silent.sizing.outcome !== "unavailable") return `never/silent: ${JSON.stringify({ never, silent })}`;
    for (const full of [500, 3000, 10_000, 40_000, 100_000]) for (const limit of [60, 400, 2_900, 9_000, 35_000]) {
      if (limit >= full) continue;
      const cost: FixtureCost = (usd) => (usd <= limit ? 0.9 : 1.1);
      const r = sizeFromFixtureCost(request(full), cost), at = `$${full}, limit $${limit}`;
      if (r.sizing.outcome !== "ready" || r.sizing.full) return `${at}: ${r.sizing.outcome}`;
      const got = usdOf(r.sizing.amountRaw);
      if (!r.asked.includes(r.sizing.amountRaw) || got > limit || got < limit * 0.85 || r.asked.length > GOLD_SALE_MAX_QUOTES) return `${at}: $${got} after ${r.asked.length}`;
    }
    return true;
  });
  await add("SL-6: WHEN A QUOTE GIVES NO ANSWER — in the middle of the search the best amount so far is kept; a stale or failed quote is never read as \"too costly\"; nobody routing even $50 is not called a cost; a \"selected\" route over 1%, or for another amount, is not used", async () => {
    const within: GoldSaleQuoteAnswer = { kind: "within", costPct: 0.5, costUsd: 1, receiveUsdc: "49" };
    const req = { key: "k", fullRaw: "1000000", minRaw: "13889" };
    const kept = stepGoldSale(req, [{ kind: "over" }, within, { ...within, costPct: 0.7 }, { kind: "unanswered" }]);
    const noRoute = stepGoldSale(req, [{ kind: "over" }, { kind: "over", noRoute: true }]);
    const ok = (await quoteServer().ask("277816")).body as SwapQuoteComparisonAssessment;
    const refused = (await quoteServer({ bodies: madeUp(IN_USD * 0.97, 2) }).ask("277816")).body as SwapQuoteComparisonAssessment;
    const none = (await quoteServer({ bodies: {} }).ask("277816")).body as SwapQuoteComparisonAssessment;
    const read = (a: SwapQuoteComparisonAssessment, raw = "277816") => readGoldSaleQuote({ ok: true, assessment: a }, raw);
    const stale = { ...refused, candidates: refused.candidates.map((c) => ({ ...c, exclusionReasons: ["quote_stale" as const, "price_impact_high" as const] })) };
    const noRoutes = { ...none, candidates: none.candidates.map((c) => ({ ...c, exclusionReasons: ["no_route" as const] })) };
    const second = Math.round(Math.sqrt(13889 * 1000000));
    return ("done" in kept && kept.done.outcome === "ready" && kept.done.amountRaw === String(second) && kept.done.costPct === 0.7 && "done" in noRoute && noRoute.done.outcome === "unavailable"
      && read(ok).kind === "within" && read(ok, "277817").kind === "unanswered" && read({ ...ok, estimatedTotalCostPct: 1.01 }).kind === "over" && read(refused).kind === "over" && read(stale).kind === "unanswered"
      && JSON.stringify(read(noRoutes)) === JSON.stringify({ kind: "over", noRoute: true }) && readGoldSaleQuote({ ok: false, error: "unavailable" }, "277816").kind === "unanswered") || JSON.stringify({ kept, noRoute, ok: read(ok), refused: read(refused), stale: read(stale) });
  });
  await add("SL-7: THE HOST'S LOOP, end to end on the recorded quotes — a $5,000 sale is asked once of our own quote route and suggested whole; a server that does not answer, or throws, ends as \"unavailable\" and never waits for ever; once cancelled it answers nothing", async () => {
    const s = quoteServer(), asked: string[] = [];
    const fetcher: SwapQuoteFetcher = async (action) => { asked.push(`${action.suggestionCategory} ${action.inputAmountRaw}`); const r = await s.ask(action.inputAmountRaw, { category: action.suggestionCategory }); return r.status === 200 ? { ok: true, assessment: r.body as SwapQuoteComparisonAssessment } : { ok: false, error: "http_error" }; };
    const request: GoldSaleRequest = { key: "k", fullRaw: "1389080", minRaw: "13892", reachesTarget: true, priceUsd: 3599.5, goldUsd: 6000, wholeUsd: 25_000, currentRwaPct: 24, targetRwaPct: 4 };
    const live = () => new AbortController().signal;
    const whole = await runGoldSaleSizing(request, fetcher, live());
    const throws = await runGoldSaleSizing(request, async () => { throw new Error("x"); }, live());
    const silent = await runGoldSaleSizing(request, () => new Promise(() => {}), live(), 5);
    const cancelled = await runGoldSaleSizing(request, fetcher, AbortSignal.abort());
    const hook = src("suggestions/useGoldSaleSizing.ts"), rail = src("suggestions/useRailSuggestions.ts");
    return (whole?.outcome === "ready" && whole.full && whole.costPct > 0.6 && whole.costPct < 0.7 && asked.join() === "gold_sale 1389080" && throws?.outcome === "unavailable" && silent?.outcome === "unavailable" && cancelled === null
      && (!hook || (/if \(requestJson === null\) return;/.test(hook) && !/sendTransaction|signTransaction|swap-execute/.test(hook)))
      && (!rail || /\.\.\.\(isGoldSaleSuggestionEnabled\(\) \? \{ goldSaleSizing: /.test(rail))) || JSON.stringify({ whole, throws, silent, cancelled, asked });
  });

  // ---------------- The card, the review, the order ----------------
  await add("SL-8: THE CARD AND THE REVIEW (words PROPOSED) — fits in one go; limited by the cost; and its figures: what is sent, what arrives, RWA before and after, the cost. AMENDED 2026-12-24: the review ends in the app's own Swap, for exactly the amount that was quoted", () => {
    const full = scenario("full"), limited = scenario("limited");
    const a = saleCard(full.rail), b = saleCard(limited.rail);
    const rows = (r: typeof full.rail) => r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]?.metrics.map((m) => `${m.label} ${m.value}${m.subValue ? ` (${m.subValue})` : ""}`).join(" | ");
    const modal = src("components/SuggestionReviewModal.tsx"), offer = src("suggestions/swapExecution/executionOffer.ts");
    return (a?.title === "Rebalance Your Allocation" && a.description === "RWA makes up 12.2% of your portfolio, above your 4.0% target. Swap $2,419 of PAXG to USDC to reach your target." && a.impact_text === "Swap $2,419 of PAXG to USDC"
      && rows(full.rail) === "Send 0.672 PAXG ($2,419) | Receive ~2,401 USDC ($2,401) | Current RWA allocation 12.2% | RWA allocation after swap 4.0%"
      && b?.description === "RWA makes up 52.9% of your portfolio, above your 4.0% target. Swap $5,149 of PAXG to USDC to move closer to your target. A larger swap would cost more than 1% right now."
      && limited.asked.length === GOLD_SALE_MAX_QUOTES && limited.asked[0] === limited.request?.fullRaw
      && [full, limited].every(({ rail }) => { const s = rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID]; const l = s?.status === "ready" && s.legs.length === 1 ? s.legs[0] : null; const sizing = rail === full.rail ? full.request?.fullRaw : null; return l != null && l.suggestionCategory === "gold_sale" && l.inputAsset.mint === APPROVED_GOLD_MINT && l.outputAsset.mint === USDC && (sizing == null || l.inputAmountRaw === sizing) && Math.abs((l.inputAmountUsd ?? 0) - usdOf(l.inputAmountRaw)) < 0.01 && Object.entries(rail.swapActionById ?? {}).every(([id, a]) => id === GOLD_SALE_SUGGESTION_ID || !JSON.stringify(a).includes(APPROVED_GOLD_MINT)); })
      && (!modal || !/goldSale|GoldSale/.test(modal)) && (!offer || /"gold_sale"\] as const;/.test(offer))) || JSON.stringify({ a: a?.description, b: b?.description, rows: rows(full.rail), n: limited.asked.length });
  });
  await add("SL-9: NO SALE POSSIBLE — the card stays, greyed, never Top Pick, with the reason (over 1% / no quote), no amount and no review; AMENDED 2026-12-31 (owner: \"2. Agree\"): under its description the action line with no amount, \"Swap PAXG to USDC\"; On Track does not show; while the quotes are being asked there is no card yet; the 8 quotes fit the quote server's own limit for one caller", () => {
    const over = scenario("over_limit"), silent = scenario("no_quote");
    const o = saleCard(over.rail), s = saleCard(silent.rail);
    const checking = runRailWithSale(over.sc.goal, over.sc.positions, { forKey: "", outcome: "checking" });
    // Until 2026-12-31 the greyed card had no action line (impact_text === ""). The owner's "2. Agree": the line with no amount, on every greyed PAXG sale card.
    const bad = [o, s].some((c) => !c || c.status !== "disabled" || c.is_top_pick || c.impact_text !== "Swap PAXG to USDC" || c.impact_text !== GOLD_SALE_IMPACT_TEXT_NO_AMOUNT || c.description !== "RWA makes up 12.2% of your portfolio, above your 4.0% target.");
    return (!bad && o?.disabled_reason_text === "Swapping PAXG to USDC would cost more than 1% right now." && o.disabled_reason_on_hover === true && s?.disabled_reason_on_hover === true && s?.disabled_reason_text === "We couldn\u2019t get a quote for PAXG right now."
      && over.rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID] === undefined && [over.rail, silent.rail, checking].every((r) => !r.cards.some((c) => c.type.startsWith("on_track"))) && saleCard(checking) === undefined
      && GOLD_SALE_MAX_QUOTES <= SWAP_RATE_LIMIT_CONFIG.perCallerBurst) || JSON.stringify({ o, s });
  });
  await add("SL-10: WHICHEVER IS FURTHER FROM ITS TARGET GOES FIRST (owner, 2026-12-28; GOLD_SALE_ORDER_RECORD) — RWA +12.2 against crypto +10.5: only the gold sale shows, Top Pick; crypto -22.1 against RWA +6, no crypto at all with 10.7% RWA (case \"PAXG and USDC, no crypto\"): only the crypto card shows (with RWA switched off both show since 2026-12-30: SL-29), exactly as with the sale switched off, without waiting for a quote, and the PAXG sale comes once the crypto is bought; when no sale is possible the crypto card shows beside the greyed one", () => {
    const first = scenario("gold_first"), blocked = scenario("gold_blocked_rebalance_shows");
    const wait: GoldSaleSizing = { forKey: "", outcome: "checking" };
    type Rail = ReturnType<typeof runRailWithSale>;
    const reb = (r: Rail) => r.cards.find((c) => c.type === "rebalance_to_plan");
    const others = (r: Rail) => JSON.stringify(r.cards.filter((c) => c.id !== GOLD_SALE_SUGGESTION_ID && c.type !== "rebalance_to_plan").map((c) => [c.id, c.description, c.impact_text]));
    const ready = (goal: SavedGoal, ps: WalletPosition[]): GoldSaleSizing => { const r = requestOf(goal, ps); if (!r) throw new Error("no sale asked for"); return { forKey: r.key, outcome: "ready", amountRaw: r.fullRaw, full: true, costPct: 0.6, costUsd: 6, receiveUsdc: "600" }; };
    // Gold first.
    const { goal, positions } = first.sc, checking = runRailWithSale(goal, positions, wait), off = runRailWithSale(goal, positions, undefined, false);
    if (!reb(off) || reb(first.rail) || reb(checking) || first.rail.cards[0].id !== GOLD_SALE_SUGGESTION_ID || !first.rail.cards[0].is_top_pick || others(first.rail) !== others(off) || others(checking) !== others(off)) return JSON.stringify({ gold: first.rail.cards.map((c) => c.id), off: off.cards.map((c) => c.id) });
    // Crypto first.
    const cases: Array<[string, SavedGoal, WalletPosition[]]> = [["both off", OPTED_IN, blocked.sc.positions as WalletPosition[]], ["no crypto", OPTED_IN, [usdc(9000), paxg(0.3)]]];
    for (const [label, g, ps] of cases) {
      const today = runRailWithSale(g, ps, undefined, false);
      if (!reb(today)) return `${label}: no crypto card to compare with`;
      for (const answer of [ready(g, ps), wait]) {
        const r = runRailWithSale(g, ps, answer);
        if (saleCard(r) || r.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || JSON.stringify(r.cards) !== JSON.stringify(today.cards) || r.goldSaleRequest === undefined) return `${label}: ${r.cards.map((c) => c.id).join()}`;
      }
    }
    // The crypto is bought: the sale comes.
    const after = [sol(5000), usdc(4000), paxg(0.3)], then = runRailWithSale(OPTED_IN, after, ready(OPTED_IN, after));
    if (then.cards[0].id !== GOLD_SALE_SUGGESTION_ID || reb(then)) return `after the crypto: ${then.cards.map((c) => c.id).join()}`;
    // The rule itself: a tie goes to crypto; a card that cannot be acted on, or none, holds nothing back.
    const req = requestOf(OPTED_IN, after), act = { is_actionable: true } as Parameters<typeof rebalanceGoesFirst>[1], gap = req ? req.currentRwaPct - req.targetRwaPct : 0;
    if (!rebalanceGoesFirst(req, act, -gap) || !rebalanceGoesFirst(req, act, gap) || rebalanceGoesFirst(req, act, gap - 0.01) || rebalanceGoesFirst(req, null, 90) || rebalanceGoesFirst(req, { ...act, is_actionable: false } as typeof act, 90) || rebalanceGoesFirst(req, act, null) || rebalanceGoesFirst(null, act, 90)) return "the rule";
    // No sale possible.
    const b = runRailWithSale(blocked.sc.goal, blocked.sc.positions, undefined, false);
    return (JSON.stringify(reb(blocked.rail)) === JSON.stringify(reb(b)) && saleCard(blocked.rail)?.status === "disabled" && JSON.stringify(blocked.rail.reviewDetailsById.rebalance_to_plan) === JSON.stringify(b.reviewDetailsById.rebalance_to_plan)
      && GOLD_SALE_ORDER_RECORD.ownerWords === "yes, suggest whichever is further from its target first") || JSON.stringify(blocked.rail.cards.map((c) => c.id));
  });
  await add("SL-11: WHO IS NEVER TOLD TO SELL — PAXG with no price (\"agree on both\"); no RWA target (\"A\", AMENDED 2026-12-25: a cell of 0 only; with RWA off all PAXG is to be sold, SL-20); PROPOSED: an incomplete Safety Buffer, and a holding whose value is unknown (PAXG that cannot be moved: SL-22)", () => {
    const rest = [sol(16470), usdc(9450)], one = [...rest, paxg(1)];
    const cases: Array<[string, SavedGoal, WalletPosition[]]> = [
      ["unpriced", OPTED_IN, [...rest, paxg(1, false)]], ["cell 0", { ...OPTED_IN, timeline: "1_year" }, one],
      ["buffer incomplete", OPTED_IN, [sol(16470), usdc(1500), paxg(1)]],
      ["unknown value", OPTED_IN, [...one, { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition]],
    ];
    for (const [label, goal, ps] of cases) {
      if (requestOf(goal, ps) !== null) return `${label}: a sale was asked for`;
      const r = runRailWithSale(goal, ps, { forKey: "", outcome: "checking" });
      // AMENDED 2026-12-29: with a value unknown the card shows greyed and says why (SL-23). Still no sale, no amount, no swap.
      if (label === "unknown value") { const c = saleCard(r); if (c?.status !== "disabled" || r.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]) return `${label}: ${JSON.stringify(c)}`; continue; }
      if (saleCard(r) || JSON.stringify(r.cards) !== JSON.stringify(runRailWithSale(goal, ps, undefined, false).cards)) return `${label}: the sale's switch changed the cards`;
    }
    return requestOf(OPTED_IN, one) !== null || "the control wallet gives no sale";
  });
  await add("SL-23: AN ASSET HAS NO PRICE (owner, 2026-12-29: \"yes, build the full version, wording ok\") — the Rebalance the known values call for shows GREYED, its reason on the Review button, with no percentage, amount, swap or review: the PAXG sale (RWA on or off) and the crypto / stablecoin one, both ways; AMENDED 2026-12-31: the PAXG card keeps an action line with no amount, \"Swap PAXG to USDC\", the crypto / stablecoin one has none; AMENDED AGAIN 2026-12-31: the reason ends \"\u2026, so we can\u2019t measure your portfolio to size this swap.\" (the owner's words) and the description of the PAXG card with RWA above its target is the owner's \"RWA is above your target. We\u2019ll suggest how much PAXG to swap to USDC once all your assets have a price.\", the other two descriptions as they were; AMENDED LATER ON 2026-12-31 (owner: \"3. Agree\"): the crypto / stablecoin card reads \"Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price.\" above its own action line, \"Swap between crypto and stablecoins\", which names no direction and no amount; AMENDED 2026-12-31 (owner: \"1. agree\", RWA_OFF_SALE_UNPRICED_RECORD): WITH RWA OFF the PAXG sale is no longer greyed for another asset's price, so no greyed PAXG card stands in for it (the sale itself: SL-36); nothing when the known values call for nothing or something else holds the measurement; no line above the cards", () => {
    const noPrice = { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    // Since 2026-12-30 the button names the asset (UNPRICED_ASSET_RECORD; UA-5, UA-6): here it is JUP. Its ending is the owner's of 2026-12-31 (wordingAmended20261231).
    const WHY = "JUP has no price right now, so we can\u2019t measure your portfolio to size this swap.", off = { ...OPTED_IN, rwa_opt_in: false } as SavedGoal, plain = { ...DEMO_GOAL } as SavedGoal;
    const grey = (goal: SavedGoal, ps: WalletPosition[], saleOn = true) => {
      const r = runRailWithSale(goal, ps, saleOn ? { forKey: "", outcome: "checking" } : undefined, saleOn), cards = r.cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.id === "rebalance_to_plan");
      const c = cards[0];
      if ((r as { notice?: string }).notice) return "a notice";
      if (cards.length !== 1 || !c) return cards.length === 0 ? "none" : "two cards";
      if (c.status !== "disabled" || c.is_top_pick || c.disabled_reason_text !== WHY || c.disabled_reason_on_hover !== true || /[0-9]/.test(c.description + c.impact_text) || r.swapActionById?.[c.id] || r.reviewDetailsById[c.id]) return JSON.stringify(c);
      // AMENDED 2026-12-31 (owner: "it should be similar to other rebalance cards, including the description + actionable text"): the
      // PAXG card has its action line, without an amount; the crypto / stablecoin one had none until later that day (owner: "3. Agree"),
      // and has one that names no direction since.
      return `${c.id === GOLD_SALE_SUGGESTION_ID ? "sale" : "rebalance"}: ${c.description} | ${c.impact_text}`;
    };
    const got = [
      grey(OPTED_IN, [sol(16470), usdc(9450), paxg(1), noPrice]), grey(off, [sol(16470), usdc(9450), paxg(1), noPrice]),
      grey(plain, [sol(26000), usdc(4000), noPrice], false), grey(plain, [sol(3000), usdc(27000), noPrice], false),
      // The known values call for nothing; the sale switch is off; the Safety Buffer is short as well; PAXG itself has no price.
      grey(plain, [sol(16470), usdc(13000), noPrice], false), grey(OPTED_IN, [sol(16470), usdc(13000), paxg(0.2), noPrice]),
      grey(OPTED_IN, [sol(16470), usdc(1500), paxg(1), noPrice]),
      // RWA off, the buffer short: the PAXG sale shows beside Top Up, so its greyed one does too. Too much crypto but no loose SOL to sell: no card would be there.
      grey(off, [sol(16470), usdc(1500), paxg(1), noPrice]), grey(plain, [sol(12), { ...sol(26000), id: "jito", type: "token", symbol: "JitoSOL", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", detection: "direct_wallet_balance" } as unknown as WalletPosition, usdc(4000), noPrice], false),
    ];
    // AMENDED 2026-12-31 (owner: "1. agree"): the two RWA-off wallets (the 2nd and the 8th) read "sale: Your investment method is Crypto
    // Only, but you hold PAXG. | Swap PAXG to USDC" until then. The sale now goes ahead, so while its quotes are still being checked
    // (as here) nothing greyed stands in its place, and with crypto inside its range there is no other card of the two: "none". SL-36 has the sale.
    const want = ["sale: RWA is above your target. We\u2019ll suggest how much PAXG to swap to USDC once all your assets have a price. | Swap PAXG to USDC", "none", "rebalance: Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price. | Swap between crypto and stablecoins", "rebalance: Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price. | Swap between crypto and stablecoins", "none", "none", "none", "none", "none"];
    if (JSON.stringify(got) !== JSON.stringify(want)) return JSON.stringify(got);
    // The crypto / stablecoin card's two texts are the constants, word for word as the owner was shown them (2026-12-31, "3. Agree"), with
    // nothing in them that names a direction, a token or a figure; and the builder gives every greyed card of this kind a line, but
    // for the one state in which a PAXG sale may take its place (AMENDED 2026-12-31, after review: SL-37).
    if (REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION !== "Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price." || REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT !== "Swap between crypto and stablecoins" || /SOL|USDC|PAXG|RWA|[0-9$%]/.test(REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION + REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT)
      || !src("suggestions/rebalanceSuggestion.ts").includes('impactTextOverride: of.kind === "sale" ? GOLD_SALE_IMPACT_TEXT_NO_AMOUNT : of.paxgSaleMayFollow === true ? "" : REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT,')) return "the crypto / stablecoin card's texts";
    // RWA off and the USDC ITSELF with no price: the one greyed PAXG card, as before 2026-12-31, naming the USDC.
    const usdcNoPrice = { ...usdc(9450), priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    const offUsdc = runRailWithSale(off, [sol(16470), usdcNoPrice, paxg(1)], { forKey: "", outcome: "checking" }).cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.id === "rebalance_to_plan");
    if (offUsdc.length !== 1 || offUsdc[0].id !== GOLD_SALE_SUGGESTION_ID || offUsdc[0].status !== "disabled" || offUsdc[0].description !== REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION || offUsdc[0].impact_text !== GOLD_SALE_IMPACT_TEXT_NO_AMOUNT || offUsdc[0].disabled_reason_text !== WHY.replace("JUP", "USDC")) return `USDC with no price: ${JSON.stringify(offUsdc)}`;
    // The line is the sale card's own with the amount taken out, and it is drawn by the card's one action-line element, greyed or not.
    if (GOLD_SALE_IMPACT_TEXT_NO_AMOUNT !== "Swap PAXG to USDC" || GOLD_SALE_IMPACT_TEXT.replace("{amount} of ", "") !== GOLD_SALE_IMPACT_TEXT_NO_AMOUNT || !src("components/SuggestionCard.tsx").includes('{card.impact_text && <p className="suggestion-card__impact">{card.impact_text}</p>}')) return "the action line";
    return (/externalPricesLoading: manual\.pricesLoading,/.test(src("components/DashboardBody.tsx")) && /args\.externalPricesLoading === true \|\| \(goldSaleCardKnown != null && !offSaleGoesAhead\) \|\| rebalanceCardKnown != null \? null/.test(src("suggestions/useRailSuggestions.ts"))
      && /goldSaleRequestAsked\?\.wholeUnknown === true && args\.externalPricesLoading === true \? null : goldSaleRequestAsked;/.test(src("suggestions/useRailSuggestions.ts"))) || "wiring: a price on its way";
  });
  await add("SL-22: PAXG THAT CANNOT BE MOVED (owner, 2026-12-28; GOLD_SALE_CANNOT_MOVE_RECORD) — where a sale would be suggested, RWA on or off, the card is greyed with its reason, whatever a quote says and without waiting for one; AMENDED 2026-12-31 (owner: \"2. Agree\"): under its unchanged description the action line with no amount, \"Swap PAXG to USDC\", with an RWA target and with RWA off; every other card is as it was; none under 10%, under $50, or with no price; a movable account is still sold from", () => {
    const rest = [sol(16470), usdc(9450)], offGoal = { ...OPTED_IN, rwa_opt_in: false } as SavedGoal;
    const held = (n: number, withdrawalState: string | undefined, transferabilityState?: string, priced = true) => ({ ...paxg(n, priced), withdrawalState, transferabilityState }) as WalletPosition;
    const states: Array<[string | undefined, string | undefined, string]> = [
      ["currently_unavailable", "frozen", "Your PAXG is frozen by its issuer, so it can\u2019t be sold right now."],
      ["currently_unavailable", "non_transferable", "PAXG can\u2019t be sold right now."], ["emergency_paused", "paused", "PAXG can\u2019t be sold right now."], ["partially_withdrawable", "partially_transferable", "PAXG can\u2019t be sold right now."],
      ["unresolved", "hook_unresolved", "We couldn\u2019t check whether your PAXG can be sold right now."], ["unresolved", "stale", "We couldn\u2019t check whether your PAXG can be sold right now."], [undefined, undefined, "We couldn\u2019t check whether your PAXG can be sold right now."],
    ];
    for (const goal of [OPTED_IN, offGoal]) for (const [w, t, reason] of states) {
      const ps = [...rest, held(1, w, t)], req = requestOf(goal, ps);
      if (!req?.cannotMove) return `${t}: not marked`;
      const without = runRailWithSale(goal, ps, undefined, false).cards.filter((c) => !c.type.startsWith("on_track")).map((c) => c.id).join();
      for (const s of [{ forKey: "", outcome: "checking" as const }, { forKey: req.key, outcome: "ready" as const, amountRaw: req.fullRaw, full: true, costPct: 0.1, costUsd: 1, receiveUsdc: "1" }]) {
        const r = runRailWithSale(goal, ps, s), c = saleCard(r);
        // Until 2026-12-31: impact_text === "". The description is the one from before (the share as each method states it), and no amount anywhere on the card.
        const said = goal === OPTED_IN ? /^RWA makes up [0-9.]+% of your portfolio, above your [0-9.]+% target\.$/ : /^Your investment method is Crypto Only, but PAXG makes up [0-9.]+% of your portfolio\.$/;
        if (c?.status !== "disabled" || c.is_top_pick || c.disabled_reason_text !== reason || c.disabled_reason_on_hover !== true || c.impact_text !== "Swap PAXG to USDC" || !said.test(c.description) || /\$/.test(c.description + c.impact_text) || r.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]) return `${t}: ${JSON.stringify(c)}`;
        if (r.cards.filter((x) => x.id !== GOLD_SALE_SUGGESTION_ID).map((x) => x.id).join() !== without) return `${t}: the other cards changed`;
      }
    }
    if ([[...rest, held(0.3, "currently_unavailable", "frozen")], [...rest, held(1, "currently_unavailable", "frozen", false)]].some((ps) => requestOf(OPTED_IN, ps) !== null)) return "under 10%, or no price";
    if (requestOf(offGoal, [...rest, held(0.0138, "currently_unavailable", "frozen")]) !== null) return "under $50";
    const two = requestOf(OPTED_IN, [...rest, { ...held(2, "currently_unavailable", "frozen"), id: "paxg-2" }, paxg(1)]);
    const hook = src("suggestions/useGoldSaleSizing.ts");
    return (two != null && !two.cannotMove && two.fullRaw === "1000000" && GOLD_SALE_CANNOT_MOVE_RECORD.ownerWords === "yes, build the greyed-out card, wording ok" && (!hook || /request && !request\.cannotMove \?/.test(hook))) || JSON.stringify(two);
  });
  await add("SL-23: A FROZEN PAXG ROW SAYS SO, at any share (owner, 2026-12-28) — paused or movable PAXG does not, nor another frozen token; the table uses this note", () => {
    const row = (transferabilityState: string, mint: string = APPROVED_GOLD_MINT) => liquidRowNote(null, { ...paxg(0.1), mint, transferabilityState } as WalletPosition);
    const card = src("components/LiquidAssetsCard.tsx");
    return (row("frozen") === "Frozen by its issuer" && row("paused") === null && row("fully_transferable") === null && row("frozen", USDC) === null && (!card || /liquidRowNote\(completeness, p\)/.test(card))) || String(row("frozen"));
  });
  await add("SL-12: AN ANSWER IS USED ONLY FOR THE WALLET IT WAS WORKED OUT FOR — another amount reads as still being checked; one past the target, under the minimum or over 1% is never shown", () => {
    const { request, sizing, sc } = scenario("full");
    if (!request || sizing?.outcome !== "ready") return "no sale";
    const over = String(BigInt(request.fullRaw) + 1n);
    const kind = (s: GoldSaleSizing) => goldSaleOutcome(request, s)?.outcome;
    const other = runRailWithSale(sc.goal, [sol(16470), usdc(9450), paxg(1.5)], sizing);
    return (kind(sizing) === "ready" && kind({ ...sizing, forKey: "x" }) === "checking" && kind({ ...sizing, amountRaw: over }) === "unavailable" && kind({ ...sizing, amountRaw: "100" }) === "unavailable" && kind({ ...sizing, costPct: 1.2 }) === "unavailable"
      && goldSaleOutcome(request, undefined) === null && goldSaleOutcome(null, sizing) === null && saleCard(other) === undefined) || JSON.stringify(sizing);
  });
  await add("SL-13: THE SWITCHES CHANGE NOTHING FOR ANYONE ELSE — for seven wallets and five kinds of user everything the rail hands back is the same text with the sale switched on or off when no sale is indicated; with the sale switched off an answer handed in is ignored; a host that asks no quotes gets today's cards", () => {
    const text = (v: unknown) => JSON.stringify(v, (k, x) => (k === "evaluatedAt" || k === "goldSaleRequest" || k === "goldSaleWallet" || k === "goldSaleBesideRebalance" ? undefined : x));
    const wallets = [[sol(16470), usdc(10530)], [sol(16470), usdc(9450), paxg(0.3)], [sol(36000), usdc(14000)], [sol(26000), usdc(24000), paxg(0.3)], [sol(16470), usdc(9450), paxg(1)], [sol(5400), usdc(4200), paxg(3)], [sol(18000), usdc(23400), paxg(1)]];
    const goals: Array<[string, SavedGoal]> = [["never", DEMO_GOAL], ["off", { ...DEMO_GOAL, rwa_opt_in: false }], ["cell 0", { ...OPTED_IN, timeline: "1_year" }], ["target", OPTED_IN], ["target low", { ...OPTED_IN, risk_tolerance: "low" }]];
    let indicated = 0;
    for (const [label, goal] of goals) for (const [i, ps] of wallets.entries()) {
      const off = runRailWithSale(goal, ps, undefined, false), handed = { forKey: "", outcome: "checking" as const };
      if (text(runRailWithSale(goal, ps, handed, false)) !== text(off)) return `${label}, wallet ${i}: an answer was used with the switch off`;
      if (text(runRailWithSale(goal, ps, undefined)) !== text(off)) return `${label}, wallet ${i}: a host that asks no quotes sees a change`;
      if (off.goldSaleRequest !== undefined) return `${label}, wallet ${i}: a sale is asked for with the switch off`;
      if (off.rwaMeasurement?.goldSaleIndicated) { indicated += 1; continue; }
      if ((label === "never" || label === "off") && ps.some((p) => p.symbol === "PAXG")) continue; // RWA off, PAXG held: SL-20
      if (text(runRailWithSale(goal, ps, handed)) !== text(off)) return `${label}, wallet ${i}: the switch changed the rail`;
    }
    return indicated === 4 || `${indicated} runs with a sale indicated`;
  });

  await add("SL-20: RWA OFF AND PAXG HELD (owner, 2026-12-25: \"if rwa is off, let's tell user to sell his paxg\") — all of it, at any share from $50, never switched on or switched off alike; in parts when the cost calls for it; greyed when no sale is possible; no On Track meanwhile; beside the Safety Buffer's card, below it; not without a saved goal, a price, a movable token, nor while the wallet's plan record is still being read; AMENDED 2026-12-31 (owner: \"1. agree\"): another asset with no price no longer stops it (SL-36), the USDC with no price still does", () => {
    const off: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false }, ready = (r: { key: string; fullRaw: string }, amountRaw = r.fullRaw, limited = false): GoldSaleSizing => ({ forKey: r.key, outcome: "ready", amountRaw, full: amountRaw === r.fullRaw, ...(limited ? { limitedByCost: true as const } : {}), costPct: 0.6, costUsd: 6, receiveUsdc: "1073" });
    const wallet = [sol(16470), usdc(9450), paxg(0.3)], req = requestOf(off, wallet);
    if (!req || req.fullRaw !== "300000" || !req.rwaOff || !req.reachesTarget || requestOf(DEMO_GOAL, wallet)?.fullRaw !== "300000") return `the request: ${JSON.stringify(req)}`;
    const rail = runRailWithSale(off, wallet, ready(req)), card = saleCard(rail), rows = rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]?.metrics.map((m) => `${m.label} ${m.value}`).join(" | ") ?? "";
    if (card?.description !== "Your investment method is Crypto Only, but PAXG makes up 4.0% of your portfolio. Swap $1,080 of PAXG to USDC." || !rows.includes("Current RWA allocation 4.0% | RWA allocation after swap 0.0%")) return `the card: ${card?.description} / ${rows}`;
    const leg = rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID];
    if (leg?.status !== "ready" || leg.legs[0].inputAmountRaw !== "300000" || leg.legs[0].inputAsset.mint !== APPROVED_GOLD_MINT || leg.legs[0].outputAsset.mint !== USDC) return "the swap";
    const part = saleCard(runRailWithSale(off, wallet, ready(req, "150000", true)));
    if (part?.description !== "Your investment method is Crypto Only, but PAXG makes up 4.0% of your portfolio. Swap $540 of PAXG to USDC. A larger swap would cost more than 1% right now.") return `in parts: ${part?.description}`;
    const over = saleCard(runRailWithSale(off, wallet, { forKey: req.key, outcome: "none_within_limit" }));
    if (over?.status !== "disabled" || over.description !== "Your investment method is Crypto Only, but PAXG makes up 4.0% of your portfolio.") return `greyed: ${over?.description}`;
    if ([ready(req), { forKey: req.key, outcome: "checking" as const }].some((s) => runRailWithSale(off, wallet, s).cards.some((c) => c.type.startsWith("on_track")))) return "On Track shows";
    const short = [sol(16470), usdc(1500), paxg(0.3)], shortReq = requestOf(off, short), only = [paxg(1)], onlyReq = requestOf(off, only);
    if (!shortReq || !onlyReq) return "none with the buffer short";
    for (const [ps, r] of [[short, shortReq], [only, onlyReq]] as const) {
      const cards = runRailWithSale(off, ps, ready(r)).cards;
      if (cards.length !== 2 || cards[0].id === GOLD_SALE_SUGGESTION_ID || cards[1].id !== GOLD_SALE_SUGGESTION_ID) return `beside the buffer: ${cards.map((c) => c.id).join()}`;
    }
    const unknown = { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    const none: Array<[string, WalletPosition[]]> = [["under $50", [sol(16470), usdc(9450), paxg(0.0138)]], ["no price", [sol(16470), usdc(9450), paxg(1, false)]], ["the USDC with no price", [sol(16470), { ...usdc(9450), priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition, paxg(0.3)]], ["PAXG and another asset with no price", [sol(16470), usdc(9450), paxg(1, false), unknown]], ["under $50, another asset with no price", [sol(16470), usdc(9450), paxg(0.0138), unknown]], ["no PAXG", [sol(16470), usdc(9450)]]];
    for (const [label, ps] of none) if (requestOf(off, ps) !== null) return `${label}: a sale was asked for`;
    // AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD). Until then "unknown value" was in the list above: no sale.
    // Another asset with no price: the very same sale (same amounts, same key), marked as measured from an incomplete whole.
    const beside = requestOf(off, [...wallet, unknown]);
    if (!beside || beside.key !== req.key || beside.fullRaw !== req.fullRaw || beside.minRaw !== req.minRaw || beside.wholeUnknown !== true || req.wholeUnknown !== undefined) return `unknown value: ${JSON.stringify(beside)}`;
    return requestOf(null as unknown as SavedGoal, wallet) === null || "without a saved goal";
  });

  // ---------------- The record, the words, the gallery ----------------
  await add("SL-14: THE RECORD — a new dated entry that claims no new words of his, quotes only replies already on record, lists what is PROPOSED, and leaves \"staking beside flagged gold\" undecided (as built: it still shows); the older entries still pass; the strings are approved (\"wording ok\", 2026-12-24) except the two he was not shown, and spelled only in approvedCopy", () => {
    const v = validateGoldSaleStage6Record(), copy = src("state/approvedCopy.ts");
    const block = copy.slice(copy.indexOf("RWA TARGET, STAGE 6 (2026-12-24)"), copy.indexOf("export const GOLD_SALE_AFTER_LABEL"));
    const spelled = ["suggestions/goldSaleSuggestion.ts", "suggestions/goldSaleSizing.ts", "suggestions/useRailSuggestions.ts", "components/SuggestionReviewModal.tsx"].filter((f) => /["'`][^"'`\n]*(of PAXG to USDC|RWA makes up|RWA allocation after|Estimated cost)/.test(src(f).replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "")));
    return (v.valid && validateGoldRwaAnswersRecord().valid && validateGoldPlanStage5Record().valid && GOLD_SALE_STAGE6_RECORD.newOwnerWords.length === 0
      && scenario("full").rail.cards.some((c) => c.type === "stake_idle_sol")
      && (!copy || (/APPROVED 2026-12-24 \("wording ok"\), except the lines still marked PROPOSED/.test(block) && (block.match(/\/\*\* PROPOSED/g) ?? []).length === 0 && spelled.length === 0))) || `${v.errors.join("; ")} ${spelled.join()} ${(block.match(/\/\*\* PROPOSED\./g) ?? []).length}`;
  });
  await add("SL-15: the gallery shows every state the checks above measure (cases 22 to 27), draws them with the product's own card and review, and asks, saves and reads nothing", () => {
    const page = src("pages/rwaSaleTestingFixtures.tsx"), tab = src("pages/rwaTargetTestingFixtures.tsx");
    const action = goldSaleQuoteAction("277816", "x");
    return (RWA_SALE_SCENARIOS.map((s) => s.key).join() === "full,limited,over_limit,no_quote,gold_first,gold_blocked_rebalance_shows" && RWA_SALE_SCENARIOS.every((s, i) => s.label.startsWith(`${22 + i} · `))
      && action.inputAsset.mint === APPROVED_GOLD_MINT && action.outputAsset.mint === USDC && action.suggestionCategory === "gold_sale" && action.inputAmountTokens === "0.277816"
      && (!page || (!/useLendWallet|localStorage|fetch|useGoldSaleSizing/.test(page) && /<SuggestionCard /.test(page) && /<SuggestionReviewModal /.test(page))) && (!tab || /\.\.\.RWA_SALE_GALLERY_CASES[,\]]/.test(tab))) || RWA_SALE_SCENARIOS.map((s) => s.label).join(" ; ");
  });

  // ---------------- After the review of stages 5 and 6 (2026-12-24) ----------------
  await add("SL-16: WITH A LOAN the 10% line and the sale read the Dashboard card's own total (the loan taken off) — SOL $16,470, USDC $14,000, $3,240 of PAXG, a $6,000 loan: the card says 11.7% and recommends $1,108, a sale is suggested, and it goes down to that $1,108; without the loan the same wallet is at 9.6% and gets none. Rebalance asks that same total whether the RWA target is reached ($1,100 of PAXG: yes with the loan, no without)", () => {
    const loan = { ...usdc(0), id: "loan", type: "protocol", symbol: "USDH", mint: "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", side: "borrowed", amount: "1", uiAmount: 6000, valueUsd: -6000, detection: "protocol_position" } as unknown as WalletPosition;
    const wallet = [sol(16470), usdc(14000), paxg(0.9)], withLoan = [...wallet, loan];
    const a = requestOf(OPTED_IN, withLoan), rail = runRailWithSale(OPTED_IN, withLoan, undefined);
    const whole = 16470 + 14000 + 3240 - 6000, t = rail.targetSummary?.rwa;
    const card = deriveRwaAllocationCard({ rwaTarget: t, wholeTotalUsd: whole, stableUsd: 14000, goldUsd: 3240, goldUnpriced: false, bufferTargetUsd: 3000 });
    // $1,100 is over 4% of what is left after the loan and under 4% of the gross value.
    const bases = [[...[sol(16470), usdc(14000), paxg(1100 / 3600)], loan], [sol(16470), usdc(14000), paxg(1100 / 3600)]].map((ps) => withGoldClass(true, () => runRailWithSale(OPTED_IN, ps, undefined).rwaMeasurement?.reached));
    if (bases.join() !== "true,false") return `Rebalance: ${bases.join()}`;
    return (a !== null && card !== null && Math.abs(a.currentRwaPct - (card.current.rwaPct ?? 0)) < 1e-6 && Math.abs(3240 - usdOf(a.fullRaw) - card.recommended.rwaUsd) < 0.01 && Math.round(card.recommended.rwaUsd) === 1108 && a.wholeUsd === whole
      && Math.abs((rail.rwaMeasurement?.recommendedRwaUsd ?? 0) - card.recommended.rwaUsd) < 1e-6 && requestOf(OPTED_IN, wallet) === null) || JSON.stringify({ a, card: card?.recommended, m: rail.rwaMeasurement });
  });
  await add("SL-17: THE CARD NEVER SAYS \"to reach your target\" WHEN IT DOES NOT — $10,800 of PAXG in two equal token accounts: one is sold from ($5,400 of the $9,984 needed), so the sentence says closer, gives no cost as the reason (words PROPOSED), and the amount is called partial; and \"RWA allocation after swap\" for 9.97% reads 9.9%, never 10.0%", () => {
    const two = [sol(5400), usdc(4200), paxg(1.5), { ...paxg(1.5), id: "second" }];
    const r = runRwaSaleRail({ goal: OPTED_IN, positions: two, cost: () => 0.6 }), c = saleCard(r.rail);
    const near = [sol(20000), usdc(14400), paxg(2)], req = requestOf(OPTED_IN, near);
    if (!req) return "no sale";
    const amountRaw = String(Math.round(((7200 - 41600 * 0.0997) / 3600) * 1e6));
    const after = runRailWithSale(OPTED_IN, near, { forKey: req.key, outcome: "ready", amountRaw, full: false, costPct: 0.99, costUsd: 1, receiveUsdc: "3000" }).reviewDetailsById[GOLD_SALE_SUGGESTION_ID]?.metrics.find((m) => m.label === "RWA allocation after swap")?.value;
    return (r.request?.reachesTarget === false && usdOf(r.request.fullRaw) === 5400 && c?.description === "RWA makes up 52.9% of your portfolio, above your 4.0% target. Swap $5,400 of PAXG to USDC to move closer to your target."
      && scenario("full").request?.reachesTarget === true && after === "9.9%") || JSON.stringify({ d: c?.description, after });
  });
  await add("SL-18: THE 1% LIMITS BELONG TO ONE EXACT PAIR — an allowance covers PAXG to USDC and no other token or direction; a comparison that only calls itself \"gold_sale\", with no allowance, keeps the ordinary 0.50% limits; the sale's switch is on for exactly \"true\" (\" true\", \"true \" and \"TRUE\" are off)", async () => {
    const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    const req = { inputMint: APPROVED_GOLD_MINT, outputMint: USDC, inputDecimals: 6, outputDecimals: 6, category: "gold_sale" };
    const allowance = withGoldClass(true, () => goldSaleAllowance(req, () => "true"));
    const a = (await quoteServer().ask("277816")).body as SwapQuoteComparisonAssessment;
    // The server's own candidates, judged again (their old verdict is taken off), with and without the allowance.
    const again = (goldSale: typeof allowance) => compareSwapQuotes({ suggestionCategory: "gold_sale", inputAsset: { symbol: "PAXG", mint: APPROVED_GOLD_MINT, decimals: 6 }, outputAsset: { symbol: "USDC", mint: USDC, decimals: 6 }, requestedInputAmountRaw: "277816", inputAmountUsd: IN_USD, comparedAtMs: NOW, pairClass: "minor", candidates: a.candidates.map((c) => ({ ...c, eligible: false, exclusionReasons: c.providerId === "raydium" ? c.exclusionReasons : [] })), goldSale } as never);
    const off = [" true", "true ", "TRUE", "1", "", undefined].filter((v) => isGoldSaleExecutionEnabled(() => v));
    return (allowance !== null && goldSaleApproves(APPROVED_GOLD_MINT, USDC, allowance) && !goldSaleApproves(BONK, USDC, allowance) && !goldSaleApproves(USDC, APPROVED_GOLD_MINT, allowance) && !goldSaleApproves(APPROVED_GOLD_MINT, USDC, null)
      && again(allowance).selectedProviderId === "jupiter" && again(null).selectedProviderId === null && again(null).blockingReasons.includes("price_impact_high") && off.length === 0) || JSON.stringify({ with: again(allowance).blockingReasons, without: again(null).blockingReasons, off });
  });
  await add("SL-19: THE REVIEW'S RECORD — a new dated entry that claims no new words of his, quotes only replies on record, and lists what is PROPOSED and not decided; and in the design-system run every source file the stage 5 and 6 checks read IS there (they pass without looking when a file cannot be read)", () => {
    const v = validateGoldStages56ReviewRecord();
    const files = ["components/RealWalletSuggestionsRail.tsx", "components/DcaReviewModal.tsx", "components/DashboardBody.tsx", "components/SuggestionReviewModal.tsx", "state/approvedCopy.ts", "pages/rwaPlanTestingFixtures.tsx", "pages/rwaSaleTestingFixtures.tsx", "pages/rwaTargetTestingFixtures.tsx",
      "suggestions/dcaReview.ts", "suggestions/contributionSplitSuggestion.ts", "suggestions/dcaUsdcFunding.ts", "suggestions/useRailSuggestions.ts", "suggestions/useGoldSaleSizing.ts", "suggestions/goldSaleSuggestion.ts", "suggestions/goldSaleSizing.ts", "server/swapExecution/executionHandler.ts"];
    const here = existsSync("src/suggestions/suggestionEngine.fixtures.ts") && existsSync("src/components"); // the design system's own layout
    const missing = here ? files.filter((f) => src(f).length === 0) : [];
    return (v.valid && GOLD_STAGES_5_6_REVIEW_RECORD.newOwnerWords.length === 0 && validateGoldSaleStage6Record().valid && missing.length === 0) || `${v.errors.join("; ")} cannot be read: ${missing.join(", ")}`;
  });

  // ---------------- GLDx and XAUt0: counted as RWA, never bought or sold ----------------
  /** As the wallet read leaves a token outside our list that Jupiter has verified. */
  const counted = (i: 0 | 1, usd: number, over: Partial<WalletPosition> = {}): WalletPosition => {
    const t = COUNTED_RWA_TOKENS[i];
    return { id: `x-${t.symbol}`, source: "wallet", type: "token", symbol: `${t.mint.slice(0, 4)}\u2026${t.mint.slice(-4)}`, name: "Unknown token", mint: t.mint, amount: String(Math.round((usd / 360) * 1e6)), uiAmount: usd / 360, decimals: 6, priceUsd: 360, valueUsd: usd, detection: "direct_wallet_balance", apy: null, listing: { symbol: t.symbol, name: t.name, iconUrl: null, source: "jupiter_verified" }, ...over } as WalletPosition;
  };
  const RWA_TARGET = { targetStablePct: 36.5, targetCryptoPct: 63.5, targetStableUsd: null, targetCryptoUsd: null, targetConfidence: "full", marketExcluded: false, marketExclusionReason: null, marketAdjustmentVsProfileOnlyPct: 0, methodologyVersion: "fixture", policyVersion: "fixture", rebalanceTargetEligible: true, dcaTargetEligible: true, onTrackTargetEligible: true,
    rwa: { targetRwaPct: 4, portfolioCryptoPct: 60.96, portfolioStablePct: 35.04, targetRwaUsd: null, portfolioCryptoUsd: null, portfolioStableUsd: null, policyId: "fixture", policyVersion: "fixture" } } as unknown as CanonicalTargetAllocation;
  await add("SL-24: GLDx AND XAUt0 COUNT AS RWA (owner, 2026-12-28, D17: \"yes, count GLDx and XAUt0 as RWA everywhere\") \u2014 $1,080 or $2,160 of either is measured exactly like the same dollars of PAXG, RWA on and off, by Rebalance, the Dashboard card and the charts; at the target the plan has no PAXG part; not a look-alike on another mint, a debt, or anything with the gold class off", () => {
    // The whole measurement but its two flags about selling: only PAXG is ever sold (SL-28).
    const withoutSaleFlags = (r: object) => JSON.stringify(r, (k, v) => (k === "goldSaleIndicated" || k === "overLineNothingToSell" ? undefined : v));
    const out: string[] = [], seen = new Set<string>();
    // The whole Rebalance measurement, with an RWA target and without one, and every card but the sale of PAXG itself.
    for (const target of [RWA_TARGET, { ...RWA_TARGET, rwa: undefined }]) for (const solUsd of [6000, 16470, 36000]) for (const usd of [360, 1080, 2160, 5400]) for (const i of [0, 1] as const) {
      const measure = (gold: WalletPosition) => withoutSaleFlags(withGoldClass(true, () => deriveRebalanceAssessment({ positions: splitCountedPositions([sol(solUsd), usdc(9450), gold]).counted, targetAllocation: target, requiredBufferUsd: 3000, generatedAt: NOW })));
      const a = measure(paxg(usd / 3600)), b = measure(counted(i, usd));
      if (a !== b || !a.includes(`"otherClassifiedAssetValueUsd":${usd}`)) out.push(`${solUsd} ${usd} ${i}: ${a.slice(0, 200)} / ${b.slice(0, 200)}`);
      seen.add(a);
    }
    for (const goal of [OPTED_IN, DEMO_GOAL]) for (const usd of [360, 1080, 2160]) for (const i of [0, 1] as const) {
      const rest = [sol(16470), usdc(9450)];
      const a = runRailWithSale(goal, [...rest, paxg(usd / 3600)], undefined), b = runRailWithSale(goal, [...rest, counted(i, usd)], undefined);
      const read = (r: typeof a) => JSON.stringify(r.cards.map((c) => [c.id, c.description]));
      if (read(a) !== read(b)) out.push(`${usd} ${i}: ${read(a)} / ${read(b)}`);
    }
    const g = counted(0, 1080), x = counted(1, 1080);
    const on = withGoldClass(true, () => [isRwaPosition(g), isRwaPosition(x), isRwaPosition(counted(0, 1080, { mint: "FakeGLDx" })), isRwaPosition(counted(0, 1080, { side: "borrowed" })), deriveRwaValue([g, x, paxg(1)]), deriveGoldValue([g, x, paxg(1)])]);
    const off = withGoldClass(false, () => [isRwaPosition(g), isCountedRwaMint(g.mint), deriveRwaValue([g, x])]);
    return (out.length === 0 && seen.size === 24 && on.join() === "true,true,false,false,5760,3600" && off.join() === "false,false,0" && COUNTED_RWA_TOKENS.map((t) => t.mint).join() === `${GLDX},AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P`
      && COUNTED_RWA_RECORD.ownerWords === "yes, count GLDx and XAUt0 as RWA everywhere") || `${out.join(" ; ")} | ${on.join()} | ${off.join()}`;
  });
  await add("SL-25: THEY ARE NEVER SOLD \u2014 RWA over 10% through GLDx alone: no sale; with some PAXG: only that PAXG, and the card says \"to move closer\"; RWA off: the card names PAXG's own share, and the review's share after the sale is what GLDx leaves, never 0; GLDx alone with RWA off: nothing; and neither is a Rebalance source, a Trim, a Sell or a Burn", () => {
    const rest = [sol(11970), usdc(9450)], quote: FixtureCost = () => 0.3;
    const run = (goal: SavedGoal, ps: WalletPosition[]) => { const r = runRwaSaleRail({ goal, positions: ps, cost: quote }); const c = saleCard(r.rail); return { r, c, d: r.rail.reviewDetailsById?.[GOLD_SALE_SUGGESTION_ID]?.metrics?.map((m) => `${m.label}=${m.value}`).join("|") ?? "" }; };
    const alone = run(OPTED_IN, [...rest, counted(0, 6000)]), both = run(OPTED_IN, [...rest, counted(0, 6000), paxg(0.1)]), offBoth = run(DEMO_GOAL, [...rest, counted(0, 6000), paxg(0.5)]), offAlone = run(DEMO_GOAL, [...rest, counted(1, 6000)]);
    const heavy = withGoldClass(true, () => deriveRebalanceAssessment({ positions: [sol(36000), usdc(4000), counted(0, 6000)], targetAllocation: RWA_TARGET, requiredBufferUsd: 3000, generatedAt: NOW }));
    const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;
    const saw = [alone.r.request === null && !alone.c, both.r.request?.fullRaw === "100000" && both.r.request.reachesTarget === false && /to move closer to your target/.test(both.c?.description ?? "") && /RWA makes up 22\.9%/.test(both.c?.description ?? ""),
      offBoth.r.request?.fullRaw === "500000" && (offBoth.c?.description ?? "").includes(`PAXG makes up ${pct((1800 / 29220) * 100)}`) && offBoth.d.includes(pct((7800 / 29220) * 100)) && offBoth.d.includes(pct((6000 / 29220) * 100)) && !offBoth.d.includes("=0.0%"),
      offAlone.r.request === null && !offAlone.c, heavy.direction === "crypto_to_stables" && heavy.sourceCandidates.length > 0 && !heavy.sourceCandidates.some((c) => c.positionId === "x-GLDx"),
      withGoldClass(true, () => !isCleanupCandidate(counted(0, 0, { valueUsd: null, priceUsd: null, amount: "5" })) && isProtectedFromBurn(GLDX)), withGoldClass(false, () => isCleanupCandidate(counted(0, 0, { valueUsd: null, priceUsd: null, amount: "5" })) && !isProtectedFromBurn(GLDX))];
    return saw.every(Boolean) || `${saw.join()} | ${both.c?.description} | ${offBoth.c?.description} | ${offBoth.d}`;
  });
  await add("SL-26: PAXG WITH NO PRICE BESIDE GLDx \u2014 the RWA share is not shown, and the GLDx is not called crypto", () => {
    const c = withGoldClass(true, () => deriveRwaAllocationCard({ rwaTarget: { targetRwaPct: 4, portfolioCryptoPct: 61, portfolioStablePct: 35 }, wholeTotalUsd: 27000, stableUsd: 9450, goldUsd: 1080, goldUnpriced: true, bufferTargetUsd: 3000 }));
    return (c?.current.cryptoUsd === 16470 && c.current.rwaPct === null && c.current.rwaUsd === null) || JSON.stringify(c?.current);
  });

  await add("SL-27: GLDx WITH NO VALUE THAT DAY, or beside PAXG with no price \u2014 no \"Buy PAXG\" and no open PAXG part while its value is not known (it may fill the target), the same cards otherwise; only a held, counted mint does that; and the 10% note needs PAXG", () => {
    const nowMs = Date.parse("2026-12-10T10:00:00Z"), lost = counted(0, 0, { valueUsd: null, priceUsd: null, listing: undefined, amount: "300000000" });
    const at = (goal: SavedGoal, unvalued: boolean) => withGoldClass(true, () => withGoldPurchaseButton(true, () => deriveRailSuggestions({ positions: [sol(15000), usdc(12000)], pricedAsOf: nowMs, goal, dataMode: "real_wallet", externalMeasurementPositions: [],
      marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs, contributionSchedule: { nowMs, record: null }, ...(unvalued ? { countedRwaUnvalued: true } : {}) })));
    const noPlan = { ...OPTED_IN, monthly_saving_goal: null } as SavedGoal, ids = (unvalued: boolean) => at(noPlan, unvalued).cards.map((c) => c.id);
    const plain = ids(false), paused = ids(true);
    const months = [false, true].map((u) => JSON.stringify(at(OPTED_IN, u).dcaReviewById ?? {}));
    const left = withGoldClass(true, () => [holdsUnvaluedCountedRwa(splitCountedPositions([sol(1), lost]).leftOut), holdsUnvaluedCountedRwa([{ ...lost, amount: "0" }]), holdsUnvaluedCountedRwa([{ ...lost, mint: "FakeGLDx" }]), holdsUnvaluedCountedRwa([])]);
    const lifted = existsSync("src/components") ? /holdsUnvaluedCountedRwa\(leftOutPositions/.test(src("suggestions/useRailSuggestions.ts")) && /rwaAboveTargetHeld && isGoldSaleSuggestionEnabled\(\) && deriveGoldValue\(/.test(src("components/DashboardBody.tsx")) : true;
    return (months[0].includes("PAXG") && months[0] !== months[1] && /can’t be bought right now/.test(months[1]) && !/can’t be bought right now/.test(months[0]) && plain.includes(GOLD_TOP_UP_SUGGESTION_ID) && !paused.includes(GOLD_TOP_UP_SUGGESTION_ID) && left.join() === "true,false,false,false" && withGoldClass(false, () => holdsUnvaluedCountedRwa([lost])) === false
      && lifted) || JSON.stringify({ plain, paused, left, lifted, months });
  });

  await add("SL-28: OVER 10% ONLY BECAUSE OF GLDx OR XAUt0 (owner, 2026-12-28: \"yes, all OK, show the three information cards\") \u2014 the three cards show, also far over the line, with under $50 of PAXG, or with PAXG that has no price; never beside a PAXG sale, a Rebalance that can be made, or an incomplete Safety Buffer; PAXG alone as before", () => {
    const INFO = "on_track_goal_check,on_track_expense_benchmark,on_track_safety_buffer";
    const measure = (ps: WalletPosition[]) => withGoldClass(true, () => deriveRebalanceAssessment({ positions: withoutUnpricedGold(ps), targetAllocation: RWA_TARGET, requiredBufferUsd: 3000, generatedAt: NOW, ...(ps.some(isUnpricedGold) ? { goldUnpriced: true } : {}) }));
    const usdt = (usd: number) => ({ ...usdc(usd), id: "usdt", symbol: "USDT", name: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" }) as WalletPosition;
    const buffer = (complete: boolean) => ({ presentationState: complete ? "complete" : "definite_shortfall", targetMonths: 3, verifiedLiquidStableValueUsd: complete ? 9000 : 1000, targetUsd: 3000 }) as unknown as SafetyBufferAssessment;
    const none = { visibleCandidateCount: 0, visibleActionableCandidateCount: 0, visibleInformationalCandidateCount: 0, hasHigherPriorityVisibleCandidate: false, materialSignals: [], suppressedMaterialSignals: [], filteredMaterialSignals: [], unresolvedPotentialSignals: [], candidateSetState: "empty" } as OnTrackCandidateContext;
    const info = (ps: WalletPosition[], complete = true) => buildOnTrackCardsFromAssessment(deriveOnTrackAssessment({ safetyBufferAssessment: buffer(complete), rebalanceAssessment: measure(ps), candidateContext: none, generatedAt: NOW }), { financialGoal: "build_long_term_wealth", timeline: "5_years", monthlyExpensesUsd: 1000 }, NOW).map((c) => c.id).join();
    const base = [sol(16470), usdc(9450)], unpriced = withGoldClass(true, () => paxg(0.1, false));
    const shows = [info([...base, counted(0, 3600)]), info([...base, counted(1, 3600)]), info([...base, counted(0, 20000)]), info([...base, counted(0, 3600), paxg(40 / 3600)]), info([...base, counted(0, 3600), unpriced]),
      // $588 of stablecoins above their target that the app cannot swap (USDT): without the GLDx the drift is 8 points, inside the range.
      info([sol(13800), usdc(3000), usdt(8100), counted(0, 5100)])];
    // PAXG worth selling; crypto far short with stablecoins to spare; too much crypto; the buffer not full; PAXG alone, also under $50.
    const hides = [info([...base, counted(0, 3600), paxg(0.05)]), info([sol(6000), usdc(16000), counted(0, 3600)]), info([sol(30000), usdc(4000), counted(0, 4000)]), info([...base, counted(0, 3600)], false), info([...base, paxg(1)]), info([sol(270), usdc(150), paxg(48 / 3600)])];
    const flags = [measure([...base, counted(0, 3600)]).rwa, measure([...base, paxg(1)]).rwa, measure([...base, counted(0, 1080)]).rwa].map((r) => `${r?.goldSaleIndicated} ${r?.overLineNothingToSell}`).join();
    return (shows.every((x) => x === INFO) && hides.every((x) => x === "") && flags === "false true,true false,false false" && COUNTED_RWA_RECORD.laterOwnerWords === "yes, all OK, show the three information cards") || JSON.stringify({ shows, hides, flags });
  });

  await add("SL-29: RWA OFF — THE PAXG SALE BESIDE THE REBALANCE CARD (owner, 2026-12-30: \"beside\"; RWA_OFF_SALE_BESIDE_RECORD) — $72 of PAXG in $28,700 with crypto 28.6 points under its target: BOTH cards show, each with its own review and swap, the crypto card the very one it is with the sale switched off; the same with too much crypto, and when PAXG is the one further from its target; the crypto card does not wait for the sale's quotes; ONE AT A TIME: while one is on its way the other's button waits, and it is worked out again from the read that shows how it ended; PAXG alone: the sale alone; an asset with no price: the sale beside the GREYED crypto card (AMENDED 2026-12-31, owner: \"1. agree\"; it was one greyed card, the sale's); WITH AN RWA TARGET NOTHING CHANGES: one of the two, as recorded before this change", () => {
    const OFF: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false }, wait: GoldSaleSizing = { forKey: "", outcome: "checking" };
    type Rail = ReturnType<typeof runRailWithSale>;
    const answers = (goal: SavedGoal, ps: WalletPosition[]) => { const r = requestOf(goal, ps); if (!r) throw new Error("no sale asked for"); return { req: r, ready: sizeFromFixtureCost(r, () => 0.6).sizing, over: sizeFromFixtureCost(r, () => 1.3).sizing }; };
    const two = (r: Rail) => r.cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.type === "rebalance_to_plan");
    const shown = (r: Rail) => two(r).map((c) => `${c.id === GOLD_SALE_SUGGESTION_ID ? "sale" : "rebalance"}${c.is_top_pick ? "*" : ""}${c.status === "disabled" ? "(grey)" : ""}`).join();
    const others = (r: Rail) => JSON.stringify(r.cards.filter((c) => c.id !== GOLD_SALE_SUGGESTION_ID && c.type !== "rebalance_to_plan"));
    const untouched = (r: Rail) => JSON.stringify([{ ...r.cards.find((c) => c.type === "rebalance_to_plan"), is_top_pick: false, badge: "" }, r.reviewDetailsById.rebalance_to_plan, r.swapActionById?.rebalance_to_plan]);
    // 1) The wallet of the real test, in round figures: SOL $10,000, USDC $18,628, PAXG $72. Crypto too high. PAXG further from its target than crypto.
    const found = [sol(10000), usdc(18628), paxg(0.02)], tooMuch = [sol(40000), usdc(6000), paxg(1)], goldFurther = [sol(26000), usdc(24000), paxg(3)];
    for (const [label, ps, saleRaw, from] of [["the test wallet", found, "20000", USDC], ["too much crypto", tooMuch, "1000000", "So11111111111111111111111111111111111111112"], ["PAXG further", goldFurther, "3000000", USDC]] as const) {
      const a = answers(OFF, ps), r = runRailWithSale(OFF, ps, a.ready), today = runRailWithSale(OFF, ps, undefined, false), cards = two(r);
      if (cards.length !== 2 || cards.some((c) => c.status === "disabled") || cards.filter((c) => c.is_top_pick).length !== 1 || !r.cards[0].is_top_pick || !cards.includes(r.cards[0]) || !cards.includes(r.cards[1])) return `${label}: ${r.cards.map((c) => `${c.id}${c.is_top_pick ? "*" : ""}`).join()}`;
      if (new Set(r.cards.map((c) => c.id)).size !== r.cards.length || !cards.some((c) => c.id === "rebalance_to_plan")) return `${label}: the ids`;
      // Each has its own swap and its own review: PAXG to USDC for exactly what was quoted, and the crypto card's own.
      const sale = r.swapActionById?.[GOLD_SALE_SUGGESTION_ID], reb = r.swapActionById?.rebalance_to_plan;
      if (sale?.status !== "ready" || sale.legs.length !== 1 || sale.legs[0].inputAsset.mint !== APPROVED_GOLD_MINT || sale.legs[0].outputAsset.mint !== USDC || sale.legs[0].inputAmountRaw !== saleRaw || sale.legs[0].suggestionCategory !== "gold_sale") return `${label}: the sale's swap ${JSON.stringify(sale)}`;
      if (reb?.status !== "ready" || reb.legs[0].inputAsset.mint !== from || reb.legs[0].suggestionCategory !== "rebalance" || reb.legs.some((l) => l.inputAsset.mint === APPROVED_GOLD_MINT || l.outputAsset.mint === APPROVED_GOLD_MINT)) return `${label}: the crypto card's swap`;
      if (!r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]?.metrics.some((m) => m.label === "RWA allocation after swap" && m.value === "0.0%") || !r.reviewDetailsById.rebalance_to_plan) return `${label}: the reviews`;
      // The crypto card is the one this wallet has with the sale switched off, and so is every other card. No On Track.
      if (untouched(r) !== untouched(today) || others(r) !== others(today) || r.cards.some((c) => c.type.startsWith("on_track"))) return `${label}: another card changed`;
      // The Top Pick is the engine's choice between the two, and it is first; the other follows it.
      if (label === "PAXG further" ? shown(r) !== "sale*,rebalance" : shown(r) !== "rebalance*,sale") return `${label}: ${shown(r)}`;
      // Under the rule of 2026-12-28 one of them waited: the sale in the first two, the crypto card in the third.
      const act = { is_actionable: true } as Parameters<typeof rebalanceGoesFirst>[1], delta = deriveRailDelta(r);
      if (delta === null || rebalanceGoesFirst(a.req, act, delta) !== (label !== "PAXG further")) return `${label}: the old rule would not have chosen as this case says (${delta})`;
      // The quotes still being checked: the crypto card is there at once, the sale is not yet. No sale possible: greyed beside it, as before.
      const checking = runRailWithSale(OFF, ps, wait), over = runRailWithSale(OFF, ps, a.over);
      if (shown(checking) !== "rebalance*" || checking.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || untouched(checking) !== untouched(today)) return `${label}, checking: ${shown(checking)}`;
      if (shown(over) !== "rebalance*,sale(grey)" || over.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || untouched(over) !== untouched(today)) return `${label}, no sale possible: ${shown(over)}`;
    }
    const card = saleCard(runRailWithSale(OFF, found, answers(OFF, found).ready));
    if (card?.description !== "Your investment method is Crypto Only, but PAXG makes up 0.3% of your portfolio. Swap $72 of PAXG to USDC.") return `the sale's card: ${card?.description}`;
    // 2) PAXG alone (crypto inside its range): the sale alone, Top Pick, as before.
    const alone = [sol(16470), usdc(9450), paxg(0.3)];
    if (shown(runRailWithSale(OFF, alone, answers(OFF, alone).ready)) !== "sale*") return `PAXG alone: ${shown(runRailWithSale(OFF, alone, answers(OFF, alone).ready))}`;
    // 3) An asset with no price, and both would be there. AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD): the
    // sale goes ahead, Top Pick and first, BESIDE the greyed crypto / stablecoin card; while its quotes are checked, that card alone.
    // Until then this read "sale(grey)": one greyed card, the sale's.
    const noPrice = { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    const noPriceShown = [shown(runRailWithSale(OFF, [...found, noPrice], answers(OFF, [...found, noPrice]).ready)), shown(runRailWithSale(OFF, [...found, noPrice], wait)), shown(runRailWithSale(OFF, [...found, noPrice], answers(OFF, [...found, noPrice]).over))].join(" / ");
    if (noPriceShown !== "sale*,rebalance(grey) / rebalance(grey) / sale(grey),rebalance(grey)") return `no price: ${noPriceShown}`;
    // 4) WITH AN RWA TARGET: what these wallets showed BEFORE this change (recorded 2026-12-30 from the unchanged code, same answers).
    const blocked = scenario("gold_blocked_rebalance_shows").sc.positions as WalletPosition[], first = scenario("gold_first").sc.positions as WalletPosition[];
    const before: Array<[string, WalletPosition[], string, string, string]> = [
      ["gold first", first, "sale*", "", "rebalance*,sale(grey)"], ["crypto first", blocked, "rebalance*", "rebalance*", "rebalance*,sale(grey)"],
      ["no crypto", [usdc(9000), paxg(0.3)], "rebalance*", "rebalance*", "rebalance*,sale(grey)"], ["PAXG alone", [sol(16470), usdc(9450), paxg(1)], "sale*", "", "sale(grey)"],
      ["after the crypto", [sol(5000), usdc(4000), paxg(0.3)], "sale*", "", "sale(grey)"],
    ];
    for (const [label, ps, ready, checking, over] of before) {
      const a = answers(OPTED_IN, ps), got = [shown(runRailWithSale(OPTED_IN, ps, a.ready)), shown(runRailWithSale(OPTED_IN, ps, wait)), shown(runRailWithSale(OPTED_IN, ps, a.over))];
      if (JSON.stringify(got) !== JSON.stringify([ready, checking, over])) return `RWA target, ${label}: ${got.join(" | ")}`;
      if (two(runRailWithSale(OPTED_IN, ps, a.ready)).filter((c) => c.status !== "disabled").length !== 1) return `RWA target, ${label}: not exactly one`;
    }
    // 5) ONE AT A TIME. The rule: beside, the other card's button waits while one is on its way; with an RWA target nothing is held.
    const hold = (b: boolean, s: boolean, r: boolean) => { const h = besideHolds(b, s, r); return `${h.rebalance} ${h.sale}`; };
    if ([hold(true, true, false), hold(true, false, true), hold(true, false, false), hold(false, true, false), hold(false, false, true), hold(false, true, true)].join() !== "true false,false true,false false,false false,false false,false false") return "the rule";
    // The sale is sent from the read at T: the read after it still shows the PAXG, so it is on its way; the read without the PAXG ends it,
    // and a crypto review opened from a read older than the sale is never sent to the wallet.
    const T = NOW, sent = { sentAtMs: T, walletPaxgRawBefore: "20000", amountRaw: "20000" };
    if (!goldSaleUnsettled(sent, { paxgRaw: "20000", readAtMs: T + 1000 }, T + 2000) || goldSaleUnsettled(sent, { paxgRaw: "0", readAtMs: T + 9000 }, T + 9500)) return "the sale on its way";
    if (!goldSaleRefused(sent, { readAtMs: T - 5000 }, { paxgRaw: "0", readAtMs: T + 9000 }, T + 9500) || goldSaleRefused(sent, { readAtMs: T + 9000 }, { paxgRaw: "0", readAtMs: T + 9000 }, T + 9500)) return "a review from before the sale";
    // That next read gives the crypto card other figures: the $72 of USDC is in it. (So the one from before must not be approved.)
    const amount = (r: Rail) => r.cards.find((c) => c.type === "rebalance_to_plan")?.impact_text ?? "";
    const then = runRailWithSale(OFF, [sol(10000), usdc(18700)], undefined), was = runRailWithSale(OFF, found, answers(OFF, found).ready);
    if (amount(was) !== "Swap $8,179 of USDC to SOL" || amount(then) !== "Swap $8,225 of USDC to SOL" || saleCard(then) || then.goldSaleRequest) return `after the sale: ${amount(was)} / ${amount(then)}`;
    // The rail says when the two may stand beside each other (from the saved goal alone: also on a read that asks no quotes); never with an RWA target or the sale switched off.
    if (runRailWithSale(OFF, found, undefined).goldSaleBesideRebalance !== true || runRailWithSale(OFF, [sol(10000), usdc(18700)], wait).goldSaleBesideRebalance !== true || "goldSaleBesideRebalance" in runRailWithSale(OPTED_IN, found, wait) || "goldSaleBesideRebalance" in runRailWithSale(OFF, found, undefined, false)) return "the rail's word";
    // The wiring: the hook lifts it; the rail component holds, at the button and again at the wallet.
    const hook = src("suggestions/useRailSuggestions.ts"), rail = src("components/RealWalletSuggestionsRail.tsx");
    const wired = /const oneWaits = !rwaIsOff && goldSaleHoldsRebalance\(goldSaleNow\), goldSaleWaits = oneWaits && rebalanceGoesFirst\(/.test(hook)
      && /kaminoUsdcActions, contributionPeriod, goldSaleRequest, goldSaleBesideRebalance \} = deriveRailSuggestions\(\{/.test(hook) && (hook.match(/\.\.\.\(goldSaleBesideRebalance \? \{ goldSaleBesideRebalance \} : \{\}\)/g) ?? []).length === 2
      && /const beside = rail\?\.goldSaleBesideRebalance === true;\n  const besideHeld = besideHolds\(beside, saleAsked \|\| saleUnsettled, rebalanceOnItsWay\);\n/.test(rail)
      && /if \(besideBusyIds\.includes\(card\.id\)\) return;/.test(rail)
      && /const besideBusyIds = besideHeldIds\(besideHeld, \(rail\?\.cards \?\? \[\]\)\.map\(\(c\) => c\.id\), isRebalance\);/.test(rail) && /topUpWaits \? GOLD_TOP_UP_SUGGESTION_ID : null, \.\.\.besideBusyIds\]\}/.test(rail)
      && /const saleHoldsRebalance = \(from: \{ readAtMs: number \}\) => beside && \(goldWalletBeingAsked\(saleScope\) \|\| goldSaleRefused\(getGoldSaleSent\(saleScope\), from, saleRead\(\), Date\.now\(\)\)\);/.test(rail)
      && /const from = review\.rebalanceFrom \?\? \{ readAtMs: 0 \}, key = rebalanceKey\(rebalanceScope\);\n[^]*?\n    if \(saleHoldsRebalance\(from\)\) \{ close\(\); return \{ kind: "failed", detail: "already_swapped" \}; \}\n    if \(walletBeingAsked\(key, review\)/.test(rail)
      && /if \(beside && \(walletBeingAsked\(rebalanceKey\(rebalanceScope\)\) \|\| rebalanceRefused\(getRebalanceSent\(rebalanceScope\), from, lastWalletRead\(\), Date\.now\(\)\)\)\) \{ close\(\); return \{ kind: "failed", detail: "already_sold" \}; \}/.test(rail);
    if (!wired) return "the wiring";
    const rec = RWA_OFF_SALE_BESIDE_RECORD;
    return (rec.ownerWords === "beside" && rec.decidedAt === "2026-12-30" && rec.decidedByRole === "ws_product_owner" && rec.amends.join() === "gold_sale_order_v1,rwa_off_sale_v1" && rec.amends[0] === GOLD_SALE_ORDER_RECORD.id
      && rec.question === "PAXG sale for a Crypto Only user: keep it waiting behind a larger Rebalance, or show it beside that card?" && rec.proposedNeedsOwnerApproval.length === 4 && rec.unchanged.length === 5) || "the record";
  });


  await add("SL-30: BESIDE — THE REBALANCE CARD IS HELD BY CARD, NOT BY ITS SWAP (review, 2026-12-30) — the wallet this was decided on keeps its USDC in Kamino: the crypto / stablecoin card has no ready swap, its review's button is the withdrawal of the amount it names, and while the PAXG sale is on its way that card is held all the same (the swap alone would have held nothing); the direct-USDC card is held as before; the sale is held only by a Rebalance on its way; nothing is held with an RWA target; and the withdrawal is stopped before the wallet in the same cases as the swap", () => {
    const OFF: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false };
    const kamino = (v: number) => ({ ...usdc(v), id: "kd", type: "protocol", name: "USDC on Kamino", protocol: "Kamino", candidateId: "kamino_usdc_lending", existingPositionOnly: true, kaminoAccountHeld: true, dedupeKey: "klend:x", recognizedValueUsd: v, withdrawalState: "fully_withdrawable", liquidValueUsd: v, detection: undefined }) as unknown as WalletPosition;
    const sized = (ps: WalletPosition[]) => { const r = requestOf(OFF, ps); if (!r) throw new Error("no sale asked for"); return runRailWithSale(OFF, ps, sizeFromFixtureCost(r, () => 0.6).sizing); };
    const hasSwap = (r: ReturnType<typeof runRailWithSale>) => (id: string) => rebalanceInput(r.swapActionById?.[id]) != null;
    const ids = (r: ReturnType<typeof runRailWithSale>) => r.cards.map((c) => c.id);
    // SOL $10,000, USDC $18,628 IN KAMINO, PAXG $72.
    const inKamino = sized([sol(10000), kamino(18628), paxg(0.02)]), card = inKamino.cards.find((c) => c.id === REBALANCE_SUGGESTION_ID), lend = inKamino.lendReviewById?.[REBALANCE_SUGGESTION_ID];
    if (!card || card.type !== "rebalance_to_plan" || card.status === "disabled" || !saleCard(inKamino) || inKamino.goldSaleBesideRebalance !== true) return `the two cards: ${ids(inKamino).join()}`;
    if (!/^Withdraw \$[0-9,]+ from Kamino and swap it to SOL$/.test(card.impact_text ?? "")) return `the card: ${card.impact_text}`;
    // No ready swap: by the swap's shape this card is no Rebalance at all. Its review's button is the in-app withdrawal.
    if (inKamino.swapActionById?.[REBALANCE_SUGGESTION_ID]?.status === "ready" || hasSwap(inKamino)(REBALANCE_SUGGESTION_ID) || lend?.kind !== "withdraw" || !/^[1-9][0-9]*$/.test(lend.amountRaw)) return `its review: ${JSON.stringify([inKamino.swapActionById?.[REBALANCE_SUGGESTION_ID]?.status, lend?.kind, lend?.amountRaw])}`;
    if (ids(inKamino).filter(hasSwap(inKamino)).length !== 0) return "a ready Rebalance swap on this rail: not the case meant";
    // THE SALE ON ITS WAY: the card is held. The other way round the sale is; neither when nothing is on its way.
    const held = (r: ReturnType<typeof runRailWithSale>, sale: boolean, reb: boolean) => besideHeldIds(besideHolds(r.goldSaleBesideRebalance === true, sale, reb), ids(r), hasSwap(r)).join();
    if (held(inKamino, true, false) !== REBALANCE_SUGGESTION_ID || held(inKamino, false, true) !== GOLD_SALE_SUGGESTION_ID || held(inKamino, false, false) !== "") return `held: ${held(inKamino, true, false)} | ${held(inKamino, false, true)}`;
    // The same wallet with its USDC in the wallet: held as before, and no other card ever.
    const direct = sized([sol(10000), usdc(18628), paxg(0.02)]);
    if (!hasSwap(direct)(REBALANCE_SUGGESTION_ID) || direct.lendReviewById?.[REBALANCE_SUGGESTION_ID] || held(direct, true, false) !== REBALANCE_SUGGESTION_ID) return `direct USDC: ${held(direct, true, false)}`;
    if (isBesideRebalanceCard(GOLD_SALE_SUGGESTION_ID, false) || isBesideRebalanceCard("safety_buffer", false) || !isBesideRebalanceCard("another_card", true) || !isBesideRebalanceCard(REBALANCE_SUGGESTION_ID, false)) return "which card";
    // With an RWA target nothing is held, whatever is on its way.
    const target = runRailWithSale(OPTED_IN, [sol(10000), kamino(18628), paxg(0.02)], undefined);
    if (held(target, true, true) !== "" || "goldSaleBesideRebalance" in target) return "an RWA target";
    // The wiring: the button, the read the review is opened from, and the withdrawal at the wallet (LendFlowSection asks through the host).
    const rail = src("components/RealWalletSuggestionsRail.tsx"), flow = src("components/lend/LendFlowSection.tsx"), seam = src("components/lend/lendExecutionSeam.ts");
    const wired = /const isBesideRebalance = \(id: string\) => isBesideRebalanceCard\(id, isRebalance\(id\)\);/.test(rail)
      && /\.\.\.\(isBesideRebalance\(card\.id\) \? \{ rebalanceFrom: rail\.rebalanceWallet \?\? lastWalletRead\(\) \?\? \{ readAtMs: 0 \} \} : \{\}\),/.test(rail)
      && /const aroundRebalanceWithdrawal = \(review: OpenedReview\): LendAroundWallet => async \(_plan, ask\) => \{\n    if \(saleHoldsRebalance\(review\.rebalanceFrom \?\? \{ readAtMs: 0 \}\)\) \{ close\(\); return \{ kind: "failed", detail: "already_swapped" \}; \}\n    return ask\(\);\n  \};/.test(rail)
      && /<LendAroundWalletContext\.Provider value=\{beside && opened\?\.lendReview && isBesideRebalance\(opened\.id\) \? aroundRebalanceWithdrawal\(opened\) : null\}>\n\s*<SuggestionReviewModal\n\s*details=\{detailsForModal\}[^]*?lendAction=\{opened\?\.lendReview\}[^]*?<\/LendAroundWalletContext\.Provider>/.test(rail)
      && /const aroundWallet = useContext\(LendAroundWalletContext\);/.test(flow) && /const outcome = await \(aroundWallet \? aroundWallet\(toSend, \(\) => submit\(toSend\)\) : submit\(toSend\)\);/.test(flow) && !/await submit\(toSend\);/.test(flow)
      && /export const LendAroundWalletContext = createContext<LendAroundWallet \| null>\(null\);/.test(seam);
    if (!wired) return "the wiring";
    return /also when its USDC must first be withdrawn from Kamino/.test(RWA_OFF_SALE_BESIDE_RECORD.proposedNeedsOwnerApproval[0]) || "the record";
  });

  await add("SL-31: READ AGAINST READ, NEVER THIS COMPUTER'S CLOCK (review, 2026-12-30) — the sale keeps the stamp of the newest wallet read known when it was sent; with the browser's clock 5 minutes ahead, 5 minutes behind or right, a Rebalance (or a second sale) opened from that read or an older one is refused, and one opened from a newer read is not; the unsettled test stands; a record stored before this, without the stamp, is judged as before; the stamp survives storage", () => {
    const R0 = NOW, MIN = 60_000, gone = { paxgRaw: "0", readAtMs: R0 + 40_000 }, still = { paxgRaw: "20000", readAtMs: R0 + 40_000 };
    for (const skew of [5 * MIN, -5 * MIN, 0]) {
      // Server time: read at R0, sent 30 s later, read without the PAXG at R0 + 40 s. The browser stamps the sale, and "now", by its own clock.
      const sent = goldSaleSentFrom("20000", { readAtMs: R0, paxgRaw: "20000" }, { paxgRaw: "20000", readAtMs: R0 }, R0 + 30_000 + skew), now = R0 + 60_000 + skew;
      if (sent.readAtMs !== R0 || sent.sentAtMs !== R0 + 30_000 + skew || sent.walletPaxgRawBefore !== "20000" || sent.amountRaw !== "20000") return `the record (${skew}): ${JSON.stringify(sent)}`;
      const got = [goldSaleRefused(sent, { readAtMs: R0 - MIN }, gone, now), goldSaleRefused(sent, { readAtMs: R0 }, gone, now), goldSaleRefused(sent, { readAtMs: gone.readAtMs }, gone, now), goldSaleRefused(sent, { readAtMs: R0 + 1 }, gone, now)].join();
      if (got !== "true,true,false,false") return `clock ${skew / MIN} min: ${got}`;
      // Not yet seen to have ended: refused, from whatever read.
      if (!goldSaleRefused(sent, { readAtMs: still.readAtMs }, still, now) && skew === 0) return "unsettled";
    }
    // The newest read known at the sending counts, not only the one the review was opened from; none known: no stamp, as before.
    const later = goldSaleSentFrom("20000", { readAtMs: R0, paxgRaw: "20000" }, { paxgRaw: "20000", readAtMs: R0 + 20_000 }, R0 + 30_000);
    const blind = goldSaleSentFrom("20000", { readAtMs: R0 + 30_000 }, undefined, R0 + 30_000);
    if (later.readAtMs !== R0 + 20_000 || !goldSaleRefused(later, { readAtMs: R0 + 20_000 }, gone, R0 + MIN) || "readAtMs" in blind || blind.walletPaxgRawBefore !== "20000") return `the stamp: ${JSON.stringify([later, blind])}`;
    // A record from before 2026-12-30: by its sending time, as it was.
    const old = { sentAtMs: R0 + 30_000, walletPaxgRawBefore: "20000", amountRaw: "20000" };
    if (!goldSaleRefused(old, { readAtMs: R0 }, gone, R0 + MIN) || goldSaleRefused(old, { readAtMs: gone.readAtMs }, gone, R0 + MIN) || blind.sentAtMs !== old.sentAtMs || goldSaleRefused(blind, gone, gone, R0 + MIN) !== goldSaleRefused(old, gone, gone, R0 + MIN)) return "an old record";
    // Storage keeps the stamp, and reads an old record without one.
    markGoldSaleSent("SL31", later); const back = JSON.stringify(getGoldSaleSent("SL31")) === JSON.stringify(later);
    markGoldSaleSent("SL31", old); const backOld = JSON.stringify(getGoldSaleSent("SL31")) === JSON.stringify(old);
    markGoldSaleSent("SL31", { ...old, readAtMs: Number.NaN }); const bad = JSON.stringify(getGoldSaleSent("SL31")) === JSON.stringify(old);
    clearGoldSaleSent("SL31");
    if (!back || !backOld || !bad) return `storage: ${back} ${backOld} ${bad}`;
    const rail = src("components/RealWalletSuggestionsRail.tsx");
    return (/if \(amountRaw\) markGoldSaleSent\(saleScope, goldSaleSentFrom\(amountRaw, from, saleRead\(\), saleSentAtRef\.current, sentOnReadClock\(saleScope, saleSentAtRef\.current\)\)\);/.test(rail)
      && /goldSaleFrom: rail\.goldSaleWallet \?\? saleRead\(\) \?\? \{ readAtMs: Date\.now\(\) \}/.test(rail)) || "the wiring";
  });

  await add("SL-32: THE SALE'S CONFIRMATION WINDOW IS NOT MEASURED BY THIS COMPUTER'S CLOCK EITHER (review, 2026-12-30) — the sale never left before the newest wallet read known then: with the browser's clock 5 minutes behind, a read taken 10 seconds after the sending, the PAXG still there, no longer ends the wait (the sale was given up while it could still land, and offered again); with the clock right nothing changes; with it ahead the wait is only longer, never shorter; a read that shows the PAXG gone ends it at once; a record without the stamp is judged as before", () => {
    const R0 = NOW, MIN = 60_000, W = SOL_SWAP_CONFIRM_WINDOW_MS, SENT = R0 + 30_000; // server time: the newest read, then the sale 30 s later
    const there = (serverMs: number) => ({ paxgRaw: "20000", readAtMs: serverMs }), gone = { paxgRaw: "0", readAtMs: SENT + 10_000 };
    for (const skew of [5 * MIN, -5 * MIN, 0]) {
      const sent = goldSaleSentFrom("20000", { readAtMs: R0, paxgRaw: "20000" }, there(R0), SENT + skew), now = (serverMs: number) => serverMs + skew;
      // 10 s after the sending, and just before the window is over: it can still land, on any clock.
      if (!goldSaleUnsettled(sent, there(SENT + 10_000), now(SENT + 10_000)) || !goldSaleUnsettled(sent, there(R0 + W - 1), now(R0 + W - 1))) return `given up early, clock ${skew / MIN} min`;
      // The window over, by the clock that is the later of the two: then it did not land.
      if (goldSaleUnsettled(sent, there(SENT + Math.max(skew, 0) + W), now(SENT + Math.max(skew, 0) + W))) return `never given up, clock ${skew / MIN} min`;
      if (skew === 0 && goldSaleUnsettled(sent, there(SENT + W), now(SENT + W))) return "the clock right: after 3 minutes, as before";
      if (goldSaleUnsettled(sent, gone, now(gone.readAtMs)) || goldSaleRefused(sent, { readAtMs: gone.readAtMs }, gone, now(gone.readAtMs))) return `landed, clock ${skew / MIN} min`;
      // Refused while it stands, from whatever read (SL-31 could not say so with the clock behind).
      if (!goldSaleRefused(sent, { readAtMs: SENT + 10_000 }, there(SENT + 10_000), now(SENT + 10_000))) return `not refused, clock ${skew / MIN} min`;
    }
    const old = { sentAtMs: SENT, walletPaxgRawBefore: "20000", amountRaw: "20000" };
    return (goldSaleUnsettled(old, there(SENT + W - 1), SENT + W) && !goldSaleUnsettled(old, there(SENT + W), SENT + W)
      && /return read\.readAtMs < sentNotBefore\(sent\) \+ SOL_SWAP_CONFIRM_WINDOW_MS;/.test(src("suggestions/goldSaleSent.ts"))) || "an old record, or the wiring";
  });

  await add("SL-33: TWO TABS (review, 2026-12-30) — tab 2 has a NEWER wallet read than tab 1 and a review open from it; tab 1 then sends its swap. Read against read lets tab 2's review through once its wallet shows the swap (it is newer than the read the swap was sent from); a review opened BEFORE a swap was sent is refused, by the one clock both tabs share: the sale against a second sale and against the Rebalance beside it, the Rebalance against a second one and against the sale, Buy PAXG against a second one; a review opened after the sending is not refused; with that clock 5 minutes wrong either way nothing changes; a review that does not say when it was opened is judged by the reads alone, as before", () => {
    const R1 = NOW, R2 = NOW + 10_000, R3 = NOW + 60_000, MIN = 60_000; // the server's stamps: tab 1's read, tab 2's newer one, and the first read after the swap
    for (const skew of [5 * MIN, -5 * MIN, 0]) {
      const T = NOW + 30_000 + skew, before = { readAtMs: R2, openedAtMs: T - 15_000 }, after = { readAtMs: R3, openedAtMs: T + 20_000 }, now = T + 40_000;
      // The PAXG sale, sent by tab 1 from R1; tab 2's read R3 shows the PAXG gone.
      const sale = goldSaleSentFrom("20000", { readAtMs: R1, paxgRaw: "20000" }, { paxgRaw: "20000", readAtMs: R1 }, T), paxgGone = { paxgRaw: "0", readAtMs: R3 };
      const sold = [goldSaleRefused(sale, before, paxgGone, now), goldSaleRefused(sale, after, paxgGone, now), goldSaleRefused(sale, { readAtMs: R2 }, paxgGone, now)].join();
      if (sold !== "true,false,false") return `the sale, clock ${skew / MIN} min: ${sold}`;
      // The Rebalance, sent by tab 1 and heard to have landed there (newest read known: R1); tab 2's read R3 shows the SOL gone.
      const swap: RebalanceSent = { signature: "s", lastValidBlockHeight: 1, sentAtMs: T, asset: "SOL", rawBefore: "5000000000", amountRaw: "2000000000", landed: { atMs: T + 9_000, readAtMs: R1 } };
      const solGone = { solRaw: "3000000000", usdcRaw: "0", readAtMs: R3 };
      const swapped = [rebalanceRefused([swap], before, solGone, now), rebalanceRefused([swap], after, solGone, now), rebalanceRefused([swap], { readAtMs: R2 }, solGone, now), rebalanceRefused([], before, solGone, now)].join();
      if (swapped !== "true,false,false,false") return `the Rebalance, clock ${skew / MIN} min: ${swapped}`;
      // "Buy PAXG", the same.
      const buy = { ...goldTopUpSentFrom("240000000", { readAtMs: R1, paxgRaw: "100000", usdcRaw: "1000000000" }, null, T), settled: true as const }, bought = { paxgRaw: "166000", usdcRaw: "760000000", readAtMs: R3 };
      const twice = [goldTopUpRefused(buy, before, bought, now), goldTopUpRefused(buy, after, bought, now), goldTopUpRefused(buy, { readAtMs: R2 }, bought, now)].join();
      if (twice !== "true,false,false") return `Buy PAXG, clock ${skew / MIN} min: ${twice}`;
    }
    if (!sentAfterOpening({ sentAtMs: 5 }, { openedAtMs: 5 }) || sentAfterOpening({ sentAtMs: 5 }, { openedAtMs: 6 }) || sentAfterOpening({ sentAtMs: 5 }, {})) return "the rule";
    const rail = src("components/RealWalletSuggestionsRail.tsx");
    // Every review that may send one of them says when it was opened; and each is asked about the other card's swap with the same `from`.
    return (/const openedAtMs = Date\.now\(\);\n    if \(snapshot\.goldSaleFrom\) snapshot\.goldSaleFrom = \{ \.\.\.snapshot\.goldSaleFrom, openedAtMs \};\n    if \(snapshot\.goldTopUpFrom\) snapshot\.goldTopUpFrom = \{ \.\.\.snapshot\.goldTopUpFrom, openedAtMs \};\n    if \(snapshot\.rebalanceFrom\) snapshot\.rebalanceFrom = \{ \.\.\.snapshot\.rebalanceFrom, openedAtMs \};/.test(rail)
      && /rebalanceRefused\(getRebalanceSent\(rebalanceScope\), from, lastWalletRead\(\), Date\.now\(\)\)/.test(rail) && /goldSaleRefused\(getGoldSaleSent\(saleScope\), from, saleRead\(\), Date\.now\(\)\)/.test(rail)
      && /goldTopUpRefused\(getGoldSaleSent\(topUpKey\), from, topUpRead\(\), Date\.now\(\)\)/.test(rail)) || "the wiring";
  });

  await add("SL-34: AN OLD READ AND A SLOW CLOCK (review, 2026-12-30) — the browser's clock 5 minutes behind and the newest wallet read 4 minutes old at the sending: \"never earlier than the newest read\" still dated the swap 4 minutes early, and a read taken 10 seconds after the sending freed the card with its whole window left. The time this browser counted between receiving that read and the sending is added to the read's stamp (both are its own times, so its clock's error falls out): the sale and \"Buy PAXG\" wait their 3 minutes on any clock, and not longer than before; a read that shows the swap ends the wait at once; a record without it is judged as before; storage keeps it", () => {
    const MIN = 60_000, W = SOL_SWAP_CONFIRM_WINDOW_MS, R0 = NOW, AGE = 4 * MIN, SENT = R0 + AGE, LATENCY = 1_000; // server time: the newest read, and the swap 4 minutes later
    const there = (serverMs: number) => ({ paxgRaw: "20000", readAtMs: serverMs }), gone = { paxgRaw: "0", readAtMs: SENT + 10_000 };
    const buyRead = (paxgRaw: string, usdcRaw: string, serverMs: number) => ({ paxgRaw, usdcRaw, readAtMs: serverMs });
    for (const skew of [-5 * MIN, -1 * MIN, 0, 5 * MIN]) {
      const now = (serverMs: number) => serverMs + skew;
      // The rail tells the store of the read when it comes in; at the sending the store says when that is on the reads' own clock.
      resetContributionPeriodRecords(null);
      noteWalletReadAt("SL34", R0, now(R0 + LATENCY)); noteWalletReadAt("SL34", R0 - MIN, now(SENT));
      const left = sentOnReadClock("SL34", now(SENT));
      if (left !== SENT - LATENCY) return `the sending on the reads' clock, clock ${skew / MIN} min: ${left}`;
      const sent = goldSaleSentFrom("20000", { readAtMs: R0, paxgRaw: "20000" }, there(R0), now(SENT), left);
      if (sent.sentAtReadClockMs !== SENT - LATENCY || sent.readAtMs !== R0 || sent.sentAtMs !== now(SENT)) return `the record, clock ${skew / MIN} min: ${JSON.stringify(sent)}`;
      // 10 s after the sending, and until just before its window is over: it can still land, on any clock.
      if (!goldSaleUnsettled(sent, there(SENT + 10_000), now(SENT + 10_000)) || !goldSaleUnsettled(sent, there(SENT - LATENCY + W - 1), now(SENT - LATENCY + W - 1))) return `the sale given up early, clock ${skew / MIN} min`;
      if (!goldSaleRefused(sent, { readAtMs: SENT + 10_000 }, there(SENT + 10_000), now(SENT + 10_000))) return `the sale not refused, clock ${skew / MIN} min`;
      // Over three minutes after it left (a clock ahead waits that much longer, as before): then it did not land.
      if (goldSaleUnsettled(sent, there(SENT + Math.max(skew, 0) + W), now(SENT + Math.max(skew, 0) + W))) return `the sale never given up, clock ${skew / MIN} min`;
      if (goldSaleUnsettled(sent, gone, now(gone.readAtMs))) return `the sale landed, clock ${skew / MIN} min`;
      // "Buy PAXG", the same: not given up, and not written down as ended, by a read from before its window can be over.
      const buy = goldTopUpSentFrom("240000000", buyRead("100000", "1000000000", R0), { readAtMs: R0 }, now(SENT), left), nothingYet = buyRead("100000", "1000000000", SENT + 10_000);
      if (buy.sentAtReadClockMs !== SENT - LATENCY || !goldTopUpUnsettled(buy, nothingYet, now(nothingYet.readAtMs)) || goldTopUpEnded(buy, nothingYet, now(nothingYet.readAtMs))) return `Buy PAXG given up early, clock ${skew / MIN} min`;
      const late = buyRead("100000", "1000000000", SENT + Math.max(skew, 0) + W);
      if (goldTopUpUnsettled(buy, late, now(late.readAtMs)) || !goldTopUpEnded(buy, late, now(late.readAtMs))) return `Buy PAXG never given up, clock ${skew / MIN} min`;
      if (goldTopUpUnsettled(buy, buyRead("166000", "760000000", SENT + 10_000), now(SENT + 10_000))) return `Buy PAXG landed, clock ${skew / MIN} min`;
      // The same record without it, as it was kept until now: with the clock 5 minutes behind, the read 10 s on gives the swap up.
      const { sentAtReadClockMs: _left, ...before } = sent;
      if (skew === -5 * MIN && goldSaleUnsettled(before, there(SENT + 10_000), now(SENT + 10_000))) return "the fault is not there any more";
      if (skew >= 0 && [SENT + 10_000, SENT + W - 1, SENT + skew + W - 1, SENT + skew + W].some((t) => goldSaleUnsettled(before, there(t), now(t)) !== goldSaleUnsettled(sent, there(t), now(t)))) return `a clock that is right or ahead waits as before: ${skew / MIN} min`;
    }
    // Nothing is said with no read known, for another wallet, or when this clock was set back since the read came in.
    resetContributionPeriodRecords(null);
    noteWalletReadAt("SL34", R0, SENT);
    const unsaid = [sentOnReadClock("SL34-none", SENT), sentOnReadClock(null, SENT), sentOnReadClock("SL34", SENT - 1), sentOnReadClock("SL34", Number.NaN)].every((v) => v === undefined) && sentOnReadClock("SL34", SENT) === R0;
    resetContributionPeriodRecords(null);
    const plain = goldSaleSentFrom("20000", { readAtMs: R0, paxgRaw: "20000" }, there(R0), SENT, undefined);
    if (!unsaid || "sentAtReadClockMs" in plain || "sentAtReadClockMs" in goldTopUpSentFrom("1", buyRead("1", "1", R0), null, SENT, null)) return "said without knowing";
    // Storage keeps it, reads a record without it, and drops one that is no time.
    const kept = goldSaleSentFrom("20000", { readAtMs: R0, paxgRaw: "20000" }, there(R0), SENT, SENT - LATENCY);
    markGoldSaleSent("SL34", kept); const back = JSON.stringify(getGoldSaleSent("SL34")) === JSON.stringify(kept);
    markGoldSaleSent("SL34", { ...plain, sentAtReadClockMs: Number.NaN }); const bad = JSON.stringify(getGoldSaleSent("SL34")) === JSON.stringify(plain);
    clearGoldSaleSent("SL34");
    if (!back || !bad) return `storage: ${back} ${bad}`;
    const rail = src("components/RealWalletSuggestionsRail.tsx"), lib = src("suggestions/goldSaleSent.ts"), store = src("suggestions/contributionPeriodStore.ts");
    return (/goldSaleSentFrom\(amountRaw, from, saleRead\(\), saleSentAtRef\.current, sentOnReadClock\(saleScope, saleSentAtRef\.current\)\)/.test(rail)
      && /goldTopUpSentFrom\(leg\.inputAmountRaw, from, topUpRead\(\), topUpSentAtRef\.current, sentOnReadClock\(rail\?\.goldTopUpScope, topUpSentAtRef\.current\)\)/.test(rail)
      && /const sentNotBefore = \(sent: GoldSaleSent\): number => Math\.max\(sent\.sentAtMs, sent\.readAtMs \?\? 0, sent\.sentAtReadClockMs \?\? 0\);/.test(lib)
      && (lib.match(/sentNotBefore\(sent\)/g) ?? []).length === 3
      && /export function noteWalletReadAt\(scope: string \| null \| undefined, readAtMs: number \| null \| undefined, receivedAtMs: number = Date\.now\(\)\): void \{/.test(store)) || "the wiring";
  });

  await add("SL-35: THE SERVER'S SALE SWITCH IS OFF (2026-12-30, pre-release audit: what happens, nothing changed) \u2014 THE REAL QUOTE SERVER with GOLD_SALE_EXECUTION_ENABLED unset behind THE REAL BROWSER CLIENT: the sizing quote is answered 400 invalid_category before any provider is asked, the client reads it as an ordinary failed answer (not the purchase's remembered refusal), the sizing ends \"unavailable\" after ONE request, and the card is greyed with \"We couldn\u2019t get a quote for PAXG right now.\", no amount and no review (since 2026-12-31, owner \"2. Agree\": with the action line that has no amount, \"Swap PAXG to USDC\"). NOTHING LOOPS: one request for one wallet read (the hook asks again only when the request or the read changes; it has no timer), and a second run asks once more, not more", async () => {
    const { sc, request } = scenario("full");
    if (!request) return "no sale to size";
    const s = quoteServer({ env: undefined });
    const count = { posts: 0 }, statuses: string[] = [], posted = () => count.posts;
    const fetchImpl = (async (_url: string, init: { body: string }) => { count.posts += 1; const b = JSON.parse(init.body); const r = await s.ask(b.inputAmountRaw, { category: b.category }); statuses.push(`${r.status} ${(r.body as { error?: string }).error ?? ""}`); return { ok: r.status === 200, status: r.status, json: async () => r.body }; }) as unknown as typeof fetch;
    const results: unknown[] = [];
    const fetcher: SwapQuoteFetcher = async (action, o) => { const r = await fetchSwapQuoteComparison(action, { ...o, fetchImpl, apiBase: "" }); results.push([r, isGoldPurchaseRefusal(action, r)]); return r; };
    const sizing = await runGoldSaleSizing(request, fetcher, new AbortController().signal);
    if (sizing?.outcome !== "unavailable" || posted() !== 1 || statuses.join() !== "400 invalid_category" || s.calls.n !== 0 || JSON.stringify(results) !== JSON.stringify([[{ ok: false, error: "http_error" }, false]])) return JSON.stringify({ sizing, posts: count.posts, statuses, results, providers: s.calls.n });
    await runGoldSaleSizing(request, fetcher, new AbortController().signal);
    if (posted() !== 2) return `a second read asked ${posted() - 1} times`;
    const card = saleCard(runRailWithSale(sc.goal, sc.positions, sizing)), rail = runRailWithSale(sc.goal, sc.positions, sizing);
    const hook = src("suggestions/useGoldSaleSizing.ts");
    return (card?.status === "disabled" && card.disabled_reason_text === "We couldn\u2019t get a quote for PAXG right now." && card.disabled_reason_on_hover === true && card.impact_text === "Swap PAXG to USDC" && !card.is_top_pick
      && rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID] === undefined && rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID] === undefined
      && (!hook || (hook.includes("  }, [requestJson, readAtMs]);\n") && !/setInterval|setTimeout\(\(\) => \{?\s*void runGoldSaleSizing/.test(hook) && (hook.match(/runGoldSaleSizing\(/g) ?? []).length === 2))) || JSON.stringify({ card });
  });

  await add("SL-36: RWA OFF, ANOTHER ASSET HAS NO PRICE (owner, 2026-12-31: \"1. agree\"; RWA_OFF_SALE_UNPRICED_RECORD) \u2014 the sale of all the PAXG goes ahead exactly as with every asset priced (same amount, same swap, Review enabled), under the approved sentence with no percentage and its own action line with the amount; its review has Send and Receive and no share of the portfolio; the crypto / stablecoin card is its own GREYED card beside it, never the Top Pick; cut by the 1% limit: the smaller amount, and (AMENDED LATER ON 2026-12-31, owner \"approve\") the sentence that says why, on the card and as the review's reason, where it was the same sentence; greyed with its own reason when it cannot be made (AMENDED LATER ON 2026-12-31, owner \"2. Agree\": that greyed card too carries \"Swap PAXG to USDC\", no amount; and \"3. Agree\": the greyed crypto / stablecoin card reads its amended sentence above \"Swap between crypto and stablecoins\"); below Top Up Your Safety Buffer as before; no On Track; UNCHANGED: PAXG itself or the USDC with no price, under $50, a price still on its way, and Crypto & RWA", () => {
    const OFF: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false }, wait: GoldSaleSizing = { forKey: "", outcome: "checking" };
    const jup = { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    const usdcNoPrice = (n: number) => ({ ...usdc(n), priceUsd: undefined, valueUsd: undefined }) as unknown as WalletPosition;
    const WHY = "JUP has no price right now, so we can\u2019t measure your portfolio to size this swap.", HOLD = "Your investment method is Crypto Only, but you hold PAXG.";
    // The greyed crypto / stablecoin card, as amended later on 2026-12-31 ("3. Agree"); until then "Your allocation may be off target." and no line.
    const GREY = "Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price. | Swap between crypto and stablecoins";
    if (REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION !== HOLD || /[0-9%{]/.test(HOLD) || !GOLD_SALE_OFF_DESCRIPTION.includes("{current}%") || !GOLD_SALE_OFF_PARTIAL_DESCRIPTION.includes("{current}%")) return "the sentences";
    type Rail = ReturnType<typeof runRailWithSale>;
    const two = (r: Rail) => r.cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.type === "rebalance_to_plan");
    const line = (r: Rail) => two(r).map((c) => `${c.id === GOLD_SALE_SUGGESTION_ID ? "sale" : "rebalance"}${c.is_top_pick ? "*" : ""}${c.status === "disabled" ? "(grey)" : ""}: ${c.description} | ${c.impact_text} | ${c.disabled_reason_text ?? ""}`).join(" ;; ");
    const sized = (ps: WalletPosition[], cost: FixtureCost = () => 0.6) => { const r = requestOf(OFF, ps); if (!r) throw new Error("no sale asked for"); return { req: r, rail: runRailWithSale(OFF, ps, sizeFromFixtureCost(r, cost).sizing) }; };
    // 1) The wallet of the real test (SL-29) with JUP unpriced: crypto is under its target, so both cards are called for.
    const found = [sol(10000), usdc(18628), paxg(0.02)], priced = sized(found), a = sized([...found, jup]);
    if (a.req.wholeUnknown !== true || priced.req.wholeUnknown !== undefined || a.req.key !== priced.req.key || a.req.fullRaw !== "20000" || !a.req.rwaOff) return `the request: ${JSON.stringify(a.req)}`;
    if (line(a.rail) !== `sale*: ${HOLD} | Swap $72 of PAXG to USDC |  ;; rebalance(grey): ${GREY} | ${WHY}`) return `both: ${line(a.rail)}`;
    const [sale, grey] = two(a.rail);
    if (a.rail.cards[0] !== sale || sale.status === "disabled" || sale.disabled_reason_text || grey.disabled_reason_on_hover !== true || grey.is_top_pick) return "the order, or the buttons";
    // The very swap it is with every asset priced, and nothing for the greyed card.
    if (JSON.stringify(a.rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID]) !== JSON.stringify(priced.rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID]) || a.rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID]?.status !== "ready") return "the swap changed";
    if (a.rail.swapActionById?.rebalance_to_plan || a.rail.reviewDetailsById.rebalance_to_plan) return "the greyed card has a swap or a review";
    // The review: the sentence, Send and Receive, and no share of a portfolio that is not all known. Priced, the two rows are there.
    const review = a.rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID], rows = (r: Rail) => r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]?.metrics.map((m) => `${m.label}=${m.value}/${m.subValue ?? ""}`).join(" | ");
    if (review?.summary.reason !== HOLD || rows(a.rail) !== "Send=0.02 PAXG/$72 | Receive=~72 USDC/$72" || rows(priced.rail) !== "Send=0.02 PAXG/$72 | Receive=~72 USDC/$72 | Current RWA allocation=0.3%/ | RWA allocation after swap=0.0%/") return `the review: ${review?.summary.reason} / ${rows(a.rail)} / ${rows(priced.rail)}`;
    if (/%|RWA allocation|makes up/.test(JSON.stringify([sale, review?.summary, review?.metrics]))) return "a share of the portfolio is stated";
    if (a.rail.cards.some((c) => c.type.startsWith("on_track")) || (a.rail as { notice?: string }).notice) return "On Track, or a notice";
    // While the quotes are being checked: the greyed crypto card alone, and no greyed PAXG card in the sale's place.
    if (line(runRailWithSale(OFF, [...found, jup], wait)) !== `rebalance(grey): ${GREY} | ${WHY}`) return `checking: ${line(runRailWithSale(OFF, [...found, jup], wait))}`;
    // 2) Crypto inside its range: the sale alone. Priced, it reads the sentence with the percentage.
    const alone = [sol(16470), usdc(9450), paxg(0.3)], b = sized([...alone, jup]);
    if (line(b.rail) !== `sale*: ${HOLD} | Swap $1,080 of PAXG to USDC | ` || line(sized(alone).rail) !== "sale*: Your investment method is Crypto Only, but PAXG makes up 4.0% of your portfolio. Swap $1,080 of PAXG to USDC. | Swap $1,080 of PAXG to USDC | ") return `alone: ${line(b.rail)}`;
    // 3) CUT BY THE 1% LIMIT: the same amount as with every asset priced. Until later on 2026-12-31 it read HOLD alone and did not say why
    // it was smaller; the owner approved the sentence that does ("approve"), with no percentage. Uncut sales (1, 2, 5) keep HOLD.
    const CUT = "Your investment method is Crypto Only, but you hold PAXG. A larger swap would cost more than 1% right now.";
    const big = [sol(16470), usdc(9450), paxg(3)], rising: FixtureCost = (usd) => (usd > 3000 ? 1.4 : 0.5), cut = sized([...big, jup], rising), cutPriced = sized(big, rising);
    const cutLeg = cut.rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID], cutLegPriced = cutPriced.rail.swapActionById?.[GOLD_SALE_SUGGESTION_ID];
    if (cutLeg?.status !== "ready" || cutLegPriced?.status !== "ready" || cutLeg.legs[0].inputAmountRaw !== cutLegPriced.legs[0].inputAmountRaw || BigInt(cutLeg.legs[0].inputAmountRaw) >= 3000000n) return "cut by the limit: the amount";
    const cutCard = saleCard(cut.rail), cutCardPriced = saleCard(cutPriced.rail);
    if (GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION !== CUT || CUT !== `${HOLD} A larger swap would cost more than 1% right now.` || cutCard?.description !== CUT || cutCard.impact_text !== cutCardPriced?.impact_text || !/^Swap \$[0-9,]+ of PAXG to USDC$/.test(cutCard.impact_text) || !cutCardPriced?.description.endsWith("A larger swap would cost more than 1% right now.") || cutCard.status === "disabled") return `cut by the limit: ${cutCard?.description} | ${cutCard?.impact_text}`;
    const cutReview = cut.rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID];
    if (cutReview?.summary.reason !== CUT || cutReview.metrics.map((m) => m.label).join() !== "Send,Receive" || /makes up|RWA allocation/.test(JSON.stringify([cutCard, cutReview.summary, cutReview.metrics]))) return `cut by the limit, the review: ${JSON.stringify(cutReview?.summary)}`;
    // Smaller for another reason than cost (no route that large): never said to be the cost.
    const noRoute = runRailWithSale(OFF, [...big, jup], { forKey: requestOf(OFF, [...big, jup])?.key ?? "", outcome: "ready", amountRaw: "1000000", full: false, costPct: 0.5, costUsd: 18, receiveUsdc: "3582" });
    if (saleCard(noRoute)?.description !== HOLD || noRoute.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]?.summary.reason !== HOLD) return `smaller, but not for its cost: ${saleCard(noRoute)?.description}`;
    // 4) IT CANNOT BE MADE: greyed, its own reason on the button as before, the sentence with no percentage; the crypto card greyed beside it.
    // AMENDED LATER ON 2026-12-31 (owner: "2. Agree"): under that sentence the action line with no amount. Until then the line was empty.
    const frozen = { ...paxg(0.02), withdrawalState: "currently_unavailable", transferabilityState: "frozen" } as WalletPosition;
    const cannot: Array<[string, Rail, string]> = [
      ["over 1%", runRailWithSale(OFF, [...found, jup], { forKey: a.req.key, outcome: "none_within_limit" }), "Swapping PAXG to USDC would cost more than 1% right now."],
      ["no quote", runRailWithSale(OFF, [...found, jup], { forKey: a.req.key, outcome: "unavailable" }), "We couldn\u2019t get a quote for PAXG right now."],
      ["frozen", runRailWithSale(OFF, [sol(10000), usdc(18628), frozen, jup], wait), "Your PAXG is frozen by its issuer, so it can\u2019t be sold right now."],
    ];
    for (const [label, r, reason] of cannot) {
      if (line(r) !== `sale(grey): ${HOLD} | Swap PAXG to USDC | ${reason} ;; rebalance(grey): ${GREY} | ${WHY}`) return `${label}: ${line(r)}`;
      if (r.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]) return `${label}: a swap or a review`;
    }
    // 5) The Safety Buffer short as well: below Top Up, the sale alone and active, as with every asset priced.
    const short = sized([sol(16470), usdc(1500), paxg(1), jup]).rail;
    if (short.cards.map((c) => c.id).join() !== sized([sol(16470), usdc(1500), paxg(1)]).rail.cards.map((c) => c.id).join() || short.cards.length !== 2 || short.cards[1].id !== GOLD_SALE_SUGGESTION_ID || line(short) !== `sale: ${HOLD} | Swap $3,600 of PAXG to USDC | `) return `the buffer short: ${short.cards.map((c) => c.id).join()} ${line(short)}`;
    // 6) UNCHANGED BY "1. agree". Each line is what the rail showed before 2026-12-31 (recorded from the unchanged code, same wallets, same answers),
    // but for the greyed crypto / stablecoin card's words, which the owner amended later that day (GREY above).
    const asBefore: Array<[string, SavedGoal, WalletPosition[], string]> = [
      ["PAXG itself and JUP with no price", OFF, [sol(10000), usdc(18628), paxg(0.02, false), jup], `rebalance(grey): ${GREY} | ${WHY}`],
      ["the USDC with no price", OFF, [sol(10000), usdcNoPrice(18628), paxg(0.02)], `sale(grey): ${HOLD} | Swap PAXG to USDC | ${WHY.replace("JUP", "USDC")}`],
      ["the USDC and JUP with no price", OFF, [sol(10000), usdcNoPrice(18628), paxg(0.02), jup], `sale(grey): ${HOLD} | Swap PAXG to USDC | USDC and 1 more have no price right now, so we can\u2019t measure your portfolio to size this swap.`],
      ["under $50", OFF, [sol(10000), usdc(18628), paxg(0.0138), jup], `rebalance(grey): ${GREY} | ${WHY}`],
      ["Crypto & RWA, RWA above its target", OPTED_IN, [sol(16470), usdc(9450), paxg(1), jup], `sale(grey): RWA is above your target. We\u2019ll suggest how much PAXG to swap to USDC once all your assets have a price. | Swap PAXG to USDC | ${WHY}`],
    ];
    for (const [label, goal, ps, want] of asBefore) {
      if (requestOf(goal, ps) !== null) return `${label}: a sale was asked for`;
      const r = runRailWithSale(goal, ps, wait);
      if (line(r) !== want || r.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]) return `${label}: ${line(r)}`;
    }
    // A price still on its way (an amount entered by hand): no sale yet and nothing greyed, as before.
    const loading = withGoldClass(true, () => withGoldPurchaseButton(false, () => withGoldSaleSuggestion(true, () => deriveRailSuggestions({
      positions: [...found, jup], pricedAsOf: NOW, goal: OFF, dataMode: "real_wallet", externalMeasurementPositions: [], externalPricesLoading: true,
      marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW, goldSaleSizing: wait,
    }))));
    if (loading.goldSaleRequest || loading.cards.some((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.type === "rebalance_to_plan")) return "a price on its way";
    // The decision: the owner's words, what was put, and the record of 2026-12-30 left as it was decided.
    const rec = RWA_OFF_SALE_UNPRICED_RECORD;
    return (rec.ownerWords === "1. agree" && rec.decidedAt === "2026-12-31" && rec.decidedByRole === "ws_product_owner" && rec.behaviourChanged === true && rec.amends[0] === RWA_OFF_SALE_BESIDE_RECORD.id
      && rec.toldToOwner.startsWith("The Crypto Only card doesn't really need JUP's price.") && rec.toldToOwner.endsWith("I recommend that, but it's a rule change, so it's your call.") && rec.repeatedAs.includes("(my recommendation), or keep it greyed.")
      // The point that a cut sale did not say why was closed later that day (textsApproved20261231, SL-38).
      && !rec.proposedNeedsOwnerApproval.some((x) => x.includes("A larger swap would cost more than 1% right now."))
      && RWA_OFF_SALE_BESIDE_RECORD.proposedNeedsOwnerApproval.includes("An asset with no price: still one greyed card (the sale's when PAXG would be sold), not two with the same reason.")) || "the record";
  });

  await add("SL-37: THE GREYED CRYPTO / STABLECOIN CARD HAS NO ACTION LINE WHILE A PAXG SALE MAY TAKE ITS PLACE (2026-12-31, after review) \u2014 Crypto & RWA with a target, the RWA value itself not known (PAXG with no price; or GLDx / XAUt0 with none beside PAXG worth selling) AND another asset with no price: the description and the button's reason as they were, no \"Swap between crypto and stablecoins\"; the same wallets with every price: the PAXG sale is the card; EVERYWHERE ELSE the line stays: PAXG priced, no PAXG, GLDx alone, GLDx beside under $50 of PAXG, no RWA target, Crypto Only (the sale is a card of its own), the sale's switch off", () => {
    const OFF: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false }, jup = { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    const SAYS = "Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price.", LINE = "Swap between crypto and stablecoins", WHY = "JUP has no price right now, so we can\u2019t measure your portfolio to size this swap.";
    const run = (goal: SavedGoal, positions: WalletPosition[], o: { unvalued?: boolean; saleOff?: boolean; sizing?: GoldSaleSizing } = {}) => withGoldClass(true, () => withGoldPurchaseButton(false, () => withGoldSaleSuggestion(o.saleOff !== true, () => deriveRailSuggestions({
      positions, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW,
      ...(o.unvalued ? { countedRwaUnvalued: true } : {}), ...(o.saleOff ? {} : { goldSaleSizing: o.sizing ?? { forKey: "", outcome: "checking" } }),
    }))));
    const two = (r: ReturnType<typeof run>) => r.cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.id === REBALANCE_SUGGESTION_ID);
    const grey = (r: ReturnType<typeof run>) => { const c = two(r); return c.length === 1 && c[0].id === REBALANCE_SUGGESTION_ID && c[0].status === "disabled" && c[0].description === SAYS && c[0].disabled_reason_text === WHY && c[0].disabled_reason_on_hover === true && !c[0].is_top_pick ? `[${c[0].impact_text}]` : JSON.stringify(c); };
    const base = [sol(36000), usdc(8000)], much = 8000 / 3600, gldx = (usd: number) => counted(0, usd, { mint: GLDX });
    const got = {
      paxgNoPrice: grey(run(OPTED_IN, [...base, paxg(much, false), jup])), gldxNoValue: grey(run(OPTED_IN, [...base, paxg(0.5), jup], { unvalued: true })),
      paxgPriced: grey(run(OPTED_IN, [...base, paxg(0.5), jup])), noPaxg: grey(run(OPTED_IN, [...base, jup])), gldxAlone: grey(run(OPTED_IN, [...base, jup], { unvalued: true })), gldxSmallPaxg: grey(run(OPTED_IN, [...base, paxg(0.01), jup], { unvalued: true })),
      noTarget: grey(run({ ...DEMO_GOAL } as SavedGoal, [...base, jup])), offPaxgNoPrice: grey(run(OFF, [...base, paxg(much, false), jup])), offGldx: grey(run(OFF, [...base, jup], { unvalued: true })), saleOff: grey(run(OPTED_IN, [...base, paxg(much, false), jup], { saleOff: true })),
    };
    const want = { paxgNoPrice: "[]", gldxNoValue: "[]", paxgPriced: `[${LINE}]`, noPaxg: `[${LINE}]`, gldxAlone: `[${LINE}]`, gldxSmallPaxg: `[${LINE}]`, noTarget: `[${LINE}]`, offPaxgNoPrice: `[${LINE}]`, offGldx: `[${LINE}]`, saleOff: `[${LINE}]` };
    if (JSON.stringify(got) !== JSON.stringify(want)) return JSON.stringify(got);
    // WHY: once everything has a price, the card in that place is the PAXG sale (and with GLDx alone it is not).
    const after = (ps: WalletPosition[]) => { const first = run(OPTED_IN, ps), q = first.goldSaleRequest; return two(q ? run(OPTED_IN, ps, { sizing: sizeFromFixtureCost(q, () => 0.6).sizing }) : first).map((c) => `${c.id === GOLD_SALE_SUGGESTION_ID ? "sale" : "rebalance"} ${c.status}`).join(); };
    const jupPriced = { ...jup, priceUsd: 100, valueUsd: 100 } as WalletPosition, later = [after([...base, paxg(much), jupPriced]), after([...base, paxg(0.5), gldx(5000), jupPriced]), after([...base, gldx(6000), jupPriced])];
    return (later[0].startsWith("sale ") && !later[0].includes("rebalance") && later[1].startsWith("sale ") && !later[1].includes("rebalance") && !later[2].includes("sale")) || JSON.stringify(later);
  });

  await add("SL-38: THE RECORD'S LATER ANSWERS, WORD FOR WORD (RWA_OFF_SALE_UNPRICED_RECORD) \u2014 amendedLater20261231: items 2 and 3 as they were put, \"1. Agree / 2. Agree / 3. Agree\", each quoted sentence the constant on screen, both amended parts of the record pointing to it, and the writer's note no longer says that the line is true everywhere with an RWA target; textsApproved20261231: the question, \"approve\", who the texts apply to, and both texts", () => {
    const rec = RWA_OFF_SALE_UNPRICED_RECORD, am = rec.amendedLater20261231, tx = rec.textsApproved20261231;
    if (am.ownerWords !== "1. Agree\n2. Agree\n3. Agree") return "the answer";
    if (am.item2ToldToOwner !== "the other greyed PAXG cards: the cards where the sale can't happen right now: cost over 1%, no quote, PAXG frozen, can't be sold, couldn't check. Today they show only the description. My suggestion is to add the same amount-less line to all of them: 'RWA makes up 12.2% of your portfolio, above your 4.0% target.' + bold 'Swap PAXG to USDC'. And for Crypto Only: 'Your investment method is Crypto Only, but PAXG makes up 4.0% of your portfolio.' + bold 'Swap PAXG to USDC'. I'd leave the amount out because in these states the size that can actually be sold isn't known: the 1% cost limit decides it. The reasons on the Review hover stay as they are.") return "item 2";
    if (am.item3ToldToOwner !== `the ordinary grey Rebalance: I suggest giving it the same shape as the PAXG card you just reworded: '${REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION}' + bold '${REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT}'. It names no direction, because the unpriced asset may be the one that decides it.` || !am.item2ToldToOwner.includes(`'${GOLD_SALE_IMPACT_TEXT_NO_AMOUNT}'`)) return "item 3";
    if (!rec.wording.greyedSale.includes("amendedLater20261231") || !rec.unchanged[1].startsWith("(ITS SENTENCE AND \u201cNO ACTION LINE\u201d WERE SUPERSEDED LATER ON 2026-12-31: `amendedLater20261231`, item 3.")) return "no pointer";
    if (am.notAskedOfOwner.some((x) => /so the line is true there too/.test(x)) || !am.notAskedOfOwner[2].includes("the line is left out in one state")) return "the untrue statement";
    return (tx.question === "Do you approve these two texts?" && tx.ownerWords === "approve" && tx.putAsApplying === "only to Crypto Only users who hold PAXG while another asset has no price"
      && tx.card.putAs === "when the 1% cost limit makes the sale smaller" && tx.card.text === GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION
      && tx.smithAi.putAs === "so it doesn't tell the user the card is unavailable while the PAXG swap is active" && tx.smithAi.text === "The greyed Rebalance card is the crypto and stablecoin one. The PAXG swap is a separate card and is available."
      && tx.smithAi.knownGap.startsWith("The server asks no quotes")) || "the two texts";
  });

  return checks;
}
