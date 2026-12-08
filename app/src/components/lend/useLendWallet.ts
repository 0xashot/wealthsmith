/**
 * useLendWallet — which wallet a deposit or withdrawal may be built for and approved by, and how to
 * reopen its link.
 *
 * ONE place decides this, for the review (is there a wallet, can its link be reopened) and for the
 * confirm step (the address the transaction is built for). The hosts — the suggestions rail, the
 * Portfolio — decide nothing about wallets.
 *
 * WHY A LINK NEEDS REOPENING. A signed-in session survives a page refresh; the wallet adapter's live
 * connection does not (auto-connect is off on purpose — see useWalletReconnect). So after any refresh
 * someone looks connected and nothing can sign. The review's own button reopens the link when pressed.
 *
 * A HOST APP WITH ITS OWN SESSION replaces this file: the wallet must then be the one the session
 * signed in with, and the link is reopened to that wallet by name.
 *
 * Reads the adapter only. It never signs and never sends — that is useWalletLendSubmitter, which only
 * the flow container may import.
 */
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletReconnect, type WalletReconnect } from "../swapExecution/useWalletReconnect";
import type { LendExecutionSeam } from "./lendExecutionSeam";

export interface LendWallet {
  /** The wallet a plan may be built for; null while no usable wallet link is open. */
  publicKey: string | null;
  /**
   * WHOSE PORTFOLIO IS ON SCREEN — the signed-in wallet, whether or not its link is open right now. What belongs to
   * the wallet and needs no signature is keyed by this (the DCA period record, 2026-12-08): in a host app the sign-in
   * survives a page refresh while the link does not, and progress must not disappear with the link. Never used to
   * build or approve a transaction — that is `publicKey`.
   */
  sessionPublicKey: string | null;
  /** Reopens the link on request. */
  link: WalletReconnect;
}

/**
 * @param seam A review surface's stand-ins. With one present the real adapter is never asked to connect.
 *   Only its wallet address and `reconnect` are read, so the staking seam fits as well as the lend one.
 */
export function useLendWallet(seam: Pick<LendExecutionSeam, "walletPublicKey" | "reconnect"> | null): LendWallet {
  const { publicKey, connected } = useWallet();
  const link = useWalletReconnect(null, seam);
  const adapterKey = connected ? publicKey?.toBase58() ?? null : null;
  // This prototype has no session of its own: the wallet on screen is the connected one.
  return { publicKey: seam ? seam.walletPublicKey : adapterKey, sessionPublicKey: seam ? seam.walletPublicKey : adapterKey, link };
}
