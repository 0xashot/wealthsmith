/**
 * StakeConfirmSheet — the confirm step of a native SOL stake, unstake or withdrawal, as pure
 * presentation.
 *
 * Same layout, classes and rhythm as the swap and Kamino confirm sheets, on purpose. It shows only
 * what it is given — every figure comes from a plan the app has already checked (see
 * resolveStakePlan), and it never computes one.
 */
import InfoPopover from "../InfoPopover";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import { resolveProtocolIcon, resolveTokenIcon } from "../../state/iconRegistry";
import { formatFeeUsd, solscanTransactionUrl } from "../swapExecution/swapConfirmPresentation";
import { formatSolFromLamports, lamportsToUsd } from "../../suggestions/lendExecution/lendFlow";
import type { StakeExecutionPlan } from "../../suggestions/stakeExecution/stakeExecutionContracts";
import { epochEndsInText, formatSolAmount, stakeOffersRetry, stakeOffersReview, type StakeFailureKey, type StakePhase } from "../../suggestions/stakeExecution/stakeFlow";
import { NATIVE_STAKE_VALIDATOR_NAME, type StakeActionKind } from "../../suggestions/stakeExecution/nativeStakeVerification";
import {
  LEND_APPROVE_LABEL, LEND_AWAITING_WALLET, LEND_CANCEL_LABEL, LEND_CLOSE_LABEL, LEND_CONFIRMING, LEND_DONE_LABEL, LEND_NETWORK_FEE_LABEL,
  LEND_PREPARING, LEND_REFRESH_LABEL, LEND_RETRY_LABEL, LEND_VIEW_TRANSACTION, STAKE_ACCOUNTS_LABEL, STAKE_APY_LABEL, STAKE_READY_TO_WITHDRAW_LABEL,
  STAKE_RENT_INFO, STAKE_RENT_INFO_LABEL, STAKE_RENT_LABEL, STAKE_STARTS_EARNING_LABEL, SWAP_CONFIRM_DEMO_DISABLED, stakeAmountLabel,
  stakeCompleteLabel, stakeCompleteNote, stakeEpochValue, stakeFailureCopy, stakeSubpageTitle, stakeVenueLabel, stakeVenueValue,
} from "../../state/approvedCopy";

export interface StakeConfirmSheetProps {
  kind: StakeActionKind;
  phase: StakePhase;
  /** What was asked for, shown before a plan exists — complete text: "1.5 SOL". */
  amountText: string;
  /** How many stake accounts were chosen (unstake / withdraw), shown before a plan exists. */
  accountCount?: number;
  /** With "Not Enough SOL", when known: the wallet's SOL in lamports. */
  availableRaw?: string | null;
  /** "~4.82%", when a fresh APY is known. Shown for a stake only. */
  apyText?: string | null;
  plan: StakeExecutionPlan | null;
  failure: StakeFailureKey | null;
  signature?: string | null;
  onApprove?: () => void;
  onCancel: () => void;
  onRetry?: () => void;
  onDone?: () => void;
  /** Demo Mode: every state is reviewable, and Approve is visibly unavailable. */
  demo?: boolean;
}

const MARK: Partial<Record<StakeFailureKey, { kind: "warning" | "clock" | "cross"; glyph: string }>> = {
  expired: { kind: "clock", glyph: clockUrl },
  confirm_timeout: { kind: "clock", glyph: clockUrl },
  not_landed: { kind: "clock", glyph: clockUrl },
  cooling_down: { kind: "clock", glyph: clockUrl },
  declined: { kind: "cross", glyph: xCircleUrl },
};
const WARNING = { kind: "warning" as const, glyph: alertCircleUrl };

export default function StakeConfirmSheet(props: StakeConfirmSheetProps) {
  const { kind, phase, amountText, accountCount, availableRaw = null, apyText = null, plan, failure, signature = null, onApprove, onCancel, onRetry, onDone, demo = false } = props;
  const label = stakeSubpageTitle(kind);
  const explorer = signature ? solscanTransactionUrl(signature) : null;
  const solIcon = resolveTokenIcon("sol.svg");
  const t = plan?.terms ?? null;
  const validator = t?.validatorName ?? NATIVE_STAKE_VALIDATOR_NAME;
  const about = epochEndsInText(t?.epochEndsInSeconds);
  // The plan's own figure once there is one; what was asked for until then.
  const amount = t ? `${formatSolAmount(t.amountLamports) ?? "0"} SOL` : amountText;

  if (phase === "confirmed") {
    return (
      <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={label}>
        <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true">
          <ButtonIcon src={checkBadgeUrl} size={40} />
        </span>
        <div className="swap-confirm__settled-block">
          <p className="swap-confirm__settled-label">{stakeCompleteLabel(kind)}</p>
          <p className="swap-confirm__settled-amount">
            <img className="swap-confirm__settled-icon" src={solIcon.url} alt="" width={24} height={24} />
            <span>{amount}</span>
          </p>
          <p className="swap-confirm__settled-swapped">{stakeCompleteNote(kind, validator, about)}</p>
        </div>
        <ModalActionsFooter
          secondary={
            explorer
              ? { kind: "external-link", label: LEND_VIEW_TRANSACTION, href: explorer, newTab: true, ariaLabel: `${LEND_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
              : { kind: "button", label: LEND_CLOSE_LABEL, onClick: onDone ?? onCancel }
          }
          primary={{ kind: "button", label: LEND_DONE_LABEL, onClick: onDone ?? onCancel }}
        />
      </section>
    );
  }

  if (phase === "failed" && failure) {
    // The balance is rounded DOWN to four decimals: never more than the wallet holds.
    const availableText = availableRaw != null && /^[0-9]+$/.test(availableRaw) ? `${formatSolAmount(availableRaw)} SOL` : null;
    const copy = stakeFailureCopy(kind, failure, { amountText, availableText });
    const mark = MARK[failure] ?? WARNING;
    return (
      <section className="review-modal__section swap-confirm" aria-label={label}>
        <span className={`swap-confirm__alert swap-confirm__alert--${mark.kind}`} aria-hidden="true">
          <ButtonIcon src={mark.glyph} size={40} />
        </span>
        <p className="modal__intro">{copy.desc}</p>
        {/* A signature that survives into a failure is the only way to find out what became of the
            SOL: a timeout may still land, and a revert was run by the chain. A transaction that expired
            never reached the chain: there is nothing to view, so it has no link. */}
        {explorer && failure !== "not_landed" && (
          <p className="swap-confirm__transaction">
            <a href={explorer} target="_blank" rel="noopener noreferrer">{LEND_VIEW_TRANSACTION}</a>
          </p>
        )}
        {onRetry && stakeOffersRetry(failure) ? (
          // A step that timed out is refreshed, not retried: nothing was attempted, the details just aged out.
          <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onCancel}
            primary={{ kind: "button", label: failure === "expired" ? LEND_REFRESH_LABEL : LEND_RETRY_LABEL, onClick: onRetry }} />
        ) : onRetry && stakeOffersReview(failure) ? (
          // Declined in the wallet: back to the review, under the review's own name. Close, not
          // Cancel, beside it — the request was already canceled.
          <ModalActionsFooter secondaryLabel={LEND_CLOSE_LABEL} onSecondary={onCancel} primary={{ kind: "button", label: stakeSubpageTitle(kind), onClick: onRetry }} />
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
  const fee = t ? formatSolFromLamports(t.networkFeeLamports) : null;
  const rent = t && t.rentLamports !== "0" ? formatSolFromLamports(t.rentLamports) : null;
  // THE DOLLAR EQUIVALENT sits UNDER each SOL figure, as in the swap and Kamino steps. Shown only when
  // the plan states SOL's price. A sub-cent fee reads "<$0.01", never "$0.00".
  const usdUnder = (lamports: string | undefined): string | null => (t && lamports != null ? formatFeeUsd(lamportsToUsd(lamports, t.solPriceUsd)) : null);
  const amountUsd = usdUnder(t?.amountLamports);
  const rentUsd = usdUnder(t?.rentLamports);
  const feeUsd = usdUnder(t?.networkFeeLamports);
  const accounts = t ? t.stakeAccounts.length : accountCount ?? 0;
  const validatorIcon = kind === "withdraw" ? null : resolveProtocolIcon("jupiter.svg");

  return (
    <section className="review-modal__section swap-confirm" aria-label={label}>
      <dl className="review-modal__metrics swap-confirm__terms">
        <div className="review-modal__metric">
          <dt className="review-modal__metric-label">{stakeAmountLabel(kind)}</dt>
          <dd className="review-modal__metric-value">
            {amount}
            {amountUsd && <span className="swap-confirm__value-usd">{amountUsd}</span>}
          </dd>
        </div>
        {/* Who the stake is with (stake) or comes from (unstake). A withdrawal has no such row: "To — Your
            wallet" said nothing the title and the amount had not (removed at Ashot's request, 2026-12-01). */}
        {kind !== "withdraw" && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{stakeVenueLabel(kind)}</dt>
            <dd className="review-modal__metric-value swap-quote__route-value">
              {validatorIcon && <img className="swap-quote__provider-logo" src={validatorIcon} alt="" width={20} height={20} aria-hidden="true" />}
              <span>{stakeVenueValue(kind, validator)}</span>
            </dd>
          </div>
        )}
        {/* More than one stake account in one transaction: say how many, so the total is not a mystery. */}
        {kind !== "stake" && accounts > 1 && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{STAKE_ACCOUNTS_LABEL}</dt>
            <dd className="review-modal__metric-value">{accounts}</dd>
          </div>
        )}
        {kind === "stake" && apyText && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{STAKE_APY_LABEL}</dt>
            <dd className="review-modal__metric-value">{apyText}</dd>
          </div>
        )}
        {/* Both timings are the end of the current epoch — known only once there is a plan. */}
        {t && kind !== "withdraw" && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{kind === "stake" ? STAKE_STARTS_EARNING_LABEL : STAKE_READY_TO_WITHDRAW_LABEL}</dt>
            <dd className="review-modal__metric-value">{stakeEpochValue(about)}</dd>
          </div>
        )}
        {/* The stake account's rent. Its own line, never folded into the fee: it is a hundred times
            larger, it is not a cost — it comes back on withdrawal — and it is not ours. */}
        {rent && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label metric__label--with-info">
              {STAKE_RENT_LABEL}
              <InfoPopover label={STAKE_RENT_INFO_LABEL} align="right" strategy="fixed">
                <p className="info-popover__text">{STAKE_RENT_INFO}</p>
              </InfoPopover>
            </dt>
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
            <span className="swap-confirm__approve-tip" role="tooltip">{SWAP_CONFIRM_DEMO_DISABLED}</span>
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
