/**
 * jupiterLendPlanVerification — SERVER-ONLY. What a Jupiter Lend deposit / withdraw transaction DOES when it
 * runs, established by simulation before the plan is offered: the wallet's USDC and jlUSDC move as stated and
 * the SOL that leaves is inside its ceiling (judgeJupiterLendEffect). A plan that cannot be simulated is not offered.
 */
import type { VersionedTransaction } from "@solana/web3.js";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { judgeJupiterLendEffect } from "../../suggestions/lendExecution/jupiterLendContracts";

export const JUPITER_LEND_PLAN_VERIFICATION_VERSION = "jupiter_lend_plan_verification_1.0.0" as const;

export interface JupiterLendBalances {
  lamports: bigint;
  /** A missing token account reads as 0. */
  usdcRaw: bigint;
  shareRaw: bigint;
  /** Whether the two token accounts exist — the transaction opens the one it pays into when it does not. */
  usdcAccountExists: boolean;
  shareAccountExists: boolean;
}

export interface JupiterLendSimulationRpc {
  /** The wallet's SOL, USDC and jlUSDC right now. null = unreadable. */
  getBalances(params: { walletPublicKey: string; usdcAccount: string; shareAccount: string }): Promise<JupiterLendBalances | null>;
  /** Simulate and report the same three balances afterwards. */
  simulate(params: { transaction: VersionedTransaction; walletPublicKey: string; usdcAccount: string; shareAccount: string }):
    Promise<{ err: unknown; lamports: bigint | null; usdcRaw: bigint | null; shareRaw: bigint | null }>;
}

export type JupiterLendValueFailure =
  | "simulation_failed" | "insufficient_sol"
  | "asset_delta_mismatch" | "share_delta_mismatch" | "sol_cost_too_high";

export type JupiterLendValueResult =
  | { ok: true; usdcDeltaRaw: bigint; shareDeltaRaw: bigint; solCostLamports: bigint }
  | { ok: false; reason: JupiterLendValueFailure; detail: string | null };

function safeLabel(err: unknown): string {
  if (typeof err === "string") return err.slice(0, 48);
  try {
    const keys = Object.keys(err as Record<string, unknown>);
    return keys.length > 0 ? keys[0].slice(0, 48) : "unknown";
  } catch {
    return "unknown";
  }
}

/** Below this, a wallet cannot pay the network fee, let alone a token account's rent. */
export const JUPITER_LEND_MIN_SOL_LAMPORTS = 100_000n;

export async function simulateAndVerifyJupiterLend(
  params: { kind: LendActionKind; transaction: VersionedTransaction; walletPublicKey: string; usdcAccount: string; shareAccount: string; amountRaw: bigint; all?: boolean; before: JupiterLendBalances },
  rpc: JupiterLendSimulationRpc,
): Promise<JupiterLendValueResult> {
  let sim: { err: unknown; lamports: bigint | null; usdcRaw: bigint | null; shareRaw: bigint | null };
  try {
    sim = await rpc.simulate({ transaction: params.transaction, walletPublicKey: params.walletPublicKey, usdcAccount: params.usdcAccount, shareAccount: params.shareAccount });
  } catch {
    return { ok: false, reason: "simulation_failed", detail: "simulate_threw" };
  }
  if (sim.err != null) {
    // A wallet with next to no SOL fails for that reason; say so, with what it holds.
    if (params.before.lamports < JUPITER_LEND_MIN_SOL_LAMPORTS) return { ok: false, reason: "insufficient_sol", detail: params.before.lamports.toString() };
    return { ok: false, reason: "simulation_failed", detail: safeLabel(sim.err) };
  }
  if (sim.lamports == null || sim.usdcRaw == null || sim.shareRaw == null) return { ok: false, reason: "simulation_failed", detail: "balances_missing" };
  const usdcDeltaRaw = sim.usdcRaw - params.before.usdcRaw;
  const shareDeltaRaw = sim.shareRaw - params.before.shareRaw;
  const solCostLamports = params.before.lamports - sim.lamports;
  const failure = judgeJupiterLendEffect({ kind: params.kind, amountRaw: params.amountRaw, all: params.all, shareBalanceBeforeRaw: params.before.shareRaw }, usdcDeltaRaw, shareDeltaRaw, solCostLamports);
  if (failure != null) {
    const detail = failure === "sol_cost_too_high" ? solCostLamports : failure === "share_delta_mismatch" ? shareDeltaRaw : usdcDeltaRaw;
    return { ok: false, reason: failure, detail: detail.toString() };
  }
  return { ok: true, usdcDeltaRaw, shareDeltaRaw, solCostLamports };
}
