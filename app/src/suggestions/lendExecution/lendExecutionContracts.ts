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

export interface LendExecutionRequest {
  actionId: string;
  kind: LendActionKind;
  /** USDC, raw (6 decimals). */
  amountRaw: string;
  walletPublicKey: string;
}

export interface LendExecutionTerms {
  kind: LendActionKind;
  providerId: "kamino";
  venueName: "Kamino";
  assetSymbol: "USDC";
  assetMint: string;
  assetDecimals: 6;
  /** What was asked for. */
  amountRaw: string;
  amountTokens: string;
  /** True when this transaction also opens the wallet's Kamino account (a first deposit). */
  firstTimeSetup: boolean;
  /** All the SOL the simulation saw leave the wallet: networkFeeLamports + accountRentLamports. */
  solCostLamports: string;
  /** The network fee, read from the transaction's own compute budget. */
  networkFeeLamports: string;
  /** SOL locked as rent for accounts this transaction opens — the Kamino account on a first deposit. "0" otherwise, almost always. */
  accountRentLamports: string;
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

/** A deposit may take this many raw units LESS than asked (rounding in the user's favour). Never more. */
export const LEND_DEPOSIT_ROUNDING_RAW = 2n;

/** A withdrawal may land this far from the amount asked for, in parts per 10,000 (10 = 0.1%). */
export const LEND_WITHDRAW_TOLERANCE_BPS = 10n;

export type LendEffectFailure = "asset_delta_mismatch" | "sol_cost_too_high";

/**
 * PURE. `assetDeltaRaw` is the signed change of the wallet's USDC; `solCostLamports` the SOL that left it.
 *   deposit  — takes the amount shown or up to LEND_DEPOSIT_ROUNDING_RAW less. Never more.
 *   withdraw — arrives within LEND_WITHDRAW_TOLERANCE_BPS (+2 raw) of the amount asked for.
 *   SOL      — between zero and the ceiling for this kind of transaction.
 */
export function judgeLendEffect(
  params: { kind: "deposit" | "withdraw"; amountRaw: bigint; firstTimeSetup: boolean },
  assetDeltaRaw: bigint,
  solCostLamports: bigint,
): LendEffectFailure | null {
  if (params.kind === "deposit") {
    const taken = -assetDeltaRaw;
    if (taken > params.amountRaw || taken < params.amountRaw - LEND_DEPOSIT_ROUNDING_RAW) return "asset_delta_mismatch";
  } else {
    const band = (params.amountRaw * LEND_WITHDRAW_TOLERANCE_BPS) / 10_000n + 2n;
    if (assetDeltaRaw < params.amountRaw - band || assetDeltaRaw > params.amountRaw + band) return "asset_delta_mismatch";
  }
  const ceiling = params.firstTimeSetup ? LEND_MAX_SOL_COST_LAMPORTS.firstTimeSetup : LEND_MAX_SOL_COST_LAMPORTS.ordinary;
  // SOL may never ARRIVE from moving USDC either — a negative cost is as wrong as a large one.
  if (solCostLamports < 0n || solCostLamports > ceiling) return "sol_cost_too_high";
  return null;
}
