/**
 * recommendedAllocationDisplay — the Recommended row of "Current vs Recommended Allocation", in dollars.
 *
 * NEVER BELOW THE SAFETY BUFFER (Ashot, 2026-12-02, "option 1"). The canonical target is a PERCENTAGE of the whole
 * portfolio (rules/target-allocation.md §9) and, by the July policy, independent of the Safety Buffer (§13). On a
 * smaller portfolio that percentage can come out below the buffer's dollar target — the card then recommended fewer
 * stablecoins than the Safety Buffer card says to keep ($8,789 against an $11,088 buffer). The recommended
 * stablecoins are therefore the LARGER of the two, never more than the portfolio, and crypto is the rest.
 *
 * This only shows what the app already does: Rebalance never treats the buffer as movable (rebalanceAssessment —
 * capacity is stablecoins ABOVE the required buffer). The policy and its percentages are unchanged. PURE.
 */
export interface RecommendedAllocation {
  stableUsd: number;
  cryptoUsd: number;
  stablePct: number;
  cryptoPct: number;
  /** True when the buffer, not the percentage, set the stablecoin amount. */
  bufferFloorApplied: boolean;
}

export function recommendedAllocation(input: { totalUsd: number; targetStablePct: number; bufferTargetUsd: number | null | undefined }): RecommendedAllocation | null {
  const { totalUsd, targetStablePct } = input;
  if (!Number.isFinite(totalUsd) || totalUsd <= 0 || !Number.isFinite(targetStablePct)) return null;
  const fromPct = totalUsd * (Math.min(100, Math.max(0, targetStablePct)) / 100);
  const buffer = typeof input.bufferTargetUsd === "number" && Number.isFinite(input.bufferTargetUsd) && input.bufferTargetUsd > 0 ? input.bufferTargetUsd : 0;
  const stableUsd = Math.min(totalUsd, Math.max(fromPct, buffer));
  const bufferFloorApplied = buffer > fromPct;
  const stablePct = (stableUsd / totalUsd) * 100;
  return { stableUsd, cryptoUsd: totalUsd - stableUsd, stablePct, cryptoPct: 100 - stablePct, bufferFloorApplied };
}
