/**
 * orcaVetting.fixtures — the 2026-12-15 amendment of Orca's liquidity-pool review (orcaRubricV1AutomatedAssessment,
 * ORCA_ASSESSMENT_AMENDMENT_2026_12_15; approved by the product owner on 2026-12-15: score, result reason and tooltip
 * as written). Built like hubbleVetting.fixtures.
 *   OVR-1 the Vetting page's Orca row: "Liquidity pools", 6.71, Not passed, Dec 15, 2026; its 12 scores equal the record
 *   OVR-2 the reason is the review's resultReason VERBATIM; the 12 "why" / "what holds it back" texts are verbatim too,
 *         and the record's own texts are the same ones; the wording is marked approved, not "for review"
 *   OVR-3 the arithmetic: the 12 scores × the rubric V1 weights sum to 671 → 6.71, below the 7 pass mark
 *   OVR-4 the two changed parts: audit_security 7 → 6, upgrade_admin_authority 6 → 7; the other ten are unchanged and
 *         the August record (also 6.71) stays readable
 *   OVR-5 the exit card's Safety review fact: "6.71 / 10" · "Not passed", tooltip = the approved tooltip (175 characters,
 *         under the 200 the card allows), marked approved
 *   OVR-6 the amendment is a dated record: the August decision is kept, the reopen conditions and triggers are current,
 *         the blocker reading is recorded as awaiting the owner's confirmation
 *   OVR-7 no reviewer names in user-facing component files; no other protocol's row moved
 *
 * The review's texts are copied here verbatim from wealthsmith-port/tools/vetting-2026-12-15-orca/rows_final.json;
 * when that file is present (a local checkout), they are also compared against it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { SECURITY_SCORE_DIMENSIONS, VETTING_SCORE_ROWS } from "../../state/vettingState";
import { ORCA_SCORE_DETAILS_2026_08_11, VETTING_SCORE_DETAILS } from "../../state/vettingScoreDetails";
import { ORCA_EXIT_SAFETY_TOOLTIP } from "../../state/approvedCopy";
import { getApprovedRiskRubricV1 } from "../riskGovernance";
import {
  ORCA_AGGREGATE_RESULT, ORCA_AGGREGATE_RESULT_2026_08_11, ORCA_ASSESSMENT_AMENDMENT_2026_12_15, ORCA_ASSESSMENT_INVALIDATION_TRIGGERS,
  ORCA_ASSESSMENT_OUTCOME, ORCA_DIMENSION_ASSESSMENTS, ORCA_DIMENSION_ASSESSMENTS_2026_08_11, ORCA_HUMAN_REVIEW_DECISION,
  ORCA_RUBRIC_V1_ASSESSMENT_ID,
} from "../orcaRubricV1AutomatedAssessment";
import { ORCA_EXECUTION_DECISION } from "../orcaExecutionDecision";
import { ORCA_EXIT_SCORE, deriveOrcaExitSuggestions } from "../orcaExitSuggestion";
import { ORCA_WALKTHROUGH_ROWS } from "../../pages/orcaWalkthroughFixtures";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

/** rows_final.json → orca.resultReason (verbatim). */
const REVIEW_RESULT_REASON =
  "Orca’s liquidity pools scored 6.71 in our 12-part review, below the 7 pass mark and the same total as in August. Two parts moved in opposite directions: we confirmed on chain that program upgrades need 5 approvals from a 9-voter multisig and then a 24-hour wait, but the program was upgraded on October 15, 2026 and no longer has a verified build, so we cannot tie the code running today to the code auditors reviewed. The audit record is strong, with 11 reports from four firms and nothing above low severity in the five newest, although three changes made between September 2025 and January 2026 have no published review. Orca was also reported to have merged with Loopscale in October 2026, and we do not know who holds the upgrade keys. The remaining concerns come with the product: a concentrated liquidity position can end up worth less than simply holding the two tokens, and it needs active management.";
/** rows_final.json → orca.tooltip (verbatim, 175 characters). */
const REVIEW_TOOLTIP =
  "A liquidity position can end up worth less than holding the two tokens and needs active management. Orca’s program was upgraded in Oct 2026 and no longer has a verified build.";
/** rows_final.json → orca.scores (id → score). */
const REVIEW_SCORES: Readonly<Record<string, number>> = {"audit_security":6,"maturity":7,"upgrade_admin_authority":7,"manager_discretion":7,"strategy_complexity":6,"composability_dependency":7,"oracle_risk":7,"liquidity_withdrawal":8,"asset_stablecoin_risk":5,"withdrawal_fee_transparency":7,"operational_dependency_risk":6,"incident_history":5};
/** The 2026-08-11 scores (rows_final.json → previousScore). */
const AUGUST_SCORES: Readonly<Record<string, number>> = { ...REVIEW_SCORES, audit_security: 7, upgrade_admin_authority: 6 };
const REVIEW_FILE = join(process.cwd(), "..", "..", "wealthsmith-port", "tools", "vetting-2026-12-15-orca", "rows_final.json");
/** The exit card's own limit for this tooltip (orcaExit.fixtures OXC-3). */
const TOOLTIP_MAX = 200;

export function runOrcaVettingFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const read = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");
  const D = ORCA_DIMENSION_ASSESSMENTS;
  const byId = (id: string) => D.find((d) => d.dimensionId === id);

  const row = VETTING_SCORE_ROWS.find((r) => r.protocol === "Orca");
  add("OVR-1: the Orca row — Liquidity pools, Orca icon, 6.71, Not passed, Dec 15, 2026; its 12 scores equal the record",
    row != null && VETTING_SCORE_ROWS.filter((r) => r.protocol === "Orca").length === 1
      && row.product === "Liquidity pools" && row.icon === "orca" && row.total === "6.71" && row.result === "not_passed"
      && row.vettedOn === "Dec 15, 2026" && row.vettedOn === ORCA_ASSESSMENT_AMENDMENT_2026_12_15.vettedOn
      && SECURITY_SCORE_DIMENSIONS.every((d) => row.scores[d.id] === REVIEW_SCORES[d.id] && row.scores[d.id] === byId(d.id)?.score),
    JSON.stringify(row && { p: row.product, t: row.total, r: row.result, v: row.vettedOn, i: row.icon }));

  const details = VETTING_SCORE_DETAILS["Orca|Liquidity pools"] ?? {};
  let fileOk = true;
  let fileNote = "rows_final.json not present (embedded copy only)";
  if (existsSync(REVIEW_FILE)) {
    const rec = (JSON.parse(readFileSync(REVIEW_FILE, "utf8")) as { orca: { resultReason: string; tooltip: string; tooltipLength: number; aggregate: number; result: string; scores: { id: string; score: number; previousScore: number; weight: number; why: string; held: string }[] } }).orca;
    fileOk = rec.resultReason === REVIEW_RESULT_REASON && rec.tooltip === REVIEW_TOOLTIP && rec.tooltipLength === REVIEW_TOOLTIP.length
      && rec.aggregate === ORCA_ASSESSMENT_OUTCOME.aggregate && rec.result === ORCA_ASSESSMENT_OUTCOME.result
      && rec.scores.length === 12 && rec.scores.every((s) => s.score === REVIEW_SCORES[s.id] && s.previousScore === AUGUST_SCORES[s.id] && s.weight === byId(s.id)?.weight
        && details[s.id]?.why === s.why && details[s.id]?.held === s.held);
    fileNote = fileOk ? "matches rows_final.json" : "differs from rows_final.json";
  }
  const scoreDetailsSrc = read("state/vettingScoreDetails.ts");
  add("OVR-2: the reason is the review's resultReason verbatim; all 12 parts have a why and a held text (verbatim against rows_final.json when present), the same texts the record carries",
    row?.resultReason === REVIEW_RESULT_REASON && SECURITY_SCORE_DIMENSIONS.every((d) => !!details[d.id]?.why && !!details[d.id]?.held
      && details[d.id]?.why === byId(d.id)?.rationale && details[d.id]?.held === byId(d.id)?.limitingFact && (byId(d.id)?.oneLine ?? "").length > 20) && fileOk,
    fileNote);
  add("OVR-2: the wording is marked approved 2026-12-15, not for review; the August display copy is kept, superseded and not shown",
    /AMENDED 2026-12-15 \(orcaRubricV1AutomatedAssessment[\s\S]{0,400}PRODUCT-OWNER-APPROVED wording \(approved 2026-12-15[\s\S]{0,120}Do NOT regenerate this block\.[\s\S]{0,160}\n  "Orca\|Liquidity pools": \{/.test(scoreDetailsSrc)
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.wordingApproved === true && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.approvedScope.join(",") === "score,result_reason,tooltip"
      && SECURITY_SCORE_DIMENSIONS.every((d) => !!ORCA_SCORE_DETAILS_2026_08_11[d.id]?.why && ORCA_SCORE_DETAILS_2026_08_11[d.id]?.why !== details[d.id]?.why)
      && !/verified that the deployed program matches/.test(JSON.stringify(details)) && /verified that the deployed program matches/.test(JSON.stringify(ORCA_SCORE_DETAILS_2026_08_11)),
    "approved");

  const rubricWeights = Object.fromEntries(getApprovedRiskRubricV1().dimensions.map((d) => [d.id, d.weight]));
  const points = SECURITY_SCORE_DIMENSIONS.reduce((sum, d) => sum + (REVIEW_SCORES[d.id] as number) * d.weight, 0);
  const terms = SECURITY_SCORE_DIMENSIONS.map((d) => `${REVIEW_SCORES[d.id]}×${d.weight}`).join(" + ");
  add("OVR-3: the arithmetic — 12 scores × rubric V1 weights = 671 → 6.71, below the 7 pass mark",
    points === 671 && ORCA_ASSESSMENT_OUTCOME.weightedPoints === 671 && ORCA_ASSESSMENT_OUTCOME.aggregate === 6.71 && points / 100 === 6.71
      && ORCA_AGGREGATE_RESULT.weightedPoints === 671 && ORCA_AGGREGATE_RESULT.totalWeight === 100 && ORCA_AGGREGATE_RESULT.aggregate === 6.71
      && SECURITY_SCORE_DIMENSIONS.every((d) => rubricWeights[d.id] === d.weight && byId(d.id)?.weight === d.weight)
      && ORCA_ASSESSMENT_OUTCOME.arithmetic === `${terms} = 671 → 6.71` && ORCA_ASSESSMENT_OUTCOME.meetsMinimum === false && ORCA_ASSESSMENT_OUTCOME.result === "not_passed"
      && ORCA_ASSESSMENT_OUTCOME.minimumThreshold === 7 && row?.total === ORCA_ASSESSMENT_OUTCOME.aggregate.toFixed(2),
    `${terms} = ${points}`);
  const withScores = (over: Record<string, number>) => SECURITY_SCORE_DIMENSIONS.reduce((sum, d) => sum + (over[d.id] ?? (REVIEW_SCORES[d.id] as number)) * d.weight, 0) / 100;
  const sens = ORCA_ASSESSMENT_OUTCOME.sensitivities;
  add("OVR-3: the recorded sensitivities are the same arithmetic — 6.86, 7.01, 6.59, 6.56, 6.63",
    withScores({ audit_security: 7 }) === sens.audit7 && sens.audit7 === 6.86 && sens.audit7 === ORCA_ASSESSMENT_OUTCOME.proposedAggregate
      && withScores({ audit_security: 7, upgrade_admin_authority: 8 }) === sens.audit7admin8 && withScores({ audit_security: 8 }) === sens.audit8admin7 && sens.audit7admin8 === 7.01
      && withScores({ liquidity_withdrawal: 7 }) === sens.liquidity7 && sens.liquidity7 === 6.59 && withScores({ audit_security: 5 }) === sens.audit5 && sens.audit5 === 6.56
      && withScores({ maturity: 6 }) === sens.maturity6 && sens.maturity6 === 6.63,
    JSON.stringify(sens));

  const changed = SECURITY_SCORE_DIMENSIONS.filter((d) => REVIEW_SCORES[d.id] !== AUGUST_SCORES[d.id]).map((d) => d.id);
  const august = ORCA_DIMENSION_ASSESSMENTS_2026_08_11;
  add("OVR-4: the two changed parts — audit_security 7 → 6 (band partial), upgrade_admin_authority 6 → 7 (band supported); the other ten are unchanged",
    changed.join(",") === "audit_security,upgrade_admin_authority"
      && byId("audit_security")?.score === 6 && byId("audit_security")?.previousScore === 7 && byId("audit_security")?.anchorBand === "partial"
      && byId("upgrade_admin_authority")?.score === 7 && byId("upgrade_admin_authority")?.previousScore === 6 && byId("upgrade_admin_authority")?.anchorBand === "supported"
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.changedParts.audit_security.from === 7 && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.changedParts.audit_security.to === 6
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.changedParts.upgrade_admin_authority.from === 6 && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.changedParts.upgrade_admin_authority.to === 7
      && D.every((d) => d.previousScore === AUGUST_SCORES[d.dimensionId] && (changed.includes(d.dimensionId) || d.previousScore === d.score)),
    changed.join(","));
  add("OVR-4: the August record stays readable — its 12 scores, also 671 → 6.71 (−15 and +15 weighted points)",
    august.length === 12 && august.every((d) => d.score === AUGUST_SCORES[d.dimensionId] && d.weight === byId(d.dimensionId)?.weight && d.rationale.length > 40)
      && ORCA_AGGREGATE_RESULT_2026_08_11.weightedPoints === 671 && ORCA_AGGREGATE_RESULT_2026_08_11.aggregate === 6.71 && ORCA_ASSESSMENT_OUTCOME.previousAggregate === 6.71
      && (6 - 7) * 15 + (7 - 6) * 15 === 0 && ORCA_ASSESSMENT_OUTCOME.interpretation20260811.includes("active verified build") && !ORCA_ASSESSMENT_OUTCOME.interpretation.includes("active verified build"),
    String(ORCA_AGGREGATE_RESULT_2026_08_11.aggregate));

  const [IN, OUT] = ORCA_WALKTHROUGH_ROWS;
  // AMENDED 2026-12-15: the card is hidden until the switch is on (orcaExecutionDecision.exitCard.enabled: false), so
  // the explicit review input is passed to read the card as it will be shown.
  const cards = deriveOrcaExitSuggestions({ ...inputsFor({
    safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), IN, OUT],
  }), orcaExitCardEnabled: true }, FIXTURE_GENERATED_AT);
  const safety = cards.map((c) => (c.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review"));
  const copy = read("state/approvedCopy.ts");
  add("OVR-5: the exit card's Safety review — 6.71 / 10 · Not passed, tooltip = the approved tooltip (175 characters, under the card's 200), marked approved 2026-12-15",
    cards.length === 2 && ORCA_EXIT_SCORE === 6.71
      && safety.every((m) => m?.value === "6.71 / 10" && m.subValue === "Not passed" && m.tooltip === REVIEW_TOOLTIP)
      && ORCA_EXIT_SAFETY_TOOLTIP === REVIEW_TOOLTIP && REVIEW_TOOLTIP.length === 175 && REVIEW_TOOLTIP.length < TOOLTIP_MAX
      && /APPROVED by the\s*\n?\s*\*?\s*product owner 2026-12-15 \(the Orca vetting amendment: score, result reason and tooltip as written\)[\s\S]{0,700}export const ORCA_EXIT_SAFETY_TOOLTIP =/.test(copy)
      && /AMENDED 2026-12-15: was "Liquidity pools carry impermanent-loss risk/.test(copy),
    JSON.stringify(safety.map((m) => m && `${m.value} (${m.subValue})`)));

  const record = read("suggestions/orcaRubricV1AutomatedAssessment.ts");
  add("OVR-6: a dated amendment, not an overwrite — the August decision is kept, the amendment is recorded as approved, and the execution decision still points at this record",
    /AMENDED 2026-12-15 \(re-review; approved by the product owner on 2026-12-15: score, result reason and tooltip as\s*\n \* written\)/.test(record)
      && record.includes("authored under the\n * ws_automated_risk_assessor identity") && record.includes("collected 2026-08-11")
      && ORCA_HUMAN_REVIEW_DECISION.decidedAt === "2026-08-11" && ORCA_HUMAN_REVIEW_DECISION.outcome === "not_passed" && ORCA_HUMAN_REVIEW_DECISION.reopenOn.length === 3
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.decidedAt === "2026-12-15" && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.decidedByRole === "ws_product_owner"
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.decision === "approved_amendment_as_written" && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.outcome === "not_passed"
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.overridesApplied === 0 && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.amends === ORCA_RUBRIC_V1_ASSESSMENT_ID
      && ORCA_EXECUTION_DECISION.vetting === ORCA_RUBRIC_V1_ASSESSMENT_ID,
    ORCA_ASSESSMENT_AMENDMENT_2026_12_15.amendmentId);
  const reopen: readonly string[] = ORCA_ASSESSMENT_AMENDMENT_2026_12_15.reopenOn;
  const triggers: readonly string[] = ORCA_ASSESSMENT_INVALIDATION_TRIGGERS;
  add("OVR-6: re-review conditions are current — a verified build replaces the (met) multisig condition; the policy line stays; the blocker reading awaits the owner",
    reopen.length === 3 && /verified build of the deployed program/.test(reopen[0]) && !reopen.some((x) => /upgrade-authority multisig/.test(x)) && /rubric-policy amendment/.test(reopen[2])
      && ORCA_HUMAN_REVIEW_DECISION.reopenOn[0] === "a documented / proven upgrade-authority multisig"
      && triggers.some((x) => /457,152,296/.test(x)) && triggers.some((x) => /verified build/.test(x)) && triggers.some((x) => /withdraw test/.test(x)) && !triggers.some((x) => /documented \/ proven/.test(x))
      && ORCA_ASSESSMENT_OUTCOME.mandatoryBlockerResult === "not_applied_by_precedent" && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.blockerReading.applied === false
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.blockerReading.confirmedByOwner === true /* AMENDED 2026-12-17: confirmed */ && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.stillOpenWithOwner.length === 5,
    reopen.join(" | "));

  const userFacing = ["components/SuggestionCard.tsx", "components/SuggestionReviewModal.tsx", "pages/DashboardPage.tsx", "suggestions/toSuggestionCard.ts", "pages/VettingPage.tsx"];
  const named = userFacing.filter((f) => /Ashot|ws_product_owner|reviewerId|approvedBy/.test(read(f)));
  add("OVR-7: no reviewer names in user-facing component files", named.length === 0, named.join(",") || "none");
  const others = VETTING_SCORE_ROWS.filter((r) => r.protocol === "Meteora" || r.protocol === "Raydium" || r.protocol === "Hubble").map((r) => `${r.protocol}:${r.total}:${r.vettedOn}`);
  add("OVR-7: no other row moved — Meteora 5.83 and Raydium 6.03 (Aug 11, 2026), Hubble 4.05 (Dec 15, 2026)",
    others.join(",") === "Hubble:4.05:Dec 15, 2026,Meteora:5.83:Aug 11, 2026,Raydium:6.03:Aug 11, 2026", others.join(","));
  return checks;
}
