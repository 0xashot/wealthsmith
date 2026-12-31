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
 *
 * A row with more behind it than its one line (native stake: several stakes, each
 * with its own status) OPENS A DETAIL when clicked — the host says which rows, and
 * what opens (`rowDetail`). Clicks on the row's own links and buttons keep theirs.
 */
import { useId } from "react";
import { lookupMint, type WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";
import { positionCompletenessNote } from "./portfolioCompletenessUi";
import { usd0, usdValue, formatAmount, formatAmountWhole, explorerUrl, manageUrlFor } from "./deployTable";
import RowActionsMenu, { type RowMenuItem } from "./RowActionsMenu";
import { useIsMobileViewport } from "./useIsMobileViewport";
import { resolveTokenIcon } from "../state/iconRegistry";
import fallbackTokenUrl from "../../../assets/icons/fallback/fallback-token.svg";
import SkeletonDeployCard from "./SkeletonDeployCard";
import AssetIdentity from "./AssetIdentity";
import { LP_UNCLAIMED_FEES_ARIA, LP_UNCLAIMED_FEES_INFO, borrowCostText, TOTAL_NOT_VERIFIED_REASON, VALUE_EXCLUDES_UNPRICED } from "../state/approvedCopy";
import NoTotal from "./NoTotal";
import { earningAssetsRows } from "./earningAssetsRows";
import InfoPopover from "./InfoPopover";

/**
 * A two-token pool position (an LP pair — Meteora, Orca, Raydium): both tokens' approved icons, or null. Not a
 * lending position with a debt leg, and not a token we have no icon for (that one keeps the single icon).
 */
function lpPairIconUrls(p: WalletPosition): readonly [string, string] | null {
  const legs = p.legs ?? [];
  if (legs.length !== 2 || legs.some((l) => l.side !== "long") || !p.symbol.includes("/")) return null;
  const urls = legs.map((l) => {
    const icon = lookupMint(l.mint)?.icon;
    return icon ? resolveTokenIcon(icon).url : fallbackTokenUrl;
  });
  return [urls[0], urls[1]];
}

const usd2 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

/** The chip beside a row's More button. */
export interface RowStatus {
  label: string;
  detail?: string | null;
  accessibleName?: string;
  /** Makes the chip a button; receives it, so focus can return there. */
  onClick?: (trigger: HTMLElement) => void;
  /** The row is only waiting (unstaking) — with no in-app action its More menu is shown disabled. */
  blocksMenu?: boolean;
  /** "info" — the Top Pick chip's blue (default); "grey" — waiting on the network (unstaking, activating). */
  tone?: "info" | "grey";
  /** What the chip means, shown on hover and keyboard focus (2026-12-15: Orca's "Out of range"). Plain chips only. */
  tooltip?: string;
}

interface Props {
  title: string;
  caption: string;
  /** Value column header ("Value" for both Staked and Yield). */
  valueHeader: string;
  positions: WalletPosition[];
  /**
   * Rows listed LAST, with no value, that are NOT in the total: staked-SOL tokens without a sourced price (owner,
   * 2026-12-30). The caption then says how many (unpricedTokensNote). They keep their row actions.
   */
  leftOut?: WalletPosition[];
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
  rowActions?: (p: WalletPosition) => Array<{ label: string; accessibleName: string; onClick: () => void; disabled?: boolean; /** With `disabled`: why, shown on hover and focus. */ disabledReason?: string }>;
  /**
   * The row's ONE chip, to the left of its More button, styled exactly like the Top Pick chip (Ashot,
   * 2026-12-02): what has changed for the row — "Activating ~14 hours", or "3 updates". With `onClick` it is a
   * button (it opens the row's detail). `detail` follows the label. A row whose chip `blocksMenu` and that has
   * no in-app action offers nothing: its More button is shown disabled.
   */
  rowStatus?: (p: WalletPosition) => RowStatus | null;
  /**
   * What clicking the row opens (Ashot, 2026-12-01: a staked row opens the list of its stakes), or null
   * for a row with nothing more to show. `onOpen` receives the row element, so focus can return to it.
   * On every screen size; on a phone it takes the place of the row's tap-to-manage.
   */
  rowDetail?: (p: WalletPosition) => { accessibleName: string; onOpen: (trigger: HTMLElement) => void } | null;
  /**
   * Groups the rows before the value order: a lower number comes first, and within a group the largest value is
   * on top. Without it, the rows are in value order only.
   */
  rowGroup?: (p: WalletPosition) => number;
  /**
   * Rows whose "Manage" link stays in the More menu AFTER their in-app actions (2026-12-15: a Hubble loan — Repay and
   * Withdraw in the app, and Manage for anything else on Hubble's own site). Without it, in-app actions replace Manage.
   */
  keepExternalLink?: (p: WalletPosition) => boolean;
  /**
   * An ESTIMATED rate for a row whose position carries no dependable APY (2026-12-17: staked JUP) — its text ("17%"),
   * always with an info icon that says how it was worked out. AMENDED 2026-12-18 (the owner: Est. earnings like SOL's):
   * `earningsEstimate` gives that row's Est. Earnings in dollars a year, shown with the same icon.
   */
  apyEstimate?: (p: WalletPosition) => { text: string; infoLabel: string; info: string } | null;
  earningsEstimate?: (p: WalletPosition) => number | null;
}

export default function EarningAssetsCard({
  title,
  caption,
  valueHeader,
  positions,
  leftOut = [],
  loading,
  primaryLabel = (p) => p.symbol,
  subLabel = (p) => p.protocol,
  onManageOpen,
  completeness,
  rowActions,
  rowStatus,
  rowDetail,
  rowGroup,
  keepExternalLink,
  apyEstimate,
  earningsEstimate,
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

  // What is listed and totalled (earningAssetsRows.ts): the counted rows, then those left out of the totals.
  const { rows, countedCount, totalUsd, anyUnpriced, leftOutNote } = earningAssetsRows(positions, leftOut, (p) => rowGroup?.(p) ?? 0);

  return (
    <section className="card" aria-labelledby={headingId}>
      <h3 id={headingId} className="card__title deploy-card__title">
        {title}
      </h3>
      <p className="deploy-card__total">
        {countedCount === 0 ? "$0" : totalUsd != null ? usdValue(totalUsd) : <NoTotal reason={TOTAL_NOT_VERIFIED_REASON} />}
      </p>
      <p className="card__caption">
        {caption}
        {anyUnpriced && totalUsd != null ? ` ${VALUE_EXCLUDES_UNPRICED}` : ""}
        {leftOutNote ? ` ${leftOutNote}` : ""}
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
                // A Sanctum-list token: the logo its list gives (falls back to the generic icon if it does not load).
                const iconUrl = p.icon ? resolveTokenIcon(p.icon).url : p.logoUrl ?? fallbackTokenUrl;
                const pairIconUrls = lpPairIconUrls(p);
                const url = explorerUrl(p);
                const manageUrl = manageUrlFor(p);
                const estYr = estimateYearlyUsd(p);
                const primary = primaryLabel(p);
                const sub = subLabel(p);
                // Mobile: the row itself opens the protocol page (the Manage
                // column is hidden). Taps on an inner link/button (e.g. the
                // asset's explorer link) keep their own behavior.
                // A row that opens a detail (its stake list) does that on every screen size — on a phone it
                // replaces the tap-to-manage, since the detail is what the row cannot show there.
                const detail = rowDetail?.(p) ?? null;
                const tappable = detail == null && isMobile && !!manageUrl;
                // THE ROW'S MORE MENU (Ashot, 2026-12-01). A Portfolio table shows what is held; acting on a
                // row is not its main purpose, so a row has no buttons — one More button opens what is
                // available: the in-app actions, or "Manage" when there is nothing else.
                const inAppActions = rowActions?.(p) ?? [];
                const status = rowStatus?.(p) ?? null;
                const estimate = p.apy == null ? apyEstimate?.(p) ?? null : null;
                const estimatedYr = estimate ? earningsEstimate?.(p) ?? null : null;
                // A row that is only waiting (unstaking) and has nothing to do in the app offers nothing —
                // not even Manage: its More button is shown, DISABLED, so the row keeps its shape.
                const nothingWhileInState = status?.blocksMenu === true && inAppActions.length === 0;
                const menuItems: RowMenuItem[] = inAppActions.length > 0
                  ? inAppActions.map((a) => ({ kind: "button", label: a.label, accessibleName: a.accessibleName, onClick: a.onClick, ...(a.disabled ? { disabled: true, ...(a.disabledReason ? { disabledReason: a.disabledReason } : {}) } : {}) }))
                  : manageUrl && !nothingWhileInState
                    ? [{ kind: "external-link", label: "Manage", href: manageUrl, accessibleName: `Manage ${primary}${sub ? ` (${sub})` : ""} in a new tab`, onOpen: () => onManageOpen?.() }]
                    : [];
                // A row that keeps its Manage link beside its in-app actions (keepExternalLink): Manage comes last.
                if (inAppActions.length > 0 && manageUrl && keepExternalLink?.(p)) {
                  menuItems.push({ kind: "external-link", label: "Manage", href: manageUrl, accessibleName: `Manage ${primary}${sub ? ` (${sub})` : ""} in a new tab`, onOpen: () => onManageOpen?.() });
                }
                return (
                  <tr
                    key={p.id}
                    className={detail ? "portfolio-table__row--opens" : tappable ? "deploy-row--tappable" : undefined}
                    // Keyboard access: the Manage column is hidden on mobile, so the row itself
                    // must be reachable and activatable (Enter/Space) — not pointer-only.
                    tabIndex={detail || tappable ? 0 : undefined}
                    role={tappable ? "link" : undefined}
                    aria-label={detail ? detail.accessibleName : tappable ? `Manage ${primary}${sub ? ` (${sub})` : ""} in a new tab` : undefined}
                    onKeyDown={
                      detail
                        ? (e) => {
                            // Only the row itself: Enter on its asset link or its More button is theirs.
                            if (e.target !== e.currentTarget) return;
                            if (e.key !== "Enter" && e.key !== " ") return;
                            e.preventDefault();
                            detail.onOpen(e.currentTarget);
                          }
                        : tappable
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
                      detail
                        ? (e) => {
                            // The asset's explorer link, the More button and its menu keep their own clicks.
                            if ((e.target as HTMLElement).closest("a,button,[role='menu']")) return;
                            detail.onOpen(e.currentTarget);
                          }
                        : tappable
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
                        {...(!p.icon && p.logoUrl ? { iconFallbackUrl: fallbackTokenUrl } : {})}
                        {...(pairIconUrls ? { pairIconUrls } : {})}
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
                      {/* A second, quieter line — a Hubble loan's debt and what it costs a year, or "No debt" (2026-12-14). */}
                      {p.amountNote && (
                        <span className="portfolio-table__amount-note">
                          {typeof p.borrowRatePct === "number" ? `${p.amountNote} · ${borrowCostText(p.borrowRatePct)}` : p.amountNote}
                        </span>
                      )}
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      <span className="portfolio-table__value">
                        {typeof p.valueUsd === "number" ? usdValue(p.valueUsd) : "—"}
                      </span>
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      {p.feesEarned ? (
                        // A Meteora LP row (and, since 2026-12-15, an Orca Whirlpool row): its unclaimed fees, in place of an APY — the amount, and an info icon that says
                        // what it is (Ashot, 2026-12-11: no label under it; the icon's hover says "Unclaimed fees").
                        // The icon only beside an amount (Ashot, 2026-12-11: "show info only if there is a value"); its
                        // popover as in the suggestion reviews — the text as the popover's own content.
                        p.feesEarned.valueUsd != null ? (
                          <span className="portfolio-table__value portfolio-table__fees">
                            {usd2(p.feesEarned.valueUsd)}
                            <InfoPopover label={LP_UNCLAIMED_FEES_ARIA} strategy="fixed" size="sm">{LP_UNCLAIMED_FEES_INFO}</InfoPopover>
                          </span>
                        ) : (
                          <span className="portfolio-table__value">—</span>
                        )
                      ) : estimate ? (
                        // An estimate, never a sourced APY: the figure and, always, the icon that says why (2026-12-17).
                        <span className="portfolio-table__value portfolio-table__fees">
                          {estimate.text}
                          <InfoPopover label={estimate.infoLabel} strategy="fixed">{estimate.info}</InfoPopover>
                        </span>
                      ) : (
                        <span className="portfolio-table__value">{formatApy(p.apy)}</span>
                      )}
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      {estYr != null ? (
                        <span className="deploy-table__earnings">+{usd0(estYr)}/yr</span>
                      ) : estimate && estimatedYr != null ? (
                        // The estimate in dollars, with the same icon as its rate (2026-12-18).
                        <span className="portfolio-table__value portfolio-table__fees">
                          <span className="deploy-table__earnings">+{usd0(estimatedYr)}/yr</span>
                          <InfoPopover label={estimate.infoLabel} strategy="fixed">{estimate.info}</InfoPopover>
                        </span>
                      ) : (
                        <span className="portfolio-table__value">—</span>
                      )}
                    </td>
                    <td className="portfolio-table__cell portfolio-table__cell--right">
                      <span className="portfolio-table__row-actions">
                        {/* The row's one chip, to the LEFT of the More button — the Top Pick chip's look.
                            A button when it opens something (the stake list). */}
                        {status && (status.onClick ? (
                          <button
                            type="button"
                            className={`badge badge--${status.tone ?? "info"} portfolio-table__updates portfolio-table__updates--button`}
                            {...(status.accessibleName ? { "aria-label": status.accessibleName } : {})}
                            onClick={(e) => status.onClick?.(e.currentTarget)}
                          >
                            {status.detail ? `${status.label} ${status.detail}` : status.label}
                          </button>
                        ) : status.tooltip ? (
                          // A chip that says what it means on hover and on keyboard focus (the tooltip pattern of a disabled Approve).
                          <span className="swap-confirm__approve-wrap portfolio-table__status-tip" tabIndex={0} aria-describedby={`${p.id}-status-tip`}>
                            <span className={`badge badge--${status.tone ?? "info"} portfolio-table__updates`} {...(status.accessibleName ? { "aria-label": status.accessibleName } : {})}>
                              {status.detail ? `${status.label} ${status.detail}` : status.label}
                            </span>
                            <span className="swap-confirm__approve-tip" role="tooltip" id={`${p.id}-status-tip`}>{status.tooltip}</span>
                          </span>
                        ) : (
                          <span className={`badge badge--${status.tone ?? "info"} portfolio-table__updates`} {...(status.accessibleName ? { "aria-label": status.accessibleName } : {})}>
                            {status.detail ? `${status.label} ${status.detail}` : status.label}
                          </span>
                        ))}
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
