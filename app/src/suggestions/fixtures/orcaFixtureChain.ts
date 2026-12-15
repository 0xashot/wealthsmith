/**
 * orcaFixtureChain — a PRETEND chain for the Orca fixtures: the Whirlpool program's accounts written out byte by byte
 * (the layouts of wallet/orcaAccounts, encoded the other way) and a stand-in for the RPC connection that serves
 * them. The reader (fetchOrcaPositions) and the server's builder and simulator (buildOrca, simulateOrca) run against
 * it unchanged, so the fixtures exercise the real read → plan → compile → verify → simulate path with no network.
 *
 * The default scene is the position of the two real mainnet transactions in orcaRealTransactions, at figures whose
 * answers were taken from @orca-so/whirlpools-core 2.0.0 (the WASM) on 2026-12-15.
 */
import { Buffer } from "buffer";
import { Keypair, PublicKey, type Connection, type VersionedTransaction } from "@solana/web3.js";
import { ORCA_ACCOUNT, ORCA_WHIRLPOOL_PROGRAM_ID } from "../../wallet/orcaAccounts";
import { orcaTickArrayStartIndex } from "../../wallet/orcaMath";
import { ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM, ORCA_WSOL_MINT } from "../orcaExecution/orcaContracts";
import { orcaLockConfigAddress, orcaPositionAddress, orcaTickArrayAddress, orcaWalletTokenAccount } from "../orcaExecution/orcaInstructions";

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SYSTEM = "11111111111111111111111111111111";
/** Deterministic pretend addresses. */
export const key = (seed: number): string => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 91))).publicKey.toBase58();

const b32 = (a: string) => new PublicKey(a).toBuffer();
const u128 = (b: Buffer, o: number, v: bigint) => { b.writeBigUInt64LE(v & 0xffff_ffff_ffff_ffffn, o); b.writeBigUInt64LE(v >> 64n, o + 8); };

export function positionData(p: {
  whirlpool: string; mint: string; liquidity: bigint; tickLower: number; tickUpper: number;
  checkpointA?: bigint; owedA?: bigint; checkpointB?: bigint; owedB?: bigint; rewards?: Array<{ checkpoint: bigint; owed: bigint }>;
}): Buffer {
  const b = Buffer.alloc(216);
  Buffer.from(ORCA_ACCOUNT.position, "hex").copy(b, 0);
  b32(p.whirlpool).copy(b, 8);
  b32(p.mint).copy(b, 40);
  u128(b, 72, p.liquidity);
  b.writeInt32LE(p.tickLower, 88);
  b.writeInt32LE(p.tickUpper, 92);
  u128(b, 96, p.checkpointA ?? 0n);
  b.writeBigUInt64LE(p.owedA ?? 0n, 112);
  u128(b, 120, p.checkpointB ?? 0n);
  b.writeBigUInt64LE(p.owedB ?? 0n, 136);
  (p.rewards ?? []).forEach((r, i) => { u128(b, 144 + i * 24, r.checkpoint); b.writeBigUInt64LE(r.owed, 160 + i * 24); });
  return b;
}

export function whirlpoolData(p: {
  tickSpacing: number; liquidity: bigint; sqrtPrice: bigint; tickCurrent: number; mintA: string; vaultA: string; growthA: bigint;
  mintB: string; vaultB: string; growthB: bigint; rewardsUpdatedAt?: bigint; rewards?: Array<{ mint: string; vault: string; emissions: bigint; growth: bigint }>;
}): Buffer {
  const b = Buffer.alloc(653);
  Buffer.from(ORCA_ACCOUNT.whirlpool, "hex").copy(b, 0);
  b.writeUInt16LE(p.tickSpacing, 41);
  b.writeUInt16LE(400, 45);
  u128(b, 49, p.liquidity);
  u128(b, 65, p.sqrtPrice);
  b.writeInt32LE(p.tickCurrent, 81);
  b32(p.mintA).copy(b, 101);
  b32(p.vaultA).copy(b, 133);
  u128(b, 165, p.growthA);
  b32(p.mintB).copy(b, 181);
  b32(p.vaultB).copy(b, 213);
  u128(b, 245, p.growthB);
  b.writeBigUInt64LE(p.rewardsUpdatedAt ?? 0n, 261);
  for (let i = 0; i < 3; i++) {
    const r = p.rewards?.[i];
    const o = 269 + i * 128;
    b32(r?.mint ?? SYSTEM).copy(b, o);
    b32(r?.vault ?? SYSTEM).copy(b, o + 32);
    u128(b, o + 96, r?.emissions ?? 0n);
    u128(b, o + 112, r?.growth ?? 0n);
  }
  return b;
}

export interface FixtureTick { tick: number; outsideA: bigint; outsideB: bigint; rewardsOutside?: bigint[] }

/** A fixed tick array holding the given ticks (all on the pool's spacing and inside this one array). */
export function tickArrayData(whirlpool: string, tickSpacing: number, ticks: FixtureTick[]): Buffer {
  const b = Buffer.alloc(9988);
  Buffer.from(ORCA_ACCOUNT.tickArray, "hex").copy(b, 0);
  const start = orcaTickArrayStartIndex(ticks[0].tick, tickSpacing);
  b.writeInt32LE(start, 8);
  for (const t of ticks) {
    const o = 12 + ((t.tick - start) / tickSpacing) * 113;
    b[o] = 1;
    u128(b, o + 33, t.outsideA);
    u128(b, o + 49, t.outsideB);
    (t.rewardsOutside ?? []).forEach((r, i) => u128(b, o + 65 + i * 16, r));
  }
  b32(whirlpool).copy(b, 9956);
  return b;
}

/** A dynamic tick array: only its discriminator matters here (its layout is deliberately not decoded). */
export function dynamicTickArrayData(): Buffer {
  const b = Buffer.alloc(400);
  Buffer.from(ORCA_ACCOUNT.dynamicTickArray, "hex").copy(b, 0);
  return b;
}

/** A token mint. `extensions` (Token-2022): type → value bytes, written as type / length / value records. */
export function mintData(decimals: number, extensions?: Array<{ type: number; value: Buffer }>): Buffer {
  const base = Buffer.alloc(82);
  base[44] = decimals;
  base[45] = 1;
  if (!extensions) return base;
  const tlv = Buffer.concat(extensions.map((x) => { const h = Buffer.alloc(4); h.writeUInt16LE(x.type, 0); h.writeUInt16LE(x.value.length, 2); return Buffer.concat([h, x.value]); }));
  const b = Buffer.alloc(166 + tlv.length);
  base.copy(b, 0);
  b[165] = 1;
  tlv.copy(b, 166);
  return b;
}

/** Token-2022 TransferFeeConfig (108 bytes) with this fee in both its older and newer slots. */
export function transferFeeExtension(bps: number): { type: number; value: Buffer } {
  const v = Buffer.alloc(108);
  v.writeUInt16LE(bps, 88);
  v.writeUInt16LE(bps, 106);
  return { type: 1, value: v };
}

/** Token-2022 TransferHook (64 bytes): authority, then the hook program (the default key = none). */
export function transferHookExtension(program: string): { type: number; value: Buffer } {
  const v = Buffer.alloc(64);
  b32(program).copy(v, 32);
  return { type: 14, value: v };
}

export function tokenAccountData(mint: string, owner: string, amount: bigint, frozen = false): Buffer {
  const b = Buffer.alloc(165);
  b32(mint).copy(b, 0);
  b32(owner).copy(b, 32);
  b.writeBigUInt64LE(amount, 64);
  b[108] = frozen ? 2 : 1;
  return b;
}

export interface FixtureAccount { owner: string; data: Buffer; lamports: number }
export type FixtureSimulation = (addresses: string[], chain: OrcaFixtureChain) => { err: unknown; accounts: Array<{ lamports: number; data: Buffer; owner: string } | null> | null } | "throw";

/** The pretend RPC: serves `accounts`, counts requests, and answers a simulation however the test says. */
export class OrcaFixtureChain {
  accounts = new Map<string, FixtureAccount>();
  requests = 0;
  /** Who holds each NFT mint's one token (for getTokenLargestAccounts). */
  holders = new Map<string, string>();
  simulation: FixtureSimulation | null = null;
  lastSimulated: VersionedTransaction | null = null;
  /** The accounts the last simulation was asked to return (AMENDED 2026-12-15: the fixtures check no vault is among them). */
  lastWatched: string[] = [];

  set(address: string, owner: string, data: Buffer, lamports = 2_039_280): this {
    this.accounts.set(address, { owner, data, lamports });
    return this;
  }
  get connection(): Connection {
    return this as unknown as Connection;
  }
  private info(k: PublicKey) {
    const a = this.accounts.get(k.toBase58());
    return a ? { owner: new PublicKey(a.owner), data: Buffer.from(a.data), lamports: a.lamports, executable: false, rentEpoch: 0 } : null;
  }
  async getMultipleAccountsInfo(keys: PublicKey[]) {
    this.requests += 1;
    return keys.map((k) => this.info(k));
  }
  async getAccountInfo(k: PublicKey) {
    this.requests += 1;
    return this.info(k);
  }
  async getLatestBlockhash() {
    this.requests += 1;
    return { blockhash: key(250), lastValidBlockHeight: 1 };
  }
  async getTokenLargestAccounts(mint: PublicKey) {
    this.requests += 1;
    const holder = this.holders.get(mint.toBase58());
    return { value: holder ? [{ address: new PublicKey(holder), amount: "1", decimals: 0, uiAmount: 1, uiAmountString: "1" }] : [] };
  }
  async simulateTransaction(tx: VersionedTransaction, cfg: { accounts?: { addresses: string[] } }) {
    this.requests += 1;
    this.lastSimulated = tx;
    this.lastWatched = cfg.accounts?.addresses ?? [];
    const r = this.simulation ? this.simulation(cfg.accounts?.addresses ?? [], this) : "throw";
    if (r === "throw") throw new Error("rpc down");
    return { value: { err: r.err, logs: [], accounts: r.accounts ? r.accounts.map((a) => (a ? { lamports: a.lamports, data: [a.data.toString("base64"), "base64"], owner: a.owner, executable: false } : null)) : null } };
  }
}

/** The default scene's figures — the real position's range, pool-like growth figures; answers taken from the WASM. */
export const SCENE = {
  sqrtPrice: 4356196664150087789n,
  tickCurrent: -28868,
  tickLower: -35564,
  tickUpper: -24576,
  tickSpacing: 4,
  liquidity: 893681677n,
  poolLiquidity: 324788291652428n,
  growthA: 14218403171091527067n,
  growthB: 1767963531039314133n,
  checkpointA: 14000000000000000000n,
  checkpointB: 1700000000000000000n,
  owedA: 7n,
  owedB: 11n,
  lowerOutside: { a: 100000000000000000n, b: 20000000000000000n },
  upperOutside: { a: 50000000000000000n, b: 10000000000000000n },
  /** core.decreaseLiquidityQuote(liquidity, 100 bps, …) */
  estA: 730747379n, estB: 60049067n, minA: 723439905n, minB: 59448576n,
  /** core.collectFeesQuote(…) */
  feesA: 3313906n, feesB: 1839214n,
} as const;

export interface SceneOptions {
  wallet?: string;
  positionMintProgram?: string;
  liquidity?: bigint;
  owedA?: bigint;
  owedB?: bigint;
  sqrtPrice?: bigint;
  tickCurrent?: number;
  /** Reward slots the pool has (slot 0 first). `owed` is what the position's account records. */
  rewards?: Array<{ mint: string; emissions?: bigint; owed?: bigint; program?: string; mintData?: Buffer }>;
  mintA?: { address: string; program: string; data: Buffer };
  mintB?: { address: string; program: string; data: Buffer };
  nft?: "wallet_ata" | "elsewhere" | "missing" | "frozen" | "other_wallet";
  locked?: boolean;
  dynamicTickArrays?: boolean;
}

export interface Scene {
  chain: OrcaFixtureChain;
  wallet: string;
  position: string;
  positionMint: string;
  positionMintProgram: string;
  whirlpool: string;
  vaultA: string;
  vaultB: string;
  mintA: string;
  mintB: string;
  rewards: Array<{ index: number; mint: string; vault: string; program: string }>;
}

/** One held position on a pretend chain: a SOL/USDC pool, the wallet's NFT in its own associated account. */
export function scene(o: SceneOptions = {}, seed = 0): Scene {
  const chain = new OrcaFixtureChain();
  const wallet = o.wallet ?? key(1 + seed);
  const positionMint = key(2 + seed);
  const positionMintProgram = o.positionMintProgram ?? ORCA_TOKEN_2022_PROGRAM;
  const position = orcaPositionAddress(positionMint) as string;
  const whirlpool = key(3 + seed);
  const vaultA = key(4 + seed), vaultB = key(5 + seed);
  const mintA = o.mintA ?? { address: ORCA_WSOL_MINT, program: ORCA_TOKEN_PROGRAM, data: mintData(9) };
  const mintB = o.mintB ?? { address: USDC, program: ORCA_TOKEN_PROGRAM, data: mintData(6) };
  const rewards = (o.rewards ?? []).map((r, index) => ({ index, mint: r.mint, vault: key(20 + index + seed), program: r.program ?? ORCA_TOKEN_PROGRAM, emissions: r.emissions ?? 0n, owed: r.owed ?? 0n, data: r.mintData ?? mintData(6) }));
  const liquidity = o.liquidity ?? SCENE.liquidity;
  chain.set(position, ORCA_WHIRLPOOL_PROGRAM_ID, positionData({
    whirlpool, mint: positionMint, liquidity, tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper,
    checkpointA: SCENE.checkpointA, owedA: o.owedA ?? SCENE.owedA, checkpointB: SCENE.checkpointB, owedB: o.owedB ?? SCENE.owedB,
    rewards: rewards.map((r) => ({ checkpoint: 0n, owed: r.owed })),
  }), 2_394_240);
  chain.set(whirlpool, ORCA_WHIRLPOOL_PROGRAM_ID, whirlpoolData({
    tickSpacing: SCENE.tickSpacing, liquidity: SCENE.poolLiquidity, sqrtPrice: o.sqrtPrice ?? SCENE.sqrtPrice, tickCurrent: o.tickCurrent ?? SCENE.tickCurrent,
    mintA: mintA.address, vaultA, growthA: SCENE.growthA, mintB: mintB.address, vaultB, growthB: SCENE.growthB,
    rewards: rewards.map((r) => ({ mint: r.mint, vault: r.vault, emissions: r.emissions, growth: 0n })),
  }));
  chain.set(positionMint, positionMintProgram, mintData(0));
  chain.set(mintA.address, mintA.program, mintA.data);
  chain.set(mintB.address, mintB.program, mintB.data);
  for (const r of rewards) { chain.set(r.mint, r.program, r.data); chain.set(r.vault, r.program, tokenAccountData(r.mint, whirlpool, 5_000_000_000n)); }
  chain.set(vaultA, mintA.program, tokenAccountData(mintA.address, whirlpool, 200_000_000_000_000n));
  chain.set(vaultB, mintB.program, tokenAccountData(mintB.address, whirlpool, 2_000_000_000_000n));
  const lowerArray = orcaTickArrayAddress(whirlpool, SCENE.tickLower, SCENE.tickSpacing) as string;
  const upperArray = orcaTickArrayAddress(whirlpool, SCENE.tickUpper, SCENE.tickSpacing) as string;
  if (o.dynamicTickArrays) {
    chain.set(lowerArray, ORCA_WHIRLPOOL_PROGRAM_ID, dynamicTickArrayData());
    chain.set(upperArray, ORCA_WHIRLPOOL_PROGRAM_ID, dynamicTickArrayData());
  } else {
    chain.set(lowerArray, ORCA_WHIRLPOOL_PROGRAM_ID, tickArrayData(whirlpool, SCENE.tickSpacing, [{ tick: SCENE.tickLower, outsideA: SCENE.lowerOutside.a, outsideB: SCENE.lowerOutside.b }]));
    chain.set(upperArray, ORCA_WHIRLPOOL_PROGRAM_ID, tickArrayData(whirlpool, SCENE.tickSpacing, [{ tick: SCENE.tickUpper, outsideA: SCENE.upperOutside.a, outsideB: SCENE.upperOutside.b }]));
  }
  chain.set(wallet, SYSTEM, Buffer.alloc(0), 5_000_000_000);
  const nft = o.nft ?? "wallet_ata";
  const ownAta = orcaWalletTokenAccount(wallet, positionMint, positionMintProgram) as string;
  if (nft === "wallet_ata" || nft === "frozen") {
    chain.set(ownAta, positionMintProgram, tokenAccountData(positionMint, wallet, 1n, nft === "frozen"));
    chain.holders.set(positionMint, ownAta);
  } else if (nft === "elsewhere" || nft === "other_wallet") {
    const other = key(40 + seed);
    chain.set(other, positionMintProgram, tokenAccountData(positionMint, nft === "elsewhere" ? wallet : key(41 + seed), 1n));
    chain.holders.set(positionMint, other);
  }
  if (o.locked) {
    const lock = Buffer.alloc(113);
    Buffer.from(ORCA_ACCOUNT.lockConfig, "hex").copy(lock, 0);
    chain.set(orcaLockConfigAddress(position) as string, ORCA_WHIRLPOOL_PROGRAM_ID, lock);
  }
  // The wallet's own USDC account (the wrapped-SOL account does not exist until a plan creates it).
  if (mintB.address === USDC) chain.set(orcaWalletTokenAccount(wallet, USDC, ORCA_TOKEN_PROGRAM) as string, ORCA_TOKEN_PROGRAM, tokenAccountData(USDC, wallet, 900_000_000n));
  return { chain, wallet, position, positionMint, positionMintProgram, whirlpool, vaultA, vaultB, mintA: mintA.address, mintB: mintB.address, rewards: rewards.map((r) => ({ index: r.index, mint: r.mint, vault: r.vault, program: r.program })) };
}

/**
 * AMENDED 2026-12-15 (review finding 2): the server's simulation now watches the WALLET's side only — the wallet,
 * the position, its NFT's mint and the wallet's account holding it, and the wallet's own token accounts. A change
 * named here for a pool vault is simply never asked for.
 *
 * A simulation answer written as changes: each watched address keeps its account unless named here — a token amount
 * change (the account is made if it was missing), a lamports change, replaced data, or gone.
 */
export function simulated(s: Scene, changes: Record<string, { amount?: bigint; lamports?: number; data?: Buffer; gone?: boolean; mint?: string; program?: string }>, err: unknown = null): FixtureSimulation {
  return (addresses, chain) => ({
    err,
    accounts: addresses.map((a) => {
      const before = chain.accounts.get(a);
      const c = changes[a];
      if (c?.gone) return null;
      if (before == null && c == null) return null;
      let data = c?.data ?? (before ? Buffer.from(before.data) : tokenAccountData(c?.mint ?? USDC, s.wallet, 0n));
      if (c?.amount != null) {
        data = Buffer.from(data);
        data.writeBigUInt64LE(data.readBigUInt64LE(64) + c.amount, 64);
      }
      return { lamports: (before?.lamports ?? 2_039_280) + (c?.lamports ?? 0), data, owner: before?.owner ?? c?.program ?? ORCA_TOKEN_PROGRAM };
    }),
  });
}
