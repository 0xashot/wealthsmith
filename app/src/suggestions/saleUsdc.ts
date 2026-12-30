/**
 * saleUsdc — THE USDC A PAXG SALE BROUGHT, kept apart from new money (2026-12-30).
 *
 * The plan cannot tell where USDC came from (occasionalContribution.ts, "KNOWN LIMIT"): it counts what the wallet holds above
 * a level it remembers. So the USDC of a PAXG sale made in the app read as the contribution's USDC arriving (a monthly plan),
 * or as new money that opened a contribution (an occasional one). The app does know of its own sale: what is remembered here
 * when the wallet sends it is the USDC before it and about how much it brings. The first wallet read that shows that USDC
 * moves the plan's levels up by it (contributionSchedule.withUsdcNotContributed), once.
 *
 * WHEN IT IS COUNTED, and how much (saleUsdcSeen). Reads are told apart by their own stamp, the server's:
 *   a read newer than the one known at the sending shows about that much more USDC (within 2%, as every swap here is told),
 *   while the sale is on its way or its PAXG is gone                       → the rise itself, to the unit;
 *   the same, but the USDC is up by more (other USDC arrived with it)      → what the sale was expected to bring: the rest is new;
 *   the PAXG is gone and the USDC is not up by that much                   → nothing YET, look again: the server reads the PAXG
 *     (Token-2022) and the USDC (the classic token program) in two separate calls, so one read can show the PAXG gone and the
 *     USDC not yet up. Taken for "spent meanwhile" and done with, the next read's rise was the contribution's again;
 *   six minutes after the sending by this computer's own count             → nothing, and it is not asked again: what the
 *     wallet shows later may be anything. (USDC that really was spent meanwhile ends here too.)
 * A sale that did not land is never counted. Per wallet, in this browser: another device does not hear of it.
 *
 * NOT YET: the Rebalance's own sale (SOL to USDC) and a withdrawal from lending still read as arrived USDC, as before.
 */
import { useSyncExternalStore } from "react";
import { SOL_SWAP_CONFIRM_WINDOW_MS } from "./contributionSchedule";

export interface SaleUsdc {
  /** This computer's clock at the sending: the sale's name (goldSaleSent), and what the six minutes are counted from. */
  sentAtMs: number;
  /** The stamp of the wallet read the balances below are from. Only a newer read can show the sale. */
  readAtMs: number;
  /** The wallet's own USDC and PAXG on that read, the PAXG sold, and the USDC it was expected to bring. Raw units. */
  usdcRawBefore: string;
  paxgRawBefore: string;
  paxgAmountRaw: string;
  expectedUsdcRaw: string;
  /** Its USDC was moved into the plan's levels, or given up on: never looked at again. */
  counted?: true;
}

const RAW = /^[0-9]+$/;
const PREFIX = "wealthsmith.saleUsdc.v1:";

/** PURE. What is remembered of a sale sent now. null: a balance or the amount is not known, and then nothing is kept apart. */
export function saleUsdcFrom(args: { sentAtMs: number; read: { usdcRaw?: string; readAtMs: number } | null | undefined; paxgRawBefore: string | undefined; paxgAmountRaw: string | undefined; expectedUsd: number | null | undefined }): SaleUsdc | null {
  const { read, paxgRawBefore, paxgAmountRaw, expectedUsd } = args;
  if (read == null || !RAW.test(read.usdcRaw ?? "") || !RAW.test(paxgRawBefore ?? "") || !RAW.test(paxgAmountRaw ?? "")) return null;
  if (typeof expectedUsd !== "number" || !Number.isFinite(expectedUsd) || !(expectedUsd > 0)) return null;
  return { sentAtMs: args.sentAtMs, readAtMs: read.readAtMs, usdcRawBefore: read.usdcRaw as string, paxgRawBefore: paxgRawBefore as string, paxgAmountRaw: paxgAmountRaw as string, expectedUsdcRaw: String(Math.round(expectedUsd * 1_000_000)) };
}

/**
 * PURE. What this wallet read says of the sale's USDC. A raw amount above 0: it is in the wallet, move the plan's levels up by
 * it. "0": six minutes on, it cannot be told apart any more — nothing is moved, and the sale is done with. null: nothing yet, look again.
 * `onItsWay`: the sale is not yet seen to have ended (goldSaleSent.goldSaleUnsettled). `paxgRaw` absent: this read does not say.
 */
export function saleUsdcSeen(sale: SaleUsdc, read: { usdcRaw: string; paxgRaw?: string; readAtMs: number }, onItsWay: boolean, nowMs: number): string | null {
  if (sale.counted) return null;
  if (nowMs >= sale.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS) return "0";
  if (!RAW.test(read.usdcRaw) || !(read.readAtMs > sale.readAtMs)) return null;
  const expected = BigInt(sale.expectedUsdcRaw), more = BigInt(read.usdcRaw) - BigInt(sale.usdcRawBefore);
  const gone = read.paxgRaw != null && RAW.test(read.paxgRaw) && (BigInt(sale.paxgRawBefore) - BigInt(read.paxgRaw)) * 100n >= BigInt(sale.paxgAmountRaw) * 98n;
  // Within 2%, as for the purchases (contributionSchedule.resolveSolSwapAttempt).
  const shown = more * 100n >= expected * 98n;
  if (shown && (gone || onItsWay)) return (more * 100n <= expected * 102n ? more : expected).toString();
  // The PAXG gone and the USDC not shown: never "spent meanwhile" on this read alone (the two are read apart). The six minutes end it.
  return null;
}

function parse(text: string | null): SaleUsdc | null {
  try {
    const v = JSON.parse(text ?? "null") as Partial<SaleUsdc> | null;
    const time = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
    return v && time(v.sentAtMs) && time(v.readAtMs) && [v.usdcRawBefore, v.paxgRawBefore, v.paxgAmountRaw, v.expectedUsdcRaw].every((r) => RAW.test(r ?? ""))
      ? { sentAtMs: v.sentAtMs, readAtMs: v.readAtMs, usdcRawBefore: v.usdcRawBefore as string, paxgRawBefore: v.paxgRawBefore as string, paxgAmountRaw: v.paxgAmountRaw as string, expectedUsdcRaw: v.expectedUsdcRaw as string, ...(v.counted === true ? { counted: true as const } : {}) }
      : null;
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
  const onStorage = (e: StorageEvent) => { if (e.key == null || e.key.startsWith(PREFIX)) listener(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

export function getSaleUsdc(scope: string | null | undefined): SaleUsdc | null {
  return scope ? parse(read(scope)) : null;
}
/** The wallet sent a sale: the newest one is the one kept (null: nothing is known of it, and an older one is done with). */
export function noteSaleUsdc(scope: string | null | undefined, sale: SaleUsdc | null): void {
  if (scope) write(scope, sale ? JSON.stringify(sale) : null);
}
/** `sentAtMs`: only that sale. Told twice, the second time changes nothing. */
export function markSaleUsdcCounted(scope: string | null | undefined, sentAtMs: number): void {
  const kept = getSaleUsdc(scope);
  if (scope && kept && kept.sentAtMs === sentAtMs && !kept.counted) write(scope, JSON.stringify({ ...kept, counted: true }));
}
/** The record, for the rail to re-render on; null when there is none. */
export function useSaleUsdc(scope: string | null | undefined): SaleUsdc | null {
  return parse(useSyncExternalStore(subscribe, () => (scope ? read(scope) : null), () => null));
}
