/**
 * meteoraRemoveContracts — the Meteora Remove lane's request and plan (2026-12-11).
 *
 * Remove liquidity from a Meteora position the wallet ALREADY HOLDS (meteoraExecutionDecision: Meteora did not pass
 * vetting, so actions exist only for held positions). DLMM and DAMM v2 here; DAMM v1 (remove only) is a later step.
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

export type MeteoraRemovePoolType = "dlmm" | "damm_v2";

export interface MeteoraRemoveRequest {
  actionId: string;
  walletPublicKey: string;
  poolType: MeteoraRemovePoolType;
  /** DLMM: the position account. DAMM v2: the position account (not its NFT). */
  position: string;
  /** Of the position, 1–10,000. 10,000 = everything, fees collected, position closed. */
  bps: number;
}

/** One side of the pool, as the chain says: its mint and the token program that owns it. */
export interface MeteoraPoolToken {
  mint: string;
  program: string;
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
  receive: Array<{ mint: string; raw: string }>;
  /** Base fee plus priority fee across the plan's transactions. */
  networkFeeLamports: string;
  expiresAt: string;
  verificationVersion: string;
}
