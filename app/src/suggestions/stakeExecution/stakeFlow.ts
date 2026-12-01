/**
 * stakeFlow — the PURE half of the in-app native-staking flow (stake / unstake / withdraw): the app's
 * own check of a plan, and the state machine the confirm step runs on. The same machine as the Kamino
 * deposit flow, on purpose — one way of preparing, approving and confirming across the app.
 *
 * A plan is shown as approvable only after THIS check passes on the transaction's own bytes; the
 * server's word is not enough.
 */
import type { SubmitOutcome } from "../swapExecution/submitResolution";
import {
  NATIVE_STAKE_VOTE_ACCOUNT,
  decodeNativeStakeTransaction,
  nativeStakeNetworkFeeLamports,
  verifyNativeStakeTransaction,
  type StakeActionKind,
  type StakeExpectation,
} from "./nativeStakeVerification";
import type { StakeExecutionClientResult } from "./stakeExecutionClient";
import { expectedWalletDeltaLamports, type StakeExecutionPlan } from "./stakeExecutionContracts";

export type StakePhase = "idle" | "preparing" | "ready" | "awaiting_wallet" | "confirming" | "confirmed" | "failed";

export type StakeFailureKey =
  | "unavailable" | "insufficient_sol" | "below_minimum" | "already_unstaking" | "cooling_down" | "locked" | "not_your_stake_account"
  | "verification_failed" | "expired" | "declined" | "submit_failed" | "reverted" | "confirm_timeout"
  /** Signed and handed to the network, but too late: it expired without landing. Nothing moved. */
  | "not_landed";

export interface StakeFlowState {
  phase: StakePhase;
  plan: StakeExecutionPlan | null;
  failure: StakeFailureKey | null;
  signature: string | null;
  /** With `insufficient_sol`, when known: the wallet's SOL (lamports) the stake was refused on. */
  availableRaw?: string | null;
}

export const STAKE_FLOW_INITIAL: StakeFlowState = { phase: "idle", plan: null, failure: null, signature: null };

export type StakePlanResolution = { ok: true; plan: StakeExecutionPlan } | { ok: false; failure: StakeFailureKey; availableRaw?: string };

/** What was asked for — the plan must be for exactly this. */
export type StakePlanContext =
  | { kind: "stake"; amountLamports: string; walletPublicKey: string; nowMs: number }
  | { kind: "unstake" | "withdraw"; stakeAccounts: readonly string[]; walletPublicKey: string; nowMs: number };

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && new Set(a).size === a.length && a.every((x) => b.includes(x));

/**
 * THE APP'S OWN CHECK. The server already verified and simulated the plan; this assumes it may be
 * wrong anyway. A plan is accepted only if it is for what was asked, its transaction passes the rule
 * set on its own bytes, and every figure it states agrees with every other — to the lamport.
 */
export function resolveStakePlan(result: StakeExecutionClientResult, ctx: StakePlanContext): StakePlanResolution {
  if (!result.ok) {
    if (result.error === "insufficient_sol") return result.availableRaw != null ? { ok: false, failure: result.error, availableRaw: result.availableRaw } : { ok: false, failure: result.error };
    if (result.error === "below_minimum" || result.error === "already_unstaking" || result.error === "cooling_down" || result.error === "locked" || result.error === "not_your_stake_account") return { ok: false, failure: result.error };
    if (result.error === "invalid_plan" || result.error === "forbidden_field_in_plan") return { ok: false, failure: "verification_failed" };
    return { ok: false, failure: "unavailable" };
  }
  const bad: StakePlanResolution = { ok: false, failure: "verification_failed" };
  const plan = result.plan;
  const t = plan.terms;
  // 1. It is the plan that was asked for, for the one approved validator.
  if (t.kind !== ctx.kind || t.voteAccount !== NATIVE_STAKE_VOTE_ACCOUNT) return bad;
  // 2. It has not already expired.
  if (!(Date.parse(plan.expiresAt) > ctx.nowMs)) return { ok: false, failure: "expired" };

  let amount: bigint, rent: bigint, fee: bigint, delta: bigint;
  const accounts: Array<{ address: string; lamports: bigint }> = [];
  try {
    amount = BigInt(t.amountLamports); rent = BigInt(t.rentLamports); fee = BigInt(t.networkFeeLamports);
    delta = BigInt(plan.verification.simulatedWalletDeltaLamports);
    for (const a of t.stakeAccounts) accounts.push({ address: a.address, lamports: BigInt(a.lamports) });
  } catch {
    return bad;
  }
  const sum = accounts.reduce((s, a) => s + a.lamports, 0n);

  // 3. Its transaction passes the rule set — and what the rule set finds there is what the terms say.
  let expectation: StakeExpectation;
  if (ctx.kind === "stake") {
    // The amount asked for; one new account holding it and its rent.
    if (t.amountLamports !== ctx.amountLamports || rent <= 0n || accounts.length !== 1 || accounts[0].lamports !== amount + rent) return bad;
    expectation = { kind: "stake", walletPublicKey: ctx.walletPublicKey, amountLamports: t.amountLamports, rentLamports: t.rentLamports };
  } else {
    // Exactly the accounts that were chosen; the amount is their sum; nothing is locked as rent.
    if (!sameSet(accounts.map((a) => a.address), ctx.stakeAccounts) || rent !== 0n || amount !== sum) return bad;
    expectation = ctx.kind === "unstake"
      ? { kind: "unstake", walletPublicKey: ctx.walletPublicKey, stakeAccounts: accounts.map((a) => a.address) }
      : { kind: "withdraw", walletPublicKey: ctx.walletPublicKey, withdrawals: accounts.map((a) => ({ stakeAccount: a.address, lamports: a.lamports.toString() })) };
  }
  const structure = verifyNativeStakeTransaction(plan.unsignedTransaction, expectation);
  if (!structure.ok) return bad;
  // A stake's new account is the one the transaction itself creates — not merely one the plan names.
  if (ctx.kind === "stake" && structure.stakeAccount !== accounts[0].address) return bad;

  // 4. The fee is the one in the transaction, and the wallet's simulated change is exactly what the terms add up to.
  const decoded = decodeNativeStakeTransaction(plan.unsignedTransaction);
  const feeFromTransaction = decoded.ok ? nativeStakeNetworkFeeLamports(decoded.instructions) : null;
  if (feeFromTransaction == null || fee !== feeFromTransaction) return bad;
  const expected = expectedWalletDeltaLamports(t);
  if (expected == null || delta !== expected) return bad;
  return { ok: true, plan };
}

/**
 * PURE. Does a freshly prepared plan state exactly what the user was shown? Everything on the confirm
 * step: what, with whom, how much, the rent, the fee and the accounts. If so it can be signed in place
 * of the one shown; if not, the new figures are shown first.
 */
export function sameShownTerms(a: StakeExecutionPlan["terms"], b: StakeExecutionPlan["terms"]): boolean {
  return a.kind === b.kind && a.voteAccount === b.voteAccount && a.amountLamports === b.amountLamports &&
    a.rentLamports === b.rentLamports && a.networkFeeLamports === b.networkFeeLamports &&
    a.stakeAccounts.length === b.stakeAccounts.length &&
    a.stakeAccounts.every((x, i) => x.address === b.stakeAccounts[i].address && x.lamports === b.stakeAccounts[i].lamports);
}

export type StakeFlowEvent =
  | { type: "prepare" }
  | { type: "plan"; resolution: StakePlanResolution }
  | { type: "expire" }
  | { type: "approve" }
  | { type: "submitted"; outcome: SubmitOutcome }
  /** The fresh transaction prepared at Approve states different figures: show them, ask again. */
  | { type: "replan"; plan: StakeExecutionPlan }
  | { type: "confirmation"; state: "confirmed" | "failed" | "expired" }
  | { type: "confirm_timeout" }
  | { type: "reset" };

/** May the flow be started again from this failure? Never once a transaction may still land. */
export function stakeOffersRetry(failure: StakeFailureKey | null): boolean {
  // "not_landed" is the one failure AFTER signing that may be retried: the chain has finalized past the
  // transaction's last valid block, so it is certain it can never land.
  return failure === "unavailable" || failure === "expired" || failure === "submit_failed" || failure === "reverted" || failure === "not_landed";
}

/** May the user go back to the review? Only from a request they declined in their own wallet. */
export function stakeOffersReview(failure: StakeFailureKey | null): boolean {
  return failure === "declined";
}

export function reduceStakeFlow(state: StakeFlowState, event: StakeFlowEvent): StakeFlowState {
  switch (event.type) {
    case "prepare":
      if (state.phase === "idle" || (state.phase === "failed" && (stakeOffersRetry(state.failure) || stakeOffersReview(state.failure)))) return { phase: "preparing", plan: null, failure: null, signature: null };
      return state;
    case "plan":
      if (state.phase !== "preparing") return state;
      return event.resolution.ok
        ? { phase: "ready", plan: event.resolution.plan, failure: null, signature: null }
        : { phase: "failed", plan: null, failure: event.resolution.failure, signature: null, ...(event.resolution.availableRaw != null ? { availableRaw: event.resolution.availableRaw } : {}) };
    case "expire":
      // Only an unapproved plan expires here. After approval, whether it lands is the chain's to say.
      return state.phase === "ready" ? { phase: "failed", plan: null, failure: "expired", signature: null } : state;
    case "approve":
      return state.phase === "ready" && state.plan != null ? { ...state, phase: "awaiting_wallet" } : state;
    case "submitted":
      if (state.phase !== "awaiting_wallet") return state;
      if (event.outcome.kind === "submitted") return { ...state, phase: "confirming", signature: event.outcome.signature };
      return { ...state, phase: "failed", failure: event.outcome.kind === "declined" ? "declined" : "submit_failed" };
    case "replan":
      // Only while the wallet has not been asked yet (the refresh happens between the press and the wallet).
      return state.phase === "awaiting_wallet" ? { phase: "ready", plan: event.plan, failure: null, signature: null } : state;
    case "confirmation":
      if (state.phase !== "confirming") return state;
      if (event.state === "confirmed") return { ...state, phase: "confirmed" };
      return { ...state, phase: "failed", failure: event.state === "expired" ? "not_landed" : "reverted" };
    case "confirm_timeout":
      return state.phase === "confirming" ? { ...state, phase: "failed", failure: "confirm_timeout" } : state;
    case "reset":
      return state.phase === "awaiting_wallet" || state.phase === "confirming" ? state : STAKE_FLOW_INITIAL;
  }
}

/** Has anything been sent to the chain? Decides whether closing means "nothing happened". */
export function stakeReachedChain(state: StakeFlowState): boolean {
  return typeof state.signature === "string" && state.signature.length > 0;
}

/**
 * "About 35 hours", "about 2 days", "less than an hour" — how long until the epoch ends, in words a
 * person plans by. An estimate from the slot rate, so it is always "about"; null when unknown.
 */
export function epochEndsInText(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return null;
  const hours = seconds / 3600;
  if (hours < 1) return "less than an hour";
  if (hours < 36) { const h = Math.round(hours); return `about ${h} ${h === 1 ? "hour" : "hours"}`; }
  const days = Math.round((hours / 24) * 2) / 2;
  return `about ${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * "5234567891" lamports → "5.2345": an AMOUNT of SOL for display — four decimals, rounded DOWN (never
 * more than is really there), thousands separated, no trailing zeros. Below 0.0001 SOL the first
 * significant digits are kept instead of showing zero.
 */
export function formatSolAmount(lamports: string): string | null {
  if (!/^[0-9]+$/.test(lamports)) return null;
  const value = BigInt(lamports);
  const digits = value > 0n && value < 100_000n ? 9 : 4;
  const unit = 10n ** BigInt(9 - digits);
  const kept = (value / unit) * unit;
  const whole = (kept / 1_000_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = (kept % 1_000_000_000n).toString().padStart(9, "0").slice(0, digits).replace(/0+$/, "");
  return fraction.length > 0 ? `${whole}.${fraction}` : whole;
}

/* ------------------------------------------------------------------ *
 * Analytics — the same boundary as the swap and lend funnels
 * ------------------------------------------------------------------ */

/** Why terms could not be offered — before anything was approved. */
export type StakeNotOfferedReason = Extract<StakeFailureKey, "unavailable" | "insufficient_sol" | "below_minimum" | "already_unstaking" | "cooling_down" | "locked" | "not_your_stake_account" | "verification_failed" | "expired">;
export type StakeFailedReason = Extract<StakeFailureKey, "submit_failed" | "reverted">;

/**
 * NEVER A PROPERTY: an amount, a balance, a fee, a price, a wallet or stake-account address, or a
 * transaction signature. What may be sent: which action it was, how many stake accounts it named (a
 * count, never which), one of our own failure keys, and a duration.
 */
export type StakeEvent =
  | { name: "stake_confirm_opened"; kind: StakeActionKind }
  | { name: "stake_terms_ready"; kind: StakeActionKind; accounts: number }
  | { name: "stake_approved"; kind: StakeActionKind }
  | { name: "stake_submitted"; kind: StakeActionKind }
  | { name: "stake_confirmed"; kind: StakeActionKind; durationMs: number }
  | { name: "stake_declined"; kind: StakeActionKind }
  | { name: "stake_confirm_timeout"; kind: StakeActionKind }
  | { name: "stake_not_offered"; kind: StakeActionKind; reason: StakeNotOfferedReason }
  | { name: "stake_failed"; kind: StakeActionKind; reason: StakeFailedReason };

export interface StakeTransitionContext {
  kind: StakeActionKind;
  failure: StakeFailureKey | null;
  /** How many stake accounts the prepared transaction acts on. Only read for `ready`. */
  accounts: number;
  sinceApprovalMs: number | null;
  /** This review already reported "opened" / "terms ready": a retry is not a second arrival. */
  alreadyOpened: boolean;
  alreadyReady: boolean;
}

/** The event for one phase change, or null. PURE — driven by the transition, so the funnel cannot drift from the flow. */
export function stakeEventForTransition(previous: StakePhase, next: StakePhase, ctx: StakeTransitionContext): StakeEvent | null {
  if (previous === next) return null;
  const { kind } = ctx;
  switch (next) {
    case "preparing": return ctx.alreadyOpened ? null : { name: "stake_confirm_opened", kind };
    case "ready": return ctx.alreadyReady ? null : { name: "stake_terms_ready", kind, accounts: Math.max(0, Math.trunc(ctx.accounts)) };
    case "awaiting_wallet": return { name: "stake_approved", kind };
    case "confirming": return { name: "stake_submitted", kind };
    case "confirmed": return { name: "stake_confirmed", kind, durationMs: Math.max(0, Math.round(ctx.sinceApprovalMs ?? 0)) };
    case "failed":
      if (ctx.failure == null) return null;
      if (ctx.failure === "declined") return { name: "stake_declined", kind };
      // An expired transaction is counted with the confirmations that did not arrive (no new event name).
      if (ctx.failure === "confirm_timeout" || ctx.failure === "not_landed") return { name: "stake_confirm_timeout", kind };
      if (ctx.failure === "submit_failed" || ctx.failure === "reverted") return { name: "stake_failed", kind, reason: ctx.failure };
      return { name: "stake_not_offered", kind, reason: ctx.failure };
    default: return null;
  }
}
