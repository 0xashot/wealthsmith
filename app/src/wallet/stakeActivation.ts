/**
 * stakeActivation — how much of a stake account is effective, warming up or cooling down NOW, derived
 * from the account's own delegation and the cluster's StakeHistory.
 *
 * WHY THIS EXISTS. The wallet reader used the RPC method `getStakeActivation` for this. That method was
 * removed from Solana's RPC; by 2026-11-30 every call failed, so every stake account read as
 * "unresolved": no active amount, no lifecycle, and no in-app Unstake or Withdraw could ever be offered.
 * The replacement Solana prescribes is to compute the same answer client-side from the same inputs the
 * validator uses. This is that computation — a transliteration of the stake program's
 * `Delegation::stake_activating_and_deactivating` (and `stake_and_activating`), f64 for f64, so it
 * agrees with the chain in the multi-epoch warm-up and cool-down cases a plain
 * "activationEpoch < currentEpoch" comparison gets wrong.
 *
 * INPUTS, all read from the chain by the caller: the delegation (stake, activation epoch, deactivation
 * epoch), the account's lamports and rent-exempt reserve, the current epoch, and the StakeHistory
 * sysvar's entries (cluster-wide effective / activating / deactivating stake per epoch).
 *
 * THE RATE. Warm-up and cool-down are limited to a fraction of the cluster's effective stake per epoch:
 * 25% originally, 9% since the "reduce stake warmup cooldown" feature. Mainnet has run at 9% for
 * hundreds of epochs. For an epoch at or after NEW_RATE_FIRST_EPOCH this uses 9%. For an EARLIER epoch
 * this module does not claim which rate applied: it computes the answer under BOTH and uses it only
 * when they agree — which they do whenever the cluster was not saturated, i.e. for practically every
 * stake. If they differ the result is `null` (unresolved) rather than a figure resting on a guess.
 *
 * FAIL CLOSED. Any missing or non-finite input returns null. Pure: no RPC, no clock.
 */
import type { StakeActivationFacts } from "./nativeStakePositionAssessment";

/** One StakeHistory entry: the cluster's stake at the end of that epoch. */
export interface ClusterStake { effective: number; activating: number; deactivating: number }
export type StakeHistoryByEpoch = ReadonlyMap<number, ClusterStake>;

/** u64::MAX as the parsed RPC renders it: "never deactivated" / the bootstrap activation epoch. */
const EPOCH_MAX = "18446744073709551615";
export const WARMUP_COOLDOWN_RATE = 0.09;
/**
 * Every epoch from here on is known to use the 9% rate (the feature has been active on mainnet since
 * well before this). Deliberately conservative: earlier epochs are not claimed either way.
 */
export const NEW_RATE_FIRST_EPOCH = 700;

interface Delegation { stake: number; activationEpoch: number; deactivationEpoch: number; bootstrap: boolean }

/** The rate before the reduction. Which of the two applied to an epoch before NEW_RATE_FIRST_EPOCH is not assumed. */
export const ORIGINAL_WARMUP_COOLDOWN_RATE = 0.25;
/** The rate for an epoch, given which rate to suppose for epochs before NEW_RATE_FIRST_EPOCH. */
type RateFor = (epoch: number) => number;
const rateSupposing = (earlierRate: number): RateFor => (epoch) => (epoch < NEW_RATE_FIRST_EPOCH ? earlierRate : WARMUP_COOLDOWN_RATE);

/** Rust's `(x as u64).max(1)` on a non-negative f64. */
const truncAtLeastOne = (x: number): number => Math.max(1, Math.trunc(x));

/** `Delegation::stake_and_activating`: (effective, activating) at `target`. */
function stakeAndActivating(d: Delegation, target: number, history: StakeHistoryByEpoch, rateFor: RateFor): [number, number] {
  const delegated = d.stake;
  if (d.bootstrap) return [delegated, 0];
  if (d.activationEpoch === d.deactivationEpoch) return [0, 0]; // activated and deactivated in the same epoch: never effective
  if (target === d.activationEpoch) return [0, delegated]; // all of it is warming up
  if (target < d.activationEpoch) return [0, 0];
  let prevClusterStake = history.get(d.activationEpoch);
  // No history for the activation epoch: it dropped out of the 512-epoch window, so it is fully effective.
  if (!prevClusterStake) return [delegated, 0];
  let prevEpoch = d.activationEpoch;
  let currentEffective = 0;
  for (;;) {
    const currentEpoch = prevEpoch + 1;
    // No activating stake in the cluster at the previous epoch: we were fully activated at that moment.
    if (prevClusterStake.activating === 0) break;
    const remainingActivating = delegated - currentEffective;
    const weight = remainingActivating / prevClusterStake.activating;
    const newlyEffectiveCluster = prevClusterStake.effective * rateFor(currentEpoch);
    currentEffective += truncAtLeastOne(weight * newlyEffectiveCluster);
    if (currentEffective >= delegated) { currentEffective = delegated; break; }
    if (currentEpoch >= target || currentEpoch >= d.deactivationEpoch) break;
    const next = history.get(currentEpoch);
    if (!next) break;
    prevEpoch = currentEpoch;
    prevClusterStake = next;
  }
  return [currentEffective, delegated - currentEffective];
}

/** `Delegation::stake_activating_and_deactivating`: { effective, activating, deactivating } at `target`. */
function stakeActivatingAndDeactivating(d: Delegation, target: number, history: StakeHistoryByEpoch, rateFor: RateFor): { effective: number; activating: number; deactivating: number } {
  const [effective, activating] = stakeAndActivating(d, target, history, rateFor);
  if (target < d.deactivationEpoch) return { effective, activating, deactivating: 0 };
  // Only what is effective can be deactivating.
  if (target === d.deactivationEpoch) return { effective, activating: 0, deactivating: effective };
  let prevClusterStake = history.get(d.deactivationEpoch);
  // No history for the deactivation epoch: long ago — fully deactivated.
  if (!prevClusterStake) return { effective: 0, activating: 0, deactivating: 0 };
  let prevEpoch = d.deactivationEpoch;
  let currentEffective = effective;
  for (;;) {
    const currentEpoch = prevEpoch + 1;
    // No deactivating stake in the cluster at the previous epoch: we were fully undelegated at that moment.
    if (prevClusterStake.deactivating === 0) break;
    const weight = currentEffective / prevClusterStake.deactivating;
    const newlyNotEffectiveCluster = prevClusterStake.effective * rateFor(currentEpoch);
    currentEffective = Math.max(0, currentEffective - truncAtLeastOne(weight * newlyNotEffectiveCluster));
    if (currentEffective === 0) break;
    if (currentEpoch >= target) break;
    const next = history.get(currentEpoch);
    if (!next) break;
    prevEpoch = currentEpoch;
    prevClusterStake = next;
  }
  // What is still effective is exactly what is still cooling down.
  return { effective: currentEffective, activating: 0, deactivating: currentEffective };
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^[0-9]+$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * The same answer `getStakeActivation` gave: a state, the EFFECTIVE (active) lamports, and the inactive
 * lamports (everything above the rent reserve that is not effective). null when it cannot be established.
 */
export function deriveStakeActivation(args: {
  delegation: { stake?: unknown; activationEpoch?: unknown; deactivationEpoch?: unknown } | null | undefined;
  accountLamports: unknown;
  rentExemptReserveLamports: unknown;
  currentEpoch: number | null;
  stakeHistory: StakeHistoryByEpoch | null;
}): StakeActivationFacts | null {
  const { delegation, currentEpoch, stakeHistory } = args;
  if (!delegation || currentEpoch == null || !Number.isFinite(currentEpoch) || !stakeHistory) return null;
  const stake = num(delegation.stake);
  const lamports = num(args.accountLamports);
  const rent = num(args.rentExemptReserveLamports);
  const activationRaw = String(delegation.activationEpoch ?? "");
  const deactivationRaw = String(delegation.deactivationEpoch ?? "");
  if (stake == null || lamports == null || rent == null || !/^[0-9]+$/.test(activationRaw) || !/^[0-9]+$/.test(deactivationRaw)) return null;
  const d: Delegation = {
    stake,
    bootstrap: activationRaw === EPOCH_MAX,
    activationEpoch: activationRaw === EPOCH_MAX ? Number.POSITIVE_INFINITY : Number(activationRaw),
    deactivationEpoch: deactivationRaw === EPOCH_MAX ? Number.POSITIVE_INFINITY : Number(deactivationRaw),
  };
  // Under both possible rates for the earlier epochs; used only when the answer does not depend on which.
  const status = stakeActivatingAndDeactivating(d, currentEpoch, stakeHistory, rateSupposing(WARMUP_COOLDOWN_RATE));
  const alternative = stakeActivatingAndDeactivating(d, currentEpoch, stakeHistory, rateSupposing(ORIGINAL_WARMUP_COOLDOWN_RATE));
  if (status.effective !== alternative.effective || status.activating !== alternative.activating || status.deactivating !== alternative.deactivating) return null;
  if (![status.effective, status.activating, status.deactivating].every((n) => Number.isFinite(n) && n >= 0)) return null;
  const state: StakeActivationFacts["state"] =
    status.deactivating > 0 ? "deactivating" : status.activating > 0 ? "activating" : status.effective > 0 ? "active" : "inactive";
  return { state, activeLamports: status.effective, inactiveLamports: Math.max(0, lamports - status.effective - rent) };
}

/** The StakeHistory sysvar as the parsed RPC returns it → entries by epoch. null when it is not that shape. */
export function parseStakeHistory(parsedInfo: unknown): StakeHistoryByEpoch | null {
  if (!Array.isArray(parsedInfo) || parsedInfo.length === 0) return null;
  const out = new Map<number, ClusterStake>();
  for (const row of parsedInfo) {
    const epoch = num((row as { epoch?: unknown })?.epoch);
    const h = (row as { stakeHistory?: { effective?: unknown; activating?: unknown; deactivating?: unknown } })?.stakeHistory;
    const effective = num(h?.effective), activating = num(h?.activating), deactivating = num(h?.deactivating);
    if (epoch == null || effective == null || activating == null || deactivating == null) return null;
    out.set(epoch, { effective, activating, deactivating });
  }
  return out;
}

export const STAKE_HISTORY_SYSVAR_ADDRESS = "SysvarStakeHistory1111111111111111111111111" as const;
