/**
 * solPurchaseSent — the monthly plan's SOL purchase, FOLLOWED BY ITS SIGNATURE when its review is closed (2026-12-24). The plan's
 * own record (contributionSchedule.solSwapAttempt) already keeps SOL from being bought twice, but knows only the wallet's
 * balance: one that failed would hold SOL for three minutes although the chain said at once that nothing moved.
 *
 *   it reverted, or can no longer land  → SOL can be bought again (recordSolSwapFailed);
 *   it landed  → recorded as bought, exactly as its open review does;
 *   not known  → left to the record's own rule: the wallet's balance.
 *
 * WHAT ITS SPEND IS MEASURED FROM (2026-12-30): the balance the plan's RECORD keeps for this purchase, not the copy kept here.
 * The record's one moves while the purchase is on its way: up by the USDC of a PAXG sale set apart (withUsdcNotContributed),
 * down by a PAXG purchase that landed. Settled against the copy from before, the spend was never seen in the wallet: the
 * opening level stayed too high by it and the amount stayed "spoken for". The copy stands in when the record no longer holds it.
 */
import { getContributionPeriodRecord, recordOwnSolSwapSent, recordSolBoughtInApp, recordSolSwapFailed } from "./contributionPeriodStore";
import { isTime, sentSwapStore, useFollowSentSwaps, type SentSwap } from "./sentSwaps";
import type { fetchConfirmationState } from "./swapExecution/confirmationPolling";

/**
 * `attemptAtMs`: this purchase's own name in the plan's record. What it spent and the period are kept here too: when the chain
 * says it landed, that is proof, also when the record no longer holds it.
 */
export interface SolPurchaseSent extends SentSwap { attemptAtMs: number; periodId: string; walletUsdcRawBefore: string; usd?: number }
const store = sentSwapStore<SolPurchaseSent>("buy-sol", (v) => isTime(v.attemptAtMs) && typeof v.periodId === "string" && /^[0-9]+$/.test(v.walletUsdcRawBefore ?? "") && (v.usd === undefined || isTime(v.usd)));
export const getSolPurchasesSent = store.get;
/**
 * The names, in the plan's record, of the purchases followed here (re-rendering). The rail hands them to the plan's own rule
 * (contributionSchedule.resolveSolSwapAttempt): while one is followed, its transaction says how it ended, never the balance.
 */
export function useSolPurchasesFollowed(scope: string | null | undefined): number[] {
  return store.useAll(scope).map((s) => s.attemptAtMs);
}

/** The wallet sent it: it stands in the plan's record, beside any other, and is followed by its signature. */
export function noteSolPurchaseSent(scope: string | null | undefined, tx: { signature: string; lastValidBlockHeight: number | null }, spent: { walletUsdcRawBefore: string; usd?: number }, nowMs: number): void {
  const periodId = getContributionPeriodRecord(scope)?.periodId;
  if (!scope || periodId == null || store.get(scope).some((s) => s.signature === tx.signature)) return;
  const attemptAtMs = recordOwnSolSwapSent(scope, spent.walletUsdcRawBefore, spent.usd, nowMs, true);
  if (attemptAtMs != null) store.set(scope, [...store.get(scope), { ...tx, ...spent, sentAtMs: nowMs, attemptAtMs, periodId }]);
}
/** The balance this purchase is settled against: the record's standing one of that name, else the copy kept at the sending. */
function usdcBeforeOf(scope: string, mine: SolPurchaseSent): string {
  const record = getContributionPeriodRecord(scope);
  const standing = record?.solSwapAttempt == null ? [] : [record.solSwapAttempt, ...(record.otherSolSwapAttempts ?? [])];
  return standing.find((a) => a.sentAtMs === mine.attemptAtMs)?.walletUsdcRawBefore ?? mine.walletUsdcRawBefore;
}
/** It landed: bought, once, in the period it was sent in. */
function landed(scope: string, mine: SolPurchaseSent): void {
  if (getContributionPeriodRecord(scope)?.periodId === mine.periodId) recordSolBoughtInApp(scope, usdcBeforeOf(scope, mine), mine.usd);
}
/**
 * The OPEN review heard that its purchase landed: recorded as bought from the record's own balance (above), before the review's
 * own record of it, which then changes nothing. Still followed until endSolPurchase. A signature not followed here: nothing.
 */
export function recordSolPurchaseLanded(scope: string | null | undefined, signature: string): void {
  const mine = store.get(scope).find((s) => s.signature === signature);
  if (scope && mine) landed(scope, mine);
}
/** How this signature ended. Told twice, the second time changes nothing. */
export function endSolPurchase(scope: string | null | undefined, signature: string, end: "landed" | "over" | "unknown"): void {
  const mine = store.get(scope).find((s) => s.signature === signature);
  if (!scope || !mine) return;
  // Written down first, then no longer followed: a page closed in between only hears it again.
  if (end === "over") recordSolSwapFailed(scope, mine.attemptAtMs);
  if (end === "landed") landed(scope, mine);
  store.set(scope, store.get(scope).filter((s) => s.signature !== signature));
}
/** The review page starts each of its cases from nothing: no purchase is followed any more. The plan's record is not touched. */
export function forgetSolPurchasesSent(scope: string): void {
  store.set(scope, []);
}

/** Follows them. Answers whether one is still followed: until it has ended, SOL is not offered, whatever the balance suggests. */
export function useSolPurchaseWatch(scope: string | null | undefined, readWallet: () => void, mayRead: () => boolean, ask?: typeof fetchConfirmationState): boolean {
  const all = store.useAll(scope);
  useFollowSentSwaps(scope, all, (sent, end) => {
    endSolPurchase(scope, sent.signature, end);
    if (end === "landed" && mayRead()) readWallet();
  }, ask);
  return all.length > 0;
}
