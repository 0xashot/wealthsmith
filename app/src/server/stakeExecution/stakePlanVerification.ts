/**
 * stakePlanVerification — SERVER-ONLY. Proves, by simulation, that a built stake / unstake / withdraw
 * transaction does what its terms say before it is offered to anyone.
 *
 * The rule set (nativeStakeVerification) establishes what the transaction ASKS for. This establishes
 * what it DOES against the chain as it is now:
 *   • it runs without error;
 *   • the wallet's SOL changes by EXACTLY the stated figure — the amount, its rent and the fee for a
 *     stake; the fee alone for an unstake; the stated amount less the fee for a withdraw. Staking has
 *     no price and no slippage, so there is no tolerance: a lamport out is a refusal;
 *   • STAKE: the new account ends up owned by the Stake program, holding the amount and its rent,
 *     delegated to the approved validator for exactly the amount, with BOTH authorities the wallet
 *     and no lockup — read back from the account's own bytes after the simulated run;
 *   • UNSTAKE: every chosen account ends up deactivated in this epoch;
 *   • WITHDRAW: every chosen account ends up empty.
 *
 * A wallet that cannot afford a stake is told so plainly, with what it holds, before anything is simulated.
 */
import type { VersionedTransaction } from "@solana/web3.js";
import {
  NATIVE_STAKE_VOTE_ACCOUNT,
  STAKE_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  decodeStakeAccount,
  type StakeActionKind,
} from "../../suggestions/stakeExecution/nativeStakeVerification";
import type { StakeChainAccount } from "./nativeStakeBuilder";

export const STAKE_PLAN_VERIFICATION_VERSION = "stake_plan_verification_1.0.0" as const;

export interface StakeSimulationRpc {
  getAccounts(addresses: string[]): Promise<Array<StakeChainAccount | null>>;
  /** Simulate, and report the named accounts as they would be afterwards (null = the account would not exist). */
  simulate(params: { transaction: VersionedTransaction; addresses: string[] }): Promise<{ err: unknown; accounts: Array<StakeChainAccount | null> | null }>;
}

export type StakeValueFailure =
  | "balances_unreadable"
  | "insufficient_sol"
  | "simulation_failed"
  | "wallet_delta_mismatch"
  | "stake_account_mismatch";

export type StakeValueResult =
  | { ok: true; walletDeltaLamports: bigint }
  | { ok: false; reason: StakeValueFailure; detail: string | null };

export interface StakeValueParams {
  kind: StakeActionKind;
  transaction: VersionedTransaction;
  walletPublicKey: string;
  /** stake: staked lamports; unstake: Σ balances; withdraw: Σ returned. */
  amountLamports: bigint;
  /** stake: the rent locked. Otherwise 0. */
  rentLamports: bigint;
  networkFeeLamports: bigint;
  stakeAccounts: Array<{ address: string; lamports: bigint }>;
  epoch: number;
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

/** PURE: the wallet's expected SOL change for these terms. */
export function expectedStakeWalletDelta(p: Pick<StakeValueParams, "kind" | "amountLamports" | "rentLamports" | "networkFeeLamports">): bigint {
  if (p.kind === "stake") return -(p.amountLamports + p.rentLamports + p.networkFeeLamports);
  if (p.kind === "unstake") return -p.networkFeeLamports;
  return p.amountLamports - p.networkFeeLamports;
}

/** PURE: judge the accounts as they are after the simulated run. Separate from the RPC so it can be tested on plain values. */
export function judgeStakeAccountsAfter(
  p: Pick<StakeValueParams, "kind" | "walletPublicKey" | "amountLamports" | "rentLamports" | "stakeAccounts" | "epoch">,
  after: Array<StakeChainAccount | null>,
): string | null {
  if (after.length !== p.stakeAccounts.length) return "account_count";
  for (let i = 0; i < after.length; i++) {
    const account = after[i];
    if (p.kind === "withdraw") {
      // Taken whole: the account is gone, or left empty and owned by nobody in particular.
      if (account != null && account.lamports !== 0n) return "not_emptied";
      continue;
    }
    if (account == null || account.owner !== STAKE_PROGRAM_ID) return "not_a_stake_account";
    const facts = decodeStakeAccount(account.data);
    if (facts == null || facts.state !== "delegated" || facts.delegation == null) return "not_delegated";
    if (facts.staker !== p.walletPublicKey || facts.withdrawer !== p.walletPublicKey) return "authority";
    if (p.kind === "stake") {
      if (account.lamports !== p.amountLamports + p.rentLamports) return "balance";
      if (facts.delegation.voter !== NATIVE_STAKE_VOTE_ACCOUNT) return "validator";
      if (facts.delegation.stakeLamports !== p.amountLamports) return "delegated_amount";
      if (facts.lockup.epoch !== 0n || facts.lockup.unixTimestamp !== 0n || facts.lockup.custodian !== SYSTEM_PROGRAM_ID) return "lockup";
      // NOT checked: the account's own `rentExemptReserve` field. Measured on mainnet 2026-11-30, the
      // Stake program records a fixed legacy figure there (2,282,880 lamports) while the rent actually
      // required — and actually left undelegated — is the current one (1,666,240). The two facts that
      // matter are above: the balance is the amount plus the rent we funded, and exactly the amount is delegated.
    } else {
      // Deactivated now: its cooldown ends with this epoch.
      if (facts.delegation.deactivationEpoch !== BigInt(p.epoch)) return "not_deactivated";
      if (account.lamports !== p.stakeAccounts[i].lamports) return "balance";
    }
  }
  return null;
}

export async function simulateAndVerifyStake(params: StakeValueParams, rpc: StakeSimulationRpc): Promise<StakeValueResult> {
  const addresses = [params.walletPublicKey, ...params.stakeAccounts.map((a) => a.address)];
  let before: StakeChainAccount | null;
  try {
    before = (await rpc.getAccounts([params.walletPublicKey]))[0] ?? null;
  } catch {
    return { ok: false, reason: "balances_unreadable", detail: null };
  }
  const beforeLamports = before?.lamports ?? 0n;
  const expected = expectedStakeWalletDelta(params);
  // Said plainly, before simulating: the wallet does not hold what this needs. `detail` is what it does hold.
  if (beforeLamports + expected < 0n) return { ok: false, reason: "insufficient_sol", detail: beforeLamports.toString() };

  let sim: { err: unknown; accounts: Array<StakeChainAccount | null> | null };
  try {
    sim = await rpc.simulate({ transaction: params.transaction, addresses });
  } catch {
    return { ok: false, reason: "simulation_failed", detail: "simulate_threw" };
  }
  if (sim.err != null) return { ok: false, reason: "simulation_failed", detail: safeLabel(sim.err) };
  if (sim.accounts == null || sim.accounts.length !== addresses.length) return { ok: false, reason: "simulation_failed", detail: "accounts_missing" };
  const walletAfter = sim.accounts[0];
  if (walletAfter == null) return { ok: false, reason: "simulation_failed", detail: "wallet_missing" };
  const delta = walletAfter.lamports - beforeLamports;
  if (delta !== expected) return { ok: false, reason: "wallet_delta_mismatch", detail: delta.toString() };
  const problem = judgeStakeAccountsAfter(params, sim.accounts.slice(1));
  if (problem != null) return { ok: false, reason: "stake_account_mismatch", detail: problem };
  return { ok: true, walletDeltaLamports: delta };
}
