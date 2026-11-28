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
  /** All the SOL the simulation saw leave the wallet: the network fee and, on a first deposit, account rent. */
  solCostLamports: string;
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
