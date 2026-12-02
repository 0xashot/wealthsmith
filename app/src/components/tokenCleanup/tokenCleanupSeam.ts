/**
 * tokenCleanupSeam — where the burn / close confirm step gets the four things that touch the outside world: the
 * wallet's address, the submitter, the plan fetcher and the confirmation fetcher. The same shape as the stake seam.
 *
 * The app provides none of this: the step then uses the connected wallet and the real routes. A REVIEW SURFACE (the
 * walkthrough) provides all four as stubs — it must NEVER reach the real wallet submitter, so a walkthrough state can
 * never ask a wallet to sign.
 */
import { createContext } from "react";
import type { SubmitOutcome } from "../../suggestions/swapExecution/submitResolution";
import type { fetchConfirmationState } from "../../suggestions/swapExecution/confirmationPolling";
import type { fetchTokenCleanupPlan } from "../../suggestions/tokenCleanup/tokenCleanupClient";
import type { TokenCleanupPlan } from "../../suggestions/tokenCleanup/tokenCleanupContracts";

export interface TokenCleanupSeam {
  walletPublicKey: string | null;
  /** Reopen the (pretend) wallet link. Absent: no wallet to reconnect to. */
  reconnect?: () => Promise<boolean>;
  submit: (plan: TokenCleanupPlan) => Promise<SubmitOutcome>;
  planFetcher: typeof fetchTokenCleanupPlan;
  confirmationFetcher: typeof fetchConfirmationState;
}

export const TokenCleanupSeamContext = createContext<TokenCleanupSeam | null>(null);
