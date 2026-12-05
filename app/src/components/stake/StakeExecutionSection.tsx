/**
 * StakeExecutionSection — a review's footer for a native SOL stake, unstake or withdrawal, and the
 * confirm step that footer opens. The counterpart of LendExecutionSection and SwapExecutionSection.
 *
 * A review renders this where its footer goes. Before the step is open it is the footer: Cancel beside
 * Stake / Unstake / Withdraw (or the remedy when there is no usable wallet). Once pressed it is the
 * confirm step (StakeFlowSection), and the host is told through `onStepChange` so it can show the
 * step's title and back control in its own header and hide its body behind the step.
 *
 * THE AMOUNT IS GIVEN, NEVER TYPED. A stake's amount is the suggestion's; an unstake or a withdrawal
 * acts on whole stake accounts the user picked in the review. There is no amount field anywhere.
 */
import { useContext, useEffect, useLayoutEffect, useState } from "react";
import ModalActionsFooter from "../ModalActionsFooter";
import StakeFlowSection, { type StakeAction, type StakeFlowPreset, type StakeProgress, type StakeStepHeader } from "./StakeFlowSection";
import { StakeExecutionSeamContext } from "./stakeExecutionSeam";
import { useLendWallet } from "../lend/useLendWallet";
import { deriveLendEntry } from "../../suggestions/lendExecution/lendFlow";
import { CONNECT_WALLET_LABEL, LEND_CANCEL_LABEL, SWAP_ENTRY_RECONNECT_LABEL, SWAP_ENTRY_RECONNECTING, stakeContinueLabel } from "../../state/approvedCopy";

/** What the host's header shows while the step is open. The same shape the lend and swap sections report. */
export interface StakeStep {
  active: boolean;
  /** DIRECT mode, before there is a step to show: the host keeps its screen but LOCKS it (no editing mid-flow). */
  busy?: boolean;
  /** Absent once the step has ended on chain: there is nothing to go back to. */
  onBack?: () => void;
  /** Shown, greyed, while the wallet or the chain is answering. */
  backDisabled?: boolean;
  title: string;
}

interface Props {
  action: StakeAction;
  /** The suggestion (or review) this belongs to — sent with the request. */
  actionId: string;
  apyText?: string | null;
  /**
   * Nothing to act on yet (an unstake review with no stake account ticked): the button is shown,
   * disabled — it stays where it is and visibly cannot be used.
   */
  disabled?: boolean;
  onClose: () => void;
  /** Opens the app's Connect Wallet dialog. Offered only when no wallet is known here to reconnect to. */
  onConnectWallet?: () => void;
  onProgress?: (progress: StakeProgress) => void;
  onStepChange?: (step: StakeStep | null) => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY: open directly on the confirm step, frozen at this state. */
  preset?: StakeFlowPreset;
  /** Shown at the review footer's left, opposite the buttons: the total of the stakes ticked. */
  footerLead?: React.ReactNode;
  /** The typed amount cannot be used yet: the primary button is shown with this label, disabled. */
  blockedLabel?: string | null;
  /** No review step: the press prepares and goes straight to the wallet (StakeFlowSection `direct`). */
  direct?: boolean;
}

export default function StakeExecutionSection({ action, actionId, apyText = null, disabled = false, onClose, onConnectWallet, onProgress, onStepChange, demo = false, preset, footerLead, blockedLabel = null, direct = false }: Props) {
  const [stepOpen, setStepOpen] = useState(preset != null);
  const [header, setHeader] = useState<StakeStepHeader | null>(null);
  const back = () => { setStepOpen(false); setHeader(null); };

  // The host's header follows the step: its title, and a back control that is available, disabled or gone.
  useEffect(() => {
    if (!onStepChange) return;
    if (!stepOpen) { onStepChange(null); return; }
    // DIRECT, nothing to show yet (or the step has not reported): the host's screen stays, locked.
    if (header == null || header.inline) { onStepChange(direct ? { active: false, busy: true, title: header?.title ?? "" } : null); return; }
    onStepChange({ active: true, title: header.title, onBack: header.back === "hidden" ? undefined : back, backDisabled: header.back === "disabled" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepOpen, header]);

  /**
   * THE WALLET LINK IS REOPENED BY THE PRESS THAT NEEDS IT — the same rule as Swap and Kamino. After a
   * page refresh the session is still signed in but the wallet's live link is gone. The button stays
   * a working button: pressing it reopens the link, spinning in place, and then opens the step. If
   * that does not produce a usable wallet the button becomes Reconnect Wallet, which tries again and
   * does not carry on by itself.
   */
  const wallet = useLendWallet(useContext(StakeExecutionSeamContext));
  const walletReady = wallet.publicKey != null;
  const [awaitingWallet, setAwaitingWallet] = useState<"continue" | "reconnect" | null>(null);
  const [walletFailed, setWalletFailed] = useState(false);
  const entry = deriveLendEntry({
    demo,
    walletReady,
    canReconnect: wallet.link.canReconnect,
    reconnectFailed: walletFailed,
    canChooseWallet: onConnectWallet != null,
  });
  const startReconnect = (then: "continue" | "reconnect") => {
    if (!wallet.link.canReconnect || awaitingWallet != null) return;
    setAwaitingWallet(then);
    wallet.link.reconnect();
  };
  // How a reconnect ends. A LAYOUT effect, so the press that asked for it carries straight on.
  const walletLinkStatus = wallet.link.status;
  useLayoutEffect(() => {
    if (awaitingWallet == null) return;
    if (walletReady) {
      const was = awaitingWallet;
      setAwaitingWallet(null);
      setWalletFailed(false);
      // Only the pressed Stake / Unstake / Withdraw continues. Reconnect Wallet stops here and the button returns.
      if (was === "continue") setStepOpen(true);
      return;
    }
    // "connected" without a usable wallet is a wallet on a different account from the session's.
    if (walletLinkStatus === "failed" || walletLinkStatus === "connected") {
      setAwaitingWallet(null);
      setWalletFailed(true);
    }
  }, [awaitingWallet, walletReady, walletLinkStatus]);

  if (stepOpen) {
    return (
      <StakeFlowSection
        action={action}
        actionId={actionId}
        apyText={apyText}
        onBack={back}
        onClose={onClose}
        onProgress={onProgress}
        onHeader={setHeader}
        preset={preset}
        demo={demo}
        direct={direct}
      />
    );
  }

  const label = stakeContinueLabel(action.kind);
  /** A primary button holding a wait in place: its label keeps the width, a spinner shows, and the wait is announced. */
  const busyButton = (text: string) => (
    <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
      <span className="cta-hold__label" aria-hidden="true">{text}</span>
      <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
      <span role="status" aria-live="polite" className="sr-only">{SWAP_ENTRY_RECONNECTING}</span>
    </button>
  );
  const cancel = <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>;
  const lead = footerLead != null ? <div className="review-modal__footer-lead">{footerLead}</div> : null;

  if (entry === "continue" || entry === "relink") {
    // Nothing chosen yet (or a typed amount that cannot be used): the same button, visibly unavailable.
    if (disabled || blockedLabel != null) {
      return (
        <div className="review-modal__footer review-modal__footer--actions">
          {lead}
          {cancel}
          {/* Nothing is ticked. The button keeps its place, greyed; ticking a stake restores it. */}
          <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}>
            <span>{blockedLabel ?? label}</span>
          </button>
        </div>
      );
    }
    if (entry === "continue") {
      return <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label, onClick: () => setStepOpen(true) }} lead={footerLead} />;
    }
    // The same button, working: the press reopens the wallet link and carries on into the step.
    return (
      <div className="review-modal__footer review-modal__footer--actions">
        {lead}
        {cancel}
        {awaitingWallet === "continue" ? busyButton(label) : (
          <button type="button" className="review-modal__primary-action" onClick={() => startReconnect("continue")}>
            <span>{label}</span>
          </button>
        )}
      </div>
    );
  }
  if (entry === "reconnect") {
    // Reopening was tried and did not work: the remedy takes the button's place.
    return (
      <div className="review-modal__footer review-modal__footer--actions">
        {lead}
        {cancel}
        {awaitingWallet === "reconnect" ? busyButton(SWAP_ENTRY_RECONNECT_LABEL) : (
          <button type="button" className="review-modal__primary-action" onClick={() => startReconnect("reconnect")}>
            <span>{SWAP_ENTRY_RECONNECT_LABEL}</span>
          </button>
        )}
      </div>
    );
  }
  if (entry === "connect_wallet" && onConnectWallet) {
    return <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: CONNECT_WALLET_LABEL, onClick: onConnectWallet }} lead={footerLead} />;
  }
  return <div className="review-modal__footer review-modal__footer--actions">{lead}{cancel}</div>;
}
