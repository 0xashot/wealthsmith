/**
 * stakingVettingReview.fixtures — the December 2026 staking re-review and the grouped Sanctum-list rows (2026-12-14).
 *   SVR-1 every re-reviewed / new row on the Vetting page equals the record: protocol, product, the 12 scores, the
 *         total, the result and the date; each total is the weighted aggregate of its scores
 *   SVR-2 "only top 2 passes": JitoSOL and JupSOL pass; bSOL does not; a grouped row never passes, even at 7.05
 *   SVR-3 every row has a "why" and a "what holds it back" for all 12 parts
 *   SVR-4 the same code scores the same: the three programs' rows share their program-level parts
 */
import type { FixtureCheck } from "./fixtureCheck";
import { STAKING_REVIEW_ROWS, STAKING_VETTING_DECISION, passingLiquidStakingRows, type StakingReviewRowKey } from "../stakingVettingReview20261214";
import { SECURITY_SCORE_DIMENSIONS, VETTING_SCORE_ROWS } from "../../state/vettingState";
import { VETTING_SCORE_DETAILS } from "../../state/vettingScoreDetails";

export function runStakingVettingReviewFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const keys = Object.keys(STAKING_REVIEW_ROWS) as StakingReviewRowKey[];
  const weighted = (scores: Readonly<Record<string, number>>) =>
    Math.round(SECURITY_SCORE_DIMENSIONS.reduce((sum, d) => sum + (scores[d.id] as number) * d.weight, 0)) / 100;

  const mismatches = keys.filter((k) => {
    const r = STAKING_REVIEW_ROWS[k];
    const row = VETTING_SCORE_ROWS.find((v) => v.protocol === r.protocol && v.product === r.product);
    return !row || row.total !== r.aggregate.toFixed(2) || row.result !== r.result || row.vettedOn !== STAKING_VETTING_DECISION.vettedOn
      || SECURITY_SCORE_DIMENSIONS.some((d) => row.scores[d.id] !== r.scores[d.id]) || weighted(r.scores) !== r.aggregate;
  });
  add("SVR-1: every re-reviewed and new staking row on the page equals the record, and each total is its weighted aggregate",
    keys.length === 6 && mismatches.length === 0, mismatches.join(",") || "all six");

  add("SVR-2: only the top two liquid staking tokens pass (JitoSOL, JupSOL); bSOL does not; grouped rows never do",
    passingLiquidStakingRows().join(",") === "jitosol,jupsol"
      && STAKING_REVIEW_ROWS.jitosol.result === "passed" && STAKING_REVIEW_ROWS.jupsol.result === "passed" && STAKING_REVIEW_ROWS.bsol.result === "not_passed"
      && keys.filter((k) => STAKING_REVIEW_ROWS[k].memberCount !== undefined).every((k) => STAKING_REVIEW_ROWS[k].result === "not_passed")
      && STAKING_REVIEW_ROWS.sanctumValidatorGroup.aggregate >= 7 && STAKING_VETTING_DECISION.groupedRowsNeverSuggested === true,
    passingLiquidStakingRows().join(","));

  const missing = keys.flatMap((k) => {
    const r = STAKING_REVIEW_ROWS[k];
    const d = VETTING_SCORE_DETAILS[`${r.protocol}|${r.product}`] ?? {};
    return SECURITY_SCORE_DIMENSIONS.filter((x) => !(d[x.id]?.why && d[x.id]?.held)).map((x) => `${k}.${x.id}`);
  });
  add("SVR-3: every row has a why and a held text for all 12 parts", missing.length === 0, missing.join(",") || "complete");

  const programLevel = ["audit_security", "upgrade_admin_authority", "strategy_complexity", "oracle_risk"] as const;
  const sanctumRows: StakingReviewRowKey[] = ["jupsol", "sanctumMultiGroup", "sanctumValidatorGroup"];
  add("SVR-4: the same code scores the same — Audits, Admin authority, Complexity and Oracles match across the Sanctum-program rows",
    programLevel.every((id) => new Set(sanctumRows.map((k) => STAKING_REVIEW_ROWS[k].scores[id])).size === 1)
      && STAKING_REVIEW_ROWS.bsol.scores.audit_security === STAKING_REVIEW_ROWS.stakePoolGroup.scores.audit_security
      && STAKING_REVIEW_ROWS.bsol.scores.upgrade_admin_authority === STAKING_REVIEW_ROWS.stakePoolGroup.scores.upgrade_admin_authority,
    "consistent");
  return checks;
}
