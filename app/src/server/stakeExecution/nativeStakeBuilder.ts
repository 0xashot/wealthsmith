/**
 * nativeStakeBuilder — SERVER-ONLY. Builds the UNSIGNED transaction for a native SOL stake, unstake or
 * withdraw, with Solana's own System and Stake programs.
 *
 * NO PROVIDER. Unlike a swap or a Kamino deposit there is nobody to ask for this transaction — so
 * there is no provider response to distrust, and nothing here is "their claim". What this file does
 * is read the chain, decide whether the action is possible, and assemble the few instructions it is
 * made of. It never signs, never submits, and never sees a key.
 *
 * WHY THE WALLET IS THE ONLY SIGNER. A new stake account normally needs its own fresh keypair to sign
 * its creation — which would mean this server generating a key and signing with it. Instead the
 * account's address is DERIVED from the wallet and a seed ("wealthsmith:<n>"), which the System
 * program accepts on the wallet's signature alone. The server holds no key at any point, and the
 * stake account belongs to the wallet from its first instruction.
 *
 * WHAT IT REFUSES, before building anything:
 *   stake    — an amount under the network's minimum delegation (1 SOL, re-read from the chain);
 *              a validator vote account that is not there;
 *   unstake  — an account that is not a stake account, is not the wallet's (both authorities),
 *              or is already unstaking / unstaked;
 *   withdraw — an account that is not the wallet's, has not finished cooling down, or is locked.
 *
 * Whatever it builds is run through the rule set (nativeStakeVerification) before it is returned: this
 * file is never the only thing standing between a mistake here and a wallet.
 */
import {
  Authorized,
  ComputeBudgetProgram,
  Lockup,
  PublicKey,
  StakeProgram,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION,
  NATIVE_STAKE_MIN_DELEGATION_LAMPORTS,
  NATIVE_STAKE_VOTE_ACCOUNT,
  STAKE_ACCOUNT_SPACE,
  STAKE_PROGRAM_ID,
  decodeStakeAccount,
  nativeStakeSeed,
  stakeLifecycle,
  stakeLockupInForce,
  verifyNativeStakeTransaction,
  type StakeActionKind,
  type StakeExpectation,
} from "../../suggestions/stakeExecution/nativeStakeVerification";

export const VOTE_PROGRAM_ID = "Vote111111111111111111111111111111111111111" as const;
/** Priority fee we attach, in micro-lamports per compute unit. */
export const NATIVE_STAKE_COMPUTE_UNIT_PRICE = 10_000;
/**
 * Compute-unit limits. Measured by simulation on mainnet 2026-11-30: a stake used 24,261 units, one
 * deactivate 11,489 and seven 78,623 (about 11,200 each). Set with headroom — the limit is what the
 * fee is computed from, so it is kept close rather than at the maximum.
 */
export const NATIVE_STAKE_COMPUTE_UNITS = { stake: 40_000, perUnstake: 15_000, perWithdraw: 18_000, base: 6_000 } as const;
/** How many seeds we try before giving up on finding a free stake-account address. */
export const NATIVE_STAKE_SEED_ATTEMPTS = 64;

export interface StakeChainAccount { lamports: bigint; owner: string; data: Uint8Array }

export interface NativeStakeBuildRpc {
  getLatestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  /** Accounts by address, in order. null = the account does not exist. */
  getAccounts(addresses: string[]): Promise<Array<StakeChainAccount | null>>;
  getRentExemptLamports(space: number): Promise<bigint>;
  getMinimumDelegationLamports(): Promise<bigint>;
  /**
   * The current epoch, and how long it has left at the MEASURED pace (null when the pace could not be
   * measured). Used only for the "in about N hours" line — never for a decision. No slot length is
   * written in here: an assumed 0.4 s made this estimate nearly twice too long (wallet/epochTiming).
   */
  getEpoch(): Promise<{ epoch: number; slotIndex: number; slotsInEpoch: number; epochEndsInSeconds: number | null }>;
}

export type NativeStakeBuildRequest =
  | { kind: "stake"; walletPublicKey: string; amountLamports: string }
  | { kind: "unstake"; walletPublicKey: string; stakeAccounts: string[] }
  | { kind: "withdraw"; walletPublicKey: string; stakeAccounts: string[] };

export type NativeStakeRefusal =
  /** Under the network's minimum delegation. */
  | "below_minimum"
  /** unstake: one of the accounts is already unstaking or unstaked. */
  | "already_unstaking"
  /** withdraw: one of the accounts has not finished cooling down. */
  | "cooling_down"
  /** withdraw: one of the accounts is under a lockup. */
  | "locked"
  /** One of the accounts is not a stake account both of whose authorities are this wallet. */
  | "not_your_stake_account";

export type NativeStakeBuildResult =
  | {
      kind: "built";
      action: StakeActionKind;
      unsignedTransaction: string;
      lastValidBlockHeight: number;
      builtAt: string;
      /** What the rule set must be given to check this transaction — and what the terms are stated from. */
      expectation: StakeExpectation;
      /** stake: staked lamports; unstake: Σ balances; withdraw: Σ returned. */
      amountLamports: bigint;
      /** stake: the rent locked. Otherwise 0. */
      rentLamports: bigint;
      stakeAccounts: Array<{ address: string; lamports: bigint }>;
      epoch: number;
      epochEndsInSeconds: number | null;
    }
  | { kind: "refused"; reason: NativeStakeRefusal }
  | { kind: "unavailable"; reason: string };

const unavailable = (reason: string): NativeStakeBuildResult => ({ kind: "unavailable", reason });
const refused = (reason: NativeStakeRefusal): NativeStakeBuildResult => ({ kind: "refused", reason });
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function compile(payer: PublicKey, blockhash: string, instructions: TransactionInstruction[]): string {
  // No lookup tables: every account is a static key, so the app can check all of them with no RPC.
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
}

const budget = (units: number, price: number): TransactionInstruction[] => [
  ComputeBudgetProgram.setComputeUnitLimit({ units }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: price }),
];

export async function buildNativeStakeTransaction(
  request: NativeStakeBuildRequest,
  ctx: { rpc: NativeStakeBuildRpc; now?: () => number; computeUnitPriceMicroLamports?: number },
): Promise<NativeStakeBuildResult> {
  const now = ctx.now ?? Date.now;
  const price = ctx.computeUnitPriceMicroLamports ?? NATIVE_STAKE_COMPUTE_UNIT_PRICE;
  if (!PUBKEY_RE.test(request.walletPublicKey)) return unavailable("wallet_invalid");
  let wallet: PublicKey;
  try { wallet = new PublicKey(request.walletPublicKey); } catch { return unavailable("wallet_invalid"); }
  const walletAddress = wallet.toBase58();
  const stakeProgram = new PublicKey(STAKE_PROGRAM_ID);

  let epochInfo: { epoch: number; slotIndex: number; slotsInEpoch: number; epochEndsInSeconds: number | null };
  let latest: { blockhash: string; lastValidBlockHeight: number };
  try {
    [epochInfo, latest] = await Promise.all([ctx.rpc.getEpoch(), ctx.rpc.getLatestBlockhash()]);
  } catch {
    return unavailable("rpc_unavailable");
  }
  const epochEndsInSeconds = typeof epochInfo.epochEndsInSeconds === "number" && Number.isFinite(epochInfo.epochEndsInSeconds) && epochInfo.epochEndsInSeconds >= 0
    ? Math.round(epochInfo.epochEndsInSeconds) : null;
  const currentEpoch = BigInt(epochInfo.epoch);
  const done = (
    action: StakeActionKind, instructions: TransactionInstruction[], expectation: StakeExpectation,
    amountLamports: bigint, rentLamports: bigint, stakeAccounts: Array<{ address: string; lamports: bigint }>,
  ): NativeStakeBuildResult => {
    let unsignedTransaction: string;
    try { unsignedTransaction = compile(wallet, latest.blockhash, instructions); } catch { return unavailable("compile_failed"); }
    // Never hand out a transaction our own rule set would refuse.
    const check = verifyNativeStakeTransaction(unsignedTransaction, expectation);
    if (!check.ok) return unavailable(`self_check:${check.reason}`);
    return { kind: "built", action, unsignedTransaction, lastValidBlockHeight: latest.lastValidBlockHeight, builtAt: new Date(now()).toISOString(), expectation, amountLamports, rentLamports, stakeAccounts, epoch: epochInfo.epoch, epochEndsInSeconds };
  };

  if (request.kind === "stake") {
    if (!/^[1-9][0-9]{0,18}$/.test(request.amountLamports)) return unavailable("amount_invalid");
    const amount = BigInt(request.amountLamports);
    let rent: bigint, minimum: bigint, vote: StakeChainAccount | null;
    try {
      const [r, m, accounts] = await Promise.all([ctx.rpc.getRentExemptLamports(Number(STAKE_ACCOUNT_SPACE)), ctx.rpc.getMinimumDelegationLamports(), ctx.rpc.getAccounts([NATIVE_STAKE_VOTE_ACCOUNT])]);
      rent = r; minimum = m; vote = accounts[0] ?? null;
    } catch {
      return unavailable("rpc_unavailable");
    }
    // The floor is the larger of the network's own figure and the one we were built against.
    const floor = minimum > NATIVE_STAKE_MIN_DELEGATION_LAMPORTS ? minimum : NATIVE_STAKE_MIN_DELEGATION_LAMPORTS;
    if (amount < floor) return refused("below_minimum");
    if (rent <= 0n) return unavailable("rent_unreadable");
    // The validator must be a real vote account, right now.
    if (vote == null || vote.owner !== VOTE_PROGRAM_ID) return unavailable("validator_not_found");

    // A free address: the first "wealthsmith:<n>" for this wallet that no account occupies.
    const candidates: Array<{ seed: string; address: PublicKey }> = [];
    for (let i = 0; i < NATIVE_STAKE_SEED_ATTEMPTS; i++) {
      const seed = nativeStakeSeed(i);
      candidates.push({ seed, address: await PublicKey.createWithSeed(wallet, seed, stakeProgram) });
    }
    let occupied: Array<StakeChainAccount | null>;
    try { occupied = await ctx.rpc.getAccounts(candidates.map((c) => c.address.toBase58())); } catch { return unavailable("rpc_unavailable"); }
    const free = candidates.find((_, i) => occupied[i] == null);
    if (free == null) return unavailable("no_free_stake_address");

    const instructions: TransactionInstruction[] = [
      ...budget(NATIVE_STAKE_COMPUTE_UNITS.stake, price),
      SystemProgram.createAccountWithSeed({
        fromPubkey: wallet, newAccountPubkey: free.address, basePubkey: wallet, seed: free.seed,
        lamports: Number(amount + rent), space: Number(STAKE_ACCOUNT_SPACE), programId: stakeProgram,
      }),
      // Both authorities are the wallet. No lockup, no custodian.
      StakeProgram.initialize({ stakePubkey: free.address, authorized: new Authorized(wallet, wallet), lockup: new Lockup(0, 0, PublicKey.default) }),
      ...StakeProgram.delegate({ stakePubkey: free.address, authorizedPubkey: wallet, votePubkey: new PublicKey(NATIVE_STAKE_VOTE_ACCOUNT) }).instructions,
    ];
    return done(
      "stake", instructions,
      { kind: "stake", walletPublicKey: walletAddress, amountLamports: amount.toString(), rentLamports: rent.toString() },
      amount, rent, [{ address: free.address.toBase58(), lamports: amount + rent }],
    );
  }

  // unstake / withdraw: act on stake accounts that already exist — and must be this wallet's.
  const addresses = request.stakeAccounts;
  if (!Array.isArray(addresses) || addresses.length === 0 || addresses.length > NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION) return unavailable("accounts_invalid");
  if (!addresses.every((a) => typeof a === "string" && PUBKEY_RE.test(a)) || new Set(addresses).size !== addresses.length || addresses.includes(walletAddress)) return unavailable("accounts_invalid");
  let accounts: Array<StakeChainAccount | null>;
  try { accounts = await ctx.rpc.getAccounts(addresses); } catch { return unavailable("rpc_unavailable"); }
  const nowSeconds = BigInt(Math.floor(now() / 1000));
  const found: Array<{ address: string; lamports: bigint; lifecycle: ReturnType<typeof stakeLifecycle>; locked: boolean }> = [];
  for (let i = 0; i < addresses.length; i++) {
    const account = accounts[i];
    if (account == null || account.owner !== STAKE_PROGRAM_ID) return refused("not_your_stake_account");
    const facts = decodeStakeAccount(account.data);
    // BOTH authorities must be the wallet: we only ever act on stake that is entirely the user's own.
    if (facts == null || facts.staker !== walletAddress || facts.withdrawer !== walletAddress) return refused("not_your_stake_account");
    found.push({ address: addresses[i], lamports: account.lamports, lifecycle: stakeLifecycle(facts, currentEpoch), locked: stakeLockupInForce(facts, currentEpoch, nowSeconds) });
  }

  if (request.kind === "unstake") {
    // Only stake that is earning (or about to) can be unstaked.
    if (found.some((f) => f.lifecycle !== "active" && f.lifecycle !== "activating")) return refused("already_unstaking");
    const instructions: TransactionInstruction[] = [
      ...budget(NATIVE_STAKE_COMPUTE_UNITS.base + NATIVE_STAKE_COMPUTE_UNITS.perUnstake * found.length, price),
      ...found.flatMap((f) => StakeProgram.deactivate({ stakePubkey: new PublicKey(f.address), authorizedPubkey: wallet }).instructions),
    ];
    const total = found.reduce((s, f) => s + f.lamports, 0n);
    return done("unstake", instructions, { kind: "unstake", walletPublicKey: walletAddress, stakeAccounts: found.map((f) => f.address) }, total, 0n, found.map((f) => ({ address: f.address, lamports: f.lamports })));
  }

  // withdraw: the whole balance of each account, which closes it and returns its rent.
  if (found.some((f) => f.locked)) return refused("locked");
  if (found.some((f) => f.lifecycle !== "inactive")) return refused("cooling_down");
  const instructions: TransactionInstruction[] = [
    ...budget(NATIVE_STAKE_COMPUTE_UNITS.base + NATIVE_STAKE_COMPUTE_UNITS.perWithdraw * found.length, price),
    ...found.flatMap((f) => StakeProgram.withdraw({ stakePubkey: new PublicKey(f.address), authorizedPubkey: wallet, toPubkey: wallet, lamports: Number(f.lamports) }).instructions),
  ];
  const total = found.reduce((s, f) => s + f.lamports, 0n);
  return done(
    "withdraw", instructions,
    { kind: "withdraw", walletPublicKey: walletAddress, withdrawals: found.map((f) => ({ stakeAccount: f.address, lamports: f.lamports.toString() })) },
    total, 0n, found.map((f) => ({ address: f.address, lamports: f.lamports })),
  );
}
