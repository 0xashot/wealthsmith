/**
 * kaminoVaultPlanVerification — SERVER-ONLY. What a Kamino Vault deposit / withdraw transaction DOES when it runs,
 * established by simulation before the plan is offered: the wallet's USDC and its vault shares (in the wallet AND
 * in the vault's farm, added together) move as stated, and the SOL that leaves is inside its ceiling
 * (judgeKaminoVaultEffect). A plan that cannot be simulated is not offered.
 */
import type { VersionedTransaction } from "@solana/web3.js";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { judgeKaminoVaultEffect } from "../../suggestions/lendExecution/kaminoVaultContracts";
import type { KaminoVaultWalletAccounts } from "../../suggestions/lendExecution/kaminoVaultVerification";

export const KAMINO_VAULT_PLAN_VERIFICATION_VERSION = "kamino_vault_plan_verification_1.0.0" as const;

export interface KaminoVaultBalances {
  lamports: bigint;
  /** A missing token account reads as 0. */
  usdcRaw: bigint;
  /** Shares in the wallet's share account. */
  walletSharesRaw: bigint;
  /** Whole shares staked in the vault's farm for this wallet. A wallet with no farm account has 0. */
  stakedSharesRaw: bigint;
}

export const totalVaultShares = (b: { walletSharesRaw: bigint; stakedSharesRaw: bigint }): bigint => b.walletSharesRaw + b.stakedSharesRaw;

/** The wallet's three accounts for one vault, and that vault's farm (null = none). */
export type KaminoVaultAccountsParams = { walletPublicKey: string; farmState: string | null } & KaminoVaultWalletAccounts;

export interface KaminoVaultSimulationRpc {
  /** A vault's account, as the chain holds it — parsed by parseKaminoVaultState. null = it does not exist. */
  getVaultAccount(vaultAddress: string): Promise<{ owner: string; data: Uint8Array } | null>;
  /** The wallet's SOL, USDC and vault shares right now. null = unreadable. */
  getBalances(params: KaminoVaultAccountsParams): Promise<KaminoVaultBalances | null>;
  /** Simulate and report the same balances afterwards. A null figure = it could not be read from the simulation. */
  simulate(params: { transaction: VersionedTransaction } & KaminoVaultAccountsParams):
    Promise<{ err: unknown; lamports: bigint | null; usdcRaw: bigint | null; walletSharesRaw: bigint | null; stakedSharesRaw: bigint | null }>;
}

export type KaminoVaultValueFailure =
  | "simulation_failed" | "insufficient_sol"
  | "asset_delta_mismatch" | "share_delta_mismatch" | "sol_cost_too_high";

export type KaminoVaultValueResult =
  | { ok: true; usdcDeltaRaw: bigint; shareDeltaRaw: bigint; solCostLamports: bigint }
  | { ok: false; reason: KaminoVaultValueFailure; detail: string | null };

function safeLabel(err: unknown): string {
  if (typeof err === "string") return err.slice(0, 48);
  try {
    const keys = Object.keys(err as Record<string, unknown>);
    return keys.length > 0 ? keys[0].slice(0, 48) : "unknown";
  } catch {
    return "unknown";
  }
}

/** Below this, a wallet cannot pay the network fee, let alone an account's rent. */
export const KAMINO_VAULT_MIN_SOL_LAMPORTS = 100_000n;

export type KaminoVaultSimulationOutcome =
  | { ok: true; usdcDeltaRaw: bigint; shareDeltaRaw: bigint; solCostLamports: bigint }
  | { ok: false; reason: "simulation_failed" | "insufficient_sol"; detail: string | null };

/** Simulate and report the three changes — no judgement. Used on its own to MEASURE what a share amount pays. */
export async function simulateKaminoVault(
  params: { transaction: VersionedTransaction; walletPublicKey: string; own: KaminoVaultWalletAccounts; farmState: string | null; before: KaminoVaultBalances },
  rpc: KaminoVaultSimulationRpc,
): Promise<KaminoVaultSimulationOutcome> {
  let sim: Awaited<ReturnType<KaminoVaultSimulationRpc["simulate"]>>;
  try {
    sim = await rpc.simulate({ transaction: params.transaction, walletPublicKey: params.walletPublicKey, farmState: params.farmState, ...params.own });
  } catch {
    return { ok: false, reason: "simulation_failed", detail: "simulate_threw" };
  }
  if (sim.err != null) {
    // A wallet with next to no SOL fails for that reason; say so, with what it holds.
    if (params.before.lamports < KAMINO_VAULT_MIN_SOL_LAMPORTS) return { ok: false, reason: "insufficient_sol", detail: params.before.lamports.toString() };
    return { ok: false, reason: "simulation_failed", detail: safeLabel(sim.err) };
  }
  if (sim.lamports == null || sim.usdcRaw == null || sim.walletSharesRaw == null || sim.stakedSharesRaw == null) return { ok: false, reason: "simulation_failed", detail: "balances_missing" };
  return {
    ok: true,
    usdcDeltaRaw: sim.usdcRaw - params.before.usdcRaw,
    shareDeltaRaw: sim.walletSharesRaw + sim.stakedSharesRaw - totalVaultShares(params.before),
    solCostLamports: params.before.lamports - sim.lamports,
  };
}

export async function simulateAndVerifyKaminoVault(
  params: {
    kind: LendActionKind; transaction: VersionedTransaction; walletPublicKey: string; own: KaminoVaultWalletAccounts; farmState: string | null;
    amountRaw: bigint; all?: boolean; opensFarmAccount: boolean; before: KaminoVaultBalances;
  },
  rpc: KaminoVaultSimulationRpc,
): Promise<KaminoVaultValueResult> {
  const sim = await simulateKaminoVault(params, rpc);
  if (!sim.ok) return sim;
  const failure = judgeKaminoVaultEffect(
    { kind: params.kind, amountRaw: params.amountRaw, all: params.all, opensFarmAccount: params.opensFarmAccount, shareBalanceBeforeRaw: totalVaultShares(params.before) },
    sim.usdcDeltaRaw, sim.shareDeltaRaw, sim.solCostLamports,
  );
  if (failure != null) {
    const detail = failure === "sol_cost_too_high" ? sim.solCostLamports : failure === "share_delta_mismatch" ? sim.shareDeltaRaw : sim.usdcDeltaRaw;
    return { ok: false, reason: failure, detail: detail.toString() };
  }
  return sim;
}
