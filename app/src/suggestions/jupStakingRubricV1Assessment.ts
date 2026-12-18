/**
 * jupStakingRubricV1Assessment — the rubric-v1 (12-part) review of JUP staking, and the product owner's decisions on it.
 * A product decision, recorded (2026-12-17).
 *
 * WHAT WAS REVIEWED. Staking the JUP token in Jupiter's governance staking (locked-voter program, vote.jup.ag). NOT
 * JupSOL and NOT Jupiter Lend. Until now the app suggested it ("Stake JUP on Jupiter", Step 24A) on a placeholder
 * approval dated 2023-01-01: it had never been reviewed, and its button opened jup.ag/stake, which stakes SOL.
 * Same pipeline as the Hubble review: researchers, an assembler, two independent checkers; draft 5.70 → 5.62.
 * Every fact and source: wealthsmith-port/tools/vetting-2026-12-17-jup-staking/ (README.md, rows_final.json).
 *
 * RESULT: 5.62 / 10, NOT PASSED (pass mark 7). Not passed in every sensitivity (highest 6.50).
 *
 * THE DECISIONS (Ashot Gyulzatyan, product owner, 2026-12-17, in chat):
 *   1. "Yes, let's remove the suggestion." — the JUP staking card, its selector and its product record are deleted.
 *   2. JUP IN A WALLET IS NOT SUGGESTED FOR SALE. He first wrote "We can suggest to remove it. Why not.", then, the same
 *      day: "actually, let's not tell to sell JUP". So JUP keeps its own owner in productAssetOwnership, which is what
 *      keeps it out of Trim. "we will make tokens vetting separately in the future" — this is a review of STAKING; it
 *      says nothing about the token, and that question is reopened by the token vetting, not here.
 *   3. "Yes show 5.62 on Vetting page." — the score is shown, with the review's own text.
 *   4. "Yes, if user is already staking it we should have actions in the list to add more or withdraw." — in-app actions
 *      for an EXISTING staked position only; never an offer to start (the rule of 2026-12-01).
 *
 * BLOCKER READING. "The audited version cannot be related to the deployed bytecode" is not applied: the gap is priced in
 * the audit score of 4, as on mSOL, Meteora, Raydium and Orca. He was told a strict reading would give no score, that the
 * same approach was used on those rows, and that his answer would settle it for Orca too; decision 3 is that answer.
 */
export const JUP_STAKING_RUBRIC_V1_ASSESSMENT_ID = "jup_staking_rubric_v1_assessment_2026_12_17" as const;

export const JUP_STAKING_ASSESSMENT_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-17",
  ownerWords: [
    "Yes, let's remove the suggestion.",
    "Yes show 5.62 on Vetting page.",
    "Yes, if user is already staking it we should have actions in the list to add more or withdraw.",
    "actually, let's not tell to sell JUP",
    "we will make tokens vetting separately in the future",
  ],
  suggested: false,
  jupSuggestedForTrim: false,
  existingPositionActions: true,
  blockerReading: { blocker: "the audited version cannot be related to the deployed bytecode", applied: false, confirmedByOwner: true },
  vettedOn: "Dec 17, 2026",
} as const;

/** The 12 parts, in the rubric's order (riskGovernance.ts), with rubric V1 weights. */
export const JUP_STAKING_ASSESSMENT_SCORES: Readonly<Record<string, { score: number; weight: number }>> = {
  audit_security: { score: 4, weight: 15 },
  maturity: { score: 7, weight: 8 },
  upgrade_admin_authority: { score: 6, weight: 15 },
  manager_discretion: { score: 4, weight: 12 },
  strategy_complexity: { score: 7, weight: 10 },
  composability_dependency: { score: 6, weight: 8 },
  oracle_risk: { score: 8, weight: 8 },
  liquidity_withdrawal: { score: 5, weight: 12 },
  asset_stablecoin_risk: { score: 5, weight: 5 },
  withdrawal_fee_transparency: { score: 7, weight: 3 },
  operational_dependency_risk: { score: 5, weight: 2 },
  incident_history: { score: 5, weight: 2 },
};

export const JUP_STAKING_ASSESSMENT_OUTCOME = {
  weightedPoints: 562,
  aggregate: 5.62,
  arithmetic: "4×15 + 7×8 + 6×15 + 4×12 + 7×10 + 6×8 + 8×8 + 5×12 + 5×5 + 7×3 + 5×2 + 5×2 = 562 → 5.62",
  minimumThreshold: 7,
  meetsMinimum: false,
  result: "not_passed" as const,
} as const;
