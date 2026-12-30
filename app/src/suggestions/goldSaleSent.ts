/**
 * goldSaleSent — a PAXG sale that LEFT THE WALLET and that the wallet does not show yet (RWA target, 2026-12-24).
 *
 * Without it, a sale whose review was closed before it was signed, or while it was being confirmed, left its card active:
 * the same sale could be made a second time (found on /testing/gold). Kept per wallet, in this browser, so a reload in
 * between loses nothing. The wallet itself says how it ended, never a guess:
 *   less PAXG than before the sale, by about the amount sold  → it landed;
 *   a read taken after the confirmation window, PAXG still there → it did not land, and may be sold again.
 * The chain saying that it failed ends it at once (clearGoldSaleSent). Another device does not hear of it.
 *
 * A settled record is KEPT until the next sale: a review opened from a wallet read older than that sale would sell the same
 * amount again, and is refused (goldSaleRefused). Reads are told apart by their own stamp, the server's, never by this
 * computer's clock (2026-12-30, as rebalanceSent): the record keeps the newest read known when the sale was sent (`readAtMs`). A request the wallet has not answered yet counts as a sale on its way too
 * (walletAsked), for as long as its transaction could still land.
 */
import { useSyncExternalStore } from "react";
import { GOLD_SWAP_UNCLEAR_MS, SOL_SWAP_CONFIRM_WINDOW_MS } from "./contributionSchedule";
import { sentAfterOpening } from "./sentSwaps";

export interface GoldSaleSent {
  sentAtMs: number;
  /**
   * The stamp of the newest wallet read known when it was sent (the server's clock, as every read's); the one-off purchase
   * keeps it too (goldTopUpSentFrom). A review opened from a read that is not newer than this one was worked out before the
   * swap, and the swap did not leave before it (sentNotBefore). Absent in a record stored before 2026-12-30, or when no read
   * was known: then `sentAtMs` stands in, as before.
   */
  readAtMs?: number;
  /**
   * When it left, ON THE CLOCK OF THE READS' STAMPS (the server's): the newest read's stamp plus the time this computer counted
   * between receiving that read and the sending (contributionPeriodStore.sentOnReadClock). Kept, so that every later read
   * judges the swap from the same moment. Absent in a record stored before this, or when it could not be said: judged without it.
   */
  sentAtReadClockMs?: number;
  /** The wallet's PAXG on the read the sale was made from, and the amount sold. Raw units. */
  walletPaxgRawBefore: string;
  amountRaw: string;
  /** The one-off PAXG PURCHASE only (goldTopUpKey): the USDC before it; `amountRaw` is then the USDC spent. */
  walletUsdcRawBefore?: string;
  /**
   * That purchase was seen to have ended, landed or not. KEPT, so that what the user does with the USDC or the PAXG later is
   * never taken for the purchase still being on its way.
   */
  settled?: true;
  /** That purchase only: the chain said that it landed (goldPurchaseSent), at this time. The wallet may show it a little later. */
  landedAtMs?: number;
  /** …and the stamp of the newest wallet read known then: the read that shows it is at least a minute newer than that one too. */
  landedReadAtMs?: number;
}
/** A wallet read taken this long after the chain said so shows the purchase, whatever its balances look like by then. */
const GOLD_LANDED_READ_MS = 60_000;
/** What the latest wallet read shows: its PAXG, and when it was taken. */
interface GoldSaleWalletRead { paxgRaw: string; readAtMs: number }

const PREFIX = "wealthsmith.goldSaleSent.v1:";
const RAW = /^[0-9]+$/;
/**
 * WHEN IT LEFT, FOR A WINDOW THAT WALLET READS ARE JUDGED AGAINST (2026-12-30, as markSolSwapSent): never earlier than the newest
 * read known then. `sentAtMs` is this computer's clock and a read's stamp is the server's: with this clock 5 minutes behind, a
 * read taken seconds after the sending looked as if the 3 minutes had passed, and a swap that could still land was given up
 * and offered again. With this clock ahead it only waits that much longer; a record without the read's stamp is judged as before.
 *
 * NOR EARLIER THAN THAT READ'S STAMP PLUS THE TIME COUNTED HERE SINCE IT CAME IN (`sentAtReadClockMs`; review, 2026-12-30). The
 * newest read can be minutes old at the sending: with this clock 5 minutes behind and that read 4 minutes old, "never earlier
 * than the read" still dated the swap 4 minutes early, and a read taken seconds after the sending freed a card whose swap had
 * its whole 3 minutes left. Never shorter than the two rules above; a record without it is judged by those alone.
 */
const sentNotBefore = (sent: GoldSaleSent): number => Math.max(sent.sentAtMs, sent.readAtMs ?? 0, sent.sentAtReadClockMs ?? 0);
const onReadClock = (ms: number | null | undefined): { sentAtReadClockMs?: number } => (typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? { sentAtReadClockMs: ms } : {});

/** PURE. Is this sale still to be settled, as far as this wallet read can tell? */
export function goldSaleUnsettled(sent: GoldSaleSent | null, read: GoldSaleWalletRead | null | undefined, nowMs: number): boolean {
  if (sent == null) return false;
  // Nothing about PAXG in this read: only time can tell, and it is given twice the window.
  if (read == null || !RAW.test(read.paxgRaw)) return nowMs < sent.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS;
  const gone = BigInt(sent.walletPaxgRawBefore) - BigInt(read.paxgRaw);
  // Within 2%, as for the purchases (resolveSolSwapAttempt).
  if (gone * 100n >= BigInt(sent.amountRaw) * 98n) return false;
  return read.readAtMs < sentNotBefore(sent) + SOL_SWAP_CONFIRM_WINDOW_MS;
}

/**
 * PURE. May this review ask the wallet? Not while another sale is unsettled, nor when it was opened from a read that is not
 * newer than the one the last sale was sent from. READ AGAINST READ, both stamped by the server (2026-12-30): `sentAtMs` is this
 * computer's clock, and with that clock ahead a review opened after the sale had ended was refused on every Approve, with
 * it behind a review from before the sale was let through. A record without the read's stamp is judged as before.
 * Nor when it was opened before the sale was sent: another tab's review, opened from a newer read than the tab that sold had (sentAfterOpening).
 */
export function goldSaleRefused(sent: GoldSaleSent | null, opened: { readAtMs: number; openedAtMs?: number }, read: GoldSaleWalletRead | null | undefined, nowMs: number): boolean {
  return sent != null && (goldSaleUnsettled(sent, read, nowMs) || openedBefore(sent, opened));
}
/** PURE. Was this review worked out before that swap? By the stamps of the reads; or it was opened before the swap was sent. */
function openedBefore(sent: GoldSaleSent, opened: { readAtMs: number; openedAtMs?: number }): boolean {
  return (sent.readAtMs != null ? opened.readAtMs <= sent.readAtMs : opened.readAtMs < sent.sentAtMs) || sentAfterOpening(sent, opened);
}
/**
 * PURE. The record of a sale sent now: `from` is the read its review was opened from (no `paxgRaw`: none was known), `latest` the
 * newest one known since. `sentAtReadClockMs`: when "now" is on the clock of the reads' stamps, where it can be said (see the field).
 */
export function goldSaleSentFrom(amountRaw: string, from: { readAtMs: number; paxgRaw?: string }, latest: GoldSaleWalletRead | null | undefined, nowMs: number, sentAtReadClockMs?: number | null): GoldSaleSent {
  const readAtMs = Math.max(from.paxgRaw != null ? from.readAtMs : 0, latest?.readAtMs ?? 0);
  // Opened from a wallet read with a part missing: the PAXG known to be there is at least what was sold.
  return { sentAtMs: nowMs, ...(readAtMs > 0 ? { readAtMs } : {}), ...onReadClock(sentAtReadClockMs), walletPaxgRawBefore: from.paxgRaw ?? amountRaw, amountRaw };
}

/**
 * PURE. The one-off PAXG purchase ("Buy PAXG", 2026-12-28), which has no monthly record to stand on: is it still to be settled?
 * The plan's own rules (contributionSchedule.resolveGoldSwapAttempt): more PAXG and the USDC gone → it landed; no more PAXG
 * after the confirmation window → it did not, unless the USDC is gone: then 24 hours.
 */
export function goldTopUpUnsettled(sent: GoldSaleSent | null, read: (GoldSaleWalletRead & { usdcRaw: string }) | null | undefined, nowMs: number): boolean {
  if (sent == null || sent.settled) return false;
  if (read == null || sent.walletUsdcRawBefore == null || !RAW.test(read.paxgRaw) || !RAW.test(read.usdcRaw)) return nowMs < sent.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS;
  const more = BigInt(read.paxgRaw) > BigInt(sent.walletPaxgRawBefore);
  const spent = (BigInt(sent.walletUsdcRawBefore) - BigInt(read.usdcRaw)) * 100n >= BigInt(sent.amountRaw) * 98n;
  if (more && spent) return false;
  // Read against read where one is known (2026-12-30): never earlier than the newest read known when the chain said so, or when it was sent.
  if (sent.landedAtMs != null) return read.readAtMs < Math.max(sent.landedAtMs, sent.landedReadAtMs ?? 0) + GOLD_LANDED_READ_MS;
  return read.readAtMs < sentNotBefore(sent) + (spent ? GOLD_SWAP_UNCLEAR_MS : SOL_SWAP_CONFIRM_WINDOW_MS);
}
/** PURE. Has a wallet read taken after it shown how that purchase ended? Then it is marked `settled`. Time alone never says so. */
export function goldTopUpEnded(sent: GoldSaleSent | null, read: Parameters<typeof goldTopUpUnsettled>[1], nowMs: number): boolean {
  // A read taken after it: not earlier than it left, and newer than the newest one known then (that one was taken before it).
  const after = read != null && sent != null && read.readAtMs >= sentNotBefore(sent) && (sent.readAtMs == null || read.readAtMs > sent.readAtMs);
  return sent != null && !sent.settled && read != null && RAW.test(read.paxgRaw) && RAW.test(read.usdcRaw) && after && !goldTopUpUnsettled(sent, read, nowMs);
}
/** PURE. Sent some minutes ago, and still nobody can say how it ended: the texts then say that it can take up to 24 hours. */
export function goldTopUpUnclear(sent: GoldSaleSent | null, nowMs: number): boolean {
  return sent != null && sent.landedAtMs == null && nowMs >= sent.sentAtMs + SOL_SWAP_CONFIRM_WINDOW_MS;
}
/**
 * PURE. As goldSaleRefused, for that purchase: READ AGAINST READ (2026-12-30). It compared the review's read (the server's
 * stamp) with `sentAtMs` (this computer's clock): with that clock 5 minutes ahead every "Buy PAXG" review was refused for 5
 * minutes after a purchase, with it behind a review from before the purchase bought the same PAXG again.
 */
export function goldTopUpRefused(sent: GoldSaleSent | null, opened: { readAtMs: number; openedAtMs?: number }, read: Parameters<typeof goldTopUpUnsettled>[1], nowMs: number): boolean {
  return sent != null && (goldTopUpUnsettled(sent, read, nowMs) || openedBefore(sent, opened));
}
/** PURE. The record of a one-off purchase sent now, as goldSaleSentFrom: `from` is the read its review was opened from, `latest` the newest one known since. */
export function goldTopUpSentFrom(amountRaw: string, from: { readAtMs: number; paxgRaw: string; usdcRaw: string }, latest: { readAtMs: number } | null | undefined, nowMs: number, sentAtReadClockMs?: number | null): GoldSaleSent {
  const readAtMs = Math.max(from.readAtMs, latest?.readAtMs ?? 0);
  return { sentAtMs: nowMs, ...(readAtMs > 0 ? { readAtMs } : {}), ...onReadClock(sentAtReadClockMs), walletPaxgRawBefore: from.paxgRaw, amountRaw, walletUsdcRawBefore: from.usdcRaw };
}

/** A transaction cannot land this long after it was built; a wallet window left open longer no longer holds the card. */
export const WALLET_ASK_LIMIT_MS = 120_000;
const asked = new Map<string, { by: object; untilMs: number }>();
// THE SAME REQUEST, FOR THE OTHER TABS of this wallet (2026-12-28): two tabs could each have one open, and both be approved.
const ASKED_PREFIX = "wealthsmith.walletAsked.v1:";
const TAB = Math.random().toString(36).slice(2);
function askedInAnotherTab(scope: string): boolean {
  try {
    const v = JSON.parse(window.localStorage.getItem(ASKED_PREFIX + scope) ?? "null") as { tab?: unknown; untilMs?: unknown } | null;
    // Never longer than one request lives, whatever is stored (another clock, a tab closed in between).
    return v != null && v.tab !== TAB && typeof v.untilMs === "number" && v.untilMs > Date.now() && v.untilMs <= Date.now() + WALLET_ASK_LIMIT_MS;
  } catch { return false; }
}
function tellOtherTabs(scope: string, untilMs: number | null): void {
  try {
    if (untilMs != null) window.localStorage.setItem(ASKED_PREFIX + scope, JSON.stringify({ tab: TAB, untilMs }));
    else if (!askedInAnotherTab(scope)) window.localStorage.removeItem(ASKED_PREFIX + scope);
  } catch { /* this tab only */ }
}
/** The wallet is asked for a swap by this review; the answer (any) ends it. The PAXG purchase uses it too, under its own key (goldPurchaseKey). */
export function walletAsked(scope: string | null | undefined, by: object): () => void {
  if (!scope) return () => {};
  const mine = { by, untilMs: Date.now() + WALLET_ASK_LIMIT_MS };
  const end = () => { clearTimeout(timer); if (asked.get(scope) === mine) { asked.delete(scope); tellOtherTabs(scope, null); listeners.forEach((l) => l()); } };
  const timer = setTimeout(end, WALLET_ASK_LIMIT_MS);
  asked.set(scope, mine);
  tellOtherTabs(scope, mine.untilMs);
  listeners.forEach((l) => l());
  return end;
}
/** Is the wallet still holding such a request — from another review than this one, when one is given? */
export function walletBeingAsked(scope: string | null | undefined, exceptBy?: object): boolean {
  const a = scope ? asked.get(scope) : undefined;
  return (a != null && a.untilMs > Date.now() && a.by !== exceptBy) || (scope != null && scope !== "" && askedInAnotherTab(scope));
}
export function useWalletBeingAsked(scope: string | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => walletBeingAsked(scope), () => false);
}

/** The plan's PAXG purchase, apart from the sale of the same wallet. */
export const goldPurchaseKey = (scope: string | null | undefined): string | null => (scope ? `buy:${scope}` : null);

/** The plan's SOL purchase: while the wallet holds its request the plan cannot be ended (2026-12-29). */
export const solPurchaseKey = (scope: string | null | undefined): string | null => (scope ? `sol:${scope}` : null);

/** The one-off PAXG purchase's own record, apart from the sale's. */
export const goldTopUpKey = (scope: string | null | undefined): string | null => (scope ? `topup:${scope}` : null);

function parse(text: string | null): GoldSaleSent | null {
  try {
    const v = JSON.parse(text ?? "null") as Partial<GoldSaleSent> | null;
    return v && typeof v.sentAtMs === "number" && Number.isFinite(v.sentAtMs) && RAW.test(v.walletPaxgRawBefore ?? "") && RAW.test(v.amountRaw ?? "")
      ? { sentAtMs: v.sentAtMs, ...(typeof v.readAtMs === "number" && Number.isFinite(v.readAtMs) && v.readAtMs > 0 ? { readAtMs: v.readAtMs } : {}), ...onReadClock(v.sentAtReadClockMs), walletPaxgRawBefore: v.walletPaxgRawBefore as string, amountRaw: v.amountRaw as string, ...(RAW.test(v.walletUsdcRawBefore ?? "") ? { walletUsdcRawBefore: v.walletUsdcRawBefore } : {}), ...(v.settled === true ? { settled: true as const } : {}), ...(typeof v.landedAtMs === "number" && Number.isFinite(v.landedAtMs) ? { landedAtMs: v.landedAtMs } : {}), ...(typeof v.landedReadAtMs === "number" && Number.isFinite(v.landedReadAtMs) && v.landedReadAtMs > 0 ? { landedReadAtMs: v.landedReadAtMs } : {}) } : null;
  } catch { return null; }
}

// Held as text, so that an unchanged record is the same value on every render. Memory stands in where storage is refused.
const memory: Record<string, string | null> = {};
const listeners = new Set<() => void>();
const read = (scope: string): string | null => {
  try { return window.localStorage.getItem(PREFIX + scope); } catch { return memory[scope] ?? null; }
};
function write(scope: string, text: string | null): void {
  memory[scope] = text;
  try { if (text == null) window.localStorage.removeItem(PREFIX + scope); else window.localStorage.setItem(PREFIX + scope, text); } catch { /* this visit only */ }
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab of the same wallet.
  const onStorage = (e: StorageEvent) => { if (e.key == null || e.key.startsWith(PREFIX) || e.key.startsWith(ASKED_PREFIX)) listener(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

export function getGoldSaleSent(scope: string | null | undefined): GoldSaleSent | null {
  return scope ? parse(read(scope)) : null;
}
export function markGoldSaleSent(scope: string | null | undefined, sale: GoldSaleSent): void {
  if (scope) write(scope, JSON.stringify(sale));
}
/** `sentAtMs`: only that sale. Another one, sent from another tab, stands. */
export function clearGoldSaleSent(scope: string | null | undefined, sentAtMs?: number): void {
  if (scope && read(scope) != null && (sentAtMs == null || getGoldSaleSent(scope)?.sentAtMs === sentAtMs)) write(scope, null);
}
/** The text of the record, for the rail to re-render on; null when there is none. */
export function useGoldSaleSent(scope: string | null | undefined): GoldSaleSent | null {
  return parse(useSyncExternalStore(subscribe, () => (scope ? read(scope) : null), () => null));
}
