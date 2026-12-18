/**
 * JupStakeFlow — the steps of Add, Unstake, Cancel Unstaking and Withdraw on staked JUP AFTER the first screen
 * (2026-12-17; jupStakeContracts). Used by the row's dialog (JupStakeActionModal).
 *
 *   useJupStakeFlow — the state and the actions: ask our server for the plan and check it here (checkJupStakePlan),
 *                     Approve, Try Again, back to the first screen. Reports each step to the host's analytics receiver
 *                     (jupStakeEvents) — never an amount, a date or an address.
 *   JupStakeSteps   — what each step shows: the review, then the ending — completed (with Solscan), declined (Close, or
 *                     back to the review), not sent or expired (Try Again), didn't go through, or still confirming.
 *
 * APPROVE ALWAYS ASKS FOR A FRESH PLAN (as native staking does): a transaction can land for only about half a minute after
 * it is prepared. The same terms go to the wallet; other terms are shown first (resolveJupStakeApproval). The unlock
 * time, which moves with every plan, is not one of the terms. The wallet signs and sends; WealthSmith never signs. Demo
 * Mode: Approve is disabled.
 *
 * ALIGNED WITH SOL STAKING (2026-12-18): the staked-SOL dialogs' words for the review, the busy button ("Waiting for
 * Wallet", "Confirming", visible, with no Cancel once the wallet has been asked), the venue ("From — Jupiter"), the ready
 * time ("In about 7 days"), and every ending's title and text (stakeCompleteTitle, stakeFailureCopy); the back control is
 * hidden once anything reached the chain. STAKE MORE JUP IS DIRECT, as Stake More SOL (Ashot 2026-12-05, "the same as
 * Kamino"): no review step — the press prepares and checks the plan, then Approve runs by itself (the fresh plan and its
 * check included) with the first screen locked and the button saying what is happening; only the ending is a step. A plan
 * refused stops on the first screen with its notice; figures that changed stop on the review, with its banner, to be
 * approved by hand.
 */
import { useContext, useEffect, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import externalLinkUrl from "../../../../assets/icons/ui/external-link.svg";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter from "../ModalActionsFooter";
import { resolveTokenIcon } from "../../state/iconRegistry";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import { resolveProtocolIcon } from "../../state/iconRegistry";
import { useJupStakeSeam } from "./jupStakeSeam";
import { JUP_STAKE_MANAGE_URL } from "../../wallet/jupStake";
import type { JupStakeIdentity, WalletPosition } from "../../wallet/walletPosition";
import { SwapFlowEventsContext } from "../swapExecution/swapFlowEvents";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd, solscanTransactionUrl } from "../swapExecution/swapConfirmPresentation";
import { epochEndsInText } from "../../suggestions/stakeExecution/stakeFlow";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import { parseUsdcInput } from "../../suggestions/lendExecution/lendAmountEntry";
import type { JupStakeAction, JupStakePlan, JupStakeRequest } from "../../suggestions/jupStakeExecution/jupStakeContracts";
import {
  formatJup, formatJupExact, jupStakeDay, jupStakeShownOf, jupStakeSolBeyondFee, resolveJupStakeApproval, resolveJupStakePlan, type JupStakeClientError,
} from "../../suggestions/jupStakeExecution/jupStakeApi";
import { jupStakeEventForTransition, type JupStakeNotOfferedReason, type JupStakePhaseKind } from "../../suggestions/jupStakeExecution/jupStakeEvents";
import {
  HUBBLE_DEMO_APPROVE_DISABLED, HUBBLE_NO_WALLET, HUBBLE_STILL_CONFIRMING,
  JUP_STAKE_ACTION_TITLE, JUP_STAKE_AFTER_LABEL, JUP_STAKE_AMOUNT_LABEL, JUP_STAKE_CANCEL_DONE_BODY, JUP_STAKE_CANCEL_NOT_DONE_TITLE, JUP_STAKE_CHAIN_FAILED,
  JUP_STAKE_CHANGED_NOTICE, JUP_STAKE_DONE_LABEL, JUP_STAKE_DONE_TITLE, JUP_STAKE_PLAN_NOTICE, JUP_STAKE_READY_LABEL,
  JUP_STAKE_REVIEW_TITLE, JUP_STAKE_SITE_LINK, JUP_STAKE_SOL_DEPOSIT_LABEL, JUP_STAKE_SOL_RETURNED_LABEL, JUP_STAKE_WAIT_ENDS_LABEL, JUP_STAKE_WITHDRAW_DONE_BODY, LEND_APPROVE_LABEL,
  LEND_AWAITING_WALLET, LEND_CANCEL_LABEL, LEND_CLOSE_LABEL, LEND_CONFIRMING, LEND_DONE_LABEL, LEND_NETWORK_FEE_LABEL, LEND_PREPARING, LEND_RETRY_LABEL, LEND_VIEW_TRANSACTION,
  WALLET_DECLINED_DESC, jupStakeAddDoneBody, jupStakeAlsoPartial, jupStakeAround, jupStakeNewTabName, jupStakePreparingLabel, jupStakeUnstakeDoneBody,
  jupStakeUnstakeDoneBodyWithPartial, stakeEpochValue, stakeFailureCopy, stakeVenueLabel, stakeVenueValue, type JupStakeNoticeKey, type StakeCopyKind,
  type StakeFailureCopyKey,
} from "../../state/approvedCopy";

const JUP_ICON = "assets/icons/token/jup.svg";
/** The staked-SOL words an action borrows: Stake More is SOL's "stake"; Cancel Unstaking stakes again. */
const copyKind = (action: JupStakeAction): StakeCopyKind => (action === "add" || action === "cancel_unstake" ? "stake" : action);
/** Which of SOL's endings (stakeFailureCopy) each of ours is. */
const FAILURE: Partial<Record<JupStakePhaseKind, StakeFailureCopyKey>> = {
  declined: "declined", send_failed: "submit_failed", chain_failed: "reverted", expired: "not_landed", pending: "confirm_timeout",
};
/** "In about 7 days" — when an unstake started now is ready (SOL's stakeEpochValue wording); the day as read without it. */
export const jupStakeReadyValue = (waitSeconds: number, unlockAt: number | null): string => {
  const about = epochEndsInText(waitSeconds);
  return about ? stakeEpochValue(about) : unlockAt != null ? jupStakeAround(jupStakeDay(unlockAt)) : "—";
};
const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A staked-JUP row with its stake (jupStake). */
export type JupStakeRow = WalletPosition & { jupStake: JupStakeIdentity };
/** Cancel Unstaking's dialog is left with "Close": a "Cancel" beside "Cancel Unstaking" would be a riddle. */
export const jupStakeLeaveLabel = (action: JupStakeAction): string => (action === "cancel_unstake" ? "Close" : LEND_CANCEL_LABEL);

type Stop = JupStakeNotOfferedReason;
export interface JupStakeNotice { heading: string; body: string; site?: boolean }
const noticeOf = (error: Stop): JupStakeNotice => {
  if (error === "no_wallet") return HUBBLE_NO_WALLET;
  const key: JupStakeNoticeKey = error === "invalid_plan" ? "check_failed" : error === "rejected_request" || error === "aborted" ? "unavailable" : error;
  return JUP_STAKE_PLAN_NOTICE[key];
};

/** One sentence with one of its phrases as the link (opens in a new tab). */
export function LinkedLine({ text, phrase, href }: { text: string; phrase: string; href: string }) {
  const at = text.indexOf(phrase);
  return (
    <p className="modal__intro jup-stake__line">
      {text.slice(0, at)}
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={jupStakeNewTabName(phrase)}>{phrase}</a>
      {text.slice(at + phrase.length)}
    </p>
  );
}
/** A banner's link, under its text. */
/**
 * A banner's way to Jupiter: the SECONDARY button the DCA review's "Buy USDC on MoonPay" banner uses (owner, 2026-12-18:
 * "make a button instead of a link … the same way, but not primary button") — an outlined button that opens the page in
 * a new tab, with the external-link icon.
 */
export function BannerLink({ label, href }: { label: string; href: string }) {
  return (
    <a className="dca-review__button dca-review__button--link" href={href} target="_blank" rel="noopener noreferrer" aria-label={jupStakeNewTabName(label)}>
      <span>{label}</span>
      <ButtonIcon src={externalLinkUrl} />
    </a>
  );
}
/** Why there is nothing to approve — with the way to Jupiter's own page where that helps. */
export function JupStakeNoticeBanner({ notice }: { notice: JupStakeNotice }) {
  return <InfoBanner title={notice.heading} description={notice.body} action={notice.site ? <BannerLink label={JUP_STAKE_SITE_LINK} href={JUP_STAKE_MANAGE_URL} /> : undefined} />;
}

export type JupStakeFlow = ReturnType<typeof useJupStakeFlow>;

export function useJupStakeFlow(row: JupStakeRow, action: JupStakeAction, opts: { onProgress?: (progress: SwapProgress) => void; demo?: boolean } = {}) {
  const { onProgress, demo = false } = opts;
  const seam = useJupStakeSeam();
  const emit = useContext(SwapFlowEventsContext);
  const cancelled = useRef(false);
  // Reset on mount too: React's development double-mount runs the cleanup once before the real mount.
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  /**
   * Which press the answers in flight belong to. Cancel while the plan is prepared (before the wallet is asked) goes back to
   * the first screen, unlocked, as Stake More SOL's does (StakeFlowSection: canCancel → onBack) — and whatever that press
   * still had in flight is ignored: a plan that arrives afterwards is never shown, and never sent (2026-12-18).
   */
  const attempt = useRef(0);
  const stale = (mine: number) => cancelled.current || mine !== attempt.current;
  const stake = row.jupStake;
  /** Stake More JUP goes straight to the wallet, as Stake More SOL does (no review step). */
  const direct = action === "add";

  const [phase, setPhase] = useState<JupStakePhaseKind>("amount");
  /** DIRECT: a checked plan is on its way to the wallet by itself (Approve runs without a review). */
  const [autoRun, setAutoRun] = useState(false);
  const autoFired = useRef(false);
  const [notice, setNotice] = useState<JupStakeNotice | null>(null);
  const [plan, setPlan] = useState<JupStakePlan | null>(null);
  /** The plan on the review is not what was shown before it: the review says so. */
  const [changed, setChanged] = useState(false);
  const [request, setRequest] = useState<JupStakeRequest | null>(null);
  const [signature, setSignature] = useState<string | null>(null);

  // ANALYTICS — each phase change reports itself (jupStakeEventForTransition); nothing else is ever sent.
  const previous = useRef<JupStakePhaseKind>("amount");
  const notOffered = useRef<Stop | null>(null);
  const opened = useRef(false);
  const ready = useRef(false);
  const approvedAt = useRef<number | null>(null);
  useEffect(() => {
    const prev = previous.current;
    previous.current = phase;
    const event = jupStakeEventForTransition(prev, phase, {
      action, notOffered: notOffered.current, sinceApprovalMs: approvedAt.current == null ? null : Date.now() - approvedAt.current,
      alreadyOpened: opened.current, alreadyReady: ready.current,
    });
    if (phase === "preparing") opened.current = true;
    if (phase === "review" && (prev === "preparing" || prev === "refreshing")) ready.current = true;
    notOffered.current = null;
    if (event && emit) emit(event);
  }, [phase, action, emit]);
  const refuse = (error: JupStakeClientError | "check_failed" | "no_wallet") => {
    notOffered.current = error;
    setAutoRun(false);
    setPlan(null);
    setNotice(noticeOf(error));
    setPhase("amount");
  };
  const show = (p: JupStakePlan, isChanged: boolean) => {
    setPlan(p);
    setChanged(isChanged);
    setSignature(null);
    setPhase("review");
  };

  /** The plan (for an add: of this many JUP base units), checked here, then the review. A refusal comes back as the notice. */
  const start = async (amountRaw?: bigint) => {
    if (seam.walletPublicKey == null) { setNotice(HUBBLE_NO_WALLET); return; }
    const req: JupStakeRequest = {
      // Names the action, not the stake: the stake account is derived from the wallet, never sent.
      actionId: `jup-stake-${action}:${action === "add" ? String(amountRaw ?? 0n) : "all"}`,
      walletPublicKey: seam.walletPublicKey, action,
      ...(action === "add" ? { amountRaw: String(amountRaw ?? 0n) } : {}),
    };
    const mine = ++attempt.current;
    setNotice(null);
    setPhase("preparing");
    const r = resolveJupStakePlan(await seam.fetchPlan(req), req, stake);
    if (stale(mine)) return;
    if (!r.ok) { refuse(r.error); return; }
    setRequest(req);
    show(r.plan, r.changed);
    // DIRECT: the checked plan goes on to Approve by itself — unless its figures are not the row's, which stop on the review.
    autoFired.current = false;
    setAutoRun(direct && !r.changed);
  };

  /** Not sent, or expired: Try Again asks for a fresh plan and shows it. Nothing is sent until Approve again. */
  const retry = async () => {
    if (request == null || plan == null) { setPhase("amount"); return; }
    // DIRECT: Try Again (and "Review Stake" after a decline) runs the press again, as Stake More SOL's does.
    autoFired.current = false;
    setAutoRun(direct);
    const mine = ++attempt.current;
    setPhase("refreshing");
    const r = resolveJupStakePlan(await seam.fetchPlan(request), request, jupStakeShownOf(plan, stake));
    if (stale(mine)) return;
    if (!r.ok) { refuse(r.error); return; }
    show(r.plan, r.changed);
    if (r.changed) setAutoRun(false);
  };

  /**
   * Polls until the chain answers or the deadline passes — ALSO AFTER THE DIALOG IS CLOSED (the X always closes, owner
   * choice G): a transaction already sent still lands, and the host must hear it, or the row and its drawer keep offering
   * what was just done (2026-12-18, safety review 1). Bounded by CONFIRMATION_DEADLINE_MS; only state updates stop at close.
   */
  const waitForChain = async (sig: string, lastValidBlockHeight: number): Promise<"confirmed" | "failed" | "expired" | "pending"> => {
    const startedAt = Date.now();
    const deadline = seam.walkthrough?.confirmDeadlineMs ?? CONFIRMATION_DEADLINE_MS;
    while (Date.now() - startedAt < deadline) {
      const r = await seam.confirm(sig, lastValidBlockHeight);
      if (r.ok && r.state !== "pending") return r.state;
      await new Promise((res) => setTimeout(res, CONFIRMATION_POLL_INTERVAL_MS));
    }
    return "pending";
  };

  // Approve runs once at a time: a double press cannot reach the wallet twice.
  const approving = useRef(false);
  const approve = async () => {
    if (plan == null || request == null || demo || approving.current) return;
    if (seam.walletPublicKey !== request.walletPublicKey) { refuse("no_wallet"); return; }
    approving.current = true;
    const mine = attempt.current;
    try {
      setPhase("refreshing");
      const next = resolveJupStakeApproval(plan, await seam.fetchPlan(request), request, stake, Date.now());
      // Closed, or Cancel pressed while the fresh plan was on its way: nothing goes to the wallet.
      if (stale(mine)) return;
      if (next.kind === "stop") { refuse(next.error); return; }
      if (next.kind === "show") { setAutoRun(false); show(next.plan, true); return; }
      const toSend = next.plan;
      setPlan(toSend);
      setChanged(false);
      approvedAt.current = Date.now();
      setPhase("awaiting");
      const outcome = await seam.send(toSend.transactions[0]);
      // Told even if the dialog is gone by now: the host reads the wallet again.
      if (outcome.kind === "submitted") onProgress?.("sent");
      if (cancelled.current) return;
      if (outcome.kind !== "submitted") { setPhase(outcome.kind === "declined" ? "declined" : "send_failed"); return; }
      setSignature(outcome.signature);
      setPhase("confirming");
      const landed = await waitForChain(outcome.signature, toSend.lastValidBlockHeight);
      // Told even if the dialog was closed while confirming: the host reads the wallet again now that it landed.
      if (landed === "confirmed") onProgress?.("landed");
      if (cancelled.current) return;
      setPhase(landed === "confirmed" ? "done" : landed === "failed" ? "chain_failed" : landed);
    } finally {
      if (mine === attempt.current) approving.current = false;
    }
  };

  /** Cancel while preparing (nothing has gone to the wallet): back to the first screen, unlocked, the amount still typed. */
  const cancelPrepare = () => {
    attempt.current += 1;
    approving.current = false;
    autoFired.current = true;
    setAutoRun(false);
    setPlan(null);
    setSignature(null);
    setPhase("amount");
  };

  // DIRECT: the checked plan goes to Approve once, by itself. Never in Demo Mode: there the review shows, Approve disabled.
  useEffect(() => {
    if (!direct || demo || !autoRun || phase !== "review" || autoFired.current) return;
    autoFired.current = true;
    void approve();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, phase]);

  // REVIEW SURFACES ONLY (seam.walkthrough): the state opens by itself, through the same buttons' actions.
  const pressed = useRef({ start: false, approve: false });
  useEffect(() => {
    if (seam.walkthrough?.press == null || pressed.current.start) return;
    pressed.current.start = true;
    void start(parseUsdcInput(seam.walkthrough.amount ?? "") ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (phase !== "review" || seam.walkthrough?.press !== "approve" || pressed.current.approve) return;
    pressed.current.approve = true;
    void approve();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /**
   * DIRECT, nothing to show as a step yet (preparing, the automatic Approve, the wallet, the chain): the first screen stays,
   * locked, and its button says what is happening — as Stake More SOL's.
   */
  const inline = direct && !demo && (phase === "preparing" || (autoRun && (phase === "review" || phase === "refreshing" || phase === "awaiting" || phase === "confirming")));
  /** Past the first screen: a plan is being reviewed, sent, or has ended. */
  const inStep = phase !== "amount" && phase !== "preparing" && !inline;
  const busy = phase === "awaiting" || phase === "confirming" || phase === "refreshing";
  const ended = phase === "done" || phase === "chain_failed" || phase === "pending";
  /** The wallet has been asked: nothing here can cancel it (SOL: "No Cancel once the wallet has been asked"). */
  const afterApproval = phase === "awaiting" || phase === "confirming";
  /**
   * The back control, as SOL's: greyed while the wallet or the chain is answering, gone once anything reached the chain
   * (an expired transaction too) or it ended; otherwise back to the first screen.
   */
  const backState: "available" | "disabled" | "hidden" = busy ? "disabled" : ended || signature != null ? "hidden" : "available";
  const back = backState === "available" && (phase === "review" || phase === "declined" || phase === "send_failed")
    ? () => { setAutoRun(false); setPhase("amount"); setPlan(null); setSignature(null); }
    : null;
  const failure = FAILURE[phase];
  const stepTitle = !inStep ? null : phase === "done" ? JUP_STAKE_DONE_TITLE[action]
    : phase === "review" || busy ? JUP_STAKE_REVIEW_TITLE[action]
    : failure == null ? JUP_STAKE_REVIEW_TITLE[action]
    // Cancel Unstaking keeps its own title where SOL's would name another action ("Stake Canceled"); "Awaiting
    // Confirmation" names none.
    : action === "cancel_unstake" && failure !== "confirm_timeout" ? JUP_STAKE_CANCEL_NOT_DONE_TITLE
    : stakeFailureCopy(copyKind(action), failure).title;
  /** What the busy button says, visibly (SOL's): preparing, then the wallet, then the chain. */
  const stepLabel = phase === "awaiting" ? LEND_AWAITING_WALLET : phase === "confirming" ? LEND_CONFIRMING
    : phase === "preparing" || inline ? jupStakePreparingLabel(action) : phase === "refreshing" ? LEND_PREPARING : null;

  return { action, row, phase, setPhase, notice, setNotice, plan, changed, signature, start, retry, approve, cancelPrepare, inStep, inline, busy, ended, afterApproval, backState, back, stepTitle, stepLabel, demo };
}

/** What a finished action says under its amount — one sentence, as SOL's stakeCompleteNote. */
function doneBody(p: JupStakePlan): string {
  if (p.action === "add") return jupStakeAddDoneBody(formatJup(BigInt(p.stakedRaw) + BigInt(p.amountRaw)));
  if (p.action === "cancel_unstake") return JUP_STAKE_CANCEL_DONE_BODY;
  if (p.action === "withdraw" || p.unlockAt == null) return JUP_STAKE_WITHDRAW_DONE_BODY;
  return (p.partialRaw === "0" ? jupStakeUnstakeDoneBody : jupStakeUnstakeDoneBodyWithPartial)(epochEndsInText(p.waitSeconds));
}

/** A primary button holding a wait: a spinner and, visibly, what is happening (SOL's busy button). */
export function JupStakeBusyButton({ text }: { text: string | null }) {
  return (
    <button type="button" className="review-modal__primary-action review-modal__primary-action--busy" aria-disabled="true" onClick={(e) => e.preventDefault()}>
      <span className="swap-confirm__spinner" aria-hidden="true" />
      <span role="status" aria-live="polite">{text}</span>
    </button>
  );
}

const Metric = ({ label, value, usd }: { label: string; value: string; usd?: string | null }) => (
  <div className="review-modal__metric">
    <dt className="review-modal__metric-label">{label}</dt>
    <dd className="review-modal__metric-value">{value}{usd && <span className="swap-confirm__value-usd">{usd}</span>}</dd>
  </div>
);

/** The review and the endings (flow.inStep). Cancel, Close and Done call onClose. */
export function JupStakeSteps({ flow, onClose }: { flow: JupStakeFlow; onClose: () => void }) {
  const { action, row, phase, setPhase, plan, changed, signature, busy, afterApproval, stepLabel, stepTitle, demo } = flow;
  const title = stepTitle ?? JUP_STAKE_ACTION_TITLE[action];
  const leave = jupStakeLeaveLabel(action);
  const explorer = signature ? solscanTransactionUrl(signature) : null;

  if (plan && (phase === "review" || busy)) {
    const sol = jupStakeSolBeyondFee(plan);
    const lamportsUsd = (lamports: bigint) => (plan.solPriceUsd != null ? (Number(lamports) / 1e9) * plan.solPriceUsd : null);
    const feeUsd = lamportsUsd(BigInt(plan.networkFeeLamports));
    const amountUsd = typeof row.priceUsd === "number" && row.priceUsd > 0 ? (Number(plan.amountRaw) / 1e6) * row.priceUsd : null;
    const solAmount = sol < 0n ? -sol : sol;
    // Who the JUP is staked with, or comes from — SOL's venue row, with the same logo; none on a withdrawal (as SOL's).
    const venueIcon = action === "withdraw" ? null : resolveProtocolIcon("jupiter.svg");
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={title}>
          {changed && <div className="jup-stake__changed"><InfoBanner title={JUP_STAKE_CHANGED_NOTICE.heading} description={JUP_STAKE_CHANGED_NOTICE.body} /></div>}
          <dl className="review-modal__metrics swap-confirm__terms">
            <Metric label={JUP_STAKE_AMOUNT_LABEL[action]} value={`${formatJupExact(plan.amountRaw)} JUP`} usd={amountUsd != null ? usdCents(amountUsd) : null} />
            {action !== "withdraw" && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{stakeVenueLabel(action === "unstake" ? "unstake" : "stake")}</dt>
                <dd className="review-modal__metric-value swap-quote__route-value">
                  {venueIcon && <img className="swap-quote__provider-logo" src={venueIcon} alt="" width={20} height={20} aria-hidden="true" />}
                  <span>{stakeVenueValue(copyKind(action), row.protocol ?? "Jupiter")}</span>
                </dd>
              </div>
            )}
            {action === "add" && <Metric label={JUP_STAKE_AFTER_LABEL} value={`${formatJupExact(BigInt(plan.stakedRaw) + BigInt(plan.amountRaw))} JUP`} />}
            {action === "unstake" && plan.unlockAt != null && <Metric label={plan.partialRaw !== "0" ? JUP_STAKE_WAIT_ENDS_LABEL : JUP_STAKE_READY_LABEL} value={jupStakeReadyValue(plan.waitSeconds, plan.unlockAt)} />}
            {sol !== 0n && (
              <Metric label={sol < 0n ? JUP_STAKE_SOL_DEPOSIT_LABEL : JUP_STAKE_SOL_RETURNED_LABEL} value={`${formatSolFromLamports(solAmount.toString()) ?? "—"} SOL`}
                usd={lamportsUsd(solAmount) != null ? formatFeeUsd(lamportsUsd(solAmount)!) : null} />
            )}
            <Metric label={LEND_NETWORK_FEE_LABEL} value={`${formatSolFromLamports(plan.networkFeeLamports) ?? "—"} SOL`} usd={feeUsd != null ? formatFeeUsd(feeUsd) : null} />
          </dl>
          {/* Said again here: the separate unstake may have been opened since the row was read. */}
          {action === "unstake" && plan.partialRaw !== "0" && <LinkedLine {...jupStakeAlsoPartial(formatJup(plan.partialRaw))} href={JUP_STAKE_MANAGE_URL} />}
        </section>
        <div className="review-modal__footer review-modal__footer--actions">
          {/* No Cancel once the wallet has been asked: there is nothing here that can cancel it (as SOL's). */}
          {!afterApproval && <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{leave}</button>}
          {busy ? (
            <JupStakeBusyButton text={stepLabel} />
          ) : demo ? (
            <span className="swap-confirm__approve-wrap">
              <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>{LEND_APPROVE_LABEL}</span></button>
              <span className="swap-confirm__approve-tip" role="tooltip">{HUBBLE_DEMO_APPROVE_DISABLED}</span>
            </span>
          ) : (
            <button type="button" className="review-modal__primary-action" onClick={() => { void flow.approve(); }}><span>{LEND_APPROVE_LABEL}</span></button>
          )}
        </div>
      </>
    );
  }
  if (phase === "done" && plan) {
    // THE SUCCESS SCREEN, as on the other flows: the mark, what happened, the amount, View on Solscan + Done.
    return (
      <>
        <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={title}>
          <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true"><ButtonIcon src={checkBadgeUrl} size={40} /></span>
          <div className="swap-confirm__settled-block">
            <p className="swap-confirm__settled-label">{JUP_STAKE_DONE_LABEL[action]}</p>
            <p className="swap-confirm__settled-amount">
              <img className="swap-confirm__settled-icon" src={resolveTokenIcon(row.icon ?? JUP_ICON).url} alt="" width={24} height={24} />
              <span>{formatJupExact(plan.amountRaw)} JUP</span>
            </p>
            <p className="swap-confirm__settled-swapped">{doneBody(plan)}</p>
          </div>
        </section>
        <ModalActionsFooter
          secondary={explorer
            ? { kind: "external-link", label: LEND_VIEW_TRANSACTION, href: explorer, newTab: true, ariaLabel: `${LEND_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
            : { kind: "button", label: LEND_CLOSE_LABEL, onClick: onClose }}
          primary={{ kind: "button", label: LEND_DONE_LABEL, onClick: onClose }}
        />
      </>
    );
  }
  // THE OTHER ENDINGS, as SOL's (StakeConfirmSheet): the mark, what happened, the transaction on Solscan when it reached the
  // chain. The words are SOL's (stakeFailureCopy), except where SOL's name SOL or another action.
  const key = FAILURE[phase] ?? "submit_failed";
  const kind = copyKind(action);
  const ending = phase === "declined" ? { kind: "cross", glyph: xCircleUrl, text: WALLET_DECLINED_DESC }
    // The SOL wording of a failed transaction names SOL: JUP's own.
    : phase === "chain_failed" ? { kind: "warning", glyph: alertCircleUrl, text: JUP_STAKE_CHAIN_FAILED }
    : phase === "expired" ? { kind: "clock", glyph: clockUrl, text: stakeFailureCopy(kind, "not_landed").desc }
    // SOL's names the action ("Your unstake may still complete"): Cancel Unstaking has none of its own there.
    : phase === "pending" ? { kind: "clock", glyph: clockUrl, text: action === "cancel_unstake" ? HUBBLE_STILL_CONFIRMING : stakeFailureCopy(kind, "confirm_timeout").desc }
    : { kind: "warning", glyph: alertCircleUrl, text: stakeFailureCopy(kind, key).desc };
  return (
    <>
      <section className="review-modal__section swap-confirm" aria-label={title}>
        <span className={`swap-confirm__alert swap-confirm__alert--${ending.kind}`} aria-hidden="true"><ButtonIcon src={ending.glyph} size={40} /></span>
        <p className="modal__intro">{ending.text}</p>
        {/* An expired transaction never reached the chain: there is nothing to view, so it has no link (as SOL's). */}
        {explorer && phase !== "expired" && (
          <p className="swap-confirm__transaction"><a href={explorer} target="_blank" rel="noopener noreferrer">{LEND_VIEW_TRANSACTION}</a></p>
        )}
      </section>
      {phase === "declined" ? (
        // Back to the review, under the review's own name (Stake More, which has none, runs the press again).
        <ModalActionsFooter secondaryLabel={LEND_CLOSE_LABEL} onSecondary={onClose}
          primary={{ kind: "button", label: JUP_STAKE_REVIEW_TITLE[action], onClick: () => { if (action === "add" && !demo) void flow.retry(); else setPhase("review"); } }} />
      ) : phase === "send_failed" || phase === "expired" ? (
        // Nothing moved. Try Again prepares a fresh one and shows it.
        <ModalActionsFooter secondaryLabel={leave} onSecondary={onClose} primary={{ kind: "button", label: LEND_RETRY_LABEL, onClick: () => { void flow.retry(); } }} />
      ) : (
        <div className="review-modal__footer review-modal__footer--actions">
          <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CLOSE_LABEL}</button>
        </div>
      )}
    </>
  );
}
