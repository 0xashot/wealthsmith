/**
 * stakeExecutionSeam — where the stake / unstake / withdraw flow gets the four things that touch the
 * outside world: the wallet's address, the submitter, the plan fetcher and the confirmation fetcher.
 *
 * The app provides none of this: the flow then uses the connected wallet and the real routes.
 * A REVIEW SURFACE (the walkthrough, /testing) provides all four as stubs — it must NEVER reach the
 * real wallet submitter, so a gallery state can never ask a wallet to sign.
 */
import { createContext } from "react";
import type { SubmitOutcome } from "../../suggestions/swapExecution/submitResolution";
import type { fetchConfirmationState } from "../../suggestions/swapExecution/confirmationPolling";
import type { fetchStakeExecutionPlan } from "../../suggestions/stakeExecution/stakeExecutionClient";
import type { StakeExecutionPlan } from "../../suggestions/stakeExecution/stakeExecutionContracts";

export type StakePlanSubmitter = (plan: StakeExecutionPlan) => Promise<SubmitOutcome>;

export interface StakeExecutionSeam {
  walletPublicKey: string | null;
  /**
   * Reopen the (pretend) wallet link. Resolves true when it opened — after which the surface provides a
   * seam WITH a wallet address — and false when the attempt was refused. Absent simulates a session
   * with no wallet to reconnect to.
   */
  reconnect?: () => Promise<boolean>;
  submit: StakePlanSubmitter;
  planFetcher: typeof fetchStakeExecutionPlan;
  confirmationFetcher: typeof fetchConfirmationState;
}

export const StakeExecutionSeamContext = createContext<StakeExecutionSeam | null>(null);
