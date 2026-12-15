/**
 * orcaInstructions — PURE builders of the instructions an Orca Withdraw / Add plan is made of (2026-12-15). No RPC:
 * every address comes from an expectation the server read from the chain. Used by the server's builder, the fixtures
 * and the walkthrough (which builds real plan bytes for its pretend server), so all three encode the program's
 * instructions the same way.
 *
 * Anchor encoding by hand (no new package — orcaExecutionDecision): the 8-byte discriminator
 * (sha256("global:<name>")[0..8]), then the Borsh arguments, little-endian. Account order is the program's own
 * (@orca-so/whirlpools-client 2.0.0, read as a reference only), checked against two real mainnet transactions of
 * 2026 (a 100% withdraw + close and an add — orcaExecution.fixtures holds them) and by simulation on mainnet.
 *
 * Only the V2 liquidity and fee instructions are built: they work for classic and Token-2022 pool tokens alike. Their
 * last argument, `remaining_accounts_info`, is always None (0x00): pools whose tokens need transfer-hook accounts are
 * refused before anything is built.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { orcaTickArrayStartIndex } from "../../wallet/orcaMath";
import {
  ORCA_MEMO_PROGRAM, ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM, ORCA_WHIRLPOOL_PROGRAM, ORCA_WSOL_MINT,
  type OrcaExpectation, type OrcaRewardExpectation,
} from "./orcaContracts";

/** The Whirlpool instructions a plan may contain, by discriminator (hex). */
export const ORCA_IX = {
  decreaseLiquidityV2: "3a7fbc3e4f52c460",
  increaseLiquidityV2: "851d59df45eeb00a",
  collectFeesV2: "cf755fbfe5b4e20f",
  collectRewardV2: "b16b25b4a01331d1",
  closePosition: "7b86510031446262",
  closePositionWithTokenExtensions: "01b6873b9b1963df",
} as const;

/**
 * Whirlpool instructions a plan must NEVER contain, named so a refusal says which one it met. Everything not in
 * ORCA_IX is refused anyway; these are the ones that would change what the user holds.
 */
export const ORCA_REFUSED_IX: Readonly<Record<string, string>> = {
  e33e02fcf70aabb9: "lock_position",
  b379e52e438ac28a: "transfer_locked_position",
  a47bb48dc264a0af: "reset_position_range",
  bfa9e00b83139efd: "reposition_liquidity_v2",
  effb097cd2c6352b: "increase_liquidity_by_token_amounts_v2",
  "2924d8f51b556743": "close_bundled_position",
  a026d06f685b2c01: "decrease_liquidity",
  "2e9cf3760dcdfbb2": "increase_liquidity",
  a498cf631eba13b6: "collect_fees",
  "4605845756ebb122": "collect_reward",
  "9ae6fa0decd14bdf": "update_fees_and_rewards",
  d42f5f5c726683fa: "open_position_with_token_extensions",
  "87802f4d0f98f031": "open_position",
};

export const ORCA_ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const ORCA_SYSTEM_PROGRAM = "11111111111111111111111111111111";
export const ORCA_COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
/** SPL Token instruction tags the plan may use (on the wallet's own wrapped-SOL account only). */
export const ORCA_TOKEN_SYNC_NATIVE = 17;
export const ORCA_TOKEN_CLOSE_ACCOUNT = 9;

const pk = (a: string) => new PublicKey(a);
const meta = (address: string, isSigner: boolean, isWritable: boolean) => ({ pubkey: pk(address), isSigner, isWritable });
const u64 = (value: bigint | string) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(value)); return b; };
const u128 = (value: bigint | string) => {
  const v = BigInt(value);
  const b = Buffer.alloc(16);
  b.writeBigUInt64LE(v & 0xffff_ffff_ffff_ffffn, 0);
  b.writeBigUInt64LE(v >> 64n, 8);
  return b;
};
/** `remaining_accounts_info: Option<…>` = None. */
const NONE = Buffer.from([0]);

/** PURE. The wallet's associated token account for a mint under the token program that owns the mint; null for a bad key. */
export function orcaWalletTokenAccount(wallet: string, mint: string, tokenProgram: string): string | null {
  try {
    return PublicKey.findProgramAddressSync([pk(wallet).toBuffer(), pk(tokenProgram).toBuffer(), pk(mint).toBuffer()], pk(ORCA_ATA_PROGRAM))[0].toBase58();
  } catch {
    return null;
  }
}

/** PURE. A position's account: the Whirlpool program's PDA ["position", positionMint]. Null for a bad key. */
export function orcaPositionAddress(positionMint: string): string | null {
  try {
    return PublicKey.findProgramAddressSync([Buffer.from("position"), pk(positionMint).toBuffer()], pk(ORCA_WHIRLPOOL_PROGRAM))[0].toBase58();
  } catch {
    return null;
  }
}

/** PURE. The tick array holding `tick`: PDA ["tick_array", whirlpool, <start index as decimal text>]. Null for a bad key. */
export function orcaTickArrayAddress(whirlpool: string, tick: number, tickSpacing: number): string | null {
  try {
    const start = orcaTickArrayStartIndex(tick, tickSpacing);
    return PublicKey.findProgramAddressSync([Buffer.from("tick_array"), pk(whirlpool).toBuffer(), Buffer.from(String(start))], pk(ORCA_WHIRLPOOL_PROGRAM))[0].toBase58();
  } catch {
    return null;
  }
}

/** PURE. A position's lock record: PDA ["lock_config", position] — it exists only for a locked position. */
export function orcaLockConfigAddress(position: string): string | null {
  try {
    return PublicKey.findProgramAddressSync([Buffer.from("lock_config"), pk(position).toBuffer()], pk(ORCA_WHIRLPOOL_PROGRAM))[0].toBase58();
  } catch {
    return null;
  }
}

function must(a: string | null): string {
  if (a == null) throw new Error("bad key");
  return a;
}

/** The accounts every instruction of one plan shares, derived once. Throws on a bad key. */
function accountsOf(e: OrcaExpectation) {
  const w = e.walletPublicKey;
  return {
    wallet: w,
    positionTokenAccount: must(orcaWalletTokenAccount(w, e.positionMint, e.positionMintProgram)),
    ownerA: must(orcaWalletTokenAccount(w, e.tokenA.mint, e.tokenA.program)),
    ownerB: must(orcaWalletTokenAccount(w, e.tokenB.mint, e.tokenB.program)),
    tickArrayLower: must(orcaTickArrayAddress(e.whirlpool, e.tickLower, e.tickSpacing)),
    tickArrayUpper: must(orcaTickArrayAddress(e.whirlpool, e.tickUpper, e.tickSpacing)),
  };
}

/** The wallet's own associated token account, created only if missing (create_idempotent), paid by the wallet. */
export function orcaCreateAtaIx(wallet: string, mint: string, tokenProgram: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(ORCA_ATA_PROGRAM),
    data: Buffer.from([1]),
    keys: [meta(wallet, true, true), meta(must(orcaWalletTokenAccount(wallet, mint, tokenProgram)), false, true), meta(wallet, false, false), meta(mint, false, false), meta(ORCA_SYSTEM_PROGRAM, false, false), meta(tokenProgram, false, false)],
  });
}

const wsolAccount = (wallet: string) => must(orcaWalletTokenAccount(wallet, ORCA_WSOL_MINT, ORCA_TOKEN_PROGRAM));

/** SOL from the wallet into its own wrapped-SOL account (System transfer) — the SOL side of an Add. */
export function orcaWrapTransferIx(wallet: string, lamports: bigint | string): TransactionInstruction {
  const data = Buffer.alloc(12);
  data.writeUInt32LE(2, 0);
  data.writeBigUInt64LE(BigInt(lamports), 4);
  return new TransactionInstruction({ programId: pk(ORCA_SYSTEM_PROGRAM), data, keys: [meta(wallet, true, true), meta(wsolAccount(wallet), false, true)] });
}

export function orcaSyncNativeIx(wallet: string): TransactionInstruction {
  return new TransactionInstruction({ programId: pk(ORCA_TOKEN_PROGRAM), data: Buffer.from([ORCA_TOKEN_SYNC_NATIVE]), keys: [meta(wsolAccount(wallet), false, true)] });
}

/** Close the wallet's wrapped-SOL account back to the wallet (unwraps what it holds; its rent returns). */
export function orcaCloseWsolIx(wallet: string): TransactionInstruction {
  return new TransactionInstruction({ programId: pk(ORCA_TOKEN_PROGRAM), data: Buffer.from([ORCA_TOKEN_CLOSE_ACCOUNT]), keys: [meta(wsolAccount(wallet), false, true), meta(wallet, false, true), meta(wallet, true, false)] });
}

export function orcaComputeLimitIx(units: number): TransactionInstruction {
  const b = Buffer.alloc(5); b[0] = 2; b.writeUInt32LE(units, 1);
  return new TransactionInstruction({ programId: pk(ORCA_COMPUTE_BUDGET_PROGRAM), data: b, keys: [] });
}

export function orcaComputePriceIx(microLamports: bigint): TransactionInstruction {
  const b = Buffer.alloc(9); b[0] = 3; b.writeBigUInt64LE(microLamports, 1);
  return new TransactionInstruction({ programId: pk(ORCA_COMPUTE_BUDGET_PROGRAM), data: b, keys: [] });
}

/** The 15 accounts decrease_liquidity_v2 and increase_liquidity_v2 share, in the program's order. */
function liquidityKeys(e: OrcaExpectation) {
  const a = accountsOf(e);
  return [
    meta(e.whirlpool, false, true), meta(e.tokenA.program, false, false), meta(e.tokenB.program, false, false), meta(ORCA_MEMO_PROGRAM, false, false),
    meta(a.wallet, true, false), meta(e.position, false, true), meta(a.positionTokenAccount, false, false),
    meta(e.tokenA.mint, false, false), meta(e.tokenB.mint, false, false), meta(a.ownerA, false, true), meta(a.ownerB, false, true),
    meta(e.vaultA, false, true), meta(e.vaultB, false, true), meta(a.tickArrayLower, false, true), meta(a.tickArrayUpper, false, true),
  ];
}

/** decrease_liquidity_v2(liquidity: u128, token_min_a: u64, token_min_b: u64, remaining_accounts_info: None). */
export function orcaDecreaseLiquidityIx(e: OrcaExpectation, liquidity: string, minA: string, minB: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(ORCA_WHIRLPOOL_PROGRAM),
    data: Buffer.concat([Buffer.from(ORCA_IX.decreaseLiquidityV2, "hex"), u128(liquidity), u64(minA), u64(minB), NONE]),
    keys: liquidityKeys(e),
  });
}

/** increase_liquidity_v2(liquidity: u128, token_max_a: u64, token_max_b: u64, remaining_accounts_info: None). */
export function orcaIncreaseLiquidityIx(e: OrcaExpectation, liquidity: string, maxA: string, maxB: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(ORCA_WHIRLPOOL_PROGRAM),
    data: Buffer.concat([Buffer.from(ORCA_IX.increaseLiquidityV2, "hex"), u128(liquidity), u64(maxA), u64(maxB), NONE]),
    keys: liquidityKeys(e),
  });
}

/** collect_fees_v2(remaining_accounts_info: None) — 13 accounts; note owner A, vault A, owner B, vault B. */
export function orcaCollectFeesIx(e: OrcaExpectation): TransactionInstruction {
  const a = accountsOf(e);
  return new TransactionInstruction({
    programId: pk(ORCA_WHIRLPOOL_PROGRAM),
    data: Buffer.concat([Buffer.from(ORCA_IX.collectFeesV2, "hex"), NONE]),
    keys: [
      meta(e.whirlpool, false, false), meta(a.wallet, true, false), meta(e.position, false, true), meta(a.positionTokenAccount, false, false),
      meta(e.tokenA.mint, false, false), meta(e.tokenB.mint, false, false), meta(a.ownerA, false, true), meta(e.vaultA, false, true),
      meta(a.ownerB, false, true), meta(e.vaultB, false, true), meta(e.tokenA.program, false, false), meta(e.tokenB.program, false, false),
      meta(ORCA_MEMO_PROGRAM, false, false),
    ],
  });
}

/** collect_reward_v2(reward_index: u8, remaining_accounts_info: None) — 9 accounts, to the wallet's own account. */
export function orcaCollectRewardIx(e: OrcaExpectation, r: OrcaRewardExpectation): TransactionInstruction {
  const a = accountsOf(e);
  return new TransactionInstruction({
    programId: pk(ORCA_WHIRLPOOL_PROGRAM),
    data: Buffer.concat([Buffer.from(ORCA_IX.collectRewardV2, "hex"), Buffer.from([r.index]), NONE]),
    keys: [
      meta(e.whirlpool, false, false), meta(a.wallet, true, false), meta(e.position, false, true), meta(a.positionTokenAccount, false, false),
      meta(must(orcaWalletTokenAccount(a.wallet, r.mint, r.program)), false, true), meta(r.mint, false, false), meta(r.vault, false, true),
      meta(r.program, false, false), meta(ORCA_MEMO_PROGRAM, false, false),
    ],
  });
}

/**
 * close_position (classic position NFT) or close_position_with_token_extensions (Token-2022 NFT — also burns the NFT
 * and closes its mint), by the program that owns the position's mint. No arguments; the rent goes to the wallet.
 */
export function orcaClosePositionIx(e: OrcaExpectation): TransactionInstruction {
  const a = accountsOf(e);
  const extensions = e.positionMintProgram === ORCA_TOKEN_2022_PROGRAM;
  return new TransactionInstruction({
    programId: pk(ORCA_WHIRLPOOL_PROGRAM),
    data: Buffer.from(extensions ? ORCA_IX.closePositionWithTokenExtensions : ORCA_IX.closePosition, "hex"),
    keys: [meta(a.wallet, true, false), meta(a.wallet, false, true), meta(e.position, false, true), meta(e.positionMint, false, true), meta(a.positionTokenAccount, false, true), meta(e.positionMintProgram, false, false)],
  });
}

/**
 * Compute units a plan asks for. Measured: Orca's own 100% withdraw + close used 61k and an add 72k; a first-time
 * token account adds about 25k each, a reward about 15k.
 */
export const ORCA_COMPUTE_UNITS = 300_000;
/** Priority fee (micro-lamports per unit): 300k units × 20,000 = 6,000 lamports on top of the 5,000 base fee. */
export const ORCA_PRIORITY_MICRO_LAMPORTS = 20_000n;

/** PURE. The mints a plan creates the wallet's own token accounts for, in order, each with its token program. */
export function orcaPlanTokenAccounts(e: OrcaExpectation): Array<{ mint: string; program: string }> {
  const out: Array<{ mint: string; program: string }> = [{ mint: e.tokenA.mint, program: e.tokenA.program }, { mint: e.tokenB.mint, program: e.tokenB.program }];
  for (const r of e.withdraw?.rewards ?? []) if (!out.some((t) => t.mint === r.mint)) out.push({ mint: r.mint, program: r.program });
  return out;
}

/** PURE. Whether wrapped SOL passes through the wallet's own wrapped-SOL account in this plan (so it is closed after). */
export function orcaPlanUsesWsol(e: OrcaExpectation): boolean {
  return orcaPlanTokenAccounts(e).some((t) => t.mint === ORCA_WSOL_MINT);
}

/** PURE. Add: the lamports wrapped for the SOL side (its cap), or 0n when no SOL goes in. */
export function orcaAddWrapLamports(e: OrcaExpectation): bigint {
  if (e.add == null) return 0n;
  if (e.tokenA.mint === ORCA_WSOL_MINT) return BigInt(e.add.maxA);
  if (e.tokenB.mint === ORCA_WSOL_MINT) return BigInt(e.add.maxB);
  return 0n;
}

/**
 * PURE. The whole plan's instructions, in order, from the expectation:
 *   withdraw  compute budget ×2 → the wallet's own token accounts (idempotent) → [decrease_liquidity_v2] →
 *             collect_fees_v2 → [collect_reward_v2 × each reward → close_position*] → [close wrapped SOL]
 *   add       compute budget ×2 → the wallet's own token accounts (idempotent) → [wrap: transfer + sync] →
 *             increase_liquidity_v2 → [close wrapped SOL]
 */
export function orcaPlanInstructions(e: OrcaExpectation): TransactionInstruction[] {
  const w = e.walletPublicKey;
  const ixs: TransactionInstruction[] = [orcaComputeLimitIx(ORCA_COMPUTE_UNITS), orcaComputePriceIx(ORCA_PRIORITY_MICRO_LAMPORTS)];
  for (const t of orcaPlanTokenAccounts(e)) ixs.push(orcaCreateAtaIx(w, t.mint, t.program));
  if (e.withdraw) {
    if (BigInt(e.liquidity) > 0n) ixs.push(orcaDecreaseLiquidityIx(e, e.liquidity, e.withdraw.minA, e.withdraw.minB));
    ixs.push(orcaCollectFeesIx(e));
    if (e.withdraw.closes) {
      for (const r of e.withdraw.rewards) ixs.push(orcaCollectRewardIx(e, r));
      ixs.push(orcaClosePositionIx(e));
    }
  } else if (e.add) {
    const wrap = orcaAddWrapLamports(e);
    if (wrap > 0n) ixs.push(orcaWrapTransferIx(w, wrap), orcaSyncNativeIx(w));
    ixs.push(orcaIncreaseLiquidityIx(e, e.liquidity, e.add.maxA, e.add.maxB));
  }
  if (orcaPlanUsesWsol(e)) ixs.push(orcaCloseWsolIx(w));
  return ixs;
}
