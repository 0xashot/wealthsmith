/**
 * useWalletLendSubmitter — hands a VERIFIED plan's transaction to the connected wallet.
 *
 * SIGN HERE, SEND FROM OUR SERVER (2026-12-04). Phantom shows "This dApp could be malicious" for our Kamino
 * transactions when it is asked to sign AND send; its guidance is to ask only for a signature (`signTransaction`)
 * and submit through our own RPC with preflight on. So: the wallet signs, the signed bytes go to
 * POST /api/lend-execute/submit, which re-checks them with the same Kamino rule set and sends them. A wallet
 * that cannot sign without sending keeps the old path (`sendTransaction`, its own preflight on).
 * Every wallet error is classified by the shared, deliberately cautious classifier.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { useCallback } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { classifyWalletError, isUsableSignature } from "../../suggestions/swapExecution/submitResolution";
import { submitSignedLendTransaction } from "../../suggestions/lendExecution/lendExecutionClient";
import type { LendPlanSubmitter } from "./lendExecutionSeam";

export function useWalletLendSubmitter(): LendPlanSubmitter | null {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signTransaction, connected } = useWallet();
  const submit = useCallback<LendPlanSubmitter>(
    async (plan) => {
      if (!connected || publicKey == null) return { kind: "failed", detail: "wallet_disconnected" };
      let transaction: VersionedTransaction;
      try {
        transaction = VersionedTransaction.deserialize(Buffer.from(plan.unsignedTransaction, "base64"));
      } catch {
        return { kind: "failed", detail: "undecodable_plan" };
      }
      if (signTransaction) {
        let signed: VersionedTransaction;
        try {
          signed = await signTransaction(transaction);
        } catch (error) {
          return classifyWalletError(error);
        }
        // Only the wallet's signature is added; the server refuses anything that no longer passes the rule set.
        const sent = await submitSignedLendTransaction({
          kind: plan.terms.kind,
          // The request as it was asked — "all" for a withdrawal of everything — which the rule set checks against.
          amountRaw: plan.terms.withdrawAll ? "all" : plan.terms.amountRaw,
          walletPublicKey: publicKey.toBase58(),
          signedTransaction: Buffer.from(signed.serialize()).toString("base64"),
        });
        if (sent.ok) return { kind: "submitted", signature: sent.signature };
        return { kind: "failed", detail: `server_${sent.error}` };
      }
      try {
        const signature = await sendTransaction(transaction, connection, { skipPreflight: false, maxRetries: 2 });
        if (!isUsableSignature(signature)) return { kind: "failed", detail: "no_signature" };
        return { kind: "submitted", signature };
      } catch (error) {
        return classifyWalletError(error);
      }
    },
    [connected, publicKey, sendTransaction, signTransaction, connection],
  );
  return connected && publicKey != null ? submit : null;
}
