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
import { COUNTED_RWA_RECORD, COUNTED_RWA_TOKENS, deriveGoldValue, deriveRwaValue, holdsUnvaluedCountedRwa, isUnpricedGold, withoutUnpricedGold, isCountedRwaMint, isRwaPosition, GOLD_SALE_CANNOT_MOVE_RECORD, GOLD_SALE_ORDER_RECORD, APPROVED_GOLD_MINT, GOLD_CLASS_ENABLED, GOLD_SALE_STAGE6_RECORD, GOLD_STAGES_5_6_REVIEW_RECORD, validateGoldPlanStage5Record, validateGoldRwaAnswersRecord, validateGoldSaleStage6Record, validateGoldStages56ReviewRecord, withGoldClass } from "../../wallet/goldClass";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";
import { DEMO_GOAL } from "../demoContributionScenario";
import { deriveRwaAllocationCard } from "../rwaAllocationCard";
import { GOLD_SALE_MAX_QUOTES, goldSaleQuoteAction, readGoldSaleQuote, stepGoldSale, type GoldSaleQuoteAnswer, type GoldSaleRequest, type GoldSaleSizing } from "../goldSaleSizing";
import { GOLD_SALE_SUGGESTION_ID, goldSaleOutcome, rebalanceGoesFirst } from "../goldSaleSuggestion";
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
import type { SwapQuoteFetcher } from "../swapQuote/swapQuoteClient";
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
  await add("SL-4: NOTHING CAN SELL PAXG TODAY (AMENDED 2026-12-24: selling is built, GT-*) — with the sale's own server switch unset and every other one on, the server that builds transactions refuses the category \"gold_sale\", and a PAXG sale under any other name (his answer 1; while the gold class is on, AMENDED 2026-12-29), (503) before any call; the quote route does not know the category with the class off or the switch unset, \"TRUE\" or \"1\", nor for another mint, direction or decimals, and asks no provider; both switches are off in the build", async () => {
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
      && GOLD_CLASS_ENABLED === false && GOLD_SALE_SUGGESTION_ENABLED === false && isGoldSaleSuggestionEnabled() === false && withGoldSaleSuggestion(true, () => isGoldSaleSuggestionEnabled()) === false) || JSON.stringify({ r, built });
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
  await add("SL-9: NO SALE POSSIBLE — the card stays, greyed, never Top Pick, with the reason (over 1% / no quote), no amount and no review; On Track does not show; while the quotes are being asked there is no card yet; the 8 quotes fit the quote server's own limit for one caller", () => {
    const over = scenario("over_limit"), silent = scenario("no_quote");
    const o = saleCard(over.rail), s = saleCard(silent.rail);
    const checking = runRailWithSale(over.sc.goal, over.sc.positions, { forKey: "", outcome: "checking" });
    const bad = [o, s].some((c) => !c || c.status !== "disabled" || c.is_top_pick || c.impact_text !== "" || c.description !== "RWA makes up 12.2% of your portfolio, above your 4.0% target.");
    return (!bad && o?.disabled_reason_text === "Swapping PAXG to USDC would cost more than 1% right now." && o.disabled_reason_on_hover === true && s?.disabled_reason_on_hover === true && s?.disabled_reason_text === "We couldn\u2019t get a quote for PAXG right now."
      && over.rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID] === undefined && [over.rail, silent.rail, checking].every((r) => !r.cards.some((c) => c.type.startsWith("on_track"))) && saleCard(checking) === undefined
      && GOLD_SALE_MAX_QUOTES <= SWAP_RATE_LIMIT_CONFIG.perCallerBurst) || JSON.stringify({ o, s });
  });
  await add("SL-10: WHICHEVER IS FURTHER FROM ITS TARGET GOES FIRST (owner, 2026-12-28; GOLD_SALE_ORDER_RECORD) — RWA +12.2 against crypto +10.5: only the gold sale shows, Top Pick; crypto -22.1 against RWA +6, no crypto at all with 10.7% RWA (case \"PAXG and USDC, no crypto\"), and the same with RWA switched off: only the crypto card shows, exactly as with the sale switched off, without waiting for a quote, and the PAXG sale comes once the crypto is bought; when no sale is possible the crypto card shows beside the greyed one", () => {
    const first = scenario("gold_first"), blocked = scenario("gold_blocked_rebalance_shows");
    const OFF: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false }, wait: GoldSaleSizing = { forKey: "", outcome: "checking" };
    type Rail = ReturnType<typeof runRailWithSale>;
    const reb = (r: Rail) => r.cards.find((c) => c.type === "rebalance_to_plan");
    const others = (r: Rail) => JSON.stringify(r.cards.filter((c) => c.id !== GOLD_SALE_SUGGESTION_ID && c.type !== "rebalance_to_plan").map((c) => [c.id, c.description, c.impact_text]));
    const ready = (goal: SavedGoal, ps: WalletPosition[]): GoldSaleSizing => { const r = requestOf(goal, ps); if (!r) throw new Error("no sale asked for"); return { forKey: r.key, outcome: "ready", amountRaw: r.fullRaw, full: true, costPct: 0.6, costUsd: 6, receiveUsdc: "600" }; };
    // Gold first.
    const { goal, positions } = first.sc, checking = runRailWithSale(goal, positions, wait), off = runRailWithSale(goal, positions, undefined, false);
    if (!reb(off) || reb(first.rail) || reb(checking) || first.rail.cards[0].id !== GOLD_SALE_SUGGESTION_ID || !first.rail.cards[0].is_top_pick || others(first.rail) !== others(off) || others(checking) !== others(off)) return JSON.stringify({ gold: first.rail.cards.map((c) => c.id), off: off.cards.map((c) => c.id) });
    // Crypto first.
    const cases: Array<[string, SavedGoal, WalletPosition[]]> = [["both off", OPTED_IN, blocked.sc.positions as WalletPosition[]], ["no crypto", OPTED_IN, [usdc(9000), paxg(0.3)]], ["RWA off", OFF, [sol(26000), usdc(24000), paxg(1)]]];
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
  await add("SL-23: AN ASSET HAS NO PRICE (owner, 2026-12-29: \"yes, build the full version, wording ok\") — the Rebalance the known values call for shows GREYED, its reason on the Review button, with no percentage, amount, swap or review: the PAXG sale (RWA on or off) and the crypto / stablecoin one, both ways; nothing when the known values call for nothing or something else holds the measurement; no line above the cards", () => {
    const noPrice = { ...sol(0), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    const WHY = "Some of your assets have no price right now, so we can\u2019t size this swap.", off = { ...OPTED_IN, rwa_opt_in: false } as SavedGoal, plain = { ...DEMO_GOAL } as SavedGoal;
    const grey = (goal: SavedGoal, ps: WalletPosition[], saleOn = true) => {
      const r = runRailWithSale(goal, ps, saleOn ? { forKey: "", outcome: "checking" } : undefined, saleOn), cards = r.cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.id === "rebalance_to_plan");
      const c = cards[0];
      if ((r as { notice?: string }).notice) return "a notice";
      if (cards.length !== 1 || !c) return cards.length === 0 ? "none" : "two cards";
      if (c.status !== "disabled" || c.is_top_pick || c.disabled_reason_text !== WHY || c.disabled_reason_on_hover !== true || c.impact_text !== "" || /[0-9]/.test(c.description) || r.swapActionById?.[c.id] || r.reviewDetailsById[c.id]) return JSON.stringify(c);
      return `${c.id === GOLD_SALE_SUGGESTION_ID ? "sale" : "rebalance"}: ${c.description}`;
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
    const want = ["sale: RWA is above your target.", "sale: Your investment method is Crypto Only, but you hold PAXG.", "rebalance: Your allocation may be off target.", "rebalance: Your allocation may be off target.", "none", "none", "none", "sale: Your investment method is Crypto Only, but you hold PAXG.", "none"];
    if (JSON.stringify(got) !== JSON.stringify(want)) return JSON.stringify(got);
    return (/externalPricesLoading: manual\.pricesLoading,/.test(src("components/DashboardBody.tsx")) && /args\.externalPricesLoading === true \|\| goldSaleCardKnown != null/.test(src("suggestions/useRailSuggestions.ts"))) || "wiring: a price on its way";
  });
  await add("SL-22: PAXG THAT CANNOT BE MOVED (owner, 2026-12-28; GOLD_SALE_CANNOT_MOVE_RECORD) — where a sale would be suggested, RWA on or off, the card is greyed with its reason, whatever a quote says and without waiting for one; every other card is as it was; none under 10%, under $50, or with no price; a movable account is still sold from", () => {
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
        if (c?.status !== "disabled" || c.is_top_pick || c.disabled_reason_text !== reason || c.disabled_reason_on_hover !== true || c.impact_text !== "" || r.swapActionById?.[GOLD_SALE_SUGGESTION_ID] || r.reviewDetailsById[GOLD_SALE_SUGGESTION_ID]) return `${t}: ${JSON.stringify(c)}`;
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
    const text = (v: unknown) => JSON.stringify(v, (k, x) => (k === "evaluatedAt" || k === "goldSaleRequest" || k === "goldSaleWallet" ? undefined : x));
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

  await add("SL-20: RWA OFF AND PAXG HELD (owner, 2026-12-25: \"if rwa is off, let's tell user to sell his paxg\") — all of it, at any share from $50, never switched on or switched off alike; in parts when the cost calls for it; greyed when no sale is possible; no On Track meanwhile; beside the Safety Buffer's card, below it; not without a saved goal, a price, a movable token, a measurable portfolio, nor while the wallet's plan record is still being read", () => {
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
    const none: Array<[string, WalletPosition[]]> = [["under $50", [sol(16470), usdc(9450), paxg(0.0138)]], ["no price", [sol(16470), usdc(9450), paxg(1, false)]], ["unknown value", [...wallet, unknown]], ["no PAXG", [sol(16470), usdc(9450)]]];
    for (const [label, ps] of none) if (requestOf(off, ps) !== null) return `${label}: a sale was asked for`;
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
    const off = [isRwaPosition(g), isCountedRwaMint(g.mint), deriveRwaValue([g, x])];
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
      withGoldClass(true, () => !isCleanupCandidate(counted(0, 0, { valueUsd: null, priceUsd: null, amount: "5" })) && isProtectedFromBurn(GLDX)), isCleanupCandidate(counted(0, 0, { valueUsd: null, priceUsd: null, amount: "5" })) && !isProtectedFromBurn(GLDX)];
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
    return (months[0].includes("PAXG") && months[0] !== months[1] && /can’t be bought right now/.test(months[1]) && !/can’t be bought right now/.test(months[0]) && plain.includes(GOLD_TOP_UP_SUGGESTION_ID) && !paused.includes(GOLD_TOP_UP_SUGGESTION_ID) && left.join() === "true,false,false,false" && holdsUnvaluedCountedRwa([lost]) === false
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

  return checks;
}
