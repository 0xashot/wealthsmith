/**
 * contributionPeriodStore — where the app keeps THIS period's DCA record (contributionSchedule.ts): each asset's
 * execution record and the period's consolidated status. One per wallet, and one for Demo Mode.
 *
 * PROGRESS PERSISTS ACROSS SESSIONS (Ashot, 2026-12-07). A connected wallet's record is written to this browser's
 * storage, keyed by the wallet's address, every time it changes, and read back the first time that wallet is seen —
 * so after a reload, or the next day, a completed action is still completed and is never offered again. Another tab
 * of the app is followed too (the browser's storage event). Demo Mode is the exception, on purpose: it is a sample,
 * per tab, and keeps its record in memory only.
 *
 * AN ACTION THE USER COMPLETED IS NEVER LOST: saving goes through mergeContributionPeriodRecords, so a stale copy of
 * the same period (another tab, an older read) cannot bring a completed action back as something to do.
 *
 * A HOST APP WITH A BACKEND registers a remote (setContributionPeriodRemote): the signed-in wallet's record is then
 * also loaded from and saved to the server, so progress follows the wallet to every device. The server's record is the
 * truth (reconcileWithRemote); until it has been loaded the wallet's DCA is WITHHELD (useContributionPeriodReady), so
 * a device that has not heard of a purchase yet can never offer it again. This browser's copy stays as the fast first
 * read and as the fallback when the server has no such API. Without a remote (this prototype) nothing changes.
 *
 * It stores and returns records; every decision about them is contributionSchedule's.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { OccasionalRequest } from "./occasionalContribution";
import { SOL_SWAP_CONFIRM_WINDOW_MS, cancelManualBuy, confirmManualBuy, endFailedSolPurchase, keepSolPurchases, markSolBoughtInApp, markSolSwapFailed, markSolSwapSent, mergeContributionPeriodRecords, parseContributionPeriodRecord, reconcileWithRemote, sameContributionPeriodRecord, solSwapAwaitingConfirmation, type ContributionPeriodRecord } from "./contributionSchedule";

/** The scope Demo Mode keeps its record under — never a wallet address, and never written to storage. */
export const DEMO_CONTRIBUTION_SCOPE = "demo";

/** Storage key of one wallet's record. Versioned with the record's format. */
const STORAGE_PREFIX = "wealthsmith.dcaPeriod.v1:";

/** The part of the Web Storage API this store uses — so a test can stand in for the browser's. */
export interface ContributionPeriodStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

let injectedStorage: ContributionPeriodStorage | null | undefined;
/** The browser's storage, when there is one and it may be used (private modes can refuse). */
function storage(): ContributionPeriodStorage | null {
  if (injectedStorage !== undefined) return injectedStorage;
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

let records: Record<string, ContributionPeriodRecord> = {};
/** Scopes whose stored record has been read this session (read once; kept in step by saves and the storage event). */
const loaded = new Set<string>();
const listeners = new Set<() => void>();
const emit = (): void => listeners.forEach((l) => l());

const persists = (scope: string): boolean => scope !== DEMO_CONTRIBUTION_SCOPE;

function readStored(scope: string): ContributionPeriodRecord | null {
  try {
    const raw = storage()?.getItem(STORAGE_PREFIX + scope);
    return raw ? parseContributionPeriodRecord(JSON.parse(raw)) : null;
  } catch {
    // Unreadable or malformed: treated as no record — the period is simply opened again.
    return null;
  }
}

function writeStored(scope: string, record: ContributionPeriodRecord): void {
  try {
    storage()?.setItem(STORAGE_PREFIX + scope, JSON.stringify(record));
  } catch {
    // Storage full or refused: the record still holds for this session.
  }
}

/* ------------------------------------------------------------------ *
 * The server's copy (a host with a backend)
 * ------------------------------------------------------------------ */

/** What a server answers with: the record it holds (or none) and its clock at the last write. */
export interface ContributionPeriodRemoteAnswer { record: ContributionPeriodRecord | null; savedAtMs: number | null }

/**
 * A host's load and save for the signed-in wallet's record.
 *   load  → the server's answer; `null` when this scope is not kept on a server (it is not the signed-in wallet, or
 *           the server has no such API yet) — the browser's copy is then all there is. Rejects when the server could
 *           not be reached: the DCA stays withheld and the load is tried again.
 *   save  → what the server now holds (it merges: a completed action is never lost there either); `null` as above;
 *           "refused" when the server will not take this record (retrying would change nothing). Rejects when it
 *           could not be reached: sent again later. `reopen` is the Undo of a BTC / ETH buy recorded by hand.
 */
export interface ContributionPeriodRemote {
  load(scope: string): Promise<ContributionPeriodRemoteAnswer | null>;
  save(scope: string, record: ContributionPeriodRecord, opts: { reopen?: "btc" | "eth" }): Promise<ContributionPeriodRemoteAnswer | "refused" | null>;
}

/** loading: asked, not answered · ready: in step with the server · local: browser only · failed: will ask again. */
type RemoteState = "loading" | "ready" | "local" | "failed";

let remote: ContributionPeriodRemote | null = null;
let remoteState: Record<string, RemoteState> = {};
/** Bumped whenever the remote is replaced or reset: an answer to an older question is dropped. */
let remoteEpoch = 0;
const sending = new Set<string>();
const sendAgain = new Map<string, { reopen?: "btc" | "eth" }>();
const RETRY_LOAD_MS = 15_000;
const RETRY_SAVE_MS = 10_000;

function adopt(scope: string, record: ContributionPeriodRecord | null): void {
  if (record == null || sameContributionPeriodRecord(records[scope], record)) return;
  records = { ...records, [scope]: record };
  writeStored(scope, record);
}

function loadRemote(scope: string): void {
  if (!remote || !persists(scope) || remoteState[scope] === "loading" || remoteState[scope] === "ready" || remoteState[scope] === "local") return;
  const epoch = remoteEpoch;
  remoteState = { ...remoteState, [scope]: "loading" };
  remote.load(scope).then((answer) => {
    if (epoch !== remoteEpoch) return;
    if (answer == null) {
      remoteState = { ...remoteState, [scope]: "local" };
    } else {
      const met = reconcileWithRemote(records[scope] ?? null, answer.record, answer.savedAtMs);
      adopt(scope, met.record);
      remoteState = { ...remoteState, [scope]: "ready" };
      if (met.push) sendRemote(scope);
    }
    emit();
  }).catch(() => {
    if (epoch !== remoteEpoch) return;
    remoteState = { ...remoteState, [scope]: "failed" };
    emit();
    setTimeout(() => { if (epoch === remoteEpoch && remoteState[scope] === "failed") { loadRemote(scope); emit(); } }, RETRY_LOAD_MS);
  });
}

/** Send this scope's record to the server — one request at a time; a change made meanwhile is sent right after. */
function sendRemote(scope: string, reopen?: "btc" | "eth"): void {
  if (!remote || !persists(scope) || remoteState[scope] !== "ready") return;
  if (sending.has(scope)) {
    sendAgain.set(scope, { ...(reopen ?? sendAgain.get(scope)?.reopen ? { reopen: reopen ?? sendAgain.get(scope)?.reopen } : {}) });
    return;
  }
  const sent = records[scope];
  if (!sent) return;
  const epoch = remoteEpoch;
  sending.add(scope);
  remote.save(scope, sent, reopen ? { reopen } : {}).then((answer) => {
    sending.delete(scope);
    if (epoch !== remoteEpoch) return;
    const again = sendAgain.get(scope);
    sendAgain.delete(scope);
    if (answer == null) { remoteState = { ...remoteState, [scope]: "local" }; emit(); return; }
    // The record moved on while this was on its way: the newer one goes now, and its answer is the one adopted.
    if (again || !sameContributionPeriodRecord(records[scope], sent)) { sendRemote(scope, again?.reopen); return; }
    if (answer === "refused" || answer.record == null) return;
    // What the server now holds may be more than was sent (an action completed on another device).
    // Nor less: what this device knows of its own SOL purchases (one that failed, one that may still land) stands.
    const mine = records[scope];
    let held = answer.record;
    if (mine && mine.periodId === held.periodId) {
      const met = endFailedSolPurchase(mine, held);
      held = keepSolPurchases(met.stored, met.incoming, (a) => Date.now() - a.sentAtMs < SOL_SWAP_CONFIRM_WINDOW_MS);
    }
    if (!sameContributionPeriodRecord(mine, held)) { adopt(scope, held); emit(); }
  }).catch(() => {
    sending.delete(scope);
    if (epoch !== remoteEpoch) return;
    const again = sendAgain.get(scope);
    sendAgain.delete(scope);
    setTimeout(() => { if (epoch === remoteEpoch) sendRemote(scope, reopen ?? again?.reopen); }, RETRY_SAVE_MS);
  });
}

/**
 * Register (or remove) the host's server access. Every wallet seen from here on is loaded from it; ones already seen
 * are asked again the next time they are read.
 */
export function setContributionPeriodRemote(next: ContributionPeriodRemote | null): void {
  remote = next;
  resetContributionPeriodRemote();
}

/** Ask the server again for every wallet — the host calls it when the signed-in wallet changes. */
export function resetContributionPeriodRemote(): void {
  remoteEpoch += 1;
  remoteState = {};
  sending.clear();
  sendAgain.clear();
  emit();
}

/**
 * The record under this scope can be acted on: there is no server to hear from, or it has answered (or has no such
 * API). While false, the host withholds the wallet's DCA — what another device completed is not known yet.
 */
export function contributionPeriodReady(scope: string | null | undefined): boolean {
  if (!scope || !remote || !persists(scope)) return true;
  return remoteState[scope] === "ready" || remoteState[scope] === "local";
}

/** contributionPeriodReady, re-rendering when it changes. */
export function useContributionPeriodReady(scope: string | null | undefined): boolean {
  if (scope) ensureLoaded(scope);
  useSyncExternalStore(subscribe, () => remoteState, () => remoteState);
  return contributionPeriodReady(scope);
}

/** Bring a wallet's stored record into memory the first time the wallet is seen, and ask the server for its own. */
function ensureLoaded(scope: string): void {
  if (!persists(scope)) return;
  if (!loaded.has(scope)) {
    loaded.add(scope);
    const stored = readStored(scope);
    if (stored) records = { ...records, [scope]: stored };
  }
  if (remote && remoteState[scope] == null) loadRemote(scope);
}

// Another tab changed a wallet's record: follow it, so an action completed there is not offered here.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (!event.key || !event.key.startsWith(STORAGE_PREFIX)) return;
    const scope = event.key.slice(STORAGE_PREFIX.length);
    if (!loaded.has(scope)) return;
    const stored = readStored(scope);
    if (!stored || JSON.stringify(records[scope] ?? null) === JSON.stringify(stored)) return;
    records = { ...records, [scope]: mergeContributionPeriodRecords(records[scope], stored) };
    emit();
  });
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** The record for a scope (a wallet address, or Demo) — null when there is none. */
export function getContributionPeriodRecord(scope: string | null | undefined): ContributionPeriodRecord | null {
  if (!scope) return null;
  ensureLoaded(scope);
  return records[scope] ?? null;
}

/**
 * Keep the record the rail answered with — in memory, and for a wallet in storage. Saving the same record again
 * changes nothing; a record of the same period never loses an action the user completed.
 */
export function saveContributionPeriodRecord(scope: string | null | undefined, record: ContributionPeriodRecord): void {
  if (!scope) return;
  ensureLoaded(scope);
  // The rail has acted on what the user asked for (an occasional record opened at or after the request): it is done.
  const asked = occasionalRequests[scope];
  if (asked && record.frequency === "occasional" && record.openedAtMs >= asked.atMs) {
    const { [scope]: _done, ...rest } = occasionalRequests;
    occasionalRequests = rest;
  }
  const next = mergeContributionPeriodRecords(records[scope], record);
  if (JSON.stringify(records[scope] ?? null) === JSON.stringify(next)) return;
  records = { ...records, [scope]: next };
  if (persists(scope)) writeStored(scope, next);
  sendRemote(scope);
  emit();
}

/**
 * The in-app SOL purchase landed: SOL is done for this period — once. `walletUsdcRawBefore` is the wallet's USDC on
 * the read the swap was made from, so the spend is not counted as available until a newer read shows it;
 * `executedUsd` is what the swap spent, recorded now and never recalculated.
 */
export function recordSolBoughtInApp(scope: string | null | undefined, walletUsdcRawBefore: string, executedUsd?: number, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markSolBoughtInApp(record, { walletUsdcRawBefore, nowMs, ...(executedUsd != null ? { executedUsd } : {}) }));
}

/** SOL is already bought in this period, or on its way: asked just before the wallet is, because a review can be older than that. */
export function solAlreadyBought(scope: string | null | undefined): boolean {
  const record = getContributionPeriodRecord(scope);
  return record != null && (solSwapAwaitingConfirmation(record) || record.legs.some((l) => l.targetId === "sol" && l.completedAtMs != null));
}

/**
 * The in-app SOL purchase LEFT THE WALLET and is not confirmed yet. Kept at once — so a reload in the middle of a swap
 * still knows about it — and from here SOL cannot be bought again until the wallet's balance settles it.
 */
export function recordSolSwapSent(scope: string | null | undefined, walletUsdcRawBefore: string, usd?: number, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markSolSwapSent(record, { walletUsdcRawBefore, nowMs, ...(usd != null ? { usd } : {}) }));
}

/** The same, for a purchase known by its signature: it stands beside any other. Answers its name in the record (sentAtMs); null when SOL is done or there is no record. */
export function recordOwnSolSwapSent(scope: string, walletUsdcRawBefore: string, usd: number | undefined, nowMs: number): number | null {
  const names = () => { const r = getContributionPeriodRecord(scope); return r?.solSwapAttempt == null ? [] : [r.solSwapAttempt, ...(r.otherSolSwapAttempts ?? [])].map((a) => a.sentAtMs); };
  const record = getContributionPeriodRecord(scope), before = names();
  if (!record) return null;
  saveContributionPeriodRecord(scope, markSolSwapSent(record, { walletUsdcRawBefore, nowMs, beside: true, ...(usd != null ? { usd } : {}) }));
  return names().find((n) => !before.includes(n)) ?? null;
}

/** The chain said that the sent SOL purchase moved nothing: SOL can be bought again at once. See markSolSwapFailed. */
export function recordSolSwapFailed(scope: string | null | undefined, sentAtMs: number): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markSolSwapFailed(record, sentAtMs));
}

/** "Confirm BTC Buy": this part is done, at its planned value; `addAmount` is what Cancel takes away again. */
export function recordManualBuyConfirmed(scope: string | null | undefined, targetId: "btc" | "eth", args: { addAmount: string; newTotal: string; valueUsd: number }, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, confirmManualBuy(record, targetId, { ...args, nowMs }));
}

/**
 * CANCEL a confirmed buy. Written exactly (no merge): the merge keeps a completed action from being lost to a stale
 * copy, and here taking it back IS the user's action.
 */
export function recordManualBuyCancelled(scope: string | null | undefined, targetId: "btc" | "eth", restoredTotal: string | null): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  const next = cancelManualBuy(record, targetId, restoredTotal);
  if (next === record) return;
  records = { ...records, [scope]: next };
  if (persists(scope)) writeStored(scope, next);
  // The server keeps a completed action against every stale copy; "reopen" tells it this one is the user's Undo.
  sendRemote(scope, targetId);
  emit();
}

/* ------------------------------------------------------------------ *
 * Occasional contributions: what the user asked for
 * ------------------------------------------------------------------ */

/**
 * An occasional contributor's own step — starting a contribution, or the end of the open one — kept here until
 * the rail's next derivation acts on it (it is the rail that knows the split and the wallet's balances). In memory
 * only: it lives for moments. One that the rail cannot act on (the plan cannot be measured right now) is dropped
 * after OCCASIONAL_REQUEST_TTL_MS, so it can never open a contribution later, by surprise.
 */
let occasionalRequests: Record<string, OccasionalRequest> = {};
export const OCCASIONAL_REQUEST_TTL_MS = 60_000;

function setOccasionalRequest(scope: string, request: OccasionalRequest): void {
  occasionalRequests = { ...occasionalRequests, [scope]: request };
  emit();
  setTimeout(() => {
    if (occasionalRequests[scope] !== request) return;
    const { [scope]: _expired, ...rest } = occasionalRequests;
    occasionalRequests = rest;
    emit();
  }, OCCASIONAL_REQUEST_TTL_MS);
}

/** "Start New Investment": the rail opens a contribution of the goal's amount on its next derivation. */
export function requestOccasionalContribution(scope: string | null | undefined, nowMs: number = Date.now()): void {
  if (!scope) return;
  setOccasionalRequest(scope, { kind: "open", atMs: nowMs });
}

/** "Discard Plan / Skip Remaining": the rail ends the open occasional contribution on its next derivation. */
export function requestOccasionalCancel(scope: string | null | undefined, nowMs: number = Date.now()): void {
  if (!scope) return;
  setOccasionalRequest(scope, { kind: "cancel", atMs: nowMs });
}

/** The request waiting for the rail under this scope — null when there is none. Re-renders when it changes. */
export function useOccasionalRequest(scope: string | null | undefined): OccasionalRequest | null {
  const all = useSyncExternalStore(subscribe, () => occasionalRequests, () => occasionalRequests);
  return scope ? all[scope] ?? null : null;
}

/**
 * REVIEW SURFACES ONLY (the DCA walkthrough): put EXACTLY this record under a scope — or none — in memory and in
 * storage, with no merge. The app never calls it: for a wallet, a completed action is never dropped (save, above).
 */
export function replaceContributionPeriodRecord(scope: string, record: ContributionPeriodRecord | null): void {
  loaded.add(scope);
  const next = { ...records };
  if (record) next[scope] = record; else delete next[scope];
  records = next;
  if (persists(scope)) {
    try {
      if (record) storage()?.setItem(STORAGE_PREFIX + scope, JSON.stringify(record));
      else storage()?.removeItem?.(STORAGE_PREFIX + scope);
    } catch {
      // Storage refused: memory still holds it for this visit.
    }
  }
  emit();
}

/**
 * Test / teardown helper — forgets what is in MEMORY, as closing the app does. What a wallet has in storage stays,
 * and is read back the next time that wallet is seen. Pass a storage to stand in for the browser's (null: none).
 */
export function resetContributionPeriodRecords(testStorage?: ContributionPeriodStorage | null): void {
  records = {};
  occasionalRequests = {};
  loaded.clear();
  remoteEpoch += 1;
  remoteState = {};
  sending.clear();
  sendAgain.clear();
  if (testStorage !== undefined) injectedStorage = testStorage;
  emit();
}

/** The record for a scope, re-rendering when it changes. */
export function useContributionPeriodRecord(scope: string | null | undefined): ContributionPeriodRecord | null {
  if (scope) ensureLoaded(scope);
  const all = useSyncExternalStore(subscribe, () => records, () => records);
  return scope ? all[scope] ?? null : null;
}

/** setTimeout cannot wait longer than about 24.8 days; a monthly or quarterly date is reached in steps. */
const MAX_TIMEOUT_MS = 2_000_000_000;

/**
 * WHEN THE NEXT CONTRIBUTION BECOMES DUE the rail has to be derived again by itself — nobody refreshes a page at
 * midnight on the 1st. This re-renders its caller at `dueAtMs` (just after it), so the completed card gives way to
 * the new period's DCA at that moment. Returns a number that changes when it fires, for callers that memoize.
 */
export function useContributionDueTick(dueAtMs: number | null | undefined): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (dueAtMs == null || !Number.isFinite(dueAtMs)) return;
    const left = dueAtMs - Date.now();
    if (left <= 0) return;
    const timer = setTimeout(() => setTick((t) => t + 1), Math.min(left + 500, MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [dueAtMs, tick]);
  return tick;
}

/** After a purchase left the wallet: about when it is usually there, once more, and when one that never landed can be told. */
const FOLLOW_UP_MS = [15_000, 45_000, SOL_SWAP_CONFIRM_WINDOW_MS + 5_000];
/** How long from now each of those wallet reads is due; none once it is settled, or when there is no purchase. */
export function solFollowUpDelays(record: ContributionPeriodRecord | null, nowMs: number): number[] {
  const attempt = record && solSwapAwaitingConfirmation(record) ? record.solSwapAttempt : null;
  return attempt ? FOLLOW_UP_MS.map((ms) => attempt.sentAtMs + ms - nowMs).filter((ms) => ms > 0) : [];
}

/**
 * A SOL PURCHASE NOBODY FOLLOWS (its review was closed before the user signed) is settled only by the wallet's next read. The
 * wallet is read again a few times by itself, then no more. Never under a dialog that would lose what is typed in it (`mayRead`
 * says no): that read waits until the dialog is closed.
 */
export function useSolSwapFollowUp(scope: string | null | undefined, readWallet: () => void, mayRead: () => boolean): void {
  const record = useContributionPeriodRecord(scope);
  const sentAtMs = record && solSwapAwaitingConfirmation(record) ? record.solSwapAttempt?.sentAtMs ?? null : null;
  useEffect(() => {
    if (sentAtMs == null) return;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    const read = () => {
      if (waiting) clearTimeout(waiting);
      waiting = null;
      if (mayRead()) readWallet();
      else waiting = setTimeout(read, 2_000);
    };
    const timers = solFollowUpDelays(getContributionPeriodRecord(scope), Date.now()).map((ms) => setTimeout(read, ms));
    return () => { timers.forEach(clearTimeout); if (waiting) clearTimeout(waiting); };
  }, [scope, sentAtMs, readWallet, mayRead]);
}
