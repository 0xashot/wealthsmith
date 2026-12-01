/**
 * StakeFlowSection — the confirm step of a native SOL stake, unstake or withdrawal, mounted.
 *
 * It joins the pure flow (stakeFlow) to the four things that touch the outside world — the wallet's
 * address, the plan route, the wallet's sign-and-send, and the confirmation route — and renders the
 * sheet. Mounted when the user presses Stake / Unstake / Withdraw, so the plan's clock starts when
 * they have signalled intent, not while they are still reading the review.
 *
 * WHAT IT NEVER DOES: build, alter or re-sign a transaction. It asks for a plan, checks it
 * (resolveStakePlan), and hands that exact transaction to the wallet once, on an explicit Approve.
 */
import { useContext, useEffect, useReducer, useRef, useState } from "react";
import StakeConfirmSheet from "./StakeConfirmSheet";
import { StakeExecutionSeamContext } from "./stakeExecutionSeam";
import { useWalletStakeSubmitter } from "./useWalletStakeSubmitter";
import { useLendWallet } from "../lend/useLendWallet";
import { SwapFlowEventsContext } from "../swapExecution/swapFlowEvents";
import { fetchStakeExecutionPlan } from "../../suggestions/stakeExecution/stakeExecutionClient";
import type { StakeExecutionPlan, StakeExecutionRequest } from "../../suggestions/stakeExecution/stakeExecutionContracts";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS, fetchConfirmationState } from "../../suggestions/swapExecution/confirmationPolling";
import {
  STAKE_FLOW_INITIAL, formatSolAmount, reduceStakeFlow, resolveStakePlan, sameShownTerms, stakeEventForTransition, stakeReachedChain,
  type StakeFlowState, type StakePhase, type StakePlanContext,
} from "../../suggestions/stakeExecution/stakeFlow";
import { stakeCompleteTitle, stakeFailureCopy, stakeSubpageTitle } from "../../state/approvedCopy";

/** REVIEW SURFACES ONLY: open the step frozen at a given state. Nothing runs, nothing is fetched. */
export type StakeFlowPreset = StakeFlowState;

/** Reported to the host: a transaction was sent, or it landed. The host refreshes the wallet read. */
export type StakeProgress = "sent" | "landed";

export interface StakeStepHeader { title: string; back: "available" | "disabled" | "hidden" }

/**
 * WHAT IS BEING DONE. The amount is given, never typed: a stake's is the suggestion's; an unstake or
 * withdrawal acts on whole stake accounts the user picked, each with its balance as last read.
 */
export type StakeAction =
  | { kind: "stake"; amountLamports: string }
  | { kind: "unstake" | "withdraw"; stakeAccounts: ReadonlyArray<{ address: string; lamports: string }> };

/** The SOL an action names, in lamports — the stake's amount, or the chosen accounts' balances added up. */
export function stakeActionLamports(action: StakeAction): string {
  if (action.kind === "stake") return action.amountLamports;
  return action.stakeAccounts.reduce((sum, a) => sum + (/^[0-9]+$/.test(a.lamports) ? BigInt(a.lamports) : 0n), 0n).toString();
}

export interface StakeFlowSectionProps {
  action: StakeAction;
  actionId: string;
  apyText?: string | null;
  /** Back to the review (only offered while nothing has been sent). */
  onBack: () => void;
  /** Close the whole modal. */
  onClose: () => void;
  onProgress?: (progress: StakeProgress) => void;
  /** The step's header — the same contract as the Kamino step (available / disabled / hidden back). */
  onHeader?: (header: StakeStepHeader) => void;
  preset?: StakeFlowPreset;
  demo?: boolean;
}

export default function StakeFlowSection(props: StakeFlowSectionProps) {
  const { action, actionId, apyText = null, onBack, onClose, onProgress, onHeader, preset, demo = false } = props;
  const kind = action.kind;
  const seam = useContext(StakeExecutionSeamContext);
  const walletSubmit = useWalletStakeSubmitter();
  // The one wallet a plan may be built for — decided in one place, for the review and for this step.
  const walletPublicKey = useLendWallet(seam).publicKey;
  const submit = seam ? seam.submit : walletSubmit;
  const planFetcher = seam?.planFetcher ?? fetchStakeExecutionPlan;
  const confirmationFetcher = seam?.confirmationFetcher ?? fetchConfirmationState;
  // A review surface opens the step frozen at one state. Its Refresh / Try Again is still the real
  // button: pressing it thaws the step, which then runs on the surface's pretend edges.
  const [frozen, setFrozen] = useState(preset != null);

  const [state, dispatch] = useReducer(reduceStakeFlow, preset ?? STAKE_FLOW_INITIAL);

  // Start as soon as the step opens.
  useEffect(() => {
    if (!frozen) dispatch({ type: "prepare" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // PREPARING → ask for a plan, then run the app's own check on it.
  useEffect(() => {
    if (frozen || state.phase !== "preparing") return;
    if (walletPublicKey == null) {
      dispatch({ type: "plan", resolution: { ok: false, failure: "unavailable" } });
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    const request: StakeExecutionRequest = action.kind === "stake"
      ? { actionId, kind: "stake", walletPublicKey, amountLamports: action.amountLamports }
      : { actionId, kind: action.kind, walletPublicKey, stakeAccounts: action.stakeAccounts.map((a) => a.address) };
    void planFetcher(request, { signal: controller.signal }).then((result) => {
      if (cancelled) return;
      const ctx: StakePlanContext = action.kind === "stake"
        ? { kind: "stake", amountLamports: action.amountLamports, walletPublicKey, nowMs: Date.now() }
        : { kind: action.kind, stakeAccounts: action.stakeAccounts.map((a) => a.address), walletPublicKey, nowMs: Date.now() };
      dispatch({ type: "plan", resolution: resolveStakePlan(result, ctx) });
    });
    return () => { cancelled = true; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, frozen]);

  // READY → the plan expires on its own clock if it is not approved in time.
  useEffect(() => {
    if (frozen || state.phase !== "ready" || state.plan == null) return;
    const ms = Math.max(0, Date.parse(state.plan.expiresAt) - Date.now());
    const timer = setTimeout(() => dispatch({ type: "expire" }), ms);
    return () => clearTimeout(timer);
  }, [state.phase, state.plan, frozen]);

  // APPROVE → the wallet is asked exactly once per plan. The ref closes the gap between the press
  // and the reducer's answer, so a double-click cannot reach the wallet twice.
  const sendingRef = useRef(false);
  /** The plan that was actually handed to the wallet — its last valid block tells an expiry from a wait. */
  const sentPlanRef = useRef<StakeExecutionPlan | null>(null);
  const onApprove = () => {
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
      // signed in place of the shown one only if it states EXACTLY the same figures. Different figures are
      // shown first and approved again. If a new one cannot be had, the shown one (still unexpired) is sent.
      let toSend = shown;
      if (wallet != null) {
        const request: StakeExecutionRequest = action.kind === "stake"
          ? { actionId, kind: "stake", walletPublicKey: wallet, amountLamports: action.amountLamports }
          : { actionId, kind: action.kind, walletPublicKey: wallet, stakeAccounts: action.stakeAccounts.map((a) => a.address) };
        const ctx: StakePlanContext = action.kind === "stake"
          ? { kind: "stake", amountLamports: action.amountLamports, walletPublicKey: wallet, nowMs: Date.now() }
          : { kind: action.kind, stakeAccounts: action.stakeAccounts.map((a) => a.address), walletPublicKey: wallet, nowMs: Date.now() };
        const fresh = resolveStakePlan(await planFetcher(request), ctx);
        if (fresh.ok && !sameShownTerms(shown.terms, fresh.plan.terms)) {
          sendingRef.current = false;
          dispatch({ type: "replan", plan: fresh.plan });
          return;
        }
        if (fresh.ok) toSend = fresh.plan;
      }
      sentPlanRef.current = toSend;
      const outcome = await submit(toSend);
      sendingRef.current = false;
      dispatch({ type: "submitted", outcome });
    })();
  };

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
  // the funnel cannot drift from the flow. Never an amount, an address or a signature (see stakeFlow).
  // A frozen review-surface state changes no phase and so reports nothing until it is thawed.
  const emit = useContext(SwapFlowEventsContext);
  const previousPhaseRef = useRef<StakePhase>(state.phase);
  const approvedAtRef = useRef<number | null>(null);
  const arrivedRef = useRef({ opened: false, ready: false });
  useEffect(() => {
    const previous = previousPhaseRef.current;
    previousPhaseRef.current = state.phase;
    if (previous === state.phase) return;
    if (state.phase === "awaiting_wallet") approvedAtRef.current = Date.now();
    const event = stakeEventForTransition(previous, state.phase, {
      kind,
      failure: state.failure,
      accounts: state.plan?.terms.stakeAccounts.length ?? 0,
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

  // Tell the host what happened to the SOL, once per milestone.
  const reportedRef = useRef<StakeProgress | null>(null);
  useEffect(() => {
    if (frozen) return;
    if (state.phase === "confirmed" && reportedRef.current !== "landed") { reportedRef.current = "landed"; onProgress?.("landed"); }
    else if (stakeReachedChain(state) && reportedRef.current == null) { reportedRef.current = "sent"; onProgress?.("sent"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.signature, frozen]);

  // The step's header: the failure's own name when it failed, the ending's when it landed.
  const title = state.phase === "failed" && state.failure ? stakeFailureCopy(kind, state.failure).title
    : state.phase === "confirmed" ? stakeCompleteTitle(kind)
    : stakeSubpageTitle(kind);
  const back: StakeStepHeader["back"] =
    state.phase === "awaiting_wallet" || state.phase === "confirming" ? "disabled"
    : state.phase === "confirmed" || stakeReachedChain(state) ? "hidden"
    : "available";
  useEffect(() => {
    onHeader?.({ title, back });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, back]);

  return (
    <StakeConfirmSheet
      kind={kind}
      phase={state.phase === "idle" ? "preparing" : state.phase}
      availableRaw={state.availableRaw ?? null}
      amountText={`${formatSolAmount(stakeActionLamports(action)) ?? "0"} SOL`}
      accountCount={action.kind === "stake" ? undefined : action.stakeAccounts.length}
      apyText={apyText}
      plan={state.plan}
      failure={state.failure}
      signature={state.signature}
      onApprove={onApprove}
      // Before anything is sent, Cancel returns to the review. After, the only way out is closing.
      onCancel={stakeReachedChain(state) || state.phase === "failed" ? onClose : onBack}
      onRetry={() => { setFrozen(false); dispatch({ type: "prepare" }); }}
      onDone={onClose}
      demo={demo}
    />
  );
}
