/**
 * BUYING AND SELLING PAXG IN THE APP (2026-12-24): the transaction server's two lanes, the route's tokens, the token account,
 * the month's record of a purchase that was sent, and the browser's wiring. For a user WITH an RWA target only.
 *
 * EVERY SWITCH IS OFF IN THE PRODUCT; they are on here only through the scopes made for fixtures. No network, nothing is
 * signed or sent, no real wallet address. The two quotes are recorded (2026-12-22); the transaction is the captured,
 * unsigned one every server fixture uses, and its simulation is a stand-in. Prices and wallets are round fixture figures.
 */
import { GOLD_NOT_OPENED_TEXT, type GoldNotOpenedWhy } from "../../state/approvedCopy";
import { withGoldNotOpened } from "../dcaReview";
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { REAL_SWAP_TAKER, REAL_SWAP_TX } from "./realSwapTransactions";
import { APPROVED_GOLD_MINT, APPROVED_GOLD_TOKEN, PAXG_SALE_AS_TODAY_RECORD, goldHeldRaw, validateGoldBuySellRecord, withGoldClass } from "../../wallet/goldClass";
import { SWAP_EXECUTION_ENABLED_KEY, createSwapExecuteHandler, planTotalCostPct } from "../../server/swapExecution/executionHandler";
import { createSwapQuoteHandler } from "../../server/swapQuote/httpHandler";
import { jupiterQuoteClient } from "../../server/swapQuote/jupiterQuoteClient";
import type { SwapExecutionPlan } from "../swapExecution/executionContracts";
import { associatedTokenAddress } from "../swapExecution/executionVerification";
import type { SimulationRpc } from "../swapExecution/executionSimulation";
import { SINGLE_ROUTE_EXECUTION_CATEGORIES } from "../swapExecution/executionOffer";
import { IN_APP_CONFIRM_CATEGORIES } from "../swapExecution/swapHandoffType";
import type { SwapQuoteComparisonAssessment } from "../swapQuote/swapQuoteContracts";
import { goldRouteAllowed } from "../swapQuote/goldPurchaseSwapRule";
import {
  GOLD_SWAP_UNCLEAR_MS, SOL_SWAP_CONFIRM_WINDOW_MS, alignGoldPurchases, markSolSwapFailed, solLastFailed, solSwapAwaitingConfirmation, goldLastFailed, goldLeftUnclear, goldTxsToAsk, withGoldPartPutBack, detectLegCompletions, goldSwapAttemptUsd, goldSwapAwaitingConfirmation, inAppPurchaseUnsettled, markGoldBoughtInApp, markGoldSwapFailed, markGoldTxEnded, markGoldSwapSent,
  markSolBoughtInApp, markSolSwapSent, mergeContributionPeriodRecords, parseContributionPeriodRecord, periodNeedsReopening, reconcileWithRemote, skipGoldPart, type ContributionPeriodRecord,
} from "../contributionSchedule";
import { recordGoldTxEnded, contributionPeriodReady, getContributionPeriodRecord, goldNotOpenedWhy, goldPartStillOpen, recordGoldBoughtInApp, recordGoldSwapFailed, recordGoldSwapSent, recordManualBuyCancelled, goalKnownAt, goldFollowUpDelays, solAlreadyBought, replaceContributionPeriodRecord, resetContributionPeriodRecords, recordOwnSolSwapSent, recordSolSwapFailed, saveContributionPeriodRecord, saveDerivedContributionPeriodRecord, setContributionPeriodRemote } from "../contributionPeriodStore";
import { goldAddedUpBefore } from "../goldPlanPolicy";
import { endGoldTopUp, forgetGoldTopUpsSent, getGoldTopUpsSent, noteGoldTopUpSent } from "../goldPurchaseSent";
import { askAgainMs, sentSwapOutcome } from "../sentSwaps";
import { endSolPurchase, getSolPurchasesSent, noteSolPurchaseSent } from "../solPurchaseSent";
import { WALLET_ASK_LIMIT_MS, goldTopUpEnded, goldTopUpKey, goldTopUpUnclear, goldTopUpUnsettled, clearGoldSaleSent, getGoldSaleSent, walletAsked, walletBeingAsked, goldSaleRefused, goldSaleUnsettled, markGoldSaleSent } from "../goldSaleSent";
import { readGoldSaleQuote, stepGoldSale, type GoldSaleQuoteAnswer } from "../goldSaleSizing";
import { DCA_GOLD_ACTION_ID, DCA_SOL_ACTION_ID, buildDcaReview, type DcaReview } from "../dcaReview";
import { computeDcaUsdcFunding } from "../dcaUsdcFunding";
import { failureCopy, failureMarkFor, offersRetry, showsExitTotalCost } from "../../components/swapExecution/swapConfirmPresentation";
import { fetchSwapExecutionPlan } from "../swapExecution/swapExecutionClient";
import { eventsForPlanResult } from "../swapExecution/planResolution";
import { executionReducer, initialExecutionState } from "../swapExecution/executionLifecycle";
import { SWAP_GOLD_SALE_COST_POLICY } from "../swapQuote/swapQuotePolicy";
import { goldRulesHoldForSaleOf } from "../swapQuote/goldSaleSwapRule";
import { RWA_PLAN_SCENARIOS, runRwaPlanRail } from "../../pages/rwaPlanTestingScenarios";
import { rwaGalleryPaxg as paxg, rwaGallerySol as sol, rwaGalleryUsdc as usdc } from "../../pages/rwaTargetTestingScenarios";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", WSOL = "So11111111111111111111111111111111111111112", GLDX = "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re", OTHER = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const NOW = Date.parse("2026-12-07T10:00:00Z");
const PRICES: Record<string, number> = { [APPROVED_GOLD_MINT]: 3599.5042752446684, [USDC]: 0.999705162967104 };
const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };

/** A provider quote through `mid`; the amounts are the recorded ones unless given. */
const quoteOf = (from: string, to: string, inAmount: string, outAmount: string, o: { mid?: string | null; impact?: string; named?: boolean } = {}) => {
  const mid = o.mid === undefined ? GLDX : o.mid;
  const hop = (a: string, b: string) => ({ swapInfo: { ammKey: "FVPtVD8MxN3bU9f8rFyMeyACrYNx31gagRRHKDLwQ2i9", label: "Whirlpool", ...(o.named === false ? {} : { inputMint: a, outputMint: b }) }, percent: 100 });
  return { inputMint: from, inAmount, outputMint: to, outAmount, otherAmountThreshold: String((BigInt(outAmount) * 995n) / 1000n), swapMode: "ExactIn", slippageBps: 50, priceImpactPct: o.impact ?? "0", routePlan: mid ? [hop(from, mid), hop(mid, to)] : [hop(from, to)] };
};
const BUY = quoteOf(USDC, APPROVED_GOLD_MINT, "100000000", "27883"); // recorded: $100 → 0.027883 PAXG. At the prices of that minute it reads as slightly more than $100, so its cost is below zero
const SELL = quoteOf(APPROVED_GOLD_MINT, USDC, "277816", "994790371"); // recorded: $1,000 → 994.79 USDC (0.55% cost)

const ALL_ON = [SWAP_EXECUTION_ENABLED_KEY, "GOLD_DCA_EXECUTION_ENABLED", "GOLD_SALE_EXECUTION_ENABLED"];
function txServer(o: { quote?: unknown; on?: readonly string[]; classOn?: boolean; priced?: boolean; deliveredRaw?: bigint; raydium?: boolean } = {}) {
  const calls = { n: 0 }, asked: string[] = [];
  const quote = (o.quote ?? BUY) as { outAmount: string };
  const rpc: SimulationRpc = {
    async getLookupTable() { return { addresses: [] }; },
    async getOutputBalanceRaw({ outputMint }) { asked.push(outputMint); return 5n; },
    async simulateOutputBalanceRaw() { return { err: null, afterRaw: 5n + (o.deliveredRaw ?? BigInt(quote.outAmount)) }; },
    async getFeeLamports() { return 5_000n; },
  };
  const handler = createSwapExecuteHandler({
    quoteEndpoint: "https://jupiter.invalid/swap/v1/quote", now: () => NOW, planId: () => "plan_fixed", simulationRpc: rpc,
    env: (k) => ((o.on ?? ALL_ON).includes(k) ? "true" : undefined),
    ...(o.raydium ? { raydium: { quoteEndpoint: "https://raydium.invalid/compute", findInputTokenAccount: async () => ({ address: "InputTokenAccount1111111111111111111111111111", amountRaw: 10n ** 12n }) } } : {}),
    ...(o.priced === false ? {} : { priceSource: { sourceId: "recorded", async getUsdPrice(mint: string) { const usd = PRICES[mint] ?? (mint === WSOL ? 150 : null); return usd ? { usd, observedAtMs: NOW, sourceId: "recorded" } : null; } } }),
    fetchImpl: (async (_u: string, init?: RequestInit) => { calls.n += 1; const post = (init?.method ?? "GET").toUpperCase() === "POST"; return { ok: true, status: 200, json: async () => (post ? { swapTransaction: REAL_SWAP_TX, lastValidBlockHeight: 320000000 } : quote) }; }) as unknown as typeof fetch,
  });
  const send = async (body: Record<string, unknown>) => {
    const r = await withGoldClass(o.classOn ?? true, () => handler({ method: "POST", body: { actionId: "x", legId: "x:0", slippageBps: 50, takerPublicKey: REAL_SWAP_TAKER, ...body } }));
    return { status: r.status, error: (r.body as { error?: string }).error ?? null, plan: r.body as unknown as SwapExecutionPlan };
  };
  return {
    calls, asked,
    buy: (over: Record<string, unknown> = {}) => send({ inputMint: USDC, outputMint: APPROVED_GOLD_MINT, inputSymbol: "USDC", outputSymbol: "PAXG", inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "100000000", category: "dca", ...over }),
    sell: (over: Record<string, unknown> = {}) => send({ inputMint: APPROVED_GOLD_MINT, outputMint: USDC, inputSymbol: "PAXG", outputSymbol: "USDC", inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "277816", category: "gold_sale", ...over }),
  };
}
const said = (r: { status: number; error: string | null }) => `${r.status} ${r.error ?? "plan"}`;

const PLAN = RWA_PLAN_SCENARIOS.find((s) => s.key === "part_ready")!;
type Rail = ReturnType<typeof runRwaPlanRail>;
const run = (record: ContributionPeriodRecord | null, positions = PLAN.positions, nowMs = NOW): Rail => runRwaPlanRail({ ...PLAN, positions }, record, nowMs);
const recOf = (r: Rail): ContributionPeriodRecord => { const x = r.contributionPeriod?.record; if (!x) throw new Error("no record"); return x; };
const row = (r: Rail, id: string) => (Object.values(r.dcaReviewById ?? {})[0] as DcaReview | undefined)?.legs.find((l) => l.targetId === id);
const legOf = (r: ContributionPeriodRecord | null | undefined, id: string) => r?.legs.find((l) => l.targetId === id);
const USDC_BEFORE = "14000000000"; // $14,000, the scenario's own wallet
const sentOf = (r: ContributionPeriodRecord, paxgBefore = "0") => markGoldSwapSent(r, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: paxgBefore, nowMs: NOW, usd: 80 });

export async function runGoldTradeFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = async (name: string, fn: () => boolean | string | Promise<boolean | string>) => {
    try { const r = await fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  // ---------------- The transaction server ----------------
  await add("GT-1: A PURCHASE AND A SALE ARE BUILT with every switch on — one unsigned transaction each, checked against the token the user gets, with both amounts in dollars; nothing in the answer but the plan", async () => {
    const b = txServer(), s = txServer({ quote: SELL });
    const buy = await b.buy(), sell = await s.sell();
    const cost = (p: SwapExecutionPlan) => planTotalCostPct(p.terms) ?? -1;
    return (buy.status === 200 && sell.status === 200 && b.asked.join() === APPROVED_GOLD_MINT && s.asked.join() === USDC
      && buy.plan.terms.outputMint === APPROVED_GOLD_MINT && cost(buy.plan) > -0.5 && cost(buy.plan) < 0.5 && cost(sell.plan) > 0.5 && cost(sell.plan) < 0.6
      && !JSON.stringify(buy.plan).includes("routeSteps")) || `${said(buy)} ${said(sell)} ${b.asked} ${s.asked} ${buy.status === 200 ? cost(buy.plan) : ""} ${sell.status === 200 ? cost(sell.plan) : ""}`;
  });
  await add("GT-2: EACH SWITCH ON ITS OWN STOPS IT, before any provider is asked — the main swap switch, the gold class, and each side's own; the sale's switch does not open the purchase nor the other way round; \"$500 per purchase\"; a purchase only for the monthly plan, only USDC to PAXG, only at the token's own decimals", async () => {
    const without = (k: string) => ALL_ON.filter((x) => x !== k);
    const cases: Array<[string, ReturnType<typeof txServer>, "buy" | "sell", Record<string, unknown>, string]> = [
      ["main off", txServer({ on: without(SWAP_EXECUTION_ENABLED_KEY) }), "buy", {}, "503 execution_disabled"],
      ["main off, sale", txServer({ on: without(SWAP_EXECUTION_ENABLED_KEY) }), "sell", {}, "503 execution_disabled"],
      ["class off", txServer({ classOn: false }), "buy", {}, "400 pair_not_approved"],
      ["class off, sale", txServer({ classOn: false }), "sell", {}, "503 execution_disabled"],
      ["purchase off", txServer({ on: without("GOLD_DCA_EXECUTION_ENABLED") }), "buy", {}, "400 pair_not_approved"],
      ["sale off", txServer({ on: without("GOLD_SALE_EXECUTION_ENABLED") }), "sell", {}, "503 execution_disabled"],
      ["sale off, another name", txServer({ on: without("GOLD_SALE_EXECUTION_ENABLED") }), "sell", { category: "trim" }, "503 execution_disabled"],
      ["$500.000001", txServer(), "buy", { inputAmountRaw: "500000001" }, "400 pair_not_approved"],
      ["not the plan", txServer(), "buy", { category: "rebalance" }, "400 pair_not_approved"],
      ["no category", txServer(), "buy", { category: undefined }, "400 pair_not_approved"],
      ["SOL to PAXG", txServer(), "buy", { inputMint: WSOL }, "503 execution_disabled"],
      ["USDC to GLDx", txServer(), "buy", { outputMint: GLDX }, "400 pair_not_approved"],
      ["wrong decimals", txServer(), "buy", { outputDecimals: 9 }, "400 pair_not_approved"],
      ["gold_sale of another token", txServer({ quote: SELL }), "sell", { inputMint: OTHER }, "503 execution_disabled"],
      ["PAXG to SOL as a sale", txServer({ quote: SELL }), "sell", { outputMint: WSOL }, "503 execution_disabled"],
      ["built by Raydium", txServer(), "buy", { providerId: "raydium" }, "503 unavailable"],
    ];
    for (const [label, server, side, over, want] of cases) { const r = await server[side](over); if (said(r) !== want || server.calls.n !== 0) return `${label}: ${said(r)}, ${server.calls.n} calls`; }
    const most = await txServer({ quote: quoteOf(USDC, APPROVED_GOLD_MINT, "500000000", "139403") }).buy({ inputAmountRaw: "500000000" });
    return most.status === 200 || `$500 exactly: ${said(most)}`;
  });
  await add("GT-3: THROUGH GLDx OR DIRECTLY, AND NOTHING ELSE — a route through another token, or one that does not name its tokens, is refused by the transaction server and is no route for the quote either (a sale too: PROPOSED)", async () => {
    const via = (from: string, to: string, inA: string, out: string) => [quoteOf(from, to, inA, out, { mid: OTHER }), quoteOf(from, to, inA, out, { named: false }), { ...quoteOf(from, to, inA, out), routePlan: undefined }, { ...quoteOf(from, to, inA, out), routePlan: [] }];
    for (const quote of via(USDC, APPROVED_GOLD_MINT, "100000000", "27883")) { const r = await txServer({ quote }).buy(); if (said(r) !== "422 no_route") return `buy: ${said(r)}`; }
    for (const quote of via(APPROVED_GOLD_MINT, USDC, "277816", "994790371")) { const r = await txServer({ quote }).sell(); if (said(r) !== "422 no_route") return `sell: ${said(r)}`; }
    const direct = await txServer({ quote: quoteOf(USDC, APPROVED_GOLD_MINT, "100000000", "27883", { mid: null }) }).buy();
    const asQuote = async (quote: unknown) => {
      const handler = createSwapQuoteHandler({
        now: () => NOW, env: (k) => (k === "GOLD_DCA_EXECUTION_ENABLED" ? "true" : undefined), providers: { jupiter: jupiterQuoteClient, raydium: { providerId: "raydium", async quoteExactIn() { return { kind: "no_route", latencyMs: 1 }; } } },
        priceSource: { sourceId: "recorded", async getUsdPrice(mint) { const usd = PRICES[mint]; return usd ? { usd, observedAtMs: NOW, sourceId: "recorded" } : null; } }, liquiditySource: { sourceId: "none", async getPoolLiquidity() { return null; } },
        fetchImpl: (async () => ({ ok: true, status: 200, json: async () => quote })) as unknown as typeof fetch,
      });
      const r = await withGoldClass(true, () => handler({ method: "POST", category: "dca", suggestionId: DCA_GOLD_ACTION_ID, inputMint: USDC, outputMint: APPROVED_GOLD_MINT, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "100000000", slippageBps: 50 } as never));
      const a = r.body as SwapQuoteComparisonAssessment;
      return `${r.status} ${a.selectedProviderId}`;
    };
    const q = [await asQuote(BUY), await asQuote(quoteOf(USDC, APPROVED_GOLD_MINT, "100000000", "27883", { mid: OTHER })), await asQuote(quoteOf(USDC, APPROVED_GOLD_MINT, "100000000", "27883", { named: false }))];
    return (direct.status === 200 && q[0] === "200 jupiter" && q[1] === "200 null" && q[2] === "200 null" && goldRouteAllowed(USDC, APPROVED_GOLD_MINT, []) === false && goldRouteAllowed(USDC, APPROVED_GOLD_MINT, null) === false) || `${said(direct)} ${q.join(" / ")}`;
  });
  await add("GT-4: \"1% is ok\" ON THE TRANSACTION'S OWN QUOTE — a sale at 0.99% is built and one at 1.01% is not; a purchase at 0.49% is built and one at 0.51% is not (PROPOSED: the ordinary limit); the sale under another name keeps 0.50% on its price impact; with no price there is no transaction; one that would deliver less than the promised minimum is refused", async () => {
    const inUsd = 0.277816 * PRICES[APPROVED_GOLD_MINT], fee = (5_000 / 1e9) * 150;
    const sale = (pct: number) => txServer({ quote: quoteOf(APPROVED_GOLD_MINT, USDC, "277816", String(Math.round(((inUsd * (1 - pct / 100) + fee) / PRICES[USDC]) * 1e6))) }).sell();
    const buyUsd = 500 * PRICES[USDC];
    const buy = (pct: number) => txServer({ quote: quoteOf(USDC, APPROVED_GOLD_MINT, "500000000", String(Math.round(((buyUsd * (1 - pct / 100) + fee) / PRICES[APPROVED_GOLD_MINT]) * 1e6))) }).buy({ inputAmountRaw: "500000000" });
    const got = [await sale(0.99), await sale(1.01), await buy(0.49), await buy(0.51), await txServer({ quote: { ...SELL, priceImpactPct: "0.006" } }).sell(), await txServer({ quote: { ...SELL, priceImpactPct: "0.01" } }).sell(), await txServer({ quote: { ...SELL, priceImpactPct: "0.006" } }).sell({ category: "trim" }), await txServer({ quote: { ...BUY, priceImpactPct: "0.005" } }).buy(), await txServer({ priced: false }).buy(), await txServer({ quote: SELL, priced: false }).sell()].map(said);
    const short = await txServer({ deliveredRaw: 27_000n }).buy();
    return (got.join() === "200 plan,422 price_impact_high,200 plan,422 price_impact_high,200 plan,422 price_impact_high,422 price_impact_high,422 price_impact_high,503 unavailable,503 unavailable" && short.status !== 200) || `${got.join()} | short: ${said(short)}`;
  });
  await add("GT-53: OVER ITS LIMIT AT THE LAST MOMENT, AND SAYS SO (owner, 2026-12-29: \"build it for both, wording ok\") — the sale names 1%, the purchase 0.5%; Try Again is offered; no route, an outage, a cost nobody could read, a PAXG sale under another name and every other pair read as before", async () => {
    const asked = async (body: unknown, status: number, from: string, to: string, category: string, classOn = true) => {
      const action = { actionId: "a", legId: "l", inputAsset: { mint: from, symbol: "A", decimals: 6 }, outputAsset: { mint: to, symbol: "B", decimals: 6 }, inputAmountRaw: "277816", suggestionCategory: category };
      const r = await withGoldClass(classOn, () => fetchSwapExecutionPlan({ action, takerPublicKey: REAL_SWAP_TAKER, slippageBps: 50 } as never, { apiBase: "", fetchImpl: (async () => ({ ok: false, status, json: async () => body })) as unknown as typeof fetch }));
      const s = eventsForPlanResult(r, { takerPublicKey: REAL_SWAP_TAKER, nowMs: NOW }).reduce(executionReducer, executionReducer(initialExecutionState, { type: "prepare" }));
      return `${s.phase} ${s.failure}`;
    };
    const high = { error: "price_impact_high" }, saleName = SWAP_GOLD_SALE_COST_POLICY.category, G = APPROVED_GOLD_MINT;
    const got = [await asked(high, 422, G, USDC, saleName), await asked(high, 422, USDC, G, "dca"), await asked({ error: "no_route" }, 422, G, USDC, saleName), await asked({ error: "unavailable" }, 503, USDC, G, "dca"), await asked(high, 422, G, USDC, "trim"), await asked(high, 422, OTHER, USDC, "trim"), await asked(null, 422, G, USDC, saleName)];
    if (got.join() !== "failed gold_sale_over_limit,failed gold_purchase_over_limit,failed plan_unavailable,failed plan_unavailable,failed plan_unavailable,failed plan_unavailable,failed plan_unavailable") return got.join();
    // With the gold class off no PAXG limit is ever named: such a swap ends as every other one does (owner, 2026-12-29: "yes, let PAXG sell as today until gold is released").
    const off = [await asked(high, 422, G, USDC, saleName, false), await asked(high, 422, USDC, G, "dca", false), await asked(high, 422, G, USDC, "trim", false)];
    if (off.join() !== "failed plan_unavailable,failed plan_unavailable,failed plan_unavailable") return `class off: ${off.join()}`;
    const texts = (["gold_sale_over_limit", "gold_purchase_over_limit"] as const).map((k) => [failureCopy(k)?.title, failureCopy(k)?.desc, offersRetry(k, false), failureMarkFor(k)].join("|"));
    if (texts.join("\n") !== "Swap Costs Too Much Right Now|Swapping PAXG to USDC would cost more than 1% right now. Your funds haven\u2019t moved.|true|warning\nSwap Costs Too Much Right Now|Swapping USDC to PAXG would cost more than 0.5% right now. Your funds haven\u2019t moved.|true|warning") return texts.join("\n");
    // A price impact the server cannot read is no reason to say "costs too much".
    const unread = said(await txServer({ quote: { ...SELL, priceImpactPct: "not a number" } }).sell());
    return !unread.startsWith("200") && !unread.includes("price_impact_high") || unread;
  });
  await add("GT-54: UNTIL GOLD IS RELEASED PAXG SELLS AS TODAY (owner, 2026-12-29: \"yes, let PAXG sell as today until gold is released\"; gold IS released since 2026-12-30, so this is the switched-off state, forced for the check) — with the gold class OFF and only the main swap switch on, a PAXG sale for USDC passes the same gates as any other token: it is not \"execution_disabled\", its route may pass through any token or name none, Raydium is asked, no total-cost limit of gold's is laid on it and a missing price does not stop it; the quote route selects a route outside GLDx and a Raydium route. With the class ON every one of those is refused exactly as before", async () => {
    const G = APPROVED_GOLD_MINT, MAIN_ONLY = [SWAP_EXECUTION_ENABLED_KEY];
    const away = quoteOf(G, USDC, "277816", "999000000", { mid: OTHER }), unnamed = quoteOf(G, USDC, "277816", "999000000", { named: false }), fair = quoteOf(G, USDC, "277816", "999000000");
    // The transaction server, class off: what production builds today.
    const off = (quote: unknown, o: { priced?: boolean; raydium?: boolean } = {}) => txServer({ quote, classOn: false, on: MAIN_ONLY, ...o });
    const got = [
      said(await off(away).sell({ category: "trim" })), said(await off(unnamed).sell({ category: "trim" })), said(await off(away).sell({ category: undefined })),
      said(await off(SELL).sell({ category: "trim" })), // 0.55% of total cost, price impact 0: production has no total-cost check on the plan
      said(await off(fair, { priced: false }).sell({ category: "trim" })),
    ];
    if (got.join() !== "200 plan,200 plan,200 plan,200 plan,200 plan") return `class off: ${got.join()}`;
    const ray = off(fair, { raydium: true }), rayAnswer = said(await ray.sell({ category: "trim", providerId: "raydium" }));
    if (ray.calls.n === 0 || rayAnswer.includes("execution_disabled")) return `class off, Raydium: ${rayAnswer} after ${ray.calls.n} calls`;
    // The same token is treated as OTHER is: one answer for both, request by request.
    for (const [quoteFor, over] of [[(m: string) => quoteOf(m, USDC, "277816", "999000000", { mid: GLDX === m ? null : OTHER === m ? GLDX : OTHER }), { category: "trim" }], [(m: string) => quoteOf(m, USDC, "277816", "900000000"), { category: "trim" }], [(m: string) => quoteOf(m, USDC, "277816", "999000000", { impact: "0.006" }), { category: "trim" }]] as Array<[(m: string) => unknown, Record<string, unknown>]>) {
      const a = said(await off(quoteFor(G)).sell(over)), b = said(await off(quoteFor(OTHER)).sell({ ...over, inputMint: OTHER, inputSymbol: "BONK" }));
      if (a !== b) return `class off, PAXG ${a} but another token ${b}`;
    }
    // Kept with the class off: the label opens nothing, and USDC to PAXG is not a pair.
    const label = off(fair), labelAnswer = said(await label.sell()), buy = off(BUY), buyAnswer = said(await buy.buy());
    if (labelAnswer !== "503 execution_disabled" || buyAnswer !== "400 pair_not_approved" || label.calls.n + buy.calls.n !== 0) return `class off, kept: ${labelAnswer} / ${buyAnswer}`;
    // Class ON: today's gold behaviour, unchanged.
    const on = (quote: unknown, o: { on?: readonly string[]; priced?: boolean; raydium?: boolean } = {}) => txServer({ quote, classOn: true, ...o });
    const noSwitch = on(away, { on: MAIN_ONLY }), rayOn = on(fair, { raydium: true });
    const held = [said(await noSwitch.sell({ category: "trim" })), said(await on(away).sell({ category: "trim" })), said(await on(unnamed).sell({ category: "trim" })), said(await on(SELL).sell({ category: "trim" })), said(await on(fair, { priced: false }).sell({ category: "trim" })), said(await rayOn.sell({ category: "trim", providerId: "raydium" }))];
    if (held.join() !== "503 execution_disabled,422 no_route,422 no_route,422 price_impact_high,503 unavailable,503 unavailable" || noSwitch.calls.n !== 0 || rayOn.calls.n !== 0) return `class on: ${held.join()} (${noSwitch.calls.n}, ${rayOn.calls.n} calls)`;
    // The quote route. Jupiter's own client reads the quote; "Raydium" here is the same answer under Raydium's name, whose steps name no tokens (as Raydium's never do).
    const chosen = async (classOn: boolean, quote: unknown, by: "jupiter" | "raydium") => {
      const none = async () => ({ kind: "no_route" as const, latencyMs: 1 });
      const handler = createSwapQuoteHandler({
        now: () => NOW, env: () => undefined,
        providers: {
          jupiter: by === "jupiter" ? jupiterQuoteClient : { providerId: "jupiter", quoteExactIn: none },
          raydium: by === "jupiter" ? { providerId: "raydium", quoteExactIn: none } : { providerId: "raydium", async quoteExactIn(req, ctx) { const r = await jupiterQuoteClient.quoteExactIn(req, ctx); return r.kind === "success" ? { ...r, candidate: { ...r.candidate, providerId: "raydium" }, routeLegs: r.routeLegs.map((l) => ({ poolId: l.poolId, venue: l.venue, legKind: l.legKind })) } : r; } },
        },
        priceSource: { sourceId: "recorded", async getUsdPrice(mint) { const usd = PRICES[mint]; return usd ? { usd, observedAtMs: NOW, sourceId: "recorded" } : null; } },
        liquiditySource: { sourceId: "list", async getPoolLiquidity(poolId) { return by === "raydium" ? { poolId, liquidityUsd: 500_000, observedAtMs: NOW } : null; } },
        fetchImpl: (async () => ({ ok: true, status: 200, json: async () => quote })) as unknown as typeof fetch,
      });
      const r = await withGoldClass(classOn, () => handler({ method: "POST", category: "trim", suggestionId: "x", inputMint: G, outputMint: USDC, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "277816", slippageBps: 50 } as never));
      return `${r.status} ${(r.body as SwapQuoteComparisonAssessment).selectedProviderId}`;
    };
    const quotes = [await chosen(false, away, "jupiter"), await chosen(false, unnamed, "jupiter"), await chosen(false, fair, "raydium"), await chosen(true, away, "jupiter"), await chosen(true, unnamed, "jupiter"), await chosen(true, fair, "raydium"), await chosen(true, fair, "jupiter")];
    if (quotes.join() !== "200 jupiter,200 jupiter,200 raydium,200 null,200 null,200 null,200 jupiter") return `quote route: ${quotes.join()}`;
    const rule = src("suggestions/swapQuote/goldSaleSwapRule.ts"), r = PAXG_SALE_AS_TODAY_RECORD;
    // Unscoped: the build itself. Gold is on since 2026-12-30, so in the product the gold rules DO hold for a PAXG sale (this pins the switch: it is among what a full switch-off turns back).
    return (withGoldClass(false, () => goldRulesHoldForSaleOf(G)) === false && goldRulesHoldForSaleOf(G) === true && !goldRulesHoldForSaleOf(OTHER) && withGoldClass(true, () => goldRulesHoldForSaleOf(G) && !goldRulesHoldForSaleOf(OTHER) && !goldRulesHoldForSaleOf(USDC))
      && r.ownerWords === "yes, let PAXG sell as today until gold is released" && r.decidedAt === "2026-12-29" && r.unchangedWhileTheClassIsOn === true && r.needsOwnerDecision.length === 0 && r.leftOutSaleDecided.ownerWords === "yes, let the Sell card offer PAXG while gold is off"
      && (!rule || rule.includes(r.ownerWords))) || "the rule or its record";
  });
  await add("GT-5: THE ACCOUNT PAXG LANDS IN is worked out with ITS token program (Token-2022), and every other token's with the classic one, as before", () => {
    const at = (mint: string, program: string) => PublicKey.findProgramAddressSync([new PublicKey(REAL_SWAP_TAKER).toBuffer(), new PublicKey(program).toBuffer(), new PublicKey(mint).toBuffer()], new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"))[0].toBase58();
    const classic = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
    return (associatedTokenAddress(REAL_SWAP_TAKER, APPROVED_GOLD_MINT) === at(APPROVED_GOLD_MINT, APPROVED_GOLD_TOKEN.tokenProgram) 
      && [USDC, OTHER, WSOL].every((m) => associatedTokenAddress(REAL_SWAP_TAKER, m) === at(m, classic))) || "a wrong token account";
  });

  // ---------------- The month's record ----------------
  await add("GT-6: SENT, THEN LANDED — sent: PAXG reads \"being confirmed\", cannot be bought again nor skipped, its $80 is set aside, and SOL waits; landed: done once at $80, and the wallet's lower USDC settles it", () => {
    const open = recOf(run(PLAN.record)), first = run(open);
    if (first.swapActionById?.[DCA_GOLD_ACTION_ID]?.status !== "ready" || first.dcaWalletPaxgRaw !== "0" || !first.contributionReviewById[DCA_GOLD_ACTION_ID] || first.swapActionById?.[DCA_SOL_ACTION_ID]?.status !== "ready") return "PAXG or SOL cannot be bought to begin with";
    const sent = sentOf(open), r = run(sent), p = row(r, "paxg"), s = row(r, "sol");
    if (sentOf(sent) !== sent || skipGoldPart(sent, NOW) !== sent || goldSwapAttemptUsd(sent) !== 80) return "sent twice, or skipped while on its way";
    if (p?.state !== "confirming" || p.note !== "" || p.action?.disabledReason !== "Your PAXG purchase was sent and is being confirmed." || p.skip || s?.action?.disabledReason !== "Your other purchase is still being confirmed." || r.swapActionById?.[DCA_GOLD_ACTION_ID] || r.swapActionById?.[DCA_SOL_ACTION_ID]) return JSON.stringify({ p, s });
    const landed = markGoldBoughtInApp(sent, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 5000, executedUsd: 80 });
    const waiting = run(landed, PLAN.positions, NOW + 6000), settled = run(landed, [sol(16470), usdc(13920), ...paxg(0.0222)], NOW + 6000);
    return (legOf(landed, "paxg")?.completedBy === "in_app_swap" && legOf(landed, "paxg")?.executedUsd === 80 && !landed.goldSwapAttempt && markGoldBoughtInApp(landed, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW }) === landed
      && waiting.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && settled.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" && row(settled, "paxg")?.state === "done" && !recOf(settled).pendingSwapSpend) || JSON.stringify({ landed, s: row(waiting, "sol"), t: row(settled, "sol") });
  });
  await add("GT-7: THE WALLET SAYS HOW IT ENDED, NEVER A GUESS — more PAXG and less USDC: it landed; no PAXG and the USDC still there after 3 minutes: it can be bought again, not before; THE USDC GONE BUT NO PAXG SHOWN (that part of a wallet read can be missing): never offered again for a day; PAXG that came from elsewhere at once does not count", () => {
    const sent = sentOf(recOf(run(PLAN.record)), "1000");
    const read = (usdcRaw: string, paxgRaw: string | undefined, afterMs: number) => detectLegCompletions(sent, { ...sent.baseline, walletUsdcRaw: usdcRaw }, NOW + afterMs, { readAtMs: NOW + afterMs, walletPaxgRaw: paxgRaw });
    const state = (r: ContributionPeriodRecord) => (legOf(r, "paxg")?.completedAtMs != null ? "done" : goldSwapAwaitingConfirmation(r) ? "waiting" : "open");
    const w = SOL_SWAP_CONFIRM_WINDOW_MS, down = "13920000000";
    const got = [read(down, "23200", 20_000), read(USDC_BEFORE, "1000", w - 1), read(USDC_BEFORE, "1000", w), read(down, "0", w * 5), read(down, "1000", GOLD_SWAP_UNCLEAR_MS - 1), read(down, "1000", GOLD_SWAP_UNCLEAR_MS), read(USDC_BEFORE, "23200", 20_000), read("20000000000", "23200", w), read(down, undefined, w * 5)].map(state);
    const landed = read(down, "23200", 20_000);
    return (got.join() === "done,waiting,open,waiting,waiting,open,waiting,done,waiting" && legOf(landed, "paxg")?.executedUsd === 80 && landed.baseline.walletUsdcRaw === down) || `${got.join()} ${landed.baseline.walletUsdcRaw}`;
  });
  await add("GT-8: SOL AND PAXG ARE NEVER MISTAKEN FOR EACH OTHER — while SOL's purchase is on its way PAXG waits (and at most 3 minutes after it landed); with both sent from two devices PAXG is settled first and SOL is then measured from what is left", () => {
    const open = recOf(run(PLAN.record)), solUsd = legOf(open, "sol")!.usd;
    const solSent = markSolSwapSent(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW, usd: solUsd }), r = run(solSent);
    if (r.swapActionById?.[DCA_GOLD_ACTION_ID] || row(r, "paxg")?.action?.disabledReason !== "Your other purchase is still being confirmed.") return JSON.stringify(row(r, "paxg"));
    const solLanded = markSolBoughtInApp(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW });
    if (!inAppPurchaseUnsettled(solLanded, "sol", NOW + 1000) || inAppPurchaseUnsettled(solLanded, "sol", NOW + SOL_SWAP_CONFIRM_WINDOW_MS) || inAppPurchaseUnsettled(solLanded, "paxg", NOW + 1000) || inAppPurchaseUnsettled(null, "sol", NOW)) return "who waits for whom";
    const both = sentOf(solSent), at = (usdLess: number, paxgRaw: string) => detectLegCompletions(both, { ...both.baseline, walletUsdcRaw: String(14_000_000_000 - Math.round(usdLess * 1e6)) }, NOW + 30_000, { readAtMs: NOW + 30_000, walletPaxgRaw: paxgRaw });
    const one = at(80, "22200"), two = at(80 + solUsd, "22200"), onlySol = at(solUsd, "0");
    return (legOf(one, "paxg")?.completedAtMs != null && legOf(one, "sol")?.completedAtMs == null && legOf(two, "paxg")?.completedAtMs != null && legOf(two, "sol")?.completedBy === "in_app_swap"
      && legOf(onlySol, "sol")?.completedAtMs == null && legOf(onlySol, "paxg")?.completedAtMs == null) || JSON.stringify({ one: one.legs, two: two.legs, onlySol: onlySol.legs });
  });
  await add("GT-9: TWO COPIES OF THE MONTH — a purchase just sent stays against a copy that has not heard of it, survives saving and reading back, and keeps the month from being split again; a purchase outranks a skip made elsewhere, on both sides", () => {
    const open = recOf(run(PLAN.record)), sent = sentOf(open), skipped = skipGoldPart(open, NOW), bought = markGoldBoughtInApp(sent, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 9000, executedUsd: 80 });
    const back = parseContributionPeriodRecord(JSON.parse(JSON.stringify(sent)));
    const merged = mergeContributionPeriodRecords(sent, open);
    const remote = reconcileWithRemote(sent, open, NOW + 60_000), a = mergeContributionPeriodRecords(bought, skipped), b = reconcileWithRemote(bought, skipped, NOW + 60_000).record;
    return (JSON.stringify(back?.goldSwapAttempt) === JSON.stringify(sent.goldSwapAttempt) && merged.goldSwapAttempt?.usd === 80 && remote.record?.goldSwapAttempt?.usd === 80 && remote.push === true
      && legOf(a, "paxg")?.completedBy === "in_app_swap" && legOf(b, "paxg")?.completedBy === "in_app_swap" && b?.pendingSwapSpend?.targetId === "paxg"
      && periodNeedsReopening(sent, { frequency: "monthly", contributionUsd: 2000, nowMs: NOW } as never) === false) || JSON.stringify({ back: back?.goldSwapAttempt, merged: merged.goldSwapAttempt, remote, a: legOf(a, "paxg"), b: legOf(b, "paxg") });
  });

  // ---------------- Found by the review of 2026-12-24 ----------------
  await add("GT-13: ONLY A DEVICE THAT SETTLED A PURCHASE MAY END IT — settled as not landed, it is over in the merge, against a stale copy and against the server's; a copy split again without a PAXG part does not erase it, and the month's amounts stay; a skip made elsewhere does not hide it; SOL bought elsewhere meanwhile stays bought; no clock can end it, neither time nor another device's fast one", () => {
    const open = recOf(run(PLAN.record)), sent = sentOf(open), late = NOW + SOL_SWAP_CONFIRM_WINDOW_MS * 5;
    const over = detectLegCompletions(sent, { ...sent.baseline, walletUsdcRaw: USDC_BEFORE }, late, { readAtMs: late, walletPaxgRaw: "0" });
    if (over.goldSwapAttempt || over.settledGoldAttemptAtMs !== NOW) return "not settled";
    const ended = [mergeContributionPeriodRecords(sent, over), mergeContributionPeriodRecords(over, sent), reconcileWithRemote(sent, over, NOW).record!, reconcileWithRemote(over, sent, late).record!];
    if (ended.some((r) => r.goldSwapAttempt || r.settledGoldAttemptAtMs !== NOW) || !reconcileWithRemote(over, sent, late).push) return "a settled purchase came back";
    if (markGoldSwapSent(ended[0], { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: late }).goldSwapAttempt?.sentAtMs !== late) return "cannot be bought again";
    const noGold: ContributionPeriodRecord = { ...open, legs: open.legs.filter((l) => l.targetId !== "paxg").map((l) => ({ ...l, usd: l.usd + 40 })), goldPlan: { sharePct: 8, beforeUsd: 0, ownUsd: 0 } };
    const kept = [mergeContributionPeriodRecords(sent, noGold), reconcileWithRemote(sent, noGold, NOW + 5000).record!];
    if (kept.some((r) => r.goldSwapAttempt?.usd !== 80 || JSON.stringify(r.legs) !== JSON.stringify(sent.legs) || r.contributionUsd !== sent.contributionUsd || JSON.stringify(r.goldPlan) !== JSON.stringify(sent.goldPlan))) return `split again: ${JSON.stringify(kept)}`;
    const skipped = skipGoldPart(open, NOW), over2 = [mergeContributionPeriodRecords(skipped, sent), reconcileWithRemote(sent, skipped, NOW + 5000).record!, mergeContributionPeriodRecords(sent, skipped)];
    if (over2.some((r) => !goldSwapAwaitingConfirmation(r) || legOf(markGoldBoughtInApp(r, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 9000 }), "paxg")?.executedUsd !== 80)) return `skipped: ${JSON.stringify(over2)}`;
    const solElsewhere = markSolBoughtInApp(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 4000 }), both = mergeContributionPeriodRecords(sent, solElsewhere);
    if (legOf(both, "sol")?.completedBy !== "in_app_swap" || !goldSwapAwaitingConfirmation(both) || !both.pendingSwapSpend) return `SOL elsewhere: ${JSON.stringify(both)}`;
    // Another device's clock ran 10 minutes fast when it settled its own purchase: a later one here is still later.
    const fast = markGoldSwapSent({ ...open, settledGoldAttemptAtMs: NOW + 600_000 }, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: NOW + 235_000 });
    if (!mergeContributionPeriodRecords(fast, { ...open, settledGoldAttemptAtMs: NOW + 600_000 }).goldSwapAttempt) return "a fast clock ended it";
    // Back after 25 hours: the server never heard of it, the wallet shows it landed.
    const back = reconcileWithRemote(sent, open, NOW + 60_000).record!, day = NOW + 25 * 3_600_000;
    return legOf(recOf(run(back, [sol(16470), usdc(13920), ...paxg(0.0222)], day)), "paxg")?.completedBy === "in_app_swap" || "a day later";
  });
  await add("GT-14: THE NEXT MONTH WAITS FOR A PURCHASE ON ITS WAY — on January 1 December stays open until the wallet has answered: landed, it is December's and nothing is carried on; not landed, its savings are; never two plans for the same dollars", () => {
    const sentMs = Date.parse("2026-12-31T23:59:30Z"), jan = Date.parse("2027-01-01T00:00:10Z"), later = Date.parse("2027-01-01T00:10:00Z");
    const dec = recOf(run(PLAN.record)), sent = markGoldSwapSent(dec, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: sentMs, usd: 80 });
    const atOnce = run(sent, PLAN.positions, jan);
    if (recOf(atOnce).periodId !== dec.periodId || atOnce.swapActionById?.[DCA_GOLD_ACTION_ID] || row(atOnce, "paxg")?.state !== "confirming") return `Jan 1: ${JSON.stringify(recOf(atOnce))}`;
    const landed = recOf(run(sent, [sol(16470), usdc(13920), ...paxg(0.0222)], later));
    if (landed.periodId !== dec.periodId || legOf(landed, "paxg")?.completedBy !== "in_app_swap") return "landed on the wrong month";
    const next = recOf(run(landed, [sol(16470), usdc(13920), ...paxg(0.0222)], later + 1000));
    if (next.periodId === dec.periodId || (next.goldPlan?.beforeUsd ?? 0) !== 0) return `January after landing: ${JSON.stringify(next.goldPlan)}`;
    const not = recOf(run(sent, PLAN.positions, later)), after = recOf(run(not, PLAN.positions, later + 1000));
    return (not.periodId === dec.periodId && !not.goldSwapAttempt && after.periodId !== dec.periodId && !after.goldSwapAttempt
      && goldAddedUpBefore(sent, after.periodId) === 0) || JSON.stringify({ not, after });
  });
  await add("GT-38: RWA SWITCHED OFF WHILE A PAXG PURCHASE IS ON ITS WAY — no sale is suggested until the wallet has shown how the purchase ended: both are settled from the same balances, and the sale would hide it (review 2026-12-25)", () => {
    const movable = (n: number) => paxg(n).map((p) => ({ ...p, withdrawalState: "fully_withdrawable" as const }));
    const held = [sol(16470), usdc(14000), ...movable(0.1)], goal = { ...PLAN.goal, rwa_opt_in: false };
    const sent = sentOf(recOf(run(PLAN.record, held)), "100000");
    const request = (positions: typeof PLAN.positions, record: ContributionPeriodRecord | null) => runRwaPlanRail({ ...PLAN, goal, positions }, record, undefined, undefined, true).goldSaleRequest?.fullRaw; // the sale's switch on, by the runner's own argument
    const pending = request(held, sent), landed = request([sol(16470), usdc(13920), ...movable(0.1222)], sent), never = request(held, null);
    return (pending === undefined && landed === "122200" && never === "100000") || JSON.stringify({ pending, landed, never });
  });
  await add("GT-15: HELD WITHOUT A PRICE IS STILL HELD, AND AN INCOMPLETE READ SAYS NOTHING — both can never offer a landed purchase again: unpriced PAXG with USDC added meanwhile is \"landed\"; on an incomplete read the purchase keeps being confirmed, and none can be started", () => {
    const sent = sentOf(recOf(run(PLAN.record))), late = NOW + 240_000;
    const unpriced = paxg(0.0222).map((p) => ({ ...p, priceUsd: null, valueUsd: null })) as typeof PLAN.positions;
    const r = run(sent, [sol(16470), usdc(14100), ...unpriced], late);
    if (legOf(recOf(r), "paxg")?.completedBy !== "in_app_swap") return `unpriced: ${JSON.stringify(recOf(r))}`;
    const day = run(sent, [sol(16470), usdc(13920), ...unpriced], NOW + GOLD_SWAP_UNCLEAR_MS + 1000);
    if (legOf(recOf(day), "paxg")?.completedBy !== "in_app_swap") return "unpriced, a day later";
    const partial = runRwaPlanRail({ ...PLAN, walletReadPartial: true }, sent, late), idle = runRwaPlanRail({ ...PLAN, walletReadPartial: true }, PLAN.record, NOW);
    return (goldSwapAwaitingConfirmation(recOf(partial)) && !partial.swapActionById?.[DCA_GOLD_ACTION_ID] && !idle.swapActionById?.[DCA_GOLD_ACTION_ID] && idle.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready") || "an incomplete read was trusted";
  });
  await add("GT-16: THE SAME DOLLARS ARE COUNTED ONCE — PAXG's USDC is set aside until the read shows it gone, and not taken off a second time after; what PAXG spent never reads as SOL's purchase, sent from the same read", () => {
    const sent = sentOf(recOf(run(PLAN.record)));
    if (goldSwapAttemptUsd(sent, USDC_BEFORE) !== 80 || goldSwapAttemptUsd(sent, "13920000000") !== 0 || goldSwapAttemptUsd(sent, "13980000000") !== 80 || goldSwapAttemptUsd(sent) !== 80) return "set aside";
    const open = recOf(run(PLAN.record)), small = { ...open, legs: open.legs.map((l) => (l.targetId === "sol" ? { ...l, usd: 60 } : l)) };
    const both = markSolSwapSent(markGoldBoughtInApp(sentOf(small), { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW, executedUsd: 80 }), { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 181_000, usd: 60 });
    const at = (raw: string) => detectLegCompletions(both, { ...both.baseline, walletUsdcRaw: raw }, NOW + 200_000, { readAtMs: NOW + 200_000, walletPaxgRaw: "22200" });
    // A wallet with exactly $1,000 above its Safety Buffer: once PAXG's $80 is gone, the $920 left is all SOL's.
    const tight = markGoldSwapSent(open, { walletUsdcRawBefore: "4000000000", walletPaxgRawBefore: "0", nowMs: NOW, usd: 80 }), t = run(tight, [sol(2000), usdc(3920)], NOW + 60_000);
    if (!goldSwapAwaitingConfirmation(recOf(t)) || t.cards.some((c) => /get_usdc/.test(c.id)) || JSON.stringify(t.swapActionById ?? {}).includes('"inputAmountRaw":"840000000"')) return `tight: ${t.cards.map((c) => c.id).join()}`;
    const one = at("13920000000"), two = at("13860000000");
    return (legOf(one, "sol")?.completedAtMs == null && one.solSwapAttempt != null && one.baseline.walletUsdcRaw === "13920000000" && legOf(two, "sol")?.completedBy === "in_app_swap" && two.baseline.walletUsdcRaw === "13860000000") || JSON.stringify({ one, two });
  });
  await add("GT-16b: SEVERAL SOL PURCHASES BESIDE A PAXG ONE (merge with main, 2026-12-29) — what PAXG spent is taken off EVERY SOL purchase still standing, an earlier one included, when the PAXG purchase is settled by the wallet and when it was confirmed in the app", () => {
    const open = recOf(run(PLAN.record)), small = { ...open, legs: open.legs.map((l) => (l.targetId === "sol" ? { ...l, usd: 60 } : l)) };
    const twice = (r: ContributionPeriodRecord, at: number) => markSolSwapSent(markSolSwapSent(r, { walletUsdcRawBefore: USDC_BEFORE, nowMs: at, usd: 60 }), { walletUsdcRawBefore: USDC_BEFORE, nowMs: at + 1_000, usd: 60, beside: true });
    const befores = (r: ContributionPeriodRecord) => [r.solSwapAttempt, ...(r.otherSolSwapAttempts ?? [])].map((a) => a?.walletUsdcRawBefore ?? "none").join();
    const read = (r: ContributionPeriodRecord, raw: string, at: number) => detectLegCompletions(r, { ...r.baseline, walletUsdcRaw: raw }, at, { readAtMs: at, walletPaxgRaw: "22200" });
    // Settled by the wallet (resolveGoldSwapAttempt): two SOL purchases were sent before, from another device.
    const sent = sentOf(twice(small, NOW - 2_000)), settled = read(sent, "13920000000", NOW + 30_000), again = read(settled, "13920000000", NOW + 40_000);
    if (legOf(settled, "paxg")?.completedBy !== "in_app_swap" || legOf(settled, "sol")?.completedAtMs != null || befores(settled) !== "13920000000,13920000000" || legOf(again, "sol")?.completedAtMs != null) return `settled by the wallet: ${befores(settled)} ${JSON.stringify(settled.legs)}`;
    // Confirmed in the app (settlePendingSwapSpend), two SOL purchases sent from the same read.
    const bought = twice(markGoldBoughtInApp(sentOf(small), { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW, executedUsd: 80 }), NOW + 181_000), seen = read(bought, "13920000000", NOW + 200_000);
    if (seen.pendingSwapSpend || legOf(seen, "sol")?.completedAtMs != null || befores(seen) !== "13920000000,13920000000") return `confirmed in the app: ${befores(seen)} ${JSON.stringify(seen.legs)}`;
    // And the SOL purchase itself is still seen: $60 more gone.
    return legOf(read(seen, "13860000000", NOW + 210_000), "sol")?.completedBy === "in_app_swap" || "SOL landed and was not seen";
  });
  await add("GT-13b: A PAXG PURCHASE ONE COPY KNOWS OF, AND SOL PURCHASES IN BOTH (merge with main, 2026-12-29) — the result holds the SOL purchases of both copies, the newest first and each once, and what failed according to either; on the same split and on another", () => {
    const open = recOf(run(PLAN.record)), sol = (r: ContributionPeriodRecord, ...at: number[]) => at.reduce((x, ms) => markSolSwapSent(x, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + ms, beside: true }), r);
    const names = (r: ContributionPeriodRecord) => [r.solSwapAttempt, ...(r.otherSolSwapAttempts ?? [])].map((a) => (a ? a.sentAtMs - NOW : "none")).join();
    const holder = sentOf(sol(open, 5_000, 10_000)), other = sol(open, 1_000, 20_000, 10_000);
    const same = alignGoldPurchases(holder, other).incoming;
    if (names(same) !== "20000,10000,5000,1000" || !goldSwapAwaitingConfirmation(same)) return `the same split: ${names(same)}`;
    const noGold: ContributionPeriodRecord = { ...open, legs: open.legs.filter((l) => l.targetId !== "paxg").map((l) => ({ ...l, usd: l.usd + 40 })), goldPlan: { sharePct: 8, beforeUsd: 0, ownUsd: 0 } };
    const split = alignGoldPurchases(holder, sol(noGold, 1_000)).incoming;
    if (names(split) !== "10000,5000,1000" || JSON.stringify(split.legs) !== JSON.stringify(holder.legs)) return `another split: ${names(split)}`;
    // One that failed according to either copy is over, and both marks are kept.
    const failed = alignGoldPurchases(markSolSwapFailed(holder, NOW + 5_000), markSolSwapFailed(sol(noGold, 1_000, 2_000), NOW + 1_000)).incoming;
    return (names(failed) === "10000,2000" && failed.failedSolAttemptsAtMs?.map((ms) => ms - NOW).join() === "1000,5000") || `failed: ${names(failed)} ${failed.failedSolAttemptsAtMs?.map((ms) => ms - NOW).join()}`;
  });
  await add("GT-17: BOUGHT ON ANOTHER DEVICE — before the PAXG purchase opens, the server is asked again: bought or sent there, or no answer, and it does not open; this device then shows it as done", async () => {
    const scope = "GT17wallet", open = recOf(run(PLAN.record)), store = new Map<string, string>();
    let server: ContributionPeriodRecord = open, down = false, saves = 0;
    resetContributionPeriodRecords({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) });
    setContributionPeriodRemote({ load: async () => { if (down) throw new Error("offline"); return { record: server, savedAtMs: NOW }; }, save: async (_s, r) => { saves += 1; server = mergeContributionPeriodRecords(server, r); return { record: server, savedAtMs: NOW }; } });
    try {
      getContributionPeriodRecord(scope);
      for (let i = 0; i < 20 && !contributionPeriodReady(scope); i += 1) await new Promise((r) => setTimeout(r, 1));
      const first = await goldPartStillOpen(scope, open.periodId), other = await goldPartStillOpen(scope, "monthly:2026-11-01");
      down = true; const offline = await goldPartStillOpen(scope, open.periodId); down = false;
      const t = Date.now(); server = markGoldSwapSent(open, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: t, usd: 80 });
      const sentThere = await goldPartStillOpen(scope, open.periodId);
      server = markGoldBoughtInApp(server, { walletUsdcRawBefore: USDC_BEFORE, nowMs: t + 1, executedUsd: 80 });
      const boughtThere = await goldPartStillOpen(scope, open.periodId), mine = getContributionPeriodRecord(scope);
      const got = [first, other, offline, sentThere, boughtThere, await goldPartStillOpen(null, open.periodId)].join();
      return (got === "open,changed,unchecked,changed,changed,unchecked" && legOf(mine, "paxg")?.completedBy === "in_app_swap" && saves === 0) || JSON.stringify({ got, saves });
    } finally { setContributionPeriodRemote(null); resetContributionPeriodRecords(null); }
  });
  await add("GT-18: BY ITS TOKENS, NOT BY ITS NAME — with every switch on, a PAXG sale called \"trim\", or nothing, meets the same route, provider and total-cost checks (0.50%, not the suggested sale's 1%)", async () => {
    const dear = quoteOf(APPROVED_GOLD_MINT, USDC, "277816", "900000000"), away = quoteOf(APPROVED_GOLD_MINT, USDC, "277816", "999000000", { mid: OTHER }), fair = quoteOf(APPROVED_GOLD_MINT, USDC, "277816", "999000000");
    const got: string[] = [];
    for (const category of ["trim", undefined]) got.push(said(await txServer({ quote: dear }).sell({ category })), said(await txServer({ quote: SELL }).sell({ category })), said(await txServer({ quote: away }).sell({ category })), said(await txServer({ quote: fair }).sell({ category, providerId: "raydium" })), said(await txServer({ quote: fair }).sell({ category })));
    // The quote route too: a route the transaction server would refuse is never selected.
    const chosen = async (quote: unknown) => {
      const handler = createSwapQuoteHandler({
        now: () => NOW, env: () => undefined, providers: { jupiter: jupiterQuoteClient, raydium: { providerId: "raydium", async quoteExactIn() { return { kind: "no_route", latencyMs: 1 }; } } },
        priceSource: { sourceId: "recorded", async getUsdPrice(mint) { const usd = PRICES[mint]; return usd ? { usd, observedAtMs: NOW, sourceId: "recorded" } : null; } }, liquiditySource: { sourceId: "none", async getPoolLiquidity() { return null; } },
        fetchImpl: (async () => ({ ok: true, status: 200, json: async () => quote })) as unknown as typeof fetch,
      });
      const r = await withGoldClass(true, () => handler({ method: "POST", category: "rebalance", suggestionId: "x", inputMint: APPROVED_GOLD_MINT, outputMint: USDC, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "277816", slippageBps: 50 } as never));
      return `${r.status} ${(r.body as SwapQuoteComparisonAssessment).selectedProviderId}`;
    };
    if ((await chosen(fair)) !== "200 jupiter" || (await chosen(away)) !== "200 null") return `quote route: ${await chosen(fair)} / ${await chosen(away)}`;
    const want = "422 price_impact_high,422 price_impact_high,422 no_route,503 unavailable,200 plan";
    return got.join() === `${want},${want}` || got.join();
  });
  await add("GT-19: \"WOULD COST MORE THAN 1%\" IS SAID ONLY WHEN A COST WAS THE REASON — no route that large, a pool too small, or no answer, and the card only says \"closer to your target\"", () => {
    const req = { key: "k", fullRaw: "1000000", minRaw: "10000" }, ok = { kind: "within" as const, costPct: 0.5, costUsd: 1, receiveUsdc: "50" };
    const end = (answers: GoldSaleQuoteAnswer[]) => { const s = stepGoldSale(req, answers); return "done" in s && s.done.outcome === "ready" ? String(s.done.limitedByCost === true) : "done" in s ? s.done.outcome : "ask"; };
    const no = { kind: "over" as const, noRoute: true as const }, dear = { kind: "over" as const }, none = { kind: "unanswered" as const };
    const got = [end([no, ok, none]), end([dear, ok, none]), end([no, ok, dear, none]), end([dear, ok, no, none]), end([dear, ok, ok, none]), end([no, no]), end([dear, dear])];
    const read = (reasons: string[]) => { const a = readGoldSaleQuote({ ok: true, assessment: { status: "no_valid_route", selectedProviderId: null, candidates: [{ providerId: "jupiter", exclusionReasons: reasons }] } } as never, "1"); return a.kind === "over" ? String(a.noRoute === true) : a.kind; };
    const why = [read(["liquidity_low"]), read(["liquidity_low", "estimated_cost_high"]), read(["price_impact_high"]), read(["no_route"]), read(["quote_stale"])].join();
    return (got.join() === "false,true,true,false,true,unavailable,none_within_limit" && why === "true,false,false,true,unanswered") || `${got.join()} | ${why}`;
  });

  await add("GT-20: SPLIT AGAIN WHILE THE REVIEW IS OPEN — PAXG has no price on one read, the untouched month becomes SOL only, and the user approves: the purchase is recorded on the split its review was opened from, sent or landed, and never offered again; a month with its PAXG part is left as it is", () => {
    const open = recOf(run(PLAN.record)), noGold: ContributionPeriodRecord = { ...open, legs: open.legs.filter((l) => l.targetId !== "paxg").map((l) => (l.targetId === "sol" ? { ...l, usd: l.usd + 80 } : l)), goldPlan: { ...open.goldPlan!, ownUsd: 0 } };
    const args = { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: NOW, usd: 80 };
    if (markGoldSwapSent(noGold, args) !== noGold) return "the case itself is gone";
    const back = withGoldPartPutBack(noGold, open), sent = markGoldSwapSent(back, args), landed = markGoldBoughtInApp(back, { ...args, executedUsd: 80 });
    const kept = mergeContributionPeriodRecords(noGold, sent), total = kept.legs.reduce((t, l) => t + l.usd, 0);
    if (!goldSwapAwaitingConfirmation(kept) || Math.round(total) !== Math.round(open.contributionUsd) || legOf(mergeContributionPeriodRecords(noGold, landed), "paxg")?.executedUsd !== 80) return JSON.stringify(kept);
    if (run(kept).swapActionById?.[DCA_GOLD_ACTION_ID]) return "offered again";
    return (withGoldPartPutBack(open, open) === open && withGoldPartPutBack(sent, open) === sent && withGoldPartPutBack(noGold, null) === noGold && withGoldPartPutBack({ ...noGold, periodId: "monthly:2027-01-01" }, open).legs.length === noGold.legs.length) || "put back where it must not be";
  });
  await add("GT-21: AN OCCASIONAL PLAN — Skip Remaining does nothing while PAXG is on its way, and works again after; a finished copy from another device never leaves a watermark on the reopened one, which the server could not read back", () => {
    const sc = { ...PLAN, goal: { ...PLAN.goal, contribution_frequency: "Occasionally" as never, monthly_saving_goal: 2000 as never } };
    const open = recOf(runRwaPlanRail(sc, null, NOW));
    if (open.frequency !== "occasional" || !legOf(open, "paxg")) return `not occasional: ${JSON.stringify(open)}`;
    const solDone = markSolBoughtInApp(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 1 }), sent = markGoldSwapSent(solDone, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: NOW + 2 });
    const cancel = { kind: "cancel" as const, atMs: NOW + 4 }, during = recOf(runRwaPlanRail(sc, sent, NOW + 5, cancel)), free = recOf(runRwaPlanRail(sc, solDone, NOW + 5, cancel));
    if (!goldSwapAwaitingConfirmation(during) || during.periodId !== open.periodId || free.periodId === open.periodId) return `skip remaining: ${JSON.stringify({ during, free })}`;
    const done = skipGoldPart({ ...solDone, legs: solDone.legs.map((l) => (l.targetId === "usdc" ? { ...l, completedAtMs: NOW, completedBy: "usdc_held" as const, executedUsd: l.usd } : l)) }, NOW + 3);
    const finished = { ...done, occasional: { ...done.occasional!, watermarkUsdcRaw: "12000000000" } };
    const both = [mergeContributionPeriodRecords(sent, finished), mergeContributionPeriodRecords(finished, sent), reconcileWithRemote(sent, finished, NOW + 60_000).record!];
    return both.every((r) => goldSwapAwaitingConfirmation(r) && r.occasional?.watermarkUsdcRaw == null) || JSON.stringify(both.map((r) => r.occasional));
  });
  /** One device's store in front of a server that merges as ours does. */
  const device = async (record: ContributionPeriodRecord, run_: (d: { scope: string; server: { record: ContributionPeriodRecord; down: boolean; failSaves: boolean; gate: Promise<void> | null; saves: number } }) => Promise<boolean | string>) => {
    const scope = "GTdevice", store = new Map<string, string>(), server = { record, down: false, failSaves: false, gate: null as Promise<void> | null, saves: 0 };
    resetContributionPeriodRecords({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) });
    setContributionPeriodRemote({
      load: async () => { if (server.down) throw new Error("offline"); const at = server.record; if (server.gate) await server.gate; return { record: at, savedAtMs: NOW }; },
      save: async (_s, r, o) => { if (server.failSaves) throw new Error("offline"); server.saves += 1; const was = o.reopen ? { ...server.record, legs: server.record.legs.map((l) => (l.targetId === o.reopen ? { ...l, completedAtMs: null, completedBy: null, executedUsd: null } : l)) } : server.record; server.record = mergeContributionPeriodRecords(was, r); return { record: server.record, savedAtMs: NOW }; },
    });
    try {
      getContributionPeriodRecord(scope);
      for (let i = 0; i < 20 && !contributionPeriodReady(scope); i += 1) await new Promise((r) => setTimeout(r, 1));
      return await run_({ scope, server });
    } finally { setContributionPeriodRemote(null); resetContributionPeriodRecords(null); }
  };
  await add("GT-22: THE PLAN'S FREQUENCY WAS CHANGED ON ANOTHER DEVICE — a page still open on the old plan neither replaces the new plan's record on the server, nor takes it, nor opens the PAXG purchase; in both directions", async () => {
    const monthly = markGoldBoughtInApp(recOf(run(PLAN.record)), { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW }), weekly: ContributionPeriodRecord = { ...recOf(run(PLAN.record)), periodId: "weekly:2026-12-21", frequency: "weekly", dueAtMs: Date.parse("2026-12-21T00:00:00Z"), nextDueAtMs: Date.parse("2026-12-28T00:00:00Z") };
    for (const [here, there] of [[weekly, monthly], [{ ...monthly, legs: weekly.legs }, weekly]] as const) {
      const r = await device(here, async ({ scope, server }) => {
        server.record = there;
        const answer = await goldPartStillOpen(scope, here.periodId);
        return (answer === "unchecked" && server.record === there && server.saves === 0 && getContributionPeriodRecord(scope)?.periodId === here.periodId) || JSON.stringify({ answer, saves: server.saves });
      });
      if (r !== true) return r;
    }
    return true;
  });
  await add("GT-23: AN UNDO IS NOT BROUGHT BACK BY READING THE SERVER AGAIN — a BTC buy taken back while the save fails, or while an older answer is on its way, stays taken back here and on the server", async () => {
    const base = recOf(run(PLAN.record)), withBtc: ContributionPeriodRecord = { ...base, legs: base.legs.flatMap((l) => (l.targetId === "sol" ? [{ ...l, usd: l.usd - 200 }, { targetId: "btc" as const, usd: 200, completedAtMs: NOW, completedBy: "manual_entry" as const, executedUsd: 200, addedAmount: "0.002" }] : [l])), baseline: { ...base.baseline, manualBtc: "0.002" } };
    const failing = await device(withBtc, async ({ scope, server }) => {
      server.failSaves = true; recordManualBuyCancelled(scope, "btc", null); await new Promise((r) => setTimeout(r, 2));
      const answer = await goldPartStillOpen(scope, base.periodId), mine = getContributionPeriodRecord(scope);
      return (answer === "open" && legOf(mine, "btc")?.completedAtMs == null && mine?.baseline.manualBtc == null) || `the save fails: ${JSON.stringify({ answer, mine })}`;
    });
    if (failing !== true) return failing;
    return device(withBtc, async ({ scope, server }) => {
      let open = () => {}; server.gate = new Promise<void>((r) => { open = r; });
      const asked = goldPartStillOpen(scope, base.periodId);
      recordManualBuyCancelled(scope, "btc", null); await new Promise((r) => setTimeout(r, 2));
      server.gate = null; open();
      const answer = await asked, mine = getContributionPeriodRecord(scope);
      return (answer === "open" && legOf(mine, "btc")?.completedAtMs == null && legOf(server.record, "btc")?.completedAtMs == null) || `an older answer: ${JSON.stringify({ answer, mine, server: server.record })}`;
    });
  });
  await add("GT-24: SENT ON ONE DEVICE, SPLIT AGAIN ON THE SAME ONE — through the store: recordGoldSwapSent and recordGoldBoughtInApp keep a purchase whose part the record has lost meanwhile; and with a SOL purchase on its way from another device, PAXG does not open", async () => {
    const open = recOf(run(PLAN.record)), noGold: ContributionPeriodRecord = { ...open, legs: open.legs.filter((l) => l.targetId !== "paxg").map((l) => (l.targetId === "sol" ? { ...l, usd: l.usd + 80 } : l)) };
    const waits = await device(open, async ({ scope, server }) => {
      server.record = markSolSwapSent(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: Date.now() });
      return (await goldPartStillOpen(scope, open.periodId)) === "changed" || "opened beside a SOL purchase";
    });
    if (waits !== true) return waits;
    return device(noGold, async ({ scope, server }) => {
      recordGoldSwapSent(scope, open, { walletUsdcRaw: USDC_BEFORE, walletPaxgRaw: "0" }, 80, NOW); await new Promise((r) => setTimeout(r, 2));
      const sent = goldSwapAwaitingConfirmation(getContributionPeriodRecord(scope)) && goldSwapAwaitingConfirmation(server.record);
      recordGoldBoughtInApp(scope, open, USDC_BEFORE, 80, NOW + 9000); await new Promise((r) => setTimeout(r, 2));
      return (sent && legOf(server.record, "paxg")?.executedUsd === 80) || JSON.stringify(server.record);
    });
  });

  // ---------------- Found by the third check of 2026-12-24 ----------------
  await add("GT-25: SKIPPED ELSEWHERE WHILE THE WALLET WAS OPEN — the purchase is recorded all the same, sent or landed; and one already settled on its own month is not booked on the next one too", async () => {
    const open = recOf(run(PLAN.record)), skipped = skipGoldPart(open, NOW), next: ContributionPeriodRecord = { ...open, periodId: "monthly:2027-01-01", dueAtMs: open.nextDueAtMs, nextDueAtMs: Date.parse("2027-02-01T00:00:00Z") };
    const sent = await device(skipped, async ({ scope, server }) => {
      recordGoldSwapSent(scope, open, { walletUsdcRaw: USDC_BEFORE, walletPaxgRaw: "0" }, 80, NOW); await new Promise((r) => setTimeout(r, 2));
      return goldSwapAwaitingConfirmation(getContributionPeriodRecord(scope)) && goldSwapAwaitingConfirmation(server.record);
    });
    const landed = await device(skipped, async ({ scope, server }) => {
      recordGoldBoughtInApp(scope, open, USDC_BEFORE, 80, NOW); await new Promise((r) => setTimeout(r, 2));
      return legOf(server.record, "paxg")?.executedUsd === 80;
    });
    const once = await device(next, async ({ scope, server }) => {
      recordGoldBoughtInApp(scope, open, USDC_BEFORE, 80, NOW); await new Promise((r) => setTimeout(r, 2));
      return legOf(getContributionPeriodRecord(scope), "paxg")?.completedAtMs == null && server.saves === 0;
    });
    return (sent === true && landed === true && once === true) || JSON.stringify({ sent, landed, once });
  });
  await add("GT-26: A PAGE OPENED BEFORE RWA WAS SWITCHED ON takes nothing away — its goal still says off, and the PAXG part another device opened stays, acted on or not; a page that learned \"off\" later closes it as before", () => {
    const at = (goalKnownAtMs: number, on: boolean, record: ContributionPeriodRecord | null) => recOf(runRwaPlanRail({ ...PLAN, goal: { ...PLAN.goal, rwa_opt_in: on }, goalKnownAtMs }, record, NOW));
    const made = at(NOW - 1000, true, PLAN.record);
    if (made.goldPlan?.goalAtMs !== NOW - 1000 || !legOf(made, "paxg")) return `made: ${JSON.stringify(made)}`;
    const acted = markSolBoughtInApp(made, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW - 500 });
    const old = [made, acted].map((r) => at(NOW - 5000, false, r)), later = [made, acted].map((r) => at(NOW - 100, false, r));
    if (old.some((r) => legOf(r, "paxg")?.completedAtMs !== null || !r.goldPlan)) return `an old goal: ${JSON.stringify(old)}`;
    return (legOf(later[0], "paxg") == null && legOf(later[1], "paxg")?.completedBy === "skipped" && parseContributionPeriodRecord(JSON.parse(JSON.stringify(made)))?.goldPlan?.goalAtMs === NOW - 1000) || `a newer "off": ${JSON.stringify(later)}`;
  });
  await add("GT-27: TWO TABS THAT SEE DIFFERENT THINGS STOP — one has no PAXG price and splits the untouched month without PAXG, the other with it: each writes its split once per wallet read, and then both are quiet", () => {
    const scope = "GT27wallet", withGold = recOf(run(PLAN.record)), without: ContributionPeriodRecord = { ...withGold, legs: withGold.legs.filter((l) => l.targetId !== "paxg").map((l) => (l.targetId === "sol" ? { ...l, usd: l.usd + 80 } : l)), goldPlan: { ...withGold.goldPlan!, ownUsd: 0 } };
    const same = (a: ContributionPeriodRecord | null, b: ContributionPeriodRecord) => JSON.stringify(a?.legs) === JSON.stringify(b.legs);
    resetContributionPeriodRecords(null);
    try {
      saveDerivedContributionPeriodRecord(scope, without, "read 1"); saveDerivedContributionPeriodRecord(scope, withGold, "read 1");
      if (!same(getContributionPeriodRecord(scope), withGold)) return "the first write did not go through";
      replaceContributionPeriodRecord(scope, without); // the other tab
      saveDerivedContributionPeriodRecord(scope, withGold, "read 1");
      const quiet = same(getContributionPeriodRecord(scope), without);
      saveDerivedContributionPeriodRecord(scope, withGold, "read 2");
      const again = same(getContributionPeriodRecord(scope), withGold);
      const plain = { ...without, goldPlan: undefined }, other = { ...plain, legs: plain.legs.map((l) => ({ ...l, usd: l.usd + 1 })) };
      for (const r of [plain, other, plain]) { replaceContributionPeriodRecord(scope, r === plain ? other : plain); saveDerivedContributionPeriodRecord(scope, r, "read 2"); if (!same(getContributionPeriodRecord(scope), r)) return "a record without a gold plan was held back"; }
      return (quiet && again) || JSON.stringify({ quiet, again });
    } finally { resetContributionPeriodRecords(null); }
  });
  await add("GT-28: THE NEXT PLAN IS NOT OPENED FROM A READ THAT DOES NOT SHOW THE LAST PURCHASE — an occasional one and a new month both wait until the wallet shows it, or three minutes at most", () => {
    const sc = { ...PLAN, goal: { ...PLAN.goal, contribution_frequency: "Occasionally" as never, monthly_saving_goal: 2000 as never } }, seen = [sol(16470), usdc(13920), ...paxg(0.0222)];
    const open = recOf(runRwaPlanRail(sc, null, NOW)), done = (r: ContributionPeriodRecord) => markGoldBoughtInApp({ ...r, legs: r.legs.map((l) => (l.targetId === "paxg" ? l : { ...l, completedAtMs: NOW, completedBy: "in_app_swap" as const, executedUsd: l.usd })) }, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 1000, executedUsd: 80 });
    const ask = { kind: "open" as const, atMs: NOW + 2000 }, id = (positions: typeof PLAN.positions, ms: number) => recOf(runRwaPlanRail({ ...sc, positions }, done(open), ms, ask)).periodId;
    if (id(PLAN.positions, NOW + 3000) !== open.periodId || id(seen, NOW + 3000) === open.periodId || id(PLAN.positions, NOW + 1000 + SOL_SWAP_CONFIRM_WINDOW_MS) === open.periodId) return "occasional";
    const jan = Date.parse("2027-01-01T00:00:10Z"), dec = markGoldBoughtInApp(recOf(run(PLAN.record)), { walletUsdcRawBefore: USDC_BEFORE, nowMs: jan - 15_000, executedUsd: 80 });
    return (recOf(run(dec, PLAN.positions, jan)).periodId === dec.periodId && recOf(run(dec, seen, jan)).periodId !== dec.periodId && recOf(run(dec, PLAN.positions, jan + SOL_SWAP_CONFIRM_WINDOW_MS)).periodId !== dec.periodId) || "a new month";
  });
  await add("GT-29: THE FREQUENCY WAS CHANGED HERE and the server has not heard of it — reading it again does not bring the old plan back over a SOL purchase; the new plan is sent again", async () => {
    const monthly = recOf(run(PLAN.record)), weekly: ContributionPeriodRecord = { ...monthly, periodId: "weekly:2026-12-21", frequency: "weekly", dueAtMs: Date.parse("2026-12-21T00:00:00Z"), nextDueAtMs: Date.parse("2026-12-28T00:00:00Z") };
    return device(weekly, async ({ scope, server }) => {
      server.failSaves = true; saveContributionPeriodRecord(scope, markSolBoughtInApp(monthly, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW })); await new Promise((r) => setTimeout(r, 2));
      server.failSaves = false; const answer = await goldPartStillOpen(scope, monthly.periodId); await new Promise((r) => setTimeout(r, 4));
      const mine = getContributionPeriodRecord(scope);
      return (answer === "unchecked" && mine?.periodId === monthly.periodId && legOf(mine, "sol")?.completedBy === "in_app_swap" && server.record.periodId === monthly.periodId) || JSON.stringify({ answer, mine: mine?.periodId, server: server.record.periodId });
    });
  });

  await add("GT-30: AN OLD PAGE THAT OPENS THE NEXT MONTH keeps what had added up — its goal still says RWA off, so January has no PAXG part from it, but the $40 stays for the page that knows better; a page that learned \"off\" later drops it", () => {
    const made = recOf(runRwaPlanRail({ ...PLAN, goalKnownAtMs: NOW - 1000 }, PLAN.record, NOW));
    const dec: ContributionPeriodRecord = { ...made, legs: made.legs.filter((l) => l.targetId !== "paxg").map((l) => ({ ...l, completedAtMs: NOW, completedBy: l.targetId === "usdc" ? "usdc_held" as const : "in_app_swap" as const, executedUsd: l.usd })), status: "completed", goldPlan: { ...made.goldPlan!, beforeUsd: 0, ownUsd: 40 } };
    const jan = Date.parse("2027-01-02T00:00:00Z"), open = (goalKnownAtMs: number, on: boolean, r: ContributionPeriodRecord) => recOf(runRwaPlanRail({ ...PLAN, goal: { ...PLAN.goal, rwa_opt_in: on }, goalKnownAtMs }, r, jan));
    const old = open(NOW - 5000, false, dec), off = open(NOW - 100, false, dec), after = open(NOW - 1000, true, old);
    return (old.periodId !== dec.periodId && legOf(old, "paxg") == null && old.goldPlan?.beforeUsd === 40 && old.goldPlan.ownUsd === 0 && old.goldPlan.goalAtMs === NOW - 1000
      && off.goldPlan == null && after.goldPlan?.beforeUsd === 40 && legOf(after, "paxg") != null) || JSON.stringify({ old, off: off.goldPlan, after: after.goldPlan });
  });
  await add("GT-31: A GOAL JUST RECEIVED IS NEVER \"OLD\" — the same goal keeps its time however often it is asked, a newly received one with the same answer gets its own", () => {
    resetContributionPeriodRecords(null);
    const a = { ...PLAN.goal }, b = { ...PLAN.goal };
    return (goalKnownAt(a, 100) === 100 && goalKnownAt(a, 900) === 100 && goalKnownAt(b, 500) === 500 && goalKnownAt(a, 950) === 100
      && /goalKnownAtMs: goalKnownAt\(goal\)/.test(src("suggestions/useRailSuggestions.ts"))) || "the times";
  });
  await add("GT-32: A SENT PURCHASE NOBODY FOLLOWS is settled by itself — the wallet is read again after 15 s, 45 s and just over three minutes, counted from when it was sent, and no more once it is settled", () => {
    const sent = markGoldSwapSent(recOf(run(PLAN.record)), { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: NOW, usd: 80 }), at = sent.goldSwapAttempt!.sentAtMs;
    const seen = [goldFollowUpDelays(sent, at), goldFollowUpDelays(sent, at + 20_000), goldFollowUpDelays(sent, at + 200_000), goldFollowUpDelays(markGoldBoughtInApp(sent, { walletUsdcRawBefore: USDC_BEFORE, nowMs: at + 1 }), at + 2), goldFollowUpDelays(null, at)];
    return (JSON.stringify(seen) === JSON.stringify([[15_000, 45_000, SOL_SWAP_CONFIRM_WINDOW_MS + 5_000], [25_000, SOL_SWAP_CONFIRM_WINDOW_MS - 15_000], [], [], []])
      && /useGoldSwapFollowUp\(rail\?\.dcaPeriodScope, requestWalletPortfolioRefresh, mayReadWallet\);/.test(src("components/RealWalletSuggestionsRail.tsx"))) || JSON.stringify(seen);
  });

  await add("GT-34: SOL IS NOT BOUGHT TWICE, and its purchase is followed the same way — sent or landed says \"already bought\", an open one does not; the wallet is read again at the same times until it is settled", () => {
    const open = recOf(run(PLAN.record)), sent = markSolSwapSent(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW, usd: 920 }), landed = markSolBoughtInApp(sent, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW + 1, executedUsd: 920 });
    const says = [open, sent, landed].map((r) => { resetContributionPeriodRecords(null); saveContributionPeriodRecord("w", r); return solAlreadyBought("w"); });
    resetContributionPeriodRecords(null);
    const reads = [open, sent, landed].map((r) => goldFollowUpDelays(r, NOW));
    return (JSON.stringify(says) === "[false,true,true]" && !solAlreadyBought("w") && JSON.stringify(reads) === JSON.stringify([[], [15_000, 45_000, SOL_SWAP_CONFIRM_WINDOW_MS + 5_000], []])) || JSON.stringify({ says, reads });
  });
  await add("GT-33: SWITCHED OFF IS SWITCHED OFF, in a month that goes fully to USDC too — the server puts the $40 on such a January, the page takes it away again; a page whose \"off\" is older leaves it; an acted-on month stands", () => {
    const made = recOf(runRwaPlanRail({ ...PLAN, goalKnownAtMs: NOW - 1000 }, PLAN.record, NOW)), usdcLeg = { ...made.legs[0], targetId: "usdc" as const, usd: made.contributionUsd, completedAtMs: NOW, completedBy: "usdc_held" as const };
    const quiet: ContributionPeriodRecord = { ...made, baseline: { ...made.baseline, walletUsdcRaw: "12000000000" }, legs: [usdcLeg], status: "completed", goldPlan: { ...made.goldPlan!, beforeUsd: 40, ownUsd: 0 } }, bought: ContributionPeriodRecord = { ...quiet, legs: [{ ...usdcLeg, targetId: "sol", completedBy: "in_app_swap" }] };
    // The wallet's USDC has "arrived" for it, so its split stands (periodSplitMoved) and only the memory is in question.
    const at = (known: number, r: ContributionPeriodRecord) => recOf(runRwaPlanRail({ ...PLAN, goal: { ...PLAN.goal, rwa_opt_in: false }, goalKnownAtMs: known }, r, NOW + 1000));
    const seen = [at(NOW - 100, quiet), at(NOW - 5000, quiet), at(NOW - 100, bought)].map((r) => r.goldPlan?.beforeUsd ?? null);
    return JSON.stringify(seen) === "[null,40,40]" || JSON.stringify(seen);
  });

  // ---------------- The browser ----------------
  await add("GT-10: THE ROWS OPEN THEIR OWN SWAP — the PAXG review names PAXG and its $80, the swap is USDC to PAXG for $80; the host records PAXG's progress as PAXG's; the sale may be confirmed in the app on one route and shows its total cost before Approve; no words but approvedCopy's", () => {
    const r = run(PLAN.record), review = r.contributionReviewById[DCA_GOLD_ACTION_ID], leg = r.swapActionById?.[DCA_GOLD_ACTION_ID]?.status === "ready" ? r.swapActionById[DCA_GOLD_ACTION_ID] : null;
    const l = leg?.status === "ready" ? leg.legs[0] : null, host = src("components/RealWalletSuggestionsRail.tsx");
    return (review?.title === "Buy PAXG" && /This is the PAXG part of your \$1,000 monthly contribution: \$80 of USDC from your wallet, swapped for PAXG\./.test(review.whySection.body) && !/SOL/.test(review.whySection.body) && l?.inputAmountRaw === "80000000" && l.outputAsset.mint === APPROVED_GOLD_MINT
      && r.contributionReviewById[DCA_SOL_ACTION_ID]?.title !== "Buy PAXG"
      && (IN_APP_CONFIRM_CATEGORIES as readonly string[]).includes("gold_sale") && (SINGLE_ROUTE_EXECUTION_CATEGORIES as readonly string[]).includes("gold_sale") && showsExitTotalCost({ suggestionCategory: "gold_sale", inputAsset: { mint: APPROVED_GOLD_MINT }, outputAsset: { mint: USDC } })
      && (!host || (/const stillOpen = target === "paxg" \? goldPartStillOpen\(step\.periodScope, /.test(host) && /if \(answer !== "open"\) \{ setDcaBusy\(null\); sayGoldNotOpened\(answer, step, askedPeriodId\); return; \}\n(?:\s*\/\/[^\n]*\n)*\s*if \(step\.kind === "paxg" && isGoldPurchaseRefused\(\)\) \{ setDcaBusy\(null\); return; \}\n\s*setDcaStep\(step\.kind === "paxg" \? \{ \.\.\.step, goldRecord: getContributionPeriodRecord\(step\.periodScope\) \} : step\);/.test(host)
        && /swapAroundWallet=\{dcaStep\.kind === "paxg" \? aroundGoldWallet\(dcaStep\) : aroundSolWallet\(dcaStep\)\}/.test(host)
        // Approve: the server first; then the same review must still be open and the quote alive; and what the wallet sent is kept here.
        && /const answer = await goldPartStillOpen\([^\n]*\n\s*if \(dcaStepRef\.current !== step\) return \{ kind: "declined" \};\n\s*if \(answer !== "open"\) \{\n\s*closeDcaStep\(\);\n\s*sayGoldNotOpened\(answer, step, step\.goldRecord\?\.periodId\);\n\s*return [^\n]*\n\s*\}\n\s*if \(!\(Date\.parse\(plan\.expiresAt\) > Date\.now\(\)\)\) return [^\n]*\n[^\n]*\n\s*if \(goldWalletBeingAsked\(goldPurchaseKey\(step\.periodScope\), step\)\) \{ closeDcaStep\(\); return [^\n]*\n\s*const answered = goldWalletAsked\(goldPurchaseKey\(step\.periodScope\), step\);\n\s*try \{\n\s*const outcome = await ask\(\);\n\s*if \(outcome\.kind === "submitted"\) \{\n\s*noteGoldSent\(step, \{ signature: outcome\.signature, lastValidBlockHeight: plan\.lastValidBlockHeight \}\);/.test(host)
        && /aroundWallet=\{swapAroundWallet\}/.test(src("components/SuggestionReviewModal.tsx")) && /submit && aroundWallet \? \(plan\) => aroundWallet\(plan, \(\) => submit\(plan\)\) : submit;/.test(src("components/swapExecution/SwapExecutionSection.tsx"))
        && /recordGoldSwapSent\(step\.periodScope, step\.goldRecord/.test(host) && /recordGoldBoughtInApp\(dcaStep\.periodScope, dcaStep\.goldRecord/.test(host) && /walletReadPartial: partialRead/.test(src("components/RealWalletPortfolio.tsx")) && /walletReadPartial: wallet\.partialRead/.test(src("components/DashboardBody.tsx")) && /if \(dcaStep\.kind === "paxg"\) \{\n\s*if \(progress === "sent"\) keepGoldSent\(dcaStep\);\n\s*const sent = goldSentRef\.current;\n\s*if \(progress === "failed" && sent\?\.step === dcaStep && !sent\.shared\) recordGoldSwapFailed\(dcaStep\.periodScope, sent\.sentAtMs\);\n\s*if \(progress === "landed"\) \{\n\s*recordGoldBoughtInApp\([^]*?\}\n[^]*?if \(progress === "landed" \|\| progress === "failed"\) closeDcaStep\(\);\n\s*return;\n\s*\}\n\s*if \(progress === "sent"\) recordSolSwapSent\(/.test(host)))) || JSON.stringify({ review, l });
  });
  await add("GT-11: WITH THE CLASS OFF NOTHING IS DIFFERENT — no PAXG swap, review or amount leaves the rail; and a purchase sent before the class was switched off is still settled by the wallet (the held amount is read by the exact mint, not by the switch)", () => {
    const off = withGoldClass(false, () => goldHeldRaw(paxg(0.5))), on = withGoldClass(true, () => goldHeldRaw(paxg(0.5)));
    const blocked = runRwaPlanRail({ ...PLAN, purchaseButton: false }, PLAN.record, NOW);
    return (off === "500000" && on === "500000" && goldHeldRaw([sol(1), usdc(5)]) === "0" && blocked.dcaWalletPaxgRaw === undefined && blocked.swapActionById?.[DCA_GOLD_ACTION_ID] === undefined && blocked.contributionReviewById[DCA_GOLD_ACTION_ID] === undefined) || `${off} ${on}`;
  });
  await add("GT-12: THE RECORD — his two replies, what they close and approve, what is still PROPOSED, and what must be settled before the switch", () => {
    const v = validateGoldBuySellRecord();
    return v.valid || v.errors.join("; ");
  });
  // ---------------- Five faults found on /testing/gold, fixed 2026-12-24 ----------------
  await add("GT-35: A PURCHASE THE CHAIN REFUSED IS OVER AT ONCE — PAXG and SOL can be bought again without waiting, Try Again opens, and no other copy brings the failed one back; one sent after it stands", async () => {
    const open = recOf(run(PLAN.record)), sentArgs = { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", usd: 80 };
    const sent = markGoldSwapSent(open, { ...sentArgs, nowMs: NOW }), failed = markGoldSwapFailed(sent, NOW);
    if (!goldSwapAwaitingConfirmation(sent) || goldSwapAwaitingConfirmation(failed) || failed.settledGoldAttemptAtMs !== NOW || markGoldSwapFailed(open, NOW) !== open || markGoldSwapFailed(sent, NOW + 1) !== sent) return "the mark";
    const again = run(failed), blocked = run(sent);
    if (!again.swapActionById?.[DCA_GOLD_ACTION_ID] || !again.swapActionById?.[DCA_SOL_ACTION_ID] || blocked.swapActionById?.[DCA_GOLD_ACTION_ID]) return "the plan";
    for (const r of [mergeContributionPeriodRecords(sent, failed), mergeContributionPeriodRecords(failed, sent)]) if (goldSwapAwaitingConfirmation(r)) return "brought back";
    const second = markGoldSwapSent(failed, { ...sentArgs, nowMs: NOW + 5_000 });
    if (!goldSwapAwaitingConfirmation(second) || !goldSwapAwaitingConfirmation(mergeContributionPeriodRecords(failed, second))) return "the second one";
    return device(open, async ({ scope, server }) => {
      recordGoldSwapSent(scope, null, { walletUsdcRaw: USDC_BEFORE, walletPaxgRaw: "0" });
      await new Promise((r) => setTimeout(r, 5));
      const during = await goldPartStillOpen(scope, open.periodId);
      recordGoldSwapFailed(scope, getContributionPeriodRecord(scope)?.goldSwapAttempt?.sentAtMs ?? 0);
      await new Promise((r) => setTimeout(r, 5));
      const after = await goldPartStillOpen(scope, open.periodId);
      return (during === "changed" && after === "open" && !goldSwapAwaitingConfirmation(server.record)) || `${during} ${after}`;
    });
  });
  await add("GT-36: A SENT SALE HOLDS ITS CARD UNTIL THE WALLET ANSWERS — less PAXG ends it, an old read or a small change does not, a read after the window with the PAXG still there does; one record per wallet; anything unreadable is no record", () => {
    const sale = { sentAtMs: NOW, walletPaxgRawBefore: "1000000", amountRaw: "672000" }, W = SOL_SWAP_CONFIRM_WINDOW_MS;
    const at = (paxgRaw: string, readAtMs: number) => goldSaleUnsettled(sale, { paxgRaw, readAtMs }, readAtMs);
    const got = [at("1000000", NOW - 1000), at("1000000", NOW + 60_000), at("328000", NOW + 10_000), at("338000", NOW + 10_000), at("900000", NOW + 10_000), at("1000000", NOW + W), at("1200000", NOW + W - 1),
      goldSaleUnsettled(sale, null, NOW + W), goldSaleUnsettled(sale, null, NOW + 2 * W), goldSaleUnsettled(null, { paxgRaw: "1", readAtMs: NOW }, NOW)];
    markGoldSaleSent("GT36a", sale);
    // A review opened from a read older than the sale is refused even after it landed; one opened from a later read is not.
    const landed = { paxgRaw: "328000", readAtMs: NOW + 10_000 }, refused = [goldSaleRefused(sale, { readAtMs: NOW - 1 }, landed, NOW + 20_000), goldSaleRefused(sale, landed, landed, NOW + 20_000), goldSaleRefused(sale, landed, { paxgRaw: "1000000", readAtMs: NOW + 10_000 }, NOW + 20_000), goldSaleRefused(null, { readAtMs: 0 }, null, NOW)].join();
    clearGoldSaleSent("GT36a", NOW + 1);
    // A request the wallet has not answered holds the card for every review but its own, and ends with any answer.
    const one = {}, two = {}, end = walletAsked("GT36c", one), held = [walletBeingAsked("GT36c"), walletBeingAsked("GT36c", one), walletBeingAsked("GT36c", two), walletBeingAsked("GT36d")];
    const endTwo = walletAsked("GT36c", two); end(); held.push(walletBeingAsked("GT36c")); endTwo(); held.push(walletBeingAsked("GT36c"));
    if (refused !== "true,false,true,false" || held.join() !== "true,false,true,false,true,false" || WALLET_ASK_LIMIT_MS !== 120_000) return `${refused} ${held.join()}`;
    const kept = JSON.stringify(getGoldSaleSent("GT36a")) === JSON.stringify(sale) && getGoldSaleSent("GT36b") === null && getGoldSaleSent(null) === null;
    clearGoldSaleSent("GT36a");
    markGoldSaleSent("GT36b", { ...sale, amountRaw: "x" });
    const bad = getGoldSaleSent("GT36b") === null && getGoldSaleSent("GT36a") === null;
    clearGoldSaleSent("GT36b");
    return (got.join() === "true,true,false,false,true,false,true,true,false,false" && kept && bad) || `${got.join()} ${kept} ${bad}`;
  });
  await add("GT-37: THE SALE IS REMEMBERED WHEN THE WALLET ANSWERS, its review open or closed — the card's button is held, a second sale is stopped before the wallet, and a refusal by the chain frees it at once", () => {
    const host = src("components/RealWalletSuggestionsRail.tsx");
    return !host || (/swapAroundWallet=\{opened\?\.id === GOLD_SALE_SUGGESTION_ID \? aroundSaleWallet\(opened\) : opened\?\.id === GOLD_TOP_UP_SUGGESTION_ID \? aroundTopUpWallet\(opened\) : opened && rebalanceInput\(opened\.swapAction\) \? aroundRebalanceWallet\(opened\) : undefined\}/.test(host)
      && /const outcome = await ask\(\);\n\s*if \(outcome\.kind === "submitted"\) \{\n\s*const amountRaw = [^\n]*\n[^\n]*\n[^\n]*\n\s*if \(amountRaw\) markGoldSaleSent\(saleScope, [^]*?\} finally \{ answered\(\); \}/.test(host)
      && /if \(goldWalletBeingAsked\(saleScope, sale\) \|\| goldSaleRefused\(getGoldSaleSent\(saleScope\), [^\n]*\{ close\(\); return \{ kind: "failed", detail: "already_sold" \}; \}\n\s*const answered = goldWalletAsked\(saleScope, sale\);/.test(host)
      && /if \(progress === "failed" && opened\?\.id === GOLD_SALE_SUGGESTION_ID\) clearGoldSaleSent\(saleScope, saleSentAtRef/.test(host)
      // The wallet's own field, there during a wallet read too: `dcaPeriodScope` is not.
      && /const saleScope = rail\?\.goldSaleScope;/.test(host) && /const goldSaleScope = isGoldSaleSuggestionEnabled\(\) \? contributionScope : null;/.test(src("suggestions/useRailSuggestions.ts"))
      && /busyCardIds=\{\[pendingId, (?:\.\.\.\(rebalanceOnItsWay \? [^\n]*? : \[\]\), )?saleOnItsWay \? GOLD_SALE_SUGGESTION_ID : null, topUpWaits \? GOLD_TOP_UP_SUGGESTION_ID : null(?:, \.\.\.besideBusyIds)?\]\}/.test(host)
      // Why it spins, on hover, only once the swap was sent.
      && /topUpUnsettled \? \{ \[GOLD_TOP_UP_SUGGESTION_ID\]: goldTopUpUnclear\(topUpSent, Date\.now\(\)\) \? DCA_GOLD_UNCLEAR_NOTE : DCA_GOLD_CONFIRMING_NOTE \}/.test(host) && /saleUnsettled \? \{ \[GOLD_SALE_SUGGESTION_ID\]: GOLD_SALE_CONFIRMING_NOTE \}/.test(host)
      && /\(card\.id === GOLD_SALE_SUGGESTION_ID && saleOnItsWay\)(?: \|\| \(rebalanceOnItsWay && isRebalance\(card\.id\)\))?\) return;/.test(host)) || "wiring";
  });
  const TX = (signature: string) => ({ signature, lastValidBlockHeight: 7 });
  const sentWith = (...ids: string[]) => ids.reduce((r, id) => markGoldSwapSent(r, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: NOW, usd: 80, tx: TX(id) }), recOf(run(PLAN.record)));
  const asks = (r: ContributionPeriodRecord | null) => goldTxsToAsk(r).map((t) => t.signature).join();
  await add("GT-45: THE PLAN'S PAXG PURCHASE IS FOLLOWED BY ITS TRANSACTION ID, kept in the plan's record — failed: PAXG and SOL can be bought at once; worked: bought, at what it spent; no other copy of the record loses the ID", () => {
    const start = (r: ContributionPeriodRecord) => { resetContributionPeriodRecords(null); saveContributionPeriodRecord("w", r); }, now = () => getContributionPeriodRecord("w") as ContributionPeriodRecord;
    const a = sentWith("a");
    if (asks(a) !== "a" || sentWith("a", "a").goldSwapAttempt?.txs?.length !== 1 || goldTxsToAsk(a)[0].lastValidBlockHeight !== 7) return "kept once";
    start(a); recordGoldTxEnded("w", "a", "over", NOW + 1);
    const failed = run(now());
    if (asks(now()) !== "" || goldSwapAwaitingConfirmation(now()) || failed.swapActionById?.[DCA_GOLD_ACTION_ID]?.status !== "ready" || failed.swapActionById?.[DCA_SOL_ACTION_ID]?.status !== "ready") return "failed";
    // A second try is not ended by the first one's failure, told again.
    recordGoldSwapSent("w", null, { walletUsdcRaw: USDC_BEFORE, walletPaxgRaw: "0" }, 80, NOW + 1, TX("b")); recordGoldTxEnded("w", "a", "over", NOW + 2);
    if (asks(now()) !== "b") return "the second try";
    start(a); recordGoldTxEnded("w", "a", "landed", NOW + 1);
    if (legOf(now(), "paxg")?.executedUsd !== 80 || goldSwapAwaitingConfirmation(now()) || asks(now()) !== "") return "worked";
    // Two signed under one time: one's failure leaves the other standing; both failed ends it; either landing is a purchase.
    start(sentWith("a", "b")); recordGoldTxEnded("w", "a", "over", NOW); const one = asks(now()); recordGoldTxEnded("w", "b", "over", NOW); const both = goldSwapAwaitingConfirmation(now());
    resetContributionPeriodRecords(null);
    // Another copy: one without the ID, one split again, one that heard the answer. And read back from storage.
    const plain = { ...a, goldSwapAttempt: { ...a.goldSwapAttempt!, txs: undefined } }, never = recOf(run(PLAN.record));
    const kept = [mergeContributionPeriodRecords(a, plain), mergeContributionPeriodRecords(plain, a), mergeContributionPeriodRecords(a, never), reconcileWithRemote(a, plain, NOW).record, parseContributionPeriodRecord(JSON.parse(JSON.stringify(a)))].map(asks).join("|");
    const half = mergeContributionPeriodRecords(sentWith("a", "b"), markGoldTxEnded(sentWith("a", "b"), "a", "over", NOW));
    const spoiled = parseContributionPeriodRecord(JSON.parse(JSON.stringify({ ...a, goldSwapAttempt: { ...a.goldSwapAttempt, txs: [{ signature: 5 }, null] } })));
    return (one === "b" && !both && kept === "a|a|a|a|a" && asks(half) === "b" && goldSwapAwaitingConfirmation(spoiled) && asks(spoiled) === "" && reconcileWithRemote(a, plain, NOW).push) || `${one} ${both} ${kept} ${asks(half)}`;
  });
  await add("GT-46: …AND SO IS THE ONE-OFF \"BUY PAXG\" — failed: free at once; worked: held only until a wallet read a minute later; the answers mean what they mean for SOL", () => {
    const key = goldTopUpKey("w"), sale = { sentAtMs: NOW, walletPaxgRawBefore: "0", amountRaw: "500000000", walletUsdcRawBefore: "900000000" };
    const send = () => { forgetGoldTopUpsSent("w"); markGoldSaleSent(key, sale); noteGoldTopUpSent("w", { signature: "t", lastValidBlockHeight: 7 }, NOW); };
    send(); endGoldTopUp("w", "t", "over", NOW); const failed = getGoldSaleSent(key) === null && getGoldTopUpsSent("w").length === 0;
    send(); noteGoldTopUpSent("w", { signature: "t", lastValidBlockHeight: 7 }, NOW); const none = JSON.stringify(getGoldSaleSent(key)) === JSON.stringify(sale) && getGoldTopUpsSent("w").length === 1;
    send(); endGoldTopUp("w", "t", "landed", NOW + 5_000); const kept = getGoldSaleSent(key), gone = (ms: number) => ({ paxgRaw: "0", usdcRaw: "400000000", readAtMs: NOW + ms });
    const landed = [goldTopUpUnsettled(kept, gone(30_000), NOW), goldTopUpUnsettled(kept, gone(65_000), NOW), goldTopUpEnded(kept, gone(65_000), NOW), goldTopUpUnsettled(sale, gone(65_000), NOW)].join();
    clearGoldSaleSent(key); forgetGoldTopUpsSent("w");
    const s = { signature: "t", lastValidBlockHeight: 7, sentAtMs: NOW }, w = SOL_SWAP_CONFIRM_WINDOW_MS;
    const says = ([{ ok: true, state: "confirmed" }, { ok: true, state: "failed" }, { ok: true, state: "expired" }, { ok: true, state: "pending" }, { ok: false }] as const).map((a) => `${sentSwapOutcome(s, a, NOW + 2 * w - 1)}/${sentSwapOutcome(s, a, NOW + 2 * w)}`).join();
    return (failed && none && landed === "true,false,true,true" && says === "landed/landed,over/over,over/over,wait/unknown,wait/unknown" && askAgainMs(s, NOW) < askAgainMs(s, NOW + w) && askAgainMs(s, NOW + w) < askAgainMs(s, NOW + 2 * w)) || `${failed} ${none} ${landed} ${says}`;
  });
  await add("GT-47: A FEW MINUTES WITHOUT AN ANSWER, the PAXG row says that it can take up to 24 hours, not before — and both purchases are followed, by the plan's last block, also while the wallet is being read", () => {
    const sent = sentOf(recOf(run(PLAN.record))), gone = [sol(16470), usdc(13920)], w = SOL_SWAP_CONFIRM_WINDOW_MS, note = (ms: number) => row(run(sent, gone, NOW + ms), "paxg")?.note;
    const host = src("components/RealWalletSuggestionsRail.tsx"), top = { sentAtMs: NOW, walletPaxgRawBefore: "0", amountRaw: "1" };
    const got = [note(w - 1), note(w), goldTopUpUnclear(top, NOW + w - 1), goldTopUpUnclear(top, NOW + w), goldTopUpUnclear({ ...top, landedAtMs: NOW }, NOW + w), goldTopUpUnclear(null, NOW)].join("|");
    return (got === "|We couldn\u2019t confirm your PAXG purchase yet. This can take up to 24 hours.|false|true|false|false"
      && /useGoldPurchaseWatch\(rail\?\.goldTopUpScope \?\? rail\?\.dcaPeriodScope, /.test(host) && /noteGoldSent\(step, \{ signature: outcome\.signature, lastValidBlockHeight: plan\.lastValidBlockHeight \}\);/.test(host) && /noteGoldTopUpSent\(rail\?\.goldTopUpScope, \{ signature: outcome\.signature, lastValidBlockHeight: plan\.lastValidBlockHeight \}, /.test(host) && (host.match(/lastValidBlockHeight: plan\.lastValidBlockHeight/g) ?? []).length === 4 && (src("suggestions/goldPurchaseSent.ts").match(/, ask, true\);/g) ?? []).length === 2) || got;
  });
  await add("GT-48: A DAY LATER AND STILL NO ANSWER — PAXG can be bought again and its row says that the last purchase could not be verified; the blockchain is still asked: it worked → bought, it failed → the message goes; skipped, bought, or a purchase whose USDC is still there: no message", () => {
    const at = NOW + GOLD_SWAP_UNCLEAR_MS, read = (r: ContributionPeriodRecord, usdcRaw: string) => detectLegCompletions(r, { ...r.baseline, walletUsdcRaw: usdcRaw }, at, { readAtMs: at, walletPaxgRaw: "0" });
    const day = read(sentWith("a"), "13920000000"), MSG = "We couldn\u2019t verify your last PAXG purchase.";
    const rowOf = (r: ContributionPeriodRecord) => row(run(r, [sol(16470), usdc(14920)], at), "paxg");
    if (goldSwapAwaitingConfirmation(day) || asks(day) !== "a" || !goldLeftUnclear(day)) return "left unclear";
    if (goldLeftUnclear(read(sentWith("a"), USDC_BEFORE))) return "the USDC was still there: it did not go through";
    const open = rowOf(day), legs = [{ targetId: "sol" as const, usd: 920, open: true }, { targetId: "paxg" as const, usd: 80, open: true }];
    // Short of USDC: why the button waits is still said, after it.
    const short = buildDcaReview({ cardId: "x", contributionUsd: 1000, legs, funding: computeDcaUsdcFunding({ legs, usdcAboveBufferUsd: 500 }), solSwapReady: true, prices: {}, gold: { block: null, swapReady: true, skipped: false, leftUnclear: true } })?.legs.find((l) => l.targetId === "paxg");
    if (open?.note !== MSG || open.action?.disabledReason || short?.note !== "We couldn\u2019t verify your last PAXG purchase. After buying SOL, you\u2019ll need another $80 for PAXG.") return JSON.stringify({ open, short });
    const worked = markGoldTxEnded(day, "a", "landed", at), failed = markGoldTxEnded(day, "a", "over", at), skipped = skipGoldPart(day, at);
    if (legOf(worked, "paxg")?.executedUsd !== 80 || rowOf(worked)?.state !== "done" || goldLeftUnclear(failed) || rowOf(failed)?.note.includes("verify") || goldLeftUnclear(skipped) || asks(failed) + asks(skipped) + asks(worked) !== "") return "how it ended";
    // Every copy of the record learns of it, and none brings the message back.
    const stale = sentWith("a"), never = recOf(run(PLAN.record));
    const say = (r: ContributionPeriodRecord | null) => `${goldLeftUnclear(r) ? "says" : "silent"}/${goldSwapAwaitingConfirmation(r)}`;
    const got = [mergeContributionPeriodRecords(day, stale), mergeContributionPeriodRecords(stale, day), mergeContributionPeriodRecords(day, never), mergeContributionPeriodRecords(day, failed), mergeContributionPeriodRecords(failed, day), parseContributionPeriodRecord(JSON.parse(JSON.stringify(day)))].map(say).join();
    return got === "says/false,says/false,says/false,silent/false,silent/false,says/false" || got;
  });
  await add("GT-49: THE LAST PAXG PURCHASE BOUGHT NOTHING — its row says so, whether the blockchain or the wallet's USDC told; until it is tried again, bought, skipped, or the next period starts; NEVER while the USDC is gone and nobody knows, in any copy of the record", () => {
    const later = NOW + SOL_SWAP_CONFIRM_WINDOW_MS + 1000, day = NOW + GOLD_SWAP_UNCLEAR_MS, MSG = "Your last PAXG purchase didn\u2019t go through.";
    const read = (r: ContributionPeriodRecord, usdcRaw: string, at: number) => detectLegCompletions(r, { ...r.baseline, walletUsdcRaw: usdcRaw }, at, { readAtMs: at, walletPaxgRaw: "0" });
    const rowOf = (r: ContributionPeriodRecord, at = later) => row(run(r, [sol(16470), usdc(14920)], at), "paxg");
    const sent = sentWith("a"), byChain = markGoldTxEnded(sent, "a", "over", later), byWallet = read(sent, USDC_BEFORE, later);
    if ([byChain, byWallet].some((r) => rowOf(r)?.note !== MSG || rowOf(r)?.action?.disabledReason || !goldLastFailed(r))) return JSON.stringify([rowOf(byChain), rowOf(byWallet)]);
    const legs = [{ targetId: "sol" as const, usd: 920, open: true }, { targetId: "paxg" as const, usd: 80, open: true }];
    const short = buildDcaReview({ cardId: "x", contributionUsd: 1000, legs, funding: computeDcaUsdcFunding({ legs, usdcAboveBufferUsd: 500 }), solSwapReady: true, prices: {}, gold: { block: null, swapReady: true, skipped: false, lastFailed: true } })?.legs.find((l) => l.targetId === "paxg")?.note;
    if (short !== `${MSG} After buying SOL, you\u2019ll need another $80 for PAXG.`) return short ?? "no row";
    // Nothing to say: never tried, on its way, tried again, bought, skipped, and in the next period.
    const never = recOf(run(PLAN.record)), again = markGoldSwapSent(byChain, { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: later, usd: 80, tx: TX("b") });
    const quiet = [never, sent, again, markGoldTxEnded(again, "b", "landed", later), skipGoldPart(byChain, later), { ...byChain, dueAtMs: later, nextDueAtMs: later + 30 * 86_400_000 }].map(goldLastFailed);
    if (quiet.some(Boolean)) return `quiet ${quiet.join()}`;
    // Known to have failed, it stays known in every copy; a second purchase is not called failed because the first was.
    const known = [mergeContributionPeriodRecords(byChain, sent), mergeContributionPeriodRecords(sent, byChain), mergeContributionPeriodRecords(byChain, never), reconcileWithRemote(byChain, sent, later).record, parseContributionPeriodRecord(JSON.parse(JSON.stringify(byChain)))].map(goldLastFailed);
    if (!known.every(Boolean) || goldLastFailed(mergeContributionPeriodRecords(again, byChain))) return `known ${known.join()}`;
    // The USDC is gone and nobody knows: "didn't go through" would invite a second purchase.
    const gone = read(sent, "13920000000", day);
    const unsure = [gone, mergeContributionPeriodRecords(gone, sent), mergeContributionPeriodRecords(sent, gone), mergeContributionPeriodRecords(gone, never), mergeContributionPeriodRecords(never, gone), reconcileWithRemote(gone, sent, day).record, reconcileWithRemote(sent, gone, day).record, reconcileWithRemote(never, gone, day).record, reconcileWithRemote(gone, never, day).record, recOf(run(gone, [sol(16470), usdc(14920)], day)), parseContributionPeriodRecord(JSON.parse(JSON.stringify(gone)))];
    if (unsure.some(goldLastFailed) || rowOf(gone, day)?.note.includes("go through")) return `unsure ${unsure.map(goldLastFailed).join()}`;
    return goldLastFailed(markGoldTxEnded(gone, "a", "over", day)) || "a day later it failed";
  });
  await add("GT-50: THE LAST SOL PURCHASE BOUGHT NOTHING — the SOL row says so when the wallet's USDC is exactly what it was; not when other USDC came in or went out (it may have landed); until it is tried again, bought, or the next period starts; in every copy of the record", () => {
    const later = NOW + SOL_SWAP_CONFIRM_WINDOW_MS + 1000, MSG = "Your last SOL purchase didn\u2019t go through.";
    const read = (r: ContributionPeriodRecord, usdcRaw: string, at = later) => detectLegCompletions(r, { ...r.baseline, walletUsdcRaw: usdcRaw }, at, { readAtMs: at, walletPaxgRaw: "0" });
    const never = recOf(run(PLAN.record)), spend = legOf(never, "sol")?.usd ?? 0, sent = markSolSwapSent(never, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW, usd: spend });
    const plus = (usd: number) => (BigInt(USDC_BEFORE) + BigInt(usd * 1_000_000)).toString();
    const failed = read(sent, USDC_BEFORE), rowOf = (r: ContributionPeriodRecord) => row(run(r, [sol(16470), usdc(14920)], later), "sol");
    if (!(spend > 0) || !solLastFailed(failed) || rowOf(failed)?.note !== MSG || rowOf(failed)?.action?.disabledReason) return JSON.stringify(rowOf(failed));
    const legs = [{ targetId: "sol" as const, usd: 920, open: true }];
    const short = buildDcaReview({ cardId: "x", contributionUsd: 1000, legs, funding: computeDcaUsdcFunding({ legs, usdcAboveBufferUsd: 500 }), solSwapReady: true, solLastFailed: true, prices: {} })?.legs[0]?.note;
    if (short !== `${MSG} Needs $920 of USDC in your wallet. $500 is available.`) return short ?? "no row";
    const again = markSolSwapSent(failed, { walletUsdcRawBefore: USDC_BEFORE, nowMs: later, usd: spend });
    // $1,000 arrived while $920 may have been spent; $5 went out: SOL opens as before, and nothing is claimed.
    const unsure = [read(sent, plus(1000 - spend)), read(sent, plus(1000)), read(sent, plus(-5))];
    if (unsure.some((r) => solLastFailed(r) || solSwapAwaitingConfirmation(r) || rowOf(r)?.note === MSG)) return "claimed without knowing";
    const quiet = [never, sent, read(sent, USDC_BEFORE, NOW + 1000), again, markSolBoughtInApp(failed, { walletUsdcRawBefore: USDC_BEFORE, nowMs: later }), { ...failed, dueAtMs: later, nextDueAtMs: later + 30 * 86_400_000 }].map(solLastFailed);
    if (quiet.some(Boolean)) return `quiet ${quiet.join()}`;
    const known = [mergeContributionPeriodRecords(failed, sent), mergeContributionPeriodRecords(sent, failed), mergeContributionPeriodRecords(failed, never), reconcileWithRemote(failed, sent, later).record, reconcileWithRemote(sent, failed, later).record, parseContributionPeriodRecord(JSON.parse(JSON.stringify(failed))), recOf(run(failed, [sol(16470), usdc(14920)], later))].map(solLastFailed);
    return (known.every(Boolean) && reconcileWithRemote(failed, sent, later).push && solSwapAwaitingConfirmation(mergeContributionPeriodRecords(failed, again))) || `known ${known.join()}`;
  });
  await add("GT-50b: …AND IS KNOWN AT ONCE WHEN THE CHAIN SAYS SO (owner, 2026-12-29: \"with the immediate failure mark\") — the row says it a second later, with its warning icon, and SOL can be bought again; only the purchase this review sent is ended; the plan comes back by itself after a SOL purchase too", () => {
    const MSG = "Your last SOL purchase didn\u2019t go through.", never = recOf(run(PLAN.record)), spend = legOf(never, "sol")?.usd ?? 0;
    const sent = markSolSwapSent(never, { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW, usd: spend }), failed = markSolSwapFailed(sent, NOW);
    const r = row(run(failed, [sol(16470), usdc(14920)], NOW + 1000), "sol");
    if (!solLastFailed(failed) || solSwapAwaitingConfirmation(failed) || r?.note !== MSG || r.noteWarning !== true || r.noteFailed !== MSG || r.action?.disabledReason) return JSON.stringify(r);
    if (markSolSwapFailed(sent, NOW + 5) !== sent || row(run(sent, [sol(16470), usdc(14920)], NOW + 1000), "sol")?.noteWarning) return "another purchase was ended";
    const scope = "GT50bwallet";
    resetContributionPeriodRecords(null);
    try {
      saveContributionPeriodRecord(scope, never);
      const mine = recordOwnSolSwapSent(scope, USDC_BEFORE, spend, NOW), second = recordOwnSolSwapSent(scope, USDC_BEFORE, spend, NOW + 9);
      if (mine !== NOW || second !== null) return `own: ${mine}, ${second}`;
      recordSolSwapFailed(scope, NOW);
      if (!solLastFailed(getContributionPeriodRecord(scope))) return "not kept";
      // As the review does it since the merge with main (2026-12-29): the purchase is known by its signature, and the chain's
      // refusal of THAT signature leaves the mark at once.
      saveContributionPeriodRecord(scope, never);
      noteSolPurchaseSent(scope, { signature: "gt50b", lastValidBlockHeight: 7 }, { walletUsdcRawBefore: USDC_BEFORE, usd: spend }, NOW);
      if (!solAlreadyBought(scope) || getSolPurchasesSent(scope).length !== 1) return "not followed by its signature";
      endSolPurchase(scope, "gt50b", "over");
      if (!solLastFailed(getContributionPeriodRecord(scope)) || solAlreadyBought(scope) || getSolPurchasesSent(scope).length !== 0) return "by its signature";
    } finally { resetContributionPeriodRecords(null); }
    const host = src("components/RealWalletSuggestionsRail.tsx");
    return (/solSentRef\.current = \{ step, signatures: \[\.\.\.\(solSentRef\.current\?\.step === step \? solSentRef\.current\.signatures : \[\]\), tx\.signature\] \};/.test(host)
      && /if \(progress === "failed" && solSentRef\.current\?\.step === dcaStep\) solSentRef\.current\.signatures\.forEach\(\(s\) => endSolPurchase\(dcaStep\.periodScope, s, "over"\)\);/.test(host)
      && (host.match(/if \(progress === "landed" \|\| progress === "failed"\) closeDcaStep\(\);/g) ?? []).length === 2) || "wiring";
  });
  await add("GT-52: PAXG NOT OPENED SAYS WHY IN THE PLAN, WITH NO SNACKBAR (owner, 2026-12-29) — bought, skipped, still being confirmed, or another plan; only while the row agrees; the wallet is read again", () => {
    const scope = "GT52wallet", open = recOf(run(PLAN.record)), t = NOW, usdNow = [sol(16470), usdc(14920)];
    const sentArgs = { walletUsdcRawBefore: USDC_BEFORE, walletPaxgRawBefore: "0", nowMs: t, usd: 80 };
    const bought = markGoldBoughtInApp(markGoldSwapSent(open, sentArgs), { walletUsdcRawBefore: USDC_BEFORE, nowMs: t + 1, executedUsd: 80 }), sent = markGoldSwapSent(open, sentArgs), skipped = skipGoldPart(open, t), solSent = markSolSwapSent(open, { walletUsdcRawBefore: USDC_BEFORE, nowMs: t });
    resetContributionPeriodRecords(null);
    try {
      const why = ([[bought, open.periodId], [skipped, open.periodId], [sent, open.periodId], [solSent, open.periodId], [open, "monthly:2026-11-01"]] as const).map(([r, id]) => { replaceContributionPeriodRecord(scope, r); return goldNotOpenedWhy(scope, id); });
      if (why.join() !== "bought,skipped,confirming,confirming,changed") return why.join();
    } finally { resetContributionPeriodRecords(null); }
    const review = (r: ContributionPeriodRecord) => Object.values(run(r, usdNow, t + 1000).dcaReviewById ?? {})[0]!;
    const said = (r: ContributionPeriodRecord, w: GoldNotOpenedWhy) => { const v = withGoldNotOpened(review(r), w); return v.legs.find((l) => l.targetId === "paxg")?.note || v.planNote || ""; };
    const got = [said(bought, "bought"), said(skipped, "skipped"), said(sent, "confirming"), said(solSent, "confirming"), said(open, "changed")];
    if (JSON.stringify(got) !== JSON.stringify(["", GOLD_NOT_OPENED_TEXT.skipped, GOLD_NOT_OPENED_TEXT.confirming, GOLD_NOT_OPENED_TEXT.confirming, GOLD_NOT_OPENED_TEXT.changed])) return JSON.stringify(got);
    // A line that is not true (any more) is not said; the next plan in the bought one's place is a changed plan.
    if (said(open, "confirming") || said(bought, "confirming") || said(skipped, "bought") || said(bought, "changed")) return "said when it is not so";
    if (said(open, "bought") !== GOLD_NOT_OPENED_TEXT.changed || said(open, "skipped") !== GOLD_NOT_OPENED_TEXT.changed) return "the next plan";
    // A row that has its own line keeps it, and this one stands above the rows: too little USDC, or a failed purchase before.
    const above = (r: ContributionPeriodRecord, w: GoldNotOpenedWhy, usd: number) => { const was = Object.values(run(r, [sol(16470), usdc(usd)], t + 1000).dcaReviewById ?? {})[0]!, v = withGoldNotOpened(was, w), note = was.legs.find((l) => l.targetId === "paxg")?.note; return !!note && v.legs.find((l) => l.targetId === "paxg")?.note === note && v.planNote === v.planSaid ? v.planNote : `${note} / ${v.planNote}`; };
    const failedThenSol = markSolSwapSent(markGoldSwapFailed(sent, t), { walletUsdcRawBefore: USDC_BEFORE, nowMs: t });
    const up = [above(open, "changed", 3000), above(failedThenSol, "confirming", 14920)];
    if (up[0] !== GOLD_NOT_OPENED_TEXT.changed || up[1] !== GOLD_NOT_OPENED_TEXT.confirming) return JSON.stringify(up);
    const host = src("components/RealWalletSuggestionsRail.tsx");
    return (/const why = goldNotOpenedWhy\(step\.periodScope, periodId\);\s*setGoldNotOpened\(why\);\s*if \(why === "bought"\) setDcaJustEnded\("paxg"\);\s*refreshWallet\(\);/.test(host) && (host.match(/setGoldNotOpened\(null\);/g) ?? []).length === 3) || "wiring";
  });
  await add("GT-51: WHY THE OTHER BUTTON WAITS — \"still being confirmed\" only while that purchase is; once it is finished, that the balance is being updated; and nothing once it is here, or after 3 minutes", () => {
    const never = recOf(run(PLAN.record)), at = NOW + 5000, WAIT = "Your other purchase is still being confirmed.", UPDATE = "Updating your balance. This can take up to 3 minutes.";
    const spend = { walletUsdcRawBefore: USDC_BEFORE, nowMs: NOW };
    const why = (r: ContributionPeriodRecord, id: string, positions = PLAN.positions, nowMs = at) => row(run(r, positions, nowMs), id)?.action?.disabledReason ?? "open";
    const goldDone = markGoldBoughtInApp(never, spend), solDone = markSolBoughtInApp(never, spend);
    const got = [why(sentWith("a"), "sol"), why(markSolSwapSent(never, spend), "paxg"), why(goldDone, "sol"), why(solDone, "paxg"),
      why(goldDone, "sol", [sol(16470), usdc(13920), ...paxg(0.0222)]), why(goldDone, "sol", PLAN.positions, NOW + SOL_SWAP_CONFIRM_WINDOW_MS + 1000)].join("|");
    return got === [WAIT, WAIT, UPDATE, UPDATE, "open", "open"].join("|") || got;
  });
  await add("GT-52: A NEW MONTH HAS BEGUN WHILE PAXG IS ON ITS WAY — last month's SOL cannot be bought any more, and its button says what comes next (\"yes idea 1 sounds good\", 2026-12-29); before the new month, and once that purchase is finished, the words of GT-51", () => {
    const never = recOf(run(PLAN.record)), jan = Date.parse("2027-01-01T00:00:10Z");
    const sent = { ...sentWith("a"), goldSwapAttempt: { ...sentWith("a").goldSwapAttempt!, sentAtMs: jan - 15_000 } };
    const why = (r: ContributionPeriodRecord, nowMs: number) => row(run(r, PLAN.positions, nowMs), "sol")?.action?.disabledReason ?? "open";
    const got = [why(sent, jan - 11_000), why(sent, jan), why(markGoldBoughtInApp(never, { walletUsdcRawBefore: USDC_BEFORE, nowMs: jan - 15_000 }), jan)].join("|");
    return got === "Your other purchase is still being confirmed.|Your next plan opens once your PAXG purchase is confirmed.|Updating your balance. This can take up to 3 minutes." || got;
  });
  return checks;
}
