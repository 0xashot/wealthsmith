/**
 * swapFlowEvents — where the in-app action flows (swap, Trim, Kamino deposit / withdraw, native SOL staking) send their analytics events.
 *
 * The flows never import an analytics transport (fixture SWXE-7): they emit to whatever the
 * host app provides here. A host with analytics provides one function at its root; a host with
 * none provides nothing, and no event is built or sent. That is the whole seam — which is why
 * the events could exist for weeks with nothing receiving them, and why the first real swap left
 * no trace in analytics.
 *
 * Every event is one of ours, with a closed set of fields: see `swapExecutionEvents`,
 * `trimEvents`, `lendEvents`, `stakeFlow`, `hubbleEvents`, `orcaEvents` and `jupStakeEvents` for what may and may not be in them.
 */
import { createContext } from "react";
import type { SwapExecutionEvent } from "../../suggestions/swapExecution/swapExecutionEvents";
import type { TrimEvent } from "../../suggestions/swapExecution/trimEvents";
import type { LendEvent } from "../../suggestions/lendExecution/lendEvents";
import type { StakeEvent } from "../../suggestions/stakeExecution/stakeFlow";
import type { HubbleEvent } from "../../suggestions/hubbleExecution/hubbleEvents";
import type { OrcaEvent } from "../../suggestions/orcaExecution/orcaEvents";
import type { JupStakeEvent } from "../../suggestions/jupStakeExecution/jupStakeEvents";

export type SwapFlowEvent = SwapExecutionEvent | TrimEvent | LendEvent | HubbleEvent | OrcaEvent | JupStakeEvent | StakeEvent;
export type SwapFlowEmitter = (event: SwapFlowEvent) => void;

export const SwapFlowEventsContext = createContext<SwapFlowEmitter | null>(null);
