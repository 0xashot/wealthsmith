/**
 * lendFlow — the in-app Kamino deposit / withdraw flow as a PURE state machine, plus the app's own
 * check of a plan before the wallet is asked to sign.
 *
 *   idle → preparing → ready → awaiting_wallet → confirming → confirmed
 *                 ↘ failed      ↘ failed (expired)   ↘ failed        ↘ failed
 *
 * Rules the reducer enforces, whatever the UI does:
 *   • a plan is approvable only after resolveLendPlan accepted it;
 *   • a transaction is sent at most once per plan — "approve" is honoured only from `ready`;
 *   • once a transaction is in flight nothing restarts the flow, and after a confirmation timeout
 *     nothing ever does: it may still land, and a second deposit must be a fresh decision.
 */
import { POSITION_IDENTITY } from "../klendDirectLendingPosition";
import type { SubmitOutcome } from "../swapExecution/submitResolution";
import { LEND_WITHDRAW_ALL, U64_MAX, decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, verifyKaminoLendTransaction, type LendActionKind } from "./kaminoLendVerification";
import { LEND_DEPOSIT_ROUNDING_RAW, LEND_WITHDRAW_TOLERANCE_BPS, judgeLendEffect, type LendExecutionPlan, type LendVenueId } from "./lendExecutionContracts";
import { JUPITER_LEND_USDC_ACCOUNTS, verifyJupiterLendTransaction } from "./jupiterLendVerification";
import { judgeJupiterLendEffect } from "./jupiterLendContracts";
import { KAMINO_VAULT_USDC_MINT, deriveKaminoVaultIdentity, verifyKaminoVaultTransaction } from "./kaminoVaultVerification";
import { judgeKaminoVaultEffect } from "./kaminoVaultContracts";
import type { LendExecutionClientResult } from "./lendExecutionClient";

export type LendPhase = "idle" | "preparing" | "ready" | "awaiting_wallet" | "confirming" | "confirmed" | "failed";

export type LendFailureKey =
  | "unavailable" | "insufficient_balance" | "insufficient_sol" | "no_position" | "verification_failed"
  | "expired" | "declined" | "submit_failed" | "reverted" | "confirm_timeout"
  /** Signed and handed to the network, but too late: it expired without landing. Nothing moved. */
  | "not_landed";

export interface LendFlowState {
  phase: LendPhase;
  plan: LendExecutionPlan | null;
  failure: LendFailureKey | null;
  signature: string | null;
  /**
   * When known, what the wallet held when the deposit was refused for a shortfall: USDC (raw) with
   * `insufficient_balance`, SOL (lamports) with `insufficient_sol`.
   */
  availableRaw?: string | null;
}

export const LEND_FLOW_INITIAL: LendFlowState = { phase: "idle", plan: null, failure: null, signature: null };

export type LendPlanResolution = { ok: true; plan: LendExecutionPlan } | { ok: false; failure: LendFailureKey; availableRaw?: string };

export interface LendPlanContext {
  /** Absent = Kamino. */
  venue?: LendVenueId;
  /** KAMINO VAULT ONLY: the vault the user acted on. */
  vault?: string;
  kind: LendActionKind;
  /** USDC raw, or "all" for a withdrawal of the whole position. */
  amountRaw: string;
  walletPublicKey: string;
  nowMs: number;
}

/**
 * THE APP'S OWN CHECK. The server already verified and simulated the plan; this assumes it may be
 * wrong anyway. A plan is accepted only if it is for what was asked, its transaction passes the
 * rule set on its own bytes, and every figure it states agrees with every other.
 */
export function resolveLendPlan(result: LendExecutionClientResult, ctx: LendPlanContext): LendPlanResolution {
  if (!result.ok) {
    if (result.error === "insufficient_balance" || result.error === "insufficient_sol") return result.availableRaw != null ? { ok: false, failure: result.error, availableRaw: result.availableRaw } : { ok: false, failure: result.error };
    if (result.error === "no_position") return { ok: false, failure: result.error };
    if (result.error === "invalid_plan" || result.error === "forbidden_field_in_plan") return { ok: false, failure: "verification_failed" };
    return { ok: false, failure: "unavailable" };
  }
  const bad: LendPlanResolution = { ok: false, failure: "verification_failed" };
  const plan = result.plan;
  const t = plan.terms;
  if ((ctx.venue ?? "kamino") === "jupiter_lend") return resolveJupiterLendPlan(plan, ctx);
  if (ctx.venue === "kamino_vault") return resolveKaminoVaultPlan(plan, ctx);
  // 1. It is the plan that was asked for.
  const all = ctx.kind === "withdraw" && ctx.amountRaw === LEND_WITHDRAW_ALL;
  if (t.kind !== ctx.kind || t.providerId !== "kamino" || t.assetMint !== POSITION_IDENTITY.liquidityMint || t.withdrawAll !== all) return bad;
  // A stated amount must be the one asked for. "Everything" has no number to match: the plan states
  // what the simulation saw arrive, and that figure — checked below — is what the user approves.
  if (all ? t.amountRaw !== plan.verification.simulatedAssetDeltaRaw : t.amountRaw !== ctx.amountRaw) return bad;
  // 2. It has not already expired.
  if (!(Date.parse(plan.expiresAt) > ctx.nowMs)) return { ok: false, failure: "expired" };
  // 3. Its transaction passes the rule set — one signer, one approved destination, the exact amount.
  const structure = verifyKaminoLendTransaction(plan.unsignedTransaction, { kind: ctx.kind, walletPublicKey: ctx.walletPublicKey, amountRaw: ctx.amountRaw });
  if (!structure.ok || structure.firstTimeSetup !== t.firstTimeSetup) return bad;
  // 4. The figures it states are possible and agree with each other and with the transaction.
  let amount: bigint, delta: bigint, solCost: bigint, fee: bigint, rent: bigint;
  try {
    amount = BigInt(t.amountRaw); delta = BigInt(plan.verification.simulatedAssetDeltaRaw);
    solCost = BigInt(t.solCostLamports); fee = BigInt(t.networkFeeLamports); rent = BigInt(t.accountRentLamports);
  } catch {
    return bad;
  }
  if (plan.verification.simulatedSolCostLamports !== t.solCostLamports) return bad;
  if (judgeLendEffect({ kind: ctx.kind, amountRaw: amount, firstTimeSetup: t.firstTimeSetup, all }, delta, solCost) != null) return bad;
  const decoded = decodeKaminoLendTransaction(plan.unsignedTransaction);
  const feeFromTransaction = decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null;
  // Rent below zero is SOL coming back — only a withdrawal of everything does that (judged above).
  if (feeFromTransaction == null || fee !== feeFromTransaction || (rent < 0n && !all) || fee + rent !== solCost) return bad;
  return { ok: true, plan };
}

/**
 * THE APP'S OWN CHECK of a JUPITER LEND plan — the same four questions as for Kamino, with Jupiter's rule set and
 * figures: it is what was asked; it has not expired; its transaction is exactly the one known instruction for this
 * wallet and amount; and every figure it states (USDC, jlUSDC, SOL, fee, rent) is possible and agrees with the rest.
 */
function resolveJupiterLendPlan(plan: LendExecutionPlan, ctx: LendPlanContext): LendPlanResolution {
  const bad: LendPlanResolution = { ok: false, failure: "verification_failed" };
  const t = plan.terms;
  const all = ctx.kind === "withdraw" && ctx.amountRaw === LEND_WITHDRAW_ALL;
  if (t.kind !== ctx.kind || t.providerId !== "jupiter_lend" || t.assetMint !== JUPITER_LEND_USDC_ACCOUNTS.mint || t.shareMint !== JUPITER_LEND_USDC_ACCOUNTS.fTokenMint) return bad;
  if (t.withdrawAll !== all || t.firstTimeSetup !== false) return bad;
  if (all ? t.amountRaw !== plan.verification.simulatedAssetDeltaRaw : t.amountRaw !== ctx.amountRaw) return bad;
  if (!(Date.parse(plan.expiresAt) > ctx.nowMs)) return { ok: false, failure: "expired" };
  const structure = verifyJupiterLendTransaction(plan.unsignedTransaction, { kind: ctx.kind, walletPublicKey: ctx.walletPublicKey, amountRaw: ctx.amountRaw });
  if (!structure.ok) return bad;
  let amount: bigint, usdcDelta: bigint, shareDelta: bigint, solCost: bigint, fee: bigint, rent: bigint;
  try {
    amount = all ? 0n : BigInt(t.amountRaw); usdcDelta = BigInt(plan.verification.simulatedAssetDeltaRaw); shareDelta = BigInt(t.shareDeltaRaw ?? "x");
    solCost = BigInt(t.solCostLamports); fee = BigInt(t.networkFeeLamports); rent = BigInt(t.accountRentLamports);
  } catch {
    return bad;
  }
  if (plan.verification.simulatedSolCostLamports !== t.solCostLamports) return bad;
  // What the wallet held before is not ours to know here; "everything" is held to: every jlUSDC stated as burned
  // came back as at least that many USDC. The server checked it against the balance itself.
  if (judgeJupiterLendEffect({ kind: ctx.kind, amountRaw: amount, all, shareBalanceBeforeRaw: all ? -shareDelta : 0n }, usdcDelta, shareDelta, solCost) != null) return bad;
  const decoded = decodeKaminoLendTransaction(plan.unsignedTransaction);
  const feeFromTransaction = decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null;
  // SOL never comes back from a Jupiter Lend action: rent is zero, or one token account's.
  if (feeFromTransaction == null || fee !== feeFromTransaction || rent < 0n || fee + rent !== solCost) return bad;
  return { ok: true, plan };
}

/**
 * THE APP'S OWN CHECK of a KAMINO VAULT plan — the same four questions, with the vault's rule set and figures: it
 * is what was asked; it has not expired; its transaction is the vault's known instructions for this wallet and
 * amount, on the pinned vault and farm; and every figure it states (USDC, shares, SOL, fee, rent) is possible and
 * agrees with the rest.
 */
function resolveKaminoVaultPlan(plan: LendExecutionPlan, ctx: LendPlanContext): LendPlanResolution {
  const bad: LendPlanResolution = { ok: false, failure: "verification_failed" };
  const t = plan.terms;
  const all = ctx.kind === "withdraw" && ctx.amountRaw === LEND_WITHDRAW_ALL;
  // The vault asked about — its own derived addresses, with the farm and lookup table the plan says its state names.
  // Those two are the one thing taken from the server; everything the farm steps touch is derived from the farm.
  if (ctx.vault == null || t.vaultAddress !== ctx.vault) return bad;
  const vault = deriveKaminoVaultIdentity(ctx.vault, t.vaultFarm ?? null, t.vaultLookupTable ?? null);
  if (vault == null) return bad;
  if (t.kind !== ctx.kind || t.providerId !== "kamino_vault" || t.assetMint !== KAMINO_VAULT_USDC_MINT || t.shareMint !== vault.sharesMint) return bad;
  if (t.withdrawAll !== all || t.firstTimeSetup !== false) return bad;
  if (all ? t.amountRaw !== plan.verification.simulatedAssetDeltaRaw : t.amountRaw !== ctx.amountRaw) return bad;
  if (!(Date.parse(plan.expiresAt) > ctx.nowMs)) return { ok: false, failure: "expired" };
  const structure = verifyKaminoVaultTransaction(plan.unsignedTransaction, { kind: ctx.kind, walletPublicKey: ctx.walletPublicKey, amountRaw: ctx.amountRaw }, vault);
  if (!structure.ok) return bad;
  let amount: bigint, usdcDelta: bigint, shareDelta: bigint, solCost: bigint, fee: bigint, rent: bigint;
  try {
    amount = all ? 0n : BigInt(t.amountRaw); usdcDelta = BigInt(plan.verification.simulatedAssetDeltaRaw); shareDelta = BigInt(t.shareDeltaRaw ?? "x");
    solCost = BigInt(t.solCostLamports); fee = BigInt(t.networkFeeLamports); rent = BigInt(t.accountRentLamports);
  } catch {
    return bad;
  }
  if (plan.verification.simulatedSolCostLamports !== t.solCostLamports) return bad;
  // A withdrawal burns the shares its instructions name — the transaction and the figure must say the same. (Only a
  // withdrawal of everything by the program's own sentinel names no number; there, every share held is judged below.)
  if (ctx.kind === "withdraw" && structure.sharesRaw !== U64_MAX.toString() && structure.sharesRaw !== (-shareDelta).toString()) return bad;
  // What the wallet held before is not ours to know here; "everything" is held to: every share stated as gone came
  // back as at least that many USDC. The server checked it against the balance itself.
  if (judgeKaminoVaultEffect({ kind: ctx.kind, amountRaw: amount, all, opensFarmAccount: structure.opensFarmAccount, shareBalanceBeforeRaw: all ? -shareDelta : 0n }, usdcDelta, shareDelta, solCost) != null) return bad;
  const decoded = decodeKaminoLendTransaction(plan.unsignedTransaction);
  const feeFromTransaction = decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null;
  // Rent below zero is SOL coming back — only a withdrawal of everything does that (the closed share account).
  if (feeFromTransaction == null || fee !== feeFromTransaction || (rent < 0n && !all) || fee + rent !== solCost) return bad;
  return { ok: true, plan };
}

/**
 * PURE. Does a freshly prepared plan state exactly what the user was shown on the confirm step — what,
 * where, how much, and every SOL figure? If so it can be signed in place of the one shown; if not, the
 * new figures are shown first. (The SOL price is display-only and is not compared.)
 *
 * ONE ALLOWANCE: a withdrawal of EVERYTHING. Its amount is the position's value, which grows every
 * second, so a fresh plan never states the same raw figure. It is accepted when it is NOT LESS than the
 * one shown and within the same tolerance a withdrawal is allowed on chain — otherwise Approve could
 * never be answered.
 */
export function sameShownLendTerms(a: LendExecutionPlan["terms"], b: LendExecutionPlan["terms"]): boolean {
  if (a.kind !== b.kind || a.providerId !== b.providerId || a.assetMint !== b.assetMint || a.withdrawAll !== b.withdrawAll || a.firstTimeSetup !== b.firstTimeSetup) return false;
  // The same vault (Kamino Vault plans; absent on the others, so equal there).
  if (a.vaultAddress !== b.vaultAddress) return false;
  if (a.solCostLamports !== b.solCostLamports || a.networkFeeLamports !== b.networkFeeLamports || a.accountRentLamports !== b.accountRentLamports) return false;
  if (!a.withdrawAll) return a.amountRaw === b.amountRaw;
  if (!/^[0-9]+$/.test(a.amountRaw) || !/^[0-9]+$/.test(b.amountRaw)) return false;
  const shown = BigInt(a.amountRaw), fresh = BigInt(b.amountRaw);
  return fresh >= shown && fresh - shown <= (shown * LEND_WITHDRAW_TOLERANCE_BPS) / 10_000n + 2n;
}

export type LendFlowEvent =
  | { type: "prepare" }
  | { type: "plan"; resolution: LendPlanResolution }
  | { type: "expire" }
  | { type: "approve" }
  | { type: "submitted"; outcome: SubmitOutcome }
  /** The fresh transaction prepared at Approve states different figures: show them, ask again. */
  | { type: "replan"; plan: LendExecutionPlan }
  /** The fresh transaction prepared at Approve states the same figures: it is the one the wallet signs. */
  | { type: "refreshed"; plan: LendExecutionPlan }
  | { type: "confirmation"; state: "confirmed" | "failed" | "expired" }
  | { type: "confirm_timeout" }
  | { type: "reset" };

/** May the flow be started again from this failure? Never once a transaction may still land. */
export function lendOffersRetry(failure: LendFailureKey | null): boolean {
  // "not_landed" is the one failure AFTER signing that may be retried: the chain has finalized past the
  // transaction's last valid block, so it is certain it can never land.
  return failure === "unavailable" || failure === "expired" || failure === "submit_failed" || failure === "reverted" || failure === "not_landed";
}

/**
 * May the user go BACK TO THE REVIEW from this ending? Only from a request they declined in their own
 * wallet: nothing failed and nothing was sent, so there is nothing to "try again" — but they may want
 * to look at the terms once more and decide differently. It prepares fresh terms, exactly as the first
 * time, and asks for nothing until Approve is pressed again.
 */
export function lendOffersReview(failure: LendFailureKey | null): boolean {
  return failure === "declined";
}

export function reduceLendFlow(state: LendFlowState, event: LendFlowEvent): LendFlowState {
  switch (event.type) {
    case "prepare":
      if (state.phase === "idle" || (state.phase === "failed" && (lendOffersRetry(state.failure) || lendOffersReview(state.failure)))) return { phase: "preparing", plan: null, failure: null, signature: null };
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
    case "refreshed":
      // The plan the wallet signs replaces the one shown — same figures, a newer transaction. Its last valid
      // block is the one the confirmation check needs, and its simulation is what the completed screen states.
      return state.phase === "awaiting_wallet" && state.signature == null ? { ...state, plan: event.plan } : state;
    case "confirmation":
      if (state.phase !== "confirming") return state;
      if (event.state === "confirmed") return { ...state, phase: "confirmed" };
      return { ...state, phase: "failed", failure: event.state === "expired" ? "not_landed" : "reverted" };
    case "confirm_timeout":
      return state.phase === "confirming" ? { ...state, phase: "failed", failure: "confirm_timeout" } : state;
    case "reset":
      return state.phase === "awaiting_wallet" || state.phase === "confirming" ? state : LEND_FLOW_INITIAL;
  }
}

/**
 * What the review's footer offers BEFORE the confirm step is open.
 *
 *   continue        — Deposit / Withdraw: opens the confirm step.
 *   relink          — the same button, working: the press reopens the wallet link and carries on.
 *                     A page refresh closes the link while the session stays signed in, so a greyed
 *                     button under a header naming the wallet would be true and useless.
 *   reconnect       — Reconnect Wallet: reopening was tried and did not produce a usable wallet. It
 *                     tries again and does NOT carry on into the step by itself.
 *   connect_wallet  — no wallet is known here to reconnect to: the app's own Connect Wallet dialog.
 *   unavailable     — nothing can be offered: Cancel alone.
 */
export type LendEntry = "continue" | "relink" | "reconnect" | "connect_wallet" | "unavailable";

/** PURE. A demo has no wallet and needs none: it always reaches the step. */
export function deriveLendEntry(input: {
  demo: boolean;
  /** A usable wallet link is open. */
  walletReady: boolean;
  /** A wallet is known for this session and installed here, so its link can be reopened. */
  canReconnect: boolean;
  /** Reopening was tried and did not produce a usable wallet. */
  reconnectFailed: boolean;
  /** The host can open the Connect Wallet dialog. */
  canChooseWallet: boolean;
}): LendEntry {
  const ready = input.demo || input.walletReady;
  if (!ready && !input.canReconnect) return input.canChooseWallet ? "connect_wallet" : "unavailable";
  if (!ready && input.reconnectFailed) return "reconnect";
  return ready ? "continue" : "relink";
}

/** Has anything been sent to the chain? Decides whether closing means "nothing happened". */
export function lendReachedChain(state: LendFlowState): boolean {
  return typeof state.signature === "string" && state.signature.length > 0;
}

/**
 * A SOL figure in dollars, or null when there is no price to say it with. `lamports` is unsigned
 * digits (the caller strips the sign of a refund). Display only — a float is fine here, and is never
 * fed back into anything that is checked.
 */
export function lamportsToUsd(lamports: string, solPriceUsd: number | null | undefined): number | null {
  if (!/^[0-9]+$/.test(lamports) || typeof solPriceUsd !== "number" || !Number.isFinite(solPriceUsd) || !(solPriceUsd > 0)) return null;
  return (Number(BigInt(lamports)) / 1_000_000_000) * solPriceUsd;
}

/**
 * "29789120" lamports → "0.0298": rounded to the nearest at 4 decimals, or further for a figure that
 * small ("15000" → "0.000015"). Rounded, not truncated — a cost shown lower than it is would be wrong
 * in the one direction that matters. No trailing zeros.
 */
export function formatSolFromLamports(lamports: string): string | null {
  if (!/^[0-9]+$/.test(lamports)) return null;
  const value = BigInt(lamports);
  const fractionOf = (v: bigint) => (v % 1_000_000_000n).toString().padStart(9, "0");
  const firstSignificant = fractionOf(value).search(/[1-9]/);
  const digits = firstSignificant === -1 ? 4 : Math.min(9, Math.max(4, firstSignificant + 3));
  const unit = 10n ** BigInt(9 - digits);
  const rounded = ((value + unit / 2n) / unit) * unit;
  const whole = (rounded / 1_000_000_000n).toString();
  const kept = fractionOf(rounded).slice(0, digits).replace(/0+$/, "");
  return kept.length > 0 ? `${whole}.${kept}` : whole;
}

/**
 * The USDC figure a completed deposit or withdrawal shows: what was asked, when what moved differs from it only by
 * Kamino's rounding (at most LEND_DEPOSIT_ROUNDING_RAW either way); otherwise exactly what moved. A withdrawal of
 * everything has no "asked" — it always shows what arrived.
 */
export function lendSettledDisplayRaw(plan: Pick<LendExecutionPlan, "terms" | "verification">): string {
  const moved = plan.verification.simulatedAssetDeltaRaw.replace(/^-/, "");
  const asked = plan.terms.amountRaw;
  if (plan.terms.withdrawAll || !/^[0-9]+$/.test(moved) || !/^[0-9]+$/.test(asked)) return moved;
  const gap = BigInt(asked) - BigInt(moved);
  return (gap < 0n ? -gap : gap) <= LEND_DEPOSIT_ROUNDING_RAW ? asked : moved;
}
