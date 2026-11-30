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
import { LEND_MAX_SOL_COST_LAMPORTS, judgeLendEffect } from "../../suggestions/lendExecution/lendExecutionContracts";

export { LEND_MAX_SOL_COST_LAMPORTS, LEND_DEPOSIT_ROUNDING_RAW, LEND_WITHDRAW_TOLERANCE_BPS } from "../../suggestions/lendExecution/lendExecutionContracts";

export const LEND_PLAN_VERIFICATION_VERSION = "lend_plan_verification_1.0.0" as const;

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
  /** The USDC amount asked for. Ignored when `all` is set. */
  amountRaw: bigint;
  firstTimeSetup: boolean;
  /** A withdrawal of the whole position: there is no amount to compare with — USDC must arrive. */
  all?: boolean;
}

/** PURE: judge measured balances. Separate from the RPC so it can be tested on plain numbers. */
export function judgeLendBalances(
  params: { kind: LendActionKind; amountRaw: bigint; firstTimeSetup: boolean; all?: boolean },
  before: { lamports: bigint; tokenRaw: bigint },
  after: { lamports: bigint; tokenRaw: bigint },
): LendValueResult {
  const assetDeltaRaw = after.tokenRaw - before.tokenRaw;
  const solCostLamports = before.lamports - after.lamports;
  const failure = judgeLendEffect(params, assetDeltaRaw, solCostLamports);
  if (failure != null) return { ok: false, reason: failure, detail: (failure === "sol_cost_too_high" ? solCostLamports : assetDeltaRaw).toString() };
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
  // `detail` is the USDC the wallet does hold, so the screen can state both figures.
  if (params.kind === "deposit" && before.tokenRaw < params.amountRaw) return { ok: false, reason: "insufficient_balance", detail: before.tokenRaw.toString() };

  let sim: { err: unknown; lamports: bigint | null; tokenRaw: bigint | null };
  try {
    sim = await rpc.simulate({ transaction: params.transaction, walletPublicKey: params.walletPublicKey, tokenAccount: params.tokenAccount });
  } catch {
    return { ok: false, reason: "simulation_failed", detail: "simulate_threw" };
  }
  if (sim.err != null) {
    // A first deposit that fails for a wallet holding less SOL than the setup ceiling is, in practice,
    // a wallet that cannot pay the account rent. Tell the user that rather than "something went wrong".
    // `detail` is the SOL the wallet does hold (lamports), so the screen can state it.
    if (params.firstTimeSetup && before.lamports < LEND_MAX_SOL_COST_LAMPORTS.firstTimeSetup) return { ok: false, reason: "insufficient_sol", detail: before.lamports.toString() };
    return { ok: false, reason: "simulation_failed", detail: safeLabel(sim.err) };
  }
  if (sim.lamports == null || sim.tokenRaw == null) return { ok: false, reason: "simulation_failed", detail: "balances_missing" };
  return judgeLendBalances(params, before, { lamports: sim.lamports, tokenRaw: sim.tokenRaw });
}
