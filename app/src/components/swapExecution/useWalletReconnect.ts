/**
 * useWalletReconnect — reopen the browser's link to the wallet, on request.
 *
 * WHY THIS EXISTS. A session and a wallet link are two things. The session ("Phantom • Cu9L" in
 * the header) is restored after a page refresh; the wallet adapter's live connection is not —
 * auto-connect is off on purpose, because a silent reconnect on load was reconnecting stale
 * wallets. So after any refresh someone looks connected and nothing can sign. The first real
 * swap attempt met exactly that: a greyed Swap under a header saying the wallet was connected.
 *
 * This opens the link when the reader ASKS for something that needs it — pressing Swap — rather
 * than on load. It is the wallet's own connect call: no signature, no transaction, and for a
 * site the wallet already trusts usually no prompt either.
 *
 * It does NOT decide whether the wallet it reaches is the right one. That is `walletReady` in
 * `SwapExecutionSection` (the connected key must be the session's key). This only reports how
 * the attempt ended.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import type { SwapExecutionSeam } from "./swapExecutionSeam";

export type WalletReconnectStatus = "idle" | "connecting" | "connected" | "failed";

/**
 * How long one attempt may go unanswered before it is reported as failed (2026-12-21). A wallet's
 * connect() can hang and never settle — the host's WalletProvider records the same of Backpack, and
 * Ashot's first real Unstake JUP met it with Phantom: the button spun with no prompt anywhere until he
 * disconnected and connected again from the header. Every review that reopens the link (Swap, Kamino /
 * Jupiter Lend, SOL staking, staked JUP) ends its wait on "failed", so one limit here covers them all.
 */
export const WALLET_RECONNECT_ATTEMPT_CAP_MS = 30_000;

export interface WalletReconnect {
  /** A wallet is known for this session and installed here, so a reconnect can be attempted. */
  canReconnect: boolean;
  status: WalletReconnectStatus;
  /** Start an attempt. A no-op while one is in flight or when none is possible. */
  reconnect: () => void;
}

/**
 * @param preferredWalletName The wallet this SESSION signed in with, when the host knows it.
 *   Null falls back to the adapter's own selected wallet.
 * @param seam The walkthrough's stand-ins. With one present the real adapter is never called.
 *   Only its `reconnect` is read, so the deposit / withdraw seam fits as well as the swap one.
 */
export function useWalletReconnect(
  preferredWalletName: string | null,
  seam: Pick<SwapExecutionSeam, "reconnect"> | null,
): WalletReconnect {
  const { wallets, wallet, select, connect, disconnect, connected, connecting } = useWallet();
  const [status, setStatus] = useState<WalletReconnectStatus>("idle");
  const [pendingName, setPendingName] = useState<string | null>(null);
  // One connect() per attempt: the effect below re-runs as the adapter's flags move.
  const firedRef = useRef(false);
  const mountedRef = useRef(true);
  // Which attempt is current. An outcome that arrives for an earlier one (after the cap gave up on it)
  // is dropped: the reader has already been told it failed, and may have started another.
  const attemptRef = useRef(0);
  // Set on mount as well as cleared on unmount: Strict Mode mounts, unmounts and mounts again,
  // and a ref only ever cleared would read "unmounted" for the rest of the component's life —
  // every attempt's outcome would then be dropped and the button would spin until the cap.
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const name = preferredWalletName ?? wallet?.adapter.name ?? null;
  const installed =
    name != null &&
    wallets.some(
      (w) =>
        w.adapter.name === name &&
        (w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable),
    );
  const canReconnect = seam ? seam.reconnect != null : installed;

  const reconnect = useCallback(() => {
    if (status === "connecting") return;
    const mine = ++attemptRef.current;
    const current = () => mountedRef.current && attemptRef.current === mine;
    if (seam) {
      if (!seam.reconnect) return;
      setStatus("connecting");
      seam.reconnect().then(
        (ok) => { if (current()) setStatus(ok ? "connected" : "failed"); },
        () => { if (current()) setStatus("failed"); },
      );
      return;
    }
    if (!installed || name == null) return;
    firedRef.current = false;
    setStatus("connecting");
    // A wallet that is connected and still not usable is on a different account from the
    // session's. Reconnecting has to start from disconnected, or connect() is a no-op. So does a
    // retry after a connect() that hung: the adapter is still "connecting" and would ignore a new
    // one — disconnecting first is what the header's Disconnect + Connect did by hand.
    // The ADAPTER's own flags are read too: after a lost "connect" event the adapter is connected while
    // the provider says it is not, and the provider's connect() then returns without doing anything.
    const start = () => { if (current()) setPendingName(name); };
    const adapter = wallet?.adapter;
    if (connected || connecting || adapter?.connected || adapter?.connecting) disconnect().then(start, start);
    else start();
  }, [status, seam, installed, name, connected, connecting, wallet, disconnect]);

  // AN UNANSWERED ATTEMPT ENDS. Never a button that spins for ever: after the cap the attempt is
  // reported as failed, and the review offers Reconnect Wallet (whose press starts a fresh attempt).
  useEffect(() => {
    if (status !== "connecting") return;
    const timer = setTimeout(() => {
      if (!mountedRef.current) return;
      attemptRef.current += 1;
      setPendingName(null);
      setStatus("failed");
    }, WALLET_RECONNECT_ATTEMPT_CAP_MS);
    return () => clearTimeout(timer);
  }, [status]);

  // Select, then connect — the same two steps, in the same order, as the Connect Wallet dialog.
  // `select` only records the choice; `connect` can run once the adapter reflects it.
  useEffect(() => {
    if (pendingName == null) return;
    if (wallet?.adapter.name !== pendingName) {
      // Also covers a host that deselects the adapter after the disconnect above — or after a late
      // rejection from an abandoned attempt. One connect() per SELECTION, so this one gets its own.
      firedRef.current = false;
      select(pendingName as WalletName);
      return;
    }
    if (connected) {
      setPendingName(null);
      setStatus("connected");
      return;
    }
    if (connecting || firedRef.current) return;
    firedRef.current = true;
    const mine = attemptRef.current;
    // ONE TICK LATER, as the host's Connect Wallet dialog does: a child's effects run before its
    // parent's, so a connect() in the render that selected the adapter can fire before the provider
    // listens to it — the wallet's "connect" event is then lost and the link looks closed for good
    // (likely Ashot's hung Unstake JUP, 2026-12-21). Cancelled with the render, it is re-armed.
    let sent = false;
    const adapter = wallet.adapter;
    const fail = () => {
      if (!mountedRef.current || attemptRef.current !== mine) return;
      setPendingName(null);
      setStatus("failed");
    };
    const timer = setTimeout(() => {
      sent = true;
      // The provider's connect() also RESOLVES without doing anything — when the adapter is still
      // "connecting" from a connect() the wallet never answered (its disconnect does not reset that).
      // Nothing will come of this attempt, so it fails now instead of at the cap.
      connect().then(() => { if (!adapter.connected) fail(); }, fail);
    }, 0);
    return () => {
      clearTimeout(timer);
      if (!sent) firedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingName, wallet, connected, connecting]);

  return { canReconnect, status, reconnect };
}
