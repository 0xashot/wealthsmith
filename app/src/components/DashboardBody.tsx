/**
 * DashboardBody — the ONE Dashboard main-column layout, shared across all modes
 * (wallet connected, wallet not connected, and the onboarding preview) so the
 * cards are identical everywhere. Only the DATA differs by availability.
 *
 * Four sections, always in this order (heading above the card, like the product
 * reference): Financial Snapshot (Total Portfolio Value + Net Contributions),
 * Safety Buffer, Projected Growth, Current vs Recommended Allocation.
 *
 * Live read-only wallet data + sourced prices populate what they can; anything
 * without a sourced input (no wallet, no pricing, no expenses, no target mix)
 * shows a polished unavailable state IN THE SAME CARD. No fixture values, no
 * invented USD/APY/allocation. READ-ONLY: nothing is signed, sent, or moved.
 */
import { useId, type ReactNode } from "react";
import { useWalletPortfolio } from "../wallet/useWalletPortfolio";
import WalletReadErrorBanner from "./WalletReadErrorBanner";
import { useNetContributions } from "../wallet/useNetContributions";
import {
  deriveValueBreakdown,
  deriveStableValue,
  deriveSafetyBuffer,
  derivePortfolioDayChangePct,
  formatUsd,
} from "../wallet/walletSummary";
import { dashboardCurrentBars, deriveGoldValue, deriveRwaValue, isUnpricedGold } from "../wallet/goldClass";
import { deriveProjection } from "../wallet/projectedGrowth";
import { getSafetyBufferTargetMonths } from "../wallet/safetyBufferTarget";
import { recommendedAllocation } from "../suggestions/recommendedAllocationDisplay";
import { GOLD_COLOR } from "../wallet/assetAllocation";
import { isGoldSaleSuggestionEnabled } from "../suggestions/swapQuote/goldSaleSwapRule";
import { deriveRwaAllocationCard, pointDifference, rwaAllocationSummary } from "../suggestions/rwaAllocationCard";
import { useRailSuggestions, type RailSuggestions, type RailTargetSummary } from "../suggestions/useRailSuggestions";
import { useKlendDirectUsdcMarketSnapshot, freshSnapshotOrNull } from "../suggestions/useKlendDirectUsdcMarketSnapshot";
import { dashboardState as s } from "../state/dashboardState";
import { RISK_OPTIONS, labelFor } from "../state/goalState";
import type { SavedGoal } from "../types/goal";
import type { WalletPosition } from "../wallet/walletPosition";
import type { ProjectedGrowthState } from "../types/dashboard";
import LegendMarker from "./LegendMarker";
import ProjectedGrowthChart from "./ProjectedGrowthChart";
import ProjectedGrowthEmptyChart from "./ProjectedGrowthEmptyChart";
import ProjectedGrowthInfo from "./ProjectedGrowthInfo";
import InfoPopover from "./InfoPopover";
import { useManualAssets } from "../wallet/manualAssetPositions";
import TrendBadge from "./TrendBadge";
import {
  REAL_WALLET_VALUE_DESC,
  FS_TOTAL_VALUE_LABEL,
  FS_TOTAL_VALUE_CAPTION,
  FS_TOTAL_VALUE_CAPTION_WITH_RWA,
  FS_CHANGE_PERIOD,
  FS_NET_CONTRIB_LABEL,
  FS_NET_CONTRIB_INFO_ARIA,
  FS_NET_CONTRIB_MANUAL_NOTE,
  FS_NET_CONTRIB_ESTIMATE,
  SAFETY_BUFFER_CAPTION,
  PG_CAPTION,
  SAFETY_BUFFER_COVERED_LEGEND,
  SAFETY_BUFFER_NEEDS,
  WALLET_READ_WAITING,
  PROJECTED_GROWTH_EMPTY_PROMPT,
  PROJECTED_GROWTH_EMPTY_WALLET,
  PROJECTED_GROWTH_NO_CONTRIB,
  PROJECTED_GROWTH_NO_HORIZON,
  PROJECTED_GROWTH_NO_PRICING,
  PROJECTED_GROWTH_NO_RISK,
  PG_LABEL_PROJECTED,
  PG_INFO_ARIA,
  PG_INFO_UNAVAILABLE_INTRO,
  PG_INFO_UNAVAILABLE_CONNECT,
  PG_INFO_FOOTER,
  ALLOCATION_EMPTY_PROMPT,
  ALLOCATION_INFO_ARIA,
  ALLOCATION_METHODOLOGY,
  ALLOCATION_GROUP_CURRENT,
  ALLOCATION_GROUP_RECOMMENDED,
  ALLOCATION_LABEL_CRYPTO,
  ALLOCATION_LABEL_STABLES,
  ALLOCATION_LABEL_GOLD,
  ALLOCATION_TARGET_CURRENT,
  ALLOCATION_MARKET_EXCLUDED,
  ALLOCATION_RWA_UNPRICED,
  ALLOCATION_RWA_NO_AMOUNT,
  ALLOCATION_RWA_ABOVE_TARGET_NOTE,
  ALLOCATION_RWA_PRICE_UNAVAILABLE,
} from "../state/approvedCopy";

/** Whole-dollar USD (no cents) — used for the Current vs Recommended rows. */
const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Hover-breakdown content for one allocation bar (Current-vs-Recommended). */
interface AllocPopover {
  title: string;
  primaryLabel: string;
  /** null: PAXG has no price, as below. */
  primaryUsd: number | null;
  secondaryLabel: string;
  /** null: PAXG has no price. The box says so in place of the amount, and has no Difference. */
  secondaryUsd: number | null;
  /** Signed percentage-point difference of this bar's series vs the other, e.g. "+34%". */
  diff: string | null;
  /** A sentence under the figures (RWA above its target, not yet at the sale line; or PAXG with no price). */
  note?: string;
  /** One-sentence a11y label for the focusable bar. */
  aria: string;
}

/** A dashboard section: heading (+ optional caption/title accessory) above the card. */
function DashSection({
  title,
  caption,
  action,
  children,
}: {
  title: string;
  caption?: string;
  /** Optional inline element rendered immediately to the right of the title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="dash-section" aria-label={title}>
      {action ? (
        <div className="dash-section__head">
          <h2 className="dash-section__title">{title}</h2>
          {action}
        </div>
      ) : (
        <h2 className="dash-section__title">{title}</h2>
      )}
      {caption && <p className="dash-section__caption">{caption}</p>}
      {children}
    </section>
  );
}

/** Re-exported for existing importers; defined in the shared hook module. */
export type { RailSuggestions };

interface Props {
  /** Saved plan (onboarding/Goal Settings) — Safety Buffer + Projected Growth. */
  goal?: SavedGoal;
  /** Real-wallet only: receive engine suggestions for the right rail. */
  onSuggestions?: (data: RailSuggestions) => void;
  /** Demo Mode: render the SAME body from sample data (no live wallet read). The
   *  live hooks still run (rules of hooks), but their output is overridden so Demo
   *  and connected are byte-identical layout, differing only in the data. */
  demo?: {
    positions: WalletPosition[];
    pricedAsOf: number;
    netContributionsUsd: number;
    targetSummary?: RailTargetSummary;
    /** Internal /testing gallery only: show this body as a wallet read in that state would (walletReadFailure) —
     *  a kept read's note (`warning`), or a read that failed with nothing to keep (`error`: no prices either). */
    read?: { warning?: string; error?: string };
  };
}

export default function DashboardBody({ goal, onSuggestions, demo }: Props) {
  const bufferPopoverId = useId();
  const wallet = useWalletPortfolio();
  const liveContrib = useNetContributions();
  const klendMarket = useKlendDirectUsdcMarketSnapshot();
  // The rail hook always runs on the LIVE wallet read (never Demo data) so
  // connected behavior is unchanged; in Demo the lift is disabled and the target
  // summary is taken from the injected Demo rail below.
  const manual = useManualAssets();
  const { targetSummary: liveTargetSummary } = useRailSuggestions({
    positions: wallet.positions,
    pricedAsOf: wallet.pricedAsOf,
    goal,
    loading: wallet.loading === true,
    onSuggestions: demo ? undefined : onSuggestions,
    klendMarketSnapshot: freshSnapshotOrNull(klendMarket),
    // Allocation MEASUREMENT only — so the card below and the Rebalance
    // suggestion always agree about how much crypto the user holds.
    externalMeasurementPositions: manual.positions,
    leftOutPositions: wallet.leftOutTokens,
    walletReadPartial: wallet.partialRead,
    walletUsdcMissing: wallet.usdcMissing,
    externalPricesLoading: manual.pricesLoading,
  });

  // Effective data source: Demo sample data, else the live read-only wallet read.
  const status = demo ? "ready" : wallet.status;
  const positions = demo ? demo.positions : wallet.positions;
  const warning = demo ? demo.read?.warning : wallet.warning;
  // A read that failed with nothing to fall back on (2026-12-14): said here too, as on the Portfolio — before, the
  // Dashboard stayed silent and showed an empty portfolio. (A failed REFRESH keeps the last read, as it was.)
  const readError = demo ? demo.read?.error ?? null : wallet.status === "error" ? wallet.error ?? null : null;
  const pricedAsOf = demo ? (demo.read?.error ? undefined : demo.pricedAsOf) : wallet.pricedAsOf;
  // The external BTC/ETH price feed counts toward "still loading": it resolves
  // faster than the wallet read, so without it Total Portfolio Value would
  // briefly show the manually added assets alone before the wallet arrives.
  // The external BTC/ETH feed counts as "still loading" on the LIVE path, where it
  // resolves faster than the wallet read — without it the cards would briefly show
  // a portfolio made of the manually added assets alone. Demo data is synchronous
  // and stays instant; there the feed only gates the merge below.
  const loading = demo ? false : wallet.loading || manual.pricesLoading;
  const contribLoading = demo ? false : liveContrib.loading;
  const netContributionsUsd = demo ? demo.netContributionsUsd : (liveContrib.summary?.netUsd ?? null);
  const targetSummary = demo ? demo.targetSummary : liveTargetSummary;
  // Manually added External Holdings (BTC/ETH) count toward what the user OWNS,
  // so they join Total Portfolio Value, its 24h badge, and the allocation card.
  // They deliberately do NOT join `positions` — the Safety Buffer, projections,
  // and the contribution/DCA pipeline keep reading the real wallet alone.
  // Withheld until nothing is loading, so the card never shows a total made up of
  // the manual assets alone while the wallet read is still in flight, and never
  // adds them mid-render once their price lands.
  // Nor when the wallet could not be read at all: the manual assets alone are not the portfolio.
  const totalValuePositions =
    !loading && !manual.pricesLoading && !readError && manual.positions.length > 0
      ? [...positions, ...manual.positions]
      : positions;

  const value = deriveValueBreakdown(totalValuePositions);
  const priced = value.totalUsd != null;
  // Value-weighted 24h change across priced holdings (sourced per-token; null when
  // nothing has a sourced change) — the trend badge beside Total Portfolio Value.
  const dayChangePct = derivePortfolioDayChangePct(totalValuePositions);
  const monthlyExpenses = goal?.expenses_monthly;

  // Safety Buffer only once prices are loaded, so a 0 reserve is genuinely "no
  // stablecoins" rather than "not priced yet". The target months are RISK-BASED
  // (approved mapping in safetyBufferTarget.ts) — a missing/unknown risk level
  // yields null and the card shows its unavailable state, never a silent 3.
  const bufferTargetMonths = getSafetyBufferTargetMonths(goal?.risk_tolerance);
  const buffer =
    pricedAsOf != null
      ? deriveSafetyBuffer(positions, monthlyExpenses, bufferTargetMonths)
      : null;

  // Current allocation (Crypto vs Stables) from sourced value only. Uses the SAME
  // set fed to the Rebalance measurement above (real wallet + manually added
  // external holdings), so with no gold held the card and the suggestion can never
  // contradict. WITH GOLD HELD (gold class on) they can show different crypto
  // percentages: these bars are shares of the whole portfolio, while Rebalance, for a
  // user with no RWA target, measures over crypto + stables. For a user WITH an RWA
  // target see `rwaCard` below: a third Recommended row, every bar a share of the whole;
  // Rebalance is whole-portfolio too for every user with an RWA target (2026-12-28,
  // GOLD_THREE_PART_RECORD); only whether its card shows is still decided over crypto + stables while RWA is under its target.
  const allocationValue = deriveValueBreakdown(totalValuePositions);
  // Gold is its own class (wallet/goldClass.ts; 0 unless the gold class is on): a third row beside Crypto and Stables.
  // The Recommended amounts are shares of the whole portfolio, PAXG included. AMENDED 2026-12-25 (owner: "if rwa is off,
  // let's tell user to sell his paxg"): they were shares of crypto + stables, which left the PAXG's value nowhere.
  const goldUsd = deriveRwaValue(totalValuePositions);
  const wholeTotal = allocationValue.totalUsd ?? 0;
  const stableUsd = deriveStableValue(totalValuePositions);
  // THE THREE CURRENT BARS ARE SHARES OF THE WHOLE PORTFOLIO and add up to 100% (owner, 2026-12-23: "all three as shares
  // of the whole"). No gold held (always, while the gold class is off) → exactly the two percentages as before.
  const { cryptoUsd, cryptoPct, stablePct, goldPct } = dashboardCurrentBars({ wholeTotalUsd: wholeTotal, stableUsd, goldUsd });
  const showAllocation = priced && wholeTotal > 0;

  // Recommended (target) allocation — Step 22F(slice 5): the mounted CANONICAL target, NOT a risk-only derivation.
  // Percentages appear only for a usable (full/degraded) target; every non-usable state shows a safe treatment
  // (loading/unresolved → loading; unavailable/blocked → unavailable) with NO legacy percentages and no risk-only flash.
  const targetState = targetSummary?.state ?? "unresolved";
  const canonicalCryptoPct = targetSummary?.targetCryptoPct ?? null;
  const canonicalStablePct = targetSummary?.targetStablePct ?? null;
  // Not while the wallet could not be read: there is no portfolio to split, so no recommended amounts (2026-12-14).
  const targetUsable = !readError && (targetState === "full" || targetState === "degraded_market_excluded") && canonicalCryptoPct != null && canonicalStablePct != null;
  // NEVER BELOW THE SAFETY BUFFER (Ashot, 2026-12-02): the recommended stablecoins are the larger of the canonical
  // percentage of the portfolio and the Safety Buffer's target — the same rule Rebalance already follows (it never
  // moves the buffer). Bars, amounts, percentages and the hover figures all show the floored split.
  const recommended = targetUsable && showAllocation
    ? recommendedAllocation({ totalUsd: wholeTotal, targetStablePct: canonicalStablePct as number, bufferTargetUsd: buffer?.targetUsd ?? null })
    : null;
  const targetCryptoPct = recommended ? recommended.cryptoPct : canonicalCryptoPct;
  const targetStablePct = recommended ? recommended.stablePct : canonicalStablePct;
  const targetCryptoUsd = recommended ? recommended.cryptoUsd : null;
  const targetStableUsd = recommended ? recommended.stableUsd : null;
  const targetMarketExcluded = targetState === "degraded_market_excluded";
  const targetLoadingTreatment = targetState === "loading" || targetState === "unresolved";
  // The goal is saved and only the market file is still on its way: Recommended shows the loading bars, and the
  // "Add your goal…" line is for users with no goal (owner, 2026-12-28).
  const targetLoading = !!goal && !readError && targetState === "loading";
  // RWA TARGET, STAGE 4 (2026-12-23). ONLY for a user with an RWA target — the rail's target summary then carries the
  // three shares of the whole portfolio (owner: "B"); for everyone else `rwaCard` is null and everything below is drawn
  // exactly as before. With it: three Current rows and three Recommended rows, all shares of the WHOLE portfolio (his
  // "A" to decision 5), the Safety Buffer first (decision 6), and no RWA percentage while PAXG has no price (decision 7).
  // It draws no sale line, amount or button at any RWA share: no gold sale is built.
  // His answers of 2026-12-23 (GOLD_RWA_ANSWERS_RECORD): one decimal on every percentage of this card. Every Difference is
  // taken on the whole portfolio against the three-way targets, under the RWA target too (2026-12-28, GOLD_THREE_PART_RECORD).
  // An empty or wholly unpriced wallet has its RWA rows too, at $0 (owner, 2026-12-25).
  const rwaCard = targetUsable
    ? deriveRwaAllocationCard({ rwaTarget: targetSummary?.rwa, wholeTotalUsd: wholeTotal, stableUsd, goldUsd, goldUnpriced: totalValuePositions.some(isUnpricedGold), bufferTargetUsd: buffer?.targetUsd ?? null })
    : null;
  // One decimal where there is one (63.5% / 36.5%): whole numbers read "64% and 37%", which add up to 101 (found 2026-12-28).
  const pct = (n: number) => String(Math.round(n * 10) / 10);
  const allocationSummary =
    `${s.allocation.title}. Current mix by value: ` +
    `${ALLOCATION_LABEL_CRYPTO} ${usd0(cryptoUsd)} (${pct(cryptoPct)}%), ` +
    `${ALLOCATION_LABEL_STABLES} ${usd0(stableUsd)} (${pct(stablePct)}%). ` +
    (goldUsd > 0 ? `${ALLOCATION_LABEL_GOLD} ${usd0(goldUsd)} (${pct(goldPct)}%). ` : "") +
    (targetUsable
      ? `Recommended target: ${ALLOCATION_LABEL_CRYPTO} ${usd0(targetCryptoUsd as number)} (${pct(targetCryptoPct as number)}%), ` +
        `${ALLOCATION_LABEL_STABLES} ${usd0(targetStableUsd as number)} (${pct(targetStablePct as number)}%)` +
        (goldUsd > 0 ? `, ${ALLOCATION_LABEL_GOLD} ${usd0(0)} (0%).` : ".") +
        (targetMarketExcluded ? ` ${ALLOCATION_MARKET_EXCLUDED}` : ` ${ALLOCATION_TARGET_CURRENT}`)
      : targetLoadingTreatment
        ? `Recommended allocation is loading.`
        : `Recommended allocation unavailable.`);

  // Deterministic Projected Growth — priced starting value + saved plan inputs.
  const projection = deriveProjection({
    startingValueUsd: value.totalUsd,
    anyUnpriced: value.anyUnpriced,
    monthlyContribution: goal?.monthly_saving_goal ?? null,
    timeline: goal?.timeline,
    riskTolerance: goal?.risk_tolerance,
  });
  // Build the deterministic line-chart state (same chart component as Demo).
  // The prose caption is intentionally blank in real-wallet mode — its content
  // now lives in the "How Projected Growth is calculated" info popover on the
  // section title (projectionInfo below). Demo Mode keeps its own fixture caption.
  let projectionGrowth: ProjectedGrowthState | null = null;
  let projectionInfo: {
    modeledPct: number;
    riskLabel: string;
    totalContributions: number;
    estimatedGrowth: number;
    projectedValue: number;
  } | null = null;
  if (projection.status === "ok" && goal) {
    const p = projection.projection;
    projectionInfo = {
      modeledPct: Math.round(p.annualReturnRate * 100),
      riskLabel: labelFor(RISK_OPTIONS, goal.risk_tolerance),
      totalContributions: p.totalContributions,
      estimatedGrowth: p.estimatedGrowth,
      projectedValue: p.futureValue,
    };
    projectionGrowth = {
      title: "",
      status: "ready",
      display: { show_estimated_label: true, caption: "" },
      series: [
        {
          id: "projected_value",
          label: PG_LABEL_PROJECTED,
          type: "line",
          points: p.points.map((pt) => ({
            year: pt.months / 12,
            value_usd: pt.valueUsd,
            label: pt.label,
          })),
        },
      ],
    };
  }

  // Caption for the priced Total Portfolio Value ("Crypto + Stablecoins", noting any excluded unpriced positions).
  const totalCaption = (goldUsd > 0 ? FS_TOTAL_VALUE_CAPTION_WITH_RWA : FS_TOTAL_VALUE_CAPTION) + (value.anyUnpriced ? " · excludes unpriced positions" : "");
  // Truly empty (no positions to price) → show a clean $0 starting state. If positions exist but can't be priced
  // (anyUnpriced), a $0 would be misleading, so that case keeps the muted "—" + needs-pricing caption.
  // A wallet that could not be read is not an empty one either: that keeps the muted "—", under the error line.
  const emptyZero = !priced && !value.anyUnpriced && !readError;

  // Under the empty Projected Growth chart: the one thing that is missing (owner, 2026-12-28: "show what's missing").
  // With no goal, or no wallet connected, it is the general line. In an empty wallet the money is missing, not a price.
  const growthMissing = !goal || status === "idle" ? PROJECTED_GROWTH_EMPTY_PROMPT
    : emptyZero ? PROJECTED_GROWTH_EMPTY_WALLET
    : projection.status === "no_contribution" ? PROJECTED_GROWTH_NO_CONTRIB
    : projection.status === "no_horizon" ? PROJECTED_GROWTH_NO_HORIZON
    : projection.status === "no_risk" ? PROJECTED_GROWTH_NO_RISK
    : PROJECTED_GROWTH_NO_PRICING;

  // One allocation row: a real coloured bar + value when `pct` is present, otherwise an empty track + $0
  // (used for the disabled/placeholder groups — disconnected wallet, or connected with no plan yet).
  // When `pop` is provided, hovering/focusing the bar reveals a Current-vs-Recommended breakdown.
  const allocationRow = (
    label: string,
    pct: number | null,
    usd: number,
    variant: "current" | "recommended" | "gold",
    pop?: AllocPopover | null,
    /** Shown in place of the dollar amount (RWA target only: "—" for PAXG with no price, never a false $0). */
    valueText?: string,
  ) => (
    <div className={"allocation__row" + (pop ? " allocation__row--hoverable" : "")}>
      <span className="allocation__row-label">{label}</span>
      <div
        className="allocation__track"
        tabIndex={pop ? 0 : undefined}
        aria-label={pop ? pop.aria : undefined}
      >
        {pct != null && <div className={`allocation__bar allocation__bar--${variant}`} style={{ width: `${pct}%` }} />}
      </div>
      <span className="allocation__value">{valueText ?? usd0(usd)}</span>
      {pop && (
        <div className="allocation__popover" aria-hidden="true">
          <div className="allocation__popover-title">{pop.title}</div>
          <div className="allocation__popover-row">
            <span className="allocation__popover-label">{pop.primaryLabel}</span>
            <span className="allocation__popover-value">{pop.primaryUsd === null ? ALLOCATION_RWA_PRICE_UNAVAILABLE : usd0(pop.primaryUsd)}</span>
          </div>
          <div className="allocation__popover-row">
            <span className="allocation__popover-label">{pop.secondaryLabel}</span>
            <span className="allocation__popover-value">{pop.secondaryUsd === null ? ALLOCATION_RWA_PRICE_UNAVAILABLE : usd0(pop.secondaryUsd)}</span>
          </div>
          {pop.diff !== null && (
            <div className="allocation__popover-row allocation__popover-row--diff">
              <span className="allocation__popover-label">Difference</span>
              <span className="allocation__popover-value">{pop.diff}</span>
            </div>
          )}
          {pop.note && <p className="allocation__popover-note">{pop.note}</p>}
        </div>
      )}
    </div>
  );

  // Hover-breakdown popovers for the four allocation bars — only when a usable
  // recommended target exists. With nothing in the wallet they say $0 on both sides (zeroPop).
  const allocReady = showAllocation && targetUsable;
  const mkPopText = (
    group: string,
    asset: string,
    primaryLabel: string,
    primaryUsd: number,
    secondaryLabel: string,
    secondaryUsd: number,
    diff: string,
  ): AllocPopover => ({
    title: `${group} ${asset}`,
    primaryLabel,
    primaryUsd,
    secondaryLabel,
    secondaryUsd,
    diff,
    aria: `${group} ${asset}. ${primaryLabel} ${usd0(primaryUsd)}. ${secondaryLabel} ${usd0(secondaryUsd)}. Difference ${diff}.`,
  });
  /** Both RWA bars while PAXG has no price: the target is known, what he holds is not. The sentence that says so is in
   *  the box, not under the bars (owner, 2026-12-28: "let's better add it when user hovering bar"). */
  const noPricePop = (side: "current" | "recommended", recommendedUsd: number): AllocPopover => {
    const C = ALLOCATION_GROUP_CURRENT, R = ALLOCATION_GROUP_RECOMMENDED, title = `${side === "current" ? C : R} ${ALLOCATION_LABEL_GOLD}`;
    const held = `${C}: ${ALLOCATION_RWA_PRICE_UNAVAILABLE}.`, target = `${R} ${usd0(recommendedUsd)}.`, note = ALLOCATION_RWA_UNPRICED;
    return side === "current"
      ? { title, primaryLabel: C, primaryUsd: null, secondaryLabel: R, secondaryUsd: recommendedUsd, diff: null, note, aria: `${title}. ${held} ${target} ${note}` }
      : { title, primaryLabel: R, primaryUsd: recommendedUsd, secondaryLabel: C, secondaryUsd: null, diff: null, note, aria: `${title}. ${target} ${held} ${note}` };
  };
  /** A bar when nothing in the wallet has a price, or the wallet is empty: $0 on both sides, and no share to take a Difference from. */
  const zeroPop = (side: "current" | "recommended", asset: string): AllocPopover => {
    const [a, b] = side === "current" ? [ALLOCATION_GROUP_CURRENT, ALLOCATION_GROUP_RECOMMENDED] : [ALLOCATION_GROUP_RECOMMENDED, ALLOCATION_GROUP_CURRENT];
    return { title: `${a} ${asset}`, primaryLabel: a, primaryUsd: 0, secondaryLabel: b, secondaryUsd: 0, diff: null, aria: `${a} ${asset}. ${a} ${usd0(0)}. ${b} ${usd0(0)}.` };
  };
  const mkPop = (
    group: string,
    asset: string,
    primaryLabel: string,
    primaryUsd: number,
    secondaryLabel: string,
    secondaryUsd: number,
    diffA: number,
    diffB: number,
  ): AllocPopover => mkPopText(group, asset, primaryLabel, primaryUsd, secondaryLabel, secondaryUsd, pointDifference(diffA, diffB));
  const pops = allocReady
    ? {
        currentCrypto: mkPop(ALLOCATION_GROUP_CURRENT, ALLOCATION_LABEL_CRYPTO, ALLOCATION_GROUP_CURRENT, cryptoUsd, ALLOCATION_GROUP_RECOMMENDED, targetCryptoUsd as number, cryptoPct, targetCryptoPct as number),
        currentStables: mkPop(ALLOCATION_GROUP_CURRENT, ALLOCATION_LABEL_STABLES, ALLOCATION_GROUP_CURRENT, stableUsd, ALLOCATION_GROUP_RECOMMENDED, targetStableUsd as number, stablePct, targetStablePct as number),
        recCrypto: mkPop(ALLOCATION_GROUP_RECOMMENDED, ALLOCATION_LABEL_CRYPTO, ALLOCATION_GROUP_RECOMMENDED, targetCryptoUsd as number, ALLOCATION_GROUP_CURRENT, cryptoUsd, targetCryptoPct as number, cryptoPct),
        recStables: mkPop(ALLOCATION_GROUP_RECOMMENDED, ALLOCATION_LABEL_STABLES, ALLOCATION_GROUP_RECOMMENDED, targetStableUsd as number, ALLOCATION_GROUP_CURRENT, stableUsd, targetStablePct as number, stablePct),
        // PAXG held with RWA off: against a target of $0 and 0% (owner, 2026-12-28).
        currentRwa: goldUsd > 0 ? mkPop(ALLOCATION_GROUP_CURRENT, ALLOCATION_LABEL_GOLD, ALLOCATION_GROUP_CURRENT, goldUsd, ALLOCATION_GROUP_RECOMMENDED, 0, goldPct, 0) : null,
        recRwa: goldUsd > 0 ? mkPop(ALLOCATION_GROUP_RECOMMENDED, ALLOCATION_LABEL_GOLD, ALLOCATION_GROUP_RECOMMENDED, 0, ALLOCATION_GROUP_CURRENT, goldUsd, 0, goldPct) : null,
      }
    // The same wallet at $0 with a goal and RWA off (owner, 2026-12-28).
    : targetUsable
    ? { currentCrypto: zeroPop("current", ALLOCATION_LABEL_CRYPTO), currentStables: zeroPop("current", ALLOCATION_LABEL_STABLES), currentRwa: null, recCrypto: zeroPop("recommended", ALLOCATION_LABEL_CRYPTO), recStables: zeroPop("recommended", ALLOCATION_LABEL_STABLES), recRwa: null }
    : null;
  // RWA target only: six hover breakdowns. Each Difference comes from the card model (rwaAllocationCard.ts): over the
  // whole portfolio, under the RWA target too (2026-12-28, GOLD_THREE_PART_RECORD).
  // While PAXG has no price both RWA hovers say so, with no Difference: there is no current share to take one from.
  const rwaPops = rwaCard?.empty
    // Nothing with a price: all six bars have a box, with an empty wallet and with only unpriced PAXG (owner, 2026-12-28).
    ? { currentCrypto: zeroPop("current", ALLOCATION_LABEL_CRYPTO), currentStables: zeroPop("current", ALLOCATION_LABEL_STABLES), currentRwa: rwaCard.rwaPriced ? zeroPop("current", ALLOCATION_LABEL_GOLD) : noPricePop("current", 0), recCrypto: zeroPop("recommended", ALLOCATION_LABEL_CRYPTO), recStables: zeroPop("recommended", ALLOCATION_LABEL_STABLES), recRwa: rwaCard.rwaPriced ? zeroPop("recommended", ALLOCATION_LABEL_GOLD) : noPricePop("recommended", 0) }
    : rwaCard
    ? (() => {
        const cur = rwaCard.current, rec = rwaCard.recommended, C = ALLOCATION_GROUP_CURRENT, R = ALLOCATION_GROUP_RECOMMENDED;
        // Between the target and 10% nothing is sold: both RWA hovers say why. Only where the app does suggest that sale at 10%: PAXG is held (GLDx and XAUt0 are never sold).
        const whyNoSale = (pop: AllocPopover): AllocPopover => (rwaCard.rwaAboveTargetHeld && isGoldSaleSuggestionEnabled() && deriveGoldValue(totalValuePositions) > 0 ? { ...pop, note: ALLOCATION_RWA_ABOVE_TARGET_NOTE, aria: `${pop.aria} ${ALLOCATION_RWA_ABOVE_TARGET_NOTE}` } : pop);
        return {
          currentCrypto: mkPopText(C, ALLOCATION_LABEL_CRYPTO, C, cur.cryptoUsd, R, rec.cryptoUsd, rwaCard.currentDifference.crypto),
          currentStables: mkPopText(C, ALLOCATION_LABEL_STABLES, C, cur.stableUsd, R, rec.stableUsd, rwaCard.currentDifference.stables),
          currentRwa: cur.rwaUsd !== null && rwaCard.currentDifference.rwa !== null ? whyNoSale(mkPopText(C, ALLOCATION_LABEL_GOLD, C, cur.rwaUsd, R, rec.rwaUsd, rwaCard.currentDifference.rwa)) : noPricePop("current", rec.rwaUsd),
          recCrypto: mkPopText(R, ALLOCATION_LABEL_CRYPTO, R, rec.cryptoUsd, C, cur.cryptoUsd, rwaCard.recommendedDifference.crypto),
          recStables: mkPopText(R, ALLOCATION_LABEL_STABLES, R, rec.stableUsd, C, cur.stableUsd, rwaCard.recommendedDifference.stables),
          recRwa: cur.rwaUsd !== null && rwaCard.recommendedDifference.rwa !== null ? whyNoSale(mkPopText(R, ALLOCATION_LABEL_GOLD, R, rec.rwaUsd, C, cur.rwaUsd, rwaCard.recommendedDifference.rwa)) : noPricePop("recommended", rec.rwaUsd),
        };
      })()
    : null;

  return (
    <>
      {warning && status !== "idle" && (
        <p className="live-wallet__warning" role="status">
          {warning}
        </p>
      )}
      {readError && <WalletReadErrorBanner message={readError} onRefresh={wallet.refresh} />}

      {/* Financial Snapshot — two hero cards. */}
      <DashSection title={s.financial_snapshot.title}>
        <div className="hero-cards">
          <div className="card">
            <span className="metric__label">{FS_TOTAL_VALUE_LABEL}</span>
            {loading ? (
              <>
                <span className="skeleton skeleton--value" />
                <span className="skeleton skeleton--line-short" />
              </>
            ) : priced ? (
              <>
                <span className="hero-card__value-row">
                  <span className="hero-card__value">{formatUsd(value.totalUsd as number)}</span>
                  {dayChangePct != null && (
                    <TrendBadge pct={dayChangePct} period={FS_CHANGE_PERIOD} />
                  )}
                </span>
                <span className="card__caption">{totalCaption}</span>
              </>
            ) : emptyZero ? (
              <>
                <span className="hero-card__value">$0</span>
                <span className="card__caption">{FS_TOTAL_VALUE_CAPTION}</span>
              </>
            ) : (
              <>
                <span className="hero-card__value hero-card__value--muted">—</span>
                <span className="card__caption">{readError ? WALLET_READ_WAITING : REAL_WALLET_VALUE_DESC}</span>
              </>
            )}
          </div>
          <div className="card">
            <span className="metric__label metric__label--with-info">
              {FS_NET_CONTRIB_LABEL}
              <InfoPopover label={FS_NET_CONTRIB_INFO_ARIA} align="right">
                <p className="info-popover__text">{FS_NET_CONTRIB_MANUAL_NOTE}</p>
              </InfoPopover>
            </span>
            {contribLoading ? (
              <>
                <span className="skeleton skeleton--value" />
                <span className="skeleton skeleton--line-short" />
              </>
            ) : netContributionsUsd != null ? (
              <>
                <span className="hero-card__value">{formatUsd(netContributionsUsd)}</span>
                <span className="card__caption">{FS_NET_CONTRIB_ESTIMATE}</span>
              </>
            ) : (
              <>
                <span className="hero-card__value">$0</span>
                <span className="card__caption">{FS_NET_CONTRIB_ESTIMATE}</span>
              </>
            )}
          </div>
        </div>
      </DashSection>

      {/* Safety Buffer — stablecoin reserve (incl. supplied USDC) vs expenses. */}
      <DashSection title={s.safety_buffer.title} caption={SAFETY_BUFFER_CAPTION}>
        {loading ? (
          // Mirrors the funded card: coverage value, progress bar, caption, legend.
          <div className="card">
            <div className="buffer__values">
              <span className="skeleton skeleton--value" />
            </div>
            <div className="skeleton skeleton--bar" />
            <span className="skeleton skeleton--line" />
            <div className="chart-legend">
              <span className="skeleton skeleton--line-short" />
            </div>
          </div>
        ) : buffer ? (
          <div id="safety-buffer" tabIndex={-1} className="card">
            <div className="buffer__values">
              <span className="metric__value metric__value--primary">
                {Math.round(buffer.coveragePct)}% covered
              </span>
              <span className="buffer__secondary">
                {buffer.monthsCovered.toFixed(1)}/{buffer.targetMonths}{" "}
                {buffer.targetMonths === 1 ? "month" : "months"}
              </span>
            </div>
            {/* Hover/focus the bar to reveal the USD breakdown (covered / remaining / target). */}
            <div className="buffer__bar-wrap">
              <div
                className="progress progress--chart progress--hatched"
                role="progressbar"
                tabIndex={0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(buffer.coveragePct)}
                aria-label={`Safety Buffer is ${Math.round(buffer.coveragePct)} percent covered.`}
                aria-describedby={bufferPopoverId}
              >
                {/* Omit the fill when nothing is funded, so the hatched track keeps its
                    fully rounded pill shape (no square left edge from a 0-width fill). */}
                {buffer.coveragePct > 0 && (
                  <div className="progress__fill" style={{ width: `${buffer.coveragePct}%` }} />
                )}
              </div>
              <div className="buffer__popover" role="tooltip" id={bufferPopoverId}>
                <div className="buffer__popover-row">
                  <span className="buffer__popover-label">Covered</span>
                  <span className="buffer__popover-value">{formatUsd(buffer.stableUsd)}</span>
                </div>
                <div className="buffer__popover-row">
                  <span className="buffer__popover-label">Remaining</span>
                  <span className="buffer__popover-value">
                    {formatUsd(Math.max(0, buffer.targetUsd - buffer.stableUsd))}
                  </span>
                </div>
                <div className="buffer__popover-row buffer__popover-row--total">
                  <span className="buffer__popover-label">Target</span>
                  <span className="buffer__popover-value">{formatUsd(buffer.targetUsd)}</span>
                </div>
              </div>
            </div>
            <div className="chart-legend">
              <span className="chart-legend__item">
                <LegendMarker variant="dot" colorToken="--color-chart-series-4" />
                {SAFETY_BUFFER_COVERED_LEGEND}
              </span>
            </div>
          </div>
        ) : (
          <div className="card safety-buffer-empty">
            {/* Disabled Safety Buffer bar — the same bar, shown in muted colors until monthly expenses +
                risk tolerance are known (no target computed yet). Decorative; the caption explains the state. */}
            <div className="progress progress--chart safety-buffer-empty__bar" aria-hidden="true" />
            <div className="chart-legend safety-buffer-empty__legend">
              <span className="chart-legend__item">
                <LegendMarker variant="dot" colorToken="--color-text-disabled" />
                {SAFETY_BUFFER_COVERED_LEGEND}
              </span>
            </div>
            {/* The wallet could not be read: no text (the plan may be complete — never ask for it again; Ashot 2026-12-14). */}
            {!readError && <p className="empty-card__description safety-buffer-empty__desc">{SAFETY_BUFFER_NEEDS}</p>}
          </div>
        )}
      </DashSection>

      {/* Projected Growth — deterministic modeled estimate from priced value + plan. */}
      <DashSection
        title={s.projected_growth.title}
        caption={PG_CAPTION}
        action={
          projectionInfo ? (
            <ProjectedGrowthInfo
              modeledPct={projectionInfo.modeledPct}
              riskLabel={projectionInfo.riskLabel}
              totalContributions={projectionInfo.totalContributions}
              estimatedGrowth={projectionInfo.estimatedGrowth}
              projectedValue={projectionInfo.projectedValue}
            />
          ) : loading || readError ? undefined : (
            <InfoPopover label={PG_INFO_ARIA}>
              <p className="info-popover__text">{PG_INFO_UNAVAILABLE_INTRO}</p>
              <p className="info-popover__text">{PG_INFO_UNAVAILABLE_CONNECT}</p>
              <p className="info-popover__text info-popover__text--muted">
                {PG_INFO_FOOTER}
              </p>
            </InfoPopover>
          )
        }
      >
        {loading ? (
          // Mirrors the projection card: the chart plot area + a legend.
          <div className="card">
            <div className="skeleton skeleton--chart" />
            <div className="chart-legend">
              <span className="skeleton skeleton--line-short" />
            </div>
          </div>
        ) : projectionGrowth ? (
          <ProjectedGrowthChart growth={projectionGrowth} />
        ) : (
          <ProjectedGrowthEmptyChart description={readError ? null : growthMissing} />
        )}
      </DashSection>

      {/* Current vs Recommended Allocation — current is live; recommended unavailable. */}
      <DashSection
        title={s.allocation.title}
        action={
          // Open UP and anchored RIGHT: the icon sits at the section's right edge, so a downward,
          // left-anchored popover overflowed the viewport (horizontal scrollbar → the page "jumped").
          loading ? undefined : (
            <InfoPopover label={ALLOCATION_INFO_ARIA} direction="up" align="right">
              {/* One methodology sentence for every case (connected, disconnected, stale market data). */}
              <p className="info-popover__text">{ALLOCATION_METHODOLOGY}</p>
            </InfoPopover>
          )
        }
      >
        {loading ? (
          // Mirrors the real layout: two groups (Current + Recommended), each a label + two label/bar/value rows, + legend.
          <div className="card">
            <div className="allocation__groups">
              {[0, 1].map((g) => (
                <div className="allocation__group" key={g}>
                  <span className="skeleton skeleton--line-short" />
                  {[0, 1].map((r) => (
                    <div className="allocation__row" key={r}>
                      <span className="skeleton skeleton--line-short" />
                      <span className="skeleton skeleton--bar" />
                      <span className="skeleton skeleton--line-short" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="chart-legend">
              <span className="skeleton skeleton--line-short" />
            </div>
          </div>
        ) : (
          <div className="card">
            {rwaCard && rwaPops ? (
              // USER WITH AN RWA TARGET: three rows on each side. Current: shares of the whole portfolio. Recommended: the
              // three shares of the whole, under the RWA target too (owner, 2026-12-28: GOLD_THREE_PART_RECORD).
              <div className="allocation__groups" role="img" aria-label={rwaAllocationSummary(rwaCard, { title: s.allocation.title, marketExcluded: targetMarketExcluded })}>
                <div className={"allocation__group" + (rwaCard.empty ? " allocation__group--empty" : "")}>
                  <span className="allocation__group-label">{ALLOCATION_GROUP_CURRENT}</span>
                  {allocationRow(ALLOCATION_LABEL_CRYPTO, rwaCard.current.cryptoPct, rwaCard.current.cryptoUsd, "current", rwaPops.currentCrypto)}
                  {allocationRow(ALLOCATION_LABEL_STABLES, rwaCard.current.stablePct, rwaCard.current.stableUsd, "recommended", rwaPops.currentStables)}
                  {/* PAXG with no price: no bar and no amount (owner, decision 7: the RWA row shows no percentage). */}
                  {allocationRow(ALLOCATION_LABEL_GOLD, rwaCard.current.rwaPct, rwaCard.current.rwaUsd ?? 0, "gold", rwaPops.currentRwa, rwaCard.current.rwaUsd === null ? ALLOCATION_RWA_NO_AMOUNT : undefined)}
                </div>
                <div className="allocation__group">
                  <span className="allocation__group-label">{ALLOCATION_GROUP_RECOMMENDED}</span>
                  {allocationRow(ALLOCATION_LABEL_CRYPTO, rwaCard.recommended.cryptoPct, rwaCard.recommended.cryptoUsd, "current", rwaPops.recCrypto)}
                  {allocationRow(ALLOCATION_LABEL_STABLES, rwaCard.recommended.stablePct, rwaCard.recommended.stableUsd, "recommended", rwaPops.recStables)}
                  {/* The third Recommended row (owner, 2026-12-23: "B"). */}
                  {allocationRow(ALLOCATION_LABEL_GOLD, rwaCard.recommended.rwaPct, rwaCard.recommended.rwaUsd, "gold", rwaPops.recRwa)}
                </div>
              </div>
            ) : (
            <div className="allocation__groups" role="img" aria-label={allocationSummary}>
              {/* Current — live wallet allocation when priced; otherwise (disconnected) empty tracks + $0, disabled. */}
              <div className={"allocation__group" + (showAllocation ? "" : " allocation__group--empty")}>
                <span className="allocation__group-label">{ALLOCATION_GROUP_CURRENT}</span>
                {allocationRow(ALLOCATION_LABEL_CRYPTO, showAllocation ? cryptoPct : null, showAllocation ? cryptoUsd : 0, "current", pops?.currentCrypto)}
                {allocationRow(ALLOCATION_LABEL_STABLES, showAllocation ? stablePct : null, showAllocation ? stableUsd : 0, "recommended", pops?.currentStables)}
                {/* Gold held (gold class on): a third row. All three Current bars are shares of the whole portfolio. */}
                {goldUsd > 0 && allocationRow(ALLOCATION_LABEL_GOLD, goldPct, goldUsd, "gold", pops?.currentRwa)}
              </div>

              {/* Recommended — the shared CANONICAL target when usable; loading bars while it is on its way; otherwise
                  (no plan yet) empty tracks + $0, disabled. */}
              {targetLoading ? (
                <div className="allocation__group">
                  <span className="allocation__group-label">{ALLOCATION_GROUP_RECOMMENDED}</span>
                  {(goldUsd > 0 ? [0, 1, 2] : [0, 1]).map((r) => (
                    <div className="allocation__row" key={r}>
                      <span className="skeleton skeleton--line-short" />
                      <span className="skeleton skeleton--bar" />
                      <span className="skeleton skeleton--line-short" />
                    </div>
                  ))}
                </div>
              ) : (
              <div className={"allocation__group" + (targetUsable ? "" : " allocation__group--empty")}>
                <span className="allocation__group-label">{ALLOCATION_GROUP_RECOMMENDED}</span>
                {allocationRow(ALLOCATION_LABEL_CRYPTO, targetUsable ? (targetCryptoPct as number) : null, targetUsable ? (targetCryptoUsd as number) : 0, "current", pops?.recCrypto)}
                {allocationRow(ALLOCATION_LABEL_STABLES, targetUsable ? (targetStablePct as number) : null, targetUsable ? (targetStableUsd as number) : 0, "recommended", pops?.recStables)}
                {/* PAXG held with no RWA target: the same third row, at $0 (owner, 2026-12-25: "just show it as 0"). */}
                {goldUsd > 0 && allocationRow(ALLOCATION_LABEL_GOLD, targetUsable ? 0 : null, 0, "gold", pops?.recRwa)}
              </div>
              )}
            </div>
            )}
            <div className="chart-legend">
              <span className="chart-legend__item">
                <LegendMarker variant="dot" colorToken={showAllocation || rwaCard ? "--color-chart-series-1" : "--color-text-disabled"} />
                {ALLOCATION_LABEL_CRYPTO}
              </span>
              <span className="chart-legend__item">
                <LegendMarker variant="dot" colorToken={showAllocation || rwaCard ? "--color-chart-series-3" : "--color-text-disabled"} />
                {ALLOCATION_LABEL_STABLES}
              </span>
              {(goldUsd > 0 || rwaCard) && (
                <span className="chart-legend__item">
                  <LegendMarker variant="dot" colorToken={GOLD_COLOR} />
                  {ALLOCATION_LABEL_GOLD}
                </span>
              )}
            </div>
            {/* Prompt shown while there is no recommended target because there is no plan yet. */}
            {!targetUsable && !targetLoading && !readError && <p className="empty-card__description allocation__empty-desc">{ALLOCATION_EMPTY_PROMPT}</p>}
          </div>
        )}
      </DashSection>
    </>
  );
}
