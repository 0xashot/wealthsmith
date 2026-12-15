/**
 * hubbleEvents — what a Hubble Repay / Withdraw / Close reports to analytics (2026-12-15). The same privacy boundary
 * and the same funnel as the lending lane (lendEvents), so the two read side by side:
 *
 *   opened → plan ready → approved → submitted → confirmed
 *                                  ↘ declined / failed / still pending
 *          ↘ not offered (we could not, or would not, prepare it)
 *
 * NEVER A PROPERTY, for any reason: an amount (USDH, USDC, collateral), a balance, a fee, a price, a loan or wallet
 * address, or a transaction signature. What may be sent is a closed set: which action (repay / withdraw / close), one
 * of our own reason keys, and a duration.
 *
 * The flow never imports an analytics transport: it emits to whatever the host provides through
 * `SwapFlowEventsContext`; with no host receiver, no event is built or sent.
 */
import type { HubbleAction } from "./hubbleContracts";
import type { HubbleClientError } from "./hubbleApi";

/** The flow's phases, by name (HubbleFlow). */
export type HubblePhaseKind =
  | "amount" | "preparing" | "review" | "refreshing" | "awaiting" | "confirming" | "done" | "declined" | "send_failed" | "chain_failed" | "expired" | "pending";

/** Why no plan was offered — one of our own keys, never a provider message. */
export type HubbleNotOfferedReason = HubbleClientError | "check_failed" | "no_wallet";

export type HubbleEvent =
  /** A plan was asked for. The top of this funnel; once per dialog. */
  | { name: "hubble_review_opened"; action: HubbleAction }
  /** A plan came back and passed the app's own check; Approve became available. Once per dialog. */
  | { name: "hubble_plan_ready"; action: HubbleAction }
  | { name: "hubble_approved"; action: HubbleAction }
  /** The wallet accepted and sent it. No signature. */
  | { name: "hubble_submitted"; action: HubbleAction }
  /** It landed. `durationMs`: from Approve to confirmation — a duration, not a figure. */
  | { name: "hubble_confirmed"; action: HubbleAction; durationMs: number }
  | { name: "hubble_declined"; action: HubbleAction }
  /** We stopped watching; it may still land. */
  | { name: "hubble_confirm_timeout"; action: HubbleAction }
  | { name: "hubble_not_offered"; action: HubbleAction; reason: HubbleNotOfferedReason }
  /** Approved, then not completed: the wallet could not send it, the chain rejected it, or it expired unlanded. */
  | { name: "hubble_failed"; action: HubbleAction; reason: "submit_failed" | "reverted" | "expired" };

export interface HubbleTransitionContext {
  action: HubbleAction;
  /** Set when the flow went back to its first screen because no plan was offered. */
  notOffered: HubbleNotOfferedReason | null;
  /** Milliseconds since Approve. Only read for `done`. */
  sinceApprovalMs: number | null;
  /** This dialog already reported "opened" / "plan ready" (a Try Again or a renewed plan is not a fresh arrival). */
  alreadyOpened: boolean;
  alreadyReady: boolean;
}

/** PURE. The event for one phase change, or null. Driven by the transition, so the funnel cannot drift from the flow. */
export function hubbleEventForTransition(previous: HubblePhaseKind, next: HubblePhaseKind, ctx: HubbleTransitionContext): HubbleEvent | null {
  if (previous === next) return null;
  const { action } = ctx;
  switch (next) {
    case "preparing":
      return ctx.alreadyOpened ? null : { name: "hubble_review_opened", action };
    case "review":
      return (previous === "preparing" || previous === "refreshing") && !ctx.alreadyReady ? { name: "hubble_plan_ready", action } : null;
    case "awaiting":
      return { name: "hubble_approved", action };
    case "confirming":
      return { name: "hubble_submitted", action };
    case "done":
      return { name: "hubble_confirmed", action, durationMs: Math.max(0, Math.round(ctx.sinceApprovalMs ?? 0)) };
    case "declined":
      return { name: "hubble_declined", action };
    case "send_failed":
      return { name: "hubble_failed", action, reason: "submit_failed" };
    case "chain_failed":
      return { name: "hubble_failed", action, reason: "reverted" };
    case "expired":
      return { name: "hubble_failed", action, reason: "expired" };
    case "pending":
      return { name: "hubble_confirm_timeout", action };
    case "amount":
      return (previous === "preparing" || previous === "refreshing") && ctx.notOffered ? { name: "hubble_not_offered", action, reason: ctx.notOffered } : null;
    default:
      return null;
  }
}
