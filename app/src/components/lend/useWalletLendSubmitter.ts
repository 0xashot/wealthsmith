/**
 * useWalletLendSubmitter — hands a VERIFIED plan's transaction to the connected wallet, which signs
 * and sends it. The same shape as the swap submitter: the wallet's own preflight is left ON, and
 * every wallet error is classified by the shared, deliberately cautious classifier.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { useCallback } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { classifyWalletError, isUsableSignature } from "../../suggestions/swapExecution/submitResolution";
import type { LendPlanSubmitter } from "./lendExecutionSeam";

export function useWalletLendSubmitter(): LendPlanSubmitter | null {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const submit = useCallback<LendPlanSubmitter>(
    async (plan) => {
      if (!connected || publicKey == null) return { kind: "failed", detail: "wallet_disconnected" };
      let transaction: VersionedTransaction;
      try {
        transaction = VersionedTransaction.deserialize(Buffer.from(plan.unsignedTransaction, "base64"));
      } catch {
        return { kind: "failed", detail: "undecodable_plan" };
      }
      try {
        const signature = await sendTransaction(transaction, connection, { skipPreflight: false, maxRetries: 2 });
        if (!isUsableSignature(signature)) return { kind: "failed", detail: "no_signature" };
        return { kind: "submitted", signature };
      } catch (error) {
        return classifyWalletError(error);
      }
    },
    [connected, publicKey, sendTransaction, connection],
  );
  return connected && publicKey != null ? submit : null;
}
