/**
 * jupStakingVetting.fixtures — the JUP staking review (jupStakingRubricV1Assessment, 2026-12-17) on the Vetting page.
 *   JSV-1 one row: "JUP staking", 5.62, Not passed, Dec 17, 2026; its 12 scores equal the record; separate from JupSOL and Jupiter Lend
 *   JSV-2 the arithmetic: 12 scores × rubric V1 weights = 562 → 5.62, below the 7 pass mark
 *   JSV-3 reason and the 12 "why" / "held" texts: all present, verbatim against rows_final.json when it is there (a local checkout)
 *   JSV-4 the decisions: never suggested, never offered for sale, the score shown, the blocker reading confirmed (Orca too)
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { SECURITY_SCORE_DIMENSIONS, VETTING_SCORE_ROWS } from "../../state/vettingState";
import { VETTING_SCORE_DETAILS } from "../../state/vettingScoreDetails";
import { getApprovedRiskRubricV1 } from "../riskGovernance";
import { JUP_MINT, resolveAssetOwner, TOKEN_PROGRAM_ID } from "../productAssetOwnership";
import { JUP_STAKING_ASSESSMENT_DECISION, JUP_STAKING_ASSESSMENT_OUTCOME, JUP_STAKING_ASSESSMENT_SCORES } from "../jupStakingRubricV1Assessment";
import { ORCA_ASSESSMENT_AMENDMENT_2026_12_15 } from "../orcaRubricV1AutomatedAssessment";

const REVIEW_FILE = join(process.cwd(), "..", "..", "wealthsmith-port", "tools", "vetting-2026-12-17-jup-staking", "rows_final.json");

export function runJupStakingVettingFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const jupiter = VETTING_SCORE_ROWS.filter((r) => r.protocol === "Jupiter");
  const row = jupiter.find((r) => r.product === "JUP staking");
  add("JSV-1: one JUP staking row — 5.62, Not passed, Dec 17, 2026, its scores equal the record; JupSOL (7.07) and Jupiter Lend (4.22) keep theirs",
    row != null && jupiter.length === 3 && row.icon === "jupiter" && row.total === "5.62" && row.result === "not_passed" && row.vettedOn === JUP_STAKING_ASSESSMENT_DECISION.vettedOn
      && SECURITY_SCORE_DIMENSIONS.every((d) => row.scores[d.id] === JUP_STAKING_ASSESSMENT_SCORES[d.id]?.score)
      && jupiter.some((r) => r.product === "JupSOL liquid staking" && r.total === "7.07") && jupiter.some((r) => r.product === "Jupiter Lend USDC" && r.total === "4.22"),
    jupiter.map((r) => `${r.product} ${r.total}`).join(" | "));

  const rubric = Object.fromEntries(getApprovedRiskRubricV1().dimensions.map((d) => [d.id, d.weight]));
  const points = SECURITY_SCORE_DIMENSIONS.reduce((sum, d) => sum + (JUP_STAKING_ASSESSMENT_SCORES[d.id]?.score ?? 0) * d.weight, 0);
  const terms = SECURITY_SCORE_DIMENSIONS.map((d) => `${JUP_STAKING_ASSESSMENT_SCORES[d.id]?.score}×${d.weight}`).join(" + ");
  add("JSV-2: the arithmetic — 12 scores × rubric V1 weights = 562 → 5.62, below the 7 pass mark",
    points === 562 && points === JUP_STAKING_ASSESSMENT_OUTCOME.weightedPoints && points / 100 === JUP_STAKING_ASSESSMENT_OUTCOME.aggregate
      && SECURITY_SCORE_DIMENSIONS.every((d) => rubric[d.id] === d.weight && JUP_STAKING_ASSESSMENT_SCORES[d.id]?.weight === d.weight)
      && JUP_STAKING_ASSESSMENT_OUTCOME.arithmetic === `${terms} = 562 → 5.62` && JUP_STAKING_ASSESSMENT_OUTCOME.meetsMinimum === false, `${points}`);

  const details = VETTING_SCORE_DETAILS["Jupiter|JUP staking"] ?? {};
  let same = true, note = "rows_final.json not present";
  if (existsSync(REVIEW_FILE)) {
    const rec = (JSON.parse(readFileSync(REVIEW_FILE, "utf8")) as { jup_staking: { resultReason: string; scores: { id: string; score: number; why: string; held: string }[] } }).jup_staking;
    same = rec.resultReason === row?.resultReason && rec.scores.length === 12 && rec.scores.every((x) => details[x.id]?.why === x.why && details[x.id]?.held === x.held && x.score === JUP_STAKING_ASSESSMENT_SCORES[x.id]?.score);
    note = same ? "verbatim" : "differs from rows_final.json";
  }
  add("JSV-3: the reason and the 12 why / held texts are there, verbatim from the review", !!row?.resultReason && SECURITY_SCORE_DIMENSIONS.every((d) => !!details[d.id]?.why && !!details[d.id]?.held) && same, note);

  add("JSV-4: the decisions — not suggested, JUP keeps the owner that keeps it out of Trim, actions only for an existing stake, blocker reading confirmed here and on Orca",
    !JUP_STAKING_ASSESSMENT_DECISION.suggested && !JUP_STAKING_ASSESSMENT_DECISION.jupSuggestedForTrim && JUP_STAKING_ASSESSMENT_DECISION.existingPositionActions
      && resolveAssetOwner(JUP_MINT, TOKEN_PROGRAM_ID) === "jup_staking" && JUP_STAKING_ASSESSMENT_DECISION.blockerReading.confirmedByOwner && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.blockerReading.confirmedByOwner, "recorded");
  return checks;
}
