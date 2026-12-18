/**
 * jupStakeEvents — what Add, Unstake, Cancel Unstaking and Withdraw on staked JUP report to analytics (2026-12-17). The
 * same privacy boundary and the same funnel as the other lanes (hubbleEvents), so they read side by side:
 *
 *   opened → plan ready → approved → submitted → confirmed
 *                                  ↘ declined / failed / still pending
 *          ↘ not offered (we could not, or would not, prepare it)
 *
 * NEVER A PROPERTY, for any reason: an amount of JUP or SOL, a balance, a fee, a price, a date, a wallet or stake
 * address, or a transaction signature. What may be sent is a closed set: which action, one of our own reason keys, and a
 * duration.
 *
 * The flow never imports an analytics transport: it emits to whatever the host provides through
 * `SwapFlowEventsContext`; with no host receiver, no event is built or sent.
 */
import type { JupStakeAction } from "./jupStakeContracts";
import type { JupStakeClientError } from "./jupStakeApi";

/** The flow's phases, by name (JupStakeFlow). */
export type JupStakePhaseKind =
  | "amount" | "preparing" | "review" | "refreshing" | "awaiting" | "confirming" | "done" | "declined" | "send_failed" | "chain_failed" | "expired" | "pending";

/** Why no plan was offered — one of our own keys, never a provider message. */
export type JupStakeNotOfferedReason = JupStakeClientError | "check_failed" | "no_wallet";

export type JupStakeEvent =
  /** A plan was asked for. The top of this funnel; once per dialog. */
  | { name: "jup_stake_review_opened"; action: JupStakeAction }
  /** A plan came back and passed the app's own check; Approve became available. Once per dialog. */
  | { name: "jup_stake_plan_ready"; action: JupStakeAction }
  | { name: "jup_stake_approved"; action: JupStakeAction }
  /** The wallet accepted and sent it. No signature. */
  | { name: "jup_stake_submitted"; action: JupStakeAction }
  /** It landed. `durationMs`: from Approve to confirmation — a duration, not a figure. */
  | { name: "jup_stake_confirmed"; action: JupStakeAction; durationMs: number }
  | { name: "jup_stake_declined"; action: JupStakeAction }
  /** We stopped watching; it may still land. */
  | { name: "jup_stake_confirm_timeout"; action: JupStakeAction }
  | { name: "jup_stake_not_offered"; action: JupStakeAction; reason: JupStakeNotOfferedReason }
  /** Approved, then not completed: the wallet could not send it, the chain rejected it, or it expired unlanded. */
  | { name: "jup_stake_failed"; action: JupStakeAction; reason: "submit_failed" | "reverted" | "expired" };

export interface JupStakeTransitionContext {
  action: JupStakeAction;
  /** Set when the flow went back to its first screen because no plan was offered. */
  notOffered: JupStakeNotOfferedReason | null;
  /** Milliseconds since Approve. Only read for `done`. */
  sinceApprovalMs: number | null;
  /** This dialog already reported "opened" / "plan ready" (a Try Again or a renewed plan is not a fresh arrival). */
  alreadyOpened: boolean;
  alreadyReady: boolean;
}

/** PURE. The event for one phase change, or null. Driven by the transition, so the funnel cannot drift from the flow. */
export function jupStakeEventForTransition(previous: JupStakePhaseKind, next: JupStakePhaseKind, ctx: JupStakeTransitionContext): JupStakeEvent | null {
  if (previous === next) return null;
  const { action } = ctx;
  switch (next) {
    case "preparing":
      return ctx.alreadyOpened ? null : { name: "jup_stake_review_opened", action };
    case "review":
      return (previous === "preparing" || previous === "refreshing") && !ctx.alreadyReady ? { name: "jup_stake_plan_ready", action } : null;
    case "awaiting":
      return { name: "jup_stake_approved", action };
    case "confirming":
      return { name: "jup_stake_submitted", action };
    case "done":
      return { name: "jup_stake_confirmed", action, durationMs: Math.max(0, Math.round(ctx.sinceApprovalMs ?? 0)) };
    case "declined":
      return { name: "jup_stake_declined", action };
    case "send_failed":
      return { name: "jup_stake_failed", action, reason: "submit_failed" };
    case "chain_failed":
      return { name: "jup_stake_failed", action, reason: "reverted" };
    case "expired":
      return { name: "jup_stake_failed", action, reason: "expired" };
    case "pending":
      return { name: "jup_stake_confirm_timeout", action };
    case "amount":
      return (previous === "preparing" || previous === "refreshing") && ctx.notOffered ? { name: "jup_stake_not_offered", action, reason: ctx.notOffered } : null;
    default:
      return null;
  }
}
