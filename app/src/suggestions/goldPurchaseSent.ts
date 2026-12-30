/**
 * goldPurchaseSent — a PAXG purchase, FOLLOWED BY ITS TRANSACTION ID, its review open or closed (owner, 2026-12-28: "yes, build
 * the blockchain check with the backup text", then "yes, build both"). The wallet's balances alone cannot always tell how one
 * ended: with the USDC gone and no PAXG to be seen, PAXG and SOL were held for 24 hours.
 *
 *   it reverted, or can no longer land  → PAXG and SOL can be bought again at once;
 *   it landed  → recorded as bought, exactly as its open review does;
 *   no answer  → left to the records' own rules, 24 hours included, and asked again now and then while the app is open.
 *
 * THE PLAN'S PURCHASE keeps its transactions in the plan's record (contributionSchedule.goldTxsToAsk), which the server holds: any
 * device can ask. THE ONE-OFF "BUY PAXG" has no plan to stand in, so only the browser that sent it can.
 */
import { newestWalletReadAt, recordGoldTxEnded, useContributionPeriodRecord } from "./contributionPeriodStore";
import { goldTxsToAsk } from "./contributionSchedule";
import { clearGoldSaleSent, getGoldSaleSent, goldTopUpKey, markGoldSaleSent, useGoldSaleSent } from "./goldSaleSent";
import { isTime, sentSwapStore, useFollowSentSwaps, type SentSwap } from "./sentSwaps";
import type { fetchConfirmationState } from "./swapExecution/confirmationPolling";

/** `attemptAtMs`: the time its own record (goldSaleSent, goldTopUpKey) knows this purchase by. */
interface GoldTopUpTx extends SentSwap { attemptAtMs: number }
const topUpStore = sentSwapStore<GoldTopUpTx>("topup-paxg", (v) => isTime(v.attemptAtMs));
export const getGoldTopUpsSent = topUpStore.get;

/** The wallet sent the one-off purchase, and it stands in its own record (markGoldSaleSent, just before). Earlier ones are done with. */
export function noteGoldTopUpSent(scope: string | null | undefined, tx: Pick<SentSwap, "signature" | "lastValidBlockHeight">, nowMs: number): void {
  const attempt = getGoldSaleSent(goldTopUpKey(scope));
  if (!scope || !attempt || topUpStore.get(scope).some((s) => s.signature === tx.signature)) return;
  topUpStore.set(scope, [{ ...tx, sentAtMs: nowMs, attemptAtMs: attempt.sentAtMs }]);
}
/** `readAtMs`: the stamp of the newest wallet read known now (the server's clock): the read that shows a landed purchase is newer than it. */
export function endGoldTopUp(scope: string | null | undefined, signature: string, end: "landed" | "over", nowMs: number, readAtMs?: number): void {
  const all = topUpStore.get(scope), mine = all.find((s) => s.signature === signature);
  if (!scope || !mine) return;
  // Written down first, then no longer followed: a page closed in between only hears it again.
  const key = goldTopUpKey(scope), record = getGoldSaleSent(key);
  if (end === "over") clearGoldSaleSent(key, mine.attemptAtMs);
  if (end === "landed" && record?.sentAtMs === mine.attemptAtMs && !record.settled) markGoldSaleSent(key, { ...record, landedAtMs: nowMs, ...(readAtMs != null && Number.isFinite(readAtMs) && readAtMs > 0 ? { landedReadAtMs: readAtMs } : {}) });
  topUpStore.set(scope, all.filter((s) => s !== mine));
}

/** Follows both kinds for this wallet; one that landed has the wallet read again. */
export function useGoldPurchaseWatch(scope: string | null | undefined, readWallet: () => void, mayRead: () => boolean, ask?: typeof fetchConfirmationState): void {
  const read = (end: string) => { if (end === "landed" && mayRead()) readWallet(); };
  useFollowSentSwaps(scope, goldTxsToAsk(useContributionPeriodRecord(scope)), (sent, end) => { if (end !== "unknown") recordGoldTxEnded(scope, sent.signature, end); read(end); }, ask, true);
  const record = useGoldSaleSent(goldTopUpKey(scope));
  const topUps = topUpStore.useAll(scope).filter((s) => record != null && !record.settled && s.attemptAtMs === record.sentAtMs);
  useFollowSentSwaps(scope, topUps, (sent, end) => { if (end !== "unknown") endGoldTopUp(scope, sent.signature, end, Date.now(), newestWalletReadAt(scope)); read(end); }, ask, true);
}
/** The review page starts each of its cases from nothing. */
export function forgetGoldTopUpsSent(scope: string): void {
  topUpStore.set(scope, []);
}
