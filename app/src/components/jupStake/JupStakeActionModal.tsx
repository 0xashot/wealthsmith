/**
 * JupStakeActionModal — Add, Unstake, Cancel Unstaking or Withdraw on JUP the wallet already has staked, from its
 * Portfolio row (2026-12-17). One dialog, four actions, one signature each:
 *
 *   add             1. THE AMOUNT in JUP, with Max (all the JUP in the wallet) and, always shown, SOL's figure cards:
 *                      Estimated APY (the owner's estimate, with its info icon), Est. earnings "—", Staked after, Stays in
 *                      your wallet. 1 JUP is our own floor, said under the field as SOL's 1 SOL is (no Min chip, as SOL's).
 *   unstake         1. ALL OF IT ("Unstake all sounds good to me") — when it will be ready, and, before anything starts:
 *                      claim your rewards first, because Jupiter doesn't let you claim while unstaking. Unstaking a part is
 *                      done on Jupiter's site (a link).
 *   cancel_unstake  1. What it costs: the time already waited.
 *   withdraw        1. All of it, back to the wallet — before claiming rewards, not after.
 *   2. THE REVIEW and 3. THE ENDING — JupStakeFlow.
 *
 * The row decides which of them can be opened (jupStakeRowActions); the server decides again, by the chain's clock.
 * The wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 *
 * ALIGNED WITH SOL STAKING (2026-12-18): titled as SOL's ("Stake More JUP", "Unstake JUP", "Withdraw JUP"); the close button
 * is SOL's ("Close review details") and, like SOL's, the X, the scrim and Escape always close — a transaction already sent
 * is still told to the host. The main button says what is happening, visibly, while it prepares ("Preparing Unstake"), and
 * when no wallet link is open it is the remedy, as SOL's: the press reopens the link and carries on, then Reconnect Wallet,
 * or Connect Wallet. Stake More is direct (JupStakeFlow). A refusal stays right under the description (owner, 2026-12-16).
 * REVIEW 2026-12-18: Stake More shows SOL's figure cards under the field before anything is pressed (it is direct, so the
 * wallet is the next screen); no Min chip (SOL's Stake More has none); Cancel while preparing goes back here, unlocked.
 */
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import InfoPopover from "../InfoPopover";
import { jupStakeApyEstimate, jupStakeEarningsEstimateUsd } from "../jupStakeRow";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { JUP_STAKE_MANAGE_URL, JUP_STAKE_REWARDS_URL } from "../../wallet/jupStake";
import type { JupStakeAction } from "../../suggestions/jupStakeExecution/jupStakeContracts";
import { JUP_STAKE_MIN_ADD_RAW } from "../../suggestions/jupStakeExecution/jupStakeAmounts";
import { assessJupAdd, formatJup } from "../../suggestions/jupStakeExecution/jupStakeApi";
import { sanitizeUsdcInput, usdcRawToInput } from "../../suggestions/lendExecution/lendAmountEntry";
import { JupStakeSeamContext, useJupStakeSeam } from "./jupStakeSeam";
import { BannerLink, JupStakeBusyButton, JupStakeNoticeBanner, JupStakeSteps, LinkedLine, jupStakeLeaveLabel, jupStakeReadyValue, useJupStakeFlow, type JupStakeRow } from "./JupStakeFlow";
import { useLendWallet } from "../lend/useLendWallet";
import { deriveLendEntry } from "../../suggestions/lendExecution/lendFlow";
import {
  CONNECT_WALLET_LABEL, HUBBLE_NO_WALLET, JUP_STAKE_ACTION_LABEL, SWAP_ENTRY_RECONNECT_LABEL, SWAP_ENTRY_RECONNECTING, JUP_STAKE_ACTION_TITLE, JUP_STAKE_AMOUNT_LABEL, JUP_STAKE_CLAIM_FIRST_BODY, JUP_STAKE_CLAIM_FIRST_HEADING, JUP_STAKE_CLAIM_LINK,
  JUP_STAKE_MAX_ACCESSIBLE_NAME, JUP_STAKE_READY_LABEL, JUP_STAKE_WAIT_ENDS_LABEL, JUP_STAKE_WITHDRAW_DESCRIPTION, JUP_STAKE_WITHDRAW_FIRST_BODY,
  JUP_STAKE_AFTER_LABEL, JUP_STAKE_WITHDRAW_FIRST_HEADING, LEND_AMOUNT_FIELD_LABEL, LEND_EST_EARNINGS_LABEL, LEND_MAX_LABEL, LEND_STAYS_IN_WALLET_LABEL, LST_INVALID_AMOUNT_TEXT,
  STAKE_APY_LABEL, SWAP_CONFIRM_BACK_LABEL,
  jupStakeAddDescription, jupStakeAlsoPartial, jupStakeCancelDescription, jupStakeUnstakeDescription, jupStakeUnstakeDescriptionWithPartial,
  lendEstEarningsValue, lstAvailableText, lstBelowMinText, lstTooMuchText,
} from "../../state/approvedCopy";

interface Props {
  row: JupStakeRow;
  action: JupStakeAction;
  /** The JUP in the wallet (base units) — what an add can take. See walletJupOf for when that is too much. */
  walletJupRaw: bigint;
  onClose: () => void;
  /** Opens the app's Connect Wallet dialog. Offered only when no wallet is known here to reconnect to (as SOL's). */
  onConnectWallet?: () => void;
  /** A transaction was sent, and later it landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY: kept for the host's walkthrough clock; the ready time is said relative ("In about 7 days"). */
  nowSeconds?: number;
}

const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MIN_TEXT = usdcRawToInput(JUP_STAKE_MIN_ADD_RAW);

export default function JupStakeActionModal({ row, action, walletJupRaw, onClose, onConnectWallet, onProgress, demo = false }: Props) {
  useScrollLock();
  const titleId = useId();
  const fieldId = useId();
  const noteId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (inputRef.current ?? closeRef.current)?.focus();
    return () => { before?.focus?.(); };
  }, []);
  const flow = useJupStakeFlow(row, action, { onProgress, demo });
  const { notice, setNotice, inStep, backState, back } = flow;
  const stake = row.jupStake;
  /** The first screen is locked: its plan is being prepared, or (Stake More, direct) it is on its way to the wallet. */
  const preparing = flow.phase === "preparing" || flow.inline;
  const hasPartial = stake.partialRaw !== "0";

  // ADD: the amount typed (JUP, 6 decimals), or Max — as Stake More SOL's field (no Min chip there either).
  const seam = useJupStakeSeam();
  const [text, setText] = useState(seam.walkthrough?.amount ?? "");
  const [maxPicked, setMaxPicked] = useState(false);
  const typed = assessJupAdd(text, walletJupRaw);
  const edit = (next: string, max: boolean) => { setText(next); setMaxPicked(max); setNotice(null); if (max) inputRef.current?.focus(); };
  const problem = action !== "add" ? null
    : typed.state === "invalid" ? LST_INVALID_AMOUNT_TEXT
    : typed.state === "below_min" ? lstBelowMinText("convert", MIN_TEXT, "JUP", false)
    : typed.state === "too_much" ? lstTooMuchText("convert", formatJup(walletJupRaw), "JUP") : null;
  const usd = typed.raw != null && typed.raw > 0n && typeof row.priceUsd === "number" && row.priceUsd > 0 ? (Number(typed.raw) / 1e6) * row.priceUsd : null;
  const usable = action !== "add" || typed.state === "ok";
  /** Stake More's figure cards, as SOL's: always there, "—" until a figure applies. AMENDED 2026-12-18 (the owner: "yes" to
   * showing it like SOL's): Est. earnings is the typed amount's estimate in dollars a year, with the rate's info icon. */
  const estimate = jupStakeApyEstimate(row);
  const estYearlyUsd = jupStakeEarningsEstimateUsd(row, usd);
  const addRaw = action === "add" && typed.state === "ok" && typed.raw != null ? typed.raw : null;

  /**
   * THE WALLET LINK IS REOPENED BY THE PRESS THAT NEEDS IT — StakeExecutionSection's rule (and Swap's and Kamino's). After
   * a page refresh the session is signed in but the wallet's live link is gone: the button stays a working button, its
   * press reopens the link and carries on; if that gives no usable wallet it becomes Reconnect Wallet; with no wallet known
   * here at all, Connect Wallet. Approve still checks that the wallet is the one the plan was made for.
   */
  const provided = useContext(JupStakeSeamContext);
  const wallet = useLendWallet(provided ? { walletPublicKey: provided.walletPublicKey, reconnect: provided.reconnect } : null);
  const walletReady = wallet.publicKey != null;
  const [awaitingWallet, setAwaitingWallet] = useState<"continue" | "reconnect" | null>(null);
  const [walletFailed, setWalletFailed] = useState(false);
  const entry = deriveLendEntry({ demo, walletReady, canReconnect: wallet.link.canReconnect, reconnectFailed: walletFailed, canChooseWallet: onConnectWallet != null });
  const startReconnect = (then: "continue" | "reconnect") => {
    if (!wallet.link.canReconnect || awaitingWallet != null) return;
    setAwaitingWallet(then);
    wallet.link.reconnect();
  };
  const walletLinkStatus = wallet.link.status;
  useLayoutEffect(() => {
    if (awaitingWallet == null) return;
    if (walletReady) {
      const was = awaitingWallet;
      setAwaitingWallet(null);
      setWalletFailed(false);
      // Only the pressed action carries on. Reconnect Wallet stops here and the button returns.
      if (was === "continue") void flow.start(typed.raw ?? undefined);
      return;
    }
    // "connected" without a usable wallet is a wallet on a different account from the session's.
    if (walletLinkStatus === "failed" || walletLinkStatus === "connected") {
      setAwaitingWallet(null);
      setWalletFailed(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingWallet, walletReady, walletLinkStatus]);

  const label = JUP_STAKE_ACTION_LABEL[action];
  const staked = formatJup(stake.amountRaw);
  const description = action === "add" ? jupStakeAddDescription(stake.waitSeconds)
    : action === "unstake" ? (hasPartial ? jupStakeUnstakeDescriptionWithPartial : jupStakeUnstakeDescription)(staked, stake.waitSeconds)
    : action === "cancel_unstake" ? jupStakeCancelDescription(stake.waitSeconds) : JUP_STAKE_WITHDRAW_DESCRIPTION;

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Always closes, as SOL's: nothing here can stop a wallet that was asked, and a sent transaction is still told.
    // An Escape that closes the APY info popover closes only the popover (InfoPopover does not stop it; SOL's own is untouched).
    if (e.key === "Escape" && (e.target as HTMLElement | null)?.closest?.(".info-popover")) return;
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    if (e.key !== "Tab") return;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (!focusables || focusables.length === 0) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            <div className="review-modal__subpage-heading">
              {/* As SOL's: greyed while the wallet or the chain is answering, gone once anything reached the chain. */}
              {inStep && backState !== "hidden" && (
                <button type="button" className="review-modal__back" onClick={back ?? undefined} disabled={back == null} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                  <ButtonIcon src={chevronLeftUrl} size={18} />
                </button>
              )}
              <h2 id={titleId} className="modal__title">{flow.stepTitle ?? JUP_STAKE_ACTION_TITLE[action]}</h2>
            </div>
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close review details" onClick={onClose}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>

        {!inStep ? (
          <>
            <div className="review-modal__body">
              <section className="review-modal__section" aria-label={JUP_STAKE_ACTION_TITLE[action]}>
                <p className="modal__intro">{description}</p>
                {/* A refusal sits right under the description, as on the other flows (the owner, 2026-12-16). */}
                {notice ? <JupStakeNoticeBanner notice={notice} /> : entry === "unavailable" && <JupStakeNoticeBanner notice={HUBBLE_NO_WALLET} />}
                {action === "unstake" && (
                  <InfoBanner title={JUP_STAKE_CLAIM_FIRST_HEADING} description={JUP_STAKE_CLAIM_FIRST_BODY} action={<BannerLink label={JUP_STAKE_CLAIM_LINK} href={JUP_STAKE_REWARDS_URL} />} />
                )}
                {action === "withdraw" && <InfoBanner title={JUP_STAKE_WITHDRAW_FIRST_HEADING} description={JUP_STAKE_WITHDRAW_FIRST_BODY} />}
              </section>
              {action === "add" ? (
                <section className="review-modal__section" aria-label="Amount">
                  <div className="goal-field lend-amount">
                    <div className="lend-amount__top">
                      <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                      <span className="goal-field__helper">{lstAvailableText("convert", formatJup(walletJupRaw), "JUP")}</span>
                    </div>
                    <div className="lend-amount__control">
                      <input
                        ref={inputRef} id={fieldId} type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" className="goal-input lend-amount__input"
                        value={text} disabled={preparing} aria-invalid={problem ? true : undefined} aria-describedby={noteId}
                        onChange={(e) => edit(sanitizeUsdcInput(e.target.value), false)}
                      />
                      <span className="lend-amount__unit" aria-hidden="true">JUP</span>
                      <button type="button" className="lend-amount__max" aria-label={JUP_STAKE_MAX_ACCESSIBLE_NAME} aria-pressed={maxPicked}
                        disabled={preparing || walletJupRaw <= 0n} onClick={() => edit(usdcRawToInput(walletJupRaw), true)}>{LEND_MAX_LABEL}</button>
                    </div>
                    {/* ONE line, always there, so typing never makes the dialog grow. */}
                    <div id={noteId} className="lend-amount__note" aria-live="polite">
                      {problem ? <p className="goal-field__error">{problem}</p> : <p className="goal-field__helper">{usd != null ? `≈ ${usdCents(usd)}` : " "}</p>}
                    </div>
                  </div>
                  {/* ALWAYS shown, as Stake More SOL's (StakeReviewModal); a figure that does not apply yet is "—". */}
                  <dl className="review-modal__metrics">
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{STAKE_APY_LABEL}</dt>
                      <dd className="review-modal__metric-value">
                        {estimate ? (
                          <span className="portfolio-table__fees">
                            {estimate.text}
                            <InfoPopover label={estimate.infoLabel} strategy="fixed">{estimate.info}</InfoPopover>
                          </span>
                        ) : "—"}
                      </dd>
                    </div>
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{LEND_EST_EARNINGS_LABEL}</dt>
                      {/* The typed amount's estimate in dollars a year, like SOL's "+$89.65/yr", with the rate's icon (2026-12-18). */}
                      <dd className={`review-modal__metric-value${estimate && estYearlyUsd != null ? " lend-amount__earnings" : ""}`}>
                        {estimate && estYearlyUsd != null ? (
                          <span className="portfolio-table__fees">
                            {lendEstEarningsValue(usdCents(estYearlyUsd))}
                            <InfoPopover label={estimate.infoLabel} strategy="fixed">{estimate.info}</InfoPopover>
                          </span>
                        ) : "—"}
                      </dd>
                    </div>
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{JUP_STAKE_AFTER_LABEL}</dt>
                      <dd className="review-modal__metric-value">{addRaw != null ? `${formatJup(BigInt(stake.amountRaw) + addRaw)} JUP` : "—"}</dd>
                    </div>
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{LEND_STAYS_IN_WALLET_LABEL}</dt>
                      <dd className="review-modal__metric-value">{addRaw != null ? `${formatJup(walletJupRaw - addRaw)} JUP` : "—"}</dd>
                    </div>
                  </dl>
                </section>
              ) : (
                <section className="review-modal__section" aria-label="Details">
                  <dl className="review-modal__metrics">
                    <div className="review-modal__metric">
                      <dt className="review-modal__metric-label">{JUP_STAKE_AMOUNT_LABEL[action]}</dt>
                      <dd className="review-modal__metric-value">{staked} JUP</dd>
                    </div>
                    {action === "unstake" && (
                      <div className="review-modal__metric">
                        {/* With a separate unstake open the JUP is not ready to withdraw when the wait ends. */}
                        <dt className="review-modal__metric-label">{hasPartial ? JUP_STAKE_WAIT_ENDS_LABEL : JUP_STAKE_READY_LABEL}</dt>
                        <dd className="review-modal__metric-value">{jupStakeReadyValue(stake.waitSeconds, null)}</dd>
                      </div>
                    )}
                  </dl>
                  {action === "unstake" && hasPartial && <LinkedLine {...jupStakeAlsoPartial(formatJup(stake.partialRaw))} href={JUP_STAKE_MANAGE_URL} />}
                </section>
              )}
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              {/* Cancel stays visible — usable only while nothing has gone to the wallet; while preparing it goes back to this
                  screen, unlocked, with the amount still typed (as SOL's Stake More: StakeFlowSection's canCancel → onBack). */}
              <button type="button" className="review-modal__tertiary-action" onClick={preparing ? flow.cancelPrepare : onClose} disabled={flow.afterApproval}>{jupStakeLeaveLabel(action)}</button>
              {preparing ? (
                // The button says what is happening, visibly: "Preparing Unstake", then (Stake More) the wallet and the chain.
                <JupStakeBusyButton text={flow.stepLabel} />
              ) : entry === "continue" || entry === "relink" ? (
                !usable ? (
                  // Disable, don't hide: the action stays, greyed; the line above says why.
                  <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" aria-describedby={noteId} onClick={(e) => e.preventDefault()}><span>{label}</span></button>
                ) : entry === "continue" ? (
                  <button type="button" className="review-modal__primary-action" onClick={() => { void flow.start(typed.raw ?? undefined); }}><span>{label}</span></button>
                ) : awaitingWallet === "continue" ? (
                  <ReconnectingButton text={label} />
                ) : (
                  // The same button, working: the press reopens the wallet link and carries on.
                  <button type="button" className="review-modal__primary-action" onClick={() => startReconnect("continue")}><span>{label}</span></button>
                )
              ) : entry === "reconnect" ? (
                awaitingWallet === "reconnect" ? <ReconnectingButton text={SWAP_ENTRY_RECONNECT_LABEL} /> : (
                  <button type="button" className="review-modal__primary-action" onClick={() => startReconnect("reconnect")}><span>{SWAP_ENTRY_RECONNECT_LABEL}</span></button>
                )
              ) : entry === "connect_wallet" && onConnectWallet ? (
                <button type="button" className="review-modal__primary-action" onClick={onConnectWallet}><span>{CONNECT_WALLET_LABEL}</span></button>
              ) : null}
            </div>
          </>
        ) : (
          <JupStakeSteps flow={flow} onClose={onClose} />
        )}
      </div>
    </div>
  );
}

/** A primary button holding the wallet link's reopening in place: its label keeps the width (StakeExecutionSection's). */
function ReconnectingButton({ text }: { text: string }) {
  return (
    <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
      <span className="cta-hold__label" aria-hidden="true">{text}</span>
      <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
      <span role="status" aria-live="polite" className="sr-only">{SWAP_ENTRY_RECONNECTING}</span>
    </button>
  );
}
