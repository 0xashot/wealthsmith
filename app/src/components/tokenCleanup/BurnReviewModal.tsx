/**
 * BurnReviewModal — the review behind the Burn card (tokens WealthSmith does not count, with no market or worth less
 * than selling would cost), and behind the Burn button in a token's drawer. Decided by Ashot 2026-12-02.
 *
 *   review   what will be burned, why each one, the SOL that comes back, "This can't be undone"   [Cancel] [Burn]
 *   confirm  TokenCleanupFlowSection — the plan, checked on its own bytes, approved once in the user's wallet
 *
 * Every token listed is burned in ONE transaction (up to 8; the rest are left for next time and said so).
 */
import { useContext, useEffect, useId, useRef, useState } from "react";
import { TokenCleanupSeamContext } from "./tokenCleanupSeam";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import { useScrollLock } from "../useScrollLock";
import { useLendWallet } from "../lend/useLendWallet";
import TokenCleanupFlowSection, { DEMO_CLEANUP_RENT_LAMPORTS, type CleanupProgress, type CleanupStepHeader } from "./TokenCleanupFlowSection";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import { formatSolFromLamports, lamportsToUsd } from "../../suggestions/lendExecution/lendFlow";
import { TOKEN_CLEANUP_MAX_MINTS, type BurnReview } from "../../suggestions/tokenCleanup/tokenCleanupContracts";
import {
  BURN_ACTION_LABEL, BURN_MORE_LATER, BURN_REVIEW_BACK_LABEL, BURN_REVIEW_INTRO, BURN_REVIEW_TITLE,
} from "../../suggestions/tokenCleanup/tokenCleanupCopy";
import { CONNECT_WALLET_LABEL, LEND_CANCEL_LABEL, SWAP_CONFIRM_BACK_LABEL } from "../../state/approvedCopy";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";

function TokenIcon({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  return <img className="trim-row__icon" src={url && !failed ? url : fallbackTokenUrl} referrerPolicy="no-referrer" onError={() => setFailed(true)} alt="" width={24} height={24} />;
}

export default function BurnReviewModal({ review, onClose, onConnectWallet, onProgress, demo = false }: {
  review: BurnReview;
  onClose: () => void;
  onConnectWallet?: () => void;
  onProgress?: (progress: CleanupProgress) => void;
  demo?: boolean;
}) {
  useScrollLock();
  demo = demo || review.demo === true;
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [stepOpen, setStepOpen] = useState(false);
  const [header, setHeader] = useState<CleanupStepHeader | null>(null);
  const wallet = useLendWallet(useContext(TokenCleanupSeamContext));
  const tokens = review.tokens.slice(0, TOKEN_CLEANUP_MAX_MINTS);
  const later = review.tokens.length - tokens.length;
  // Before a plan exists the figure is each account's usual rent — the plan then states the exact one.
  const backLamports = (DEMO_CLEANUP_RENT_LAMPORTS * BigInt(tokens.length)).toString();
  const backUsd = formatFeeUsd(lamportsToUsd(backLamports, review.solPriceUsd));

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  const ready = demo || wallet.publicKey != null;
  const footer = ready
    ? <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: BURN_ACTION_LABEL, onClick: () => setStepOpen(true) }} />
    : onConnectWallet
      ? <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: CONNECT_WALLET_LABEL, onClick: onConnectWallet }} />
      : <div className="review-modal__footer review-modal__footer--actions"><button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button></div>;

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            {stepOpen && header ? (
              <div className="review-modal__subpage-heading">
                {header.back !== "hidden" && (
                  <button type="button" className="review-modal__back" onClick={() => setStepOpen(false)} disabled={header.back === "disabled"} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                    <ButtonIcon src={chevronLeftUrl} size={18} />
                  </button>
                )}
                <h2 id={titleId} className="modal__title">{header.title}</h2>
              </div>
            ) : (
              <h2 id={titleId} className="modal__title">{BURN_REVIEW_TITLE(tokens.length)}</h2>
            )}
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close review details" onClick={onClose}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>
        <div className={`review-modal__body${stepOpen ? " review-modal__body--behind-subpage" : ""}`}>
          <section className="review-modal__section" aria-label="Recommendation">
            <p className="modal__intro">{BURN_REVIEW_INTRO(tokens.length)}</p>
          </section>
          <section className="review-modal__section trim-step" aria-label="Tokens">
            <ul className="trim-list">
              {tokens.map((t) => (
                <li key={t.mint} className="trim-row">
                  <span className="trim-row__label">
                    <TokenIcon url={t.iconUrl} />
                    <span className="trim-row__main">
                      <span className="trim-row__symbol">{t.symbol}</span>
                      <span className="trim-row__value">{t.amountText}</span>
                    </span>
                    <span className="trim-row__meta">{t.reasonText}</span>
                  </span>
                </li>
              ))}
            </ul>
            {later > 0 && <p className="modal__intro">{BURN_MORE_LATER(later)}</p>}
          </section>
          <section className="review-modal__section" aria-label="Details">
            <dl className="review-modal__metrics">
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{BURN_REVIEW_BACK_LABEL}</dt>
                <dd className="review-modal__metric-value">
                  ~{formatSolFromLamports(backLamports)} SOL
                  {backUsd && <span className="swap-confirm__value-usd">{backUsd}</span>}
                </dd>
              </div>
            </dl>
          </section>
        </div>
        {stepOpen ? (
          <TokenCleanupFlowSection
            kind="burn"
            actionId={review.id}
            tokens={tokens.map((t) => ({ mint: t.mint, symbol: t.symbol, amountRaw: t.amountRaw, decimals: t.decimals }))}
            solPriceUsd={review.solPriceUsd}
            onBack={() => setStepOpen(false)}
            onClose={onClose}
            onProgress={onProgress}
            onHeader={setHeader}
            demo={demo}
          />
        ) : footer}
      </div>
    </div>
  );
}
