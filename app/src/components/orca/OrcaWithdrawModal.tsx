/**
 * OrcaWithdrawModal — Withdraw from an Orca Whirlpool position, from its Portfolio row (2026-12-15,
 * orcaExecutionDecision). Meteora Withdraw's dialog, for Orca: a PERCENTAGE of the position — 25% / 50% / 75% / Max,
 * or any percentage typed. Every withdrawal also collects the position's unclaimed fees; Max also collects any
 * rewards and closes the position.
 *
 *   1. THE AMOUNT — in DOLLARS (2026-12-15, the owner: Max shows the whole value, "$1,339.62", not "100%"); the
 *      25% / 50% / 75% / Max buttons fill the dollar value of that share, and the line under the field lists the
 *      tokens it returns with its fees (an estimate) without repeating the dollars. A row with no dollar value falls
 *      back to the percentage. Then Withdraw. (Here.) `initialBps` opens it with a share already chosen (10,000 = Max).
 *   2. REVIEW WITHDRAWAL and 3. THE ENDING — OrcaWithdrawFlow.
 *
 * The wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { sanitizeWithdrawPercent, withdrawPercentToBps } from "../../suggestions/meteoraExecution/meteoraRemoveApi";
import { orcaWithdrawEstimate, orcaWithdrawUsdRange, orcaWithdrawUsdToBps } from "../../suggestions/orcaExecution/orcaRowAmounts";
import { OrcaWithdrawSteps, orcaFmt, orcaUsdCents, useOrcaWithdrawFlow, type OrcaFlowRow } from "./OrcaWithdrawFlow";
import type { WalletPosition } from "../../wallet/walletPosition";
import { sanitizeUsd, usdDisplay } from "../withdrawUsdField";
import {
  LEND_AMOUNT_FIELD_LABEL, METEORA_INVALID_PERCENT, METEORA_PERCENT_CHOICES, METEORA_PREPARING, ORCA_WITHDRAW_LABEL, SWAP_CONFIRM_BACK_LABEL,
  meteoraAvailableText, meteoraEstimateText, meteoraPercentAccessibleName, orcaWithdrawDescription, orcaWithdrawTitle, orcaWithdrawUsdRangeText,
} from "../../state/approvedCopy";

interface Props {
  /** An Orca row with its own position (orcaPosition) and its two tokens, in the pool's order. */
  row: WalletPosition & OrcaFlowRow;
  onClose: () => void;
  /** A transaction was sent, and later it landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
  /** Open with this share already chosen, in basis points (10,000 = Max) — e.g. from a card that withdraws everything. */
  initialBps?: number | null;
}

export default function OrcaWithdrawModal({ row, onClose, onProgress, demo = false, initialBps = null }: Props) {
  useScrollLock();
  const titleId = useId();
  const fieldId = useId();
  const noteId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  const flow = useOrcaWithdrawFlow(row, { onProgress, demo });
  const { phase, notice, setNotice, inStep, busy, ended, back, symbolOf } = flow;

  // Dollars when the row has a dollar value; otherwise the percentage, as before.
  const usdRange = useMemo(() => orcaWithdrawUsdRange(row), [row]);
  const usdOf = (b: number): string => {
    const v = orcaWithdrawEstimate(row, b).valueUsd;
    return v != null ? (Math.round(v * 100) / 100).toFixed(2) : "";
  };
  const validInitial = initialBps != null && initialBps >= 1 && initialBps <= 10_000 ? initialBps : null;
  const [text, setText] = useState(() => (validInitial == null ? "" : usdRange ? usdOf(validInitial) : String(validInitial / 100)));
  // The share a quick button chose, kept exactly (a dollar amount rounded to the cent would not always give it back).
  const [chosenBps, setChosenBps] = useState<number | null>(usdRange ? validInitial : null);
  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [unit, setUnit] = useState<{ left: number; font: string; fontVariantNumeric: string } | null>(null);
  // Where the "%" goes (percentage fallback only): the field's left padding plus the typed text's width, plus a hair.
  useLayoutEffect(() => {
    const input = inputRef.current, measure = measureRef.current;
    if (!input || !measure) return;
    const style = getComputedStyle(input);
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
  const usdTyped = usdRange && text !== "" ? Number(text) : null;
  const bps = usdRange ? (chosenBps ?? (usdTyped != null ? orcaWithdrawUsdToBps(usdTyped, usdRange) : null)) : withdrawPercentToBps(text);
  const picked = usdRange ? chosenBps : (METEORA_PERCENT_CHOICES.find((c) => bps === c.bps)?.bps ?? null);
  // The row's own figures: this share of each token, plus ALL the unclaimed fees (they come with every withdrawal).
  const estimate = useMemo(() => (bps != null ? orcaWithdrawEstimate(row, bps) : null), [row, bps]);
  const estimateTokens = estimate ? estimate.legs.filter((l) => l.uiAmount > 0).map((l) => `${orcaFmt(l.uiAmount)} ${symbolOf(l.mint)}`).join(" + ") : null;
  const invalid = text !== "" && bps == null;
  const preparing = phase.kind === "preparing";

  const pair = row.symbol;
  const title = flow.stepTitle ?? orcaWithdrawTitle(pair);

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
                <p className="modal__intro">{orcaWithdrawDescription(pair)}</p>
                {/* 2026-12-15 (the owner): a banner ("Position not found", and the other refusals) sits right under the description. */}
                {notice && <InfoBanner title={notice.heading} description={notice.body} />}
              </section>
              <section className="review-modal__section" aria-label="Amount">
                <div className="goal-field lend-amount lend-amount--quick">
                  <div className="lend-amount__top">
                    <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                    <span className="goal-field__helper">{meteoraAvailableText(row.amount)}</span>
                  </div>
                  <div className="lend-amount__control">
                    {usdRange ? (
                      <input
                        ref={inputRef} id={fieldId} type="text" inputMode="decimal" autoComplete="off" placeholder="$0" className="goal-input lend-amount__input"
                        value={usdDisplay(text)} disabled={preparing} aria-invalid={invalid ? true : undefined} aria-describedby={noteId}
                        onChange={(e) => { setText(sanitizeUsd(e.target.value)); setChosenBps(null); setNotice(null); }}
                      />
                    ) : (
                      <>
                        <input
                          ref={inputRef} id={fieldId} type="text" inputMode="decimal" autoComplete="off" placeholder="0" className="goal-input lend-amount__input meteora-withdraw__input"
                          value={text} disabled={preparing} aria-invalid={invalid ? true : undefined} aria-describedby={noteId}
                          onChange={(e) => { setText(sanitizeWithdrawPercent(e.target.value)); setNotice(null); }}
                        />
                        {/* "%" right after the number: an invisible copy of the text, in the field's own font, says how wide it is. */}
                        <span ref={measureRef} className="lend-amount__measure" aria-hidden="true">{text || "0"}</span>
                        <span className={`lend-amount__unit lend-amount__unit--follow${text ? " lend-amount__unit--filled" : ""}`} aria-hidden="true"
                          style={unit ? { left: unit.left, font: unit.font, fontVariantNumeric: unit.fontVariantNumeric } : undefined}>%</span>
                      </>
                    )}
                    {/* 25% / 50% / 75% / Max inside the field, as on Meteora Withdraw. */}
                    <span className="lend-amount__quick" role="group" aria-label="Quick amounts">
                      {METEORA_PERCENT_CHOICES.map((c) => (
                        <button key={c.bps} type="button" className="lend-amount__max" aria-pressed={picked === c.bps}
                          aria-label={meteoraPercentAccessibleName(c.label)} disabled={preparing}
                          onClick={() => { if (usdRange) { setText(usdOf(c.bps)); setChosenBps(c.bps); } else setText(String(c.bps / 100)); setNotice(null); }}>
                          {c.label}
                        </button>
                      ))}
                    </span>
                  </div>
                  <div id={noteId} className="lend-amount__note" aria-live="polite">
                    {invalid ? (
                      <p className="goal-field__error">{usdRange ? orcaWithdrawUsdRangeText(orcaUsdCents(usdRange.minUsd), orcaUsdCents(usdRange.maxUsd)) : METEORA_INVALID_PERCENT}</p>
                    ) : estimateTokens ? (
                      <p className="goal-field__helper">{meteoraEstimateText(estimateTokens)}</p>
                    ) : (
                      <p className="goal-field__helper">{" "}</p>
                    )}
                  </div>
                </div>
              </section>
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={preparing}>Cancel</button>
              {preparing ? (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span className="cta-hold__label" aria-hidden="true">{ORCA_WITHDRAW_LABEL}</span>
                  <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  <span role="status" aria-live="polite" className="sr-only">{METEORA_PREPARING}</span>
                </button>
              ) : bps != null ? (
                <button type="button" className="review-modal__primary-action" onClick={() => { if (bps != null) void flow.start(bps); }}><span>{ORCA_WITHDRAW_LABEL}</span></button>
              ) : (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>{ORCA_WITHDRAW_LABEL}</span></button>
              )}
            </div>
          </>
        ) : (
          <OrcaWithdrawSteps flow={flow} onClose={onClose} />
        )}
      </div>
    </div>
  );
}
