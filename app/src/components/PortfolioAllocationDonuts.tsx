/**
 * PortfolioAllocationDonuts — the two Portfolio composition donuts (Balance
 * Overview: Crypto vs Stables, and Asset Allocation: per-asset), built
 * from a set of positions. Shared by the real-wallet Portfolio (live positions)
 * and Demo Mode (sample positions) so both stay in sync.
 *
 * Priced value only; nothing invented. See components/donut-allocation-chart.md
 * and rules/financial-logic-boundaries.md (Composition (Donut) Allocation Boundary).
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { deriveValueBreakdown, deriveStableValue } from "../wallet/walletSummary";
import { deriveAssetAllocation, GOLD_COLOR } from "../wallet/assetAllocation";
import { deriveRwaValue, userSwitchedGoldOn } from "../wallet/goldClass";
import { savedRwaOptIn } from "../state/goalState";
import type { SavedGoal } from "../types/goal";
import DonutAllocationChart, { calloutPct, type DonutSegment } from "./DonutAllocationChart";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";
import { portfolioTotalDisplay, portfolioTotalReason, COMPLETENESS_COPY } from "./portfolioCompletenessUi";
import {
  ALLOCATION_LABEL_CRYPTO,
  ALLOCATION_LABEL_STABLES,
  ALLOCATION_LABEL_GOLD,
  VALUE_EXCLUDES_UNPRICED,
  PORT_BALANCE_TITLE,
  PORT_ALLOCATION_TITLE,
  PORT_BALANCE_EMPTY,
  PORT_BALANCE_EMPTY_RWA,
  PORT_ALLOCATION_EMPTY,
} from "../state/approvedCopy";

/** Whole-dollar USD (no cents) for the donut center values. */
const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

interface Props {
  positions: WalletPosition[];
  /** True while the underlying data is still loading (shows donut skeletons). */
  loading?: boolean;
  /** Step 17H.3 — mounted completeness result; gates the AUTHORITATIVE total ("—" when net worth unresolved). */
  completeness?: PortfolioCompletenessResult | null;
  /** Saved plan. Read only for his Method: with RWA on (and the gold class on) the empty Balance Overview names RWA too (Ashot, 2026-12-29). */
  goal?: SavedGoal;
}

export default function PortfolioAllocationDonuts({ positions, loading, completeness, goal }: Props) {
  const value = deriveValueBreakdown(positions);
  const total = value.totalUsd;
  // Step 17H.3 — the Balance Overview center value is the AUTHORITATIVE total: "—" (never a partial
  // subtotal or $0) unless the mounted completeness says net worth is complete. Absent completeness
  // (e.g. before the rail computes it) falls back to the existing formatted value.
  const formattedTotal = total != null ? usd0(total) : "";
  const totalDisplay = completeness ? portfolioTotalDisplay(completeness, formattedTotal) : { text: formattedTotal, authoritative: true as boolean, ariaLabel: undefined as string | undefined };

  // Balance Overview — Crypto vs Stables from sourced value only.
  const stableUsd = deriveStableValue(positions);
  // RWA is its own class (wallet/goldClass.ts: PAXG, GLDx, XAUt0): a third slice, never inside Crypto. 0 unless the gold class is on.
  const goldUsd = deriveRwaValue(positions);
  const cryptoUsd = total != null ? Math.max(0, total - stableUsd - goldUsd) : 0;
  const goldPct = total && total > 0 ? (goldUsd / total) * 100 : 0;
  const cryptoPct = total && total > 0 ? (cryptoUsd / total) * 100 : 0;
  const stablePct = total && total > 0 ? (stableUsd / total) * 100 : 0;
  const balanceSegments: DonutSegment[] =
    total != null && total > 0
      ? [
          {
            id: "crypto",
            label: ALLOCATION_LABEL_CRYPTO,
            valueUsd: cryptoUsd,
            percent: cryptoPct,
            colorToken: "--color-chart-series-1",
            callout: true,
          },
          {
            id: "stables",
            label: ALLOCATION_LABEL_STABLES,
            valueUsd: stableUsd,
            percent: stablePct,
            colorToken: "--color-chart-series-4",
            callout: true,
          },
          ...(goldUsd > 0
            ? [{ id: "gold", label: ALLOCATION_LABEL_GOLD, valueUsd: goldUsd, percent: goldPct, colorToken: GOLD_COLOR, callout: true }]
            : []),
        ]
      : [];
  const balanceSummary =
    `${PORT_BALANCE_TITLE}. ${ALLOCATION_LABEL_CRYPTO} ${cryptoPct.toFixed(0)}%, ` +
    `${ALLOCATION_LABEL_STABLES} ${stablePct.toFixed(0)}%` +
    (goldUsd > 0 ? `, ${ALLOCATION_LABEL_GOLD} ${goldPct.toFixed(0)}%.` : ".");

  // Asset Allocation — per-asset slices (top 5 + any >= 5%, rest Other).
  const assetAlloc = deriveAssetAllocation(positions);
  const assetSummary =
    `${PORT_ALLOCATION_TITLE}. ` +
    assetAlloc.segments.map((sg) => `${sg.label} ${calloutPct(sg.percent)}${sg.members ? ` (${sg.members.join(", ")})` : ""}`).join(", ") +
    ".";

  // No total: "—" in both charts, with why on hover, in place of the line under them (Ashot, 2026-12-28, D9).
  const noTotalReason = (completeness && portfolioTotalReason(completeness, positions)) || undefined;

  // Nothing priced means no shares to read out either ("Crypto 0%" would be untrue).
  const spoken = (title: string, summary: string, priced: boolean) =>
    totalDisplay.authoritative ? summary : `${COMPLETENESS_COPY.unresolvedTotalAria}. ${priced ? summary : `${title}.`}`;

  return (
    <>
      <section className="dash-section" aria-label={PORT_BALANCE_TITLE}>
        <h2 className="dash-section__title">{PORT_BALANCE_TITLE}</h2>
        <DonutAllocationChart
          totalValueUsd={total}
          centerLabel={totalDisplay.text}
          centerReason={noTotalReason}
          segments={balanceSegments}
          emptyState={userSwitchedGoldOn(savedRwaOptIn(goal)) ? PORT_BALANCE_EMPTY_RWA : PORT_BALANCE_EMPTY}
          warning={value.anyUnpriced && totalDisplay.authoritative ? VALUE_EXCLUDES_UNPRICED : undefined}
          ariaSummary={spoken(PORT_BALANCE_TITLE, balanceSummary, balanceSegments.length > 0)}
          loading={loading && total == null}
        />
      </section>

      <section className="dash-section" aria-label={PORT_ALLOCATION_TITLE}>
        <h2 className="dash-section__title">{PORT_ALLOCATION_TITLE}</h2>
        <DonutAllocationChart
          totalValueUsd={assetAlloc.totalUsd}
          centerLabel={!totalDisplay.authoritative ? totalDisplay.text : assetAlloc.totalUsd != null ? usd0(assetAlloc.totalUsd) : ""}
          centerReason={noTotalReason}
          segments={assetAlloc.segments}
          emptyState={PORT_ALLOCATION_EMPTY}
          warning={assetAlloc.anyUnpriced && totalDisplay.authoritative ? VALUE_EXCLUDES_UNPRICED : undefined}
          ariaSummary={spoken(PORT_ALLOCATION_TITLE, assetSummary, assetAlloc.segments.length > 0)}
          loading={loading && assetAlloc.totalUsd == null}
        />
      </section>
    </>
  );
}
