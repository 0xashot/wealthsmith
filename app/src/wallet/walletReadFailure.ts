/**
 * walletReadFailure — what the wallet state becomes when a whole read FAILS (2026-12-14).
 *
 * THE BUG THIS FIXES: one failed read (a 502 while the server restarted, a timeout, a network blip) replaced
 * everything with an empty portfolio — silently on the Dashboard — and nothing read again until the wallet was
 * reconnected. The total dropped to the hand-added assets, the Safety Buffer lost its target, and Smith AI said
 * coverage was unavailable (Ashot, production, 2026-12-14).
 *
 * THE RULE NOW:
 *   - A failed read never throws away a good one. The last successful read OF THE SAME WALLET stays on screen exactly
 *     as it was, with no note (Ashot, 2026-12-14: hide it) — its own warning, if it had one, stays. Values are from
 *     that read — nothing is guessed or mixed.
 *   - With no earlier read to keep, the hard error is shown, as before — now on the Dashboard too, as a banner with
 *     a Refresh button (WalletReadErrorBanner).
 *   - ONE automatic re-read per failure streak, after a short pause. A second failure waits for the user (Refresh,
 *     returning to the tab) — never a loop.
 *   - The kept read is ONE per app, not one per page: the wallet hook is mounted again on every page change, and a
 *     read kept only inside one mount would be lost by opening another page during an outage.
 *
 * No timers and no fetching here. The rule functions are pure; the only state is the kept read and whether it is
 * what is on screen. Both wallet hooks (the app's own browser read, and a host's server-backed read) use this file,
 * so they cannot drift.
 */
import { useSyncExternalStore } from "react";

/** How long after a failed read the one automatic re-read runs. */
export const WALLET_READ_RETRY_DELAY_MS = 5_000;

/** The parts of a wallet-read state this rule touches. */
export interface WalletReadState {
  status: string;
  positions: unknown[];
  warning?: string;
  error?: string;
  loading?: boolean;
}

/** The hard error: no read to show at all. */
export interface WalletReadErrorState {
  status: "error";
  positions: never[];
  error: string;
  warning?: undefined;
  loading: false;
}

/** A completed, successful read and the wallet it belongs to. */
export interface LastGoodRead<S extends WalletReadState> {
  /** The wallet's address (base58). A read is only ever kept for the SAME wallet. */
  owner: string;
  state: S;
}

/**
 * PURE. The state after a read failed outright. `lastGood` is the last successful read; it is used only when it
 * belongs to `owner` (another wallet's data is never shown), and is returned as it was — no note. `copy.error` is the
 * hard error.
 */
export function stateAfterFailedRead<S extends WalletReadState>(
  lastGood: LastGoodRead<S> | null,
  owner: string | null,
  copy: { error: string },
): S | WalletReadErrorState {
  if (lastGood != null && owner != null && lastGood.owner === owner && lastGood.state.status === "ready") {
    // Shown as it was, its own warning included (a kept read that was itself incomplete keeps saying so).
    return { ...lastGood.state, loading: false };
  }
  return { status: "error", positions: [], error: copy.error, loading: false };
}

/**
 * PURE. Whether a failure is followed by the automatic re-read. `failuresInARow` counts failed reads since the last
 * success (1 = the first failure). Only the first failure of a streak retries.
 */
export function shouldAutoRetryRead(failuresInARow: number): boolean {
  return failuresInARow === 1;
}

/* ------------------------------------------------------------------------------------------------------------------
 * THE KEPT READ — one per app. `unknown` state here; each hook stores and reads its own state type.
 * ---------------------------------------------------------------------------------------------------------------- */
let keptRead: LastGoodRead<WalletReadState> | null = null;

/** Remember a completed, successful read as the one to fall back on. */
export function rememberGoodRead<S extends WalletReadState>(owner: string, state: S): void {
  keptRead = { owner, state };
}

/** The read to fall back on for `owner`, or null. Another wallet's read is dropped, never returned. */
export function goodReadFor<S extends WalletReadState>(owner: string | null): LastGoodRead<S> | null {
  if (keptRead != null && keptRead.owner !== owner) keptRead = null;
  return keptRead as LastGoodRead<S> | null;
}

/** Forget the kept read (the wallet disconnected). */
export function forgetGoodRead(): void {
  keptRead = null;
  setKeptReadShown(false);
}

/* Whether what is on screen right now is the KEPT read (the last refresh failed). Screens that wait for "the next
 * read" — the suggestions panel after a transaction — use it to stop waiting: no newer read is coming by itself. */
let keptReadShown = false;
const keptReadListeners = new Set<() => void>();

export function setKeptReadShown(shown: boolean): void {
  if (keptReadShown === shown) return;
  keptReadShown = shown;
  keptReadListeners.forEach((l) => l());
}

const subscribeKeptRead = (onChange: () => void) => {
  keptReadListeners.add(onChange);
  return () => {
    keptReadListeners.delete(onChange);
  };
};
const getKeptReadShown = () => keptReadShown;

/** True while the wallet data on screen is the last successful read because the latest refresh failed. */
export function useKeptReadShown(): boolean {
  return useSyncExternalStore(subscribeKeptRead, getKeptReadShown, getKeptReadShown);
}
