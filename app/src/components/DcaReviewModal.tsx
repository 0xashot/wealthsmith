/**
 * DcaReviewModal — the consolidated investment review behind the DCA card's "Review" (Ashot, 2026-12-07).
 *
 * One row per asset of this contribution, each with its own action, usable in any order (dcaReview.ts decides every
 * word and every state; this only draws them):
 *   SOL        Swap USDC for SOL → the existing in-app swap review, for the SOL amount;
 *   USDC       Get USDC     → the Get USDC review (receive on Solana, or MoonPay) while the wallet is short;
 *   BTC / ETH  Update BTC   → the existing manual-asset editor (External Holdings).
 *   PAXG       RWA target only (stage 5): Swap USDC for PAXG; while it cannot be bought, disabled beside "Skip".
 * A part that is done shows a check and "Allocated" beside its amount, and no button (2026-12-28). A button that cannot be used right now STAYS, disabled,
 * and says why on hover and focus (never hidden mid-flow).
 *
 * This modal executes nothing: each button only opens that asset's own review or editor, which the host owns.
 */
import { Fragment, useEffect, useId, useRef, useState } from "react";
import ButtonIcon from "./ButtonIcon";
import InfoBanner from "./InfoBanner";
import InfoPopover from "./InfoPopover";
import { useScrollLock } from "./useScrollLock";
import { resolveTokenIcon } from "../state/iconRegistry";
import type { ContributionLegTargetId } from "../suggestions/contributionAllocationSplit";
import { DCA_SOL_PENDING_LABEL, DCA_SOL_PREPARING_LABEL, type DcaReview, type DcaReviewLeg } from "../suggestions/dcaReview";
import { DCA_REVIEW_CLOSE_LABEL, DCA_REVIEW_DONE_LABEL, DCA_REVIEW_LEG_DONE, DCA_REVIEW_PARTS_LABEL, DCA_REVIEW_PROGRESS_LABEL, PORTFOLIO_READ_ERROR_RETRY, PORTFOLIO_READ_ERROR_RETRYING } from "../state/approvedCopy";
import closeUrl from "../../../assets/icons/ui/close.svg";
import checkUrl from "../../../assets/icons/ui/circle-check.svg";
import externalLinkUrl from "../../../assets/icons/ui/external-link.svg";
import undoUrl from "../../../assets/icons/ui/undo-2.svg";
import triangleAlertUrl from "../../../assets/icons/ui/triangle-alert.svg";

interface Props {
  review: DcaReview;
  /** The asset whose action is being prepared (the SOL route is fetched before its review opens). */
  busyTargetId?: ContributionLegTargetId | null;
  onLegAction: (leg: DcaReviewLeg) => void;
  /** Cancel a confirmed BTC / ETH buy, or take back a skipped PAXG part. */
  onLegUndo?: (leg: DcaReviewLeg) => void;
  /** "Discard Plan / Skip Remaining" — occasional contributions only (review.cancel); absent, the button is not drawn. */
  onCancelInvestment?: () => void;
  /** The wallet is being read: the plan cannot be ended until that is done, so the button stays and is off. */
  cancelDisabled?: boolean;
  /** Read the wallet and its prices again (review.paused.refresh); `refreshing` while that read runs. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** It takes the place of another modal (back from a purchase): no fade-in, or the page shows through for a moment. */
  instant?: boolean;
  /** The part just bought or recorded, or whose purchase just failed: its check or warning icon arrives with a short animation (owner, 2026-12-29). */
  justEndedTargetId?: string | null;
  onClose: () => void;
}

export default function DcaReviewModal({ review, busyTargetId, onLegAction, onLegUndo, onCancelInvestment, cancelDisabled = false, onRefresh, refreshing = false, instant = false, justEndedTargetId = null, onClose }: Props) {
  useScrollLock();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const introId = useId();
  const tipBase = useId();

  // Focus the close button on open; give focus back on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => previouslyFocused?.focus?.();
  }, []);

  // The banner goes when the prices load, and Refresh with it: focus stays inside the dialog.
  const canRefresh = review.paused?.refresh === true;
  useEffect(() => {
    if (!canRefresh) return;
    return () => { if (document.activeElement === document.body) dialogRef.current?.focus(); };
  }, [canRefresh]);

  // Escape closes; Tab stays inside the dialog (the same trap as the other review modals).
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (!focusables || focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Confirm and Cancel replace the very button that was pressed, so focus would fall out of the dialog (and Escape,
  // Tab and screen readers with it). It is put back on the dialog when that happens.
  const keepFocusInDialog = () => {
    setTimeout(() => {
      const dialog = dialogRef.current;
      if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
    }, 0);
  };

  // Done: beside the amount, on the asset's own line (Ashot, 2026-12-28; was a second line under it).
  const doneMark = (leg: DcaReviewLeg) => (
    <span className="dca-review__done-group">
      {/* A confirmed BTC / ETH buy, or a skipped PAXG part, can be taken back. */}
      {leg.undo && onLegUndo && (
        // Icon only, with "Undo" on hover and keyboard focus (the same tooltip as the review's disabled buttons).
        <span className="swap-confirm__approve-wrap">
          <button
            type="button"
            className="dca-review__undo"
            aria-label={`${leg.undo.label} ${leg.symbol} ${leg.undo.addAmount == null ? "skip" : "buy"}`}
            aria-describedby={`${tipBase}-${leg.targetId}-undo`}
            onClick={() => { onLegUndo(leg); keepFocusInDialog(); }}
          >
            <ButtonIcon src={undoUrl} size={16} />
          </button>
          <span className="swap-confirm__approve-tip" role="tooltip" id={`${tipBase}-${leg.targetId}-undo`}>{leg.undo.label}</span>
        </span>
      )}
      <span className="dca-review__done">
        <span className={`dca-review__check${justEndedTargetId === leg.targetId ? " dca-review__check--new" : ""}`}><ButtonIcon src={checkUrl} size={16} /></span>
        {leg.doneLabel ?? DCA_REVIEW_LEG_DONE}
      </span>
      {leg.doneInfo && <InfoPopover label={leg.doneInfo.label} strategy="fixed"><p className="info-popover__text">{leg.doneInfo.text}</p></InfoPopover>}
    </span>
  );

  const action = (leg: DcaReviewLeg) => {
    // A part that needs no action and is not counted yet (an occasional contribution's USDC, kept once the rest is
    // done): its note says it all — no button, and no "Allocated".
    if (leg.action == null) return null;
    const label = `${leg.action.label}, ${leg.amountText}`;
    // A SOL PURCHASE SENT AND BEING CONFIRMED (Ashot, 2026-12-07): the row's own secondary button, in the swap's loading
    // style — the spinner — with the word "Pending" beside it. It cannot be pressed again.
    if (leg.state === "confirming") {
      return (
        <span className="swap-confirm__approve-wrap">
          <button type="button" className="dca-review__button dca-review__button--busy" aria-label={`${label}. ${leg.note || DCA_SOL_PENDING_LABEL}`} aria-describedby={leg.note ? undefined : `${tipBase}-${leg.targetId}`} aria-disabled="true" onClick={(e) => e.preventDefault()}>
            <span className="swap-confirm__spinner" aria-hidden="true" />
            <span>{DCA_SOL_PENDING_LABEL}</span>
          </button>
          {/* Not over a line that already says more ("…This can take up to 24 hours."). */}
          {!leg.note && <span className="swap-confirm__approve-tip" role="tooltip" id={`${tipBase}-${leg.targetId}`}>{leg.action.disabledReason}</span>}
        </span>
      );
    }
    // Swap USDC for SOL getting Review Swap ready: the same secondary button, spinner + "Preparing Swap" (2026-12-07 — was
    // the spinner alone). It cannot be pressed twice.
    if (busyTargetId === leg.targetId) {
      return (
        <button type="button" className="dca-review__button dca-review__button--busy" aria-label={`${label}. ${DCA_SOL_PREPARING_LABEL}`} aria-disabled="true" onClick={(e) => e.preventDefault()}>
          <span className="swap-confirm__spinner" aria-hidden="true" />
          <span role="status" aria-live="polite">{DCA_SOL_PREPARING_LABEL}</span>
        </button>
      );
    }
    if (leg.action.disabledReason) {
      const tipId = `${tipBase}-${leg.targetId}`;
      const unavailable = (
        <span className="swap-confirm__approve-wrap">
          <button type="button" className="dca-review__button dca-review__button--unavailable" aria-disabled="true" aria-describedby={tipId} aria-label={label} onClick={(e) => e.preventDefault()}>
            {leg.action.label}
          </button>
          <span className="swap-confirm__approve-tip" role="tooltip" id={tipId}>{leg.action.disabledReason}</span>
        </span>
      );
      const skip = leg.skip;
      if (!skip) return unavailable;
      // The PAXG part cannot be bought now: its button stays, disabled, and beside it the way to close the period without it.
      return (
        <span className="dca-review__done-group">
          <button type="button" className="dca-review__button dca-review__button--tertiary" aria-label={`${skip.label} ${leg.symbol}, ${leg.amountText}`} onClick={() => { onLegAction({ ...leg, action: skip }); keepFocusInDialog(); }}>
            {skip.label}
          </button>
          {unavailable}
        </span>
      );
    }
    // "Buy USDC on Moonpay": a link straight to MoonPay, in a new tab. WealthSmith prepares nothing.
    if (leg.action.kind === "buy_usdc" && leg.action.href) {
      return (
        <a className="dca-review__button dca-review__button--link" href={leg.action.href} target="_blank" rel="noopener noreferrer" aria-label={`${leg.action.label}. Opens MoonPay in a new tab.`}>
          <span>{leg.action.label}</span>
          <ButtonIcon src={externalLinkUrl} />
        </a>
      );
    }
    return (
      <button type="button" className="dca-review__button" aria-label={label} onClick={() => { onLegAction(leg); keepFocusInDialog(); }}>
        {leg.action.label}
      </button>
    );
  };

  // RWA target only: PAXG is not in this plan, and why. It stands where PAXG would: after SOL.
  const leftOutRow = review.leftOut && (
    <li className="dca-review__leg">
      <div className="dca-review__leg-main">
        <span className="dca-review__asset">
          <img className="dca-review__logo" src={resolveTokenIcon(review.leftOut.icon).url} alt="" width={24} height={24} aria-hidden="true" />
          <span className="dca-review__symbol">{review.leftOut.symbol}</span>
        </span>
        <span className="dca-review__amount">
          <span className="dca-review__share">{review.leftOut.amountText}</span>
          <InfoPopover label={review.leftOut.info.label} strategy="fixed"><p className="info-popover__text">{review.leftOut.info.text}</p></InfoPopover>
        </span>
      </div>
    </li>
  );

  const justEnded = justEndedTargetId ? review.legs.find((l) => l.targetId === justEndedTargetId) : undefined;
  const resultText = review.planSaid ? review.planSaid : justEnded?.state === "done" ? `${justEnded.symbol}: ${justEnded.doneLabel ?? DCA_REVIEW_LEG_DONE}` : justEnded?.noteWarning ? justEnded.note : "";
  // Written a moment after the dialog is up: a status that is already there when it appears is not read out.
  const [saidResult, setSaidResult] = useState("");
  useEffect(() => { const t = setTimeout(() => setSaidResult(resultText), 150); return () => clearTimeout(t); }, [resultText]);
  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-instant={instant || undefined}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={review.fundingNotice ? undefined : introId} tabIndex={-1} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        {/* How a purchase just ended, for a screen reader: the result page that said it is gone (2026-12-29). */}
        <p className="sr-only" role="status">{saidResult}</p>
        <div className="modal__header">
          <div className="review-modal__heading">
            <h2 id={titleId} className="modal__title">{review.title}</h2>
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close review details" onClick={onClose}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>
        <div className="review-modal__body">
          {review.paused && (
            <InfoBanner
              title={review.paused.title}
              description={review.paused.description}
              action={canRefresh && onRefresh ? (
                <button type="button" className={`dca-review__button${refreshing ? " dca-review__button--busy" : ""}`} aria-disabled={refreshing || undefined} onClick={() => { if (!refreshing) onRefresh(); }}>
                  {refreshing && <span className="swap-confirm__spinner" aria-hidden="true" />}
                  <span>{refreshing ? PORTFOLIO_READ_ERROR_RETRYING : PORTFOLIO_READ_ERROR_RETRY}</span>
                </button>
              ) : undefined}
            />
          )}
          {review.fundingNotice && (
            <InfoBanner
              title={review.fundingNotice.title}
              description={review.fundingNotice.description}
              action={
                <a className="dca-review__button dca-review__button--link" href={review.fundingNotice.buy.href} target="_blank" rel="noopener noreferrer" aria-label={`${review.fundingNotice.buy.label}. Opens MoonPay in a new tab.`}>
                  <span>{review.fundingNotice.buy.label}</span>
                  <ButtonIcon src={externalLinkUrl} />
                </a>
              }
            />
          )}
          {/* Hidden while the USDC banner shows (2026-12-07): the banner is what to do first. */}
          {!review.fundingNotice && (
            <section className="review-modal__section" aria-label="Why this fits your plan">
              <p id={introId} className="modal__intro">{review.intro}</p>
            </section>
          )}
          <section className="review-modal__section" aria-label={DCA_REVIEW_PARTS_LABEL}>
            {/* Always shown — "$0 invested" included. */}
              <div className="suggestion-card__progress dca-review__progress">
                <div className="suggestion-card__progress-figures">
                  <span>{review.progress.completedText}</span>
                  <span>{review.progress.remainingText}</span>
                </div>
                <div
                  className="progress progress--animated"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={review.progress.percent}
                  aria-label={DCA_REVIEW_PROGRESS_LABEL}
                  aria-valuetext={`${review.progress.completedText}, ${review.progress.remainingText}`}
                >
                  {/* Grows in, slides to each new value, and a light sweeps across it once per change (2026-12-07). */}
                  <div className="progress__fill" style={{ width: `${review.progress.percent}%`, ["--progress-to" as string]: `${review.progress.percent}%` }}>
                    {review.progress.percent > 0 && <span key={review.progress.percent} className="progress__sheen" aria-hidden="true" />}
                  </div>
                </div>
              </div>
            {review.planNote && <p className="dca-review__note">{review.planNote}</p>}
            <ul className="dca-review__legs">
              {!review.legs.some((l) => l.targetId === "sol") && leftOutRow}
              {review.legs.map((leg) => (
                <Fragment key={leg.targetId}>
                <li className={`dca-review__leg${leg.state === "done" ? " dca-review__leg--done" : ""}`}>
                  <div className="dca-review__leg-main">
                    <span className="dca-review__asset">
                      <img className="dca-review__logo" src={resolveTokenIcon(leg.icon).url} alt="" width={24} height={24} aria-hidden="true" />
                      <span className="dca-review__symbol">{leg.symbol}</span>
                      <span className="dca-review__share">{leg.shareText}</span>
                    </span>
                    <span className="dca-review__amount">
                      {leg.state === "done" && doneMark(leg)}
                      <span className="dca-review__amount-usd">{leg.amountText}</span>
                      {leg.tokenText && <span className="dca-review__amount-tokens">{leg.tokenText}</span>}
                      {leg.amountInfo && <InfoPopover label={leg.amountInfo.label} strategy="fixed"><p className="info-popover__text">{leg.amountInfo.text}</p></InfoPopover>}
                    </span>
                  </div>
                  {leg.state === "done" ? leg.note && <p className="dca-review__note">{leg.note}</p> : (leg.note || leg.action) && (
                    <div className="dca-review__leg-action">
                      {leg.note && <p className={`dca-review__note${leg.noteWarning ? " dca-review__note--warning" : ""}`}>{leg.noteWarning && <span className={`dca-review__warning${justEndedTargetId === leg.targetId ? " dca-review__warning--new" : ""}`}><ButtonIcon src={triangleAlertUrl} size={16} /></span>}<span>{leg.noteFailed ? <><span className="dca-review__note-failed">{leg.noteFailed}</span>{leg.note.slice(leg.noteFailed.length)}</> : leg.note}</span></p>}
                      {action(leg)}
                    </div>
                  )}
                </li>
                {leg.targetId === "sol" && leftOutRow}
                </Fragment>
              ))}
            </ul>
          </section>
        </div>
        <div className="review-modal__footer review-modal__footer--actions">
          {/* No "1 of 2 done" here (Ashot, 2026-12-07): the progress bar above says it. */}
          <div className="dca-review__footer-actions">
            {/* An occasional contribution never lapses on a date, so it can be ended here (2026-12-08). Not while a
                purchase is being prepared or confirmed — that one has to settle first. */}
            {review.cancel && onCancelInvestment && busyTargetId == null && !review.legs.some((l) => l.state === "confirming") && (
              <span className="swap-confirm__approve-wrap">
                <button type="button" className="review-modal__tertiary-action" aria-describedby={`${tipBase}-cancel`} disabled={cancelDisabled || review.cancel.disabled === true} onClick={onCancelInvestment}>
                  <span>{review.cancel.label}</span>
                </button>
                <span className="swap-confirm__approve-tip" role="tooltip" id={`${tipBase}-cancel`}>{review.cancel.description}</span>
              </span>
            )}
            <button type="button" className={review.completed ? "review-modal__primary-action" : "review-modal__tertiary-action"} onClick={onClose}>
              <span>{review.completed ? DCA_REVIEW_DONE_LABEL : DCA_REVIEW_CLOSE_LABEL}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
