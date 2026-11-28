/**
 * lendPlanVerification — SERVER-ONLY. What a Kamino deposit / withdraw transaction DOES when it runs,
 * established by simulation before the plan is offered. The structural rule set says the transaction
 * is the right shape; this says it has the right effect:
 *
 *   • deposit  — the wallet's USDC falls by the amount shown and NEVER by more. The program may take
 *                up to two raw units (0.000002 USDC) less: it mints whole receipt units and only takes
 *                the USDC those are worth. Measured on real wallets 2026-11-28: 5.000000 asked,
 *                4.999999 taken;
 *   • withdraw — the wallet's USDC rises by the amount asked for, within a narrow band (the amount is
 *                converted to the reserve's receipt units and back, and interest accrues between);
 *   • the SOL that leaves the wallet is inside a ceiling: a network fee, plus account rent the first
 *     time a wallet uses Kamino.
 *
 * A plan that cannot be simulated is not offered. "Unverified" is not a state a plan may be in.
 */
import type { VersionedTransaction } from "@solana/web3.js";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";

export const LEND_PLAN_VERIFICATION_VERSION = "lend_plan_verification_1.0.0" as const;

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

export interface LendSimulationRpc {
  /** The wallet's SOL and its USDC account balance right now. A missing USDC account reads as 0. null = unreadable. */
  getBalances(params: { walletPublicKey: string; tokenAccount: string }): Promise<{ lamports: bigint; tokenRaw: bigint } | null>;
  /** Simulate and report the same two balances afterwards. A missing USDC account afterwards reads as 0. */
  simulate(params: { transaction: VersionedTransaction; walletPublicKey: string; tokenAccount: string }): Promise<{ err: unknown; lamports: bigint | null; tokenRaw: bigint | null }>;
}

export type LendValueFailure =
  | "balances_unreadable"
  | "insufficient_balance"
  | "insufficient_sol"
  | "simulation_failed"
  | "asset_delta_mismatch"
  | "sol_cost_too_high";

export type LendValueResult =
  | { ok: true; assetDeltaRaw: bigint; solCostLamports: bigint }
  | { ok: false; reason: LendValueFailure; detail: string | null };

export interface LendValueParams {
  kind: LendActionKind;
  transaction: VersionedTransaction;
  walletPublicKey: string;
  /** The wallet's USDC account. */
  tokenAccount: string;
  amountRaw: bigint;
  firstTimeSetup: boolean;
}

/** PURE: judge measured balances. Separate from the RPC so it can be tested on plain numbers. */
export function judgeLendBalances(
  params: { kind: LendActionKind; amountRaw: bigint; firstTimeSetup: boolean },
  before: { lamports: bigint; tokenRaw: bigint },
  after: { lamports: bigint; tokenRaw: bigint },
): LendValueResult {
  const assetDeltaRaw = after.tokenRaw - before.tokenRaw;
  if (params.kind === "deposit") {
    const taken = -assetDeltaRaw;
    if (taken > params.amountRaw || taken < params.amountRaw - LEND_DEPOSIT_ROUNDING_RAW) return { ok: false, reason: "asset_delta_mismatch", detail: assetDeltaRaw.toString() };
  } else {
    const band = (params.amountRaw * LEND_WITHDRAW_TOLERANCE_BPS) / 10_000n + 2n;
    if (assetDeltaRaw < params.amountRaw - band || assetDeltaRaw > params.amountRaw + band) {
      return { ok: false, reason: "asset_delta_mismatch", detail: assetDeltaRaw.toString() };
    }
  }
  const solCostLamports = before.lamports - after.lamports;
  const ceiling = params.firstTimeSetup ? LEND_MAX_SOL_COST_LAMPORTS.firstTimeSetup : LEND_MAX_SOL_COST_LAMPORTS.ordinary;
  // SOL may never arrive from a deposit or withdrawal of USDC either — a negative cost is as wrong as a large one.
  if (solCostLamports < 0n || solCostLamports > ceiling) return { ok: false, reason: "sol_cost_too_high", detail: solCostLamports.toString() };
  return { ok: true, assetDeltaRaw, solCostLamports };
}

function safeLabel(err: unknown): string {
  if (typeof err === "string") return err.slice(0, 48);
  try {
    const keys = Object.keys(err as Record<string, unknown>);
    return keys.length > 0 ? keys[0].slice(0, 48) : "unknown";
  } catch {
    return "unknown";
  }
}

export async function simulateAndVerifyLend(params: LendValueParams, rpc: LendSimulationRpc): Promise<LendValueResult> {
  let before: { lamports: bigint; tokenRaw: bigint } | null;
  try {
    before = await rpc.getBalances({ walletPublicKey: params.walletPublicKey, tokenAccount: params.tokenAccount });
  } catch {
    before = null;
  }
  if (before == null) return { ok: false, reason: "balances_unreadable", detail: null };
  // Said plainly, before simulating: the wallet does not hold what it is being asked to deposit.
  if (params.kind === "deposit" && before.tokenRaw < params.amountRaw) return { ok: false, reason: "insufficient_balance", detail: null };

  let sim: { err: unknown; lamports: bigint | null; tokenRaw: bigint | null };
  try {
    sim = await rpc.simulate({ transaction: params.transaction, walletPublicKey: params.walletPublicKey, tokenAccount: params.tokenAccount });
  } catch {
    return { ok: false, reason: "simulation_failed", detail: "simulate_threw" };
  }
  if (sim.err != null) {
    // A first deposit that fails for a wallet holding less SOL than the setup ceiling is, in practice,
    // a wallet that cannot pay the account rent. Tell the user that rather than "something went wrong".
    if (params.firstTimeSetup && before.lamports < LEND_MAX_SOL_COST_LAMPORTS.firstTimeSetup) return { ok: false, reason: "insufficient_sol", detail: null };
    return { ok: false, reason: "simulation_failed", detail: safeLabel(sim.err) };
  }
  if (sim.lamports == null || sim.tokenRaw == null) return { ok: false, reason: "simulation_failed", detail: "balances_missing" };
  return judgeLendBalances(params, before, { lamports: sim.lamports, tokenRaw: sim.tokenRaw });
}
