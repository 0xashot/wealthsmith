/**
 * meteoraAddContracts — the Meteora Add lane's request, quote and plan (2026-12-12).
 *
 * Add liquidity to a Meteora position the wallet ALREADY HOLDS, keeping its price range (meteoraExecutionDecision:
 * Meteora did not pass vetting, so actions exist only for held positions; Smith AI never suggests adding). DLMM and
 * DAMM v2 only — DAMM v1 is withdraw-only.
 *
 * DECIDED (Ashot, 2026-12-12): DLMM adds spread EVENLY across the position's range (Meteora's "Spot"); the most that
 * may go in is SPARE funds only — the browser names, per token, the most it may spend (USDC above the Safety Buffer,
 * SOL less the 0.1 SOL reserve); the label is "Add"; the lane shares Withdraw's switch (METEORA_EXECUTION_ENABLED), as
 * every venue's lane covers both directions.
 *
 * The caller names the position, which token it typed and how much (or Max), and its two spending limits. The pool, its
 * tokens and every account are read from the chain on the server. Two steps on one route:
 *   quote — the other token's amount (it follows from the price range), or both at Max. Nothing is built.
 *   plan  — the unsigned transaction, checked and simulated, with what it actually takes from the wallet.
 */
import type { MeteoraPoolToken } from "./meteoraRemoveContracts";

export const METEORA_ADD_ROUTE = "/api/meteora-add" as const;
export const METEORA_ADD_PLAN_TTL_MS = 25_000;
/** The most an add may spend on network fees (lamports) — base plus priority. A guard, not a price. */
export const METEORA_ADD_MAX_NETWORK_FEE_LAMPORTS = 5_000_000n; // 0.005 SOL
/** DAMM v2: the share of the typed amount the liquidity is computed from, so a small price move still fits (bps). */
export const METEORA_ADD_PRICE_ROOM_BPS = 100;

export type MeteoraAddPoolType = "dlmm" | "damm_v2";
export type MeteoraAddSide = "a" | "b";

export interface MeteoraAddRequest {
  actionId: string;
  walletPublicKey: string;
  poolType: MeteoraAddPoolType;
  /** DLMM: the position account. DAMM v2: the position account (not its NFT). */
  position: string;
  mode: "quote" | "plan";
  /** What was typed: one token (side a = the pool's token A / DLMM's X) and its raw amount — or Max. */
  input: { side: MeteoraAddSide; raw: string } | { max: true };
  /** The most the wallet may spend of each token (raw) — spare funds only; never exceeded. */
  limits: { a: string; b: string };
}

/** Which tokens the range takes right now: both, or only one when the price is outside the position's range. */
export type MeteoraAddSides = "both" | "a_only" | "b_only";

export interface MeteoraAddQuote {
  poolType: MeteoraAddPoolType;
  position: string;
  tokenA: MeteoraPoolToken;
  tokenB: MeteoraPoolToken;
  sides: MeteoraAddSides;
  /** What goes in (raw): the typed amount and the one that follows. Never above the limits. */
  amountA: string;
  amountB: string;
}

/** What every instruction of the plan is checked against (meteoraAddVerification). Built by the server from the chain. */
export interface MeteoraAddExpectation {
  walletPublicKey: string;
  poolType: MeteoraAddPoolType;
  /** DLMM: the lb pair. DAMM v2: the pool. */
  pool: string;
  position: string;
  tokenA: MeteoraPoolToken;
  tokenB: MeteoraPoolToken;
  /** The most each token's instruction may move (raw) — the planned amounts, never above the limits. */
  maxA: string;
  maxB: string;
  /** The pool's own token reserves (DLMM: reserve x / y; DAMM v2: token vault a / b). */
  reserveA: string;
  reserveB: string;
  /** DLMM only: the position's range (bin ids, inclusive) — the add stays inside it. */
  lowerBinId?: number;
  upperBinId?: number;
  /** DAMM v2 only: the position's NFT account. */
  positionNftAccount?: string;
}

export interface MeteoraAddPlan extends MeteoraAddQuote {
  planId: string;
  actionId: string;
  pool: string;
  /** Unsigned v0 transactions, base64 — one. */
  transactions: string[];
  /** What the simulation took from the wallet, per token (raw base units). */
  spend: Array<{ mint: string; raw: string; decimals: number; /** USD per token when known. Display only. */ priceUsd: number | null }>;
  solPriceUsd: number | null;
  networkFeeLamports: string;
  /** The wallet's SOL change across the simulation (lamports, signed) — a SOL side included. */
  solDeltaLamports: string;
  expectation: MeteoraAddExpectation;
  expiresAt: string;
  verificationVersion: string;
}
