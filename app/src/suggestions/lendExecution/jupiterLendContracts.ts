/**
 * jupiterLendContracts — what travels between the app and the server for an in-app Jupiter Lend USDC deposit
 * or withdrawal, and the one judgement of what such a transaction may DO. Same shape as the Kamino plan
 * (lendExecutionContracts) so one review can read both, plus the receipt-token figures Jupiter Lend has:
 * a deposit puts jlUSDC in the wallet, a withdrawal burns it.
 *
 * The caller names an action and an amount — never a market or a token. The server never signs or submits.
 *
 * WHO MAY DEPOSIT: only a wallet that already holds a Jupiter Lend USDC position (Ashot's rule of 2026-12-01:
 * users may act on positions they already hold, even where the protocol did not pass vetting). The server
 * enforces it; a wallet with no position gets `no_position`.
 */
import type { LendExecutionPlan, LendExecutionTerms } from "./lendExecutionContracts";

export const JUPITER_LEND_EXECUTION_CONTRACT_VERSION = "jupiter_lend_execution_contract_1.0.0" as const;

export interface JupiterLendExecutionTerms extends Omit<LendExecutionTerms, "providerId" | "venueName" | "firstTimeSetup"> {
  firstTimeSetup: false;
  providerId: "jupiter_lend";
  venueName: "Jupiter Lend";
  /** jlUSDC — the receipt token. */
  shareSymbol: "jlUSDC";
  shareMint: string;
  shareDecimals: 6;
  /** Signed change of the wallet's jlUSDC in simulation: positive for a deposit, negative for a withdrawal. */
  shareDeltaRaw: string;
  // `firstTimeSetup` is always false: there is no account to open with Jupiter itself. A token account the
  // transaction opens for the wallet shows as plain account rent (accountRentLamports > 0).
}

export interface JupiterLendExecutionPlan extends Omit<LendExecutionPlan, "terms"> {
  terms: JupiterLendExecutionTerms;
}

/** SOL that may leave the wallet: the network fee, and at most one token account's rent. */
export const JUPITER_LEND_MAX_SOL_COST_LAMPORTS = 3_000_000n;
/** A deposit or a stated withdrawal may move this many raw USDC units away from the amount asked for. */
export const JUPITER_LEND_AMOUNT_ROUNDING_RAW = 2n;
/**
 * One jlUSDC is worth at least 1 USDC and only appreciates (1.0726 on 2026-12-09). So the jlUSDC moved is never
 * more than the USDC moved, and — until a share is worth more than this many USDC — never less than this fraction.
 */
export const JUPITER_LEND_MAX_SHARE_PRICE = 3n;

export type JupiterLendEffectFailure = "asset_delta_mismatch" | "share_delta_mismatch" | "sol_cost_too_high";

/**
 * PURE. Signed changes of the wallet's USDC and jlUSDC, and the SOL that left it.
 *   deposit  — USDC falls by the amount asked (up to 2 raw less, never more); jlUSDC rises, by no more than
 *              the USDC paid and no less than a third of it.
 *   withdraw — USDC rises by the amount asked (±2 raw); jlUSDC falls, by no more than the USDC received (+1).
 *   all      — every jlUSDC the wallet held is burned and USDC arrives: at least that many, at most three times.
 *   SOL      — between zero and the ceiling. SOL never arrives.
 */
export function judgeJupiterLendEffect(
  params: { kind: "deposit" | "withdraw"; amountRaw: bigint; all?: boolean; shareBalanceBeforeRaw: bigint },
  usdcDeltaRaw: bigint,
  shareDeltaRaw: bigint,
  solCostLamports: bigint,
): JupiterLendEffectFailure | null {
  if (params.kind === "deposit") {
    const taken = -usdcDeltaRaw;
    if (taken > params.amountRaw || taken < params.amountRaw - JUPITER_LEND_AMOUNT_ROUNDING_RAW) return "asset_delta_mismatch";
    if (shareDeltaRaw <= 0n || shareDeltaRaw > taken || shareDeltaRaw * JUPITER_LEND_MAX_SHARE_PRICE < taken) return "share_delta_mismatch";
  } else if (params.all === true) {
    const burned = -shareDeltaRaw;
    if (burned <= 0n || burned !== params.shareBalanceBeforeRaw) return "share_delta_mismatch";
    if (usdcDeltaRaw < burned || usdcDeltaRaw > burned * JUPITER_LEND_MAX_SHARE_PRICE) return "asset_delta_mismatch";
  } else {
    if (usdcDeltaRaw < params.amountRaw - JUPITER_LEND_AMOUNT_ROUNDING_RAW || usdcDeltaRaw > params.amountRaw + JUPITER_LEND_AMOUNT_ROUNDING_RAW) return "asset_delta_mismatch";
    const burned = -shareDeltaRaw;
    if (burned <= 0n || burned > usdcDeltaRaw + 1n || burned * JUPITER_LEND_MAX_SHARE_PRICE < usdcDeltaRaw) return "share_delta_mismatch";
  }
  if (solCostLamports < 0n || solCostLamports > JUPITER_LEND_MAX_SOL_COST_LAMPORTS) return "sol_cost_too_high";
  return null;
}
