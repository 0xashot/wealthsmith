/**
 * jupStakeSeam — the edges of Add / Unstake / Cancel Unstaking / Withdraw on staked JUP: the plan server, the wallet, the
 * confirmation reader (2026-12-17).
 *
 * The app's real ones (useRealJupStakeSeam) unless a review surface provides its own through JupStakeSeamContext — the
 * walkthrough's pretend wallet and server. A review surface must never reach a real wallet: it provides a seam, and in
 * Demo Mode Approve is disabled besides.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { createContext, useCallback, useContext, useMemo } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { classifyWalletError, isUsableSignature, type SubmitOutcome } from "../../suggestions/swapExecution/submitResolution";
import { fetchConfirmationState, type ConfirmationFetchResult } from "../../suggestions/swapExecution/confirmationPolling";
import { fetchJupStakePlan, type JupStakeClientResult } from "../../suggestions/jupStakeExecution/jupStakeApi";
import type { JupStakeRequest } from "../../suggestions/jupStakeExecution/jupStakeContracts";

export interface JupStakeSeam {
  walletPublicKey: string | null;
  fetchPlan: (request: JupStakeRequest) => Promise<JupStakeClientResult>;
  /** Hand the one verified, unsigned transaction to the wallet, which signs and sends it. */
  send: (transactionBase64: string) => Promise<SubmitOutcome>;
  /** `lastValidBlockHeight`: of the plan that was sent. With it the reader can say "expired" instead of waiting on. */
  confirm: (signature: string, lastValidBlockHeight: number) => Promise<ConfirmationFetchResult>;
  /**
   * REVIEW SURFACES ONLY — the real seam never has it. Opens a state by itself: the buttons are pressed as far as `press`
   * (Add with this amount), and "still confirming" doesn't take a minute and a half.
   */
  walkthrough?: { amount?: string; press?: "review" | "approve"; confirmDeadlineMs?: number };
  /**
   * REVIEW SURFACES ONLY: reopens a pretend wallet link (the shape useLendWallet reads, as the staking and lend seams'). The
   * real seam has none: useLendWallet reopens the real adapter's link itself.
   */
  reconnect?: () => Promise<boolean>;
}

export const JupStakeSeamContext = createContext<JupStakeSeam | null>(null);

/** The real edges: our server for the plan and the confirmation, the connected wallet for signing and sending. */
function useRealJupStakeSeam(): JupStakeSeam {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const send = useCallback(async (transactionBase64: string): Promise<SubmitOutcome> => {
    if (!connected || publicKey == null) return { kind: "failed", detail: "wallet_disconnected" };
    let transaction: VersionedTransaction;
    try {
      transaction = VersionedTransaction.deserialize(Buffer.from(transactionBase64, "base64"));
    } catch {
      return { kind: "failed", detail: "undecodable_plan" };
    }
    // The wallet signs AND sends, preflight on — as the other lanes do.
    try {
      const signature = await sendTransaction(transaction, connection, { skipPreflight: false, maxRetries: 2 });
      return isUsableSignature(signature) ? { kind: "submitted", signature } : { kind: "failed", detail: "no_signature" };
    } catch (error) {
      return classifyWalletError(error);
    }
  }, [connected, publicKey, sendTransaction, connection]);
  return useMemo(() => ({
    walletPublicKey: connected && publicKey ? publicKey.toBase58() : null,
    fetchPlan: (request) => fetchJupStakePlan(request),
    send,
    confirm: (signature, lastValidBlockHeight) => fetchConfirmationState(signature, { lastValidBlockHeight }),
  }), [connected, publicKey, send]);
}

/** The seam a review surface provides, or the real one. */
export function useJupStakeSeam(): JupStakeSeam {
  const provided = useContext(JupStakeSeamContext);
  const real = useRealJupStakeSeam();
  return provided ?? real;
}
