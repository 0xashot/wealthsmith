/**
 * meteoraRemoveContracts — the Meteora Remove lane's request and plan (2026-12-11).
 *
 * Remove liquidity from a Meteora position the wallet ALREADY HOLDS (meteoraExecutionDecision: Meteora did not pass
 * vetting, so actions exist only for held positions). DLMM, DAMM v2 and DAMM v1 (remove only — added 2026-12-11).
 *
 * The caller names the pool type, the position and how much (basis points of the position, 1–10,000). Everything
 * else — the pool, its tokens, the destination accounts — is read from the chain on the server. 10,000 = remove all:
 * the fees are collected and the position is closed (its account deposit comes back).
 */
export const METEORA_EXECUTION_ENABLED_KEY = "METEORA_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves inside this window. Same as the other lanes. */
export const METEORA_REMOVE_PLAN_TTL_MS = 25_000;
export const METEORA_REMOVE_ALL_BPS = 10_000;
/** The most a remove may spend on network fees (lamports) — base fee plus priority, per plan. A guard, not a price. */
export const METEORA_REMOVE_MAX_NETWORK_FEE_LAMPORTS = 5_000_000n; // 0.005 SOL
/** A wide DLMM position is removed in chunks; more than this many approvals is refused rather than offered. */
export const METEORA_REMOVE_MAX_TRANSACTIONS = 4;

export type MeteoraRemovePoolType = "dlmm" | "damm_v2" | "damm_v1";

export interface MeteoraRemoveRequest {
  actionId: string;
  walletPublicKey: string;
  poolType: MeteoraRemovePoolType;
  /** DLMM: the position account. DAMM v2: the position account (not its NFT). DAMM v1: the pool's LP mint (a v1
   *  position is the wallet's LP tokens). */
  position: string;
  /** Of the position, 1–10,000. 10,000 = everything, fees collected, position closed (DAMM v1: the wallet's emptied
   *  LP token account closed, its deposit back). */
  bps: number;
}

/** One side of the pool, as the chain says: its mint and the token program that owns it. */
export interface MeteoraPoolToken {
  mint: string;
  program: string;
  /** The mint's decimals, from the chain — display only (the rules never read it). */
  decimals: number;
}

/** What every instruction of the plan is checked against (meteoraRemoveVerification). Built by the server from the chain. */
export interface MeteoraRemoveExpectation {
  walletPublicKey: string;
  poolType: MeteoraRemovePoolType;
  /** DLMM: the lb pair. DAMM v2: the pool. */
  pool: string;
  position: string;
  tokenA: MeteoraPoolToken;
  tokenB: MeteoraPoolToken;
  bps: number;
  /** DAMM v2 only: the position's NFT and the account holding it. */
  positionNftMint?: string;
  positionNftAccount?: string;
  /** DAMM v1 only: the pool's two Meteora vaults (as the pool account names them) and how much LP is burned. */
  dammV1?: MeteoraDammV1Accounts;
}

/**
 * A DAMM v1 pool keeps its tokens in two Meteora vaults (which lend idle liquidity out); a withdrawal burns the
 * wallet's LP and the pool program pulls the tokens back out of the vaults (the vault program, called by the pool).
 * Read from the chain by the server. The pool program and the vault program check these against the pool account
 * on-chain; the rules check the pool's own share accounts (derived), the vault program, and where the tokens go.
 */
export interface MeteoraDammV1Accounts {
  aVault: string;
  bVault: string;
  aTokenVault: string;
  bTokenVault: string;
  aVaultLpMint: string;
  bVaultLpMint: string;
  /** LP tokens burned (raw): the wallet's LP balance × bps (all of it at 10,000). */
  lpAmount: string;
}

export interface MeteoraRemovePlan {
  planId: string;
  actionId: string;
  poolType: MeteoraRemovePoolType;
  position: string;
  pool: string;
  bps: number;
  /** Remove all: the position is closed in the same plan. */
  closes: boolean;
  /** Unsigned v0 transactions, base64, in the order they are to be approved. */
  transactions: string[];
  /** What the simulation paid into the wallet, per token (raw base units), fees included. */
  receive: Array<{ mint: string; raw: string; decimals: number; /** USD per token, when the server's price source answered. Display only. */ priceUsd: number | null }>;
  /** SOL's USD price for the SOL figures (a SOL side, the fee). Null when unknown. Display only. */
  solPriceUsd: number | null;
  /** Base fee plus priority fee across the plan's transactions. */
  networkFeeLamports: string;
  /**
   * The wallet's SOL change across the simulations (lamports, signed): the fee and any new token account out, a
   * closed position's deposit (and SOL paid out of a SOL pool) in. Shown as "deposit returned" when positive.
   */
  solDeltaLamports: string;
  /** What the server checked every transaction against — the browser runs the same rules with it before signing. */
  expectation: MeteoraRemoveExpectation;
  expiresAt: string;
  verificationVersion: string;
}
