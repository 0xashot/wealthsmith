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
import { SOL_SWAP_CONFIRM_WINDOW_MS, markLegCompleted, markSolBoughtInApp, markSolSwapSent, parseContributionPeriodRecord, type ContributionPeriodRecord } from "../contributionSchedule";
import { CONTRIBUTION_DCA_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_ID } from "../contributionSplitSuggestion";
import { DCA_DISCARD_PLAN_LABEL, DCA_SKIP_REMAINING_LABEL } from "../dcaReview";
import { GET_USDC_CARD_ID } from "../dcaUsdcFunding";
import { BUFFER_SUGGESTION_ID } from "../bufferSuggestion";
import { REBALANCE_SUGGESTION_ID } from "../rebalanceSuggestion";
import {
  followOccasionalWatermarkDown, occasionalGoalAmountUsd, occasionalNewUsdcUsd, occasionalPeriodId, occasionalWatching, openOccasionalWatch,
  OCCASIONAL_MIN_CONTRIBUTION_USD, OCCASIONAL_NEXT_AFTER_MS, type OccasionalRequest,
} from "../occasionalContribution";
import { getContributionPeriodRecord, replaceContributionPeriodRecord, saveDerivedContributionPeriodRecord, requestOccasionalCancel, requestOccasionalContribution, resetContributionPeriodRecords, saveContributionPeriodRecord } from "../contributionPeriodStore";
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
function rail(usdcUsd: number, record: ContributionPeriodRecord | null, o: { solUsd?: number; t?: number; request?: OccasionalRequest; goal?: SavedGoal; btc?: number; readAt?: number; partial?: boolean } = {}): Rail {
  const nowMs = NOW + (o.t ?? 0);
  return deriveRailSuggestions({
    positions: [sol(o.solUsd ?? 5400), usdc(usdcUsd)], pricedAsOf: o.readAt != null ? NOW + o.readAt : nowMs, ...(o.partial ? { walletReadPartial: true, walletUsdcMissing: true } : {}), goal: o.goal ?? GOAL_1000, dataMode: "demo_fixture", externalMeasurementPositions: o.btc != null ? [manualBtc(o.btc)] : [],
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
      review(partial)?.cancel?.description === "What you’ve already invested stays invested. The remaining parts are dropped and a new plan starts." && review(partial)?.cancel?.closedText === undefined &&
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
      // Nothing takes its place, so the review closes and says so (owner, 2026-12-29) — not when the goal has an amount by now.
      review(arrived)?.cancel?.description === "Removes this plan. Your USDC stays in your wallet. A new plan opens when more USDC arrives." &&
      review(arrived)?.cancel?.closedText === "Plan discarded." &&
      (() => { const c = review(rail(4700, opened, { t: 6000, goal: GOAL_1000 }))?.cancel; return c?.label === DCA_DISCARD_PLAN_LABEL && c.closedText === undefined; })() &&
      (() => {
        const withBtc = rec(rail(4700, watch, { t: 4000, goal: NO_AMOUNT, btc: BTC0 }));
        const half = withBtc ? markSolBoughtInApp(withBtc, { walletUsdcRawBefore: raw(4700), nowMs: NOW + 7000, executedUsd: legUsd(withBtc, "sol") }) : null;
        const c = review(rail(4700 - legUsd(withBtc, "sol"), half, { solUsd: 5400 + legUsd(withBtc, "sol"), t: 8000, goal: NO_AMOUNT, btc: BTC0 }))?.cancel;
        return c?.label === DCA_SKIP_REMAINING_LABEL && c.closedText === "Remaining parts skipped." &&
          c.description === "What you\u2019ve already invested stays invested. The remaining parts are dropped. A new plan opens when more USDC arrives.";
      })() &&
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

  add("OCC-14: A PLAN THAT WAS ENDED STAYS ENDED (owner, 2026-12-29: \"Yes fix all these five\") — USDC that arrived meanwhile is still new; an incomplete read, or one made before the plan ended (a second tab), opens nothing; an amount taken out of the goal leaves a plan that can be discarded", (() => {
    const o = { goal: NO_AMOUNT, btc: BTC0 };
    const w = rec(rail(4200, null, { ...o, t: 0 })), open = rec(rail(4700, w, { ...o, t: 1000 })), sol1 = legUsd(open, "sol");
    if (!w || !open || !(sol1 >= 50) || legUsd(open, "btc") === 0) return false;
    const bought = markSolBoughtInApp(open, { walletUsdcRawBefore: raw(4700), nowMs: NOW + 2000, executedUsd: sol1 });
    const have = { ...o, solUsd: 5400 + sol1 }, half = rec(rail(4700 - sol1, bought, { ...have, t: 3000 }));
    const cancel = (t: number): OccasionalRequest => ({ kind: "cancel", atMs: NOW + t });
    // 1. $2,000 arrived before Skip Remaining: a plan of exactly that. Without it: none, then or later.
    const late = rail(6700 - sol1, half, { ...have, t: 5000, request: cancel(4900) });
    const skipped = rail(4700 - sol1, half, { ...have, t: 5000, request: cancel(4900) }), after = rec(skipped);
    // …also when the read does not show the SOL purchase yet: what it spent is not new.
    const early = rail(4700, bought, { ...o, t: 5000, readAt: 1500, request: cancel(4900) }), earlyNext = rail(4700 - sol1, rec(early), { ...have, t: 9000 });
    // 2. The USDC missing from one read.
    const blind = rail(0, after, { ...have, t: 6000, partial: true }), sees = rail(4700 - sol1, rec(blind), { ...have, t: 7000 });
    const openBlind = rail(0, open, { ...o, t: 6000, partial: true }), first = rail(0, null, { ...o, t: 0, partial: true });
    // 4. A tab whose read is from before the purchase; and an older, LOWER one does not lower the mark either.
    const oldTab = rail(4700, after, { ...o, t: 6000, readAt: 1500 }), lowTab = rail(4200, after, { ...o, t: 6000, readAt: 500 }), oldOpen = rail(4200, open, { ...o, t: 6000, readAt: 500 });
    const real = rail(4900 - sol1, after, { ...have, t: 8000 });
    // 5. The goal's amount taken out while its plan is untouched.
    const goalPlan = rec(rail(4200, null, { btc: BTC0 })), left = rail(4200, goalPlan, { ...o, t: 4000 }), gone = rail(4200, rec(left), { ...o, t: 6000, request: cancel(5000) });
    const watches = (x: Rail) => (rec(x)?.legs.length === 0 && dca(x) === undefined);
    return rec(late)?.contributionUsd === 2000 && watches(skipped) && after?.occasional?.watermarkUsdcRaw === raw(4700 - sol1) &&
      watches(early) && watches(earlyNext) &&
      watches(blind) && rec(blind)?.occasional?.watermarkUsdcRaw === raw(4700 - sol1) && watches(sees) &&
      rec(openBlind)?.periodId === open.periodId && legs(rec(openBlind)) === legs(open) && rec(first) === null &&
      watches(oldTab) && rec(lowTab)?.occasional?.watermarkUsdcRaw === raw(4700 - sol1) && rec(oldOpen)?.periodId === open.periodId && rec(real)?.contributionUsd === 200 &&
      review(left)?.cancel?.label === DCA_DISCARD_PLAN_LABEL && review(left)?.cancel?.closedText === "Plan discarded." && watches(gone);
  })(), "ended plans");

  add("OCC-15: …AND WITH TWO TABS OR A SLOW READ (found in review, 2026-12-29) — an older read keeps the balance the plan was opened on, split again or discarded; a purchase the read does not show yet is not new money; only a read without the USDC holds a plan back", (() => {
    const o = { goal: NO_AMOUNT, btc: BTC0 }, cancel = (t: number): OccasionalRequest => ({ kind: "cancel", atMs: NOW + t });
    const w = rec(rail(3600, null, { ...o, t: 0 })), open = rec(rail(4100, w, { ...o, t: 1000 }));
    if (!w || open?.contributionUsd !== 500) return false;
    const watches = (x: Rail) => rec(x)?.legs.length === 0 && dca(x) === undefined;
    // The other tab still holds $3,600.
    const tab2 = rail(3600, open, { ...o, t: 3000, readAt: 500 }), tab2Next = rail(4100, rec(tab2), { ...o, t: 5000 });
    const thrown = rail(3600, open, { ...o, t: 3000, readAt: 500, request: cancel(2900) }), thrownNext = rail(4100, rec(thrown), { ...o, t: 5000 });
    // SOL bought, and a later read that still shows the old USDC.
    const s1 = legUsd(open, "sol"), bought = markSolBoughtInApp(open, { walletUsdcRawBefore: raw(4100), nowMs: NOW + 2000, executedUsd: s1 });
    const slow = rail(4100, bought, { ...o, t: 5000, request: cancel(4900) }), slowNext = rail(4100 - s1, rec(slow), { ...o, solUsd: 5400 + s1, t: 9000 });
    const slowLate = rail(4100 - s1 + 700, rec(slow), { ...o, solUsd: 5400 + s1, t: 9000 });
    // The amount was taken out of the goal and the last part done by hand: $500 that arrives next is new.
    const goalPlan = rec(rail(4200, null, { btc: BTC0 }));
    const allDone = goalPlan ? goalPlan.legs.reduce((r, l) => markLegCompleted(r, l.targetId, l.targetId === "usdc" ? "usdc_held" : "manual_entry", NOW + 4000), goalPlan) : null;
    const settled = rail(4200, allDone, { ...o, t: 4500, readAt: 3000 }), arrivedNext = rail(4700, rec(settled), { ...o, t: 9000 });
    // Only Token-2022 or SOL missing: the USDC is known, and the plan opens.
    const other = deriveRailSuggestions({ positions: [sol(5400), usdc(4100)], pricedAsOf: NOW + 1000, walletReadPartial: true, goal: NO_AMOUNT, dataMode: "demo_fixture", externalMeasurementPositions: [manualBtc(BTC0)],
      marketConditionsCacheInput: buildDemoMarketCacheInput(NOW + 1000), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW + 1000, contributionSchedule: { nowMs: NOW + 1000, record: w, occasionalRequest: null } });
    const got = { base: rec(tab2)?.baseline.walletUsdcRaw === raw(4100), same: rec(tab2Next)?.contributionUsd, thrown: watches(thrown) && watches(thrownNext), slow: watches(slow) && watches(slowNext), slowLate: rec(slowLate)?.contributionUsd,
      arrived: rec(arrivedNext)?.contributionUsd, other: rec(other)?.contributionUsd };
    return JSON.stringify(got) === JSON.stringify({ base: true, same: 500, thrown: true, slow: true, slowLate: 700, arrived: 500, other: 500 });
  })(), "two tabs");

  add("OCC-16: …AND THE TWO TABS STOP — each splits the untouched plan from its own balance; this one writes its split once per wallet read, then leaves the other's", (() => {
    const scope = "OCC16wallet", settles = (goal: SavedGoal, before: number, now: number) => {
      const w = rec(rail(before, null, { goal: NO_AMOUNT, btc: BTC0, t: 0 }));
      const theirs = rec(rail(now, w, { goal, btc: BTC0, t: 1000 }));
      if (!theirs || theirs.legs.length === 0) return false;
      const mine = rec(rail(before, theirs, { goal, btc: BTC0, t: 3000, readAt: 500 }));
      if (!mine || legs(mine) === legs(theirs)) return false; // the two do differ
      resetContributionPeriodRecords(null);
      try {
        const wrote = [1, 2, 3].map((n) => {
          replaceContributionPeriodRecord(scope, theirs); // the other tab
          saveDerivedContributionPeriodRecord(scope, rec(rail(before, theirs, { goal, btc: BTC0, t: 3000 + n, readAt: 500 }))!, "read 1");
          return legs(getContributionPeriodRecord(scope)) === legs(mine);
        });
        saveDerivedContributionPeriodRecord(scope, mine, "read 2");
        return wrote.join() === "true,false,false" && legs(getContributionPeriodRecord(scope)) === legs(mine);
      } finally { resetContributionPeriodRecords(null); }
    };
    return settles(GOAL_1000, 3600, 4600) && settles(NO_AMOUNT, 3600, 4600);
  })(), "each writes once");

  add("OCC-17: A SOL PURCHASE IS NOT \"LANDED\" BECAUSE THE USDC COULD NOT BE READ (2026-12-29) — scheduled and occasional plans: a sent purchase waits for a read that has the USDC; no plan is opened or split on a read without it", (() => {
    const one = (goal: SavedGoal) => {
      const o = { goal, btc: BTC0 }, open = rec(rail(4200, null, o)), s = legUsd(open, "sol");
      if (!open || !(s > 0)) return "no SOL part";
      const sent = markSolSwapSent(open, { walletUsdcRawBefore: raw(4200), nowMs: NOW + 1000, usd: s });
      const solDone = (r: ContributionPeriodRecord | null) => r?.legs.find((l) => l.targetId === "sol")?.completedAtMs != null;
      const late = SOL_SWAP_CONFIRM_WINDOW_MS + 5000;
      // The read without the USDC, soon and long after: still being confirmed.
      const blind = [2000, late].map((t) => rec(rail(0, sent, { ...o, t, partial: true })));
      if (blind.some((r) => solDone(r) || r?.solSwapAttempt == null)) return "settled on a read without the USDC";
      // Then the wallet says: the USDC is still there → not bought; down by the amount → bought.
      const failed = rec(rail(4200, blind[1], { ...o, t: late + 1000 })), landed = rec(rail(4200 - s, blind[1], { ...o, solUsd: 5400 + s, t: late + 1000 }));
      if (solDone(failed) || failed?.solSwapAttempt != null || !solDone(landed)) return "the next read did not settle it";
      // Nothing opened on such a read; the next one opens it on the real balance, its USDC part not \"arrived\".
      const none = rail(0, null, { ...o, partial: true }), first = rec(rail(4200, rec(none), { ...o, t: 1000 }));
      if (rec(none)?.legs.length || first?.baseline.walletUsdcRaw !== raw(4200) || first.legs.some((l) => l.completedAtMs != null)) return "opened without the USDC";
      // Nothing on screen asks for USDC the wallet may hold: no Safety Buffer or Add USDC card, no Rebalance; the review waits, with Refresh.
      const shown = [rail(0, open, { ...o, t: 2000, partial: true }), rail(0, sent, { ...o, t: 2000, partial: true }), rail(0, null, { ...o, partial: true })];
      if (shown.some((r) => r.cards.some((c) => c.id === BUFFER_SUGGESTION_ID || c.id === GET_USDC_CARD_ID || c.id === REBALANCE_SUGGESTION_ID) || r.dcaUsdcFunding != null)) return "a card asks for USDC";
      if (shown.slice(0, 2).some((r) => review(r)?.paused?.description !== "We couldn’t read your USDC balance. You can continue once it loads." || review(r)?.paused?.refresh !== true || review(r)?.legs.some((l) => l.action && !l.action.disabledReason))) return "the review does not wait";
      // (The same wallet, its USDC read: the Rebalance card is there; marked unread, it is not.)
      const heavy = { ...o, solUsd: 60000 }, seen = rail(4200, null, heavy), unread = deriveRailSuggestions({ positions: [sol(60000), usdc(4200)], pricedAsOf: NOW, walletReadPartial: true, walletUsdcMissing: true, goal, dataMode: "demo_fixture", externalMeasurementPositions: [manualBtc(BTC0)],
        marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW, contributionSchedule: { nowMs: NOW, record: null, occasionalRequest: null } });
      // …and with the Safety Buffer complete, the open plan's review waits all the same: no BTC entry or Skip is recorded on such a read.
      const funded = deriveRailSuggestions({ positions: [sol(5400), usdc(4200)], pricedAsOf: NOW + 2000, walletReadPartial: true, walletUsdcMissing: true, goal, dataMode: "demo_fixture", externalMeasurementPositions: [manualBtc(BTC0)],
        marketConditionsCacheInput: buildDemoMarketCacheInput(NOW + 2000), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW + 2000, contributionSchedule: { nowMs: NOW + 2000, record: open, occasionalRequest: null } });
      if (review(funded)?.paused?.refresh !== true || review(funded)?.legs.some((l) => (l.action && !l.action.disabledReason) || l.skip || l.undo)) return "the review of a funded plan does not wait";
      if (!seen.cards.some((c) => c.id === REBALANCE_SUGGESTION_ID) || unread.cards.some((c) => c.id === REBALANCE_SUGGESTION_ID)) return `Rebalance: ${seen.cards.map((c) => c.id)} / ${unread.cards.map((c) => c.id)}`;
      // An untouched plan is left as it is.
      const kept = rec(rail(0, open, { ...o, t: 2000, partial: true }));
      return (legs(kept) === legs(open) && kept?.baseline.walletUsdcRaw === open.baseline.walletUsdcRaw) || "split without the USDC";
    };
    const got = [one({ ...DEMO_GOAL, contribution_frequency: "monthly" }), one(GOAL_1000)];
    return got.every((g) => g === true);
  })(), "waits for the USDC");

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
      /const occasionalRequest = useOccasionalRequest\(contributionScope\);/.test(hook) && /record: periodRecordNow, occasionalRequest, /.test(hook) &&
      /if \(asked && record\.frequency === "occasional" && record\.openedAtMs >= asked\.atMs\)/.test(store) && /OCCASIONAL_REQUEST_TTL_MS = 60_000/.test(store);
  })(), "wiring");

  add("OCC-13: on screen — no entry card and no amount input; Skip Remaining keeps the review open when a fresh plan takes its place, and closes it when none does; closing a FINISHED occasional review lets the next one open", (() => {
    const railUi = code("src/components/RealWalletSuggestionsRail.tsx");
    const modal = code("src/components/DcaReviewModal.tsx");
    const demo = code("src/suggestions/useDemoContributionRail.ts");
    const cards = code("src/suggestions/contributionSplitSuggestion.ts");
    return !/Invest When You|OCCASIONAL_START|AmountModal/.test(railUi + cards) && !existsSync(join(process.cwd(), "src/components/OccasionalAmountModal.tsx")) &&
      // Skip Remaining: the request, nothing shown "done ahead" carried over — closed only when no plan takes its place (closedText), and before the request: closing may ask for the next one.
      /const onCancelInvestment = \(\) => \{\s*if \(!rail\) return;\s*const closedText = rail\.dcaPeriodScope \? shownDcaReview\?\.cancel\?\.closedText : undefined;\s*if \(closedText\) close\(\);\s*requestOccasionalCancel\(rail\.dcaPeriodScope\);\s*setDcaDoneAhead\(\[\]\);\s*if \(closedText\) requestWalletPortfolioRefresh\(\);\s*if \(closedText\) setToasts\(/.test(railUi) && /\} else if \(lookForUsdc \|\| [^\n]*\{\s*(?:\/\/[^\n]*\s*)*requestWalletPortfolioRefresh\(\);/.test(railUi) &&
      /onCancelInvestment=\{solBuyAsked \? undefined : onCancelInvestment\}/.test(railUi) && /const solBuyAsked = useWalletBeingAsked\(solPurchaseKey\(rail\?\.dcaPeriodScope \?\? rebalanceScope\), /.test(railUi) && /const key = solPurchaseKey\(step\.periodScope\);[^]*?const answered = walletAsked\(key, step\);\s*try \{\s*const outcome = await ask\(\);[^]*?\} finally \{ answered\(\); \}/.test(railUi) &&
      /if \(opened\?\.dcaReview && closing\?\.occasional && withDcaPartsDone\(closing, dcaDoneAhead\)\.completed\) requestOccasionalContribution\(rail\?\.dcaPeriodScope\);/.test(railUi) &&
      // The button is not offered while a purchase is being prepared or confirmed; its tip opens inside the dialog.
      /review\.cancel && onCancelInvestment && busyTargetId == null && !review\.legs\.some\(\(l\) => l\.state === "confirming"\)/.test(modal) &&
      /className="dca-review__footer-actions">[\s\S]*onClick=\{onCancelInvestment\}[\s\S]*onClick=\{onClose\}/.test(modal) &&
      /record, occasionalRequest \}/.test(demo);
  })(), "screens");

  return checks;
}
