/**
 * contributionAllocationSplit — "maintain / restore the recommended allocation" contribution planner.
 *
 * When the Safety Buffer is funded, the monthly contribution is deployed to keep the portfolio at its
 * recommended crypto/stable target — NOT dumped entirely into one asset. This computes, in order:
 *
 *   1. the STABLE vs CRYPTO split (how much of the contribution restores the crypto/stable target), and
 *   2. within the crypto portion, a per-asset split across the ELIGIBLE growth assets (below), via the
 *      versioned `growth_target_suballocation_v1` policy (risk-tiered weights).
 *
 * WHICH ASSETS ARE ELIGIBLE (Ashot, 2026-12-07) — four, each decided on its own:
 *   SOL   always eligible (bought in-app, via Jupiter or Raydium);
 *   USDC  always eligible (held as USDC);
 *   BTC   only if the user added it by hand to the portfolio (External Holdings);
 *   ETH   only if the user added it by hand to the portfolio.
 * So: nothing added → SOL and USDC; BTC added → SOL, USDC, BTC; ETH added → SOL, USDC, ETH; both → all four.
 * SOL does not have to be held already, and holding wrapped BTC / ETH in the wallet does not make them eligible.
 *
 * THE LEGS ALWAYS TOTAL THE CONTRIBUTION — as shown, not only before rounding: amounts are whole dollars (cents
 * when the contribution itself has cents), rounded so they add up exactly ($316 + $684, never $317 + $684).
 *
 * Scope note: the crypto bucket is measured as `total − stable` (all non-stable value), the SAME
 * denominator the "Current vs Recommended Allocation" card uses — so the split is always consistent
 * with that card.
 *
 * Pure math only: it computes dollar amounts per asset. It selects no funding source, moves no funds,
 * requests no signature, and generates no card here. Fails closed (returns null) on invalid input.
 */
import { buildGrowthSubAllocation, type GrowthSubAllocationTargetId } from "./growthTargetSubAllocationPolicy";

/** Minimum per-leg contribution shown as a card — matches the existing DCA $50 floor. */
export const CONTRIBUTION_SPLIT_MIN_LEG_USD = 50;

/** The growth assets that are eligible only when the user added them by hand. */
export const DCA_MANUAL_ONLY_TARGET_IDS = ["btc", "eth"] as const;

/**
 * PURE. The growth assets a DCA may buy: SOL always; BTC and ETH each only if it was added by hand — one asset's
 * eligibility never depends on another's. `manuallyAddedSymbols`: the symbols of the manually added holdings
 * ("BTC", "eth", …); anything else in the list is ignored. USDC, the stable leg, is always eligible and is not
 * listed here. Order: SOL, BTC, ETH.
 */
export function dcaEligibleGrowthTargetIds(manuallyAddedSymbols: readonly string[]): GrowthSubAllocationTargetId[] {
  const added = new Set(manuallyAddedSymbols.map((s) => String(s).trim().toLowerCase()));
  return ["sol", ...DCA_MANUAL_ONLY_TARGET_IDS.filter((id) => added.has(id))];
}

/**
 * PURE. Amounts rounded to `unit` (1 = whole dollars, 0.01 = cents) so that they total `total` EXACTLY: every
 * amount is rounded down, and the units left over go one each to the largest fractions (a tie goes to the larger
 * amount, then to the earlier one). The order of `amounts` is kept.
 */
export function roundToExactTotal(amounts: readonly number[], total: number, unit: number): number[] {
  const units = Math.round(total / unit);
  const exact = amounts.map((a) => a / unit);
  const floors = exact.map((x) => Math.floor(x + 1e-9));
  let left = units - floors.reduce((s, n) => s + n, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - floors[i], size: x }))
    .sort((a, b) => (Math.abs(b.frac - a.frac) > 1e-9 ? b.frac - a.frac : Math.abs(b.size - a.size) > 1e-9 ? b.size - a.size : a.i - b.i));
  for (const o of order) {
    if (left <= 0) break;
    floors[o.i] += 1;
    left -= 1;
  }
  const decimals = unit >= 1 ? 0 : 2;
  return floors.map((n) => Number((n * unit).toFixed(decimals)));
}

/** Stable destination + the growth assets a contribution can be split across. */
export type ContributionLegTargetId = "usdc" | GrowthSubAllocationTargetId | GoldPlanLegId;

/**
 * RWA TARGET, STAGE 5 (2026-12-24) — the gold part of a contribution (PAXG). It is neither crypto nor stables: it comes
 * off the top, and only what is left is split by this file (goldPlanPolicy.ts, `splitWithGoldPart`). Only a user with an
 * RWA target ever has one; `computeContributionAllocationSplit` below never makes it.
 */
export type GoldPlanLegId = "paxg";

export interface ContributionLeg {
  targetId: ContributionLegTargetId;
  /** Dollar amount of the contribution for this asset. */
  usd: number;
  /** True when this leg is at/above the per-leg minimum (→ render a card). */
  applies: boolean;
}

export interface ContributionAllocationSplit {
  /** Total portfolio value (USD) — for the modal's current/after allocation percentages. */
  totalUsd: number;
  /** Current stable exposure (USD) — for the modal's allocation percentages. */
  stableUsd: number;
  /** Total contribution being allocated (USD). All legs always total this. */
  contributionUsd: number;
  /** Every leg (stable + per growth asset), largest first. Totals `contributionUsd`. */
  legs: ContributionLeg[];
  /** Combined crypto portion across all growth legs. */
  cryptoUsd: number;
  /** Stable leg (USDC). */
  usdcUsd: number;
  /** True when the crypto portion was split across MORE THAN ONE growth asset. */
  growthSubAllocated: boolean;
  /** Target percentages used, for card copy. */
  targetCryptoPct: number;
  targetStablePct: number;
  /** "weekly" / "bi-weekly" / "monthly" / "quarterly" — the word in the cards' copy. Absent: "monthly". */
  cadenceWord?: string;
  /** With a schedule (contributionSchedule): this period's date and the next one, for the review. */
  schedule?: { dueAtMs: number; nextDueAtMs: number };
  /**
   * An OCCASIONAL contribution (occasionalContribution.ts) — no cadence and no schedule; what opened it: USDC that
   * arrived in the wallet, or an amount the user typed. The copy then names no frequency.
   */
  occasionalSource?: "new_usdc" | "manual";
  /**
   * RWA TARGET, STAGE 5 — ONLY for a user with an RWA target: his three shares of the whole portfolio, for the review's
   * words. `targetCryptoPct` / `targetStablePct` above stay the two-way split.
   */
  rwa?: { targetRwaPct: number; portfolioCryptoPct: number; portfolioStablePct: number; /** RWA has reached its target on this read. */ reached: boolean };
}

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Amount for a leg, or 0 when it is not present. */
export function legAmount(split: ContributionAllocationSplit, targetId: ContributionLegTargetId): number {
  return split.legs.find((l) => l.targetId === targetId)?.usd ?? 0;
}

/** True when the leg is present and at/above the per-leg minimum. */
export function legApplies(split: ContributionAllocationSplit, targetId: ContributionLegTargetId): boolean {
  return split.legs.find((l) => l.targetId === targetId)?.applies === true;
}

/**
 * Drop legs below the per-leg minimum and redistribute their money proportionally across the legs that
 * survive, so the shown amounts always total the full contribution. When nothing clears the minimum the
 * whole contribution goes to the single largest leg (never a scatter of unactionable amounts).
 */
function applyMinimum(raw: { targetId: ContributionLegTargetId; usd: number }[], contributionUsd: number): ContributionLeg[] {
  const positive = raw.filter((l) => l.usd > 0);
  if (positive.length === 0) return [];

  const kept = positive.filter((l) => l.usd >= CONTRIBUTION_SPLIT_MIN_LEG_USD);
  if (kept.length === 0) {
    // Nothing clears the floor — put everything into the largest single destination.
    const largest = positive.reduce((a, b) => (b.usd > a.usd ? b : a));
    return [{ targetId: largest.targetId, usd: contributionUsd, applies: contributionUsd >= CONTRIBUTION_SPLIT_MIN_LEG_USD }];
  }

  // Redistribute the dropped amount across survivors, proportional to their own size. Survivors are
  // already at/above the minimum, so a single pass is enough — this can only make them larger.
  const keptTotal = kept.reduce((s, l) => s + l.usd, 0);
  // Whole dollars (cents when the contribution has cents), rounded so the legs total the contribution exactly.
  const unit = Number.isInteger(contributionUsd) ? 1 : 0.01;
  const rounded = roundToExactTotal(kept.map((l) => (l.usd / keptTotal) * contributionUsd), contributionUsd, unit);
  const legs: ContributionLeg[] = kept.map((l, i) => ({ targetId: l.targetId, usd: rounded[i], applies: true }));
  return legs.sort((a, b) => b.usd - a.usd);
}

/**
 * Split `monthlyContributionUsd` across USDC and the held growth assets so the post-contribution
 * portfolio moves toward `targetCryptoPct`, and the crypto portion respects the user's risk-tiered
 * sub-allocation. Returns null on invalid input (fails closed → no split cards).
 */
export function computeContributionAllocationSplit(args: {
  totalUsd: number;
  stableUsd: number;
  monthlyContributionUsd: number;
  targetCryptoPct: number;
  /**
   * The growth assets the user added by hand ("btc", "eth") — see dcaEligibleGrowthTargetIds. SOL is ALWAYS
   * eligible and is added here whether or not it is listed, so no caller can leave it out. With more than one
   * eligible asset the crypto portion is split by the versioned sub-allocation policy; with SOL alone it all
   * goes to SOL. (The name is historical: before 2026-12-07 this was "the growth assets held".)
   */
  heldGrowthTargetIds?: readonly string[];
  /** Saved risk tolerance — required to split across multiple growth assets. */
  riskLevel?: string | null;
}): ContributionAllocationSplit | null {
  const { totalUsd: P, stableUsd: Vs, monthlyContributionUsd: C, targetCryptoPct: tC } = args;
  if (!finite(P) || !finite(Vs) || !finite(C) || !finite(tC)) return null;
  if (!(P > 0) || !(Vs >= 0) || Vs > P || !(C > 0) || tC < 0 || tC > 100) return null;

  const cryptoBucketUsd = P - Vs; // all non-stable value (allocation-card scope)
  const postTotal = P + C;
  // Crypto portion that brings the bucket to its target with the new money, clamped to [0, C].
  const cryptoUsd = Math.min(Math.max((tC / 100) * postTotal - cryptoBucketUsd, 0), C);
  const usdcUsd = C - cryptoUsd; // remainder → stables; the two always total C exactly

  // Split the crypto portion across the ELIGIBLE growth assets (risk-tiered): SOL always, BTC / ETH when added by
  // hand. SOL alone (or an unusable risk level) keeps the whole crypto portion on SOL.
  const held = dcaEligibleGrowthTargetIds(args.heldGrowthTargetIds ?? []);
  const sub = buildGrowthSubAllocation({ growthBucketPct: 100, riskLevel: args.riskLevel ?? null, heldTargetIds: held });

  const rawGrowth: { targetId: ContributionLegTargetId; usd: number }[] = [];
  if (cryptoUsd > 0) {
    if (sub.status === "configured") {
      for (const id of sub.participatingTargetIds) {
        rawGrowth.push({ targetId: id, usd: ((sub.sharePctByInvestmentTargetId[id] as number) / 100) * cryptoUsd });
      }
    } else {
      // SOL is the only eligible growth asset — or the risk level is unusable, and no split is invented: SOL.
      rawGrowth.push({ targetId: "sol", usd: cryptoUsd });
    }
  }

  const legs = applyMinimum([...rawGrowth, { targetId: "usdc", usd: usdcUsd }], C);
  const growthLegCount = legs.filter((l) => l.targetId !== "usdc").length;

  return {
    totalUsd: P,
    stableUsd: Vs,
    contributionUsd: C,
    legs,
    cryptoUsd,
    usdcUsd,
    growthSubAllocated: growthLegCount > 1,
    targetCryptoPct: tC,
    targetStablePct: 100 - tC,
  };
}
