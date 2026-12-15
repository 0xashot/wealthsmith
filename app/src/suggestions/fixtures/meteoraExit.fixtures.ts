/**
 * meteoraExit.fixtures — the exit card for a held Meteora liquidity position (2026-12-12).
 *   MXT-1 the decisions and the record: one card per position, all three pool types, straight to the review at Max,
 *         from $50; the score is the vetting's own
 *   MXT-2 which rows get a card: a Meteora row with its own position and two tokens, priced, ≥ $50 — DLMM, DAMM v2 and
 *         DAMM v1; never a tiny, unpriced or ordinary row; one card per position
 *   MXT-3 the card and its review: title, wording, facts, the row snapshot it carries; where it sits (with the LST exit)
 *   MXT-4 Keep: the card carries its dismissal signature (the position, its share, the score)
 *   MXT-5 the review's footer: Keep beside Withdraw All, which asks for the 100% plan and shows the shared review; the
 *         row's Withdraw dialog uses the same steps; the walkthrough runs on the pretend seam; wording reviewed and approved by Ashot (2026-12-14)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { METEORA_EXIT_SCORE, MIN_METEORA_EXIT_USD, deriveMeteoraExitSuggestions, meteoraExitSuggestionId } from "../meteoraExitSuggestion";
import { METEORA_EXECUTION_DECISION } from "../meteoraExecutionDecision";
import { METEORA_ASSESSMENT_OUTCOME } from "../meteoraRubricV1AutomatedAssessment";
import { VETTING_SCORE_ROWS } from "../../state/vettingState";
import { METEORA_EXIT_SAFETY_TOOLTIP } from "../../state/approvedCopy";
import { CATEGORY_PRIORITY } from "../topPick";
import { toSuggestionCards } from "../toSuggestionCard";
import { METEORA_WALKTHROUGH_ROWS } from "../../pages/meteoraWalkthroughFixtures";
import { buildStakeWalkthroughRail } from "../../pages/stakeWalkthroughFixtures";
import type { WalletPosition } from "../../wallet/walletPosition";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

const [DLMM, V2, V1] = METEORA_WALKTHROUGH_ROWS;
const withValue = (row: WalletPosition, valueUsd: number | null, over: Record<string, unknown> = {}): WalletPosition => ({ ...row, valueUsd, ...over }) as WalletPosition;
const exitsFor = (positions: WalletPosition[]) =>
  deriveMeteoraExitSuggestions({ ...inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), ...positions] }) }, FIXTURE_GENERATED_AT);

export function runMeteoraExitFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const rule = readFileSync(join(root, "suggestions/meteoraExitSuggestion.ts"), "utf8");
  const decision = readFileSync(join(root, "suggestions/meteoraExecutionDecision.ts"), "utf8");

  /* MXT-1 */
  const ec = METEORA_EXECUTION_DECISION.exitCard;
  add("MXT-1: the decisions are recorded — one card per position, all three pool types, straight to the review at Max (Ashot, 2026-12-12), from $50",
    ec.perPosition === true && ec.poolTypes.join(",") === "dlmm,damm_v2,damm_v1" && ec.opensReviewDirectly === true && ec.endsIn === "remove_all"
      && MIN_METEORA_EXIT_USD === 50 && /AMENDED 2026-12-12/.test(decision) && rule.includes("ONE CARD PER POSITION") && rule.includes("STRAIGHT TO THE REVIEW"), JSON.stringify(ec));
  const row = VETTING_SCORE_ROWS.find((r) => r.protocol === "Meteora");
  add("MXT-1: the score is the rubric's aggregate and the Vetting page's own (5.83, not passed)",
    METEORA_EXIT_SCORE === METEORA_ASSESSMENT_OUTCOME.aggregate && row?.total === METEORA_EXIT_SCORE.toFixed(2) && row?.result === "not_passed" && METEORA_EXIT_SCORE < 7, String(row?.total));

  /* MXT-2 */
  const three = exitsFor([withValue(DLMM, 1240), withValue(V2, 445), withValue(V1, 238)]);
  add("MXT-2: one card per position — DLMM, DAMM v2 and DAMM v1 alike",
    three.map((s) => s.reviewDetails?.meteoraExit?.row.lpPosition.poolType).join(",") === "dlmm,damm_v2,damm_v1"
      && three.map((s) => s.id).join(",") === [DLMM, V2, V1].map((r) => meteoraExitSuggestionId(r.lpPosition!.position)).join(","), three.map((s) => s.id).join(","));
  add("MXT-2: from $50 — $49.99 gets no card, $50 does",
    exitsFor([withValue(DLMM, 49.99)]).length === 0 && exitsFor([withValue(DLMM, 50)]).length === 1, "floor");
  const none = [
    exitsFor([withValue(DLMM, null)]), exitsFor([withValue(DLMM, 900, { lpPosition: undefined })]),
    exitsFor([withValue(DLMM, 900, { legs: [DLMM.legs![0]] })]),
  ];
  add("MXT-2: no card for an unpriced row, a row without its own position, or a row without two tokens", none.every((x) => x.length === 0), none.map((x) => x.length).join(","));

  /* MXT-3 */
  const d = three[0];
  const card = toSuggestionCards([d])[0];
  add("MXT-3: the card — “Withdraw SOL/USDC from Meteora”, the score in the wording, the Meteora logo, Review",
    card.title === "Withdraw SOL/USDC from Meteora" && card.description === "Meteora didn’t pass our safety review (5.83 / 10). Withdraw your SOL/USDC position to get both tokens back in your wallet."
      && card.impact_text === "Withdraw 4.2 SOL + 610 USDC" && card.type === "exit_unvetted_lp" && card.iconProtocolId === "meteora",
    JSON.stringify({ t: card.title, d: card.description, i: card.impact_text, ty: card.type, ic: card.iconProtocolId }));
  const facts = (d.reviewDetails?.metrics ?? []).map((x) => `${x.label}=${x.value}${x.subValue ? `(${x.subValue})` : ""}`);
  add("MXT-3: its review — You hold (with $), Safety review 5.83 / 10 Not passed (a short reason as its tooltip), Unclaimed fees when there are any",
    facts.join("|") === "You hold=4.2 SOL + 610 USDC($1,240)|Safety review=5.83 / 10(Not passed)|Unclaimed fees=$12.59(Collected when you withdraw)"
      && (d.reviewDetails?.metrics ?? [])[1]?.tooltip === METEORA_EXIT_SAFETY_TOOLTIP && METEORA_EXIT_SAFETY_TOOLTIP.length < 200
      && !(exitsFor([withValue(V1, 238)])[0].reviewDetails?.metrics ?? []).some((x) => x.label === "Unclaimed fees"), facts.join(" | "));
  add("MXT-3: it carries the row: its pair, its two tokens, its position — what the withdrawal needs",
    JSON.stringify(d.reviewDetails?.meteoraExit?.row.lpPosition) === JSON.stringify(DLMM.lpPosition) && d.reviewDetails?.meteoraExit?.row.symbol === "SOL/USDC"
      && d.reviewDetails?.meteoraExit?.row.legs.map((l) => l.mint).join(",") === DLMM.legs!.map((l) => l.mint).join(","), JSON.stringify(d.reviewDetails?.meteoraExit));
  const engineSrc = readFileSync(join(root, "suggestions/engine.ts"), "utf8");
  add("MXT-3: beside the LST exit cards — after Trim, before Staking, in the engine's order and in Top Pick priority",
    CATEGORY_PRIORITY.meteora_exit === CATEGORY_PRIORITY.lst_exit
      && engineSrc.indexOf("deriveMeteoraExitSuggestions(inputs") > engineSrc.indexOf("deriveLstExitSuggestions(inputs") && engineSrc.indexOf("deriveMeteoraExitSuggestions(inputs") < engineSrc.indexOf("const staking = deriveStakingSuggestion"), "order");

  /* MXT-4 */
  add("MXT-4: Keep — the card carries a dismissal signature for this position, its share and the score",
    card.dismissalSignature != null && card.dismissalSignature.startsWith("meteora_exit:") && card.dismissalSignature.includes(DLMM.lpPosition!.position) && card.dismissalSignature.includes("score_5.83"), card.dismissalSignature ?? "none");
  const grown = exitsFor([withValue(DLMM, 9000)])[0].dismissalSignature;
  add("MXT-4: a position that grows a lot brings the card back", grown !== d.dismissalSignature, `${d.dismissalSignature} / ${grown}`);

  /* MXT-5 */
  const footer = readFileSync(join(root, "components/meteora/MeteoraExitFooter.tsx"), "utf8");
  const review = readFileSync(join(root, "components/SuggestionReviewModal.tsx"), "utf8");
  const modal = readFileSync(join(root, "components/meteora/MeteoraWithdrawModal.tsx"), "utf8");
  add("MXT-5: the review's footer is Keep (the Dismiss durations) beside Withdraw All; the plain Dismiss footer stands aside",
    review.includes("{details.meteoraExit && !details.lstExit && !swapLeg && !lendAction && !stakeAction && (") && review.includes("{onDismiss && !details.lstExit && !details.meteoraExit && !details.hubbleExit && !details.orcaExit && (") /* AMENDED 2026-12-15: the Hubble exit card stands aside too */ /* AMENDED 2026-12-15: the Orca exit card stands aside too */
      && footer.includes("DISMISS_DURATION_OPTIONS") && footer.includes('kind: "menu" as const') && footer.includes("METEORA_EXIT_WITHDRAW_LABEL"), "footer");
  add("MXT-5: Withdraw All asks for the WHOLE position (10,000 bps), spinning in place with Keep greyed, then shows the shared review",
    footer.includes("const ALL_BPS = 10_000;") && footer.includes("flow.start(ALL_BPS)") && footer.includes("busy: preparing") && footer.includes("disabled: preparing")
      && footer.includes("<MeteoraWithdrawSteps flow={flow} onClose={onClose} />") && modal.includes("<MeteoraWithdrawSteps flow={flow} onClose={onClose} />"), "flow");
  const rail = buildStakeWalkthroughRail(undefined, [DLMM]);
  const page = readFileSync(join(root, "pages/SwapWalkthroughPage.tsx"), "utf8");
  add("MXT-5: the walkthrough's “Exit card: Meteora position” is built by the production rail, on the pretend Meteora seam (never a real wallet)",
    rail.cards.some((c) => c.id === meteoraExitSuggestionId(DLMM.lpPosition!.position))
      && /<StakeExecutionSeamContext\.Provider value=\{stakeSeam\}>\s*<MeteoraWithdrawSeamContext\.Provider value=\{railMeteoraSeam\}>/.test(page), rail.cards.map((c) => c.id).join(","));
  add("MXT-5: the wording is recorded as reviewed and approved by Ashot (2026-12-14)",
    /METEORA EXIT CARD[\s\S]{0,120}Reviewed and approved by Ashot 2026-12-14/.test(readFileSync(join(root, "state/approvedCopy.ts"), "utf8")), "copy");
  return checks;
}
