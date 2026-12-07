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
 * A HOST APP WITH A BACKEND replaces the two storage functions below with its own load and save for the signed-in
 * wallet, which also carries progress across devices. They are the whole seam.
 *
 * It stores and returns records; every decision about them is contributionSchedule's.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { cancelManualBuy, confirmManualBuy, markSolBoughtInApp, markSolSwapSent, mergeContributionPeriodRecords, parseContributionPeriodRecord, type ContributionPeriodRecord } from "./contributionSchedule";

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

/** Bring a wallet's stored record into memory the first time the wallet is seen. Changes nothing after that. */
function ensureLoaded(scope: string): void {
  if (loaded.has(scope) || !persists(scope)) return;
  loaded.add(scope);
  const stored = readStored(scope);
  if (stored) records = { ...records, [scope]: stored };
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
  const next = mergeContributionPeriodRecords(records[scope], record);
  if (JSON.stringify(records[scope] ?? null) === JSON.stringify(next)) return;
  records = { ...records, [scope]: next };
  if (persists(scope)) writeStored(scope, next);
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

/**
 * The in-app SOL purchase LEFT THE WALLET and is not confirmed yet. Kept at once — so a reload in the middle of a swap
 * still knows about it — and from here SOL cannot be bought again until the wallet's balance settles it.
 */
export function recordSolSwapSent(scope: string | null | undefined, walletUsdcRawBefore: string, usd?: number, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markSolSwapSent(record, { walletUsdcRawBefore, nowMs, ...(usd != null ? { usd } : {}) }));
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
  emit();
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
  loaded.clear();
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
