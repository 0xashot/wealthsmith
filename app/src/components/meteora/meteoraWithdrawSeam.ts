/**
 * meteoraWithdrawSeam — the edges of a Meteora Withdraw: the plan server, the wallet, the confirmation reader.
 *
 * The app's real ones (useRealMeteoraWithdrawSeam) unless a review surface provides its own through
 * MeteoraWithdrawSeamContext — the walkthrough's pretend wallet and server. The walkthrough must never reach a real
 * wallet: it provides a seam, and in Demo Mode Approve is disabled besides.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { createContext, useCallback, useContext, useMemo } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { classifyWalletError, isUsableSignature, type SubmitOutcome } from "../../suggestions/swapExecution/submitResolution";
import { fetchConfirmationState, type ConfirmationFetchResult } from "../../suggestions/swapExecution/confirmationPolling";
import { fetchMeteoraRemovePlan, type MeteoraRemoveClientResult } from "../../suggestions/meteoraExecution/meteoraRemoveApi";
import { fetchMeteoraAdd, type MeteoraAddPlanResult, type MeteoraAddQuoteResult } from "../../suggestions/meteoraExecution/meteoraAddApi";
import type { MeteoraAddRequest } from "../../suggestions/meteoraExecution/meteoraAddContracts";
import type { MeteoraRemoveRequest } from "../../suggestions/meteoraExecution/meteoraRemoveContracts";

export interface MeteoraWithdrawSeam {
  walletPublicKey: string | null;
  fetchPlan: (request: MeteoraRemoveRequest) => Promise<MeteoraRemoveClientResult>;
  /** Meteora Add (2026-12-12): a quote or a plan from our server. */
  fetchAdd: (request: MeteoraAddRequest) => Promise<MeteoraAddQuoteResult | MeteoraAddPlanResult>;
  /** Hand one verified, unsigned transaction to the wallet, which signs and sends it. */
  send: (transactionBase64: string) => Promise<SubmitOutcome>;
  confirm: (signature: string) => Promise<ConfirmationFetchResult>;
}

export const MeteoraWithdrawSeamContext = createContext<MeteoraWithdrawSeam | null>(null);

/** The real edges: our server for the plan and the confirmation, the connected wallet for signing and sending. */
function useRealMeteoraWithdrawSeam(): MeteoraWithdrawSeam {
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
    // The wallet signs AND sends, preflight on — as the lending lanes do since 2026-12-05.
    try {
      const signature = await sendTransaction(transaction, connection, { skipPreflight: false, maxRetries: 2 });
      return isUsableSignature(signature) ? { kind: "submitted", signature } : { kind: "failed", detail: "no_signature" };
    } catch (error) {
      return classifyWalletError(error);
    }
  }, [connected, publicKey, sendTransaction, connection]);
  return useMemo(() => ({
    walletPublicKey: connected && publicKey ? publicKey.toBase58() : null,
    fetchPlan: (request) => fetchMeteoraRemovePlan(request),
    fetchAdd: (request) => fetchMeteoraAdd(request),
    send,
    confirm: (signature) => fetchConfirmationState(signature),
  }), [connected, publicKey, send]);
}

/** The seam a review surface provides, or the real one. */
export function useMeteoraWithdrawSeam(): MeteoraWithdrawSeam {
  const provided = useContext(MeteoraWithdrawSeamContext);
  const real = useRealMeteoraWithdrawSeam();
  return provided ?? real;
}
