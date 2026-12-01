/**
 * EarningAssetsCard — shared card for the earning categories of the Asset
 * Deployment Overview (Staked Assets / Yield Strategies): heading, the summed
 * sourced USD total of the category, a caption, and a 6-column table
 * (Asset / Amount / Value / APY / Est. Earnings / Actions).
 *
 * Honest values only: the total sums SOURCED position values; APY renders only
 * when sourced (LST stake-pool math, on-chain epoch rewards, protocol SDK); Est.
 * Earnings is pure arithmetic on those two sourced inputs (valueUsd × APY, per
 * year) and shows "—" when either is missing — never an invented figure. Asset
 * names link to the token's Solscan page when a mint is known.
 *
 * A row has NO buttons of its own (Ashot, 2026-12-01): the table shows what is
 * held, and acting on a row is not its main purpose. One More button opens the
 * row's menu — its in-app actions (Unstake / Withdraw), or "Manage" when there
 * is nothing else: a plain new-tab link to the position's sourced destination
 * or the approved protocol app page (never invented; no URL and no action, no
 * More button). A row's state ("Unstaking ~14 hours") is a chip beside it, and
 * a row that is only in a state has its More button disabled.
 */
import { useId } from "react";
import type { WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";
import { positionCompletenessNote } from "./portfolioCompletenessUi";
import { usd0, formatAmount, formatAmountWhole, explorerUrl, manageUrlFor } from "./deployTable";
import RowActionsMenu, { type RowMenuItem } from "./RowActionsMenu";
import { useIsMobileViewport } from "./useIsMobileViewport";
import { resolveTokenIcon } from "../state/iconRegistry";
import fallbackTokenUrl from "../../../assets/icons/fallback/fallback-token.svg";
import SkeletonDeployCard from "./SkeletonDeployCard";
import AssetIdentity from "./AssetIdentity";
import { VALUE_EXCLUDES_UNPRICED } from "../state/approvedCopy";

/** Sourced APY (percent) → "5.24%", or "—". */
const formatApy = (apy: number | null | undefined) =>
  apy == null ? "—" : `${apy.toFixed(2)}%`;

/**
 * Yearly earnings estimate from SOURCED value × SOURCED APY only ("+$219/yr").
 * Either input missing → null (rendered "—").
 */
function estimateYearlyUsd(p: WalletPosition): number | null {
  if (typeof p.valueUsd !== "number" || typeof p.apy !== "number") return null;
  return (p.valueUsd * p.apy) / 100;
}

interface Props {
  title: string;
  caption: string;
  /** Value column header ("Value" for both Staked and Yield). */
  valueHeader: string;
  positions: WalletPosition[];
  /** True while prices are still loading — shows a content-shaped skeleton instead of premature "—". */
  loading?: boolean;
  /** Primary asset-cell label; defaults to the symbol. */
  primaryLabel?: (p: WalletPosition) => string;
  /** Secondary line under the asset label (e.g. the protocol name). */
  subLabel?: (p: WalletPosition) => string | undefined;
  /** Approved toast on the Manage handoff click (navigation only, no state change). */
  onManageOpen?: () => void;
  /** Step 17H.3 — the already-mounted completeness result (never recomputed here); drives per-row notes. */
  completeness?: PortfolioCompletenessResult | null;
  /**
   * In-app actions for a row (today: Unstake / Withdraw on native stake with the approved validator).
   * Each opens a review; none acts by itself. They are the items of the row's More menu; a row with none
   * gets "Manage" there instead, when it has a page to manage it on.
   */
  rowActions?: (p: WalletPosition) => Array<{ label: string; accessibleName: string; onClick: () => void }>;
  /**
   * A state the row is in, shown as a chip to the left of its More button — "Unstaking • ~14 hours" for
   * stake that is cooling down. `detail` follows the label; without one the chip is the label alone.
   * A row in a state with no in-app action offers nothing: its More button is shown disabled.
   */
  rowStatus?: (p: WalletPosition) => { label: string; detail?: string | null; accessibleName?: string } | null;
}

export default function EarningAssetsCard({
  title,
  caption,
  valueHeader,
  positions,
  loading,
  primaryLabel = (p) => p.symbol,
  subLabel = (p) => p.protocol,
  onManageOpen,
  completeness,
  rowActions,
  rowStatus,
}: Props) {
  const headingId = useId();
  // On mobile (<1280px) this table is simplified: Value/APY/Manage columns are
  // hidden (mobile.css), amounts are shown whole, and the whole row is the tap
  // target that opens the protocol page. Desktop is unchanged.
  const isMobile = useIsMobileViewport();

  // While the portfolio is still loading, skeleton the whole card rather than
  // flashing "—" values or a premature "none detected" empty state.
  if (loading) {
    return (
      <SkeletonDeployCard
        title={title}
        caption={caption}
        headers={["Asset", "Amount", valueHeader, "APY", "Est. Earnings", ""]}
        rows={Math.max(positions.length, 1)}
      />
    );
  }

  // Priced rows first (largest value on top), unpriced after in detected order.
  const rows = [...positions].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const priced = rows.filter((p) => typeof p.valueUsd === "number");
  const totalUsd =
    priced.length > 0 ? priced.reduce((s, p) => s + (p.valueUsd as number), 0) : null;
  const anyUnpriced = priced.length < rows.length;

  return (
    <section className="card" aria-labelledby={headingId}>
      <h3 id={headingId} className="card__title deploy-card__title">
        {title}
      </h3>
      <p className="deploy-card__total">
        {rows.length === 0 ? "$0" : totalUsd != null ? usd0(totalUsd) : "—"}
      </p>
      <p className="card__caption">
        {caption}
        {anyUnpriced ? ` ${VALUE_EXCLUDES_UNPRICED}` : ""}
      </p>

      {/* Empty category: just the $0 total + caption above — no table, no "none detected". */}
      {rows.length === 0 ? null : (
        <div className="portfolio-table__scroll">
          <table
            className="portfolio-table portfolio-table--earning"
            aria-labelledby={headingId}
          >
            <thead>
              <tr>
                <th scope="col" className="portfolio-table__cell portfolio-table__header">
                  Asset
                </th>
                <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                  Amount
                </th>
                <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                  {valueHeader}
                </th>
                <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                  APY
                </th>
                <th scope="col" className="portfolio-table__cell portfolio-table__header portfolio-table__cell--right">
                  Est. Earnings
                </th>
                <th scope="col" className="portfolio-table__cell portfolio-table__header">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                // Approved icon when the token has one; safe fallback otherwise
                // (the visible label still identifies the asset).
                const iconUrl = p.icon ? resolveTokenIcon(p.icon).url : fallbackTokenUrl;
                const url = explorerUrl(p);
                const manageUrl = manageUrlFor(p);
                const estYr = estimateYearlyUsd(p);
                const primary = primaryLabel(p);
                const sub = subLabel(p);
                // Mobile: the row itself opens the protocol page (the Manage
                // column is hidden). Taps on an inner link/button (e.g. the
                // asset's explorer link) keep their own behavior.
                const tappable = isMobile && !!manageUrl;
                // THE ROW'S MORE MENU (Ashot, 2026-12-01). A Portfolio table shows what is held; acting on a
                // row is not its main purpose, so a row has no buttons — one More button opens what is
                // available: the in-app actions, or "Manage" when there is nothing else.
                const inAppActions = rowActions?.(p) ?? [];
                const status = rowStatus?.(p) ?? null;
                // A row that is only in a state (unstaking) and has nothing to do in the app offers nothing —
                // not even Manage: its More button is shown, DISABLED, so the row keeps its shape.
                const nothingWhileInState = status != null && inAppActions.length === 0;
                const menuItems: RowMenuItem[] = inAppActions.length > 0
                  ? inAppActions.map((a) => ({ kind: "button", label: a.label, accessibleName: a.accessibleName, onClick: a.onClick }))
                  : manageUrl && !nothingWhileInState
                    ? [{ kind: "external-link", label: "Manage", href: manageUrl, accessibleName: `Manage ${primary}${sub ? ` (${sub})` : ""} in a new tab`, onOpen: () => onManageOpen?.() }]
                    : [];
                return (
                  <tr
                    key={p.id}
                    className={tappable ? "deploy-row--tappable" : undefined}
                    // Keyboard access: the Manage column is hidden on mobile, so the row itself
                    // must be reachable and activatable (Enter/Space) — not pointer-only.
                    tabIndex={tappable ? 0 : undefined}
                    role={tappable ? "link" : undefined}
                    aria-label={tappable ? `Manage ${primary}${sub ? ` (${sub})` : ""} in a new tab` : undefined}
                    onKeyDown={
                      tappable
                        ? (e) => {
                            if (e.key !== "Enter" && e.key !== " ") return;
                            if ((e.target as HTMLElement).closest("a,button")) return;
                            e.preventDefault();
                            window.open(manageUrl, "_blank", "noopener,noreferrer");
                            onManageOpen?.();
                          }
                        : undefined
                    }
                    onClick={
                      tappable
                        ? (e) => {
                            if ((e.target as HTMLElement).closest("a,button")) return;
                            window.open(manageUrl, "_blank", "noopener,noreferrer");
                            onManageOpen?.();
                          }
                        : undefined
                    }
                  >
                    <td className="portfolio-table__cell">
                      <AssetIdentity
                        iconUrl={iconUrl}
                        label={primary}
                        {...(url ? { href: url } : {})}
                        {...(sub ? { sub } : {})}
                        {...(() => {
                          const note = positionCompletenessNote(completeness, p.id);
                          return note ? { note } : {};
                        })()}
                      />
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      <span className="portfolio-table__value">
                        {isMobile ? formatAmountWhole(p) : formatAmount(p)}
                      </span>
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      <span className="portfolio-table__value">
                        {typeof p.valueUsd === "number" ? usd0(p.valueUsd) : "—"}
                      </span>
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      <span className="portfolio-table__value">{formatApy(p.apy)}</span>
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      {estYr != null ? (
                        <span className="deploy-table__earnings">+{usd0(estYr)}/yr</span>
                      ) : (
                        <span className="portfolio-table__value">—</span>
                      )}
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      <span className="portfolio-table__row-actions">
                        {/* The row's state, in amber, to the LEFT of the More button: "Unstaking ~14 hours". */}
                        {status && (
                          <span className="badge badge--warning portfolio-table__status" {...(status.accessibleName ? { "aria-label": status.accessibleName } : {})}>
                            {status.detail ? `${status.label} ${status.detail}` : status.label}
                          </span>
                        )}
                        {(menuItems.length > 0 || nothingWhileInState) && (
                          <RowActionsMenu label={`More actions for ${primary}${sub ? ` (${sub})` : ""}`} items={menuItems} disabled={nothingWhileInState} />
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
