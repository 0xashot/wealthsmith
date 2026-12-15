/**
 * hubbleVetting.fixtures — Hubble's USDH borrowing review (hubbleRubricV1Assessment, 2026-12-15; Ashot, in chat: "show 4.05,
 * wording approved").
 *   HVR-1 the Vetting page has a Hubble row: "USDH borrowing", the Hubble icon, 4.05, Not passed, Dec 15, 2026, its 12
 *         scores equal the record; it sits in the table's own order (by protocol: after BlazeStake, before Jito)
 *   HVR-2 the reason is the review's resultReason VERBATIM; the 12 "why" / "what holds it back" texts are verbatim too
 *   HVR-3 the arithmetic: the 12 scores × the rubric V1 weights sum to 405 → 4.05, below the 7 pass mark
 *   HVR-4 the decision: the audit blockers apply, the score is SHOWN (Jupiter Lend precedent), not a blocked state;
 *         hubbleDecision now points at this review
 *   HVR-5 the exit card's Safety review fact: "4.05 / 10" · "Not passed", tooltip = the approved tooltip, marked approved
 *   HVR-6 no reviewer names in user-facing component files
 *
 * The review's texts are copied here verbatim from wealthsmith-port/tools/vetting-2026-12-15-hubble/rows_final.json;
 * when that file is present (a local checkout), they are also compared against it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { SECURITY_SCORE_DIMENSIONS, VETTING_SCORE_ROWS } from "../../state/vettingState";
import { VETTING_SCORE_DETAILS } from "../../state/vettingScoreDetails";
import { HUBBLE_EXIT_SAFETY_TOOLTIP } from "../../state/approvedCopy";
import { getApprovedRiskRubricV1 } from "../riskGovernance";
import {
  HUBBLE_ASSESSMENT_DECISION, HUBBLE_ASSESSMENT_OUTCOME, HUBBLE_ASSESSMENT_SCORES, HUBBLE_RUBRIC_V1_ASSESSMENT_ID,
} from "../hubbleRubricV1Assessment";
import { HUBBLE_DECISION } from "../hubbleDecision";
import { HUBBLE_EXIT_SCORE, deriveHubbleExitSuggestions } from "../hubbleExitSuggestion";
import { HUBBLE_WALKTHROUGH_ROWS } from "../../pages/hubbleWalkthroughFixtures";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

/** rows_final.json → hubble.resultReason (verbatim). */
const REVIEW_RESULT_REASON =
  "Hubble’s USDH borrowing scored 4.05 in our 12-part review, well below the 7 pass mark. Its four audits date from 2021–2022, while the code running today was last changed in August 2024, is not public, and could not be matched to anything an auditor reviewed. A small council, whose members we could not identify, can change the terms of existing loans with no waiting period; in December 2024 it set the main market’s yearly fee to 15%. The value locked in Hubble has fallen about 97% since its 2022 peak, its documentation site is offline, and we found no public word on who maintains it. Repaying and withdrawing still work: we decoded a full exit made on November 21, 2026.";
/** rows_final.json → hubble.tooltip (verbatim, 176 characters). */
const REVIEW_TOOLTIP =
  "Hubble’s audits predate the code now running, which isn’t public. A small council can change the terms of existing loans with no delay, and use has fallen about 97% since 2022.";
/** rows_final.json → hubble.scores (id → score). */
const REVIEW_SCORES: Readonly<Record<string, number>> = {"audit_security": 3, "maturity": 5, "upgrade_admin_authority": 4, "manager_discretion": 3, "strategy_complexity": 4, "composability_dependency": 4, "oracle_risk": 4, "liquidity_withdrawal": 6, "asset_stablecoin_risk": 4, "withdrawal_fee_transparency": 4, "operational_dependency_risk": 4, "incident_history": 4};
const REVIEW_FILE = join(process.cwd(), "..", "..", "wealthsmith-port", "tools", "vetting-2026-12-15-hubble", "rows_final.json");

export function runHubbleVettingFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const read = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");

  const row = VETTING_SCORE_ROWS.find((r) => r.protocol === "Hubble");
  const idx = VETTING_SCORE_ROWS.findIndex((r) => r.protocol === "Hubble");
  add("HVR-1: a Hubble row — USDH borrowing, Hubble icon, 4.05, Not passed, Dec 15, 2026; its 12 scores equal the record; ordered by protocol",
    row != null && VETTING_SCORE_ROWS.filter((r) => r.protocol === "Hubble").length === 1
      && row.product === "USDH borrowing" && row.icon === "hubble" && row.total === "4.05" && row.result === "not_passed"
      && row.vettedOn === "Dec 15, 2026" && row.vettedOn === HUBBLE_ASSESSMENT_DECISION.vettedOn
      && SECURITY_SCORE_DIMENSIONS.every((d) => row.scores[d.id] === REVIEW_SCORES[d.id] && row.scores[d.id] === HUBBLE_ASSESSMENT_SCORES[d.id]?.score)
      && VETTING_SCORE_ROWS[idx - 1]?.protocol === "BlazeStake" && VETTING_SCORE_ROWS[idx + 1]?.protocol === "Jito"
      && /hubble: hubbleIconUrl/.test(read("pages/VettingPage.tsx")) && read("pages/VettingPage.tsx").includes("assets/icons/protocol/hubble.svg"),
    JSON.stringify(row && { p: row.product, t: row.total, r: row.result, v: row.vettedOn, i: row.icon }));

  const details = VETTING_SCORE_DETAILS["Hubble|USDH borrowing"] ?? {};
  let fileOk = true;
  let fileNote = "rows_final.json not present (embedded copy only)";
  if (existsSync(REVIEW_FILE)) {
    const rec = (JSON.parse(readFileSync(REVIEW_FILE, "utf8")) as { hubble: { resultReason: string; tooltip: string; aggregate: number; scores: { id: string; score: number; why: string; held: string }[] } }).hubble;
    fileOk = rec.resultReason === REVIEW_RESULT_REASON && rec.tooltip === REVIEW_TOOLTIP && rec.aggregate === HUBBLE_ASSESSMENT_OUTCOME.aggregate
      && rec.scores.length === 12 && rec.scores.every((s) => s.score === REVIEW_SCORES[s.id] && details[s.id]?.why === s.why && details[s.id]?.held === s.held);
    fileNote = fileOk ? "matches rows_final.json" : "differs from rows_final.json";
  }
  add("HVR-2: the reason is the review's resultReason verbatim; all 12 parts have a why and a held text (verbatim against rows_final.json when present)",
    row?.resultReason === REVIEW_RESULT_REASON && SECURITY_SCORE_DIMENSIONS.every((d) => !!details[d.id]?.why && !!details[d.id]?.held) && fileOk,
    fileNote);

  const rubricWeights = Object.fromEntries(getApprovedRiskRubricV1().dimensions.map((d) => [d.id, d.weight]));
  const points = SECURITY_SCORE_DIMENSIONS.reduce((sum, d) => sum + (REVIEW_SCORES[d.id] as number) * d.weight, 0);
  const terms = SECURITY_SCORE_DIMENSIONS.map((d) => `${REVIEW_SCORES[d.id]}×${d.weight}`).join(" + ");
  add("HVR-3: the arithmetic — 12 scores × rubric V1 weights = 405 → 4.05, below the 7 pass mark",
    points === 405 && HUBBLE_ASSESSMENT_OUTCOME.weightedPoints === 405 && HUBBLE_ASSESSMENT_OUTCOME.aggregate === 4.05 && points / 100 === 4.05
      && SECURITY_SCORE_DIMENSIONS.every((d) => rubricWeights[d.id] === d.weight && HUBBLE_ASSESSMENT_SCORES[d.id]?.weight === d.weight)
      && HUBBLE_ASSESSMENT_OUTCOME.arithmetic === `${terms} = 405 → 4.05` && HUBBLE_ASSESSMENT_OUTCOME.meetsMinimum === false
      && HUBBLE_ASSESSMENT_OUTCOME.minimumThreshold === 7 && row?.total === HUBBLE_ASSESSMENT_OUTCOME.aggregate.toFixed(2),
    `${terms} = ${points}`);

  add("HVR-4: the decision — blockers apply, the score is shown (Jupiter Lend precedent), not passed; hubbleDecision points at this review",
    HUBBLE_ASSESSMENT_DECISION.decidedAt === "2026-12-15" && HUBBLE_ASSESSMENT_DECISION.ownerWords === "show 4.05, wording approved"
      && HUBBLE_ASSESSMENT_DECISION.display === "score_shown_not_passed" && HUBBLE_ASSESSMENT_DECISION.blockersApply === true
      && HUBBLE_ASSESSMENT_DECISION.precedent === "jupiter_lend_usdc_provisional_assessment_v1"
      && VETTING_SCORE_ROWS.some((r) => r.product === "Jupiter Lend USDC" && r.total === "4.22" && r.result === "not_passed")
      && HUBBLE_ASSESSMENT_OUTCOME.result === "not_passed" && HUBBLE_DECISION.vetting === HUBBLE_RUBRIC_V1_ASSESSMENT_ID
      && /AMENDED 2026-12-15[^\n]*show 4\.05, wording approved/.test(read("suggestions/hubbleDecision.ts")),
    String(HUBBLE_DECISION.vetting));

  const cards = deriveHubbleExitSuggestions(inputsFor({
    safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), ...HUBBLE_WALKTHROUGH_ROWS],
  }), FIXTURE_GENERATED_AT);
  const safety = cards.map((c) => (c.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review"));
  add("HVR-5: the exit card's Safety review — 4.05 / 10 · Not passed, tooltip = the approved tooltip (marked approved 2026-12-15)",
    cards.length === 2 && HUBBLE_EXIT_SCORE === 4.05
      && safety.every((m) => m?.value === "4.05 / 10" && m.subValue === "Not passed" && m.tooltip === REVIEW_TOOLTIP)
      && HUBBLE_EXIT_SAFETY_TOOLTIP === REVIEW_TOOLTIP && REVIEW_TOOLTIP.length === 176
      && /APPROVED by Ashot\s*\n?\s*\*?\s*2026-12-15 \("show 4\.05, wording approved"\)/.test(read("state/approvedCopy.ts")),
    JSON.stringify(safety.map((m) => m && `${m.value} (${m.subValue})`)));

  const userFacing = ["components/SuggestionCard.tsx", "components/SuggestionReviewModal.tsx", "pages/DashboardPage.tsx", "suggestions/toSuggestionCard.ts", "pages/VettingPage.tsx"];
  const named = userFacing.filter((f) => /Ashot/.test(read(f)));
  add("HVR-6: no reviewer names in user-facing component files", named.length === 0, named.join(",") || "none");
  return checks;
}
