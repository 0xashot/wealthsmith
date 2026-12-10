/**
 * lendExecutionContracts — what travels between the app and the server for an in-app Kamino deposit
 * or withdrawal. A plan is an UNSIGNED transaction plus the terms it was built and checked against.
 * The server never signs and never submits; the wallet does both.
 *
 * The caller names an action and an amount — never a market, a reserve or a token. There is one
 * approved destination and the server holds it.
 */
import type { LendActionKind } from "./kaminoLendVerification";

export const LEND_EXECUTION_CONTRACT_VERSION = "lend_execution_contract_1.0.0" as const;

/**
 * Where an in-app deposit or withdrawal goes. Kamino (its USDC lending reserve) is the approved destination; Jupiter
 * Lend and the Kamino Vault (Steakhouse USDC) are for a position already held.
 */
export type LendVenueId = "kamino" | "jupiter_lend" | "kamino_vault";

export interface LendExecutionRequest {
  /** Absent = Kamino. Chooses the ROUTE only; the destination's accounts are the server's, never the caller's. */
  venue?: LendVenueId;
  /**
   * KAMINO VAULT ONLY: which vault — one whose position the wallet already holds. The server reads it from the chain
   * and refuses anything that is not a Kamino USDC vault or that the wallet holds no shares in.
   */
  vault?: string;
  actionId: string;
  kind: LendActionKind;
  /** USDC, raw (6 decimals) — or "all" (LEND_WITHDRAW_ALL) for a withdrawal of the whole position. */
  amountRaw: string;
  walletPublicKey: string;
}

export interface LendExecutionTerms {
  kind: LendActionKind;
  providerId: LendVenueId;
  venueName: "Kamino" | "Jupiter Lend" | "Kamino Vault";
  assetSymbol: "USDC";
  assetMint: string;
  assetDecimals: 6;
  /** What was asked for. For a withdrawal of everything: what the simulation saw arrive. */
  amountRaw: string;
  amountTokens: string;
  /** True for a withdrawal of the whole position. */
  withdrawAll: boolean;
  /** True when this transaction also opens the wallet's Kamino account (a first deposit). */
  firstTimeSetup: boolean;
  /** All the SOL the simulation saw leave the wallet: networkFeeLamports + accountRentLamports. */
  solCostLamports: string;
  /** The network fee, read from the transaction's own compute budget. */
  networkFeeLamports: string;
  /**
   * SOL locked as rent for accounts this transaction opens — the Kamino account on a first deposit.
   * "0" otherwise, almost always. NEGATIVE on a withdrawal of everything: that closes the wallet's
   * Kamino account and its rent is returned.
   */
  accountRentLamports: string;
  /**
   * SOL's USD price when the plan was built — for the dollar figure shown under each SOL figure.
   * DISPLAY ONLY: nothing is checked against it and nothing is decided by it. null (or absent, from a
   * server that predates it) when no price was available; then no dollar figure is shown at all.
   */
  solPriceUsd?: number | null;
  /**
   * JUPITER LEND AND THE KAMINO VAULT: the receipt token (jlUSDC; the vault's shares, wallet + farm) and its signed
   * change in simulation — positive for a deposit, negative for a withdrawal. Absent on a Kamino lending plan.
   * `shareSymbol` is Jupiter's only: vault shares have no ticker a user would recognise.
   */
  shareSymbol?: "jlUSDC";
  shareMint?: string;
  shareDecimals?: 6;
  shareDeltaRaw?: string;
  /** KAMINO VAULT ONLY: the vault, and its farm and lookup table as its on-chain state names them (null = none). */
  vaultAddress?: string;
  vaultFarm?: string | null;
  vaultLookupTable?: string | null;
}

export interface LendExecutionVerification {
  /** Signed change of the wallet's USDC in simulation: negative for a deposit, positive for a withdrawal. */
  simulatedAssetDeltaRaw: string;
  simulatedSolCostLamports: string;
  checkedAt: string;
  methodologyVersion: string;
}

export interface LendExecutionPlan {
  planId: string;
  actionId: string;
  unsignedTransaction: string;
  terms: LendExecutionTerms;
  verification: LendExecutionVerification;
  lastValidBlockHeight: number;
  builtAt: string;
  expiresAt: string;
}

/** "2500000" → "2.5". Exact — no floating point touches an amount. */
export function rawToDecimalString(raw: string, decimals: number): string | null {
  if (!/^[0-9]+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  const padded = raw.padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals).replace(/^0+(?=\d)/, "");
  const fraction = decimals === 0 ? "" : padded.slice(padded.length - decimals).replace(/0+$/, "");
  return fraction.length > 0 ? `${whole}.${fraction}` : whole;
}

/* ------------------------------------------------------------------ *
 * What a plan may DO — one judgement, used by the server on a simulation and by the app on the
 * figures a plan states. Kept here so both sides hold the same numbers.
 * ------------------------------------------------------------------ */

/** Ceilings on SOL leaving the wallet. Ordinary: fee + priority fee, and at most one token account's rent. */
export const LEND_MAX_SOL_COST_LAMPORTS = {
  ordinary: 3_000_000n,
  /** First deposit: Kamino account rent. Measured 2026-11-28 on three real wallets: 0.02980412 SOL each. */
  firstTimeSetup: 60_000_000n,
} as const;

/**
 * The most SOL that may ARRIVE with a withdrawal of everything. Emptying the position closes the
 * wallet's Kamino account and its rent comes back — measured 2026-11-28: 0.02416512 SOL. Nothing
 * else may ever bring SOL in.
 */
export const LEND_MAX_RENT_REFUND_LAMPORTS = 60_000_000n;

/** A deposit may take this many raw units LESS than asked (rounding in the user's favour). Never more. */
export const LEND_DEPOSIT_ROUNDING_RAW = 2n;

/** A withdrawal may land this far from the amount asked for, in parts per 10,000 (10 = 0.1%). */
export const LEND_WITHDRAW_TOLERANCE_BPS = 10n;

/** 1 USDC. The least an in-app withdrawal takes — below it the network fee is a meaningful share. */
export const LEND_WITHDRAW_MIN_RAW = 1_000_000n;

/**
 * PURE. The raw USDC an in-app withdrawal can take from a portfolio position — or null when it cannot
 * reach the position at all. ONE rule, read by the app (the withdraw review) and by a server that
 * shapes portfolio rows, so the two can never disagree about which row offers Withdraw.
 *
 * Reachable: the Kamino Direct USDC position, held in the wallet's Kamino account (not receipt tokens
 * loose in the wallet), valued in USDC (an unvalued row's amount is receipt units), at least the minimum.
 */
export function kaminoWithdrawableRaw(p: { candidateId?: string | null; existingPositionOnly?: boolean; kaminoAccountHeld?: boolean; mint?: string | null; amount: string }): string | null {
  if (p.candidateId !== "kamino_usdc_lending" || p.existingPositionOnly !== true || p.kaminoAccountHeld !== true) return null;
  if (p.mint !== "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" || !/^[1-9][0-9]*$/.test(p.amount) || BigInt(p.amount) < LEND_WITHDRAW_MIN_RAW) return null;
  return p.amount;
}

export type LendEffectFailure = "asset_delta_mismatch" | "sol_cost_too_high";

/**
 * PURE. `assetDeltaRaw` is the signed change of the wallet's USDC; `solCostLamports` the SOL that left it.
 *   deposit  — takes the amount shown or up to LEND_DEPOSIT_ROUNDING_RAW less. Never more.
 *   withdraw — arrives within LEND_WITHDRAW_TOLERANCE_BPS (+2 raw) of the amount asked for;
 *              a withdrawal of EVERYTHING (`all`) has no amount to compare with — USDC must arrive.
 *   SOL      — between zero and the ceiling for this kind of transaction. The one exception: a withdrawal
 *              of everything may bring SOL IN (the closed Kamino account's rent), up to its own ceiling.
 */
export function judgeLendEffect(
  params: { kind: "deposit" | "withdraw"; amountRaw: bigint; firstTimeSetup: boolean; all?: boolean },
  assetDeltaRaw: bigint,
  solCostLamports: bigint,
): LendEffectFailure | null {
  if (params.kind === "deposit") {
    const taken = -assetDeltaRaw;
    if (taken > params.amountRaw || taken < params.amountRaw - LEND_DEPOSIT_ROUNDING_RAW) return "asset_delta_mismatch";
  } else if (params.all === true) {
    if (assetDeltaRaw <= 0n) return "asset_delta_mismatch";
  } else {
    const band = (params.amountRaw * LEND_WITHDRAW_TOLERANCE_BPS) / 10_000n + 2n;
    if (assetDeltaRaw < params.amountRaw - band || assetDeltaRaw > params.amountRaw + band) return "asset_delta_mismatch";
  }
  const ceiling = params.firstTimeSetup ? LEND_MAX_SOL_COST_LAMPORTS.firstTimeSetup : LEND_MAX_SOL_COST_LAMPORTS.ordinary;
  // SOL may never ARRIVE from moving USDC — a negative cost is as wrong as a large one — except the
  // rent of the Kamino account that a withdrawal of everything closes.
  const floor = params.kind === "withdraw" && params.all === true ? -LEND_MAX_RENT_REFUND_LAMPORTS : 0n;
  if (solCostLamports < floor || solCostLamports > ceiling) return "sol_cost_too_high";
  return null;
}
