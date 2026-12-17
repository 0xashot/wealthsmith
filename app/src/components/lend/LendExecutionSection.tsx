/**
 * LendExecutionSection — a review's footer for a Kamino USDC deposit or withdrawal, and the confirm
 * step that footer opens. The counterpart of SwapExecutionSection.
 *
 * A review renders this where its footer goes. Before the step is open it is the footer: Cancel beside
 * Deposit / Withdraw (or the remedy when there is no usable wallet). Once pressed it is the confirm
 * step (LendFlowSection), and the host is told through `onStepChange` so it can show the step's title
 * and back control in its own header and hide its body behind the step.
 *
 * Two reviews use it: the deposit review (LendReviewModal) and the Rebalance review, when the USDC it
 * moves sits in Kamino and has to be withdrawn first (SuggestionReviewModal).
 *
 * THE AMOUNT. From a suggestion it is given, never typed: a deposit's is the engine's amount, a withdrawal's is
 * the amount the suggestion names. From the Portfolio row (2026-12-04) the review has an amount field, and
 * until what it holds is usable the primary button is shown DISABLED with `blockedLabel` ("Enter an Amount").
 */
import { useContext, useEffect, useId, useLayoutEffect, useState } from "react";
import ModalActionsFooter from "../ModalActionsFooter";
import LendFlowSection, { type LendFlowPreset, type LendProgress, type LendStepHeader } from "./LendFlowSection";
import BufferMoveSteps, { type BufferMovePreset } from "./BufferMoveSteps";
import { LendVaultContext, LendVenueContext } from "./lendVenueContext";
import type { LendVenueId } from "../../suggestions/lendExecution/lendExecutionContracts";
import type { KaminoVaultRef, BufferWithdrawSheet } from "../../suggestions/lendExecution/lendReviewModels";
import { LendExecutionSeamContext } from "./lendExecutionSeam";
import { useLendWallet } from "./useLendWallet";
import { deriveLendEntry } from "../../suggestions/lendExecution/lendFlow";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { CONNECT_WALLET_LABEL, LEND_CANCEL_LABEL, SWAP_ENTRY_RECONNECT_LABEL, SWAP_ENTRY_RECONNECTING, lendConfirmDemoDisabled, lendContinueLabel } from "../../state/approvedCopy";

/** What the host's header shows while the step is open. The same shape SwapExecutionSection reports. */
export interface LendStep {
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
  kind: LendActionKind;
  /** The suggestion (or review) this belongs to — sent with the request. */
  actionId: string;
  /** USDC raw (6 decimals), or "all" for a withdrawal of the whole position. */
  amountRaw: string;
  /** With `amountRaw: "all"`: the position's value, shown until the exact figure is known. */
  approxAllRaw?: string;
  apyText?: string | null;
  onClose: () => void;
  /** Opens the app's Connect Wallet dialog. Offered only when no wallet is known here to reconnect to. */
  onConnectWallet?: () => void;
  onProgress?: (progress: LendProgress) => void;
  onStepChange?: (step: LendStep | null) => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY: open directly on the confirm step, frozen at this state. */
  preset?: LendFlowPreset;
  /** The typed amount cannot be used yet: the primary button is disabled and says why. */
  blockedLabel?: string | null;
  /** No review step: the press prepares and goes straight to the wallet (LendFlowSection `direct`). */
  direct?: boolean;
  /**
   * Where it goes, when the host does not already say so (2026-12-17: the Safety Buffer card's review, which provides no
   * venue of its own). Given, the step is wrapped in LendVenueContext / LendVaultContext; absent, nothing is wrapped and
   * the host's own contexts apply, exactly as before.
   */
  venue?: LendVenueId;
  vault?: KaminoVaultRef | null;
  /** The primary button's label, when it is not the plain Deposit / Withdraw. */
  continueLabel?: string;
  /** THE SAFETY BUFFER MOVE: after this withdrawal (everything, from `vault`) landed, a deposit of the gap (BufferMoveSteps). */
  thenDeposit?: { gapRaw: string; apyText: string | null };
  /** REVIEW SURFACES ONLY, with `thenDeposit`: open the two steps at a stage. */
  movePreset?: BufferMovePreset;
  /** The Safety Buffer withdrawal: its confirm step shows the review's cards (LendConfirmSheet `bufferSheet`). */
  bufferSheet?: BufferWithdrawSheet;
}

export default function LendExecutionSection({ kind, actionId, amountRaw, approxAllRaw, apyText = null, onClose, onConnectWallet, onProgress, onStepChange, demo = false, preset, blockedLabel = null, direct = false, venue, vault, continueLabel, thenDeposit, movePreset, bufferSheet }: Props) {
  const [stepOpen, setStepOpen] = useState(preset != null || movePreset != null);
  const [header, setHeader] = useState<LendStepHeader | null>(null);
  const demoTipId = useId();
  // Back to the review — unless the step's header says where its back control goes (the Safety Buffer move's step 2).
  const back = () => {
    if (header?.onBack) { header.onBack(); return; }
    setStepOpen(false); setHeader(null);
  };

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
   * THE WALLET LINK IS REOPENED BY THE PRESS THAT NEEDS IT — the same rule as Swap. After a page
   * refresh the session is still signed in but the wallet's live link is gone. The button stays a
   * working button: pressing it reopens the link, spinning in place, and then opens the step. If that
   * does not produce a usable wallet the button becomes Reconnect Wallet, which tries again and does
   * not carry on by itself.
   */
  const lendWallet = useLendWallet(useContext(LendExecutionSeamContext));
  const walletReady = lendWallet.publicKey != null;
  const [awaitingWallet, setAwaitingWallet] = useState<"continue" | "reconnect" | null>(null);
  const [walletFailed, setWalletFailed] = useState(false);
  const entry = deriveLendEntry({
    demo,
    walletReady,
    canReconnect: lendWallet.link.canReconnect,
    reconnectFailed: walletFailed,
    canChooseWallet: onConnectWallet != null,
  });
  const startReconnect = (then: "continue" | "reconnect") => {
    if (!lendWallet.link.canReconnect || awaitingWallet != null) return;
    setAwaitingWallet(then);
    lendWallet.link.reconnect();
  };
  // How a reconnect ends. A LAYOUT effect, so the press that asked for it carries straight on.
  const walletLinkStatus = lendWallet.link.status;
  useLayoutEffect(() => {
    if (awaitingWallet == null) return;
    if (walletReady) {
      const was = awaitingWallet;
      setAwaitingWallet(null);
      setWalletFailed(false);
      // Only the pressed Deposit / Withdraw continues. Reconnect Wallet stops here and the button returns.
      if (was === "continue") setStepOpen(true);
      return;
    }
    // "connected" without a usable wallet is a wallet on a different account from the session's.
    if (walletLinkStatus === "failed" || walletLinkStatus === "connected") {
      setAwaitingWallet(null);
      setWalletFailed(true);
    }
  }, [awaitingWallet, walletReady, walletLinkStatus]);

  if (stepOpen && thenDeposit && vault && approxAllRaw) {
    return (
      <BufferMoveSteps
        actionId={actionId}
        vault={vault}
        approxAllRaw={approxAllRaw}
        thenDeposit={thenDeposit}
        onBackToReview={back}
        onClose={onClose}
        onProgress={onProgress}
        onHeader={setHeader}
        demo={demo}
        preset={movePreset}
      />
    );
  }
  if (stepOpen) {
    const flow = (
      <LendFlowSection
        kind={kind}
        actionId={actionId}
        amountRaw={amountRaw}
        approxAllRaw={approxAllRaw}
        apyText={apyText}
        onBack={back}
        onClose={onClose}
        onProgress={onProgress}
        onHeader={setHeader}
        preset={preset}
        demo={demo}
        direct={direct}
        bufferSheet={bufferSheet}
      />
    );
    return venue == null ? flow : (
      <LendVenueContext.Provider value={venue}>
        <LendVaultContext.Provider value={vault ?? null}>{flow}</LendVaultContext.Provider>
      </LendVenueContext.Provider>
    );
  }

  const label = continueLabel ?? lendContinueLabel(kind);
  /** A primary button holding a wait in place: its label keeps the width, a spinner shows, and the wait is announced. */
  const busyButton = (text: string) => (
    <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
      <span className="cta-hold__label" aria-hidden="true">{text}</span>
      <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
      <span role="status" aria-live="polite" className="sr-only">{SWAP_ENTRY_RECONNECTING}</span>
    </button>
  );
  const cancel = <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>;

  // An amount the user typed that cannot be used yet. Disabled, not hidden: the button stays where it will be,
  // and its label says what to do. aria-disabled keeps it focusable, so the reason is announced.
  if (blockedLabel != null && (entry === "continue" || entry === "relink")) {
    return (
      <div className="review-modal__footer review-modal__footer--actions">
        {cancel}
        <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}>
          <span>{blockedLabel}</span>
        </button>
      </div>
    );
  }

  // DEMO MODE, no review step (the Portfolio row's Deposit / Withdraw): THIS button is the one that would send, so
  // here it is shown, disabled, and says why on hover and focus — everything before it works (Ashot, 2026-12-06).
  if (demo && direct && entry === "continue") {
    return (
      <div className="review-modal__footer review-modal__footer--actions">
        {cancel}
        <span className="swap-confirm__approve-wrap">
          <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" aria-describedby={demoTipId} onClick={(e) => e.preventDefault()}>
            <span>{label}</span>
          </button>
          <span className="swap-confirm__approve-tip" role="tooltip" id={demoTipId}>{lendConfirmDemoDisabled(kind)}</span>
        </span>
      </div>
    );
  }
  if (entry === "continue") {
    return <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label, onClick: () => setStepOpen(true) }} />;
  }
  if (entry === "relink") {
    // The same button, working: the press reopens the wallet link and carries on into the step.
    return (
      <div className="review-modal__footer review-modal__footer--actions">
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
    return <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: CONNECT_WALLET_LABEL, onClick: onConnectWallet }} />;
  }
  return <div className="review-modal__footer review-modal__footer--actions">{cancel}</div>;
}
