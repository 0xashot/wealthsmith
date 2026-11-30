/**
 * solNativeStakingExecutionApproval — the decision that makes native SOL staking through Jupiter's
 * validator THE staking suggestion, with an in-app transaction.
 *
 * DECIDED BY ASHOT (founder), 2026-11-30, in three parts:
 *   1. the staking card suggests native staking with Jupiter's validator (it scored highest in
 *      vetting: 8.19, against Jito's 7.16) — Jito is no longer the suggestion and stays in the
 *      review as another way to stake, with a link out;
 *   2. transactions are ON: the review ends in Stake, approved in the user's own wallet;
 *   3. stake and unstake ship together — nobody is offered a way in without the way out.
 *
 * This is a layer ABOVE the read-only approval (solNativeStakingBaselineReadOnlyApproval), whose own
 * constants still say what THAT layer does (it selects nothing and enables no transaction). The
 * execution itself is a separate server lane with its own kill switch (STAKE_EXECUTION_ENABLED): with
 * that off, the card still suggests native staking and the Stake button reports it cannot be prepared.
 *
 * ROLLBACK: set SOL_NATIVE_STAKING_EXECUTION_SUGGESTION_ENABLED to false and the staking suggestion is
 * exactly what it was before (the Jito read-only recommendation, link out, no minimum of 1 SOL).
 */
import { NATIVE_STAKE_MIN_DELEGATION_LAMPORTS, NATIVE_STAKE_VALIDATOR_NAME, NATIVE_STAKE_VOTE_ACCOUNT } from "./stakeExecution/nativeStakeVerification";

export const SOL_NATIVE_STAKING_EXECUTION_SUGGESTION_ENABLED = true;
export const SOL_NATIVE_STAKING_EXECUTION_REPLACES_JITO_AS_SUGGESTION = true;
export const SOL_NATIVE_STAKING_EXECUTION_ENABLES_TRANSACTIONS = true;
/** Signed by the USER's wallet, on their explicit Approve. WealthSmith never signs and never holds the SOL. */
export const SOL_NATIVE_STAKING_EXECUTION_REQUIRES_USER_WALLET_SIGNATURE = true;
export const SOL_NATIVE_STAKING_EXECUTION_SHIPS_UNSTAKE_WITH_STAKE = true;

export const NATIVE_STAKING_EXECUTION_PROTOCOL_ID = "jupiter_native_stake" as const;

/**
 * Solana's minimum for one delegation is 1 SOL. Below it there is NO staking card at all — neither
 * this one nor a fallback to another protocol.
 */
export const NATIVE_STAKING_MIN_SUGGESTION_SOL = Number(NATIVE_STAKE_MIN_DELEGATION_LAMPORTS) / 1_000_000_000;

/**
 * The validator's APY as RECORDED, with its source and date — the same standing as the recorded
 * JitoSOL figure it replaces on the card. It is an estimate of a variable rate and is always shown as
 * one. A wallet that already holds stake with this validator carries a live figure on that position,
 * which is preferred when present.
 */
export const NATIVE_STAKING_RECORDED_APY = {
  apyPct: 4.82,
  commissionPct: 5,
  sourceName: "Stakewiz — Jupiter validator (apy_estimate)",
  sourceUrl: `https://api.stakewiz.com/validator/${NATIVE_STAKE_VOTE_ACCOUNT}`,
  recordedAt: "2026-11-30",
} as const;

export const NATIVE_STAKING_EXECUTION_APPROVAL = {
  protocolId: NATIVE_STAKING_EXECUTION_PROTOCOL_ID,
  validatorName: NATIVE_STAKE_VALIDATOR_NAME,
  voteAccount: NATIVE_STAKE_VOTE_ACCOUNT,
  approvedBy: "Ashot Gyulzatyan",
  reviewerRole: "founder",
  approvedAt: "2026-11-30",
  basis: { vettingScore: 8.19, vettingRank: "highest", comparedWith: { protocolName: "Jito", vettingScore: 7.16 } },
  scope: {
    suggestedByStakingCard: true,
    replacesJitoAsSuggestion: true,
    transactionsEnabled: true,
    signedByUserWallet: true,
    custodyByWealthSmith: false,
    unstakeShipsWithStake: true,
  },
} as const;

let suggestionOverride: boolean | null = null;

export function isNativeStakingExecutionSuggestionEnabled(): boolean {
  return (suggestionOverride ?? SOL_NATIVE_STAKING_EXECUTION_SUGGESTION_ENABLED) === true;
}

/**
 * FIXTURES ONLY — never called by the app. Runs `run` with the suggestion forced on or off, then puts
 * it back. It exists so the suites written when the staking suggestion was the Jito read-only
 * recommendation keep checking that exact path, which is now what a rollback returns to.
 */
export function withNativeStakingSuggestion<T>(enabled: boolean, run: () => T): T {
  const previous = suggestionOverride;
  suggestionOverride = enabled;
  let out: T;
  try {
    out = run();
  } catch (error) {
    suggestionOverride = previous;
    throw error;
  }
  if (out instanceof Promise) return out.finally(() => { suggestionOverride = previous; }) as T;
  suggestionOverride = previous;
  return out;
}

/**
 * The APY to show for the validator: a live figure from a position the wallet already holds with it
 * (when it is a sane positive rate), otherwise the recorded one.
 */
export function nativeStakingApyPct(livePositionApyPct?: number | null): number {
  return typeof livePositionApyPct === "number" && Number.isFinite(livePositionApyPct) && livePositionApyPct > 0 && livePositionApyPct < 20
    ? livePositionApyPct
    : NATIVE_STAKING_RECORDED_APY.apyPct;
}
