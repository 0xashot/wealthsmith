/**
 * recommendedAllocationDisplay — the Recommended row of "Current vs Recommended Allocation", in dollars.
 *
 * NEVER BELOW THE SAFETY BUFFER (Ashot, 2026-12-02, "option 1"). The canonical target is a PERCENTAGE of the whole
 * portfolio (rules/target-allocation.md §9) and, by the July policy, independent of the Safety Buffer (§13). On a
 * smaller portfolio that percentage can come out below the buffer's dollar target — the card then recommended fewer
 * stablecoins than the Safety Buffer card says to keep ($8,789 against an $11,088 buffer). The recommended
 * stablecoins are therefore the LARGER of the two, never more than the portfolio, and crypto is the rest.
 *
 * WITH AN RWA TARGET (2026-12-23, stage 2; optional `targetRwaPct`, only ever passed for a user who has one). The owner's
 * words (decision 6): "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the
 * buffer is incomplete." So: `totalUsd` is then the WHOLE portfolio and `targetStablePct` the stables' share of it; the
 * stablecoins are still the larger of that share and the Safety Buffer; what is left is shared between RWA and crypto in
 * the proportion of their two target shares. The three amounts add up to the portfolio and the three percentages to 100,
 * on any size of portfolio. Without `targetRwaPct` the result is exactly what it was (no extra field).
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
  /** Only with an RWA target: the RWA share, after the Safety Buffer came first. */
  rwaUsd?: number;
  rwaPct?: number;
}

export function recommendedAllocation(input: { totalUsd: number; targetStablePct: number; bufferTargetUsd: number | null | undefined; targetRwaPct?: number | null }): RecommendedAllocation | null {
  const { totalUsd, targetStablePct } = input;
  if (!Number.isFinite(totalUsd) || totalUsd <= 0 || !Number.isFinite(targetStablePct)) return null;
  const fromPct = totalUsd * (Math.min(100, Math.max(0, targetStablePct)) / 100);
  const buffer = typeof input.bufferTargetUsd === "number" && Number.isFinite(input.bufferTargetUsd) && input.bufferTargetUsd > 0 ? input.bufferTargetUsd : 0;
  const stableUsd = Math.min(totalUsd, Math.max(fromPct, buffer));
  const bufferFloorApplied = buffer > fromPct;
  const stablePct = (stableUsd / totalUsd) * 100;
  const rwaTarget = input.targetRwaPct;
  if (typeof rwaTarget === "number" && Number.isFinite(rwaTarget) && rwaTarget > 0) {
    // Buffer first; then RWA and crypto share what is left in proportion to their target shares of the whole.
    const cryptoTarget = 100 - Math.min(100, Math.max(0, targetStablePct)) - rwaTarget;
    if (!(cryptoTarget >= 0)) return null; // the three target shares do not fit in 100: no result, never a guess
    const leftUsd = totalUsd - stableUsd;
    const rwaUsd = leftUsd * (rwaTarget / (rwaTarget + cryptoTarget));
    const rwaPct = (rwaUsd / totalUsd) * 100;
    return { stableUsd, cryptoUsd: leftUsd - rwaUsd, stablePct, cryptoPct: 100 - stablePct - rwaPct, bufferFloorApplied, rwaUsd, rwaPct };
  }
  return { stableUsd, cryptoUsd: totalUsd - stableUsd, stablePct, cryptoPct: 100 - stablePct, bufferFloorApplied };
}
