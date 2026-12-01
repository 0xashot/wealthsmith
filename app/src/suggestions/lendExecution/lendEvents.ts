/**
 * lendEvents — what an in-app Kamino deposit or withdrawal reports to analytics.
 *
 * The same privacy boundary as the swap funnel (`swapExecutionEvents`), and the same shape, so the two
 * can be read side by side:
 *
 *   opened → terms ready → approved → submitted → confirmed
 *                                   ↘ declined / failed / still pending
 *          ↘ not offered (we could not, or would not, prepare it)
 *
 * NEVER A PROPERTY, for any reason: a USD amount, a token amount, a balance, a SOL cost, a price, an APY
 * figure or a wallet address. AND NEVER A TRANSACTION SIGNATURE — it resolves, in one lookup, to the
 * signing wallet and to every amount in the transaction. What may be sent is a closed set: which action
 * it was (deposit / withdraw), whether it also opened the wallet's Kamino account, one of our own
 * failure keys, and a duration.
 *
 * What this answers is where people stop: how many reach the confirm step, how many approve, how many
 * decline, and how often we cannot offer it and why. None of that needs a figure.
 *
 * The flow never imports an analytics transport. It emits to whatever the host app provides through
 * `SwapFlowEventsContext`; with no host receiver, no event is built or sent.
 */
import type { LendActionKind } from "./kaminoLendVerification";
import type { LendFailureKey, LendPhase } from "./lendFlow";

/** Why terms could not be offered — before anything was approved. */
export type LendNotOfferedReason = Extract<LendFailureKey, "unavailable" | "insufficient_balance" | "insufficient_sol" | "no_position" | "verification_failed" | "expired">;
/** Why an approved action did not complete — the wallet could not send it, or the chain rejected it. */
export type LendFailedReason = Extract<LendFailureKey, "submit_failed" | "reverted">;

export type LendEvent =
  /** The confirm step was opened and terms were asked for. The top of this funnel; once per review. */
  | { name: "lend_confirm_opened"; kind: LendActionKind }
  /** Terms were prepared and passed the app's own check; Approve became available. Once per review. */
  | { name: "lend_terms_ready"; kind: LendActionKind; firstTimeSetup: boolean }
  /** The user pressed Approve. Not yet a deposit — the wallet may still refuse or fail. */
  | { name: "lend_approved"; kind: LendActionKind }
  /** The wallet accepted and sent it. No signature — see the note above. */
  | { name: "lend_submitted"; kind: LendActionKind }
  /** It landed. `durationMs` is from Approve to confirmation: a duration, not a figure. */
  | { name: "lend_confirmed"; kind: LendActionKind; durationMs: number }
  /** The user said no in their wallet. A normal outcome, and worth knowing how often. */
  | { name: "lend_declined"; kind: LendActionKind }
  /** We stopped watching. The transaction may still have landed. */
  | { name: "lend_confirm_timeout"; kind: LendActionKind }
  /** We could not, or would not, offer terms. `reason` is one of our own keys, never a provider message. */
  | { name: "lend_not_offered"; kind: LendActionKind; reason: LendNotOfferedReason }
  /** Approved, and then not completed: the wallet could not send it, or the chain rejected it. */
  | { name: "lend_failed"; kind: LendActionKind; reason: LendFailedReason };

export type LendEventName = LendEvent["name"];

export interface LendTransitionContext {
  kind: LendActionKind;
  failure: LendFailureKey | null;
  /** Whether the prepared transaction also opens the wallet's Kamino account. Only read for `ready`. */
  firstTimeSetup: boolean;
  /** Milliseconds since Approve was pressed. Only read for `confirmed`. */
  sinceApprovalMs: number | null;
  /**
   * This review has already reported "opened" / "terms ready". A Try Again, a Refresh or a Review
   * Deposit runs the same preparing → ready path again; counting each as a fresh arrival would push
   * the approve rate toward zero for exactly the people who retried. Everything from Approve on is
   * reported every time it happens, because each one is a real decision.
   */
  alreadyOpened: boolean;
  alreadyReady: boolean;
}

/**
 * The event for one phase change, or null. PURE, and driven by the transition rather than called from
 * scattered places, so the funnel cannot drift out of step with the flow: a state the flow reaches is a
 * state that reports itself, and one it cannot reach reports nothing.
 */
export function lendEventForTransition(previous: LendPhase, next: LendPhase, ctx: LendTransitionContext): LendEvent | null {
  if (previous === next) return null;
  const { kind } = ctx;
  switch (next) {
    case "preparing":
      return ctx.alreadyOpened ? null : { name: "lend_confirm_opened", kind };
    case "ready":
      return ctx.alreadyReady ? null : { name: "lend_terms_ready", kind, firstTimeSetup: ctx.firstTimeSetup };
    case "awaiting_wallet":
      return { name: "lend_approved", kind };
    case "confirming":
      return { name: "lend_submitted", kind };
    case "confirmed":
      return { name: "lend_confirmed", kind, durationMs: Math.max(0, Math.round(ctx.sinceApprovalMs ?? 0)) };
    case "failed":
      return lendFailureEvent(kind, ctx.failure);
    default:
      // `idle` is where a flow starts over; it is not something that happened.
      return null;
  }
}

function lendFailureEvent(kind: LendActionKind, failure: LendFailureKey | null): LendEvent | null {
  switch (failure) {
    case null:
      return null;
    case "declined":
      return { name: "lend_declined", kind };
    case "confirm_timeout":
    // An expired transaction is counted with the confirmations that did not arrive (no new event name).
    case "not_landed":
      return { name: "lend_confirm_timeout", kind };
    case "submit_failed":
    case "reverted":
      return { name: "lend_failed", kind, reason: failure };
    default:
      return { name: "lend_not_offered", kind, reason: failure };
  }
}

/**
 * Every property value an event carries, for the guard that proves the boundary. A fixture walks this
 * rather than trusting the types: a type keeps a number out of a string field and nothing more — it
 * cannot tell a duration from a dollar amount.
 */
export function lendEventPropertyValues(event: LendEvent): unknown[] {
  return Object.entries(event).filter(([key]) => key !== "name").map(([, value]) => value);
}
