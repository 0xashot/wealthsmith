/**
 * rwaTargetSharePolicy — the RWA (tokenized gold, PAXG) TARGET SHARE of the portfolio. Stage 2 of the RWA target.
 *
 * A POLICY RECORD OF ITS OWN, dated and versioned. It is NOT part of the five-factor target policy
 * (targetAllocationPolicy.ts, version 1.0.0, untouched): that policy still produces the crypto / stables split, and this
 * one takes the RWA share OFF THE TOP of the whole portfolio. A user with no RWA target is never touched by this file.
 *
 * OWNER DECISIONS, 2026-12-23 (ws_product_owner, Ashot Gyulzatyan) — encoded, not authored, by the preparer. His words
 * are quoted exactly in RWA_TARGET_SHARE_OWNER_WORDS; every number below traces to one of them. `meaning` is the
 * preparer's description of what the reply was given to, never his words.
 *
 * WHO HAS AN RWA TARGET (decision 3, "A"): ONLY a user for whom ALL of these hold —
 *   the build switch GOLD_CLASS_ENABLED is on; he switched gold on himself (SavedGoal.rwa_opt_in === true); and his
 *   cell in the table is above 0. Everyone else has NO target (not a target of 0): a user who holds PAXG but never
 *   switched gold on, one whose cell is 0, one who switched gold off. They keep the built gold stage 1 exactly.
 *
 * NOT DECIDED (decision 2): what a suggested gold sale may cost and how large it may be. His reply was a question:
 * "Why we need to sell $500 at a time?". So this file holds NO sale amount, NO sale size and NO sale cost; nothing here
 * builds a sale.
 *
 * AMENDED 2026-12-23, LATER THE SAME DAY (the lines above are unchanged and stay readable). He has since answered
 * decision 2 — his words are in wallet/goldClass.ts, GOLD_RWA_ANSWERS_RECORD: "no fixed size, cost limit decides, 1% is ok".
 * RECORD ONLY: this file still holds no sale amount, size or cost, and nothing here builds a sale (stage 6).
 * The same record holds his "Ok" on what is measured while RWA is under its target — see `rwaShareReachedTarget` below.
 *
 * AMENDED 2026-12-24 (the lines above stay readable). Stage 6 built the SUGGESTION of a sale, behind its own switches, off:
 * goldSaleSizing.ts (how much), goldSaleSuggestion.ts (the card), swapQuote/goldSaleSwapRule.ts (the quote lane). This file
 * still holds no sale amount, size or cost.
 *
 * PURE. No fetching, no wording, no card.
 */
import { savedRwaOptIn } from "../state/goalState";
import type { SavedGoal } from "../types/goal";
import { userSwitchedGoldOn } from "../wallet/goldClass";

export const RWA_TARGET_SHARE_POLICY_ID = "rwa_target_share_policy_v1" as const;
export const RWA_TARGET_SHARE_POLICY_VERSION = "1.0.0" as const;
export const RWA_TARGET_SHARE_POLICY_DECIDED_AT = "2026-12-23" as const;

/** His replies of 2026-12-23 on the RWA target, exactly as typed. `meaning` is the preparer's, not his. */
export const RWA_TARGET_SHARE_OWNER_WORDS = [
  { key: "option", answer: "B", meaning: "the_recommended_allocation_gets_a_real_rwa_share" },
  { key: "target_number", answer: "yes, use the share rule", meaning: "the_rwa_target_is_the_share_rule_as_a_percentage_of_the_portfolio_crypto_and_stables_split_the_rest" },
  { key: "rebalance_may_suggest_selling_gold_above_target", answer: "yes", meaning: "rebalance_may_suggest_selling_gold_above_target" },
  { key: "below_target_only_the_monthly_plan_buys", answer: "agree", meaning: "below_target_only_the_monthly_plan_buys_rebalance_never_buys_gold" },
  { key: "buying_stops", answer: "stop at the target", meaning: "buying_stops_at_the_target_amends_the_approved_stop_at_10_percent" },
  { key: "decision_1_sale_line", answer: "C", meaning: "a_gold_sale_is_suggested_only_when_rwa_is_10_percent_of_the_portfolio_or_more_between_target_and_10_percent_nothing_is_bought_and_nothing_is_sold" },
  { key: "decision_2_sale_cost_and_size", answer: "Why we need to sell $500 at a time?", meaning: "NOT_DECIDED_a_question_back_no_sale_card_no_sale_amount_no_sale_lane_is_built" },
  { key: "decision_3_who_gets_no_target", answer: "A", meaning: "no_rwa_target_for_a_user_who_holds_paxg_but_never_switched_gold_on_whose_table_cell_is_0_or_who_switched_gold_off" },
  { key: "decision_4_plan_speed", answer: "A", meaning: "the_monthly_plan_buys_only_the_approved_share_of_each_contribution_plan_stage_not_built_here" },
  { key: "decision_5_base", answer: "A", meaning: "for_a_user_with_an_rwa_target_every_percentage_is_a_share_of_the_whole_portfolio" },
  { key: "decision_6_safety_buffer", answer: "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete.", meaning: "his_own_sentence" },
  { key: "decision_7_edge_states", answer: "agree on both", meaning: "unpriced_paxg_shows_no_rwa_percentage_and_suggests_no_gold_sale_or_purchase_crypto_and_stables_work_as_if_gold_were_not_held_on_track_never_shows_while_a_gold_sale_is_suggested_and_says_your_allocation" },
] as const;

/** Pinned as typed, so a reply cannot be tidied unnoticed. */
const OWNER_WORDS_AS_TYPED = "B | yes, use the share rule | yes | agree | stop at the target | C | Why we need to sell $500 at a time? | A | A | A | buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete. | agree on both";

/**
 * THE TABLE ("yes, use the share rule"): RWA target as a percentage of the PORTFOLIO, by risk level, for 5 Years and
 * 10+ Years: Very Low 2, Low 3, Medium 4, High 5, Very High 5.
 */
export const RWA_FULL_SHARE_PCT_BY_RISK: Readonly<Record<string, number>> = {
  very_low: 2,
  low: 3,
  medium: 4,
  high: 5,
  very_high: 5,
};

/** "half for 2 Years and Not Sure Yet; none for 6 Months and 1 Year". */
export type RwaShareStep = "full" | "half" | "none";
export const RWA_SHARE_STEP_BY_TIMELINE: Readonly<Record<string, RwaShareStep>> = {
  "5_years": "full",
  "10_plus_years": "full",
  "2_years": "half",
  not_sure_yet: "half",
  "6_months": "none",
  "1_year": "none",
};

/** "Big Purchase one step down": full becomes half, half becomes none. */
export const RWA_ONE_STEP_DOWN_GOAL = "save_for_big_purchase" as const;
const ONE_STEP_DOWN: Readonly<Record<RwaShareStep, RwaShareStep>> = { full: "half", half: "none", none: "none" };

/**
 * THE SALE LINE (decision 1, "C"): a gold sale is indicated only when RWA is this share of the portfolio OR MORE.
 * Between the target and this line nothing is bought and nothing is sold. It is a line only: no amount, no size and no
 * cost of a sale exists (decision 2 is not decided).
 */
export const RWA_SALE_LINE_PCT = 10 as const;

/**
 * HAS THE RWA SHARE REACHED ITS TARGET? (Owner, 2026-12-23, "Ok" — GOLD_RWA_ANSWERS_RECORD in wallet/goldClass.ts, the
 * implementation of his answer.) What was put to him: while RWA is under target, crypto and stablecoins are measured
 * only over the part not held as RWA, so switching gold on changes no card.
 *
 * THE ARITHMETIC, in one place — Rebalance, On Track, Trim and the Dashboard card's hover all ask this function:
 *   RWA share = priced gold held / the whole portfolio, gold included.
 *   REACHED  when gold is held with a price AND that share is AT OR ABOVE the user's table share (4 for Medium, 5 Years).
 *     Then, as before (decision 5, "A"): every percentage is a share of the WHOLE portfolio, and the crypto and stables
 *     targets are the three-way shares (63.5 / 36.5 at 4% → 60.96 / 35.04 / 4).
 *   UNDER    in every other case — no gold held, a share below the table share, or PAXG with no price.
 *     Then crypto and stables are measured over (whole portfolio − gold held) against the TWO-WAY target (63.5 / 36.5),
 *     which is exactly what the same wallet is measured by before gold is switched on. So no card changes.
 *
 * PROPOSED, NEEDS OWNER APPROVAL — two details his "Ok" does not spell out:
 *   - "under target" is tested against the PLAIN TABLE SHARE, not the Dashboard card's buffer-first figure. The table
 *     share depends only on his answers and his wallet, so the base cannot move while the market file is loading.
 *   - PAXG with no price counts as UNDER (decision 7: "crypto and stables work as if gold were not held").
 *
 * AMENDED 2026-12-24 ("all recommended" — GOLD_RWA_FOURTH_ANSWERS_RECORD in wallet/goldClass.ts). Both details above are
 * now decided, and the first one is REPLACED: "at target" is the Dashboard card's buffer-first RWA amount ($123.15 on
 * $5,000 with a $3,000 Safety Buffer, not the plain 4% = $200), the same figure the monthly plan stops buying at. The
 * caller passes that amount as `recommendedRwaUsd`. Without it (his target cannot be worked out on this read) the plain
 * table share is used, as before. On a portfolio where the buffer does not bind the two are the same number.
 * PAXG with no price still counts as UNDER, as built.
 */
export function rwaShareReachedTarget(input: { goldUsd: number; wholePortfolioUsd: number; targetRwaPct: number; goldPriced?: boolean; recommendedRwaUsd?: number | null }): boolean {
  const { goldUsd, wholePortfolioUsd, targetRwaPct, recommendedRwaUsd } = input;
  if (input.goldPriced === false) return false;
  if (!(Number.isFinite(goldUsd) && goldUsd > 0) || !(Number.isFinite(wholePortfolioUsd) && wholePortfolioUsd > 0) || !(Number.isFinite(targetRwaPct) && targetRwaPct > 0)) return false;
  // Compared in whole cents (gold held against the target share of the whole), so a wallet exactly AT its target never
  // reads as a hair under it through floating-point division.
  const targetCents = typeof recommendedRwaUsd === "number" && Number.isFinite(recommendedRwaUsd) && recommendedRwaUsd >= 0 ? recommendedRwaUsd * 100 : wholePortfolioUsd * targetRwaPct;
  return Math.round(goldUsd * 100) >= Math.round(targetCents);
}

/**
 * THE CURRENT RWA SHARE, AS A SCREEN SHOWS IT (owner, 2026-12-23: "Agree" — the 10% line is tested on the exact share and
 * the share is shown with one decimal (9.9%)). Rounded to one decimal, except that a share UNDER the sale line never
 * rounds up onto it: 9.99 is shown as 9.9, never 10. At 10 exactly and above it is shown as it is. This decides nothing:
 * the line itself is tested on the exact share (rebalanceAssessment.ts). One function for the Dashboard card, its spoken
 * summary and the Rebalance review row, so no surface can say "10%" while no sale is indicated.
 */
export function rwaShareShownPct(pct: number): number {
  const rounded = Math.round(pct * 10) / 10;
  return pct < RWA_SALE_LINE_PCT && rounded >= RWA_SALE_LINE_PCT ? RWA_SALE_LINE_PCT - 0.1 : rounded;
}

export interface RwaShareAnswers {
  riskTolerance: string | null | undefined;
  timeline: string | null | undefined;
  financialGoal: string | null | undefined;
}

/**
 * The table cell for one set of answers, as a percentage of the portfolio. `null` when the risk level or the time
 * horizon is missing or not one of ours (a missing answer gives no result — never a guessed share). 0 is a real cell.
 * Half shares are exactly half: 1, 1.5, 2, 2.5, 2.5.
 */
export function rwaShareCellPct(a: RwaShareAnswers): number | null {
  // Own keys only: an answer such as "constructor" or "__proto__" is not one of ours and gives no cell (review 2026-12-23).
  const full = typeof a.riskTolerance === "string" && Object.prototype.hasOwnProperty.call(RWA_FULL_SHARE_PCT_BY_RISK, a.riskTolerance) ? RWA_FULL_SHARE_PCT_BY_RISK[a.riskTolerance] : undefined;
  const baseStep = typeof a.timeline === "string" && Object.prototype.hasOwnProperty.call(RWA_SHARE_STEP_BY_TIMELINE, a.timeline) ? RWA_SHARE_STEP_BY_TIMELINE[a.timeline] : undefined;
  if (typeof full !== "number" || baseStep === undefined) return null;
  const step = a.financialGoal === RWA_ONE_STEP_DOWN_GOAL ? ONE_STEP_DOWN[baseStep] : baseStep;
  return step === "full" ? full : step === "half" ? full / 2 : 0;
}

export type RwaTargetAbsentReason = "gold_not_switched_on" | "answers_missing" | "table_cell_is_zero";
export type RwaTargetShare =
  | { hasTarget: true; targetRwaPct: number; policyId: typeof RWA_TARGET_SHARE_POLICY_ID; policyVersion: typeof RWA_TARGET_SHARE_POLICY_VERSION }
  | { hasTarget: false; reason: RwaTargetAbsentReason };

/**
 * Does this user have an RWA target, and what is it? (Decision 3, "A".) The build switch and the user's own answer are
 * read through `userSwitchedGoldOn` — with GOLD_CLASS_ENABLED off, nobody has a target.
 */
export function deriveRwaTargetShare(goal: Pick<SavedGoal, "rwa_opt_in" | "risk_tolerance" | "timeline" | "financial_goal"> | null | undefined): RwaTargetShare {
  if (!userSwitchedGoldOn(savedRwaOptIn(goal))) return { hasTarget: false, reason: "gold_not_switched_on" };
  const cell = rwaShareCellPct({ riskTolerance: goal?.risk_tolerance, timeline: goal?.timeline, financialGoal: goal?.financial_goal });
  if (cell === null) return { hasTarget: false, reason: "answers_missing" };
  if (!(cell > 0)) return { hasTarget: false, reason: "table_cell_is_zero" };
  return { hasTarget: true, targetRwaPct: cell, policyId: RWA_TARGET_SHARE_POLICY_ID, policyVersion: RWA_TARGET_SHARE_POLICY_VERSION };
}

/**
 * THREE SHARES OF THE WHOLE PORTFOLIO THAT ADD UP TO 100 ("Crypto and stables split the rest"). The RWA share comes
 * off the top; the five-factor crypto / stables percentages (which add up to 100 between themselves) split what is left
 * in their own proportion. Returns null unless the two-way split is valid and the RWA share is inside (0, 100).
 */
export function splitPortfolioThreeWays(input: { targetRwaPct: number; twoWayCryptoPct: number; twoWayStablePct: number }): { cryptoPct: number; stablePct: number; rwaPct: number } | null {
  const { targetRwaPct: rwa, twoWayCryptoPct: c, twoWayStablePct: s } = input;
  const ok = (n: number) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  if (!ok(rwa) || !ok(c) || !ok(s) || !(rwa > 0) || rwa >= 100 || Math.abs(c + s - 100) > 1e-9) return null;
  const rest = 100 - rwa;
  const stablePct = (s * rest) / 100;
  // Crypto is the remainder, so the three add up to 100 exactly (never 99.999…).
  return { cryptoPct: 100 - rwa - stablePct, stablePct, rwaPct: rwa };
}

const RISKS = ["very_low", "low", "medium", "high", "very_high"] as const;
const TIMELINES = ["6_months", "1_year", "2_years", "5_years", "10_plus_years", "not_sure_yet"] as const;

/** Structural check of the record: the quoted words, the table, the steps, the sale line. Fails closed. */
export function validateRwaTargetSharePolicy(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (RWA_TARGET_SHARE_OWNER_WORDS.map((w) => w.answer).join(" | ") !== OWNER_WORDS_AS_TYPED) errors.push("an owner reply is not quoted as he typed it");
  if (RWA_TARGET_SHARE_POLICY_DECIDED_AT !== "2026-12-23") errors.push("decision date drifted");
  // "Very Low 2, Low 3, Medium 4, High 5, Very High 5".
  if (RISKS.map((r) => RWA_FULL_SHARE_PCT_BY_RISK[r]).join(",") !== "2,3,4,5,5" || Object.keys(RWA_FULL_SHARE_PCT_BY_RISK).length !== RISKS.length) errors.push("the full shares are not 2 / 3 / 4 / 5 / 5");
  // "for 5 Years / 10+ Years; half for 2 Years and Not Sure Yet; none for 6 Months and 1 Year".
  if (TIMELINES.map((t) => RWA_SHARE_STEP_BY_TIMELINE[t]).join(",") !== "none,none,half,full,full,half" || Object.keys(RWA_SHARE_STEP_BY_TIMELINE).length !== TIMELINES.length) errors.push("the time-horizon steps drifted");
  for (const risk of RISKS) {
    const full = RWA_FULL_SHARE_PCT_BY_RISK[risk];
    for (const timeline of TIMELINES) {
      const step = RWA_SHARE_STEP_BY_TIMELINE[timeline];
      const cell = rwaShareCellPct({ riskTolerance: risk, timeline, financialGoal: "build_long_term_wealth" });
      const want = step === "full" ? full : step === "half" ? full / 2 : 0;
      if (cell !== want) errors.push(`cell ${risk} x ${timeline} is ${cell}, not ${want}`);
      // "Big Purchase one step down".
      const big = rwaShareCellPct({ riskTolerance: risk, timeline, financialGoal: RWA_ONE_STEP_DOWN_GOAL });
      const wantBig = step === "full" ? full / 2 : 0;
      if (big !== wantBig) errors.push(`Big Purchase cell ${risk} x ${timeline} is ${big}, not ${wantBig}`);
    }
  }
  // Decision 1, "C": the line is 10% of the portfolio, and every target sits below it (so "between target and 10%" exists).
  if (RWA_SALE_LINE_PCT !== 10) errors.push("the sale line is not 10% of the portfolio");
  if (Math.max(...Object.values(RWA_FULL_SHARE_PCT_BY_RISK)) >= RWA_SALE_LINE_PCT) errors.push("a target share reaches the sale line");
  // Decision 2 is NOT decided: his reply is a question, and it must stay recorded as not decided.
  const d2 = RWA_TARGET_SHARE_OWNER_WORDS.find((w) => w.key === "decision_2_sale_cost_and_size");
  if (!d2 || !d2.answer.endsWith("?") || !d2.meaning.startsWith("NOT_DECIDED")) errors.push("decision 2 (cost and size of a suggested sale) must stay recorded as not decided");
  // A missing answer gives no result.
  if (rwaShareCellPct({ riskTolerance: null, timeline: "5_years", financialGoal: null }) !== null || rwaShareCellPct({ riskTolerance: "medium", timeline: "3_years", financialGoal: null }) !== null) errors.push("a missing or unknown answer must give no cell");
  return { valid: errors.length === 0, errors };
}

export const RWA_TARGET_SHARE_POLICY_VALIDATION = validateRwaTargetSharePolicy();
