/**
 * orcaAccounts — the Orca Whirlpool program's account layouts, decoded by hand (2026-12-15). PURE: bytes in, fields
 * out; no RPC, no SDK, no WASM. Shared by the wallet reader (orcaWhirlpools.ts) and the execution server
 * (server/orcaExecution), so both read the chain the same way.
 *
 * Layouts are the program's own (@orca-so/whirlpools-client 2.0.0 as the reference), offsets from the start of the
 * account data (discriminator included), checked against live mainnet accounts 2026-12-15. Every decoder checks the
 * account's discriminator and size first and answers null for anything else — a caller never reads a field out of an
 * account of another kind.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey } from "@solana/web3.js";
import { ORCA_TICK_ARRAY_SIZE, orcaTickArrayStartIndex } from "./orcaMath";

export const ORCA_WHIRLPOOL_PROGRAM_ID = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const DEFAULT_KEY = "11111111111111111111111111111111";

/** Account discriminators (sha256("account:<Name>")[0..8]), hex. */
export const ORCA_ACCOUNT = {
  whirlpool: "3f95d10ce1806309",
  position: "aabc8fe47a40f7d0",
  positionBundle: "81a9af41b95f2064",
  /** The fixed-size tick array (9,988 bytes). */
  tickArray: "4561bdbe6e0742bb",
  /** The newer variable-size tick array. Its layout is NOT decoded here: fees for a position on one are not shown. */
  dynamicTickArray: "11d8f68ee1c7da38",
  lockConfig: "6a2fee9f7c0ca0c0",
} as const;

export const ORCA_POSITION_SIZE = 216;
export const ORCA_POSITION_BUNDLE_SIZE = 136;
export const ORCA_WHIRLPOOL_SIZE = 653;
export const ORCA_TICK_ARRAY_ACCOUNT_SIZE = 9988;
const TICK_SIZE = 113;

type Bytes = Uint8Array;
const buf = (d: Bytes) => Buffer.from(d.buffer, d.byteOffset, d.byteLength);
const key = (d: Bytes, o: number) => new PublicKey(d.subarray(o, o + 32)).toBase58();
const u16 = (d: Bytes, o: number) => buf(d).readUInt16LE(o);
const i32 = (d: Bytes, o: number) => buf(d).readInt32LE(o);
const u64 = (d: Bytes, o: number) => buf(d).readBigUInt64LE(o);
const u128 = (d: Bytes, o: number) => u64(d, o) + (u64(d, o + 8) << 64n);
const disc = (d: Bytes) => buf(d).subarray(0, 8).toString("hex");

export interface OrcaPositionAccount {
  whirlpool: string;
  positionMint: string;
  liquidity: bigint;
  tickLower: number;
  tickUpper: number;
  feeGrowthCheckpointA: bigint;
  feeOwedA: bigint;
  feeGrowthCheckpointB: bigint;
  feeOwedB: bigint;
  rewards: Array<{ growthInsideCheckpoint: bigint; amountOwed: bigint }>;
}

/** PURE. A Position account (216 bytes), or null for anything else. */
export function decodeOrcaPosition(d: Bytes | null | undefined): OrcaPositionAccount | null {
  if (d == null || d.length !== ORCA_POSITION_SIZE || disc(d) !== ORCA_ACCOUNT.position) return null;
  return {
    whirlpool: key(d, 8),
    positionMint: key(d, 40),
    liquidity: u128(d, 72),
    tickLower: i32(d, 88),
    tickUpper: i32(d, 92),
    feeGrowthCheckpointA: u128(d, 96),
    feeOwedA: u64(d, 112),
    feeGrowthCheckpointB: u128(d, 120),
    feeOwedB: u64(d, 136),
    rewards: [0, 1, 2].map((i) => ({ growthInsideCheckpoint: u128(d, 144 + i * 24), amountOwed: u64(d, 160 + i * 24) })),
  };
}

/** PURE. A position bundle's occupied slots (its 256-bit bitmap), or null when it is not a PositionBundle. */
export function decodeOrcaBundleSlots(d: Bytes | null | undefined): number[] | null {
  if (d == null || d.length !== ORCA_POSITION_BUNDLE_SIZE || disc(d) !== ORCA_ACCOUNT.positionBundle) return null;
  const bitmap = d.subarray(40, 72);
  const out: number[] = [];
  for (let i = 0; i < 256; i++) if ((bitmap[i >> 3] >> (i & 7)) & 1) out.push(i);
  return out;
}

export interface OrcaWhirlpoolAccount {
  tickSpacing: number;
  feeRate: number;
  /** The pool's in-range liquidity. */
  liquidity: bigint;
  sqrtPrice: bigint;
  tickCurrentIndex: number;
  tokenMintA: string;
  tokenVaultA: string;
  feeGrowthGlobalA: bigint;
  tokenMintB: string;
  tokenVaultB: string;
  feeGrowthGlobalB: bigint;
  rewardLastUpdatedTimestamp: bigint;
  /** The three reward slots. A slot is in use iff `initialized` (its mint is set). */
  rewards: Array<{ initialized: boolean; mint: string; vault: string; emissionsPerSecondX64: bigint; growthGlobalX64: bigint }>;
}

/** PURE. A Whirlpool account (653 bytes), or null for anything else. */
export function decodeOrcaWhirlpool(d: Bytes | null | undefined): OrcaWhirlpoolAccount | null {
  if (d == null || d.length < ORCA_WHIRLPOOL_SIZE || disc(d) !== ORCA_ACCOUNT.whirlpool) return null;
  return {
    tickSpacing: u16(d, 41),
    feeRate: u16(d, 45),
    liquidity: u128(d, 49),
    sqrtPrice: u128(d, 65),
    tickCurrentIndex: i32(d, 81),
    tokenMintA: key(d, 101),
    tokenVaultA: key(d, 133),
    feeGrowthGlobalA: u128(d, 165),
    tokenMintB: key(d, 181),
    tokenVaultB: key(d, 213),
    feeGrowthGlobalB: u128(d, 245),
    rewardLastUpdatedTimestamp: u64(d, 261),
    rewards: [0, 1, 2].map((i) => {
      const o = 269 + i * 128;
      const mint = key(d, o);
      return { initialized: mint !== DEFAULT_KEY, mint, vault: key(d, o + 32), emissionsPerSecondX64: u128(d, o + 96), growthGlobalX64: u128(d, o + 112) };
    }),
  };
}

export interface OrcaTick {
  initialized: boolean;
  feeGrowthOutsideA: bigint;
  feeGrowthOutsideB: bigint;
  rewardGrowthsOutside: bigint[];
}

/**
 * PURE. One tick out of a FIXED tick array account: the array must be the one that holds `tick` for this pool
 * (its start index and its pool field are checked). Null for a dynamic tick array, a wrong array, or a tick that is
 * not on the pool's spacing — the caller then shows no fee figure rather than a guessed one.
 */
export function decodeOrcaTick(d: Bytes | null | undefined, whirlpool: string, tick: number, tickSpacing: number): OrcaTick | null {
  if (d == null || d.length !== ORCA_TICK_ARRAY_ACCOUNT_SIZE || disc(d) !== ORCA_ACCOUNT.tickArray) return null;
  if (!Number.isInteger(tickSpacing) || tickSpacing <= 0 || tick % tickSpacing !== 0) return null;
  const start = orcaTickArrayStartIndex(tick, tickSpacing);
  if (i32(d, 8) !== start || key(d, 9956) !== whirlpool) return null;
  const slot = (tick - start) / tickSpacing;
  if (slot < 0 || slot >= ORCA_TICK_ARRAY_SIZE) return null;
  const o = 12 + slot * TICK_SIZE;
  return {
    initialized: d[o] === 1,
    feeGrowthOutsideA: u128(d, o + 33),
    feeGrowthOutsideB: u128(d, o + 49),
    rewardGrowthsOutside: [u128(d, o + 65), u128(d, o + 81), u128(d, o + 97)],
  };
}

/** PURE. Whether an account's data is one of the program's tick arrays (either kind) — what an instruction needs. */
export function isOrcaTickArray(d: Bytes | null | undefined): boolean {
  if (d == null || d.length < 8) return false;
  const code = disc(d);
  return (code === ORCA_ACCOUNT.tickArray && d.length === ORCA_TICK_ARRAY_ACCOUNT_SIZE) || code === ORCA_ACCOUNT.dynamicTickArray;
}

export interface OrcaMintAccount {
  /** The token program that owns the mint (classic or Token-2022). */
  program: string;
  decimals: number;
  /** Token-2022 only: the mint names a transfer-hook program (its transfers need extra accounts). */
  transferHook: boolean;
  /** Token-2022 only: the highest transfer fee the mint's config states, in basis points (0 = none). */
  transferFeeBps: number;
}

/**
 * PURE. A token mint: its program, its decimals, and — for a Token-2022 mint — the two extensions that change what a
 * liquidity instruction needs or pays (transfer hook, transfer fee). Null for an account that is not a mint of either
 * token program.
 */
export function decodeOrcaMint(owner: string, d: Bytes | null | undefined): OrcaMintAccount | null {
  if (d == null || d.length < 82 || (owner !== TOKEN_PROGRAM && owner !== TOKEN_2022_PROGRAM)) return null;
  if (d[45] !== 1) return null; // is_initialized
  const out: OrcaMintAccount = { program: owner, decimals: d[44], transferHook: false, transferFeeBps: 0 };
  if (owner === TOKEN_PROGRAM) return d.length === 82 ? out : null;
  if (d.length === 82) return out;
  // Token-2022 with extensions: padded to 165 bytes, an account-type byte (1 = mint), then type/length/value records.
  if (d.length < 166 || d[165] !== 1) return null;
  let o = 166;
  while (o + 4 <= d.length) {
    const type = u16(d, o);
    const length = u16(d, o + 2);
    const start = o + 4;
    if (type === 0 && length === 0) break; // uninitialised tail
    if (start + length > d.length) return null;
    if (type === 1 && length >= 108) {
      // TransferFeeConfig: two authorities (64), withheld u64, then older and newer fee {epoch u64, max u64, bps u16}.
      out.transferFeeBps = Math.max(u16(d, start + 72 + 16), u16(d, start + 90 + 16));
    }
    if (type === 14 && length >= 64) {
      // TransferHook: authority (32), program id (32). A hook is in force when a program is named.
      if (key(d, start + 32) !== DEFAULT_KEY) out.transferHook = true;
    }
    o = start + length;
  }
  return out;
}

/** PURE. A token account's fields (classic layout, which Token-2022 keeps): mint, owner, amount, and whether frozen. */
export function decodeOrcaTokenAccount(d: Bytes | null | undefined): { mint: string; owner: string; amount: bigint; frozen: boolean } | null {
  if (d == null || d.length < 165) return null;
  return { mint: key(d, 0), owner: key(d, 32), amount: u64(d, 64), frozen: d[108] === 2 };
}
