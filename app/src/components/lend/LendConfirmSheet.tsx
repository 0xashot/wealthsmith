/**
 * LendConfirmSheet — the confirm step of a Kamino deposit / withdrawal, as pure presentation.
 *
 * Same layout, classes and rhythm as the swap confirm sheet, on purpose: a user who has approved a
 * swap here already knows how to read this. It shows only what it is given — every figure comes
 * from a plan the app has already checked (see resolveLendPlan), and it never computes one.
 */
import type { BufferWithdrawSheet } from "../../suggestions/lendExecution/lendReviewModels";
import { bufferCoverageText } from "../../suggestions/lendExecution/bufferMove";
import { BUFFER_WITHDRAW_AFTER_LABEL, BUFFER_WITHDRAW_AMOUNT_LABEL, BUFFER_WITHDRAW_CURRENT_LABEL } from "../../state/approvedCopy";
import InfoPopover from "../InfoPopover";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import { useContext } from "react";
import { LendVaultContext, LendVenueContext } from "./lendVenueContext";
import { resolveProtocolIcon, resolveTokenIcon } from "../../state/iconRegistry";
import { formatFeeUsd, solscanTransactionUrl } from "../swapExecution/swapConfirmPresentation";
import { rawToDecimalString, type LendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionContracts";
import { formatSolFromLamports, lamportsToUsd, lendOffersRetry, lendOffersReview, lendSettledDisplayRaw, type LendFailureKey, type LendPhase } from "../../suggestions/lendExecution/lendFlow";
import type { LendActionKind } from "../../suggestions/lendExecution/kaminoLendVerification";
import {
  LEND_ACCOUNT_RENT_LABEL, LEND_APPROVE_LABEL, LEND_APY_LABEL, LEND_AWAITING_WALLET, LEND_CANCEL_LABEL, LEND_CLOSE_LABEL, LEND_REFRESH_LABEL,
  LEND_CONFIRMING, LEND_DONE_LABEL, LEND_NETWORK_FEE_LABEL, LEND_PREPARING, LEND_RETRY_LABEL, LEND_SETUP_INFO, LEND_SETUP_INFO_LABEL,
  LEND_SETUP_LABEL, LEND_VIEW_TRANSACTION, lendAmountLabel, lendConfirmDemoDisabled, lendCompleteLabel,
  lendCompleteNote, lendFailureCopy, lendRentReturnedLabel, lendSubpageTitle, lendVenueLabel, lendVenueValue,
} from "../../state/approvedCopy";

export interface LendConfirmSheetProps {
  kind: LendActionKind;
  phase: LendPhase;
  /** What was asked for, shown before a plan exists — complete text: "2.5 USDC" (for a withdrawal of everything, the position's value as last read). */
  amountText: string;
  /** With a shortfall, when known: what the wallet holds — USDC (raw) for "Not Enough USDC", lamports for "Not Enough SOL for Setup". */
  availableRaw?: string | null;
  /** "~6.42% variable APY", when a fresh APY is known. */
  apyText?: string | null;
  plan: LendExecutionPlan | null;
  failure: LendFailureKey | null;
  signature?: string | null;
  onApprove?: () => void;
  onCancel: () => void;
  onRetry?: () => void;
  onDone?: () => void;
  /** Demo Mode: every state is reviewable, and Approve is visibly unavailable. */
  demo?: boolean;
  /**
   * A NEXT STEP after this one landed (the Safety Buffer move's step 2, 2026-12-17): its note under the completed
   * figure, and its button as the primary action beside Done — exactly as the swap sheet offers a Trim's close step.
   */
  followUp?: { label: string; note: string; onClick: () => void };
  /** An extra line under any ending that did not complete (the Safety Buffer move's step 2: where the USDC is now). */
  endingNote?: string | null;
  /**
   * THE SAFETY BUFFER WITHDRAWAL (owner, 2026-12-17): the review's own cards — You Withdraw, Withdraw From (product,
   * protocol under it), Current Buffer and After Withdrawal (coverage under each) — then the fee and any rent.
   */
  bufferSheet?: BufferWithdrawSheet;
}

const MARK: Partial<Record<LendFailureKey, { kind: "warning" | "clock" | "cross"; glyph: string }>> = {
  expired: { kind: "clock", glyph: clockUrl },
  confirm_timeout: { kind: "clock", glyph: clockUrl },
  not_landed: { kind: "clock", glyph: clockUrl },
  declined: { kind: "cross", glyph: xCircleUrl },
};
const WARNING = { kind: "warning" as const, glyph: alertCircleUrl };

/** "$5,400" — whole dollars, as the review's cards show them. */
const wholeUsd = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;

/** "2500000" → "2.5". Thousands separators on the whole part; the fraction is exact. */
export function formatUsdcTokens(raw: string): string {
  const decimal = rawToDecimalString(raw.replace(/^-/, ""), 6) ?? raw;
  const [whole, fraction] = decimal.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

export default function LendConfirmSheet(props: LendConfirmSheetProps) {
  const venue = useContext(LendVenueContext);
  const vaultName = useContext(LendVaultContext)?.name ?? null;
  const { kind, phase, amountText, availableRaw = null, apyText = null, plan, failure, signature = null, onApprove, onCancel, onRetry, onDone, demo = false, followUp, endingNote = null, bufferSheet } = props;
  const label = lendSubpageTitle(kind);
  const explorer = signature ? solscanTransactionUrl(signature) : null;
  const usdcIcon = resolveTokenIcon("usdc.svg");

  if (phase === "confirmed") {
    // What moved. Kamino rounds a deposit in the user's favour (a millionth can stay in the wallet), so when the only
    // difference from what was asked is that rounding (at most LEND_DEPOSIT_ROUNDING_RAW), the screen says what was
    // asked — "1 USDC", not "0.999999 USDC" (Ashot, 2026-12-07). Anything else states the real figure.
    const moved = plan ? `${formatUsdcTokens(lendSettledDisplayRaw(plan))} USDC` : amountText;
    return (
      <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={label}>
        <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true">
          <ButtonIcon src={checkBadgeUrl} size={40} />
        </span>
        <div className="swap-confirm__settled-block">
          <p className="swap-confirm__settled-label">{lendCompleteLabel(kind)}</p>
          <p className="swap-confirm__settled-amount">
            <img className="swap-confirm__settled-icon" src={usdcIcon.url} alt="" width={24} height={24} />
            <span>{moved}</span>
          </p>
          <p className="swap-confirm__settled-swapped">{lendCompleteNote(kind, venue, vaultName)}</p>
        </div>
        {followUp ? (
          <>
            <p className="modal__intro">{followUp.note}</p>
            {explorer && (
              <p className="swap-confirm__transaction"><a href={explorer} target="_blank" rel="noopener noreferrer">{LEND_VIEW_TRANSACTION}</a></p>
            )}
            <ModalActionsFooter
              secondary={{ kind: "button", label: LEND_DONE_LABEL, onClick: onDone ?? onCancel }}
              primary={{ kind: "button", label: followUp.label, onClick: followUp.onClick }}
            />
          </>
        ) : <ModalActionsFooter
          secondary={
            explorer
              ? { kind: "external-link", label: LEND_VIEW_TRANSACTION, href: explorer, newTab: true, ariaLabel: `${LEND_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
              : { kind: "button", label: LEND_CLOSE_LABEL, onClick: onDone ?? onCancel }
          }
          primary={{ kind: "button", label: LEND_DONE_LABEL, onClick: onDone ?? onCancel }}
        />}
      </section>
    );
  }

  if (phase === "failed" && failure) {
    // The balance is rounded DOWN — to the cent for USDC, to four decimals for SOL: never more than the wallet holds.
    const known = availableRaw != null && /^[0-9]+$/.test(availableRaw);
    const availableText = !known ? null
      : failure === "insufficient_sol" ? `${formatSolFromLamports(((BigInt(availableRaw) / 100_000n) * 100_000n).toString())} SOL`
      : `${formatUsdcTokens(((BigInt(availableRaw) / 10_000n) * 10_000n).toString())} USDC`;
    const copy = lendFailureCopy(kind, failure, { amountText, availableText });
    const mark = MARK[failure] ?? WARNING;
    return (
      <section className="review-modal__section swap-confirm" aria-label={label}>
        <span className={`swap-confirm__alert swap-confirm__alert--${mark.kind}`} aria-hidden="true">
          <ButtonIcon src={mark.glyph} size={40} />
        </span>
        <p className="modal__intro">{copy.desc}</p>
        {/* The caller's extra line says where the money is — never under "may still complete": a deposit that was
            sent may already have landed, and saying the USDC is in the wallet could invite a second deposit. */}
        {endingNote && failure !== "confirm_timeout" && <p className="modal__intro">{endingNote}</p>}
        {/* A signature that survives into a failure is the only way to find out what became of the
            money: a timeout may still land, and a revert was run by the chain. A transaction that expired
            never reached the chain: there is nothing to view, so it has no link. */}
        {explorer && failure !== "not_landed" && (
          <p className="swap-confirm__transaction">
            <a href={explorer} target="_blank" rel="noopener noreferrer">{LEND_VIEW_TRANSACTION}</a>
          </p>
        )}
        {onRetry && lendOffersRetry(failure) ? (
          <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onCancel} // A step that timed out is refreshed, not retried: nothing was attempted, the details just aged out.
            primary={{ kind: "button", label: failure === "expired" ? LEND_REFRESH_LABEL : LEND_RETRY_LABEL, onClick: onRetry }} />
        ) : onRetry && lendOffersReview(failure) ? (
          // Declined in the wallet: back to the review, under the review's own name. Close, not
          // Cancel, beside it — the request was already canceled.
          <ModalActionsFooter secondaryLabel={LEND_CLOSE_LABEL} onSecondary={onCancel} primary={{ kind: "button", label: lendSubpageTitle(kind), onClick: onRetry }} />
        ) : (
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onCancel}>{LEND_CLOSE_LABEL}</button>
          </div>
        )}
      </section>
    );
  }

  const ready = phase === "ready";
  const busyLabel = phase === "preparing" ? LEND_PREPARING : phase === "awaiting_wallet" ? LEND_AWAITING_WALLET : phase === "confirming" ? LEND_CONFIRMING : null;
  const afterApproval = phase === "awaiting_wallet" || phase === "confirming";
  const t = plan?.terms ?? null;
  const fee = t ? formatSolFromLamports(t.networkFeeLamports) : null;
  // Negative rent is SOL coming BACK: a withdrawal of everything closes the Kamino account.
  const rentReturned = t != null && t.accountRentLamports.startsWith("-");
  const rent = t && t.accountRentLamports !== "0" ? formatSolFromLamports(t.accountRentLamports.replace(/^-/, "")) : null;
  // THE DOLLAR EQUIVALENT sits UNDER each SOL figure, as it does under the token amounts of a swap:
  // the cost is charged in SOL and the dollars are context. Shown only when the plan states SOL's
  // price — an empty sub-line is worse than none. A sub-cent fee reads "<$0.01", never "$0.00".
  const usdUnder = (lamports: string | undefined): string | null =>
    t && lamports != null ? formatFeeUsd(lamportsToUsd(lamports.replace(/^-/, ""), t.solPriceUsd)) : null;
  const rentUsd = usdUnder(t?.accountRentLamports);
  const feeUsd = usdUnder(t?.networkFeeLamports);
  // Only Kamino has an approved protocol icon; another destination is named in text alone.
  // Kamino's mark for its lending reserve and for its vault; Jupiter Lend shows none here.
  const kaminoIcon = venue === "kamino" || venue === "kamino_vault" ? resolveProtocolIcon("kamino.svg") : null;
  // The Safety Buffer withdrawal (withdrawals only): what is withdrawn in dollars — the plan's exact figure once there is
  // one, else the position's value as last read. USDC counts at $1, as the buffer counts it.
  const buffer = kind === "withdraw" ? bufferSheet ?? null : null;
  const withdrawnRaw = t?.amountRaw ?? buffer?.approxRaw ?? null;
  const withdrawnUsd = withdrawnRaw != null && /^[0-9]+$/.test(withdrawnRaw) ? Number(withdrawnRaw) / 1e6 : null;

  return (
    <section className="review-modal__section swap-confirm" aria-label={label}>
      <dl className="review-modal__metrics swap-confirm__terms">
        <div className="review-modal__metric">
          <dt className="review-modal__metric-label">{buffer ? BUFFER_WITHDRAW_AMOUNT_LABEL : lendAmountLabel(kind)}</dt>
          {/* Once there is a plan, its own figure — for a withdrawal of everything that is the only exact one. */}
          <dd className="review-modal__metric-value">{t ? `${formatUsdcTokens(t.amountRaw)} USDC` : amountText}</dd>
        </div>
        <div className="review-modal__metric">
          <dt className="review-modal__metric-label">{lendVenueLabel(kind)}</dt>
          <dd className="review-modal__metric-value swap-quote__route-value">
            {kaminoIcon && <img className="swap-quote__provider-logo" src={kaminoIcon} alt="" width={20} height={20} aria-hidden="true" />}
            <span>{lendVenueValue(venue, vaultName)}</span>
          </dd>
        </div>
        {buffer && buffer.nowUsd != null && [
          { label: BUFFER_WITHDRAW_CURRENT_LABEL, usd: buffer.nowUsd },
          ...(withdrawnUsd != null ? [{ label: BUFFER_WITHDRAW_AFTER_LABEL, usd: buffer.nowUsd + withdrawnUsd }] : []),
        ].map((c) => {
          const coverage = bufferCoverageText(c.usd, buffer.targetUsd, buffer.targetMonths);
          return (
            <div key={c.label} className="review-modal__metric">
              <dt className="review-modal__metric-label">{c.label}</dt>
              <dd className="review-modal__metric-value">
                {wholeUsd(c.usd)}
                {coverage && <span className="review-modal__metric-subvalue">{coverage}</span>}
              </dd>
            </div>
          );
        })}
        {kind === "deposit" && apyText && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{LEND_APY_LABEL}</dt>
            <dd className="review-modal__metric-value">{apyText}</dd>
          </div>
        )}
        {/* The one-time cost of opening a Kamino account. Its own line, never folded into the fee:
            it is thousands of times larger, it is charged once, and it is not ours. */}
        {t?.firstTimeSetup && rent && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label metric__label--with-info">
              {LEND_SETUP_LABEL}
              <InfoPopover label={LEND_SETUP_INFO_LABEL} align="right" strategy="fixed">
                <p className="info-popover__text">{LEND_SETUP_INFO}</p>
              </InfoPopover>
            </dt>
            <dd className="review-modal__metric-value">
              ~{rent} SOL
              {rentUsd && <span className="swap-confirm__value-usd">{rentUsd}</span>}
            </dd>
          </div>
        )}
        {t && !t.firstTimeSetup && rent && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{rentReturned ? lendRentReturnedLabel(venue) : LEND_ACCOUNT_RENT_LABEL}</dt>
            <dd className="review-modal__metric-value">
              ~{rent} SOL
              {rentUsd && <span className="swap-confirm__value-usd">{rentUsd}</span>}
            </dd>
          </div>
        )}
        {fee && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{LEND_NETWORK_FEE_LABEL}</dt>
            <dd className="review-modal__metric-value">
              {fee} SOL
              {feeUsd && <span className="swap-confirm__value-usd">{feeUsd}</span>}
            </dd>
          </div>
        )}
      </dl>
      <div className="review-modal__footer review-modal__footer--actions">
        {/* No Cancel once the wallet has been asked: there is nothing here that can cancel it. */}
        {!afterApproval && (
          <button type="button" className="review-modal__tertiary-action" onClick={onCancel}>{LEND_CANCEL_LABEL}</button>
        )}
        {ready && demo && (
          <span className="swap-confirm__approve-wrap">
            <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" onClick={(e) => e.preventDefault()}>
              <span>{LEND_APPROVE_LABEL}</span>
            </button>
            <span className="swap-confirm__approve-tip" role="tooltip">{lendConfirmDemoDisabled(kind)}</span>
          </span>
        )}
        {ready && !demo && onApprove && (
          <button type="button" className="review-modal__primary-action" onClick={onApprove}>
            <span>{LEND_APPROVE_LABEL}</span>
          </button>
        )}
        {busyLabel && (
          <button type="button" className="review-modal__primary-action review-modal__primary-action--busy" aria-disabled="true" onClick={(e) => e.preventDefault()}>
            <span className="swap-confirm__spinner" aria-hidden="true" />
            <span role="status" aria-live="polite">{busyLabel}</span>
          </button>
        )}
      </div>
    </section>
  );
}
