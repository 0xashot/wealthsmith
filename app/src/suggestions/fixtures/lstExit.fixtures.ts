/**
 * lstExit.fixtures — the exit card for a held LST that did not pass our safety review (2026-12-11).
 *   LXT-1 the decisions and the record: Convert to SOL, from $50, Keep = the Dismiss menu; the two scores and reasons
 *         are the vetting's own
 *   LXT-2 which holdings get a card: mSOL / bSOL held in the wallet (JupSOL passed 2026-12-14 and gets none), priced, ≥ $50 — never JitoSOL, never a
 *         token inside a protocol, never an unpriced or tiny one; one card per token, the whole balance
 *   LXT-3 the card and its review: title, wording, facts, the swap it carries; where it sits (after Trim, before Staking)
 *   LXT-4 Keep: the card carries its dismissal signature; the situation is the token, its share and its score
 *   LXT-5 the review's footer: Keep beside Convert to SOL, which runs the ordinary LST convert swap; the walkthrough
 *         shows it in Demo Mode; the wording is recorded as reviewed by Ashot
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { LST_EXIT_VETTING, MIN_LST_EXIT_USD, deriveLstExitSuggestions, lstExitSuggestionId } from "../lstExitSuggestion";
import { MSOL_V1_ASSESSMENT_OUTCOME } from "../msolRubricV1AutomatedAssessment";
import { STAKING_REVIEW_ROWS, STAKING_VETTING_DECISION, passingLiquidStakingRows } from "../stakingVettingReview20261214";
import { VETTING_SCORE_ROWS } from "../../state/vettingState";
import { LST_EXIT_SAFETY_TOOLTIP } from "../../state/approvedCopy";
import { SUPPORTED_LSTS } from "../../wallet/lstUnderlyingNormalization";
import { CATEGORY_PRIORITY } from "../topPick";
import { toSuggestionCards } from "../toSuggestionCard";
import { buildStakeWalkthroughRail } from "../../pages/stakeWalkthroughFixtures";
import type { WalletPosition } from "../../wallet/walletPosition";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

const lstPos = (productId: string, tokens: number, over: Record<string, unknown> = {}): WalletPosition => ({
  id: `w-${productId}`, source: "wallet", type: "lst", symbol: SUPPORTED_LSTS[productId].symbol, mint: SUPPORTED_LSTS[productId].mint,
  amount: String(Math.round(tokens * 1e9)), uiAmount: tokens, decimals: 9, detection: "recognized_lst_mint", priceUsd: 178, valueUsd: tokens * 178, apy: 6.81, ...over,
}) as unknown as WalletPosition;
const exitsFor = (positions: WalletPosition[]) =>
  deriveLstExitSuggestions({ ...inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), ...positions] }) }, FIXTURE_GENERATED_AT);

export function runLstExitFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const rule = readFileSync(join(root, "suggestions/lstExitSuggestion.ts"), "utf8");

  /* LXT-1 */
  add("LXT-1: the decisions are recorded in the rule — Convert to SOL, $50, the Dismiss menu labelled Keep (2026-12-11)",
    rule.includes("\"Convert to SOL (Recommended)\"") && rule.includes("\"$50 (Recommended)\"") && rule.includes("\"Dismiss menu (Recommended)\"") && MIN_LST_EXIT_USD === 50, "record");
  // AMENDED 2026-12-14 (stakingVettingReview20261214): JupSOL passes (top two with JitoSOL), so it has no exit card; bSOL is
  // re-reviewed at 6.86.
  add("LXT-1: the scores are the recorded aggregates, all not passed (mSOL 6.34, bSOL 6.86); JupSOL passes and has none",
    LST_EXIT_VETTING.msol.score === MSOL_V1_ASSESSMENT_OUTCOME.aggregate && LST_EXIT_VETTING.bsol.score === STAKING_REVIEW_ROWS.bsol.aggregate
      && LST_EXIT_VETTING.bsol.vettedOn === STAKING_VETTING_DECISION.vettedOn && Object.values(LST_EXIT_VETTING).every((v) => v.score < 7)
      && !("jupsol" in LST_EXIT_VETTING) && passingLiquidStakingRows().join(",") === "jitosol,jupsol", JSON.stringify(LST_EXIT_VETTING, ["score"]));
  const rowFor = (product: string) => VETTING_SCORE_ROWS.find((r) => r.product === product);
  add("LXT-1: the reasons and dates are the Vetting page's own, word for word, and each is recorded as not passed",
    ([["msol", "mSOL liquid staking"], ["bsol", "bSOL liquid staking"]] as const).every(([id, product]) => {
      const row = rowFor(product);
      return row != null && row.result === "not_passed" && row.resultReason === LST_EXIT_VETTING[id].reason && row.vettedOn === LST_EXIT_VETTING[id].vettedOn && row.total === LST_EXIT_VETTING[id].score.toFixed(2);
    }), "vettingState");

  /* LXT-2 */
  const three = exitsFor([lstPos("msol", 15.82), lstPos("bsol", 2), lstPos("jupsol", 1)]);
  // JupSOL passed (2026-12-14): held JupSOL gets no exit card, like JitoSOL.
  add("LXT-2: one card per held not-passed token — mSOL, bSOL — each for the whole balance; held JupSOL gets none (it passed)",
    three.map((s) => s.id).join(",") === "lst_exit_msol,lst_exit_bsol" && three[0].reviewDetails?.lstExit?.amountRaw === "15820000000", three.map((s) => s.id).join(","));
  add("LXT-2: never JitoSOL (it passed)", exitsFor([lstPos("jitosol", 20)]).length === 0, "jitosol");
  add("LXT-2: from $50 held — $49.84 gets no card, $50.02 does",
    exitsFor([lstPos("msol", 0.28)]).length === 0 && exitsFor([lstPos("msol", 0.281)]).length === 1, "floor");
  const notHeld = [
    exitsFor([lstPos("msol", 15, { detection: "protocol_api" })]), exitsFor([lstPos("msol", 15, { type: "protocol" })]),
    exitsFor([lstPos("msol", 15, { priceUsd: null })]), exitsFor([lstPos("msol", 15, { amount: "15.0" })]), exitsFor([lstPos("msol", 15, { decimals: 6 })]),
  ];
  add("LXT-2: no card for a token inside a protocol, an unpriced one, or one without a raw 9-decimal balance", notHeld.every((x) => x.length === 0), notHeld.map((x) => x.length).join(","));
  const twoAccounts = exitsFor([lstPos("msol", 10), lstPos("msol", 5.82, { id: "w-msol-2" })]);
  add("LXT-2: two token accounts of the same LST make one card for their sum", twoAccounts.length === 1 && twoAccounts[0].reviewDetails?.lstExit?.amountRaw === "15820000000", JSON.stringify(twoAccounts.map((s) => s.reviewDetails?.lstExit?.amountRaw)));

  /* LXT-3 */
  const m = three[0];
  const card = toSuggestionCards([m])[0];
  add("LXT-3: the card — “Convert mSOL to SOL”, the score in the wording, “Convert 15.82 mSOL”, Review",
    card.title === "Convert mSOL to SOL" && card.description === "mSOL didn’t pass our safety review. Convert it to SOL so it can be staked with an option that passed." /* AMENDED 2026-12-12: "You can also keep it." removed */ && card.impact_text === "Convert 15.82 mSOL" && card.type === "exit_unvetted_lst",
    JSON.stringify({ t: card.title, d: card.description, i: card.impact_text, ty: card.type }));
  const facts = (m.reviewDetails?.metrics ?? []).map((x) => `${x.label}=${x.value}${x.subValue ? `(${x.subValue})` : ""}`);
  add("LXT-3: its review — You hold (with $), Safety review 6.34 / 10 Not passed (a short reason as its tooltip), Current APY",
    // AMENDED 2026-12-11 (Ashot): no "After converting" fact.
    facts.join("|") === "You hold=15.82 mSOL($2,816)|Safety review=6.34 / 10(Not passed)|Current APY=6.81%"
      // AMENDED 2026-12-11 (Ashot): the tooltip is the short reason, not the Vetting page's full one.
      && (m.reviewDetails?.metrics ?? [])[1]?.tooltip === LST_EXIT_SAFETY_TOOLTIP.msol
      && LST_EXIT_SAFETY_TOOLTIP.msol === "A delegation bug cost ~37,000 SOL in missed rewards, with no published postmortem. Our 50,000 mSOL exit test found no viable route. We verified the 0% rewards fee on-chain."
      && Object.values(LST_EXIT_SAFETY_TOOLTIP).every((t) => t.length < 200)
      && !LST_EXIT_SAFETY_TOOLTIP.bsol.includes("couldn’t verify") && !("jupsol" in LST_EXIT_SAFETY_TOOLTIP), facts.join(" | "));
  add("LXT-3: no APY on the row → no Current APY fact (never a written-in rate)",
    !(exitsFor([lstPos("msol", 15, { apy: null })])[0].reviewDetails?.metrics ?? []).some((x) => x.label === "Current APY"), "no apy");
  add("LXT-3: it carries the swap: the suggestion id, the mint, the whole raw balance, the price",
    JSON.stringify(m.reviewDetails?.lstExit) === JSON.stringify({ suggestionId: lstExitSuggestionId("msol"), mint: SUPPORTED_LSTS.msol.mint, symbol: "mSOL", amountRaw: "15820000000", priceUsd: 178 }), JSON.stringify(m.reviewDetails?.lstExit));
  const engineSrc = readFileSync(join(root, "suggestions/engine.ts"), "utf8");
  add("LXT-3: after Trim, before Staking — in the engine's order and in Top Pick priority (it may be the Top Pick: Ashot, 2026-12-11)",
    CATEGORY_PRIORITY.trim < CATEGORY_PRIORITY.lst_exit && CATEGORY_PRIORITY.lst_exit < CATEGORY_PRIORITY.staking
      && engineSrc.indexOf("deriveLstExitSuggestions(inputs") > engineSrc.indexOf("if (trim) candidates.push(trim);") && engineSrc.indexOf("deriveLstExitSuggestions(inputs") < engineSrc.indexOf("const staking = deriveStakingSuggestion"), "order");

  const cardSrc = readFileSync(join(root, "components/SuggestionCard.tsx"), "utf8");
  add("LXT-3: the card's icon is the token's protocol logo — Marinade (mSOL), BlazeStake (bSOL) — not the generic filter icon",
    card.iconProtocolId === "marinade" && toSuggestionCards([three[1]])[0].iconProtocolId === "blazestake"
      && /blazestake: blazestakeUrl/.test(cardSrc) && /if \(card\.iconProtocolId && PROTOCOL_ICONS\[card\.iconProtocolId\]\) return PROTOCOL_ICONS\[card\.iconProtocolId\];/.test(cardSrc), String(card.iconProtocolId));

  /* LXT-4 */
  add("LXT-4: Keep — the card carries a dismissal signature for this token, its share and its score",
    card.dismissalSignature != null && card.dismissalSignature.startsWith("lst_exit:") && card.dismissalSignature.includes(SUPPORTED_LSTS.msol.mint) && card.dismissalSignature.includes("score_6.34"), card.dismissalSignature ?? "none");
  const sameish = exitsFor([lstPos("msol", 15.9)])[0].dismissalSignature;
  const grown = exitsFor([lstPos("msol", 60)])[0].dismissalSignature;
  add("LXT-4: a little more mSOL is the same situation; a holding that grows a lot brings the card back",
    sameish === exitsFor([lstPos("msol", 15.82)])[0].dismissalSignature && grown !== sameish, `${sameish} / ${grown}`);

  /* LXT-5 */
  const footer = readFileSync(join(root, "components/lst/LstExitFooter.tsx"), "utf8");
  const review = readFileSync(join(root, "components/SuggestionReviewModal.tsx"), "utf8");
  add("LXT-5: the review's footer is Keep (the Dismiss durations) beside Convert to SOL; the plain Dismiss footer stands aside",
    review.includes("{details.lstExit && !swapLeg && !lendAction && !stakeAction && (") && review.includes("{onDismiss && !details.lstExit && !details.meteoraExit && !details.hubbleExit && !details.orcaExit && (") /* AMENDED 2026-12-15: the Orca exit card stands aside too */ /* AMENDED 2026-12-12: the Meteora exit card stands aside too */ /* AMENDED 2026-12-15: the Hubble exit card stands aside too */
      && footer.includes("DISMISS_DURATION_OPTIONS") && footer.includes('kind: "menu" as const') && footer.includes("LST_EXIT_KEEP_LABEL") && footer.includes("LST_EXIT_CONVERT_LABEL"), "footer");
  add("LXT-5: Convert to SOL runs the ordinary LST convert swap (token → SOL, the lst_convert lane), started for the user; Back returns to Keep / Convert",
    footer.includes('kind: "convert"') && footer.includes("<LstLegRunner") && !footer.includes("autoStart={false}") && footer.includes("setStarted(false)"), "convert");
  const modalFooter = readFileSync(join(root, "components/ModalActionsFooter.tsx"), "utf8");
  add("LXT-5: after the press, Convert to SOL spins in place and Keep greys while the swap is prepared out of sight; a wallet link to reopen shows the swap's own footer (Ashot, 2026-12-11)",
    footer.includes("busy: preparing") && footer.includes("disabled: preparing") && footer.includes('style={runnerShown ? undefined : { display: "none" }}')
      && footer.includes("REVEAL_AFTER_OFFER_MS") && modalFooter.includes("review-modal__primary-action--busy cta-hold") && modalFooter.includes("disabled={secondaryAction.disabled === true}"), "loading state");
  const rail = buildStakeWalkthroughRail(undefined, [lstPos("msol", 15.82)]);
  add("LXT-5: the walkthrough's “Exit card: mSOL held” is built by the production rail and opens in Demo Mode",
    rail.cards.some((c) => c.id === "lst_exit_msol") && /key: "exit-msol"[^\n]*demo: true[^\n]*openId: "lst_exit_msol"/.test(readFileSync(join(root, "pages/stakeWalkthroughFixtures.ts"), "utf8")), rail.cards.map((c) => c.id).join(","));
  add("LXT-5: the wording is recorded as reviewed by Ashot (2026-12-11), the short tooltips included",
    /EXIT CARD — a held mSOL[\s\S]{0,300}Reviewed by Ashot 2026-12-11/.test(readFileSync(join(root, "state/approvedCopy.ts"), "utf8"))
      && /approved by Ashot\s+\* 2026-12-11 \("yes, both are good"\)/.test(readFileSync(join(root, "state/approvedCopy.ts"), "utf8")), "copy");
  return checks;
}
