/**
 * OrcaExitFooter — the footer of an Orca exit card's review: a held Orca Whirlpool position; Orca did not pass our
 * safety review (orcaExitSuggestion, orcaExecutionDecision 2026-12-15). The Meteora exit footer's twin.
 *
 *   Keep ▾        — the Dismiss menu, labelled Keep: 1 day, 1 week, 1 month or Forever (until the position changes).
 *   Withdraw All  — asks our server for the plan to withdraw ALL of the position (spinning in place, Keep greyed), checks
 *                   it here, then shows the same review as the row's Withdraw at Max: what comes back with its unclaimed
 *                   fees, any reward, the position closes, the network fee — and Approve. Back from the review returns
 *                   to this footer.
 *
 * The steps after the press are OrcaWithdrawFlow's, shared with the row's Withdraw dialog. A refusal (no position,
 * locked, switched off, couldn't prepare) shows above this footer, and Withdraw All can be pressed again.
 * This footer never offers Add. The user approves in their own wallet; WealthSmith never signs.
 */
import { useEffect } from "react";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter from "../ModalActionsFooter";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { OrcaWithdrawSteps, useOrcaWithdrawFlow } from "./OrcaWithdrawFlow";
import { DISMISS_DURATION_OPTIONS, dismissUntilMs, type DismissDuration } from "../../state/dismissedSuggestions";
import type { SuggestionReviewDetails } from "../../suggestions/engineTypes";
import { ORCA_WITHDRAW_ALL_BPS } from "../../suggestions/orcaExecution/orcaContracts";
import { LST_EXIT_KEEP_LABEL, METEORA_EXIT_WITHDRAW_LABEL, METEORA_PREPARING, orcaExitKeepAccessibleName, orcaExitKeepItemName } from "../../state/approvedCopy";

interface Props {
  exit: NonNullable<SuggestionReviewDetails["orcaExit"]>;
  /** Keep (the Dismiss menu). Absent → only Cancel. */
  onDismiss?: (untilMs: number | null, duration: DismissDuration) => void;
  demo?: boolean;
  onClose: () => void;
  /** The review's subpage: its title and Back while a step is open; null when this footer is showing. */
  onStepChange: (s: { active: boolean; onBack?: () => void; backDisabled?: boolean; title: string } | null) => void;
  /** A transaction was sent, then the withdrawal landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
}

export default function OrcaExitFooter({ exit, onDismiss, demo = false, onClose, onStepChange, onProgress }: Props) {
  const flow = useOrcaWithdrawFlow(exit.row, { onProgress, demo });
  const { inStep, stepTitle, back, ended, notice, setNotice, phase } = flow;

  // While a step is open the review shows it as its subpage: the step's title, and Back to this footer while nothing has
  // been sent (greyed while the wallet or the chain is answering; gone once it has ended).
  useEffect(() => {
    if (!inStep || stepTitle == null) { onStepChange(null); return; }
    onStepChange({ active: true, title: stepTitle, ...(back ? { onBack: back } : !ended ? { backDisabled: true } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inStep, stepTitle, back == null, ended]);

  if (inStep) return <OrcaWithdrawSteps flow={flow} onClose={onClose} />;

  const preparing = phase.kind === "preparing";
  const pair = exit.row.symbol;
  return (
    <>
      {notice && <InfoBanner title={notice.heading} description={notice.body} />}
      <ModalActionsFooter
        {...(onDismiss
          ? {
              secondary: {
                kind: "menu" as const,
                label: LST_EXIT_KEEP_LABEL,
                ariaLabel: orcaExitKeepAccessibleName(pair),
                disabled: preparing,
                items: DISMISS_DURATION_OPTIONS.map((o) => ({
                  kind: "button" as const,
                  label: o.label,
                  accessibleName: orcaExitKeepItemName(pair, o.label, o.duration === "forever"),
                  onClick: () => onDismiss(dismissUntilMs(o.duration, Date.now()), o.duration),
                })),
              },
            }
          : { onSecondary: onClose })}
        primary={{
          kind: "button",
          label: METEORA_EXIT_WITHDRAW_LABEL,
          busy: preparing,
          busyStatus: METEORA_PREPARING,
          onClick: () => { setNotice(null); void flow.start(ORCA_WITHDRAW_ALL_BPS); },
        }}
      />
    </>
  );
}
