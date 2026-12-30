/**
 * LendFlowSection — the confirm step of a Kamino deposit / withdrawal, mounted.
 *
 * It joins the pure flow (lendFlow) to the four things that touch the outside world — the wallet's
 * address, the plan route, the wallet's sign-and-send, and the confirmation route — and renders the
 * sheet. Mounted when the user presses Deposit / Withdraw, so the 25-second plan clock starts when
 * they have signalled intent, not while they are still reading the review.
 *
 * WHAT IT NEVER DOES: build, alter or re-sign a transaction. It asks for a plan, checks it
 * (resolveLendPlan), and hands a checked transaction to the wallet once, on an explicit Approve — the
 * one shown, or one prepared at the press that states the same figures (a transaction lives about half a
 * minute, and a hardware-wallet approval can take that long).
 */
import type { BufferWithdrawSheet } from "../../suggestions/lendExecution/lendReviewModels";
import { demoLendPlan } from "../../suggestions/lendExecution/demoKaminoDeposit";
import { useContext, useEffect, useReducer, useRef, useState } from "react";
import LendConfirmSheet, { formatUsdcTokens } from "./LendConfirmSheet";
import { LendVaultContext, LendVenueContext } from "./lendVenueContext";
import { LendAroundWalletContext, LendExecutionSeamContext } from "./lendExecutionSeam";
import { useWalletLendSubmitter } from "./useWalletLendSubmitter";
import { useLendWallet } from "./useLendWallet";
import { SwapFlowEventsContext } from "../swapExecution/swapFlowEvents";
import { lendEventForTransition } from "../../suggestions/lendExecution/lendEvents";
import { fetchLendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionClient";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS, fetchConfirmationState } from "../../suggestions/swapExecution/confirmationPolling";
import { LEND_FLOW_INITIAL, lendReachedChain, reduceLendFlow, resolveLendPlan, sameShownLendTerms, type LendFailureKey, type LendFlowState , type LendPhase } from "../../suggestions/lendExecution/lendFlow";
import type { LendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionContracts";
import { LEND_WITHDRAW_ALL, type LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { LEND_AWAITING_WALLET, LEND_CANCEL_LABEL, LEND_CONFIRMING, lendCompleteTitle, lendFailureCopy, lendPreparingLabel, LEND_PREPARING, lendSubpageTitle, lendWithdrawAllText } from "../../state/approvedCopy";

/** REVIEW SURFACES ONLY: open the step frozen at a given state. Nothing runs, nothing is fetched. */
export type LendFlowPreset = LendFlowState;

/** Reported to the host: a transaction was sent, or it landed. The host hides the card and refreshes the wallet read. */
export type LendProgress = "sent" | "landed";

/**
 * `inline`: DIRECT mode only — nothing to show as a step yet (preparing, waiting for the wallet, confirming): the
 * host keeps its own screen, locked, and this section is only its footer.
 */
export interface LendStepHeader {
  title: string; back: "available" | "disabled" | "hidden"; inline?: boolean;
  /** Where the header's back control goes, when not to the review (the Safety Buffer move's step 2: its own ending). */
  onBack?: () => void;
}

export interface LendFlowSectionProps {
  kind: LendActionKind;
  actionId: string;
  /** USDC, raw (6 decimals) — or "all" for a withdrawal of the whole position. */
  amountRaw: string;
  /** With "all": the position's value as last read, shown as the amount until the plan states the exact figure. */
  approxAllRaw?: string;
  apyText?: string | null;
  /** Back to the review (only offered while nothing has been sent). */
  onBack: () => void;
  /** Close the whole modal. */
  onClose: () => void;
  onProgress?: (progress: LendProgress) => void;
  /**
   * The step's header: its title, and its back control —
   *   "available" while nothing has been sent (back to the review);
   *   "disabled"  from Approve until the chain answers: shown, greyed, so the header does not jump
   *               and it is plain that going back is not possible right now;
   *   "hidden"    once it has ended on chain (completed, failed, or still pending) — there is nothing to go back to.
   */
  onHeader?: (header: LendStepHeader) => void;
  preset?: LendFlowPreset;
  demo?: boolean;
  /**
   * DIRECT (Ashot, 2026-12-04 — the Portfolio row's Deposit / Withdraw): no "Review Deposit" step. The press
   * prepares and checks the transaction with the button saying so ("Preparing Deposit"), then hands it straight to
   * the wallet; only the ending is shown as a step. One exception: a FIRST Kamino deposit stops on the review,
   * because its one-time account setup (~0.03 SOL) would otherwise be seen first in the wallet.
   */
  direct?: boolean;
  /** Passed to the sheet: a next step offered once this one landed (LendConfirmSheet `followUp`). */
  followUp?: { label: string; note: string; onClick: () => void };
  /** Passed to the sheet: an extra line under an ending that did not complete. */
  endingNote?: string | null;
  /**
   * Told when the step reaches an ending — confirmed (with the plan that landed: what arrived is in it) or failed. Each
   * time it gets there; never for a frozen review-surface state.
   */
  onSettled?: (r: { phase: "confirmed" | "failed"; plan: LendExecutionPlan | null; failure: LendFailureKey | null }) => void;
  /**
   * A deposit refused for "Not enough USDC" is asked for ONCE more after this many ms, before the ending shows. For a
   * deposit made right after a withdrawal landed (the Safety Buffer move): the server's read of the wallet can lag the
   * chain by a moment. Absent: no second ask, as before.
   */
  retryShortfallOnceAfterMs?: number;
  /** Passed to the sheet: the Safety Buffer withdrawal's cards (LendConfirmSheet `bufferSheet`). */
  bufferSheet?: BufferWithdrawSheet;
}

export default function LendFlowSection(props: LendFlowSectionProps) {
  const { kind, actionId, amountRaw, approxAllRaw, apyText = null, onBack, onClose, onProgress, onHeader, preset, demo = false, direct = false, followUp, endingNote = null, onSettled, retryShortfallOnceAfterMs, bufferSheet } = props;
  const seam = useContext(LendExecutionSeamContext);
  // Kamino unless the review above says Jupiter Lend. It picks the route and the rule set — nothing else changes.
  const venue = useContext(LendVenueContext);
  // The Kamino Vault: the vault goes with every request, and the plan is checked against it.
  const vault = useContext(LendVaultContext)?.address;
  const walletSubmit = useWalletLendSubmitter();
  // The one wallet a plan may be built for — decided in one place, for the review and for this step.
  const walletPublicKey = useLendWallet(seam).publicKey;
  const submit = seam ? seam.submit : walletSubmit;
  // The host may stop it before the wallet is asked (the Rebalance card's withdrawal beside a PAXG sale).
  const aroundWallet = useContext(LendAroundWalletContext);
  const planFetcher = seam?.planFetcher ?? fetchLendExecutionPlan;
  const confirmationFetcher = seam?.confirmationFetcher ?? fetchConfirmationState;
  // A review surface opens the step frozen at one state. Its Refresh / Try Again is still the real
  // button: pressing it thaws the step, which then runs on the surface's pretend edges.
  const [frozen, setFrozen] = useState(preset != null);

  const [state, dispatch] = useReducer(reduceLendFlow, preset ?? LEND_FLOW_INITIAL);
  /** retryShortfallOnceAfterMs: whether the one extra ask has been made. */
  const shortfallRetriedRef = useRef(false);
  const [prepareAttempt, setPrepareAttempt] = useState(0);

  // Start as soon as the step opens.
  useEffect(() => {
    if (!frozen) dispatch({ type: "prepare" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // PREPARING → ask for a plan, then run the app's own check on it.
  useEffect(() => {
    if (frozen || state.phase !== "preparing") return;
    // DEMO MODE: pretend terms for exactly what was asked — nothing is fetched, built or sent (no wallet). The step
    // reaches its last screen, where Approve is disabled and says why (Ashot, 2026-12-06).
    if (demo && venue !== "kamino") {
      // There are pretend terms for Kamino only; no other destination is offered in Demo Mode.
      dispatch({ type: "plan", resolution: { ok: false, failure: "unavailable" } });
      return;
    }
    if (demo) {
      dispatch({ type: "plan", resolution: { ok: true, plan: demoLendPlan(kind, amountRaw, { ...(approxAllRaw ? { approxAllRaw } : {}), nowMs: Date.now() }) } });
      return;
    }
    if (walletPublicKey == null) {
      dispatch({ type: "plan", resolution: { ok: false, failure: "unavailable" } });
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    void planFetcher({ venue, actionId, kind, amountRaw, walletPublicKey, vault }, { signal: controller.signal }).then((result) => {
      if (cancelled) return;
      const resolution = resolveLendPlan(result, { venue, kind, amountRaw, walletPublicKey, vault, nowMs: Date.now() });
      // retryShortfallOnceAfterMs: a shortfall may only be the server's read lagging the chain — ask once more, still
      // "preparing", after a short wait (this effect runs again for the next attempt).
      if (!resolution.ok && resolution.failure === "insufficient_balance" && retryShortfallOnceAfterMs != null && !shortfallRetriedRef.current) {
        shortfallRetriedRef.current = true;
        retryTimer = setTimeout(() => setPrepareAttempt((n) => n + 1), retryShortfallOnceAfterMs);
        return;
      }
      dispatch({ type: "plan", resolution });
    });
    return () => { cancelled = true; controller.abort(); if (retryTimer) clearTimeout(retryTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, frozen, prepareAttempt]);

  // READY → the plan expires on its own clock if it is not approved in time.
  useEffect(() => {
    if (frozen || demo || state.phase !== "ready" || state.plan == null) return;
    const ms = Math.max(0, Date.parse(state.plan.expiresAt) - Date.now());
    const timer = setTimeout(() => dispatch({ type: "expire" }), ms);
    return () => clearTimeout(timer);
  }, [state.phase, state.plan, frozen]);

  // APPROVE → the wallet is asked exactly once per plan. The ref closes the gap between the press
  // and the reducer's answer, so a double-click cannot reach the wallet twice.
  const sendingRef = useRef(false);
  /** The plan that was actually handed to the wallet — its last valid block tells an expiry from a wait. */
  const sentPlanRef = useRef<LendExecutionPlan | null>(null);
  /** `justPrepared`: DIRECT mode's automatic approve, seconds after the plan was built and checked — no second fetch. */
  const onApprove = (justPrepared = false) => {
    if (frozen || demo || sendingRef.current || state.phase !== "ready" || state.plan == null || submit == null) return;
    // A plan that has aged out between render and press is not sent.
    if (!(Date.parse(state.plan.expiresAt) > Date.now())) { dispatch({ type: "expire" }); return; }
    sendingRef.current = true;
    const shown = state.plan;
    const wallet = walletPublicKey;
    dispatch({ type: "approve" });
    void (async () => {
      // A FRESH TRANSACTION FOR THE WALLET. A transaction can land only for about 150 blocks after it is
      // prepared — about half a minute — and the one on screen has been ageing while it was read. Signing
      // on a hardware wallet takes time too. So the press prepares a new one, checked the same way; it is
      // signed in place of the shown one only if it states the same figures (sameShownLendTerms). Different
      // figures are shown first and approved again. If a new one cannot be had, the shown one (still
      // unexpired) is sent.
      let toSend = shown;
      if (wallet != null && !justPrepared) {
        const fresh = resolveLendPlan(await planFetcher({ venue, actionId, kind, amountRaw, walletPublicKey: wallet, vault }), { venue, kind, amountRaw, walletPublicKey: wallet, vault, nowMs: Date.now() });
        if (fresh.ok && !sameShownLendTerms(shown.terms, fresh.plan.terms)) {
          sendingRef.current = false;
          dispatch({ type: "replan", plan: fresh.plan });
          return;
        }
        if (fresh.ok) { toSend = fresh.plan; dispatch({ type: "refreshed", plan: fresh.plan }); }
      }
      sentPlanRef.current = toSend;
      const outcome = await (aroundWallet ? aroundWallet(toSend, () => submit(toSend)) : submit(toSend));
      sendingRef.current = false;
      dispatch({ type: "submitted", outcome });
    })();
  };

  // DIRECT → the checked plan goes straight to the wallet, once — unless it opens a Kamino account (shown first).
  const needsReview = state.plan?.terms.firstTimeSetup === true;
  const autoApprovedRef = useRef<LendExecutionPlan | null>(null);
  useEffect(() => {
    if (!direct || frozen || demo || state.phase !== "ready" || state.plan == null || needsReview) return;
    if (autoApprovedRef.current === state.plan) return;
    autoApprovedRef.current = state.plan;
    onApprove(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direct, frozen, demo, state.phase, state.plan]);
  /** DIRECT: nothing to show as a step yet — the host's screen stays, and this section is its busy footer. */
  const inline = direct && !demo && !frozen && (
    state.phase === "idle" || state.phase === "preparing" || state.phase === "awaiting_wallet" || state.phase === "confirming" ||
    (state.phase === "ready" && !needsReview)
  );

  // CONFIRMING → watch the signature until the chain answers or the deadline passes.
  useEffect(() => {
    if (frozen || state.phase !== "confirming" || state.signature == null) return;
    const signature = state.signature;
    const startedAt = Date.now();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (stopped) return;
      const result = await confirmationFetcher(signature, { lastValidBlockHeight: sentPlanRef.current?.lastValidBlockHeight ?? null });
      if (stopped) return;
      if (result.ok && result.state === "confirmed") { dispatch({ type: "confirmation", state: "confirmed" }); return; }
      if (result.ok && result.state === "failed") { dispatch({ type: "confirmation", state: "failed" }); return; }
      // Signed too late: the chain is past the transaction's last valid block and never saw it. A definite
      // ending — nothing moved — instead of "Confirming" until the deadline and then "it may still complete".
      if (result.ok && result.state === "expired") { dispatch({ type: "confirmation", state: "expired" }); return; }
      if (Date.now() - startedAt >= CONFIRMATION_DEADLINE_MS) { dispatch({ type: "confirm_timeout" }); return; }
      timer = setTimeout(() => void tick(), CONFIRMATION_POLL_INTERVAL_MS);
    };
    void tick();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.signature, frozen]);

  // ANALYTICS. One event per phase change, built by a pure function from the transition itself, so
  // the funnel cannot drift from the flow. Sent to the host's receiver when it provides one; never
  // an amount, an address or a signature (see lendEvents). A frozen review-surface state changes no
  // phase and so reports nothing until it is thawed.
  const emit = useContext(SwapFlowEventsContext);
  const previousPhaseRef = useRef<LendPhase>(state.phase);
  const approvedAtRef = useRef<number | null>(null);
  const arrivedRef = useRef({ opened: false, ready: false });
  useEffect(() => {
    const previous = previousPhaseRef.current;
    previousPhaseRef.current = state.phase;
    if (previous === state.phase) return;
    if (state.phase === "awaiting_wallet") approvedAtRef.current = Date.now();
    const event = lendEventForTransition(previous, state.phase, {
      kind,
      venue,
      failure: state.failure,
      firstTimeSetup: state.plan?.terms.firstTimeSetup === true,
      sinceApprovalMs: approvedAtRef.current == null ? null : Date.now() - approvedAtRef.current,
      alreadyOpened: arrivedRef.current.opened,
      alreadyReady: arrivedRef.current.ready,
    });
    // Recorded whether or not anyone is listening, so a receiver that appears later is not told twice.
    if (state.phase === "preparing") arrivedRef.current.opened = true;
    if (state.phase === "ready") arrivedRef.current.ready = true;
    if (event && emit) emit(event);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.failure]);

  // Tell the host what happened to the money, once per milestone.
  const reportedRef = useRef<LendProgress | null>(null);
  useEffect(() => {
    if (frozen) return;
    if (state.phase === "confirmed" && reportedRef.current !== "landed") { reportedRef.current = "landed"; onProgress?.("landed"); }
    else if (lendReachedChain(state) && reportedRef.current == null) { reportedRef.current = "sent"; onProgress?.("sent"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.signature, frozen]);

  // Tell the host the step reached an ending (each time it does).
  useEffect(() => {
    if (frozen || !onSettled) return;
    if (state.phase === "confirmed") onSettled({ phase: "confirmed", plan: state.plan, failure: null });
    else if (state.phase === "failed") onSettled({ phase: "failed", plan: state.plan, failure: state.failure });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, frozen]);

  // The step's header: the failure's own name when it failed, "… Completed" when it landed.
  const title = state.phase === "failed" && state.failure ? lendFailureCopy(kind, state.failure).title
    : state.phase === "confirmed" ? lendCompleteTitle(kind)
    : lendSubpageTitle(kind);
  const back: LendStepHeader["back"] =
    state.phase === "awaiting_wallet" || state.phase === "confirming" ? "disabled"
    : state.phase === "confirmed" || lendReachedChain(state) ? "hidden"
    : "available";
  useEffect(() => {
    onHeader?.({ title, back, ...(inline ? { inline: true } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, back, inline]);

  if (inline) {
    // The button says what is happening; Cancel stays visible — usable only while nothing has gone to the wallet.
    const busyText = state.phase === "awaiting_wallet" ? LEND_AWAITING_WALLET : state.phase === "confirming" ? LEND_CONFIRMING : (bufferSheet ? LEND_PREPARING : lendPreparingLabel(kind)); // the Safety Buffer withdrawal: "Preparing Transaction" (owner, 2026-12-17)
    const canCancel = state.phase === "idle" || state.phase === "preparing";
    return (
      <div className="review-modal__footer review-modal__footer--actions">
        <button type="button" className="review-modal__tertiary-action" disabled={!canCancel} onClick={canCancel ? onBack : undefined}>{LEND_CANCEL_LABEL}</button>
        <button type="button" className="review-modal__primary-action review-modal__primary-action--busy" aria-disabled="true" onClick={(e) => e.preventDefault()}>
          <span className="swap-confirm__spinner" aria-hidden="true" />
          <span role="status" aria-live="polite">{busyText}</span>
        </button>
      </div>
    );
  }

  return (
    <LendConfirmSheet
      kind={kind}
      phase={state.phase === "idle" ? "preparing" : state.phase}
      availableRaw={state.availableRaw ?? null}
      amountText={amountRaw === LEND_WITHDRAW_ALL ? lendWithdrawAllText(formatUsdcTokens(approxAllRaw ?? "0")) : `${formatUsdcTokens(amountRaw)} USDC`}
      apyText={apyText}
      plan={state.plan}
      failure={state.failure}
      signature={state.signature}
      onApprove={() => onApprove()}
      // Before anything is sent, Cancel returns to the review. After, the only way out is closing.
      onCancel={lendReachedChain(state) || state.phase === "failed" ? onClose : onBack}
      onRetry={() => { setFrozen(false); dispatch({ type: "prepare" }); }}
      onDone={onClose}
      demo={demo}
      followUp={followUp}
      endingNote={endingNote}
      bufferSheet={bufferSheet}
    />
  );
}
