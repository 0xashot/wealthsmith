/**
 * StakeReviewModal — the review of a native SOL stake action, and its confirm step.
 *
 * Opened from the Portfolio's staked-SOL row for Unstake and Withdraw (a stake suggested by a card is
 * reviewed in the suggestion's own review, which ends in the same StakeExecutionSection).
 *
 * NO AMOUNT IS TYPED. A stake account is always acted on whole:
 *   unstake  — the user ticks which of their stake accounts to unstake (like choosing tokens to Trim);
 *              with a single account there is nothing to choose and it is simply stated;
 *   withdraw — every cooled-down account is taken back together.
 *
 * WealthSmith never holds the SOL and never signs: the confirm step shows the exact transaction terms
 * and the user approves in their own wallet.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import StakeExecutionSection, { type StakeStep } from "./StakeExecutionSection";
import type { StakeAction, StakeFlowPreset, StakeProgress } from "./StakeFlowSection";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import { lamportsToUsd } from "../../suggestions/lendExecution/lendFlow";
import { formatSolAmount } from "../../suggestions/stakeExecution/stakeFlow";
import { NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION, type StakeActionKind } from "../../suggestions/stakeExecution/nativeStakeVerification";
import { STAKE_APY_LABEL, STAKE_SELECT_LEGEND, SWAP_CONFIRM_BACK_LABEL, stakeAccountShort, stakeAmountLabel, stakeSelectLimitNote } from "../../state/approvedCopy";

/** One stake account as the wallet read found it: its address and its whole balance in lamports. */
export interface StakeReviewAccount { address: string; lamports: string }

/** Everything the review shows. Built by the host; this component formats nothing but SOL amounts. */
export interface StakeReviewModel {
  /** The review this belongs to — also the action id sent with the request. */
  id: string;
  kind: StakeActionKind;
  title: string;
  description: string;
  /** stake: the SOL to stake, in lamports. */
  amountLamports?: string;
  /** unstake: the accounts to choose from. withdraw: the accounts taken back (all of them, up to the limit). */
  accounts?: readonly StakeReviewAccount[];
  /** "~4.82%", or null when no fresh APY is known. Shown for a stake. */
  apyText: string | null;
  /** SOL's price, for the dollar figure beside each amount. Display only. */
  solPriceUsd?: number | null;
  keyFacts: readonly string[];
}

interface Props {
  review: StakeReviewModel;
  onClose: () => void;
  /** Opens the app's Connect Wallet dialog. Offered only when no wallet is known here to reconnect to. */
  onConnectWallet?: () => void;
  onProgress?: (progress: StakeProgress) => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY: open directly on the confirm step, frozen at this state. */
  preset?: StakeFlowPreset;
}

const MAX = NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION;

export default function StakeReviewModal({ review, onClose, onConnectWallet, onProgress, demo = false, preset }: Props) {
  useScrollLock();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const reasonId = useId();
  // The confirm step, as the section reports it: its title and its back control.
  const [step, setStep] = useState<StakeStep | null>(null);
  const stepOpen = step?.active === true;
  const accounts = review.accounts ?? [];
  const choosing = review.kind === "unstake" && accounts.length > 1;
  // One account: nothing to choose, it is the action. Several: nothing is ticked until the user ticks it —
  // except on a review surface opened straight onto the confirm step, which must name what it confirms.
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(choosing && preset == null ? [] : accounts.slice(0, MAX).map((a) => a.address)));

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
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

  const toggle = (address: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(address)) next.delete(address);
    else if (next.size < MAX) next.add(address);
    return next;
  });

  // What the footer's button will do: the stake's amount, or exactly the accounts ticked, in the order shown.
  const action: StakeAction = useMemo(() => (
    review.kind === "stake"
      ? { kind: "stake", amountLamports: review.amountLamports ?? "0" }
      : { kind: review.kind, stakeAccounts: accounts.filter((a) => selected.has(a.address)).map((a) => ({ address: a.address, lamports: a.lamports })) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [review.kind, review.amountLamports, review.accounts, selected]);
  const totalLamports = action.kind === "stake" ? action.amountLamports : action.stakeAccounts.reduce((sum, a) => sum + BigInt(a.lamports), 0n).toString();
  const nothingChosen = action.kind !== "stake" && action.stakeAccounts.length === 0;
  const usd = (lamports: string): string | null => formatFeeUsd(lamportsToUsd(lamports, review.solPriceUsd));
  const totalUsd = usd(totalLamports);
  const solIcon = resolveTokenIcon("sol.svg");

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
        {/* Hidden, not unmounted, behind the step — Back returns to exactly what was read and ticked. */}
        <div className={`review-modal__body${stepOpen ? " review-modal__body--behind-subpage" : ""}`}>
          <section className="review-modal__section" aria-label="Recommendation">
            {/* A description may be two lines (the Unstake review's): each line break is kept. */}
            <p id={reasonId} className="modal__intro">{review.description.split("\n").map((line, i) => <span key={i}>{i > 0 && <br />}{line}</span>)}</p>
          </section>
          {choosing ? (
            <section className="review-modal__section trim-step" aria-label={STAKE_SELECT_LEGEND}>
              <ul className="trim-list">
                {accounts.map((a) => {
                  const checked = selected.has(a.address);
                  // The limit is reached: unticked rows wait, greyed, until one is unticked.
                  const full = !checked && selected.size >= MAX;
                  const id = `stake-account-${a.address}`;
                  const value = usd(a.lamports);
                  return (
                    <li key={a.address} className={`trim-row${full ? " trim-row--blocked" : ""}`}>
                      <label className="trim-row__label" htmlFor={id}>
                        <input id={id} type="checkbox" className="trim-row__check" checked={checked} disabled={full} onChange={() => toggle(a.address)} />
                        <img className="trim-row__icon" src={solIcon.url} alt="" width={24} height={24} />
                        <span className="trim-row__main">
                          <span className="trim-row__symbol">{formatSolAmount(a.lamports)} SOL</span>
                          {value && <span className="trim-row__value">{value}</span>}
                        </span>
                        <span className="trim-row__meta">{stakeAccountShort(a.address)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {accounts.length > MAX && <p className="modal__intro">{stakeSelectLimitNote(MAX)}</p>}
            </section>
          ) : null}
          {/* The amount card — for a review with ONE fixed amount (a stake, a single unstake, a withdrawal).
              A picker has no card: one appearing under the list as stakes were ticked moved the whole
              modal, so the selected total sits in the footer instead (Ashot, 2026-12-01). */}
          {!nothingChosen && !choosing && <section className="review-modal__section" aria-label="Details">
            <dl className="review-modal__metrics">
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{stakeAmountLabel(review.kind)}</dt>
                <dd className="review-modal__metric-value">
                  {formatSolAmount(totalLamports) ?? "0"} SOL
                  {totalUsd && <span className="swap-confirm__value-usd">{totalUsd}</span>}
                </dd>
              </div>
              {review.kind === "stake" && review.apyText && (
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{STAKE_APY_LABEL}</dt>
                  <dd className="review-modal__metric-value">{review.apyText}</dd>
                </div>
              )}
            </dl>
          </section>}
          {review.keyFacts.length > 0 && (
            <section className="review-modal__section" aria-label="Key facts">
              <ul className="review-modal__bullets">
                {review.keyFacts.map((fact) => <li key={fact}>{fact}</li>)}
              </ul>
            </section>
          )}
        </div>
        <StakeExecutionSection
          action={action}
          actionId={review.id}
          apyText={review.apyText}
          disabled={nothingChosen}
          onClose={onClose}
          onConnectWallet={onConnectWallet}
          onProgress={onProgress}
          onStepChange={setStep}
          demo={demo}
          preset={preset}
          // The picker's selected total: "17.6135 SOL ~$2,642.03". Nothing ticked → no figure ("0 SOL"
          // would read as a fact), but the line keeps its place, empty, so ticking the first stake never
          // changes the footer's height (on a phone the total has a row of its own).
          footerLead={!choosing ? undefined : nothingChosen ? (
            <p className="review-modal__footer-total" aria-hidden="true"><span className="review-modal__footer-total-amount">&nbsp;</span></p>
          ) : (
            <p className="review-modal__footer-total" aria-live="polite" aria-label={`${stakeAmountLabel(review.kind)}: ${formatSolAmount(totalLamports) ?? "0"} SOL${totalUsd ? `, ${totalUsd}` : ""}`}>
              <span className="review-modal__footer-total-amount">{formatSolAmount(totalLamports) ?? "0"} SOL</span>
              {totalUsd && <span className="review-modal__footer-total-usd">{totalUsd}</span>}
            </p>
          )}
        />
      </div>
    </div>
  );
}
