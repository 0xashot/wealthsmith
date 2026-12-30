/**
 * sentSwaps — what a swap that LEFT THE WALLET needs once nobody may be looking at it (2026-12-24): it is remembered in this
 * browser (also by a reloaded page and by another tab), and followed by its signature to its end. Used by the two swaps that
 * would otherwise be offered a second time: the Rebalance (rebalanceSent) and the plan's SOL purchase (solPurchaseSent), and by
 * the PAXG purchases (goldPurchaseSent, 2026-12-28).
 *
 * And the moment before: a request the wallet HAS NOT ANSWERED yet (walletAsked) counts as a swap on its way too.
 *
 * `keepAsking` (askAgainMs, useFollowSentSwaps) is the PAXG purchases' own: for them, no answer yet is not the end of it.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { SOL_SWAP_CONFIRM_WINDOW_MS } from "./contributionSchedule";
import { fetchConfirmationState, type ConfirmationFetchResult } from "./swapExecution/confirmationPolling";

export interface SentSwap { signature: string; lastValidBlockHeight: number | null; sentAtMs: number }

// Held as text, so that an unchanged value is the same on every render. Memory stands in where storage is refused.
const memory: Record<string, string | null> = {};
const listeners = new Set<() => void>();
const PREFIX = "wealthsmith.sent.v1:";
const readText = (key: string): string | null => {
  try { return window.localStorage.getItem(PREFIX + key); } catch { return memory[key] ?? null; }
};
function writeText(key: string, text: string | null): void {
  memory[key] = text;
  try { if (text == null) window.localStorage.removeItem(PREFIX + key); else window.localStorage.setItem(PREFIX + key, text); } catch { /* this visit only */ }
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab of the same wallet.
  const onStorage = (e: StorageEvent) => { if (e.key == null || e.key.startsWith(PREFIX)) listener(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
export const isTime = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/**
 * PURE. TWO TABS (2026-12-30): was this swap sent AFTER that review was opened? Then the review was worked out before it,
 * whatever the stamp of the wallet read it was opened from: the other tab may have had a NEWER read than the tab that sent
 * the swap, and read against read alone let its review through. Both times are this computer's clock, the one clock all
 * tabs of this browser share, so no clock is compared with the server's. `openedAtMs` absent: not known, judged by the reads alone.
 */
export function sentAfterOpening(sent: { sentAtMs: number }, opened: { openedAtMs?: number }): boolean {
  return opened.openedAtMs != null && sent.sentAtMs >= opened.openedAtMs;
}

/** One kind of sent swap, kept per wallet. `ok` checks what is the kind's own; an unreadable entry is no entry. */
export function sentSwapStore<T extends SentSwap>(kind: string, ok: (v: Partial<T>) => boolean) {
  const parse = (text: string | null): T[] => {
    try {
      const all = JSON.parse(text ?? "[]") as unknown;
      return !Array.isArray(all) ? [] : (all as Array<Partial<T> | null>).filter((v): v is T => v != null && typeof v.signature === "string" && v.signature !== "" && isTime(v.sentAtMs) && (v.lastValidBlockHeight === null || isTime(v.lastValidBlockHeight)) && ok(v));
    } catch { return []; }
  };
  const key = (scope: string) => `${kind}:${scope}`;
  return {
    get: (scope: string | null | undefined): T[] => (scope ? parse(readText(key(scope))) : []),
    set: (scope: string, all: T[]): void => writeText(key(scope), all.length > 0 ? JSON.stringify(all) : null),
    useAll: (scope: string | null | undefined): T[] => parse(useSyncExternalStore(subscribe, () => (scope ? readText(key(scope)) : null), () => null)),
  };
}

/**
 * PURE. What the chain's answer means for a sent swap. "pending" is also what the service says when it could not reach the
 * chain, so it ends nothing by itself. "unknown": long after no transaction can land any more there is still no clear answer —
 * then only the wallet can say, and nothing is held for ever by a service that does not answer.
 */
export function sentSwapOutcome(sent: SentSwap, answer: ConfirmationFetchResult, nowMs: number): "landed" | "over" | "unknown" | "wait" {
  if (answer.ok && answer.state === "confirmed") return "landed";
  if (answer.ok && (answer.state === "failed" || answer.state === "expired")) return "over";
  return nowMs >= sent.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS ? "unknown" : "wait";
}
/** How often the chain is asked about a sent swap: often while it can still land, then now and then. */
export const askAgainMs = (sent: SentSwap, nowMs: number): number => (nowMs < sent.sentAtMs + SOL_SWAP_CONFIRM_WINDOW_MS ? 4_000 : nowMs < sent.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS ? 20_000 : 300_000);

/** Follows each of these swaps to its end, its review open or closed, and after a reload. `onEnd` is told once per swap. */
export function useFollowSentSwaps(scope: string | null | undefined, sent: SentSwap[], onEnd: (sent: SentSwap, end: "landed" | "over" | "unknown") => void, ask: typeof fetchConfirmationState = fetchConfirmationState, keepAsking = false): void {
  const live = useRef({ sent, onEnd, ask });
  live.current = { sent, onEnd, ask };
  const signatures = sent.map((s) => s.signature).join();
  useEffect(() => {
    if (!scope || signatures === "") return;
    const stop = new AbortController(), timers = new Set<ReturnType<typeof setTimeout>>();
    const follow = async (one: SentSwap) => {
      const answer = await live.current.ask(one.signature, { lastValidBlockHeight: one.lastValidBlockHeight, signal: stop.signal }).catch(() => ({ ok: false }) as const);
      if (stop.signal.aborted) return;
      const end = sentSwapOutcome(one, answer, Date.now());
      // `keepAsking`: no answer yet is not the end of it. Asked again every few minutes, for as long as it is in `sent`.
      if (end !== "wait" && !(keepAsking && end === "unknown")) { live.current.onEnd(one, end); return; }
      const t = setTimeout(() => { timers.delete(t); void follow(one); }, askAgainMs(one, Date.now()));
      timers.add(t);
    };
    live.current.sent.forEach((s) => void follow(s));
    return () => { stop.abort(); timers.forEach(clearTimeout); };
  }, [scope, signatures, keepAsking]);
}

/* THE WALLET IS BEING ASKED — for a Rebalance, or for the plan's SOL purchase. Each under its own key. */

/** A transaction cannot land this long after it was built; a wallet window left open longer no longer holds the card. */
export const WALLET_ASK_LIMIT_MS = 120_000;
export const rebalanceKey = (scope: string | null | undefined): string | null => (scope ? `rebalance:${scope}` : null);
export const solPurchaseKey = (scope: string | null | undefined): string | null => (scope ? `buy-sol:${scope}` : null);

// This page's own requests, by the review that made them. The same is written down for other tabs and for a reloaded page.
const asked = new Map<string, { by: object; id: string; untilMs: number }>();
const askedText = (key: string) => `asked:${key}`;
/**
 * A request of ANOTHER page: of a second tab, or of a page that is gone and never heard the answer. Such a request stays until a
 * wallet read after its time has said how things stand (useWalletBeingAsked) — but not longer than the server keeps an old read.
 */
const LOST_ANSWER_LIMIT_MS = 15 * 60_000;
function askedElsewhere(key: string): { id: string; untilMs: number } | null {
  try {
    const v = JSON.parse(readText(askedText(key)) ?? "null") as { id?: unknown; untilMs?: unknown } | null;
    if (v == null || typeof v.id !== "string" || !isTime(v.untilMs) || v.id === asked.get(key)?.id) return null;
    return v.untilMs <= Date.now() + WALLET_ASK_LIMIT_MS && Date.now() < v.untilMs + LOST_ANSWER_LIMIT_MS ? { id: v.id, untilMs: v.untilMs } : null;
  } catch { return null; }
}
/** The wallet is asked for a swap by this review; the answer (any) ends it. */
export function walletAsked(key: string | null, by: object): () => void {
  if (!key) return () => {};
  const mine = { by, id: `${Date.now()}-${Math.random()}`, untilMs: Date.now() + WALLET_ASK_LIMIT_MS };
  const end = () => {
    clearTimeout(timer);
    if (asked.get(key) !== mine) return;
    asked.delete(key);
    writeText(askedText(key), null);
  };
  const timer = setTimeout(end, WALLET_ASK_LIMIT_MS);
  asked.set(key, mine);
  writeText(askedText(key), JSON.stringify({ id: mine.id, untilMs: mine.untilMs }));
  return end;
}
/** The review page starts each of its cases from nothing: no unanswered request, of this page or another, for the SOL purchase or the Rebalance. */
export function forgetWalletAsked(scope: string): void {
  for (const key of [solPurchaseKey(scope), rebalanceKey(scope)]) {
    if (key == null) continue;
    asked.delete(key);
    writeText(askedText(key), null);
  }
}
/** Is the wallet still holding such a request — from another review than this one, when one is given? */
export function walletBeingAsked(key: string | null, exceptBy?: object): boolean {
  if (!key) return false;
  const a = asked.get(key);
  return (a != null && a.untilMs > Date.now() && a.by !== exceptBy) || askedElsewhere(key) != null;
}
/**
 * The same, re-rendering. A request of another page is held until that page hears the answer. When its time is up and it is
 * still there, that page is gone: the wallet is read, and once a NEWER read than the one known then has come, it is over.
 */
export function useWalletBeingAsked(key: string | null, readAtMs: number | undefined, readWallet: () => void, mayRead: () => boolean): boolean {
  const is = useSyncExternalStore(subscribe, () => walletBeingAsked(key), () => false);
  const other = is && key ? askedElsewhere(key) : null;
  const live = useRef({ readAtMs, readWallet, mayRead });
  live.current = { readAtMs, readWallet, mayRead };
  const id = other?.id ?? null, untilMs = other?.untilMs ?? 0;
  useEffect(() => {
    if (!key || id == null) return;
    let known: number | null = null, askedReadAtMs = 0;
    const step = () => {
      const now = live.current.readAtMs;
      if (askedElsewhere(key)?.id !== id) { listeners.forEach((l) => l()); return; }
      if (known != null && now != null && now > known) { writeText(askedText(key), null); return; }
      if (now != null && Date.now() - askedReadAtMs >= READ_AGAIN_MS && live.current.mayRead()) { known ??= now; askedReadAtMs = Date.now(); live.current.readWallet(); }
      timer = setTimeout(step, 1_000);
    };
    let timer = setTimeout(step, Math.max(0, untilMs - Date.now()));
    return () => clearTimeout(timer);
  }, [key, id, untilMs]);
  return is;
}
/** The server makes at most one new read in this time. */
const READ_AGAIN_MS = 31_000;
