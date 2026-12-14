/**
 * stakingOptionChoice.fixtures — the staking suggestion suggests the BEST option, not an "or" (2026-12-11).
 *   SOC-1 the rule as decided: APY × score / 10, highest wins, a tie goes to the higher score; the scores are the vetting's
 *   SOC-2 only live rates compete: a missing or implausible rate drops that option; with none there is no choice
 *   SOC-3 the engine: native stays on today's figures; JitoSOL is suggested when it is the better option — its card,
 *         review and the exact amount it carries; native's in-app stake is not offered beside it
 *   SOC-4 the rail turns it into the review's footer (the swap of that SOL for JitoSOL), and the review runs the swap
 *   SOC-5 the walkthrough shows it in Demo Mode (copy reviewed and approved by Ashot)
 *   SOC-6 JupSOL competes too since it passed (stakingVettingReview20261214, "only top 2 passes"): the same rule, its own
 *         card, review and swap when it is the best option
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { STAKING_OPTION_CHOICE_DECISION, STAKING_OPTION_SCORES, chooseStakingOption, jitosolBreakEvenApyPct } from "../stakingOptionChoice";
import { STAKING_REVIEW_ROWS } from "../stakingVettingReview20261214";
import { NATIVE_STAKING_V1_ASSESSMENT_OUTCOME } from "../nativeStakingRubricV1AutomatedAssessment";
import { deriveStakingSuggestion } from "../stakingSuggestion";
import { JITOSOL_MINT, JUPSOL_MINT, type LiveMarketFigures } from "../marketData/marketDataContracts";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import { buildStakeWalkthroughRail } from "../../pages/stakeWalkthroughFixtures";
import { toSuggestionCards } from "../toSuggestionCard";
import { FIXTURE_GENERATED_AT, allocationFixture, bufferFixture, inputsFor, solPosition } from "./engineFixtureHarness";

const AT = "2026-12-11T07:12:18.000Z";
const market = (native: number | null, jito: number | null, jup: number | null = null): LiveMarketFigures => ({
  network: { slotMs: 214.6, epoch: 1110, epochSeconds: 92_700, observedAt: AT },
  nativeStaking: native == null ? null : { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct: native, commissionPct: 5, rewardEpoch: 1110, observedAt: AT },
  jitoSol: jito == null ? null : { mint: JITOSOL_MINT, apyPct: jito, observedAt: AT },
  jupSol: jup == null ? null : { mint: JUPSOL_MINT, apyPct: jup, observedAt: AT },
});
const funded = bufferFixture(5000, 1000, 3);
const aligned = allocationFixture(15000, 62, 2);
const stakingFor = (sol: number, live: LiveMarketFigures | null) =>
  deriveStakingSuggestion({ ...inputsFor({ safetyBuffer: funded, allocation: aligned, positions: [solPosition(sol)] }), liveMarket: live }, FIXTURE_GENERATED_AT);

export function runStakingOptionChoiceFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  /* SOC-1 */
  add("SOC-1: the decision is recorded — the product owner's words, APY × score, ties to the higher score, 2026-12-11",
    STAKING_OPTION_CHOICE_DECISION.rule === "apy_times_score" && STAKING_OPTION_CHOICE_DECISION.tieBreak === "higher_score" && STAKING_OPTION_CHOICE_DECISION.decidedAt === "2026-12-11"
      && STAKING_OPTION_CHOICE_DECISION.ownerWords.some((w) => w.includes("APY × score")), JSON.stringify(STAKING_OPTION_CHOICE_DECISION));
  // AMENDED 2026-12-14: the liquid staking scores are the December re-review's (JitoSOL 7.08, JupSOL 7.07 — the top two).
  add("SOC-1: the scores are the vetting's recorded aggregates (native 8.19, JitoSOL 7.08, JupSOL 7.07), all passed",
    STAKING_OPTION_SCORES.native === NATIVE_STAKING_V1_ASSESSMENT_OUTCOME.aggregate
      && STAKING_OPTION_SCORES.jitosol === STAKING_REVIEW_ROWS.jitosol.aggregate && STAKING_REVIEW_ROWS.jitosol.result === "passed" && STAKING_OPTION_SCORES.jitosol === 7.08
      && STAKING_OPTION_SCORES.jupsol === STAKING_REVIEW_ROWS.jupsol.aggregate && STAKING_REVIEW_ROWS.jupsol.result === "passed" && STAKING_OPTION_SCORES.jupsol === 7.07,
    `${STAKING_OPTION_SCORES.native} / ${STAKING_OPTION_SCORES.jitosol} / ${STAKING_OPTION_SCORES.jupsol}`);
  const today = chooseStakingOption({ native: 4.992907878851471, jitosol: 4.994218657689808 });
  add("SOC-1: the live figures read 2026-12-11 (native 4.99%, JitoSOL 4.99%) → native (4.09 against 3.54)",
    today.chosen === "native" && Math.abs(today.ranked[0].value - 4.0892) < 0.001 && Math.abs(today.ranked[1].value - 3.5359) < 0.001, JSON.stringify(today.ranked));
  const be = jitosolBreakEvenApyPct(4.99);
  add("SOC-1: JitoSOL needs ≈1.157× native's APY — with native at 4.99%, 5.77%; just under → native, just over → JitoSOL",
    Math.abs(be - 4.99 * 8.19 / 7.08) < 1e-9 && chooseStakingOption({ native: 4.99, jitosol: 5.76 }).chosen === "native" && chooseStakingOption({ native: 4.99, jitosol: 5.78 }).chosen === "jitosol", be.toFixed(4));
  const tie = chooseStakingOption({ native: STAKING_OPTION_SCORES.jitosol, jitosol: STAKING_OPTION_SCORES.native });
  add("SOC-1: an exact tie goes to the higher score (native)", Math.abs(tie.ranked[0].value - tie.ranked[1].value) < 1e-9 && tie.chosen === "native", JSON.stringify(tie.ranked));

  /* SOC-2 */
  add("SOC-2: native without a live rate does not compete — JitoSOL with one is the choice",
    chooseStakingOption({ native: null, jitosol: 4.9 }).chosen === "jitosol" && chooseStakingOption({ native: undefined, jitosol: 4.9 }).ranked.length === 1, "native missing");
  add("SOC-2: JitoSOL without a live rate does not compete", chooseStakingOption({ native: 4.8, jitosol: null }).chosen === "native", "jito missing");
  add("SOC-2: neither rate → no choice (the caller keeps its no-rate path)", chooseStakingOption({ native: null, jitosol: null }).chosen === null, "none");
  const odd = chooseStakingOption({ native: 4.8, jitosol: 90 });
  add("SOC-2: an implausible rate (outside the staking sanity range) or NaN is treated as no rate, never as a winner",
    odd.chosen === "native" && odd.ranked.length === 1 && chooseStakingOption({ native: Number.NaN, jitosol: 5 }).ranked.length === 1, JSON.stringify(odd.ranked));

  /* SOC-3 */
  const nativeDay = stakingFor(60, market(4.99, 4.99));
  add("SOC-3: today's figures — the native suggestion, unchanged (Jupiter, in-app stake, no swap)",
    nativeDay?.stakeExecution?.amountLamports === "59900000000" && nativeDay.lstStakeExecution === undefined && nativeDay.titleOverride === undefined
      && nativeDay.protocolSelection?.selectedProtocolName === "Jupiter", JSON.stringify({ t: nativeDay?.titleOverride, p: nativeDay?.protocolSelection?.selectedProtocolName }));
  const jitoDay = stakingFor(60, market(4.82, 5.9));
  const jitoCard = jitoDay ? toSuggestionCards([jitoDay])[0] : null;
  add("SOC-3: JitoSOL the better option — the card says “Stake SOL with JitoSOL”, the same 59.9 SOL, its live APY",
    jitoDay?.titleOverride === "Stake SOL with JitoSOL" && jitoCard?.title === "Stake SOL with JitoSOL" && jitoDay.impactTextOverride === "Stake 59.9 SOL"
      && jitoDay.reviewDetails?.summary.title === "Stake SOL with JitoSOL" && (jitoDay.descriptionOverride ?? "").includes("Swap it for JitoSOL to earn an estimated 5.9% APY"),
    JSON.stringify({ card: jitoCard?.title, review: jitoDay?.reviewDetails?.summary.title, impact: jitoDay?.impactTextOverride, d: jitoDay?.descriptionOverride }));
  add("SOC-3: it carries the swap — JitoSOL's mint, exactly the native stake's lamports, the live APY, the SOL price — and NO native stake",
    jitoDay?.lstStakeExecution?.mint === JITOSOL_MINT && jitoDay.lstStakeExecution.amountLamports === "59900000000" && jitoDay.lstStakeExecution.apyPct === 5.9
      && jitoDay.lstStakeExecution.solPriceUsd > 0 && jitoDay.stakeExecution === undefined, JSON.stringify(jitoDay?.lstStakeExecution));
  const labels = (jitoDay?.reviewDetails?.metrics ?? []).map((m) => `${m.label}=${m.value}`);
  add("SOC-3: its review — Stake, Token, Estimated APY, yearly rewards, Safety review 7.08 / 10 (why: native's figures), Exit any time",
    labels.join("|") === "Stake=59.9 SOL|Token=JitoSOL|Estimated APY=5.9%|Estimated yearly rewards=~$" + labels[3]?.split("$")[1] + "|Safety review=7.08 / 10|Exit=Any time"
      && (jitoDay?.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review")?.tooltip?.includes("Native staking: 4.82% APY, 8.19 / 10") === true, labels.join(" | "));
  const noNativeRate = stakingFor(60, market(null, 5.0));
  add("SOC-3: native's live rate missing, JitoSOL's present → JitoSOL (not the no-rate hand-off); the tooltip says native's rate is missing",
    noNativeRate?.lstStakeExecution?.apyPct === 5.0 && noNativeRate.reviewDetails?.externalLink === undefined
      && (noNativeRate.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review")?.tooltip?.includes("live rate isn’t available") === true, JSON.stringify(noNativeRate?.titleOverride));
  const noRates = stakingFor(60, market(null, null));
  add("SOC-3: no live rate at all → the no-rate native card, as before (hand-off to Jupiter, nothing in-app)",
    noRates?.lstStakeExecution === undefined && noRates?.stakeExecution === undefined && noRates?.reviewDetails?.externalLink?.url === "https://jup.ag/stake", JSON.stringify(noRates?.reviewDetails?.externalLink));
  add("SOC-3: under native's 1 SOL minimum there is still no staking card (the floor is unchanged)", stakingFor(1.05, market(4.82, 5.9)) === null, "0.95 SOL eligible");

  /* SOC-6 */
  const jupBest = chooseStakingOption({ native: 4.82, jitosol: 5.9, jupsol: 6.1 });
  add("SOC-6: JupSOL competes on the same rule — APY × score; the best of three wins, an option without a rate drops out",
    jupBest.chosen === "jupsol" && jupBest.ranked.map((o) => o.id).join(",") === "jupsol,jitosol,native"
      && chooseStakingOption({ native: 4.82, jitosol: 5.9, jupsol: 5.9 }).chosen === "jitosol"
      && chooseStakingOption({ native: 4.82, jitosol: null, jupsol: null }).chosen === "native"
      && chooseStakingOption({ native: null, jitosol: null, jupsol: 5.0 }).chosen === "jupsol",
    JSON.stringify(jupBest.ranked));
  const jupDay = stakingFor(60, market(4.82, 5.9, 6.1));
  const jupLabels = (jupDay?.reviewDetails?.metrics ?? []).map((m) => `${m.label}=${m.value}`);
  add("SOC-6: JupSOL the better option — “Stake SOL with JupSOL”, Jupiter liquid staking, its own swap, Safety review 7.07 / 10",
    jupDay?.titleOverride === "Stake SOL with JupSOL" && (jupDay.descriptionOverride ?? "").includes("Swap it for JupSOL to earn an estimated 6.1% APY")
      && jupDay.lstStakeExecution?.mint === JUPSOL_MINT && jupDay.lstStakeExecution.symbol === "JupSOL" && jupDay.lstStakeExecution.amountLamports === "59900000000"
      && jupDay.stakeExecution === undefined && jupDay.protocolSelection?.selectedProtocolName === "Jupiter"
      && jupLabels.includes("Token=JupSOL") && jupLabels.includes("Safety review=7.07 / 10")
      && (jupDay.reviewDetails?.metrics ?? []).find((m) => m.label === "Token")?.subValue === "Jupiter liquid staking"
      && (jupDay.reviewDetails?.metrics ?? []).find((m) => m.label === "Exit")?.tooltip === "Swap JupSOL back to SOL whenever you like. There is no unstaking wait.",
    jupLabels.join(" | "));
  add("SOC-6: the “why this option” tooltip names native and the other liquid staking token that was weighed",
    (jupDay?.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review")?.tooltip
      === "Chosen by weighing each option’s APY by its safety score. Native staking: 4.82% APY, 8.19 / 10. JitoSOL: 5.9% APY, 7.08 / 10.",
    String((jupDay?.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review")?.tooltip));
  // JitoSOL's wording did not change: the same sentences, now built from its name.
  add("SOC-6: JitoSOL's card reads exactly as before",
    jitoDay?.reviewDetails?.metrics.find((m) => m.label === "Token")?.subValue === "Jito liquid staking"
      && jitoDay?.reviewDetails?.metrics.find((m) => m.label === "Exit")?.tooltip === "Swap JitoSOL back to SOL whenever you like. There is no unstaking wait.",
    "copy");

  /* SOC-4 */
  const rail = buildStakeWalkthroughRail(market(4.82, 5.9));
  const action = rail.stakeActionById?.staking_idle_sol;
  add("SOC-4: the rail hands the review the JitoSOL swap for exactly the card's amount (one action, the stake variant marked lst)",
    action?.amountLamports === "59900000000" && action.lst?.mint === JITOSOL_MINT && action.lst.symbol === "JitoSOL" && action.apyText === "~5.90%", JSON.stringify(action));
  const nativeRail = buildStakeWalkthroughRail(market(4.82, 4.93));
  add("SOC-4: on Demo's figures the rail's stake action is native (no lst)", nativeRail.stakeActionById?.staking_idle_sol != null && nativeRail.stakeActionById.staking_idle_sol.lst === undefined, "native");
  const review = readFileSync(join(root, "components/SuggestionReviewModal.tsx"), "utf8");
  const footer = readFileSync(join(root, "components/lst/LstStakeFooter.tsx"), "utf8");
  add("SOC-4: the review's footer: the JitoSOL swap when `lst` is set, the native stake only when it is not",
    review.includes("{stakeAction?.lst && !swapLeg && !lendAction && (") && review.includes("{stakeAction && !stakeAction.lst && !swapLeg && !lendAction && ("), "branches");
  add("SOC-4: the footer runs the ordinary LST swap (SOL → token, the lst_add lane) with its own Stake button — not started for the user — reported as the suggestion's",
    footer.includes("<LstLegRunner") && footer.includes("autoStart={false}") && footer.includes('kind: "add"') && footer.includes("suggestionId: actionId") && footer.includes("STAKING_LST_CONTINUE_LABEL"), "footer");

  /* SOC-5 */
  const walk = readFileSync(join(root, "pages/stakeWalkthroughFixtures.ts"), "utf8");
  const page = readFileSync(join(root, "pages/SwapWalkthroughPage.tsx"), "utf8");
  add("SOC-5: the walkthrough's “JitoSOL is the better option” state runs in Demo Mode (the stake seam does not cover a swap)",
    /key: "card-jitosol"[^\n]*demo: true/.test(walk) && page.includes("{...(stakeState.demo ? { demo: true } : {})}"), "card-jitosol");
  const copy = readFileSync(join(root, "state/approvedCopy.ts"), "utf8");
  add("SOC-5: the wording is recorded as reviewed by Ashot (2026-12-11)", /WHEN JitoSOL IS THE BEST OPTION[\s\S]{0,200}Reviewed by Ashot 2026-12-11/.test(copy), "copy");
  return checks;
}
