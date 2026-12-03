/**
 * LiquidAssetsCard — the "Liquid Assets" card of the Asset Deployment Overview
 * (patterns/portfolio-overview.md): heading, the summed sourced USD total of the
 * category, a caption, and a 4-column table (Asset / Amount / Value /
 * 24h Change) with client-side pagination when there are more than 5 rows.
 *
 * Honest values only: the total sums SOURCED position values (unpriced rows show
 * "—" and are flagged by the excludes-unpriced caption); the 24h change renders
 * only when the price feed supplied one (see tokenPrices.ts), with a trend icon
 * for its sign. Asset names link out to the token's Solscan address page in a new
 * tab (read-only block-explorer view, rel="noopener noreferrer").
 */
import { useId, useRef, useState } from "react";
import { TrendIcon } from "./TrendBadge";
import { positionDisplayName, positionDisplaySymbol, type WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";
import { positionCompletenessNote } from "./portfolioCompletenessUi";
import { usd0, formatAmount, explorerUrl } from "./deployTable";
import { resolveTokenIcon } from "../state/iconRegistry";
import fallbackTokenUrl from "../../../assets/icons/fallback/fallback-token.svg";
import SkeletonDeployCard from "./SkeletonDeployCard";
import ButtonIcon from "./ButtonIcon";
import chevronDownUrl from "../../../assets/icons/ui/chevron-down.svg";
import AssetIdentity from "./AssetIdentity";
import {
  PORT_LIQUID_TITLE,
  PORT_LIQUID_CAPTION,
  VALUE_EXCLUDES_UNPRICED,
  leftOutTokensNote,
} from "../state/approvedCopy";
// TOKEN CHECK (hackathon feature, removable): the verdict chip on each checked row, and its drawer.
import { useTokenChecks } from "../suggestions/tokenCheck/useTokenChecks";
import { tokenCheckSubject } from "../suggestions/tokenCheck/tokenCheckRules";
import { TokenCheckChip, TokenCheckDrawer, tokenCheckRowName } from "./TokenCheckDrawer";
import BurnReviewModal from "./tokenCleanup/BurnReviewModal";
import SuggestionReviewModal from "./SuggestionReviewModal";
import { TOKEN_CLEANUP_SUGGESTIONS_ENABLED } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import { useLeftOutDispositions } from "../tokenCleanup/leftOutDispositions";
import { SELL_LEFT_OUT_SUGGESTION_ID, buildLeftOutCleanupRail, burnReviewForToken, solPriceFromPositions } from "../tokenCleanup/leftOutCleanupRail";
import { BURN_ACTION_LABEL, SELL_ACTION_LABEL } from "../suggestions/tokenCleanup/tokenCleanupCopy";
import { demoSwapQuoteFetcher } from "../suggestions/swapQuote/demoSwapQuote";
import { requestWalletPortfolioRefresh } from "../wallet/useWalletPortfolio";

const ROWS_PER_PAGE_OPTIONS = [5, 10, 25];
const DEFAULT_ROWS_PER_PAGE = 5;

/** Sourced 24h change → signed percent + trend icon; "—" when not sourced. */
function ChangeCell({ pct }: { pct: number | null | undefined }) {
  if (typeof pct !== "number") return <span className="portfolio-table__value">—</span>;
  // One decimal like the reference; a change that rounds to 0.0% renders flat.
  const rounded = Math.round(pct * 10) / 10;
  const dir = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
  const text = `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}%`;
  return (
    <span className={`trend trend--${dir}`}>
      <TrendIcon dir={dir} />
      {text}
    </span>
  );
}

interface Props {
  positions: WalletPosition[];
  /** True while prices are still loading — shows a content-shaped skeleton instead of premature "—". */
  loading?: boolean;
  /** Step 17H.3 — mounted completeness result (never recomputed here); drives per-row notes. */
  completeness?: PortfolioCompletenessResult | null;
  /**
   * Tokens left out of the portfolio (see verifiedTokenIdentity.ts), already stripped of any quoted
   * value. Listed after everything that counts, with no value and a note; never part of the total.
   */
  leftOut?: WalletPosition[];
  /** TOKEN CHECK: Demo Mode reads the recorded facts and never asks the server. */
  tokenCheckDemo?: boolean;
  /**
   * REVIEW SURFACES ONLY (the walkthrough): the drawers' Trim / Burn run the LIVE flow on the surface's pretend
   * wallet and server (its seams) instead of Demo Mode's unavailable Approve. Never set by the app.
   */
  cleanupOnSeam?: boolean;
}

const NO_POSITIONS: WalletPosition[] = [];

export default function LiquidAssetsCard({ positions, loading, completeness, leftOut = [], tokenCheckDemo, cleanupOnSeam }: Props) {
  // TOKEN CHECK — before the loading return, so the hooks run in the same order on every render. A row gets a chip
  // only once its facts are in (a token CoinGecko does not know comes back as such; a failed read shows nothing).
  const tokenChecks = useTokenChecks(loading ? NO_POSITIONS : [...positions, ...leftOut], { demo: tokenCheckDemo });
  const [tokenCheckOpen, setTokenCheckOpen] = useState<WalletPosition | null>(null);
  const tokenCheckTriggerRef = useRef<HTMLElement | null>(null);
  // SELL / BURN from a drawer: the same live answer the Smith AI cards use (shared, so it is asked once).
  const dispositions = useLeftOutDispositions(leftOut, { demo: tokenCheckDemo === true, enabled: TOKEN_CLEANUP_SUGGESTIONS_ENABLED && !loading });
  const [cleanupOpen, setCleanupOpen] = useState<{ kind: "sell" | "burn"; position: WalletPosition } | null>(null);
  // EVERY hook above the loading return (2026-12-03): with the token check's hooks before it, a hook after it made the
  // first render after loading call more hooks than the one before — React error #310, a blank Portfolio page for any
  // real wallet. Demo Mode never loads, so it never showed.
  const headingId = useId();
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_ROWS_PER_PAGE);
  // While the portfolio is still loading, skeleton the whole card rather than
  // flashing "—" values or a premature "none detected" empty state.
  if (loading) {
    return (
      <SkeletonDeployCard
        title={PORT_LIQUID_TITLE}
        caption={PORT_LIQUID_CAPTION}
        headers={["Asset", "Amount", "Value", "24h Change"]}
        rows={Math.max(positions.length, 1)}
      />
    );
  }

  // Priced rows first (largest value on top), unpriced after in detected order.
  const counted = [...positions].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  const priced = counted.filter((p) => typeof p.valueUsd === "number");
  const totalUsd =
    priced.length > 0 ? priced.reduce((s, p) => s + (p.valueUsd as number), 0) : null;
  // "Unpriced" means a COUNTED position we could not price. Left-out tokens are a different thing
  // with their own sentence, so they do not also trigger this one.
  const anyUnpriced = priced.length < counted.length;
  // Left-out tokens come last, after everything that counts. They carry no value by construction.
  const leftOutIds = new Set(leftOut.map((p) => p.id));
  const rows = [...counted, ...leftOut];

  const pageCount = Math.max(1, Math.ceil(rows.length / rowsPerPage));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = rows.slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage);
  const paginated = rows.length > DEFAULT_ROWS_PER_PAGE;

  return (
    <section className="card" aria-labelledby={headingId}>
      <h3 id={headingId} className="card__title deploy-card__title">
        {PORT_LIQUID_TITLE}
      </h3>
      <p className="deploy-card__total">
        {counted.length === 0 ? "$0" : totalUsd != null ? usd0(totalUsd) : "—"}
      </p>
      <p className="card__caption">
        {PORT_LIQUID_CAPTION}
        {anyUnpriced ? ` ${VALUE_EXCLUDES_UNPRICED}` : ""}
        {leftOut.length > 0 ? ` ${leftOutTokensNote(leftOut.length)}` : ""}
      </p>

      {/* Empty category: just the $0 total + caption above — no table, no "none detected". */}
      {rows.length === 0 ? null : (
        <>
          <div className="portfolio-table__scroll">
            <table className="portfolio-table portfolio-table--liquid" aria-labelledby={headingId}>
              {/* Fixed column widths (table-layout: fixed): every page of the list puts its columns in the same
                  place, whatever the names, chips or amounts on it (Ashot, 2026-12-02). */}
              <colgroup>
                <col className="portfolio-table__col--asset" />
                <col className="portfolio-table__col--amount" />
                <col className="portfolio-table__col--value" />
                <col className="portfolio-table__col--change" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="portfolio-table__cell portfolio-table__header">
                    Asset
                  </th>
                  <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                    Amount
                  </th>
                  <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                    Value
                  </th>
                  <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                    24h Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  // Approved icon when the token has one; safe fallback otherwise
                  // (the visible symbol still identifies the asset).
                  // A token outside the registry that Jupiter has verified shows the listed icon
                  // (a remote image — it falls back to the generic one if it fails to load).
                  const iconUrl = p.icon ? resolveTokenIcon(p.icon).url : p.listing?.iconUrl ?? fallbackTokenUrl;
                  const url = explorerUrl(p);
                  const subject = tokenCheckSubject(p);
                  const checked = subject ? tokenChecks.get(subject.mint) : undefined;
                  // TOKEN CHECK: a checked row opens its drawer — the whole row, hover and keyboard, as a Staked
                  // Assets row opens its stake list. The asset's Solscan link keeps its own click.
                  const openCheck = (trigger: HTMLElement) => {
                    tokenCheckTriggerRef.current = trigger;
                    setTokenCheckOpen(p);
                  };
                  return (
                    <tr
                      key={p.id}
                      {...(checked
                        ? {
                            className: "portfolio-table__row--opens",
                            tabIndex: 0,
                            "aria-label": tokenCheckRowName(positionDisplaySymbol(p), checked, subject?.kind),
                            onClick: (e: React.MouseEvent<HTMLTableRowElement>) => {
                              if ((e.target as HTMLElement).closest("a,button")) return;
                              openCheck(e.currentTarget);
                            },
                            onKeyDown: (e: React.KeyboardEvent<HTMLTableRowElement>) => {
                              if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                              e.preventDefault();
                              openCheck(e.currentTarget);
                            },
                          }
                        : {})}
                    >
                      <td className="portfolio-table__cell">
                        {/* The name, then (token check) its chip on the same line. */}
                        <span className="portfolio-table__asset-line">
                        <AssetIdentity
                          iconUrl={iconUrl}
                          iconFallbackUrl={fallbackTokenUrl}
                          label={positionDisplaySymbol(p)}
                          {...(url ? { href: url } : {})}
                          {...(() => {
                            // An uncounted token has no note on its row (Ashot, 2026-12-02): its "—" value and the caption
                            // above the table ("N tokens we couldn't verify aren't included in your totals") say it.
                            if (leftOutIds.has(p.id)) return {};
                            const note = positionCompletenessNote(completeness, p.id);
                            return note ? { note } : {};
                          })()}
                        />
                        {checked && <TokenCheckChip facts={checked} kind={subject?.kind} />}
                        </span>
                      </td>
                      <td className="portfolio-table__cell portfolio-table__cell--right">
                        <span className="portfolio-table__value">{formatAmount(p)}</span>
                      </td>
                      <td className="portfolio-table__cell portfolio-table__cell--right">
                        <span className="portfolio-table__value">
                          {typeof p.valueUsd === "number" ? usd0(p.valueUsd) : "—"}
                        </span>
                      </td>
                      <td className="portfolio-table__cell portfolio-table__cell--right">
                        <ChangeCell pct={p.change24hPct} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {paginated && (
            <nav className="table-pagination" aria-label={`${PORT_LIQUID_TITLE} pagination`}>
              <label className="table-pagination__size">
                Rows per page
                {/* Our own chevron, inset from the right edge — the browser's sat against the border (Ashot, 2026-12-02). */}
                <span className="table-pagination__select-wrap">
                <select
                  className="table-pagination__select"
                  value={rowsPerPage}
                  onChange={(e) => {
                    setRowsPerPage(Number(e.target.value));
                    setPage(0);
                  }}
                >
                  {ROWS_PER_PAGE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span className="table-pagination__chevron">
                  <ButtonIcon src={chevronDownUrl} size={14} />
                </span>
                </span>
              </label>
              <div className="table-pagination__pages">
                <button
                  type="button"
                  className="table-pagination__button"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage === 0}
                  aria-label="Previous page"
                >
                  ‹
                </button>
                {Array.from({ length: pageCount }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`table-pagination__button${
                      i === currentPage ? " table-pagination__button--current" : ""
                    }`}
                    aria-current={i === currentPage ? "page" : undefined}
                    onClick={() => setPage(i)}
                  >
                    {i + 1}
                  </button>
                ))}
                <button
                  type="button"
                  className="table-pagination__button"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage >= pageCount - 1}
                  aria-label="Next page"
                >
                  ›
                </button>
              </div>
            </nav>
          )}
        </>
      )}
      {tokenCheckOpen && (
        <TokenCheckDrawer
          symbol={positionDisplaySymbol(tokenCheckOpen)}
          name={positionDisplayName(tokenCheckOpen)}
          iconUrl={tokenCheckOpen.icon ? resolveTokenIcon(tokenCheckOpen.icon).url : tokenCheckOpen.listing?.iconUrl ?? fallbackTokenUrl}
          iconFallbackUrl={fallbackTokenUrl}
          facts={(() => {
            const s = tokenCheckSubject(tokenCheckOpen);
            return s ? tokenChecks.get(s.mint) : undefined;
          })()}
          kind={tokenCheckSubject(tokenCheckOpen)?.kind}
          recorded={tokenCheckDemo === true}
          verified={!leftOutIds.has(tokenCheckOpen.id)}
          action={(() => {
            if (!TOKEN_CLEANUP_SUGGESTIONS_ENABLED || !leftOutIds.has(tokenCheckOpen.id) || typeof tokenCheckOpen.mint !== "string") return undefined;
            const d = dispositions.get(tokenCheckOpen.mint);
            if (d == null) return undefined;
            const position = tokenCheckOpen;
            return { label: d.kind === "sell" ? SELL_ACTION_LABEL : BURN_ACTION_LABEL, onClick: () => { setTokenCheckOpen(null); setCleanupOpen({ kind: d.kind, position }); } };
          })()}
          onClose={() => {
            setTokenCheckOpen(null);
            tokenCheckTriggerRef.current?.focus();
          }}
        />
      )}
      {cleanupOpen && (() => {
        const p = cleanupOpen.position;
        const close = () => { setCleanupOpen(null); tokenCheckTriggerRef.current?.focus(); };
        const landed = (progress: string) => { if (progress === "landed") requestWalletPortfolioRefresh(); };
        const demo = tokenCheckDemo === true && cleanupOnSeam !== true;
        const solPriceUsd = solPriceFromPositions(positions);
        const iconUrl = p.listing?.iconUrl ?? null;
        if (cleanupOpen.kind === "burn") {
          const review = burnReviewForToken(p, dispositions.get(p.mint as string), solPriceUsd, iconUrl);
          return review ? <BurnReviewModal review={{ ...review, ...(demo ? { demo: true } : {}) }} onClose={close} onProgress={landed} /> : null;
        }
        const rail = buildLeftOutCleanupRail({ leftOut: [p], dispositions, solPriceUsd, generatedAt: new Date().toISOString(), iconUrlFor: () => iconUrl, demo });
        const details = rail.reviewDetailsById[SELL_LEFT_OUT_SUGGESTION_ID];
        const swapAction = rail.swapActionById[SELL_LEFT_OUT_SUGGESTION_ID];
        return details && swapAction
          ? <SuggestionReviewModal details={details} swapAction={swapAction} swapQuoteFetcher={tokenCheckDemo === true ? demoSwapQuoteFetcher : undefined} onClose={close} onSwapProgress={landed} />
          : null;
      })()}
    </section>
  );
}
