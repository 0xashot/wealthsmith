/**
 * stakingVettingReview20261214 — the December 2026 re-review of the liquid staking rows on the Vetting page, and the
 * three new GROUPED rows for the staking tokens in Sanctum's list. A product decision, recorded.
 *
 * WHY A RE-REVIEW. On Nov 15–16, 2026 the official SPL stake-pool program and both of Sanctum's stake-pool programs
 * were upgraded to the same code, byte for byte the official program@v2.2.0 release (its published build hash,
 * checked on chain 2026-12-14), and the keys that can upgrade them were proven on chain to be Squads multisigs
 * (6 of 10 for the official program, 6 of 11 for Sanctum's two). The August reviews of JitoSOL, bSOL and JupSOL
 * described older code and an "unproven" key, so they were re-done; the three program groups were reviewed the way
 * Kamino Vaults is — the program for the whole group, the per-product parts through its largest token.
 * Every fact and source: wealthsmith-port/tools/vetting-2026-12-14/ (reviews, independent checks, final rows).
 *
 * THE DECISIONS (Ashot Gyulzatyan, product owner, 2026-12-14):
 *   1. "jup sol passes. we can make a rule that only top 2 passes. so here is jito sol and jup sol." — among liquid
 *      staking tokens, only the TWO highest scores pass: JitoSOL (7.08) and JupSOL (7.07). Native SOL staking is not a
 *      token and keeps its own row. A token that reaches 7 but is third or lower does not pass.
 *   2. "for sanctum we can not suggest, but user should be able to manage his position" — a GROUPED row never makes
 *      its tokens something Smith AI suggests, whatever its score (the validator-LST group scored 7.05). Holders of
 *      those tokens get Convert, Add and an exit card (sanctum Part 2).
 *   3. "apply the checkers corrections" — every independent checker's correction is applied, and MANAGER DISCRETION
 *      follows one rule on every row: start at 8 (the withdrawal-fee-increase cap is in the deployed v2.2.0 code; no
 *      manager can reach principal); −1 if the pool's manager is a single plain key, not a proven multisig or program;
 *      −1 if a single plain key spreads stake across several validators.
 */
export const STAKING_VETTING_REVIEW_ID = "staking_vetting_review_2026_12_14" as const;

export const STAKING_VETTING_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-14",
  ownerWords: [
    "jup sol passes. we can make a rule that only top 2 passes. so here is jito sol and jup sol.",
    "for sanctum we can not suggest, but user should be able to manage his position",
    "re-review them apply the checkers corrections",
  ],
  /** Liquid staking tokens that pass: the top two scores. */
  passingLiquidStakingCount: 2,
  groupedRowsNeverSuggested: true,
  vettedOn: "Dec 14, 2026",
} as const;

export type StakingReviewRowKey = "jitosol" | "jupsol" | "bsol" | "stakePoolGroup" | "sanctumMultiGroup" | "sanctumValidatorGroup";

export interface StakingReviewRow {
  protocol: string;
  product: string;
  /** The stake-pool program the row's token(s) run on. */
  program: string;
  /** The token the per-product parts were assessed through (for a grouped row, the group's largest). */
  representative: { symbol: string; mint: string };
  /** For a grouped row: how many of Sanctum's list tokens it stands for. */
  memberCount?: number;
  scores: Readonly<Record<string, number>>;
  aggregate: number;
  result: "passed" | "not_passed";
}

export const STAKING_REVIEW_ROWS: Readonly<Record<StakingReviewRowKey, StakingReviewRow>> = {
  jitosol: {
    protocol: "Jito", product: "JitoSOL liquid staking", program: "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
    representative: { symbol: "JitoSOL", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn" },
    scores: { audit_security: 7, maturity: 8, upgrade_admin_authority: 6, manager_discretion: 8, strategy_complexity: 7, composability_dependency: 6, oracle_risk: 7, liquidity_withdrawal: 8, asset_stablecoin_risk: 8, withdrawal_fee_transparency: 7, operational_dependency_risk: 6, incident_history: 5 },
    aggregate: 7.08, result: "passed",
  },
  jupsol: {
    protocol: "Jupiter", product: "JupSOL liquid staking", program: "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn",
    representative: { symbol: "JupSOL", mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v" },
    scores: { audit_security: 7, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 7, strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7, asset_stablecoin_risk: 8, withdrawal_fee_transparency: 7, operational_dependency_risk: 5, incident_history: 5 },
    aggregate: 7.07, result: "passed",
  },
  bsol: {
    protocol: "BlazeStake", product: "bSOL liquid staking", program: "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
    representative: { symbol: "bSOL", mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1" },
    scores: { audit_security: 7, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 6, strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7, asset_stablecoin_risk: 8, withdrawal_fee_transparency: 4, operational_dependency_risk: 5, incident_history: 5 },
    aggregate: 6.86, result: "not_passed",
  },
  stakePoolGroup: {
    protocol: "SPL Stake Pool", product: "Independent stake-pool LSTs", program: "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
    representative: { symbol: "BNSOL", mint: "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85" },
    memberCount: 31, scores: { audit_security: 7, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 6, strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7, asset_stablecoin_risk: 8, withdrawal_fee_transparency: 5, operational_dependency_risk: 5, incident_history: 4 },
    aggregate: 6.87, result: "not_passed",
  },
  sanctumMultiGroup: {
    protocol: "Sanctum", product: "Multi-validator LSTs", program: "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn",
    representative: { symbol: "definSOL", mint: "DEF1NXSZ8Th9n28hYBayrFtx9bj1EwwTiy3mhHEB9oyA" },
    memberCount: 42, scores: { audit_security: 7, maturity: 6, upgrade_admin_authority: 7, manager_discretion: 7, strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 6, asset_stablecoin_risk: 8, withdrawal_fee_transparency: 5, operational_dependency_risk: 6, incident_history: 5 },
    aggregate: 6.83, result: "not_passed",
  },
  sanctumValidatorGroup: {
    protocol: "Sanctum", product: "Validator LSTs", program: "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY",
    representative: { symbol: "dfdvSOL", mint: "sctmB7GPi5L2Q5G9tUSzXvhZ4YiDMEGcRov9KfArQpx" },
    memberCount: 165, scores: { audit_security: 7, maturity: 6, upgrade_admin_authority: 7, manager_discretion: 8, strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7, asset_stablecoin_risk: 8, withdrawal_fee_transparency: 5, operational_dependency_risk: 5, incident_history: 5 },
    aggregate: 7.05, result: "not_passed",
  },
};

/** PURE. The liquid staking rows that pass: the top `passingLiquidStakingCount` single-product rows by score (grouped rows never pass). */
export function passingLiquidStakingRows(): StakingReviewRowKey[] {
  const single = (Object.keys(STAKING_REVIEW_ROWS) as StakingReviewRowKey[]).filter((k) => STAKING_REVIEW_ROWS[k].memberCount === undefined);
  return single
    .sort((a, b) => STAKING_REVIEW_ROWS[b].aggregate - STAKING_REVIEW_ROWS[a].aggregate)
    .slice(0, STAKING_VETTING_DECISION.passingLiquidStakingCount);
}
