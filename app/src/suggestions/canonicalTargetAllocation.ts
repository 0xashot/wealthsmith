/**
 * canonicalTargetAllocation — Step 22F (slice 1). The pure adapter from the approved five-factor
 * `TargetAllocationAssessment` to the canonical mounted target-allocation shape that Rebalance / DCA / On Track
 * consume. It RECONSTRUCTS NOTHING — it only reads the already-derived percentages/metadata off the assessment and,
 * when a valid portfolio denominator is supplied, applies the target percentage to it for dollar amounts.
 *
 * Convention: `targetStablePct = finalStableTargetPct`, `targetCryptoPct = finalVolatileTargetPct` (crypto = volatile).
 * Returns `null` when the target is not usable (`unavailable | blocked | unresolved`) — there is NO risk-only fallback.
 * `full` and `degraded_market_excluded` both yield a usable target; the confidence + market-exclusion metadata ride
 * along so downstream review details can disclose degraded state. NON-MOUNTED until the rail is wired (slice 2).
 */
import type { TargetAllocationAssessment, TargetAllocationConfidence } from "./targetAllocationAssessment";
import { splitPortfolioThreeWays } from "./rwaTargetSharePolicy";

/**
 * RWA TARGET, STAGE 2 (2026-12-23; owner: "B", "yes, use the share rule"). The three shares of the WHOLE portfolio,
 * present ONLY for a user with an RWA target (suggestions/rwaTargetSharePolicy.ts: build switch on, he switched gold on,
 * table cell above 0). `portfolioCryptoPct + portfolioStablePct + targetRwaPct` is 100.
 *
 * The object's own `targetCryptoPct` / `targetStablePct` (and their dollar amounts) are NOT changed by this block: they
 * stay the five-factor split of crypto + stables, adding up to 100 between themselves. That two-way part is what the
 * MONTHLY PLAN reads (its guard requires stable + growth = 100 — growthTargetAllocationPolicy.ts): the plan's PAXG part
 * comes off the top of the contribution and only the rest is split by it (stage 5, goldPlanPolicy.ts). Rebalance, Trim and On Track read THIS block when it is present (decision 5)
 * AND the user's RWA share has reached its target; while it is under it they keep the two-way part, as before gold was
 * switched on (owner, 2026-12-23: "Ok" — rwaTargetSharePolicy.ts, `rwaShareReachedTarget`).
 *
 * Dollar amounts here are plain percentages of the whole portfolio. The Safety Buffer floor ("buffer first, then RWA
 * and crypto share what is left in proportion") is applied where the Recommended dollars are worked out —
 * recommendedAllocationDisplay.ts — exactly as it already is for the two-way split.
 */
export interface CanonicalRwaTarget {
  targetRwaPct: number;
  portfolioCryptoPct: number;
  portfolioStablePct: number;
  /**
   * Only when a valid (>0, finite) whole-portfolio value is supplied — otherwise null (percentages still stand).
   * NO SCREEN MAY SHOW THESE THREE DOLLAR FIGURES: they are plain percentages of the whole and leave the Safety Buffer
   * out, so on a small portfolio they disagree with the Dashboard card ($5,000 at 4% → $200 here; the card, buffer
   * first, shows RWA $61.58 after a $4,000 buffer). Read by fixtures only. Stages 5 and 6 are built and do
   * not use them: the plan and the sale read the card's buffer-first figure (rebalanceAssessment.ts, `recommendedRwaUsd`).
   */
  targetRwaUsd: number | null;
  portfolioCryptoUsd: number | null;
  portfolioStableUsd: number | null;
  policyId: string;
  policyVersion: string;
}

export interface CanonicalTargetAllocation {
  targetStablePct: number;
  targetCryptoPct: number;
  /** Only when a valid (>0, finite) priced denominator is supplied — otherwise null (percentages still stand). */
  targetStableUsd: number | null;
  targetCryptoUsd: number | null;
  targetConfidence: TargetAllocationConfidence; // "full" | "degraded_market_excluded"
  marketExcluded: boolean;
  marketExclusionReason: string | null;
  /** Full confidence only: finalStable − profileOnlyRenormalized. Null when degraded. NOT bounded to ±6pp. */
  marketAdjustmentVsProfileOnlyPct: number | null;
  methodologyVersion: string;
  policyVersion: string;
  // Downstream-readiness passthrough (never recomputed here).
  rebalanceTargetEligible: boolean;
  dcaTargetEligible: boolean;
  onTrackTargetEligible: boolean;
  /** OPTIONAL — only for a user with an RWA target. Absent for everyone else (and always while the gold class is off). */
  rwa?: CanonicalRwaTarget;
}

/**
 * Adapt a target assessment into the canonical mounted allocation. Returns null for `unavailable`/`blocked`/
 * `unresolved` (no target-based suggestion). `totalPricedUsd` is the canonical portfolio denominator for dollar
 * amounts; when absent/invalid, dollar fields are null but the percentages remain authoritative.
 */
export function buildCanonicalTargetAllocation(
  assessment: TargetAllocationAssessment,
  opts: {
    totalPricedUsd?: number | null;
    /**
     * The user's RWA target share (only ever passed for a user who has one) and the value of the WHOLE portfolio, gold
     * included. Absent → the result is exactly what it was before this option existed.
     */
    rwa?: { targetRwaPct: number; wholePortfolioUsd: number | null; policyId: string; policyVersion: string } | null;
  } = {},
): CanonicalTargetAllocation | null {
  const conf = assessment.targetConfidence;
  if (conf !== "full" && conf !== "degraded_market_excluded") return null;

  const targetStablePct = assessment.finalStableTargetPct;
  const targetCryptoPct = assessment.finalVolatileTargetPct;
  // Defensive: a usable confidence must carry a computed target; if not, treat as no target (fail closed).
  if (targetStablePct == null || targetCryptoPct == null) return null;

  const denom = opts.totalPricedUsd;
  const hasDenominator = typeof denom === "number" && Number.isFinite(denom) && denom > 0;
  const marketExcluded = conf === "degraded_market_excluded";

  // RWA target (optional): off the top of the whole portfolio; crypto and stables split the rest. An invalid share
  // gives no block at all (the two-way target stands) — never a guessed one.
  const three = opts.rwa ? splitPortfolioThreeWays({ targetRwaPct: opts.rwa.targetRwaPct, twoWayCryptoPct: targetCryptoPct, twoWayStablePct: targetStablePct }) : null;
  const whole = opts.rwa?.wholePortfolioUsd;
  const hasWhole = typeof whole === "number" && Number.isFinite(whole) && whole > 0;
  const rwa: CanonicalRwaTarget | null = opts.rwa && three
    ? {
        targetRwaPct: three.rwaPct,
        portfolioCryptoPct: three.cryptoPct,
        portfolioStablePct: three.stablePct,
        targetRwaUsd: hasWhole ? (whole as number) * (three.rwaPct / 100) : null,
        portfolioCryptoUsd: hasWhole ? (whole as number) * (three.cryptoPct / 100) : null,
        portfolioStableUsd: hasWhole ? (whole as number) * (three.stablePct / 100) : null,
        policyId: opts.rwa.policyId,
        policyVersion: opts.rwa.policyVersion,
      }
    : null;

  return {
    targetStablePct,
    targetCryptoPct,
    targetStableUsd: hasDenominator ? (denom as number) * (targetStablePct / 100) : null,
    targetCryptoUsd: hasDenominator ? (denom as number) * (targetCryptoPct / 100) : null,
    targetConfidence: conf,
    marketExcluded,
    marketExclusionReason: marketExcluded ? assessment.marketExclusionReason : null,
    marketAdjustmentVsProfileOnlyPct: assessment.marketAdjustmentVsProfileOnlyPct,
    methodologyVersion: assessment.methodologyVersion,
    policyVersion: assessment.policyVersion,
    rebalanceTargetEligible: assessment.rebalanceTargetEligible,
    dcaTargetEligible: assessment.dcaTargetEligible,
    onTrackTargetEligible: assessment.onTrackTargetEligible,
    ...(rwa ? { rwa } : {}),
  };
}
