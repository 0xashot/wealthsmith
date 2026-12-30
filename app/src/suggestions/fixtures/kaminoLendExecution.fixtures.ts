/**
 * In-app Kamino deposit / withdraw — the SERVER lane and the rule set. Held here:
 *
 *   1. the rule set a Kamino lend transaction must pass — on real captured instruction sets and on
 *      tampered copies of them;
 *   2. the server builder — what it asks Kamino for, what it compiles, and what it refuses;
 *   3. the judgement of simulated balances;
 *   4. the execute route — off by default, the caller never chooses the destination.
 *
 * Offline: Kamino and the RPC are stubbed; the rule set and the compiler run for real on real instructions.
 */
import { VersionedTransaction } from "@solana/web3.js";
import { POSITION_IDENTITY } from "../klendDirectLendingPosition";
import { associatedTokenAddress } from "../swapExecution/executionVerification";
import {
  KAMINO_LEND_ALLOWED_PROGRAM_IDS,
  KAMINO_LEND_INSTRUCTION,
  KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE,
  KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES,
  decodeKaminoLendTransaction,
  kaminoLendNetworkFeeLamports,
  kaminoLendStaticAccounts,
  kaminoObligationAddress,
  verifyKaminoLendInstructions,
  verifyKaminoLendTransaction,
  type LendInstruction,
  type LendStructuralResult,
} from "../lendExecution/kaminoLendVerification";
import { LEND_MAX_RENT_REFUND_LAMPORTS, LEND_WITHDRAW_MIN_RAW, judgeLendEffect, kaminoWithdrawableRaw, rawToDecimalString } from "../lendExecution/lendExecutionContracts";
import {
  rightSizedComputeBudget,
  KAMINO_WITHDRAW_ALL_AMOUNT,
  KAMINO_LEND_COMPUTE_UNIT_PRICE,
  KAMINO_TRANSACTIONS_API_BASE,
  SOLANA_MAX_TRANSACTION_BYTES,
  buildKaminoLendTransaction,
  parseKaminoInstructionResponse,
  type KaminoLendBuildRpc,
} from "../../server/lendExecution/kaminoLendClient";
import { LEND_MAX_SOL_COST_LAMPORTS, judgeLendBalances, type LendSimulationRpc } from "../../server/lendExecution/lendPlanVerification";
import { LEND_EXECUTION_ENABLED_KEY, createLendExecuteHandler } from "../../server/lendExecution/lendExecutionHandler";
import {
  REAL_KAMINO_DEPOSIT_EXISTING,
  REAL_KAMINO_DEPOSIT_FIRST_TIME,
  REAL_KAMINO_WITHDRAW_ALL,
  REAL_KAMINO_WITHDRAW_EXISTING,
  type RealKaminoInstructionSet,
} from "./realKaminoLendInstructions";
import { fetchLendExecutionPlan, validateLendPlanShape, type LendExecutionClientResult } from "../lendExecution/lendExecutionClient";
import { lendEventForTransition, lendEventPropertyValues, type LendEvent, type LendTransitionContext } from "../lendExecution/lendEvents";
import { LEND_FLOW_INITIAL, deriveLendEntry, formatSolFromLamports, lamportsToUsd, lendOffersReview, lendOffersRetry, lendReachedChain, reduceLendFlow, resolveLendPlan, sameShownLendTerms, type LendFlowEvent, type LendFlowState } from "../lendExecution/lendFlow";
import { stakeFailureCopy } from "../../state/approvedCopy";
import type { LendExecutionPlan } from "../lendExecution/lendExecutionContracts";
import { LEND_CARD_REVIEW_LABEL, LEND_REFRESH_LABEL, LEND_RETRY_LABEL, lendWithdrawAllText, LEND_SETUP_INFO, LEND_SETUP_LABEL, lendCompleteNote, lendCompleteTitle, lendContinueLabel, lendFailureCopy, lendSubpageTitle, type LendFailureCopyKey } from "../../state/approvedCopy";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { LEND_STATES, buildKaminoRebalanceWalkthroughRail, walkthroughLendPlan } from "../../pages/lendWalkthroughFixtures";
import { WALKTHROUGH_LEND_WITHDRAW_REBALANCE } from "../../pages/lendWalkthroughTransactions";
import { REBALANCE_SUGGESTION_ID } from "../rebalanceSuggestion";
import { buildLendDepositReview, buildLendWithdrawReview, depositAmountRawFromExcess, lendApyText, withdrawAmountRawFromSuggestion } from "../lendExecution/lendReviewModels";
import { WALKTHROUGH_KAMINO_ROW } from "../../pages/lendWalkthroughFixtures";
import { DIRECT_USDC_LENDING_CARD_COPY } from "../directUsdcLendingSuggestionCard";
import type { FixtureCheck } from "./fixtureCheck";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const OTHER_WALLET = REAL_KAMINO_DEPOSIT_FIRST_TIME.wallet;
const BLOCKHASH = SYSTEM_PROGRAM; // any 32-byte value decodes as a blockhash

const normalize = (set: RealKaminoInstructionSet): LendInstruction[] =>
  set.instructions.map((ix) => ({
    programId: ix.programAddress,
    data: Uint8Array.from(Buffer.from(ix.data, "base64")),
    accounts: ix.accounts.map((a) => ({ address: a.address, signer: a.role.endsWith("SIGNER") })),
  }));
const expect = (set: RealKaminoInstructionSet, over: Partial<{ amountRaw: string; walletPublicKey: string; kind: "deposit" | "withdraw" }> = {}) =>
  ({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw, ...over });
const reason = (r: LendStructuralResult) => (r.ok ? "ok" : r.reason);
const hexOf = (ix: LendInstruction) => Buffer.from(ix.data.slice(0, 8)).toString("hex");
const actionIndex = (ixs: LendInstruction[]) => ixs.findIndex((ix) => hexOf(ix) === KAMINO_LEND_INSTRUCTION.deposit || hexOf(ix) === KAMINO_LEND_INSTRUCTION.withdraw);
/** A copy with one instruction changed. */
function withIx(ixs: LendInstruction[], index: number, change: (ix: LendInstruction) => LendInstruction): LendInstruction[] {
  return ixs.map((ix, i) => (i === index ? change({ ...ix, data: Uint8Array.from(ix.data), accounts: ix.accounts.map((a) => ({ ...a })) }) : ix));
}
const setAccount = (index: number, address: string | null) => (ix: LendInstruction): LendInstruction => {
  ix.accounts[index] = { ...ix.accounts[index], address };
  return ix;
};
function u64(value: bigint): Uint8Array {
  const out = new Uint8Array(8);
  let v = value;
  for (let i = 0; i < 8; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

/** Kamino, stubbed: answers with a captured instruction set and records what it was asked. */
function kaminoStub(set: RealKaminoInstructionSet | { status: number; body: unknown }) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchImpl = (async (url: unknown, init?: { body?: unknown }) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    if ("status" in set) return { status: set.status, json: async () => set.body };
    return { status: 200, json: async () => ({ instructions: set.instructions, lutsByAddress: { [set.lookupTable.address]: set.lookupTable.addresses } }) };
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}
function rpcStub(set: RealKaminoInstructionSet, over: Partial<KaminoLendBuildRpc & LendSimulationRpc> = {}): KaminoLendBuildRpc & LendSimulationRpc {
  return {
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 1234 }),
    getLookupTable: async (address) => (address === set.lookupTable.address ? { addresses: set.lookupTable.addresses } : null),
    getBalances: async () => ({ lamports: 1_000_000_000n, tokenRaw: 50_000_000n }),
    simulate: async () => ({ err: null, lamports: 1_000_000_000n - 15_000n, tokenRaw: 50_000_000n + (set.amountRaw === "all" ? 15_496_370_000n : set.kind === "deposit" ? -BigInt(set.amountRaw) : BigInt(set.amountRaw)) }),
    ...over,
  };
}
const NOW = Date.parse("2026-11-28T10:00:00.000Z");

export async function runKaminoLendExecutionFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  const dep = normalize(REAL_KAMINO_DEPOSIT_EXISTING);
  const first = normalize(REAL_KAMINO_DEPOSIT_FIRST_TIME);
  const wd = normalize(REAL_KAMINO_WITHDRAW_EXISTING);
  const depAction = actionIndex(dep);

  add("KL-1: the rule set accepts the three real instruction sets — and knows a first deposit from a later one", (() => {
    const a = verifyKaminoLendInstructions(dep, expect(REAL_KAMINO_DEPOSIT_EXISTING));
    const b = verifyKaminoLendInstructions(first, expect(REAL_KAMINO_DEPOSIT_FIRST_TIME));
    const c = verifyKaminoLendInstructions(wd, expect(REAL_KAMINO_WITHDRAW_EXISTING));
    return a.ok && !a.firstTimeSetup && a.receiptAmountRaw === null && b.ok && b.firstTimeSetup && c.ok && !c.firstTimeSetup &&
      c.receiptAmountRaw !== null && BigInt(c.receiptAmountRaw) > 0n && BigInt(c.receiptAmountRaw) < BigInt(REAL_KAMINO_WITHDRAW_EXISTING.amountRaw);
  })(), "real instructions pass");

  add("KL-2: a deposit must carry exactly the amount shown, for the wallet that asked", (() => {
    const otherAmount = reason(verifyKaminoLendInstructions(dep, expect(REAL_KAMINO_DEPOSIT_EXISTING, { amountRaw: "2500001" })));
    const otherWallet = reason(verifyKaminoLendInstructions(dep, expect(REAL_KAMINO_DEPOSIT_EXISTING, { walletPublicKey: OTHER_WALLET })));
    const askedWithdraw = reason(verifyKaminoLendInstructions(dep, expect(REAL_KAMINO_DEPOSIT_EXISTING, { kind: "withdraw" })));
    return otherAmount === "amount_mismatch" && otherWallet === "signer_mismatch" && askedWithdraw === "klend_instruction_not_allowed";
  })(), "amount, wallet and action are bound");

  add("KL-3: the deposit is bound to the approved market and reserve and to the wallet's own accounts", (() => {
    const e = expect(REAL_KAMINO_DEPOSIT_EXISTING);
    const r = (index: number, address: string | null) => reason(verifyKaminoLendInstructions(withIx(dep, depAction, setAccount(index, address)), e));
    return r(1, kaminoObligationAddress(OTHER_WALLET)) === "account_mismatch" && // someone else's Kamino account
      r(2, OTHER_WALLET) === "account_mismatch" && // another market
      r(4, POSITION_IDENTITY.cTokenMint) === "account_mismatch" && // another reserve
      r(5, POSITION_IDENTITY.cTokenMint) === "account_mismatch" && // another token
      r(9, associatedTokenAddress(OTHER_WALLET, POSITION_IDENTITY.liquidityMint)) === "account_mismatch" && // someone else's USDC account
      r(4, null) === "account_mismatch"; // table-loaded, so unreadable without an RPC — never a pass
  })(), "six account positions");

  add("KL-4: nothing rides along — unknown Kamino instructions, other programs, second actions and extra signers all fail", (() => {
    const e = expect(REAL_KAMINO_DEPOSIT_EXISTING);
    const v = (ixs: LendInstruction[]) => reason(verifyKaminoLendInstructions(ixs, e));
    const borrow: LendInstruction = { programId: POSITION_IDENTITY.klendProgram, data: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, ...u64(1_000_000n)]), accounts: dep[depAction].accounts };
    const transfer: LendInstruction = { programId: SYSTEM_PROGRAM, data: Uint8Array.from([2, 0, 0, 0, ...u64(5_000n)]), accounts: [{ address: e.walletPublicKey, signer: true }, { address: OTHER_WALLET, signer: false }] };
    const coSigned = withIx(dep, depAction, (ix) => { ix.accounts[3] = { address: OTHER_WALLET, signer: true }; return ix; });
    const noAction = dep.filter((_, i) => i !== depAction);
    return v([...dep, borrow]) === "klend_instruction_not_allowed" && v([...dep, transfer]) === "program_not_allowed" &&
      v([...dep, dep[depAction]]) === "action_count" && v(noAction) === "action_count" && v(coSigned) === "signer_mismatch" &&
      v([...dep, wd[actionIndex(wd)]]) === "klend_instruction_not_allowed";
  })(), "allow-lists hold");

  add("KL-5: setup steps are bound too — the fee ceiling, the wallet's own USDC account, and account opening only with a deposit", (() => {
    const e = expect(REAL_KAMINO_DEPOSIT_EXISTING);
    const price = (microLamports: bigint): LendInstruction => ({ programId: "ComputeBudget111111111111111111111111111111", data: Uint8Array.from([3, ...u64(microLamports)]), accounts: [] });
    const atCeiling = reason(verifyKaminoLendInstructions([price(BigInt(KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE)), ...dep], e));
    const overCeiling = reason(verifyKaminoLendInstructions([price(BigInt(KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE) + 1n), ...dep], e));
    const twoPrices = reason(verifyKaminoLendInstructions([price(1n), price(1n), ...dep], e));
    const ataIndex = dep.findIndex((ix) => ix.programId === "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
    const otherMint = reason(verifyKaminoLendInstructions(withIx(dep, ataIndex, setAccount(3, POSITION_IDENTITY.cTokenMint)), e));
    const forSomeoneElse = reason(verifyKaminoLendInstructions(withIx(dep, ataIndex, setAccount(2, OTHER_WALLET)), e));
    // The first-time set's table creation and account opening, moved onto the wrong transactions.
    const tableIx = first.find((ix) => ix.programId === "AddressLookupTab1e1111111111111111111111111") as LendInstruction;
    const initObligation = first.find((ix) => hexOf(ix) === KAMINO_LEND_INSTRUCTION.initObligation) as LendInstruction;
    const strayTable = reason(verifyKaminoLendInstructions([...first.filter((ix) => hexOf(ix) !== KAMINO_LEND_INSTRUCTION.initUserMetadata)], expect(REAL_KAMINO_DEPOSIT_FIRST_TIME)));
    const twiceOpened = reason(verifyKaminoLendInstructions([...first, initObligation], expect(REAL_KAMINO_DEPOSIT_FIRST_TIME)));
    const openedForAnother = reason(verifyKaminoLendInstructions(first, expect(REAL_KAMINO_DEPOSIT_FIRST_TIME, { walletPublicKey: REAL_KAMINO_DEPOSIT_EXISTING.wallet })));
    return atCeiling === "ok" && overCeiling === "compute_budget_too_high" && twoPrices === "compute_budget_not_recognized" &&
      otherMint === "token_account_setup_mismatch" && forSomeoneElse === "token_account_setup_mismatch" &&
      strayTable === "lookup_table_setup_mismatch" && twiceOpened === "account_setup_incomplete" && openedForAnother === "signer_mismatch" && tableIx != null;
  })(), "setup instructions");

  add("KL-6: a withdrawal can never burn more receipt units than the USDC shown, and never opens an account", (() => {
    const e = expect(REAL_KAMINO_WITHDRAW_EXISTING);
    const index = actionIndex(wd);
    const burn = (amount: bigint) => reason(verifyKaminoLendInstructions(withIx(wd, index, (ix) => { ix.data.set(u64(amount), 8); return ix; }), e));
    const initObligation = first.find((ix) => hexOf(ix) === KAMINO_LEND_INSTRUCTION.initObligation) as LendInstruction;
    const rebound = withIx([initObligation], 0, (ix) => { ix.accounts[0].address = e.walletPublicKey; ix.accounts[1].address = e.walletPublicKey; ix.accounts[2].address = kaminoObligationAddress(e.walletPublicKey); return ix; });
    return burn(BigInt(e.amountRaw)) === "ok" && burn(BigInt(e.amountRaw) + 1n) === "amount_out_of_bounds" && burn(0n) === "amount_out_of_bounds" &&
      reason(verifyKaminoLendInstructions(wd, { ...e, kind: "deposit" })) === "klend_instruction_not_allowed" &&
      reason(verifyKaminoLendInstructions([...rebound, ...wd], e)) === "account_setup_incomplete";
  })(), "withdraw bounds");

  const builtDeposit = await (async () => {
    const kamino = kaminoStub(REAL_KAMINO_DEPOSIT_EXISTING);
    const built = await buildKaminoLendTransaction(
      { kind: "deposit", walletPublicKey: REAL_KAMINO_DEPOSIT_EXISTING.wallet, amountRaw: REAL_KAMINO_DEPOSIT_EXISTING.amountRaw },
      { rpc: rpcStub(REAL_KAMINO_DEPOSIT_EXISTING), fetchImpl: kamino.fetchImpl, now: () => NOW },
    );
    return { built, calls: kamino.calls };
  })();

  add("KL-7: the builder asks Kamino for the ONE approved reserve, with the amount in decimal USDC", (() => {
    const call = builtDeposit.calls[0];
    return builtDeposit.calls.length === 1 && call.url === `${KAMINO_TRANSACTIONS_API_BASE}/deposit-instructions` &&
      call.body.wallet === REAL_KAMINO_DEPOSIT_EXISTING.wallet && call.body.market === POSITION_IDENTITY.marketAddress &&
      call.body.reserve === POSITION_IDENTITY.reserveAddress && call.body.amount === "2.5" && Object.keys(call.body).length === 4;
  })(), "request shape");

  add("KL-8: what it compiles passes the app's own check with NO RPC — the checked accounts are static, a priority fee is set, one signer", (() => {
    const b = builtDeposit.built;
    if (b.kind !== "built") return false;
    const decoded = decodeKaminoLendTransaction(b.unsignedTransaction);
    if (!decoded.ok) return false;
    const tx = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(b.unsignedTransaction, "base64")));
    const staticKeys = tx.message.staticAccountKeys.map((k) => k.toBase58());
    const pinned = kaminoLendStaticAccounts(REAL_KAMINO_DEPOSIT_EXISTING.wallet) ?? [];
    const priceIx = decoded.instructions.filter((ix) => ix.programId === "ComputeBudget111111111111111111111111111111" && ix.data[0] === 3);
    const price = priceIx.length === 1 ? Buffer.from(priceIx[0].data).readBigUInt64LE(1) : -1n;
    const ok = verifyKaminoLendTransaction(b.unsignedTransaction, expect(REAL_KAMINO_DEPOSIT_EXISTING));
    const otherAmount = reason(verifyKaminoLendTransaction(b.unsignedTransaction, expect(REAL_KAMINO_DEPOSIT_EXISTING, { amountRaw: "9000000" })));
    const otherWallet = reason(verifyKaminoLendTransaction(b.unsignedTransaction, expect(REAL_KAMINO_DEPOSIT_EXISTING, { walletPublicKey: OTHER_WALLET })));
    // AMENDED 2026-12-07: 8 checked accounts — the 6, plus the price refresh's Scope price account and the instructions sysvar.
    return ok.ok && !ok.firstTimeSetup && pinned.length === 8 && pinned.every((p) => staticKeys.includes(p)) &&
      price === BigInt(KAMINO_LEND_COMPUTE_UNIT_PRICE) && decoded.requiredSignatures === 1 && decoded.feePayer === REAL_KAMINO_DEPOSIT_EXISTING.wallet &&
      decoded.lookupTableAddresses.join() === REAL_KAMINO_DEPOSIT_EXISTING.lookupTable.address && tx.message.recentBlockhash === BLOCKHASH &&
      b.lastValidBlockHeight === 1234 && b.builtAt === new Date(NOW).toISOString() &&
      otherAmount === "amount_mismatch" && otherWallet === "signer_mismatch" &&
      reason(verifyKaminoLendTransaction("AAAA", expect(REAL_KAMINO_DEPOSIT_EXISTING))) === "undecodable";
  })(), "compiled transaction");

  add("KL-9: a first deposit and a withdrawal compile and fit in one transaction", await (async () => {
    const results: boolean[] = [];
    for (const set of [REAL_KAMINO_DEPOSIT_FIRST_TIME, REAL_KAMINO_WITHDRAW_EXISTING]) {
      const built = await buildKaminoLendTransaction({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw }, { rpc: rpcStub(set), fetchImpl: kaminoStub(set).fetchImpl, now: () => NOW });
      if (built.kind !== "built") { results.push(false); continue; }
      const bytes = Buffer.from(built.unsignedTransaction, "base64").length;
      const check = verifyKaminoLendTransaction(built.unsignedTransaction, expect(set));
      results.push(bytes <= SOLANA_MAX_TRANSACTION_BYTES && check.ok && built.firstTimeSetup === (set === REAL_KAMINO_DEPOSIT_FIRST_TIME));
    }
    return results.length === 2 && results.every(Boolean);
  })(), "first-time + withdraw");

  add("KL-10: the builder refuses rather than repairs — a wrong amount, a rider, a bad response, a missing table, an outage", await (async () => {
    const set = REAL_KAMINO_DEPOSIT_EXISTING;
    const run = async (kamino: ReturnType<typeof kaminoStub>, over: Partial<KaminoLendBuildRpc> = {}, kind: "deposit" | "withdraw" = "deposit", amountRaw = set.amountRaw) => {
      const built = await buildKaminoLendTransaction({ kind, walletPublicKey: set.wallet, amountRaw }, { rpc: rpcStub(set, over), fetchImpl: kamino.fetchImpl, now: () => NOW });
      return built.kind === "unavailable" ? built.reason : built.kind;
    };
    const rider = { ...set, instructions: [...set.instructions, { programAddress: SYSTEM_PROGRAM, data: Buffer.from([2, 0, 0, 0, ...u64(5_000n)]).toString("base64"), accounts: [{ address: set.wallet, role: "WRITABLE_SIGNER" }, { address: OTHER_WALLET, role: "WRITABLE" }] }] };
    const throwing = { fetchImpl: (async () => { throw new Error("down"); }) as unknown as typeof fetch, calls: [] };
    return (await run(kaminoStub(set), {}, "deposit", "3000000")) === "structure_amount_mismatch" && // Kamino built 2.5, we asked for 3
      (await run(kaminoStub(rider))) === "structure_program_not_allowed" &&
      (await run(kaminoStub({ status: 200, body: { instructions: "nope" } }))) === "provider_malformed" &&
      (await run(kaminoStub({ status: 200, body: { instructions: [{ programAddress: SYSTEM_PROGRAM, data: "AA==", accounts: [{ address: set.wallet, role: "OWNER" }] }] } }))) === "provider_malformed" &&
      (await run(kaminoStub({ status: 500, body: null }))) === "provider_http_500" &&
      (await run(kaminoStub({ status: 400, body: { code: "KLEND_OBLIGATION_NOT_FOUND" } }), {}, "withdraw")) === "no_position" &&
      (await run(kaminoStub({ status: 400, body: { code: "KLEND_OBLIGATION_NOT_FOUND" } }))) === "provider_http_400" && // only a withdrawal has "nothing to withdraw"
      (await run(kaminoStub(set), { getLookupTable: async () => null })) === "lookup_table_unresolved" &&
      (await run(kaminoStub(set), { getLatestBlockhash: async () => { throw new Error("rpc"); } })) === "rpc_unavailable" &&
      (await run(throwing)) === "provider_unreachable" &&
      parseKaminoInstructionResponse({ instructions: set.instructions, lutsByAddress: { a: [], b: [], c: [] } }) === null;
  })(), "refusals");

  add("KL-11: simulated balances — a deposit never takes more than shown (at most 2 raw units less), a withdrawal lands in a narrow band, and SOL has a ceiling", (() => {
    const before = { lamports: 1_000_000_000n, tokenRaw: 100_000_000n };
    const j = (kind: "deposit" | "withdraw", tokenDelta: bigint, solCost: bigint, firstTimeSetup = false) => {
      const r = judgeLendBalances({ kind, amountRaw: 10_000_000n, firstTimeSetup }, before, { lamports: before.lamports - solCost, tokenRaw: before.tokenRaw + tokenDelta });
      return r.ok ? "ok" : r.reason;
    };
    return j("deposit", -10_000_000n, 15_000n) === "ok" && j("deposit", -10_000_001n, 15_000n) === "asset_delta_mismatch" &&
      j("deposit", -9_999_999n, 15_000n) === "ok" && j("deposit", -9_999_998n, 15_000n) === "ok" && j("deposit", -9_999_997n, 15_000n) === "asset_delta_mismatch" && j("deposit", 0n, 15_000n) === "asset_delta_mismatch" &&
      j("deposit", 10_000_000n, 15_000n) === "asset_delta_mismatch" &&
      j("withdraw", 10_000_000n, 15_000n) === "ok" && j("withdraw", 10_010_002n, 15_000n) === "ok" && j("withdraw", 9_989_998n, 15_000n) === "ok" &&
      j("withdraw", 10_010_003n, 15_000n) === "asset_delta_mismatch" && j("withdraw", 9_989_997n, 15_000n) === "asset_delta_mismatch" && j("withdraw", -10_000_000n, 15_000n) === "asset_delta_mismatch" &&
      j("deposit", -10_000_000n, LEND_MAX_SOL_COST_LAMPORTS.ordinary) === "ok" && j("deposit", -10_000_000n, LEND_MAX_SOL_COST_LAMPORTS.ordinary + 1n) === "sol_cost_too_high" &&
      j("deposit", -10_000_000n, LEND_MAX_SOL_COST_LAMPORTS.ordinary + 1n, true) === "ok" && j("deposit", -10_000_000n, LEND_MAX_SOL_COST_LAMPORTS.firstTimeSetup + 1n, true) === "sol_cost_too_high" &&
      j("deposit", -10_000_000n, -1n) === "sol_cost_too_high" && j("withdraw", 10_000_000n, -1n) === "sol_cost_too_high" &&
      // SOL may ARRIVE only with a withdrawal of everything (the closed Kamino account's rent), and only so much of it.
      (() => {
        const all = (tokenDelta: bigint, solCost: bigint) => judgeLendEffect({ kind: "withdraw", amountRaw: 0n, firstTimeSetup: false, all: true }, tokenDelta, solCost);
        return all(15_496_522_440n, -24_150_120n) === null && all(15_496_522_440n, 15_000n) === null && all(15_496_522_440n, -LEND_MAX_RENT_REFUND_LAMPORTS) === null &&
          all(15_496_522_440n, -LEND_MAX_RENT_REFUND_LAMPORTS - 1n) === "sol_cost_too_high" && all(0n, -24_150_120n) === "asset_delta_mismatch" && all(-1n, 15_000n) === "asset_delta_mismatch" &&
          judgeLendEffect({ kind: "deposit", amountRaw: 10_000_000n, firstTimeSetup: false, all: true }, -10_000_000n, -24_150_120n) === "sol_cost_too_high";
      })();
  })(), "value judgement");

  const set = REAL_KAMINO_DEPOSIT_EXISTING;
  const body = { actionId: "lend:1", kind: "deposit", amountRaw: set.amountRaw, walletPublicKey: set.wallet };
  const on = (key: string) => (key === LEND_EXECUTION_ENABLED_KEY ? "true" : undefined);
  const handlerWith = (over: Partial<KaminoLendBuildRpc & LendSimulationRpc> = {}, env: (k: string) => string | undefined = on, source: RealKaminoInstructionSet = set) => {
    const kamino = kaminoStub(source);
    return { handler: createLendExecuteHandler({ env, rpc: rpcStub(source, over), fetchImpl: kamino.fetchImpl, now: () => NOW, planId: () => "lend_test" }), calls: kamino.calls };
  };

  add("KL-12: the route is OFF unless explicitly enabled, and a disabled route does no work", await (async () => {
    const results: boolean[] = [];
    for (const value of [undefined, "", "1", "yes", "TRUE"]) {
      const h = handlerWith({}, (k) => (k === LEND_EXECUTION_ENABLED_KEY ? value : undefined));
      const res = await h.handler({ method: "POST", body });
      results.push(res.status === 503 && res.body.error === "execution_disabled" && h.calls.length === 0);
    }
    return results.every(Boolean);
  })(), "kill switch");

  add("KL-13: the caller names an action and an amount — never a destination, a URL or a key", await (async () => {
    const h = handlerWith();
    const err = async (b: Record<string, unknown>, method = "POST") => { const res = await h.handler({ method, body: b }); return res.status === 200 ? "200" : `${res.status}:${res.body.error}`; };
    const out = [
      await err({ ...body, reserve: POSITION_IDENTITY.reserveAddress }), await err({ ...body, market: "x" }), await err({ ...body, mint: "x" }),
      await err({ ...body, rpcUrl: "x" }), await err({ ...body, apiBase: "x" }), await err({ ...body, secretKey: "x" }),
      await err({ ...body, kind: "borrow" }), await err({ ...body, amountRaw: "999999" }), await err({ ...body, amountRaw: "2.5" }), await err({ ...body, amountRaw: "10000000000001" }),
      await err({ ...body, walletPublicKey: "nope" }), await err({ ...body, actionId: "" }), await err(body, "GET"),
    ];
    return out.join(" ") === [
      "400:destination_not_selectable", "400:destination_not_selectable", "400:destination_not_selectable",
      "400:arbitrary_url_not_allowed", "400:arbitrary_url_not_allowed", "400:credential_in_request",
      "400:invalid_kind", "400:invalid_amount", "400:invalid_amount", "400:invalid_amount",
      "400:invalid_wallet", "400:invalid_action", "405:method_not_allowed",
    ].join(" ") && h.calls.length === 0;
  })(), "validation before any provider call");

  add("KL-14: an offered plan states the amount, the SOL cost and whether it opens a Kamino account — all from the simulation", await (async () => {
    const res = await handlerWith().handler({ method: "POST", body });
    if (res.status !== 200) return false;
    const p = res.body;
    const firstRes = await handlerWith({ simulate: async () => ({ err: null, lamports: 1_000_000_000n - 30_000_000n, tokenRaw: 45_000_000n }) }, on, REAL_KAMINO_DEPOSIT_FIRST_TIME)
      .handler({ method: "POST", body: { ...body, walletPublicKey: REAL_KAMINO_DEPOSIT_FIRST_TIME.wallet, amountRaw: REAL_KAMINO_DEPOSIT_FIRST_TIME.amountRaw } });
    return p.planId === "lend_test" && p.actionId === "lend:1" && p.terms.kind === "deposit" && p.terms.providerId === "kamino" && p.terms.assetSymbol === "USDC" &&
      p.terms.assetMint === POSITION_IDENTITY.liquidityMint && p.terms.amountRaw === "2500000" && p.terms.amountTokens === "2.5" &&
      p.terms.firstTimeSetup === false && p.terms.solCostLamports === "15000" && p.verification.simulatedAssetDeltaRaw === "-2500000" &&
      p.expiresAt === new Date(NOW + 25_000).toISOString() && p.lastValidBlockHeight === 1234 &&
      verifyKaminoLendTransaction(p.unsignedTransaction, expect(set)).ok &&
      firstRes.status === 200 && firstRes.body.terms.firstTimeSetup === true && firstRes.body.terms.solCostLamports === "30000000";
  })(), "plan shape");

  add("KL-15: no plan is offered unverified — and the two failures a user can fix are named", await (async () => {
    const status = async (over: Partial<KaminoLendBuildRpc & LendSimulationRpc>, source: RealKaminoInstructionSet = set, extra: Record<string, unknown> = {}) => {
      const res = await handlerWith(over, on, source).handler({ method: "POST", body: { ...body, ...extra } });
      return res.status === 200 ? "200" : `${res.status}:${res.body.error}`;
    };
    const firstBody = { walletPublicKey: REAL_KAMINO_DEPOSIT_FIRST_TIME.wallet, amountRaw: REAL_KAMINO_DEPOSIT_FIRST_TIME.amountRaw };
    const noRpc = await createLendExecuteHandler({ env: on, rpc: null })({ method: "POST", body });
    return (await status({ getBalances: async () => ({ lamports: 1_000_000_000n, tokenRaw: 2_499_999n }) })) === "422:insufficient_balance" &&
      (await status({ getBalances: async () => null })) === "503:unavailable" &&
      (await status({ simulate: async () => ({ err: { InstructionError: [4, "Custom"] }, lamports: null, tokenRaw: null }) })) === "503:unavailable" &&
      (await status({ simulate: async () => ({ err: null, lamports: 1_000_000_000n - 15_000n, tokenRaw: 50_000_000n - 2_400_000n }) })) === "503:unavailable" && // moved a different amount
      (await status({ simulate: async () => ({ err: null, lamports: 1_000_000_000n - 5_000_000n, tokenRaw: 47_500_000n }) })) === "503:unavailable" && // SOL above the ordinary ceiling
      (await status({ getBalances: async () => ({ lamports: 1_000_000n, tokenRaw: 50_000_000n }), simulate: async () => ({ err: "AccountNotFound", lamports: null, tokenRaw: null }) }, REAL_KAMINO_DEPOSIT_FIRST_TIME, firstBody)) === "422:insufficient_sol" &&
      (await status({ getBalances: async () => ({ lamports: 1_000_000n, tokenRaw: 50_000_000n }), simulate: async () => ({ err: "AccountNotFound", lamports: null, tokenRaw: null }) })) === "503:unavailable" && // not a first deposit → not a rent problem
      noRpc.status === 503 && noRpc.body.error === "unavailable";
  })(), "verify before offering");

  add("KL-16: amounts never pass through floating point, and the program allow-list is the short one", (() =>
    rawToDecimalString("2500000", 6) === "2.5" && rawToDecimalString("1", 6) === "0.000001" && rawToDecimalString("1000000", 6) === "1" &&
    rawToDecimalString("9007199254740993000000", 6) === "9007199254740993" && rawToDecimalString("12", 0) === "12" && rawToDecimalString("1.5", 6) === null &&
    // AMENDED 2026-12-07: five programs — Kamino's price oracle (Scope) joins, for the one refresh Kamino's own app sends.
    KAMINO_LEND_ALLOWED_PROGRAM_IDS.length === 5 && KAMINO_LEND_ALLOWED_PROGRAM_IDS.includes("HFn8GnPADiny6XqUoWE8uRPPxb29ikn4yTuPa9MF2fWJ") && !KAMINO_LEND_ALLOWED_PROGRAM_IDS.includes(SYSTEM_PROGRAM) && KAMINO_LEND_ALLOWED_PROGRAM_IDS.includes(POSITION_IDENTITY.klendProgram)
  )(), "exact amounts");

  // ---- the app side: its own check of a plan, the flow, the client, the copy ----
  const realPlan = async (source: RealKaminoInstructionSet, over: Partial<KaminoLendBuildRpc & LendSimulationRpc> = {}): Promise<LendExecutionPlan> => {
    const res = await handlerWith(over, on, source).handler({ method: "POST", body: { actionId: "lend:1", kind: source.kind, amountRaw: source.amountRaw, walletPublicKey: source.wallet } });
    if (res.status !== 200) throw new Error(`fixture plan not built: ${res.status}`);
    return res.body;
  };
  const depositPlan = await realPlan(set);
  const firstPlan = await realPlan(REAL_KAMINO_DEPOSIT_FIRST_TIME, { simulate: async () => ({ err: null, lamports: 1_000_000_000n - 29_804_120n, tokenRaw: 50_000_000n - 4_999_999n }) });
  const withdrawPlan = await realPlan(REAL_KAMINO_WITHDRAW_EXISTING, { simulate: async () => ({ err: null, lamports: 1_000_000_000n - 15_000n, tokenRaw: 50_000_000n + 3_000_001n }) });
  const ctxOf = (source: RealKaminoInstructionSet) => ({ kind: source.kind, amountRaw: source.amountRaw, walletPublicKey: source.wallet, nowMs: NOW });
  const resolved = (plan: LendExecutionPlan, ctx = ctxOf(set)) => { const r = resolveLendPlan({ ok: true, plan }, ctx); return r.ok ? "ok" : r.failure; };
  const terms = (plan: LendExecutionPlan, over: Partial<LendExecutionPlan["terms"]>): LendExecutionPlan => ({ ...plan, terms: { ...plan.terms, ...over } });

  add("KL-17: the app accepts the server's real plans — a deposit, a first deposit with its setup cost split out, and a withdrawal", (() =>
    resolved(depositPlan) === "ok" && depositPlan.terms.networkFeeLamports === "15000" && depositPlan.terms.accountRentLamports === "0" &&
    resolved(firstPlan, ctxOf(REAL_KAMINO_DEPOSIT_FIRST_TIME)) === "ok" && firstPlan.terms.firstTimeSetup && firstPlan.terms.solCostLamports === "29804120" &&
    firstPlan.terms.networkFeeLamports === "15000" && firstPlan.terms.accountRentLamports === "29789120" && firstPlan.verification.simulatedAssetDeltaRaw === "-4999999" &&
    resolved(withdrawPlan, ctxOf(REAL_KAMINO_WITHDRAW_EXISTING)) === "ok" && withdrawPlan.verification.simulatedAssetDeltaRaw === "3000001"
  )(), "three real plans");

  add("KL-18: the app's own check stops a plan the server got wrong — different ask, different transaction, or figures that do not add up", (() => {
    const c = ctxOf(set);
    const moreTaken = { ...depositPlan, verification: { ...depositPlan.verification, simulatedAssetDeltaRaw: "-2500001" } };
    const costMoved = { ...terms(depositPlan, { solCostLamports: "20000" }), verification: { ...depositPlan.verification, simulatedSolCostLamports: "20000" } };
    return resolved(depositPlan, { ...c, amountRaw: "2600000" }) === "verification_failed" && // asked for another amount
      resolved(depositPlan, { ...c, kind: "withdraw" }) === "verification_failed" &&
      resolved(depositPlan, { ...c, walletPublicKey: OTHER_WALLET }) === "verification_failed" &&
      resolved({ ...depositPlan, unsignedTransaction: withdrawPlan.unsignedTransaction }) === "verification_failed" && // another transaction under these terms
      resolved({ ...depositPlan, unsignedTransaction: firstPlan.unsignedTransaction }) === "verification_failed" &&
      resolved(terms(depositPlan, { firstTimeSetup: true })) === "verification_failed" && // claims a setup the transaction does not do
      resolved(terms(firstPlan, { firstTimeSetup: false }), ctxOf(REAL_KAMINO_DEPOSIT_FIRST_TIME)) === "verification_failed" && // hides a setup it does do
      resolved(moreTaken) === "verification_failed" && // would take more than shown
      resolved(terms(depositPlan, { networkFeeLamports: "5000", accountRentLamports: "10000" })) === "verification_failed" && // fee is not what the transaction pays
      resolved(terms(depositPlan, { accountRentLamports: "1" })) === "verification_failed" && // parts do not sum to the whole
      resolved(costMoved) === "verification_failed" &&
      resolved(terms(depositPlan, { assetMint: POSITION_IDENTITY.cTokenMint })) === "verification_failed" &&
      resolved(depositPlan, { ...c, nowMs: NOW + 25_000 }) === "expired" && resolved(depositPlan, { ...c, nowMs: NOW + 24_999 }) === "ok";
  })(), "independent re-check");

  add("KL-19: the flow sends at most once per plan, never restarts while a transaction is in flight, and never after a confirmation timeout", (() => {
    const run = (events: LendFlowEvent[], from: LendFlowState = LEND_FLOW_INITIAL) => events.reduce(reduceLendFlow, from);
    const ok = { type: "plan", resolution: { ok: true, plan: depositPlan } } as const;
    const sent = { type: "submitted", outcome: { kind: "submitted", signature: "sig" } } as const;
    const happy = run([{ type: "prepare" }, ok, { type: "approve" }, sent, { type: "confirmation", state: "confirmed" }]);
    const ready = run([{ type: "prepare" }, ok]);
    const waiting = run([{ type: "prepare" }, ok, { type: "approve" }]);
    const confirming = run([{ type: "prepare" }, ok, { type: "approve" }, sent]);
    const timedOut = run([{ type: "confirm_timeout" }], confirming);
    const declined = run([{ type: "submitted", outcome: { kind: "declined" } }], waiting);
    const reverted = run([{ type: "confirmation", state: "failed" }], confirming);
    const expired = run([{ type: "expire" }], ready);
    return happy.phase === "confirmed" && happy.signature === "sig" && lendReachedChain(happy) && !lendReachedChain(ready) &&
      run([{ type: "approve" }]).phase === "idle" && // nothing to approve without a verified plan
      run([{ type: "approve" }], waiting) === waiting && run([{ type: "prepare" }], waiting) === waiting && run([{ type: "reset" }], waiting) === waiting && // one send per plan
      run([{ type: "prepare" }], confirming) === confirming && run([{ type: "expire" }], confirming) === confirming && run([{ type: "reset" }], confirming) === confirming &&
      run([{ type: "plan", resolution: { ok: false, failure: "insufficient_sol" } }], run([{ type: "prepare" }])).failure === "insufficient_sol" &&
      run([ok], ready) === ready && // a late answer cannot replace the plan on screen
      expired.failure === "expired" && run([{ type: "prepare" }], expired).phase === "preparing" &&
      // Declined is not retried — but the user may go back to the review, which prepares fresh terms and sends nothing.
      declined.failure === "declined" && !lendOffersRetry("declined") && lendOffersReview("declined") && run([{ type: "prepare" }], declined).phase === "preparing" && run([{ type: "prepare" }], declined).signature === null &&
      reverted.failure === "reverted" && reverted.signature === "sig" && run([{ type: "prepare" }], reverted).phase === "preparing" &&
      timedOut.failure === "confirm_timeout" && timedOut.signature === "sig" && run([{ type: "prepare" }], timedOut) === timedOut &&
      run([{ type: "submitted", outcome: { kind: "failed", detail: "x" } }], waiting).failure === "submit_failed" &&
      lendOffersRetry("unavailable") && lendOffersRetry("submit_failed") && !lendOffersRetry("confirm_timeout") && !lendOffersRetry("insufficient_sol") &&
      !lendOffersRetry("verification_failed") && !lendOffersRetry("no_position") && !lendOffersRetry(null);
  })(), "state machine");

  add("KL-20: the browser sends an action, an amount and a wallet — and names the failures a user can fix", await (async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const answer = (status: number, json: unknown) => (async (url: unknown, init?: { body?: unknown }) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
      return { status, ok: status >= 200 && status < 300, json: async () => json };
    }) as unknown as typeof fetch;
    const req = { actionId: "lend:1", kind: "deposit" as const, amountRaw: set.amountRaw, walletPublicKey: set.wallet };
    const ask = async (status: number, json: unknown): Promise<string> => { const r: LendExecutionClientResult = await fetchLendExecutionPlan(req, { fetchImpl: answer(status, json), apiBase: "" }); return r.ok ? "ok" : r.error; };
    const down = await fetchLendExecutionPlan(req, { fetchImpl: (async () => { throw new Error("offline"); }) as unknown as typeof fetch, apiBase: "" });
    const out = [
      await ask(200, depositPlan), await ask(503, { error: "execution_disabled" }), await ask(503, { error: "unavailable" }),
      await ask(422, { error: "insufficient_balance" }), await ask(422, { error: "insufficient_sol" }), await ask(422, { error: "no_position" }), await ask(422, { error: "other" }),
      await ask(400, { error: "invalid_amount" }), await ask(500, {}), await ask(200, { ...depositPlan, terms: { ...depositPlan.terms, amountRaw: 5 } }),
      await ask(200, { ...depositPlan, secretKey: "x" }), await ask(200, "nope"),
    ].join(" ");
    return out === "ok disabled unavailable insufficient_balance insufficient_sol no_position unavailable rejected_request http_error invalid_plan forbidden_field_in_plan invalid_plan" &&
      !down.ok && down.error === "unavailable" && calls[0].url === "/api/lend-execute" &&
      Object.keys(calls[0].body).sort().join() === "actionId,amountRaw,kind,walletPublicKey" && validateLendPlanShape(firstPlan) === null && validateLendPlanShape(null) === "invalid_plan";
  })(), "client");

  add("KL-21: every ending has its own words for a deposit and for a withdrawal — plain, and without a promise", (() => {
    const keys: LendFailureCopyKey[] = ["unavailable", "insufficient_balance", "insufficient_sol", "no_position", "verification_failed", "expired", "declined", "submit_failed", "reverted", "confirm_timeout"];
    const all: string[] = [LEND_CARD_REVIEW_LABEL];
    for (const kind of ["deposit", "withdraw"] as const) {
      all.push(lendContinueLabel(kind), lendSubpageTitle(kind), lendCompleteTitle(kind));
      for (const key of keys) { const c = lendFailureCopy(kind, key); all.push(c.title, c.desc); }
    }
    const banned = /guarantee|risk-free|risk free|safe\b|earn now|start earning|invest|instant|protected/i;
    const titles = new Set(keys.map((k) => lendFailureCopy("deposit", k).title));
    return all.every((t) => t.length > 0 && !banned.test(t)) && titles.size === keys.length &&
      LEND_CARD_REVIEW_LABEL === "Review Deposit" && lendContinueLabel("deposit") === "Deposit" && lendContinueLabel("withdraw") === "Withdraw" &&
      lendFailureCopy("withdraw", "declined").title === "Withdrawal Canceled" && lendFailureCopy("deposit", "insufficient_sol").desc.includes("0.03 SOL") &&
      // Nothing that did not reach the chain may say a fee was charged; a revert must.
      lendFailureCopy("deposit", "reverted").desc.includes("network fee was charged") && !lendFailureCopy("deposit", "declined").desc.includes("fee") &&
      formatSolFromLamports("29804120") === "0.0298" && formatSolFromLamports("15000") === "0.000015" && formatSolFromLamports("1000000000") === "1" &&
      formatSolFromLamports("0") === "0" && formatSolFromLamports("2039280") === "0.00204" && formatSolFromLamports("29789120") === "0.0298" && formatSolFromLamports("999999999") === "1" && formatSolFromLamports("1234567890") === "1.2346" && formatSolFromLamports("x") === null;
  })(), "copy");

  add("KL-22: the walkthrough's pretend server hands out plans the app REALLY verifies — every state's transaction passes the rule set", (() => {
    const results = LEND_STATES.map((st) => {
      const plan = walkthroughLendPlan(st.tx, NOW);
      const r = resolveLendPlan({ ok: true, plan }, { kind: st.tx.kind, amountRaw: st.tx.amountRaw, walletPublicKey: st.tx.wallet, nowMs: NOW });
      return r.ok && plan.terms.firstTimeSetup === st.tx.firstTimeSetup && plan.terms.withdrawAll === (st.tx.amountRaw === "all");
    });
    const keys = LEND_STATES.map((st) => st.key);
    return results.length >= 25 && results.every(Boolean) && new Set(keys).size === keys.length &&
      // Every way the flow can end has a state to look at, for a deposit.
      (["declined", "expired", "unavailable", "insufficient_balance", "insufficient_sol", "verification_failed", "submit_failed", "reverted", "confirm_timeout"] as const)
        .every((failure) => LEND_STATES.some((st) => st.tx.kind === "deposit" && st.preset?.(walkthroughLendPlan(st.tx, NOW)).failure === failure));
  })(), "walkthrough states");

  add("KL-23: only the flow container can reach the real wallet, the browser never imports the server lane, and a review surface always supplies a seam", (() => {
    const root = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => { for (const name of readdirSync(dir)) { const full = join(dir, name); if (statSync(full).isDirectory()) walk(full); else if (/\.tsx?$/.test(name)) files.push(full); } };
    walk(root);
    const rel = (f: string) => f.slice(root.length + 1);
    const importing = (re: RegExp) => files.filter((f) => re.test(readFileSync(f, "utf8"))).map(rel).sort();
    const realSubmitter = importing(/from "[^"]*useWalletLendSubmitter"/);
    const serverLane = importing(/from "[^"]*server\/lendExecution\//).filter((f) => !f.startsWith("server/") && !f.includes("fixtures"));
    const page = readFileSync(join(root, "pages/SwapWalkthroughPage.tsx"), "utf8");
    const flow = readFileSync(join(root, "components/lend/LendFlowSection.tsx"), "utf8");
    return realSubmitter.join() === "components/lend/LendFlowSection.tsx" && serverLane.length === 0 &&
      /<LendExecutionSeamContext\.Provider value=\{lendSeam\}>\s*<SwapFlowEventsContext\.Provider value=\{recordFlowEvent\}>\s*<LendReviewModal/.test(page) &&
      // The seam, when present, replaces the wallet's submitter outright — never a fallback to it.
      flow.includes("const submit = seam ? seam.submit : walletSubmit;") && flow.includes("const walletPublicKey = useLendWallet(seam).publicKey;") &&
      readFileSync(join(root, "components/lend/useLendWallet.ts"), "utf8").includes("return { publicKey: seam ? seam.walletPublicKey : adapterKey, sessionPublicKey: seam ? seam.walletPublicKey : adapterKey, link };");
  })(), "boundaries");

  add("KL-24: the card's deposit amount is the engine's excess — whole cents, never more than the excess or the wallet, and nothing under 1 USDC", (() => {
    const amt = (excessUsd: number | null, walletUsdcRaw: bigint | null, walletUsdcUsd: number) => depositAmountRawFromExcess({ excessUsd, walletUsdcRaw, walletUsdcUsd });
    return amt(500, 1_200_000_000n, 1200) === "500000000" && // $500 of a $1,200 balance at $1
      amt(500.129, 1_200_000_000n, 1200) === "500120000" && // rounded DOWN to the cent
      amt(500, 1_200_000_000n, 1199.4) === "500250000" && // USDC a hair under $1 → slightly more tokens for the same dollars
      amt(5000, 1_200_000_000n, 1200) === "1200000000" && // excess above the balance → the balance, not more
      amt(5000, 1_200_004_999n, 1200.004999) === "1200000000" && // and never a fraction of a cent over it
      amt(0.99, 1_200_000_000n, 1200) === null && amt(1, 1_200_000_000n, 1200) === "1000000" &&
      amt(null, 1_200_000_000n, 1200) === null && amt(-5, 1_200_000_000n, 1200) === null && amt(500, null, 1200) === null && amt(500, 0n, 0) === null;
  })(), "amount from excess");

  add("KL-25: the deposit review says what the approved card says — and the rail opens it only for a card that carries one", (() => {
    const dep = buildLendDepositReview({ id: "direct-lending-x", amountRaw: "500000000", measuredApyPct: 6.4219 });
    const wdr = buildLendWithdrawReview({ id: "kamino-position", amountRaw: "3000000" });
    const railData = readFileSync(join(process.cwd(), "src/suggestions/useRailSuggestions.ts"), "utf8");
    const rail = readFileSync(join(process.cwd(), "src/components/RealWalletSuggestionsRail.tsx"), "utf8");
    return dep.kind === "deposit" && dep.title === DIRECT_USDC_LENDING_CARD_COPY.title && dep.description === DIRECT_USDC_LENDING_CARD_COPY.description &&
      /* AMENDED 2026-12-11 (Ashot): no key-fact bullets on the deposit review */ dep.keyFacts.length === 0 && buildLendDepositReview({ id: "x", amountRaw: "500000000", measuredApyPct: null, rateUnavailable: true }).keyFacts.length === 0 && !("riskDisclosure" in dep) && !("riskDisclosure" in wdr) &&
      dep.apyText === "~6.42%" && lendApyText(null) === null && lendApyText(0) === null &&
      wdr.kind === "withdraw" && wdr.apyText === null && wdr.amountRaw === "3000000" &&
      // The button says Review Deposit only when there is a review to open; otherwise the card is untouched.
      // ("Review Deposit" only when the review can deposit: without a trusted rate it hands off, and the card says plain "Review".)
      /if \(directLending\.depositRaw != null\) \{[\s\S]{0,900}cards\.push\(\{ \.\.\.dl\.card, cta: \{ \.\.\.dl\.card\.cta, label: rateUnavailable \? "Review" : LEND_CARD_REVIEW_LABEL \} \}\);\s*\} else \{\s*cards\.push\(dl\.card\);/.test(railData) &&
      /const rateUnavailable = dl\.rateAvailable === false;/.test(railData) &&
      /generatedAt: directLending\.checkedAt,/.test(railData) &&
      // Still gated by everything that gated the card before: emitted by the runtime adapter AND allowed by completeness.
      // (Decided before the engine runs since 2026-12-01, so the older stablecoin card can step aside — the gate is the same.)
      /shows: dl\.emit && completeness\.gates\.directLending === "allowed",/.test(railData) && /if \(dl\.emit && directLending\.shows\) \{/.test(railData) &&
      /const reviewModal = opened\?\.lendReview && !opened\.details \? \(/.test(rail) && /<LendReviewModal\s+review=\{opened\.lendReview\}\s+onConnectWallet=\{leaveToConnectWallet\}\s+onProgress=\{onSwapProgress\}\s+onClose=\{close\}/.test(rail) &&
      // Whether a wallet is there is the review's own business: the rail neither reads the wallet nor tells the review.
      !/useWallet\(|walletConnected=/.test(rail) &&
      // No "What to know" banner on either review (Ashot, 2026-11-30): the body opens on the description.
      (() => { const modal = readFileSync(join(process.cwd(), "src/components/lend/LendReviewModal.tsx"), "utf8");
        return !/InfoBanner|What to know/.test(modal) && /<div className=\{`review-modal__body\$\{stepOpen \? " review-modal__body--behind-subpage" : ""\}`\}>\s*<section className="review-modal__section" aria-label="Recommendation">/.test(modal); })();
  })(), "rail wiring");

  add("KL-26: from Approve until the chain answers, the back control is shown DISABLED — never removed mid-flow, and never usable", (() => {
    const flow = readFileSync(join(process.cwd(), "src/components/lend/LendFlowSection.tsx"), "utf8");
    const modal = readFileSync(join(process.cwd(), "src/components/lend/LendReviewModal.tsx"), "utf8");
    const css = readFileSync(join(process.cwd(), "src/styles/dashboard.css"), "utf8");
    return /state\.phase === "awaiting_wallet" \|\| state\.phase === "confirming" \? "disabled"\s*: state\.phase === "confirmed" \|\| lendReachedChain\(state\) \? "hidden"\s*: "available";/.test(flow) &&
      /onStepChange\(\{ active: true, title: header\.title, onBack: header\.back === "hidden" \? undefined : back, backDisabled: header\.back === "disabled" \}\);/.test(readFileSync(join(process.cwd(), "src/components/lend/LendExecutionSection.tsx"), "utf8")) &&
      /\{step!\.onBack && \(\s*<button type="button" className="review-modal__back" onClick=\{step!\.onBack\} disabled=\{step!\.backDisabled === true\}/.test(modal) &&
      /\.review-modal__back:disabled \{\s*color: var\(--color-text-disabled\);\s*cursor: not-allowed;\s*\}/.test(css);
  })(), "back control");

  add("KL-27: WITHDRAW EVERYTHING — asked of Kamino by its own maximum, required on chain as the program's own sentinel, and stated as what the simulation saw arrive", await (async () => {
    const A = REAL_KAMINO_WITHDRAW_ALL;
    const all = normalize(A);
    const v = (ixs: LendInstruction[], amountRaw: string, kind: "deposit" | "withdraw" = "withdraw") => reason(verifyKaminoLendInstructions(ixs, { kind, walletPublicKey: A.wallet, amountRaw }));
    const index = actionIndex(all);
    const nearlyAll = withIx(all, index, (ix) => { ix.data.set(u64(18_446_744_073_709_551_614n), 8); return ix; });
    const structural = v(all, "all") === "ok" &&
      v(all, "1000000000000") === "amount_out_of_bounds" && // the sentinel under a stated amount: far above any bound
      v(wd, "all") === "amount_mismatch" && // a partial withdrawal is not "everything"
      v(nearlyAll, "all") === "amount_mismatch" && // only the exact sentinel, never "a very large number"
      v(dep, "all", "deposit") === "amount_mismatch" && v(all, "ALL") === "amount_mismatch";
    // The builder asks Kamino with its maximum, and what it compiles passes the app's check as "all" only.
    const kamino = kaminoStub(A);
    const built = await buildKaminoLendTransaction({ kind: "withdraw", walletPublicKey: A.wallet, amountRaw: "all" }, { rpc: rpcStub(A), fetchImpl: kamino.fetchImpl, now: () => NOW });
    const builder = built.kind === "built" && kamino.calls[0].body.amount === KAMINO_WITHDRAW_ALL_AMOUNT && KAMINO_WITHDRAW_ALL_AMOUNT === "18446744073709.551615" &&
      verifyKaminoLendTransaction(built.unsignedTransaction, { kind: "withdraw", walletPublicKey: A.wallet, amountRaw: "all" }).ok &&
      reason(verifyKaminoLendTransaction(built.unsignedTransaction, { kind: "withdraw", walletPublicKey: A.wallet, amountRaw: "15496370000" })) === "amount_out_of_bounds";
    const depositAll = await buildKaminoLendTransaction({ kind: "deposit", walletPublicKey: A.wallet, amountRaw: "all" }, { rpc: rpcStub(set), fetchImpl: kaminoStub(set).fetchImpl });
    // The route: "all" is a withdrawal; the plan states the simulated figure and says it is everything.
    const h = handlerWith({}, on, A);
    const res = await h.handler({ method: "POST", body: { actionId: "lend:all", kind: "withdraw", amountRaw: "all", walletPublicKey: A.wallet } });
    const refused = await h.handler({ method: "POST", body: { actionId: "lend:all", kind: "deposit", amountRaw: "all", walletPublicKey: A.wallet } });
    const nothingCame = await handlerWith({ simulate: async () => ({ err: null, lamports: 1_000_000_000n - 15_000n, tokenRaw: 50_000_000n }) }, on, A)
      .handler({ method: "POST", body: { actionId: "lend:all", kind: "withdraw", amountRaw: "all", walletPublicKey: A.wallet } });
    if (res.status !== 200) return false;
    const plan = res.body;
    const ctx = { kind: "withdraw" as const, amountRaw: "all", walletPublicKey: A.wallet, nowMs: NOW };
    const r = (p2: LendExecutionPlan, c = ctx) => { const x = resolveLendPlan({ ok: true, plan: p2 }, c); return x.ok ? "ok" : x.failure; };
    // As measured live: emptying the position closes the Kamino account and its rent comes back.
    const refundRes = await handlerWith({ simulate: async () => ({ err: null, lamports: 1_000_000_000n + 24_150_120n, tokenRaw: 50_000_000n + 15_496_522_440n }) }, on, A)
      .handler({ method: "POST", body: { actionId: "lend:all", kind: "withdraw", amountRaw: "all", walletPublicKey: A.wallet } });
    const refundOnPartial = await handlerWith({ simulate: async () => ({ err: null, lamports: 1_000_000_000n + 24_150_120n, tokenRaw: 50_000_000n + 3_000_000n }) }, on, REAL_KAMINO_WITHDRAW_EXISTING)
      .handler({ method: "POST", body: { actionId: "lend:1", kind: "withdraw", amountRaw: REAL_KAMINO_WITHDRAW_EXISTING.amountRaw, walletPublicKey: REAL_KAMINO_WITHDRAW_EXISTING.wallet } });
    const refund = refundRes.status === 200 && refundRes.body.terms.solCostLamports === "-24150120" && refundRes.body.terms.networkFeeLamports === "15000" &&
      refundRes.body.terms.accountRentLamports === "-24165120" && r(refundRes.body) === "ok" &&
      r({ ...refundRes.body, terms: { ...refundRes.body.terms, withdrawAll: false } }) === "verification_failed" &&
      refundOnPartial.status === 503; // SOL arriving with a partial withdrawal is not something we understand
    const route = refund && plan.terms.withdrawAll === true && plan.terms.amountRaw === "15496370000" && plan.terms.amountTokens === "15496.37" && plan.verification.simulatedAssetDeltaRaw === "15496370000" &&
      refused.status === 400 && refused.body.error === "invalid_amount" && nothingCame.status === 503 &&
      depositAll.kind === "unavailable" && depositPlan.terms.withdrawAll === false;
    const app = r(plan) === "ok" &&
      r(terms(plan, { amountRaw: "15500000000", amountTokens: "15500" })) === "verification_failed" && // states more than the simulation saw arrive
      r(terms(plan, { withdrawAll: false })) === "verification_failed" &&
      r(plan, { ...ctx, amountRaw: "15496370000" }) === "verification_failed" && // asked for a stated amount, got "everything"
      r(withdrawPlan, { ...ctx, walletPublicKey: REAL_KAMINO_WITHDRAW_EXISTING.wallet }) === "verification_failed"; // asked for everything, got a partial
    return structural && builder && route && app;
  })(), "withdraw all");

  add("KL-28: the withdrawal a suggestion names IS the request — the whole-dollar figure shown, never typed; the whole position when taking it would strand under 1 USDC", (() => {
    const POSITION = "15496523861";
    const w = (suggestedUsd: number | null, positionRaw: string | null = POSITION) => {
      const r = withdrawAmountRawFromSuggestion({ suggestedUsd, positionRaw });
      return r == null ? "none" : r.amountRaw + (r.approxAllRaw ? `~${r.approxAllRaw}` : "");
    };
    const lendUi = readFileSync(join(process.cwd(), "src/components/lend/LendReviewModal.tsx"), "utf8") + readFileSync(join(process.cwd(), "src/components/lend/LendExecutionSection.tsx"), "utf8");
    return w(7650) === "7650000000" && w(7650.37) === "7650000000" && w(7649.5) === "7650000000" && w(50) === "50000000" &&
      // What would be left is under 1 USDC, or the figure rounds past the position: everything, with the position as its approximation.
      w(15496) === `all~${POSITION}` && w(15496.52) === `all~${POSITION}` && w(15497) === `all~${POSITION}` && w(20000) === `all~${POSITION}` &&
      w(15495) === "15495000000" && // 1.52 USDC would remain: a stated amount
      // Nothing an in-app withdrawal can reach, or no amount: no in-app withdrawal at all.
      w(7650, null) === "none" && w(null) === "none" && w(0) === "none" && w(0.4) === "none" && w(NaN) === "none" && w(7650, "abc") === "none" &&
      // A SUGGESTION's review has no field: the amount field exists only for a review opened from the Portfolio row
      // (`amountEntry`, 2026-12-04 — see lendAmountEntry.fixtures), and the old withdraw parser stays gone.
      /\{entry && assessment && \(\s*<div className="goal-field lend-amount">/.test(lendUi) && (lendUi.match(/<input/g) ?? []).length === 1 && !/parseWithdrawAmount/.test(lendUi);
  })(), "suggested withdrawal");

  add("KL-29: a Rebalance whose USDC sits in Kamino carries its withdrawal — exactly the card's amount, as its own review's footer in place of the link out; the Portfolio row reaches Kamino only through its own Deposit / Withdraw", (() => {
    const rail = buildKaminoRebalanceWalkthroughRail();
    const card = rail.cards.find((c) => c.id === REBALANCE_SUGGESTION_ID);
    const lend = rail.lendReviewById?.[REBALANCE_SUGGESTION_ID];
    const details = rail.reviewDetailsById[REBALANCE_SUGGESTION_ID];
    const pipeline = card != null && card.impact_text === "Withdraw $7,650 from Kamino and swap it to SOL" &&
      lend != null && lend.kind === "withdraw" && lend.id === REBALANCE_SUGGESTION_ID && lend.amountRaw === "7650000000" && typeof lend.generatedAt === "string" &&
      // The gallery's real transaction withdraws exactly this amount, and the Rebalance keeps its own review.
      lend.amountRaw === WALKTHROUGH_LEND_WITHDRAW_REBALANCE.amountRaw && details != null && details.externalLink?.ctaLabel === "Withdraw on Kamino";
    // A position an in-app withdrawal cannot reach (receipt tokens loose in the wallet): the card is the same, the link out stays.
    const loose = buildKaminoRebalanceWalkthroughRail({ kaminoAccountHeld: false });
    const fallback = loose.cards.some((c) => c.id === REBALANCE_SUGGESTION_ID) && loose.lendReviewById?.[REBALANCE_SUGGESTION_ID] == null;
    const root = join(process.cwd(), "src");
    const modal = readFileSync(join(root, "components/SuggestionReviewModal.tsx"), "utf8");
    const railSrc = readFileSync(join(root, "components/RealWalletSuggestionsRail.tsx"), "utf8");
    const data = readFileSync(join(root, "suggestions/useRailSuggestions.ts"), "utf8");
    const hook = readFileSync(join(root, "wallet/useWalletPortfolio.ts"), "utf8");
    const wiring =
      // The withdrawal takes the link's place in the SAME review, and its step uses that review's header.
      /\{lendAction && !swapLeg && \(\s*<LendExecutionSection\s+kind=\{lendAction\.kind\}\s+actionId=\{lendAction\.id\}\s+amountRaw=\{lendAction\.amountRaw\}/.test(modal) &&
      /\{details\.externalLink && !swapLeg && !lendAction && !stakeAction && \(/.test(modal) &&
      /lendAction=\{opened\?\.lendReview\}\s+onLendProgress=\{onSwapProgress\}/.test(railSrc) &&
      // The amount is the card's own figure, taken from the position an in-app withdrawal can reach.
      /withdrawAmountRawFromSuggestion\(\{ suggestedUsd: rebalanceCard\.amount\?\.valueUsd \?\? null, positionRaw: kaminoWithdrawableRaw\(kamino\) \}\)/.test(data) &&
      // Only a position found in the wallet's Kamino account is marked reachable; one built from loose receipt tokens is not.
      /if \(fromObligation\) \{ cTokenAccounts\.push\(fromObligation\); heldInKaminoAccount = true; \}/.test(hook) &&
      /if \(heldInKaminoAccount\) merged = merged\.map\(\(p\) => \(p\.candidateId === "kamino_usdc_lending" && p\.existingPositionOnly === true \? \{ \.\.\.p, kaminoAccountHeld: true \} : p\)\);/.test(hook) &&
      // AMENDED 2026-12-04 (Ashot): the Portfolio's Kamino row has its own Deposit / Withdraw with a typed amount —
      // through PortfolioYieldStrategies only (lendAmountEntry.fixtures LAE-5). The shared table and the page itself
      // still never reach the lend review or its section directly.
      !/LendReviewModal|LendExecutionSection|lendReviewModels|lendExecution/.test(readFileSync(join(root, "components/EarningAssetsCard.tsx"), "utf8")) &&
      !/LendReviewModal|LendExecutionSection|lendReviewModels/.test(readFileSync(join(root, "components/RealWalletPortfolio.tsx"), "utf8")) &&
      /<PortfolioYieldStrategies/.test(readFileSync(join(root, "components/RealWalletPortfolio.tsx"), "utf8"));
    // Which position an in-app withdrawal can reach — ONE rule, shared with a server that shapes portfolio rows.
    const row = WALKTHROUGH_KAMINO_ROW;
    const reach = kaminoWithdrawableRaw(row) === row.amount &&
      kaminoWithdrawableRaw({ ...row, kaminoAccountHeld: undefined }) === null && // receipt tokens loose in the wallet
      kaminoWithdrawableRaw({ ...row, candidateId: "kamino_steakhouse_usdc" }) === null && // another product
      kaminoWithdrawableRaw({ ...row, existingPositionOnly: false }) === null &&
      kaminoWithdrawableRaw({ ...row, mint: POSITION_IDENTITY.cTokenMint }) === null && // not valued: the amount is receipt units, not USDC
      kaminoWithdrawableRaw({ ...row, amount: "999999" }) === null && kaminoWithdrawableRaw({ ...row, amount: "abc" }) === null &&
      LEND_WITHDRAW_MIN_RAW === 1_000_000n;
    // The withdrawal review says nothing about swap routes: no "Route comparison not available yet" under a Withdraw button.
    const quiet = details != null && details.hideSwapRoute === true && loose.reviewDetailsById[REBALANCE_SUGGESTION_ID]?.hideSwapRoute === true &&
      /const swapSection = swapAction && !details\?\.hideSwapRoute \? \(/.test(modal);
    return pipeline && fallback && wiring && reach && quiet;
  })(), "withdraw from the suggestion");

  add("KL-30: the review reopens the wallet link itself — a working button after a refresh, Reconnect Wallet only once that has failed, Connect Wallet only when no wallet is known", (() => {
    const e = (over: Partial<Parameters<typeof deriveLendEntry>[0]>) => deriveLendEntry({ demo: false, walletReady: true, canReconnect: true, reconnectFailed: false, canChooseWallet: true, ...over });
    const decisions =
      e({}) === "continue" &&
      // After a refresh: signed in, link gone. The button WORKS — it is not greyed and it is not Connect Wallet.
      e({ walletReady: false }) === "relink" &&
      // Tried and refused: the remedy takes the button's place.
      e({ walletReady: false, reconnectFailed: true }) === "reconnect" &&
      // A wallet that came back clears the failure by being ready.
      e({ walletReady: true, reconnectFailed: true }) === "continue" &&
      // No wallet known here: choosing one is the app's dialog — or nothing, where the host has none.
      e({ walletReady: false, canReconnect: false }) === "connect_wallet" &&
      e({ walletReady: false, canReconnect: false, canChooseWallet: false }) === "unavailable" &&
      // A demo has no wallet and needs none.
      e({ demo: true, walletReady: false, canReconnect: false, canChooseWallet: false }) === "continue";
    const root = join(process.cwd(), "src");
    // The footer and the step are ONE component, used by the deposit review and by the Rebalance review alike.
    const modal = readFileSync(join(root, "components/lend/LendExecutionSection.tsx"), "utf8");
    const hook = readFileSync(join(root, "components/lend/useLendWallet.ts"), "utf8");
    const portfolio = readFileSync(join(root, "components/RealWalletPortfolio.tsx"), "utf8");
    const wiring =
      // The review asks ONE place about the wallet, and no host tells it.
      /const lendWallet = useLendWallet\(useContext\(LendExecutionSeamContext\)\);/.test(modal) && !/walletConnected/.test(modal) && !/useWallet\(|walletConnected=/.test(portfolio) &&
      // Only a pressed Deposit / Withdraw carries on into the step; Reconnect Wallet stops once the wallet is back.
      /if \(was === "continue"\) setStepOpen\(true\);/.test(modal) &&
      /if \(walletLinkStatus === "failed" \|\| walletLinkStatus === "connected"\) \{\s*setAwaitingWallet\(null\);\s*setWalletFailed\(true\);/.test(modal) &&
      // One attempt at a time.
      /if \(!lendWallet\.link\.canReconnect \|\| awaitingWallet != null\) return;/.test(modal) &&
      // The wallet hook reads; it can neither sign nor send, and with a seam the real adapter is never asked to connect.
      !/sendTransaction|signTransaction|from "[^"]*useWalletLendSubmitter"/.test(hook) && /const link = useWalletReconnect\(null, seam\);/.test(hook);
    // The walkthrough can show it: a state whose link is reopened, one whose first attempt is declined, and one with no wallet known.
    const states = LEND_STATES.filter((x) => !x.walletConnected);
    const gallery = states.some((x) => x.relink === "ok" && x.tx.kind === "deposit") && states.some((x) => x.relink === "declined") && states.some((x) => x.relink == null) &&
      states.some((x) => x.relink === "ok" && x.tx.kind === "withdraw");
    return decisions && wiring && gallery;
  })(), "wallet re-link");

  add("KL-31: a step that timed out says so in Ashot's words, and offers Refresh beside Cancel — every other retry stays Try Again", (() => {
    const dep = lendFailureCopy("deposit", "expired");
    const wd = lendFailureCopy("withdraw", "expired");
    const sheet = readFileSync(join(process.cwd(), "src/components/lend/LendConfirmSheet.tsx"), "utf8");
    const flow = readFileSync(join(process.cwd(), "src/components/lend/LendFlowSection.tsx"), "utf8");
    return dep.title === "Your Deposit Timed Out" &&
      dep.desc === "Your funds haven’t moved. The transaction expired before it was submitted. Refresh your deposit details to try again." &&
      wd.title === "Your Withdrawal Timed Out" &&
      wd.desc === "Your funds haven’t moved. The transaction expired before it was submitted. Refresh your withdrawal details to try again." &&
      LEND_REFRESH_LABEL === "Refresh" && lendOffersRetry("expired") &&
      // Refresh is the primary button, Cancel the secondary — for this ending only.
      /secondaryLabel=\{LEND_CANCEL_LABEL\} onSecondary=\{onCancel\}[\s\S]{0,220}label: failure === "expired" \? LEND_REFRESH_LABEL : LEND_RETRY_LABEL, onClick: onRetry/.test(sheet) &&
      // The button is always the real one — a review surface thaws its frozen step when it is pressed.
      /onRetry=\{\(\) => \{ setFrozen\(false\); dispatch\(\{ type: "prepare" \}\); \}\}/.test(flow);
  })(), "timed out");

  add("KL-32: a landed deposit says where the USDC went, in the same words the card uses for the market", (() =>
    lendCompleteTitle("deposit") === "Deposit Complete" && lendCompleteTitle("withdraw") === "Withdrawal Complete" &&
    lendCompleteNote("deposit") === "Your USDC was deposited into Kamino’s SOL/BTC lending market." &&
    // The market is named the way the approved card names it.
    DIRECT_USDC_LENDING_CARD_COPY.description.includes("Kamino’s SOL/BTC lending market") &&
    lendCompleteNote("withdraw") === "The USDC is back in your wallet."
  )(), "completed");

  add("KL-33: each SOL figure has its dollar equivalent under it — from the price the plan states, never a guess, and never \"$0.00\"", (() => {
    // The arithmetic: display only, and nothing without a price.
    const usd = lamportsToUsd("29789120", 150);
    const arithmetic = usd != null && Math.abs(usd - 4.468368) < 1e-9 && Math.abs((lamportsToUsd("15000", 150) ?? 0) - 0.00225) < 1e-12 &&
      lamportsToUsd("15000", null) === null && lamportsToUsd("15000", undefined) === null && lamportsToUsd("15000", 0) === null &&
      lamportsToUsd("15000", -1) === null && lamportsToUsd("15000", NaN) === null && lamportsToUsd("-15000", 150) === null && lamportsToUsd("abc", 150) === null;
    // The plan: the server states SOL's price when it has one, and a plan without one is still a plan.
    const withPrice = walkthroughLendPlan(LEND_STATES[0].tx, NOW);
    const shape = withPrice.terms.solPriceUsd === 150 && validateLendPlanShape(withPrice) === null &&
      validateLendPlanShape({ ...withPrice, terms: { ...withPrice.terms, solPriceUsd: null } }) === null &&
      validateLendPlanShape({ ...withPrice, terms: { ...withPrice.terms, solPriceUsd: undefined } }) === null &&
      validateLendPlanShape({ ...withPrice, terms: { ...withPrice.terms, solPriceUsd: -3 } }) === "invalid_plan" &&
      validateLendPlanShape({ ...withPrice, terms: { ...withPrice.terms, solPriceUsd: "150" as unknown as number } }) === "invalid_plan";
    const sheet = readFileSync(join(process.cwd(), "src/components/lend/LendConfirmSheet.tsx"), "utf8");
    const handler = readFileSync(join(process.cwd(), "src/server/lendExecution/lendExecutionHandler.ts"), "utf8");
    const wiring =
      // Under the figure, in the swap step's own sub-line style, through the fee formatter ("<$0.01", never "$0.00").
      /formatFeeUsd\(lamportsToUsd\(lamports\.replace\(\/\^-\/, ""\), t\.solPriceUsd\)\)/.test(sheet) &&
      (sheet.match(/\{rentUsd && <span className="swap-confirm__value-usd">\{rentUsd\}<\/span>\}/g) ?? []).length === 2 &&
      /\{feeUsd && <span className="swap-confirm__value-usd">\{feeUsd\}<\/span>\}/.test(sheet) &&
      // The price is best-effort on the server: it can never block or fail a plan.
      /try \{\s*const price = deps\.solUsdPrice \? await deps\.solUsdPrice\(\) : null;[\s\S]{0,200}\} catch \{\s*solPriceUsd = null;\s*\}/.test(handler);
    return arithmetic && shape && wiring;
  })(), "dollar equivalents");

  add("KL-34: the setup cost's tooltip says what the SOL is for and that it is not ours — in Ashot's words", (() =>
    LEND_SETUP_LABEL === "One-time Kamino account setup" &&
    LEND_SETUP_INFO === "This SOL funds the creation of your Kamino lending account. It isn’t a WealthSmith fee."
  )(), "setup tooltip");

  add("KL-35: declined in the wallet — Ashot's sentence, and Review Deposit back to the confirm step; no other ending gains it", (() => {
    const sheet = readFileSync(join(process.cwd(), "src/components/lend/LendConfirmSheet.tsx"), "utf8");
    const all: LendFailureCopyKey[] = ["unavailable", "insufficient_balance", "insufficient_sol", "no_position", "verification_failed", "expired", "declined", "submit_failed", "reverted", "confirm_timeout"];
    return lendFailureCopy("deposit", "declined").title === "Deposit Canceled" &&
      lendFailureCopy("deposit", "declined").desc === "Your funds haven’t moved. The request was declined in your wallet, so no transaction was submitted." &&
      lendFailureCopy("withdraw", "declined").desc === lendFailureCopy("deposit", "declined").desc &&
      // The button carries the name of the screen it returns to.
      lendSubpageTitle("deposit") === "Review Deposit" && lendSubpageTitle("withdraw") === "Review Withdrawal" &&
      /onRetry && lendOffersReview\(failure\) \? \([\s\S]{0,260}secondaryLabel=\{LEND_CLOSE_LABEL\} onSecondary=\{onCancel\} primary=\{\{ kind: "button", label: lendSubpageTitle\(kind\), onClick: onRetry \}\}/.test(sheet) &&
      all.filter((f) => lendOffersReview(f)).join() === "declined" &&
      // Still never restarted once something may land.
      !lendOffersRetry("confirm_timeout") && !lendOffersReview("confirm_timeout");
  })(), "declined");

  add("KL-36: couldn't prepare — Ashot's sentence, the same for a deposit and a withdrawal, and Try Again stays", (() =>
    lendFailureCopy("deposit", "unavailable").title === "Couldn’t Prepare Your Deposit" &&
    lendFailureCopy("withdraw", "unavailable").title === "Couldn’t Prepare Your Withdrawal" &&
    lendFailureCopy("deposit", "unavailable").desc === "Your funds haven’t moved. No transaction was submitted. Please try again." &&
    lendFailureCopy("withdraw", "unavailable").desc === lendFailureCopy("deposit", "unavailable").desc &&
    // The sentence asks for another try, and the screen offers one.
    lendOffersRetry("unavailable") && LEND_RETRY_LABEL === "Try Again"
  )(), "couldn't prepare");

  add("KL-37: Not Enough USDC names the amount and the balance — the server's own figure, digits only, and the sentence never invents one", await (async () => {
    // The server: the refusal carries the USDC it found; nothing is built or simulated.
    const short = await handlerWith({ getBalances: async () => ({ lamports: 1_000_000_000n, tokenRaw: 1_204_311n }) }).handler({ method: "POST", body });
    const server = short.status === 422 && short.body.error === "insufficient_balance" && short.body.availableRaw === "1204311";
    // The browser: keeps the figure only when it is plain digits.
    const answer = (json: unknown) => (async () => ({ status: 422, ok: false, json: async () => json })) as unknown as typeof fetch;
    const req = { actionId: "lend:1", kind: "deposit" as const, amountRaw: set.amountRaw, walletPublicKey: set.wallet };
    const got = async (json: unknown) => { const r = await fetchLendExecutionPlan(req, { fetchImpl: answer(json), apiBase: "" }); return r.ok ? "ok" : `${r.error}:${r.availableRaw ?? "-"}`; };
    const client = (await got({ error: "insufficient_balance", availableRaw: "1204311" })) === "insufficient_balance:1204311" &&
      (await got({ error: "insufficient_balance" })) === "insufficient_balance:-" &&
      (await got({ error: "insufficient_balance", availableRaw: "1.2" })) === "insufficient_balance:-" &&
      (await got({ error: "insufficient_balance", availableRaw: 1204311 })) === "insufficient_balance:-" &&
      (await got({ error: "insufficient_sol", availableRaw: "12345678" })) === "insufficient_sol:12345678" && (await got({ error: "insufficient_sol" })) === "insufficient_sol:-" &&
      (await got({ error: "no_position", availableRaw: "1204311" })) === "no_position:-";
    // The flow: the figure reaches the failed state, and a fresh start drops it.
    const ctx = { kind: "deposit" as const, amountRaw: set.amountRaw, walletPublicKey: set.wallet, nowMs: NOW };
    const preparing = reduceLendFlow(LEND_FLOW_INITIAL, { type: "prepare" });
    const failedState = reduceLendFlow(preparing, { type: "plan", resolution: resolveLendPlan({ ok: false, error: "insufficient_balance", availableRaw: "1204311" }, ctx) });
    const flow = failedState.phase === "failed" && failedState.failure === "insufficient_balance" && failedState.availableRaw === "1204311" &&
      reduceLendFlow(preparing, { type: "plan", resolution: resolveLendPlan({ ok: false, error: "insufficient_balance" }, ctx) }).availableRaw == null;
    // The words: Ashot's sentence with both figures; the same sentence without numbers when one is missing.
    const copy = lendFailureCopy("deposit", "insufficient_balance", { amountText: "2.5 USDC", availableText: "1.2 USDC" });
    const words = copy.title === "Not Enough USDC" &&
      copy.desc === "You’re trying to deposit 2.5 USDC, but only 1.2 USDC is available in your wallet. Add USDC to continue." &&
      lendFailureCopy("deposit", "insufficient_balance").desc === "You’re trying to deposit more USDC than is available in your wallet. Add USDC to continue." &&
      lendFailureCopy("deposit", "insufficient_balance", { amountText: "2.5 USDC", availableText: null }).desc === lendFailureCopy("deposit", "insufficient_balance").desc;
    // The screen: the balance to the cent, rounded DOWN — never more than the wallet holds.
    const sheet = readFileSync(join(process.cwd(), "src/components/lend/LendConfirmSheet.tsx"), "utf8");
    const screen = /formatUsdcTokens\(\(\(BigInt\(availableRaw\) \/ 10_000n\) \* 10_000n\)\.toString\(\)\)\} USDC/.test(sheet) && /lendFailureCopy\(kind, failure, \{ amountText, availableText \}\)/.test(sheet);
    return server && client && flow && words && screen;
  })(), "not enough USDC");

  add("KL-38: Not Enough SOL for Setup — the same shape: what is needed, the SOL the wallet holds (the server's figure), what to do", await (async () => {
    // The server: a first deposit whose simulation fails for a wallet under the setup ceiling is refused with the SOL it holds.
    const F1 = REAL_KAMINO_DEPOSIT_FIRST_TIME;
    const short = await handlerWith({ getBalances: async () => ({ lamports: 12_345_678n, tokenRaw: 50_000_000n }), simulate: async () => ({ err: { InsufficientFundsForRent: {} }, lamports: null, tokenRaw: null }) }, on, F1)
      .handler({ method: "POST", body: { ...body, walletPublicKey: F1.wallet, amountRaw: F1.amountRaw } });
    const server = short.status === 422 && short.body.error === "insufficient_sol" && short.body.availableRaw === "12345678";
    // The flow carries it to the failed state.
    const ctx = { kind: "deposit" as const, amountRaw: F1.amountRaw, walletPublicKey: F1.wallet, nowMs: NOW };
    const st = reduceLendFlow(reduceLendFlow(LEND_FLOW_INITIAL, { type: "prepare" }), { type: "plan", resolution: resolveLendPlan({ ok: false, error: "insufficient_sol", availableRaw: "12345678" }, ctx) });
    const flow = st.failure === "insufficient_sol" && st.availableRaw === "12345678";
    // The words.
    const withFigure = lendFailureCopy("deposit", "insufficient_sol", { availableText: "0.0123 SOL" });
    const words = withFigure.title === "Not Enough SOL for Setup" &&
      withFigure.desc === "You need about 0.03 SOL to set up your Kamino account, but only 0.0123 SOL is available in your wallet. Add SOL to continue." &&
      lendFailureCopy("deposit", "insufficient_sol").desc === "You need about 0.03 SOL to set up your Kamino account. Add SOL to continue.";
    // The screen: SOL to four decimals, rounded DOWN.
    const sheet = readFileSync(join(process.cwd(), "src/components/lend/LendConfirmSheet.tsx"), "utf8");
    const screen = /failure === "insufficient_sol" \? `\$\{formatSolFromLamports\(\(\(BigInt\(availableRaw\) \/ 100_000n\) \* 100_000n\)\.toString\(\)\)\} SOL`/.test(sheet) &&
      formatSolFromLamports(((12_345_678n / 100_000n) * 100_000n).toString()) === "0.0123" && formatSolFromLamports(((99_999n / 100_000n) * 100_000n).toString()) === "0";
    return server && flow && words && screen;
  })(), "not enough SOL");

  add("KL-39: a plan the app's own check refused — \"Deposit Stopped\", in Ashot's words, and no way to push it through", (() =>
    lendFailureCopy("deposit", "verification_failed").title === "Deposit Stopped" &&
    lendFailureCopy("deposit", "verification_failed").desc === "We couldn’t verify that the prepared transaction matched your deposit details, so we stopped before requesting wallet approval. Your funds haven’t moved." &&
    lendFailureCopy("withdraw", "verification_failed").title === "Withdrawal Stopped" &&
    lendFailureCopy("withdraw", "verification_failed").desc === "We couldn’t verify that the prepared transaction matched your withdrawal details, so we stopped before requesting wallet approval. Your funds haven’t moved." &&
    // Not something a retry fixes, and not something to review again: Close alone.
    !lendOffersRetry("verification_failed") && !lendOffersReview("verification_failed")
  )(), "stopped");

  add("KL-40: a withdrawal of everything shows its amount plainly — the position's value, with no \"All (about …)\" around it", (() => {
    const modal = readFileSync(join(process.cwd(), "src/components/lend/LendReviewModal.tsx"), "utf8");
    const flow = readFileSync(join(process.cwd(), "src/components/lend/LendFlowSection.tsx"), "utf8");
    return lendWithdrawAllText("15,496.523861") === "15,496.523861 USDC" && !/All \(about/.test(lendWithdrawAllText("1")) &&
      // Both places that show it before the plan exists use the same text.
      /lendWithdrawAllText\(formatUsdcTokens\(review\.approxAllRaw\)\)/.test(modal) && /lendWithdrawAllText\(formatUsdcTokens\(approxAllRaw \?\? "0"\)\)/.test(flow);
  })(), "withdraw all amount");

  add("KL-41: analytics — the deposit / withdraw funnel reports itself from the flow's own transitions, once per arrival", (() => {
    const ctx = (over: Partial<LendTransitionContext> = {}): LendTransitionContext => ({ kind: "deposit", venue: "kamino", failure: null, firstTimeSetup: false, sinceApprovalMs: null, alreadyOpened: false, alreadyReady: false, ...over });
    const ev = (previous: LendFlowState["phase"], next: LendFlowState["phase"], over: Partial<LendTransitionContext> = {}) => JSON.stringify(lendEventForTransition(previous, next, ctx(over)));
    const happy =
      ev("idle", "preparing") === '{"name":"lend_confirm_opened","kind":"deposit","venue":"kamino"}' &&
      ev("preparing", "ready", { firstTimeSetup: true }) === '{"name":"lend_terms_ready","kind":"deposit","venue":"kamino","firstTimeSetup":true}' &&
      ev("ready", "awaiting_wallet") === '{"name":"lend_approved","kind":"deposit","venue":"kamino"}' &&
      ev("awaiting_wallet", "confirming") === '{"name":"lend_submitted","kind":"deposit","venue":"kamino"}' &&
      ev("confirming", "confirmed", { sinceApprovalMs: 1840.6 }) === '{"name":"lend_confirmed","kind":"deposit","venue":"kamino","durationMs":1841}' &&
      ev("confirming", "confirmed", { sinceApprovalMs: null }) === '{"name":"lend_confirmed","kind":"deposit","venue":"kamino","durationMs":0}' &&
      ev("idle", "preparing", { kind: "withdraw" }) === '{"name":"lend_confirm_opened","kind":"withdraw","venue":"kamino"}';
    const endings =
      ev("awaiting_wallet", "failed", { failure: "declined" }) === '{"name":"lend_declined","kind":"deposit","venue":"kamino"}' &&
      ev("confirming", "failed", { failure: "confirm_timeout" }) === '{"name":"lend_confirm_timeout","kind":"deposit","venue":"kamino"}' &&
      // After Approve: the wallet could not send it, or the chain rejected it.
      ev("awaiting_wallet", "failed", { failure: "submit_failed" }) === '{"name":"lend_failed","kind":"deposit","venue":"kamino","reason":"submit_failed"}' &&
      ev("confirming", "failed", { failure: "reverted" }) === '{"name":"lend_failed","kind":"deposit","venue":"kamino","reason":"reverted"}' &&
      // Before Approve: we could not, or would not, offer terms — each with our own key.
      (["unavailable", "insufficient_balance", "insufficient_sol", "no_position", "verification_failed", "expired"] as const)
        .every((f) => ev("preparing", "failed", { failure: f }) === `{"name":"lend_not_offered","kind":"deposit","venue":"kamino","reason":"${f}"}`);
    const once =
      // A retry runs preparing → ready again; neither arrival is counted twice, and nothing else is suppressed.
      ev("failed", "preparing", { alreadyOpened: true }) === "null" && ev("preparing", "ready", { alreadyReady: true }) === "null" &&
      ev("ready", "awaiting_wallet", { alreadyOpened: true, alreadyReady: true }) === '{"name":"lend_approved","kind":"deposit","venue":"kamino"}' &&
      // No phase change, or back to the start: nothing happened.
      ev("ready", "ready") === "null" && ev("failed", "idle") === "null" && ev("preparing", "failed", { failure: null }) === "null";
    // Amended 2026-12-10: every event says where — Kamino lending, Jupiter Lend or a Kamino vault.
    const venues = ev("idle", "preparing", { venue: "jupiter_lend" }) === '{"name":"lend_confirm_opened","kind":"deposit","venue":"jupiter_lend"}' &&
      ev("ready", "awaiting_wallet", { venue: "kamino_vault" }) === '{"name":"lend_approved","kind":"deposit","venue":"kamino_vault"}' &&
      ev("preparing", "failed", { venue: "kamino_vault", failure: "no_position" }) === '{"name":"lend_not_offered","kind":"deposit","venue":"kamino_vault","reason":"no_position"}';
    return happy && endings && once && venues;
  })(), "lend funnel");

  add("KL-42: analytics — no event can carry an amount, a balance, a SOL cost, an address or a signature", (() => {
    // Every event the flow can produce, for both kinds, driven through the real reducer with a real plan
    // whose figures we know — then every property value is checked against all of them.
    const plan = walkthroughLendPlan(LEND_STATES.find((x) => x.tx.firstTimeSetup)!.tx, NOW);
    const secrets = [
      plan.terms.amountRaw, plan.terms.amountTokens, plan.terms.solCostLamports, plan.terms.networkFeeLamports, plan.terms.accountRentLamports,
      plan.verification.simulatedAssetDeltaRaw, plan.unsignedTransaction, plan.planId, REAL_KAMINO_DEPOSIT_FIRST_TIME.wallet, POSITION_IDENTITY.reserveAddress,
      "5pretendSignatureWalkthroughOnly1111111111111111111111111111111111111111111111111111111", "1204311", String(plan.terms.solPriceUsd),
    ];
    const phases: Array<LendFlowState["phase"]> = ["idle", "preparing", "ready", "awaiting_wallet", "confirming", "confirmed", "failed"];
    const failures: Array<LendFlowState["failure"]> = [null, "unavailable", "insufficient_balance", "insufficient_sol", "no_position", "verification_failed", "expired", "declined", "submit_failed", "reverted", "confirm_timeout"];
    const events: LendEvent[] = [];
    for (const venue of ["kamino", "jupiter_lend", "kamino_vault"] as const) for (const kind of ["deposit", "withdraw"] as const) for (const a of phases) for (const b of phases) for (const failure of failures) for (const first of [true, false]) {
      const e = lendEventForTransition(a, b, { kind, venue, failure, firstTimeSetup: first, sinceApprovalMs: 1234, alreadyOpened: false, alreadyReady: false });
      if (e) events.push(e);
    }
    const allowedKeys = new Set(["name", "kind", "venue", "firstTimeSetup", "durationMs", "reason"]);
    const names = new Set(events.map((e) => e.name));
    const closed = events.length > 0 && events.every((e) => Object.keys(e).every((k) => allowedKeys.has(k)));
    const clean = events.every((e) => lendEventPropertyValues(e).every((v) =>
      typeof v === "boolean" || v === "deposit" || v === "withdraw" || v === "kamino" || v === "jupiter_lend" || v === "kamino_vault" || (typeof v === "number" && v === 1234) ||
      (typeof v === "string" && /^[a-z_]+$/.test(v) && !secrets.includes(v))));
    const noSecret = events.every((e) => { const text = JSON.stringify(e); return secrets.every((x) => x.length < 4 || !text.includes(x)); });
    // All nine names are reachable, and nothing else exists.
    const all = ["lend_confirm_opened", "lend_terms_ready", "lend_approved", "lend_submitted", "lend_confirmed", "lend_declined", "lend_confirm_timeout", "lend_not_offered", "lend_failed"];
    // The flow never imports an analytics transport: it emits to whatever the host provides.
    const root = join(process.cwd(), "src");
    const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const flow = readFileSync(join(root, "components/lend/LendFlowSection.tsx"), "utf8");
    const eventsSrc = readFileSync(join(root, "suggestions/lendExecution/lendEvents.ts"), "utf8");
    const seam = readFileSync(join(root, "components/swapExecution/swapFlowEvents.ts"), "utf8");
    const wiring = !/posthog|analytics\/analytics/i.test(strip(flow)) && !/posthog|analytics\/analytics/i.test(strip(eventsSrc)) &&
      /const emit = useContext\(SwapFlowEventsContext\);/.test(flow) && /if \(event && emit\) emit\(event\);/.test(flow) &&
      /export type SwapFlowEvent = SwapExecutionEvent \| TrimEvent \| LendEvent( \| [A-Za-z]+Event)*;/.test(seam) &&
      // The event is built from the plan's own flag and the flow's own state — never from an amount.
      /firstTimeSetup: state\.plan\?\.terms\.firstTimeSetup === true,/.test(flow) && !/amountRaw|signature|walletPublicKey/.test(flow.slice(flow.indexOf("const event = lendEventForTransition"), flow.indexOf("if (event && emit) emit(event);")));
    return closed && clean && noSecret && all.every((n) => names.has(n as LendEvent["name"])) && names.size === all.length && wiring;
  })(), "lend event boundary");

  add("KL-43: a deposit or withdrawal signed too late ends plainly, and Approve prepares a fresh transaction (the staking fix, here too)", (() => {
    const SIG = "5pretendSignatureWalkthroughOnly1111111111111111111111111111111111111111111111111111111";
    const base = walkthroughLendPlan(LEND_STATES[0].tx, NOW);
    const run = (...events: LendFlowEvent[]) => events.reduce(reduceLendFlow, LEND_FLOW_INITIAL);
    const toWallet: LendFlowEvent[] = [{ type: "prepare" }, { type: "plan", resolution: { ok: true, plan: base } }, { type: "approve" }];
    const toConfirming: LendFlowEvent[] = [...toWallet, { type: "submitted", outcome: { kind: "submitted", signature: SIG } }];
    const fresher = { ...base, planId: "fresher", lastValidBlockHeight: base.lastValidBlockHeight + 100 };
    const other = { ...base, planId: "other", terms: { ...base.terms, networkFeeLamports: String(Number(base.terms.networkFeeLamports) + 1) } };
    const expired = run(...toConfirming, { type: "confirmation", state: "expired" });
    const replanned = run(...toWallet, { type: "replan", plan: other });
    const refreshed = run(...toWallet, { type: "refreshed", plan: fresher });
    const flow =
      // "expired" is a definite ending that may be retried — the one failure after signing that may.
      expired.phase === "failed" && expired.failure === "not_landed" && lendOffersRetry("not_landed") && !lendOffersRetry("confirm_timeout") && !lendOffersReview("not_landed") &&
      run(...toConfirming, { type: "confirmation", state: "failed" }).failure === "reverted" &&
      run(...toConfirming, { type: "confirmation", state: "expired" }, { type: "prepare" }).phase === "preparing" &&
      // Different figures → shown first, approved again. Same figures → the fresh plan is the one signed.
      replanned.phase === "ready" && replanned.plan?.planId === "other" &&
      refreshed.phase === "awaiting_wallet" && refreshed.plan?.planId === "fresher" && refreshed.plan?.lastValidBlockHeight === base.lastValidBlockHeight + 100 &&
      // Both are possible only between the press and the wallet — never once something was sent, never before the press.
      run(...toConfirming, { type: "replan", plan: other }).phase === "confirming" && run(...toConfirming, { type: "refreshed", plan: fresher }).plan?.planId === base.planId &&
      run({ type: "prepare" }, { type: "plan", resolution: { ok: true, plan: base } }, { type: "refreshed", plan: fresher }).plan?.planId === base.planId;

    const t = base.terms;
    const all = { ...t, withdrawAll: true, kind: "withdraw" as const, amountRaw: "15493198952" };
    const same =
      sameShownLendTerms(t, fresher.terms) && sameShownLendTerms(t, { ...t, solPriceUsd: 999 }) &&
      !sameShownLendTerms(t, other.terms) && !sameShownLendTerms(t, { ...t, amountRaw: String(BigInt(t.amountRaw) + 1n) }) &&
      !sameShownLendTerms(t, { ...t, solCostLamports: "1" }) && !sameShownLendTerms(t, { ...t, accountRentLamports: "1" }) &&
      !sameShownLendTerms(t, { ...t, firstTimeSetup: !t.firstTimeSetup }) && !sameShownLendTerms(t, { ...t, kind: t.kind === "deposit" ? "withdraw" : "deposit" }) &&
      !sameShownLendTerms(t, { ...t, withdrawAll: !t.withdrawAll }) && !sameShownLendTerms(t, { ...t, assetMint: "x" }) &&
      // A withdrawal of EVERYTHING: the position grows every second, so the fresh figure may be a little MORE — never less, never beyond the tolerance.
      sameShownLendTerms(all, all) && sameShownLendTerms(all, { ...all, amountRaw: "15493199400" }) &&
      sameShownLendTerms(all, { ...all, amountRaw: String(15493198952n + (15493198952n * 10n) / 10_000n + 2n) }) &&
      !sameShownLendTerms(all, { ...all, amountRaw: String(15493198952n + (15493198952n * 10n) / 10_000n + 3n) }) &&
      !sameShownLendTerms(all, { ...all, amountRaw: "15493198951" }) && !sameShownLendTerms(all, { ...all, amountRaw: "abc" }) &&
      // The allowance is ONLY for a withdrawal of everything: a stated amount must match to the last unit.
      !sameShownLendTerms({ ...all, withdrawAll: false }, { ...all, withdrawAll: false, amountRaw: "15493198953" });

    const ev = (failure: LendFlowState["failure"]) => JSON.stringify(lendEventForTransition("confirming", "failed", { kind: "deposit", venue: "kamino", failure, firstTimeSetup: false, sinceApprovalMs: 40_000, alreadyOpened: true, alreadyReady: true }));
    const copy = lendFailureCopy("deposit", "not_landed"), copyW = lendFailureCopy("withdraw", "not_landed");
    const root = join(process.cwd(), "src");
    const section = readFileSync(join(root, "components/lend/LendFlowSection.tsx"), "utf8");
    const sheet = readFileSync(join(root, "components/lend/LendConfirmSheet.tsx"), "utf8");
    return flow && same &&
      // Counted with the confirmations that did not arrive — no new event name, nothing new in an event.
      ev("not_landed") === '{"name":"lend_confirm_timeout","kind":"deposit","venue":"kamino"}' &&
      copy.title === "Your Deposit Expired" && copyW.title === "Your Withdrawal Expired" && /^Your funds haven’t moved\./.test(copy.desc) && copy.desc === copyW.desc &&
      copy.desc === stakeFailureCopy("stake", "not_landed").desc &&
      // The gallery shows it.
      LEND_STATES.some((st) => st.key === "signed-late" && st.preset?.(walkthroughLendPlan(st.tx, NOW)).failure === "not_landed") &&
      // The screen prepares a fresh plan on Approve, checks it the same way, sends the last valid block of the plan it
      // actually signed, and shows no link for a transaction that never existed.
      // (2026-12-09: the request and the check now also carry the destination — Kamino unless the review says Jupiter Lend.)
      // Amended 2026-12-10: the Kamino Vault's vault travels with the request and the check (undefined for every other venue).
      /const fresh = resolveLendPlan\(await planFetcher\(\{ venue, actionId, kind, amountRaw, walletPublicKey: wallet, vault \}\), \{ venue, kind, amountRaw, walletPublicKey: wallet, vault, nowMs: Date\.now\(\) \}\);/.test(section) &&
      /if \(fresh\.ok && !sameShownLendTerms\(shown\.terms, fresh\.plan\.terms\)\) \{\s*sendingRef\.current = false;\s*dispatch\(\{ type: "replan", plan: fresh\.plan \}\);\s*return;/.test(section) &&
      /if \(fresh\.ok\) \{ toSend = fresh\.plan; dispatch\(\{ type: "refreshed", plan: fresh\.plan \}\); \}/.test(section) &&
      /sentPlanRef\.current = toSend;\s*const outcome = await \(aroundWallet \? aroundWallet\(toSend, \(\) => submit\(toSend\)\) : submit\(toSend\)\);/.test(section) &&
      /confirmationFetcher\(signature, \{ lastValidBlockHeight: sentPlanRef\.current\?\.lastValidBlockHeight \?\? null \}\)/.test(section) &&
      /if \(result\.ok && result\.state === "expired"\) \{ dispatch\(\{ type: "confirmation", state: "expired" \}\); return; \}/.test(section) &&
      /\{explorer && failure !== "not_landed" && \(/.test(sheet);
  })(), "lend signed too late");

  add("KL-44: right-sized limits (2026-12-04, Phantom's simulation warning) — measured units + 40% and data + 10%, capped; the check accepts ONE loaded-data limit up to 64 MiB; the fee follows the lower limit", await (async () => {
    // The mainnet measurement of 4 Dec: a 1 USDC deposit used 130,941 units and loaded 21,250,263 bytes.
    const b = rightSizedComputeBudget({ unitsConsumed: 130_941, loadedAccountsDataSize: 21_250_263 });
    const sizing = b != null && b.unitLimit === 184_000 && b.loadedDataLimit === 23_592_960 &&
      rightSizedComputeBudget({ unitsConsumed: 40_000, loadedAccountsDataSize: null })?.unitLimit === 80_000 &&
      rightSizedComputeBudget({ unitsConsumed: 40_000, loadedAccountsDataSize: null })?.loadedDataLimit === null &&
      rightSizedComputeBudget({ unitsConsumed: 1_300_000, loadedAccountsDataSize: 70_000_000 })?.unitLimit === 1_400_000 &&
      rightSizedComputeBudget({ unitsConsumed: 1_300_000, loadedAccountsDataSize: 70_000_000 })?.loadedDataLimit === KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES &&
      rightSizedComputeBudget({ unitsConsumed: 0, loadedAccountsDataSize: 1 }) === null;
    // The shared check: one loaded-data limit, sane; a second, a zero or one past 64 MiB is refused.
    const CB = "ComputeBudget111111111111111111111111111111";
    const tag4 = (bytes: number): LendInstruction => { const d = new Uint8Array(5); d[0] = 4; new DataView(d.buffer).setUint32(1, bytes, true); return { programId: CB, data: d, accounts: [] }; };
    const exp = expect(REAL_KAMINO_DEPOSIT_EXISTING);
    const check = verifyKaminoLendInstructions([tag4(23_592_960), ...dep], exp).ok &&
      !verifyKaminoLendInstructions([tag4(23_592_960), tag4(23_592_960), ...dep], exp).ok &&
      !verifyKaminoLendInstructions([tag4(0), ...dep], exp).ok &&
      !verifyKaminoLendInstructions([tag4(KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES + 1), ...dep], exp).ok;
    // The builder: with a measurement it states our limits (Kamino's 1,000,000 replaced); without one, nothing changes.
    const set = REAL_KAMINO_DEPOSIT_EXISTING;
    const measured = await buildKaminoLendTransaction({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw },
      { rpc: rpcStub(set, { measureCompute: async () => ({ unitsConsumed: 130_941, loadedAccountsDataSize: 21_250_263 }) }), fetchImpl: kaminoStub(set).fetchImpl, now: () => NOW });
    const plain = await buildKaminoLendTransaction({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw },
      { rpc: rpcStub(set), fetchImpl: kaminoStub(set).fetchImpl, now: () => NOW });
    const limits = (tx: string) => {
      const d = decodeKaminoLendTransaction(tx);
      if (!d.ok) return null;
      const cb = d.instructions.filter((ix) => ix.programId === CB);
      const u32 = (ix: LendInstruction) => new DataView(ix.data.buffer, ix.data.byteOffset).getUint32(1, true);
      return { unit: cb.filter((ix) => ix.data[0] === 2).map(u32), loaded: cb.filter((ix) => ix.data[0] === 4).map(u32), fee: kaminoLendNetworkFeeLamports(d.instructions) };
    };
    const m = measured.kind === "built" ? limits(measured.unsignedTransaction) : null;
    const p = plain.kind === "built" ? limits(plain.unsignedTransaction) : null;
    const builder = m != null && m.unit.join() === "184000" && m.loaded.join() === "23592960" && m.fee === 5_000n + 1_840n &&
      p != null && p.loaded.length === 0 && p.unit.length === 1 && p.unit[0] > 184_000 &&
      measured.kind === "built" && verifyKaminoLendTransaction(measured.unsignedTransaction, exp).ok;
    // A failed measurement keeps the first transaction.
    const failing = await buildKaminoLendTransaction({ kind: set.kind, walletPublicKey: set.wallet, amountRaw: set.amountRaw },
      { rpc: rpcStub(set, { measureCompute: async () => { throw new Error("rpc down"); } }), fetchImpl: kaminoStub(set).fetchImpl, now: () => NOW });
    const fallback = failing.kind === "built" && limits(failing.unsignedTransaction)?.loaded.length === 0;
    return sizing && check && builder && fallback;
  })(), "right-sized limits");

  return checks;
}
