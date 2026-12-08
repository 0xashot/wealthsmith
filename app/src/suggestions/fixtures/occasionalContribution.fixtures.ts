/**
 * occasionalContribution.fixtures — investing for a plan with NO schedule (Ashot, 2026-12-08).
 * Every rail check runs the real rail (deriveRailSuggestions) on a sample wallet; nothing here is hand-built.
 *
 * WITH AN AMOUNT IN THE GOAL ("how much do you usually expect to invest each time?")
 *   OCC-1  the contribution of that amount is simply there — "Your $1,000 Investment", button "Review"; no entry card
 *   OCC-2  short on USDC → still that one card (never "Add USDC for Your Plan"); its review says what is missing
 *   OCC-3  until acted on it follows the goal's amount; once acted on its amounts are fixed
 *   OCC-4  finished → reads as done; the next one opens when the review is closed, or a minute later; no countdown
 *   OCC-5  Skip Remaining (part invested) → a fresh contribution, at once; untouched → no such button
 *   OCC-6  nothing while the Safety Buffer is short
 * WITHOUT ONE
 *   OCC-7  the record only watches; USDC that arrives opens a contribution of exactly that money
 *   OCC-8  the watermark: arrivals under the minimum add up; it follows the balance down, never up
 *   OCC-9  never more than what is above the Safety Buffer; the money is not counted twice
 *   OCC-10 untouched, it follows the money; Discard Plan removes it; finished, nothing re-opens for what is left
 * BOTH
 *   OCC-11 the record's own rules: parsing, the goal's amount, the user's request in the store
 *   OCC-12 scheduled plans are untouched; wiring
 *   OCC-13 on screen: Skip Remaining keeps the review open; closing a finished review lets the next one open
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { markSolBoughtInApp, parseContributionPeriodRecord, type ContributionPeriodRecord } from "../contributionSchedule";
import { CONTRIBUTION_DCA_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_ID } from "../contributionSplitSuggestion";
import { DCA_DISCARD_PLAN_LABEL, DCA_SKIP_REMAINING_LABEL } from "../dcaReview";
import { GET_USDC_CARD_ID } from "../dcaUsdcFunding";
import {
  followOccasionalWatermarkDown, occasionalGoalAmountUsd, occasionalNewUsdcUsd, occasionalPeriodId, occasionalWatching, openOccasionalWatch,
  OCCASIONAL_MIN_CONTRIBUTION_USD, OCCASIONAL_NEXT_AFTER_MS, type OccasionalRequest,
} from "../occasionalContribution";
import { getContributionPeriodRecord, requestOccasionalCancel, requestOccasionalContribution, resetContributionPeriodRecords, saveContributionPeriodRecord } from "../contributionPeriodStore";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const manualBtc = (amount: number) => ({ id: "manual-BTC", source: "wallet", type: "token", symbol: "BTC", name: "BTC", amount: String(amount), uiAmount: amount, decimals: 8, priceUsd: 90000, valueUsd: amount * 90000, detection: "manual_entry" }) as unknown as WalletPosition;

/** The Safety Buffer target is $3,000 (DEMO_GOAL). */
const NOW = Date.parse("2026-12-07T10:00:00Z");
/** Occasional, "$1,000 each time" (the goal's amount). */
const GOAL_1000: SavedGoal = { ...DEMO_GOAL, contribution_frequency: "occasional" };
const GOAL_500: SavedGoal = { ...GOAL_1000, monthly_saving_goal: 500 };
/** Occasional, with no amount in the goal. */
const NO_AMOUNT: SavedGoal = { ...GOAL_1000, monthly_saving_goal: null };
const raw = (usd: number) => String(Math.round(usd * 1e6));
const BTC0 = 300 / 90000;

type Rail = ReturnType<typeof deriveRailSuggestions>;
function rail(usdcUsd: number, record: ContributionPeriodRecord | null, o: { solUsd?: number; t?: number; request?: OccasionalRequest; goal?: SavedGoal; btc?: number } = {}): Rail {
  const nowMs = NOW + (o.t ?? 0);
  return deriveRailSuggestions({
    positions: [sol(o.solUsd ?? 5400), usdc(usdcUsd)], pricedAsOf: nowMs, goal: o.goal ?? GOAL_1000, dataMode: "demo_fixture", externalMeasurementPositions: o.btc != null ? [manualBtc(o.btc)] : [],
    marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    contributionSchedule: { nowMs, record, occasionalRequest: o.request ?? null },
  });
}
const rec = (r: Rail) => r.contributionPeriod?.record ?? null;
const dca = (r: Rail) => r.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID);
const getUsdc = (r: Rail) => r.cards.find((c) => c.id === GET_USDC_CARD_ID);
const review = (r: Rail) => r.dcaReviewById?.[CONTRIBUTION_DCA_CARD_ID];
const total = (r: ContributionPeriodRecord | null) => Math.round((r?.legs ?? []).reduce((t, l) => t + l.usd, 0) * 100) / 100;
const legs = (r: ContributionPeriodRecord | null) => (r?.legs ?? []).map((l) => `${l.targetId}:${l.usd}`).join(",");
const legUsd = (r: ContributionPeriodRecord | null, id: string) => r?.legs.find((l) => l.targetId === id)?.usd ?? 0;
const code = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

export function runOccasionalContributionFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  /* ================= WITH AN AMOUNT IN THE GOAL ================= */
  // $4,200 of USDC ($1,200 above the buffer), BTC added by hand — so the plan has a SOL part and a BTC part.
  const first = rail(4200, null, { btc: BTC0 });
  const plan = rec(first);
  const again = rail(4200, plan, { t: 1000, btc: BTC0 });

  add("OCC-1: with an amount in the goal the contribution is simply there — \"Your $1,000 Investment\", button \"Review\" — with no entry card and nothing to type", (() => {
    const card = dca(first);
    const rv = review(first);
    return plan != null && plan.frequency === "occasional" && plan.occasional?.source === "manual" && plan.occasional.watermarkUsdcRaw === null &&
      plan.contributionUsd === 1000 && total(plan) === 1000 && plan.periodId === occasionalPeriodId(NOW) && plan.dueAtMs === NOW && plan.nextDueAtMs === NOW &&
      !!card && card.title === "Your $1,000 Investment" && card.cta.label === "Review" && card.is_top_pick === false && (card.allocationRows ?? []).length >= 2 &&
      card.description === "Split your $1,000 contribution as shown below to move your portfolio toward your target allocation." &&
      !!rv && rv.title === "Your $1,000 Investment" && rv.intro === card.description && rv.occasional === true && rv.completed === false &&
      // Exactly one contribution card of any kind, and nothing asks for an amount.
      first.cards.filter((c) => c.category === "contribution_plan").length === 1 && !first.cards.some((c) => /Invest When/.test(c.title)) &&
      // The same read again: the same contribution — nothing new is opened.
      again.contributionPeriod?.changed === false && rec(again)?.periodId === plan.periodId;
  })(), "always there");

  add("OCC-2: short on USDC → still that one card — never \"Add USDC for Your Plan\" (it would be there for good) — and its review says what is missing", (() => {
    // $100 above the buffer; the plan needs more than that for SOL.
    const short = rail(3100, null);
    const rv = review(short);
    // A SCHEDULED plan in the same wallet does get the Add USDC card.
    const monthly = rail(3100, null, { goal: DEMO_GOAL });
    return !!dca(short) && getUsdc(short) === undefined && !short.cards.some((c) => c.is_top_pick && c.category === "contribution_plan") &&
      !!rv && rv.fundingNotice != null && /^Add [0-9,]+ USDC to Continue$/.test(rv.fundingNotice.title) &&
      rv.legs.find((l) => l.targetId === "sol")?.action?.disabledReason != null &&
      getUsdc(monthly) !== undefined;
  })(), "no Add USDC card");

  // The SOL part bought in the app; the wallet read shows it.
  const solUsd = legUsd(plan, "sol");
  const bought = plan ? markSolBoughtInApp(plan, { walletUsdcRawBefore: raw(4200), nowMs: NOW + 5000, executedUsd: solUsd }) : null;
  const partial = rail(4200 - solUsd, bought, { solUsd: 5400 + solUsd, t: 6000, btc: BTC0 });

  add("OCC-3: until acted on it follows the goal's amount (changed in the goal section); once acted on, its amounts are fixed", (() => {
    const changed = rail(4200, plan, { t: 2000, btc: BTC0, goal: GOAL_500 });
    const changedAfter = rail(4200 - solUsd, bought, { solUsd: 5400 + solUsd, t: 6000, btc: BTC0, goal: GOAL_500 });
    // The amount removed from the goal: an untouched one is left as it is (nothing replaces it by itself).
    const removed = rail(4200, plan, { t: 2000, btc: BTC0, goal: NO_AMOUNT });
    return rec(changed)?.contributionUsd === 500 && total(rec(changed)) === 500 && rec(changed)?.periodId === plan?.periodId && dca(changed)?.title === "Your $500 Investment" &&
      solUsd > 0 && rec(changedAfter)?.contributionUsd === 1000 && rec(changedAfter)?.periodId === plan?.periodId &&
      rec(removed)?.contributionUsd === 1000 &&
      occasionalGoalAmountUsd(20) === null && occasionalGoalAmountUsd(50) === 50 && occasionalGoalAmountUsd(1000.126) === 1000.13 &&
      occasionalGoalAmountUsd(null) === null && occasionalGoalAmountUsd("500") === null && occasionalGoalAmountUsd(Number.NaN) === null;
  })(), "follows the goal");

  // The BTC part recorded too (the hand-entered amount is up): every part is done.
  const btcAfter = BTC0 + legUsd(plan, "btc") / 90000;
  const finished = rail(4200 - solUsd, rec(partial), { solUsd: 5400 + solUsd, t: 7000, btc: btcAfter });
  add("OCC-4: finished → it reads as done (no countdown, no completed card); the next one opens when its review is closed, or a minute later", (() => {
    const done = rec(finished);
    const soon = rail(4200 - solUsd, done, { solUsd: 5400 + solUsd, t: 9000, btc: btcAfter });
    const closed = rail(4200 - solUsd, done, { solUsd: 5400 + solUsd, t: 9000, btc: btcAfter, request: { kind: "open", atMs: NOW + 8500 } });
    const later = rail(4200 - solUsd, done, { solUsd: 5400 + solUsd, t: 7000 + OCCASIONAL_NEXT_AFTER_MS, btc: btcAfter });
    // A request made BEFORE it was finished does not open the next one early.
    const stale = rail(4200 - solUsd, done, { solUsd: 5400 + solUsd, t: 9000, btc: btcAfter, request: { kind: "open", atMs: NOW + 6500 } });
    return done != null && done.status === "completed" && done.periodId === plan?.periodId && occasionalWatching(done) && done.occasional?.watermarkUsdcRaw === raw(4200 - solUsd) &&
      dca(finished) === undefined && finished.cards.find((c) => c.id === CONTRIBUTION_DCA_COMPLETED_CARD_ID) === undefined &&
      review(finished)?.completed === true && review(finished)?.cancel === null &&
      rec(soon)?.periodId === done.periodId && dca(soon) === undefined && rec(stale)?.periodId === done.periodId &&
      rec(closed)?.periodId === occasionalPeriodId(NOW + 9000) && rec(closed)?.contributionUsd === 1000 && rec(closed)?.status === "pending" && !!dca(closed) &&
      OCCASIONAL_NEXT_AFTER_MS === 60_000 && rec(later)?.periodId === occasionalPeriodId(NOW + 7000 + OCCASIONAL_NEXT_AFTER_MS) && !!dca(later);
  })(), "finished");

  add("OCC-5: Skip Remaining (part of it invested) → a fresh contribution, at once — the review has one to show; an untouched one has no such button", (() => {
    const skipped = rail(4200 - solUsd, rec(partial), { solUsd: 5400 + solUsd, t: 8000, btc: BTC0, request: { kind: "cancel", atMs: NOW + 7500 } });
    const fresh = rec(skipped);
    // A Skip asked for an EARLIER contribution does not end this one.
    const staleSkip = rail(4200 - solUsd, rec(partial), { solUsd: 5400 + solUsd, t: 8000, btc: BTC0, request: { kind: "cancel", atMs: NOW - 1 } });
    return review(partial)?.cancel?.label === DCA_SKIP_REMAINING_LABEL && DCA_SKIP_REMAINING_LABEL === "Skip Remaining" &&
      review(partial)?.cancel?.description === "What you’ve already invested stays invested. The remaining parts are dropped and a new plan starts." &&
      review(first)?.cancel === null &&
      fresh != null && fresh.periodId === occasionalPeriodId(NOW + 8000) && fresh.contributionUsd === 1000 && fresh.status === "pending" &&
      fresh.legs.every((l) => l.completedBy !== "in_app_swap" && l.completedBy !== "manual_entry") &&
      // The fresh one reads $0 (Ashot, 2026-12-08): USDC that merely sits in the wallet is not counted — its row is
      // not "Allocated" and has no button — so there is no Skip button on it either.
      review(skipped)?.completed === false && review(skipped)?.cancel === null && !!dca(skipped) &&
      review(skipped)?.progress.completedText === "$0 invested" && fresh.legs.some((l) => l.targetId === "usdc") && fresh.legs.every((l) => l.completedAtMs == null) &&
      review(skipped)?.legs.find((l) => l.targetId === "usdc")?.state === "open" && review(skipped)?.legs.find((l) => l.targetId === "usdc")?.action === null &&
      // …and it is counted LAST: once SOL and BTC are done, the USDC is held and the contribution is finished.
      (() => {
        const s2 = legUsd(fresh, "sol");
        const b2 = BTC0 + legUsd(fresh, "btc") / 90000;
        const solDone = markSolBoughtInApp(fresh, { walletUsdcRawBefore: raw(4200 - solUsd), nowMs: NOW + 8500, executedUsd: s2 });
        const mid = rail(4200 - solUsd - s2, solDone, { solUsd: 5400 + solUsd + s2, t: 9000, btc: BTC0 });
        const end = rail(4200 - solUsd - s2, rec(mid), { solUsd: 5400 + solUsd + s2, t: 9500, btc: b2 });
        return rec(mid)?.legs.find((l) => l.targetId === "usdc")?.completedAtMs == null && review(mid)?.cancel?.label === DCA_SKIP_REMAINING_LABEL &&
          rec(end)?.status === "completed" && rec(end)?.legs.find((l) => l.targetId === "usdc")?.completedBy === "usdc_held";
      })() &&
      rec(staleSkip)?.periodId === plan?.periodId;
  })(), "skip remaining");

  add("OCC-6: nothing while the Safety Buffer is short — no card, no contribution; the record only watches", (() => {
    const short = rail(2500, null);
    return dca(short) === undefined && getUsdc(short) === undefined && rec(short)?.legs.length === 0 && (short.contributionPeriod?.blockers ?? []).includes("safety_buffer_not_fully_funded");
  })(), "buffer first");

  /* ================= WITHOUT AN AMOUNT IN THE GOAL ================= */
  const idle = rail(4200, null, { goal: NO_AMOUNT });
  const watch = rec(idle);
  const arrived = rail(4700, watch, { t: 3000, goal: NO_AMOUNT });
  const opened = rec(arrived);

  add("OCC-7: with no amount in the goal the record only watches — USDC already held is not 'new'; USDC that arrives opens a contribution of exactly that money", (() => {
    const idleAgain = rail(4200, watch, { t: 1000, goal: NO_AMOUNT });
    const arrivedAgain = rail(4700, opened, { t: 4000, goal: NO_AMOUNT });
    const card = dca(arrived);
    return watch != null && watch.legs.length === 0 && watch.contributionUsd === 0 && watch.occasional?.source === null && watch.occasional.watermarkUsdcRaw === raw(4200) &&
      occasionalWatching(watch) && dca(idle) === undefined && review(idle) === undefined && idleAgain.contributionPeriod?.changed === false && dca(idleAgain) === undefined &&
      opened != null && opened.occasional?.source === "new_usdc" && opened.contributionUsd === 500 && total(opened) === 500 && opened.baseline.walletUsdcRaw === raw(4700) &&
      !!card && card.title === "Your New Investment" && card.cta.label === "Review" &&
      card.description === "You have $500 of new USDC in your wallet. Split it as shown below to move your portfolio toward your target allocation." &&
      review(arrived)?.legs.find((l) => l.targetId === "sol")?.action?.disabledReason === undefined &&
      arrivedAgain.contributionPeriod?.changed === false && rec(arrivedAgain)?.periodId === opened.periodId;
  })(), "new USDC");

  add("OCC-8: the watermark — arrivals under the minimum open nothing and add up; it follows the wallet's USDC down, never up", (() => {
    const small = rail(4230, watch, { t: 2000, goal: NO_AMOUNT });
    const smallAgain = rail(4260, rec(small), { t: 2500, goal: NO_AMOUNT });
    const spent = rail(4000, watch, { t: 2000, goal: NO_AMOUNT });
    const back = rail(4200, rec(spent), { t: 3000, goal: NO_AMOUNT });
    const w = openOccasionalWatch({ baseline: { walletUsdcRaw: raw(100), manualBtc: null, manualEth: null }, nowMs: NOW });
    return OCCASIONAL_MIN_CONTRIBUTION_USD === 50 && dca(small) === undefined && rec(small)?.occasional?.watermarkUsdcRaw === raw(4200) &&
      rec(smallAgain)?.occasional?.source === "new_usdc" && rec(smallAgain)?.contributionUsd === 60 &&
      rec(spent)?.occasional?.watermarkUsdcRaw === raw(4000) && rec(spent)?.periodId === watch?.periodId &&
      rec(back)?.occasional?.source === "new_usdc" && rec(back)?.contributionUsd === 200 &&
      followOccasionalWatermarkDown(w, raw(150)) === w && followOccasionalWatermarkDown(w, raw(40)).occasional?.watermarkUsdcRaw === raw(40) &&
      followOccasionalWatermarkDown(w, "not-a-number") === w;
  })(), "watermark");

  add("OCC-9: never more than what is above the Safety Buffer — and money that arrived is not counted twice (held, and again as the contribution)", (() => {
    const short = rail(2500, null, { goal: NO_AMOUNT });
    const stillShort = rail(2900, rec(short), { t: 1000, goal: NO_AMOUNT });
    // $800 arrives in all: $500 of it completes the buffer, $300 is above it.
    const over = rail(3300, rec(stillShort), { t: 2000, goal: NO_AMOUNT });
    const w = openOccasionalWatch({ baseline: { walletUsdcRaw: raw(1000), manualBtc: null, manualEth: null }, nowMs: NOW });
    // The split of $500 that arrived is the split the goal's $500 gets BEFORE that money is in the wallet.
    const goalFirst = rec(rail(4200, null, { goal: GOAL_500 }));
    return dca(short) === undefined && dca(stillShort) === undefined && rec(stillShort)?.occasional?.watermarkUsdcRaw === raw(2500) &&
      rec(over)?.occasional?.source === "new_usdc" && rec(over)?.contributionUsd === 300 &&
      occasionalNewUsdcUsd(w, raw(1800), 300) === 300 && occasionalNewUsdcUsd(w, raw(1800), 5000) === 800 && occasionalNewUsdcUsd(w, raw(1800), 0) === 0 &&
      occasionalNewUsdcUsd(w, raw(1800), null) === 0 && occasionalNewUsdcUsd(w, raw(900), 5000) === 0 && occasionalNewUsdcUsd(w, "1000019999", 5000) === 0.01 &&
      opened != null && goalFirst != null && legs(opened) === legs(goalFirst) && legs(opened) !== "";
  })(), "buffer, one measurement");

  add("OCC-10: untouched, a new-USDC contribution follows the money; Discard Plan removes it; finished, what is left in the wallet is not 'new'", (() => {
    const more = rail(5000, opened, { t: 5000, goal: NO_AMOUNT });
    const gone = rail(4200, opened, { t: 6000, goal: NO_AMOUNT });
    const partlyGone = rail(4400, opened, { t: 6000, goal: NO_AMOUNT });
    const discarded = rail(4700, opened, { t: 6000, goal: NO_AMOUNT, request: { kind: "cancel", atMs: NOW + 5500 } });
    const newSol = legUsd(opened, "sol");
    const newBought = opened ? markSolBoughtInApp(opened, { walletUsdcRawBefore: raw(4700), nowMs: NOW + 7000, executedUsd: newSol }) : null;
    const done = rail(4700 - newSol, newBought, { solUsd: 5400 + newSol, t: 8000, goal: NO_AMOUNT });
    const afterDone = rail(4700 - newSol, rec(done), { solUsd: 5400 + newSol, t: 8000 + 2 * OCCASIONAL_NEXT_AFTER_MS, goal: NO_AMOUNT });
    // While it was open another $400 arrived: it is new the moment this one is done — on the same read.
    const late = rail(4700 - newSol + 400, newBought, { solUsd: 5400 + newSol, t: 8000, goal: NO_AMOUNT });
    return rec(more)?.contributionUsd === 800 && dca(more)?.description.startsWith("You have $800 of new USDC") === true &&
      rec(gone)?.legs.length === 0 && rec(gone)?.occasional?.watermarkUsdcRaw === raw(4200) && dca(gone) === undefined && rec(partlyGone)?.contributionUsd === 200 &&
      review(arrived)?.cancel?.label === DCA_DISCARD_PLAN_LABEL && DCA_DISCARD_PLAN_LABEL === "Discard Plan" &&
      rec(discarded)?.legs.length === 0 && rec(discarded)?.occasional?.watermarkUsdcRaw === raw(4700) && dca(discarded) === undefined &&
      newSol > 0 && rec(done)?.status === "completed" && rec(done)?.occasional?.watermarkUsdcRaw === raw(4700 - newSol) && dca(done) === undefined &&
      afterDone.contributionPeriod?.changed === false && dca(afterDone) === undefined &&
      rec(late)?.occasional?.source === "new_usdc" && rec(late)?.contributionUsd === 400 &&
      // A part taken back after it was finished (Undo): it is open again, and holds no watermark while it is.
      (() => {
        const d = rec(done);
        const undone = d ? { ...d, legs: d.legs.map((l) => (l.targetId === "sol" ? { ...l, completedAtMs: null, completedBy: null, executedUsd: null } : l)) } : null;
        const reopened = rec(rail(4700 - newSol, undone, { solUsd: 5400 + newSol, t: 9500, goal: NO_AMOUNT }));
        return reopened?.periodId === d?.periodId && reopened?.occasional?.watermarkUsdcRaw === null && reopened?.occasional?.source === "new_usdc";
      })();
  })(), "new USDC lifecycle");

  /* ================= BOTH ================= */
  add("OCC-11: the record's own rules — parsing, and the user's request in the store", (() => {
    const scope = "OccWallet11111111111111111111111111111111111";
    resetContributionPeriodRecords(null);
    const parsedWatch = watch ? parseContributionPeriodRecord(JSON.parse(JSON.stringify(watch))) : null;
    const parsedOpen = opened ? parseContributionPeriodRecord(JSON.parse(JSON.stringify(opened))) : null;
    // Only an occasional record may hold no assets; an occasional one must say what it is.
    const monthlyEmpty = parseContributionPeriodRecord({ ...watch, frequency: "monthly" });
    const noDetail = parseContributionPeriodRecord({ ...watch, occasional: undefined });
    const badSource = parseContributionPeriodRecord({ ...opened, occasional: { source: "airdrop", watermarkUsdcRaw: null } });
    const noMark = parseContributionPeriodRecord({ ...watch, occasional: { source: null, watermarkUsdcRaw: null } });
    if (watch) saveContributionPeriodRecord(scope, watch);
    requestOccasionalContribution(scope, NOW + 500);
    requestOccasionalCancel(null);
    requestOccasionalContribution(null);
    const stored = getContributionPeriodRecord(scope);
    resetContributionPeriodRecords(undefined);
    return parsedWatch?.legs.length === 0 && parsedWatch.occasional?.watermarkUsdcRaw === raw(4200) && parsedOpen?.occasional?.source === "new_usdc" &&
      monthlyEmpty === null && noDetail === null && badSource === null && noMark === null && stored?.periodId === watch?.periodId;
  })(), "record rules");

  add("OCC-12: scheduled plans are untouched, and the wiring is in place — the hook hands the user's request to the rail; the store drops it once acted on", (() => {
    const monthly = rail(4200, null, { goal: DEMO_GOAL });
    const hook = code("src/suggestions/useRailSuggestions.ts");
    const store = code("src/suggestions/contributionPeriodStore.ts");
    return rec(monthly)?.frequency === "monthly" && rec(monthly)?.occasional === undefined && dca(monthly)?.title === "Your December Investment" &&
      review(monthly)?.cancel === null && review(monthly)?.occasional === false &&
      /const occasionalRequest = useOccasionalRequest\(contributionScope\);/.test(hook) && /record: periodRecord, occasionalRequest \}/.test(hook) &&
      /if \(asked && record\.frequency === "occasional" && record\.openedAtMs >= asked\.atMs\)/.test(store) && /OCCASIONAL_REQUEST_TTL_MS = 60_000/.test(store);
  })(), "wiring");

  add("OCC-13: on screen — no entry card and no amount input; Skip Remaining keeps the review open; closing a FINISHED occasional review lets the next one open", (() => {
    const railUi = code("src/components/RealWalletSuggestionsRail.tsx");
    const modal = code("src/components/DcaReviewModal.tsx");
    const demo = code("src/suggestions/useDemoContributionRail.ts");
    const cards = code("src/suggestions/contributionSplitSuggestion.ts");
    return !/Invest When You|OCCASIONAL_START|AmountModal/.test(railUi + cards) && !existsSync(join(process.cwd(), "src/components/OccasionalAmountModal.tsx")) &&
      // Skip Remaining: the request, nothing shown "done ahead" carried over — and NO close().
      /const onCancelInvestment = \(\) => \{\s*if \(!rail\) return;\s*requestOccasionalCancel\(rail\.dcaPeriodScope\);\s*setDcaDoneAhead\(\[\]\);\s*\};/.test(railUi) &&
      /onCancelInvestment=\{onCancelInvestment\}/.test(railUi) &&
      /if \(opened\?\.dcaReview && closing\?\.occasional && withDcaPartsDone\(closing, dcaDoneAhead\)\.completed\) requestOccasionalContribution\(rail\?\.dcaPeriodScope\);/.test(railUi) &&
      // The button is not offered while a purchase is being prepared or confirmed; its tip opens inside the dialog.
      /review\.cancel && onCancelInvestment && busyTargetId == null && !review\.legs\.some\(\(l\) => l\.state === "confirming"\)/.test(modal) &&
      /swap-confirm__approve-tip swap-confirm__approve-tip--start/.test(modal) &&
      /record, occasionalRequest \}/.test(demo);
  })(), "screens");

  return checks;
}
