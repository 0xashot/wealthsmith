/**
 * jupStakeAmounts — when each staked-JUP action is allowed, PURE (2026-12-17). The server decides with this, on what it
 * just read from the chain and by the CHAIN's clock.
 *
 * Some refusals are ours, not the program's:
 *   - add to a stake account that holds nothing staked. The program accepts it when the account is max-locked (691 such
 *     accounts on chain, 2026-12-17), and it would be a FIRST STAKE — which this app never offers.
 *   - add while unstaking. The program accepts it (until a day before the end) and the new JUP would leave with the rest.
 *   - cancel at or near the end of the wait. The program has no time check, so a cancel signed seconds before the end can
 *     land after it: the JUP had become free and would have to wait all over again.
 */
import { JUP_STAKE_ALMOST_READY_SECONDS, type JupStakeEscrow } from "../../wallet/jupStake";
import type { JupStakeAction, JupStakeRefusal } from "./jupStakeContracts";

/** 1 JUP: our own floor for an add, like 1 USDC in lending. The program only asks for more than 0. */
export const JUP_STAKE_MIN_ADD_RAW = 1_000_000n;

/** PURE. Why this action can't be done on this stake now, or null when it can. `stake` null: there is none. */
export function jupStakeStateRefusal(action: JupStakeAction, stake: JupStakeEscrow | null, chainNow: number): JupStakeRefusal | null {
  if (stake == null) return "no_position";
  if (stake.amountRaw === "0") {
    // Only separate unstakes are left: nothing is staked, and nothing is in a full unstake.
    return action === "unstake" ? "nothing_to_unstake" : action === "withdraw" ? "partial_unstake_open" : action === "add" ? "no_position" : "not_unstaking";
  }
  if (action === "add" || action === "unstake") {
    if (stake.maxLock) return null;
    return stake.endsAt > chainNow ? "already_unstaking" : "wait_over";
  }
  if (stake.maxLock) return "not_unstaking";
  const left = stake.endsAt - chainNow;
  if (action === "cancel_unstake") return left <= 0 ? "wait_over" : left < JUP_STAKE_ALMOST_READY_SECONDS ? "almost_ready" : null;
  return left > 0 ? "cooling_down" : stake.partialRaw !== "0" ? "partial_unstake_open" : null;
}
