/**
 * In-app native SOL staking (stake / unstake / withdraw through the approved validator) — the SERVER
 * lane and the rule set. Held here:
 *
 *   1. the rule set a staking transaction must pass — on transactions our own builder produces and on
 *      tampered copies of them (above all: both authorities of a new stake account are the wallet);
 *   2. reading a stake account's own bytes, on REAL captured accounts;
 *   3. the builder — what it reads, what it assembles, and what it refuses before building;
 *   4. the judgement of the simulated result, to the lamport;
 *   5. the execute route — off by default, and the caller never chooses the validator or an authority.
 *
 * Offline: the RPC is stubbed with real captured account records; the builder, the compiler and the
 * rule set run for real.
 */
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import {
  NATIVE_STAKE_ALLOWED_PROGRAM_IDS,
  NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION,
  NATIVE_STAKE_MIN_DELEGATION_LAMPORTS,
  NATIVE_STAKE_VOTE_ACCOUNT,
  STAKE_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  decodeCreateAccountWithSeed,
  decodeNativeStakeTransaction,
  decodeStakeAccount,
  decodeStakeInitialize,
  nativeStakeNetworkFeeLamports,
  nativeStakeSeed,
  stakeLifecycle,
  stakeLockupInForce,
  verifyNativeStakeInstructions,
  verifyNativeStakeTransaction,
  type StakeExpectation,
  type StakeStructuralResult,
} from "../stakeExecution/nativeStakeVerification";
import { expectedWalletDeltaLamports, lamportsToSolString } from "../stakeExecution/stakeExecutionContracts";
import type { LendInstruction } from "../lendExecution/kaminoLendVerification";
import { JUPITER_NATIVE_STAKE_VOTE_ACCOUNT } from "../nativeValidatorMarketData";
import {
  NATIVE_STAKE_COMPUTE_UNITS,
  NATIVE_STAKE_COMPUTE_UNIT_PRICE,
  VOTE_PROGRAM_ID,
  buildNativeStakeTransaction,
  type NativeStakeBuildRpc,
  type StakeChainAccount,
} from "../../server/stakeExecution/nativeStakeBuilder";
import { expectedStakeWalletDelta, judgeStakeAccountsAfter, simulateAndVerifyStake, type StakeSimulationRpc } from "../../server/stakeExecution/stakePlanVerification";
import { STAKE_EXECUTION_ENABLED_KEY, STAKE_PLAN_TTL_MS, createStakeExecuteHandler } from "../../server/stakeExecution/stakeExecutionHandler";
import { REAL_STAKE_CAPTURE } from "./realStakeAccounts";
import type { FixtureCheck } from "./fixtureCheck";

const C = REAL_STAKE_CAPTURE;
const EPOCH = C.capturedAtEpoch;
const RENT = BigInt(C.rentExemptLamports);
const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const BLOCKHASH = SYSTEM_PROGRAM_ID; // any 32-byte value decodes as a blockhash
const OWNER = C.active[0].wallet;
const STAKER = C.created.wallet; // the wallet the captured NEW stake belongs to
const OTHER = C.inactive.wallet;
const AMOUNT = BigInt(C.created.amountLamports);

const bytes = (b64: string): Uint8Array => Uint8Array.from(Buffer.from(b64, "base64"));
const chain = (a: { lamports: string; data: string }, owner: string = STAKE_PROGRAM_ID): StakeChainAccount => ({ lamports: BigInt(a.lamports), owner, data: bytes(a.data) });
const walletAccount = (lamports: bigint): StakeChainAccount => ({ lamports, owner: SYSTEM_PROGRAM_ID, data: new Uint8Array() });
const u64 = (v: bigint): Uint8Array => { const out = new Uint8Array(8); let x = v; for (let i = 0; i < 8; i++) { out[i] = Number(x & 0xffn); x >>= 8n; } return out; };
const patched = (data: Uint8Array, offset: number, patch: Uint8Array): Uint8Array => { const out = Uint8Array.from(data); out.set(patch, offset); return out; };
const key = (address: string): Uint8Array => new PublicKey(address).toBytes();
const reason = (r: StakeStructuralResult) => (r.ok ? "ok" : r.reason);

/** The chain, stubbed: a map of accounts, plus the network's parameters as captured. */
function rpcStub(accounts: Record<string, StakeChainAccount | null>, over: Partial<NativeStakeBuildRpc & StakeSimulationRpc> = {}): NativeStakeBuildRpc & StakeSimulationRpc & { asked: string[][] } {
  const asked: string[][] = [];
  return {
    asked,
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 4321 }),
    getAccounts: async (addresses) => { asked.push(addresses); return addresses.map((a) => accounts[a] ?? null); },
    getRentExemptLamports: async () => RENT,
    getMinimumDelegationLamports: async () => BigInt(C.minimumDelegationLamports),
    // 324,000 slots left at a measured 215 ms each. The builder passes the measured figure on; it holds no slot length of its own.
    getEpoch: async () => ({ epoch: EPOCH, slotIndex: 108_000, slotsInEpoch: 432_000, epochEndsInSeconds: 69_660 }),
    simulate: async () => ({ err: null, accounts: null }),
    ...over,
  };
}
const VOTE: Record<string, StakeChainAccount> = { [NATIVE_STAKE_VOTE_ACCOUNT]: { lamports: 1n, owner: VOTE_PROGRAM_ID, data: new Uint8Array() } };
const clone = (ixs: LendInstruction[]): LendInstruction[] => ixs.map((ix) => ({ programId: ix.programId, data: Uint8Array.from(ix.data), accounts: ix.accounts.map((a) => ({ ...a })) }));
/** A copy with one instruction changed. */
function withIx(ixs: LendInstruction[], index: number, change: (ix: LendInstruction) => void): LendInstruction[] {
  const out = clone(ixs);
  change(out[index]);
  return out;
}

export async function runNativeStakeExecutionFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  // ---- what the builder produces, offline, for the three actions ----
  const stakeBuilt = await buildNativeStakeTransaction({ kind: "stake", walletPublicKey: STAKER, amountLamports: AMOUNT.toString() }, { rpc: rpcStub(VOTE), now: () => NOW });
  const active = C.active.map((a) => a.address);
  const activeAccounts = Object.fromEntries(C.active.map((a) => [a.address, chain(a)]));
  const unstakeBuilt = await buildNativeStakeTransaction({ kind: "unstake", walletPublicKey: OWNER, stakeAccounts: active }, { rpc: rpcStub(activeAccounts), now: () => NOW });
  const withdrawBuilt = await buildNativeStakeTransaction({ kind: "withdraw", walletPublicKey: OTHER, stakeAccounts: [C.inactive.address] }, { rpc: rpcStub({ [C.inactive.address]: chain(C.inactive) }), now: () => NOW });
  if (stakeBuilt.kind !== "built" || unstakeBuilt.kind !== "built" || withdrawBuilt.kind !== "built") {
    add("NS-0: the builder produces all three transactions offline", false, JSON.stringify([stakeBuilt.kind, unstakeBuilt.kind, withdrawBuilt.kind]));
    return checks;
  }
  const stakeExpect: StakeExpectation = { kind: "stake", walletPublicKey: STAKER, amountLamports: AMOUNT.toString(), rentLamports: RENT.toString() };
  const unstakeExpect: StakeExpectation = { kind: "unstake", walletPublicKey: OWNER, stakeAccounts: active };
  const withdrawExpect: StakeExpectation = { kind: "withdraw", walletPublicKey: OTHER, withdrawals: [{ stakeAccount: C.inactive.address, lamports: C.inactive.lamports }] };
  const decode = (tx: string): LendInstruction[] => { const d = decodeNativeStakeTransaction(tx); return d.ok ? d.instructions : []; };
  const stakeIxs = decode(stakeBuilt.unsignedTransaction);
  const unstakeIxs = decode(unstakeBuilt.unsignedTransaction);
  const withdrawIxs = decode(withdrawBuilt.unsignedTransaction);
  // In a stake: [limit, price, create, initialize, delegate].
  const CREATE = 2, INIT = 3, DELEGATE = 4;
  const stakeAccount = stakeBuilt.stakeAccounts[0].address;

  add("NS-1: the rule set accepts the three transactions we build — and reads back the new stake account and its seed", (() => {
    const s = verifyNativeStakeTransaction(stakeBuilt.unsignedTransaction, stakeExpect);
    const created = decodeCreateAccountWithSeed(stakeIxs[CREATE].data);
    const init = decodeStakeInitialize(stakeIxs[INIT].data);
    return s.ok && s.stakeAccount === stakeAccount && s.seed === nativeStakeSeed(0) &&
      verifyNativeStakeTransaction(unstakeBuilt.unsignedTransaction, unstakeExpect).ok &&
      verifyNativeStakeTransaction(withdrawBuilt.unsignedTransaction, withdrawExpect).ok &&
      // The bytes say what we claim: funded by and derived from the wallet, the amount plus rent, owned by the Stake program…
      created != null && created.base === STAKER && created.lamports === AMOUNT + RENT && created.space === 200n && created.owner === STAKE_PROGRAM_ID &&
      // …and BOTH authorities are the wallet, with no lockup and no custodian.
      init != null && init.staker === STAKER && init.withdrawer === STAKER && init.lockupEpoch === 0n && init.lockupUnixTimestamp === 0n && init.custodian === SYSTEM_PROGRAM_ID &&
      // One signature, no lookup tables, and it fits comfortably in one transaction.
      VersionedTransaction.deserialize(bytes(stakeBuilt.unsignedTransaction)).message.header.numRequiredSignatures === 1 &&
      VersionedTransaction.deserialize(bytes(stakeBuilt.unsignedTransaction)).message.addressTableLookups.length === 0 &&
      bytes(stakeBuilt.unsignedTransaction).length < 1232;
  })(), "accepts our own");

  add("NS-2: THE AUTHORITIES — a stake whose withdrawer or staker is anyone but the wallet fails, as does any lockup or custodian", (() => {
    const v = (ixs: LendInstruction[]) => reason(verifyNativeStakeInstructions(ixs, stakeExpect));
    const init = (offset: number, patch: Uint8Array) => withIx(stakeIxs, INIT, (ix) => { ix.data = patched(ix.data, offset, patch); });
    return v(stakeIxs) === "ok" &&
      v(init(36, key(OTHER))) === "authority_mismatch" && // someone else may withdraw it
      v(init(4, key(OTHER))) === "authority_mismatch" && // someone else may redelegate or unstake it
      v(init(76, u64(BigInt(EPOCH + 100)))) === "lockup_not_allowed" && // locked until a later epoch
      v(init(68, u64(4_102_444_800n))) === "lockup_not_allowed" && // locked until a date
      v(init(84, key(OTHER))) === "lockup_not_allowed" && // a custodian who could override
      // Delegation must be authorised by the wallet too.
      v(withIx(stakeIxs, DELEGATE, (ix) => { ix.accounts[5] = { address: OTHER, signer: false }; })) === "authority_mismatch";
  })(), "authorities");

  add("NS-3: a stake goes to the ONE approved validator, for exactly the amount shown, funded by and derived from the wallet", (() => {
    const v = (ixs: LendInstruction[], e: StakeExpectation = stakeExpect) => reason(verifyNativeStakeInstructions(ixs, e));
    const created = decodeCreateAccountWithSeed(stakeIxs[CREATE].data);
    if (created == null) return false;
    const seedEnd = 44 + created.seed.length;
    const create = (offset: number, patch: Uint8Array) => withIx(stakeIxs, CREATE, (ix) => { ix.data = patched(ix.data, offset, patch); });
    return NATIVE_STAKE_VOTE_ACCOUNT === JUPITER_NATIVE_STAKE_VOTE_ACCOUNT &&
      v(withIx(stakeIxs, DELEGATE, (ix) => { ix.accounts[1] = { address: OTHER, signer: false }; })) === "validator_mismatch" &&
      v(create(seedEnd, u64(AMOUNT + RENT + 1n))) === "amount_mismatch" && // one lamport more than shown
      v(create(seedEnd, u64(AMOUNT + RENT - 1n))) === "amount_mismatch" &&
      v(stakeIxs, { ...stakeExpect, amountLamports: (AMOUNT + 1n).toString() } as StakeExpectation) === "amount_mismatch" && // asked for a different amount
      v(stakeIxs, { ...stakeExpect, amountLamports: (NATIVE_STAKE_MIN_DELEGATION_LAMPORTS - 1n).toString() } as StakeExpectation) === "amount_mismatch" && // under the minimum
      v(create(4, key(OTHER))) === "funder_mismatch" && // derived from someone else's address
      v(withIx(stakeIxs, CREATE, (ix) => { ix.accounts[0] = { address: OTHER, signer: true }; })) === "signer_mismatch" && // funded (and signed) by someone else
      v(create(seedEnd + 16, key(SYSTEM_PROGRAM_ID))) === "account_mismatch" && // not a stake account at all
      v(create(seedEnd + 8, u64(201n))) === "instruction_malformed" &&
      v(create(44, Uint8Array.from([0x78]))) === "instruction_malformed" && // a seed that is not one of ours
      // The three steps act on ONE account.
      v(withIx(stakeIxs, INIT, (ix) => { ix.accounts[0] = { address: OTHER, signer: false }; })) === "account_mismatch" &&
      v(withIx(stakeIxs, DELEGATE, (ix) => { ix.accounts[0] = { address: OTHER, signer: false }; })) === "account_mismatch";
  })(), "validator + amount");

  add("NS-4: nothing rides along — other programs, extra instructions, foreign signers, table-loaded accounts and oversized fees all fail", (() => {
    const v = (ixs: LendInstruction[], e: StakeExpectation = stakeExpect) => reason(verifyNativeStakeInstructions(ixs, e));
    const transfer: LendInstruction = { programId: SYSTEM_PROGRAM_ID, data: Uint8Array.from([2, 0, 0, 0, ...u64(1_000_000_000n)]), accounts: [{ address: STAKER, signer: true }, { address: OTHER, signer: false }] };
    const token: LendInstruction = { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: Uint8Array.from([3]), accounts: [] };
    const limit = (units: number): LendInstruction => ({ programId: "ComputeBudget111111111111111111111111111111", data: Uint8Array.from([2, units & 0xff, (units >> 8) & 0xff, (units >> 16) & 0xff, (units >> 24) & 0xff]), accounts: [] });
    const priced = (p: bigint): LendInstruction => ({ programId: "ComputeBudget111111111111111111111111111111", data: Uint8Array.from([3, ...u64(p)]), accounts: [] });
    return NATIVE_STAKE_ALLOWED_PROGRAM_IDS.length === 3 &&
      v([...stakeIxs, transfer]) === "action_count" && // a transfer tacked on the end
      v([...stakeIxs.slice(0, CREATE), transfer, ...stakeIxs.slice(CREATE + 1)]) === "instruction_malformed" && // a transfer in the create's place
      v([...stakeIxs, token]) === "program_not_allowed" &&
      v(withIx(stakeIxs, DELEGATE, (ix) => { ix.accounts[3] = { address: null, signer: false }; })) === "lookup_table_not_allowed" &&
      v(withIx(stakeIxs, DELEGATE, (ix) => { ix.accounts.push({ address: OTHER, signer: true }); })) === "signer_mismatch" &&
      v(stakeIxs.slice(1)) === "compute_budget_not_recognized" && // no limit: the fee cannot be stated
      v([limit(200_001), ...stakeIxs.slice(1)]) === "compute_budget_too_high" &&
      v([stakeIxs[0], priced(200_001n), ...stakeIxs.slice(2)]) === "compute_budget_too_high" &&
      v([stakeIxs[0], stakeIxs[0], ...stakeIxs.slice(1)]) === "compute_budget_not_recognized" &&
      // A second stake in the same transaction is not "one stake".
      v([...stakeIxs, ...stakeIxs.slice(CREATE)]) === "action_count" &&
      // The fee payer must be the wallet, and it must be the only signature asked for.
      reason(verifyNativeStakeTransaction(stakeBuilt.unsignedTransaction, { ...stakeExpect, walletPublicKey: OTHER })) === "signer_mismatch" &&
      reason(verifyNativeStakeTransaction("not-a-transaction", stakeExpect)) === "undecodable";
  })(), "no riders");

  add("NS-5: UNSTAKE touches exactly the chosen accounts, each once, authorised by the wallet — and can never be a withdraw", (() => {
    const v = (ixs: LendInstruction[], e: StakeExpectation = unstakeExpect) => reason(verifyNativeStakeInstructions(ixs, e));
    const first = 2; // [limit, price, deactivate, deactivate]
    return unstakeIxs.length === 4 && v(unstakeIxs) === "ok" &&
      v(unstakeIxs, { ...unstakeExpect, stakeAccounts: [active[0]] } as StakeExpectation) === "action_count" && // one more than asked for
      v(unstakeIxs.slice(0, 3)) === "action_count" && // one fewer
      v(withIx(unstakeIxs, first, (ix) => { ix.accounts[0] = { address: C.inactive.address, signer: false }; })) === "account_mismatch" && // an account nobody chose
      v(withIx(unstakeIxs, first + 1, (ix) => { ix.accounts[0] = { address: active[0], signer: false }; })) === "account_mismatch" && // the same account twice
      v(withIx(unstakeIxs, first, (ix) => { ix.accounts[2] = { address: OTHER, signer: false }; })) === "authority_mismatch" &&
      v(withIx(unstakeIxs, first, (ix) => { ix.data = Uint8Array.from([4, 0, 0, 0, ...u64(1n)]); })) === "instruction_not_allowed" && // a withdraw dressed as an unstake
      v(unstakeIxs, { ...unstakeExpect, stakeAccounts: [] } as StakeExpectation) === "expectation_invalid" &&
      v(unstakeIxs, { ...unstakeExpect, stakeAccounts: [active[0], active[0]] } as StakeExpectation) === "expectation_invalid" &&
      NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION === 10;
  })(), "unstake");

  add("NS-6: WITHDRAW sends every lamport to the wallet, for exactly the stated amount, from exactly the chosen accounts", (() => {
    const v = (ixs: LendInstruction[], e: StakeExpectation = withdrawExpect) => reason(verifyNativeStakeInstructions(ixs, e));
    const W = 2; // [limit, price, withdraw]
    const amount = BigInt(C.inactive.lamports);
    return v(withdrawIxs) === "ok" &&
      v(withIx(withdrawIxs, W, (ix) => { ix.accounts[1] = { address: OWNER, signer: false }; })) === "destination_mismatch" && // paid out to someone else
      v(withIx(withdrawIxs, W, (ix) => { ix.data = patched(ix.data, 4, u64(amount - 1n)); })) === "amount_mismatch" &&
      v(withIx(withdrawIxs, W, (ix) => { ix.data = patched(ix.data, 4, u64(amount + 1n)); })) === "amount_mismatch" &&
      v(withdrawIxs, { ...withdrawExpect, withdrawals: [{ stakeAccount: C.inactive.address, lamports: (amount - 1n).toString() }] } as StakeExpectation) === "amount_mismatch" &&
      v(withIx(withdrawIxs, W, (ix) => { ix.accounts[0] = { address: active[0], signer: false }; })) === "account_mismatch" &&
      v(withIx(withdrawIxs, W, (ix) => { ix.accounts[4] = { address: OWNER, signer: false }; })) === "authority_mismatch" &&
      v(withIx(withdrawIxs, W, (ix) => { ix.accounts.push({ address: OWNER, signer: false }); })) === "instruction_malformed" && // a custodian account: a lockup override
      v(withIx(withdrawIxs, W, (ix) => { ix.data = Uint8Array.from([5, 0, 0, 0]); })) === "instruction_not_allowed" &&
      v([...withdrawIxs, withdrawIxs[W]]) === "action_count";
  })(), "withdraw");

  add("NS-7: a stake account's own bytes are read correctly — on real accounts — and its place in its life follows from its epochs", (() => {
    const a = decodeStakeAccount(bytes(C.active[0].data));
    const i = decodeStakeAccount(bytes(C.inactive.data));
    const n = decodeStakeAccount(bytes(C.created.data));
    if (a == null || i == null || n == null || a.delegation == null || i.delegation == null || n.delegation == null) return false;
    const e = BigInt(EPOCH);
    const real = a.state === "delegated" && a.staker === OWNER && a.withdrawer === OWNER && a.delegation.voter === NATIVE_STAKE_VOTE_ACCOUNT &&
      a.delegation.stakeLamports > 5_000_000_000n && a.delegation.stakeLamports < BigInt(C.active[0].lamports) && stakeLifecycle(a, e) === "active" &&
      // Unstaked in the previous epoch: cooled down.
      i.delegation.deactivationEpoch === e - 1n && stakeLifecycle(i, e) === "inactive" && i.staker === OTHER && i.withdrawer === OTHER &&
      // A new stake: delegated for exactly the amount, starting this epoch; the balance is the amount plus the rent we funded.
      n.delegation.stakeLamports === AMOUNT && BigInt(C.created.lamports) === AMOUNT + RENT && n.delegation.activationEpoch === e && stakeLifecycle(n, e) === "activating" &&
      n.staker === STAKER && n.withdrawer === STAKER && n.lockup.epoch === 0n && n.lockup.custodian === SYSTEM_PROGRAM_ID;
    const life = (activation: bigint, deactivation: bigint) => stakeLifecycle({ ...a, delegation: { ...a.delegation!, activationEpoch: activation, deactivationEpoch: deactivation } }, e);
    const U = 18_446_744_073_709_551_615n;
    const lifecycle = life(e, U) === "activating" && life(e - 1n, U) === "active" && life(e - 5n, e) === "deactivating" && life(e - 5n, e - 1n) === "inactive" &&
      life(e, e) === "inactive" && // unstaked in the epoch it was staked: it never became active
      stakeLifecycle({ ...a, state: "initialized", delegation: null }, e) === "inactive" && stakeLifecycle({ ...a, state: "uninitialized", delegation: null }, e) === null;
    const locks = !stakeLockupInForce(a, e, 1_800_000_000n) && stakeLockupInForce({ ...a, lockup: { ...a.lockup, epoch: e + 1n } }, e, 1_800_000_000n) &&
      stakeLockupInForce({ ...a, lockup: { ...a.lockup, unixTimestamp: 1_800_000_001n } }, e, 1_800_000_000n);
    return real && lifecycle && locks && decodeStakeAccount(new Uint8Array(199)) === null && decodeStakeAccount(patched(bytes(C.active[0].data), 0, Uint8Array.from([9, 0, 0, 0]))) === null;
  })(), "account bytes");

  add("NS-8: the builder — the first free address, the network's minimum, a real validator, and nothing built for a wallet it should refuse", await (async () => {
    const stake = (rpc: NativeStakeBuildRpc, amount = AMOUNT) => buildNativeStakeTransaction({ kind: "stake", walletPublicKey: STAKER, amountLamports: amount.toString() }, { rpc, now: () => NOW });
    const stakeProgram = new PublicKey(STAKE_PROGRAM_ID);
    const seedAddress = async (i: number) => (await PublicKey.createWithSeed(new PublicKey(STAKER), nativeStakeSeed(i), stakeProgram)).toBase58();
    // Addresses 0 and 1 are taken: the next free one is used.
    const taken = { ...VOTE, [await seedAddress(0)]: chain(C.active[0]), [await seedAddress(1)]: chain(C.active[1]) };
    const third = await stake(rpcStub(taken));
    const all: Record<string, StakeChainAccount> = { ...VOTE };
    for (let i = 0; i < 64; i++) all[await seedAddress(i)] = chain(C.active[0]);
    const none = await stake(rpcStub(all));
    const small = await stake(rpcStub(VOTE), NATIVE_STAKE_MIN_DELEGATION_LAMPORTS - 1n);
    // Even if the network reported a lower minimum, ours holds; and a higher one is obeyed.
    const lowered = await stake(rpcStub(VOTE, { getMinimumDelegationLamports: async () => 1n }), NATIVE_STAKE_MIN_DELEGATION_LAMPORTS - 1n);
    const raised = await stake(rpcStub(VOTE, { getMinimumDelegationLamports: async () => 2_000_000_000n }));
    const noValidator = await stake(rpcStub({}));
    const wrongValidator = await stake(rpcStub({ [NATIVE_STAKE_VOTE_ACCOUNT]: walletAccount(1n) }));
    const down = await stake(rpcStub(VOTE, { getEpoch: async () => { throw new Error("rpc"); } }));
    // The pace could not be measured: the plan still goes out, with no time estimate — never an assumed one.
    const unmeasured = await stake(rpcStub(VOTE, { getEpoch: async () => ({ epoch: EPOCH, slotIndex: 108_000, slotsInEpoch: 432_000, epochEndsInSeconds: null }) }));
    return stakeBuilt.stakeAccounts[0].address === (await seedAddress(0)) && stakeBuilt.amountLamports === AMOUNT && stakeBuilt.rentLamports === RENT && stakeBuilt.stakeAccounts[0].lamports === AMOUNT + RENT &&
      stakeBuilt.epoch === EPOCH && stakeBuilt.epochEndsInSeconds === 69_660 &&
      unmeasured.kind === "built" && unmeasured.epochEndsInSeconds === null && unmeasured.epoch === EPOCH &&
      third.kind === "built" && third.stakeAccounts[0].address === (await seedAddress(2)) &&
      none.kind === "unavailable" &&
      small.kind === "refused" && small.reason === "below_minimum" && lowered.kind === "refused" && raised.kind === "refused" && raised.reason === "below_minimum" &&
      noValidator.kind === "unavailable" && wrongValidator.kind === "unavailable" && down.kind === "unavailable" &&
      // The fee is the base fee plus the stated limit at the stated price — nothing hidden.
      nativeStakeNetworkFeeLamports(stakeIxs) === 5_000n + (BigInt(NATIVE_STAKE_COMPUTE_UNITS.stake) * BigInt(NATIVE_STAKE_COMPUTE_UNIT_PRICE) + 999_999n) / 1_000_000n;
  })(), "builder: stake");

  add("NS-9: the builder acts only on stake that is entirely the wallet's own — and only when the action is possible right now", await (async () => {
    const act = (kind: "unstake" | "withdraw", wallet: string, accounts: Record<string, StakeChainAccount | null>, addresses: string[]) =>
      buildNativeStakeTransaction({ kind, walletPublicKey: wallet, stakeAccounts: addresses }, { rpc: rpcStub(accounts), now: () => NOW });
    const a0 = C.active[0];
    const data = bytes(a0.data);
    const one = (d: Uint8Array, lamports = a0.lamports) => ({ [a0.address]: { lamports: BigInt(lamports), owner: STAKE_PROGRAM_ID, data: d } });
    const r = async (p: Promise<Awaited<ReturnType<typeof act>>>) => { const x = await p; return x.kind === "built" ? "built" : x.kind === "refused" ? x.reason : "unavailable"; };
    const deactivating = patched(data, 172, u64(BigInt(EPOCH)));
    const cooled = patched(data, 172, u64(BigInt(EPOCH - 1)));
    const locked = patched(cooled, 84, u64(BigInt(EPOCH + 10)));
    const out = [
      await r(act("unstake", OWNER, one(data), [a0.address])), // earning: can be unstaked
      await r(act("unstake", OTHER, one(data), [a0.address])), // somebody else's stake
      await r(act("unstake", OWNER, one(patched(data, 44, key(OTHER))), [a0.address])), // the wallet may unstake it but not withdraw it
      await r(act("unstake", OWNER, one(patched(data, 12, key(OTHER))), [a0.address])), // the wallet may withdraw it but not unstake it
      await r(act("unstake", OWNER, { [a0.address]: { lamports: 5n, owner: SYSTEM_PROGRAM_ID, data } }, [a0.address])), // not a stake account
      await r(act("unstake", OWNER, {}, [a0.address])), // does not exist
      await r(act("unstake", OWNER, one(deactivating), [a0.address])), // already unstaking
      await r(act("unstake", OWNER, one(cooled), [a0.address])), // already unstaked
      await r(act("withdraw", OWNER, one(data), [a0.address])), // still earning
      await r(act("withdraw", OWNER, one(deactivating), [a0.address])), // cooling down
      await r(act("withdraw", OWNER, one(cooled), [a0.address])), // cooled down: can be withdrawn
      await r(act("withdraw", OWNER, one(locked), [a0.address])), // cooled down but locked
      await r(act("withdraw", OTHER, one(cooled), [a0.address])), // somebody else's
      await r(act("unstake", OWNER, one(data), [a0.address, a0.address])), // the same account twice
      await r(act("unstake", OWNER, one(data), [OWNER])), // the wallet itself is not a stake account
      await r(act("unstake", OWNER, one(data), [])),
    ];
    const want = ["built", "not_your_stake_account", "not_your_stake_account", "not_your_stake_account", "not_your_stake_account", "not_your_stake_account",
      "already_unstaking", "already_unstaking", "cooling_down", "cooling_down", "built", "locked", "not_your_stake_account", "unavailable", "unavailable", "unavailable"];
    // Unstake states the accounts' whole balances; withdraw takes each account whole.
    const totals = unstakeBuilt.amountLamports === BigInt(C.active[0].lamports) + BigInt(C.active[1].lamports) && unstakeBuilt.rentLamports === 0n &&
      withdrawBuilt.amountLamports === BigInt(C.inactive.lamports) && withdrawBuilt.stakeAccounts[0].lamports === BigInt(C.inactive.lamports);
    return out.join() === want.join() && totals;
  })(), "builder: unstake + withdraw");

  // ---- the simulated result, to the lamport ----
  const FEE = nativeStakeNetworkFeeLamports(stakeIxs) ?? 0n;
  const stakeParams = { kind: "stake" as const, transaction: VersionedTransaction.deserialize(bytes(stakeBuilt.unsignedTransaction)), walletPublicKey: STAKER, amountLamports: AMOUNT, rentLamports: RENT, networkFeeLamports: FEE, stakeAccounts: stakeBuilt.stakeAccounts, epoch: EPOCH };
  const BEFORE = 7_000_000_000n;
  const createdAfter: StakeChainAccount = { lamports: AMOUNT + RENT, owner: STAKE_PROGRAM_ID, data: bytes(C.created.data) };
  const simStake = (walletAfter: bigint, account: StakeChainAccount | null = createdAfter, before = BEFORE) =>
    simulateAndVerifyStake(stakeParams, rpcStub({ [STAKER]: walletAccount(before) }, { simulate: async () => ({ err: null, accounts: [walletAccount(walletAfter), account] }) }));

  add("NS-10: the simulation must show the stated effect EXACTLY — a lamport out, a wrong authority, validator or amount, and no plan is offered", await (async () => {
    const want = BEFORE - AMOUNT - RENT - FEE;
    const ok = await simStake(want);
    const why = async (p: ReturnType<typeof simStake>) => { const x = await p; return x.ok ? "ok" : `${x.reason}:${x.detail}`; };
    const d = bytes(C.created.data);
    const acct = (data: Uint8Array, lamports = AMOUNT + RENT, owner: string = STAKE_PROGRAM_ID): StakeChainAccount => ({ lamports, owner, data });
    return ok.ok && ok.walletDeltaLamports === -(AMOUNT + RENT + FEE) && expectedStakeWalletDelta(stakeParams) === -(AMOUNT + RENT + FEE) &&
      (await why(simStake(want - 1n))) === `wallet_delta_mismatch:${-(AMOUNT + RENT + FEE) - 1n}` && // one lamport more left the wallet
      (await why(simStake(want + 1n))).startsWith("wallet_delta_mismatch") &&
      (await why(simStake(want, acct(patched(d, 44, key(OTHER)))))) === "stake_account_mismatch:authority" && // someone else could withdraw it
      (await why(simStake(want, acct(patched(d, 12, key(OTHER)))))) === "stake_account_mismatch:authority" &&
      (await why(simStake(want, acct(patched(d, 124, key(OTHER)))))) === "stake_account_mismatch:validator" &&
      (await why(simStake(want, acct(patched(d, 156, u64(AMOUNT - 1n)))))) === "stake_account_mismatch:delegated_amount" &&
      (await why(simStake(want, acct(patched(d, 84, u64(BigInt(EPOCH + 5))))))) === "stake_account_mismatch:lockup" &&
      (await why(simStake(want, acct(d, AMOUNT + RENT - 1n)))) === "stake_account_mismatch:balance" &&
      (await why(simStake(want, acct(d, AMOUNT + RENT, SYSTEM_PROGRAM_ID)))) === "stake_account_mismatch:not_a_stake_account" &&
      (await why(simStake(want, null))) === "stake_account_mismatch:not_a_stake_account" &&
      // The account's own `rentExemptReserve` field is NOT compared: on mainnet it holds a legacy figure, not the rent paid.
      (decodeStakeAccount(d)?.rentExemptReserveLamports ?? 0n) !== RENT &&
      // A wallet that cannot afford it is told so, with what it holds, before anything is simulated.
      (await why(simStake(0n, createdAfter, AMOUNT + RENT + FEE - 1n))) === `insufficient_sol:${AMOUNT + RENT + FEE - 1n}` &&
      (await why(simulateAndVerifyStake(stakeParams, rpcStub({ [STAKER]: walletAccount(BEFORE) }, { simulate: async () => ({ err: { InstructionError: [2, "Custom"] }, accounts: null }) })))) === "simulation_failed:InstructionError";
  })(), "simulation: stake");

  add("NS-11: an unstake leaves only the fee, with every account deactivated this epoch; a withdraw empties every account into the wallet", await (async () => {
    const fee = (ixs: LendInstruction[]) => nativeStakeNetworkFeeLamports(ixs) ?? 0n;
    const uParams = { kind: "unstake" as const, walletPublicKey: OWNER, amountLamports: unstakeBuilt.amountLamports, rentLamports: 0n, stakeAccounts: unstakeBuilt.stakeAccounts, epoch: EPOCH };
    const deactivated = C.active.map((a) => ({ lamports: BigInt(a.lamports), owner: STAKE_PROGRAM_ID as string, data: patched(bytes(a.data), 172, u64(BigInt(EPOCH))) }));
    const untouched = C.active.map((a) => chain(a));
    const wParams = { kind: "withdraw" as const, walletPublicKey: OTHER, amountLamports: withdrawBuilt.amountLamports, rentLamports: 0n, stakeAccounts: withdrawBuilt.stakeAccounts, epoch: EPOCH };
    return judgeStakeAccountsAfter(uParams, deactivated) === null &&
      judgeStakeAccountsAfter(uParams, untouched) === "not_deactivated" && // nothing actually happened
      judgeStakeAccountsAfter(uParams, [deactivated[0]]) === "account_count" &&
      judgeStakeAccountsAfter(uParams, [deactivated[0], { ...deactivated[1], lamports: deactivated[1].lamports - 1n }]) === "balance" && // an unstake moves no SOL
      expectedStakeWalletDelta({ ...uParams, networkFeeLamports: fee(unstakeIxs) }) === -fee(unstakeIxs) &&
      judgeStakeAccountsAfter(wParams, [null]) === null &&
      judgeStakeAccountsAfter(wParams, [{ lamports: 0n, owner: SYSTEM_PROGRAM_ID, data: new Uint8Array() }]) === null &&
      judgeStakeAccountsAfter(wParams, [chain(C.inactive)]) === "not_emptied" &&
      expectedStakeWalletDelta({ ...wParams, networkFeeLamports: fee(withdrawIxs) }) === BigInt(C.inactive.lamports) - fee(withdrawIxs);
  })(), "simulation: unstake + withdraw");

  // ---- the route ----
  const on = (k: string) => (k === STAKE_EXECUTION_ENABLED_KEY ? "true" : undefined);
  const body = { actionId: "stake:1", kind: "stake", amountLamports: AMOUNT.toString(), walletPublicKey: STAKER };
  const goodRpc = (over: Partial<NativeStakeBuildRpc & StakeSimulationRpc> = {}) =>
    rpcStub({ ...VOTE, [STAKER]: walletAccount(BEFORE) }, { simulate: async () => ({ err: null, accounts: [walletAccount(BEFORE - AMOUNT - RENT - FEE), createdAfter] }), ...over });
  const handlerWith = (env: (k: string) => string | undefined = on, rpc = goodRpc(), solUsdPrice?: () => Promise<number | null>) => {
    return { handler: createStakeExecuteHandler({ env, rpc, now: () => NOW, planId: () => "stake_test", solUsdPrice }), rpc };
  };

  add("NS-12: the route is OFF unless explicitly enabled, and a disabled route does no work", await (async () => {
    const results: boolean[] = [];
    for (const value of [undefined, "", "1", "yes", "TRUE"]) {
      const h = handlerWith((k) => (k === STAKE_EXECUTION_ENABLED_KEY ? value : undefined));
      const res = await h.handler({ method: "POST", body });
      results.push(res.status === 503 && res.body.error === "execution_disabled" && h.rpc.asked.length === 0);
    }
    // The swap and lend switches do not turn staking on.
    const other = handlerWith((k) => (k === "SWAP_EXECUTION_ENABLED" || k === "LEND_EXECUTION_ENABLED" ? "true" : undefined));
    const res = await other.handler({ method: "POST", body });
    return results.every(Boolean) && res.status === 503 && res.body.error === "execution_disabled";
  })(), "kill switch");

  add("NS-13: the caller names an action and an amount or accounts — never a validator, an authority, a URL or a key", await (async () => {
    const h = handlerWith();
    const err = async (b: Record<string, unknown>, method = "POST") => { const res = await h.handler({ method, body: b }); return res.status === 200 ? "200" : `${res.status}:${res.body.error}`; };
    const unstake = { actionId: "stake:2", kind: "unstake", walletPublicKey: OWNER, stakeAccounts: [active[0]] };
    const out = [
      await err({ ...body, voteAccount: NATIVE_STAKE_VOTE_ACCOUNT }), await err({ ...body, validator: "x" }), await err({ ...body, withdrawer: STAKER }), await err({ ...body, staker: STAKER }),
      await err({ ...body, custodian: "x" }), await err({ ...body, lockup: {} }), await err({ ...body, seed: "x" }),
      await err({ ...body, rpcUrl: "x" }), await err({ ...body, secretKey: "x" }),
      await err({ ...body, kind: "restake" }), await err({ ...body, amountLamports: "0" }), await err({ ...body, amountLamports: "1.5" }), await err({ ...body, amountLamports: 1500000000 }),
      await err({ ...body, amountLamports: "1000000000000001" }), await err({ ...body, stakeAccounts: [active[0]] }),
      await err({ ...unstake, amountLamports: "1" }), await err({ ...unstake, stakeAccounts: [] }), await err({ ...unstake, stakeAccounts: [active[0], active[0]] }),
      await err({ ...unstake, stakeAccounts: Array.from({ length: 11 }, (_, i) => C.active[i % 2].address) }), await err({ ...unstake, stakeAccounts: [OWNER] }), await err({ ...unstake, stakeAccounts: "all" }),
      await err({ ...body, walletPublicKey: "nope" }), await err({ ...body, actionId: "" }), await err(body, "GET"),
    ];
    const want = [
      ...Array(7).fill("400:destination_not_selectable"), "400:arbitrary_url_not_allowed", "400:credential_in_request",
      "400:invalid_kind", "400:invalid_amount", "400:invalid_amount", "400:invalid_amount", "400:invalid_amount", "400:invalid_accounts",
      "400:invalid_amount", "400:invalid_accounts", "400:invalid_accounts", "400:invalid_accounts", "400:invalid_accounts", "400:invalid_accounts",
      "400:invalid_wallet", "400:invalid_action", "405:method_not_allowed",
    ];
    return out.join(" ") === want.join(" ") && h.rpc.asked.length === 0;
  })(), "validation before any chain read");

  add("NS-14: an offered plan states the amount, the rent, the fee, the account and the epoch — and passes the rule set on its own bytes", await (async () => {
    const res = await handlerWith(on, goodRpc(), async () => 71.4).handler({ method: "POST", body });
    if (res.status !== 200) return false;
    const p = res.body, t = p.terms;
    const noPrice = await handlerWith(on, goodRpc(), async () => { throw new Error("price down"); }).handler({ method: "POST", body });
    return p.planId === "stake_test" && p.actionId === "stake:1" && t.kind === "stake" && t.validatorName === "Jupiter" && t.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT &&
      t.amountLamports === AMOUNT.toString() && t.rentLamports === RENT.toString() && t.networkFeeLamports === FEE.toString() &&
      t.stakeAccounts.length === 1 && t.stakeAccounts[0].address === stakeAccount && t.stakeAccounts[0].lamports === (AMOUNT + RENT).toString() &&
      t.epoch === EPOCH && t.epochEndsInSeconds === 69_660 && t.solPriceUsd === 71.4 &&
      p.verification.simulatedWalletDeltaLamports === (-(AMOUNT + RENT + FEE)).toString() &&
      expectedWalletDeltaLamports(t) === -(AMOUNT + RENT + FEE) &&
      p.expiresAt === new Date(NOW + STAKE_PLAN_TTL_MS).toISOString() && STAKE_PLAN_TTL_MS === 40_000 && p.lastValidBlockHeight === 4321 &&
      verifyNativeStakeTransaction(p.unsignedTransaction, stakeExpect).ok &&
      // A price that is down never blocks a plan: it is simply stated without one.
      noPrice.status === 200 && noPrice.body.terms.solPriceUsd === null;
  })(), "plan shape");

  add("NS-15: no plan is offered unverified — and the refusals a user can act on are named", await (async () => {
    const status = async (rpc: ReturnType<typeof goodRpc>, b: Record<string, unknown> = body) => { const res = await handlerWith(on, rpc).handler({ method: "POST", body: b }); return res.status === 200 ? "200" : `${res.status}:${res.body.error}${"availableRaw" in res.body && res.body.availableRaw ? `:${res.body.availableRaw}` : ""}`; };
    const a0 = C.active[0];
    const unstake = { actionId: "u", kind: "unstake", walletPublicKey: OWNER, stakeAccounts: [a0.address] };
    const withdraw = { actionId: "w", kind: "withdraw", walletPublicKey: OWNER, stakeAccounts: [a0.address] };
    const ownerRpc = (data: Uint8Array) => rpcStub({ [a0.address]: { lamports: BigInt(a0.lamports), owner: STAKE_PROGRAM_ID, data }, [OWNER]: walletAccount(BEFORE) });
    return (await status(goodRpc({ simulate: async () => ({ err: null, accounts: [walletAccount(BEFORE - AMOUNT - RENT - FEE - 1n), createdAfter] }) }))) === "503:unavailable" && // a lamport out
      (await status(goodRpc({ simulate: async () => ({ err: "AccountInUse", accounts: null }) }))) === "503:unavailable" &&
      (await status(goodRpc({ simulate: async () => { throw new Error("rpc"); } }))) === "503:unavailable" &&
      (await status(rpcStub({ ...VOTE, [STAKER]: walletAccount(1_000_000_000n) }))) === "422:insufficient_sol:1000000000" && // holds 1 SOL, needs 1.5 plus rent and fee
      (await status(goodRpc(), { ...body, amountLamports: "999999999" })) === "422:below_minimum" &&
      (await status(ownerRpc(patched(bytes(a0.data), 172, u64(BigInt(EPOCH)))), unstake)) === "422:already_unstaking" &&
      (await status(ownerRpc(bytes(a0.data)), withdraw)) === "422:cooling_down" &&
      (await status(ownerRpc(patched(patched(bytes(a0.data), 172, u64(BigInt(EPOCH - 1))), 84, u64(BigInt(EPOCH + 3)))), withdraw)) === "422:locked" &&
      (await status(ownerRpc(patched(bytes(a0.data), 44, key(OTHER))), unstake)) === "422:not_your_stake_account" &&
      // No RPC configured at all: nothing is offered.
      (await createStakeExecuteHandler({ env: on, rpc: null })({ method: "POST", body })).status === 503;
  })(), "verify before offering");

  add("NS-16: amounts never pass through floating point", (() =>
    lamportsToSolString("1500000000") === "1.5" && lamportsToSolString("1") === "0.000000001" && lamportsToSolString("1000000000") === "1" && lamportsToSolString("0") === "0" &&
    lamportsToSolString("9007199254740993000000000") === "9007199254740993" && lamportsToSolString("1.5") === null && lamportsToSolString("-1") === null &&
    expectedWalletDeltaLamports({ kind: "stake", amountLamports: "1500000000", rentLamports: "1666240", networkFeeLamports: "5400" }) === -1_501_671_640n &&
    expectedWalletDeltaLamports({ kind: "unstake", amountLamports: "5611876316", rentLamports: "0", networkFeeLamports: "5180" }) === -5_180n &&
    expectedWalletDeltaLamports({ kind: "withdraw", amountLamports: "1299678061", rentLamports: "0", networkFeeLamports: "5240" }) === 1_299_672_821n &&
    expectedWalletDeltaLamports({ kind: "stake", amountLamports: "x", rentLamports: "0", networkFeeLamports: "0" }) === null
  )(), "exact amounts");

  return checks;
}
