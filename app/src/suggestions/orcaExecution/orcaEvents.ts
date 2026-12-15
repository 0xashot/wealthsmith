/**
 * orcaEvents — what an Orca Withdraw / Add reports to analytics (2026-12-15). The same privacy boundary and the same
 * funnel as the Hubble and lending lanes (hubbleEvents, lendEvents), so they read side by side:
 *
 *   opened → plan ready → approved → submitted → confirmed
 *                                  ↘ declined / failed / still pending
 *          ↘ not offered (we could not, or would not, prepare it)
 *
 * NEVER A PROPERTY, for any reason: an amount (either token, fees, rewards), a share, a balance, a fee, a price, a
 * position, pool or wallet address, or a transaction signature. What may be sent is a closed set: which action
 * (withdraw / add), one of our own reason keys, and a duration.
 *
 * The flow never imports an analytics transport: it emits to whatever the host provides through
 * `SwapFlowEventsContext`; with no host receiver, no event is built or sent.
 */
import type { OrcaAction } from "./orcaContracts";
import type { OrcaClientError } from "./orcaApi";

/** The flow's phases, by name (OrcaWithdrawFlow, OrcaAddModal). */
export type OrcaPhaseKind =
  | "amount" | "preparing" | "review" | "refreshing" | "awaiting" | "confirming" | "done" | "declined" | "send_failed" | "chain_failed" | "expired" | "pending";

/** Why no plan was offered — one of our own keys, never a provider message. */
export type OrcaNotOfferedReason = OrcaClientError | "check_failed" | "no_wallet";

export type OrcaEvent =
  /** A plan was asked for. The top of this funnel; once per dialog. */
  | { name: "orca_review_opened"; action: OrcaAction }
  /** A plan came back and passed the app's own check; Approve became available. Once per dialog. */
  | { name: "orca_plan_ready"; action: OrcaAction }
  | { name: "orca_approved"; action: OrcaAction }
  /** The wallet accepted and sent it. No signature. */
  | { name: "orca_submitted"; action: OrcaAction }
  /** It landed. `durationMs`: from Approve to confirmation — a duration, not a figure. */
  | { name: "orca_confirmed"; action: OrcaAction; durationMs: number }
  | { name: "orca_declined"; action: OrcaAction }
  /** We stopped watching; it may still land. */
  | { name: "orca_confirm_timeout"; action: OrcaAction }
  | { name: "orca_not_offered"; action: OrcaAction; reason: OrcaNotOfferedReason }
  /** Approved, then not completed: the wallet could not send it, the chain rejected it, or it expired unlanded. */
  | { name: "orca_failed"; action: OrcaAction; reason: "submit_failed" | "reverted" | "expired" };

export interface OrcaTransitionContext {
  action: OrcaAction;
  /** Set when the flow went back to its first screen because no plan was offered. */
  notOffered: OrcaNotOfferedReason | null;
  /** Milliseconds since Approve. Only read for `done`. */
  sinceApprovalMs: number | null;
  /** This dialog already reported "opened" / "plan ready" (a Try Again or a renewed plan is not a fresh arrival). */
  alreadyOpened: boolean;
  alreadyReady: boolean;
}

/** PURE. The event for one phase change, or null. Driven by the transition, so the funnel cannot drift from the flow. */
export function orcaEventForTransition(previous: OrcaPhaseKind, next: OrcaPhaseKind, ctx: OrcaTransitionContext): OrcaEvent | null {
  if (previous === next) return null;
  const { action } = ctx;
  switch (next) {
    case "preparing":
      return ctx.alreadyOpened ? null : { name: "orca_review_opened", action };
    case "review":
      return (previous === "preparing" || previous === "refreshing") && !ctx.alreadyReady ? { name: "orca_plan_ready", action } : null;
    case "awaiting":
      return { name: "orca_approved", action };
    case "confirming":
      return { name: "orca_submitted", action };
    case "done":
      return { name: "orca_confirmed", action, durationMs: Math.max(0, Math.round(ctx.sinceApprovalMs ?? 0)) };
    case "declined":
      return { name: "orca_declined", action };
    case "send_failed":
      return { name: "orca_failed", action, reason: "submit_failed" };
    case "chain_failed":
      return { name: "orca_failed", action, reason: "reverted" };
    case "expired":
      return { name: "orca_failed", action, reason: "expired" };
    case "pending":
      return { name: "orca_confirm_timeout", action };
    case "amount":
      return (previous === "preparing" || previous === "refreshing") && ctx.notOffered ? { name: "orca_not_offered", action, reason: ctx.notOffered } : null;
    default:
      return null;
  }
}
