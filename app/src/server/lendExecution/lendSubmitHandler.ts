/**
 * lendSubmitHandler — SERVER-ONLY. POST /api/lend-execute/submit: sends a Kamino deposit / withdrawal the user's
 * wallet has SIGNED (and not sent), through our own RPC, with preflight on.
 *
 * WHY (2026-12-04): Phantom shows "This dApp could be malicious" for our Kamino transactions on app.wealthsmith.ai.
 * Its guidance for that warning: sign with `signTransaction`, then submit the transaction through your own RPC with
 * preflight enabled — rather than asking the wallet to sign AND send. So the app asks Phantom only to sign, and this
 * route sends.
 *
 * WHAT IT ACCEPTS — the same transaction the plan route offered, now signed:
 *   - exactly ONE required signature, present (not all zeros), and the fee payer is the wallet named in the body;
 *   - the SAME rule set the plan passed (verifyKaminoLendTransaction): only the approved Kamino market and reserve,
 *     only this wallet's own accounts, exactly the stated amount. Anything else is refused, unsent.
 * So it cannot be used to relay arbitrary transactions. It never signs and never alters a transaction: the bytes
 * the wallet signed are the bytes sent (a changed byte would break the signature anyway).
 *
 * KILL SWITCH: the lend lane's own (LEND_EXECUTION_ENABLED). Rate-limited with /api/lend-execute.
 */
import { VersionedTransaction } from "@solana/web3.js";
import type { EnvReader } from "../swapQuote/providerConfig";
import { LEND_WITHDRAW_ALL, verifyKaminoLendTransaction, type LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { isLendExecutionEnabled, LEND_MAX_AMOUNT_RAW, LEND_MIN_AMOUNT_RAW } from "./lendExecutionHandler";

/** A signed transaction is at most 1,232 bytes — 1,644 characters of base64. */
const MAX_SIGNED_BASE64 = 1_700;
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface LendSubmitRpc {
  /**
   * Send already-signed bytes with preflight ON. "rejected": the network's own simulation refused it (a bad
   * signature, an expired blockhash, a failing instruction) — nothing was sent. "unavailable": the RPC itself failed.
   */
  sendSigned(bytes: Uint8Array): Promise<{ ok: true; signature: string } | { ok: false; reason: "rejected" | "expired" | "unavailable" }>;
}

export type LendSubmitError =
  | "execution_disabled" | "method_not_allowed" | "invalid_kind" | "invalid_amount" | "invalid_wallet"
  | "invalid_transaction" | "not_signed" | "wrong_signer" | "not_allowed" | "rejected" | "expired" | "unavailable";

export type LendSubmitHttpResponse =
  | { status: 200; body: { signature: string } }
  | { status: 400 | 405 | 422 | 503; body: { error: LendSubmitError } };

const isKind = (v: unknown): v is LendActionKind => v === "deposit" || v === "withdraw";

export function createLendSubmitHandler(deps: { env: EnvReader; rpc?: LendSubmitRpc | null }) {
  return async function handleLendSubmit(req: { method?: string; body?: unknown }): Promise<LendSubmitHttpResponse> {
    if (!isLendExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    if (req.method && req.method.toUpperCase() !== "POST") return { status: 405, body: { error: "method_not_allowed" } };
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (!isKind(b.kind)) return { status: 400, body: { error: "invalid_kind" } };
    if (b.amountRaw === LEND_WITHDRAW_ALL) {
      if (b.kind !== "withdraw") return { status: 400, body: { error: "invalid_amount" } };
    } else {
      if (typeof b.amountRaw !== "string" || !/^[1-9][0-9]{0,19}$/.test(b.amountRaw)) return { status: 400, body: { error: "invalid_amount" } };
      const amount = BigInt(b.amountRaw);
      if (amount < LEND_MIN_AMOUNT_RAW || amount > LEND_MAX_AMOUNT_RAW) return { status: 400, body: { error: "invalid_amount" } };
    }
    if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return { status: 400, body: { error: "invalid_wallet" } };
    if (typeof b.signedTransaction !== "string" || b.signedTransaction.length > MAX_SIGNED_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.signedTransaction)) {
      return { status: 400, body: { error: "invalid_transaction" } };
    }

    let tx: VersionedTransaction;
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(Buffer.from(b.signedTransaction, "base64"));
      tx = VersionedTransaction.deserialize(bytes);
    } catch {
      return { status: 400, body: { error: "invalid_transaction" } };
    }
    // One signer, present, and it is the wallet named — the fee payer.
    if (tx.message.header.numRequiredSignatures !== 1 || tx.signatures.length !== 1) return { status: 422, body: { error: "wrong_signer" } };
    if (tx.message.staticAccountKeys[0]?.toBase58() !== b.walletPublicKey) return { status: 422, body: { error: "wrong_signer" } };
    if (tx.signatures[0].every((x) => x === 0)) return { status: 422, body: { error: "not_signed" } };
    // The same rule set the plan passed, on the bytes that will be sent.
    const check = verifyKaminoLendTransaction(b.signedTransaction, { kind: b.kind, walletPublicKey: b.walletPublicKey, amountRaw: b.amountRaw as string });
    if (!check.ok) return { status: 422, body: { error: "not_allowed" } };

    if (deps.rpc == null) return { status: 503, body: { error: "unavailable" } };
    let sent: Awaited<ReturnType<LendSubmitRpc["sendSigned"]>>;
    try {
      sent = await deps.rpc.sendSigned(bytes);
    } catch {
      return { status: 503, body: { error: "unavailable" } };
    }
    if (sent.ok) return { status: 200, body: { signature: sent.signature } };
    if (sent.reason === "unavailable") return { status: 503, body: { error: "unavailable" } };
    return { status: 422, body: { error: sent.reason } };
  };
}
