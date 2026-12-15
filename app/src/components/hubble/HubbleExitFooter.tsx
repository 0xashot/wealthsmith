/**
 * HubbleExitFooter — the footer of a Hubble exit card's review: a Hubble loan the wallet holds; Hubble did not pass our
 * safety review, 4.05 (hubbleExitSuggestion, hubbleDecision AMENDED 2026-12-15, hubbleRubricV1Assessment).
 *
 *   Keep ▾                    — the Dismiss menu, labelled Keep: 1 day, 1 week, 1 month or Forever (until the loan changes).
 *   Close Loan / Withdraw All — asks our server for the ONE transaction (a loan with debt: any USDH shortfall converted
 *                               from USDC + repay all + withdraw all; a repaid loan: withdraw all), spinning in place with
 *                               Keep greyed, checks it here, then shows the same review as the row's dialog
 *                               (HubbleActionModal in "close" / "withdraw" mode) — and Approve. Back returns here.
 *
 * Disable, don't hide: a close the wallet's USDH + USDC cannot pay for (the debt plus the small buffer) keeps Close Loan
 * visible, greyed, with the reason above it. The steps after the press are HubbleFlow's, shared with the row's dialog. A
 * refusal (switched off, loan not found, couldn't prepare) shows above this footer, and the action can be pressed again.
 * The user approves in their own wallet; WealthSmith never signs.
 */
import { useEffect, useId } from "react";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter, { type ModalSecondaryAction } from "../ModalActionsFooter";
import RowActionsMenu from "../RowActionsMenu";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { HubbleSteps, useHubbleFlow } from "./HubbleFlow";
import { hubbleExitBlockedReason } from "../../suggestions/hubbleExitSuggestion";
import { DISMISS_DURATION_OPTIONS, dismissUntilMs, type DismissDuration } from "../../state/dismissedSuggestions";
import type { SuggestionReviewDetails } from "../../suggestions/engineTypes";
import {
  HUBBLE_CLOSE_LABEL, HUBBLE_EXIT_KEEP_ACCESSIBLE_NAME, HUBBLE_EXIT_WITHDRAW_LABEL, HUBBLE_PREPARING,
  LST_EXIT_KEEP_LABEL, hubbleExitKeepItemName,
} from "../../state/approvedCopy";

interface Props {
  exit: NonNullable<SuggestionReviewDetails["hubbleExit"]>;
  /** Keep (the Dismiss menu). Absent → only Cancel. */
  onDismiss?: (untilMs: number | null, duration: DismissDuration) => void;
  demo?: boolean;
  onClose: () => void;
  /** The review's subpage: its title and Back while a step is open; null when this footer is showing. */
  onStepChange: (s: { active: boolean; onBack?: () => void; backDisabled?: boolean; title: string } | null) => void;
  /** A transaction was sent, then it landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
}

export default function HubbleExitFooter({ exit, onDismiss, demo = false, onClose, onStepChange, onProgress }: Props) {
  const flow = useHubbleFlow(exit.row, exit.action, { onProgress, demo });
  const reasonId = useId();
  const { inStep, stepTitle, back, ended, notice, setNotice, phase } = flow;

  // While a step is open the review shows it as its subpage: the step's title, and Back to this footer while nothing has
  // been sent (greyed while the wallet or the chain is answering; gone once it has ended).
  useEffect(() => {
    if (!inStep || stepTitle == null) { onStepChange(null); return; }
    onStepChange({ active: true, title: stepTitle, ...(back ? { onBack: back } : !ended ? { backDisabled: true } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inStep, stepTitle, back == null, ended]);

  if (inStep) return <HubbleSteps flow={flow} onClose={onClose} />;

  const preparing = phase.kind === "preparing";
  const blocked = hubbleExitBlockedReason(exit);
  const label = exit.action === "close" ? HUBBLE_CLOSE_LABEL : HUBBLE_EXIT_WITHDRAW_LABEL;
  const keep: ModalSecondaryAction | null = onDismiss
    ? {
        kind: "menu",
        label: LST_EXIT_KEEP_LABEL,
        ariaLabel: HUBBLE_EXIT_KEEP_ACCESSIBLE_NAME,
        disabled: preparing,
        items: DISMISS_DURATION_OPTIONS.map((o) => ({
          kind: "button" as const,
          label: o.label,
          accessibleName: hubbleExitKeepItemName(o.duration === "forever" ? null : o.label),
          onClick: () => onDismiss(dismissUntilMs(o.duration, Date.now()), o.duration),
        })),
      }
    : null;
  if (blocked) {
    // Disable, don't hide: the action stays, greyed; the banner above says why. Whether it is greyed depends on
    // `blocked` alone — a notice from an earlier attempt is shown too, never instead (review finding 3, 2026-12-15).
    return (
      <>
        {notice && <InfoBanner title={notice.heading} description={notice.body} />}
        <div id={reasonId}><InfoBanner title={blocked} /></div>
        <div className="review-modal__footer review-modal__footer--actions">
          {keep && keep.kind === "menu" ? (
            <RowActionsMenu label={keep.ariaLabel} items={keep.items} trigger={{ text: keep.label, className: "review-modal__tertiary-action" }} />
          ) : (
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>Cancel</button>
          )}
          <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" aria-describedby={reasonId} onClick={(e) => e.preventDefault()}>
            <span>{label}</span>
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      {notice && <InfoBanner title={notice.heading} description={notice.body} />}
      <ModalActionsFooter
        {...(keep ? { secondary: keep } : { onSecondary: onClose })}
        primary={{
          kind: "button",
          label,
          busy: preparing,
          busyStatus: HUBBLE_PREPARING,
          onClick: () => { setNotice(null); void flow.start(); },
        }}
      />
    </>
  );
}
