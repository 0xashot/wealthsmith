/**
 * stakeReviewModels — what the native-staking reviews say, built from the wallet read. PURE.
 *
 * NOTHING IS TYPED, except in the Portfolio row's own Stake More (2026-12-05), which carries an `amountEntry`: the user
 * types the amount (stakeAmountEntry). A suggested stake's amount is the suggestion's; an unstake lists the wallet's
 * stake accounts to tick, each unstaked whole; a withdrawal takes back every cooled-down account.
 */
import { NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION, NATIVE_STAKE_VALIDATOR_NAME, NATIVE_STAKE_VOTE_ACCOUNT, type StakeActionKind } from "./nativeStakeVerification";
import type { WalletPosition } from "../../wallet/walletPosition";
import { STAKE_ROW_STAKE_TITLE, STAKE_UNSTAKE_REVIEW_TITLE, STAKE_WITHDRAW_INTRO, STAKE_WITHDRAW_REVIEW_TITLE, stakeRowStakeDescription, stakeUnstakeIntro } from "../../state/approvedCopy";
import type { StakeAmountEntry } from "./stakeAmountEntry";
import { epochLengthText } from "../marketData/marketDataContracts";

export interface StakeReviewAccountData { address: string; lamports: string }

/** Structurally the modal's StakeReviewModel; kept here so the engine side does not import a component. */
export interface StakeReviewModelData {
  id: string;
  kind: StakeActionKind;
  title: string;
  description: string;
  amountLamports?: string;
  accounts?: readonly StakeReviewAccountData[];
  apyText: string | null;
  solPriceUsd?: number | null;
  keyFacts: readonly string[];
  /** The Portfolio row's Stake More: the user types the amount. */
  amountEntry?: StakeAmountEntry;
  /** With `amountEntry`: when the current epoch ends ("~14 hours") — Starts earning / Ready to withdraw. null = unknown. */
  epochEndsText?: string | null;
}

/** "~4.82%" — a sourced validator APY, prefixed "~". The row's label says it is estimated. */
export function stakeApyText(apyPct: number | null | undefined): string | null {
  return typeof apyPct === "number" && Number.isFinite(apyPct) && apyPct > 0 ? `~${apyPct.toFixed(2)}%` : null;
}

export const STAKE_REVIEW_COPY = {
  title: `Stake SOL on ${NATIVE_STAKE_VALIDATOR_NAME}`,
  description: `Stake SOL natively with ${NATIVE_STAKE_VALIDATOR_NAME}. Your SOL stays in a stake account that only your wallet controls.`,
  stakeFacts: ["Starts earning when the current epoch ends", "Unstaking takes until the current epoch ends"],
  unstakeFacts: ["No unstaking fee", "Once ready, select Withdraw in your Portfolio to move the SOL to your wallet."],
  withdrawFacts: ["No withdrawal fee"],
} as const;

// The amount rule lives with the lane's contracts (the engine and the server both need it; neither needs screen copy).
export { stakeAmountLamportsFromSol } from "./stakeExecutionContracts";

export function buildStakeReview(opts: { id: string; amountLamports: string; apyPct?: number | null; solPriceUsd?: number | null }): StakeReviewModelData {
  return {
    id: opts.id, kind: "stake", title: STAKE_REVIEW_COPY.title, description: STAKE_REVIEW_COPY.description,
    amountLamports: opts.amountLamports, apyText: stakeApyText(opts.apyPct), solPriceUsd: opts.solPriceUsd ?? null, keyFacts: STAKE_REVIEW_COPY.stakeFacts,
  };
}

const usable = (accounts: readonly StakeReviewAccountData[]): StakeReviewAccountData[] =>
  accounts.filter((a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.address) && /^[1-9][0-9]*$/.test(a.lamports));

/** The Unstake review: the wallet's stake accounts that can be unstaked, largest first. null when there is none. */
export function buildUnstakeReview(opts: { id: string; accounts: readonly StakeReviewAccountData[]; solPriceUsd?: number | null; epochSeconds?: number | null }): StakeReviewModelData | null {
  const accounts = usable(opts.accounts).sort((a, b) => (BigInt(b.lamports) > BigInt(a.lamports) ? 1 : BigInt(b.lamports) < BigInt(a.lamports) ? -1 : 0));
  if (accounts.length === 0) return null;
  return {
    id: opts.id, kind: "unstake", title: STAKE_UNSTAKE_REVIEW_TITLE,
    // The unstaking period ends with the current epoch, so the live epoch length ("about 1 day") is its estimate.
    description: stakeUnstakeIntro(accounts.length, epochLengthText(opts.epochSeconds)),
    accounts, apyText: null, solPriceUsd: opts.solPriceUsd ?? null, keyFacts: STAKE_REVIEW_COPY.unstakeFacts,
  };
}

/**
 * The Withdraw review: every cooled-down stake account, taken back together — the largest first, and
 * no more than one transaction holds (the rest can be withdrawn right after). null when there is none.
 */
export function buildStakeWithdrawReview(opts: { id: string; accounts: readonly StakeReviewAccountData[]; solPriceUsd?: number | null }): StakeReviewModelData | null {
  const accounts = usable(opts.accounts)
    .sort((a, b) => (BigInt(b.lamports) > BigInt(a.lamports) ? 1 : BigInt(b.lamports) < BigInt(a.lamports) ? -1 : 0))
    .slice(0, NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION);
  if (accounts.length === 0) return null;
  return {
    id: opts.id, kind: "withdraw", title: STAKE_WITHDRAW_REVIEW_TITLE, description: STAKE_WITHDRAW_INTRO,
    accounts, apyText: null, solPriceUsd: opts.solPriceUsd ?? null, keyFacts: STAKE_REVIEW_COPY.withdrawFacts,
  };
}

/** The row's Stake More: an amount screen (Max = the wallet's SOL less the 0.1 SOL reserve and the account's rent). */
export function buildStakeRowStakeReview(opts: { id: string; walletLamports: string; apyPct?: number | null; priceUsd?: number | null; epochEndsText?: string | null }): StakeReviewModelData {
  return {
    id: opts.id, kind: "stake", title: STAKE_ROW_STAKE_TITLE, description: stakeRowStakeDescription(NATIVE_STAKE_VALIDATOR_NAME),
    apyText: stakeApyText(opts.apyPct), solPriceUsd: opts.priceUsd ?? null, keyFacts: [], epochEndsText: opts.epochEndsText ?? null,
    amountEntry: { walletLamports: opts.walletLamports, apyPct: opts.apyPct ?? null, priceUsd: opts.priceUsd ?? null },
  };
}

/**
 * What the rail carries for a card whose review ends in an in-app stake: the exact amount, the APY
 * shown for it, and the wallet read it came from (so an acted-on card stays hidden until a new read).
 */
export interface RailStakeAction {
  id: string;
  amountLamports: string;
  apyText: string | null;
  generatedAt: string;
  /**
   * Set when the staking choice picked a liquid staking token (stakingOptionChoice): the review's Stake swaps this
   * SOL for the token instead of creating a native stake. `solPriceUsd` values the amount in the swap's figures.
   */
  lst?: { mint: string; symbol: string; solPriceUsd: number };
}

/**
 * The in-app action ONE stake offers now — for the More button beside each stake in the Portfolio's stake
 * list. The same rule as the row's: only native stake with THE APPROVED VALIDATOR has in-app actions.
 *   null             — no in-app action exists for this row at all (another validator, not native stake,
 *                      no per-account detail): its stakes get no More button.
 *   address → review — the review that stake's action opens (Unstake, or Withdraw), for that stake alone.
 *   address → null   — nothing can be done with that stake right now (cooling down, locked…): its More
 *                      button is shown disabled.
 */
export function stakeAccountReviews(position: WalletPosition, live: { epochSeconds?: number | null } = {}): Map<string, StakeReviewModelData | null> | null {
  if (position.type !== "stake" || position.stake?.voteAccount !== NATIVE_STAKE_VOTE_ACCOUNT) return null;
  const accounts = position.stake.accounts ?? [];
  if (accounts.length === 0) return null;
  const solPriceUsd = typeof position.priceUsd === "number" && position.priceUsd > 0 ? position.priceUsd : null;
  return new Map(accounts.map((a) => {
    const one = [{ address: a.address, lamports: a.lamports }];
    const review =
      a.action === "unstake" ? buildUnstakeReview({ id: `unstake:${position.id}:${a.address}`, accounts: one, solPriceUsd, epochSeconds: live.epochSeconds ?? null })
      : a.action === "withdraw" ? buildStakeWithdrawReview({ id: `withdraw:${position.id}:${a.address}`, accounts: one, solPriceUsd })
      : null;
    return [a.address, review] as const;
  }));
}

/**
 * The in-app actions a Portfolio row offers: the reviews for Unstake and for Withdraw, each present
 * only when the row is native stake with THE APPROVED VALIDATOR and holds an account that can take
 * that action now. Stake with any other validator keeps its Manage link and nothing else — the
 * confirm step names the validator, and it must be the true one.
 */
export function stakeRowReviews(position: WalletPosition, live: { epochSeconds?: number | null } = {}): { unstake: StakeReviewModelData | null; withdraw: StakeReviewModelData | null; cooling: boolean; activating: boolean } {
  const none = { unstake: null, withdraw: null, cooling: false, activating: false };
  if (position.type !== "stake" || position.stake?.voteAccount !== NATIVE_STAKE_VOTE_ACCOUNT) return none;
  const accounts = position.stake.accounts ?? [];
  const solPriceUsd = typeof position.priceUsd === "number" && position.priceUsd > 0 ? position.priceUsd : null;
  const pick = (action: "unstake" | "withdraw") => accounts.filter((a) => a.action === action).map((a) => ({ address: a.address, lamports: a.lamports }));
  return {
    unstake: buildUnstakeReview({ id: `unstake:${position.id}`, accounts: pick("unstake"), solPriceUsd, epochSeconds: live.epochSeconds ?? null }),
    withdraw: buildStakeWithdrawReview({ id: `withdraw:${position.id}`, accounts: pick("withdraw"), solPriceUsd }),
    // Unstaked and still cooling down: nothing to do yet — the row says "Unstaking" and when it should be ready.
    cooling: accounts.some((a) => a.cooling === true),
    // Staked, not active yet (it becomes active when the current epoch ends): the row says "Activating" and when
    // (Ashot, 2026-12-02). Needs each account's state, which reads before the server sent it do not carry.
    activating: accounts.some((a) => a.state === "activating"),
  };
}
