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
import type { GoldNotOpenedWhy } from "../state/approvedCopy";
import { useEffect, useState, useSyncExternalStore } from "react";
import { occasionalActedOn, type OccasionalRequest } from "./occasionalContribution";
import { SOL_SWAP_CONFIRM_WINDOW_MS, cancelManualBuy, goldSwapAwaitingConfirmation, inAppPurchaseUnsettled, solSwapAwaitingConfirmation, withGoldPartPutBack, confirmManualBuy, endFailedSolPurchase, keepSolPurchases, markSolBoughtInApp, markSolSwapFailed, markSolSwapSent, mergeContributionPeriodRecords, parseContributionPeriodRecord, reconcileWithRemote, sameContributionPeriodRecord, skipGoldPart, unskipGoldPart, markGoldBoughtInApp, markGoldSwapFailed, markGoldTxEnded, type GoldTx, markGoldSwapSent, type ContributionPeriodRecord } from "./contributionSchedule";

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

/** What the user may take back: a BTC / ETH buy recorded by hand, or a skipped PAXG part. */
type ReopenTarget = "btc" | "eth" | "paxg";

/**
 * A host's load and save for the signed-in wallet's record.
 *   load  → the server's answer; `null` when this scope is not kept on a server (it is not the signed-in wallet, or
 *           the server has no such API yet) — the browser's copy is then all there is. Rejects when the server could
 *           not be reached: the DCA stays withheld and the load is tried again.
 *   save  → what the server now holds (it merges: a completed action is never lost there either); `null` as above;
 *           "refused" when the server will not take this record (retrying would change nothing). Rejects when it
 *           could not be reached: sent again later. `reopen` is the user's Undo: of a BTC / ETH buy recorded by hand, or of a skipped PAXG part.
 */
export interface ContributionPeriodRemote {
  load(scope: string): Promise<ContributionPeriodRemoteAnswer | null>;
  save(scope: string, record: ContributionPeriodRecord, opts: { reopen?: ReopenTarget }): Promise<ContributionPeriodRemoteAnswer | "refused" | null>;
}

/** loading: asked, not answered · ready: in step with the server · local: browser only · failed: will ask again. */
type RemoteState = "loading" | "ready" | "local" | "failed";

let remote: ContributionPeriodRemote | null = null;
let remoteState: Record<string, RemoteState> = {};
/** Bumped whenever the remote is replaced or reset: an answer to an older question is dropped. */
let remoteEpoch = 0;
const sending = new Set<string>();
const sendAgain = new Map<string, { reopen?: ReopenTarget }>();
/** What the server is known to hold, from its last answer. */
let serverHas: Record<string, ContributionPeriodRecord | null> = {};
/**
 * RWA TARGET ONLY (review 2026-12-24): contributions that were replaced by the next one before the server had heard how they
 * ended (offline, or a save still on its way). The server works out what the gold share has added up to from them, so
 * they are sent first, oldest first — and kept in storage, so a reload does not lose them. Never used without a goldPlan.
 */
let unsent: Record<string, ContributionPeriodRecord[]> = {};
const UNSENT_PREFIX = "wealthsmith.dcaPeriod.unsent.v1:";
const UNSENT_MAX = 6;
function setUnsent(scope: string, list: ContributionPeriodRecord[]): void {
  unsent = { ...unsent, [scope]: list };
  try {
    if (list.length > 0) storage()?.setItem(UNSENT_PREFIX + scope, JSON.stringify(list));
    else storage()?.removeItem?.(UNSENT_PREFIX + scope);
  } catch {
    // Storage full or refused: kept for this session.
  }
}
function readUnsent(scope: string): ContributionPeriodRecord[] {
  try {
    const raw: unknown = JSON.parse(storage()?.getItem(UNSENT_PREFIX + scope) ?? "[]");
    return Array.isArray(raw) ? raw.map(parseContributionPeriodRecord).filter((r): r is ContributionPeriodRecord => r != null) : [];
  } catch {
    return [];
  }
}
/** Raised by every change made here and every save that ended: a read of the server that overlapped one is out of date. */
let changes: Record<string, number> = {};
const changed = (scope: string): void => { changes = { ...changes, [scope]: (changes[scope] ?? 0) + 1 }; };
/** BTC / ETH buys and PAXG skips taken back here (Undo) that the server has not been told of yet: its copy must not bring them back. */
const undoing = new Map<string, Set<ReopenTarget>>();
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
      serverHas = { ...serverHas, [scope]: answer.record };
      const met = reconcileWithRemote(records[scope] ?? null, answer.record, answer.savedAtMs);
      adopt(scope, met.record);
      remoteState = { ...remoteState, [scope]: "ready" };
      if (met.push || (unsent[scope]?.length ?? 0) > 0) sendRemote(scope);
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
function sendRemote(scope: string, reopen?: ReopenTarget): void {
  if (!remote || !persists(scope) || remoteState[scope] !== "ready") return;
  if (sending.has(scope)) {
    sendAgain.set(scope, { ...(reopen ?? sendAgain.get(scope)?.reopen ? { reopen: reopen ?? sendAgain.get(scope)?.reopen } : {}) });
    return;
  }
  const earlier = unsent[scope]?.[0];
  const sent = earlier ?? records[scope];
  if (!sent) return;
  const epoch = remoteEpoch;
  sending.add(scope);
  remote.save(scope, sent, reopen && !earlier ? { reopen } : {}).then((answer) => {
    sending.delete(scope);
    if (epoch !== remoteEpoch) return;
    changed(scope);
    if (reopen && !earlier) undoing.get(scope)?.delete(reopen);
    if (answer != null && answer !== "refused") serverHas = { ...serverHas, [scope]: answer.record };
    if (earlier && answer != null) {
      // Taken, or refused because the server has moved on: either way it is not sent again. Now the current record.
      setUnsent(scope, (unsent[scope] ?? []).filter((r) => r !== earlier));
      const next = sendAgain.get(scope)?.reopen ?? reopen;
      sendAgain.delete(scope);
      sendRemote(scope, next);
      return;
    }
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
  serverHas = {};
  sending.clear();
  sendAgain.clear();
  undoing.clear();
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
    const waiting = readUnsent(scope);
    if (waiting.length > 0) unsent = { ...unsent, [scope]: waiting };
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
  const was = records[scope];
  const next = mergeContributionPeriodRecords(was, record);
  if (JSON.stringify(was ?? null) === JSON.stringify(next)) return;
  if (remote && persists(scope) && remoteState[scope] !== "local" && was?.goldPlan && was.periodId !== next.periodId && !sameContributionPeriodRecord(was, serverHas[scope])) {
    setUnsent(scope, [...(unsent[scope] ?? []), was].slice(-UNSENT_MAX));
  }
  records = { ...records, [scope]: next };
  changed(scope);
  if (persists(scope)) writeStored(scope, next);
  sendRemote(scope);
  emit();
}

/**
 * When this page received the goal it works with. Every sign-in, session check and saved goal brings a NEW goal object from the
 * server, so its first sight is the moment its "Include RWA" answer was known to be right, changed or not. The host calls this
 * when the goal ARRIVES (WealthSmithApp), not only when a rail first uses it: the Goal page has no rail.
 */
let goalsSeen = new WeakMap<object, number>();
export function goalKnownAt(goal: object, nowMs: number = Date.now()): number {
  const seen = goalsSeen.get(goal);
  if (seen != null) return seen;
  goalsSeen.set(goal, nowMs);
  return nowMs;
}

/**
 * THE RAIL'S OWN SAVE. Until the user acts, each page splits the period from what IT sees. Two open tabs that see different
 * things (one without a PAXG price, one with an older goal) would put each other's split back without end, each time on the
 * server too. So with a gold plan in it, a page writes one split once per wallet read and goal (`derivedFrom`): put back by
 * another page since, it is left. So too for an occasional plan (2026-12-29: two tabs with different USDC). Every other
 * record without a gold plan is saved as before.
 */
let splitsWritten: Record<string, { from: string; splits: string[] }> = {};
export function saveDerivedContributionPeriodRecord(scope: string, record: ContributionPeriodRecord, derivedFrom: string): void {
  const was = getContributionPeriodRecord(scope);
  const splitOf = (r: ContributionPeriodRecord) => JSON.stringify([r.legs.map((l) => [l.targetId, l.usd]), r.goldPlan ? [r.goldPlan.sharePct, r.goldPlan.beforeUsd, r.goldPlan.ownUsd] : null]);
  if (was && was.periodId === record.periodId && (was.goldPlan || record.goldPlan || record.frequency === "occasional") && !occasionalActedOn(was) && !occasionalActedOn(record) && splitOf(was) !== splitOf(record)) {
    const before = splitsWritten[scope]?.from === derivedFrom ? splitsWritten[scope].splits : [];
    if (before.includes(splitOf(record))) return;
    splitsWritten = { ...splitsWritten, [scope]: { from: derivedFrom, splits: [...before, splitOf(record)] } };
  }
  saveContributionPeriodRecord(scope, record);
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
 * THE NEWEST WALLET READ KNOWN FOR THIS WALLET, by its own stamp, the server's (2026-12-30). The rail tells it of every finished
 * read (useRailSuggestions). A SOL purchase recorded here is never dated earlier than it (markSolSwapSent): this computer's
 * clock may run behind.
 *
 * BESIDE IT, THIS COMPUTER'S OWN TIME WHEN THAT READ WAS RECEIVED HERE (`receivedAtMs`; review, 2026-12-30). "Never earlier
 * than the newest read" still dated a swap too early when that read was old and this clock behind: by the smaller of the two.
 * What was sent `sentAtMs - receivedAtMs` after the read came in left that long after the read's stamp: both are this
 * computer's times, so however wrong its clock is, the error is in both and falls out (sentOnReadClock). Kept in memory, for
 * this visit: the first read after a reload is the first one known.
 */
let newestReadAtMs: Record<string, number> = {}, newestReadReceivedAtMs: Record<string, number> = {};
export function noteWalletReadAt(scope: string | null | undefined, readAtMs: number | null | undefined, receivedAtMs: number = Date.now()): void {
  if (scope && typeof readAtMs === "number" && Number.isFinite(readAtMs) && readAtMs > (newestReadAtMs[scope] ?? 0)) {
    newestReadAtMs = { ...newestReadAtMs, [scope]: readAtMs };
    newestReadReceivedAtMs = { ...newestReadReceivedAtMs, [scope]: receivedAtMs };
  }
}
/**
 * WHEN SOMETHING SENT AT `sentAtMs` (this computer's clock) LEFT, ON THE CLOCK OF THE READS' STAMPS (the server's): the newest
 * read's stamp plus the time counted here between receiving it and the sending. Never later than it truly left (a read is
 * stamped before it arrives). undefined: no read is known, or this clock was set back in between; then nothing is said.
 */
export function sentOnReadClock(scope: string | null | undefined, sentAtMs: number): number | undefined {
  const readAtMs = scope ? newestReadAtMs[scope] : undefined, receivedAtMs = scope ? newestReadReceivedAtMs[scope] : undefined;
  return readAtMs != null && receivedAtMs != null && Number.isFinite(receivedAtMs) && Number.isFinite(sentAtMs) && sentAtMs >= receivedAtMs ? readAtMs + (sentAtMs - receivedAtMs) : undefined;
}
// For the plan's own purchases (markSolSwapSent, markGoldSwapSent), which date themselves "never earlier than `readAtMs`": that
// same moment, and the read's own stamp where it cannot be said. No new field in the period's record: the server keeps only those it knows.
const readKnown = (scope: string, nowMs: number): { readAtMs?: number } => (newestReadAtMs[scope] != null ? { readAtMs: sentOnReadClock(scope, nowMs) ?? newestReadAtMs[scope] } : {});
/** The same, for the one-off PAXG purchase, when the chain says that it landed (goldPurchaseSent.endGoldTopUp). */
export const newestWalletReadAt = (scope: string | null | undefined): number | undefined => (scope ? newestReadAtMs[scope] : undefined);

/**
 * The in-app SOL purchase LEFT THE WALLET and is not confirmed yet. Kept at once — so a reload in the middle of a swap
 * still knows about it — and from here SOL cannot be bought again until the wallet's balance settles it.
 */
export function recordSolSwapSent(scope: string | null | undefined, walletUsdcRawBefore: string, usd?: number, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markSolSwapSent(record, { walletUsdcRawBefore, nowMs, ...readKnown(scope, nowMs), ...(usd != null ? { usd } : {}) }));
}

/**
 * The same, for the purchase THIS call records. Answers its name in the record (sentAtMs); null when nothing new was recorded:
 * SOL is done, there is no record, or another purchase already stands, which is then not this one's to end.
 * `beside`: the purchase is known by its signature (solPurchaseSent), so it stands beside any other.
 * Without it one is recorded only when none stands: the same purchase is never there twice.
 */
export function recordOwnSolSwapSent(scope: string | null | undefined, walletUsdcRawBefore: string, usd?: number, nowMs: number = Date.now(), beside = false): number | null {
  const names = () => { const r = getContributionPeriodRecord(scope); return r?.solSwapAttempt == null ? [] : [r.solSwapAttempt, ...(r.otherSolSwapAttempts ?? [])].map((a) => a.sentAtMs); };
  const record = getContributionPeriodRecord(scope), before = names();
  if (!scope || !record) return null;
  saveContributionPeriodRecord(scope, markSolSwapSent(record, { walletUsdcRawBefore, nowMs, beside, ...readKnown(scope, nowMs), ...(usd != null ? { usd } : {}) }));
  return names().find((n) => !before.includes(n)) ?? null;
}

/** The chain said that the sent SOL purchase moved nothing: SOL can be bought again at once. See markSolSwapFailed. */
export function recordSolSwapFailed(scope: string | null | undefined, sentAtMs: number): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markSolSwapFailed(record, sentAtMs));
}

/**
 * The PAXG purchase landed (RWA target): done for this period, once, at what the swap spent. As recordSolBoughtInApp. `opened`:
 * the record its review was opened from, so a purchase is recorded even if the period was split again without PAXG meanwhile.
 */
export function recordGoldBoughtInApp(scope: string | null | undefined, opened: ContributionPeriodRecord | null, walletUsdcRawBefore: string, executedUsd?: number, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  // Another period by now: this purchase was settled on its own (it holds its period open until then), unless it is the one on its way here.
  if (opened && opened.periodId !== record.periodId && !goldSwapAwaitingConfirmation(record)) return;
  saveContributionPeriodRecord(scope, markGoldBoughtInApp(withGoldPartPutBack(record, opened), { walletUsdcRawBefore, nowMs, ...(executedUsd != null ? { executedUsd } : {}) }));
}

/** The PAXG purchase LEFT THE WALLET and is not confirmed yet. As recordSolSwapSent. `walletPaxgRaw`: "0" when none was held; `opened`: as above. */
export function recordGoldSwapSent(scope: string | null | undefined, opened: ContributionPeriodRecord | null, before: { walletUsdcRaw: string; walletPaxgRaw: string }, usd?: number, nowMs: number = Date.now(), tx?: GoldTx): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markGoldSwapSent(withGoldPartPutBack(record, opened), { walletUsdcRawBefore: before.walletUsdcRaw, walletPaxgRawBefore: before.walletPaxgRaw, nowMs, ...readKnown(scope, nowMs), ...(usd != null ? { usd } : {}), ...(tx ? { tx } : {}) }));
}

/** The blockchain said how one of the PAXG transactions ended (markGoldTxEnded). Told twice, it changes nothing. */
export function recordGoldTxEnded(scope: string | null | undefined, signature: string, end: "landed" | "over", nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  const next = markGoldTxEnded(record, signature, end, nowMs);
  if (next !== record) saveContributionPeriodRecord(scope, next);
}

/** The chain said that the sent PAXG purchase moved nothing: it can be bought again at once. See markGoldSwapFailed. */
export function recordGoldSwapFailed(scope: string | null | undefined, sentAtMs: number): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, markGoldSwapFailed(record, sentAtMs));
}

/* THE SERVER'S RECORD, READ AGAIN (RWA target only; review 2026-12-24). An open page is loaded once: a PAXG purchase made on
 * another device would stay unknown to it, and nothing in the wallet's balance says "already bought". So a record with a gold
 * part is read again when the user comes back to the page, and always before the PAXG purchase opens and before it is signed. */
const REFRESH_TIMEOUT_MS = 5_000;
const REFRESH_MIN_INTERVAL_MS = 30_000;
let refreshedAtMs: Record<string, number> = {};

/** true: this device is in step with the server (or no server keeps the record). false: it could not be asked just now. */
async function refreshContributionPeriodRecord(scope: string, again = true): Promise<boolean> {
  if (!remote || !persists(scope) || remoteState[scope] === "local") return true;
  if (remoteState[scope] !== "ready") return false;
  const epoch = remoteEpoch, changesBefore = changes[scope] ?? 0;
  refreshedAtMs = { ...refreshedAtMs, [scope]: Date.now() };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([remote.load(scope), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), REFRESH_TIMEOUT_MS); })]);
    if (epoch !== remoteEpoch) return false;
    if (answer == null) return true;
    // Something changed here, or a save ended, while this was on its way: it may be from before that. Asked once more.
    if ((changes[scope] ?? 0) !== changesBefore) return again ? await refreshContributionPeriodRecord(scope, false) : false;
    const mine = records[scope] ?? null;
    let theirs = answer.record;
    // The plan's frequency was changed, on another device or here: neither record may replace the other from here. Changed
    // there, this page still has the old goal and takes the new plan when it is loaded again. Changed here (the server still
    // holds what it last told us), it has not heard of the new plan yet: that is sent again.
    if (mine && theirs && mine.frequency !== theirs.frequency) {
      if (sameContributionPeriodRecord(theirs, serverHas[scope])) sendRemote(scope);
      return false;
    }
    // Something done here is still on its way to the server: both copies' actions stand, and that save will tell it.
    const unsaved = mine != null && theirs != null && mine.periodId === theirs.periodId && !sameContributionPeriodRecord(mine, serverHas[scope]);
    serverHas = { ...serverHas, [scope]: theirs };
    if (unsaved && theirs) for (const id of undoing.get(scope) ?? []) theirs = id === "paxg" ? unskipGoldPart(theirs) : cancelManualBuy(theirs, id, (id === "btc" ? mine.baseline.manualBtc : mine.baseline.manualEth) ?? null);
    const met = unsaved && theirs ? { record: mergeContributionPeriodRecords(theirs, mine), push: false } : reconcileWithRemote(mine, theirs, answer.savedAtMs);
    adopt(scope, met.record);
    if (met.push) sendRemote(scope);
    emit();
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asked right before the PAXG purchase opens, and again before it is signed: is it still to be bought, also by what the server
 * knows? "open": yes, on the period it was offered for (`periodId`), and no SOL purchase is on its way. "changed": no.
 * "unchecked": the server could not be asked, so nobody knows. Only "open" may go on.
 */
export async function goldPartStillOpen(scope: string | null | undefined, periodId: string | null | undefined): Promise<"open" | "changed" | "unchecked"> {
  if (!scope || !(await refreshContributionPeriodRecord(scope))) return "unchecked";
  const record = getContributionPeriodRecord(scope);
  return record != null && record.periodId === periodId && !goldSwapAwaitingConfirmation(record) && !inAppPurchaseUnsettled(record, "sol", Date.now())
    && record.legs.some((l) => l.targetId === "paxg" && l.completedAtMs == null) ? "open" : "changed";
}

/** After goldPartStillOpen said "changed": what happened, as the record says now. `changed`: anything the others do not name. */
export function goldNotOpenedWhy(scope: string | null | undefined, periodId: string | null | undefined): GoldNotOpenedWhy {
  const record = getContributionPeriodRecord(scope);
  if (record == null || record.periodId !== periodId) return "changed";
  const leg = record.legs.find((l) => l.targetId === "paxg");
  if (leg?.completedAtMs != null) return leg.completedBy === "skipped" ? "skipped" : "bought";
  return goldSwapAwaitingConfirmation(record) || solSwapAwaitingConfirmation(record) ? "confirming" : "changed";
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("focus", () => {
    for (const scope of loaded) {
      if (records[scope]?.goldPlan && Date.now() - (refreshedAtMs[scope] ?? 0) >= REFRESH_MIN_INTERVAL_MS) void refreshContributionPeriodRecord(scope);
    }
  });
}

/** The PAXG part cannot be bought now and the user skips it (RWA target, stage 5): the period can then close. */
export function recordGoldPartSkipped(scope: string | null | undefined, nowMs: number = Date.now()): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  saveContributionPeriodRecord(scope, skipGoldPart(record, nowMs));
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
  takeBack(scope, record, cancelManualBuy(record, targetId, restoredTotal), targetId);
}

/** UNDO of "Skip" on the PAXG part: written exactly, and told to the server, as a cancelled BTC / ETH buy. */
export function recordGoldPartUnskipped(scope: string | null | undefined): void {
  const record = getContributionPeriodRecord(scope);
  if (!scope || !record) return;
  takeBack(scope, record, unskipGoldPart(record), "paxg");
}

function takeBack(scope: string, record: ContributionPeriodRecord, next: ContributionPeriodRecord, targetId: ReopenTarget): void {
  if (next === record) return;
  records = { ...records, [scope]: next };
  changed(scope);
  if (remote && persists(scope)) undoing.set(scope, new Set([...(undoing.get(scope) ?? []), targetId]));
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
  serverHas = {};
  refreshedAtMs = {};
  changes = {};
  goalsSeen = new WeakMap();
  newestReadAtMs = {};
  newestReadReceivedAtMs = {};
  splitsWritten = {};
  undoing.clear();
  unsent = {};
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
const GOLD_FOLLOW_UP_MS = [15_000, 45_000, SOL_SWAP_CONFIRM_WINDOW_MS + 5_000];
const unsettledAttempt = (record: ContributionPeriodRecord | null) =>
  record == null ? null : goldSwapAwaitingConfirmation(record) ? record.goldSwapAttempt : solSwapAwaitingConfirmation(record) ? record.solSwapAttempt : null;
/** How long from now each of those wallet reads is due; none once it is settled, or when there is no purchase. */
export function goldFollowUpDelays(record: ContributionPeriodRecord | null, nowMs: number): number[] {
  const attempt = unsettledAttempt(record);
  return attempt ? followUpDelays(attempt.sentAtMs, nowMs) : [];
}
function followUpDelays(sentAtMs: number, nowMs: number): number[] {
  // One dated ahead of this clock (markSolSwapSent: by a wallet read's stamp, this clock being behind) left just now.
  const sent = Math.min(sentAtMs, nowMs);
  return GOLD_FOLLOW_UP_MS.map((ms) => sent + ms - nowMs).filter((ms) => ms > 0);
}

/**
 * A PURCHASE NOBODY FOLLOWS (PAXG or SOL; its review was closed before the user signed) is settled only by the wallet's next
 * read, and until then nothing else can be bought. The wallet is read again a few times by itself, then no more. Never under a
 * dialog that would lose what is typed in it (`mayRead` says no): that read waits until the dialog is closed.
 */
export function useGoldSwapFollowUp(scope: string | null | undefined, readWallet: () => void, mayRead: () => boolean): void {
  const record = useContributionPeriodRecord(scope);
  useWalletReadsAfterSend(unsettledAttempt(record)?.sentAtMs ?? null, readWallet, mayRead);
}
/** How long from now each of those wallet reads is due for the SOL purchase alone; none once it is settled, or when there is none. */
export function solFollowUpDelays(record: ContributionPeriodRecord | null, nowMs: number): number[] {
  const attempt = record && solSwapAwaitingConfirmation(record) ? record.solSwapAttempt : null;
  return attempt ? followUpDelays(attempt.sentAtMs, nowMs) : [];
}
/** The same reads, for the SOL purchase alone (useGoldSwapFollowUp follows either one). */
export function useSolSwapFollowUp(scope: string | null | undefined, readWallet: () => void, mayRead: () => boolean): void {
  const record = useContributionPeriodRecord(scope);
  useWalletReadsAfterSend(record && solSwapAwaitingConfirmation(record) ? record.solSwapAttempt?.sentAtMs ?? null : null, readWallet, mayRead);
}
/** The reads themselves; a sent PAXG sale has the same ones (goldSaleSent), and goes on asking every `thenEveryMs` while it is unsettled. */
export function useWalletReadsAfterSend(sentAtMs: number | null, readWallet: () => void, mayRead: () => boolean, thenEveryMs?: number): void {
  useEffect(() => {
    if (sentAtMs == null) return;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    const read = () => {
      if (waiting) clearTimeout(waiting);
      waiting = null;
      if (mayRead()) readWallet();
      else waiting = setTimeout(read, 2_000);
    };
    const delays = followUpDelays(sentAtMs, Date.now()), timers = delays.map((ms) => setTimeout(read, ms));
    let later: ReturnType<typeof setTimeout> | null = null;
    if (thenEveryMs != null) {
      const again = () => { read(); later = setTimeout(again, thenEveryMs); };
      later = setTimeout(again, Math.max(0, ...delays) + thenEveryMs);
    }
    return () => { timers.forEach(clearTimeout); if (waiting) clearTimeout(waiting); if (later) clearTimeout(later); };
  }, [sentAtMs, readWallet, mayRead, thenEveryMs]);
}
