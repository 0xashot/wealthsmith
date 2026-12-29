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
 * amount again, and is refused (goldSaleRefused). A request the wallet has not answered yet counts as a sale on its way too
 * (walletAsked), for as long as its transaction could still land.
 */
import { useSyncExternalStore } from "react";
import { GOLD_SWAP_UNCLEAR_MS, SOL_SWAP_CONFIRM_WINDOW_MS } from "./contributionSchedule";

export interface GoldSaleSent {
  sentAtMs: number;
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
}
/** A wallet read taken this long after the chain said so shows the purchase, whatever its balances look like by then. */
const GOLD_LANDED_READ_MS = 60_000;
/** What the latest wallet read shows: its PAXG, and when it was taken. */
interface GoldSaleWalletRead { paxgRaw: string; readAtMs: number }

const PREFIX = "wealthsmith.goldSaleSent.v1:";
const RAW = /^[0-9]+$/;

/** PURE. Is this sale still to be settled, as far as this wallet read can tell? */
export function goldSaleUnsettled(sent: GoldSaleSent | null, read: GoldSaleWalletRead | null | undefined, nowMs: number): boolean {
  if (sent == null) return false;
  // Nothing about PAXG in this read: only time can tell, and it is given twice the window.
  if (read == null || !RAW.test(read.paxgRaw)) return nowMs < sent.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS;
  const gone = BigInt(sent.walletPaxgRawBefore) - BigInt(read.paxgRaw);
  // Within 2%, as for the purchases (resolveSolSwapAttempt).
  if (gone * 100n >= BigInt(sent.amountRaw) * 98n) return false;
  return read.readAtMs < sent.sentAtMs + SOL_SWAP_CONFIRM_WINDOW_MS;
}

/** PURE. May this review ask the wallet? Not while another sale is unsettled, nor when it was opened from a read older than the last one sent. */
export function goldSaleRefused(sent: GoldSaleSent | null, opened: { readAtMs: number }, read: GoldSaleWalletRead | null | undefined, nowMs: number): boolean {
  return sent != null && (goldSaleUnsettled(sent, read, nowMs) || opened.readAtMs < sent.sentAtMs);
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
  if (sent.landedAtMs != null) return read.readAtMs < sent.landedAtMs + GOLD_LANDED_READ_MS;
  return read.readAtMs < sent.sentAtMs + (spent ? GOLD_SWAP_UNCLEAR_MS : SOL_SWAP_CONFIRM_WINDOW_MS);
}
/** PURE. Has a wallet read taken after it shown how that purchase ended? Then it is marked `settled`. Time alone never says so. */
export function goldTopUpEnded(sent: GoldSaleSent | null, read: Parameters<typeof goldTopUpUnsettled>[1], nowMs: number): boolean {
  return sent != null && !sent.settled && read != null && RAW.test(read.paxgRaw) && RAW.test(read.usdcRaw) && read.readAtMs >= sent.sentAtMs && !goldTopUpUnsettled(sent, read, nowMs);
}
/** PURE. Sent some minutes ago, and still nobody can say how it ended: the texts then say that it can take up to 24 hours. */
export function goldTopUpUnclear(sent: GoldSaleSent | null, nowMs: number): boolean {
  return sent != null && sent.landedAtMs == null && nowMs >= sent.sentAtMs + SOL_SWAP_CONFIRM_WINDOW_MS;
}
/** PURE. As goldSaleRefused, for that purchase. */
export function goldTopUpRefused(sent: GoldSaleSent | null, opened: { readAtMs: number }, read: Parameters<typeof goldTopUpUnsettled>[1], nowMs: number): boolean {
  return sent != null && (goldTopUpUnsettled(sent, read, nowMs) || opened.readAtMs < sent.sentAtMs);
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
      ? { sentAtMs: v.sentAtMs, walletPaxgRawBefore: v.walletPaxgRawBefore as string, amountRaw: v.amountRaw as string, ...(RAW.test(v.walletUsdcRawBefore ?? "") ? { walletUsdcRawBefore: v.walletUsdcRawBefore } : {}), ...(v.settled === true ? { settled: true as const } : {}), ...(typeof v.landedAtMs === "number" && Number.isFinite(v.landedAtMs) ? { landedAtMs: v.landedAtMs } : {}) } : null;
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
