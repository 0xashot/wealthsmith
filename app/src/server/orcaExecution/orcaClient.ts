/**
 * orcaClient — SERVER-ONLY. Builds the UNSIGNED transaction of an Orca Withdraw / Add from the chain, and simulates
 * it (2026-12-15).
 *
 * The caller named a position (its account), an action and a share or an amount. Here, from the chain:
 *   - OWNERSHIP first: the account is the Whirlpool program's, a Position; it is the program's own account for its
 *     mint (else it is a BUNDLED position → `bundled`); the wallet's OWN associated token account holds its NFT
 *     (else `no_position`, or `nft_outside_wallet_account` when the wallet holds it somewhere else); it is not locked
 *     (a frozen NFT account or a lock record → `locked`).
 *   - Everything the instructions name, from the accounts that name it: the position → its pool → the pool's vaults,
 *     its two token mints (each mint's own token program and decimals) and its reward slots; the tick arrays from the
 *     position's own ticks. Nothing is written in but the program ids.
 *   - What is refused before anything is built: a pool token (or a collected reward) whose mint names a
 *     transfer-hook program or charges a transfer fee → `unsupported_token` (its instructions would need accounts or
 *     amounts this lane does not build).
 *   - The amounts (orcaAmounts, Orca's own formulas): a withdrawal's liquidity share and floors, an add's liquidity
 *     and caps — never above the caller's limits.
 * The transaction is compiled as v0, wallet-paid, with a fresh blockhash and NO lookup table. MEASURED 2026-12-15 on
 * the builder's own bytes (limit 1,232): partial withdraw + fees 811; add with a SOL side 808; 100% withdraw + close
 * 892 (Token-2022 position NFT; 860 classic); + one reward 1,020; + two rewards 1,148; + THREE rewards 1,269–1,276 —
 * over the limit. A close that must first collect three rewards is therefore refused (`rewards_do_not_fit`, Orca's
 * own site) rather than split into a second transaction and a second approval.
 *
 * No WASM is loaded: the math is wallet/orcaMath (plain bigint), so this file bundles into the single-file server.
 */
import { Buffer } from "buffer";
import { Connection, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import {
  ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM, ORCA_WHIRLPOOL_PROGRAM, ORCA_WITHDRAW_ALL_BPS,
  type OrcaAddQuote, type OrcaExpectation, type OrcaRequest, type OrcaRewardExpectation,
} from "../../suggestions/orcaExecution/orcaContracts";
import {
  orcaLockConfigAddress, orcaPlanInstructions, orcaPlanTokenAccounts, orcaPositionAddress, orcaTickArrayAddress, orcaWalletTokenAccount,
} from "../../suggestions/orcaExecution/orcaInstructions";
import { orcaAddQuote, orcaWithdrawQuote } from "../../suggestions/orcaExecution/orcaAmounts";
import { orcaCollectFeesQuote, orcaCollectRewardsQuote, orcaPositionRange, type OrcaRange } from "../../wallet/orcaMath";
import {
  ORCA_ACCOUNT, decodeOrcaMint, decodeOrcaPosition, decodeOrcaTick, decodeOrcaTokenAccount, decodeOrcaWhirlpool, isOrcaTickArray,
  type OrcaMintAccount, type OrcaPositionAccount, type OrcaWhirlpoolAccount,
} from "../../wallet/orcaAccounts";

/** The most bytes one transaction may be on the wire (Solana's packet data size). */
export const ORCA_MAX_TRANSACTION_BYTES = 1232;

/** An account as the planner needs it: its owner program and its data. */
export interface OrcaAccount {
  owner: string;
  data: Uint8Array;
}

export type OrcaBuildError =
  | "no_position" | "invalid_position" | "bundled" | "locked" | "nft_outside_wallet_account" | "unsupported_token"
  | "rewards_do_not_fit" | "nothing_to_withdraw" | "over_limit" | "wrong_side" | "nothing_to_add" | "unavailable";

/** Everything read from the chain for one request (the RPC part of the build), so the planning below stays pure. */
export interface OrcaChainRead {
  position: OrcaAccount | null;
  whirlpool: OrcaAccount | null;
  positionMint: OrcaAccount | null;
  /** The wallet's associated token account for the position's NFT, under the mint's own token program. */
  nftAccount: OrcaAccount | null;
  /** The position's lock record (it exists only for a locked position). */
  lockConfig: OrcaAccount | null;
  /** Token mints by address: the pool's two and every initialised reward's. */
  mints: Map<string, OrcaAccount | null>;
  tickArrayLower: OrcaAccount | null;
  tickArrayUpper: OrcaAccount | null;
  /**
   * Only read when the wallet's own associated account does not hold the NFT: the owner of the token account that
   * does. Tells "the wallet holds it somewhere else" from "not this wallet's position".
   */
  nftHolderOwner?: string | null;
  /** The time of the read (unix seconds), for rewards that are still being emitted. */
  nowUnixSec: number;
}

export interface OrcaPlanned {
  expectation: OrcaExpectation;
  /** Add only: the amounts and caps. */
  quote: OrcaAddQuote | null;
  range: OrcaRange;
  /** The position's liquidity as read (the simulation checks what is left). */
  liquidityBefore: bigint;
  /** Withdraw only: the unclaimed fees as estimated now; null when the tick data could not be decoded. */
  fees: { a: bigint; b: bigint } | null;
  /**
   * Closing withdraw only: the reward slots collected as a PRECAUTION (still emitted, nothing owed at read time) —
   * the ones that may be left out when the transaction would not fit. Empty otherwise.
   */
  optionalRewards: number[];
}

/** PURE. The same plan without these reward slots (only ever the optional ones, to make the transaction fit). */
export function orcaWithoutRewards(planned: OrcaPlanned, slots: number[]): OrcaPlanned {
  const w = planned.expectation.withdraw;
  if (w == null) return planned;
  return {
    ...planned,
    expectation: { ...planned.expectation, withdraw: { ...w, rewards: w.rewards.filter((r) => !slots.includes(r.index)) } },
    optionalRewards: planned.optionalRewards.filter((i) => !slots.includes(i)),
  };
}

const isWhirlpoolOwned = (a: OrcaAccount | null): a is OrcaAccount => a != null && a.owner === ORCA_WHIRLPOOL_PROGRAM;
const isTokenProgram = (p: string) => p === ORCA_TOKEN_PROGRAM || p === ORCA_TOKEN_2022_PROGRAM;

/** PURE. The position account: null when missing, "invalid" when it is not a Whirlpool Position. */
export function readOrcaPosition(a: OrcaAccount | null): OrcaPositionAccount | "invalid" | null {
  if (a == null) return null;
  if (!isWhirlpoolOwned(a)) return "invalid";
  return decodeOrcaPosition(a.data) ?? "invalid";
}

/** A mint the lane can build for: a real mint of either token program, no transfer hook, no transfer fee. */
function usableMint(a: OrcaAccount | null | undefined): OrcaMintAccount | "unsupported" | null {
  if (a == null) return null;
  const m = decodeOrcaMint(a.owner, a.data);
  if (m == null) return null;
  if (m.transferHook || m.transferFeeBps > 0) return "unsupported";
  return m;
}

/**
 * PURE. The rewards a closing withdrawal collects first: every initialised slot that owes, or MAY owe by the time the
 * transaction lands. The program refuses to close a position with a reward still owed (ClosePositionNotEmpty), and
 * the fee of that failed transaction is lost — so a reward that is still being emitted is collected whatever the
 * range said at read time: the price can come back into the range between the read and the landing.
 *   optional = false  it owes now, or the position is earning it now, or the tick data could not be read: the close
 *                     cannot go without it.
 *   optional = true   still emitted, nothing owed, out of range at read time: collected as a precaution, and the
 *                     first to be left out when the transaction would not fit (buildOrca).
 * A slot that is not emitting and owes nothing is never collected: it would cost the wallet a token account for nothing.
 */
function rewardsToCollect(pool: OrcaWhirlpoolAccount, position: OrcaPositionAccount, read: OrcaChainRead, whirlpool: string): Array<{ index: number; mint: string; vault: string; optional: boolean }> {
  const lower = decodeOrcaTick(read.tickArrayLower?.data, whirlpool, position.tickLower, pool.tickSpacing);
  const upper = decodeOrcaTick(read.tickArrayUpper?.data, whirlpool, position.tickUpper, pool.tickSpacing);
  let owed: bigint[] | null = null;
  if (position.liquidity === 0n) owed = position.rewards.map((r) => r.amountOwed);
  else if (lower != null && upper != null) {
    try {
      owed = orcaCollectRewardsQuote({
        tickCurrentIndex: pool.tickCurrentIndex,
        poolLiquidity: pool.liquidity,
        rewardLastUpdatedTimestamp: pool.rewardLastUpdatedTimestamp,
        currentTimestamp: BigInt(Math.floor(read.nowUnixSec)),
        rewards: pool.rewards,
        position: { liquidity: position.liquidity, tickLowerIndex: position.tickLower, tickUpperIndex: position.tickUpper, rewards: position.rewards },
        tickLower: lower,
        tickUpper: upper,
      });
    } catch {
      owed = null;
    }
  }
  const earningNow = position.liquidity > 0n && pool.tickCurrentIndex >= position.tickLower && pool.tickCurrentIndex < position.tickUpper;
  const out: Array<{ index: number; mint: string; vault: string; optional: boolean }> = [];
  pool.rewards.forEach((r, index) => {
    if (!r.initialized) return;
    const emitting = r.emissionsPerSecondX64 > 0n;
    // Unknown (tick data not decodable) → collect it: a close with a reward still owed is refused by the program.
    // Still being emitted to a position in range → it will owe by the time the transaction lands.
    const needed = owed == null || owed[index] > 0n || (emitting && earningNow);
    // Still being emitted, the position out of range (or empty) at read time → it may owe by then.
    if (needed || emitting) out.push({ index, mint: r.mint, vault: r.vault, optional: !needed });
  });
  return out;
}

/** PURE. The expectation for a request, from what the chain said. */
export function planOrca(req: OrcaRequest, read: OrcaChainRead): { ok: true; planned: OrcaPlanned } | { ok: false; error: OrcaBuildError; side?: "a" | "b" } {
  const w = req.walletPublicKey;
  const position = readOrcaPosition(read.position);
  if (position == null) return { ok: false, error: "no_position" };
  if (position === "invalid") return { ok: false, error: "invalid_position" };
  // A bundled position lives at another address (the bundle's), is held through the bundle's NFT and is closed by
  // another instruction: not in the app.
  if (orcaPositionAddress(position.positionMint) !== req.position) return { ok: false, error: "bundled" };

  const mintAccount = read.positionMint;
  if (mintAccount == null || !isTokenProgram(mintAccount.owner)) return { ok: false, error: "unavailable" };
  const positionMintProgram = mintAccount.owner;
  const nft = decodeOrcaTokenAccount(read.nftAccount?.data);
  const holds = read.nftAccount != null && read.nftAccount.owner === positionMintProgram && nft != null && nft.mint === position.positionMint && nft.owner === w && nft.amount === 1n;
  if (!holds) return { ok: false, error: read.nftHolderOwner === w ? "nft_outside_wallet_account" : "no_position" };
  const lockRecord = isWhirlpoolOwned(read.lockConfig) && Buffer.from(read.lockConfig.data.subarray(0, 8)).toString("hex") === ORCA_ACCOUNT.lockConfig;
  if (nft.frozen || lockRecord) return { ok: false, error: "locked" };

  const pool = isWhirlpoolOwned(read.whirlpool) ? decodeOrcaWhirlpool(read.whirlpool.data) : null;
  if (pool == null) return { ok: false, error: "unavailable" };
  const mintA = usableMint(read.mints.get(pool.tokenMintA));
  const mintB = usableMint(read.mints.get(pool.tokenMintB));
  if (mintA === "unsupported" || mintB === "unsupported") return { ok: false, error: "unsupported_token" };
  if (mintA == null || mintB == null) return { ok: false, error: "unavailable" };
  // The instructions name the two tick arrays; both must be the program's own accounts.
  if (!isWhirlpoolOwned(read.tickArrayLower) || !isOrcaTickArray(read.tickArrayLower.data) || !isWhirlpoolOwned(read.tickArrayUpper) || !isOrcaTickArray(read.tickArrayUpper.data)) {
    return { ok: false, error: "unavailable" };
  }
  const range = orcaPositionRange(pool.sqrtPrice, position.tickLower, position.tickUpper);
  if (range == null) return { ok: false, error: "unavailable" };

  const base = {
    walletPublicKey: w,
    position: req.position,
    positionMint: position.positionMint,
    positionMintProgram,
    whirlpool: position.whirlpool,
    tokenA: { mint: pool.tokenMintA, program: mintA.program, decimals: mintA.decimals },
    tokenB: { mint: pool.tokenMintB, program: mintB.program, decimals: mintB.decimals },
    vaultA: pool.tokenVaultA,
    vaultB: pool.tokenVaultB,
    tickLower: position.tickLower,
    tickUpper: position.tickUpper,
    tickSpacing: pool.tickSpacing,
  };

  if (req.action === "withdraw") {
    const closes = req.bps === ORCA_WITHDRAW_ALL_BPS;
    const q = orcaWithdrawQuote({ liquidity: position.liquidity, sqrtPrice: pool.sqrtPrice, tickLower: position.tickLower, tickUpper: position.tickUpper }, req.bps);
    if (q == null) return { ok: false, error: "unavailable" };
    // A share that rounds to no liquidity moves nothing. Only a full withdrawal may meet an empty position (its fees).
    if (q.liquidity === 0n && !closes) return { ok: false, error: "nothing_to_withdraw" };
    const rewards: OrcaRewardExpectation[] = [];
    const optionalRewards: number[] = [];
    if (closes) {
      for (const r of rewardsToCollect(pool, position, read, position.whirlpool)) {
        const m = usableMint(read.mints.get(r.mint));
        // A precaution is never a reason to refuse: a reward it cannot build for is simply not collected.
        if (r.optional && (m === "unsupported" || m == null)) continue;
        if (m === "unsupported") return { ok: false, error: "unsupported_token" };
        if (m == null) return { ok: false, error: "unavailable" };
        rewards.push({ index: r.index, mint: r.mint, program: m.program, vault: r.vault, decimals: m.decimals });
        if (r.optional) optionalRewards.push(r.index);
      }
    }
    let fees: { a: bigint; b: bigint } | null = null;
    if (position.liquidity === 0n) fees = { a: position.feeOwedA, b: position.feeOwedB };
    else {
      const lower = decodeOrcaTick(read.tickArrayLower.data, position.whirlpool, position.tickLower, pool.tickSpacing);
      const upper = decodeOrcaTick(read.tickArrayUpper.data, position.whirlpool, position.tickUpper, pool.tickSpacing);
      if (lower && upper) {
        try {
          const f = orcaCollectFeesQuote({
            tickCurrentIndex: pool.tickCurrentIndex, feeGrowthGlobalA: pool.feeGrowthGlobalA, feeGrowthGlobalB: pool.feeGrowthGlobalB,
            position: { liquidity: position.liquidity, tickLowerIndex: position.tickLower, tickUpperIndex: position.tickUpper, feeGrowthCheckpointA: position.feeGrowthCheckpointA, feeOwedA: position.feeOwedA, feeGrowthCheckpointB: position.feeGrowthCheckpointB, feeOwedB: position.feeOwedB },
            tickLower: lower, tickUpper: upper,
          });
          fees = { a: f.feeOwedA, b: f.feeOwedB };
        } catch {
          fees = null;
        }
      }
    }
    const expectation: OrcaExpectation = {
      ...base, action: "withdraw", liquidity: q.liquidity.toString(),
      withdraw: { bps: req.bps, closes, minA: q.minA.toString(), minB: q.minB.toString(), rewards },
      add: null,
    };
    return { ok: true, planned: { expectation, quote: null, range, liquidityBefore: position.liquidity, fees, optionalRewards } };
  }

  const limits = { a: BigInt(req.limits.a), b: BigInt(req.limits.b) };
  const q = orcaAddQuote({
    sqrtPrice: pool.sqrtPrice, tickLower: position.tickLower, tickUpper: position.tickUpper,
    input: "max" in req.input ? { max: true } : { side: req.input.side, raw: BigInt(req.input.raw) },
    limits,
  });
  if (!q.ok) return q.error === "invalid_position" ? { ok: false, error: "unavailable" } : { ok: false, error: q.error, ...(q.side ? { side: q.side } : {}) };
  const quote: OrcaAddQuote = {
    position: req.position, tokenA: base.tokenA, tokenB: base.tokenB, sides: q.quote.sides,
    amountA: q.quote.amountA.toString(), amountB: q.quote.amountB.toString(), maxA: q.quote.maxA.toString(), maxB: q.quote.maxB.toString(),
    liquidity: q.quote.liquidity.toString(),
  };
  const expectation: OrcaExpectation = { ...base, action: "add", liquidity: quote.liquidity, withdraw: null, add: { maxA: quote.maxA, maxB: quote.maxB } };
  return { ok: true, planned: { expectation, quote, range, liquidityBefore: position.liquidity, fees: null, optionalRewards: [] } };
}

/** PURE. The plan's one transaction: v0, paid by the wallet, no lookup table. Null when it does not fit in one. */
export function compileOrcaTransaction(e: OrcaExpectation, blockhash: string): VersionedTransaction | null {
  try {
    const message = new TransactionMessage({ payerKey: new PublicKey(e.walletPublicKey), recentBlockhash: blockhash, instructions: orcaPlanInstructions(e) }).compileToV0Message();
    const tx = new VersionedTransaction(message);
    // web3.js serialises an oversized v0 transaction without complaint; the network would drop it.
    if (tx.serialize().length > ORCA_MAX_TRANSACTION_BYTES) return null;
    return tx;
  } catch {
    return null;
  }
}

export type OrcaBuildResult =
  | { ok: true; planned: OrcaPlanned; /** Null for an Add QUOTE: nothing is built. */ transaction: VersionedTransaction | null }
  | { ok: false; error: OrcaBuildError; side?: "a" | "b" };

const asAccount = (a: { owner: PublicKey; data: Buffer } | null | undefined): OrcaAccount | null => (a == null ? null : { owner: a.owner.toBase58(), data: Uint8Array.from(a.data) });

/** Builds from the chain (3 batched reads, a blockhash), then plans and compiles. Every failure is a refusal, never a throw. */
export async function buildOrca(connection: Connection, req: OrcaRequest): Promise<OrcaBuildResult> {
  try {
    const w = req.walletPublicKey;
    const pk = (a: string) => new PublicKey(a);
    const lock = orcaLockConfigAddress(req.position);
    if (lock == null) return { ok: false, error: "invalid_position" };
    const [positionInfo, lockInfo] = await connection.getMultipleAccountsInfo([pk(req.position), pk(lock)], "confirmed");
    const positionAccount = asAccount(positionInfo);
    const position = readOrcaPosition(positionAccount);
    if (position == null) return { ok: false, error: "no_position" };
    if (position === "invalid") return { ok: false, error: "invalid_position" };
    if (orcaPositionAddress(position.positionMint) !== req.position) return { ok: false, error: "bundled" };

    const nftClassic = orcaWalletTokenAccount(w, position.positionMint, ORCA_TOKEN_PROGRAM);
    const nft2022 = orcaWalletTokenAccount(w, position.positionMint, ORCA_TOKEN_2022_PROGRAM);
    if (nftClassic == null || nft2022 == null) return { ok: false, error: "unavailable" };
    const [poolInfo, mintInfo, nftClassicInfo, nft2022Info] = await connection.getMultipleAccountsInfo([pk(position.whirlpool), pk(position.positionMint), pk(nftClassic), pk(nft2022)], "confirmed");
    const whirlpool = asAccount(poolInfo);
    const positionMint = asAccount(mintInfo);
    const nftAccount = positionMint?.owner === ORCA_TOKEN_2022_PROGRAM ? asAccount(nft2022Info) : asAccount(nftClassicInfo);
    const pool = isWhirlpoolOwned(whirlpool) ? decodeOrcaWhirlpool(whirlpool.data) : null;
    if (pool == null) return { ok: false, error: "unavailable" };

    // The wallet's own account does not hold the NFT: find who does, to say which refusal this is.
    let nftHolderOwner: string | null = null;
    const nft = decodeOrcaTokenAccount(nftAccount?.data);
    if (!(nft != null && nft.owner === w && nft.mint === position.positionMint && nft.amount === 1n)) {
      try {
        const largest = await connection.getTokenLargestAccounts(pk(position.positionMint), "confirmed");
        const holder = largest.value.find((x) => x.amount === "1");
        const holderInfo = holder ? await connection.getAccountInfo(holder.address, "confirmed") : null;
        nftHolderOwner = decodeOrcaTokenAccount(holderInfo?.data)?.owner ?? null;
      } catch {
        nftHolderOwner = null;
      }
    }

    const lowerArray = orcaTickArrayAddress(position.whirlpool, position.tickLower, pool.tickSpacing);
    const upperArray = orcaTickArrayAddress(position.whirlpool, position.tickUpper, pool.tickSpacing);
    if (lowerArray == null || upperArray == null) return { ok: false, error: "unavailable" };
    const mintKeys = [...new Set([pool.tokenMintA, pool.tokenMintB, ...pool.rewards.filter((r) => r.initialized).map((r) => r.mint)])];
    const third = await connection.getMultipleAccountsInfo([pk(lowerArray), pk(upperArray), ...mintKeys.map(pk)], "confirmed");
    const read: OrcaChainRead = {
      position: positionAccount, whirlpool, positionMint, nftAccount, lockConfig: asAccount(lockInfo),
      mints: new Map(mintKeys.map((k, i) => [k, asAccount(third[i + 2] ?? null)])),
      tickArrayLower: asAccount(third[0]), tickArrayUpper: asAccount(third[1]),
      nftHolderOwner,
      nowUnixSec: Date.now() / 1000,
    };
    const planned = planOrca(req, read);
    if (!planned.ok) return planned;
    if (req.action === "add" && req.mode === "quote") return { ok: true, planned: planned.planned, transaction: null };
    // A Max quote with nothing spare is an answer; a plan of it is not.
    if (BigInt(planned.planned.expectation.liquidity) === 0n && req.action === "add") return { ok: false, error: "nothing_to_add" };
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    // The only shape that can run over one transaction is a close with rewards to collect first. The rewards
    // collected only as a precaution are left out one by one (the last slot first) until it fits; the ones the close
    // cannot go without are never left out — a close that does not fit with them is refused.
    let fitted = planned.planned;
    let transaction = compileOrcaTransaction(fitted.expectation, blockhash);
    while (transaction == null && fitted.optionalRewards.length > 0) {
      fitted = orcaWithoutRewards(fitted, [fitted.optionalRewards[fitted.optionalRewards.length - 1]]);
      transaction = compileOrcaTransaction(fitted.expectation, blockhash);
    }
    if (transaction == null) {
      return { ok: false, error: (fitted.expectation.withdraw?.rewards.length ?? 0) > 0 ? "rewards_do_not_fit" : "unavailable" };
    }
    return { ok: true, planned: fitted, transaction };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/**
 * One simulation's effect, measured on the WALLET's side only (AMENDED 2026-12-15, review finding 2).
 *
 * Before: the pool's two vaults were read, then the transaction simulated, and the difference taken as the plan's
 * effect. The two calls see different slots, and a busy pool's vaults move in almost every slot (other people's
 * swaps), so their movement was counted as the plan's: plans failed for no reason, or their figures were off.
 * Now nothing of the pool is measured. Every figure comes from accounts only this wallet's own transactions change:
 * its SOL, its own token accounts for the plan's tokens, and the position's own accounts (the position, its NFT's
 * mint and the wallet's account holding it). Another slot between the read and the simulation changes none of them.
 */
export interface OrcaSimulationEffect {
  ok: boolean;
  /**
   * The simulation RAN and a PROGRAM refused the transaction (an instruction error — not an RPC failure, and not a
   * failure before any program ran): the program's own error number when it gave one (Whirlpool errors are 6000 and up).
   */
  programError?: { code: number | null };
  /**
   * The wallet cannot pay for it: not enough SOL for the fee or for a new account's deposit, or a token or SOL
   * transfer inside it ran short.
   */
  notEnoughFunds?: boolean;
  lamportsDelta: bigint;
  /** The wallet's own token accounts, per plan token (pool tokens, then rewards), signed. Wrapped SOL: see lamports. */
  walletDelta: Map<string, bigint>;
  /** Wallet token accounts of the plan that did not exist before and do after (each costs the wallet its deposit)… */
  createdAccounts: number;
  /** …and what those deposits came to (lamports the wallet paid into them). */
  createdLamports: bigint;
  /**
   * Lamports of the watched accounts that existed before and are gone after — all paid to the wallet when they
   * close: the position, its NFT's mint and token account (a full withdrawal), and a wrapped-SOL account the wallet
   * already had (its deposit and any wrapped SOL in it).
   */
  closedLamports: bigint;
  /** The position after: gone (closed), or its liquidity. Null when it could not be read. */
  positionAfter: { closed: true } | { closed: false; liquidity: bigint } | null;
}

/**
 * PURE. What a failed simulation's error means:
 *   funds    the wallet cannot pay — InsufficientFundsForFee, InsufficientFundsForRent, a fee payer with no SOL at
 *            all (AccountNotFound), or an instruction's own "insufficient funds" (the token and system programs' 1);
 *   program  an instruction failed for another reason: a program refused it, with its error number when it gave one;
 *   other    it never reached a program for another reason (BlockhashNotFound, …): nothing was said about the plan.
 */
export function orcaSimulationFailure(err: unknown): { kind: "funds" } | { kind: "program"; code: number | null } | { kind: "other" } {
  if (err === "InsufficientFundsForFee" || err === "AccountNotFound") return { kind: "funds" };
  if (typeof err !== "object" || err == null) return { kind: "other" };
  if ("InsufficientFundsForRent" in err) return { kind: "funds" };
  const ie = (err as { InstructionError?: unknown }).InstructionError;
  if (!Array.isArray(ie)) return { kind: "other" };
  if (ie[1] === "InsufficientFunds") return { kind: "funds" };
  const custom = (ie[1] as { Custom?: unknown } | null)?.Custom;
  if (custom === 1) return { kind: "funds" };
  return { kind: "program", code: typeof custom === "number" ? custom : null };
}

const tokenAmount = (data: Uint8Array | null | undefined): bigint => decodeOrcaTokenAccount(data)?.amount ?? 0n;

/**
 * Simulates the transaction (no signature check, the latest blockhash) and reads, before and after, ONLY accounts
 * that this wallet's own transactions change: the wallet's SOL, the position, its NFT's mint and the wallet's
 * account holding it, and the wallet's token accounts for the plan's tokens. The pool's vaults are not read.
 */
export async function simulateOrca(connection: Connection, tx: VersionedTransaction, e: OrcaExpectation): Promise<OrcaSimulationEffect> {
  const tokens = orcaPlanTokenAccounts(e);
  const owners = tokens.map((t) => orcaWalletTokenAccount(e.walletPublicKey, t.mint, t.program) as string);
  const nftAccount = orcaWalletTokenAccount(e.walletPublicKey, e.positionMint, e.positionMintProgram) as string;
  const FIRST_TOKEN = 4;
  const addresses = [e.walletPublicKey, e.position, e.positionMint, nftAccount, ...owners];
  const before = await connection.getMultipleAccountsInfo(addresses.map((a) => new PublicKey(a)), "confirmed");
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses } });
  const none: OrcaSimulationEffect = { ok: false, lamportsDelta: 0n, walletDelta: new Map(), createdAccounts: 0, createdLamports: 0n, closedLamports: 0n, positionAfter: null };
  if (sim.value.err != null) {
    const failure = orcaSimulationFailure(sim.value.err);
    if (failure.kind === "funds") return { ...none, notEnoughFunds: true };
    if (failure.kind === "program") return { ...none, programError: { code: failure.code } };
    return none;
  }
  if (sim.value.accounts == null) return none;
  const after = sim.value.accounts;
  const existsAfter = (i: number): boolean => after[i] != null && after[i]!.lamports > 0;
  const existsBefore = (i: number): boolean => before[i] != null && before[i]!.lamports > 0;
  const afterData = (i: number): Uint8Array | null => (existsAfter(i) ? Uint8Array.from(Buffer.from(after[i]!.data[0], "base64")) : null);
  const beforeData = (i: number): Uint8Array | null => (before[i] ? Uint8Array.from(before[i]!.data) : null);
  const lamportsDelta = BigInt(after[0]?.lamports ?? 0) - BigInt(before[0]?.lamports ?? 0);
  const positionData = afterData(1);
  const decoded = positionData ? decodeOrcaPosition(positionData) : null;
  const positionAfter: OrcaSimulationEffect["positionAfter"] = positionData == null ? { closed: true } : decoded ? { closed: false, liquidity: decoded.liquidity } : null;
  const walletDelta = new Map<string, bigint>();
  let createdAccounts = 0;
  let createdLamports = 0n;
  let closedLamports = 0n;
  tokens.forEach((t, i) => {
    const at = FIRST_TOKEN + i;
    walletDelta.set(t.mint, tokenAmount(afterData(at)) - tokenAmount(beforeData(at)));
    if (!existsBefore(at) && existsAfter(at)) { createdAccounts += 1; createdLamports += BigInt(after[at]!.lamports); }
  });
  for (let i = 1; i < addresses.length; i++) if (existsBefore(i) && !existsAfter(i)) closedLamports += BigInt(before[i]!.lamports);
  return { ok: true, lamportsDelta, walletDelta, createdAccounts, createdLamports, closedLamports, positionAfter };
}
