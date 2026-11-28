/**
 * LendReviewModal — the review of a Kamino USDC deposit or withdrawal, and its confirm step.
 *
 * Same modal shell as every other suggestion review. The review states the amount, the variable
 * APY, what the product is and what can go wrong; its primary button opens the confirm step as a
 * subpage (LendFlowSection), where the exact transaction terms are shown and approved in the
 * user's own wallet. WealthSmith never holds the funds and never signs.
 */
import { useEffect, useId, useRef, useState } from "react";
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
import {
  CONNECT_WALLET_LABEL, LEND_APY_LABEL, LEND_CANCEL_LABEL, LEND_WITHDRAW_AMOUNT_LABEL, LEND_WITHDRAW_AMOUNT_PLACEHOLDER, LEND_WITHDRAW_ERROR_INVALID,
  LEND_WITHDRAW_ERROR_MINIMUM, LEND_WITHDRAW_MAX_LABEL, SWAP_CONFIRM_BACK_LABEL, lendAmountLabel, lendContinueLabel, lendWithdrawAvailable, lendWithdrawErrorAbove,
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
  /** True when a wallet is connected. Without one the primary button offers Connect Wallet instead. */
  walletConnected: boolean;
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

export default function LendReviewModal({ review, onClose, walletConnected, onConnectWallet, onProgress, demo = false, preset }: Props) {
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
  // A demo has no wallet to connect and still needs to walk the step, so it always opens it.
  const canOpenStep = walletConnected || demo;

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
        ) : canOpenStep && requestRaw == null ? (
          // No valid amount yet: the button is there, visibly unavailable — not missing.
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>
            <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" onClick={(e) => e.preventDefault()}>
              <span>{lendContinueLabel(review.kind)}</span>
            </button>
          </div>
        ) : canOpenStep ? (
          <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: lendContinueLabel(review.kind), onClick: () => setStepOpen(true) }} />
        ) : onConnectWallet ? (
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
