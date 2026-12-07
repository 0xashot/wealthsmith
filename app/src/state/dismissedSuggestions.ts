/**
 * dismissedSuggestions — lets a user acknowledge an INFORMATIONAL suggestion
 * ("I've reviewed this, I'm fine with it") without silencing it forever.
 *
 * THE KEY IDEA. A dismissal is stored against a SIGNATURE OF THE CONDITION that
 * produced the card, never against the card's id. The signature encodes the
 * facts the observation is actually about — which positions are flagged, how
 * concentrated they are, what they yield, and why they were flagged. So when the
 * situation materially changes, the engine produces a DIFFERENT signature, the
 * stored dismissal no longer matches, and the card comes back on its own. There
 * is no separate change-detection pass to keep in sync — re-raising falls out of
 * how the key is built.
 *
 * That is deliberate: "dismiss" must mean "I accept THIS situation", not "never
 * mention this category again". Acknowledging 85% concentration at 4.2% should
 * not stay quiet if it becomes 95%, or if the yield halves.
 *
 * Bucketing (below) is what stops the card from re-appearing on every trivial
 * tick — only a move across a bucket edge is treated as material. A position
 * sitting exactly on an edge can re-raise on a small move; that is the accepted
 * trade-off for a rule a user can actually predict.
 *
 * NOT CONSENT. This is UI state — a record that the user hid a card. It is never
 * read back as the user having accepted a risk, and it gates no suggestion,
 * eligibility rule, or amount.
 *
 * FOR HOW LONG (Ashot, 2026-12-07): Dismiss offers 1 day, 1 week, 1 month or Forever. A timed dismissal ends by
 * itself — the card comes back when the time is up (or earlier, if the situation changes, as always). "Forever" is
 * the old Dismiss: hidden until the situation changes. Saved in this browser (localStorage), so a timed one survives a
 * reload.
 *
 * WHOSE THEY ARE, AND ACROSS DEVICES (2026-12-08). A host app with accounts says whose dismissals are on screen
 * (setDismissalScope: the signed-in wallet) — each wallet has its own list, so one wallet's never hide another's
 * cards — and may register a server (setDismissalsRemote): the wallet's dismissals are then loaded from it and every
 * new one is sent to it, so a dismissal follows the wallet to every device. Nothing can be "un-dismissed", so the two
 * lists are simply joined; what this browser has that the server lacks is sent. Without either (this prototype)
 * there is one list per browser, as before.
 */
import { useSyncExternalStore } from "react";

export const DISMISSAL_SIGNATURE_VERSION = "v1";

/**
 * Concentration bucket width, in percentage points. A flagged position must move
 * at least one bucket for the observation to count as materially changed.
 */
export const CONCENTRATION_BUCKET_PCT = 10;
/** APY bucket width, in percentage points. */
export const APY_BUCKET_PCT = 1;

/** One flagged position, reduced to the facts the observation is about. */
export interface DismissalConditionInput {
  positionId: string;
  /** Share of the portfolio, percent. Null when unresolved. */
  portfolioSharePct?: number | null;
  /** Sourced APY, percent. Null when there is none to show. */
  apyPct?: number | null;
  /** Why this position was flagged (order-insensitive). */
  reasons?: readonly string[];
}

const bucket = (value: number | null | undefined, width: number): string =>
  typeof value === "number" && Number.isFinite(value)
    ? String(Math.floor(value / width) * width)
    : "x"; // unresolved is its OWN bucket — becoming resolved is a material change

/**
 * Stable signature for the condition behind an informational card. Deterministic
 * and order-insensitive, so the same situation always produces the same key.
 */
export function buildDismissalSignature(
  kind: string,
  positions: readonly DismissalConditionInput[]
): string {
  const parts = positions
    .map((p) => {
      const reasons = [...(p.reasons ?? [])].sort().join("+");
      return `${p.positionId}@c${bucket(p.portfolioSharePct, CONCENTRATION_BUCKET_PCT)}` +
        `@a${bucket(p.apyPct, APY_BUCKET_PCT)}@r${reasons}`;
    })
    .sort();
  return `${kind}:${DISMISSAL_SIGNATURE_VERSION}:${parts.join("|")}`;
}

/* ------------------------------------------------------------------ *
 * Store. The rail is rendered on both the Dashboard and the Portfolio, so dismissals live in a module-level store
 * rather than one page's state: each signature with when its dismissal ends (null = forever, until the situation
 * changes). The snapshot is the set of signatures dismissed RIGHT NOW, recomputed when one ends.
 * ------------------------------------------------------------------ */
const STORAGE_KEY = "wealthsmith.dismissedSuggestions.v1";
const DAY_MS = 86_400_000;
/** The longest a timer may wait (setTimeout's limit); a later end is re-checked then. */
const MAX_TIMEOUT_MS = 2_147_483_647;

/** The choices under Dismiss. */
export type DismissDuration = "day" | "week" | "month" | "forever";
export const DISMISS_DURATION_OPTIONS: ReadonlyArray<{ duration: DismissDuration; label: string }> = [
  { duration: "day", label: "1 day" },
  { duration: "week", label: "1 week" },
  { duration: "month", label: "1 month" },
  { duration: "forever", label: "Forever" },
];

/** When a dismissal chosen at `nowMs` ends — null for Forever. A month is a calendar month. */
export function dismissUntilMs(duration: DismissDuration, nowMs: number): number | null {
  if (duration === "day") return nowMs + DAY_MS;
  if (duration === "week") return nowMs + 7 * DAY_MS;
  if (duration === "month") { const d = new Date(nowMs); d.setMonth(d.getMonth() + 1); return d.getTime(); }
  return null;
}

/** Whose dismissals these are: a wallet's address, or "" — this browser's own list (the prototype; no account). */
let scope = "";
let until: ReadonlyMap<string, number | null> = new Map();
let dismissed: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** The part of the Web Storage API this store uses — so a test can stand in for the browser's. */
export interface DismissalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
let injectedStorage: DismissalStorage | null | undefined;
const storage = (): DismissalStorage | null => {
  if (injectedStorage !== undefined) return injectedStorage;
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
};
const keyOf = (whose: string): string => (whose ? `${STORAGE_KEY}:${whose}` : STORAGE_KEY);

function readStored(whose: string): Map<string, number | null> {
  const m = new Map<string, number | null>();
  try {
    const raw = storage()?.getItem(keyOf(whose));
    if (!raw) return m;
    for (const [sig, end] of Object.entries(JSON.parse(raw) as Record<string, unknown>)) {
      if (sig && (end === null || (typeof end === "number" && Number.isFinite(end)))) m.set(sig, end as number | null);
    }
  } catch { /* unreadable → nothing dismissed */ }
  return m;
}

/** Recompute who is dismissed now, drop what has ended, save, and wake up when the next one ends. */
function refresh(nowMs: number = Date.now()): void {
  const kept = new Map<string, number | null>();
  for (const [sig, end] of until) if (end == null || end > nowMs) kept.set(sig, end);
  until = kept;
  const next = new Set(kept.keys());
  const changed = next.size !== dismissed.size || [...next].some((s) => !dismissed.has(s));
  if (changed) dismissed = next;
  try { storage()?.setItem(keyOf(scope), JSON.stringify(Object.fromEntries(kept))); } catch { /* full / blocked → in memory only */ }
  if (timer != null) { clearTimeout(timer); timer = null; }
  const ends = [...kept.values()].filter((e): e is number => e != null);
  if (ends.length > 0 && typeof setTimeout === "function") {
    timer = setTimeout(() => refresh(), Math.min(MAX_TIMEOUT_MS, Math.max(0, Math.min(...ends) - Date.now()) + 50));
  }
  if (changed) listeners.forEach((l) => l());
}

// What this browser saved — read once.
until = readStored(scope);
if (until.size > 0) refresh();

/* ------------------------------------------------------------------ *
 * The server's copy (a host with a backend)
 * ------------------------------------------------------------------ */

export interface DismissalEntry { signature: string; untilMs: number | null }

/**
 * A host's load and save for the signed-in wallet's dismissals.
 *   load → the dismissals the server holds; `null` when this scope is not kept on a server (not the signed-in wallet,
 *          or the server has no such API yet) — this browser's list is then all there is. Rejects when the server
 *          could not be reached: tried again later.
 *   save → "saved"; `null` as above; "refused" when the server will not take it (not sent again). Rejects when it
 *          could not be reached: sent again later.
 */
export interface DismissalsRemote {
  load(scope: string): Promise<DismissalEntry[] | null>;
  save(scope: string, entry: DismissalEntry): Promise<"saved" | "refused" | null>;
}

let remote: DismissalsRemote | null = null;
/** idle: not asked · loading · ready: in step with the server · local: browser only · failed: will ask again. */
let remoteMode: "idle" | "loading" | "ready" | "local" | "failed" = "idle";
/** Bumped when the scope or the remote changes: an answer to an older question is dropped. */
let remoteEpoch = 0;
/** Dismissed here and not yet known to be on the server — they win over what the server answers with. */
let unsent = new Map<string, number | null>();
const RETRY_MS = 15_000;

function sendRemote(entry: DismissalEntry): void {
  if (!remote || !scope || remoteMode !== "ready") return;
  const epoch = remoteEpoch;
  remote.save(scope, entry).then((answer) => {
    if (epoch !== remoteEpoch) return;
    if (unsent.get(entry.signature) === entry.untilMs) unsent.delete(entry.signature);
    if (answer == null) remoteMode = "local";
  }).catch(() => {
    // Sent again later — unless the choice has changed meanwhile (that one is on its way itself).
    setTimeout(() => { if (epoch === remoteEpoch && unsent.get(entry.signature) === entry.untilMs) sendRemote(entry); }, RETRY_MS);
  });
}

function loadRemote(): void {
  if (!remote || !scope || remoteMode === "loading" || remoteMode === "ready" || remoteMode === "local") return;
  const epoch = remoteEpoch;
  remoteMode = "loading";
  remote.load(scope).then((entries) => {
    if (epoch !== remoteEpoch) return;
    if (entries == null) { remoteMode = "local"; return; }
    // Joined: the server's, plus what only this browser has — which is sent. A choice made here just now wins.
    const merged = new Map<string, number | null>(entries.filter((e) => !!e.signature).map((e) => [e.signature, e.untilMs]));
    const now = Date.now();
    const push: DismissalEntry[] = [];
    for (const [signature, untilMs] of until) {
      if (untilMs != null && !(untilMs > now)) continue;
      if (unsent.has(signature) || !merged.has(signature)) {
        merged.set(signature, untilMs);
        unsent.set(signature, untilMs);
        push.push({ signature, untilMs });
      }
    }
    until = merged;
    remoteMode = "ready";
    refresh();
    push.forEach(sendRemote);
  }).catch(() => {
    if (epoch !== remoteEpoch) return;
    remoteMode = "failed";
    setTimeout(() => { if (epoch === remoteEpoch && remoteMode === "failed") loadRemote(); }, RETRY_MS);
  });
}

function restartRemote(): void {
  remoteEpoch += 1;
  remoteMode = "idle";
  unsent = new Map();
  loadRemote();
}

/**
 * Whose dismissals are on screen — the host calls it when the signed-in wallet changes (null: nobody; this browser's
 * own list). The other wallet's list is put away, this one's is read, and its server copy is asked for.
 */
export function setDismissalScope(next: string | null): void {
  const whose = next ?? "";
  if (whose === scope) { if (remoteMode === "idle" || remoteMode === "local") { remoteMode = "idle"; loadRemote(); } return; }
  scope = whose;
  until = readStored(scope);
  refresh();
  restartRemote();
}

/** Register (or remove) the host's server access. */
export function setDismissalsRemote(next: DismissalsRemote | null): void {
  remote = next;
  restartRemote();
}

/** Stable snapshot reference — replaced only when the set actually changes. */
function getSnapshot(): ReadonlySet<string> {
  return dismissed;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/**
 * Acknowledge the condition behind a card — for a while (`untilMs`), or, by default, until the situation changes.
 * No-op for a blank signature.
 */
export function dismissSignature(signature: string, untilMs: number | null = null, nowMs: number = Date.now()): void {
  if (!signature) return;
  if (untilMs != null && !(untilMs > nowMs)) return;
  const m = new Map(until);
  m.set(signature, untilMs);
  until = m;
  refresh(nowMs);
  if (remote && scope) {
    unsent.set(signature, untilMs);
    sendRemote({ signature, untilMs });
  }
}

/**
 * Test/teardown helper — clears every dismissal of the current scope (and forgets what was waiting to be sent).
 * Pass a storage to stand in for the browser's (null: none).
 */
export function resetDismissedSuggestions(testStorage?: DismissalStorage | null): void {
  if (testStorage !== undefined) injectedStorage = testStorage;
  until = new Map();
  unsent = new Map();
  refresh();
}

/** Tests only: what the store holds as if it were `nowMs` — ended dismissals are dropped. */
export function dismissedAt(nowMs: number): ReadonlySet<string> {
  refresh(nowMs);
  return dismissed;
}

/** True when this exact condition has been acknowledged. */
export function isSignatureDismissed(
  signature: string | undefined | null,
  set: ReadonlySet<string>
): boolean {
  return !!signature && set.has(signature);
}

export interface DismissedSuggestionsState {
  dismissed: ReadonlySet<string>;
  dismiss: (signature: string, untilMs?: number | null) => void;
}

/** Read the dismissal set, and the acknowledge action. */
export function useDismissedSuggestions(): DismissedSuggestionsState {
  const set = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { dismissed: set, dismiss: (signature, untilMs = null) => dismissSignature(signature, untilMs) };
}
