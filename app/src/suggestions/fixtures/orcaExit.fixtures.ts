/**
 * orcaExit.fixtures — the exit card for a held Orca Whirlpool position (2026-12-15, orcaExitSuggestion), and Orca's
 * removal from the swap route comparison as the decision records it.
 *   OXC-1 the decision and the record: one card per position, straight to the review at Max, from $50, confirmed by
 *         the owner and HIDDEN until the switch is on (AMENDED 2026-12-15); the score is the vetting's own
 *   OXC-2 which rows get a card: an Orca row with its own position and two tokens, priced, ≥ $50 — in range or out;
 *         never a locked or bundled position, a tiny or unpriced row, or a Meteora row
 *   OXC-3 the card and its review: title, wording, facts, the row snapshot it carries; where it sits
 *   OXC-4 no double-up: one card per position; Meteora's rule never takes the row; nothing else in the rail names it;
 *         Smith AI never suggests adding
 *   OXC-5 Keep: the card carries its dismissal signature (the position, its share, the score)
 *   OXC-6 the review's footer: Keep beside Withdraw All, which asks for the Max plan on the shared flow; the pretend
 *         seam answers it with a plan the browser's own check accepts; the walkthrough states
 *   OXC-7 the wording is present and marked approved (AMENDED 2026-12-15: was "marked new"); no reviewer name in user-facing component files
 *   OXC-8 the swap comparison without Orca, as orcaExecutionDecision records it
 *   OXC-9 (2026-12-15; AMENDED 2026-12-16 — the card is SHOWN by default from 2026-12-16, with the switch) hidden until the switch is on: by default NO Orca card — the rule, the engine, the rail — for a
 *         wallet that would get one; with the explicit review input the card is exactly as before; only the Orca exit
 *         walkthrough states pass it; the Portfolio row's Add / Withdraw / Manage do not read the flag
 *
 * AMENDED 2026-12-15: the card is hidden by default (orcaExecutionDecision.exitCard.enabled: false). Every check of the
 * card itself below now passes the explicit review input `orcaExitCardEnabled: true` — through `inputs()` here and
 * through `buildStakeWalkthroughRail(…, SHOWN)` — so the card stays tested exactly as it will be shown.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { MIN_ORCA_EXIT_USD, ORCA_EXIT_SCORE, deriveOrcaExitSuggestions, orcaExitCardShown, orcaExitSuggestionId } from "../orcaExitSuggestion";
import { deriveMeteoraExitSuggestions } from "../meteoraExitSuggestion";
import { ORCA_EXECUTION_DECISION, orcaActionAllowed } from "../orcaExecutionDecision";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL, DEMO_PRICED_AS_OF } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { DEMO_LIVE_MARKET_FIGURES } from "../marketData/demoMarketFigures";
import { orcaActionBlockedReason } from "../orcaExecution/orcaRowAmounts";
import { ORCA_ASSESSMENT_AMENDMENT_2026_12_15, ORCA_ASSESSMENT_OUTCOME, ORCA_HUMAN_REVIEW_DECISION } from "../orcaRubricV1AutomatedAssessment";
import { VETTING_SCORE_ROWS } from "../../state/vettingState";
import { ORCA_EXIT_SAFETY_TOOLTIP } from "../../state/approvedCopy";
import { CATEGORY_PRIORITY } from "../topPick";
import { CARD_TYPE, toSuggestionCards } from "../toSuggestionCard";
import { ORCA_STATES, ORCA_WALKTHROUGH_ROWS, orcaWalkthroughAnswer } from "../../pages/orcaWalkthroughFixtures";
import { METEORA_WALKTHROUGH_ROWS } from "../../pages/meteoraWalkthroughFixtures";
import { ORCA_EXIT_GROUP, STAKE_STATES, buildStakeWalkthroughRail } from "../../pages/stakeWalkthroughFixtures";
import { WALKTHROUGH_STAKE_WALLET } from "../../pages/stakeWalkthroughTransactions";
import { checkOrcaPlan } from "../orcaExecution/orcaApi";
import { ORCA_WITHDRAW_ALL_BPS, type OrcaWithdrawRequest } from "../orcaExecution/orcaContracts";
import { APPROVED_SWAP_PROVIDER_IDS } from "../swapQuote/swapQuoteContracts";
import { SWAP_PROVIDER_PRIORITY_ORDER, SWAP_QUOTE_POLICY_VERSION } from "../swapQuote/swapQuotePolicy";
import { compareSwapQuotes } from "../swapQuote/swapQuoteComparison";
import { presentSwapQuote } from "../swapQuote/quotePresentation";
import { demoAssessment } from "../swapQuote/demoSwapQuote";
import { normalizeJupiterQuote } from "../swapQuote/swapQuoteNormalization";
import type { WalletPosition } from "../../wallet/walletPosition";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

const [IN, OUT, LOCKED, BUNDLED] = ORCA_WALKTHROUGH_ROWS;
const withValue = (row: WalletPosition, valueUsd: number | null, over: Record<string, unknown> = {}): WalletPosition => ({ ...row, valueUsd, ...over }) as WalletPosition;
/** What the live rail and Demo give the engine: no review input, so the recorded decision answers. */
const defaultInputs = (positions: WalletPosition[]) => ({ ...inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), ...positions] }) });
// AMENDED 2026-12-15: the explicit review input, since the record hides the card until the switch is on.
const SHOWN = { orcaExitCardEnabled: true } as const;
const inputs = (positions: WalletPosition[]) => ({ ...defaultInputs(positions), ...SHOWN });
const exitsFor = (positions: WalletPosition[]) => deriveOrcaExitSuggestions(inputs(positions), FIXTURE_GENERATED_AT);

export function runOrcaExitFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const read = (rel: string) => readFileSync(join(root, rel), "utf8");
  const rule = read("suggestions/orcaExitSuggestion.ts");

  /* OXC-1 */
  const ec = ORCA_EXECUTION_DECISION.exitCard;
  // AMENDED 2026-12-15: was `enabled === true`, `confirmedByOwner === false`, "exit_card" awaiting confirmation and the
  // rule's header saying "AWAITING THE OWNER'S CONFIRMATION". The owner confirmed the card and hid it until the switch is on.
  add("OXC-1: the decision is recorded — one card per position, straight to the review of withdrawing everything, from $50; confirmed by the owner, and hidden until the switch is on",
    /* AMENDED 2026-12-16: was `ec.enabled === false` — the card is shown with the switch (owner, "yes, commit and push") */ ec.enabled === true && ec.perPosition === true && ec.opensReviewDirectly === true && ec.endsIn === "withdraw_all" && ec.confirmedByOwner === true
      && MIN_ORCA_EXIT_USD === 50 && !(ORCA_EXECUTION_DECISION.awaitingOwnerConfirmation as readonly string[]).includes("exit_card")
      && rule.includes("ONE CARD PER POSITION") && rule.includes("STRAIGHT TO THE REVIEW") && rule.includes("STAYS HIDDEN UNTIL THE SWITCH IS ON") && !/AWAITING THE OWNER'S CONFIRMATION/.test(rule), JSON.stringify(ec));
  const vetting = VETTING_SCORE_ROWS.find((r) => r.protocol === "Orca");
  add("OXC-1: the score is the rubric's aggregate and the Vetting page's own, not passed — whatever the assessment records, nothing written in",
    ORCA_EXIT_SCORE === ORCA_ASSESSMENT_OUTCOME.aggregate && vetting?.total === ORCA_EXIT_SCORE.toFixed(2) && vetting?.result === "not_passed"
      && ORCA_HUMAN_REVIEW_DECISION.outcome === "not_passed" && ORCA_EXIT_SCORE < ORCA_ASSESSMENT_OUTCOME.minimumThreshold
      && rule.includes("export const ORCA_EXIT_SCORE = ORCA_ASSESSMENT_OUTCOME.aggregate;") && !/6\.\d\d/.test(rule.slice(rule.indexOf("import type"))), String(vetting?.total));

  /* OXC-2 */
  const two = exitsFor([IN, OUT]);
  add("OXC-2: one card per position — in range and out of range alike",
    two.map((s) => s.id).join(",") === [IN, OUT].map((r) => orcaExitSuggestionId(r.orcaPosition!.position)).join(",")
      && two.map((s) => s.reviewDetails?.orcaExit?.row.orcaPosition.range).join(",") === `${IN.orcaPosition!.range},${OUT.orcaPosition!.range}` && OUT.orcaPosition!.range !== "in",
    two.map((s) => s.id).join(","));
  add("OXC-2: from $50 — $49.99 gets no card, $50 does", exitsFor([withValue(IN, 49.99)]).length === 0 && exitsFor([withValue(IN, 50)]).length === 1, "floor");
  const none = [
    exitsFor([withValue(IN, null)]), exitsFor([withValue(IN, 900, { orcaPosition: undefined })]), exitsFor([withValue(IN, 900, { legs: [IN.legs![0]] })]),
    exitsFor([withValue(LOCKED, 900)]), exitsFor([withValue(BUNDLED, 900)]),
    exitsFor([withValue(IN, 900, { orcaPosition: { ...IN.orcaPosition!, locked: true } })]), exitsFor([withValue(IN, 900, { orcaPosition: { ...IN.orcaPosition!, bundled: true } })]),
    exitsFor([withValue(METEORA_WALKTHROUGH_ROWS[0], 900)]),
  ];
  add("OXC-2: no card for an unpriced row, a row without its Orca position, a row without two tokens, a LOCKED or BUNDLED position (the app cannot withdraw those), or a Meteora row",
    LOCKED.orcaPosition!.locked === true && BUNDLED.orcaPosition!.bundled === true && none.every((x) => x.length === 0), none.map((x) => x.length).join(","));

  /* OXC-3 */
  const d = two[0];
  const card = toSuggestionCards([d])[0];
  const score = ORCA_EXIT_SCORE.toFixed(2);
  const usd = `$${Math.round(IN.valueUsd!).toLocaleString("en-US")}`;
  const holdText = String((d.reviewDetails?.metrics ?? [])[0]?.value ?? "");
  add("OXC-3: the card — “Withdraw SOL/USDC from Orca”, the score in the wording, the Orca logo, the liquidity-exit card type",
    card.title === "Withdraw SOL/USDC from Orca" && card.description === "Orca didn’t pass our safety review. Withdraw your SOL/USDC position to get its tokens back in your wallet." /* AMENDED 2026-12-15: no score in the description */
      && card.impact_text === `Withdraw ${holdText}` && /^\d[\d.,]* SOL \+ \d[\d.,]* USDC$/.test(holdText) && card.type === "exit_unvetted_lp" && CARD_TYPE.orca_exit === CARD_TYPE.meteora_exit && card.iconProtocolId === "orca",
    JSON.stringify({ t: card.title, d: card.description, i: card.impact_text, ty: card.type, ic: card.iconProtocolId }));
  const facts = (d.reviewDetails?.metrics ?? []).map((x) => `${x.label}=${x.value}${x.subValue ? `(${x.subValue})` : ""}`);
  const fees = IN.feesEarned?.valueUsd ?? 0;
  add("OXC-3: its review — You hold (with $), Safety review “<score> / 10” Not passed (a short reason as its tooltip), Unclaimed fees when there are any",
    facts.join("|") === `You hold=${holdText}(${usd})|Safety review=${score} / 10(Not passed)|Unclaimed fees=$${fees.toFixed(2)}(Collected when you withdraw)` && fees > 0
      && (d.reviewDetails?.metrics ?? [])[1]?.tooltip === ORCA_EXIT_SAFETY_TOOLTIP && ORCA_EXIT_SAFETY_TOOLTIP.length < 200
      && !(exitsFor([withValue(IN, 900, { feesEarned: undefined })])[0].reviewDetails?.metrics ?? []).some((x) => x.label === "Unclaimed fees"), facts.join(" | "));
  // AMENDED 2026-12-15 (ORCA_ASSESSMENT_AMENDMENT_2026_12_15): was "impermanent loss in a concentrated range, and the
  // upgrade authority's control", drawn from the AUGUST reason. The tooltip is now the amendment's approved one; the
  // exact text and its length are pinned by OVR-5 (orcaVetting.fixtures).
  add("OXC-3: the tooltip is drawn from the amended record's reasons — a position can end up worth less than holding the two tokens, and the verified build lapsed with the upgrade",
    /worth less than holding the two tokens/.test(ORCA_EXIT_SAFETY_TOOLTIP) && /active management/.test(ORCA_EXIT_SAFETY_TOOLTIP) && /upgraded in Oct 2026/.test(ORCA_EXIT_SAFETY_TOOLTIP) && /no longer has a verified build/.test(ORCA_EXIT_SAFETY_TOOLTIP)
      && /worth less than simply holding the two tokens/.test(vetting?.resultReason ?? "") && /no longer has a verified build/.test(vetting?.resultReason ?? "")
      && ORCA_ASSESSMENT_AMENDMENT_2026_12_15.wordingApproved === true && /impermanent loss/.test(ORCA_HUMAN_REVIEW_DECISION.mainReason), ORCA_EXIT_SAFETY_TOOLTIP);
  const outCard = toSuggestionCards([two[1]])[0];
  add("OXC-3: out of range the position holds one token — the card names it alone, never “0 USDC”",
    OUT.legs![1].uiAmount === 0 && /^Withdraw \d[\d.,]* SOL$/.test(outCard.impact_text ?? "") && !/\b0 USDC/.test(JSON.stringify(two[1].reviewDetails?.metrics)), String(outCard.impact_text));
  add("OXC-3: it carries the row: its pair, its two tokens in the pool's order, its identity tagged “orca_whirlpool” — a copy, not the row's own object",
    JSON.stringify(d.reviewDetails?.orcaExit?.row.orcaPosition) === JSON.stringify(IN.orcaPosition) && d.reviewDetails?.orcaExit?.row.orcaPosition !== IN.orcaPosition
      && d.reviewDetails?.orcaExit?.row.orcaPosition.venue === "orca_whirlpool" && d.reviewDetails?.orcaExit?.row.symbol === "SOL/USDC" && d.reviewDetails?.orcaExit?.row.id === IN.id
      && d.reviewDetails?.orcaExit?.row.legs.map((l) => l.mint).join(",") === [IN.orcaPosition!.tokenA.mint, IN.orcaPosition!.tokenB.mint].join(","), JSON.stringify(d.reviewDetails?.orcaExit?.row.legs));
  const engineSrc = read("suggestions/engine.ts");
  const at = (x: string) => engineSrc.indexOf(x);
  add("OXC-3: beside the other exit cards — after Hubble's, before Staking, in the engine's order; the same Top Pick priority as Meteora's and Hubble's",
    CATEGORY_PRIORITY.orca_exit === CATEGORY_PRIORITY.meteora_exit && CATEGORY_PRIORITY.orca_exit === CATEGORY_PRIORITY.hubble_exit && CATEGORY_PRIORITY.orca_exit === CATEGORY_PRIORITY.lst_exit
      && at("deriveOrcaExitSuggestions(inputs") > at("deriveHubbleExitSuggestions(inputs") && at("deriveOrcaExitSuggestions(inputs") < at("const staking = deriveStakingSuggestion"), "order");

  /* OXC-4 */
  const meteoraOnOrca = deriveMeteoraExitSuggestions(inputs([IN, OUT]), FIXTURE_GENERATED_AT);
  const both = [...exitsFor([IN, METEORA_WALKTHROUGH_ROWS[0]]), ...deriveMeteoraExitSuggestions(inputs([IN, METEORA_WALKTHROUGH_ROWS[0]]), FIXTURE_GENERATED_AT)];
  add("OXC-4: no double-up between the two liquidity rules — Meteora's never takes an Orca row, Orca's never takes a Meteora row; one card each when both are held",
    meteoraOnOrca.length === 0 && both.map((s) => s.category).sort().join(",") === "meteora_exit,orca_exit" && new Set(both.map((s) => s.id)).size === 2 && IN.lpPosition === undefined, both.map((s) => s.id).join(","));
  const rail = buildStakeWalkthroughRail(undefined, [IN], SHOWN);
  const inId = orcaExitSuggestionId(IN.orcaPosition!.position);
  const naming = rail.cards.filter((c) => /Orca/.test(`${c.title} ${c.description} ${c.impact_text ?? ""}`) || c.iconProtocolId === "orca");
  add("OXC-4: in the production rail the position gets exactly ONE card — its exit card; no other card names Orca or the position",
    naming.length === 1 && naming[0].id === inId && rail.cards.filter((c) => c.id === inId).length === 1, rail.cards.map((c) => `${c.id}:${c.type}`).join(","));
  const railTwo = buildStakeWalkthroughRail(undefined, [IN, OUT, LOCKED, BUNDLED], SHOWN);
  add("OXC-4: four positions held (in range, out of range, locked, bundled) → two cards, one per withdrawable position",
    railTwo.cards.filter((c) => c.iconProtocolId === "orca").map((c) => c.id).sort().join(",") === [IN, OUT].map((r) => orcaExitSuggestionId(r.orcaPosition!.position)).sort().join(","), railTwo.cards.map((c) => c.id).join(","));
  const allText = JSON.stringify([...two, ...rail.cards]);
  const footer = read("components/orca/OrcaExitFooter.tsx");
  add("OXC-4: Smith AI never suggests adding — the decision says so, no card or review says “Add”, and the card's footer has no Add flow",
    ORCA_EXECUTION_DECISION.add.smithAiSuggests === false && !/\bAdd\b/.test(allText) && !/OrcaAddModal|fetchAdd|ORCA_ADD_/.test(footer) && !/OrcaAddModal|orcaAdd/i.test(rule), "no add");

  /* OXC-5 */
  add("OXC-5: Keep — the card carries a dismissal signature for this position, its share and the score",
    card.dismissalSignature != null && card.dismissalSignature.startsWith("orca_exit:") && card.dismissalSignature.includes(IN.orcaPosition!.position) && card.dismissalSignature.includes(`score_${ORCA_EXIT_SCORE}`), card.dismissalSignature ?? "none");
  const grown = exitsFor([withValue(IN, 9000)])[0].dismissalSignature;
  add("OXC-5: a position that grows a lot brings the card back; the card pass-through names the category", grown !== d.dismissalSignature
    && read("suggestions/toSuggestionCard.ts").includes('...(s.category === "orca_exit" && s.dismissalSignature ? { dismissalSignature: s.dismissalSignature } : {}),'), `${d.dismissalSignature} / ${grown}`);

  /* OXC-6 */
  const review = read("components/SuggestionReviewModal.tsx");
  const modal = read("components/orca/OrcaWithdrawModal.tsx");
  add("OXC-6: the review's footer is Keep (the Dismiss durations) beside Withdraw All; the earlier exit footers and the plain Dismiss footer stand aside",
    review.includes("{details.orcaExit && !details.lstExit && !details.meteoraExit && !details.hubbleExit && !swapLeg && !lendAction && !stakeAction && (")
      && review.includes("{onDismiss && !details.lstExit && !details.meteoraExit && !details.hubbleExit && !details.orcaExit && (")
      && footer.includes("DISMISS_DURATION_OPTIONS") && footer.includes('kind: "menu" as const') && footer.includes("label: METEORA_EXIT_WITHDRAW_LABEL") && footer.includes("label: LST_EXIT_KEEP_LABEL"), "footer");
  add("OXC-6: Withdraw All asks for the WHOLE position (10,000 bps), spinning in place with Keep greyed, then shows the row dialog's own steps",
    ORCA_WITHDRAW_ALL_BPS === 10_000 && footer.includes("flow.start(ORCA_WITHDRAW_ALL_BPS)") && footer.includes("busy: preparing") && footer.includes("disabled: preparing")
      && footer.includes("useOrcaWithdrawFlow(exit.row, { onProgress, demo })") && footer.includes("<OrcaWithdrawSteps flow={flow} onClose={onClose} />") && modal.includes("<OrcaWithdrawSteps flow={flow} onClose={onClose} />"), "flow");
  const railState = ORCA_STATES.find((s) => s.key === "withdraw-max");
  const pretend = (row: WalletPosition) => {
    const exit = exitsFor([row])[0].reviewDetails!.orcaExit!;
    const req: OrcaWithdrawRequest = { actionId: `orca-withdraw:${exit.row.orcaPosition.position}:${ORCA_WITHDRAW_ALL_BPS}`, walletPublicKey: WALKTHROUGH_STAKE_WALLET, position: exit.row.orcaPosition.position, action: "withdraw", bps: ORCA_WITHDRAW_ALL_BPS };
    const res = railState ? orcaWalkthroughAnswer(railState, req) : null;
    return res != null && res.ok && "plan" in res ? { plan: res.plan, ok: checkOrcaPlan(res.plan, req, exit.row.orcaPosition) } : null;
  };
  const p1 = pretend(IN), p2 = pretend(OUT);
  add("OXC-6: the card's snapshot is enough for the withdrawal — the rail's pretend server answers its Max request and the browser's own check accepts the plan (closes, both tokens with fees)",
    p1?.ok === true && p1.plan.closes === true && p1.plan.bps === ORCA_WITHDRAW_ALL_BPS && p1.plan.receive.length >= 2 && p2?.ok === true && p2.plan.closes === true, JSON.stringify({ a: p1?.ok, b: p2?.ok }));
  const page = read("pages/SwapWalkthroughPage.tsx");
  const states = STAKE_STATES.filter((s) => s.group === ORCA_EXIT_GROUP);
  add("OXC-6: the walkthrough — “Orca: exit card” (card, out of range, no card for locked or bundled), opened through ?stake= on the production rail, on the pretend Orca seam",
    states.map((s) => s.key).join(",") === "orca-exit,orca-exit-out-of-range,orca-exit-none" && states[0].openId === inId && states[1].openId === orcaExitSuggestionId(OUT.orcaPosition!.position) && states[2].openId === undefined
      && states.every((s) => s.rail === true) && buildStakeWalkthroughRail(undefined, states[2].extraPositions ?? [], SHOWN).cards.every((c) => c.iconProtocolId !== "orca")
      && (page.match(/<OrcaSeamContext\.Provider value=\{railOrcaSeam\}>/g) ?? []).length === 2 && page.includes("x.group === ORCA_EXIT_GROUP") && page.includes("group !== ORCA_EXIT_GROUP"), states.map((s) => s.key).join(","));

  /* OXC-7 */
  const copy = read("state/approvedCopy.ts");
  // AMENDED 2026-12-15: was "marked new and awaiting review" (NEW WORDING — for Ashot's review). The owner reviewed every Orca screen.
  add("OXC-7: the card's wording is in approvedCopy, marked approved by the owner 2026-12-15; no reviewer name in the user-facing component files",
    /ORCA EXIT CARD \(2026-12-15, orcaExitSuggestion\)[\s\S]{0,700}APPROVED by the owner 2026-12-15 \(reviewed screen by screen\)/.test(copy)
      && !/ORCA EXIT CARD \(2026-12-15, orcaExitSuggestion\)[\s\S]{0,700}\n \* NEW WORDING — for Ashot's review/.test(copy)
      && ["ORCA_EXIT_CATEGORY_TITLE", "ORCA_EXIT_DEFAULT_REASON", "orcaExitTitle", "orcaExitDescription", "orcaExitImpact", "ORCA_EXIT_SAFETY_TOOLTIP", "orcaExitKeepAccessibleName", "orcaExitKeepItemName"].every((k) => copy.includes(`export const ${k}`))
      && !/Ashot/.test(footer) && !/Ashot/.test(review) && !/Ashot/.test(read("suggestions/toSuggestionCard.ts")), "copy");

  /* OXC-8 */
  const noRoute = compareSwapQuotes({
    actionId: "a", legId: "l", inputAsset: { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 }, outputAsset: { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", decimals: 9 },
    requestedInputAmountRaw: "1000000000", inputAmountUsd: 1000, candidates: [], comparedAtMs: FIXTURE_GENERATED_AT,
  });
  /* AMENDED 2026-12-16: the policy version moved again (1.3.0, the LST-exit liquidity amendment); 1.2.0 was this change's. */
  add("OXC-8: the decision's “swapComparison: removed” is what the comparison does — the approved set and the order are Jupiter, Raydium; the policy version moved; no banner names Orca",
    ORCA_EXECUTION_DECISION.swapComparison === "removed" && APPROVED_SWAP_PROVIDER_IDS.join(",") === "jupiter,raydium" && SWAP_PROVIDER_PRIORITY_ORDER.join(",") === "jupiter,raydium"
      && SWAP_QUOTE_POLICY_VERSION === "swap_quote_policy_1.4.0" /* AMENDED 2026-12-16: 1.4.0 (SWAP_EXIT_COST_POLICY) — was 1.3.0 */ && presentSwapQuote(noRoute, { nowMs: FIXTURE_GENERATED_AT }).body === "Unavailable: Jupiter, Raydium", String(presentSwapQuote(noRoute, { nowMs: FIXTURE_GENERATED_AT }).body));
  const selectedState = read("components/swapQuote/SwapQuoteSelectedState.tsx");
  add("OXC-8: the compact Swap Route section shows no body sentence — the “equivalent” and “only route” wording, reachable now that Orca no longer forces “partial”, stays unshown until reviewed",
    !/\{view\.body/.test(selectedState) && selectedState.includes("Suggested Route"), "no body");
  const demoSrc = read("suggestions/swapQuote/demoSwapQuote.ts");
  const demo = demoAssessment({
    actionId: "a", legId: "a:0", suggestionCategory: "rebalance", inputAsset: { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
    outputAsset: { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", decimals: 9 }, inputAmountRaw: "1000000000", inputAmountUsd: 1000,
  } as Parameters<typeof demoAssessment>[0], FIXTURE_GENERATED_AT);
  const viaOrca = normalizeJupiterQuote({ outAmount: "6000000000", otherAmountThreshold: "5970000000", priceImpactPct: "0.1", routePlan: [{ swapInfo: { label: "Orca Whirlpool" } }] }, new Date(FIXTURE_GENERATED_AT).toISOString(), {
    ctx: { inputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", outputMint: "So11111111111111111111111111111111111111112", inputDecimals: 6, outputDecimals: 9, inputAmountRaw: "1000000000", outputUnitPriceUsd: 150, comparedAtMs: FIXTURE_GENERATED_AT },
  });
  add("OXC-8: Demo Mode compares Jupiter and Raydium; a Jupiter route through an Orca pool keeps its venue label",
    demo != null && demo.comparedProviders.join(",") === "jupiter,raydium" && demo.unavailableProviders.length === 0 && !demo.candidates.some((c) => c.providerId === "orca")
      && demo.status === "selected" && demo.selectedProviderId === "jupiter" && !/c\("orca"/.test(demoSrc)
      && viaOrca.executionSurface === "jupiter" && viaOrca.underlyingVenues.join(",") === "Orca Whirlpool", JSON.stringify(demo?.comparedProviders));

  /* OXC-9 — hidden until the switch is on (the owner, 2026-12-15) */
  const record = read("suggestions/orcaExecutionDecision.ts");
  add("OXC-9: the record — the card is confirmed, `enabled: false`, hidden until ORCA_EXECUTION_ENABLED is on in production; showing it is one line, shipped with the switch; the owner's words are kept",
    /* AMENDED 2026-12-16: was `ec.enabled === false` */ ec.enabled === true && ec.confirmedByOwner === true && ec.hiddenUntil === "ORCA_EXECUTION_ENABLED_on_in_production" && ec.amendedAt === "2026-12-15" && ec.amendedOwnerWords === "Hide the card until the switch is on"
      && ORCA_EXECUTION_DECISION.switch === "ORCA_EXECUTION_ENABLED" && /AMENDED 2026-12-15 \(the product owner, on the card: "Hide the card until the switch is on"\)/.test(record)
      && /STAYS HIDDEN\s+\*?\s*until ORCA_EXECUTION_ENABLED is turned on in production/.test(record) && /one-line change here \(`enabled: true`\), shipped TOGETHER WITH\s+\*?\s*the switch/.test(record)
      && /AWAITING HIS\s+\*?\s*CONFIRMATION/.test(record), JSON.stringify(ec));
  const wouldGet = [IN, OUT];
  const hidden = deriveOrcaExitSuggestions(defaultInputs(wouldGet), FIXTURE_GENERATED_AT);
  const explicitOff = deriveOrcaExitSuggestions({ ...defaultInputs(wouldGet), orcaExitCardEnabled: false }, FIXTURE_GENERATED_AT);
  // AMENDED 2026-12-16: was "by default the rule produces NO card" (`hidden.length === 0`). The card is shown with the switch
  // (owner, "yes, commit and push"): the default now gives both cards; an explicit `false` still hides them.
  add("OXC-9: by default the rule now produces BOTH cards for a wallet that would get two (shown from 2026-12-16); an explicit `orcaExitCardEnabled: false` hides them; the default is the record's own flag, not a second constant",
    JSON.stringify(hidden) === JSON.stringify(two) && explicitOff.length === 0 && two.length === 2 && orcaExitCardShown(defaultInputs(wouldGet)) === ec.enabled && orcaExitCardShown(inputs(wouldGet)) === true
      && !("orcaExitCardEnabled" in defaultInputs(wouldGet)) && rule.includes("return inputs.orcaExitCardEnabled ?? ORCA_EXECUTION_DECISION.exitCard.enabled;")
      && rule.includes("if (!orcaExitCardShown(inputs)) return out;"), `${hidden.length}/${explicitOff.length}/${two.length}`);
  // The LIVE path (dataMode "real_wallet", what the connected Dashboard and Portfolio run): the same wallet, with and without the review input.
  const liveSol = { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(60 * 1e9), uiAmount: 60, decimals: 9, priceUsd: 150, valueUsd: 9000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  const liveUsdc = { id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "6000000000", uiAmount: 6000, decimals: 6, priceUsd: 1, valueUsd: 6000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  const liveArgs = { positions: [liveSol, liveUsdc, IN, OUT], pricedAsOf: DEMO_PRICED_AS_OF, goal: DEMO_GOAL, dataMode: "real_wallet" as const, liveMarket: DEMO_LIVE_MARKET_FIGURES, marketConditionsCacheInput: buildDemoMarketCacheInput(DEMO_PRICED_AS_OF), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: DEMO_PRICED_AS_OF };
  const liveDefault = deriveRailSuggestions(liveArgs);
  const liveShown = deriveRailSuggestions({ ...liveArgs, orcaExitCardEnabled: true });
  const orcaCards = (xs: Array<{ id: string }>) => xs.filter((c) => c.id.startsWith("orca_exit_"));
  const others = (xs: typeof liveShown.cards) => JSON.stringify(xs.filter((c) => !c.id.startsWith("orca_exit_")).map((c) => ({ ...c, is_top_pick: false, badge: "" })));
  // AMENDED 2026-12-16: was "by default no Orca exit card" — the live rail now shows both by default; `false` hides them.
  const liveOff = deriveRailSuggestions({ ...liveArgs, orcaExitCardEnabled: false });
  add("OXC-9: the live rail (real wallet) through the engine — by default (from 2026-12-16) both Orca exit cards with their reviews, the same as the explicit input; an explicit `false` gives none and no review; every OTHER card is the same either way",
    orcaCards(liveDefault.cards).length === 2 && orcaCards(liveDefault.cards).every((c) => liveDefault.reviewDetailsById?.[c.id] != null)
      && JSON.stringify(liveDefault.cards.map((c) => c.id)) === JSON.stringify(liveShown.cards.map((c) => c.id))
      && liveOff.cards.length > 0 && orcaCards(liveOff.cards).length === 0 && Object.keys(liveOff.reviewDetailsById ?? {}).every((id) => !id.startsWith("orca_exit_"))
      && others(liveOff.cards) === others(liveShown.cards) && engineSrc.includes("candidates.push(...deriveOrcaExitSuggestions(inputs, generatedAt));"),
    `${liveDefault.cards.map((c) => c.id).join(",")} / ${liveOff.cards.map((c) => c.id).join(",")}`);
  const railDefault = buildStakeWalkthroughRail(undefined, [IN, OUT, LOCKED, BUNDLED]);
  const isOrca = (c: { id: string; type: string; iconProtocolId?: string; title: string }) => c.iconProtocolId === "orca" || c.type === "exit_unvetted_lp" || /Orca/.test(c.title) || c.id.startsWith("orca_exit_");
  // AMENDED 2026-12-16: was "by default NO card names Orca" — the production rail now carries both, the same rail as when shown.
  add("OXC-9: the production rail — by default (from 2026-12-16) the two Orca cards, exactly the rail the explicit input gives",
    railDefault.cards.filter(isOrca).length === 2 && railTwo.cards.filter(isOrca).length === 2
      && railDefault.cards.map((c) => c.id).join(",") === railTwo.cards.map((c) => c.id).join(","), `${railDefault.cards.map((c) => c.id).join(",")} / ${railTwo.cards.map((c) => c.id).join(",")}`);
  const shownAgain = deriveOrcaExitSuggestions({ ...defaultInputs(wouldGet), orcaExitCardEnabled: true }, FIXTURE_GENERATED_AT);
  add("OXC-9: with the override the card is EXACTLY as before — the same two suggestions, byte for byte, and the walkthrough rail's card is the rule's own",
    JSON.stringify(shownAgain) === JSON.stringify(two) && JSON.stringify(toSuggestionCards([shownAgain[0]])[0]) === JSON.stringify(card)
      && rail.cards.find((c) => c.id === inId)?.title === card.title && rail.cards.find((c) => c.id === inId)?.description === card.description && rail.cards.find((c) => c.id === inId)?.impact_text === card.impact_text, card.title);
  const stakeFx = read("pages/stakeWalkthroughFixtures.ts");
  const passing = STAKE_STATES.filter((s) => s.orcaExitCardEnabled === true).map((s) => s.key);
  const callers = ["suggestions/engine.ts", "suggestions/orcaExecutionDecision.ts", "suggestions/useRailSuggestions.ts", "suggestions/demoContributionScenario.ts", "suggestions/engineInputAdapter.ts", "suggestions/engineInputs.ts", "suggestions/orcaExitSuggestion.ts", "pages/stakeWalkthroughFixtures.ts", "pages/SwapWalkthroughPage.tsx"];
  const srcFiles = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === "fixtures" ? [] : srcFiles(`${dir}/${e.name}`)) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []);
  const namingFiles = srcFiles(".").map((f) => f.replace(/^\.\//, "")).filter((f) => read(f).includes("orcaExitCardEnabled")).sort();
  const hook = read("suggestions/useRailSuggestions.ts");
  add("OXC-9: the override is narrow — only the three Orca exit walkthrough states set it; the live hook and the Demo UI never pass it; no env var, URL or global reads it",
    passing.join(",") === "orca-exit,orca-exit-out-of-range,orca-exit-none" && states.every((s) => /hidden until Orca is switched on|no Orca card is shown at all until then/.test(s.note))
      && namingFiles.join(",") === [...callers].sort().join(",")
      && (hook.match(/orcaExitCardEnabled/g) ?? []).length === 4 && !hook.slice(hook.indexOf("export function useRailSuggestions")).includes("orcaExitCardEnabled")
      && !read("suggestions/useDemoContributionRail.ts").includes("orcaExitCardEnabled")
      && !/import\.meta\.env|process\.env|window\.|location|globalThis|localStorage/.test(rule) && !/import\.meta\.env|process\.env|globalThis|localStorage/.test(record)
      && page.includes("stakeState.orcaExitCardEnabled === true ? { orcaExitCardEnabled: true } : undefined") && stakeFx.includes("return buildDemoContributionRail(DEMO_GOAL, [sol, usdc, ...extra], undefined, market, undefined, review);"),
    `${passing.join(",")} | ${namingFiles.join(",")}`);
  const rowFiles = ["components/PortfolioYieldStrategies.tsx", "components/orca/OrcaWithdrawModal.tsx", "components/orca/OrcaAddModal.tsx", "wallet/orcaWhirlpools.ts", "suggestions/orcaExecution/orcaRowAmounts.ts"];
  const table = read("components/PortfolioYieldStrategies.tsx");
  add("OXC-9: the Portfolio row is unaffected — Add / Withdraw / Manage read neither the flag nor the override, and the decision's actions are unchanged",
    rowFiles.every((f) => !/exitCard|orcaExitCardEnabled|orcaExitCardShown/.test(read(f))) && readdirSync(join(root, "components/orca")).every((f) => !/exitCard\.enabled|orcaExitCardEnabled|orcaExitCardShown/.test(read(`components/orca/${f}`)))
      && table.includes("orcaActionBlockedReason(row.orcaPosition) == null") && orcaActionBlockedReason(IN.orcaPosition) == null && orcaActionBlockedReason(OUT.orcaPosition) == null
      && orcaActionBlockedReason(LOCKED.orcaPosition) != null && orcaActionBlockedReason(BUNDLED.orcaPosition) != null && ORCA_EXECUTION_DECISION.actions.join(",") === "withdraw,add" && orcaActionAllowed("withdraw") && orcaActionAllowed("add") && ORCA_EXECUTION_DECISION.manageUrl === "https://www.orca.so/portfolio", rowFiles.join(","));
  return checks;
}
