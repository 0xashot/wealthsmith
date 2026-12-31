/**
 * The RWA target, stage 5 — THE PAXG PART OF THE MONTHLY PLAN, for a user WITH an RWA target only: how much
 * (suggestions/goldPlanPolicy.ts), the period record (contributionSchedule.ts), the card, the review and "Skip PAXG", the
 * line under the Dashboard bars, and the quote lane for USDC -> PAXG (swapQuote/goldPurchaseSwapRule.ts).
 *
 * THE GOLD CLASS, THE PURCHASE BUTTON AND THE SERVER'S SWITCH ARE ALL OFF IN THE PRODUCT; they are on here only through
 * the scopes made for fixtures. The purchase itself is GT-* (goldTrade.fixtures.ts); RP-20 checks that nothing can buy with the server's switch off.
 *
 * The rail checks run the real rail (pages/rwaPlanTestingScenarios.ts, the gallery's own wallets). Round fixture figures
 * (PAXG $3,600, SOL $150), not quotes — except RP-19, which replays two quotes recorded on 2026-12-22
 * (tools/paxg-build-prep-2026-12-22/purchase-path-records). No network. No real wallet address.
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { APPROVED_GOLD_MINT, GOLD_RWA_FIFTH_ANSWERS_RECORD, GOLD_SOL_FIRST_RECORD, GOLD_CLASS_ENABLED, GOLD_PLAN_STAGE5_RECORD, GOLD_RWA_ANSWERS_RECORD, RWA_ALLOCATION_CARD_RECORD, validateGoldPlanStage5Record, validateGoldRwaAnswersRecord, validateGoldPlanKeepsCryptoRecord, withGoldClass, GOLD_SMALLEST_PURCHASE_RECORD, GOLD_PLAN_KEEPS_CRYPTO_RECORD } from "../../wallet/goldClass";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";
import { DEMO_GOAL } from "../demoContributionScenario";
import { DCA_GOLD_KEEPS_CRYPTO_INFO, DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO } from "../../state/approvedCopy";
import { computeContributionAllocationSplit } from "../contributionAllocationSplit";
import { GOLD_PLAN_MAX_PURCHASE_USD, GOLD_PLAN_MIN_PURCHASE_USD, decideGoldPart, goldAddedUpBefore, goldLeftOutWhy, goldPartAtLimit, goldPartBesideCrypto, goldPartKeepingCrypto, splitWithGoldPart } from "../goldPlanPolicy";
import {
  contributionPeriodProgress, markLegCompleted, markSolSwapSent, mergeContributionPeriodRecords, parseContributionPeriodRecord, periodCompleted, periodNeedsReopening, periodSplitMoved, reconcileWithRemote, skipGoldPart, unskipGoldPart,
  type ContributionPeriodRecord,
} from "../contributionSchedule";
import { getContributionPeriodRecord, recordGoldPartSkipped, recordGoldPartUnskipped, replaceContributionPeriodRecord } from "../contributionPeriodStore";
import { buildGetUsdcSuggestion, computeDcaUsdcFunding, dcaCanUseWalletUsdc } from "../dcaUsdcFunding";
import { buildDcaReview, DCA_GOLD_ACTION_ID, goldKeptPartsAreSeveral, goldKeptPartsToSay, goldKeptPartToName, withDcaPartsDone, withDcaReviewPaused, type DcaReview } from "../dcaReview";
import { deriveRwaAllocationCard } from "../rwaAllocationCard";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { classifySwapPair } from "../swapQuote/swapPairRegistry";
import { withGoldSaleSuggestion } from "../swapQuote/goldSaleSwapRule";
import { GOLD_PURCHASE_BUTTON_ENABLED, GOLD_PURCHASE_LANE_POLICY, goldPurchaseAllowance, isGoldDcaExecutionEnabled, isGoldPurchaseButtonEnabled, withGoldPurchaseButton } from "../swapQuote/goldPurchaseSwapRule";
import { createSwapQuoteHandler } from "../../server/swapQuote/httpHandler";
import { createSwapExecuteHandler } from "../../server/swapExecution/executionHandler";
import { jupiterQuoteClient } from "../../server/swapQuote/jupiterQuoteClient";
import type { SwapQuoteComparisonAssessment } from "../swapQuote/swapQuoteContracts";
import { RWA_PLAN_SCENARIOS, finishedNovember, runRwaPlanRail, type RwaPlanStateKey } from "../../pages/rwaPlanTestingScenarios";
import { rwaGalleryPaxg as paxg, rwaGallerySol as sol, rwaGalleryUsdc as usdc } from "../../pages/rwaTargetTestingScenarios";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const OPTED_IN: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
const DEC = Date.parse("2026-12-07T10:00:00Z");
/** Large enough that neither the Safety Buffer nor the target is near. */
const LARGE = [sol(500_000), usdc(300_000)];

const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };
type Rail = ReturnType<typeof runRwaPlanRail>;
const run = (goal: SavedGoal, positions: WalletPosition[], record: ContributionPeriodRecord | null = null, nowMs = DEC, purchaseButton = false): Rail => runRwaPlanRail({ goal, positions, purchaseButton }, record, nowMs);
const rec = (r: Rail) => r.contributionPeriod?.record ?? null;
const legsText = (r: ContributionPeriodRecord | null) => (r ? r.legs.map((l) => `${l.targetId} ${l.usd}`).join(", ") : "none");
const legUsd = (r: ContributionPeriodRecord | null, id: string) => r?.legs.find((l) => l.targetId === id)?.usd ?? 0;
const reviewOf = (r: Rail): DcaReview | undefined => Object.values(r.dcaReviewById ?? {})[0];
/** Every open part done, the way each is done. */
const finish = (r: ContributionPeriodRecord): ContributionPeriodRecord => r.legs.reduce((acc, l) => markLegCompleted(acc, l.targetId, l.targetId === "usdc" ? "usdc_arrived" : "in_app_swap", r.openedAtMs), r);
const scenario = (key: RwaPlanStateKey) => {
  const sc = RWA_PLAN_SCENARIOS.find((s) => s.key === key);
  if (!sc) throw new Error(`no gallery case ${key}`);
  return { sc, rail: runRwaPlanRail(sc, sc.record) };
};

/** Recorded 2026-12-22 (buy_100.json, buy_500.json), shortened to the fields our client reads. Jupiter's prices of the same minutes. */
const GLDX = "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re";
const recordedQuote = (inAmount: string, midAmount: string, outAmount: string, minimum: string) => ({
  inputMint: USDC, inAmount, outputMint: APPROVED_GOLD_MINT, outAmount, otherAmountThreshold: minimum, swapMode: "ExactIn", slippageBps: 50, platformFee: null, priceImpactPct: "0",
  routePlan: [
    { swapInfo: { ammKey: "5tGLudhm9pHtqbtfymvdarbD59AyMyYimXXwbFfzETV9", label: "Whirlpool", inputMint: USDC, outputMint: GLDX, inAmount, outAmount: midAmount }, percent: 100 },
    { swapInfo: { ammKey: "FVPtVD8MxN3bU9f8rFyMeyACrYNx31gagRRHKDLwQ2i9", label: "Whirlpool", inputMint: GLDX, outputMint: APPROVED_GOLD_MINT, inAmount: midAmount, outAmount }, percent: 100 },
  ],
});
const RECORDED: Record<string, unknown> = { "100000000": recordedQuote("100000000", "30279465", "27883", "27744"), "500000000": recordedQuote("500000000", "151386759", "139403", "138706") };
const RECORDED_PRICES: Record<string, number> = { [APPROVED_GOLD_MINT]: 3599.5042752446684, [USDC]: 0.999705162967104 };

export async function runRwaPlanFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = async (name: string, fn: () => boolean | string | Promise<boolean | string>) => {
    try { const r = await fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  // ---------------- How much ----------------
  await add("RP-1: \"yes, use the share rule\" and decision 4 (\"A\") — WHOLE ENGINE, every risk level x time horizon x goal: a $5,000 contribution puts exactly the approved share into PAXG, off the top, and the parts still add up to $5,000; a cell of 0 has no PAXG part and no trace of one", () => {
    // Written out by hand: 6 Months, 1 Year, 2 Years, 5 Years, 10+ Years, Not Sure Yet — in dollars of $5,000.
    const want: Record<string, number[]> = { very_low: [0, 0, 50, 100, 100, 50], low: [0, 0, 75, 150, 150, 75], medium: [0, 0, 100, 200, 200, 100], high: [0, 0, 125, 250, 250, 125], very_high: [0, 0, 125, 250, 250, 125] };
    const big: Record<string, number[]> = { very_low: [0, 0, 0, 50, 50, 0], low: [0, 0, 0, 75, 75, 0], medium: [0, 0, 0, 100, 100, 0], high: [0, 0, 0, 125, 125, 0], very_high: [0, 0, 0, 125, 125, 0] };
    const timelines = ["6_months", "1_year", "2_years", "5_years", "10_plus_years", "not_sure_yet"];
    for (const [goal, table] of [["build_long_term_wealth", want], ["save_for_big_purchase", big]] as const) {
      for (const [risk, row] of Object.entries(table)) {
        for (let i = 0; i < timelines.length; i++) {
          const r = rec(run({ ...OPTED_IN, risk_tolerance: risk, timeline: timelines[i], financial_goal: goal, monthly_saving_goal: 5000 }, LARGE));
          const at = `${goal} / ${risk} / ${timelines[i]}`;
          if (!r) return `${at}: no plan`;
          if (legUsd(r, "paxg") !== row[i]) return `${at}: PAXG $${legUsd(r, "paxg")}, not $${row[i]}`;
          if (r.legs.reduce((s, l) => s + l.usd, 0) !== 5000) return `${at}: the parts add up to something else: ${legsText(r)}`;
          if (row[i] === 0 && (r.goldPlan !== undefined || r.legs.some((l) => l.targetId === "paxg"))) return `${at}: a cell of 0 left a trace: ${JSON.stringify(r)}`;
        }
      }
    }
    return true;
  });
  await add("RP-2: the worked examples he was shown (recommendation.md, section 4), to the dollar: Medium $1,000 — month 1 gold $40, SOL $574, USDC $386 (since 2026-12-25; it was none until $50); $80 waiting and added up: gold $80, SOL $550, USDC $370. Very High $3,000 — gold $150, SOL $2,209, USDC $641", () => {
    const split = (C: number, cryptoPct: number, sharePct: number, before: number) => {
      // On target, so new money splits in the target's own proportion.
      const s = splitWithGoldPart({ totalUsd: 1_000_000, stableUsd: 1_000_000 * (1 - cryptoPct / 100), monthlyContributionUsd: C, targetCryptoPct: cryptoPct, riskLevel: "medium" }, decideGoldPart({ sharePct, contributionUsd: C, addedUpBeforeUsd: before, mayBuy: true, roomUsd: 1e9 }));
      return ["paxg", "sol", "usdc"].map((id) => s?.legs.find((l) => l.targetId === id)?.usd ?? 0).join("/");
    };
    const got = [split(1000, 59.8, 4, 0), split(1000, 59.8, 4, 40), split(3000, 77.5, 5, 0)];
    return got.join(" ") === "40/574/386 80/550/370 150/2209/641" || got.join(" ");
  });
  await add("RP-3: \"buy PAXG every month\" (2026-12-25), from $10 — WHOLE ENGINE: $1,000 at 4% buys $40 in every month; a share under $10 adds up to it: $300 at 2% is $6, so every second month buys $12", () => {
    const months = (goal: SavedGoal): string => {
      let stored: ContributionPeriodRecord | null = null;
      const bought: number[] = [];
      for (let m = 0; m < 6; m++) {
        const r = rec(run(goal, LARGE, stored, Date.UTC(2026, m, 5)));
        if (!r) return `month ${m + 1}: no plan`;
        bought.push(legUsd(r, "paxg"));
        stored = finish(r);
      }
      return bought.join(",");
    };
    const got = [months(OPTED_IN), months({ ...OPTED_IN, timeline: "2_years", monthly_saving_goal: 300 })].join(" ");
    return (got === "40,40,40,40,40,40 0,12,0,12,0,12" && GOLD_PLAN_MIN_PURCHASE_USD === GOLD_SMALLEST_PURCHASE_RECORD.smallestPurchaseUsd && GOLD_SMALLEST_PURCHASE_RECORD.checkedCostPct.every((c) => c.total < 0.5)) || got;
  });
  await add("RP-4: \"$500 per purchase\" — 5% of $15,000 is $750 and $500 is bought; the other $14,500 splits as before; nothing of the $250 is carried on (PROPOSED); amounts are rounded down, in whole dollars, or cents when the contribution has cents", () => {
    const { rail } = scenario("purchase_limit");
    const r = rec(rail);
    if (!r) return "no plan";
    const part = (C: number, share: number, before = 0, room = 1e9) => decideGoldPart({ sharePct: share, contributionUsd: C, addedUpBeforeUsd: before, mayBuy: true, roomUsd: room }).buyUsd;
    return (legUsd(r, "paxg") === 500 && r.legs.reduce((s, l) => s + l.usd, 0) === 15000 && GOLD_PLAN_MAX_PURCHASE_USD === 500 && goldAddedUpBefore(finish(r), "monthly:2027-01-01") === 0
      && part(1333, 4) === 53 && part(1333.33, 4) === 53.33 && part(10_000, 5) === 500 && part(10_020, 5) === 500 && part(249, 4) === 0 && part(250, 4) === 10) || legsText(r);
  });
  await add("RP-4b: WHY IT IS $500 (owner, 2026-12-28) — the icon shows beside the PAXG amount only when the limit made it smaller: not at 4% of $1,000, not when the share is exactly $500, not when the target cut it, and not once it is bought", () => {
    const { sc, rail } = scenario("purchase_limit");
    const row = (r: Rail) => reviewOf(r)?.legs.find((l) => l.targetId === "paxg");
    const capped = row(rail), normal = row(run(OPTED_IN, LARGE));
    const exact = row(run({ ...sc.goal, monthly_saving_goal: 10_000 }, sc.positions));
    const bought = row(run(sc.goal, sc.positions, markLegCompleted(rec(rail)!, "paxg", "in_app_swap", DEC)));
    const ahead = withDcaPartsDone(reviewOf(rail)!, ["paxg"]).legs.find((l) => l.targetId === "paxg");
    const others = reviewOf(rail)!.legs.filter((l) => l.targetId !== "paxg");
    const m = { sharePct: 5, beforeUsd: 0, ownUsd: 750 };
    return (capped?.amountText === "$500" && !!capped.amountInfo && !/[{}]/.test(capped.amountInfo.label + capped.amountInfo.text) && capped.amountInfo.text.includes("$500")
      && normal?.amountText === "$40" && !normal.amountInfo && exact?.amountText === "$500" && !exact.amountInfo && bought?.state === "done" && !bought.amountInfo && !!ahead && !ahead.amountInfo
      && others.every((l) => !l.amountInfo) && goldPartAtLimit(500, m) && !goldPartAtLimit(320, m) && !goldPartAtLimit(500, null)) || JSON.stringify([capped, normal, exact, bought]);
  });
  await add("RP-5: \"stop at the target\", at the CARD'S buffer-first figure (\"Yes\", e.g. $123) — at 4.0% of $27,000 nothing is bought although $80 has added up; on $5,000 with $144 held nothing is bought although $144 is under the plain 4%; the last purchase is cut to what is missing, and a gap under $10 is not bought (PROPOSED)", () => {
    const reached = rec(scenario("target_reached").rail), small = rec(scenario("small_portfolio_stop").rail);
    // $27,000 at 4%: the target is $1,080. 0.28 PAXG = $1,008 leaves $72; 0.298 = $1,072.80 leaves $7.20.
    const nearly = rec(run(OPTED_IN, [sol(16470), usdc(9522), ...paxg(0.28)], finishedNovember({ beforeUsd: 60, ownUsd: 40 })));
    const nearer = rec(run(OPTED_IN, [sol(16470), usdc(9457.2), ...paxg(0.298)], finishedNovember({ beforeUsd: 60, ownUsd: 40 })));
    if (!reached || !small || !nearly || !nearer) return "no plan";
    return (legUsd(reached, "paxg") === 0 && legUsd(small, "paxg") === 0 && legUsd(nearly, "paxg") === 72 && legUsd(nearer, "paxg") === 0
      // Nothing adds up while it may not be bought; what had added up waits. Amended 2026-12-24: the same with less than the smallest purchase to go (it went on adding up).
      && JSON.stringify(reached.goldPlan) === JSON.stringify({ sharePct: 4, beforeUsd: 80, ownUsd: 0 }) && JSON.stringify(small.goldPlan) === JSON.stringify(reached.goldPlan)
      && nearer.goldPlan?.beforeUsd === 100 && nearer.goldPlan.ownUsd === 0) || [reached, small, nearly, nearer].map((r) => `${legsText(r)} ${JSON.stringify(r.goldPlan)}`).join(" | ");
  });
  await add("RP-6: \"no gold is bought while the buffer is incomplete\" — SOL $16,470 + USDC $1,500 against a $3,000 Safety Buffer: no plan card, no PAXG, and last month's record (its $80) is left alone; with the buffer complete the same user's plan buys $120 (the $80 and this month's $40)", () => {
    const { sc, rail } = scenario("buffer_incomplete");
    const complete = rec(run(sc.goal, [sol(16470), usdc(14000)], sc.record));
    return (rec(rail) === null && rail.contributionPeriod?.changed === false && rail.contributionPeriod.blockers.includes("safety_buffer_not_fully_funded") && !rail.cards.some((c) => c.type === "dca_buy")
      && !/PAXG/.test(JSON.stringify({ c: rail.cards, r: rail.dcaReviewById ?? null })) && legUsd(complete, "paxg") === 120) || `${legsText(complete)} ${JSON.stringify(rail.contributionPeriod)}`;
  });
  await add("RP-7: PAXG WITH NO PRICE (\"agree on both\") — no PAXG part, nothing adds up, the $80 waits; the plan is the one the same wallet has without the PAXG", () => {
    const { sc, rail } = scenario("unpriced");
    const r = rec(rail), without = rec(run(DEMO_GOAL, [sol(16470), usdc(9450)]));
    return (legUsd(r, "paxg") === 0 && legsText(r) === legsText(without) && legsText(r) !== "none" && JSON.stringify(r?.goldPlan) === JSON.stringify({ sharePct: 4, beforeUsd: 80, ownUsd: 0 }) && sc.record !== null) || `${legsText(r)} | ${legsText(without)}`;
  });
  await add("RP-7b: THE REVIEW SAYS SO (owner, 2026-12-28: \"yes, build the grey PAXG row, wording ok\") — a \"—\" row beside the plan's own parts; it promises PAXG only until something is bought or USDC arrives; not with a price, no PAXG, RWA off, or a share too small for a purchase", () => {
    const held = [sol(16470), usdc(9450)], noPrice = [...held, ...paxg(0.15, false)], priced = [...held, ...paxg(0.15)];
    const full = "We couldn\u2019t load the PAXG price, so PAXG isn\u2019t in this plan. If the price comes back before you buy anything, PAXG will be added.", short = full.slice(0, full.indexOf(" If "));
    const first = run(OPTED_IN, noPrice), record = rec(first)!, row = (r: Rail) => reviewOf(r)?.leftOut;
    const back = run(OPTED_IN, priced, record), lost = run(OPTED_IN, noPrice, rec(run(OPTED_IN, priced)));
    const sold = markLegCompleted(record, "sol", "in_app_swap", DEC), bought = run(OPTED_IN, noPrice, sold), boughtBack = run(OPTED_IN, priced, sold);
    const added = run(OPTED_IN, [sol(16470), usdc(9550), ...paxg(0.15, false)], record), addedBack = run(OPTED_IN, [sol(16470), usdc(9550), ...paxg(0.15)], record);
    const review = reviewOf(first)!;
    const none = [run(OPTED_IN, held), run(OPTED_IN, priced), back, boughtBack, run(DEMO_GOAL, noPrice), run({ ...OPTED_IN, monthly_saving_goal: 200 }, noPrice)];
    const small = run({ ...OPTED_IN, monthly_saving_goal: 200 }, noPrice, finishedNovember({ beforeUsd: 0, ownUsd: 8 }));
    return (row(first)?.info.text === full && row(first)?.amountText === "—" && review.legs.every((l) => l.targetId !== "paxg") && review.legs.length === record.legs.length
      && row(lost)?.info.text === full && legUsd(rec(back), "paxg") === 40 && row(small)?.info.text === full
      && row(bought)?.info.text === short && legUsd(rec(boughtBack), "paxg") === 0 && row(added)?.info.text === short && legUsd(rec(addedBack), "paxg") === 0
      && withDcaPartsDone(review, ["sol"]).leftOut?.info.text === short && !withDcaReviewPaused(review, "other").leftOut && none.every((r) => reviewOf(r) != null && !row(r)))
      || JSON.stringify([[first, lost, back, small, bought, boughtBack, added, addedBack].map((r) => [legsText(rec(r)), row(r)?.info.text]), none.map((r) => [reviewOf(r) != null, row(r)?.info.text])]);
  });
  await add("RP-7c: THE GREY ROW SAYS WHY PAXG IS NOT IN THE PLAN (owner, 2026-12-29: \"yes, build the grey row for both, wording ok\") — a share under $10; RWA switched on after something was bought; not once PAXG has a part, the plan is finished, RWA is at its target or off, or its amounts can still change; and when they are fixed with nothing bought (\"yes, add the row for both situations, wording ok\")", () => {
    const held = [sol(16470), usdc(9450)], small = { ...OPTED_IN, monthly_saving_goal: 200 }, smallOff = { ...DEMO_GOAL, monthly_saving_goal: 200 };
    const text = (part: string) => `PAXG\u2019s part is ${part}, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.`, NEXT = "You already bought part of this plan, so its amounts can\u2019t change. PAXG will join your next plan.", STARTED = "This plan has already started, so its amounts can\u2019t change. PAXG will join your next plan.";
    const row = (r: Rail) => reviewOf(r)?.leftOut?.info.text ?? (reviewOf(r) ? "no row" : "no review");
    // BTC typed in by hand: bought elsewhere and recorded, while SOL is left.
    const BTC = { id: "manual-btc", source: "wallet", type: "token", symbol: "BTC", name: "BTC", amount: "0.0033", uiAmount: 0.0033, decimals: 8, priceUsd: 90000, valueUsd: 297, detection: "manual_entry" } as unknown as WalletPosition;
    const withBtc = (g: SavedGoal, positions: WalletPosition[], r: ContributionPeriodRecord | null = null): Rail => runRwaPlanRail({ goal: g, positions, external: [BTC] }, r, DEC);
    const off = rec(withBtc(DEMO_GOAL, held))!, offBtc = markLegCompleted(off, "btc", "manual_entry", DEC), low = [sol(14000), usdc(9450)], offSmall = rec(withBtc(smallOff, low))!;
    const all = (r: ContributionPeriodRecord) => r.legs.reduce((x, l) => markLegCompleted(x, l.targetId, "in_app_swap", DEC), r);
    const got = {
      small: row(run(small, held)), cents: row(run({ ...small, monthly_saving_goal: 230 }, held)), addsUp: row(run({ ...small, monthly_saving_goal: 100 }, held, finishedNovember({ beforeUsd: 0, ownUsd: 4 }))),
      joins: row(run(small, held, finishedNovember({ beforeUsd: 0, ownUsd: 8 }))), switchedOnSmall: row(withBtc(small, low, offSmall)), smallBought: row(withBtc(small, low, markLegCompleted(offSmall, "btc", "manual_entry", DEC))),
      late: row(withBtc(OPTED_IN, held, offBtc)), lowered: row(withBtc(small, held, offBtc)), early: row(withBtc(OPTED_IN, held, off)), usdcAdded: row(withBtc(OPTED_IN, [sol(16470), usdc(9950)], off)), solSent: row(withBtc(OPTED_IN, held, markSolSwapSent(off, { walletUsdcRawBefore: "9450000000", nowMs: DEC }))), finished: row(withBtc(OPTED_IN, held, all(off))),
      off: row(withBtc(DEMO_GOAL, held, offBtc)), atTarget: row(withBtc(OPTED_IN, [...held, ...paxg(1.2)], offBtc)), smallAtTarget: row(run(small, [...held, ...paxg(1.2)])),
    };
    const want = { small: text("$8"), cents: text("$9.20"), addsUp: text("$8"), joins: "no row", switchedOnSmall: text("$8"), smallBought: text("$8"), late: NEXT, lowered: text("$8"), early: "no row", usdcAdded: STARTED, solSent: STARTED, finished: "no row", off: "no row", atTarget: "no row", smallAtTarget: "no row" };
    const review = reviewOf(withBtc(OPTED_IN, held, offBtc));
    const ahead = review && withDcaPartsDone(review, review.legs.filter((l) => l.state !== "done").map((l) => l.targetId));
    return (JSON.stringify(got) === JSON.stringify(want) && ahead?.completed === true && ahead.leftOut === undefined) || JSON.stringify(got);
  });
  await add("RP-8: THE REST SPLITS EXACTLY AS BEFORE — with a PAXG part, the other parts are to the dollar the split of (contribution - PAXG part) with no gold in it: SOL only, SOL + BTC + ETH, over and short of target, a contribution with cents; and with no part the very same split comes back", () => {
    const bases = [{ totalUsd: 100_000, stableUsd: 36_500 }, { totalUsd: 100_000, stableUsd: 35_900 }, { totalUsd: 100_000, stableUsd: 60_000 }, { totalUsd: 100_000, stableUsd: 5_000 }];
    for (const base of bases) for (const C of [1000, 2500, 1234.56]) for (const held of [[], ["btc", "eth"], ["btc"]]) {
      const args = { ...base, monthlyContributionUsd: C, targetCryptoPct: 63.5, heldGrowthTargetIds: held, riskLevel: "medium" };
      const part = decideGoldPart({ sharePct: 4, contributionUsd: C, addedUpBeforeUsd: 60, mayBuy: true, roomUsd: 1e9 });
      // (Since 2026-12-30 the part may be cut so that BTC, ETH and SOL keep their $50: the rest is then the split of what PAXG left, RP-9c.)
      const mine = splitWithGoldPart(args, part), boughtUsd = mine?.legs.find((l) => l.targetId === "paxg")?.usd ?? 0, rest = computeContributionAllocationSplit({ ...args, monthlyContributionUsd: Math.round((C - boughtUsd) * 100) / 100 });
      if (!mine || !rest || !(part.buyUsd >= 50) || !(boughtUsd >= 10) || boughtUsd > part.buyUsd) return "no split";
      const others = mine.legs.filter((l) => l.targetId !== "paxg");
      if (JSON.stringify(others) !== JSON.stringify(rest.legs)) return `${JSON.stringify(base)} $${C}: ${JSON.stringify(others)} is not ${JSON.stringify(rest.legs)}`;
      if (Math.round(mine.legs.reduce((s, l) => s + l.usd, 0) * 100) !== Math.round(C * 100) || mine.contributionUsd !== C) return `$${C}: does not add up`;
      if (JSON.stringify(splitWithGoldPart(args, null)) !== JSON.stringify(computeContributionAllocationSplit(args)) || JSON.stringify(splitWithGoldPart(args, { ...part, buyUsd: 0 })) !== JSON.stringify(computeContributionAllocationSplit(args))) return "no part changed the split";
    }
    return true;
  });
  await add("RP-9: THE REST UNDER $50 — DECIDED 2026-12-30 (\"Keeps its $50\"): $90 with $50 added up was PAXG $50 + USDC $40 and no SOL; now SOL $50 + PAXG $40. STILL PROPOSED, and unchanged: with no crypto part to keep (crypto far over its target, so the plan buys none) the rest is kept in USDC — PAXG $50, USDC $40; an unusable portfolio still gives no split", () => {
    const args = { totalUsd: 100_000, stableUsd: 36_500, monthlyContributionUsd: 90, targetCryptoPct: 63.5, riskLevel: "medium" };
    const part = decideGoldPart({ sharePct: 4, contributionUsd: 90, addedUpBeforeUsd: 46.4, mayBuy: true, roomUsd: 1e9 });
    const s = splitWithGoldPart(args, part), over = splitWithGoldPart({ ...args, stableUsd: 5_000 }, part);
    return (JSON.stringify(s?.legs) === JSON.stringify([{ targetId: "sol", usd: 50, applies: true }, { targetId: "paxg", usd: 40, applies: true }])
      && JSON.stringify(over?.legs) === JSON.stringify([{ targetId: "paxg", usd: 50, applies: true }, { targetId: "usdc", usd: 40, applies: true }]) && splitWithGoldPart({ ...args, totalUsd: 0 }, part) === null) || JSON.stringify([s?.legs, over?.legs]);
  });
  await add("RP-9b: \"Keeps its $50\" (owner, 2026-12-30) — THE TABLE THE OWNER WAS SHOWN, to the dollar: $55 at 4% with nothing added up → SOL $55 (the share is $2.20); with $8.80 added up → SOL $55 and NO PAXG ($11 could not be bought); 100% crypto, 5%, $8 added up: $59 → SOL $59, no PAXG ($10); $60 → SOL $50 + PAXG $10 (cut from $11); $80 → SOL $68 + PAXG $12; $100 → SOL $87 + PAXG $13; $110 with a USDC part (47% crypto, 4%): SOL $52 + USDC $58, no PAXG ($12) — beside it USDC alone would have been left; at 50% crypto SOL is still bought beside PAXG, so nothing changes: SOL $98 + PAXG $12", () => {
    const row = (C: number, cryptoPct: number, sharePct: number, before: number) => {
      const args = { totalUsd: 1_000_000, stableUsd: 1_000_000 * (1 - cryptoPct / 100), monthlyContributionUsd: C, targetCryptoPct: cryptoPct, riskLevel: "medium" };
      const part = decideGoldPart({ sharePct, contributionUsd: C, addedUpBeforeUsd: before, mayBuy: true, roomUsd: 1e9 }), out = goldPartBesideCrypto(args, part).leftOut;
      return `${splitWithGoldPart(args, part)?.legs.map((l) => `${l.targetId} ${l.usd}`).join(" + ")}${out ? ` (left out ${out.partUsd} for ${out.forIds.join()})` : ""}`;
    };
    const got = [row(55, 59.8, 4, 0), row(55, 59.8, 4, 8.8), row(59, 100, 5, 8), row(60, 100, 5, 8), row(80, 100, 5, 8), row(100, 100, 5, 8), row(110, 47, 4, 8), row(110, 50, 4, 8)];
    const want = ["sol 55", "sol 55 (left out 11 for sol)", "sol 59 (left out 10 for sol)", "sol 50 + paxg 10", "sol 68 + paxg 12", "sol 87 + paxg 13", "usdc 58 + sol 52 (left out 12 for sol)", "sol 98 + paxg 12"];
    return JSON.stringify(got) === JSON.stringify(want) || JSON.stringify(got);
  });
  await add("RP-9c: \"Keeps its $50\" CHANGES NOTHING WHERE NO CRYPTO PART DROPPED OUT — over 4 portfolios x 11 contributions ($40 to $1,234.56) x SOL / SOL+BTC / SOL+BTC+ETH x 3 amounts added up, against the rule as it stood until 2026-12-30 (written out here): wherever that split still bought every crypto part the plan buys without PAXG, the split is the very same; everywhere else every such part is bought again, the parts add up to the contribution, and PAXG gets $10 or more, never more than its part, or nothing; BTC dropping out is reported as BTC, never as SOL", () => {
    type Args = Parameters<typeof computeContributionAllocationSplit>[0];
    const before30 = (args: Args, buyUsd: number) => {
      const plain = computeContributionAllocationSplit(args);
      if (!plain || !(buyUsd > 0)) return plain;
      const restUsd = Math.round((args.monthlyContributionUsd - buyUsd) * 100) / 100, tiny = restUsd < 50;
      const rest = tiny ? null : computeContributionAllocationSplit({ ...args, monthlyContributionUsd: restUsd });
      if (!tiny && !rest) return null;
      const legs = [...(rest ? rest.legs : restUsd > 0 ? [{ targetId: "usdc" as const, usd: restUsd, applies: true }] : []), { targetId: "paxg" as const, usd: buyUsd, applies: true }];
      return { ...plain, legs: legs.sort((a, b) => b.usd - a.usd), cryptoUsd: rest ? rest.cryptoUsd : 0, usdcUsd: rest ? rest.usdcUsd : restUsd, growthSubAllocated: rest ? rest.growthSubAllocated : false };
    };
    let same = 0, changed = 0, btcOnly = 0;
    for (const base of [{ totalUsd: 100_000, stableUsd: 36_500 }, { totalUsd: 100_000, stableUsd: 52_000 }, { totalUsd: 100_000, stableUsd: 60_000 }, { totalUsd: 100_000, stableUsd: 5_000 }])
      for (const C of [40, 55, 59, 60, 61.5, 90, 110, 140, 180, 250, 1234.56]) for (const held of [[], ["btc"], ["btc", "eth"]]) for (const added of [0, 8.8, 60]) {
        const args = { ...base, monthlyContributionUsd: C, targetCryptoPct: 63.5, heldGrowthTargetIds: held, riskLevel: "medium" }, at = `${JSON.stringify(base)} $${C} ${held.join()} +${added}`;
        const part = decideGoldPart({ sharePct: 4, contributionUsd: C, addedUpBeforeUsd: added, mayBuy: true, roomUsd: 1e9 });
        const plain = computeContributionAllocationSplit(args), was = before30(args, part.buyUsd), now = splitWithGoldPart(args, part), out = goldPartBesideCrypto(args, part);
        if (!plain || !was || !now) return `${at}: no split`;
        const crypto = plain.legs.filter((l) => l.applies && l.targetId !== "usdc").map((l) => l.targetId);
        const bought = (s: typeof now, id: string) => s.legs.some((l) => l.targetId === id && l.applies);
        if (crypto.every((id) => bought(was, id))) { same++; if (JSON.stringify(now) !== JSON.stringify(was) || out.leftOut != null || out.buyUsd !== part.buyUsd) return `${at}: changed with nothing dropped: ${JSON.stringify(now.legs)} was ${JSON.stringify(was.legs)}`; continue; }
        changed++;
        const gold = now.legs.find((l) => l.targetId === "paxg")?.usd ?? 0;
        if (!crypto.every((id) => bought(now, id))) return `${at}: a crypto part is still dropped: ${JSON.stringify(now.legs)}`;
        if (Math.round(now.legs.reduce((sum, l) => sum + l.usd, 0) * 100) !== Math.round(C * 100)) return `${at}: does not add up`;
        if (gold !== out.buyUsd || gold > part.buyUsd || (gold > 0 && gold < GOLD_PLAN_MIN_PURCHASE_USD) || (gold === 0) !== (out.leftOut != null)) return `${at}: PAXG ${gold} of ${part.buyUsd}`;
        if (gold === 0 && (JSON.stringify(now) !== JSON.stringify(plain) || out.leftOut?.partUsd !== part.buyUsd || out.leftOut.forIds.length === 0 || !out.leftOut.forIds.every((id) => crypto.includes(id)))) return `${at}: left out wrongly: ${JSON.stringify(out)}`;
        if (out.leftOut && !out.leftOut.forIds.includes("sol")) btcOnly++;
      }
    return (same > 250 && changed >= 20 && btcOnly > 0) || `same ${same}, changed ${changed}, BTC or ETH alone ${btcOnly}`;
  });
  await add("RP-9d: \"Keeps its $50\" — WHOLE ENGINE (SOL $14,000, USDC $9,450; Medium, 4%): a $55 plan with $8.80 added up is SOL $55 with no PAXG part, and its review has the grey PAXG row with the approved sentence and the amount, $11; THE SHARE DOES NOT ADD UP in a month PAXG was left out of for this reason (owner, 2026-12-31: \"2. Agree on this\"; until then it did, and January said $13): the month keeps an own share of 0, and finished, January opens with the same $8.80 added up, is SOL $55 again and says $11 again; with nothing added up the row is the smallest-purchase one ($2.20); a $60 plan is SOL $50 + PAXG $10 with no row; $59 is SOL $59 and says $11; once SOL is bought the row goes with the finished plan, and it never reads \"PAXG will join your next plan\"", () => {
    const held = [sol(14000), usdc(9450)], goal = (usd: number): SavedGoal => ({ ...OPTED_IN, monthly_saving_goal: usd });
    const text = (part: string) => `PAXG\u2019s part is ${part}, but buying it would leave less than $50 for SOL. PAXG joins your plan when your contribution covers both.`;
    const row = (r: Rail) => reviewOf(r)?.leftOut?.info.text ?? (reviewOf(r) ? "no row" : "no review");
    const nov = finishedNovember({ beforeUsd: 6.6, ownUsd: 2.2 });
    const dec = run(goal(55), held, nov), decRec = rec(dec)!;
    const jan = run(goal(55), held, finish(decRec), Date.UTC(2027, 0, 7, 10));
    const sixty = run(goal(60), held, nov), fiftyNine = run(goal(59), held, nov), none = run(goal(55), held);
    // SOL sent and landed outside this read: the amounts are fixed, and the plan is finished.
    const bought = run(goal(55), held, markLegCompleted(decRec, "sol", "in_app_swap", DEC));
    const got = {
      dec: [legsText(decRec), decRec.goldPlan?.beforeUsd, decRec.goldPlan?.ownUsd, row(dec), reviewOf(dec)?.leftOut?.amountText],
      jan: [legsText(rec(jan)), rec(jan)?.goldPlan?.beforeUsd, rec(jan)?.goldPlan?.ownUsd, row(jan)],
      sixty: [legsText(rec(sixty)), row(sixty)], fiftyNine: [legsText(rec(fiftyNine)), row(fiftyNine)], none: [legsText(rec(none)), row(none)], bought: row(bought),
    };
    const want = {
      dec: ["sol 55", 8.8, 0, text("$11"), "—"], jan: ["sol 55", 8.8, 0, text("$11")],
      sixty: ["sol 50, paxg 10", "no row"], fiftyNine: ["sol 59", text("$11")], none: ["sol 55", "PAXG\u2019s part is $2.20, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10."], bought: "no row",
    };
    return (JSON.stringify(got) === JSON.stringify(want) && DCA_GOLD_KEEPS_CRYPTO_INFO.replace("{asset}", "SOL") === text("{part}") && validateGoldPlanKeepsCryptoRecord().valid) || JSON.stringify(got);
  });
  await add("RP-9e: THE FIGURE ON THE GREY ROW STOPS GROWING (owner, 2026-12-31: \"2. Agree on this\") — WHOLE ENGINE, twelve months of a $55 plan from nothing, each month finished (SOL $55 bought): at 4% ($2.20 a month) the row reads $2.20, $4.40, $6.60, $8.80 (under the smallest purchase: adds up as before), then $11 in every one of the eight months that follow, with $8.80 added up throughout (until 2026-12-31 it read $11, $13, $15 … $26 and $24.20 had added up); the plan raised to $60 in month 13 buys SOL $50 + PAXG $10 ($8.80 + $2.40 = $11.20; $1 is not carried), and the month after starts from nothing. At 5% ($2.75 a month): $2.75, $5.50, $8.25, then $11 nine times with $8.25 added up; $60 buys SOL $50 + PAXG $10 ($8.25 + $3 = $11.25). The policy alone says the same, and leaves every other part as it is: bought, cut, under $10, or not allowed", () => {
    const held = [sol(14000), usdc(9450)];
    const SOL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but buying it would leave less than $50 for SOL. PAXG joins your plan when your contribution covers both.`;
    const SMALL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.`;
    const row = (r: Rail) => reviewOf(r)?.leftOut?.info.text ?? (reviewOf(r) ? "no row" : "no review");
    const year = (base: SavedGoal) => {
      const rows: string[] = [], before: Array<number | undefined> = [];
      let prev: ContributionPeriodRecord | null = null;
      for (let m = 0; m < 12; m++) {
        const r = run({ ...base, monthly_saving_goal: 55 }, held, prev, Date.UTC(2026, 11 + m, 7, 10)), mine = rec(r);
        if (!mine || legsText(mine) !== "sol 55") return { rows: [`month ${m + 1}: ${legsText(mine)}`], before, sharePct: mine?.goldPlan?.sharePct, raised: "", after: undefined };
        rows.push(row(r)); before.push(mine.goldPlan?.beforeUsd);
        prev = finish(mine);
      }
      const raised = rec(run({ ...base, monthly_saving_goal: 60 }, held, prev, Date.UTC(2027, 11, 7, 10)))!;
      const after = rec(run({ ...base, monthly_saving_goal: 60 }, held, finish(raised), Date.UTC(2028, 0, 7, 10)));
      return { rows, before, sharePct: prev!.goldPlan?.sharePct, raised: `${legsText(raised)} (${raised.goldPlan?.beforeUsd} + ${raised.goldPlan?.ownUsd})`, after: after?.goldPlan?.beforeUsd };
    };
    const four = year(OPTED_IN), five = year({ ...OPTED_IN, risk_tolerance: "high" });
    const wantFour = { rows: [SMALL_ROW("$2.20"), SMALL_ROW("$4.40"), SMALL_ROW("$6.60"), SMALL_ROW("$8.80"), ...Array(8).fill(SOL_ROW("$11"))], before: [0, 2.2, 4.4, 6.6, ...Array(8).fill(8.8)], sharePct: 4, raised: "sol 50, paxg 10 (8.8 + 2.4)", after: 0 };
    const wantFive = { rows: [SMALL_ROW("$2.75"), SMALL_ROW("$5.50"), SMALL_ROW("$8.25"), ...Array(9).fill(SOL_ROW("$11"))], before: [0, 2.75, 5.5, ...Array(9).fill(8.25)], sharePct: 5, raised: "sol 50, paxg 10 (8.25 + 3)", after: 0 };
    if (JSON.stringify(four) !== JSON.stringify(wantFour)) return `4%: ${JSON.stringify(four)}`;
    if (JSON.stringify(five) !== JSON.stringify(wantFive)) return `5%: ${JSON.stringify(five)}`;
    // The policy alone. Left out for a crypto part's $50: nothing to buy and an own share of 0. Every other part: the very same object.
    const args = (C: number) => ({ totalUsd: 1_000_000, stableUsd: 0, monthlyContributionUsd: C, targetCryptoPct: 100, riskLevel: "medium" });
    const part = (C: number, before: number, mayBuy = true) => decideGoldPart({ sharePct: 4, contributionUsd: C, addedUpBeforeUsd: before, mayBuy, roomUsd: 1e9 });
    const out = part(55, 8.8), kept = goldPartKeepingCrypto(args(55), out);
    const same = [part(55, 0), part(60, 8.8), part(1000, 0), part(55, 8.8, false)].map((p, i) => goldPartKeepingCrypto(args([55, 60, 1000, 55][i]), p) === p);
    const w = GOLD_PLAN_KEEPS_CRYPTO_RECORD.answersOf20261231.numberStopsGrowing.workedExample;
    return (out.buyUsd === 11 && out.memory.ownUsd === 2.2 && JSON.stringify(kept) === JSON.stringify({ buyUsd: 0, memory: { sharePct: 4, beforeUsd: 8.8, ownUsd: 0 } }) && same.join() === "true,true,true,true"
      && goldPartKeepingCrypto(null, out) === out && goldPartKeepingCrypto(args(55), null) === null && JSON.stringify(splitWithGoldPart(args(55), kept)) === JSON.stringify(splitWithGoldPart(args(55), out))
      && w.rowEveryMonthUsd === 11 && w.raisedTo60.boughtUsd === 10 && w.raisedTo60.notCarriedUsd === 1) || JSON.stringify([out, kept, same]);
  });
  await add("RP-9f: THE GREY ROW NAMES THE ONE PART THAT WOULD FALL UNDER $50 (owner, 2026-12-31: \"4. agree\") — WHOLE ENGINE (SOL $14,000, USDC $9,450; Medium, 4%, $8.80 added up): BTC added by hand and $55 a month → BTC $55, no PAXG, and the row says \"…less than $50 for BTC.\" (until 2026-12-31: no row); ETH added by hand → ETH $55 and \"…for ETH.\"; neither → SOL $55 and \"…for SOL.\", as before; BTC added and $120 → BTC $69 + SOL $51 and \"…for SOL.\" (BTC would still be bought); BTC and ETH added and $170 → BTC $68 + ETH $51 + SOL $51, PAXG left out for ETH and SOL: TWO parts, and the row says \"PAXG\u2019s part is $15, but buying it would leave less than $50 for another part of your plan. PAXG joins your plan when your contribution covers them all.\" (owner, 2026-12-31: \"Yes, I approve\"; until then: NO ROW), its share still not adding up; the same paid quarterly ($56.67 a month, $170.01 a quarter: BTC $68.01 + ETH $51 + SOL $51) says the same with its own figure, $15.60; at $60 PAXG is in the plan and there is no row. The naming sentence is the approved one with only the name changed, and no other name can be said; the sentence for two or more names none, and is said for two or more of SOL, BTC and ETH only", () => {
    const held = [sol(14000), usdc(9450)], nov = finishedNovember({ beforeUsd: 6.6, ownUsd: 2.2 });
    const typed = (symbol: string, uiAmount: number, priceUsd: number) => ({ id: `manual-${symbol.toLowerCase()}`, source: "wallet", type: "token", symbol, name: symbol, amount: String(uiAmount), uiAmount, decimals: 8, priceUsd, valueUsd: uiAmount * priceUsd, detection: "manual_entry" }) as unknown as WalletPosition;
    const BTC = typed("BTC", 0.0033, 90000), ETH = typed("ETH", 0.1, 3000);
    const text = (part: string, asset: string) => `PAXG\u2019s part is ${part}, but buying it would leave less than $50 for ${asset}. PAXG joins your plan when your contribution covers both.`;
    // Two or more parts (owner, 2026-12-31: "Yes, I approve"), written out here in full: no part is named.
    const several = (part: string) => `PAXG\u2019s part is ${part}, but buying it would leave less than $50 for another part of your plan. PAXG joins your plan when your contribution covers them all.`;
    const at = (usd: number, external: WalletPosition[]) => {
      const r = runRwaPlanRail({ goal: { ...OPTED_IN, monthly_saving_goal: usd }, positions: held, external }, nov, DEC);
      return [legsText(rec(r)), reviewOf(r)?.leftOut?.info.text ?? (reviewOf(r) ? "no row" : "no review"), rec(r)?.goldPlan?.ownUsd];
    };
    const got = { btc: at(55, [BTC]), eth: at(55, [ETH]), sol: at(55, []), solBesideBtc: at(120, [BTC]), two: at(170, [BTC, ETH]), btcIn: at(60, [BTC]) };
    const want = {
      btc: ["btc 55", text("$11", "BTC"), 0], eth: ["eth 55", text("$11", "ETH"), 0], sol: ["sol 55", text("$11", "SOL"), 0],
      solBesideBtc: ["btc 69, sol 51", text("$13", "SOL"), 0], two: ["btc 68, eth 51, sol 51", several("$15"), 0], btcIn: ["btc 50, paxg 10", "no row", 2.4],
    };
    if (JSON.stringify(got) !== JSON.stringify(want)) return JSON.stringify(got);
    // The row itself: PAXG with a dash, the same label, and the reason kept as "several" (no part to name).
    const twoRail = runRwaPlanRail({ goal: { ...OPTED_IN, monthly_saving_goal: 170 }, positions: held, external: [BTC, ETH] }, nov, DEC), twoRow = reviewOf(twoRail)?.leftOut;
    const solRow = reviewOf(runRwaPlanRail({ goal: { ...OPTED_IN, monthly_saving_goal: 55 }, positions: held, external: [] }, nov, DEC))?.leftOut;
    if (twoRow?.symbol !== "PAXG" || twoRow.amountText !== "—" || twoRow.info.label !== solRow?.info.label || JSON.stringify(twoRow.why) !== JSON.stringify({ kind: "keeps_crypto", partUsd: 15, forId: "several" }) || rec(twoRail)?.legs.some((l) => l.targetId === "paxg")) return `the row of two parts: ${JSON.stringify(twoRow)}`;
    // QUARTERLY, $56.67 a month ($170.01 a quarter), BTC and ETH added, first quarter of 2027 with $8.80 added up: the same sentence.
    const quarterBefore: ContributionPeriodRecord = { ...nov, periodId: "quarterly:2026-10-01", frequency: "quarterly", dueAtMs: Date.UTC(2026, 9, 1), nextDueAtMs: Date.UTC(2027, 0, 1) };
    const q = runRwaPlanRail({ goal: { ...OPTED_IN, monthly_saving_goal: 56.67, contribution_frequency: "quarterly" }, positions: held, external: [BTC, ETH] }, quarterBefore, Date.UTC(2027, 0, 7, 10));
    const quarterly = [rec(q)?.periodId, rec(q)?.contributionUsd, legsText(rec(q)), reviewOf(q)?.leftOut?.info.text ?? (reviewOf(q) ? "no row" : "no review"), rec(q)?.goldPlan?.beforeUsd, rec(q)?.goldPlan?.ownUsd];
    const wantQuarterly = ["quarterly:2027-01-01", 170.01, "btc 68.01, eth 51, sol 51", several("$15.60"), 8.8, 0];
    if (JSON.stringify(quarterly) !== JSON.stringify(wantQuarterly)) return `quarterly: ${JSON.stringify(quarterly)}`;
    // Which part may be named: exactly one, and only SOL, BTC or ETH.
    const named = [goldKeptPartToName(["sol"]), goldKeptPartToName(["btc"]), goldKeptPartToName(["eth"]), goldKeptPartToName([]), goldKeptPartToName(["eth", "sol"]), goldKeptPartToName(["btc", "eth", "sol"]), goldKeptPartToName(["usdc"]), goldKeptPartToName(["paxg"])];
    // The policy reports the two parts of the $170 plan: the row counts them, it does not guess.
    const twoArgs = { totalUsd: 1_000_000, stableUsd: 0, monthlyContributionUsd: 170, targetCryptoPct: 100, heldGrowthTargetIds: ["btc", "eth"], riskLevel: "medium" };
    const two = goldPartBesideCrypto(twoArgs, decideGoldPart({ sharePct: 4, contributionUsd: 170, addedUpBeforeUsd: 8.8, mayBuy: true, roomUsd: 1e9 })).leftOut;
    const a = GOLD_PLAN_KEEPS_CRYPTO_RECORD.answersOf20261231.sentenceNamesThePart, b = GOLD_PLAN_KEEPS_CRYPTO_RECORD.answersOf20261231.severalParts;
    const reviewSource = src("suggestions/dcaReview.ts");
    // Which plans get the sentence for two or more: two or three of SOL, BTC and ETH, and nothing else. One part is named; none, or a part that is not one of the three, has no row.
    const lists: Array<Array<"sol" | "btc" | "eth" | "usdc" | "paxg">> = [["sol"], ["btc"], ["eth"], [], ["eth", "sol"], ["btc", "eth", "sol"], ["btc", "sol"], ["usdc"], ["paxg"], ["sol", "usdc"], ["btc", "paxg"]];
    const said = lists.map((ids) => goldKeptPartsToSay(ids)), severalOf = lists.map((ids) => goldKeptPartsAreSeveral(ids));
    if (JSON.stringify(said) !== JSON.stringify(["sol", "btc", "eth", null, "several", "several", "several", null, null, null, null]) || severalOf.join() !== "false,false,false,false,true,true,true,false,false,false,false") return `what the row may say: ${JSON.stringify([said, severalOf])}`;
    const copySource = src("state/approvedCopy.ts");
    if (DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO !== several("{part}") || DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO !== b.approvedSentence || b.ownerWords !== "Yes, I approve" || b.behaviourChanged !== true
      || b.workedExample.rowPartUsd !== 15 || b.workedExample.wouldDrop.join() !== "eth,sol" || JSON.stringify(b.workedExample.plan) !== JSON.stringify({ btcUsd: 68, ethUsd: 51, solUsd: 51 })
      // In the product once each, and only where it belongs: the words in the approved copy, the choice of sentence in the review.
      || copySource.split("covers them all").length !== 2 || copySource.split("for another part of your plan").length !== 2 || reviewSource.includes("another part of your plan") || reviewSource.includes("covers them all")
      || !reviewSource.includes('forId === "several" ? DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO.replace("{part}", usd(partUsd))')
      || !src("suggestions/useRailSuggestions.ts").includes('const goldKeptPart = goldLeftOutNow?.kind === "keeps_crypto" ? goldKeptPartsToSay(goldLeftOutNow.forIds) : null;')) return "the sentence for two or more parts, or where it is chosen, drifted";
    return (JSON.stringify(named) === JSON.stringify(["sol", "btc", "eth", null, null, null, null, null]) && JSON.stringify(two) === JSON.stringify({ partUsd: 15, forIds: ["eth", "sol"] })
      && DCA_GOLD_KEEPS_CRYPTO_INFO === a.approvedSentence && DCA_GOLD_KEEPS_CRYPTO_INFO === text("{part}", "{asset}") && DCA_GOLD_KEEPS_CRYPTO_INFO.replace("{asset}", "SOL") === GOLD_PLAN_KEEPS_CRYPTO_RECORD.approvedSentence
      && a.names.join() === "SOL,BTC,ETH" && reviewSource.includes('const GOLD_KEPT_PART_NAME: Record<GoldKeptPartId, "SOL" | "BTC" | "ETH"> = { sol: "SOL", btc: "BTC", eth: "ETH" };')) || JSON.stringify([named, two]);
  });
  await add("RP-9g: THE RECORD OF 2026-12-31 (GOLD_PLAN_KEEPS_CRYPTO_RECORD.answersOf20261231) — the owner's three replies as typed (\"2. Agree on this\", \"3. Agree\", \"4. agree\"), each with what the owner had been told, word for word; two changed what the app does and the note about larger plans changed nothing; the decision of 2026-12-30 above it is as it was; a fourth reply later that day (\"Yes, I approve\") settled two or more parts under $50, with the question the owner was asked and the approved sentence, and that line is off the proposed list; what is still the owner's to decide is listed: no crypto part to keep, the USDC part, no price", () => {
    const r = GOLD_PLAN_KEEPS_CRYPTO_RECORD, a = r.answersOf20261231, check = validateGoldPlanKeepsCryptoRecord();
    if (!check.valid) return check.errors.join("; ");
    const told = [
      "The number on the grey PAXG row keeps growing, then mostly disappears. Someone contributes $55 a month. PAXG is left out every month, and the row says 'PAXG\u2019s part is $11', next month $13, then $16, and after a year $33. Then they raise the plan to $60. The app buys only $10 of PAXG (so SOL keeps $50), and the other $23 is forgotten. No money is lost, it all went to SOL. But the row showed a number that looked like a promise. My recommendation: stop the number growing while PAXG is left out. It stays at $11.",
      "Which contribution sizes leave PAXG out depends on the plan. You saw: 'a plan of $50 to $59 never buys PAXG.' That is true when the whole plan goes to SOL. If part of the plan stays in USDC, SOL's part is smaller, so the same thing happens at bigger amounts. Example: a $110 plan that is SOL $52 + USDC $58 buys no PAXG. Nothing is broken; I only want you to know it isn't just tiny plans. My recommendation: leave it.",
      "The sentence names SOL, but sometimes it's BTC or ETH. If the user added BTC or ETH to their plan, that part can be the one that would fall under $50. The approved sentence says '\u2026less than $50 for SOL', which would be wrong, so right now the app shows no PAXG row at all in that case. My recommendation: the same sentence with the right name, '\u2026would leave less than $50 for BTC.' (or ETH).",
    ];
    const got = [a.numberStopsGrowing, a.largerPlansToo, a.sentenceNamesThePart].map((x) => [x.toldToOwner, x.ownerWords, x.behaviourChanged]);
    const want = [[told[0], "2. Agree on this", true], [told[1], "3. Agree", false], [told[2], "4. agree", true]];
    return (JSON.stringify(got) === JSON.stringify(want) && a.answeredAt === "2026-12-31" && a.decidedByRole === "ws_product_owner"
      && r.decidedAt === "2026-12-30" && r.ownerWords === "Keeps its $50" && r.approvedSentence === "PAXG\u2019s part is {part}, but buying it would leave less than $50 for SOL. PAXG joins your plan when your contribution covers both."
      && r.proposedNeedsOwnerApproval.length === 3 && !r.proposedNeedsOwnerApproval.some((s) => s.includes("two or more crypto parts") || s.includes("no PAXG row at all"))
      && r.proposedNeedsOwnerApproval[0].startsWith("With no crypto part to keep") && r.proposedNeedsOwnerApproval[1].startsWith("A USDC part is not protected") && r.proposedNeedsOwnerApproval[2].startsWith("While PAXG has no price")
      && a.severalParts.toldToOwner === "Do you approve the two wordings, or should I leave them for later and prepare the commit?" && a.severalParts.ownerWords === "Yes, I approve" && a.severalParts.behaviourChanged === true
      && a.severalParts.approvedSentence === "PAXG\u2019s part is {part}, but buying it would leave less than $50 for another part of your plan. PAXG joins your plan when your contribution covers them all."
      && a.severalParts.recordedAs.includes("TWO OR MORE") && a.sentenceNamesThePart.recordedAs.includes("settled later the same day")
      && !r.built.includes("keeps adding up") && a.numberStopsGrowing.recordedAs.includes("does not add up")) || JSON.stringify(got);
  });
  await add("RP-9h: THE KEEPS-$50 ROW, NEVER THE SMALLEST-PURCHASE ONE, AND IN THE PLAN'S OWN AMOUNT (review 2026-12-31) — WHOLE ENGINE. QUARTERLY, $50 a month ($150 a quarter), Medium 4%, SOL $16,558 + USDC $9,450: every quarter is USDC $98 + SOL $52; quarter 1 says \"$6 … smallest purchase\" and $6 adds up; quarters 2 and 3 are left out for SOL's $50, keep an own share of 0 with $6 added up, and say \"PAXG\u2019s part is $12, but buying it would leave less than $50 for SOL…\" (they said \"$8 … smallest purchase\": 4% of the goal's $50 PER MONTH, not of the $150). MONTHLY with a USDC part, the example of the owner's answer 3 (SOL $16,480 + USDC $9,450, $110 a month): SOL $55 + USDC $55 every month, the row $4.40, $8.80, then \"$13 … for SOL\" each month with $8.80 added up, as it was. The policy alone: left out for a crypto part's $50, the answer is the keeps-$50 one with the split's own figure, whatever the next plan's amount is said to be", () => {
    const SOL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but buying it would leave less than $50 for SOL. PAXG joins your plan when your contribution covers both.`;
    const SMALL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.`;
    const row = (r: Rail) => reviewOf(r)?.leftOut?.info.text ?? (reviewOf(r) ? "no row" : "no review");
    const periods = (goal: SavedGoal, held: WalletPosition[], at: number[]) => {
      let prev: ContributionPeriodRecord | null = null;
      return at.map((nowMs) => {
        const r = run(goal, held, prev, nowMs, true), mine = rec(r);
        prev = mine ? finish(mine) : prev;
        return [mine?.periodId, mine?.contributionUsd, legsText(mine), mine?.goldPlan?.beforeUsd, mine?.goldPlan?.ownUsd, row(r)];
      });
    };
    const quarterly = periods({ ...OPTED_IN, monthly_saving_goal: 50, contribution_frequency: "quarterly" }, [sol(16558), usdc(9450)], [Date.UTC(2027, 0, 7, 10), Date.UTC(2027, 3, 7, 10), Date.UTC(2027, 6, 7, 10)]);
    const wantQuarterly = [
      ["quarterly:2027-01-01", 150, "usdc 98, sol 52", 0, 6, SMALL_ROW("$6")],
      ["quarterly:2027-04-01", 150, "usdc 98, sol 52", 6, 0, SOL_ROW("$12")],
      ["quarterly:2027-07-01", 150, "usdc 98, sol 52", 6, 0, SOL_ROW("$12")],
    ];
    if (JSON.stringify(quarterly) !== JSON.stringify(wantQuarterly)) return `quarterly: ${JSON.stringify(quarterly)}`;
    const monthly = periods({ ...OPTED_IN, monthly_saving_goal: 110 }, [sol(16480), usdc(9450)], [0, 1, 2, 3, 4].map((m) => Date.UTC(2026, 11 + m, 7, 10))).map((x) => x.slice(2));
    const wantMonthly = [["sol 55, usdc 55", 0, 4.4, SMALL_ROW("$4.40")], ["sol 55, usdc 55", 4.4, 4.4, SMALL_ROW("$8.80")], ...Array(3).fill(["sol 55, usdc 55", 8.8, 0, SOL_ROW("$13")])];
    if (JSON.stringify(monthly) !== JSON.stringify(wantMonthly)) return `monthly: ${JSON.stringify(monthly)}`;
    // The policy alone: the second quarter as the period keeps it, with the goal's per-month figure handed in as the next plan's
    // amount (what the caller did until this review), and with the quarter's own.
    const second: ContributionPeriodRecord = {
      schemaVersion: 1, status: "pending", periodId: "quarterly:2027-04-01", frequency: "quarterly", dueAtMs: Date.UTC(2027, 3, 1), nextDueAtMs: Date.UTC(2027, 6, 1), contributionUsd: 150,
      legs: [{ targetId: "usdc", usd: 98, completedAtMs: null, completedBy: null, executedUsd: null }, { targetId: "sol", usd: 52, completedAtMs: null, completedBy: null, executedUsd: null }],
      baseline: { walletUsdcRaw: "0", manualBtc: null, manualEth: null }, openedAtMs: Date.UTC(2027, 3, 7, 10), goldPlan: { sharePct: 4, beforeUsd: 6, ownUsd: 0 },
    };
    const why = (nextUsd: number | null, keepsCrypto: { partUsd: number; forIds: Array<"sol"> } | null) => JSON.stringify(goldLeftOutWhy(second, { sharePct: 4, mayBuy: true, roomUsd: 1e9, nextUsd, fixed: false, keepsCrypto }));
    const KEEPS = JSON.stringify({ kind: "keeps_crypto", partUsd: 12, forIds: ["sol"] });
    const pure = [why(50, { partUsd: 12, forIds: ["sol"] }), why(150, { partUsd: 12, forIds: ["sol"] }), why(null, { partUsd: 12, forIds: ["sol"] }), why(50, null), why(150, null)];
    // (Not left out for a crypto part: the share of the next plan, by the amount handed in — $6 + $2 is small, $6 + $6 is not.)
    const wantPure = [KEEPS, KEEPS, KEEPS, JSON.stringify({ kind: "small", partUsd: 8 }), "null"];
    const cited = GOLD_PLAN_KEEPS_CRYPTO_RECORD.answersOf20261231.largerPlansToo.wholeEngineExample;
    return (JSON.stringify(pure) === JSON.stringify(wantPure)
      && cited.fixture === "RP-9h" && cited.solUsd === 16480 && cited.usdcUsd === 9450 && cited.monthlyUsd === 110 && JSON.stringify(cited.plan) === JSON.stringify({ solUsd: 55, usdcUsd: 55 })
      && JSON.stringify(cited.rowsUsd) === JSON.stringify([4.4, 8.8, 13, 13, 13]) && cited.addedUpUsd === 8.8) || JSON.stringify([pure, cited]);
  });
  await add("RP-9i: WEEKLY, BI-WEEKLY AND OCCASIONAL KEEPS-$50 RUNS ARE AS THEY WERE (review 2026-12-31) — WHOLE ENGINE (SOL $14,000, USDC $9,450; Medium, 4%), seven contributions each, every one finished: weekly, $240 a month ($55.38 a week): SOL $55.38; the row $2.22, $4.44, $6.66, $8.88, then \"$11.10 … for SOL\" three times with $8.88 added up; bi-weekly, $125 a month ($57.69): $2.31, $4.62, $6.93, $9.24, then \"$11.55 … for SOL\" with $9.24 added up; occasional, $55 each time: $2.20, $4.40, $6.60, $8.80, then \"$11 … for SOL\" with $8.80 added up", () => {
    const held = [sol(14000), usdc(9450)], DAY = 86_400_000;
    const SOL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but buying it would leave less than $50 for SOL. PAXG joins your plan when your contribution covers both.`;
    const SMALL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.`;
    const seven = (frequency: string, usd: number, stepMs: number) => {
      let prev: ContributionPeriodRecord | null = null;
      const rows: string[] = [], before: Array<number | undefined> = [], legs = new Set<string>();
      for (let i = 0; i < 7; i++) {
        const r = run({ ...OPTED_IN, monthly_saving_goal: usd, contribution_frequency: frequency }, held, prev, DEC + i * stepMs, true), mine = rec(r);
        if (!mine) return { rows: [`contribution ${i + 1}: no plan`], before, legs: "" };
        rows.push(reviewOf(r)?.leftOut?.info.text ?? "no row"); before.push(mine.goldPlan?.beforeUsd); legs.add(legsText(mine));
        prev = finish(mine);
      }
      return { rows, before, legs: [...legs].join(" | ") };
    };
    const got = { weekly: seven("weekly", 240, 7 * DAY), biweekly: seven("biweekly", 125, 14 * DAY), occasional: seven("occasional", 55, 40 * DAY) };
    const want = {
      weekly: { rows: [SMALL_ROW("$2.22"), SMALL_ROW("$4.44"), SMALL_ROW("$6.66"), SMALL_ROW("$8.88"), ...Array(3).fill(SOL_ROW("$11.10"))], before: [0, 2.22, 4.44, 6.66, 8.88, 8.88, 8.88], legs: "sol 55.38" },
      biweekly: { rows: [SMALL_ROW("$2.31"), SMALL_ROW("$4.62"), SMALL_ROW("$6.93"), SMALL_ROW("$9.24"), ...Array(3).fill(SOL_ROW("$11.55"))], before: [0, 2.31, 4.62, 6.93, 9.24, 9.24, 9.24], legs: "sol 57.69" },
      occasional: { rows: [SMALL_ROW("$2.20"), SMALL_ROW("$4.40"), SMALL_ROW("$6.60"), SMALL_ROW("$8.80"), ...Array(3).fill(SOL_ROW("$11"))], before: [0, 2.2, 4.4, 6.6, 8.8, 8.8, 8.8], legs: "sol 55" },
    };
    return JSON.stringify(got) === JSON.stringify(want) || JSON.stringify(got);
  });
  await add("RP-9j: THE OLDER OWN SHARES OF 0, PER CADENCE (review 2026-12-31) — WHOLE ENGINE (SOL $14,000, USDC $9,450; Medium, 4%; BTC added by hand and bought, SOL still open), for both: RWA switched on after the purchase (no gold record), and PAXG not buyable when the plan opened (RWA at its target then: own share 0). The grey row reads the share of the NEXT plan in the plan's own amount: weekly, $1,000 a month ($230.77 a week) → \"$9.23 … smallest purchase\" (it read \"PAXG will join your next plan\": 4% of the $1,000 per month); bi-weekly, $400 a month ($184.62) → \"$7.38 … smallest purchase\" (the same wrong row); quarterly, $60 a month ($180 a quarter) → \"$7.20 … smallest purchase\" (it said $2.40). MONTHLY IS AS IT WAS: $200 → \"$8 … smallest purchase\". Large enough for a purchase, every cadence still says \"PAXG will join your next plan\": weekly $4,000 a month ($923.08), quarterly $1,000 a month ($3,000)", () => {
    const low = [sol(14000), usdc(9450)];
    const SMALL_ROW = (part: string) => `PAXG\u2019s part is ${part}, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.`, NEXT = "You already bought part of this plan, so its amounts can\u2019t change. PAXG will join your next plan.";
    const BTC = { id: "manual-btc", source: "wallet", type: "token", symbol: "BTC", name: "BTC", amount: "0.0033", uiAmount: 0.0033, decimals: 8, priceUsd: 90000, valueUsd: 297, detection: "manual_entry" } as unknown as WalletPosition;
    const withBtc = (g: SavedGoal, positions: WalletPosition[], r: ContributionPeriodRecord | null = null): Rail => runRwaPlanRail({ goal: g, positions, external: [BTC] }, r, DEC);
    const at = (frequency: string, usd: number) => {
      const on: SavedGoal = { ...OPTED_IN, monthly_saving_goal: usd, contribution_frequency: frequency }, off: SavedGoal = { ...on, rwa_opt_in: false };
      const offRec = rec(withBtc(off, low)), atTarget = rec(withBtc(on, [...low, ...paxg(1.2)]));
      if (!offRec?.legs.some((l) => l.targetId === "btc") || !atTarget?.legs.some((l) => l.targetId === "btc")) return [`no BTC part: ${legsText(offRec)} / ${legsText(atTarget)}`];
      const switchedOn = withBtc(on, low, markLegCompleted(offRec, "btc", "manual_entry", DEC)), notBuyable = withBtc(on, low, markLegCompleted(atTarget, "btc", "manual_entry", DEC));
      return [rec(switchedOn)?.contributionUsd, JSON.stringify(offRec.goldPlan ?? null), JSON.stringify(atTarget.goldPlan ?? null), ...[switchedOn, notBuyable].map((r) => reviewOf(r)?.leftOut?.info.text ?? (reviewOf(r) ? "no row" : "no review"))];
    };
    const NONE = "null", ZERO = JSON.stringify({ sharePct: 4, beforeUsd: 0, ownUsd: 0 });
    const got = { weekly: at("weekly", 1000), biweekly: at("biweekly", 400), quarterly: at("quarterly", 60), monthly: at("monthly", 200), weeklyLarge: at("weekly", 4000), quarterlyLarge: at("quarterly", 1000) };
    const want = {
      weekly: [230.77, NONE, ZERO, SMALL_ROW("$9.23"), SMALL_ROW("$9.23")], biweekly: [184.62, NONE, ZERO, SMALL_ROW("$7.38"), SMALL_ROW("$7.38")], quarterly: [180, NONE, ZERO, SMALL_ROW("$7.20"), SMALL_ROW("$7.20")],
      monthly: [200, NONE, ZERO, SMALL_ROW("$8"), SMALL_ROW("$8")], weeklyLarge: [923.08, NONE, ZERO, NEXT, NEXT], quarterlyLarge: [3000, NONE, ZERO, NEXT, NEXT],
    };
    return JSON.stringify(got) === JSON.stringify(want) || JSON.stringify(got);
  });

  // ---------------- What adds up ----------------
  await add("RP-10: PROPOSED — only a FINISHED contribution adds up: last month finished → $40 + $40 = $80; left unfinished → $40 only; what had added up before an unfinished month is kept; a purchase or a skip uses it up; the same month split again counts nothing twice", () => {
    const nov = finishedNovember({ beforeUsd: 30, ownUsd: 40 });
    const unfinished: ContributionPeriodRecord = { ...nov, status: "pending", legs: nov.legs.map((l) => ({ ...l, completedAtMs: null, completedBy: null, executedUsd: null })) };
    const withGold = (by: "in_app_swap" | "skipped"): ContributionPeriodRecord => ({ ...nov, legs: [...nov.legs, { targetId: "paxg", usd: 70, completedAtMs: nov.openedAtMs, completedBy: by, executedUsd: by === "skipped" ? 0 : 70 }] });
    const openGold: ContributionPeriodRecord = { ...nov, status: "partially_completed", legs: [...nov.legs, { targetId: "paxg", usd: 70, completedAtMs: null, completedBy: null, executedUsd: null }] };
    const id = "monthly:2026-12-01";
    const got = [goldAddedUpBefore(nov, id), goldAddedUpBefore(unfinished, id), goldAddedUpBefore(withGold("in_app_swap"), id), goldAddedUpBefore(withGold("skipped"), id), goldAddedUpBefore(openGold, id), goldAddedUpBefore(null, id), goldAddedUpBefore({ ...nov, goldPlan: undefined }, id), goldAddedUpBefore(nov, nov.periodId)];
    const lapsed = rec(run(OPTED_IN, LARGE, { ...unfinished, goldPlan: { sharePct: 4, beforeUsd: 0, ownUsd: 40 } }));
    // Opened, then read again and again: the same record, nothing new to save.
    const first = rec(run(OPTED_IN, LARGE, finishedNovember({ beforeUsd: 0, ownUsd: 40 })));
    const again = run(OPTED_IN, LARGE, first);
    return (got.join(",") === "70,30,0,0,30,0,0,30" && legUsd(lapsed, "paxg") === 40 && lapsed?.goldPlan?.beforeUsd === 0 && legUsd(first, "paxg") === 80 && again.contributionPeriod?.changed === false) || `${got.join(",")} ${legsText(lapsed)} ${legsText(first)} ${again.contributionPeriod?.changed}`;
  });
  await add("RP-11: UNTIL THE USER ACTS THE PLAN FOLLOWS HIS SETTINGS — gold switched on in the middle of an untouched month puts its $40 in at once; switched off, the PAXG part and what had added up go; once SOL is bought the month's amounts stand and (his answer 4, 2026-12-24) the open PAXG part closes as skipped", () => {
    const plain = rec(run(DEMO_GOAL, LARGE));
    if (!plain || plain.goldPlan !== undefined) return "a user with no RWA target has a gold record";
    const on = rec(run(OPTED_IN, LARGE, plain));
    const withPart = rec(run(OPTED_IN, LARGE, finishedNovember({ beforeUsd: 0, ownUsd: 40 })));
    if (!withPart) return "no plan";
    const off = rec(run({ ...OPTED_IN, rwa_opt_in: false }, LARGE, withPart));
    const acted = markLegCompleted(withPart, "sol", "in_app_swap", DEC);
    const actedOff = rec(run({ ...OPTED_IN, rwa_opt_in: false }, LARGE, acted));
    return (on?.goldPlan?.ownUsd === 40 && legUsd(on, "paxg") === 40 && legUsd(withPart, "paxg") === 80 && legUsd(off, "paxg") === 0 && off?.goldPlan === undefined && legsText(off) === legsText(plain)
      && legUsd(actedOff, "paxg") === 80 && actedOff?.legs.find((l) => l.targetId === "paxg")?.completedBy === "skipped") || [on, off, actedOff].map((r) => `${legsText(r)} ${JSON.stringify(r?.goldPlan)}`).join(" | ");
  });
  await add("RP-11b (review 2026-12-24): GOLD SWITCHED OFF AFTER THE MONTH'S USDC ARRIVED, nothing bought yet — the amounts stand, so the open PAXG part closes as skipped instead of asking a user with gold off to skip it; a read that cannot split the month closes nothing", () => {
    const OFF: SavedGoal = { ...OPTED_IN, rwa_opt_in: false };
    for (const goalOf of [(g: SavedGoal) => g, (g: SavedGoal): SavedGoal => ({ ...g, contribution_frequency: "occasional" })]) {
      const first = rec(run(goalOf(OPTED_IN), LARGE, null));
      const open = goalOf(OPTED_IN) === OPTED_IN ? rec(run(OPTED_IN, LARGE, finishedNovember({ beforeUsd: 0, ownUsd: 40 }))) : first && rec(run(goalOf(OPTED_IN), LARGE, finish(first), DEC + 120_000));
      if (!open || legUsd(open, "paxg") !== (open.frequency === "occasional" ? 40 : 80)) return `no PAXG part: ${legsText(open)}`;
      const arrived = [sol(500_000), usdc(301_000)];
      const off = rec(run(goalOf(OFF), arrived, open, open.openedAtMs + 1000));
      if (off?.legs.find((l) => l.targetId === "paxg")?.completedBy !== "skipped" || off.goldPlan !== undefined || legUsd(off, "sol") !== legUsd(open, "sol")) return `${open.frequency}: ${JSON.stringify(off)}`;
      const still = rec(run(goalOf(OPTED_IN), arrived, open, open.openedAtMs + 1000));
      if (still?.legs.find((l) => l.targetId === "paxg")?.completedAtMs !== null) return `${open.frequency}: closed for a user who still has it on`;
    }
    return true;
  });
  await add("RP-11c (review 2026-12-24): THE FREQUENCY CHANGES — what had added up comes along from a monthly plan to a weekly AND to an occasional one ($40 kept, not counted twice)", () => {
    const nov = finishedNovember({ beforeUsd: 0, ownUsd: 40 });
    const got = ["monthly", "weekly", "occasional"].map((f) => rec(run({ ...OPTED_IN, contribution_frequency: f }, LARGE, nov))?.goldPlan?.beforeUsd);
    return JSON.stringify(got) === "[40,40,40]" || JSON.stringify(got);
  });
  await add("RP-12: OCCASIONAL contributions (PROPOSED: the same rule, each by its own amount) — $200 each time, a share of $8: the first adds it up, the second buys $16; ending one that was not finished (Skip Remaining) keeps what had added up before it and does not count its own share; $1,000 buys $40 at once", () => {
    const goal: SavedGoal = { ...OPTED_IN, contribution_frequency: "occasional", monthly_saving_goal: 200 };
    const first = rec(run(goal, LARGE)), large = rec(run({ ...goal, monthly_saving_goal: 1000 }, LARGE));
    if (!first || first.legs.length === 0) return `not opened: ${JSON.stringify(first)}`;
    const second = rec(run(goal, LARGE, finish(first), DEC + 120_000));
    if (!second) return "no second contribution";
    const ended = withGoldClass(true, () => deriveRailSuggestions({
      positions: LARGE, pricedAsOf: DEC, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(DEC), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: DEC,
      contributionSchedule: { nowMs: DEC + 240_000, record: second, occasionalRequest: { kind: "cancel", atMs: DEC + 240_000 } },
    })).contributionPeriod?.record ?? null;
    return (legUsd(large, "paxg") === 40 && legUsd(first, "paxg") === 0 && first.goldPlan?.ownUsd === 8 && legUsd(second, "paxg") === 16 && second.goldPlan?.beforeUsd === 8 && ended?.goldPlan?.beforeUsd === 8 && legUsd(ended, "paxg") === 16 && ended?.periodId !== second.periodId) || [first, second, ended].map((r) => `${r?.periodId} ${legsText(r)} ${JSON.stringify(r?.goldPlan)}`).join(" | ");
  });

  // ---------------- Skip, and the record ----------------
  await add("RP-33: SMALL PAXG PARTS ARE NOT STRANDED — SOL bought, $40 of PAXG left: with the USDC there the card and its button stay; with $10 free the user is still asked for the missing $30", () => {
    const opened = rec(run(OPTED_IN, [sol(5400), usdc(4000)], null, DEC, true));
    if (!opened || legUsd(opened, "paxg") !== 40) return legsText(opened);
    const acted = markLegCompleted(opened, "sol", "in_app_swap", DEC);
    const see = (usdcUsd: number) => { const r = run(OPTED_IN, [sol(6360), usdc(usdcUsd)], acted, DEC, true); return { cards: r.cards.map((c) => c.type + (c.type === "get_usdc" || c.type === "dca_buy" ? ": " + c.description : "")), swap: r.swapActionById?.[DCA_GOLD_ACTION_ID]?.status, row: reviewOf(r)?.legs.find((l) => l.targetId === "paxg")?.action?.disabledReason }; };
    const all = see(3040), some = see(3010), none = see(3000);
    return (all.swap === "ready" && all.row === undefined && all.cards.some((c) => c.startsWith("dca_buy") && c.includes("You have $40 left to invest in PAXG."))
      && some.row === "Add $30 of USDC to your wallet to buy PAXG." && some.cards.some((c) => c === "get_usdc: Your plan needs 40 USDC: $40 to buy PAXG. You already have 10 USDC available.")
      && none.row === "Add $40 of USDC to your wallet to buy PAXG." && none.cards.some((c) => c.startsWith("get_usdc"))) || JSON.stringify([all, some, none]);
  });
  await add("RP-34: A MONTH THAT COMPLETED BY ITSELF FOLLOWS THE PLAN — $36,000 of SOL: with RWA off the whole $1,000 stays in USDC and the month is complete; RWA on opens it again with PAXG $40 and its card; RWA off completes it again; the same without gold when SOL has fallen; a buffer that is no longer full, or a PAXG bought, leaves it complete", () => {
    const off: SavedGoal = { ...OPTED_IN, rwa_opt_in: false }, wallet = [sol(36000), usdc(14000)];
    const first = rec(run(off, wallet, null, DEC, true));
    if (!first || legsText(first) !== "usdc 1000") return legsText(first);
    const read = (goal: SavedGoal, positions: typeof wallet, stored: ContributionPeriodRecord | null) => { const r = run(goal, positions, stored, DEC, true); return { rail: r, record: rec(r), card: r.cards.some((c) => c.type === "dca_buy"), blocked: r.contributionPeriod?.blockers.join() }; };
    const again = read(off, wallet, first), done = again.record;
    if (!done || !periodCompleted(done) || again.card || again.blocked !== "period_already_completed") return "not complete by itself: " + again.blocked;
    const on = read(OPTED_IN, wallet, done);
    const kept = read(OPTED_IN, wallet, on.record);
    const offAgain = read(off, wallet, read(off, wallet, kept.record).record);
    const fallen = read(off, [sol(20000), usdc(14000)], done);
    const bufferShort = read(OPTED_IN, [sol(36000), usdc(1500)], done);
    const bought = on.record ? read(off, [sol(36000), usdc(13960)], markLegCompleted(on.record, "paxg", "in_app_swap", DEC)) : null;
    return (on.card && legUsd(on.record, "paxg") === 40 && kept.card && legUsd(kept.record, "paxg") === 40
      && offAgain.record != null && periodCompleted(offAgain.record) && legUsd(offAgain.record, "paxg") === 0
      && fallen.card && legUsd(fallen.record, "sol") > 0
      && bufferShort.record != null && periodCompleted(bufferShort.record) && legUsd(bufferShort.record, "paxg") === 0
      && bought?.record != null && periodCompleted(bought.record) && legUsd(bought.record, "paxg") === 40)
      || JSON.stringify({ on: [on.card, legsText(on.record)], kept: [kept.card, legsText(kept.record)], off: legsText(offAgain.record), fallen: [fallen.card, legsText(fallen.record)], short: legsText(bufferShort.record), bought: legsText(bought?.record ?? null) });
  });
  await add("RP-13: SKIP PAXG AND CLOSE THE MONTH — skipping invests nothing: the month stays pending, then closes once SOL is done (\"You’ve invested $920\"); the card reads PAXG $80, Skipped; next month buys its own $40 (PROPOSED: a skipped amount is not carried)", () => {
    const { sc, rail } = scenario("part_blocked");
    const opened = rec(rail);
    if (!opened) return "no plan";
    const skipped = skipGoldPart(opened, DEC);
    const after = run(sc.goal, sc.positions, skipped);
    const row = after.cards.find((c) => c.type === "dca_buy")?.allocationRows?.find((r) => r.symbol === "PAXG");
    // Skipped, and nothing bought yet: the rows still to do say "Remaining" (owner, 2026-12-28). Nothing skipped: no words, as before.
    const words = (r: Rail) => r.cards.find((c) => c.type === "dca_buy")?.allocationRows?.map((x) => `${x.symbol} ${x.statusText ?? "-"}`).join();
    const closed = run(sc.goal, sc.positions, markLegCompleted(skipped, "sol", "in_app_swap", DEC));
    const done = closed.cards.find((c) => c.type === "dca_completed");
    const january = rec(run(sc.goal, sc.positions, rec(closed), Date.UTC(2027, 0, 3)));
    const leg = skipped.legs.find((l) => l.targetId === "paxg");
    return (skipped.status === "pending" && leg?.completedBy === "skipped" && leg.executedUsd === 0 && contributionPeriodProgress(skipped).completedUsd === 0 && contributionPeriodProgress(skipped).remainingUsd === 920
      && row?.amountText === "$80" && row.statusText === "Skipped" && row.done === true && words(after) === "SOL Remaining,PAXG Skipped" && words(rail) === "SOL -,PAXG -"
      && rec(closed)?.status === "completed" && done?.description === "You’ve invested $920 according to your financial plan." && !closed.cards.some((c) => c.type === "dca_buy")
      && legUsd(january, "paxg") === 40 && january?.goldPlan?.beforeUsd === 0 && january.goldPlan.ownUsd === 40) || JSON.stringify({ row, leg, done: done?.description, jan: january?.goldPlan });
  });
  await add("RP-14: A SKIP STAYS — the plan is not split again after it (a moved market, another amount), a stale copy and another device cannot bring the part back, only an open PAXG part can be skipped, and the app's own store records it", () => {
    const opened = rec(scenario("part_blocked").rail);
    if (!opened) return "no plan";
    const skipped = skipGoldPart(opened, DEC);
    const moved = [{ targetId: "sol" as const, usd: 500 }, { targetId: "usdc" as const, usd: 500 }];
    const now = { eligibleGrowthIds: ["sol"], contributionUsd: 2000 };
    const paxgOf = (r: ContributionPeriodRecord | null) => r?.legs.find((l) => l.targetId === "paxg")?.completedBy ?? null;
    replaceContributionPeriodRecord("rp-14-scope", opened);
    recordGoldPartSkipped("rp-14-scope", DEC);
    const stored = getContributionPeriodRecord("rp-14-scope");
    replaceContributionPeriodRecord("rp-14-scope", null);
    return (periodSplitMoved(opened, moved, opened.baseline.walletUsdcRaw) === true && periodSplitMoved(skipped, moved, opened.baseline.walletUsdcRaw) === false
      && periodNeedsReopening(opened, now) === true && periodNeedsReopening(skipped, now) === false
      && paxgOf(mergeContributionPeriodRecords(skipped, opened)) === "skipped" && paxgOf(reconcileWithRemote(skipped, opened, DEC - 1).record) === "skipped" && reconcileWithRemote(skipped, opened, DEC - 1).push === true
      && skipGoldPart(skipped, DEC + 5) === skipped && (() => { const none = { ...opened, legs: opened.legs.filter((l) => l.targetId !== "paxg") }; return skipGoldPart(none, DEC) === none; })()
      && paxgOf(stored) === "skipped") || JSON.stringify({ merged: paxgOf(mergeContributionPeriodRecords(skipped, opened)), stored: paxgOf(stored) });
  });
  await add("RP-14b: UNDO A SKIP (owner, 2026-12-28: \"let's have undo in E36 as we have for BTC and ETH\") — the skipped row has only its check and an Undo; it brings the open part back with its amount, also in a finished month; no Undo once RWA is off; a purchase has none", () => {
    const { sc, rail } = scenario("part_blocked");
    const opened = rec(rail);
    if (!opened) return "no plan";
    const row = (r: Rail) => reviewOf(r)?.legs.find((l) => l.targetId === "paxg");
    const skipped = skipGoldPart(opened, DEC), back = unskipGoldPart(skipped);
    const shown = row(run(sc.goal, sc.positions, skipped)), again = row(run(sc.goal, sc.positions, back));
    const off = row(run({ ...sc.goal, rwa_opt_in: false }, sc.positions, markLegCompleted(skipped, "sol", "in_app_swap", DEC)));
    const finished = markLegCompleted(skipped, "sol", "in_app_swap", DEC), reopened = unskipGoldPart(finished);
    const bought = markLegCompleted(opened, "paxg", "in_app_swap", DEC);
    const occ = unskipGoldPart({ ...finished, frequency: "occasional", occasional: { source: "manual", watermarkUsdcRaw: "1" } });
    replaceContributionPeriodRecord("rp-14b-scope", skipped);
    recordGoldPartUnskipped("rp-14b-scope");
    const stored = getContributionPeriodRecord("rp-14b-scope");
    replaceContributionPeriodRecord("rp-14b-scope", null);
    return (shown?.state === "done" && shown.note === "" && shown.doneLabel === "Skipped" && shown.undo?.label === "Undo" && shown.undo.addAmount === undefined
      && again?.state === "open" && again.amountText === "$80" && again.skip?.label === "Skip" && JSON.stringify(back) === JSON.stringify(opened)
      && off?.undo === undefined && off?.doneInfo?.text === "RWA is switched off in your goal." && shown.doneInfo === undefined && finished.status === "completed" && reopened.status === "partially_completed" && occ.occasional?.watermarkUsdcRaw === null
      && unskipGoldPart(bought) === bought && unskipGoldPart(opened) === opened && stored?.legs.every((l) => l.completedBy !== "skipped") === true) || JSON.stringify({ shown, again, off, reopened: reopened.status });
  });
  await add("RP-15: THE RECORD'S VALIDATOR — a PAXG part (open, bought, skipped) and what has added up are read back as written; a skipped SOL or USDC part, a PAXG part done any other way and an unknown asset are refused; a malformed sum counts as nothing added up; a record without gold is read back exactly as before", () => {
    const opened = rec(scenario("part_blocked").rail);
    const plain = rec(run(DEMO_GOAL, LARGE));
    if (!opened || !plain) return "no plan";
    const trip = (r: unknown) => parseContributionPeriodRecord(JSON.parse(JSON.stringify(r)));
    const same = (r: ContributionPeriodRecord) => JSON.stringify(trip(r)) === JSON.stringify(r);
    const done = (id: string, by: string) => ({ ...opened, legs: opened.legs.map((l) => (l.targetId === id ? { ...l, completedAtMs: DEC, completedBy: by, executedUsd: 0 } : l)) });
    const sum = (goldPlan: unknown) => trip({ ...opened, goldPlan });
    return (same(opened) && same(skipGoldPart(opened, DEC)) && same(markLegCompleted(opened, "paxg", "in_app_swap", DEC)) && same(plain) && !("goldPlan" in (trip(plain) ?? {}))
      && trip(done("sol", "skipped")) === null && trip(done("paxg", "usdc_held")) === null && trip(done("paxg", "manual_entry")) === null && trip({ ...opened, legs: [{ ...opened.legs[0], targetId: "xaut" }] }) === null
      && [{ sharePct: 4, beforeUsd: -5, ownUsd: 40 }, { sharePct: 4, beforeUsd: "40", ownUsd: 40 }, { sharePct: 400, beforeUsd: 0, ownUsd: 0 }, "40", null].every((g) => { const r = sum(g); return r !== null && r.goldPlan === undefined && goldAddedUpBefore(r, null) === 0; })) || "the validator reads a gold part loosely";
  });

  // ---------------- The card, the review, the funding ----------------
  await add("RP-16: THE REVIEW'S PAXG ROW — blocked: \"Swap USDC for PAXG\" stays, disabled, with the reason, and no line of its own, beside \"Skip\"; once RWA has reached the target it says so, also when the month's amounts are already fixed; on hold: no skip; nothing opens the SOL swap for it", () => {
    const { sc, rail } = scenario("part_blocked");
    const row = (v: DcaReview | undefined) => v?.legs.find((l) => l.targetId === "paxg");
    const blocked = row(reviewOf(rail)), opened = rec(rail);
    if (!blocked || !opened) return "no PAXG row";
    // SOL bought, then PAXG arrives from elsewhere: RWA is at its target. AMENDED 2026-12-28 (E39, "yes"): the part closes by itself.
    const reached = row(reviewOf(run(sc.goal, [sol(17390), usdc(13080), ...paxg(0.4)], markLegCompleted(opened, "sol", "in_app_swap", DEC))));
    // Still open at the target (this read cannot be trusted to close it, RP-30): the button waits with the reason, no line of its own.
    const waits = buildDcaReview({ cardId: "x", contributionUsd: 1000, legs: [{ targetId: "paxg", usd: 80, open: true }], funding: null, solSwapReady: false, prices: {}, gold: { block: "target_reached", swapReady: false, skipped: false } })?.legs[0];
    const review = reviewOf(rail) as DcaReview;
    const paused = row(withDcaReviewPaused(review, "safety_buffer"));
    const short = reviewOf(run(sc.goal, [sol(16470), usdc(1500)], opened));
    const host = src("components/RealWalletSuggestionsRail.tsx"), modal = src("components/DcaReviewModal.tsx");
    return (blocked.state === "open" && blocked.action?.label === "Swap USDC for PAXG" && blocked.action.disabledReason === "PAXG can\u2019t be bought right now." && blocked.note === "" && blocked.skip?.label === "Skip" && blocked.skip.kind === "skip" && blocked.shareText === "8%" && blocked.amountText === "$80"
      && reached?.state === "done" && reached.doneLabel === "Skipped" && reached.undo === undefined && reached.note === "" && reached.doneInfo?.text === "Your RWA share has reached your target." && reached.doneInfo.label === "Why PAXG is skipped"
      && waits?.action?.disabledReason === "Your RWA share has reached your target." && waits.skip?.label === "Skip" && waits.note === ""
      && paused?.skip === undefined && paused?.action?.disabledReason === "Top up your Safety Buffer first" && short?.paused != null && row(short)?.skip === undefined
      && review.legs.map((l) => l.symbol).join() === "SOL,PAXG" && review.completed === false
      && (!host || /if \(leg\.targetId === "paxg" && leg\.action\.kind === "skip"\) \{ recordGoldPartSkipped\(rail\.dcaPeriodScope\); return; \}\n\s*if \(leg\.targetId !== "sol" && leg\.targetId !== "paxg"\) return;[^]*?const actionId = target === "sol" \? DCA_SOL_ACTION_ID : DCA_GOLD_ACTION_ID;\n\s*const review = rail\.contributionReviewById\[actionId\];\n\s*const swapAction = rail\.swapActionById\?\.\[actionId\];/.test(host))
      && (!modal || /if \(!skip\) return unavailable;/.test(modal) && /onLegAction\(\{ \.\.\.leg, action: skip \}\)/.test(modal) && /\{leg\.doneLabel \?\? DCA_REVIEW_LEG_DONE\}/.test(modal))) || JSON.stringify({ blocked, reached, paused });
  });
  await add("RP-17: THE PLAN'S WORDS — with an RWA target the review names three shares (\"61% crypto / 35% stablecoin / 4% RWA\") in every month and never the two-way split, and until RWA reaches its target says the plan moves toward them (\"2. Agree\", 2026-12-28; until then \"Once RWA reaches its target, …\"); nothing says what the share has added up to (\"from december investment remove\", 2026-12-25); with no RWA target the sentence is the two-way one and no word of gold appears", () => {
    const why = (r: Rail) => r.contributionReviewById.contribution_dca?.whySection.body ?? "";
    const adding = scenario("adding_up").rail, part = scenario("part_blocked").rail, reached = scenario("target_reached").rail;
    const never = run(DEMO_GOAL, [sol(16470), usdc(14000), ...paxg(0.1)]);
    return ([adding, part].every((r) => why(r).includes("This moves your portfolio toward your recommended 61% crypto / 35% stablecoin / 4% RWA allocation.") && !/This keeps your portfolio/.test(why(r))) && /This keeps your portfolio at your recommended 61% crypto \/ 35% stablecoin \/ 4% RWA allocation\./.test(why(reached)) && [adding, part, reached].every((r) => !/63\.5%/.test(why(r)))
      && rec(adding)?.goldPlan?.ownUsd === 8 && !/So far|is added once/.test(JSON.stringify([adding, part, reached].map(reviewOf))) && !/So far:/.test(src("state/approvedCopy.ts"))
      && /\$920 to SOL and \$80 to PAXG/.test(why(part)) && /63\.5% crypto \/ 36\.5% stablecoin allocation/.test(why(never))
      && !/PAXG|RWA/.test(JSON.stringify({ c: never.cards, r: never.contributionReviewById, d: never.dcaReviewById })) && rec(never)?.goldPlan === undefined) || [why(adding), why(never)].join(" | ");
  });
  await add("RP-18: FUNDING — a PAXG part that can be bought asks for its USDC beside SOL's (\"$920 to buy SOL and $80 to buy PAXG\"); one that cannot be bought asks for none; amended 2026-12-24: covering PAXG but not SOL does not keep the USDC from Rebalance; without a PAXG part the figures have no new field", () => {
    const legs = [{ targetId: "sol" as const, usd: 550, open: true }, { targetId: "usdc" as const, usd: 370, open: true }, { targetId: "paxg" as const, usd: 80, open: true }];
    const f = computeDcaUsdcFunding({ legs, usdcAboveBufferUsd: 100 });
    const none = computeDcaUsdcFunding({ legs: legs.slice(0, 2), usdcAboveBufferUsd: 100 });
    const { sc } = scenario("part_ready");
    // $3,500 of USDC against a $3,000 Safety Buffer: $500 to use.
    const on = run(sc.goal, [sol(16470), usdc(3500)], sc.record, DEC, true), off = run(sc.goal, [sol(16470), usdc(3500)], sc.record);
    const paxgRow = (goldUsd: number, have: number) => buildDcaReview({ cardId: "x", contributionUsd: 1000, legs: [{ targetId: "paxg", usd: goldUsd, open: true }], funding: computeDcaUsdcFunding({ legs: [{ targetId: "paxg", usd: goldUsd, open: true }], usdcAboveBufferUsd: have }), solSwapReady: false, prices: {}, gold: { block: null, swapReady: true, skipped: false } })?.legs[0];
    return (f.requiredUsd === 1000 && f.goldUsd === 80 && f.shortfallUsd === 900 && dcaCanUseWalletUsdc(f) === false && dcaCanUseWalletUsdc({ ...f, availableEligibleUsd: 550 }) === true && dcaCanUseWalletUsdc(none) === false
      && buildGetUsdcSuggestion(f)?.card.description === "Your plan needs 1,000 USDC: $550 to buy SOL, $80 to buy PAXG and $370 to keep in USDC. You already have 100 USDC available."
      && !("goldUsd" in none) && none.requiredUsd === 920
      && off.dcaUsdcFunding?.goldUsd === undefined && (on.dcaUsdcFunding?.requiredUsd ?? 0) - (off.dcaUsdcFunding?.requiredUsd ?? 0) === 80
      && paxgRow(80, 100)?.action?.disabledReason === undefined && paxgRow(80, 30)?.state === "needs_usdc" && paxgRow(80, 30)?.action?.disabledReason === "Add $50 of USDC to your wallet to buy PAXG." && paxgRow(80, 30)?.skip === undefined) || JSON.stringify({ f, on: on.dcaUsdcFunding, off: off.dcaUsdcFunding, d: buildGetUsdcSuggestion(f)?.card.description });
  });

  // ---------------- The purchase lane: quotes only ----------------
  await add("RP-19: THE QUOTE LANE, on the quotes recorded 2026-12-22 — with every switch on, $100 and $500 of USDC to PAXG pass our limits as a minor pair, through GLDx (two Orca pools our pool rule cannot read: the recorded blind spot); $500.000001, any other category, direction, mint or decimals, the class off, or the switch unset, \"TRUE\" or \"1\" is refused and NO provider is asked", async () => {
    let asked = 0;
    const quote = (classOn: boolean, value: string | undefined, over: Record<string, unknown> = {}) => {
      const handler = createSwapQuoteHandler({
        now: () => DEC, env: (k) => (k === "GOLD_DCA_EXECUTION_ENABLED" ? value : undefined),
        providers: { jupiter: jupiterQuoteClient, raydium: { providerId: "raydium", async quoteExactIn() { asked += 1; return { kind: "no_route", latencyMs: 1 }; } } },
        priceSource: { sourceId: "recorded", async getUsdPrice(mint) { const usd = RECORDED_PRICES[mint]; return usd ? { usd, observedAtMs: DEC, sourceId: "recorded" } : null; } },
        liquiditySource: { sourceId: "raydium_list", async getPoolLiquidity() { return null; } }, // neither Orca pool is in Raydium's list
        fetchImpl: (async (url: string) => { asked += 1; const body = RECORDED[new URL(url).searchParams.get("amount") ?? ""]; return { ok: body != null, status: body != null ? 200 : 404, json: async () => body }; }) as unknown as typeof fetch,
      });
      const req = { method: "POST", category: "dca", suggestionId: "contribution_dca:paxg", inputMint: USDC, outputMint: APPROVED_GOLD_MINT, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "500000000", slippageBps: 50, ...over };
      return withGoldClass(classOn, () => handler(req));
    };
    for (const raw of ["100000000", "500000000"]) {
      const r = await quote(true, "true", { inputAmountRaw: raw });
      if (r.status !== 200) return `${raw}: ${JSON.stringify(r.body)}`;
      const a = r.body as SwapQuoteComparisonAssessment, jup = a.candidates.find((c) => c.providerId === "jupiter");
      if (a.selectedProviderId !== "jupiter" || !jup?.eligible || jup.liquidityAssessment.legs.length !== 2 || !jup.liquidityAssessment.legs.every((l) => l.legKind === "aggregator")) return `${raw}: ${JSON.stringify(a)}`;
    }
    asked = 0;
    const refused: Array<[string, Promise<{ status: number; body: unknown }>]> = [
      ["over $500", quote(true, "true", { inputAmountRaw: "500000001" })], ["class off", quote(false, "true")], ["switch unset", quote(true, undefined)], ["switch TRUE", quote(true, "TRUE")], ["switch 1", quote(true, "1")],
      ["rebalance", quote(true, "true", { category: "rebalance" })], ["another mint", quote(true, "true", { outputMint: GLDX })], ["decimals", quote(true, "true", { outputDecimals: 9 })],
    ];
    for (const [label, p] of refused) { const r = await p; if (r.status !== 422 || (r.body as { error?: string }).error !== "pair_not_approved") return `${label}: ${r.status} ${JSON.stringify(r.body)}`; }
    if (asked !== 0) return `a refused request asked a provider ${asked} times`;
    const allowed = withGoldClass(true, () => goldPurchaseAllowance({ inputMint: USDC, outputMint: APPROVED_GOLD_MINT, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "80000000", category: "dca" }, () => "true"));
    const p = GOLD_PURCHASE_LANE_POLICY;
    return (classifySwapPair(USDC, APPROVED_GOLD_MINT) === "unresolved" && classifySwapPair(USDC, APPROVED_GOLD_MINT, null, allowed) === "minor" && classifySwapPair(APPROVED_GOLD_MINT, "So11111111111111111111111111111111111111112", null, allowed) === "unresolved" && classifySwapPair(USDC, GLDX, null, allowed) === "unresolved"
      && p.maxPurchaseUsd === 500 && p.routeMayPassThrough.mint === GLDX && p.poolRuleBlindSpot.poolUsdOn20261222 < p.poolRuleBlindSpot.poolMinimumUsd && p.poolRuleBlindSpot.unreadPool === "FVPtVD8MxN3bU9f8rFyMeyACrYNx31gagRRHKDLwQ2i9") || "the lane is looser than the rule";
  });
  await add("RP-20: NOTHING CAN BUY PAXG TODAY (AMENDED 2026-12-24: buying is built, GT-*) — with the server's switch unset the server that builds transactions refuses USDC to PAXG (400 pair_not_approved) before any call, also with the class on; both browser switches are ON in the build since 2026-12-30 (owner: \"got it. turn on for everyone. I'll test one more time on real website\"; they were off), each can still be forced off, and with the class off the button's switch alone opens nothing; the browser prepares the exact $80 swap (6 decimals) only with its own switch on, and never over $500", async () => {
    let calls = 0;
    const handler = createSwapExecuteHandler({ quoteEndpoint: "https://example.invalid/quote", env: (k) => (k === "GOLD_DCA_EXECUTION_ENABLED" ? undefined : "true"), fetchImpl: (async () => { calls += 1; throw new Error("no network in fixtures"); }) as unknown as typeof fetch });
    const r = await withGoldClass(true, () => withGoldPurchaseButton(true, () => handler({ method: "POST", body: { actionId: DCA_GOLD_ACTION_ID, legId: "x", inputMint: USDC, outputMint: APPROVED_GOLD_MINT, inputSymbol: "USDC", outputSymbol: "PAXG", inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "80000000", slippageBps: 50, takerPublicKey: "11111111111111111111111111111111", category: "dca" } })));
    const on = scenario("part_ready").rail.swapActionById?.[DCA_GOLD_ACTION_ID], off = scenario("part_blocked").rail.swapActionById?.[DCA_GOLD_ACTION_ID];
    const { sc } = scenario("purchase_limit");
    const most = run(sc.goal, sc.positions, sc.record, DEC, true).swapActionById?.[DCA_GOLD_ACTION_ID];
    const leg = on?.status === "ready" ? on.legs[0] : null;
    return (r.status === 400 && (r.body as { error?: string }).error === "pair_not_approved" && calls === 0
      // 2026-12-30: both browser switches are ON in the build (GOLD_TURN_ON_RECORD; they were off). Each can still be forced off, and
      // with the class off the button's switch alone opens nothing — the state before, and the one a switch-off goes back to.
      && GOLD_CLASS_ENABLED === true && GOLD_PURCHASE_BUTTON_ENABLED === true && isGoldPurchaseButtonEnabled() === true && withGoldPurchaseButton(false, () => isGoldPurchaseButtonEnabled()) === false
      && withGoldClass(false, () => isGoldPurchaseButtonEnabled() === false && withGoldPurchaseButton(true, () => isGoldPurchaseButtonEnabled()) === false)
      && off === undefined && leg?.inputAsset.mint === USDC && leg.outputAsset.mint === APPROVED_GOLD_MINT && leg.outputAsset.decimals === 6 && leg.inputAmountRaw === "80000000" && leg.suggestionCategory === "dca"
      && most?.status === "ready" && most.legs[0].inputAmountRaw === "500000000") || JSON.stringify({ r, leg, off });
  });

  // ---------------- The Dashboard line, the record, everyone else ----------------
  await add("RP-21: NO LINE UNDER THE BARS ABOUT THE PLAN BUYING PAXG (Ashot, 2026-12-25: \"remove 'Your monthly plan adds PAXG until RWA reaches your target.\") — in no screen and no wording file", () => {
    const line = GOLD_RWA_ANSWERS_RECORD.approvedWording[3];
    return (line === "Your monthly plan adds PAXG until RWA reaches your target." && RWA_ALLOCATION_CARD_RECORD.ownerWords[0].includes(line.slice(0, -1))
      && ["components/DashboardBody.tsx", "state/approvedCopy.ts", "suggestions/rwaAllocationCard.ts"].every((f) => !/monthly plan adds PAXG|PLAN_ADDS|PlanAdds/.test(src(f)))) || "the line is still there";
  });
  await add("RP-22: THE RECORD — a new dated entry that claims no new words of his, quotes only replies already on record, and lists what is PROPOSED, what is not built and what must be settled before the switch; the older entries still pass; the plan strings are approved (\"wording ok\", 2026-12-24) except the ones he was not shown", () => {
    const v = validateGoldPlanStage5Record(), copy = src("state/approvedCopy.ts");
    const block = copy.slice(copy.indexOf("RWA TARGET, STAGE 5 (2026-12-24) — THE PAXG PART OF THE PLAN"), copy.indexOf("export const DCA_THREE_SHARES_TEXT"));
    const spelled = ["suggestions/dcaReview.ts", "suggestions/contributionSplitSuggestion.ts", "suggestions/dcaUsdcFunding.ts", "suggestions/useRailSuggestions.ts", "components/DcaReviewModal.tsx"].filter((f) => /["'`][^"'`\n]*(Skip PAXG|Swap USDC for PAXG|to buy PAXG|% RWA)/.test(src(f).replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "")));
    return (v.valid && validateGoldRwaAnswersRecord().valid && GOLD_PLAN_STAGE5_RECORD.newOwnerWords.length === 0 && GOLD_PLAN_STAGE5_RECORD.mustBeSettledBeforeTheSwitchIsOnNow.length === 3
      && (!copy || (/APPROVED 2026-12-24 \("wording ok"\), except the lines still marked PROPOSED/.test(block) && (block.match(/\/\*\* PROPOSED/g) ?? []).length === 0 && spelled.length === 0))) || `${v.errors.join("; ")} ${spelled.join(",")} ${(block.match(/\/\*\* PROPOSED\./g) ?? []).length}`;
  });
  await add("RP-23: NO RWA TARGET → THE PLAN AS IT WAS — with the month's record kept, for four wallets and six kinds of user (never switched on, switched off, a cell of 0, no contribution amount, weekly, occasional) everything the rail hands back is the same text with the purchase switches on or off, and carries no gold record; with the build switch off a stored `true` changes nothing", () => {
    // The suggested SALE's switch is forced off, as it was when this was written (on in the build since 2026-12-30): with it on, a user with
    // no RWA target who holds PAXG is told to sell it (RWA_OFF_SALE_RECORD; SL-*), and the rail carries the sale's own fields.
    const text = (on: boolean, button: boolean, goal: SavedGoal, ps: WalletPosition[], record: ContributionPeriodRecord | null) => withGoldClass(on, () => withGoldSaleSuggestion(false, () => withGoldPurchaseButton(button, () => JSON.stringify(
      deriveRailSuggestions({ positions: ps, pricedAsOf: DEC, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(DEC), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: DEC, contributionSchedule: { nowMs: DEC, record } }),
      // `goldTopUpWallet` is the wallet's own amounts, handed over to settle a one-off PAXG purchase: nothing on screen.
      (k, v) => (k === "evaluatedAt" || k === "goldTopUpWallet" ? undefined : v)))));
    const nov: ContributionPeriodRecord = { ...finishedNovember({ beforeUsd: 0, ownUsd: 0 }), goldPlan: undefined };
    const zero = { ...DEMO_GOAL, timeline: "1_year" };
    const goals: Array<[string, SavedGoal, SavedGoal]> = [
      ["never", DEMO_GOAL, DEMO_GOAL], ["switched off", { ...OPTED_IN, rwa_opt_in: false }, DEMO_GOAL], ["cell 0", { ...zero, rwa_opt_in: true }, zero], ["no amount", { ...DEMO_GOAL, monthly_saving_goal: null }, { ...DEMO_GOAL, monthly_saving_goal: null }],
      ["weekly", { ...DEMO_GOAL, contribution_frequency: "weekly" }, { ...DEMO_GOAL, contribution_frequency: "weekly" }], ["occasional", { ...DEMO_GOAL, contribution_frequency: "occasional" }, { ...DEMO_GOAL, contribution_frequency: "occasional" }],
    ];
    for (const ps of [[sol(16470), usdc(14000)], [sol(16470), usdc(3500)], [sol(2000), usdc(9000)], [sol(16470), usdc(1500)]]) for (const record of [null, nov]) for (const [label, goal, base] of goals) {
      const today = text(false, false, base, ps, record);
      if (text(true, true, goal, ps, record) !== today || text(true, false, goal, ps, record) !== today) return `${label}: the switches changed the plan`;
      if (/goldPlan|paxg|PAXG|"rwa"/.test(today)) return `${label}: gold in a plan with no RWA target`;
      if (text(false, true, OPTED_IN, ps, record) !== text(false, false, DEMO_GOAL, ps, record)) return `${label}: the stored answer changed something with the build switch off`;
    }
    return true;
  });
  await add("RP-24: the gallery shows every state the checks above measure (cases 14 to 21), draws them with the product's own card and review, and saves nothing", () => {
    const page = src("pages/rwaPlanTestingFixtures.tsx"), tab = src("pages/rwaTargetTestingFixtures.tsx");
    return (RWA_PLAN_SCENARIOS.map((s) => s.key).join() === "adding_up,part_blocked,part_ready,purchase_limit,target_reached,small_portfolio_stop,unpriced,buffer_incomplete"
      && RWA_PLAN_SCENARIOS.every((s, i) => s.label.startsWith(`${14 + i} · `)) && RWA_PLAN_SCENARIOS.filter((s) => s.purchaseButton).length === 1
      && (!page || (!/contributionPeriodStore|useLendWallet|localStorage|fetch\(/.test(page) && /<SuggestionCard /.test(page) && /<DcaReviewModal/.test(page))) && (!tab || /\.\.\.RWA_PLAN_GALLERY_CASES[,\]]/.test(tab) /* amended 2026-12-24: the stage 6 cases follow */)) || RWA_PLAN_SCENARIOS.map((s) => s.label).join(" ; ");
  });

  // ---------------- After the review of stages 5 and 6 (2026-12-24) ----------------
  await add("RP-25: \"Ok\"; AMENDED 2026-12-28 (GOLD_THREE_PART_RECORD: the Rebalance card's own figures are the three-way ones, and \"Buy PAXG\" may show for a user with a plan) — SWITCHING RWA ON NEVER ADDS OR REMOVES ANOTHER CARD, WITH THE MONTH'S RECORD KEPT: for 4 kinds of plan (monthly, weekly, quarterly, occasional) and 60 mixes of wallet and amount, with an open PAXG part that cannot be bought, a Rebalance card is there or not, and points the same way, as with RWA off; every other card but the plan's own, \"Buy PAXG\" and the USDC a deposit is offered is the same text, on the first read and on the next; \"Buy PAXG\" never shows beside a Rebalance card that can be acted on; the reviewer's wallet (SOL $2,000, USDC $4,000) keeps no Rebalance card. The one exception: on a small portfolio whose crypto is already at its buffer-first target the USDC to SOL card goes (SOL $2,000 + USDC $3,100: \"Swap $100\" with RWA off, none with RWA on), and only a plan that just keeps USDC sets its PAXG dollars aside from Kamino", () => {
    const plan = (c: { id: string; type: string }) => c.type === "dca_buy" || c.type === "dca_completed" || /contribution|get_usdc/.test(c.id);
    const others = (r: Rail, only?: RegExp) => r.cards.filter((c) => !plan(c) && (!only || only.test(c.type))).map((c) => `${c.title} | ${c.description} | ${c.impact_text}`).join(" ; ");
    let parts = 0, kaminoLess = 0, gone = 0;
    for (const freq of ["monthly", "weekly", "quarterly", "occasional"]) for (const C of [1000, 5000, 9000]) for (const s of [2000, 6000, 12000, 16470]) for (const u of [3100, 3390, 4000, 5090, 9000]) for (const button of [false, true]) {
      const goal: SavedGoal = { ...DEMO_GOAL, monthly_saving_goal: C, contribution_frequency: freq }, on = { ...goal, rwa_opt_in: true }, ps = [sol(s), usdc(u)];
      const nov = freq === "monthly" ? { ...finishedNovember({ beforeUsd: 0, ownUsd: C * 0.04 }), contributionUsd: C } : null;
      let a = run(goal, ps, nov && { ...nov, goldPlan: undefined }, DEC, button), b = run(on, ps, nov, DEC, button);
      for (const read of [1, 2]) {
        const at = `${freq}, $${C}, SOL ${s}, USDC ${u}, button ${button}, read ${read}`;
        const way = (r: Rail) => r.cards.filter((c) => /rebalance/.test(c.type)).map((c) => (/of USDC to SOL/.test(c.impact_text) ? "USDC>SOL" : /SOL to USDC/.test(c.impact_text) ? "SOL>USDC" : c.title)).join();
        // THE ONE EXCEPTION (2026-12-28, REBALANCE_BUFFER_FIRST_RECORD): the Safety Buffer ($3,000) sets the stablecoins and crypto is
        // already at its buffer-first share of the rest — the USDC above the buffer is RWA's, so the USDC to SOL card goes.
        const cryptoAtTarget = 3000 > (s + u) * 0.3504 && s >= ((s + u - 3000) * 60.96) / 64.96;
        if (way(a) !== way(b) && !(cryptoAtTarget && way(a) === "USDC>SOL" && way(b) === "")) return `${at}: Rebalance changed: ${others(a, /rebalance/)} -> ${others(b, /rebalance/)}`;
        if (way(a) !== way(b)) gone += 1;
        const buys = b.cards.some((c) => c.id === "buy_paxg");
        if (buys && (!button || b.cards.some((c) => /rebalance/.test(c.type) && c.status !== "disabled"))) return `${at}: Buy PAXG with the button off or beside a Rebalance card`;
        // What a deposit is offered changes with the USDC the other two take.
        const rest = (r: Rail) => r.cards.filter((c) => !plan(c) && !/rebalance|buy_paxg/.test(c.type) && !/USDC/.test(`${c.title}${c.description}${c.impact_text}`)).map((c) => `${c.title} | ${c.description} | ${c.impact_text}`).join(" ; ");
        if (rest(a) !== rest(b)) return `${at}: ${rest(a)} -> ${rest(b)}`;
        if (others(a) !== others(b)) kaminoLess += 1;
        if (legUsd(rec(b), "paxg") > 0) parts += 1;
        a = run(goal, ps, rec(a), DEC, button); b = run(on, ps, rec(b), DEC, button);
      }
    }
    const nov = finishedNovember({ beforeUsd: 0, ownUsd: 40 });
    const his = run(OPTED_IN, [sol(2000), usdc(4000)], nov), hundred = run({ ...OPTED_IN, monthly_saving_goal: 5000 }, [sol(2000), usdc(3100)], nov, DEC, true);
    return (parts > 200 && kaminoLess > 0 && legUsd(rec(his), "paxg") === 80 && others(his, /rebalance/) === "" && gone > 0 && others(hundred, /rebalance/) === "" && /Swap \$100 of USDC/.test(others(run({ ...DEMO_GOAL, monthly_saving_goal: 5000 }, [sol(2000), usdc(3100)], null, DEC, true), /rebalance/))) || `${parts} ${kaminoLess} ${others(his)} ${others(hundred)}`;
  });
  await add("RP-26: \"stop at the target\", ONCE THE MONTH'S AMOUNTS ARE FIXED — $500 of PAXG planned, SOL bought, then PAXG arrives from elsewhere (target $2,280): with $1,800 held $480 is offered, with $2,160 held $120, on the row, the swap and what remains; the lowered amount has an info icon with the reason (2026-12-28, E40), the full one has not; with $8.40 missing nothing is offered, the part closes by itself (AMENDED 2026-12-28, E39: \"yes\"); the record keeps the planned $500", () => {
    const goal: SavedGoal = { ...OPTED_IN, monthly_saving_goal: 12500 };
    const opened = rec(run(goal, [sol(30000), usdc(27000)], null, DEC, true));
    if (!opened || legUsd(opened, "paxg") !== 500) return legsText(opened);
    const acted = markLegCompleted(opened, "sol", "in_app_swap", DEC);
    const at = (tokens: number) => {
      const r = run(goal, [sol(30000), usdc(27000 - tokens * 3600), ...paxg(tokens)], acted, DEC, true), v = reviewOf(r), l = v?.legs.find((x) => x.targetId === "paxg"), s = r.swapActionById?.[DCA_GOLD_ACTION_ID];
      return [l?.amountText, s?.status === "ready" ? s.legs[0].inputAmountRaw : "none", v?.progress.remainingText, l?.action?.disabledReason ?? "enabled", l?.skip?.label ?? "no skip", legUsd(rec(r), "paxg")].join(" / ");
    };
    const got = [at(0.1), at(0.5), at(0.6), at(0.631)].join(" | ");
    const want = "$500 / 500000000 / $500 remaining / enabled / no skip / 500 | $480 / 480000000 / $480 remaining / enabled / no skip / 500 | $120 / 120000000 / $120 remaining / enabled / no skip / 500 | $500 / none / $0 remaining / enabled / no skip / 500";
    const info = (tokens: number) => reviewOf(run(goal, [sol(30000), usdc(27000 - tokens * 3600), ...paxg(tokens)], acted, DEC, true))?.legs.find((x) => x.targetId === "paxg")?.amountInfo;
    const cut = info(0.6), whole = info(0.1);
    if (cut?.label !== "Why $120" || cut.text !== "This was $500. You only need $120 more to reach your RWA target, so the other $380 stays in your wallet as USDC." || /This was/.test(whole?.text ?? "") || info(0.631) !== undefined) return JSON.stringify({ cut, whole });
    return got === want || got;
  });
  await add("RP-30: THE TARGET IS REACHED DURING THE MONTH (owner, 2026-12-28, E39: \"yes\") — the open PAXG part closes by itself and the month finishes; nothing closes on a read that cannot be trusted (SOL sent or not yet in the wallet, a purchase nobody could verify, wallet read in part, a price missing, Safety Buffer not full), and it is NEVER SAVED: the saved record keeps the part open, so the next read below the target offers it again (a read that missed half the portfolio, too); an occasional contribution keeps its \"Skip\", and its card asks for it (\"yes, build it for occasional plans, wording ok\") only when PAXG is all that is left and RWA is at its target; a part the user skipped has no Undo while RWA is at its target, and has it again below it", () => {
    const { sc, rail } = scenario("part_blocked");
    const opened = rec(rail);
    if (!opened) return "no plan";
    const full = [sol(17390), usdc(13080), ...paxg(0.4)], acted = markLegCompleted(opened, "sol", "in_app_swap", DEC);
    const how = (record: ContributionPeriodRecord, positions = full, more: { walletReadPartial?: boolean } = {}) => {
      const r = runRwaPlanRail({ goal: sc.goal, positions, purchaseButton: true, ...more }, record, DEC);
      const row = reviewOf(r)?.legs.find((l) => l.targetId === "paxg");
      return rec(r)?.legs.some((l) => l.completedBy === "skipped") ? "SAVED" : row?.doneLabel ?? "open";
    };
    const raw = opened.baseline.walletUsdcRaw;
    const usdcNow = String(13080 * 1e6);
    const landed: ContributionPeriodRecord = { ...acted, pendingSwapSpend: { usd: 920, walletUsdcRawBefore: usdcNow } };
    const sending: ContributionPeriodRecord = { ...markLegCompleted({ ...opened, legs: [...opened.legs, { targetId: "btc", usd: 1, completedAtMs: null, completedBy: null, executedUsd: null }] }, "btc", "manual_entry", DEC), solSwapAttempt: { sentAtMs: DEC - 1000, walletUsdcRawBefore: usdcNow, usd: 920 } };
    const unclear: ContributionPeriodRecord = { ...acted, goldUnclear: { sentAtMs: DEC - 3_600_000, walletUsdcRawBefore: raw, walletPaxgRawBefore: "0", usd: 80 } };
    const got = {
      closed: how(acted), landed: how(landed), sending: how(sending), unclear: how(unclear), partial: how(acted, full, { walletReadPartial: true }),
      unpriced: how(acted, [...full, { ...sol(500), id: "x", type: "token", symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", priceUsd: null, valueUsd: null } as unknown as WalletPosition]),
      buffer: how(acted, [sol(17390), usdc(1500), ...paxg(0.4)]), below: how(acted, [sol(17390), usdc(13080), ...paxg(0.1)]),
    };
    const done = run(sc.goal, full, acted), kept = rec(done), closed = skipGoldPart(acted, DEC);
    // SOL $30,000 not read this time (nothing says so): RWA looks at its target. The next read has it again.
    const big = [sol(47390), usdc(13080), ...paxg(0.4)], missed = how(acted, full), after = how(rec(run(sc.goal, full, acted)) ?? acted, big);
    const occGoal: SavedGoal = { ...sc.goal, contribution_frequency: "occasional" };
    const occOpen = rec(run(occGoal, [sol(16470), usdc(14000)], null));
    const occText = (r: ContributionPeriodRecord | null, positions = full) => (r && run(occGoal, positions, r).cards.find((c) => c.type === "dca_buy")?.description) ?? "no card";
    const occSol = occOpen && markLegCompleted(occOpen, "sol", "in_app_swap", DEC), occTexts = [occText(occSol), occText(occSol, [sol(17390), usdc(13080)])];
    const occRow = occOpen && reviewOf(run(occGoal, full, markLegCompleted(occOpen, "sol", "in_app_swap", DEC)))?.legs.find((l) => l.targetId === "paxg");
    const untouched = rec(run(sc.goal, full, opened));
    const undo = (tokens: number) => reviewOf(run(sc.goal, [sol(17390), usdc(13080), ...paxg(tokens)], closed))?.legs.find((l) => l.targetId === "paxg")?.undo?.label ?? "none";
    const want = { closed: "Skipped", landed: "open", sending: "open", unclear: "open", partial: "open", unpriced: "open", buffer: "open", below: "open" };
    if (!/^You\u2019ve invested \$\d+ of your \$1,000 contribution\. Your RWA share has reached your target\. Skip PAXG to finish this contribution\.$/.test(occTexts[0]) || !/left to invest in PAXG\.$/.test(occTexts[1])) return JSON.stringify(occTexts);
    return (JSON.stringify(got) === JSON.stringify(want) && missed === "Skipped" && after === "open" && occRow?.state === "open" && occRow.skip?.label === "Skip" && occRow.action?.disabledReason === "Your RWA share has reached your target."
      && kept?.status === "partially_completed" && done.contributionPeriod?.progress?.status === "completed" && done.contributionPeriod.changed === false && done.cards.some((c) => c.type === "dca_completed") && !done.cards.some((c) => c.type === "dca_buy")
      && untouched != null && !untouched.legs.some((l) => l.targetId === "paxg") && undo(0.4) === "none" && undo(0.1) === "Undo") || JSON.stringify({ got, missed, after, occRow, kept: kept?.status, untouched: legsText(untouched), undo: [undo(0.4), undo(0.1)] });
  });
  await add("RP-27: PROPOSED — UNDER $10 MISSING NOTHING ADDS UP and no sentence promises PAXG: SOL $150 + USDC $3,000 (the whole RWA target is $9): after 14 months nothing has added up", () => {
    const ps = [sol(150), usdc(3000)];
    let stored: ContributionPeriodRecord | null = null, r: Rail | null = null;
    for (let m = 0; m < 14; m++) { r = run(OPTED_IN, ps, stored, Date.UTC(2026, 11 + m, 7)); const x = rec(r); if (!x) return "no plan"; if (x.goldPlan?.beforeUsd || x.goldPlan?.ownUsd) return `month ${m + 1}: ${JSON.stringify(x.goldPlan)}`; stored = finish(x); }
    const card = deriveRwaAllocationCard({ rwaTarget: r?.targetSummary?.rwa, wholeTotalUsd: 3150, stableUsd: 3000, goldUsd: 0, goldUnpriced: false, bufferTargetUsd: 3000 });
    return (card !== null && stored?.goldPlan?.beforeUsd === 0 && stored.goldPlan.ownUsd === 0) || JSON.stringify(stored?.goldPlan);
  });
  await add("RP-28: WITH A LOAN the plan stops at the figure the Dashboard card shows (\"Yes\") — SOL $16,470, USDC $14,000, a $6,000 loan: with $1,080 of PAXG the card recommends $1,022 and nothing is bought (it bought $120); with $900 the purchase is cut to the $114 missing", () => {
    const loan = { ...usdc(0), id: "loan", type: "protocol", symbol: "USDH", mint: "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", side: "borrowed", amount: "1", uiAmount: 6000, valueUsd: -6000, detection: "protocol_position" } as unknown as WalletPosition;
    const buys = (tokens: number, owes: boolean) => legUsd(rec(run(OPTED_IN, [sol(16470), usdc(14000), ...(owes ? [loan] : []), ...paxg(tokens)], finishedNovember({ beforeUsd: 0, ownUsd: 80 }))), "paxg");
    const got = [buys(0.3, true), buys(0.25, true), buys(0.3, false), buys(0.25, false)].join();
    return got === "0,114,120,120" || got;
  });
  await add("RP-29: A PURCHASE REQUEST GETS EVERY CHECK OF AN ORDINARY ONE — with every switch on, one that carries rpcUrl, an amount that is not a whole number, or slippage outside the limits is refused and no provider is asked; the purchase switch is on for exactly \"true\" (\" true\", \"true \" and \"TRUE\" are off)", async () => {
    let asked = 0;
    const count = { async quoteExactIn() { asked += 1; return { kind: "no_route" as const, latencyMs: 1 }; } };
    const handler = createSwapQuoteHandler({
      now: () => DEC, env: () => "true", providers: { jupiter: { providerId: "jupiter", ...count }, raydium: { providerId: "raydium", ...count } } as never,
      priceSource: { sourceId: "recorded", async getUsdPrice() { return null; } }, liquiditySource: { sourceId: "none", async getPoolLiquidity() { return null; } },
      fetchImpl: (async () => { asked += 1; throw new Error("no network in fixtures"); }) as unknown as typeof fetch,
    });
    const ask = (over: Record<string, unknown>) => withGoldClass(true, () => handler({ method: "POST", category: "dca", suggestionId: "contribution_dca:paxg", inputMint: USDC, outputMint: APPROVED_GOLD_MINT, inputDecimals: 6, outputDecimals: 6, inputAmountRaw: "80000000", slippageBps: 50, ...over } as never));
    const got: string[] = [];
    for (const over of [{ rpcUrl: "https://example.invalid" }, { inputAmountRaw: "80.5" }, { slippageBps: 5000 }, { slippageBps: 0 }]) { const r = await ask(over); got.push(`${r.status} ${(r.body as { error?: string }).error}`); }
    const refusedAsked = asked, control = await ask({});
    const on = [" true", "true ", "TRUE", "1", "", undefined].filter((v) => isGoldDcaExecutionEnabled(() => v));
    return (got.every((g) => g.startsWith("400 ")) && refusedAsked === 0 && control.status === 200 && asked > 0 && on.length === 0) || JSON.stringify({ got, refusedAsked, control: control.status, on });
  });

  await add("RP-30: \"sol should be the priority\" (2026-12-24) — PAXG NEVER TAKES USDC THAT SOL NEEDS: SOL $920 + PAXG $80; with $500 or $999 neither the review row nor the prepared swap offers PAXG, and the row says SOL comes first and how much is missing in all; with $1,000 it does; once SOL is done $80 is enough", () => {
    const legs = (solOpen: boolean) => [{ targetId: "sol" as const, usd: 920, open: solOpen }, { targetId: "paxg" as const, usd: 80, open: true }];
    const row = (have: number, solOpen = true) => buildDcaReview({ cardId: "x", contributionUsd: 1000, legs: legs(solOpen), funding: computeDcaUsdcFunding({ legs: legs(solOpen), usdcAboveBufferUsd: have }), solSwapReady: true, prices: {}, gold: { block: null, swapReady: true, skipped: false } })?.legs.find((l) => l.targetId === "paxg");
    const a = row(500), b = row(999), c = row(1000), d = row(80, false);
    // The rail's prepared swap, at the same gallery month with the purchase button on: only once both are covered.
    const { sc } = scenario("part_ready");
    const prepared = (usd: number) => run(sc.goal, [sol(2000), usdc(3000 + usd)], sc.record, DEC, true); // $3,000 Safety Buffer; short of crypto, so the plan buys SOL
    const has = (r: Rail) => DCA_GOLD_ACTION_ID in (r.swapActionById ?? {});
    const short = has(prepared(500)), full = has(prepared(1000)), planned = legsText(rec(prepared(500)));
    return (a?.state === "needs_usdc" && a.note === "Your USDC goes to SOL first. PAXG needs $80 on top of that." && /\$500/.test(a.action?.disabledReason ?? "") && b?.state === "needs_usdc" && /\$1 /.test(b.action?.disabledReason ?? "")
      && c?.state === "open" && !c.action?.disabledReason && d?.state === "open" && !d.action?.disabledReason && planned === "sol 920, paxg 80" && short === false && full === true && GOLD_SOL_FIRST_RECORD.ownerWords === "sol should be the priority") || JSON.stringify({ a, b, c, d, planned, short, full });
  });

  await add("RP-31: ANSWER 4 (2026-12-24) — GOLD SWITCHED OFF IN A STARTED MONTH: SOL bought, PAXG open → it closes by itself, invests $0, and the month is complete; the same when the build switch goes off; with gold still on, or no goal read, it stays open; the plan card is gone", () => {
    const { sc, rail } = scenario("part_blocked");
    const acted = markLegCompleted(rec(rail)!, "sol", "in_app_swap", DEC);
    const paxgOf = (r: Rail) => rec(r)?.legs.find((l) => l.targetId === "paxg");
    const off = run({ ...sc.goal, rwa_opt_in: false }, sc.positions, acted), on = run(sc.goal, sc.positions, acted);
    const args = (goal: SavedGoal | null) => ({ positions: sc.positions, pricedAsOf: DEC, goal, dataMode: "real_wallet" as const, externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(DEC), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: DEC, contributionSchedule: { nowMs: DEC, record: acted } });
    const build = withGoldClass(false, () => deriveRailSuggestions(args(sc.goal))) as Rail, noGoal = withGoldClass(true, () => deriveRailSuggestions(args(null))) as Rail;
    return (paxgOf(off)?.completedBy === "skipped" && paxgOf(off)?.executedUsd === 0 && rec(off)?.status === "completed" && !off.cards.some((c) => c.type === "dca_buy")
      && paxgOf(build)?.completedBy === "skipped" && paxgOf(on)?.completedAtMs == null && on.cards.some((c) => c.type === "dca_buy") && paxgOf(noGoal)?.completedBy !== "skipped") || JSON.stringify([off, build, on, noGoal].map((r) => [rec(r)?.status, paxgOf(r)]));
  });
  await add("RP-32: ANSWER 7 (2026-12-24) — WHAT HAD ADDED UP SURVIVES A TARGET THAT DISAPPEARS: $40 from November; a horizon of 1 Year in December keeps the $40, adds nothing and buys nothing, in the same month and in the next; back at 5 Years PAXG is $80 again; switching gold off himself drops it; monthly and occasional", () => {
    const year: SavedGoal = { ...OPTED_IN, timeline: "1_year" };
    const nov = finishedNovember({ beforeUsd: 0, ownUsd: 40 });
    // $500 of USDC above the $3,000 Safety Buffer: the 1 Year plan ($1,000 kept in USDC) is still open, so the month follows the goal back.
    const SHORT = [sol(16_470), usdc(3500)];
    const gone = rec(run(year, SHORT, nov)), again = rec(run(OPTED_IN, SHORT, gone));
    // With the USDC there the 1 Year month is finished at once. Like the app, a read that hands back no record leaves the stored one.
    const JAN = Date.UTC(2027, 0, 7, 10);
    const held = rec(run(year, LARGE, nov)), stored = rec(run(OPTED_IN, LARGE, held)) ?? held;
    const jan = rec(run(year, SHORT, held, JAN)), janBack = rec(run(OPTED_IN, LARGE, stored, JAN));
    const dropped = rec(run(OPTED_IN, SHORT, rec(run({ ...OPTED_IN, rwa_opt_in: false }, SHORT, gone))));
    const occ = { contribution_frequency: "occasional" as const, monthly_saving_goal: 200 };
    const first = rec(run({ ...OPTED_IN, ...occ }, LARGE));
    const second = first && rec(run({ ...year, ...occ }, LARGE, finish(first), DEC + 120_000));
    const third = rec(run({ ...OPTED_IN, ...occ }, LARGE, second, DEC + 180_000));
    const is = (r: ContributionPeriodRecord | null, before: number, own: number, paxgUsd: number) => r?.goldPlan?.beforeUsd === before && r.goldPlan.ownUsd === own && legUsd(r, "paxg") === paxgUsd;
    return (is(gone, 40, 0, 0) && held?.status === "completed" && is(held, 40, 0, 0) && is(again, 40, 40, 80) && is(jan, 40, 0, 0) && is(janBack, 40, 40, 80) && is(dropped, 0, 40, 40) && goldAddedUpBefore(second, null) === 8 && legUsd(second, "paxg") === 0 && is(third, 8, 8, 16)
      && GOLD_RWA_FIFTH_ANSWERS_RECORD.answers.map((a) => a.n).join() === "1,2,4,5,6,7,8") || JSON.stringify([gone, again, held, jan, janBack, dropped, first, second, third].map((r) => [legsText(r), r?.goldPlan]));
  });

  return checks;
}
