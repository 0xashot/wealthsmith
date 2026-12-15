/**
 * hubbleSeam — the edges of a Hubble Repay / Withdraw / Close: the plan server, the wallet, the confirmation reader
 * (2026-12-15).
 *
 * The app's real ones (useRealHubbleSeam) unless a review surface provides its own through HubbleSeamContext — the
 * walkthrough's and the /testing gallery's pretend wallet and server. A review surface must never reach a real wallet:
 * it provides a seam, and in Demo Mode Approve is disabled besides.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { createContext, useCallback, useContext, useMemo } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { classifyWalletError, isUsableSignature, type SubmitOutcome } from "../../suggestions/swapExecution/submitResolution";
import { fetchConfirmationState, type ConfirmationFetchResult } from "../../suggestions/swapExecution/confirmationPolling";
import { fetchHubblePlan, type HubbleClientResult } from "../../suggestions/hubbleExecution/hubbleApi";
import type { HubbleRequest } from "../../suggestions/hubbleExecution/hubbleContracts";

export interface HubbleSeam {
  walletPublicKey: string | null;
  fetchPlan: (request: HubbleRequest) => Promise<HubbleClientResult>;
  /** Hand the one verified, unsigned transaction to the wallet, which signs and sends it. */
  send: (transactionBase64: string) => Promise<SubmitOutcome>;
  confirm: (signature: string) => Promise<ConfirmationFetchResult>;
}

export const HubbleSeamContext = createContext<HubbleSeam | null>(null);

/** The real edges: our server for the plan and the confirmation, the connected wallet for signing and sending. */
function useRealHubbleSeam(): HubbleSeam {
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
    fetchPlan: (request) => fetchHubblePlan(request),
    send,
    confirm: (signature) => fetchConfirmationState(signature),
  }), [connected, publicKey, send]);
}

/** The seam a review surface provides, or the real one. */
export function useHubbleSeam(): HubbleSeam {
  const provided = useContext(HubbleSeamContext);
  const real = useRealHubbleSeam();
  return provided ?? real;
}
