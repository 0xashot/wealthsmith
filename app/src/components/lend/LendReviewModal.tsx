/**
 * LendReviewModal — the review of a Kamino USDC deposit (or a given withdrawal), and its confirm step.
 *
 * Same modal shell as every other suggestion review. The review states the amount, the variable APY
 * and what the product is; its primary button opens the confirm step as a subpage, where the exact
 * transaction terms are shown and approved in the user's own wallet. WealthSmith never holds the
 * funds and never signs.
 *
 * The footer and the confirm step are LendExecutionSection — the same component the Rebalance review
 * uses for its Kamino withdrawal. The amount is always given; there is no field to type one in.
 */
import { useEffect, useId, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import LendExecutionSection, { type LendStep } from "./LendExecutionSection";
import type { LendFlowPreset, LendProgress } from "./LendFlowSection";
import { formatUsdcTokens } from "./LendConfirmSheet";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { LEND_APY_LABEL, LEND_FROM_BUFFER_LABEL, LEND_FROM_BUFFER_TOOLTIP, LEND_RATE_UNAVAILABLE_TOOLTIP, LEND_RATE_UNAVAILABLE_VALUE, LEND_STAYS_IN_WALLET_LABEL, SWAP_CONFIRM_BACK_LABEL, lendAmountLabel, lendWithdrawAllText } from "../../state/approvedCopy";
import InfoPopover from "../InfoPopover";
import ModalActionsFooter from "../ModalActionsFooter";

/** Everything the review shows. Built by the engine side; this component formats nothing but the amount. */
export interface LendReviewModel {
  /** The suggestion this review belongs to — also the action id sent with the request. */
  id: string;
  kind: LendActionKind;
  title: string;
  description: string;
  /** USDC, raw (6 decimals) — or "all" for a withdrawal of the whole position. */
  amountRaw: string;
  /** With `amountRaw: "all"`: the position's value in raw USDC, shown as an approximation. */
  approxAllRaw?: string;
  /** "~6.42%", or null when no fresh APY is known. */
  apyText: string | null;
  keyFacts: readonly string[];
  /** Deposit that includes Safety Buffer money: that part, and the USDC left in the wallet (raw). Both or neither. */
  fromBufferRaw?: string;
  staysInWalletRaw?: string;
  /** No trusted rate: "Not available", and the button opens Kamino's own app instead of preparing a transaction. */
  handoff?: { url: string; ctaLabel: string };
}

interface Props {
  review: LendReviewModel;
  onClose: () => void;
  /**
   * Opens the app's Connect Wallet dialog. Offered only when no wallet is known here to reconnect to;
   * whether a wallet is there, and reopening its link, is the section's own business (useLendWallet).
   */
  onConnectWallet?: () => void;
  onProgress?: (progress: LendProgress) => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY: open directly on the confirm step, frozen at this state. */
  preset?: LendFlowPreset;
}

export default function LendReviewModal({ review, onClose, onConnectWallet, onProgress, demo = false, preset }: Props) {
  useScrollLock();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const reasonId = useId();
  // The confirm step, as the section reports it: its title and its back control.
  const [step, setStep] = useState<LendStep | null>(null);
  const stepOpen = step?.active === true;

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

  const amount = review.amountRaw === "all"
    ? (review.approxAllRaw ? lendWithdrawAllText(formatUsdcTokens(review.approxAllRaw)) : "All")
    : `${formatUsdcTokens(review.amountRaw)} USDC`;

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={reasonId} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            {stepOpen ? (
              <div className="review-modal__subpage-heading">
                {/* Disabled, not removed, while the wallet or the chain is answering: the control
                    stays where it was and visibly cannot be used. Gone once the step has ended. */}
                {step!.onBack && (
                  <button type="button" className="review-modal__back" onClick={step!.onBack} disabled={step!.backDisabled === true} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                    <ButtonIcon src={chevronLeftUrl} size={18} />
                  </button>
                )}
                <h2 id={titleId} className="modal__title">{step!.title}</h2>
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
          <section className="review-modal__section" aria-label="Recommendation">
            <p id={reasonId} className="modal__intro">{review.description}</p>
          </section>
          <section className="review-modal__section" aria-label="Details">
            <dl className="review-modal__metrics">
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{lendAmountLabel(review.kind)}</dt>
                <dd className="review-modal__metric-value">{amount}</dd>
              </div>
              {review.apyText ? (
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{LEND_APY_LABEL}</dt>
                  <dd className="review-modal__metric-value">{review.apyText}</dd>
                </div>
              ) : review.handoff ? (
                // No trusted rate: said plainly, never a stale or published-only figure (as the staking review does).
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{LEND_APY_LABEL} <InfoPopover label={`${LEND_APY_LABEL} — more info`} strategy="fixed">{LEND_RATE_UNAVAILABLE_TOOLTIP}</InfoPopover></dt>
                  <dd className="review-modal__metric-value">{LEND_RATE_UNAVAILABLE_VALUE}</dd>
                </div>
              ) : null}
              {/* Part of this deposit is Safety Buffer money: say how much, and what is left in the wallet. */}
              {review.fromBufferRaw != null && review.staysInWalletRaw != null && (
                <>
                  <div className="review-modal__metric">
                    <dt className="review-modal__metric-label">{LEND_FROM_BUFFER_LABEL} <InfoPopover label={`${LEND_FROM_BUFFER_LABEL} — more info`} strategy="fixed">{LEND_FROM_BUFFER_TOOLTIP}</InfoPopover></dt>
                    <dd className="review-modal__metric-value">{formatUsdcTokens(review.fromBufferRaw)} USDC</dd>
                  </div>
                  <div className="review-modal__metric">
                    <dt className="review-modal__metric-label">{LEND_STAYS_IN_WALLET_LABEL}</dt>
                    <dd className="review-modal__metric-value">{formatUsdcTokens(review.staysInWalletRaw)} USDC</dd>
                  </div>
                </>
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
        {review.handoff ? (
          // No trusted rate → no in-app deposit: a read-only hand-off to Kamino's own app, in a new tab.
          <ModalActionsFooter
            onSecondary={onClose}
            primary={{
              kind: "external-link",
              label: review.handoff.ctaLabel,
              href: review.handoff.url,
              newTab: true,
              ariaLabel: `${review.handoff.ctaLabel}. Opens the protocol page in a new tab. No transaction is created.`,
            }}
          />
        ) : (
        <LendExecutionSection
          kind={review.kind}
          actionId={review.id}
          amountRaw={review.amountRaw}
          approxAllRaw={review.approxAllRaw}
          apyText={review.apyText}
          onClose={onClose}
          onConnectWallet={onConnectWallet}
          onProgress={onProgress}
          onStepChange={setStep}
          demo={demo}
          preset={preset}
        />
        )}
      </div>
    </div>
  );
}
