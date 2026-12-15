/**
 * HubbleActionModal — Repay, Withdraw or Close a Hubble loan the wallet already holds, from its Portfolio row
 * (2026-12-15, hubbleDecision AMENDED 2026-12-15). One dialog, three actions:
 *
 *   repay     1. THE AMOUNT in USDH, with Max (the whole debt plus a small buffer: the debt grows every hour, and the
 *                program never takes more than is owed). USDH the wallet holds pays first; any shortfall is converted
 *                from its USDC 1:1 in the same transaction. Not enough USDH + USDC → Repay stays, greyed, with why.
 *   withdraw  1. WHAT COMES BACK — all of the collateral, only when nothing is owed (otherwise greyed: repay first).
 *   close     1. BOTH AT ONCE — the whole debt repaid and all the collateral back, in one transaction (what the
 *                Hubble exit card ends in).
 *   2. THE REVIEW and 3. THE ENDING — HubbleFlow, shared with the exit card.
 *
 * The wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import type { HubbleLoanIdentity, WalletPosition } from "../../wallet/walletPosition";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import type { HubbleAction } from "../../suggestions/hubbleExecution/hubbleContracts";
import { hubbleRepayMaxRaw, hubbleWithdrawState, planHubbleRepay } from "../../suggestions/hubbleExecution/hubbleAmounts";
import { formatUsdhOwed, hubbleCollateralText, hubbleRawToFieldText } from "../../suggestions/hubbleExecution/hubbleApi";
import { parseUsdcInput, sanitizeUsdcInput } from "../../suggestions/lendExecution/lendAmountEntry";
import { HubbleSteps, fmtStable, useHubbleFlow } from "./HubbleFlow";
import {
  HUBBLE_ACTION_TITLE, HUBBLE_CLOSE_DESCRIPTION, HUBBLE_CLOSE_LABEL, HUBBLE_DEBT_BUFFER_NOTE, HUBBLE_DEBT_LABEL, HUBBLE_HOLDS_LABEL,
  HUBBLE_INVALID_AMOUNT, HUBBLE_NOT_ENOUGH_FUNDS, HUBBLE_PLAN_NOTICE, HUBBLE_OVER_DEBT, HUBBLE_PREPARING, HUBBLE_REPAY_DESCRIPTION, HUBBLE_REPAY_LABEL,
  HUBBLE_REPAY_MAX_ACCESSIBLE_NAME, HUBBLE_WITHDRAW_DESCRIPTION, HUBBLE_WITHDRAW_HAS_DEBT_REASON, HUBBLE_WITHDRAW_LABEL, HUBBLE_WITHDRAW_NOTHING_REASON,
  LEND_AMOUNT_FIELD_LABEL, LEND_MAX_LABEL, SWAP_CONFIRM_BACK_LABEL, hubbleOwedText, hubblePaidWithText,
} from "../../state/approvedCopy";

interface Props {
  /** A Hubble row with its loan (hubbleLoan). */
  row: WalletPosition & { hubbleLoan: HubbleLoanIdentity };
  action: HubbleAction;
  /** The wallet's own USDH and USDC (base units) — what a repay can be paid with. */
  walletStables: { usdhRaw: bigint; usdcRaw: bigint };
  onClose: () => void;
  /** A transaction was sent, and later it landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
}

const raw = (s: string): bigint => (/^[0-9]+$/.test(s) ? BigInt(s) : 0n);

export default function HubbleActionModal({ row, action, walletStables, onClose, onProgress, demo = false }: Props) {
  useScrollLock();
  const titleId = useId();
  const fieldId = useId();
  const noteId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  const flow = useHubbleFlow(row, action, { onProgress, demo });
  const { phase, notice, setNotice, inStep, busy, ended, back } = flow;
  const loan = row.hubbleLoan;
  const debtRaw = raw(loan.debtRaw);
  const maxRaw = hubbleRepayMaxRaw(debtRaw);
  const preparing = phase.kind === "preparing";

  // REPAY: the amount typed (USDH, 6 decimals), or Max.
  const [text, setText] = useState("");
  const [maxPicked, setMaxPicked] = useState(false);
  const typed = parseUsdcInput(text);
  const funds = walletStables.usdhRaw + walletStables.usdcRaw;
  const pickMax = () => {
    // The whole debt plus the buffer — or, when the wallet holds less, everything it can pay.
    const m = funds >= maxRaw || funds === 0n ? maxRaw : funds;
    setText(hubbleRawToFieldText(m));
    setMaxPicked(true);
    setNotice(null);
  };
  // What pays for it, or why it can't be (the screen does not know the converter's live state: the server checks it).
  const amountRaw = action === "repay" ? (typed != null && typed > 0n ? typed : null) : action === "close" ? maxRaw : null;
  const funding = useMemo(
    () => (amountRaw != null && amountRaw <= maxRaw
      ? planHubbleRepay({ debtRaw, amountRaw, usdhHeldRaw: walletStables.usdhRaw, usdcHeldRaw: walletStables.usdcRaw, psm: "unknown" })
      : null),
    [amountRaw, maxRaw, debtRaw, walletStables.usdhRaw, walletStables.usdcRaw],
  );
  const repayProblem = action !== "repay" || text === "" ? null
    : typed === -1n || typed === 0n ? HUBBLE_INVALID_AMOUNT
    : typed != null && typed > maxRaw ? HUBBLE_OVER_DEBT
    : funding && !funding.ok ? HUBBLE_NOT_ENOUGH_FUNDS : null;
  const closeProblem = action === "close" && funding && !funding.ok ? (funding.reason === "nothing_owed" ? HUBBLE_PLAN_NOTICE.no_debt.heading : HUBBLE_NOT_ENOUGH_FUNDS) : null;
  const paidWith = funding?.ok
    ? hubblePaidWithText([
        ...(funding.fromUsdhRaw > 0n ? [`${fmtStable(funding.fromUsdhRaw)} USDH`] : []),
        ...(funding.usdcInRaw > 0n ? [`${fmtStable(funding.usdcInRaw)} USDC`] : []),
      ])
    : null;
  // WITHDRAW: all of it, only when nothing is owed.
  const withdrawState = hubbleWithdrawState(loan);
  const withdrawProblem = action !== "withdraw" || withdrawState.allowed ? null
    : withdrawState.reason === "has_debt" ? HUBBLE_WITHDRAW_HAS_DEBT_REASON : HUBBLE_WITHDRAW_NOTHING_REASON;

  const usable = action === "repay" ? amountRaw != null && repayProblem == null && funding?.ok === true
    : action === "close" ? debtRaw > 0n && funding?.ok === true
    : withdrawProblem == null;
  const label = action === "repay" ? HUBBLE_REPAY_LABEL : action === "withdraw" ? HUBBLE_WITHDRAW_LABEL : HUBBLE_CLOSE_LABEL;
  const description = action === "repay" ? HUBBLE_REPAY_DESCRIPTION : action === "withdraw" ? HUBBLE_WITHDRAW_DESCRIPTION : HUBBLE_CLOSE_DESCRIPTION;
  const problem = repayProblem ?? closeProblem ?? withdrawProblem;
  const title = flow.stepTitle ?? HUBBLE_ACTION_TITLE[action];
  const collateral = hubbleCollateralText(loan);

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
              <section className="review-modal__section" aria-label={HUBBLE_ACTION_TITLE[action]}>
                <p className="modal__intro">{description}</p>
              </section>
              {action === "repay" ? (
                <section className="review-modal__section" aria-label="Amount">
                  <div className="goal-field lend-amount">
                    <div className="lend-amount__top">
                      <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                      <span className="goal-field__helper">{hubbleOwedText(formatUsdhOwed(debtRaw))}</span>
                    </div>
                    <div className="lend-amount__control">
                      <input
                        id={fieldId} type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" className="goal-input lend-amount__input"
                        value={text} disabled={preparing} aria-invalid={repayProblem ? true : undefined} aria-describedby={noteId}
                        onChange={(e) => { setText(sanitizeUsdcInput(e.target.value)); setMaxPicked(false); setNotice(null); }}
                      />
                      <span className="lend-amount__unit" aria-hidden="true">USDH</span>
                      <button type="button" className="lend-amount__max" aria-label={HUBBLE_REPAY_MAX_ACCESSIBLE_NAME} aria-pressed={maxPicked} disabled={preparing} onClick={pickMax}>{LEND_MAX_LABEL}</button>
                    </div>
                    {/* ONE line, always there, so typing never makes the dialog grow: why it can't be, or what pays for it. */}
                    <div id={noteId} className="lend-amount__note" aria-live="polite">
                      {repayProblem ? <p className="goal-field__error">{repayProblem}</p> : <p className="goal-field__helper">{paidWith ?? " "}</p>}
                    </div>
                  </div>
                </section>
              ) : (
                <section className="review-modal__section" aria-label="Details">
                  <dl className="review-modal__metrics">
                    {action === "close" && (
                      <div className="review-modal__metric">
                        <dt className="review-modal__metric-label">{HUBBLE_DEBT_LABEL}</dt>
                        <dd className="review-modal__metric-value">{formatUsdhOwed(debtRaw)} USDH</dd>
                      </div>
                    )}
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{HUBBLE_HOLDS_LABEL}</dt>
                      <dd className="review-modal__metric-value">{collateral || "—"}</dd>
                    </div>
                  </dl>
                  <div id={noteId} className="lend-amount__note lend-amount__note--wrap" aria-live="polite">
                    {problem ? <p className="goal-field__error">{problem}</p>
                      : <p className="goal-field__helper">{action === "close" ? [paidWith, HUBBLE_DEBT_BUFFER_NOTE].filter(Boolean).join(". ") : " "}</p>}
                  </div>
                </section>
              )}
              {notice && <InfoBanner title={notice.heading} description={notice.body} />}
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={preparing}>Cancel</button>
              {preparing ? (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span className="cta-hold__label" aria-hidden="true">{label}</span>
                  <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  <span role="status" aria-live="polite" className="sr-only">{HUBBLE_PREPARING}</span>
                </button>
              ) : usable ? (
                <button type="button" className="review-modal__primary-action" onClick={() => { void flow.start(action === "repay" ? amountRaw ?? undefined : undefined); }}><span>{label}</span></button>
              ) : (
                // Disable, don't hide: the action stays, greyed; the line above says why.
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" aria-describedby={noteId} onClick={(e) => e.preventDefault()}><span>{label}</span></button>
              )}
            </div>
          </>
        ) : (
          <HubbleSteps flow={flow} onClose={onClose} />
        )}
      </div>
    </div>
  );
}
