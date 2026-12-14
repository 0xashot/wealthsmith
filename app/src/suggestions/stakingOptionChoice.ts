/**
 * stakingOptionChoice — WHICH WAY TO STAKE idle SOL: native staking with the approved validator, or JitoSOL.
 *
 * PRODUCT DECISION (2026-12-11, the product owner). The staking suggestion does not offer an "or": it suggests the
 * one best option, "which is combination of Security and APY". Of the rules shown, the product owner chose
 * "APY × score (Recommended)":
 *
 *     value = live APY × (vetting score / 10)
 *
 * — the expected yield discounted by how safe the option was judged. The highest value is suggested; a tie goes to
 * the higher score. Only options that PASSED vetting compete (native staking 8.19, JitoSOL 7.16 — the two passed SOL
 * options; mSOL, bSOL and JupSOL did not pass), and only with a LIVE rate our server read: an option without one is
 * not compared, never given a recorded or assumed rate. With neither rate there is no choice (the caller keeps its
 * no-rate path).
 *
 * At equal scores the rule is plain APY; at the current scores JitoSOL is suggested only when its APY is at least
 * 8.19 / 7.16 ≈ 1.144× native's (with native at 4.99%, JitoSOL needed ≥ 5.71%; at 7.08 since 2026-12-14 the factor is ≈ 1.157).
 *
 * AMENDED 2026-12-14 (stakingVettingReview20261214, Ashot: "jup sol passes … only top 2 passes"): the December re-review
 * gives JitoSOL 7.08 and JupSOL 7.07, the two liquid staking tokens that pass, so JupSOL now competes too — the same
 * rule, three options. The scores come from that record, never written in twice.
 * PURE: no fetching. The engine calls it on every read with that read's live figures, so the choice follows the
 * market. The scores are the recorded aggregates (stakingOptionChoice.fixtures pins them to the rubric files).
 */
import { STAKING_APY_SANITY_RANGE_PCT } from "./marketData/marketDataContracts";
import { STAKING_REVIEW_ROWS } from "./stakingVettingReview20261214";

export type StakingOptionId = "native" | "jitosol" | "jupsol";

export const STAKING_OPTION_CHOICE_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-11",
  ownerWords: ["we should suggest the best option - which is combination of Security and AY", "APY × score (Recommended)"],
  rule: "apy_times_score" as const,
  tieBreak: "higher_score" as const,
};

/** The recorded vetting aggregates (out of 10) of the options that passed. */
export const STAKING_OPTION_SCORES: Readonly<Record<StakingOptionId, number>> = {
  native: 8.19,
  jitosol: STAKING_REVIEW_ROWS.jitosol.aggregate,
  jupsol: STAKING_REVIEW_ROWS.jupsol.aggregate,
};

export interface RankedStakingOption {
  id: StakingOptionId;
  apyPct: number;
  score: number;
  /** apyPct × score / 10. */
  value: number;
}

export interface StakingOptionChoice {
  /** The option to suggest, or null when no option has a live rate. */
  chosen: StakingOptionId | null;
  /** The options that had a live rate, best first. */
  ranked: RankedStakingOption[];
}

/** A rate is usable when it is a finite number inside the staking sanity range; anything else is "no live rate". */
export function usableStakingApy(apyPct: number | null | undefined): number | null {
  return typeof apyPct === "number" && Number.isFinite(apyPct) && apyPct >= STAKING_APY_SANITY_RANGE_PCT.min && apyPct <= STAKING_APY_SANITY_RANGE_PCT.max ? apyPct : null;
}

/** PURE. The best staking option for these live rates. */
export function chooseStakingOption(apys: Readonly<Partial<Record<StakingOptionId, number | null | undefined>>>): StakingOptionChoice {
  const ranked: RankedStakingOption[] = [];
  for (const id of ["native", "jitosol", "jupsol"] as const) {
    const apyPct = usableStakingApy(apys[id]);
    if (apyPct == null) continue;
    const score = STAKING_OPTION_SCORES[id];
    ranked.push({ id, apyPct, score, value: (apyPct * score) / 10 });
  }
  ranked.sort((a, b) => b.value - a.value || b.score - a.score);
  return { chosen: ranked[0]?.id ?? null, ranked };
}

/** The APY JitoSOL needs to be suggested over native staking at this native APY (ties go to native). */
export function jitosolBreakEvenApyPct(nativeApyPct: number): number {
  return (nativeApyPct * STAKING_OPTION_SCORES.native) / STAKING_OPTION_SCORES.jitosol;
}
