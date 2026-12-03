/**
 * tokenCleanupFlow — the PURE state machine of the burn / close confirm step. The same machine as staking's
 * (stakeFlow) and Kamino's, on purpose — one way of preparing, approving and confirming across the app.
 */
import type { SubmitOutcome } from "../swapExecution/submitResolution";
import type { TokenCleanupFailureKey, TokenCleanupPlanResolution } from "./tokenCleanupClient";
import type { TokenCleanupPlan } from "./tokenCleanupContracts";

export type TokenCleanupPhase = "idle" | "preparing" | "ready" | "awaiting_wallet" | "confirming" | "confirmed" | "failed";

export interface TokenCleanupFlowState {
  phase: TokenCleanupPhase;
  plan: TokenCleanupPlan | null;
  failure: TokenCleanupFailureKey | null;
  signature: string | null;
}

export const TOKEN_CLEANUP_FLOW_INITIAL: TokenCleanupFlowState = { phase: "idle", plan: null, failure: null, signature: null };

export type TokenCleanupFlowEvent =
  | { type: "prepare" }
  | { type: "plan"; resolution: TokenCleanupPlanResolution }
  | { type: "expire" }
  | { type: "approve" }
  | { type: "submitted"; outcome: SubmitOutcome }
  | { type: "replan"; plan: TokenCleanupPlan }
  | { type: "confirmation"; state: "confirmed" | "failed" | "expired" }
  | { type: "confirm_timeout" };

/**
 * May the step start again from this failure? Never once a transaction may still land — and not after a decline in
 * the wallet, which was the user's own choice: as a declined swap, it ends on Close (the back arrow still leads to the
 * token selector). `expired` is offered as Refresh.
 */
export function cleanupOffersRetry(failure: TokenCleanupFailureKey | null): boolean {
  return failure === "unavailable" || failure === "expired" || failure === "submit_failed" || failure === "reverted" || failure === "not_landed";
}

export function reduceTokenCleanupFlow(state: TokenCleanupFlowState, event: TokenCleanupFlowEvent): TokenCleanupFlowState {
  switch (event.type) {
    case "prepare":
      if (state.phase === "idle" || (state.phase === "failed" && cleanupOffersRetry(state.failure))) return { ...TOKEN_CLEANUP_FLOW_INITIAL, phase: "preparing" };
      return state;
    case "plan":
      if (state.phase !== "preparing") return state;
      return event.resolution.ok
        ? { phase: "ready", plan: event.resolution.plan, failure: null, signature: null }
        : { phase: "failed", plan: null, failure: event.resolution.failure, signature: null };
    case "expire":
      return state.phase === "ready" ? { phase: "failed", plan: null, failure: "expired", signature: null } : state;
    case "approve":
      return state.phase === "ready" && state.plan != null ? { ...state, phase: "awaiting_wallet" } : state;
    case "submitted":
      if (state.phase !== "awaiting_wallet") return state;
      if (event.outcome.kind === "submitted") return { ...state, phase: "confirming", signature: event.outcome.signature };
      return { ...state, phase: "failed", failure: event.outcome.kind === "declined" ? "declined" : "submit_failed" };
    case "replan":
      return state.phase === "awaiting_wallet" ? { phase: "ready", plan: event.plan, failure: null, signature: null } : state;
    case "confirmation":
      if (state.phase !== "confirming") return state;
      if (event.state === "confirmed") return { ...state, phase: "confirmed" };
      return { ...state, phase: "failed", failure: event.state === "expired" ? "not_landed" : "reverted" };
    case "confirm_timeout":
      return state.phase === "confirming" ? { ...state, phase: "failed", failure: "confirm_timeout" } : state;
  }
}

/** Has anything been sent to the chain? Decides whether closing means "nothing happened". */
export function cleanupReachedChain(state: TokenCleanupFlowState): boolean {
  return typeof state.signature === "string" && state.signature.length > 0;
}
