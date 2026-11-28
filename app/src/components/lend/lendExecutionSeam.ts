/**
 * lendExecutionSeam — where the deposit / withdraw flow gets the four things that touch the outside
 * world: the wallet's address, the submitter, the plan fetcher and the confirmation fetcher.
 *
 * The app provides none of this: the flow then uses the connected wallet and the real routes.
 * A REVIEW SURFACE (the walkthrough, /testing) provides all four as stubs — it must NEVER reach the
 * real wallet submitter, so a gallery state can never ask a wallet to sign.
 */
import { createContext } from "react";
import type { SubmitOutcome } from "../../suggestions/swapExecution/submitResolution";
import type { fetchConfirmationState } from "../../suggestions/swapExecution/confirmationPolling";
import type { fetchLendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionClient";
import type { LendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionContracts";

export type LendPlanSubmitter = (plan: LendExecutionPlan) => Promise<SubmitOutcome>;

export interface LendExecutionSeam {
  walletPublicKey: string | null;
  submit: LendPlanSubmitter;
  planFetcher: typeof fetchLendExecutionPlan;
  confirmationFetcher: typeof fetchConfirmationState;
}

export const LendExecutionSeamContext = createContext<LendExecutionSeam | null>(null);
