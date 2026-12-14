/**
 * WalletReadErrorPage — the Portfolio, when the wallet could not be read and there is no earlier read to show
 * (walletReadFailure, 2026-12-14). A page of its own rather than an empty portfolio, centred on a solid background:
 * the globe-x icon in the warning colour, what happened and that funds are not affected, and one action — Refresh.
 * The navigation bar stays above it, so the rest of the app is one click away.
 *
 * The icon settles in once, then a soft halo breathes behind it while the page is up; with reduced motion it is
 * still. Decorative — the heading says what happened.
 */
import ButtonIcon from "./ButtonIcon";
import globeXUrl from "../../../assets/icons/ui/globe-x.svg";
import {
  PORTFOLIO_READ_ERROR_BODY,
  PORTFOLIO_READ_ERROR_HINT,
  PORTFOLIO_READ_ERROR_RETRY,
  PORTFOLIO_READ_ERROR_RETRYING,
  PORTFOLIO_READ_ERROR_TITLE,
} from "../state/approvedCopy";

export default function WalletReadErrorPage({ onTryAgain, retrying = false }: { onTryAgain: () => void; retrying?: boolean }) {
  return (
    <section className="read-error-page" aria-labelledby="read-error-page-title">
      <span className="read-error-page__icon" aria-hidden="true">
        <ButtonIcon src={globeXUrl} size={32} />
      </span>
      <h1 id="read-error-page-title" className="read-error-page__title">{PORTFOLIO_READ_ERROR_TITLE}</h1>
      <p className="read-error-page__body">{PORTFOLIO_READ_ERROR_BODY}</p>
      <p className="read-error-page__body">{PORTFOLIO_READ_ERROR_HINT}</p>
      <button type="button" className="goal-btn goal-btn--primary read-error-page__action" onClick={onTryAgain} disabled={retrying} aria-busy={retrying || undefined}>
        {retrying ? PORTFOLIO_READ_ERROR_RETRYING : PORTFOLIO_READ_ERROR_RETRY}
      </button>
    </section>
  );
}
