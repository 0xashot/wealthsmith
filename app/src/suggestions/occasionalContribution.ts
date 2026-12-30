/**
 * occasionalContribution — investing for a plan with NO schedule ("Occasional" contributions). PURE.
 *
 * THE RULE (Ashot, 2026-12-08: "New money + manual"). An occasional contributor has no dates, so there is no period
 * to open on a calendar. Instead, a contribution is opened by one of two things:
 *
 *   new_usdc  USDC ARRIVED in the wallet: the wallet's own USDC is higher than the level last seen "at rest" (the
 *             watermark), by at least the minimum, and that money is above the Safety Buffer. The contribution is the
 *             money that arrived — never more than what sits above the buffer.
 *   manual    THE AMOUNT IN THEIR GOAL. Onboarding asks an occasional contributor "About how much do you usually
 *             expect to invest each time?" — so that contribution is simply THERE, as "Your $1,000 Investment",
 *             whenever one can be made (Ashot, 2026-12-08: no amount input — "he can change the amount anytime he
 *             wants from the goal section" — and no entry card — "start directly with Your $1,000 Investment"). It is
 *             funded like any DCA, from the wallet's USDC above the Safety Buffer; until the user acts on it, it
 *             follows the goal's amount. When one is finished the next one opens: at once when its review is closed
 *             (or after Skip Remaining), otherwise OCCASIONAL_NEXT_AFTER_MS later.
 *
 * WHICH ONE: with an amount in the goal, the goal's; without one (or one under the minimum), arriving USDC.
 *
 * From there it is the same contribution as a scheduled one: the same split toward the target allocation, the same
 * review, the same action per asset, the same record (ContributionPeriodRecord) kept by the host. What differs:
 *   - no countdown and no "completed" card: it is done when that money is allocated, and nothing is promised after;
 *   - it never lapses on a date, so the user can end it — "Skip Remaining" once part of it is invested (what was done
 *     stays done; a fresh one takes its place), "Discard Plan" for untouched money that arrived;
 *   - between contributions the record WATCHES: it holds only the watermark, and no assets.
 *
 * THE WATERMARK is the wallet's USDC with nothing new in it. It only ever moves DOWN by itself (USDC spent elsewhere
 * is not owed back before a later arrival counts); it is set again when a contribution ends. Money that was already
 * in the wallet the first time an occasional plan is seen is therefore not "new" — Rebalance speaks for what is
 * already held. Small arrivals below the minimum are not lost: they add up above the watermark until they reach it.
 *
 * KNOWN LIMIT: the wallet's balance does not say where USDC came from. USDC that arrives from an in-app sale or a
 * withdrawal from lending looks the same as a deposit. (Since 2026-12-30 the USDC of a PAXG sale made in the app is kept
 * apart: saleUsdc.ts. The Rebalance's own sale of SOL and a withdrawal from lending are not, yet.)
 *
 * This module decides and records; it moves nothing, signs nothing and reads no clock or storage of its own.
 */
import type { ContributionLegTargetId } from "./contributionAllocationSplit";
import { periodCompleted, type ContributionPeriodBaseline, type ContributionPeriodRecord } from "./contributionSchedule";
import { DCA_ABSOLUTE_MINIMUM_SUGGESTION_USD } from "./dcaMinimumPolicy";

export type OccasionalSource = "new_usdc" | "manual";

/** The smallest occasional contribution — the DCA's own minimum ($50), reused. */
export const OCCASIONAL_MIN_CONTRIBUTION_USD = DCA_ABSOLUTE_MINIMUM_SUGGESTION_USD;

/**
 * The amount an occasional contributor invests each time, from their goal — to the cent; null when they gave none, or
 * one below the minimum (then no contribution can be started by hand; USDC that arrives still opens one).
 */
export function occasionalGoalAmountUsd(perContributionUsd: unknown): number | null {
  if (typeof perContributionUsd !== "number" || !Number.isFinite(perContributionUsd)) return null;
  const amount = Math.round(perContributionUsd * 100) / 100;
  return amount >= OCCASIONAL_MIN_CONTRIBUTION_USD ? amount : null;
}

/**
 * How long a FINISHED goal contribution stands before the next one opens by itself. Long enough for the review on
 * screen to read "done"; closing that review opens the next one at once (the host's "open" request).
 */
export const OCCASIONAL_NEXT_AFTER_MS = 60_000;

/**
 * What the user did since the last record was saved: "open" — closed the review of a finished contribution (the next
 * one may open now); "cancel" — Skip Remaining / Discard Plan (the open one ends).
 */
export type OccasionalRequest =
  | { kind: "open"; atMs: number }
  | { kind: "cancel"; atMs: number };

const USDC_RAW_PER_USD = 1_000_000n;
const rawOf = (s: string | null | undefined): bigint | null => (typeof s === "string" && /^[0-9]+$/.test(s) ? BigInt(s) : null);
/** Whole cents, rounded DOWN — an amount is never rounded up past the money that is there. */
const rawToUsd = (raw: bigint): number => Number((raw < 0n ? 0n : raw) / 10_000n) / 100;
const usdToRaw = (usd: number): bigint => BigInt(Math.round(usd * 100)) * 10_000n;

export const occasionalPeriodId = (openedAtMs: number): string => `occasional:${openedAtMs}`;

export function isOccasionalRecord(record: ContributionPeriodRecord | null | undefined): record is ContributionPeriodRecord {
  return record != null && record.schemaVersion === 1 && record.frequency === "occasional";
}

/** No contribution is open: the record only watches (no assets), or its contribution is finished. */
export function occasionalWatching(record: ContributionPeriodRecord): boolean {
  return record.legs.length === 0 || periodCompleted(record);
}

/** The source of the record's contribution — null for a record that only watches. */
export function occasionalSourceOf(record: ContributionPeriodRecord | null | undefined): OccasionalSource | null {
  return isOccasionalRecord(record) && record.legs.length > 0 ? record.occasional?.source ?? "manual" : null;
}

/** The user has acted on it: SOL bought (or sent) in the app, or a BTC / ETH buy recorded. Its amounts are then fixed. */
export function occasionalActedOn(record: ContributionPeriodRecord): boolean {
  return record.pendingSwapSpend != null || record.solSwapAttempt != null || record.goldSwapAttempt != null || record.legs.some((l) => l.completedBy === "in_app_swap" || l.completedBy === "manual_entry" || l.completedBy === "skipped");
}

/** A record that only watches, from this wallet read: no assets, and the wallet's USDC as the watermark. */
export function openOccasionalWatch(args: { baseline: ContributionPeriodBaseline; nowMs: number; watermarkUsdcRaw?: string }): ContributionPeriodRecord {
  return {
    schemaVersion: 1,
    status: "pending",
    periodId: occasionalPeriodId(args.nowMs),
    frequency: "occasional",
    dueAtMs: args.nowMs,
    nextDueAtMs: args.nowMs,
    contributionUsd: 0,
    legs: [],
    baseline: { ...args.baseline },
    openedAtMs: args.nowMs,
    occasional: { source: null, watermarkUsdcRaw: args.watermarkUsdcRaw ?? args.baseline.walletUsdcRaw },
  };
}

/** Open a contribution: its split, frozen, and the balances seen now. Nothing is completed yet. */
export function openOccasionalContribution(args: {
  source: OccasionalSource;
  contributionUsd: number;
  legs: ReadonlyArray<{ targetId: ContributionLegTargetId; usd: number }>;
  baseline: ContributionPeriodBaseline;
  /** When it was opened — for one the user started, the moment of the request, so two rails open the SAME record. */
  openedAtMs: number;
  eligibleGrowthIds: ReadonlyArray<string>;
}): ContributionPeriodRecord {
  return {
    schemaVersion: 1,
    status: "pending",
    periodId: occasionalPeriodId(args.openedAtMs),
    frequency: "occasional",
    dueAtMs: args.openedAtMs,
    nextDueAtMs: args.openedAtMs,
    contributionUsd: args.contributionUsd,
    legs: args.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, completedAtMs: null, completedBy: null, executedUsd: null })),
    baseline: { ...args.baseline },
    openedAtMs: args.openedAtMs,
    openedFor: { eligibleGrowthIds: [...args.eligibleGrowthIds].sort(), contributionUsd: args.contributionUsd },
    occasional: { source: args.source, watermarkUsdcRaw: null },
  };
}

/** The watermark of a watching record — null when it has none it can use. */
export function occasionalWatermarkRaw(record: ContributionPeriodRecord): string | null {
  const w = record.occasional?.watermarkUsdcRaw;
  return rawOf(w) != null ? (w as string) : null;
}

/**
 * A watching record against the wallet's USDC now: the watermark follows the balance DOWN, never up. Returns the same
 * record when nothing changes.
 */
export function followOccasionalWatermarkDown(record: ContributionPeriodRecord, walletUsdcRawNow: string): ContributionPeriodRecord {
  const now = rawOf(walletUsdcRawNow);
  const mark = rawOf(record.occasional?.watermarkUsdcRaw);
  if (now == null) return record;
  if (mark != null && now >= mark) return record;
  return { ...record, occasional: { source: record.occasional?.source ?? null, watermarkUsdcRaw: now.toString() } };
}

/**
 * The USDC that has arrived since the watermark, in USD to the cent (rounded down) — and never more than what is
 * above the Safety Buffer. 0 when nothing has, or the balances cannot be read.
 */
export function occasionalNewUsdcUsd(record: ContributionPeriodRecord, walletUsdcRawNow: string, usdcAboveBufferUsd: number | null): number {
  const now = rawOf(walletUsdcRawNow);
  const mark = rawOf(record.occasional?.watermarkUsdcRaw);
  if (now == null || mark == null || !(now > mark)) return 0;
  if (typeof usdcAboveBufferUsd !== "number" || !Number.isFinite(usdcAboveBufferUsd) || !(usdcAboveBufferUsd > 0)) return 0;
  return Math.min(rawToUsd(now - mark), Math.floor(usdcAboveBufferUsd * 100) / 100);
}

/**
 * A FINISHED contribution starts watching: its watermark is set, once.
 *   new_usdc  the level the wallet is expected at with this contribution's SOL bought — so USDC that arrived while it
 *             was open still counts as new afterwards; never above what the wallet shows.
 *   manual    the wallet as it is now: USDC added for a typed amount was added for it.
 * A record already watching, or not finished, is returned as it is.
 */
export function settleFinishedOccasional(record: ContributionPeriodRecord, walletUsdcRawNow: string, olderRead = false): ContributionPeriodRecord {
  if (!isOccasionalRecord(record) || record.legs.length === 0 || !periodCompleted(record)) return record;
  if (rawOf(record.occasional?.watermarkUsdcRaw) != null) return record;
  const now = rawOf(walletUsdcRawNow);
  if (now == null) return record;
  return { ...record, occasional: { source: record.occasional?.source ?? null, watermarkUsdcRaw: levelAfter(record, now, olderRead).toString() } };
}

/**
 * The wallet's USDC with this contribution over and nothing new in it (settleFinishedOccasional, cancelOccasionalContribution).
 * `olderRead`: `now` was read before the record's last change, so a lower balance in it is not money that went.
 */
function levelAfter(record: ContributionPeriodRecord, now: bigint, olderRead: boolean): bigint {
  if (record.occasional?.source !== "new_usdc") return now;
  const opened = rawOf(record.baseline.walletUsdcRaw);
  // A purchase the wallet read does not show yet is still in the opening balance: take it off here.
  const pending = record.pendingSwapSpend ? usdToRaw(record.pendingSwapSpend.usd) : 0n;
  const expected = opened != null ? (opened > pending ? opened - pending : 0n) : now;
  return olderRead || expected < now ? expected : now;
}

/**
 * WAS THIS WALLET READ MADE BEFORE THE RECORD'S LAST CHANGE? (2026-12-29) A second tab may hold an older balance: USDC spent or
 * discarded since then would look new to it. Such a read says nothing about new USDC; the next one does. A record from a clock ahead
 * of this one is not waited for.
 */
export function readBeforeOccasionalRecord(record: ContributionPeriodRecord, readAtMs: number | null | undefined, nowMs: number): boolean {
  const changedAtMs = record.legs.reduce((latest, l) => Math.max(latest, l.completedAtMs ?? 0), record.openedAtMs);
  return typeof readAtMs === "number" && readAtMs < changedAtMs && changedAtMs <= nowMs;
}

/**
 * A contribution that is OPEN holds no watermark. One that was finished and then had a part taken back (the Undo of a
 * recorded BTC / ETH buy) is open again: its watermark is dropped, and set afresh when it is finished again.
 */
export function reopenedOccasional(record: ContributionPeriodRecord): ContributionPeriodRecord {
  if (!isOccasionalRecord(record) || record.legs.length === 0 || periodCompleted(record) || record.occasional?.watermarkUsdcRaw == null) return record;
  return { ...record, occasional: { source: record.occasional.source, watermarkUsdcRaw: null } };
}

/**
 * AN UNTOUCHED "new USDC" contribution follows the money: when the wallet's USDC is no longer what it was when the
 * contribution opened (by $1 or more, either way), the contribution is withdrawn and the record watches again from
 * the level BEFORE that money arrived — so the next look opens one for what is actually there now (more, less, or
 * nothing). Once the user has acted, or for a typed amount, nothing here applies: null.
 */
export function occasionalNewUsdcMoved(record: ContributionPeriodRecord, now: ContributionPeriodBaseline, nowMs: number): ContributionPeriodRecord | null {
  if (!isOccasionalRecord(record) || record.legs.length === 0 || record.occasional?.source !== "new_usdc" || occasionalActedOn(record) || periodCompleted(record)) return null;
  const opened = rawOf(record.baseline.walletUsdcRaw);
  const current = rawOf(now.walletUsdcRaw);
  if (opened == null || current == null) return null;
  const diff = current > opened ? current - opened : opened - current;
  if (diff < USDC_RAW_PER_USD) return null;
  const before = opened - usdToRaw(record.contributionUsd);
  const level = before > 0n ? before : 0n;
  return openOccasionalWatch({ baseline: now, nowMs, watermarkUsdcRaw: (level < current ? level : current).toString() });
}

/** END the open contribution ("Discard Plan / Skip Remaining"): what was done stays done on the chain; the record watches from
 *  now. USDC that arrived while a "new USDC" one was open is still new (2026-12-29), as after one that was finished. */
export function cancelOccasionalContribution(record: ContributionPeriodRecord, now: ContributionPeriodBaseline, nowMs: number, olderRead = false): ContributionPeriodRecord {
  const current = rawOf(now.walletUsdcRaw);
  return openOccasionalWatch({ baseline: now, nowMs, ...(current != null ? { watermarkUsdcRaw: levelAfter(record, current, olderRead).toString() } : {}) });
}

