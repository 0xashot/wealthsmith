/**
 * contributionSchedule — WHEN a DCA contribution is due, and whether this period's has been done. PURE.
 *
 * THE RULES (Ashot, 2026-12-07). An actionable DCA suggestion is generated only when:
 *   1. the Safety Buffer is fully funded;
 *   2. the user has a contribution amount;
 *   3. the user has a contribution frequency (from their existing financial profile — nothing new is asked);
 *   4. the scheduled contribution date has arrived;
 *   5. this period's contribution has not been completed.
 *
 * THE SCHEDULE IS THE CALENDAR'S, NOT THE USER'S (his choice: "Fixed calendar dates"), in UTC:
 *   monthly    the 1st of each month;
 *   quarterly  the 1st of January, April, July and October;
 *   weekly     every Monday;
 *   biweekly   every second Monday, counted from Monday 2026-01-05.
 * "Occasional" has no schedule, so it never produces a scheduled DCA.
 * A period runs from its date to the next one. Because the dates are the calendar's, WHEN a contribution is completed
 * never moves the schedule: December's, scheduled for Dec 1 and completed on Dec 7, is followed by January's on Jan 1.
 * A period that was never completed simply lapses (his choice: "Only the current period") — amounts never stack up.
 *
 * THE PERIOD IS A RECORD THE HOST KEEPS (ContributionPeriodRecord). It is opened once per period with the amounts of
 * that period's split and the balances seen then, and is only ever updated by completions. So refreshing the app or
 * recalculating suggestions reads the same record back: no second set of DCA cards, no new amounts for the same
 * period, and a completed asset stays completed.
 *
 * WHAT COMPLETES EACH ASSET (his answer, 2026-12-07):
 *   SOL        the user swapped USDC to SOL in the app (the swap landed) — reported by the host, markSolBoughtInApp;
 *   USDC       the amount arrived in the wallet: wallet USDC is up by at least the USDC amount since the period opened;
 *   BTC / ETH  the user added it by hand: the manually entered amount is higher than when the period opened.
 *
 * This module decides and records; it moves nothing, signs nothing and reads no clock or storage of its own.
 */
import { getContributionFrequencyDefinition, resolveContributionFrequencyId } from "./contributionFrequencyPolicy";
import type { ContributionLegTargetId } from "./contributionAllocationSplit";

export type ScheduledFrequencyId = "weekly" | "biweekly" | "monthly" | "quarterly";

const DAY_MS = 86_400_000;
/** Monday 2026-01-05 00:00 UTC — the Monday biweekly dates are counted from. */
export const BIWEEKLY_ANCHOR_MS = Date.UTC(2026, 0, 5);

export interface ContributionPeriod {
  frequency: ScheduledFrequencyId;
  /** Stable id of the period: "<frequency>:<its date, YYYY-MM-DD>" — e.g. "monthly:2026-12-01". */
  periodId: string;
  /** The scheduled date (00:00 UTC). */
  dueAtMs: number;
  /** The next scheduled date — where this period ends. */
  nextDueAtMs: number;
}

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * The period `nowMs` falls in — its scheduled date is the latest one on or before now, so that date has always
 * arrived. null when the frequency has no schedule (occasional, missing, unknown) or the clock is unusable.
 */
export function contributionPeriodAt(frequency: unknown, nowMs: number): ContributionPeriod | null {
  if (!Number.isFinite(nowMs)) return null;
  const id = resolveContributionFrequencyId(frequency);
  if (id !== "weekly" && id !== "biweekly" && id !== "monthly" && id !== "quarterly") return null;
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  let dueAtMs: number;
  let nextDueAtMs: number;
  if (id === "monthly") {
    dueAtMs = Date.UTC(y, m, 1);
    nextDueAtMs = Date.UTC(y, m + 1, 1);
  } else if (id === "quarterly") {
    const q = Math.floor(m / 3) * 3;
    dueAtMs = Date.UTC(y, q, 1);
    nextDueAtMs = Date.UTC(y, q + 3, 1);
  } else {
    const span = (id === "weekly" ? 7 : 14) * DAY_MS;
    // The anchor is a Monday, so stepping whole spans from it lands on Mondays — before the anchor too.
    dueAtMs = BIWEEKLY_ANCHOR_MS + Math.floor((nowMs - BIWEEKLY_ANCHOR_MS) / span) * span;
    nextDueAtMs = dueAtMs + span;
  }
  return { frequency: id, periodId: `${id}:${isoDay(dueAtMs)}`, dueAtMs, nextDueAtMs };
}

/**
 * The amount of ONE contribution, in USD to the cent: the monthly saving goal spread over the year's contributions
 * (weekly 52, biweekly 26, monthly 12, quarterly 4). null without a positive amount or a scheduled frequency.
 */
export function contributionAmountPerPeriodUsd(monthlySavingGoalUsd: unknown, frequency: unknown): number | null {
  if (typeof monthlySavingGoalUsd !== "number" || !Number.isFinite(monthlySavingGoalUsd) || !(monthlySavingGoalUsd > 0)) return null;
  const id = resolveContributionFrequencyId(frequency);
  const perYear = id ? getContributionFrequencyDefinition(id)?.contributionsPerYear : undefined;
  if (typeof perYear !== "number" || !(perYear > 0)) return null;
  const cents = Math.round((monthlySavingGoalUsd * 12 * 100) / perYear);
  return cents > 0 ? cents / 100 : null;
}

/** The plan's frequency is "Occasional" (any of its accepted spellings): no schedule — occasionalContribution.ts. */
export function isOccasionalFrequency(frequency: unknown): boolean {
  return resolveContributionFrequencyId(frequency) === "occasional";
}

/** "monthly" → "monthly", "biweekly" → "bi-weekly" — the word in "your $1,000 monthly contribution". */
export function contributionCadenceWord(frequency: ScheduledFrequencyId): string;
export function contributionCadenceWord(frequency: ScheduledFrequencyId | "occasional"): string | undefined;
export function contributionCadenceWord(frequency: ScheduledFrequencyId | "occasional"): string | undefined {
  // An occasional contribution has no cadence word: its copy does not name a frequency at all.
  if (frequency === "occasional") return undefined;
  return frequency === "biweekly" ? "bi-weekly" : frequency;
}

/* ------------------------------------------------------------------ *
 * The period record
 * ------------------------------------------------------------------ */

/**
 * How an asset of the period was fulfilled:
 *   in_app_swap   SOL bought in the app (the swap landed);
 *   manual_entry  the user raised a BTC / ETH amount by hand;
 *   usdc_arrived  USDC came into the wallet after the period opened;
 *   usdc_held     the USDC was simply already in the wallet — fulfilled, but NOT an action of the user's.
 */
export type LegCompletionKind = "in_app_swap" | "usdc_arrived" | "usdc_held" | "manual_entry";

/**
 * The consolidated status of a contribution period (Ashot, 2026-12-07):
 *   pending              no investment action has been completed;
 *   partially_completed  some have;
 *   completed            every planned asset is fulfilled.
 * USDC that was already in the wallet (usdc_held) is not an action, so on its own it leaves the period pending.
 */
export type ContributionPeriodStatus = "pending" | "partially_completed" | "completed";

export interface ContributionPeriodLeg {
  targetId: ContributionLegTargetId;
  /** This asset's share of the period's contribution, fixed when the period opened. */
  usd: number;
  completedAtMs: number | null;
  completedBy: LegCompletionKind | null;
  /**
   * THE EXECUTION RECORD'S VALUE: the USD value of this contribution when it was executed or confirmed by hand —
   * the USDC swapped for SOL, the USDC held, or the BTC / ETH added times its price AT THAT MOMENT. Written once, with
   * the completion, and never recalculated: later price moves cannot change the period's progress. null until done.
   */
  executedUsd: number | null;
  /**
   * BTC / ETH confirmed with "Confirm BTC Buy" (2026-12-07): the token amount that button added to the hand-entered
   * holding — what Cancel takes away again. Absent when the amount was changed some other way (no Cancel then).
   */
  addedAmount?: string | null;
}

/** What the wallet held when the period opened — what "arrived" and "added" are measured against. */
export interface ContributionPeriodBaseline {
  /** The wallet's own USDC, raw (6 decimals). */
  walletUsdcRaw: string;
  /** The manually entered amounts, as entered ("0.126093") — null when the asset was not added. */
  manualBtc: string | null;
  manualEth: string | null;
}

export interface ContributionPeriodRecord {
  schemaVersion: 1;
  /** The consolidated status — kept in step with the assets' records by every function that changes them. */
  status: ContributionPeriodStatus;
  periodId: string;
  /** "occasional": a contribution with no schedule (occasionalContribution.ts) — its dates are when it was opened. */
  frequency: ScheduledFrequencyId | "occasional";
  dueAtMs: number;
  nextDueAtMs: number;
  /** The whole contribution for this period. The legs total it exactly. */
  contributionUsd: number;
  legs: ContributionPeriodLeg[];
  baseline: ContributionPeriodBaseline;
  openedAtMs: number;
  /**
   * An in-app SOL purchase that has landed but that the wallet read does not show yet (markSolBoughtInApp). Until the
   * wallet's USDC is seen lower than `walletUsdcRawBefore`, these dollars are still in the balance on screen and must
   * not be counted as available — otherwise the USDC just spent on SOL would also "arrive" as the USDC contribution.
   */
  pendingSwapSpend?: { usd: number; walletUsdcRawBefore: string } | null;
  /**
   * What the split was made for: the assets eligible then (SOL, plus BTC / ETH if added by hand) and the amount of one
   * contribution. While NOTHING of the period has been done, a change in either re-opens it (periodNeedsReopening) —
   * so BTC added by hand, or a new contribution amount, shows in this period's DCA and not only in the next one.
   */
  openedFor?: { eligibleGrowthIds: string[]; contributionUsd: number };
  /**
   * An in-app SOL purchase that LEFT THE WALLET and has not been confirmed (markSolSwapSent): the swap may still land,
   * or may have failed. While it stands SOL cannot be bought again, and its USDC is not offered to anything else. It
   * is settled by the wallet's own balance — see resolveSolSwapAttempt — never by assuming either outcome.
   */
  solSwapAttempt?: SolSwapAttempt | null;
  /**
   * EARLIER SOL purchases that may still land too: sent from another device that had not heard of the one above (always the
   * newest). When that one is over, the next of these takes its place, so SOL is not offered while any of them can land.
   */
  otherSolSwapAttempts?: SolSwapAttempt[];
  /** `sentAtMs` of the SOL purchases the chain said moved nothing (markSolSwapFailed): over in every copy of the record. */
  failedSolAttemptsAtMs?: number[];
  /**
   * OCCASIONAL contributions only (occasionalContribution.ts). `source`: what opened this contribution — USDC that
   * arrived, or an amount the user typed; null while the record only watches (it then has no assets).
   * `watermarkUsdcRaw`: the wallet's USDC "at rest", which arrivals are counted from — set while watching, null
   * while a contribution is open.
   */
  occasional?: { source: "new_usdc" | "manual" | null; watermarkUsdcRaw: string | null };
}

/**
 * How long a sent swap is given to show in the wallet before it is taken as not landed. A Solana transaction that has
 * not landed within about a minute and a half never will (its blockhash has expired); this leaves room for a slow read.
 */
export const SOL_SWAP_CONFIRM_WINDOW_MS = 180_000;

/** Open the period: its split, frozen, and the balances seen now. Nothing is completed yet. */
export function openContributionPeriod(args: {
  period: ContributionPeriod;
  contributionUsd: number;
  legs: ReadonlyArray<{ targetId: ContributionLegTargetId; usd: number }>;
  baseline: ContributionPeriodBaseline;
  nowMs: number;
  openedFor?: { eligibleGrowthIds: ReadonlyArray<string>; contributionUsd: number };
}): ContributionPeriodRecord {
  return {
    schemaVersion: 1,
    status: "pending",
    periodId: args.period.periodId,
    frequency: args.period.frequency,
    dueAtMs: args.period.dueAtMs,
    nextDueAtMs: args.period.nextDueAtMs,
    contributionUsd: args.contributionUsd,
    legs: args.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, completedAtMs: null, completedBy: null, executedUsd: null })),
    baseline: { ...args.baseline },
    openedAtMs: args.nowMs,
    ...(args.openedFor ? { openedFor: { eligibleGrowthIds: [...args.openedFor.eligibleGrowthIds].sort(), contributionUsd: args.openedFor.contributionUsd } } : {}),
  };
}

/**
 * The period was split for a plan that has since changed — other eligible assets, or another contribution amount —
 * AND the user has not acted on it yet. Only then may it be split again: once SOL has been bought in the app or a
 * BTC / ETH amount has been updated, the period's amounts are fixed, whatever changes. (USDC counted as "held" is
 * read from the balance, not an action: it is simply read again after the new split.) A record that does not say
 * what it was opened for is never re-opened.
 */
export function periodNeedsReopening(record: ContributionPeriodRecord, now: { eligibleGrowthIds: ReadonlyArray<string>; contributionUsd: number | null }): boolean {
  if (record.openedFor == null || now.contributionUsd == null) return false;
  if (record.pendingSwapSpend != null || record.solSwapAttempt != null || record.legs.some((l) => l.completedBy === "in_app_swap" || l.completedBy === "manual_entry")) return false;
  const was = record.openedFor.eligibleGrowthIds.join(",");
  const is = [...now.eligibleGrowthIds].sort().join(",");
  return was !== is || Math.round(record.openedFor.contributionUsd * 100) !== Math.round(now.contributionUsd * 100);
}

/**
 * UNTIL THE USER ACTS, THE PERIOD FOLLOWS THE PLAN AS IT IS NOW (2026-12-08). The split a period was opened with was
 * frozen for the month — so a period opened on an incomplete portfolio read, or simply early in a month the market
 * then moved in, went on saying "keep it in USDC" while Rebalance, which recalculates on every read, said "buy SOL".
 * While nothing has been done in it (no in-app SOL purchase sent or landed, no BTC / ETH buy recorded), the period is
 * split again when today's split has MOVED: other assets, or an asset's amount different by 5% of the contribution
 * (at least $1) — small price ticks do not re-split it. From the first action on, its amounts are fixed, as before.
 *
 * ADDING THE USDC IS ACTING TOO: once the wallet holds more USDC than when the period opened (by $1 or more), the
 * contribution has started to arrive and the split stands. Otherwise the money the card asked for would itself move
 * the plan — it becomes part of the portfolio the plan is measured from — the moment it arrived.
 */
export function periodSplitMoved(record: ContributionPeriodRecord, legsNow: ReadonlyArray<{ targetId: ContributionLegTargetId; usd: number }>, walletUsdcRawNow: string): boolean {
  if (record.pendingSwapSpend != null || record.solSwapAttempt != null || record.legs.some((l) => l.completedBy === "in_app_swap" || l.completedBy === "manual_entry" || l.completedBy === "usdc_arrived")) return false;
  if (legsNow.length === 0) return false;
  try {
    if (BigInt(walletUsdcRawNow) - BigInt(record.baseline.walletUsdcRaw) >= 1_000_000n) return false;
  } catch {
    return false; // a balance that cannot be read is never a reason to re-split
  }
  const was = new Map(record.legs.map((l) => [l.targetId, l.usd]));
  const is = new Map(legsNow.map((l) => [l.targetId, l.usd]));
  if (was.size !== is.size || [...is.keys()].some((id) => !was.has(id))) return true;
  const tolerance = Math.max(1, record.contributionUsd * 0.05);
  return [...is].some(([id, usd]) => Math.abs(usd - (was.get(id) ?? 0)) >= tolerance);
}

/** The record, if it is THIS period's. A record of an earlier period (or a different frequency) has lapsed: null. */
export function recordForPeriod(record: ContributionPeriodRecord | null | undefined, period: ContributionPeriod): ContributionPeriodRecord | null {
  return record != null && record.schemaVersion === 1 && record.periodId === period.periodId ? record : null;
}

const toCents = (n: number): number => Math.round(n * 100) / 100;
const validUsd = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** The record with its consolidated status brought in step with its assets. */
function withStatus(record: ContributionPeriodRecord): ContributionPeriodRecord {
  const status = contributionPeriodStatus(record);
  return record.status === status ? record : { ...record, status };
}

/**
 * One asset of the period done — ONCE. Marking a completed (or absent) asset again changes nothing, so a completed
 * action can never be recorded, or counted, a second time. `executedUsd` is the USD value at this moment (default:
 * the planned amount); it is written here and never again.
 */
export function markLegCompleted(record: ContributionPeriodRecord, targetId: ContributionLegTargetId, by: LegCompletionKind, nowMs: number, executedUsd?: number): ContributionPeriodRecord {
  if (!record.legs.some((l) => l.targetId === targetId && l.completedAtMs == null)) return record;
  return withStatus({
    ...record,
    legs: record.legs.map((l) => (l.targetId === targetId && l.completedAtMs == null
      ? { ...l, completedAtMs: nowMs, completedBy: by, executedUsd: toCents(validUsd(executedUsd) ? executedUsd : l.usd) }
      : l)),
  });
}

/**
 * SOL bought in the app: the swap landed. Marks SOL done and remembers the spend until a wallet read shows it
 * (`walletUsdcRawBefore` is the wallet's USDC on the read the swap was made from). Once only — a second call, or a
 * period with no open SOL part, changes nothing.
 */
export function markSolBoughtInApp(record: ContributionPeriodRecord, args: { walletUsdcRawBefore: string; nowMs: number; executedUsd?: number }): ContributionPeriodRecord {
  const leg = record.legs.find((l) => l.targetId === "sol" && l.completedAtMs == null);
  if (!leg) return record;
  // What the swap spent, in USD at execution — the planned amount unless the host reports the swap's own figure.
  const spentUsd = toCents(validUsd(args.executedUsd) ? args.executedUsd : leg.usd);
  // Confirmed: it is no longer an attempt.
  const { solSwapAttempt: _confirmed, otherSolSwapAttempts: _others, ...settled } = record;
  return { ...markLegCompleted(settled, "sol", "in_app_swap", args.nowMs, spentUsd), pendingSwapSpend: { usd: spentUsd, walletUsdcRawBefore: args.walletUsdcRawBefore } };
}

/**
 * The in-app SOL purchase LEFT THE WALLET (sent) and is not confirmed yet. Nothing is counted as invested — but from
 * here SOL cannot be bought a second time until the wallet's balance says how this one ended. Once only: a period with
 * SOL already done, or an attempt already standing, is left as it is — unless this one is known to be ANOTHER purchase
 * (`beside`: it has its own signature): then both stand, each until its own end.
 */
export function markSolSwapSent(record: ContributionPeriodRecord, args: { walletUsdcRawBefore: string; nowMs: number; usd?: number; beside?: boolean }): ContributionPeriodRecord {
  const leg = record.legs.find((l) => l.targetId === "sol" && l.completedAtMs == null);
  const standing = solAttemptsOf(record);
  if (!leg || (standing.length > 0 && !args.beside)) return record;
  // Its time is also its name (endFailedSolPurchase): never that of one that failed.
  let sentAtMs = args.nowMs;
  while (record.failedSolAttemptsAtMs?.includes(sentAtMs) || standing.some((a) => a.sentAtMs === sentAtMs)) sentAtMs += 1;
  return withSolAttempts(record, [...standing, { usd: toCents(validUsd(args.usd) ? args.usd : leg.usd), walletUsdcRawBefore: args.walletUsdcRawBefore, sentAtMs }], record.failedSolAttemptsAtMs ?? []);
}

/**
 * THE CHAIN SAID THAT THE SENT SOL PURCHASE MOVED NOTHING (it reverted, or it can no longer land): over at once, so SOL can be
 * bought again, and a second try is timed from its own start (2026-12-24). Never on a timeout: that one may still land, and only
 * the wallet can say. `sentAtMs` names the purchase that failed: when the record holds another one, that one stands.
 */
export function markSolSwapFailed(record: ContributionPeriodRecord, sentAtMs: number): ContributionPeriodRecord {
  const all = solAttemptsOf(record);
  if (!all.some((a) => a.sentAtMs === sentAtMs)) return record;
  return withSolAttempts(record, all, [...(record.failedSolAttemptsAtMs ?? []), sentAtMs]);
}

export interface SolSwapAttempt { usd: number; walletUsdcRawBefore: string; sentAtMs: number }
type SolAttempts = Pick<ContributionPeriodRecord, "solSwapAttempt" | "otherSolSwapAttempts" | "failedSolAttemptsAtMs">;
const MAX_OTHER_SOL_ATTEMPTS = 4, MAX_FAILED_SOL_ATTEMPTS = 8;

const solAttemptsOf = (r: SolAttempts): SolSwapAttempt[] => (r.solSwapAttempt == null ? [] : [r.solSwapAttempt, ...(r.otherSolSwapAttempts ?? [])]);
/** The record with these purchases standing, less the failed ones: the newest first, each once. */
function withSolAttempts<T extends SolAttempts>(record: T, attempts: SolSwapAttempt[], failedAtMs: number[]): T {
  const failed = [...new Set(failedAtMs)].sort((a, b) => a - b).slice(-MAX_FAILED_SOL_ATTEMPTS);
  const [newest, ...others] = attempts
    .filter((a, n) => !failed.includes(a.sentAtMs) && attempts.findIndex((b) => b.sentAtMs === a.sentAtMs) === n)
    .sort((a, b) => b.sentAtMs - a.sentAtMs);
  const { solSwapAttempt: _a, otherSolSwapAttempts: _o, failedSolAttemptsAtMs: _f, ...rest } = record;
  return {
    ...rest,
    ...(newest ? { solSwapAttempt: newest } : {}),
    ...(others.length > 0 ? { otherSolSwapAttempts: others.slice(0, MAX_OTHER_SOL_ATTEMPTS) } : {}),
    ...(failed.length > 0 ? { failedSolAttemptsAtMs: failed } : {}),
  } as T;
}

/**
 * Two copies of the same period: a SOL purchase that failed according to EITHER is over in both, so a copy that has not heard
 * of it cannot bring it back. Only that very one: another, sent on another device, may be landing. Used by every merge, the
 * server's included. A copy this changes nothing in is the very same object.
 */
export function endFailedSolPurchase<T extends SolAttempts>(stored: T, incoming: T): { stored: T; incoming: T } {
  const failed = [...(stored.failedSolAttemptsAtMs ?? []), ...(incoming.failedSolAttemptsAtMs ?? [])];
  const over = (r: T): T => {
    const next = withSolAttempts(r, solAttemptsOf(r), failed);
    const same = (next.failedSolAttemptsAtMs?.length ?? 0) === (r.failedSolAttemptsAtMs?.length ?? 0) && solAttemptsOf(next).length === solAttemptsOf(r).length;
    return same ? r : next;
  };
  return failed.length === 0 ? { stored, incoming } : { stored: over(stored), incoming: over(incoming) };
}

/**
 * The SOL purchases of one copy (`from`) that `may` still land, kept beside those of the other. Neither is lost: when one fails
 * or its time is up, the other still stands. SOL done, or nothing to add → the very same object.
 */
export function keepSolPurchases<T extends SolAttempts & { legs: ReadonlyArray<{ targetId: string; completedAtMs: number | null }> }>(from: SolAttempts, into: T, may: (attempt: SolSwapAttempt) => boolean): T {
  if (!into.legs.some((l) => l.targetId === "sol" && l.completedAtMs == null)) return into;
  const have = solAttemptsOf(into), failed = into.failedSolAttemptsAtMs ?? [];
  const add = solAttemptsOf(from).filter((a) => may(a) && !failed.includes(a.sentAtMs) && !have.some((b) => b.sentAtMs === a.sentAtMs));
  return add.length === 0 ? into : withSolAttempts(into, [...have, ...add], failed);
}

/**
 * "CONFIRM BTC BUY" (Ashot, 2026-12-07): the user says they bought this part of the contribution where they hold BTC
 * or ETH. The part is done — once — at its planned value; `addAmount` is what was added to the hand-entered holding
 * and `newTotal` the holding after it, which becomes what later changes are measured from.
 */
export function confirmManualBuy(record: ContributionPeriodRecord, targetId: "btc" | "eth", args: { addAmount: string; newTotal: string; valueUsd: number; nowMs: number }): ContributionPeriodRecord {
  const leg = record.legs.find((l) => l.targetId === targetId && l.completedAtMs == null);
  if (!leg) return record;
  const marked = markLegCompleted(record, targetId, "manual_entry", args.nowMs, args.valueUsd);
  return {
    ...marked,
    legs: marked.legs.map((l) => (l.targetId === targetId ? { ...l, addedAmount: args.addAmount } : l)),
    baseline: { ...marked.baseline, ...(targetId === "btc" ? { manualBtc: args.newTotal } : { manualEth: args.newTotal }) },
  };
}

/**
 * CANCEL a confirmed buy: the part is to do again, with nothing recorded for it, and `restoredTotal` (the holding with
 * the added amount taken away; null when nothing is left) is what a later change is measured from. Only a part that
 * "Confirm BTC Buy" completed can be cancelled this way; anything else is left as it is.
 */
export function cancelManualBuy(record: ContributionPeriodRecord, targetId: "btc" | "eth", restoredTotal: string | null): ContributionPeriodRecord {
  const leg = record.legs.find((l) => l.targetId === targetId);
  if (!leg || leg.completedAtMs == null || leg.completedBy !== "manual_entry" || !leg.addedAmount) return record;
  return withStatus({
    ...record,
    legs: record.legs.map((l) => (l.targetId === targetId ? { ...l, completedAtMs: null, completedBy: null, executedUsd: null, addedAmount: null } : l)),
    baseline: { ...record.baseline, ...(targetId === "btc" ? { manualBtc: restoredTotal } : { manualEth: restoredTotal }) },
    // A finished occasional contribution is open again, and an open one holds no watermark: with one, the server refuses
    // the Undo and the buy comes back (review 2026-12-24).
    ...(record.occasional ? { occasional: { ...record.occasional, watermarkUsdcRaw: null } } : {}),
  });
}

/** A sent SOL purchase is waiting for the wallet's balance to say how it ended. */
export function solSwapAwaitingConfirmation(record: ContributionPeriodRecord | null | undefined): boolean {
  return record?.solSwapAttempt != null && record.legs.some((l) => l.targetId === "sol" && l.completedAtMs == null);
}

/** The USDC of a sent, unconfirmed SOL purchase — spoken for until it is settled. 0 when there is none. */
export function solSwapAttemptUsd(record: ContributionPeriodRecord | null | undefined): number {
  return solSwapAwaitingConfirmation(record) ? record?.solSwapAttempt?.usd ?? 0 : 0;
}

/** The USDC of an in-app SOL purchase the wallet read has not shown yet — 0 once it has. */
export function pendingSwapSpendUsd(record: ContributionPeriodRecord | null | undefined): number {
  const usd = record?.pendingSwapSpend?.usd;
  return typeof usd === "number" && Number.isFinite(usd) && usd > 0 ? usd : 0;
}

const rawOf = (s: string | null | undefined): bigint | null => (typeof s === "string" && /^[0-9]+$/.test(s) ? BigInt(s) : null);
const amountOf = (s: string | null | undefined): number | null => {
  if (typeof s !== "string" || s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * What the wallet shows NOW, against what it showed when the period opened:
 *   USDC  arrived when the wallet's USDC is up by at least the USDC amount (to the cent, rounded down);
 *   BTC / ETH  added when the manually entered amount is higher than it was.
 * SOL is never inferred from balances — only the in-app swap completes it (markLegCompleted).
 * Returns the same record when nothing new is complete.
 */
export function detectLegCompletions(
  record: ContributionPeriodRecord,
  now: ContributionPeriodBaseline,
  nowMs: number,
  /**
   * `btc` / `eth`: the sourced prices right now — what an amount added by hand is valued at, once, as it is confirmed.
   * `readAtMs`: when this wallet read was taken — what a sent, unconfirmed SOL purchase is settled against.
   */
  prices: { btc?: number | null; eth?: number | null; readAtMs?: number | null } = {},
): ContributionPeriodRecord {
  // First, the in-app SOL purchase: one the read now shows, and one that was sent and is still to be settled.
  // "Arrived" is then measured from the balance after it.
  const start = resolveSolSwapAttempt(settlePendingSwapSpend(record, now), now, prices.readAtMs ?? null, nowMs);
  let next = start;
  for (const leg of start.legs) {
    if (leg.completedAtMs != null) continue;
    if (leg.targetId === "usdc") {
      const before = rawOf(start.baseline.walletUsdcRaw);
      const after = rawOf(now.walletUsdcRaw);
      const needRaw = BigInt(Math.floor(leg.usd * 100)) * 10_000n;
      if (before != null && after != null && after - before >= needRaw) next = markLegCompleted(next, "usdc", "usdc_arrived", nowMs);
    } else if (leg.targetId === "btc" || leg.targetId === "eth") {
      const before = amountOf(leg.targetId === "btc" ? start.baseline.manualBtc : start.baseline.manualEth) ?? 0;
      const after = amountOf(leg.targetId === "btc" ? now.manualBtc : now.manualEth);
      if (after != null && after > before) {
        // Valued NOW, at the price of the moment the user confirmed it; with no price, the planned amount stands.
        const price = leg.targetId === "btc" ? prices.btc : prices.eth;
        const valueUsd = typeof price === "number" && Number.isFinite(price) && price > 0 ? (after - before) * price : undefined;
        next = markLegCompleted(next, leg.targetId, "manual_entry", nowMs, valueUsd);
      }
    }
  }
  return next;
}

/**
 * The wallet read now shows the in-app SOL purchase (its USDC is lower than on the read the swap was made from): the
 * spend is no longer pending, and "arrived" is measured from the balance after it — the opening balance less the spend.
 */
function settlePendingSwapSpend(record: ContributionPeriodRecord, now: ContributionPeriodBaseline): ContributionPeriodRecord {
  const pending = record.pendingSwapSpend;
  if (pending == null) return record;
  const before = rawOf(pending.walletUsdcRawBefore);
  const after = rawOf(now.walletUsdcRaw);
  if (before == null || after == null || !(after < before)) return record;
  const opened = rawOf(record.baseline.walletUsdcRaw) ?? 0n;
  const spentRaw = BigInt(Math.round(pending.usd * 100)) * 10_000n;
  const { pendingSwapSpend: _settled, ...rest } = record;
  return { ...rest, baseline: { ...record.baseline, walletUsdcRaw: (opened > spentRaw ? opened - spentRaw : 0n).toString() } };
}

/**
 * A SENT, UNCONFIRMED SOL PURCHASE, settled by the wallet's own balance — never by assuming how it ended:
 *   the wallet's USDC is down by the swap's amount  → it landed: SOL is done, recorded at what the swap spent;
 *   a read taken after the confirmation window still shows the USDC there → it did not land: SOL can be bought again;
 *   otherwise it stays as it is (still confirming).
 */
function resolveSolSwapAttempt(record: ContributionPeriodRecord, now: ContributionPeriodBaseline, readAtMs: number | null, nowMs: number): ContributionPeriodRecord {
  const all = solAttemptsOf(record);
  if (all.length === 0) return record;
  const { solSwapAttempt: _settled, otherSolSwapAttempts: _others, ...rest } = record;
  if (!record.legs.some((l) => l.targetId === "sol" && l.completedAtMs == null)) return rest;
  const after = rawOf(now.walletUsdcRaw);
  const spentRawOf = (a: SolSwapAttempt) => BigInt(Math.round(a.usd * 100)) * 10_000n;
  // Within 2%: the swap spends exactly its amount; the margin only absorbs dust arriving in the same read.
  const landed = all.find((a) => {
    const before = rawOf(a.walletUsdcRawBefore);
    return before != null && after != null && before - after >= (spentRawOf(a) * 98n) / 100n;
  });
  if (landed) {
    const opened = rawOf(record.baseline.walletUsdcRaw) ?? 0n, spentRaw = spentRawOf(landed);
    return markLegCompleted({ ...rest, baseline: { ...record.baseline, walletUsdcRaw: (opened > spentRaw ? opened - spentRaw : 0n).toString() } }, "sol", "in_app_swap", nowMs, landed.usd);
  }
  // Each has its own window; one whose time is up does not take the others with it.
  const standing = all.filter((a) => !(typeof readAtMs === "number" && Number.isFinite(readAtMs) && readAtMs >= a.sentAtMs + SOL_SWAP_CONFIRM_WINDOW_MS));
  return standing.length === all.length ? record : withSolAttempts(record, standing, record.failedSolAttemptsAtMs ?? []);
}

/** The assets of the period still to do. */
export function openLegs(record: ContributionPeriodRecord): ContributionPeriodLeg[] {
  return record.legs.filter((l) => l.completedAtMs == null);
}

/** Every asset of the period is done. */
export function periodCompleted(record: ContributionPeriodRecord): boolean {
  return record.legs.length > 0 && record.legs.every((l) => l.completedAtMs != null);
}

/** The consolidated status, read from the assets' own records (never from a stored word alone). */
export function contributionPeriodStatus(record: ContributionPeriodRecord): ContributionPeriodStatus {
  if (periodCompleted(record)) return "completed";
  return record.legs.some((l) => l.completedAtMs != null && l.completedBy !== "usdc_held") ? "partially_completed" : "pending";
}

export interface ContributionPeriodProgress {
  status: ContributionPeriodStatus;
  /** What has been invested: the RECORDED value of every fulfilled asset. Never recalculated from today's prices. */
  completedUsd: number;
  /** What is still planned: the planned amounts of the assets not yet fulfilled. */
  remainingUsd: number;
  /** completedUsd + remainingUsd. */
  totalUsd: number;
  /** Whole percent of the total that is done: 0–100; 100 only when everything is, and never 0 once something is. */
  percent: number;
  completedIds: ContributionLegTargetId[];
  remainingIds: ContributionLegTargetId[];
}

/** The period's progress, from the execution records alone — the same answer whatever prices do afterwards. */
export function contributionPeriodProgress(record: ContributionPeriodRecord): ContributionPeriodProgress {
  const done = record.legs.filter((l) => l.completedAtMs != null);
  const open = record.legs.filter((l) => l.completedAtMs == null);
  const completedUsd = toCents(done.reduce((sum, l) => sum + (validUsd(l.executedUsd) ? l.executedUsd : l.usd), 0));
  const remainingUsd = toCents(open.reduce((sum, l) => sum + l.usd, 0));
  const totalUsd = toCents(completedUsd + remainingUsd);
  const raw = totalUsd > 0 ? Math.round((completedUsd / totalUsd) * 100) : 0;
  const percent = open.length === 0 && done.length > 0 ? 100 : Math.min(99, done.length > 0 && completedUsd > 0 ? Math.max(1, raw) : raw);
  return { status: contributionPeriodStatus(record), completedUsd, remainingUsd, totalUsd, percent, completedIds: done.map((l) => l.targetId), remainingIds: open.map((l) => l.targetId) };
}

const USER_ACTIONS: ReadonlyArray<LegCompletionKind | null> = ["in_app_swap", "manual_entry"];

/**
 * Two copies of the SAME period's record (two tabs, a stale read): an action the user completed is never lost. Every
 * asset the stored copy shows as done by the user's own action stays done in the result, with its recorded value —
 * so a stale copy can never bring a completed action back as something to do again. A different period: the incoming
 * record simply replaces the stored one.
 */
export function mergeContributionPeriodRecords(stored: ContributionPeriodRecord | null | undefined, incoming: ContributionPeriodRecord): ContributionPeriodRecord {
  if (stored == null || stored.periodId !== incoming.periodId) return withStatus(incoming);
  ({ stored, incoming } = endFailedSolPurchase(stored, incoming));
  const storedLegs = stored.legs;
  let kept = false;
  const legs = incoming.legs.map((l) => {
    const was = storedLegs.find((s) => s.targetId === l.targetId);
    if (l.completedAtMs == null && was != null && was.completedAtMs != null && USER_ACTIONS.includes(was.completedBy)) {
      kept = true;
      return { ...l, completedAtMs: was.completedAtMs, completedBy: was.completedBy, executedUsd: was.executedUsd, ...(was.addedAmount ? { addedAmount: was.addedAmount } : {}) }; // addedAmount: Undo stays possible
    }
    return l;
  });
  if (!kept) return withStatus(incoming);
  // The purchase the stale copy did not know about may still be on its way to the wallet read.
  const pending = incoming.pendingSwapSpend ?? stored.pendingSwapSpend;
  return withStatus({ ...incoming, legs, ...(pending ? { pendingSwapSpend: pending } : {}) });
}

/**
 * THE SAME RECORD, whatever order its fields are written in and whether an empty optional field is absent or null —
 * a server may hand a record back in its own form. Used to tell "nothing changed" from a real change.
 */
export function sameContributionPeriodRecord(a: ContributionPeriodRecord | null | undefined, b: ContributionPeriodRecord | null | undefined): boolean {
  const canon = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(canon);
    if (v != null && typeof v === "object") {
      const o = v as Record<string, unknown>;
      return Object.fromEntries(Object.keys(o).sort().filter((k) => o[k] != null).map((k) => [k, canon(o[k])]));
    }
    return v;
  };
  return JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
}

/**
 * THE FIRST MEETING OF THIS DEVICE'S RECORD AND THE SERVER'S (a host with a backend keeps the record per wallet, so
 * progress follows the wallet to every device). The server's record is the truth; this device adds to it only what
 * it did AFTER the server's last write (`remoteSavedAtMs`) and could not send — an action completed offline. An older
 * local completion the server does not show was undone on another device, and stays undone.
 *   - nothing on the server: this device's record stands, and is sent;
 *   - different periods: the later one stands (sent, when it is this device's);
 *   - the same period: the server's record, plus this device's own unsent actions.
 * `push`: the result holds something the server does not have yet.
 */
export function reconcileWithRemote(
  local: ContributionPeriodRecord | null,
  remote: ContributionPeriodRecord | null,
  remoteSavedAtMs: number | null,
  nowMs: number = Date.now(),
): { record: ContributionPeriodRecord | null; push: boolean } {
  if (remote == null) return { record: local, push: local != null };
  if (local == null) return { record: remote, push: false };
  if (local.periodId !== remote.periodId) {
    return local.dueAtMs > remote.dueAtMs ? { record: local, push: true } : { record: remote, push: false };
  }
  const since = remoteSavedAtMs ?? 0;
  const met = endFailedSolPurchase(local, remote);
  let push = met.incoming !== remote;
  const mineAll = (local = met.stored);
  remote = met.incoming;
  let baseline = remote.baseline;
  let pendingSwapSpend = remote.pendingSwapSpend;
  const legs = remote.legs.map((r) => {
    const mine = mineAll.legs.find((l) => l.targetId === r.targetId);
    if (r.completedAtMs != null || mine == null || mine.completedAtMs == null || !USER_ACTIONS.includes(mine.completedBy) || !(mine.completedAtMs > since)) return r;
    push = true;
    if (mine.targetId === "btc") baseline = { ...baseline, manualBtc: mineAll.baseline.manualBtc };
    if (mine.targetId === "eth") baseline = { ...baseline, manualEth: mineAll.baseline.manualEth };
    if (mine.targetId === "sol" && mineAll.pendingSwapSpend) pendingSwapSpend = mineAll.pendingSwapSpend;
    return { ...mine, usd: r.usd };
  });
  // SOL purchases the server has not heard of: sent after its last write — or that may still land, whatever the clocks say.
  const theirs = { ...remote, legs };
  const withMine = keepSolPurchases(mineAll, theirs, (a) => a.sentAtMs > since || nowMs - a.sentAtMs < SOL_SWAP_CONFIRM_WINDOW_MS);
  if (withMine !== theirs) push = true;
  if (!push) return { record: remote, push: false };
  return { record: withStatus({ ...withMine, baseline, ...(pendingSwapSpend ? { pendingSwapSpend } : {}) }), push: true };
}

/**
 * A record read back from storage: only a well-formed one is accepted (anything else is treated as "no record", and
 * the period is simply opened again). Older records without a recorded value or a status are completed from what
 * they do hold.
 */
export function parseContributionPeriodRecord(raw: unknown): ContributionPeriodRecord | null {
  if (raw == null || typeof raw !== "object") return null;
  const r = raw as Partial<ContributionPeriodRecord>;
  if (r.schemaVersion !== 1 || typeof r.periodId !== "string" || typeof r.dueAtMs !== "number" || typeof r.nextDueAtMs !== "number") return null;
  if (r.frequency !== "weekly" && r.frequency !== "biweekly" && r.frequency !== "monthly" && r.frequency !== "quarterly" && r.frequency !== "occasional") return null;
  // Only an occasional record may hold no assets: between contributions it just watches the wallet's USDC.
  if (!validUsd(r.contributionUsd) || !Array.isArray(r.legs) || (r.legs.length === 0 && r.frequency !== "occasional") || r.baseline == null || typeof r.baseline.walletUsdcRaw !== "string") return null;
  if (r.frequency === "occasional") {
    const o = r.occasional;
    if (o == null || typeof o !== "object") return null;
    if (o.source !== null && o.source !== "new_usdc" && o.source !== "manual") return null;
    if (o.watermarkUsdcRaw != null && !(typeof o.watermarkUsdcRaw === "string" && /^[0-9]+$/.test(o.watermarkUsdcRaw))) return null;
    if (r.legs.length === 0 && o.watermarkUsdcRaw == null) return null;
  }
  const ids = ["sol", "usdc", "btc", "eth"];
  const legs: ContributionPeriodLeg[] = [];
  for (const l of r.legs as Partial<ContributionPeriodLeg>[]) {
    if (l == null || typeof l.targetId !== "string" || !ids.includes(l.targetId) || !validUsd(l.usd)) return null;
    const done = typeof l.completedAtMs === "number";
    legs.push({
      targetId: l.targetId as ContributionLegTargetId, usd: l.usd,
      completedAtMs: done ? (l.completedAtMs as number) : null,
      completedBy: done ? (l.completedBy ?? "manual_entry") : null,
      executedUsd: done ? (validUsd(l.executedUsd) ? l.executedUsd : l.usd) : null,
      ...(done && typeof l.addedAmount === "string" ? { addedAmount: l.addedAmount } : {}),
    });
  }
  return withStatus({ ...(r as ContributionPeriodRecord), legs });
}

/* ------------------------------------------------------------------ *
 * Eligibility
 * ------------------------------------------------------------------ */

export type DcaBlocker =
  | "safety_buffer_not_fully_funded"
  | "no_contribution_amount"
  | "no_contribution_frequency"
  | "contribution_date_not_arrived"
  | "period_already_completed";

export interface DcaEligibility {
  actionable: boolean;
  blockers: DcaBlocker[];
  period: ContributionPeriod | null;
  /** One contribution's amount — null without an amount or a scheduled frequency. */
  contributionUsd: number | null;
}

/**
 * The five conditions, each checked on its own; every one that fails is named. `record` is the host's stored record
 * (any period's) — only this period's counts.
 */
export function assessDcaEligibility(args: {
  safetyBufferFullyFunded: boolean;
  monthlySavingGoalUsd: unknown;
  contributionFrequency: unknown;
  nowMs: number;
  record?: ContributionPeriodRecord | null;
}): DcaEligibility {
  const blockers: DcaBlocker[] = [];
  if (args.safetyBufferFullyFunded !== true) blockers.push("safety_buffer_not_fully_funded");
  const hasAmount = typeof args.monthlySavingGoalUsd === "number" && Number.isFinite(args.monthlySavingGoalUsd) && args.monthlySavingGoalUsd > 0;
  if (!hasAmount) blockers.push("no_contribution_amount");
  const period = contributionPeriodAt(args.contributionFrequency, args.nowMs);
  if (period == null) blockers.push("no_contribution_frequency");
  // The period's date is the latest scheduled date on or before now; a clock before it would be a clock we do not trust.
  if (period != null && !(args.nowMs >= period.dueAtMs)) blockers.push("contribution_date_not_arrived");
  const current = period ? recordForPeriod(args.record, period) : null;
  if (current != null && periodCompleted(current)) blockers.push("period_already_completed");
  return {
    actionable: blockers.length === 0,
    blockers,
    period,
    contributionUsd: hasAmount && period ? contributionAmountPerPeriodUsd(args.monthlySavingGoalUsd, args.contributionFrequency) : null,
  };
}
