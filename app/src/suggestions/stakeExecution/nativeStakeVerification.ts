/**
 * nativeStakeVerification — the rule set a native SOL staking transaction must pass before it is offered
 * to a wallet. PURE: no network, no RPC. It runs in two places on the same bytes — on the server before
 * a plan is offered, and in the browser before the wallet is asked to sign — so a plan the server got
 * wrong (or a server that was tampered with) is still stopped by the app.
 *
 * THREE ACTIONS, all on Solana's own Stake program — there is no protocol contract here at all:
 *   stake    — open a stake account owned by the wallet, and delegate it to the ONE approved validator;
 *   unstake  — deactivate stake accounts the user chose (they cool down until the epoch ends);
 *   withdraw — take cooled-down stake accounts' whole balance back to the wallet, closing them.
 *
 * WHAT IS ESTABLISHED
 * -------------------
 *   • the only signer is the user's wallet, and it pays the fee;
 *   • every instruction belongs to a three-program allow-list (compute budget, System, Stake), and
 *     every instruction is one of the few kinds each action is made of — anything else fails;
 *   • STAKE: the new account is funded BY the wallet, is owned by the Stake program, and BOTH of its
 *     authorities — who may redelegate or deactivate it, and who may withdraw it — are the wallet
 *     itself, with no lockup and no custodian. It is delegated to the approved validator and to no
 *     other. The amount staked is exactly the amount shown.
 *   • UNSTAKE: exactly the accounts the user chose are deactivated, each once, by the wallet.
 *   • WITHDRAW: exactly the accounts the user chose are withdrawn, each once, each for exactly the
 *     stated amount, and every lamport goes to the wallet.
 *
 * THE ONE CHECK THAT MATTERS MOST is the withdraw authority. A stake account is "yours" because your
 * wallet is its withdrawer; a transaction that staked your SOL under someone else's withdraw authority
 * would look, on a confirm screen, exactly like a stake. This file reads both authorities out of the
 * Initialize instruction's own bytes and requires them to be the wallet.
 *
 * WHAT IS NOT ESTABLISHED HERE
 * ----------------------------
 * What the transaction DOES when it runs, and what the accounts it names currently are — that is the
 * simulation's and the server's job (stakePlanVerification): the SOL that leaves or arrives is the
 * stated amount, an account being unstaked really is the wallet's, one being withdrawn really has
 * cooled down. A NEW stake account's address is derived by the System program from the wallet and a
 * seed; this file requires the wallet to be that base and the three instructions to act on one and
 * the same account, and the System program itself refuses an address that does not match its seed.
 *
 * No address lookup tables are involved: every account is a static key, so there is nothing a checker
 * with no RPC cannot resolve. A table-loaded account is a failure.
 */
import { decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import { JUPITER_NATIVE_STAKE_VOTE_ACCOUNT } from "../nativeValidatorMarketData";

export const NATIVE_STAKE_VERIFICATION_VERSION = "native_stake_verification_1.0.0" as const;

export type StakeActionKind = "stake" | "unstake" | "withdraw";

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111" as const;
export const STAKE_PROGRAM_ID = "Stake11111111111111111111111111111111111111" as const;
export const COMPUTE_BUDGET_PROGRAM_ID = "ComputeBudget111111111111111111111111111111" as const;
export const SYSVAR_CLOCK_ID = "SysvarC1ock11111111111111111111111111111111" as const;
export const SYSVAR_RENT_ID = "SysvarRent111111111111111111111111111111111" as const;
export const SYSVAR_STAKE_HISTORY_ID = "SysvarStakeHistory1111111111111111111111111" as const;
export const STAKE_CONFIG_ID = "StakeConfig11111111111111111111111111111111" as const;

/** The ONE validator a stake may be delegated to: Jupiter's vote account. A caller never chooses it. */
export const NATIVE_STAKE_VOTE_ACCOUNT = JUPITER_NATIVE_STAKE_VOTE_ACCOUNT;
export const NATIVE_STAKE_VALIDATOR_NAME = "Jupiter" as const;

export const NATIVE_STAKE_ALLOWED_PROGRAM_IDS: readonly string[] = [COMPUTE_BUDGET_PROGRAM_ID, SYSTEM_PROGRAM_ID, STAKE_PROGRAM_ID] as const;

/** A stake account's size, fixed by the Stake program. */
export const STAKE_ACCOUNT_SPACE = 200n;
/** The network's minimum delegation (read live 2026-11-30: 1 SOL). The server re-reads it; this is the floor we never go under. */
export const NATIVE_STAKE_MIN_DELEGATION_LAMPORTS = 1_000_000_000n;
/** How many stake accounts one unstake or withdraw transaction may name. */
export const NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION = 10;
/** Ceilings on what we will sign for compute. The price ceiling is a fee ceiling, not a tuning knob. */
export const NATIVE_STAKE_MAX_COMPUTE_UNIT_LIMIT = 200_000;
export const NATIVE_STAKE_MAX_COMPUTE_UNIT_PRICE = 200_000;
/** Seeds we use for new stake accounts: "wealthsmith:<n>". Anything else is not one of ours. */
export const NATIVE_STAKE_SEED_PATTERN = /^wealthsmith:[0-9]{1,6}$/;
export const nativeStakeSeed = (index: number): string => `wealthsmith:${index}`;

/** System program instruction 3: CreateAccountWithSeed. Stake program: 0 Initialize, 2 Delegate, 4 Withdraw, 5 Deactivate. */
const SYSTEM_CREATE_ACCOUNT_WITH_SEED = 3;
const STAKE_INITIALIZE = 0;
const STAKE_DELEGATE = 2;
const STAKE_WITHDRAW = 4;
const STAKE_DEACTIVATE = 5;

export type StakeExpectation =
  | { kind: "stake"; walletPublicKey: string; /** Lamports to be staked (delegated). */ amountLamports: string; /** The stake account's rent-exempt reserve, funded on top of the amount. */ rentLamports: string }
  | { kind: "unstake"; walletPublicKey: string; stakeAccounts: readonly string[] }
  | { kind: "withdraw"; walletPublicKey: string; /** Each account and the exact lamports taken from it. */ withdrawals: ReadonlyArray<{ stakeAccount: string; lamports: string }> };

export type StakeStructuralFailure =
  | "undecodable"
  | "not_versioned"
  | "lookup_table_not_allowed"
  | "signer_mismatch"
  | "program_not_allowed"
  | "compute_budget_not_recognized"
  | "compute_budget_too_high"
  | "instruction_not_allowed"
  | "instruction_malformed"
  | "expectation_invalid"
  | "funder_mismatch"
  | "authority_mismatch"
  | "lockup_not_allowed"
  | "validator_mismatch"
  | "account_mismatch"
  | "action_count"
  | "amount_mismatch"
  | "destination_mismatch";

export type StakeStructuralResult =
  | { ok: true; /** stake: the new stake account's address. */ stakeAccount: string | null; /** stake: the seed it was created with. */ seed: string | null }
  | { ok: false; reason: StakeStructuralFailure; detail: string | null };

const fail = (reason: StakeStructuralFailure, detail: string | null = null): StakeStructuralResult => ({ ok: false, reason, detail });

function u32le(bytes: Uint8Array, offset: number): number | null {
  if (bytes.length < offset + 4) return null;
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}
function u64le(bytes: Uint8Array, offset: number): bigint | null {
  if (bytes.length < offset + 8) return null;
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(bytes[offset + i]);
  return v;
}
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** 32 bytes → base58, with no dependency: this file must stay runnable anywhere. */
function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = "";
  while (n > 0n) { out = BASE58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = "1" + out; }
  return out;
}
const pubkeyAt = (bytes: Uint8Array, offset: number): string | null => (bytes.length < offset + 32 ? null : base58(bytes.slice(offset, offset + 32)));
const isDigits = (v: string): boolean => /^[1-9][0-9]*$/.test(v);

/** What a CreateAccountWithSeed instruction says, read from its own bytes. */
export interface CreateWithSeedFacts { base: string; seed: string; lamports: bigint; space: bigint; owner: string }
export function decodeCreateAccountWithSeed(data: Uint8Array): CreateWithSeedFacts | null {
  if (u32le(data, 0) !== SYSTEM_CREATE_ACCOUNT_WITH_SEED) return null;
  const base = pubkeyAt(data, 4);
  const seedLength = u64le(data, 36);
  if (base == null || seedLength == null || seedLength > 32n) return null;
  const seedEnd = 44 + Number(seedLength);
  if (data.length !== seedEnd + 8 + 8 + 32) return null;
  let seed = "";
  for (const b of data.slice(44, seedEnd)) { if (b < 0x20 || b > 0x7e) return null; seed += String.fromCharCode(b); }
  const lamports = u64le(data, seedEnd);
  const space = u64le(data, seedEnd + 8);
  const owner = pubkeyAt(data, seedEnd + 16);
  if (lamports == null || space == null || owner == null) return null;
  return { base, seed, lamports, space, owner };
}

/** What a Stake Initialize instruction says: both authorities and the lockup. */
export interface StakeInitializeFacts { staker: string; withdrawer: string; lockupUnixTimestamp: bigint; lockupEpoch: bigint; custodian: string }
export function decodeStakeInitialize(data: Uint8Array): StakeInitializeFacts | null {
  if (u32le(data, 0) !== STAKE_INITIALIZE || data.length !== 4 + 32 + 32 + 8 + 8 + 32) return null;
  const staker = pubkeyAt(data, 4);
  const withdrawer = pubkeyAt(data, 36);
  const ts = u64le(data, 68);
  const epoch = u64le(data, 76);
  const custodian = pubkeyAt(data, 84);
  if (staker == null || withdrawer == null || ts == null || epoch == null || custodian == null) return null;
  return { staker, withdrawer, lockupUnixTimestamp: ts, lockupEpoch: epoch, custodian };
}

/** The rule set, on a normalized instruction list. */
export function verifyNativeStakeInstructions(instructions: LendInstruction[], expectation: StakeExpectation): StakeStructuralResult {
  const wallet = expectation.walletPublicKey;
  /** True only when the position is RESOLVED and equal. A table-loaded (null) address never matches. */
  const is = (ix: LendInstruction, index: number, address: string): boolean => ix.accounts[index]?.address === address;

  // Nothing may be table-loaded, and no instruction may be signed by anyone but the wallet.
  for (const ix of instructions) {
    for (const account of ix.accounts) {
      if (account.address == null) return fail("lookup_table_not_allowed");
      if (account.signer && account.address !== wallet) return fail("signer_mismatch", "foreign_signer");
    }
  }

  let unitLimitSeen = false;
  let unitPriceSeen = false;
  const actions: LendInstruction[] = [];
  for (const ix of instructions) {
    if (!NATIVE_STAKE_ALLOWED_PROGRAM_IDS.includes(ix.programId)) return fail("program_not_allowed", ix.programId);
    if (ix.programId === COMPUTE_BUDGET_PROGRAM_ID) {
      if (ix.data[0] === 2 && ix.data.length === 5) {
        if (unitLimitSeen) return fail("compute_budget_not_recognized", "limit_repeated");
        unitLimitSeen = true;
        if ((u32le(ix.data, 1) ?? Number.MAX_SAFE_INTEGER) > NATIVE_STAKE_MAX_COMPUTE_UNIT_LIMIT) return fail("compute_budget_too_high", "limit");
      } else if (ix.data[0] === 3 && ix.data.length === 9) {
        if (unitPriceSeen) return fail("compute_budget_not_recognized", "price_repeated");
        unitPriceSeen = true;
        if ((u64le(ix.data, 1) ?? BigInt(Number.MAX_SAFE_INTEGER)) > BigInt(NATIVE_STAKE_MAX_COMPUTE_UNIT_PRICE)) return fail("compute_budget_too_high", "price");
      } else {
        return fail("compute_budget_not_recognized");
      }
      continue;
    }
    actions.push(ix);
  }
  // The fee is read from the limit; a transaction that sets none has a fee we cannot state.
  if (!unitLimitSeen) return fail("compute_budget_not_recognized", "no_limit");

  if (expectation.kind === "stake") {
    if (!isDigits(expectation.amountLamports) || !isDigits(expectation.rentLamports)) return fail("expectation_invalid");
    const amount = BigInt(expectation.amountLamports);
    const rent = BigInt(expectation.rentLamports);
    if (amount < NATIVE_STAKE_MIN_DELEGATION_LAMPORTS) return fail("amount_mismatch", "below_minimum");
    // Exactly three, in the only order that can work: create, initialize, delegate.
    if (actions.length !== 3) return fail("action_count", String(actions.length));
    const [create, initialize, delegate] = actions;

    // 1. CREATE — funded by the wallet, derived from the wallet, owned by the Stake program.
    if (create.programId !== SYSTEM_PROGRAM_ID) return fail("instruction_not_allowed", "create_program");
    const created = decodeCreateAccountWithSeed(create.data);
    if (created == null) return fail("instruction_malformed", "create");
    if (create.accounts.length !== 2) return fail("instruction_malformed", "create_accounts");
    if (!is(create, 0, wallet) || !create.accounts[0].signer) return fail("funder_mismatch");
    if (created.base !== wallet) return fail("funder_mismatch", "base");
    if (!NATIVE_STAKE_SEED_PATTERN.test(created.seed)) return fail("instruction_malformed", "seed");
    if (created.owner !== STAKE_PROGRAM_ID) return fail("account_mismatch", "owner_program");
    if (created.space !== STAKE_ACCOUNT_SPACE) return fail("instruction_malformed", "space");
    // The amount: exactly what is staked plus the rent that keeps the account alive. Not a lamport more.
    if (created.lamports !== amount + rent) return fail("amount_mismatch");
    const stakeAccount = create.accounts[1].address as string;
    if (stakeAccount === wallet) return fail("account_mismatch", "stake_is_wallet");

    // 2. INITIALIZE — the same account; both authorities are the wallet; no lockup, no custodian.
    if (initialize.programId !== STAKE_PROGRAM_ID) return fail("instruction_not_allowed", "initialize_program");
    const init = decodeStakeInitialize(initialize.data);
    if (init == null) return fail("instruction_malformed", "initialize");
    if (initialize.accounts.length !== 2 || !is(initialize, 0, stakeAccount) || !is(initialize, 1, SYSVAR_RENT_ID)) return fail("account_mismatch", "initialize_accounts");
    if (init.staker !== wallet || init.withdrawer !== wallet) return fail("authority_mismatch");
    if (init.lockupUnixTimestamp !== 0n || init.lockupEpoch !== 0n || init.custodian !== SYSTEM_PROGRAM_ID) return fail("lockup_not_allowed");

    // 3. DELEGATE — the same account, to the approved validator, authorised by the wallet.
    if (delegate.programId !== STAKE_PROGRAM_ID) return fail("instruction_not_allowed", "delegate_program");
    if (u32le(delegate.data, 0) !== STAKE_DELEGATE || delegate.data.length !== 4) return fail("instruction_malformed", "delegate");
    if (delegate.accounts.length !== 6 || !is(delegate, 0, stakeAccount)) return fail("account_mismatch", "delegate_accounts");
    if (!is(delegate, 1, NATIVE_STAKE_VOTE_ACCOUNT)) return fail("validator_mismatch");
    if (!is(delegate, 2, SYSVAR_CLOCK_ID) || !is(delegate, 3, SYSVAR_STAKE_HISTORY_ID) || !is(delegate, 4, STAKE_CONFIG_ID)) return fail("account_mismatch", "delegate_sysvars");
    if (!is(delegate, 5, wallet) || !delegate.accounts[5].signer) return fail("authority_mismatch", "delegate_authority");
    return { ok: true, stakeAccount, seed: created.seed };
  }

  if (expectation.kind === "unstake") {
    const wanted = expectation.stakeAccounts;
    if (wanted.length === 0 || wanted.length > NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION || new Set(wanted).size !== wanted.length) return fail("expectation_invalid");
    if (wanted.includes(wallet)) return fail("expectation_invalid", "wallet_is_not_a_stake_account");
    if (actions.length !== wanted.length) return fail("action_count", String(actions.length));
    const seen = new Set<string>();
    for (const ix of actions) {
      if (ix.programId !== STAKE_PROGRAM_ID) return fail("instruction_not_allowed", ix.programId);
      if (u32le(ix.data, 0) !== STAKE_DEACTIVATE || ix.data.length !== 4) return fail("instruction_not_allowed", "not_deactivate");
      if (ix.accounts.length !== 3 || !is(ix, 1, SYSVAR_CLOCK_ID)) return fail("instruction_malformed", "deactivate_accounts");
      if (!is(ix, 2, wallet) || !ix.accounts[2].signer) return fail("authority_mismatch");
      const account = ix.accounts[0].address as string;
      if (!wanted.includes(account) || seen.has(account)) return fail("account_mismatch", "not_requested");
      seen.add(account);
    }
    return { ok: true, stakeAccount: null, seed: null };
  }

  // withdraw
  const wanted = expectation.withdrawals;
  if (wanted.length === 0 || wanted.length > NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION) return fail("expectation_invalid");
  const amounts = new Map<string, bigint>();
  for (const w of wanted) {
    if (!isDigits(w.lamports) || amounts.has(w.stakeAccount) || w.stakeAccount === wallet) return fail("expectation_invalid");
    amounts.set(w.stakeAccount, BigInt(w.lamports));
  }
  if (actions.length !== wanted.length) return fail("action_count", String(actions.length));
  const seen = new Set<string>();
  for (const ix of actions) {
    if (ix.programId !== STAKE_PROGRAM_ID) return fail("instruction_not_allowed", ix.programId);
    if (u32le(ix.data, 0) !== STAKE_WITHDRAW || ix.data.length !== 12) return fail("instruction_not_allowed", "not_withdraw");
    // No sixth account: a custodian is only ever needed to break a lockup, and we do not build those.
    if (ix.accounts.length !== 5 || !is(ix, 2, SYSVAR_CLOCK_ID) || !is(ix, 3, SYSVAR_STAKE_HISTORY_ID)) return fail("instruction_malformed", "withdraw_accounts");
    // Every lamport goes to the wallet, and only the wallet authorises it.
    if (!is(ix, 1, wallet)) return fail("destination_mismatch");
    if (!is(ix, 4, wallet) || !ix.accounts[4].signer) return fail("authority_mismatch");
    const account = ix.accounts[0].address as string;
    const expected = amounts.get(account);
    if (expected == null || seen.has(account)) return fail("account_mismatch", "not_requested");
    if (u64le(ix.data, 4) !== expected) return fail("amount_mismatch");
    seen.add(account);
  }
  return { ok: true, stakeAccount: null, seed: null };
}

/** The network fee this transaction pays, read from its own compute-budget instructions. */
export const nativeStakeNetworkFeeLamports = kaminoLendNetworkFeeLamports;

/** Decode a compiled transaction into the normalized instruction list (the same decoder the lend lane uses). */
export const decodeNativeStakeTransaction = decodeKaminoLendTransaction;

/** The rule set on transaction bytes. This is what the browser runs before asking the wallet to sign. */
export function verifyNativeStakeTransaction(unsignedTransactionBase64: string, expectation: StakeExpectation): StakeStructuralResult {
  const decoded = decodeNativeStakeTransaction(unsignedTransactionBase64);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table_not_allowed");
  // Exactly one signature is asked for, and it is the wallet's — which also pays the fee.
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== expectation.walletPublicKey) return fail("signer_mismatch", "fee_payer");
  return verifyNativeStakeInstructions(decoded.instructions, expectation);
}

/* ------------------------------------------------------------------ *
 * Reading a stake account's own bytes
 * ------------------------------------------------------------------ */

export const U64_MAX = 18_446_744_073_709_551_615n;

export interface StakeAccountFacts {
  /** 0 uninitialized, 1 initialized (not delegated), 2 delegated, 3 rewards pool. */
  state: "uninitialized" | "initialized" | "delegated" | "rewards_pool";
  rentExemptReserveLamports: bigint;
  staker: string;
  withdrawer: string;
  lockup: { unixTimestamp: bigint; epoch: bigint; custodian: string };
  delegation: { voter: string; stakeLamports: bigint; activationEpoch: bigint; deactivationEpoch: bigint } | null;
}

/** PURE. A stake account's 200 bytes → what it says. null for anything that is not a stake account's layout. */
export function decodeStakeAccount(data: Uint8Array): StakeAccountFacts | null {
  if (data.length !== Number(STAKE_ACCOUNT_SPACE)) return null;
  const kind = u32le(data, 0);
  if (kind === 0) return { state: "uninitialized", rentExemptReserveLamports: 0n, staker: SYSTEM_PROGRAM_ID, withdrawer: SYSTEM_PROGRAM_ID, lockup: { unixTimestamp: 0n, epoch: 0n, custodian: SYSTEM_PROGRAM_ID }, delegation: null };
  if (kind === 3) return { state: "rewards_pool", rentExemptReserveLamports: 0n, staker: SYSTEM_PROGRAM_ID, withdrawer: SYSTEM_PROGRAM_ID, lockup: { unixTimestamp: 0n, epoch: 0n, custodian: SYSTEM_PROGRAM_ID }, delegation: null };
  if (kind !== 1 && kind !== 2) return null;
  const rent = u64le(data, 4), staker = pubkeyAt(data, 12), withdrawer = pubkeyAt(data, 44);
  const ts = u64le(data, 76), epoch = u64le(data, 84), custodian = pubkeyAt(data, 92);
  if (rent == null || staker == null || withdrawer == null || ts == null || epoch == null || custodian == null) return null;
  const base = { rentExemptReserveLamports: rent, staker, withdrawer, lockup: { unixTimestamp: ts, epoch, custodian } };
  if (kind === 1) return { state: "initialized", ...base, delegation: null };
  const voter = pubkeyAt(data, 124), stake = u64le(data, 156), activation = u64le(data, 164), deactivation = u64le(data, 172);
  if (voter == null || stake == null || activation == null || deactivation == null) return null;
  return { state: "delegated", ...base, delegation: { voter, stakeLamports: stake, activationEpoch: activation, deactivationEpoch: deactivation } };
}

/**
 * Where a delegated stake account is in its life, from its own epochs and the current one. PURE.
 *   activating   — delegated this epoch; earns from the next one. Unstaking it now frees it at once.
 *   active       — earning.
 *   deactivating — unstaked this epoch; cooling down until the epoch ends.
 *   inactive     — cooled down (or never delegated): its whole balance can be withdrawn.
 * Network-wide warm-up / cool-down limits can stretch a transition past one epoch; the simulation,
 * not this, is what proves a withdrawal is possible.
 */
export type StakeLifecycle = "activating" | "active" | "deactivating" | "inactive";
export function stakeLifecycle(facts: StakeAccountFacts, currentEpoch: bigint): StakeLifecycle | null {
  if (facts.state === "initialized") return "inactive";
  if (facts.state !== "delegated" || facts.delegation == null) return null;
  const { activationEpoch, deactivationEpoch } = facts.delegation;
  if (deactivationEpoch === U64_MAX) return activationEpoch >= currentEpoch ? "activating" : "active";
  // Deactivated in the very epoch it was activated: it never became active.
  if (deactivationEpoch === activationEpoch) return "inactive";
  return deactivationEpoch >= currentEpoch ? "deactivating" : "inactive";
}

/** Is a lockup still in force? A locked account can be unstaked but not withdrawn without its custodian. */
export function stakeLockupInForce(facts: StakeAccountFacts, currentEpoch: bigint, nowUnixSeconds: bigint): boolean {
  return facts.lockup.epoch > currentEpoch || facts.lockup.unixTimestamp > nowUnixSeconds;
}
