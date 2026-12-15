/**
 * hubbleRubricV1Assessment — the rubric-v1 (12-part) review of Hubble's USDH borrowing, and the product owner's decision on
 * how it is shown. A product decision, recorded (2026-12-15).
 *
 * WHAT WAS REVIEWED. Hubble Protocol's borrowing program (HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T), assessed through
 * its main market (YSp9bJpQom2HA7VThxYZX9pNwrcBH88NBcBNWs5yskR, of three). Before this review Hubble was "not_assessed"
 * (hubbleDecision, 2026-12-14). Same pipeline as the 2026-12-14 staking review: three researchers drafted the scores, an
 * assembler reconciled them, two independent checkers re-verified facts and scoring; every correction that held up was
 * applied (draft 4.12 → 4.05: maturity 4 → 5, upgrade_admin_authority 5 → 4). Every fact and source:
 * wealthsmith-port/tools/vetting-2026-12-15-hubble/ (README.md, rows_final.json).
 *
 * RESULT: 4.05 / 10, NOT PASSED (pass mark 7). Weights: rubric V1, the one 12-part profile (riskGovernance.ts); there is
 * no separate lending or borrowing profile.
 *   3×15 + 5×8 + 4×15 + 3×12 + 4×10 + 4×8 + 4×8 + 6×12 + 4×5 + 4×3 + 4×2 + 4×2 = 405 → 4.05
 * Sensitivities (all not passed): maturity 6 → 4.13; oracle 3 if Sollet BTC deposits are open → 3.97; incidents 3 if FTX
 * bad debt is confirmed → 4.03.
 *
 * MANDATORY BLOCKERS APPLY. riskGovernance.ts lists two audit_security blockers — "no audit covers the deployed program"
 * and "the audited version cannot be related to the deployed bytecode" — and both apply (the 2024-08-14 binary postdates
 * every borrowing audit, the newest 2022-04-14; the source is private; the program is not build-verified). Under the
 * rubric's gate order a blocker means "no score". The outcome (not passed) is the same either way.
 *
 * THE DECISION (Ashot Gyulzatyan, product owner, 2026-12-15, in chat: "show 4.05, wording approved"):
 *   1. The Vetting row SHOWS the score, 4.05, Not passed — not a "blocked" state. This follows the Jupiter Lend precedent
 *      (jupiterLendUsdcProvisionalAssessment: blockers on binary verification, shown as 4.22 not passed). It is a
 *      precedent-based display choice, NOT a blocker-free result.
 *   2. The wording is approved: the Vetting reason, the 12 "why" / "what holds it back" texts (vettingScoreDetails) and
 *      the exit card's Safety review tooltip (approvedCopy HUBBLE_EXIT_SAFETY_TOOLTIP), all verbatim from rows_final.json.
 *   3. Hubble's exit card (hubbleExitSuggestion) shows "4.05 / 10" · "Not passed" instead of "Not reviewed".
 *   Not passed: Smith AI never suggests adding to Hubble or borrowing on it; it may suggest the exit (rule of 2026-12-01).
 *
 * SEPARATION OF DUTIES: the scores were drafted and checked by automated researchers and checkers; the product owner made
 * the display decision. This approves nothing and enables no transaction.
 */
export const HUBBLE_RUBRIC_V1_ASSESSMENT_ID = "hubble_rubric_v1_assessment_2026_12_15" as const;
export const HUBBLE_ASSESSMENT_APPROVES_ANYTHING = false;
export const HUBBLE_ASSESSMENT_ENABLES_TRANSACTIONS = false;

export const HUBBLE_ASSESSMENT_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-15",
  ownerWords: "show 4.05, wording approved",
  /** The row shows the number, not a blocked state (the Jupiter Lend precedent). */
  display: "score_shown_not_passed" as const,
  blockersApply: true,
  appliedBlockers: [
    "no audit covers the deployed program",
    "the audited version cannot be related to the deployed bytecode",
  ] as const,
  precedent: "jupiter_lend_usdc_provisional_assessment_v1" as const,
  wordingApproved: true,
  vettedOn: "Dec 15, 2026",
} as const;

export const HUBBLE_ASSESSMENT_BINDING = {
  protocolId: "hubble",
  protocol: "Hubble",
  product: "USDH borrowing",
  program: "HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T",
  representativeMarket: "YSp9bJpQom2HA7VThxYZX9pNwrcBH88NBcBNWs5yskR",
  stablecoinMint: "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX",
  lastProgramDeploy: "2024-08-14",
  evidenceReadAt: "2026-12-15",
} as const;

/** The 12 parts, in the rubric's order (riskGovernance.ts), with rubric V1 weights. */
export const HUBBLE_ASSESSMENT_SCORES: Readonly<Record<string, { score: number; weight: number }>> = {
  audit_security: { score: 3, weight: 15 },
  maturity: { score: 5, weight: 8 },
  upgrade_admin_authority: { score: 4, weight: 15 },
  manager_discretion: { score: 3, weight: 12 },
  strategy_complexity: { score: 4, weight: 10 },
  composability_dependency: { score: 4, weight: 8 },
  oracle_risk: { score: 4, weight: 8 },
  liquidity_withdrawal: { score: 6, weight: 12 },
  asset_stablecoin_risk: { score: 4, weight: 5 },
  withdrawal_fee_transparency: { score: 4, weight: 3 },
  operational_dependency_risk: { score: 4, weight: 2 },
  incident_history: { score: 4, weight: 2 },
};

export const HUBBLE_ASSESSMENT_OUTCOME = {
  weightedPoints: 405,
  totalWeight: 100,
  aggregate: 4.05,
  arithmetic: "3×15 + 5×8 + 4×15 + 3×12 + 4×10 + 4×8 + 4×8 + 6×12 + 4×5 + 4×3 + 4×2 + 4×2 = 405 → 4.05",
  minimumThreshold: 7,
  meetsMinimum: false,
  result: "not_passed" as const,
  /** "none_present" would be wrong: the two audit blockers apply; the number is shown by decision (above). */
  mandatoryBlockerResult: "present_score_shown_by_decision" as const,
  draftAggregate: 4.12,
  sensitivities: { maturity6: 4.13, oracle3: 3.97, incidents3: 4.03, oracle3incidents3: 3.95 },
} as const;
