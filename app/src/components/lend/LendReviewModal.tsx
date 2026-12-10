/**
 * LendReviewModal — the review of a Kamino USDC deposit (or a given withdrawal), and its confirm step.
 *
 * Same modal shell as every other suggestion review. The review states the amount, the variable APY
 * and what the product is; its primary button opens the confirm step as a subpage, where the exact
 * transaction terms are shown and approved in the user's own wallet. WealthSmith never holds the
 * funds and never signs.
 *
 * The footer and the confirm step are LendExecutionSection — the same component the Rebalance review
 * uses for its Kamino withdrawal.
 *
 * THE AMOUNT. From a suggestion it is given. Opened from the Portfolio row (`review.amountEntry`, Ashot
 * 2026-12-04, after a Mobbin review of Kraken / Uniswap / Glow / Base) the user types it: one USDC field with
 * Max inside it, the balance above it, the dollar value under it; the facts below follow the amount, and the
 * primary button stays Deposit / Withdraw, disabled, until the amount is usable (lendAmountEntry).
 */
import { useEffect, useId, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import LendExecutionSection, { type LendStep } from "./LendExecutionSection";
import { LendVaultContext, LendVenueContext } from "./lendVenueContext";
import type { LendFlowPreset, LendProgress } from "./LendFlowSection";
import { formatUsdcTokens } from "./LendConfirmSheet";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import { LEND_APY_LABEL, LEND_FROM_BUFFER_LABEL, LEND_RATE_UNAVAILABLE_TOOLTIP, LEND_RATE_UNAVAILABLE_VALUE, LEND_STAYS_IN_WALLET_LABEL, SWAP_CONFIRM_BACK_LABEL, lendAmountLabel, lendFromBufferTooltip, lendWithdrawAllText } from "../../state/approvedCopy";
import InfoPopover from "../InfoPopover";
import ModalActionsFooter from "../ModalActionsFooter";
import { assessLendAmount, formatUsdcCents, sanitizeUsdcInput, usdcRawToInput, type LendAmountAssessment, type LendAmountEntry } from "../../suggestions/lendExecution/lendAmountEntry";
import { LEND_AMOUNT_FIELD_LABEL, LEND_BELOW_MIN_TEXT, LEND_CLOSES_ACCOUNT_NOTE, LEND_EST_EARNINGS_LABEL, LEND_INVALID_AMOUNT_TEXT, LEND_MAX_LABEL, lendAvailableText, lendContinueLabel, lendEstEarningsValue, lendMaxAccessibleName, lendTooMuchText } from "../../state/approvedCopy";

/** Everything the review shows. Built by the engine side; this component formats nothing but the amount. */
export interface LendReviewModel {
  /** The suggestion this review belongs to — also the action id sent with the request. */
  id: string;
  /** Where it goes. Absent = Kamino. */
  venue?: "kamino" | "jupiter_lend" | "kamino_vault";
  /** KAMINO VAULT ONLY: which vault, and its name. */
  vault?: { address: string; name: string | null };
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
  /** Opened from the Portfolio row: the user types the amount (`amountRaw` is then unused). */
  amountEntry?: LendAmountEntry;
}

const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Until the typed amount is usable the primary button stays Deposit / Withdraw, DISABLED (Ashot, 2026-12-04: "no
 * need for Enter Amount") — the line under the field says what is wrong. null once it is usable.
 */
function blockedLabelFor(kind: LendActionKind, a: LendAmountAssessment): string | null {
  return a.state === "ok" ? null : lendContinueLabel(kind);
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
  // DIRECT (the row's Deposit / Withdraw): while the press is preparing and in the wallet, the screen stays and is locked.
  const locked = step?.busy === true;
  // THE AMOUNT FIELD (Portfolio row only). Max writes the whole balance into the field and stays "picked" until
  // the field is edited — so a withdrawal by Max asks for everything ("all"), accrued interest included.
  const entry = review.amountEntry ?? null;
  // Where this goes: Kamino unless the review says otherwise (the Jupiter Lend row).
  const venue = review.venue ?? "kamino";
  const vault = venue === "kamino_vault" ? review.vault ?? null : null;
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const fieldNoteId = useId();
  const [text, setText] = useState(entry?.initialText ?? "");
  const [maxPicked, setMaxPicked] = useState(false);
  const assessment = entry ? assessLendAmount(entry, text, maxPicked) : null;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // With an amount to type, the field takes focus (as Kraken's and Glow's do); otherwise the close button.
    (inputRef.current ?? closeRef.current)?.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (e.key !== "Tab") return;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (!focusables || focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const pickMax = () => {
    if (!entry) return;
    setText(usdcRawToInput(BigInt(entry.availableRaw)));
    setMaxPicked(true);
    inputRef.current?.focus();
  };
  const fieldProblem = entry && assessment
    ? assessment.state === "invalid" ? LEND_INVALID_AMOUNT_TEXT
      : assessment.state === "below_min" ? LEND_BELOW_MIN_TEXT
      : assessment.state === "too_much" ? lendTooMuchText(entry.kind, formatUsdcCents(entry.availableRaw), venue, vault?.name)
      : null
    : null;
  const price = entry && typeof entry.priceUsd === "number" && entry.priceUsd > 0 ? entry.priceUsd : null;
  const typedUsd = assessment?.typedRaw != null && assessment.typedRaw > 0n && price != null ? (Number(assessment.typedRaw) / 1_000_000) * price : null;

  const amount = review.amountRaw === "all"
    ? (review.approxAllRaw ? lendWithdrawAllText(formatUsdcTokens(review.approxAllRaw)) : "All")
    : `${formatUsdcTokens(review.amountRaw)} USDC`;

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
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
            {entry && assessment && (
              <div className="goal-field lend-amount">
                <div className="lend-amount__top">
                  <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                  <span className="goal-field__helper">{lendAvailableText(entry.kind, formatUsdcCents(entry.availableRaw), venue, vault?.name)}</span>
                </div>
                <div className="lend-amount__control">
                  <input
                    ref={inputRef}
                    id={fieldId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    className="goal-input lend-amount__input"
                    value={text}
                    disabled={locked}
                    aria-invalid={fieldProblem ? true : undefined}
                    aria-describedby={fieldNoteId}
                    onChange={(e) => { setText(sanitizeUsdcInput(e.target.value)); setMaxPicked(false); }}
                  />
                  <span className="lend-amount__unit" aria-hidden="true">USDC</span>
                  <button type="button" className="lend-amount__max" aria-label={lendMaxAccessibleName(entry.kind)} aria-pressed={maxPicked} disabled={locked} onClick={pickMax}>{LEND_MAX_LABEL}</button>
                </div>
                {/* ONE line, always there — empty until it has something to say — so typing never makes the
                    modal grow (Ashot, 2026-12-04). The dollar value and the account-closing note share it. */}
                <div id={fieldNoteId} className="lend-amount__note" aria-live="polite">
                  {fieldProblem ? (
                    <p className="goal-field__error">{fieldProblem}</p>
                  ) : (
                    <p className="goal-field__helper">
                      {[typedUsd != null ? `≈ ${usdCents(typedUsd)}` : null, assessment.closesAccount ? LEND_CLOSES_ACCOUNT_NOTE : null].filter(Boolean).join(" · ") || "\u00a0"}
                    </p>
                  )}
                </div>
              </div>
            )}
            {/* The row's Withdraw lists nothing here (Ashot, 2026-12-04: no "Stays in Kamino") — so no empty box. */}
            {(!entry || entry.kind === "deposit") && (
            <dl className="review-modal__metrics">
              {!entry && (
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{lendAmountLabel(review.kind)}</dt>
                  <dd className="review-modal__metric-value">{amount}</dd>
                </div>
              )}
              {entry?.kind === "deposit" ? (
                // The row's own live APY; without one, said plainly — and the deposit is still offered.
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{LEND_APY_LABEL}{review.apyText ? null : <> <InfoPopover label={`${LEND_APY_LABEL} — more info`} strategy="fixed">{LEND_RATE_UNAVAILABLE_TOOLTIP}</InfoPopover></>}</dt>
                  <dd className="review-modal__metric-value">{review.apyText ?? LEND_RATE_UNAVAILABLE_VALUE}</dd>
                </div>
              ) : entry ? null : review.apyText ? (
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
              {/* DEPOSIT: these three are ALWAYS shown (Ashot, 2026-12-04); a figure that does not apply yet is "—". */}
              {entry?.kind === "deposit" && assessment && (() => {
                const available = BigInt(entry.availableRaw);
                const typed = assessment.typedRaw ?? 0n;
                const inRange = assessment.state !== "invalid" && typed <= available;
                const above = entry.aboveBufferRaw != null && /^(0|[1-9][0-9]*)$/.test(entry.aboveBufferRaw) ? BigInt(entry.aboveBufferRaw) : null;
                const fromBuffer = inRange && above != null ? (typed > above ? typed - above : 0n) : null;
                const stays = inRange ? available - typed : null;
                return (
                  <>
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{LEND_EST_EARNINGS_LABEL}</dt>
                      <dd className={`review-modal__metric-value${assessment.estYearlyUsd != null ? " lend-amount__earnings" : ""}`}>{assessment.estYearlyUsd != null ? lendEstEarningsValue(usdCents(assessment.estYearlyUsd)) : "—"}</dd>
                    </div>
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{LEND_FROM_BUFFER_LABEL} <InfoPopover label={`${LEND_FROM_BUFFER_LABEL} — more info`} strategy="fixed">{lendFromBufferTooltip(venue, vault?.name)}</InfoPopover></dt>
                      <dd className="review-modal__metric-value">{fromBuffer != null ? `${formatUsdcTokens(fromBuffer.toString())} USDC` : "—"}</dd>
                    </div>
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{LEND_STAYS_IN_WALLET_LABEL}</dt>
                      <dd className="review-modal__metric-value">{stays != null ? `${formatUsdcTokens(stays.toString())} USDC` : "—"}</dd>
                    </div>
                  </>
                );
              })()}
              {!entry && review.fromBufferRaw != null && review.staysInWalletRaw != null && (
                <>
                  <div className="review-modal__metric">
                    <dt className="review-modal__metric-label">{LEND_FROM_BUFFER_LABEL} <InfoPopover label={`${LEND_FROM_BUFFER_LABEL} — more info`} strategy="fixed">{lendFromBufferTooltip(venue, vault?.name)}</InfoPopover></dt>
                    <dd className="review-modal__metric-value">{formatUsdcTokens(review.fromBufferRaw)} USDC</dd>
                  </div>
                  <div className="review-modal__metric">
                    <dt className="review-modal__metric-label">{LEND_STAYS_IN_WALLET_LABEL}</dt>
                    <dd className="review-modal__metric-value">{formatUsdcTokens(review.staysInWalletRaw)} USDC</dd>
                  </div>
                </>
              )}
            </dl>
            )}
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
        <LendVenueContext.Provider value={venue}>
        <LendVaultContext.Provider value={vault}>
        <LendExecutionSection
          kind={review.kind}
          actionId={review.id}
          // Typed (Portfolio row): what the field asks for, once usable — until then the button is disabled.
          amountRaw={assessment ? assessment.amountRaw ?? "0" : review.amountRaw}
          approxAllRaw={assessment ? assessment.approxAllRaw : review.approxAllRaw}
          blockedLabel={assessment ? blockedLabelFor(review.kind, assessment) : null}
          // The row's own Deposit / Withdraw has no "Review Deposit" step (Ashot, 2026-12-04).
          direct={entry != null}
          apyText={review.apyText}
          onClose={onClose}
          onConnectWallet={onConnectWallet}
          onProgress={onProgress}
          onStepChange={setStep}
          demo={demo}
          preset={preset}
        />
        </LendVaultContext.Provider>
        </LendVenueContext.Provider>
        )}
      </div>
    </div>
  );
}
