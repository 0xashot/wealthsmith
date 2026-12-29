/**
 * paxgVetting.fixtures — PAXG on the Vetting page (paxgTokenRubricAssessment, 2026-12-28).
 *   PXV-1 the row exists only while the gold class is on, in its alphabetical place; every other row is unchanged
 *   PXV-2 the arithmetic: 6 scores × the token rubric's weights = 480 → 4.80, under 7; row, record and weights agree
 *   PXV-3 the reason carries the owner's ruling AND the score's own result; every part has both texts; the mint-key fact is right
 *   PXV-4 the drawer picks the six token parts for this row and the twelve for the others
 *   PXV-5 the Support answer on vetting names the exception while gold is on, and is unchanged while it is off
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { SECURITY_SCORE_DIMENSIONS, TOKEN_SCORE_DIMENSIONS, VETTING_SCORE_ROWS, filterVettingRows, visibleVettingRows } from "../../state/vettingState";
import { VETTING_SCORE_DETAILS } from "../../state/vettingScoreDetails";
import { SUPPORT_FAQ, filterFaq } from "../../state/supportFaq";
import { withGoldClass } from "../../wallet/goldClass";
import { PAXG_TOKEN_ASSESSMENT as A } from "../paxgTokenRubricAssessment";

export function runPaxgVettingFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const off = withGoldClass(false, () => visibleVettingRows());
  const on = withGoldClass(true, () => visibleVettingRows());
  const at = on.findIndex((r) => r.protocol === "Paxos");
  const row = on[at];
  add("PXV-1: PAXG is listed only while gold is on, between Orca and Raydium; the other rows are untouched",
    off === VETTING_SCORE_ROWS && !off.some((r) => r.protocol === "Paxos") && on.length === off.length + 1
      && on[at - 1]?.protocol === "Orca" && on[at + 1]?.protocol === "Raydium"
      && JSON.stringify(on.filter((r) => r !== row)) === JSON.stringify(off)
      && filterVettingRows(on, "paxg").length === 1 && filterVettingRows(on, "gold").length === 1,
    `${off.length} → ${on.length}, at ${at}`);

  const points = TOKEN_SCORE_DIMENSIONS.reduce((n, d) => n + (A.scores[d.id]?.score ?? NaN) * d.weight, 0);
  add("PXV-2: 6 scores × weights = 480 → 4.80, under the pass mark; the row equals the record",
    TOKEN_SCORE_DIMENSIONS.length === 6 && TOKEN_SCORE_DIMENSIONS.reduce((n, d) => n + d.weight, 0) === 100
      && points === A.weightedPoints && points / 100 === A.aggregate && A.aggregate < A.passMark && !A.meetsPassMark
      && row?.total === A.aggregate.toFixed(2) && row.vettedOn === A.vettedOn && row.rubric === "token"
      && Object.keys(row.scores).length === 6 && TOKEN_SCORE_DIMENSIONS.every((d) => A.scores[d.id]?.weight === d.weight && row.scores[d.id] === A.scores[d.id]?.score),
    `${points}`);

  const details = VETTING_SCORE_DETAILS[`${row?.protocol}|${row?.product}`] ?? {};
  const reason = row?.resultReason ?? "";
  add("PXV-3: the reason has the owner's ruling and the score's own result; six parts with both texts; the admin key is not the only one that can create PAXG",
    row?.result === A.ruling.result && reason.startsWith("PAXG passed as the most reliable of six gold-linked tokens we reviewed on Solana")
      && reason.includes(`Its score of ${A.aggregate.toFixed(2)} falls below our usual threshold of ${A.passMark}`)
      && Object.keys(details).length === 6 && TOKEN_SCORE_DIMENSIONS.every((d) => !!details[d.id]?.why && !!details[d.id]?.held)
      && !!details.keys?.held?.includes("so can four accounts run by Paxos’s programs"),
    reason.slice(0, 60));

  const drawer = readFileSync(`${process.cwd()}/src/components/VettingDetailDrawer.tsx`, "utf8");
  add("PXV-4: the drawer shows the token parts for a token row only; no other row uses the token rubric",
    drawer.includes('row.rubric === "token" ? TOKEN_SCORE_DIMENSIONS : SECURITY_SCORE_DIMENSIONS')
      && off.every((r) => r.rubric === undefined) && TOKEN_SCORE_DIMENSIONS.every((d) => !SECURITY_SCORE_DIMENSIONS.some((s) => s.id === d.id)),
    "wiring");

  const faqOff = withGoldClass(false, () => filterFaq(""));
  const faqOn = withGoldClass(true, () => filterFaq(""));
  const texts = (faq: typeof faqOn) => faq.flatMap((c) => c.items.flatMap((i) => i.answer.map((b) => `${i.id}: ${JSON.stringify(b)}`)));
  const before = texts(faqOff), after = texts(faqOn);
  const changed = after.filter((t, i) => t !== before[i]);
  add("PXV-5: with gold on, one Support sentence changes and names the exception; with gold off the FAQ is the canonical one",
    faqOff === SUPPORT_FAQ && after.length === before.length && changed.length === 1
      && changed[0] === `faq.protocols.vetting: "Each candidate carries a reviewed risk score, and options that fall below the minimum bar are not recommended, unless the Vetting page explains why we made an exception."`
      && withGoldClass(true, () => filterFaq("made an exception")).length === 1 && withGoldClass(false, () => filterFaq("made an exception")).length === 0,
    changed.join(" | "));
  return checks;
}
