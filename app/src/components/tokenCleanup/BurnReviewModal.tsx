/**
 * BurnReviewModal — the review behind the Burn card (tokens WealthSmith does not count, with no market or worth less
 * than selling would cost), and behind the Burn button in a token's drawer. Decided by Ashot 2026-12-02.
 *
 *   review   laid out like Trim's select step (Ashot, 2026-12-03): "Burn Tokens", one sentence with the SOL that
 *            comes back, the Involved assets table (Asset / Amount / Reason), and the estimate as plain text at the
 *            bottom, opposite [Cancel] [Burn]
 *   select   "Select Tokens to Burn", like Trim's selector: every token ticked, the estimate following the ticks
 *            [Cancel] [Burn N Tokens]
 *   confirm  TokenCleanupFlowSection — the plan, checked on its own bytes, approved once in the user's wallet
 *
 * Every token listed is burned in ONE transaction (up to 8; the rest are left for next time and said so).
 */
import { useContext, useEffect, useId, useRef, useState } from "react";
import { TokenCleanupSeamContext } from "./tokenCleanupSeam";
import ButtonIcon from "../ButtonIcon";
import AssetIdentity from "../AssetIdentity";
import ModalActionsFooter from "../ModalActionsFooter";
import { useScrollLock } from "../useScrollLock";
import { useLendWallet } from "../lend/useLendWallet";
import TokenCleanupFlowSection, { DEMO_CLEANUP_RENT_LAMPORTS, cleanupTokenAmountText, type CleanupProgress, type CleanupStepHeader } from "./TokenCleanupFlowSection";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import { formatSolFromLamports, lamportsToUsd } from "../../suggestions/lendExecution/lendFlow";
import { TOKEN_CLEANUP_MAX_MINTS, type BurnReview } from "../../suggestions/tokenCleanup/tokenCleanupContracts";
import {
  BURN_ACTION_LABEL, BURN_MORE_LATER, BURN_REVIEW_ASSETS_TITLE, BURN_REVIEW_ESTIMATE_LABEL, BURN_REVIEW_REASON_HEADER,
  BURN_REVIEW_TITLE, BURN_SELECT_INTRO, BURN_SELECT_TITLE, burnReviewIntro, burnSelectCta,
} from "../../suggestions/tokenCleanup/tokenCleanupCopy";
import { CONNECT_WALLET_LABEL, LEND_CANCEL_LABEL, SWAP_CONFIRM_BACK_LABEL } from "../../state/approvedCopy";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";

/** A selector row's token icon: the listing's remote one when there is one, the neutral mark if it fails. */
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
  // review → select (the tokens to burn, all ticked) → confirm (TokenCleanupFlowSection, for the ticked ones).
  const [stage, setStage] = useState<"review" | "select" | "confirm">("review");
  const [header, setHeader] = useState<CleanupStepHeader | null>(null);
  const wallet = useLendWallet(useContext(TokenCleanupSeamContext));
  const tokens = review.tokens.slice(0, TOKEN_CLEANUP_MAX_MINTS);
  const later = review.tokens.length - tokens.length;
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(tokens.map((t) => t.mint)));
  const chosen = tokens.filter((t) => selected.has(t.mint));
  const toggle = (mint: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(mint)) next.delete(mint); else next.add(mint);
    return next;
  });

  // Before a plan exists the figure is each account's usual rent — the plan then states the exact one.
  const estimateOf = (n: number) => {
    const lamports = (DEMO_CLEANUP_RENT_LAMPORTS * BigInt(n)).toString();
    return { sol: formatSolFromLamports(lamports) ?? "0", usd: formatFeeUsd(lamportsToUsd(lamports, review.solPriceUsd)) };
  };
  const all = estimateOf(tokens.length);
  // The estimate, as plain text at the bottom — opposite the buttons, not a card. In the selector it follows what is
  // ticked; with nothing ticked the line keeps its place, empty, so the footer does not jump.
  const estimate = (n: number) => {
    if (n === 0) return <p className="review-modal__footer-total" aria-hidden="true"><span className="review-modal__footer-total-amount">&nbsp;</span></p>;
    const e = estimateOf(n);
    return (
      <p className="review-modal__footer-total" aria-live="polite">
        <span className="review-modal__footer-total-usd">{BURN_REVIEW_ESTIMATE_LABEL}</span>
        <span className="review-modal__footer-total-amount">{e.sol} SOL</span>
        {e.usd && <span className="review-modal__footer-total-usd">{e.usd}</span>}
      </p>
    );
  };

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  const openSelector = () => { setSelected(new Set(tokens.map((t) => t.mint))); setStage("select"); };
  const ready = demo || wallet.publicKey != null;
  const reviewFooter = ready
    ? <ModalActionsFooter lead={estimate(tokens.length)} secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: BURN_ACTION_LABEL, onClick: openSelector }} />
    : onConnectWallet
      ? <ModalActionsFooter lead={estimate(tokens.length)} secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: CONNECT_WALLET_LABEL, onClick: onConnectWallet }} />
      : <div className="review-modal__footer review-modal__footer--actions"><div className="review-modal__footer-lead">{estimate(tokens.length)}</div><button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button></div>;

  // The header: the review's title, the selector's (back to the review), or the confirm step's own (back to the selector).
  const heading = stage === "select"
    ? { title: BURN_SELECT_TITLE, back: "available" as const, onBack: () => setStage("review") }
    : stage === "confirm" && header
      ? { title: header.title, back: header.back, onBack: () => setStage("select") }
      : null;

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            {heading ? (
              <div className="review-modal__subpage-heading">
                {heading.back !== "hidden" && (
                  <button type="button" className="review-modal__back" onClick={heading.onBack} disabled={heading.back === "disabled"} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                    <ButtonIcon src={chevronLeftUrl} size={18} />
                  </button>
                )}
                <h2 id={titleId} className="modal__title">{heading.title}</h2>
              </div>
            ) : (
              <h2 id={titleId} className="modal__title">{BURN_REVIEW_TITLE}</h2>
            )}
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close review details" onClick={onClose}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>
        <div className={`review-modal__body${stage !== "review" ? " review-modal__body--behind-subpage" : ""}`}>
          <section className="review-modal__section" aria-label="Recommendation">
            <p className="modal__intro">{burnReviewIntro(tokens.length, all.sol, all.usd)}</p>
          </section>
          {/* The same Involved assets table the other reviews use: the token (Solscan link), its amount, and why. */}
          <section className="review-modal__section" aria-label={BURN_REVIEW_ASSETS_TITLE}>
            <h3 className="review-modal__section-title">{BURN_REVIEW_ASSETS_TITLE}</h3>
            <div className="portfolio-table__scroll">
              <table className="portfolio-table">
                <thead>
                  <tr>
                    <th scope="col" className="portfolio-table__cell portfolio-table__header">Asset</th>
                    <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">Amount</th>
                    <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">{BURN_REVIEW_REASON_HEADER}</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => (
                    <tr key={t.mint}>
                      <td className="portfolio-table__cell">
                        <AssetIdentity iconUrl={t.iconUrl ?? fallbackTokenUrl} iconFallbackUrl={fallbackTokenUrl} label={t.symbol} href={`https://solscan.io/token/${t.mint}`} />
                      </td>
                      <td className="portfolio-table__cell portfolio-table__cell--right">
                        <span className="portfolio-table__value">{cleanupTokenAmountText(t.amountRaw, t.decimals)}</span>
                      </td>
                      <td className="portfolio-table__cell portfolio-table__cell--right">
                        <span className="portfolio-table__value">{t.reasonText}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {later > 0 && <p className="modal__intro">{BURN_MORE_LATER(later)}</p>}
          </section>
        </div>
        {stage === "select" ? (
          // Laid out like Trim's "Select Tokens to Trim": every token ticked, the estimate following the ticks.
          <section className="review-modal__section swap-confirm trim-step" aria-label={BURN_SELECT_TITLE}>
            <p className="modal__intro">{BURN_SELECT_INTRO}</p>
            <ul className="trim-list">
              {tokens.map((t) => {
                const id = `burn-token-${t.mint}`;
                return (
                  <li key={t.mint} className="trim-row">
                    <label className="trim-row__label" htmlFor={id}>
                      <input id={id} type="checkbox" className="trim-row__check" checked={selected.has(t.mint)} onChange={() => toggle(t.mint)} />
                      <TokenIcon url={t.iconUrl} />
                      <span className="trim-row__main">
                        <span className="trim-row__symbol">{t.symbol}</span>
                      </span>
                      <span className="trim-row__meta">{cleanupTokenAmountText(t.amountRaw, t.decimals)}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="review-modal__footer review-modal__footer--actions">
              <div className="review-modal__footer-lead">{estimate(chosen.length)}</div>
              <button type="button" className="review-modal__tertiary-action" onClick={onClose}>{LEND_CANCEL_LABEL}</button>
              {chosen.length > 0 ? (
                <button type="button" className="review-modal__primary-action" onClick={() => setStage("confirm")}>
                  <span>{burnSelectCta(chosen.length)}</span>
                </button>
              ) : (
                // Nothing is ticked. The button keeps its place, greyed; ticking a token restores it.
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span>{BURN_ACTION_LABEL}</span>
                </button>
              )}
            </div>
          </section>
        ) : stage === "confirm" ? (
          <TokenCleanupFlowSection
            kind="burn"
            actionId={review.id}
            tokens={chosen.map((t) => ({ mint: t.mint, symbol: t.symbol, amountRaw: t.amountRaw, decimals: t.decimals, iconUrl: t.iconUrl }))}
            solPriceUsd={review.solPriceUsd}
            onBack={() => setStage("select")}
            onClose={onClose}
            onProgress={onProgress}
            onHeader={setHeader}
            demo={demo}
          />
        ) : reviewFooter}
      </div>
    </div>
  );
}
