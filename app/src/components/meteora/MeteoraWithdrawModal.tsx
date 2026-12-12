/**
 * MeteoraWithdrawModal — Withdraw from a Meteora DLMM, DAMM v2 or DAMM v1 position, from its Portfolio row (2026-12-11).
 *
 * Ashot's choices: the word "Withdraw" (as on the other yield rows) and a PERCENTAGE of the position — 25% / 50% /
 * 75% / Max, or any percentage typed. Max also collects the unclaimed fees and closes the position.
 *
 *   1. THE AMOUNT — the percentage, what the row's own figures say it returns (an estimate), and Withdraw. (Here.)
 *   2. REVIEW WITHDRAWAL and 3. THE ENDING — MeteoraWithdrawFlow, shared with the Meteora exit card's review.
 *
 * The wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { meteoraWithdrawEstimate, sanitizeWithdrawPercent, withdrawPercentToBps } from "../../suggestions/meteoraExecution/meteoraRemoveApi";
import { MeteoraWithdrawSteps, fmt, usdCents, useMeteoraWithdrawFlow } from "./MeteoraWithdrawFlow";
import {
  LEND_AMOUNT_FIELD_LABEL, METEORA_INVALID_PERCENT, METEORA_PERCENT_CHOICES, METEORA_PREPARING, METEORA_WITHDRAW_LABEL,
  SWAP_CONFIRM_BACK_LABEL, meteoraAvailableText, meteoraEstimateText, meteoraPercentAccessibleName, meteoraWithdrawDescription, meteoraWithdrawTitle,
} from "../../state/approvedCopy";

interface Props {
  /** A Meteora row with its own position (lpPosition) and its two legs. */
  row: WalletPosition;
  onClose: () => void;
  /** A transaction was sent, and later the whole withdrawal landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
}


export default function MeteoraWithdrawModal({ row, onClose, onProgress, demo = false }: Props) {
  useScrollLock();
  const titleId = useId();
  const fieldId = useId();
  const noteId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  const flow = useMeteoraWithdrawFlow(row, { onProgress, demo });
  const { phase, notice, setNotice, inStep, busy, ended, back, symbolOf } = flow;

  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [unit, setUnit] = useState<{ left: number; font: string; fontVariantNumeric: string } | null>(null);
  // Where the "%" goes: the field's left padding plus the typed text's width (or the placeholder's), plus a hair.
  useLayoutEffect(() => {
    const input = inputRef.current, measure = measureRef.current;
    if (!input || !measure) return;
    const style = getComputedStyle(input);
    // The field's whole type — including its equal-width digits — so the measured width is the drawn one.
    measure.style.font = style.font;
    measure.style.fontVariantNumeric = style.fontVariantNumeric;
    measure.style.fontFeatureSettings = style.fontFeatureSettings;
    measure.style.letterSpacing = style.letterSpacing;
    setUnit({
      left: parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth) + measure.getBoundingClientRect().width + 1,
      font: style.font,
      fontVariantNumeric: style.fontVariantNumeric,
    });
  }, [text, phase.kind]);
  const bps = withdrawPercentToBps(text);
  const picked = METEORA_PERCENT_CHOICES.find((c) => bps === c.bps)?.bps ?? null;
  const estimate = useMemo(() => (bps != null ? meteoraWithdrawEstimate(row, bps) : null), [row, bps]);
  const estimateTokens = estimate ? estimate.legs.map((l) => `${fmt(l.uiAmount)} ${symbolOf(l.mint)}`).join(" + ") : null;
  const invalid = text !== "" && bps == null;

  const pair = row.symbol;
  const title = flow.stepTitle ?? meteoraWithdrawTitle(pair);

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            <div className="review-modal__subpage-heading">
              {inStep && !ended && (
                <button type="button" className="review-modal__back" onClick={back ?? undefined} disabled={back == null} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                  <ButtonIcon src={chevronLeftUrl} size={18} />
                </button>
              )}
              <h2 id={titleId} className="modal__title">{title}</h2>
            </div>
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close" onClick={onClose} disabled={busy}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>

        {!inStep ? (
          <>
            <div className="review-modal__body">
              <section className="review-modal__section" aria-label="Withdrawal">
                <p className="modal__intro">{meteoraWithdrawDescription(pair)}</p>
              </section>
              <section className="review-modal__section" aria-label="Amount">
                <div className="goal-field lend-amount lend-amount--quick">
                  <div className="lend-amount__top">
                    <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                    <span className="goal-field__helper">{meteoraAvailableText(row.amount)}</span>
                  </div>
                  <div className="lend-amount__control">
                    <input
                      ref={inputRef} id={fieldId} type="text" inputMode="decimal" autoComplete="off" placeholder="0" className="goal-input lend-amount__input meteora-withdraw__input"
                      value={text} disabled={phase.kind === "preparing"} aria-invalid={invalid ? true : undefined} aria-describedby={noteId}
                      onChange={(e) => { setText(sanitizeWithdrawPercent(e.target.value)); setNotice(null); }}
                    />
                    {/* "%" right after the number (Ashot, 2026-12-11): an invisible copy of the text, in the field's own
                        font, says how wide it is. */}
                    <span ref={measureRef} className="lend-amount__measure" aria-hidden="true">{text || "0"}</span>
                    {/* Same type and colour as the number; grey with the placeholder, like it. */}
                    <span className={`lend-amount__unit lend-amount__unit--follow${text ? " lend-amount__unit--filled" : ""}`} aria-hidden="true"
                      style={unit ? { left: unit.left, font: unit.font, fontVariantNumeric: unit.fontVariantNumeric } : undefined}>%</span>
                    {/* 25% / 50% / 75% / Max inside the field, as Min and Max are on the other amount screens (Ashot, 2026-12-11). */}
                    <span className="lend-amount__quick" role="group" aria-label="Quick amounts">
                      {METEORA_PERCENT_CHOICES.map((c) => (
                        <button key={c.bps} type="button" className="lend-amount__max" aria-pressed={picked === c.bps}
                          aria-label={meteoraPercentAccessibleName(c.label)} disabled={phase.kind === "preparing"}
                          onClick={() => { setText(String(c.bps / 100)); setNotice(null); }}>
                          {c.label}
                        </button>
                      ))}
                    </span>
                  </div>
                  <div id={noteId} className="lend-amount__note" aria-live="polite">
                    {invalid ? (
                      <p className="goal-field__error">{METEORA_INVALID_PERCENT}</p>
                    ) : estimateTokens ? (
                      <p className="goal-field__helper">
                        {meteoraEstimateText(estimateTokens)}{estimate?.valueUsd != null ? ` ≈ ${usdCents(estimate.valueUsd)}` : ""}
                      </p>
                    ) : (
                      <p className="goal-field__helper">{" "}</p>
                    )}
                  </div>
                </div>
              </section>
              {notice && <InfoBanner title={notice.heading} description={notice.body} />}
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={phase.kind === "preparing"}>Cancel</button>
              {phase.kind === "preparing" ? (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span className="cta-hold__label" aria-hidden="true">{METEORA_WITHDRAW_LABEL}</span>
                  <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  <span role="status" aria-live="polite" className="sr-only">{METEORA_PREPARING}</span>
                </button>
              ) : bps != null ? (
                <button type="button" className="review-modal__primary-action" onClick={() => { if (bps != null) void flow.start(bps); }}><span>{METEORA_WITHDRAW_LABEL}</span></button>
              ) : (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>{METEORA_WITHDRAW_LABEL}</span></button>
              )}
            </div>
          </>
        ) : (
          <MeteoraWithdrawSteps flow={flow} onClose={onClose} />
        )}
      </div>
    </div>
  );
}
