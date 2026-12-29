/**
 * contributionProductInput — Step 15H UI turn. Maps REAL product state (canonical wallet positions,
 * sourced prices, the canonical Safety Buffer, and the saved goal) into the contribution pipeline
 * input for a given data mode, runs the pipeline, and returns a ready plan-backed suggestion + its
 * review sections. It recalculates nothing (reuses `deriveValueBreakdown` / `deriveStableValue` /
 * the 15H adapters). Real Wallet uses live values only — no fixture fallback; Demo passes explicitly
 * labeled fixture data. Missing/stale data yields no suggestion (never a fake amount or false On Track).
 */
import type { WalletPosition } from "../wallet/walletPosition";
import type { SavedGoal } from "../types/goal";
import type { SafetyBuffer } from "../wallet/walletSummary";
import { deriveValueBreakdown, deriveStableValue } from "../wallet/walletSummary";
import { allocationBaseUsd } from "../wallet/goldClass";
import { deriveSolEconomicExposureUsd, buildContributionPortfolioSnapshot } from "./contributionPortfolioAdapter";
import { buildContributionSafetyBufferSnapshot } from "./contributionSafetyBufferGate";
import { buildContributionPriceQuote } from "./contributionPriceAdapter";
import { buildContributionLiquiditySnapshot, buildContributionUsdcPosition } from "./contributionLiquidityAdapter";
import { buildContributionPlanPipeline } from "./contributionPlanPipeline";
import { buildContributionReviewDetailsById } from "./contributionPlanSuggestion";
import type { ContributionPlanSuggestion, ContributionProductDataMode, ContributionPipelineResult } from "./contributionIntegrationTypes";
import type { ContributionPlanReviewDetails } from "./contributionPlanReviewDetails";
import type { ContributionFundingUsdcPosition } from "./contributionFundingTypes";
import type { ContributionPriceQuote as PriceQuote } from "./contributionPricePolicy";
import type { CanonicalTargetAllocation } from "./canonicalTargetAllocation";
import type { RebalanceTargetState } from "./rebalanceAssessment";
import { appendDcaMarketContextReview } from "./contributionPlanReviewDetails";

export const CONTRIBUTION_PRODUCT_INPUT_EXISTS = true;

/**
 * Top-level allocation guard for the growth (SOL) DCA.
 *
 * The contribution growth pipeline measures SOL-FAMILY economic exposure only (native SOL + LSTs),
 * but its target is the WHOLE crypto/growth bucket target %. A subset measured against the whole-
 * bucket target can read "underweight" even when the ENTIRE crypto bucket is already at/over target
 * (e.g. the rest of crypto is memecoins / SOL-lend). Adding more SOL then contradicts the "Current vs
 * Recommended Allocation" card, which measures the whole crypto bucket (total − stable).
 *
 * This returns true when the total crypto bucket is AT or ABOVE its target — i.e. do NOT grow crypto.
 * The DCA is allowed only when the whole crypto bucket is genuinely under target, so the contribution
 * respects the top-level crypto/stable target first (buffer/stable/Rebalance/On-Track handle the rest).
 * Uses the SAME crypto number and target the allocation card uses. Buffer plans are never gated.
 */
export function isCryptoBucketAtOrAboveTarget(
  totalUsd: number,
  stableUsd: number,
  target?: CanonicalTargetAllocation | null,
): boolean {
  if (!target || typeof target.targetCryptoPct !== "number") return false;
  if (!(typeof totalUsd === "number" && totalUsd > 0) || !(typeof stableUsd === "number" && stableUsd >= 0)) return false;
  const cryptoPct = ((totalUsd - stableUsd) / totalUsd) * 100;
  return cryptoPct >= target.targetCryptoPct;
}

export interface ContributionProductResult {
  suggestion: ContributionPlanSuggestion | null;
  reviewById: Record<string, ContributionPlanReviewDetails>;
  pipeline: ContributionPipelineResult | null;
}

const EMPTY: ContributionProductResult = { suggestion: null, reviewById: {}, pipeline: null };

/**
 * A direct, spendable, wallet-held USDC token balance. It is `liquid_now` ONLY through the canonical
 * `detection === "direct_wallet_balance"` classification (a direct fungible SPL token balance of the
 * analyzed wallet — never a protocol receipt (`type: "protocol"`), an LST (`type: "lst"`), a stake, or
 * an unknown/renamed token). The USDC symbol alone never qualifies. Anything else is left `unknown`.
 */
export function isDirectWalletUsdc(p: WalletPosition): boolean {
  return p.type === "token" && p.symbol === "USDC" && p.name !== "Unknown token" && p.detection === "direct_wallet_balance" && typeof p.valueUsd === "number" && p.valueUsd > 0;
}

/**
 * Derive the plan-backed contribution suggestion from real product state. Returns null when required
 * data is missing/unavailable — the caller then shows no contribution card (unrelated suggestions
 * are unaffected).
 */
export function deriveContributionSuggestion(args: {
  dataMode: ContributionProductDataMode;
  positions: WalletPosition[];
  pricedAsOf?: number | null;
  goal?: SavedGoal | null;
  buffer?: SafetyBuffer | null;
  /**
   * Canonical price provenance for the growth (SOL) quote. Passed by the caller that can DEMONSTRATE
   * the price came through the canonical token-price service (`token_price_service`). When absent, the
   * quote is built without an approved source → the growth pipeline fails closed with
   * `price_provenance_missing`; the Safety Buffer plan is unaffected. Never defaulted here.
   */
  priceProvenance?: { sourceId: string; browserFetched?: boolean };
  /**
   * Step 22F (slice 4/7D) — the shared five-factor CANONICAL target (the SAME object Rebalance receives). It is the
   * SOLE target source in EVERY mode and the pipeline recalculates none; a null/non-usable target (or an omitted one)
   * fails closed via `targetState`. The transitional risk-only fallback has been DELETED — no mode has one.
   */
  targetAllocation?: CanonicalTargetAllocation | null;
  targetState?: RebalanceTargetState;
}): ContributionProductResult {
  const { dataMode, positions, pricedAsOf, goal, buffer } = args;
  if (!goal || pricedAsOf == null || !buffer) return EMPTY;
  // The plan is measured over crypto + stables: gold, its own class, is left out (wallet/goldClass.ts; no gold → unchanged).
  const wholeTotal = deriveValueBreakdown(positions).totalUsd;
  const total = wholeTotal == null ? null : allocationBaseUsd(wholeTotal, positions);
  if (total == null || total <= 0) return EMPTY;

  const iso = new Date(pricedAsOf).toISOString();
  if (Number.isNaN(Date.parse(iso))) return EMPTY;
  const isFixture = dataMode === "demo_fixture";

  const portfolio = buildContributionPortfolioSnapshot({ dataMode, snapshotId: `pf-${pricedAsOf}-${Math.round(total)}`, sourcePortfolioVersion: dataMode, calculatedAt: iso, checkedAt: iso, totalPortfolioValueUsd: total, solExposureUsd: deriveSolEconomicExposureUsd(positions), usdcExposureUsd: deriveStableValue(positions), isFixtureData: isFixture });
  if (!portfolio.ok || !portfolio.snapshot) return EMPTY;

  const sbSnapshot = buildContributionSafetyBufferSnapshot({ targetUsd: buffer.targetUsd, stableUsd: buffer.stableUsd, shortfallUsd: Math.max(0, buffer.targetUsd - buffer.stableUsd), fullyFunded: buffer.fullyFunded, targetMonths: buffer.targetMonths, monthsCovered: buffer.monthsCovered, coveragePct: buffer.coveragePct }, { calculatedAt: iso, checkedAt: iso });

  // Sourced SOL price (native / liquid SOL position priceUsd) → canonical quote. Absent → growth blocks.
  const solPos = positions.find((p) => (p.type === "native" || p.symbol === "SOL") && typeof p.priceUsd === "number");
  const priceQuoteByTargetId: Record<string, PriceQuote> = {};
  if (solPos && typeof solPos.priceUsd === "number") {
    // Provenance is NEVER assumed from a bare priceUsd: without an explicit approved source the quote
    // is built with sourceId "" → the evaluator flags `price_provenance_missing` and growth blocks.
    const pr = buildContributionPriceQuote({ dataMode, targetId: "sol", priceUsd: solPos.priceUsd, sourceId: args.priceProvenance?.sourceId ?? "", fetchedAt: iso, checkedAt: iso, ...(args.priceProvenance?.browserFetched != null ? { browserFetched: args.priceProvenance.browserFetched } : {}), isFixtureData: isFixture });
    if (pr.quote) priceQuoteByTargetId.sol = pr.quote;
  }

  // Direct wallet USDC → liquid_now (canonical classification). Nothing else is claimed liquid.
  const usdcPositions: ContributionFundingUsdcPosition[] = positions.filter(isDirectWalletUsdc).map((p, i) => buildContributionUsdcPosition({ positionId: p.id || `usdc-${i}`, source: "wallet_balance", liquidityStatus: "liquid_now", valueUsd: p.valueUsd as number, calculatedAt: iso }));
  const liquiditySnapshot = usdcPositions.length > 0 ? buildContributionLiquiditySnapshot({ dataMode, snapshotId: `liq-${pricedAsOf}`, sourcePortfolioVersion: dataMode, calculatedAt: iso, checkedAt: iso, status: "current", usdcPositions, isFixtureData: isFixture }).snapshot : undefined;

  const pipeline = buildContributionPlanPipeline({
    dataMode,
    profile: { monthlySavingGoalUsd: goal.monthly_saving_goal ?? undefined, contributionFrequency: goal.contribution_frequency, goal: goal.financial_goal, riskLevel: goal.risk_tolerance, timeHorizon: goal.timeline },
    portfolioSnapshot: portfolio.snapshot,
    safetyBufferSnapshot: sbSnapshot,
    priceQuoteByTargetId,
    ...(liquiditySnapshot ? { liquiditySnapshot } : {}),
    // Slice 4 — forward the shared canonical target (undefined for Demo/testing → transitional).
    ...(args.targetAllocation !== undefined ? { targetAllocation: args.targetAllocation } : {}),
    ...(args.targetState !== undefined ? { targetState: args.targetState } : {}),
    generatedAt: iso,
    checkedAt: iso,
  });

  const suggestion = pipeline.status === "ready" && pipeline.suggestion ? pipeline.suggestion : null;
  if (!suggestion) return { suggestion: null, reviewById: {}, pipeline };

  // Top-level allocation guard — never grow crypto (SOL) when the WHOLE crypto bucket is already at or
  // above its target. The growth pipeline only measures SOL-family exposure, so it can flag SOL as
  // "underweight" while total crypto is over target; adding SOL then contradicts the allocation card.
  // Only the growth DCA is gated (buffer plans are always kept). When suppressed here, the contribution
  // respects the top-level crypto/stable target and the rail shows no "Build SOL" card.
  if (suggestion.category === "dca" && isCryptoBucketAtOrAboveTarget(total, deriveStableValue(positions), args.targetAllocation)) {
    return { suggestion: null, reviewById: {}, pipeline };
  }

  const reviewById = buildContributionReviewDetailsById([suggestion]);
  // Slice 4 — a DCA plan carries an honest market-context Review section (full → 10% + CoinMarketCap; degraded →
  // exclusion + renormalization). Buffer plans + transitional Demo/testing targets add nothing.
  if (suggestion.category === "dca") appendDcaMarketContextReview(reviewById, suggestion.id, pipeline);
  return { suggestion, reviewById, pipeline };
}
