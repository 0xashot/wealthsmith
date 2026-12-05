/**
 * lendSubmit.fixtures — the wallet SIGNS, our server SENDS (2026-12-04). Phantom's guidance for its "This dApp could
 * be malicious" warning: sign with `signTransaction`, submit through your own RPC with preflight on. Held here:
 *
 *   LSUB-1  the route is behind the lend kill switch and refuses malformed requests;
 *   LSUB-2  only a signed transaction whose ONE signer is the wallet named is accepted;
 *   LSUB-3  the signed bytes must pass the same Kamino rule set as the plan — the route relays nothing else;
 *   LSUB-4  what the RPC says is passed on honestly: sent, refused by preflight, expired, or unavailable;
 *   LSUB-5  the client maps every answer to one the flow understands, and checks the signature's shape;
 *   LSUB-6  REVERTED 2026-12-05: the wallet signs AND sends again (sign-only made Phantom block the request on
 *           app.wealthsmith.ai); the sign-only path stays behind LEND_SIGN_ONLY = false, the route stays wired.
 *
 * The transactions are the gallery's REAL unsigned Kamino transactions (captured read-only), with a dummy signature
 * written into the empty slot: the rule set reads the message, and the stubbed RPC never sends anything.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { createLendSubmitHandler, type LendSubmitRpc } from "../../server/lendExecution/lendSubmitHandler";
import { submitSignedLendTransaction } from "../lendExecution/lendExecutionClient";
import { WALKTHROUGH_LEND_DEPOSIT, WALKTHROUGH_LEND_WITHDRAW, WALKTHROUGH_LEND_WITHDRAW_ALL } from "../../pages/lendWalkthroughTransactions";

const on = (k: string) => (k === "LEND_EXECUTION_ENABLED" ? "true" : undefined);
const off = () => undefined;
const SIG = "5".repeat(88);

/** The unsigned transaction with a non-zero dummy signature in its one slot. */
function signedCopy(unsignedBase64: string): string {
  const tx = VersionedTransaction.deserialize(Buffer.from(unsignedBase64, "base64"));
  tx.signatures[0] = new Uint8Array(64).fill(7);
  return Buffer.from(tx.serialize()).toString("base64");
}

export async function runLendSubmitFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const sent: Uint8Array[] = [];
  const rpc = (answer: Awaited<ReturnType<LendSubmitRpc["sendSigned"]>>): LendSubmitRpc => ({ sendSigned: async (b) => { sent.push(b); return answer; } });
  const D = WALKTHROUGH_LEND_DEPOSIT, W = WALKTHROUGH_LEND_WITHDRAW, A = WALKTHROUGH_LEND_WITHDRAW_ALL;
  const body = (over: Record<string, unknown> = {}) => ({ kind: D.kind, amountRaw: D.amountRaw, walletPublicKey: D.wallet, signedTransaction: signedCopy(D.unsignedTransaction), ...over });

  add("LSUB-1: the submit route is behind the lend kill switch and refuses malformed requests", await (async () => {
    const h = createLendSubmitHandler({ env: on, rpc: rpc({ ok: true, signature: SIG }) });
    const disabled = await createLendSubmitHandler({ env: off, rpc: rpc({ ok: true, signature: SIG }) })({ method: "POST", body: body() });
    const bad = await Promise.all([
      h({ method: "GET", body: body() }),
      h({ method: "POST", body: body({ kind: "stake" }) }),
      h({ method: "POST", body: body({ amountRaw: "0" }) }),
      h({ method: "POST", body: body({ kind: "deposit", amountRaw: "all" }) }),
      h({ method: "POST", body: body({ walletPublicKey: "not-a-key" }) }),
      h({ method: "POST", body: body({ signedTransaction: "%%%" }) }),
      h({ method: "POST", body: body({ signedTransaction: "A".repeat(2000) }) }),
    ]);
    return disabled.status === 503 && disabled.body && "error" in disabled.body && disabled.body.error === "execution_disabled" &&
      bad.map((r) => r.status).join() === "405,400,400,400,400,400,400" && sent.length === 0;
  })(), "switch and shape");

  add("LSUB-2: only a SIGNED transaction whose one signer is the wallet named is accepted", await (async () => {
    const h = createLendSubmitHandler({ env: on, rpc: rpc({ ok: true, signature: SIG }) });
    const unsigned = await h({ method: "POST", body: body({ signedTransaction: D.unsignedTransaction }) });
    const otherWallet = await h({ method: "POST", body: body({ walletPublicKey: "B4JuwTh6FHXymARgEAae3untoqB5ewdc3r5K2Em2LSh" }) });
    const err = (r: { body: unknown }) => (r.body as { error?: string }).error;
    return unsigned.status === 422 && err(unsigned) === "not_signed" && otherWallet.status === 422 && err(otherWallet) === "wrong_signer" && sent.length === 0;
  })(), "signer");

  add("LSUB-3: the signed bytes must pass the same Kamino rule set as the plan — a different amount or kind is refused, unsent", await (async () => {
    const h = createLendSubmitHandler({ env: on, rpc: rpc({ ok: true, signature: SIG }) });
    const wrongAmount = await h({ method: "POST", body: body({ amountRaw: "2500001" }) });
    const wrongKind = await h({ method: "POST", body: body({ kind: "withdraw" }) });
    const err = (r: { body: unknown }) => (r.body as { error?: string }).error;
    const before = sent.length;
    // The three real transactions, each as asked: deposit 2.5, withdraw 3, withdraw everything ("all").
    const ok = await Promise.all([
      h({ method: "POST", body: body() }),
      h({ method: "POST", body: { kind: W.kind, amountRaw: W.amountRaw, walletPublicKey: W.wallet, signedTransaction: signedCopy(W.unsignedTransaction) } }),
      h({ method: "POST", body: { kind: A.kind, amountRaw: "all", walletPublicKey: A.wallet, signedTransaction: signedCopy(A.unsignedTransaction) } }),
    ]);
    const exact = Buffer.from(sent[before] ?? []).toString("base64") === signedCopy(D.unsignedTransaction);
    return wrongAmount.status === 422 && err(wrongAmount) === "not_allowed" && wrongKind.status === 422 && err(wrongKind) === "not_allowed" &&
      ok.every((r) => r.status === 200 && (r.body as { signature?: string }).signature === SIG) && sent.length === before + 3 && exact;
  })(), "rule set");

  add("LSUB-4: the RPC's answer is passed on honestly — refused by preflight, expired, unavailable, or no RPC at all", await (async () => {
    const ask = async (r: LendSubmitRpc | null) => createLendSubmitHandler({ env: on, rpc: r })({ method: "POST", body: body() });
    const rejected = await ask(rpc({ ok: false, reason: "rejected" }));
    const expired = await ask(rpc({ ok: false, reason: "expired" }));
    const down = await ask(rpc({ ok: false, reason: "unavailable" }));
    const threw = await ask({ sendSigned: async () => { throw new Error("socket hang up"); } });
    const none = await ask(null);
    const pair = (r: { status: number; body: unknown }) => `${r.status}:${(r.body as { error?: string }).error}`;
    return [rejected, expired, down, threw, none].map(pair).join() === "422:rejected,422:expired,503:unavailable,503:unavailable,503:unavailable";
  })(), "rpc answers");

  add("LSUB-5: the client maps every answer, and accepts only a signature-shaped signature", await (async () => {
    const stub = (status: number, json: unknown) => (async () => ({ ok: status >= 200 && status < 300, status, json: async () => json })) as unknown as typeof fetch;
    const req = { kind: "deposit" as const, amountRaw: "1000000", walletPublicKey: D.wallet, signedTransaction: "AA==" };
    const r = async (status: number, json: unknown) => submitSignedLendTransaction(req, { fetchImpl: stub(status, json), apiBase: "" });
    const results = await Promise.all([
      r(200, { signature: SIG }), r(200, { signature: "nope" }), r(422, { error: "rejected" }), r(422, { error: "expired" }),
      r(422, { error: "wrong_signer" }), r(503, { error: "execution_disabled" }), r(503, { error: "unavailable" }),
      submitSignedLendTransaction(req, { fetchImpl: (async () => { throw new Error("offline"); }) as unknown as typeof fetch, apiBase: "" }),
    ]);
    const s = results.map((x) => (x.ok ? "ok" : x.error)).join();
    return s === "ok,unavailable,rejected,expired,not_allowed,disabled,unavailable,unavailable";
  })(), "client");

  add("LSUB-6: the wallet signs AND sends (sign-only is kept but OFF — it made Phantom block the request, 2026-12-05); the local server still routes /submit", (() => {
    const sub = readFileSync(join(root, "components/lend/useWalletLendSubmitter.ts"), "utf8");
    const server = readFileSync(join(root, "server/swapExecution/executionServer.ts"), "utf8");
    return /const LEND_SIGN_ONLY: boolean = false;/.test(sub) && /if \(LEND_SIGN_ONLY && signTransaction\) \{/.test(sub) &&
      /submitSignedLendTransaction\(\{/.test(sub) && /await sendTransaction\(transaction, connection, \{ skipPreflight: false/.test(sub) &&
      /isLendSubmit \? await lendSubmitHandler\(/.test(server) && /startsWith\("\/api\/lend-execute\/submit"\)/.test(server);
  })(), "wiring");

  return checks;
}
