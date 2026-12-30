/**
 * rebalanceSent — a Rebalance swap (SOL → USDC or USDC → SOL) that LEFT THE WALLET (2026-12-24).
 *
 * Without it, a swap whose review was closed before it was signed, or while it was being confirmed, left its card active: the
 * same swap could be made a second time. Kept per wallet, in this browser, so a reload in between loses nothing.
 *
 * THE TRANSACTION ITSELF SAYS HOW IT ENDED, never the wallet's balance: another spend of the same asset would look like this
 * swap landing. Its status is asked for by its signature (useRebalanceWatch), whether or not its review is still open:
 *   it reverted, or can no longer land  → over: the swap may be made again at once;
 *   it landed  → its card is held until a wallet read NEWER than the one known then shows it;
 *   not known  → held while it can still land. A service that cannot be asked is no answer; after that, the wallet's reads say.
 * Another device does not hear of it.
 *
 * Reads are told apart by their own stamp and never compared with this computer's clock: the stamp is the server's.
 *
 * A landed swap is KEPT until the next one: a review opened from a read older than it would make it again, and is refused
 * (rebalanceRefused). A request the wallet has not answered yet counts as a swap on its way too (walletAsked), for as long as
 * its transaction could still land.
 */
import { useEffect } from "react";
import { isTime, sentAfterOpening, sentSwapStore, useFollowSentSwaps, type SentSwap } from "./sentSwaps";
import { SWAP_USDC } from "./swapQuote/swapActionContext";
import type { fetchConfirmationState } from "./swapExecution/confirmationPolling";
import type { WalletPosition } from "../wallet/walletPosition";
import type { SwapActionReadiness } from "./swapQuote/swapQuoteContracts";

export interface RebalanceSent extends SentSwap {
  /** What was swapped away, how much of it the wallet held on the read the swap was made from, and the amount. Raw units. */
  asset: "SOL" | "USDC";
  rawBefore: string;
  amountRaw: string;
  /**
   * It landed: when this browser heard of it, and the newest wallet read known then. `unseenAtMs`: the first newer read, when it
   * did not show the swap — it may have been under way already, so only one after it is believed without the amount.
   */
  landed?: { atMs: number; readAtMs: number; unseenAtMs?: number };
}
/** What the latest wallet read shows, and its stamp. An asset it says nothing about is absent. */
export interface RebalanceWalletRead { solRaw?: string; usdcRaw?: string; readAtMs: number }

/** PURE. The wallet's own SOL (lamports) and USDC in this read — the balances the two Rebalance swaps spend. */
export function rebalanceWalletRead(positions: ReadonlyArray<WalletPosition>, readAtMs: number): RebalanceWalletRead {
  const sum = (rows: ReadonlyArray<WalletPosition>) => rows.reduce((n, p) => (RAW.test(p.amount) ? n + BigInt(p.amount) : n), 0n).toString();
  const native = positions.filter((p) => p.type === "native");
  const usdc = positions.filter((p) => p.type === "token" && p.mint === SWAP_USDC.mint && p.detection === "direct_wallet_balance");
  return { ...(native.length > 0 ? { solRaw: sum(native) } : {}), usdcRaw: sum(usdc), readAtMs };
}

const RAW = /^[0-9]+$/;
/** A landed swap that newer reads still do not show by its amount (more of the asset arrived meanwhile) is taken as shown after this long. */
const LANDED_SHOWN_AFTER_MS = 60_000;

/** The asset and amount a card's Rebalance swap spends; null when its swap is anything else (or there is none). */
export function rebalanceInput(action: SwapActionReadiness | undefined): { asset: RebalanceSent["asset"]; amountRaw: string } | null {
  const leg = action?.status === "ready" ? action.legs[0] : undefined;
  if (leg == null || leg.suggestionCategory !== "rebalance") return null;
  return { asset: leg.inputAsset.mint === SWAP_USDC.mint ? "USDC" : "SOL", amountRaw: leg.inputAmountRaw };
}

const heldOf = (read: RebalanceWalletRead | null | undefined, asset: RebalanceSent["asset"]) => (asset === "SOL" ? read?.solRaw : read?.usdcRaw);

/** PURE. What is remembered of a swap made from this read. With the balance unknown, at least the amount was there. */
export function rebalanceSentFrom(input: { asset: RebalanceSent["asset"]; amountRaw: string }, from: RebalanceWalletRead, tx: { signature: string; lastValidBlockHeight: number | null }, nowMs: number): RebalanceSent {
  return { ...tx, sentAtMs: nowMs, asset: input.asset, rawBefore: heldOf(from, input.asset) ?? input.amountRaw, amountRaw: input.amountRaw };
}

/** PURE. Is this swap still to be waited for? */
export function rebalanceUnsettled(sent: RebalanceSent, read: RebalanceWalletRead | null | undefined, nowMs: number): boolean {
  if (sent.landed == null) return true;
  if (read == null || read.readAtMs <= sent.landed.readAtMs) return true;
  if (showsIt(sent, read)) return false;
  return sent.landed.unseenAtMs == null || read.readAtMs <= sent.landed.unseenAtMs || nowMs < sent.landed.atMs + LANDED_SHOWN_AFTER_MS;
}
/** Within 2%, as for the plan's SOL purchase (resolveSolSwapAttempt). */
function showsIt(sent: RebalanceSent, read: RebalanceWalletRead): boolean {
  const held = heldOf(read, sent.asset);
  return held != null && RAW.test(held) && (BigInt(sent.rawBefore) - BigInt(held)) * 100n >= BigInt(sent.amountRaw) * 98n;
}

/**
 * PURE. May this review ask the wallet? Not while a swap is unsettled, nor when it was opened from a read older than one that landed,
 * nor when it was opened before that swap was sent (another tab's review, opened from a newer read than the sending tab had: sentAfterOpening).
 */
export function rebalanceRefused(all: ReadonlyArray<RebalanceSent>, opened: { readAtMs: number; openedAtMs?: number }, read: RebalanceWalletRead | null | undefined, nowMs: number): boolean {
  return all.some((sent) => rebalanceUnsettled(sent, read, nowMs) || opened.readAtMs <= (sent.landed?.unseenAtMs ?? sent.landed?.readAtMs ?? 0) || sentAfterOpening(sent, opened));
}

const store = sentSwapStore<RebalanceSent>("rebalance", (v) => (v.asset === "SOL" || v.asset === "USDC") && RAW.test(v.rawBefore ?? "") && RAW.test(v.amountRaw ?? "")
  && (v.landed === undefined || (v.landed != null && isTime(v.landed.atMs) && isTime(v.landed.readAtMs) && (v.landed.unseenAtMs === undefined || isTime(v.landed.unseenAtMs)))));

export const getRebalanceSent = store.get;
/** One that has landed gives way to the next; one still on its way stands beside it (a late signature after a second one). */
export function markRebalanceSent(scope: string | null | undefined, swap: RebalanceSent): void {
  if (scope) store.set(scope, [...store.get(scope).filter((s) => s.landed == null && s.signature !== swap.signature), swap]);
}
export function markRebalanceLanded(scope: string | null | undefined, signature: string | null, readAtMs: number, nowMs: number): void {
  if (!scope || !store.get(scope).some((s) => s.signature === signature && s.landed == null)) return;
  store.set(scope, store.get(scope).map((s) => (s.signature === signature ? { ...s, landed: { atMs: nowMs, readAtMs } } : s)));
}
/** A finished wallet read: a landed swap it should show, and does not, is marked so (once). */
export function noteRebalanceRead(scope: string | null | undefined, read: RebalanceWalletRead): void {
  const missed = (s: RebalanceSent) => s.landed != null && s.landed.unseenAtMs == null && read.readAtMs > s.landed.readAtMs && !showsIt(s, read);
  if (scope && store.get(scope).some(missed)) store.set(scope, store.get(scope).map((s) => (missed(s) && s.landed ? { ...s, landed: { ...s.landed, unseenAtMs: read.readAtMs } } : s)));
}
/** Over, nothing moved: only the swap with this signature. */
export function clearRebalanceSent(scope: string | null | undefined, signature: string | null): void {
  if (scope && store.get(scope).some((s) => s.signature === signature)) store.set(scope, store.get(scope).filter((s) => s.signature !== signature));
}
/** The review page starts each of its cases from nothing. */
export function forgetRebalancesSent(scope: string): void {
  store.set(scope, []);
}

/** After it landed, when the wallet is read — until a read shows it. */
const READ_AFTER_LANDING_MS = [0, 5_000, 15_000, 35_000, 65_000];
const READ_AGAIN_MS = 60_000;

/**
 * FOLLOWS EVERY SENT REBALANCE OF THIS WALLET TO ITS END (useFollowSentSwaps). Returns whether one is still to be waited for.
 * `mayRead` says no under a dialog that would lose what is typed in it: that read waits until it closes.
 */
export function useRebalanceWatch(
  scope: string | null | undefined,
  read: RebalanceWalletRead | null | undefined,
  readWallet: () => void,
  mayRead: () => boolean,
  ask?: typeof fetchConfirmationState,
): boolean {
  const all = store.useAll(scope);
  const pending = all.filter((s) => s.landed == null);
  useFollowSentSwaps(scope, pending, (sent, end) => {
    if (end === "over") clearRebalanceSent(scope, sent.signature);
    // "unknown" too: from here on the wallet's own newer reads say how it stands.
    else markRebalanceLanded(scope, sent.signature, read?.readAtMs ?? 0, Date.now());
  }, ask);
  const toShow = all.filter((s) => s.landed != null && rebalanceUnsettled(s, read, Date.now()));
  useEffect(() => { if (read) noteRebalanceRead(scope, read); });
  const landedAtMs = toShow.length > 0 ? Math.max(...toShow.map((s) => s.landed?.atMs ?? 0)) : null;
  useEffect(() => {
    if (landedAtMs == null) return;
    let next: ReturnType<typeof setTimeout>, n = 0;
    const due = () => (n < READ_AFTER_LANDING_MS.length ? Math.max(0, landedAtMs + READ_AFTER_LANDING_MS[n] - Date.now()) : READ_AGAIN_MS);
    const step = () => { if (!mayRead()) { next = setTimeout(step, 2_000); return; } readWallet(); n += 1; next = setTimeout(step, due()); };
    while (n < READ_AFTER_LANDING_MS.length - 1 && landedAtMs + READ_AFTER_LANDING_MS[n + 1] <= Date.now()) n += 1;
    next = setTimeout(step, due());
    return () => clearTimeout(next);
  }, [landedAtMs, readWallet, mayRead]);
  return pending.length > 0 || toShow.length > 0;
}
