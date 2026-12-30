/**
 * LstSwapModal — Add and Convert to SOL from a liquid-staking token's Portfolio row (2026-12-10).
 *
 * Two steps in one modal shell:
 *   1. THE AMOUNT — the lending amount screen: one field with Max inside it, "Available: …" above, the dollar value
 *      under it; the primary button stays Add / Convert, disabled, until the amount is usable (lstSwapEntry).
 *   2. THE SWAP — exactly Trim's one-token step: this swap's route comparison, fetched fresh, then the ordinary swap
 *      confirm (SwapExecutionSection) started for the user. Jupiter and Raydium are compared and the cheaper wins;
 *      every check of the live swap flow applies. The user approves in their own wallet; WealthSmith never signs.
 *
 * Leaving the confirm step (Back) returns to the amount, as it was typed.
 */
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import InfoBanner from "../InfoBanner";
import { isBlockedView, presentSwapQuote } from "../../suggestions/swapQuote/quotePresentation";
import ButtonIcon from "../ButtonIcon";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import SwapExecutionSection, { type SwapProgress } from "../swapExecution/SwapExecutionSection";
import { swapStepLeft } from "../swapExecution/swapConfirmPresentation";
import { useSwapQuoteComparison } from "../swapQuote/useSwapQuoteComparison";
import type { SwapQuoteFetcher } from "../../suggestions/swapQuote/swapQuoteClient";
import type { SwapActionContext } from "../../suggestions/swapQuote/swapQuoteContracts";
import { lamportsToSolInput, sanitizeSolInput } from "../../suggestions/stakeExecution/stakeAmountEntry";
import { assessLstAmount, buildLstSwapLeg, formatLstAmount, formatRefusalPct, lstMaxInput, lstMinRaw, lstSwapRefusal, type LstSwapEntry } from "../../suggestions/swapExecution/lstSwapEntry";
import {
  LEND_AMOUNT_FIELD_LABEL, LEND_MAX_LABEL, LST_INVALID_AMOUNT_TEXT, LST_MIN_LABEL, lstMinAccessibleName, LST_TOO_SMALL_BODY, LST_TOO_SMALL_HEADING, LST_TOO_COSTLY_HEADING, lstTooCostlyBody, SWAP_CONFIRM_BACK_LABEL,
  lstAvailableText, lstBelowMinText, lstContinueLabel, lstMaxAccessibleName, lstSwapDescription, lstSwapTitle, lstTooMuchText, stsolTooCostlyBody,
} from "../../state/approvedCopy";
import { STSOL_MINT, STSOL_SOL_MINT } from "../../suggestions/stsolBackingGap";
import { useMarketData } from "../../suggestions/marketData/useMarketData";
import { LidoBackingOverrideContext } from "./lidoBackingOverride";
import type { LidoBackingFigure } from "../../suggestions/marketData/marketDataContracts";

const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Props {
  entry: LstSwapEntry;
  /** The Portfolio row's id — part of the swap's action id. */
  rowId: string;
  onClose: () => void;
  onConnectWallet?: () => void;
  /** A swap was sent from this modal (and later landed): the host re-reads the wallet on close. */
  onSwapProgress?: (progress: SwapProgress) => void;
  /** REVIEW SURFACES ONLY: a quote source other than the real server, and Demo Mode's disabled Approve. */
  fetcher?: SwapQuoteFetcher;
  demo?: boolean;
  /** REVIEW SURFACES ONLY (the walkthrough): the amount already typed when the screen opens. */
  initialText?: string;
}

export type Step = { active: boolean; /** Closed for a moment, not left (swapStepBusy). */ busy?: boolean; onBack?: () => void; backDisabled?: boolean; title: string };
/** Why the swap's route comparison offered nothing — shown above the footer, and the field opens again. */
export type Notice = { heading: string; body: string };

export default function LstSwapModal({ entry, rowId, onClose, onConnectWallet, onSwapProgress, fetcher, demo = false, initialText = "" }: Props) {
  useScrollLock();
  const titleId = useId();
  const reasonId = useId();
  const fieldId = useId();
  const fieldNoteId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initialText);
  const [maxPicked, setMaxPicked] = useState(false);
  /** Min was pressed and the field not edited since — shown pressed, exactly as Max is. */
  const [minPicked, setMinPicked] = useState(false);
  /** The swap being compared and confirmed — set by the primary button, cleared when its step is left. */
  const [leg, setLeg] = useState<SwapActionContext | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const wasActiveRef = useRef(false);
  const symbol = entry.token.symbol;
  const assessment = assessLstAmount(entry, text, maxPicked);
  const unit = entry.kind === "add" ? "SOL" : symbol;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    (inputRef.current ?? closeRef.current)?.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, []);

  // Leaving the confirm step returns to the amount (the swap is dropped; a new press builds a fresh one). Try Again and
  // Refresh do not leave it (2026-12-30): the same swap is prepared again, its button spinning here until the step is back.
  const onStepChange = useMemo(() => (s: Step) => {
    if (s.active) wasActiveRef.current = true;
    else if (swapStepLeft(wasActiveRef.current, s)) { wasActiveRef.current = false; setLeg(null); }
    setStep(s.active ? s : null);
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

  // Min: the smallest amount a swap can take (lstMinRaw). Disabled when there is less than that to swap.
  const minRaw = lstMinRaw(entry);
  const minUsable = entry.availableRaw >= minRaw;
  const pickMin = () => {
    if (!minUsable) return;
    setText(lamportsToSolInput(minRaw));
    setMaxPicked(false);
    setMinPicked(true);
    setLeg(null);
    setNotice(null);
    inputRef.current?.focus();
  };
  const pickMax = () => {
    setText(lstMaxInput(entry));
    setMaxPicked(true);
    setMinPicked(false);
    setLeg(null);
    setNotice(null);
    inputRef.current?.focus();
  };
  const fieldProblem = assessment.state === "invalid" ? LST_INVALID_AMOUNT_TEXT
    : assessment.state === "below_min" ? lstBelowMinText(entry.kind, formatLstAmount(lstMinRaw(entry)), symbol, entry.priceUsd != null)
    : assessment.state === "too_much" ? lstTooMuchText(entry.kind, formatLstAmount(entry.availableRaw), symbol)
    : null;
  const usable = assessment.state === "ok" && assessment.amountRaw != null;
  const start = () => {
    if (!usable || assessment.amountRaw == null) return;
    setLeg(buildLstSwapLeg({ entry, amountRaw: assessment.amountRaw, rowId, nowIso: new Date().toISOString() }));
  };
  const stepOpen = step?.active === true;
  // Locked while a swap is being compared or confirmed — open again once the comparison refused the amount.
  const locked = leg != null && notice == null;
  /** A new amount drops the refused swap: the footer is Add / Convert again. */
  const edit = (next: string) => { setText(sanitizeSolInput(next)); setMaxPicked(false); setMinPicked(false); setLeg(null); setNotice(null); };

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={reasonId} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            {stepOpen ? (
              <div className="review-modal__subpage-heading">
                {step!.onBack && (
                  <button type="button" className="review-modal__back" onClick={step!.onBack} disabled={step!.backDisabled === true} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                    <ButtonIcon src={chevronLeftUrl} size={18} />
                  </button>
                )}
                <h2 id={titleId} className="modal__title">{step!.title}</h2>
              </div>
            ) : (
              <h2 id={titleId} className="modal__title">{lstSwapTitle(entry.kind, symbol)}</h2>
            )}
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close review details" onClick={onClose}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>
        <div className={`review-modal__body${stepOpen ? " review-modal__body--behind-subpage" : ""}`}>
          <section className="review-modal__section" aria-label="Recommendation">
            <p id={reasonId} className="modal__intro">{lstSwapDescription(entry.kind, symbol)}</p>
            {/* AMENDED 2026-12-16 (the owner, as Orca and Meteora): every banner — Swap unavailable, no route, too small and
                the other refusals — sits directly under the description, not under the amount field. */}
            {notice && <InfoBanner title={notice.heading} description={notice.body} />}
          </section>
          <section className="review-modal__section" aria-label="Details">
            <div className="goal-field lend-amount lend-amount--with-min">
              <div className="lend-amount__top">
                <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                <span className="goal-field__helper">{lstAvailableText(entry.kind, formatLstAmount(entry.availableRaw), symbol)}</span>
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
                  onChange={(e) => edit(e.target.value)}
                />
                <span className="lend-amount__unit" aria-hidden="true">{unit}</span>
                <button type="button" className="lend-amount__max lend-amount__min" aria-label={lstMinAccessibleName(formatLstAmount(minRaw), unit)} aria-pressed={minPicked} disabled={locked || !minUsable} onClick={pickMin}>{LST_MIN_LABEL}</button>
                <button type="button" className="lend-amount__max" aria-label={lstMaxAccessibleName(entry.kind, symbol)} aria-pressed={maxPicked} disabled={locked} onClick={pickMax}>{LEND_MAX_LABEL}</button>
              </div>
              {/* One line, always there, so typing never makes the modal grow (as on the lending screen). */}
              <div id={fieldNoteId} className="lend-amount__note" aria-live="polite">
                {fieldProblem ? (
                  <p className="goal-field__error">{fieldProblem}</p>
                ) : (
                  <p className="goal-field__helper">{assessment.typedUsd != null ? `≈ ${usdCents(assessment.typedUsd)}` : " "}</p>
                )}
              </div>
            </div>
          </section>
        </div>
        {leg ? (
          <LstLegRunner leg={leg} fetcher={fetcher} demo={demo} onClose={onClose} onConnectWallet={onConnectWallet} onStepChange={onStepChange} onSwapProgress={onSwapProgress} onNotice={setNotice} continueLabel={lstContinueLabel(entry.kind)} outputIconUrl={entry.kind === "add" ? entry.token.logoUrl ?? null : null} />
        ) : (
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onClose}>Cancel</button>
            {/* Until the amount is usable (empty, not a number, under the minimum, more than there is) the button stays
                Add / Convert, shown DISABLED — the lending screen's style; aria-disabled keeps it focusable. */}
            {usable ? (
              <button type="button" className="review-modal__primary-action" onClick={start}>
                <span>{lstContinueLabel(entry.kind)}</span>
              </button>
            ) : (
              <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                <span>{lstContinueLabel(entry.kind)}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** One swap's route comparison, fetched fresh, handed to the ordinary swap step and started for the user (as Trim's). */
/**
 * One LST swap: its route comparison, then the ordinary swap confirm. The row's modal starts it for the user (the
 * amount screen's button was the press); the staking suggestion's review shows its own Stake button first
 * (`autoStart={false}`), the way a Rebalance review shows Swap.
 */
export function LstLegRunner({ leg, fetcher, demo, onClose, onConnectWallet, onStepChange, onSwapProgress, onNotice, onOffered, continueLabel, autoStart = true, outputIconUrl = null, place = "row", demoLidoBacking = null }: {
  leg: SwapActionContext;
  /** Demo Mode only (2026-12-18): the backing the stSOL exit card was built with, for its review's row. Ignored live. */
  demoLidoBacking?: LidoBackingFigure | null;
  /**
   * Where the swap was started (2026-12-18): the Portfolio row's Convert screen ("row", an amount field) or the exit
   * card's review ("card", the whole balance). Only stSOL's too-costly words differ by it.
   */
  place?: "row" | "card";
  /** The received token's own logo for the success screen (Sanctum-list Add). */
  outputIconUrl?: string | null;
  fetcher?: SwapQuoteFetcher;
  demo: boolean;
  onClose: () => void;
  onConnectWallet?: () => void;
  onStepChange: (s: Step) => void;
  onSwapProgress?: (progress: SwapProgress) => void;
  onNotice: (notice: Notice | null) => void;
  continueLabel: string;
  autoStart?: boolean;
  /** The comparison answered with a swap that can be offered (the confirm step comes next, or the wallet link first). */
  onOffered?: () => void;
}) {
  const legs = useMemo(() => [leg], [leg]);
  // stSOL → SOL only (2026-12-18): Lido's backing for the review's "Below Lido's backing" row — the live figure from our
  // server (read there; the browser has no RPC), or a review surface's own. Nothing is polled for any other token.
  // Demo Mode has no live figures: its review uses the backing the exit card was built with (`demoLidoBacking`, the
  // Demo rail's sample), so the card and the review agree (review 2026-12-18); without one, no row.
  const isStSolSale = leg.inputAsset.mint === STSOL_MINT && leg.outputAsset.mint === STSOL_SOL_MINT;
  const backingOverride = useContext(LidoBackingOverrideContext);
  const live = useMarketData({ enabled: isStSolSale && !demo && backingOverride === undefined });
  const lidoBacking = !isStSolSale ? null
    : backingOverride !== undefined ? backingOverride
    : demo ? demoLidoBacking
    : live.lidoBacking ?? null;
  const { phase, legResults, refresh, refreshing } = useSwapQuoteComparison(legs, { enabled: true, fetcher });
  const first = legResults[0];
  const assessment = first?.result.ok ? first.result.assessment : null;
  // Once the comparison has answered: why nothing can be offered, if so. Too costly for the amount gets its own words
  // (the fixed network fee against the 0.5% limit); a Convert too costly because of its market gets its own (AMENDED
  // 2026-12-16); anything else, the shared notice the suggestion reviews show. The row's Convert and the exit card's
  // review (LstExitFooter) both run through here.
  const answered = phase === "done" && !refreshing;
  useEffect(() => {
    if (!answered) { onNotice(null); return; }
    const view = assessment ? presentSwapQuote(assessment, { nowMs: Date.now() }) : null;
    if (view && !isBlockedView(view)) { onNotice(null); onOffered?.(); return; }
    // Refused for its cost: too small only when the network fee drove it; a Convert whose market itself costs too much
    // says so, with the figures (lstSwapRefusal, 2026-12-16).
    const refusal = lstSwapRefusal(leg, assessment);
    onNotice(refusal?.kind === "too_small" ? { heading: LST_TOO_SMALL_HEADING, body: LST_TOO_SMALL_BODY }
      : refusal?.kind === "too_costly" ? { heading: LST_TOO_COSTLY_HEADING, body: isStSolSale
        // AMENDED 2026-12-18 (owner decision item 3): stSOL's discount does not close by waiting — a smaller amount, or
        // part of it from the Portfolio when the card converts the whole balance. Every other token keeps its words.
        ? stsolTooCostlyBody(formatRefusalPct(refusal.costPct), formatRefusalPct(refusal.capPct), place)
        : lstTooCostlyBody(leg.inputAsset.symbol, formatRefusalPct(refusal.costPct), formatRefusalPct(refusal.capPct)) }
      : view ? { heading: view.heading, body: view.body ?? "" } : { heading: "Swap unavailable", body: "No route could be checked right now. No transaction was submitted." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, assessment, onNotice]);
  return (
    <SwapExecutionSection
      action={leg}
      assessment={assessment}
      comparisonLoading={phase !== "done" || refreshing}
      onRefreshComparison={() => refresh({ quiet: true })}
      demo={demo}
      onClose={onClose}
      onConnectWallet={onConnectWallet}
      onStepChange={onStepChange}
      onSwapProgress={onSwapProgress}
      continueLabel={continueLabel}
      perLegApproval
      autoStart={autoStart}
      outputIconUrl={outputIconUrl}
      lidoBacking={lidoBacking}
    />
  );
}
