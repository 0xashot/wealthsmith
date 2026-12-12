/**
 * meteoraRemoveClient — SERVER-ONLY. Builds the UNSIGNED transactions of a Meteora Remove with Meteora's own SDKs
 * (`@meteora-ag/dlmm`, `@meteora-ag/cp-amm-sdk`, `@meteora-ag/dynamic-amm-sdk`), from the chain — and simulates them
 * (2026-12-11).
 *
 * The caller named a pool type, a position, an amount (bps) and a wallet. Here, from the chain:
 *   - OWNERSHIP first. DLMM: the position account is the DLMM program's and its owner is the wallet. DAMM v2: the
 *     position is among the positions whose NFT the wallet holds. Otherwise `no_position` — whatever a client shows.
 *   - The pool, its two tokens and their token programs (the expectation every instruction is checked against).
 *   - DLMM: remove `bps` of every bin of the position (claiming fees and closing it at 10,000). DAMM v2: at 10,000,
 *     remove all and close (refused as `locked` while any of it is vesting or permanently locked); otherwise remove
 *     `bps` of the unlocked liquidity. DAMM v1: burn `bps` of the LP tokens in the wallet's LP account for both
 *     tokens (at 10,000 all of it, and that emptied account is closed back to the wallet). Minimum outputs: the SDK's
 *     own quote less 1%.
 * Every transaction is compiled as v0, wallet-paid, with a fresh blockhash and no lookup table.
 *
 * The SDKs are imported at the top, as the DLMM reader does: a dynamic import picks the SDK's ES-module build, which
 * does not load under Node (its `BN` import). The handler takes the builder as a dependency, so nothing that only
 * checks rules ever loads them.
 */
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction, type Transaction } from "@solana/web3.js";
import { METEORA_REMOVE_ALL_BPS, type MeteoraRemoveExpectation, type MeteoraRemoveRequest } from "../../suggestions/meteoraExecution/meteoraRemoveContracts";
import { METEORA_PROGRAMS } from "../../suggestions/meteoraExecution/meteoraRemoveVerification";
import DLMM from "@meteora-ag/dlmm";
import * as sdk from "@meteora-ag/cp-amm-sdk";
import { AmmImpl } from "@meteora-ag/dynamic-amm-sdk";
import BN from "bn.js";

/** Minimum outputs of a DAMM v2 remove: the quote less this (basis points). */
export const METEORA_REMOVE_SLIPPAGE_BPS = 100;
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
/** DAMM v1 pool account: lp_mint @8. */
const DAMM_V1_POOL_LP_MINT_OFFSET = 8;
/** DLMM position account: lb_pair @8, owner @40. */
const DLMM_POSITION_PAIR_OFFSET = 8;
const DLMM_POSITION_OWNER_OFFSET = 40;

export type MeteoraBuildError = "no_position" | "locked" | "invalid_position" | "unavailable";

export type MeteoraBuildResult =
  | { ok: true; expectation: MeteoraRemoveExpectation; transactions: VersionedTransaction[] }
  | { ok: false; error: MeteoraBuildError };

function toV0(tx: Transaction, payer: PublicKey, blockhash: string): VersionedTransaction {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: tx.instructions }).compileToV0Message();
  return new VersionedTransaction(message);
}

async function buildDlmm(connection: Connection, req: MeteoraRemoveRequest, wallet: PublicKey, position: PublicKey): Promise<MeteoraBuildResult> {
  const info = await connection.getAccountInfo(position, "confirmed");
  if (info == null) return { ok: false, error: "no_position" };
  if (info.owner.toBase58() !== METEORA_PROGRAMS.dlmm || info.data.length < DLMM_POSITION_OWNER_OFFSET + 32) return { ok: false, error: "invalid_position" };
  const pair = new PublicKey(info.data.subarray(DLMM_POSITION_PAIR_OFFSET, DLMM_POSITION_PAIR_OFFSET + 32));
  const owner = new PublicKey(info.data.subarray(DLMM_POSITION_OWNER_OFFSET, DLMM_POSITION_OWNER_OFFSET + 32));
  if (!owner.equals(wallet)) return { ok: false, error: "no_position" };

  const dlmm = await DLMM.create(connection, pair);
  const { userPositions } = await dlmm.getPositionsByUserAndLbPair(wallet);
  const held = userPositions.find((p) => p.publicKey.equals(position));
  if (!held) return { ok: false, error: "no_position" };
  const d = held.positionData;
  const empty = Number(d.totalXAmount) === 0 && Number(d.totalYAmount) === 0 && Number(d.feeX?.toString() ?? 0) === 0 && Number(d.feeY?.toString() ?? 0) === 0;
  if (empty && req.bps !== METEORA_REMOVE_ALL_BPS) return { ok: false, error: "no_position" };

  const all = req.bps === METEORA_REMOVE_ALL_BPS;
  const built = await dlmm.removeLiquidity({
    user: wallet, position, fromBinId: d.lowerBinId, toBinId: d.upperBinId, bps: new BN(req.bps), shouldClaimAndClose: all,
  });
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  return {
    ok: true,
    expectation: {
      walletPublicKey: req.walletPublicKey, poolType: "dlmm", pool: pair.toBase58(), position: req.position, bps: req.bps,
      tokenA: { mint: dlmm.tokenX.publicKey.toBase58(), program: dlmm.tokenX.owner.toBase58(), decimals: dlmm.tokenX.mint.decimals },
      tokenB: { mint: dlmm.tokenY.publicKey.toBase58(), program: dlmm.tokenY.owner.toBase58(), decimals: dlmm.tokenY.mint.decimals },
    },
    transactions: built.map((t) => toV0(t, wallet, blockhash)),
  };
}

async function buildDammV2(connection: Connection, req: MeteoraRemoveRequest, wallet: PublicKey, position: PublicKey): Promise<MeteoraBuildResult> {
  const amm = new sdk.CpAmm(connection);
  const mine = (await amm.getPositionsByUser(wallet)).find((p) => p.position.equals(position));
  if (!mine) return { ok: false, error: "no_position" };
  const state = mine.positionState;
  const poolKey = state.pool;
  const pool = await amm.fetchPoolState(poolKey);
  const tokenAProgram = sdk.getTokenProgram(pool.tokenAFlag);
  const tokenBProgram = sdk.getTokenProgram(pool.tokenBFlag);
  const all = req.bps === METEORA_REMOVE_ALL_BPS;
  const unlocked = state.unlockedLiquidity;
  if (unlocked.isZero()) return { ok: false, error: all && sdk.positionLiquidity(state).gtn(0) ? "locked" : "no_position" };
  // Closing needs every bit of it removable: vesting or permanently locked liquidity cannot leave.
  if (all && (state.permanentLockedLiquidity.gtn(0) || state.vestedLiquidity.gtn(0))) return { ok: false, error: "locked" };

  const delta = all ? unlocked : unlocked.muln(req.bps).divn(METEORA_REMOVE_ALL_BPS);
  if (delta.isZero()) return { ok: false, error: "no_position" };
  const quote = amm.getWithdrawQuote({
    liquidityDelta: delta, minSqrtPrice: pool.sqrtMinPrice, maxSqrtPrice: pool.sqrtMaxPrice, sqrtPrice: pool.sqrtPrice,
    // Both of the pool's modes (concentrated and compounding) — the same inputs the reader's amounts use.
    collectFeeMode: pool.collectFeeMode, tokenAAmount: pool.tokenAAmount, tokenBAmount: pool.tokenBAmount, liquidity: pool.liquidity,
  });
  const floor = (raw: BN) => raw.muln(10_000 - METEORA_REMOVE_SLIPPAGE_BPS).divn(10_000);
  const vestings = (await amm.getAllVestingsByPosition(position)).map((v) => ({ account: v.publicKey, vestingState: v.account }));

  let tx: Transaction;
  if (all) {
    const currentPoint = await sdk.getCurrentPoint(connection, pool.activationType);
    tx = await amm.removeAllLiquidityAndClosePosition({
      owner: wallet, position, positionNftAccount: mine.positionNftAccount, poolState: pool, positionState: state,
      tokenAAmountThreshold: floor(quote.outAmountA), tokenBAmountThreshold: floor(quote.outAmountB), vestings, currentPoint,
    });
  } else {
    const currentPoint = await sdk.getCurrentPoint(connection, pool.activationType);
    tx = await amm.removeLiquidity({
      owner: wallet, position, pool: poolKey, positionNftAccount: mine.positionNftAccount, liquidityDelta: delta,
      tokenAAmountThreshold: floor(quote.outAmountA), tokenBAmountThreshold: floor(quote.outAmountB),
      tokenAMint: pool.tokenAMint, tokenBMint: pool.tokenBMint, tokenAVault: pool.tokenAVault, tokenBVault: pool.tokenBVault,
      tokenAProgram, tokenBProgram, vestings, currentPoint,
    } as Parameters<typeof amm.removeLiquidity>[0]);
  }
  const [decimalsA, decimalsB] = await Promise.all([
    sdk.getTokenDecimals(connection, pool.tokenAMint, tokenAProgram),
    sdk.getTokenDecimals(connection, pool.tokenBMint, tokenBProgram),
  ]);
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  return {
    ok: true,
    expectation: {
      walletPublicKey: req.walletPublicKey, poolType: "damm_v2", pool: poolKey.toBase58(), position: req.position, bps: req.bps,
      tokenA: { mint: pool.tokenAMint.toBase58(), program: tokenAProgram.toBase58(), decimals: decimalsA },
      tokenB: { mint: pool.tokenBMint.toBase58(), program: tokenBProgram.toBase58(), decimals: decimalsB },
      positionNftMint: state.nftMint.toBase58(),
      positionNftAccount: mine.positionNftAccount.toBase58(),
    },
    transactions: [toV0(tx, wallet, blockhash)],
  };
}

/** The classic token program's close_account (9): the wallet's emptied LP account, its deposit back to the wallet. */
function closeTokenAccount(account: PublicKey, wallet: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(TOKEN_PROGRAM),
    keys: [{ pubkey: account, isSigner: false, isWritable: true }, { pubkey: wallet, isSigner: false, isWritable: true }, { pubkey: wallet, isSigner: true, isWritable: false }],
    data: Buffer.from([9]),
  });
}

async function buildDammV1(connection: Connection, req: MeteoraRemoveRequest, wallet: PublicKey, lpMint: PublicKey): Promise<MeteoraBuildResult> {
  // The pool whose LP this is (Pool.lp_mint @8, the v1 program's own account) — the reader finds it the same way.
  const found = await connection.getProgramAccounts(new PublicKey(METEORA_PROGRAMS.damm_v1), {
    dataSlice: { offset: 0, length: 0 },
    filters: [{ memcmp: { offset: DAMM_V1_POOL_LP_MINT_OFFSET, bytes: lpMint.toBase58() } }],
  });
  if (found.length !== 1) return { ok: false, error: found.length === 0 ? "invalid_position" : "unavailable" };
  const poolKey = found[0].pubkey;
  // OWNERSHIP: the LP tokens in the wallet's own LP account (the one the withdraw burns from).
  const lpAccount = PublicKey.findProgramAddressSync([wallet.toBuffer(), new PublicKey(TOKEN_PROGRAM).toBuffer(), lpMint.toBuffer()], new PublicKey(ATA_PROGRAM))[0];
  const lpInfo = await connection.getAccountInfo(lpAccount, "confirmed");
  if (lpInfo == null || lpInfo.owner.toBase58() !== TOKEN_PROGRAM || lpInfo.data.length < 72) return { ok: false, error: "no_position" };
  const balance = Buffer.from(lpInfo.data).readBigUInt64LE(64);
  const all = req.bps === METEORA_REMOVE_ALL_BPS;
  const burn = all ? balance : (balance * BigInt(req.bps)) / BigInt(METEORA_REMOVE_ALL_BPS);
  if (burn === 0n) return { ok: false, error: "no_position" };

  const amm = await AmmImpl.create(connection, poolKey);
  if (!amm.poolState.lpMint.equals(lpMint)) return { ok: false, error: "unavailable" };
  const mintA = amm.tokenAMint.address;
  const mintB = amm.tokenBMint.address;
  // A v1 pool's tokens are classic SPL tokens; anything else is not offered.
  const mints = await connection.getMultipleAccountsInfo([mintA, mintB], "confirmed");
  if (mints.some((m) => m == null || m.owner.toBase58() !== TOKEN_PROGRAM)) return { ok: false, error: "unavailable" };
  const quote = amm.getWithdrawQuote(new BN(burn.toString()), METEORA_REMOVE_SLIPPAGE_BPS / 100);
  // Both tokens back (the balanced withdraw). A side quoted at zero would make the SDK pick the one-sided withdraw.
  if (quote.minTokenAOutAmount.isZero() || quote.minTokenBOutAmount.isZero()) return { ok: false, error: "unavailable" };
  const built = await amm.withdraw(wallet, quote.poolTokenAmountIn, quote.minTokenAOutAmount, quote.minTokenBOutAmount);
  const instructions = [...built.instructions];
  if (all) instructions.push(closeTokenAccount(lpAccount, wallet));
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions }).compileToV0Message();
  return {
    ok: true,
    expectation: {
      walletPublicKey: req.walletPublicKey, poolType: "damm_v1", pool: poolKey.toBase58(), position: req.position, bps: req.bps,
      tokenA: { mint: mintA.toBase58(), program: TOKEN_PROGRAM, decimals: amm.tokenAMint.decimals },
      tokenB: { mint: mintB.toBase58(), program: TOKEN_PROGRAM, decimals: amm.tokenBMint.decimals },
      dammV1: {
        aVault: amm.poolState.aVault.toBase58(), bVault: amm.poolState.bVault.toBase58(),
        aTokenVault: amm.vaultA.vaultState.tokenVault.toBase58(), bTokenVault: amm.vaultB.vaultState.tokenVault.toBase58(),
        aVaultLpMint: amm.vaultA.vaultState.lpMint.toBase58(), bVaultLpMint: amm.vaultB.vaultState.lpMint.toBase58(),
        lpAmount: quote.poolTokenAmountIn.toString(),
      },
    },
    transactions: [new VersionedTransaction(message)],
  };
}

/** Build the plan's transactions for a validated request. Never signs. */
export async function buildMeteoraRemove(connection: Connection, req: MeteoraRemoveRequest): Promise<MeteoraBuildResult> {
  const wallet = new PublicKey(req.walletPublicKey);
  const position = new PublicKey(req.position);
  try {
    if (req.poolType === "dlmm") return await buildDlmm(connection, req, wallet, position);
    if (req.poolType === "damm_v1") return await buildDammV1(connection, req, wallet, position);
    return await buildDammV2(connection, req, wallet, position);
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/** What one transaction's simulation did to the wallet: lamports and each pool token (raw), before → after. */
export interface MeteoraSimulationEffect {
  ok: boolean;
  lamportsDelta: bigint;
  /** mint → raw change of the wallet's account for it (a wrapped-SOL account closed back to the wallet counts as 0). */
  tokenDelta: Map<string, bigint>;
}

const TOKEN_AMOUNT_OFFSET = 64;
const tokenRaw = (data: Uint8Array | null | undefined): bigint => {
  if (data == null || data.length < TOKEN_AMOUNT_OFFSET + 8) return 0n;
  return Buffer.from(data).readBigUInt64LE(TOKEN_AMOUNT_OFFSET);
};

/** Simulate one transaction and read the wallet's SOL and its two token accounts before and after. */
export async function simulateMeteoraRemove(connection: Connection, tx: VersionedTransaction, wallet: string, tokens: Array<{ mint: string; account: string }>): Promise<MeteoraSimulationEffect> {
  const addresses = [wallet, ...tokens.map((t) => t.account)];
  const before = await connection.getMultipleAccountsInfo(addresses.map((a) => new PublicKey(a)), "confirmed");
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses } });
  if (sim.value.err != null || sim.value.accounts == null) return { ok: false, lamportsDelta: 0n, tokenDelta: new Map() };
  const after = sim.value.accounts;
  const lamportsDelta = BigInt(after[0]?.lamports ?? 0) - BigInt(before[0]?.lamports ?? 0);
  const tokenDelta = new Map<string, bigint>();
  tokens.forEach((t, i) => {
    const post = after[i + 1];
    const postRaw = post == null ? 0n : tokenRaw(Buffer.from(post.data[0], "base64"));
    tokenDelta.set(t.mint, postRaw - tokenRaw(before[i + 1]?.data));
  });
  return { ok: true, lamportsDelta, tokenDelta };
}
