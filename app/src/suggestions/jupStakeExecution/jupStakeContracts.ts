/**
 * jupStakeContracts — the staked-JUP lane's request and plan (2026-12-17).
 *
 * Four actions on JUP the wallet ALREADY HAS staked (wallet/jupStake.ts). One transaction, one signature each:
 *   add             put `amountRaw` more JUP from the wallet into the stake.
 *   unstake         start unstaking ALL of it (Ashot, 2026-12-17: "Unstake all sounds good to me"). The wait starts now.
 *   cancel_unstake  stop that unstake: the JUP is staked again and the time already waited is lost.
 *   withdraw        after the wait, take all of it back to the wallet. The emptied stake account closes.
 * A FIRST STAKE CANNOT BE BUILT, and neither can unstaking a part: no builder makes those instructions and the rules
 * refuse them (jupStakeVerification).
 *
 * The caller names the wallet, the action and — for add only — the amount. The stake account, both JUP accounts and
 * the destination are DERIVED from the wallet, by the server and again by the rules.
 */
export const JUP_STAKE_EXECUTION_ENABLED_KEY = "JUP_STAKE_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves inside this window. Same as every other lane. */
export const JUP_STAKE_PLAN_TTL_MS = 25_000;
/** The most a plan may spend on network fees (lamports). Ours is 7,000. A guard, not a price. */
export const JUP_STAKE_MAX_NETWORK_FEE_LAMPORTS = 20_000n;
/** A new JUP account's deposit, at most — the bound on the SOL a withdrawal may set aside beyond its fee. */
export const JUP_STAKE_ACCOUNT_DEPOSIT_MAX_LAMPORTS = 2_500_000n;
/** The route on the execution server (and the Vite dev proxy). */
export const JUP_STAKE_EXECUTE_ROUTE = "/api/jup-stake-execute" as const;

export const JUP_STAKE_ACTIONS = ["add", "unstake", "cancel_unstake", "withdraw"] as const;
export type JupStakeAction = (typeof JUP_STAKE_ACTIONS)[number];

export interface JupStakeRequest {
  actionId: string;
  walletPublicKey: string;
  action: JupStakeAction;
  /** Add only: JUP to add, in base units (6 decimals), as a decimal string. Absent for the other three. */
  amountRaw?: string;
}

/**
 * Why there is no plan, when the stake or the wallet is the reason (422):
 *   no_position           nothing is staked: no stake account, or (for add) an empty one, or only separate unstakes left
 *   nothing_to_unstake    unstake, and only separate unstakes are left
 *   already_unstaking     add or unstake while the wait is running
 *   not_unstaking         cancel or withdraw while it is staked
 *   almost_ready          cancel under two minutes before the wait ends: it could land after the end and start it over
 *   wait_over             add, unstake or cancel after the wait ended
 *   cooling_down          withdraw before the wait ended
 *   partial_unstake_open  withdraw while a separate unstake (started on Jupiter) is open: the program refuses it
 *   not_enough_jup        the wallet's MAIN JUP account holds less than the amount (other JUP accounts don't count)
 *   not_enough_sol        the network fee, or a new JUP account's deposit, can't be paid
 *   jup_account_unusable  the wallet's main JUP account belongs to someone else now: a withdrawal would go to them
 *   simulation_failed     the program refused it
 */
export type JupStakeRefusal =
  | "no_position" | "nothing_to_unstake" | "already_unstaking" | "not_unstaking" | "almost_ready" | "wait_over" | "cooling_down"
  | "partial_unstake_open" | "not_enough_jup" | "not_enough_sol" | "jup_account_unusable" | "simulation_failed";

export interface JupStakePlan {
  planId: string;
  actionId: string;
  action: JupStakeAction;
  walletPublicKey: string;
  /** Exactly one unsigned v0 transaction, base64. */
  transactions: string[];
  /** The last block it can land in — what tells "expired" from "still waiting" afterwards. */
  lastValidBlockHeight: number;
  /** Base units. Add: what is added. The other three: the whole stake (`stakedRaw`). */
  amountRaw: string;
  /** The stake when the plan was built, separate unstakes not included. */
  stakedRaw: string;
  /** In separate unstakes started on Jupiter. */
  partialRaw: string;
  /** How long unstaking takes, read from the program. */
  waitSeconds: number;
  /** Unix seconds. Unstake: when the simulation says it ends. Cancel / withdraw: when it ends or ended. Add: null. */
  unlockAt: number | null;
  networkFeeLamports: string;
  /** The wallet's SOL change in the simulation (lamports, signed). */
  solDeltaLamports: string;
  solPriceUsd: number | null;
  expiresAt: string;
  verificationVersion: string;
}
