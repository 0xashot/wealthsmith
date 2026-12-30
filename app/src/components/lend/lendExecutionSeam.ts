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
  /**
   * Reopen the (pretend) wallet link. Resolves true when it opened — after which the surface provides a
   * seam WITH a wallet address — and false when the attempt was refused. Absent simulates a session
   * with no wallet to reconnect to.
   */
  reconnect?: () => Promise<boolean>;
  submit: LendPlanSubmitter;
  planFetcher: typeof fetchLendExecutionPlan;
  confirmationFetcher: typeof fetchConfirmationState;
}

export const LendExecutionSeamContext = createContext<LendExecutionSeam | null>(null);

/**
 * AROUND THE WALLET (2026-12-30), as SwapExecutionSection.aroundWallet: a host that must be able to stop a deposit or
 * withdrawal at the last moment, before the wallet is asked, provides this around its review. `ask` hands the plan to the
 * submitter (the wallet's, or the seam's). Absent everywhere else: the plan goes straight to the submitter, as before.
 */
export type LendAroundWallet = (plan: LendExecutionPlan, ask: () => Promise<SubmitOutcome>) => Promise<SubmitOutcome>;
export const LendAroundWalletContext = createContext<LendAroundWallet | null>(null);
