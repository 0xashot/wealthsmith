/**
 * LendReviewModal — the review of a Kamino USDC deposit or withdrawal, and its confirm step.
 *
 * Same modal shell as every other suggestion review. The review states the amount, the variable
 * APY, what the product is and what can go wrong; its primary button opens the confirm step as a
 * subpage (LendFlowSection), where the exact transaction terms are shown and approved in the
 * user's own wallet. WealthSmith never holds the funds and never signs.
 */
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter from "../ModalActionsFooter";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import LendFlowSection, { type LendFlowPreset, type LendProgress, type LendStepHeader } from "./LendFlowSection";
import { formatUsdcTokens } from "./LendConfirmSheet";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { parseWithdrawAmount } from "../../suggestions/lendExecution/lendReviewModels";
import { deriveLendEntry } from "../../suggestions/lendExecution/lendFlow";
import { LendExecutionSeamContext } from "./lendExecutionSeam";
import { useLendWallet } from "./useLendWallet";
import {
  CONNECT_WALLET_LABEL, LEND_APY_LABEL, LEND_CANCEL_LABEL, LEND_WITHDRAW_AMOUNT_LABEL, LEND_WITHDRAW_AMOUNT_PLACEHOLDER, LEND_WITHDRAW_ERROR_INVALID,
  LEND_WITHDRAW_ERROR_MINIMUM, LEND_WITHDRAW_MAX_LABEL, SWAP_CONFIRM_BACK_LABEL, SWAP_ENTRY_RECONNECT_LABEL, SWAP_ENTRY_RECONNECTING, lendAmountLabel, lendContinueLabel, lendWithdrawAvailable, lendWithdrawErrorAbove,
} from "../../state/approvedCopy";

/** Everything the review shows. Built by the engine side; this component formats nothing but the amount. */
export interface LendReviewModel {
  /** The suggestion (or position) this review belongs to — also the action id sent with the request. */
  id: string;
  kind: LendActionKind;
  title: string;
  description: string;
  /** USDC, raw (6 decimals). "" when the user sets the amount (a withdrawal with `availableRaw`). */
  amountRaw: string;
  /** Withdraw only: the position's value in raw USDC. Present → the review asks for an amount, with Max. */
  availableRaw?: string;
  /** "~6.42% variable APY", or null when no fresh APY is known. */
  apyText: string | null;
  keyFacts: readonly string[];
  /** The risk disclosure, shown on the review — never moved behind a link. */
  riskTitle: string;
  riskDisclosure: string;
}

interface Props {
  review: LendReviewModel;
  onClose: () => void;
  /**
   * Opens the app's Connect Wallet dialog. Offered only when no wallet is known here to reconnect to;
   * whether a wallet is there, and reopening its link, is this review's own business (useLendWallet).
   */
  onConnectWallet?: () => void;
  onProgress?: (progress: LendProgress) => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY: open directly on the confirm step, frozen at this state. */
  preset?: LendFlowPreset;
}

/** "15496523861" → "15496.523861": the plain number a field holds — no separators. */
function rawToPlain(raw: string): string {
  return formatUsdcTokens(raw).replace(/,/g, "");
}

export default function LendReviewModal({ review, onClose, onConnectWallet, onProgress, demo = false, preset }: Props) {
  useScrollLock();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const reasonId = useId();
  const [stepOpen, setStepOpen] = useState(preset != null);
  const [header, setHeader] = useState<LendStepHeader | null>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (e.key !== "Tab") return;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (!focusables || focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const back = () => { setStepOpen(false); setHeader(null); };
  // A WITHDRAWAL THE USER SIZES. With `availableRaw` the amount is typed (or Max); otherwise it is
  // given — a deposit's amount comes from the engine, never from a field.
  const fieldId = useId();
  const helpId = useId();
  const available = review.kind === "withdraw" && review.availableRaw != null ? review.availableRaw : null;
  const [typed, setTyped] = useState("");
  const parsed = available != null ? parseWithdrawAmount(typed, available) : null;
  const availableText = available != null ? formatUsdcTokens(available) : "";
  // An error is shown for what was typed, never for an empty field.
  const fieldError = parsed == null || parsed.ok || parsed.error === "empty" ? null
    : parsed.error === "above_available" ? lendWithdrawErrorAbove(availableText)
    : parsed.error === "below_minimum" ? LEND_WITHDRAW_ERROR_MINIMUM
    : LEND_WITHDRAW_ERROR_INVALID;
  const requestRaw = available != null ? (parsed?.ok ? parsed.amountRaw : null) : review.amountRaw;
  const amount = `${formatUsdcTokens(review.amountRaw)} USDC`;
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
    hasAmount: requestRaw != null,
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
  /** A primary button holding a wait in place: its label keeps the width, a spinner shows, and the wait is announced. */
  const busyButton = (label: string) => (
    <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
      <span className="cta-hold__label" aria-hidden="true">{label}</span>
      <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
      <span role="status" aria-live="polite" className="sr-only">{SWAP_ENTRY_RECONNECTING}</span>
    </button>
  );

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={reasonId} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            {stepOpen && header ? (
              <div className="review-modal__subpage-heading">
                {/* Disabled, not removed, while the wallet or the chain is answering: the control
                    stays where it was and visibly cannot be used. */}
                {header.back !== "hidden" && (
                  <button type="button" className="review-modal__back" onClick={back} disabled={header.back === "disabled"} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                    <ButtonIcon src={chevronLeftUrl} size={18} />
                  </button>
                )}
                <h2 id={titleId} className="modal__title">{header.title}</h2>
              </div>
            ) : (
              <h2 id={titleId} className="modal__title">{review.title}</h2>
            )}
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close review details" onClick={onClose}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>
        {/* Hidden, not unmounted, behind the step — Back returns to exactly what was read. */}
        <div className={`review-modal__body${stepOpen ? " review-modal__body--behind-subpage" : ""}`}>
          {/* First in the body, directly under the title — where every other review puts its banner.
              The risk disclosure is read before the amount, not after it. */}
          <InfoBanner title={review.riskTitle} description={review.riskDisclosure} />
          <section className="review-modal__section" aria-label="Recommendation">
            <p id={reasonId} className="modal__intro">{review.description}</p>
          </section>
          <section className="review-modal__section" aria-label="Details">
            {available != null && (
              <div className="goal-field lend-amount">
                <label className="goal-field__label" htmlFor={fieldId}>{LEND_WITHDRAW_AMOUNT_LABEL}</label>
                <div className="lend-amount__row">
                  <input
                    id={fieldId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className="goal-input"
                    placeholder={LEND_WITHDRAW_AMOUNT_PLACEHOLDER}
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    aria-describedby={helpId}
                    aria-invalid={fieldError ? true : undefined}
                  />
                  {/* Max fills in the whole position; a full amount is sent as a withdrawal of everything. */}
                  <button type="button" className="review-modal__tertiary-action lend-amount__max" onClick={() => setTyped(rawToPlain(available))}>
                    {LEND_WITHDRAW_MAX_LABEL}
                  </button>
                </div>
                <p id={helpId} className={fieldError ? "goal-field__error" : "goal-field__helper"} role={fieldError ? "alert" : undefined}>
                  {fieldError ?? lendWithdrawAvailable(availableText)}
                </p>
              </div>
            )}
            <dl className="review-modal__metrics">
              {available == null && (
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{lendAmountLabel(review.kind)}</dt>
                  <dd className="review-modal__metric-value">{amount}</dd>
                </div>
              )}
              {review.apyText && (
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{LEND_APY_LABEL}</dt>
                  <dd className="review-modal__metric-value">{review.apyText}</dd>
                </div>
              )}
            </dl>
          </section>
          {review.keyFacts.length > 0 && (
            <section className="review-modal__section" aria-label="Key facts">
              <ul className="review-modal__bullets">
                {review.keyFacts.map((fact) => <li key={fact}>{fact}</li>)}
              </ul>
            </section>
          )}
        </div>
        {stepOpen ? (
          <LendFlowSection
            kind={review.kind}
            actionId={review.id}
            amountRaw={requestRaw ?? review.amountRaw}
            approxAllRaw={available ?? undefined}
            apyText={review.apyText}
            onBack={back}
            onClose={onClose}
            onProgress={onProgress}
            onHeader={setHeader}
            preset={preset}
            demo={demo}
          />
        ) : entry === "needs_amount" ? (
          // No valid amount yet: the button is there, visibly unavailable — not missing.
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>
            <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" onClick={(e) => e.preventDefault()}>
              <span>{lendContinueLabel(review.kind)}</span>
            </button>
          </div>
        ) : entry === "continue" ? (
          <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: lendContinueLabel(review.kind), onClick: () => setStepOpen(true) }} />
        ) : entry === "relink" ? (
          // The same button, working: the press reopens the wallet link and carries on into the step.
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>
            {awaitingWallet === "continue" ? busyButton(lendContinueLabel(review.kind)) : (
              <button type="button" className="review-modal__primary-action" onClick={() => startReconnect("continue")}>
                <span>{lendContinueLabel(review.kind)}</span>
              </button>
            )}
          </div>
        ) : entry === "reconnect" ? (
          // Reopening was tried and did not work: the remedy takes the button's place.
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>
            {awaitingWallet === "reconnect" ? busyButton(SWAP_ENTRY_RECONNECT_LABEL) : (
              <button type="button" className="review-modal__primary-action" onClick={() => startReconnect("reconnect")}>
                <span>{SWAP_ENTRY_RECONNECT_LABEL}</span>
              </button>
            )}
          </div>
        ) : entry === "connect_wallet" && onConnectWallet ? (
          <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: CONNECT_WALLET_LABEL, onClick: onConnectWallet }} />
        ) : (
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>
          </div>
        )}
      </div>
    </div>
  );
}
