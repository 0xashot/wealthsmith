/**
 * vettingState — canonical content for the Trust → Vetting page: the Security-
 * scores matrix with the REAL recorded outcome for every protocol and product
 * WealthSmith has vetted. Rows are sorted by protocol name.
 *
 * USER-FACING NUMBERS BY EXPLICIT PRODUCT DECISION — see
 * suggestions/riskScoreExposurePolicy.ts → VETTING_SECURITY_SCORE_EXCEPTION
 * (product owner, 2026-08-11). This page is the ONLY surface allowed to show
 * them, always under the label "Security score", never "risk score".
 *
 * Every number is copied verbatim from the recorded assessments:
 *   K-Lend        — klendDirectUsdcAutomatedAssessment (aggregate 5.93)
 *   Steakhouse    — steakhouseAutomatedAssessment (aggregate 5.37)
 *   Jupiter Lend  — jupiterLendUsdcProvisionalAssessment + the incident-history
 *                   amendment that completes it (4.22, not passed)
 *   INF           — infRubricV1AutomatedAssessment (6.02, not passed on review)
 *   mSOL          — msolRubricV1AutomatedAssessment (6.34, not passed on review)
 *   JupSOL        — re-reviewed 2026-12-14 (stakingVettingReview20261214: 7.07, passed — top two)
 *   bSOL          — re-reviewed 2026-12-14 (stakingVettingReview20261214: 6.86, not passed)
 *   JitoSOL       — re-reviewed 2026-12-14 (stakingVettingReview20261214: 7.08, passed — top two;
 *                   Aug 11 7.16 and the original beta approval 7.75 remain on record)
 *   Sanctum list  — three GROUPED rows, like Kamino Vaults (stakingVettingReview20261214, 2026-12-14):
 *                   Validator LSTs 7.05, Multi-validator LSTs 6.83, SPL Stake Pool independent LSTs 6.87.
 *                   Never passed and never suggested (Ashot, 2026-12-14).
 *   Meteora       — meteoraRubricV1AutomatedAssessment (5.83, not passed on review)
 *   Orca          — orcaRubricV1AutomatedAssessment (6.71, not passed on review)
 *                   AMENDED 2026-12-15: re-reviewed after the 2026-10-15 program upgrade — still 6.71, not passed
 *                   (audit 7 → 6, upgrade authority 6 → 7); wording approved 2026-12-15
 *   Raydium       — raydiumRubricV1AutomatedAssessment (6.03, not passed on review)
 *   Native staking — nativeStakingRubricV1AutomatedAssessment (8.19, passed on review)
 *   Hubble        — hubbleRubricV1Assessment (USDH borrowing, 2026-12-15: 4.05, not passed; the audit blockers apply,
 *                   the score is shown by decision, like Jupiter Lend)
 *   JUP staking   — jupStakingRubricV1Assessment (2026-12-17: 5.62, not passed)
 *   PAXG          — paxgTokenRubricAssessment (2026-12-28: 4.80 on the 6-part TOKEN rubric, under the pass mark; passed by
 *                   the owner's ruling; shown only while the gold class is on)
 * Results mirror the recorded governance conclusions (approvals, signoffs,
 * reviews). Update this file whenever a governance record changes; it is
 * display copy, not a live read — the page imports no scoring module.
 *
 * The full irregular-case context (category-floor approval, unknown dimension,
 * reopen conditions) lives in each assessment module's decision record; the page
 * shows the score reasoning through the drawer's per-dimension details.
 */

import { isGoldClassEnabled } from "../wallet/goldClass";

export const VETTING_TITLE = "Vetting";
export const VETTING_DESCRIPTION =
  "Every protocol and product WealthSmith may recommend goes through an evidence-based security review. Here you can see our current assessment, the security score we recorded, and whether we consider the product suitable for WealthSmith recommendations.";

/** The recorded governance outcome. Kept in the data as the canonical record —
 *  deliberately NOT rendered anywhere on the page. */
export type VettingStatus = "passed" | "not_passed" | "in_review" | "not_vetted";

/* ---------- Security scores (per-dimension matrix) ---------- */

/** Accessible name for the table + section — no visible heading is rendered. */
export const VETTING_SCORES_TITLE = "Security scores";

/** The current 12-dimension rubric — column order, labels, weights (internal),
 *  and the plain-language explanation behind each header's info icon. */
export const SECURITY_SCORE_DIMENSIONS: readonly { id: string; label: string; weight: number; info?: string }[] = [
  {
    id: "audit_security", label: "Audits", weight: 15,
    info: "Whether the exact program running on-chain has credible, independent security audits — and whether the deployed code can be tied to what was audited.",
  },
  {
    id: "maturity", label: "Maturity", weight: 8,
    info: "How long the product has been live in production and trusted with funds.",
  },
  {
    id: "upgrade_admin_authority", label: "Admin authority", weight: 15,
    info: "Who can upgrade or reconfigure the program, and what limits — like multisigs and timelocks — constrain them.",
  },
  {
    id: "manager_discretion", label: "Manager discretion", weight: 12,
    info: "How much freedom a manager has to redirect or reallocate user funds without notice.",
  },
  {
    id: "strategy_complexity", label: "Complexity", weight: 10,
    info: "How many moving parts the strategy has. Simpler strategies have fewer ways to fail.",
  },
  {
    id: "composability_dependency", label: "Dependencies", weight: 8,
    info: "How many other programs and protocols the product relies on to work correctly.",
  },
  {
    id: "oracle_risk", label: "Oracles", weight: 8,
    info: "Where the product gets its prices, and how it protects against stale or manipulated data.",
  },
  {
    id: "liquidity_withdrawal", label: "Liquidity", weight: 12,
    info: "Whether funds can be withdrawn on demand, and what an exit depends on.",
  },
  {
    id: "asset_stablecoin_risk", label: "Asset exposure", weight: 5,
    info: "The risk of the underlying asset itself — for example, whether a stablecoin can hold its peg.",
  },
  {
    id: "withdrawal_fee_transparency", label: "Fees", weight: 3,
    info: "Whether every fee and withdrawal cost is clearly disclosed up front.",
  },
  {
    id: "operational_dependency_risk", label: "Operations", weight: 2,
    info: "How much the product depends on off-chain operators, data feeds, and infrastructure.",
  },
  {
    id: "incident_history", label: "Incidents", weight: 2,
    info: "Past exploits, outages, or losses — and whether that history could be verified from primary sources.",
  },
];

/** The six parts of the TOKEN rubric (shape approved 2026-12-22), for a token rather than a protocol's product.
 *  Labels and explanations: APPROVED by Ashot (2026-12-28). */
export const TOKEN_SCORE_DIMENSIONS: readonly { id: string; label: string; weight: number; info?: string }[] = [
  { id: "backing", label: "Backing", weight: 25, info: "What stands behind one token, and whether a holder can get to it." },
  { id: "keys", label: "Keys", weight: 20, info: "Who can create, freeze, move or change the token, and how well those powers are held." },
  { id: "selling", label: "Selling", weight: 20, info: "Whether you can buy and sell near the fair price at ordinary sizes." },
  { id: "price_tracking", label: "Price tracking", weight: 10, info: "Whether the token’s price follows what it claims to be worth." },
  { id: "code", label: "Code", weight: 10, info: "How well the programs that create and move the token have been checked." },
  { id: "record", label: "Record", weight: 15, info: "How long the token has worked on Solana, and whether we can keep checking it." },
];

export interface SecurityScoreRow {
  /** Which rubric scored the row: absent = the 12-part product rubric; "token" = the 6-part token rubric. */
  rubric?: "token";
  protocol: string;
  icon: string;
  /** The exact product that was vetted — vetting is per product, not per brand. */
  product: string;
  /** Per-dimension numbers; "?" = could not be established; absent = not scored. */
  scores: Partial<Record<string, number | "?">>;
  /** The recorded aggregate ("7.75", "4.12–4.32") or "—" when nothing was assessed. */
  total: string;
  result: VettingStatus;
  /** The recorded assessment/approval date ("Jul 18, 2026"); "—" when nothing was assessed.
   *  Sources: governance approval timestamps, assessment cutoffs, evidence-confirmation
   *  dates — the same modules the scores come from. */
  vettedOn: string;
  /** Shown in a hover popover on the Result badge — the main recorded reason for the outcome. */
  resultReason?: string;
}

/** Sorted by protocol name (then product) — display order is alphabetical, never a ranking. */
export const VETTING_SCORE_ROWS: readonly SecurityScoreRow[] = [
  {
    // Re-reviewed 2026-12-14 (stakingVettingReview20261214): program now official v2.2.0, upgrade multisig proven;
    // Manager discretion by the one rule (single-key manager and staker). 6.95 → 6.86, not passed.
    protocol: "BlazeStake", icon: "blazestake", product: "bSOL liquid staking",
    scores: {
      audit_security: 7, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 6,
      strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 4, operational_dependency_risk: 5, incident_history: 5,
    },
    total: "6.86", result: "not_passed", vettedOn: "Dec 14, 2026",
    resultReason:
      "BlazeStake falls short of our vetting standard because a single key can raise the pool’s fee to 100% of staking rewards and change deposit fees immediately. The pool takes 5% of staking rewards, while its fee page lists 0%. Software upgrades require approval from 6 of 10 signers and can take effect as soon as they’re approved.",
  },
  {
    // Reviewed 2026-12-15 (hubbleRubricV1Assessment): rubric V1, 4.05, not passed. The two audit blockers apply; the
    // score is SHOWN, not a blocked state, by the product owner's decision (2026-12-15: "show 4.05, wording approved"),
    // following the Jupiter Lend precedent (4.22, not passed). Reason verbatim from the review's rows_final.json.
    protocol: "Hubble", icon: "hubble", product: "USDH borrowing",
    scores: {
      audit_security: 3, maturity: 5, upgrade_admin_authority: 4, manager_discretion: 3,
      strategy_complexity: 4, composability_dependency: 4, oracle_risk: 4, liquidity_withdrawal: 6,
      asset_stablecoin_risk: 4, withdrawal_fee_transparency: 4, operational_dependency_risk: 4, incident_history: 4,
    },
    total: "4.05", result: "not_passed", vettedOn: "Dec 15, 2026",
    resultReason:
      "Hubble’s USDH borrowing scored 4.05 in our 12-part review, well below the 7 pass mark. Its four audits date from 2021–2022, while the code running today was last changed in August 2024, is not public, and could not be matched to anything an auditor reviewed. A small council, whose members we could not identify, can change the terms of existing loans with no waiting period; in December 2024 it set the main market’s yearly fee to 15%. The value locked in Hubble has fallen about 97% since its 2022 peak, its documentation site is offline, and we found no public word on who maintains it. Repaying and withdrawing still work: we decoded a full exit made on November 21, 2026.",
  },
  {
    // Re-reviewed 2026-12-14 (stakingVettingReview20261214): 7.16 → 7.08. Passed — one of the top two liquid
    // staking tokens (Ashot, 2026-12-14: "only top 2 passes").
    protocol: "Jito", icon: "jito", product: "JitoSOL liquid staking",
    scores: {
      audit_security: 7, maturity: 8, upgrade_admin_authority: 6, manager_discretion: 8,
      strategy_complexity: 7, composability_dependency: 6, oracle_risk: 7, liquidity_withdrawal: 8,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 7, operational_dependency_risk: 6, incident_history: 5,
    },
    total: "7.08", result: "passed", vettedOn: "Dec 14, 2026",
    resultReason:
      "JitoSOL meets our vetting standard. The pool’s fees match what Jito publishes, and a quote at the time of review put a $7.6 million sale within 1% of the value of the SOL backing it.\n\nJito can update its add-on software immediately with approval from 4 of 7 signers. If you deposit an existing stake account, there’s a 10-hour hold before you can use the JitoSOL from that deposit.",
  },
  {
    // Reviewed 2026-12-17 (jupStakingRubricV1Assessment): rubric V1, 5.62, not passed; shown by the product owner's
    // decision ("Yes show 5.62 on Vetting page"). Reason verbatim from the review's rows_final.json.
    protocol: "Jupiter", icon: "jupiter", product: "JUP staking",
    scores: {
      audit_security: 4, maturity: 7, upgrade_admin_authority: 6, manager_discretion: 4,
      strategy_complexity: 7, composability_dependency: 6, oracle_risk: 8, liquidity_withdrawal: 5,
      asset_stablecoin_risk: 5, withdrawal_fee_transparency: 7, operational_dependency_risk: 5, incident_history: 5,
    },
    total: "5.62", result: "not_passed", vettedOn: "Dec 17, 2026",
    resultReason:
      "JUP staking scored 5.62 in our 12-part review, below the 7 pass mark. The only published audit we found dates from March 2024. A feature that moves users’ JUP was added after it, and we couldn’t confirm that the code running today matches the public source. Getting your JUP back takes 7 days with no early exit. Any 4 of 7 signers can replace the program itself with no delay. By the public code, any 3 of 6 council key holders can also make the 7-day wait longer, immediately, for anyone who hasn’t started unstaking. We couldn’t confirm who these people are. Rewards are paid in JUP, which on December 17, 2026 traded about 90% below its 2024 high, and you have to claim them each quarter. Jupiter’s pages say 50 million JUP is paid every quarter, but give no end date or total budget. On the positive side, staked JUP is not lent or traded, we found no unstaking fee, and we found no reported exploit or loss of staked JUP.",
  },
  {
    // Re-reviewed 2026-12-14 (stakingVettingReview20261214): its program is now the official v2.2.0 release and its
    // upgrade multisig is proven. 6.77 → 7.07. Passed — one of the top two (Ashot, 2026-12-14: "jup sol passes").
    protocol: "Jupiter", icon: "jupiter", product: "JupSOL liquid staking",
    scores: {
      audit_security: 7, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 7,
      strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 7, operational_dependency_risk: 5, incident_history: 5,
    },
    total: "7.07", result: "passed", vettedOn: "Dec 14, 2026",
    resultReason:
      "JupSOL now meets our vetting standard. It uses Solana’s official stake pool software, and the fees we verified match what Jupiter publishes.\n\nThe main risk is concentration. About 83% of the pool’s stake is with one validator, and a single key controls how stake is spread. Upgrades need approval from 6 of 11 signers and can take effect immediately. No audit covers the current software release in full.",
  },
  {
    protocol: "Jupiter", icon: "jupiter", product: "Jupiter Lend USDC",
    scores: {
      audit_security: 4, maturity: 3, upgrade_admin_authority: 4, manager_discretion: 4,
      strategy_complexity: 5, composability_dependency: 4, oracle_risk: 4, liquidity_withdrawal: 4,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 4, operational_dependency_risk: 3, incident_history: 5,
    },
    total: "4.22", result: "not_passed", vettedOn: "Aug 11, 2026",
    resultReason:
      "The biggest limitation was verification: we could not confirm that the deployed program binaries match publicly available source code. Because that affects our ability to independently examine how the product works, many other areas of the assessment also carry lower confidence.",
  },
  {
    // Display-generalized to "Kamino Vaults": the blocking findings are PROGRAM-LEVEL
    // (the shared kvault layer), assessed via the largest vault (Steakhouse USDC —
    // steakhouseAutomatedAssessment). Footnote g records the basis.
    protocol: "Kamino", icon: "kamino", product: "Kamino Vaults",
    scores: {
      audit_security: 5, maturity: 4, upgrade_admin_authority: 7, manager_discretion: 4,
      strategy_complexity: 5, composability_dependency: 5, oracle_risk: 6, liquidity_withdrawal: 5,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 7, operational_dependency_risk: 5, incident_history: 4,
    },
    total: "5.37", result: "not_passed", vettedOn: "Jul 16, 2026",
    resultReason:
      "The main concerns were an unaudited component that can move user funds, a single administrator key with no timelock controlling how the vault allocates assets, and a withdrawal design that does not maintain a dedicated liquidity buffer.",
  },
  {
    protocol: "Kamino", icon: "kamino", product: "SOL/BTC Market",
    scores: {
      audit_security: 6, maturity: 4, upgrade_admin_authority: 7, manager_discretion: 5,
      strategy_complexity: 6, composability_dependency: 6, oracle_risk: 5, liquidity_withdrawal: 6,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 8, operational_dependency_risk: 6, incident_history: 5,
    },
    total: "5.93", result: "passed", vettedOn: "Jul 18, 2026",
    resultReason:
      "Unlike the other products, we assessed it specifically as a direct USDC lending destination rather than against the broader standard used for vaults and staking products. The review covered the exact USDC reserve, its lending mechanics, controls, liquidity, and risk evidence, followed by a separate human risk review. It is currently the USDC lending destination WealthSmith uses for excess USDC.",
  },
  {
    // Rubric-v1 assessment + product-owner verdict (msolRubricV1AutomatedAssessment,
    // 2026-08-11) — replaces the retired draft-rubric score (7.40).
    protocol: "Marinade", icon: "marinade", product: "mSOL liquid staking",
    scores: {
      audit_security: 6, maturity: 7, upgrade_admin_authority: 6, manager_discretion: 6,
      strategy_complexity: 6, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 6,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 8, operational_dependency_risk: 5, incident_history: 4,
    },
    total: "6.34", result: "not_passed", vettedOn: "Aug 11, 2026",
    resultReason:
      "The main concerns were a confirmed delegation bug that resulted in about 37,000 SOL of missed staking rewards without a published postmortem, and weaker exit liquidity at larger sizes — our 50,000 mSOL test found no viable market route. Its documented 0% fee on staking rewards matched the on-chain configuration.",
  },
  {
    // Rubric-v1 assessment + product-owner verdict (meteoraRubricV1AutomatedAssessment,
    // 2026-08-11) — the first protocol vetted from a cold start (no prior evidence).
    protocol: "Meteora", icon: "meteora", product: "Liquidity pools",
    scores: {
      audit_security: 6, maturity: 7, upgrade_admin_authority: 5, manager_discretion: 6,
      strategy_complexity: 5, composability_dependency: 5, oracle_risk: 7, liquidity_withdrawal: 7,
      asset_stablecoin_risk: 5, withdrawal_fee_transparency: 7, operational_dependency_risk: 4, incident_history: 3,
    },
    total: "5.83", result: "not_passed", vettedOn: "Aug 11, 2026",
    resultReason:
      "The main concerns were the built-in risk of impermanent loss in liquidity pools, the use of external lending protocols for idle liquidity, and an upgrade authority whose control structure we could not verify. We also noted an active class-action lawsuit involving the operator related to the LIBRA and MELANIA events. We found no documented smart-contract exploit affecting Meteora itself.",
  },
  {
    // Rubric-v1 assessment + product-owner verdict (orcaRubricV1AutomatedAssessment,
    // 2026-08-11) — cold-start vetting; the only active verified build assessed.
    // AMENDED 2026-12-15 (orcaRubricV1AutomatedAssessment, ORCA_ASSESSMENT_AMENDMENT_2026_12_15; approved by the product
    // owner 2026-12-15: score, result reason and tooltip as written): re-reviewed after the 2026-10-15 program upgrade.
    // Still 6.71, not passed, with a different composition: audit_security 7 → 6 (the verified build lapsed),
    // upgrade_admin_authority 6 → 7 (a proven 5-of-9 multisig with a 24-hour lock). Vetted on: was "Aug 11, 2026".
    // Reason verbatim from wealthsmith-port/tools/vetting-2026-12-15-orca/rows_final.json. The August reason was:
    //   "Its strongest area was code security: the deployed program has a verified build, has been reviewed through six audits, and we found no documented exploit in more than four years of operation. The main concerns were structural: concentrated liquidity positions are exposed to impermanent loss, which can become more significant when price moves outside the selected range, and we could not verify how Orca’s program upgrade authority is controlled."
    protocol: "Orca", icon: "orca", product: "Liquidity pools",
    scores: {
      audit_security: 6, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 7,
      strategy_complexity: 6, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 8,
      asset_stablecoin_risk: 5, withdrawal_fee_transparency: 7, operational_dependency_risk: 6, incident_history: 5,
    },
    total: "6.71", result: "not_passed", vettedOn: "Dec 15, 2026",
    resultReason:
      "Orca’s liquidity pools scored 6.71 in our 12-part review, below the 7 pass mark and the same total as in August. Two parts moved in opposite directions: we confirmed on chain that program upgrades need 5 approvals from a 9-voter multisig and then a 24-hour wait, but the program was upgraded on October 15, 2026 and no longer has a verified build, so we cannot tie the code running today to the code auditors reviewed. The audit record is strong, with 11 reports from four firms and nothing above low severity in the five newest, although three changes made between September 2025 and January 2026 have no published review. Orca was also reported to have merged with Loopscale in October 2026, and we do not know who holds the upgrade keys. The remaining concerns come with the product: a concentrated liquidity position can end up worth less than simply holding the two tokens, and it needs active management.",
  },
  {
    // Rubric-v1 assessment + product-owner verdict (raydiumRubricV1AutomatedAssessment,
    // 2026-08-11) — cold-start vetting; the only confirmed-exploit record on the board.
    protocol: "Raydium", icon: "raydium", product: "Liquidity pools",
    scores: {
      audit_security: 6, maturity: 7, upgrade_admin_authority: 5, manager_discretion: 6,
      strategy_complexity: 5, composability_dependency: 6, oracle_risk: 7, liquidity_withdrawal: 8,
      asset_stablecoin_risk: 5, withdrawal_fee_transparency: 7, operational_dependency_risk: 4, incident_history: 3,
    },
    total: "6.03", result: "not_passed", vettedOn: "Aug 11, 2026",
    resultReason:
      "The main concerns were two confirmed fund-loss incidents — about $5.5M in December 2022, which was remediated and compensated, and about $1.34M in June 2026 involving retired legacy pools, with no official postmortem published. LP positions also carry impermanent loss by design, and we could not verify the control structure of the upgrade authority for the recently deployed program version.",
  },
  {
    // Rubric-v1 assessment + product-owner verdict (infRubricV1AutomatedAssessment,
    // 2026-08-11) — replaces the retired draft-rubric score (6.95). Closes the board.
    protocol: "Sanctum", icon: "sanctum", product: "INF multi-LST pool",
    scores: {
      audit_security: 6, maturity: 7, upgrade_admin_authority: 6, manager_discretion: 6,
      strategy_complexity: 5, composability_dependency: 5, oracle_risk: 7, liquidity_withdrawal: 6,
      asset_stablecoin_risk: 7, withdrawal_fee_transparency: 7, operational_dependency_risk: 5, incident_history: 5,
    },
    total: "6.02", result: "not_passed", vettedOn: "Aug 11, 2026",
    resultReason:
      "The main concerns were that we could not reproduce the deployed program from its published source, and that Infinity inherits the risks of the liquid staking tokens it holds, including several with weaker individual assessments. Its own audit coverage, on-chain pricing, and diversification across multiple staking tokens were clear strengths.",
  },
  {
    // GROUPED ROW, like Kamino Vaults (stakingVettingReview20261214): the program for the whole group, the per-product
    // parts through its largest token, definSOL. Stands for 42 tokens of Sanctum's list (JupSOL has its own row).
    // Never makes its tokens suggestible (Ashot, 2026-12-14); holders can manage them.
    protocol: "Sanctum", icon: "sanctum", product: "Multi-validator LSTs",
    scores: {
      audit_security: 7, maturity: 6, upgrade_admin_authority: 7, manager_discretion: 7,
      strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 6,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 5, operational_dependency_risk: 6, incident_history: 5,
    },
    total: "6.83", result: "not_passed", vettedOn: "Dec 14, 2026",
    resultReason:
      "This group falls short of our vetting standard. We reviewed the shared software and used definSOL, the largest token in the group, to assess how individual pools work.\n\nIn practice, 41 of the 42 pools each stake with a single validator. During our review, instant exits relied on Sanctum, and Jupiter could fill a single definSOL sale of only about $2.5 million. Upgrades to the shared software can take effect immediately after approval, and no audit covers the current release in full.",
  },
  {
    // GROUPED ROW, like Kamino Vaults (stakingVettingReview20261214): the program for the whole group, the per-product
    // parts through its largest token, dfdvSOL. Stands for 165 tokens of Sanctum's list. 7.05 but NOT passed: only the
    // top two liquid staking tokens pass, and a grouped row never makes its tokens suggestible (Ashot, 2026-12-14).
    protocol: "Sanctum", icon: "sanctum", product: "Validator LSTs",
    scores: {
      audit_security: 7, maturity: 6, upgrade_admin_authority: 7, manager_discretion: 8,
      strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 5, operational_dependency_risk: 5, incident_history: 5,
    },
    total: "7.05", result: "not_passed", vettedOn: "Dec 14, 2026",
    resultReason:
      "This score reflects a group review. We assessed the shared staking software and used dfdvSOL, the group’s largest token, to evaluate how an individual pool works. Tokens need an individual review to qualify for a WealthSmith suggestion.\n\ndfdvSOL has a short track record and relies on one validator. Across the group, a single key can move stake for 160 pools. Upgrades to the shared software require approval from 6 of 11 signers, and the current release has only been partially audited.",
  },
  {
    // Rubric-v1 assessment + product-owner signoff (nativeStakingRubricV1AutomatedAssessment,
    // 2026-08-11) — replaces the retired draft-rubric score (7.10); confirms the 14T approval.
    protocol: "Solana", icon: "sol", product: "Native validator staking",
    scores: {
      audit_security: 8, maturity: 9, upgrade_admin_authority: 9, manager_discretion: 8,
      strategy_complexity: 9, composability_dependency: 8, oracle_risk: 9, liquidity_withdrawal: 7,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 8, operational_dependency_risk: 5, incident_history: 6,
    },
    total: "8.19", result: "passed", vettedOn: "Aug 11, 2026",
    resultReason:
      "Solana Native Validator Staking scored 8.19 in our review, the highest score on the board. Its structure removes several layers of protocol risk: staking uses Solana’s native stake program, with no upgrade authority, manager, wrapper token, external pricing mechanism, or additional protocol fees. We verified the validator’s 5% commission and 12.48M SOL delegated stake on-chain. The main trade-offs are that withdrawals require waiting roughly one epoch and all staking rewards depend on the performance of a single validator.",
  },
  {
    // GROUPED ROW, like Kamino Vaults (stakingVettingReview20261214): the official SPL stake-pool program for the
    // whole group, the per-product parts through its largest token, BNSOL. Stands for 31 tokens in Sanctum's list
    // that are NOT Sanctum's (JitoSOL and bSOL have their own rows). Never makes its tokens suggestible.
    protocol: "SPL Stake Pool", icon: "sol", product: "Independent stake-pool LSTs",
    scores: {
      audit_security: 7, maturity: 7, upgrade_admin_authority: 7, manager_discretion: 6,
      strategy_complexity: 8, composability_dependency: 7, oracle_risk: 7, liquidity_withdrawal: 7,
      asset_stablecoin_risk: 8, withdrawal_fee_transparency: 5, operational_dependency_risk: 5, incident_history: 4,
    },
    total: "6.87", result: "not_passed", vettedOn: "Dec 14, 2026",
    resultReason:
      "This group falls short of our vetting standard. We reviewed the shared staking software and used BNSOL, the group’s largest token, to assess how an individual pool works.\n\nA single Binance key manages the BNSOL pool and must approve instant SOL withdrawals. About 75% of the pool’s stake is with one validator, and Binance’s documentation omits the pool’s 10% commission. Upgrades to the shared software require approval from 6 of 10 signers and can take effect immediately.",
  },
];

/**
 * PAXG, the first row under the token rubric (suggestions/paxgTokenRubricAssessment.ts holds the record). "passed" is the
 * owner's ruling, not the score's: 4.80 is under the pass mark of 7, and the reason says so.
 * The reason is Ashot's text, sent word for word on 2026-12-28 ("update the text, to:"). Scores and part texts APPROVED by him the same day.
 */
const PAXG_VETTING_ROW: SecurityScoreRow = {
  protocol: "Paxos", icon: "paxg", product: "PAXG tokenized gold", rubric: "token",
  scores: { backing: 8, keys: 3, selling: 5, price_tracking: 3, code: 3, record: 4 },
  total: "4.80", result: "passed", vettedOn: "Dec 28, 2026",
  resultReason:
    "PAXG passed as the most reliable of six gold-linked tokens we reviewed on Solana, with 1:1 gold backing confirmed by KPMG.\n\nIts score of 4.80 falls below our usual threshold of 7 due to centralized control, limited code transparency and low liquidity.\n\nTokens are scored on 6 criteria instead of 12, so scores aren’t directly comparable.",
};

/** The rows the page shows. PAXG is on it only on a build where the gold class is on, in its alphabetical place. */
export function visibleVettingRows(): readonly SecurityScoreRow[] {
  if (!isGoldClassEnabled()) return VETTING_SCORE_ROWS;
  const at = VETTING_SCORE_ROWS.findIndex((r) => r.protocol.localeCompare(PAXG_VETTING_ROW.protocol) > 0);
  return [...VETTING_SCORE_ROWS.slice(0, at), PAXG_VETTING_ROW, ...VETTING_SCORE_ROWS.slice(at)];
}

/* ---------- Search and pages (2026-12-14) ---------- */

export const VETTING_SEARCH_LABEL = "Search vetted products";
export const VETTING_SEARCH_PLACEHOLDER = "Search by protocol or product";
export const VETTING_NO_RESULT = "No vetted product matches your search.";
/** Rows per page: 10 by default (Ashot, 2026-12-14), with the same choices as the other tables. */
export const VETTING_ROWS_PER_PAGE_DEFAULT = 10;
export const VETTING_ROWS_PER_PAGE_OPTIONS = [5, 10, 25] as const;

/** PURE. The rows whose protocol or product contains every word of the query (case and accents ignored). */
export function filterVettingRows<R extends { protocol: string; product: string }>(rows: readonly R[], query: string): R[] {
  const fold = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((r) => {
    const text = fold(`${r.protocol} ${r.product}`);
    return words.every((w) => text.includes(w));
  });
}

/* ---------- Sorting (Ashot, 2026-12-14) ---------- */

/** The two sortable columns. With no sort the table keeps its own order (by protocol, then product). */
export type VettingSortKey = "score" | "date";
export type VettingSort = { key: VettingSortKey; dir: "asc" | "desc" } | null;

const VETTING_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** PURE. "Dec 14, 2026" → a UTC time; NaN for anything else. */
export function vettedOnTime(vettedOn: string): number {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(vettedOn.trim());
  const month = m ? VETTING_MONTHS.indexOf(m[1]) : -1;
  return m && month >= 0 ? Date.UTC(Number(m[3]), month, Number(m[2])) : NaN;
}

/** PURE. A header click: first highest/newest first, then lowest/oldest first, then back to the table's own order. */
export function nextVettingSort(current: VettingSort, key: VettingSortKey): VettingSort {
  if (current == null || current.key !== key) return { key, dir: "desc" };
  return current.dir === "desc" ? { key, dir: "asc" } : null;
}

/** PURE. Rows sorted by score or vetting date; ties keep the table's own order; unreadable values go last. */
export function sortVettingRows<R extends { total: string; vettedOn: string }>(rows: readonly R[], sort: VettingSort): R[] {
  if (sort == null) return [...rows];
  const value = (r: R) => (sort.key === "score" ? Number.parseFloat(r.total) : vettedOnTime(r.vettedOn));
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? 0 : Number.isNaN(x) ? 1 : -1;
    return (x - y) * sign;
  });
}

/* ---------- Detail drawer copy ---------- */

export const VETTING_DRAWER_SCORE_LABEL = "Security score";
export const VETTING_DRAWER_DATE_LABEL = "Vetting date";
export const VETTING_DRAWER_BREAKDOWN_TITLE = "Score by dimension";
export const VETTING_DRAWER_NO_BREAKDOWN =
  "No per-dimension record exists for this product yet.";
export const VETTING_DRAWER_WHY_LABEL = "Why this score";
export const VETTING_DRAWER_HELD_LABEL = "What holds it back";
