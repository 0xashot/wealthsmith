/**
 * kaminoScopeRefresh.fixtures — Kamino's price refresh in our Kamino transactions (2026-12-07). Kamino's own app sends
 * a Scope "RefreshPriceList" first in a deposit; ours did not, and it was the one difference left after Phantom passed
 * our staking on the same domain while flagging our Kamino deposit. Held here:
 *
 *   KS-1  the rule set accepts Kamino's instructions with ONE refresh in front — the real one Scope's SDK built today;
 *   KS-2  and refuses a refresh that is not exactly that: another price account, an account of the user's, a second
 *         refresh, malformed token ids, another instruction under Scope's program;
 *   KS-3  the builder puts it first (after the compute budget), the compiled bytes pass the browser's own check with
 *         no RPC, and the refresh's checked accounts are static;
 *   KS-4  a refresh that cannot be had, or one our rule set refuses, never blocks a build: exactly the old transaction;
 *   KS-5  wiring: the server builds it from the reserve's OWN price chain, only for the pinned price account, with no
 *         signer; the server bundle loads Scope's SDK from node_modules.
 *   KS-6  the completed screen says what was asked when only Kamino's rounding differs ("1 USDC", not "0.999999") —
 *         the first deposit with the refresh took 999,999 raw of 1,000,000 (2026-12-07); anything more shows as is.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import {
  KAMINO_USDC_SCOPE_PRICES, SCOPE_PROGRAM_ID, SYSVAR_INSTRUCTIONS_ID, decodeKaminoLendTransaction, kaminoLendStaticAccounts,
  verifyKaminoLendInstructions, verifyKaminoLendTransaction, type LendInstruction, type LendStructuralResult,
} from "../lendExecution/kaminoLendVerification";
import { lendSettledDisplayRaw } from "../lendExecution/lendFlow";
import { buildKaminoLendTransaction, type KaminoLendBuildRpc, type KaminoScopeRefresh } from "../../server/lendExecution/kaminoLendClient";
import { REAL_KAMINO_DEPOSIT_EXISTING, REAL_KAMINO_WITHDRAW_EXISTING, type RealKaminoInstructionSet } from "./realKaminoLendInstructions";

const BLOCKHASH = "11111111111111111111111111111111";
const NOW = Date.parse("2026-12-07T10:00:00.000Z");
const WALLET = REAL_KAMINO_DEPOSIT_EXISTING.wallet;
const USDC_ACCOUNT = "GGWrXkRRSmC3GKewoc7FigdMif3W4JNhsUaW4EC6xzw";

/** The refresh Scope's SDK built on 2026-12-07 for the approved USDC reserve (price chain [13], TWAP chain [456]). */
const REAL_REFRESH: KaminoScopeRefresh = {
  programId: SCOPE_PROGRAM_ID,
  data: Uint8Array.from(Buffer.from("53bacf83cbfec682020000000d00c801", "hex")),
  accounts: [
    { address: KAMINO_USDC_SCOPE_PRICES, writable: true },
    { address: "4zh6bmb77qX2CL7t5AJYCqa6YqFafbz3QJNeFvZjLowg", writable: false },
    { address: "6L6vUts9tYqxHVUCEFVc2mzZw6yxMn8C6a44cp5ga7e9", writable: true },
    { address: SYSVAR_INSTRUCTIONS_ID, writable: false },
    { address: SCOPE_PROGRAM_ID, writable: false },
    { address: SCOPE_PROGRAM_ID, writable: false },
  ],
};
const asIx = (r: KaminoScopeRefresh): LendInstruction => ({ programId: r.programId, data: r.data, accounts: r.accounts.map((a) => ({ address: a.address, signer: false })) });
const normalize = (set: RealKaminoInstructionSet): LendInstruction[] => set.instructions.map((ix) => ({
  programId: ix.programAddress,
  data: Uint8Array.from(Buffer.from(ix.data, "base64")),
  accounts: ix.accounts.map((a) => ({ address: a.address, signer: a.role.endsWith("SIGNER") })),
}));
const expect = (set: RealKaminoInstructionSet) => ({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw });
const reason = (r: LendStructuralResult) => (r.ok ? "ok" : r.reason);
/** Kamino's instructions with the refresh after the compute budget, as the builder places it. */
const withRefresh = (set: RealKaminoInstructionSet, refresh: LendInstruction | LendInstruction[]): LendInstruction[] => {
  const ixs = normalize(set);
  const at = ixs.findIndex((ix) => ix.programId !== "ComputeBudget111111111111111111111111111111");
  ixs.splice(at, 0, ...(Array.isArray(refresh) ? refresh : [refresh]));
  return ixs;
};

function kaminoFetch(set: RealKaminoInstructionSet): typeof fetch {
  return (async () => ({ status: 200, json: async () => ({ instructions: set.instructions, lutsByAddress: { [set.lookupTable.address]: set.lookupTable.addresses } }) })) as unknown as typeof fetch;
}
function rpc(set: RealKaminoInstructionSet, scopeRefresh?: KaminoLendBuildRpc["scopeRefresh"]): KaminoLendBuildRpc {
  return {
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 1234 }),
    getLookupTable: async (address) => (address === set.lookupTable.address ? { addresses: set.lookupTable.addresses } : null),
    ...(scopeRefresh ? { scopeRefresh } : {}),
  };
}
const build = (set: RealKaminoInstructionSet, scopeRefresh?: KaminoLendBuildRpc["scopeRefresh"]) =>
  buildKaminoLendTransaction({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw }, { rpc: rpc(set, scopeRefresh), fetchImpl: kaminoFetch(set), now: () => NOW });

export async function runKaminoScopeRefreshFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const refresh = asIx(REAL_REFRESH);

  add("KS-1: the rule set accepts Kamino's instructions with ONE price refresh in front — the real one", (() =>
    reason(verifyKaminoLendInstructions(withRefresh(REAL_KAMINO_DEPOSIT_EXISTING, refresh), expect(REAL_KAMINO_DEPOSIT_EXISTING))) === "ok" &&
    reason(verifyKaminoLendInstructions(withRefresh(REAL_KAMINO_WITHDRAW_EXISTING, refresh), expect(REAL_KAMINO_WITHDRAW_EXISTING))) === "ok" &&
    // Still exactly as before without it.
    reason(verifyKaminoLendInstructions(normalize(REAL_KAMINO_DEPOSIT_EXISTING), expect(REAL_KAMINO_DEPOSIT_EXISTING))) === "ok"
  )(), "accepted");

  add("KS-2: anything but that one refresh is refused — another price account, a user account, two, bad ids, another Scope call", (() => {
    const e = expect(REAL_KAMINO_DEPOSIT_EXISTING);
    const variant = (change: (ix: LendInstruction) => LendInstruction) => reason(verifyKaminoLendInstructions(withRefresh(REAL_KAMINO_DEPOSIT_EXISTING, change(refresh)), e));
    const at = (i: number, address: string) => (ix: LendInstruction) => ({ ...ix, accounts: ix.accounts.map((a, k) => (k === i ? { ...a, address } : a)) });
    const data = (hexData: string) => (ix: LendInstruction) => ({ ...ix, data: Uint8Array.from(Buffer.from(hexData, "hex")) });
    const plus = (address: string) => (ix: LendInstruction) => ({ ...ix, accounts: [...ix.accounts, { address, signer: false }] });
    return [
      variant(at(0, "4zh6bmb77qX2CL7t5AJYCqa6YqFafbz3QJNeFvZjLowg")), // another price account
      variant(at(3, "SysvarRent111111111111111111111111111111111")), // not the instructions sysvar
      variant(plus(WALLET)), // the wallet itself
      variant(plus(USDC_ACCOUNT)), // the wallet's USDC
      variant(data("53bacf83cbfec68200000000")), // no token ids
      variant(data("53bacf83cbfec682090000000100020003000400050006000700080009")), // nine ids
      variant(data("53bacf83cbfec682020000000d00")), // says two, carries one
      variant(data("0000000000000000010000000d00")), // another Scope instruction
    ].every((r) => r === "price_refresh_mismatch") &&
      reason(verifyKaminoLendInstructions(withRefresh(REAL_KAMINO_DEPOSIT_EXISTING, [refresh, refresh]), e)) === "price_refresh_mismatch" &&
      // A signer inside it is refused as any foreign signer is.
      reason(verifyKaminoLendInstructions(withRefresh(REAL_KAMINO_DEPOSIT_EXISTING, { ...refresh, accounts: [...refresh.accounts, { address: "4zh6bmb77qX2CL7t5AJYCqa6YqFafbz3QJNeFvZjLowg", signer: true }] }), e)) === "signer_mismatch";
  })(), "refused");

  const built = await build(REAL_KAMINO_DEPOSIT_EXISTING, async () => REAL_REFRESH);
  add("KS-3: the builder puts it first (after the compute budget); the bytes pass the browser's own check with no RPC", (() => {
    if (built.kind !== "built") return false;
    const decoded = decodeKaminoLendTransaction(built.unsignedTransaction);
    if (!decoded.ok) return false;
    const programs = decoded.instructions.map((ix) => ix.programId);
    const firstNonBudget = programs.findIndex((p) => p !== "ComputeBudget111111111111111111111111111111");
    const staticKeys = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(built.unsignedTransaction, "base64"))).message.staticAccountKeys.map((k) => k.toBase58());
    const scopeIx = decoded.instructions[firstNonBudget];
    return programs[firstNonBudget] === SCOPE_PROGRAM_ID && programs.filter((p) => p === SCOPE_PROGRAM_ID).length === 1 &&
      Buffer.from(scopeIx.data).toString("hex") === "53bacf83cbfec682020000000d00c801" &&
      scopeIx.accounts[0].address === KAMINO_USDC_SCOPE_PRICES && scopeIx.accounts[3].address === SYSVAR_INSTRUCTIONS_ID &&
      verifyKaminoLendTransaction(built.unsignedTransaction, expect(REAL_KAMINO_DEPOSIT_EXISTING)).ok &&
      (kaminoLendStaticAccounts(WALLET) ?? []).every((a) => staticKeys.includes(a));
  })(), "built with refresh");

  const plain = await build(REAL_KAMINO_DEPOSIT_EXISTING);
  const threw = await build(REAL_KAMINO_DEPOSIT_EXISTING, async () => { throw new Error("rpc down"); });
  const none = await build(REAL_KAMINO_DEPOSIT_EXISTING, async () => null);
  const wrong = await build(REAL_KAMINO_DEPOSIT_EXISTING, async () => ({ ...REAL_REFRESH, accounts: [{ address: "4zh6bmb77qX2CL7t5AJYCqa6YqFafbz3QJNeFvZjLowg", writable: true }, ...REAL_REFRESH.accounts.slice(1)] }));
  add("KS-4: a refresh that cannot be had — or that the rule set refuses — never blocks a build: the old transaction, exactly", (() => {
    if (plain.kind !== "built") return false;
    const noScope = (r: typeof plain) => r.kind === "built" && (() => {
      const d = decodeKaminoLendTransaction(r.unsignedTransaction);
      return d.ok && !d.instructions.some((ix) => ix.programId === SCOPE_PROGRAM_ID);
    })();
    return noScope(plain) && [threw, none, wrong].every((r) => r.kind === "built" && r.unsignedTransaction === plain.unsignedTransaction);
  })(), "fallback");

  add("KS-5: wiring — built from the reserve's own price chain, only for the pinned price account, no signer; bundle loads Scope's SDK", (() => {
    const root = join(process.cwd(), "src");
    const rpcSrc = readFileSync(join(root, "server/lendExecution/connectionLendRpc.ts"), "utf8");
    const bundle = readFileSync(join(process.cwd(), "scripts/build-swap-server.mjs"), "utf8");
    return /klend\.Reserve\.fetch\(rpc, kit\.address\(POSITION_IDENTITY\.reserveAddress\)\)/.test(rpcSrc) &&
      /if \(sc == null \|\| String\(sc\.priceFeed\) !== KAMINO_USDC_SCOPE_PRICES\) return null;/.test(rpcSrc) &&
      /\[\.\.\.sc\.priceChain, \.\.\.sc\.twapChain\]/.test(rpcSrc) && /if \(accounts\.some\(\(a: \{ role: number \}\) => a\.role >= 2\)\) return null;/.test(rpcSrc) &&
      /async scopeRefresh\(\) \{\s*return buildScopeRefresh\(connection\.rpcEndpoint\);/.test(rpcSrc) &&
      /"@kamino-finance\/scope-sdk"\]/.test(bundle);
  })(), "wiring");

  add("KS-6: the completed screen says what was asked when only Kamino's rounding differs — never hides a real shortfall", (() => {
    const p = (kind: "deposit" | "withdraw", asked: string, moved: string, withdrawAll = false) =>
      lendSettledDisplayRaw({ terms: { amountRaw: asked, withdrawAll } as never, verification: { simulatedAssetDeltaRaw: kind === "deposit" ? `-${moved}` : moved } as never });
    return p("deposit", "1000000", "999999") === "1000000" && p("deposit", "1000000", "999998") === "1000000" &&
      p("deposit", "1000000", "999997") === "999997" && p("deposit", "1000000", "1000000") === "1000000" &&
      p("withdraw", "1000000", "1000001") === "1000000" && p("withdraw", "1000000", "1000005") === "1000005" &&
      p("withdraw", "2000000000", "2000123456", true) === "2000123456";
  })(), "settled figure");

  return checks;
}
