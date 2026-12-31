/**
 * RWA BELOW ITS TARGET WITH NO CONTRIBUTION (2026-12-28, goldTopUpSuggestion.ts): the "Buy PAXG" card and the card that asks
 * for a monthly contribution — who sees which, the amount, the money it must never take, the memory of a purchase already
 * sent, and the transaction server's check that no PAXG was bought meanwhile. The switches are on here only through the
 * scopes made for fixtures. Round figures, no network, no real wallet address.
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { goldSellBlockedFrom } from "../tokenCheck/useGoldSellBlocked";
import type { TokenCheckFacts } from "../tokenCheck/tokenCheckContracts";
import { DCA_GOLD_LIMIT_INFO, DCA_GOLD_UNAVAILABLE_REASON } from "../../state/approvedCopy";
import type { SavedGoal } from "../../types/goal";
import type { WalletPosition } from "../../wallet/walletPosition";
import { APPROVED_GOLD_MINT, GOLD_TOP_UP_RECORD, withGoldClass } from "../../wallet/goldClass";
import { GOLD_FIXTURE_ROWS } from "./goldClass.fixtures";
import { DEMO_GOAL } from "../demoContributionScenario";
import { withGoldPurchaseButton } from "../swapQuote/goldPurchaseSwapRule";
import { fetchSwapQuoteComparison, type SwapQuoteClientResult } from "../swapQuote/swapQuoteClient";
import type { SwapActionContext } from "../swapQuote/swapQuoteContracts";
import { isGoldPurchaseRefusal, isGoldPurchaseRefused, noteGoldPurchaseQuote, resetGoldPurchaseRefused } from "../goldPurchaseRefused";
import { createSwapQuoteHandler } from "../../server/swapQuote/httpHandler";
import { DCA_GOLD_ACTION_ID } from "../dcaReview";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { GOLD_ADD_CONTRIBUTION_SUGGESTION_ID, GOLD_TOP_UP_SUGGESTION_ID, buildGoldTopUpCard, decideGoldTopUp, goldTopUpSwapAction } from "../goldTopUpSuggestion";
import type { RebalanceRwaMeasurement } from "../rebalanceAssessment";
import { clearGoldSaleSent, getGoldSaleSent, goldTopUpEnded, goldTopUpKey, goldTopUpRefused, goldTopUpSentFrom, goldTopUpUnsettled, markGoldSaleSent } from "../goldSaleSent";
import { endGoldTopUp, forgetGoldTopUpsSent, noteGoldTopUpSent } from "../goldPurchaseSent";
import { newestWalletReadAt, noteWalletReadAt } from "../contributionPeriodStore";
import { simulateAndVerifyValue, type SimulationRpc } from "../swapExecution/executionSimulation";
import { type ContributionPeriodRecord, GOLD_SWAP_UNCLEAR_MS, SOL_SWAP_CONFIRM_WINDOW_MS } from "../contributionSchedule";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const { sol, usdc, paxg: paxgRow } = GOLD_FIXTURE_ROWS;
const paxg = (tokens: number, priced = true): WalletPosition => paxgRow(true, tokens, priced);
const ON = { ...DEMO_GOAL, rwa_opt_in: true, monthly_saving_goal: null } as SavedGoal;
const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };

type Extra = Partial<Parameters<typeof deriveRailSuggestions>[0]>;
const rail = (goal: SavedGoal, positions: WalletPosition[], more: Extra = {}, on = true) => withGoldClass(on, () => withGoldPurchaseButton(on, () => deriveRailSuggestions({
  positions, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE,
  targetGeneratedAt: NOW, contributionSchedule: { nowMs: NOW, record: null }, ...more,
})));
type Rail = ReturnType<typeof rail>;
const buyCard = (r: Rail) => r.cards.find((c) => c.id === GOLD_TOP_UP_SUGGESTION_ID);
const askCard = (r: Rail) => r.cards.find((c) => c.id === GOLD_ADD_CONTRIBUTION_SUGGESTION_ID);
const which = (r: Rail) => (buyCard(r) ? "buy" : askCard(r) ? "ask" : "none");
const legOf = (r: Rail) => { const a = r.swapActionById?.[GOLD_TOP_UP_SUGGESTION_ID]; return a?.status === "ready" ? a.legs[0] : undefined; };

const RWA: RebalanceRwaMeasurement = { goldPriced: true, goldValueUsd: 360, currentRwaPct: 1, targetRwaPct: 4, recommendedRwaUsd: 1080, recommendedRwaPct: 4, recommendedStableUsd: 10400, rwaShareOfUsd: 27000, monthlyPlanMayBuyGold: true } as unknown as RebalanceRwaMeasurement;
const decide = (o: Partial<Parameters<typeof decideGoldTopUp>[0]> = {}) => decideGoldTopUp({
  goal: ON, rwa: RWA, bufferTargetUsd: 3000, stableUsd: 20000, planReservedUsd: 0, planGoldOpenUsd: 0, walletUsdcAboveBufferUsd: 9000, rebalanceShows: false, purchaseOnItsWay: false, ...o,
});
const amountOf = (o: Parameters<typeof decide>[0] = {}) => { const d = decide(o); return d == null ? "none" : d.kind === "buy" ? `${d.amountUsd}${d.reaches ? " full" : ""}` : "ask"; };

export async function runGoldTopUpFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = async (name: string, fn: () => boolean | string | Promise<boolean | string>) => {
    try { const r = await fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  await add("TU-1: THE AMOUNT — the least of the wallet's USDC above the buffer, the stablecoins above their target, the room to the RWA target and $500; whole dollars down; under $10 the other card; never past the target", () => {
    const got = [amountOf(), amountOf({ walletUsdcAboveBufferUsd: 240.9 }), amountOf({ stableUsd: 10400 + 72.5 }), amountOf({ rwa: { ...RWA, goldValueUsd: 900 } }), amountOf({ walletUsdcAboveBufferUsd: 10 }), amountOf({ walletUsdcAboveBufferUsd: 9.99 }), amountOf({ stableUsd: 10400 }), amountOf({ stableUsd: 100 }), amountOf({ rwa: { ...RWA, goldValueUsd: 1071 } }), amountOf({ bufferTargetUsd: 19850 })];
    return got.join() === "500,240,72,180 full,10,ask,ask,ask,none,150" || got.join();
  });
  await add("TU-2: WHO SEES NEITHER — no RWA target, PAXG with no price or the buffer short (the plan's own flag), an unknown wallet amount, a Rebalance card that can be acted on, a purchase on its way; a user WITH a contribution sees the purchase too (owner, 2026-12-28: GOLD_THREE_PART_RECORD) but never the card that asks for a contribution", () => {
    const none: Array<[string, Parameters<typeof decide>[0]]> = [
      ["no target", { rwa: null }], ["no stablecoin figure", { rwa: { ...RWA, recommendedStableUsd: null } }], ["no buffer", { bufferTargetUsd: null }],
      ["flag off", { rwa: { ...RWA, monthlyPlanMayBuyGold: false } }], ["wallet unknown", { walletUsdcAboveBufferUsd: null }], ["rebalance", { rebalanceShows: true }], ["on its way", { purchaseOnItsWay: true }],
    ];
    for (const [label, o] of none) if (amountOf(o) !== "none") return `${label}: ${amountOf(o)}`;
    const monthly = { ...ON, monthly_saving_goal: 100 } as SavedGoal, occasional = { ...ON, contribution_frequency: "occasional" } as SavedGoal;
    const withPlan = [amountOf({ goal: monthly }), amountOf({ goal: occasional }), amountOf({ goal: monthly, stableUsd: 100 }), amountOf({ goal: occasional, stableUsd: 100 }), amountOf({ goal: null }), amountOf({ goal: null, stableUsd: 100 })];
    if (withPlan.join() !== "500,500,none,none,500,none") return `with a contribution: ${withPlan.join()}`;
    // What the contribution has spoken for is not above the stablecoin target ($9,600 above it here), and the PAXG it is still to buy is not room ($720 here).
    const beside = [amountOf({ goal: monthly, planReservedUsd: 9400 }), amountOf({ goal: monthly, planReservedUsd: 9595 }), amountOf({ goal: monthly, planGoldOpenUsd: 300 }), amountOf({ goal: monthly, planGoldOpenUsd: 715 })];
    if (beside.join() !== "200,none,420,none") return `beside the plan: ${beside.join()}`;
    return amountOf({ goal: { ...ON, monthly_saving_goal: 0 } as SavedGoal }) === "500" || "a goal of $0 counts as a contribution";
  });
  await add("TU-3: THE WORDS — both approved sentences; the ending changes only when the target is reached; a share that rounds to the target is not written as equal to it", () => {
    const text = (o: Parameters<typeof decide>[0]) => buildGoldTopUpCard(decide(o), NOW)?.descriptionOverride;
    const near = buildGoldTopUpCard({ kind: "contribution", rwa: { ...RWA, goldValueUsd: 1069 } }, NOW)?.descriptionOverride;
    return (text({ walletUsdcAboveBufferUsd: 240 }) === "RWA makes up 1.3% of your portfolio, below your 4.0% target. Swap $240 of USDC to PAXG to move closer to your target."
      && text({ rwa: { ...RWA, goldValueUsd: 900 } }) === "RWA makes up 3.3% of your portfolio, below your 4.0% target. Swap $180 of USDC to PAXG to reach your target."
      && text({ stableUsd: 0 }) === "RWA makes up 1.3% of your portfolio, below your 4.0% target. Add a monthly contribution to your goal so your plan can buy PAXG."
      && near?.startsWith("RWA makes up 3.9% of your portfolio, below your 4.0% target.") === true) || `${text({ walletUsdcAboveBufferUsd: 240 })} | ${near}`;
  });
  const total = 27000, wallet = (stable: number, gold = 0.1) => [sol(total - stable - gold * 3600), usdc(stable), ...(gold > 0 ? [paxg(gold)] : [])];
  await add("TU-3b: WHY IT IS $500 (owner, 2026-12-28: \"add it to the Buy PAXG review too\") — the review's Send box explains it, in the plan's own words, only when the limit made the amount smaller: not under $500, not at exactly $500", () => {
    const sendOf = (o: Parameters<typeof decide>[0]) => buildGoldTopUpCard(decide(o), NOW)?.reviewDetails?.metrics.find((m) => m.label === "Send");
    const capped = sendOf({}), under = sendOf({ walletUsdcAboveBufferUsd: 240 }), exact = sendOf({ walletUsdcAboveBufferUsd: 500 });
    return (capped?.subValue === "$500" && capped.tooltip === DCA_GOLD_LIMIT_INFO.replace("{max}", "$500") && under?.subValue === "$240" && under.tooltip === undefined && exact?.subValue === "$500" && exact.tooltip === undefined) || JSON.stringify([capped, under, exact]);
  });
  await add("TU-4: IN THE RAIL — with spare USDC the purchase shows, can be reviewed, and its swap is USDC to PAXG for the card's amount, marked as the plan's purchase and carrying the PAXG the wallet held; without it the other card, not actionable and with no review", () => {
    const r = rail(ON, wallet(10500)), card = buyCard(r), leg = legOf(r);
    if (which(r) !== "buy" || !card || !leg) return `${which(r)}: ${r.cards.map((c) => c.id)}`;
    const usd = Number(leg.inputAmountRaw) / 1e6;
    if (!(usd >= 10 && usd <= 500 && Number.isInteger(usd)) || !card.description.includes(`Swap $${usd.toLocaleString("en-US")} of USDC to PAXG`) || leg.outputAsset.mint !== APPROVED_GOLD_MINT || leg.suggestionCategory !== "dca" || leg.outputHeldAtMostRaw !== "100000") return `${usd} ${JSON.stringify(leg)}`;
    const rows = r.reviewDetailsById[GOLD_TOP_UP_SUGGESTION_ID]?.metrics.map((m) => m.label).join();
    if (rows !== "Send,Current RWA allocation,RWA allocation after swap" || askCard(r)) return `rows ${rows}`;
    const s = rail(ON, wallet(9000)), ask = askCard(s);
    return (which(s) === "ask" && ask?.is_top_pick !== true && ask?.cta.label === "Review Goal" && s.reviewDetailsById[GOLD_ADD_CONTRIBUTION_SUGGESTION_ID] === undefined && s.swapActionById?.[GOLD_TOP_UP_SUGGESTION_ID] === undefined) || `${which(s)} ${JSON.stringify(ask)}`;
  });
  await add("TU-5: THE SAFETY BUFFER AND THE STABLECOIN TARGET ARE NEVER TOUCHED — for forty wallets what is left covers the buffer and the target the Dashboard card then shows, a purchase not cut short ends AT that target (no second, smaller one), and RWA never passes its own", () => {
    let bought = 0, exact = 0;
    for (let i = 0; i < 40; i += 1) {
      const stable = 8000 + i * 150, gold = (i % 5) * 0.05, r = rail(ON, wallet(stable, gold)), leg = legOf(r), m = r.rwaMeasurement;
      if (!leg || !m || m.recommendedRwaUsd == null) continue;
      bought += 1;
      const usd = Number(leg.inputAmountRaw) / 1e6;
      const next = rail(ON, [sol(total - stable - gold * 3600), usdc(stable - usd), paxg(gold + usd / 3600)]);
      // USDC to PAXG stays in the whole, so the stablecoin target on screen does not move.
      const targetAfter = m.recommendedStableUsd ?? NaN;
      if (!(stable - usd >= targetAfter - 0.01)) return `${stable}/${gold}: ${stable - usd} left, target ${targetAfter}`;
      if (stable - usd - targetAfter < 1) { exact += 1; if (which(next) === "buy") return `${stable}/${gold}: asked again`; }
      if (stable - usd < 3000 || m.goldValueUsd + usd > m.recommendedRwaUsd + 0.01) return `${stable}/${gold}: ${usd}`;
    }
    return (bought >= 10 && exact >= 1) || `${bought} purchases, ${exact} to the target`;
  });
  await add("TU-6: NOBODY ELSE — with the switches off, with RWA off, on an incomplete wallet read, while the month's record is still being read, and with the Safety Buffer short neither card shows", () => {
    const ps = wallet(10500), short = [sol(16470), usdc(1500), paxg(0.05)];
    const got = [rail(ON, ps, {}, false), rail({ ...ON, rwa_opt_in: false }, ps), rail(ON, ps, { walletReadPartial: true }), rail(ON, ps, { contributionPeriodPending: true, contributionSchedule: undefined }), rail(ON, short)].map(which);
    return got.every((x) => x === "none") || got.join();
  });
  await add("TU-11: \"CAN'T SELL\" PAUSES EVERY PAXG PURCHASE (owner, 2026-12-28: \"yes, pause PAXG purchases while Can't sell shows\") — neither card; the plan's PAXG part reads as not available, its button is disabled, it can be skipped, and there is no swap for it; SOL is bought as before; only the sale test itself pauses and only it lifts the pause (free sources, 2026-12-29): no answer, an answer without PAXG, a record whose sale test gave no answer and \"it sold\" do not start it; a failed read or an unanswered sale test does not end it", () => {
    const ps = wallet(10500), monthly = { ...ON, monthly_saving_goal: 1000 } as SavedGoal;
    const row = (r: Rail, id: string) => Object.values(r.dcaReviewById ?? {})[0]?.legs.find((l) => l.targetId === id);
    const blocked = rail(monthly, [sol(5400), usdc(8000)], { goldSellBlocked: true }), open = rail(monthly, [sol(5400), usdc(8000)]);
    const b = row(blocked, "paxg"), o = row(open, "paxg");
    if (which(rail(ON, ps)) !== "buy" || which(rail(ON, ps, { goldSellBlocked: true })) !== "none" || which(rail(ON, wallet(9000), { goldSellBlocked: true })) !== "none") return "the cards";
    if (which(blocked) !== "none" || !b || !o || o.action?.disabledReason !== undefined || b.action?.disabledReason !== "PAXG purchases are paused because it can\u2019t be sold right now." || b.skip == null) return JSON.stringify({ b, o });
    if (JSON.stringify(blocked.swapActionById ?? {}).includes(APPROVED_GOLD_MINT) || JSON.stringify(row(blocked, "sol")) !== JSON.stringify(row(open, "sol"))) return "a PAXG swap is left, or SOL changed";
    const says = (honeypot: boolean | null) => new Map([[APPROVED_GOLD_MINT as string, { honeypot } as unknown as TokenCheckFacts]]);
    const got = [goldSellBlockedFrom(says(true), false), goldSellBlockedFrom(says(false), true), goldSellBlockedFrom(says(null), true), goldSellBlockedFrom(null, false), goldSellBlockedFrom(null, true), goldSellBlockedFrom(new Map(), false), goldSellBlockedFrom(says(null), false)];
    return (got.join() === "true,false,true,false,true,false,false" && /useGoldSellBlocked\(isGoldPurchaseButtonEnabled\(\) && goal\?\.rwa_opt_in === true && !loading/.test(src("suggestions/useRailSuggestions.ts"))) || got.join();
  });
  await add("TU-7: A PURCHASE ALREADY SENT — settled when PAXG is up and the USDC gone; given up after the confirmation window, or a day when the USDC is gone; with no read, six minutes; a review opened before it is refused; kept apart from the sale's record", () => {
    const sent = { sentAtMs: NOW, walletPaxgRawBefore: "100000", amountRaw: "240000000", walletUsdcRawBefore: "1000000000" };
    const at = (p: string, u: string, ms: number) => goldTopUpUnsettled(sent, { paxgRaw: p, usdcRaw: u, readAtMs: NOW + ms }, NOW + ms);
    const w = SOL_SWAP_CONFIRM_WINDOW_MS, day = GOLD_SWAP_UNCLEAR_MS;
    const got = [at("166000", "760000000", 1000), at("100000", "1000000000", w - 1), at("100000", "1000000000", w), at("100000", "760000000", w), at("100000", "760000000", day), at("166000", "1000000000", 1000), goldTopUpUnsettled(sent, null, NOW + 1), goldTopUpUnsettled(sent, null, NOW + 2 * w), goldTopUpUnsettled(null, null, NOW)];
    if (got.join() !== "false,true,false,true,false,true,true,false,false") return got.join();
    const done = { paxgRaw: "166000", usdcRaw: "760000000", readAtMs: NOW + 1000 };
    if (!goldTopUpRefused(sent, { readAtMs: NOW - 1 }, done, NOW + 2000) || goldTopUpRefused(sent, { readAtMs: NOW + 1000 }, done, NOW + 2000)) return "refusal";
    // Seen to have ended, then the money moves on: never on its way again. Time or an older read alone never says it ended.
    const back = { paxgRaw: "100000", usdcRaw: "1000000000", readAtMs: NOW + w }, ended = { ...sent, settled: true as const }, later = { paxgRaw: "100000", usdcRaw: "0", readAtMs: NOW + 2 * w };
    if (!goldTopUpEnded(sent, done, NOW + 2000) || !goldTopUpEnded(sent, back, NOW + w) || goldTopUpEnded(sent, null, NOW + 9 * w) || goldTopUpEnded(sent, { ...back, readAtMs: NOW - 1 }, NOW + 9 * w) || goldTopUpEnded(ended, done, NOW + 2000)) return "ended";
    if (!goldTopUpUnsettled(sent, later, NOW + 2 * w) || goldTopUpUnsettled(ended, later, NOW + 2 * w) || !goldTopUpRefused(ended, { readAtMs: NOW - 1 }, later, NOW + 2 * w)) return "settled is not kept";
    markGoldSaleSent(goldTopUpKey("TU7"), ended);
    if (getGoldSaleSent(goldTopUpKey("TU7"))?.settled !== true) return "settled is not stored";
    markGoldSaleSent(goldTopUpKey("TU7"), sent);
    const kept = JSON.stringify(getGoldSaleSent(goldTopUpKey("TU7"))) === JSON.stringify(sent) && getGoldSaleSent("TU7") === null && goldTopUpKey(null) === null;
    clearGoldSaleSent(goldTopUpKey("TU7"));
    return (kept && getGoldSaleSent(goldTopUpKey("TU7")) === null) || "memory";
  });
  await add("TU-8: THE SERVER REFUSES WHEN THE WALLET HOLDS MORE PAXG THAN THE CARD KNEW — before simulating; the same amount or less passes; not asked, not checked", async () => {
    let simulated = 0;
    const rpc: SimulationRpc = { async getLookupTable() { return { addresses: [] }; }, async getOutputBalanceRaw() { return 100_000n; }, async simulateOutputBalanceRaw() { simulated += 1; return { err: null, afterRaw: 166_000n }; }, async getFeeLamports() { return 5_000n; } } as unknown as SimulationRpc;
    const run = async (held?: bigint) => { const r = await simulateAndVerifyValue({ transaction: "", takerPublicKey: "", outputMint: APPROVED_GOLD_MINT, promisedMinimumRaw: "60000", lookupTableAddresses: [], ...(held !== undefined ? { outputHeldAtMostRaw: held } : {}) } as unknown as Parameters<typeof simulateAndVerifyValue>[0], rpc); return `${r.ok ? "ok" : r.reason} ${simulated}`; };
    const got = [await run(99_999n), await run(100_000n), await run(200_000n), await run()];
    // PAXG in a second account counts too, as it does in the app's own figure; unreadable → refused.
    rpc.getOutputHeldTotalRaw = async () => 183_000n;
    const all = [await run(100_000n), await run(183_000n)];
    rpc.getOutputHeldTotalRaw = async () => { throw new Error("x"); };
    all.push(await run(183_000n), await run());
    if (all.join() !== "output_already_held 3,ok 4,simulation_failed 4,ok 5") return all.join();
    return got.join() === "output_already_held 0,ok 1,ok 2,ok 3" || got.join();
  });
  await add("TU-10: ONLY ON FIGURES THE APP TRUSTS, AND NOT HELD BY AN OLD MONTH — a holding whose value is unknown: neither card; last week's SOL purchase, sent and never settled, with no contribution any more: the card shows once the wallet was read long after it, and waits while it is recent", () => {
    const odd = { ...sol(100), id: "x", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1000000", uiAmount: 1, decimals: 6, priceUsd: undefined, valueUsd: undefined } as unknown as WalletPosition;
    if (which(rail(ON, [...wallet(10500), odd])) !== "none") return "an unknown value";
    const old = (sentAtMs: number) => {
      const from = Date.parse("2026-11-01T00:00:00Z");
      return { schemaVersion: 1, status: "active", periodId: "monthly:2026-11-01", frequency: "monthly", dueAtMs: from, nextDueAtMs: Date.parse("2026-12-01T00:00:00Z"), contributionUsd: 1000, legs: [{ targetId: "sol", usd: 1000 }], baseline: { walletUsdcRaw: "10500000000", manualBtc: null, manualEth: null }, openedAtMs: from, solSwapAttempt: { sentAtMs, walletUsdcRawBefore: "10500000000", usd: 1000 } } as unknown as ContributionPeriodRecord;
    };
    const at = (sentAtMs: number) => which(rail(ON, wallet(10500), { contributionSchedule: { nowMs: NOW, record: old(sentAtMs) } }));
    const got = [at(NOW - 7 * 86_400_000), at(NOW - 5_000)];
    return got.join() === "buy,none" || got.join();
  });
  await add("TU-9: WIRING — the amount held goes to the server only when the leg carries it, the server takes digits only and only on a PAXG purchase; Review Goal opens the Goal page from every page; the record keeps the owner's words", () => {
    const rl = src("components/RealWalletSuggestionsRail.tsx"), h = src("server/swapExecution/executionHandler.ts"), c = src("suggestions/swapExecution/swapExecutionClient.ts");
    const pages = ["DashboardPage", "PortfolioPage", "DemoDashboardPage", "DemoPortfolioPage"].filter((p) => !/<RealWalletSuggestionsRail[^]*?onNavigate=\{onNavigate\}/.test(src(`pages/${p}.tsx`)));
    const plain = goldTopUpSwapAction(100, "5", new Date(NOW).toISOString());
    return (!rl || (/if \(GOAL_PAGE_CARD_TYPES\.has\(card\.type\)\) \{ onNavigate\?\.\("goal"\); return; \}/.test(rl) && pages.length === 0
      && /outputHeldAtMostRaw !== undefined \?/.test(c) && /goldPurchase != null \? b\.outputHeldAtMostRaw/.test(h) && /\^\[0-9\]\{1,30\}\$/.test(h)
      && plain.status === "ready" && plain.legs[0].outputHeldAtMostRaw === "5" && GOLD_TOP_UP_RECORD.ownerWords.includes("yes, build both now, wording ok"))) || `wiring ${pages}`;
  });
  await add("TU-10: READ AGAINST READ, NEVER THIS COMPUTER'S CLOCK (review, 2026-12-30; as the sale, SL-31) — the purchase keeps the stamp of the newest wallet read known when it was sent; with the browser's clock 5 minutes ahead, 5 minutes behind or right, a \"Buy PAXG\" review opened from that read or an older one is refused and one opened from a newer read is not (ahead, every review was refused for 5 minutes; behind, the same PAXG could be bought twice); a read taken 10 seconds after the sending, nothing moved yet, does not end the wait nor mark it ended; once the chain says that it landed, only a read a minute newer than the newest one known then is believed without the amounts; a record without the stamps is judged as before; storage keeps them", () => {
    const R0 = NOW, MIN = 60_000, W = SOL_SWAP_CONFIRM_WINDOW_MS, SENT = R0 + 30_000; // server time: the review's read, a newer one 20 s later, the purchase at 30 s
    const read = (paxgRaw: string, usdcRaw: string, serverMs: number) => ({ paxgRaw, usdcRaw, readAtMs: serverMs });
    const done = read("166000", "760000000", SENT + 10_000), nothingYet = read("100000", "1000000000", SENT + 10_000);
    for (const skew of [5 * MIN, -5 * MIN, 0]) {
      const sent = goldTopUpSentFrom("240000000", read("100000", "1000000000", R0), { readAtMs: R0 + 20_000 }, SENT + skew), now = (serverMs: number) => serverMs + skew;
      if (sent.readAtMs !== R0 + 20_000 || sent.sentAtMs !== SENT + skew || sent.walletPaxgRawBefore !== "100000" || sent.walletUsdcRawBefore !== "1000000000" || sent.amountRaw !== "240000000") return `the record (${skew}): ${JSON.stringify(sent)}`;
      const got = [R0 - MIN, R0, R0 + 20_000, R0 + 20_001, done.readAtMs].map((from) => goldTopUpRefused(sent, { readAtMs: from }, done, now(done.readAtMs))).join();
      if (got !== "true,true,true,false,false") return `refusal, clock ${skew / MIN} min: ${got}`;
      // On its way: not given up by a read taken before the window can be over, and not written down as ended by it.
      if (!goldTopUpUnsettled(sent, nothingYet, now(nothingYet.readAtMs)) || goldTopUpEnded(sent, nothingYet, now(nothingYet.readAtMs)) || !goldTopUpRefused(sent, { readAtMs: nothingYet.readAtMs }, nothingYet, now(nothingYet.readAtMs))) return `given up early, clock ${skew / MIN} min`;
      const late = SENT + Math.max(skew, 0) + W;
      if (goldTopUpUnsettled(sent, read("100000", "1000000000", late), now(late)) || !goldTopUpEnded(sent, read("100000", "1000000000", late), now(late))) return `never given up, clock ${skew / MIN} min`;
      // The chain says that it landed, 12 s after the sending; the newest read known then was taken 2 s before.
      forgetGoldTopUpsSent("TU10"); markGoldSaleSent(goldTopUpKey("TU10"), sent); noteGoldTopUpSent("TU10", { signature: "t", lastValidBlockHeight: 7 }, sent.sentAtMs);
      endGoldTopUp("TU10", "t", "landed", SENT + 12_000 + skew, SENT + 10_000);
      const landed = getGoldSaleSent(goldTopUpKey("TU10"));
      if (landed?.landedAtMs !== SENT + 12_000 + skew || landed.landedReadAtMs !== SENT + 10_000 || landed.readAtMs !== sent.readAtMs) return `landed, the record (${skew}): ${JSON.stringify(landed)}`;
      if (!goldTopUpUnsettled(landed, nothingYet, now(SENT + 13_000)) || goldTopUpEnded(landed, nothingYet, now(SENT + 13_000))) return `landed, and an older read was believed, clock ${skew / MIN} min`;
      const shown = SENT + 12_000 + Math.max(skew, 0) + MIN;
      if (goldTopUpUnsettled(landed, done, now(SENT + 13_000)) || goldTopUpUnsettled(landed, read("0", "0", shown), now(shown))) return `landed, never shown, clock ${skew / MIN} min`;
    }
    clearGoldSaleSent(goldTopUpKey("TU10")); forgetGoldTopUpsSent("TU10");
    // No read known: no stamp, judged by the sending time as before (TU-7).
    const blind = goldTopUpSentFrom("240000000", read("100000", "1000000000", 0), null, SENT);
    if ("readAtMs" in blind || !goldTopUpRefused(blind, { readAtMs: SENT - 1 }, done, SENT + 20_000) || goldTopUpRefused(blind, { readAtMs: done.readAtMs }, done, SENT + 20_000)) return "an old record";
    const kept = { ...blind, readAtMs: R0, landedAtMs: SENT + 5, landedReadAtMs: R0 + 5 };
    markGoldSaleSent(goldTopUpKey("TU10"), kept); const stored = getGoldSaleSent(goldTopUpKey("TU10")), back = stored?.readAtMs === R0 && stored.landedAtMs === SENT + 5 && stored.landedReadAtMs === R0 + 5 && stored.walletUsdcRawBefore === "1000000000";
    markGoldSaleSent(goldTopUpKey("TU10"), { ...blind, landedReadAtMs: Number.NaN }); const bad = JSON.stringify(getGoldSaleSent(goldTopUpKey("TU10"))) === JSON.stringify(blind);
    clearGoldSaleSent(goldTopUpKey("TU10"));
    if (!back || !bad) return `storage: ${back} ${bad}`;
    // The watch tells endGoldTopUp the newest read the rail has reported for this wallet.
    noteWalletReadAt("TU10w", R0 + 7); noteWalletReadAt("TU10w", R0 + 3);
    if (newestWalletReadAt("TU10w") !== R0 + 7 || newestWalletReadAt("TU10-none") !== undefined || newestWalletReadAt(null) !== undefined) return "the newest read known";
    const rl = src("components/RealWalletSuggestionsRail.tsx"), watch = src("suggestions/goldPurchaseSent.ts");
    return (/markGoldSaleSent\(topUpKey, goldTopUpSentFrom\(leg\.inputAmountRaw, from, topUpRead\(\), topUpSentAtRef\.current, sentOnReadClock\(rail\?\.goldTopUpScope, topUpSentAtRef\.current\)\)\);/.test(rl)
      && /endGoldTopUp\(scope, sent\.signature, end, Date\.now\(\), newestWalletReadAt\(scope\)\)/.test(watch)) || "the wiring";
  });

  await add("TU-12: OUR QUOTE SERVER REFUSES THE PAXG PURCHASE (2026-12-30, pre-release audit; no new wording) \u2014 THE REAL QUOTE SERVER with GOLD_DCA_EXECUTION_ENABLED unset, asked by THE REAL BROWSER CLIENT for the plan's own $40 PAXG swap and for the \"Buy PAXG\" card's: HTTP 422 pair_not_approved, no provider asked, and the client says so (`serverRefused`). That refusal is remembered for the visit, and the rail then reads PAXG exactly as with the purchase button switched off, to the character: the plan's row disabled with \"PAXG can\u2019t be bought right now.\", Skip beside it, no PAXG swap prepared, SOL's row unchanged, and no \"Buy PAXG\" card. ONLY THAT REFUSAL: a failed call, 429, 500, 503, a 422 that says something else or cannot be read, a 400 pair_not_approved, an answer with no route, and a pair_not_approved for a request the rule would not allow anyway (over $500, another category, another pair) leave everything as it was. The server's rail is not told and does not change", async () => {
    const ps = wallet(10500), monthly = { ...ON, monthly_saving_goal: 1000 } as SavedGoal, planWallet = [sol(5400), usdc(8000)];
    const row = (r: Rail, id: string) => Object.values(r.dcaReviewById ?? {})[0]?.legs.find((l) => l.targetId === id);
    const open = rail(monthly, planWallet), cardOpen = rail(ON, ps);
    const planSwap = open.swapActionById?.[DCA_GOLD_ACTION_ID], planLeg = planSwap?.status === "ready" ? planSwap.legs[0] : undefined, cardLeg = legOf(cardOpen);
    if (!planLeg || !cardLeg || which(cardOpen) !== "buy" || row(open, "paxg")?.action?.disabledReason !== undefined || row(open, "paxg")?.skip != null) return `before: ${JSON.stringify({ planLeg, cardLeg, row: row(open, "paxg") })}`;
    // The real server, the purchase's own switch unset (every other setting on), behind the real client.
    let providersAsked = 0;
    const server = (value: string | undefined) => createSwapQuoteHandler({
      now: () => NOW, env: (k) => (k === "GOLD_DCA_EXECUTION_ENABLED" ? value : "true"),
      providers: { jupiter: { providerId: "jupiter", async quoteExactIn() { providersAsked += 1; return { kind: "no_route", latencyMs: 1 }; } }, raydium: { providerId: "raydium", async quoteExactIn() { providersAsked += 1; return { kind: "no_route", latencyMs: 1 }; } } },
      priceSource: { sourceId: "fixture", async getUsdPrice() { return null; } }, liquiditySource: { sourceId: "fixture", async getPoolLiquidity() { return null; } },
    });
    const through = (handler: ReturnType<typeof server>) => (async (_url: string, init: { body: string }) => { const r = await withGoldClass(true, () => handler({ method: "POST", ...JSON.parse(init.body) })); return { ok: r.status === 200, status: r.status, json: async () => r.body }; }) as unknown as typeof fetch;
    const reply = (status: number, body?: unknown) => (async () => ({ ok: status === 200, status, json: async () => { if (body === undefined) throw new Error("not JSON"); return body; } })) as unknown as typeof fetch;
    const ask = (leg: SwapActionContext, fetchImpl: typeof fetch) => fetchSwapQuoteComparison(leg, { fetchImpl, apiBase: "" });
    const refusedPlan = await ask(planLeg, through(server(undefined))), refusedCard = await ask(cardLeg, through(server(undefined)));
    for (const r of [refusedPlan, refusedCard]) if (JSON.stringify(r) !== JSON.stringify({ ok: false, error: "http_error", serverRefused: "pair_not_approved" })) return `the refusal: ${JSON.stringify(r)}`;
    if (providersAsked !== 0 || !withGoldClass(true, () => isGoldPurchaseRefusal(planLeg, refusedPlan) && isGoldPurchaseRefusal(cardLeg, refusedCard))) return `asked ${providersAsked}, or not read as the refusal`;
    // Everything that is NOT that refusal.
    const noRoute = await ask(planLeg, through(server("true")));
    const others: Array<[string, SwapActionContext, SwapQuoteClientResult]> = [
      ["the call failed", planLeg, await ask(planLeg, (async () => { throw new Error("fetch failed"); }) as unknown as typeof fetch)],
      ["429", planLeg, await ask(planLeg, reply(429, { error: "rate_limited" }))], ["500", planLeg, await ask(planLeg, reply(500, { error: "internal" }))], ["503", planLeg, await ask(planLeg, reply(503, { error: "pair_not_approved" }))],
      ["422, another word", planLeg, await ask(planLeg, reply(422, { error: "invalid_mint" }))], ["422, unreadable", planLeg, await ask(planLeg, reply(422))], ["400 pair_not_approved", planLeg, await ask(planLeg, reply(400, { error: "pair_not_approved" }))],
      ["500 pair_not_approved", planLeg, await ask(planLeg, reply(500, { error: "pair_not_approved" }))], ["the switch on, nobody routes it", planLeg, noRoute],
      // The server's real refusals of requests the rule does not allow whatever the switch says: they say nothing about the switch.
      ["over $500", { ...planLeg, inputAmountRaw: "500000001" }, await ask({ ...planLeg, inputAmountRaw: "500000001" }, through(server("true")))],
      ["another category", { ...planLeg, suggestionCategory: "rebalance" }, await ask({ ...planLeg, suggestionCategory: "rebalance" }, through(server("true")))],
      ["another pair", { ...planLeg, outputAsset: { ...planLeg.outputAsset, mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re" } }, await ask({ ...planLeg, outputAsset: { ...planLeg.outputAsset, mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re" } }, through(server("true")))],
    ];
    if (!noRoute.ok && noRoute.error === "http_error") return `with the switch on the server still refused: ${JSON.stringify(noRoute)}`;
    if (others.slice(9).some(([, , r]) => r.ok || r.serverRefused !== "pair_not_approved")) return `not the server's own refusals: ${JSON.stringify(others.slice(9).map(([w, , r]) => [w, r]))}`;
    resetGoldPurchaseRefused();
    for (const [what, leg, r] of others) {
      withGoldClass(true, () => noteGoldPurchaseQuote(leg, r));
      if (isGoldPurchaseRefused() || withGoldClass(true, () => isGoldPurchaseRefusal(leg, r)) || (what !== "over $500" && what !== "another category" && what !== "another pair" && !r.ok && r.serverRefused !== undefined)) return `${what} was read as the refusal: ${JSON.stringify(r)}`;
    }
    if (others.length !== 12) return "not every other answer was tried";
    // The refusal is seen: remembered, once, and it stays.
    let told = 0;
    withGoldClass(true, () => noteGoldPurchaseQuote(cardLeg, refusedCard));
    if (!isGoldPurchaseRefused()) return "the refusal was not remembered";
    withGoldClass(true, () => noteGoldPurchaseQuote(planLeg, noRoute)); told += isGoldPurchaseRefused() ? 1 : 0;
    resetGoldPurchaseRefused();
    if (told !== 1 || isGoldPurchaseRefused()) return "the memory did not stay, or could not be cleared for the next check";
    // What the rail then shows: the purchase button switched off, to the character.
    const off = (goal: SavedGoal, positions: WalletPosition[]) => withGoldClass(true, () => withGoldPurchaseButton(false, () => deriveRailSuggestions({ positions, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW, contributionSchedule: { nowMs: NOW, record: null } })));
    const refused = rail(monthly, planWallet, { goldPurchaseRefused: true }), cardRefused = rail(ON, ps, { goldPurchaseRefused: true });
    const b = row(refused, "paxg");
    if (!b || b.state !== "open" || b.action?.label !== "Swap USDC for PAXG" || b.action.disabledReason !== DCA_GOLD_UNAVAILABLE_REASON || DCA_GOLD_UNAVAILABLE_REASON !== "PAXG can\u2019t be bought right now." || b.skip?.kind !== "skip" || b.skip.label !== "Skip" || b.note !== "") return `the row: ${JSON.stringify(b)}`;
    if (refused.swapActionById?.[DCA_GOLD_ACTION_ID] !== undefined || JSON.stringify(refused.swapActionById ?? {}).includes(APPROVED_GOLD_MINT) || JSON.stringify(row(refused, "sol")) !== JSON.stringify(row(open, "sol"))) return "a PAXG swap is left, or SOL's row changed";
    if (which(cardRefused) !== "none" || which(rail(monthly, planWallet, { goldPurchaseRefused: true })) !== "none" || legOf(cardRefused) !== undefined) return `the card: ${which(cardRefused)}`;
    const same = (x: Rail, y: Rail) => JSON.stringify([x.cards, x.dcaReviewById, x.contributionReviewById, Object.keys(x.swapActionById ?? {})]) === JSON.stringify([y.cards, y.dcaReviewById, y.contributionReviewById, Object.keys(y.swapActionById ?? {})]);
    if (!same(refused, off(monthly, planWallet)) || !same(cardRefused, off(ON, ps))) return "not the rail of the purchase button switched off";
    // Not told (the server's rail, and every browser before the refusal): nothing changes. With the button already off: nothing more.
    if (!same(rail(monthly, planWallet, { goldPurchaseRefused: false }), open) || !same(rail(ON, ps, {}), cardOpen) || !same(rail(monthly, planWallet, { goldPurchaseRefused: true }, false), rail(monthly, planWallet, {}, false))) return "the rail changed without the refusal";
    const railSrc = src("suggestions/useRailSuggestions.ts"), life = src("components/swapQuote/useSwapQuoteComparison.ts"), host = src("components/RealWalletSuggestionsRail.tsx"), client = src("suggestions/swapQuote/swapQuoteClient.ts"), store = src("suggestions/goldPurchaseRefused.ts");
    return (railSrc.includes("  const goldPurchaseOn = isGoldPurchaseButtonEnabled() && args.goldPurchaseRefused !== true;\n") && railSrc.includes("goldMeasure?.monthlyPlanMayBuyGold === true && goldPurchaseOn && walletPaxgRaw != null") && railSrc.includes("  const goldTopUp = goldPurchaseOn && args.goldSellBlocked !== true")
      && railSrc.includes("  const goldPurchaseRefused = useGoldPurchaseRefused();\n") && railSrc.includes("    ...(goldPurchaseRefused ? { goldPurchaseRefused } : {}),\n")
      // The server's copy of the rail is cut at the hook: nothing above it may read the browser's memory.
      && !railSrc.slice(0, railSrc.indexOf("export function useRailSuggestions(")).replace(/^import [^\n]*\n/gm, "").includes("useGoldPurchaseRefused") && !/isGoldPurchaseRefused|noteGoldPurchaseQuote/.test(railSrc)
      && (!life || (life.match(/const fetcher: SwapQuoteFetcher = noting\(opts\.fetcher \?\? fetchSwapQuoteComparison\);/g) ?? []).length === 2 && life.includes("  noteGoldPurchaseQuote(leg, result);\n") && !/[^(]opts\.fetcher \?\? fetchSwapQuoteComparison;/.test(life))
      && (!host || host.includes("      if (step.kind === \"paxg\" && isGoldPurchaseRefused()) { setDcaBusy(null); return; }\n") && host.includes("      if (card.id === GOLD_TOP_UP_SUGGESTION_ID && isGoldPurchaseRefused()) return;\n"))
      && client.includes("      if (res.status === 422) {\n") && client.includes("(refusal as { error?: unknown }).error === \"pair_not_approved\") return { ok: false, error: \"http_error\", serverRefused: \"pair_not_approved\" };")
      && !/localStorage|sessionStorage|indexedDB|document\.cookie/.test(store)) || "the wiring";
  });

  return checks;
}
