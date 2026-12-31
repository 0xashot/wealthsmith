/**
 * The RWA target (stages 1–3) — suggestions/rwaTargetSharePolicy.ts, the optional RWA block on the canonical target,
 * and the measurement for a user who has one.
 *
 * WHO THESE CHECKS ARE ABOUT. A user WITH an RWA target: the gold class switched on in the build (only ever through
 * `withGoldClass(true, …)` here), he switched gold on himself (`rwa_opt_in: true`), and his table cell is above 0.
 * The gold checks GC-10..GC-14, GC-25 and GC-28 (goldClass.fixtures.ts) stay as they are: they describe a user with
 * NO RWA target, and still pass unedited. Each has its second half here, for a user with one (named in the check).
 *
 * OWNER DECISIONS, 2026-12-23, quoted in the checks. Decision 2 (the cost and size of a suggested gold sale): his first
 * reply was "Why we need to sell $500 at a time?"; later the same day he answered "no fixed size, cost limit decides, 1%
 * is ok" (GOLD_RWA_ANSWERS_RECORD). Stage 6 (2026-12-24) built the SUGGESTION of a sale behind its own switches, off: RT-25
 * checks that with them off no sale card, amount or lane is reached, and the SL checks (goldSale.fixtures.ts) the rest.
 * His answers to the review of stages 1 to 4 ("Ok", "Yes", "Agree"…) are checked by RT-30, RT-31 and RT-33 to RT-37.
 *
 * Prices are round fixture figures (PAXG $3,600, SOL $150), not quotes. No real wallet address is in this file.
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { GOLD_FIXTURE_ROWS } from "./goldClass.fixtures";
import {
  APPROVED_GOLD_MINT, GOLD_CLASS_DECISION, GOLD_CLASS_ENABLED, GOLD_RWA_TARGET_RECORD, GOLD_RWA_TARGET_RECORD_VALIDATION,
  userSwitchedGoldOn, turnOnAccountsFor, validateGoldClassDecision, validateGoldRwaReviewRecord, validateGoldRwaTargetRecord, withGoldClass, GOLD_RWA_REVIEW_RECORD,
  GOLD_THREE_PART_RECORD, GOLD_RWA_ANSWERS_RECORD, GOLD_RWA_ANSWERS_RECORD_VALIDATION, validateGoldRwaAnswersRecord, validateGoldRwaSurfacesRecord,
  GOLD_RWA_FOURTH_ANSWERS_RECORD, validateGoldRwaFourthAnswersRecord,
} from "../../wallet/goldClass";
import type { WalletPosition } from "../../wallet/walletPosition";
import { splitCountedPositions } from "../../wallet/verifiedTokenIdentity";
import { carryRwaOptIn, initialSavedGoal, savedRwaOptIn } from "../../state/goalState";
import type { SavedGoal } from "../../types/goal";
import {
  RWA_FULL_SHARE_PCT_BY_RISK, RWA_SALE_LINE_PCT, RWA_TARGET_SHARE_OWNER_WORDS, RWA_TARGET_SHARE_POLICY_DECIDED_AT, RWA_TARGET_SHARE_POLICY_ID,
  RWA_TARGET_SHARE_POLICY_VALIDATION, RWA_TARGET_SHARE_POLICY_VERSION, deriveRwaTargetShare, rwaShareCellPct, rwaShareReachedTarget, splitPortfolioThreeWays, validateRwaTargetSharePolicy,
} from "../rwaTargetSharePolicy";
import { TARGET_ALLOCATION_POLICY_VERSION } from "../targetAllocationPolicy";
import type { CanonicalTargetAllocation } from "../canonicalTargetAllocation";
import { REBALANCE_DESTINATIONS, deriveRebalanceAssessment, limitUsdcSourceToStablesAboveTarget, selectRebalanceUsdcSource, type RebalanceAssessment } from "../rebalanceAssessment";
import { deriveTrimAssessment } from "../trimAssessment";
import { deriveOnTrackAssessment, type OnTrackCandidateContext } from "../onTrackAssessment";
import { buildOnTrackCardsFromAssessment } from "../onTrackSuggestion";
import type { SafetyBufferAssessment } from "../safetyBufferAssessment";
import { recommendedAllocation } from "../recommendedAllocationDisplay";
import { buildGrowthTargetAllocationPolicyResult } from "../growthTargetAllocationPolicy";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { withGoldSaleSuggestion } from "../swapQuote/goldSaleSwapRule";
import { withGoldPurchaseButton } from "../swapQuote/goldPurchaseSwapRule";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { ALLOCATION_RWA_UNPRICED, REVIEW_LABEL_CURRENT_RWA_ALLOCATION, SUGGESTION_COPY, SUGGESTION_ON_TRACK_DESCRIPTION, SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET } from "../../state/approvedCopy";

const { NOW, sol, usdc, bonk, paxg } = GOLD_FIXTURE_ROWS;

/** Medium, 5 Years, Build Long-Term Wealth — the table cell is 4. He switched gold on. */
const OPTED_IN: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };

/**
 * STAGES 1 TO 4 ONLY (2026-12-30). These checks were written before the suggested sale and the purchase existed, and while their
 * two browser switches were off. Both are on since 2026-12-30 (GOLD_TURN_ON_RECORD), so `rail` forces them off: what is proved
 * here is what the gold class alone does. With them on: goldSale.fixtures.ts (SL-*), rwaPlan.fixtures.ts (RP-*), goldTopUp, goldTrade.
 */
const stages1to4 = <T,>(run: () => T): T => withGoldSaleSuggestion(false, () => withGoldPurchaseButton(false, run));
const rail = (on: boolean, goal: SavedGoal, ps: WalletPosition[]) => withGoldClass(on, () => stages1to4(() =>
  deriveRailSuggestions({ positions: splitCountedPositions(ps).counted, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW })));
/**
 * Everything the rail hands back, as text — for "identical to before" comparisons. The one field left out is the
 * completeness result's `evaluatedAt`, which is the wall clock at the moment of the call (two calls never agree on it).
 */
const whole = (on: boolean, goal: SavedGoal, ps: WalletPosition[]): string => JSON.stringify(rail(on, goal, ps), (key, value) => (key === "evaluatedAt" ? undefined : value));
const cardLines = (r: ReturnType<typeof rail>): string[] => r.cards.map((c) => `${c.type}|${c.title ?? ""}|${c.description ?? ""}`);

/** A hand-built two-way target (56 / 44, as in the gold checks) and the same target for a user with a 4% RWA share. */
const TWO_WAY = { targetStablePct: 44, targetCryptoPct: 56, targetStableUsd: null, targetCryptoUsd: null, targetConfidence: "full", marketExcluded: false, marketExclusionReason: null, marketAdjustmentVsProfileOnlyPct: 0, methodologyVersion: "fixture", policyVersion: "fixture", rebalanceTargetEligible: true, dcaTargetEligible: true, onTrackTargetEligible: true } as unknown as CanonicalTargetAllocation;
const WITH_RWA: CanonicalTargetAllocation = { ...TWO_WAY, rwa: { targetRwaPct: 4, portfolioCryptoPct: 53.76, portfolioStablePct: 42.24, targetRwaUsd: null, portfolioCryptoUsd: null, portfolioStableUsd: null, policyId: RWA_TARGET_SHARE_POLICY_ID, policyVersion: RWA_TARGET_SHARE_POLICY_VERSION } };
const measure = (target: CanonicalTargetAllocation, ps: WalletPosition[], extra: { requiredBufferUsd?: number; goldUnpriced?: boolean } = {}): RebalanceAssessment =>
  withGoldClass(true, () => deriveRebalanceAssessment({ positions: splitCountedPositions(ps).counted, targetAllocation: target, requiredBufferUsd: extra.requiredBufferUsd ?? 0, generatedAt: NOW, ...(extra.goldUnpriced ? { goldUnpriced: true } : {}) }));

const near = (a: number | null | undefined, b: number, eps = 1e-9) => typeof a === "number" && Math.abs(a - b) < eps;
const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };

const SB_COMPLETE = { presentationState: "complete", targetMonths: 3, verifiedLiquidStableValueUsd: 3000, targetUsd: 3000 } as unknown as SafetyBufferAssessment;
const NO_CANDIDATES: OnTrackCandidateContext = { visibleCandidateCount: 0, visibleActionableCandidateCount: 0, visibleInformationalCandidateCount: 0, hasHigherPriorityVisibleCandidate: false, materialSignals: [], suppressedMaterialSignals: [], filteredMaterialSignals: [], unresolvedPotentialSignals: [], candidateSetState: "empty" };
const onTrack = (ra: RebalanceAssessment) => deriveOnTrackAssessment({ safetyBufferAssessment: SB_COMPLETE, rebalanceAssessment: ra, portfolioCompleteness: null, candidateContext: NO_CANDIDATES, generatedAt: NOW });

export function runRwaTargetFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, fn: () => boolean | string) => {
    try { const r = fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  // ---------------- Stage 1: the user's own "gold switched on" answer ----------------
  add("RT-1: STAGE 1 — the saved answer is optional and absent means OFF: only a stored `true` is on, the demo goal and a new goal do not carry it, and with the build switch forced off (it is on since 2026-12-30) nobody has switched gold on", () => {
    return (savedRwaOptIn(null) === false && savedRwaOptIn(undefined) === false && savedRwaOptIn(DEMO_GOAL) === false && savedRwaOptIn({ rwa_opt_in: false }) === false
      && savedRwaOptIn({ rwa_opt_in: "true" as unknown as boolean }) === false && savedRwaOptIn({ rwa_opt_in: 1 as unknown as boolean }) === false && savedRwaOptIn(OPTED_IN) === true
      && !("rwa_opt_in" in initialSavedGoal) && !("rwa_opt_in" in DEMO_GOAL)
      // Saving the goal again carries the stored answer over as it was; nothing stored adds nothing (the same object as before).
      && JSON.stringify(carryRwaOptIn(DEMO_GOAL)) === "{}" && JSON.stringify(carryRwaOptIn(null)) === "{}" && JSON.stringify({ ...DEMO_GOAL, ...carryRwaOptIn(DEMO_GOAL) }) === JSON.stringify(DEMO_GOAL)
      && carryRwaOptIn(OPTED_IN).rwa_opt_in === true && carryRwaOptIn({ rwa_opt_in: false }).rwa_opt_in === false && JSON.stringify(carryRwaOptIn({ rwa_opt_in: "true" as unknown as boolean })) === "{}"
      && (!src("components/GoalSettings.tsx") || (src("components/GoalSettings.tsx").includes("onSaveGoal(goalFromDraft(draft, savedGoal, rwaAvailable));") && /\.\.\.carryRwaOptIn\(saved\),/.test(src("state/goalDraft.ts"))))
      // With the build switch off (forced: it is on since 2026-12-30) even a stored `true` is not "switched on".
      && GOLD_CLASS_ENABLED === true && withGoldClass(false, () => userSwitchedGoldOn(true) === false && deriveRwaTargetShare(OPTED_IN).hasTarget === false)
      && withGoldClass(true, () => userSwitchedGoldOn(true) === true && userSwitchedGoldOn(false) === false && userSwitchedGoldOn(undefined) === false && userSwitchedGoldOn(null) === false)) || "the stored answer is read loosely";
  });

  // ---------------- Stage 2: the policy record ----------------
  add("RT-2: the RWA target share is a dated, versioned policy record of its own, quoting his words as typed — and the five-factor target policy is still 1.0.0", () => {
    const words = RWA_TARGET_SHARE_OWNER_WORDS.map((w) => w.answer);
    return (RWA_TARGET_SHARE_POLICY_VALIDATION.valid && validateRwaTargetSharePolicy().errors.length === 0
      && RWA_TARGET_SHARE_POLICY_ID === "rwa_target_share_policy_v1" && RWA_TARGET_SHARE_POLICY_VERSION === "1.0.0" && RWA_TARGET_SHARE_POLICY_DECIDED_AT === "2026-12-23"
      && TARGET_ALLOCATION_POLICY_VERSION === "1.0.0"
      && JSON.stringify(words) === JSON.stringify(["B", "yes, use the share rule", "yes", "agree", "stop at the target", "C", "Why we need to sell $500 at a time?", "A", "A", "A",
        "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete.", "agree on both"])) || RWA_TARGET_SHARE_POLICY_VALIDATION.errors.join("; ");
  });
  add("RT-3: \"yes, use the share rule\" — EVERY cell, risk level x time horizon: 2 / 3 / 4 / 5 / 5 for 5 Years and 10+ Years, half for 2 Years and Not Sure Yet, none for 6 Months and 1 Year", () => {
    // Written out by hand (not recomputed): columns are 6 Months, 1 Year, 2 Years, 5 Years, 10+ Years, Not Sure Yet.
    const want: Record<string, number[]> = { very_low: [0, 0, 1, 2, 2, 1], low: [0, 0, 1.5, 3, 3, 1.5], medium: [0, 0, 2, 4, 4, 2], high: [0, 0, 2.5, 5, 5, 2.5], very_high: [0, 0, 2.5, 5, 5, 2.5] };
    const timelines = ["6_months", "1_year", "2_years", "5_years", "10_plus_years", "not_sure_yet"];
    for (const goal of ["retire_early", "build_long_term_wealth", "generate_passive_income", "not_sure_yet"]) {
      for (const [risk, row] of Object.entries(want)) {
        const got = timelines.map((timeline) => rwaShareCellPct({ riskTolerance: risk, timeline, financialGoal: goal }));
        if (JSON.stringify(got) !== JSON.stringify(row)) return `${goal} / ${risk}: ${JSON.stringify(got)} is not ${JSON.stringify(row)}`;
      }
    }
    return JSON.stringify(RWA_FULL_SHARE_PCT_BY_RISK) === JSON.stringify({ very_low: 2, low: 3, medium: 4, high: 5, very_high: 5 });
  });
  add("RT-4: \"Big Purchase one step down\" — Save For Big Purchase gets half at 5 Years and 10+ Years and nothing at every shorter or unknown horizon", () => {
    const want: Record<string, number[]> = { very_low: [0, 0, 0, 1, 1, 0], low: [0, 0, 0, 1.5, 1.5, 0], medium: [0, 0, 0, 2, 2, 0], high: [0, 0, 0, 2.5, 2.5, 0], very_high: [0, 0, 0, 2.5, 2.5, 0] };
    const timelines = ["6_months", "1_year", "2_years", "5_years", "10_plus_years", "not_sure_yet"];
    for (const [risk, row] of Object.entries(want)) {
      const got = timelines.map((timeline) => rwaShareCellPct({ riskTolerance: risk, timeline, financialGoal: "save_for_big_purchase" }));
      if (JSON.stringify(got) !== JSON.stringify(row)) return `${risk}: ${JSON.stringify(got)} is not ${JSON.stringify(row)}`;
    }
    return true;
  });
  add("RT-5: a missing or unknown answer gives NO cell (never a guessed share), and so no RWA target", () => {
    return withGoldClass(true, () => rwaShareCellPct({ riskTolerance: null, timeline: "5_years", financialGoal: "retire_early" }) === null
      && rwaShareCellPct({ riskTolerance: "medium", timeline: undefined, financialGoal: "retire_early" }) === null
      && rwaShareCellPct({ riskTolerance: "balanced", timeline: "5_years", financialGoal: "retire_early" }) === null
      && rwaShareCellPct({ riskTolerance: "medium", timeline: "3_years", financialGoal: "retire_early" }) === null
      // A missing GOAL is not the Big Purchase step: the cell stands.
      && rwaShareCellPct({ riskTolerance: "medium", timeline: "5_years", financialGoal: null }) === 4
      && JSON.stringify(deriveRwaTargetShare({ ...OPTED_IN, risk_tolerance: "" })) === JSON.stringify({ hasTarget: false, reason: "answers_missing" }));
  });
  add("RT-6: DECISION 3 (\"A\") — NO RWA target for a holder who never switched gold on, for a table cell of 0, and for gold switched off; a target only with the build switch on, his own switch on and a cell above 0", () => {
    const share = (on: boolean, goal: SavedGoal | null) => withGoldClass(on, () => deriveRwaTargetShare(goal));
    const has = share(true, OPTED_IN);
    return (has.hasTarget === true && has.targetRwaPct === 4 && has.policyId === RWA_TARGET_SHARE_POLICY_ID && has.policyVersion === "1.0.0"
      // (i) never switched gold on (the field is absent), whatever he holds.
      && JSON.stringify(share(true, DEMO_GOAL)) === JSON.stringify({ hasTarget: false, reason: "gold_not_switched_on" })
      // (ii) switched on, but the table gives 0: 6 Months, 1 Year, Big Purchase with 2 Years.
      && JSON.stringify(share(true, { ...OPTED_IN, timeline: "1_year" })) === JSON.stringify({ hasTarget: false, reason: "table_cell_is_zero" })
      && share(true, { ...OPTED_IN, timeline: "6_months" }).hasTarget === false
      && share(true, { ...OPTED_IN, timeline: "2_years", financial_goal: "save_for_big_purchase" }).hasTarget === false
      // (iii) switched gold off later.
      && JSON.stringify(share(true, { ...OPTED_IN, rwa_opt_in: false })) === JSON.stringify({ hasTarget: false, reason: "gold_not_switched_on" })
      // The build switch off: nobody. No goal at all: nobody.
      && share(false, OPTED_IN).hasTarget === false && share(true, null).hasTarget === false
      // Half cells are real targets.
      && (() => { const h = share(true, { ...OPTED_IN, risk_tolerance: "low", timeline: "2_years" }); return h.hasTarget === true && h.targetRwaPct === 1.5; })()) || JSON.stringify(has);
  });

  // ---------------- Stage 2: three shares that add up to 100 ----------------
  add("RT-7: the three shares add up to 100 for every cell above 0 — RWA off the top, crypto and stables split the rest in their own proportion (56 / 44 at 4% → 53.76 / 42.24 / 4)", () => {
    const one = splitPortfolioThreeWays({ targetRwaPct: 4, twoWayCryptoPct: 56, twoWayStablePct: 44 });
    if (!one || !near(one.cryptoPct, 53.76) || !near(one.stablePct, 42.24) || one.rwaPct !== 4) return JSON.stringify(one);
    for (const rwa of [1, 1.5, 2, 2.5, 3, 4, 5]) {
      for (const stable of [0, 10, 36.5, 44, 63.3333333, 90, 100]) {
        const t = splitPortfolioThreeWays({ targetRwaPct: rwa, twoWayCryptoPct: 100 - stable, twoWayStablePct: stable });
        if (!t) return `no split for ${rwa} / ${stable}`;
        if (t.cryptoPct + t.stablePct + t.rwaPct !== 100) return `${rwa} / ${stable}: adds up to ${t.cryptoPct + t.stablePct + t.rwaPct}`;
        if (!near(t.stablePct, (stable * (100 - rwa)) / 100) || t.cryptoPct < -1e-12) return `${rwa} / ${stable}: not in proportion`;
      }
    }
    // No split is made from a two-way target that does not add up to 100, or from a share of 0 or 100.
    return splitPortfolioThreeWays({ targetRwaPct: 4, twoWayCryptoPct: 56, twoWayStablePct: 40 }) === null && splitPortfolioThreeWays({ targetRwaPct: 0, twoWayCryptoPct: 56, twoWayStablePct: 44 }) === null
      && splitPortfolioThreeWays({ targetRwaPct: 100, twoWayCryptoPct: 56, twoWayStablePct: 44 }) === null;
  });
  add("RT-8: the canonical target of a user WITH an RWA target carries an OPTIONAL RWA block (three shares of the whole, in percent and dollars) — and its own crypto / stables part is untouched (second half of GC-25)", () => {
    const target = (goal: SavedGoal, ps: WalletPosition[]) => rail(true, goal, ps).targetContext?.canonicalTargetAllocation ?? null;
    const ps = [sol(5400), usdc(4200), paxg(true, 3)]; // $20,400 in all, $9,600 of it crypto + stables
    const without = target(DEMO_GOAL, ps), has = target(OPTED_IN, ps);
    if (!without || !has || !has.rwa) return "no RWA block";
    const { rwa, ...twoWayPart } = has;
    return ("rwa" in without === false && JSON.stringify(twoWayPart) === JSON.stringify(without)
      && has.targetCryptoPct + has.targetStablePct === 100 && has.policyVersion === TARGET_ALLOCATION_POLICY_VERSION
      && rwa.targetRwaPct === 4 && rwa.portfolioCryptoPct + rwa.portfolioStablePct + rwa.targetRwaPct === 100
      && near(rwa.portfolioStablePct, (has.targetStablePct * 96) / 100) && near(rwa.portfolioCryptoPct / rwa.portfolioStablePct, has.targetCryptoPct / has.targetStablePct, 1e-9)
      // Dollars: the three are shares of the WHOLE $20,400; the two-way part's are still shares of $9,600.
      && near(rwa.targetRwaUsd, 816, 1e-6) && near((rwa.targetRwaUsd as number) + (rwa.portfolioCryptoUsd as number) + (rwa.portfolioStableUsd as number), 20400, 1e-6)
      && near((has.targetCryptoUsd as number) + (has.targetStableUsd as number), 9600, 1e-6)
      && rwa.policyId === RWA_TARGET_SHARE_POLICY_ID && rwa.policyVersion === RWA_TARGET_SHARE_POLICY_VERSION) || JSON.stringify(has);
  });
  add("RT-9: NO RWA TARGET → IDENTICAL TO BEFORE: for five wallets, everything the rail hands back is the same text for a user who never switched gold on, one whose cell is 0, one who switched off — and, with the build switch off, for one whose saved answer is `true`", () => {
    const wallets: Array<[string, (on: boolean) => WalletPosition[]]> = [
      ["on target + 3 PAXG", (on) => [sol(5400), usdc(4200), paxg(on, 3)]], ["over in crypto + 1 PAXG", (on) => [sol(12000), usdc(3100), paxg(on, 1)]],
      ["short of crypto + 2 PAXG", (on) => [sol(2000), usdc(6000), paxg(on, 2)]], ["BONK + 3 PAXG", (on) => [sol(5000), usdc(4000), bonk(600), paxg(on, 3)]], ["no gold", () => [sol(5400), usdc(4200)]],
    ];
    for (const [label, ps] of wallets) {
      // Build switch ON.
      const never = whole(true, DEMO_GOAL, ps(true));
      if (whole(true, { ...DEMO_GOAL, rwa_opt_in: false }, ps(true)) !== never) return `${label}: switched off differs from never switched on`;
      const zero = { ...DEMO_GOAL, timeline: "1_year" };
      if (whole(true, { ...zero, rwa_opt_in: true }, ps(true)) !== whole(true, zero, ps(true))) return `${label}: a table cell of 0 changed something`;
      if (/"rwa"/.test(never)) return `${label}: an RWA block for a user with no target`;
      // Build switch OFF (today): the saved answer changes nothing at all.
      if (whole(false, OPTED_IN, ps(false)) !== whole(false, DEMO_GOAL, ps(false))) return `${label}: with the build switch off the saved answer changed the output`;
    }
    return true;
  });
  add("RT-10: DECISION 6 — \"buffer first, then RWA and crypto share what is left in proportion\": on a small portfolio the Safety Buffer comes first and the three Recommended amounts still add up to the portfolio and to 100%", () => {
    // Large portfolio: the buffer does not bind, so each share is its plain percentage.
    const big = recommendedAllocation({ totalUsd: 20000, targetStablePct: 42.24, bufferTargetUsd: 3000, targetRwaPct: 4 });
    // Small portfolio: $5,000 with a $4,000 Safety Buffer. Stables $4,000 (80%); the $1,000 left is shared 4 : 53.76.
    const small = recommendedAllocation({ totalUsd: 5000, targetStablePct: 42.24, bufferTargetUsd: 4000, targetRwaPct: 4 });
    // Smaller than its buffer: everything is stables, nothing is left to share.
    const tiny = recommendedAllocation({ totalUsd: 2000, targetStablePct: 42.24, bufferTargetUsd: 4000, targetRwaPct: 4 });
    if (!big || !small || !tiny) return "no result";
    const sums = (r: NonNullable<typeof big>) => near(r.stablePct + r.cryptoPct + (r.rwaPct as number), 100, 1e-9);
    // Without an RWA share the function is exactly what it was: two amounts, no extra field.
    const before = recommendedAllocation({ totalUsd: 5000, targetStablePct: 44, bufferTargetUsd: 4000 });
    return (near(big.stableUsd, 8448, 1e-6) && near(big.rwaUsd, 800, 1e-6) && near(big.cryptoUsd, 10752, 1e-6) && big.bufferFloorApplied === false && near(big.stableUsd + big.cryptoUsd + (big.rwaUsd as number), 20000, 1e-6) && sums(big)
      && small.stableUsd === 4000 && small.bufferFloorApplied === true && near(small.rwaUsd, 1000 * (4 / 57.76), 1e-6) && near(small.cryptoUsd, 1000 * (53.76 / 57.76), 1e-6)
      && near(small.stableUsd + small.cryptoUsd + (small.rwaUsd as number), 5000, 1e-6) && sums(small) && near(small.stablePct, 80)
      // In proportion: RWA : crypto is 4 : 53.76 with or without the buffer binding.
      && near((small.rwaUsd as number) / small.cryptoUsd, (big.rwaUsd as number) / big.cryptoUsd, 1e-9)
      && tiny.stableUsd === 2000 && tiny.rwaUsd === 0 && tiny.cryptoUsd === 0 && near(tiny.stablePct + tiny.cryptoPct + (tiny.rwaPct as number), 100)
      && JSON.stringify(before) === JSON.stringify({ stableUsd: 4000, cryptoUsd: 1000, stablePct: 80, cryptoPct: 20, bufferFloorApplied: true })
      && JSON.stringify(recommendedAllocation({ totalUsd: 5000, targetStablePct: 44, bufferTargetUsd: 4000, targetRwaPct: null })) === JSON.stringify(before)
      // Three target shares that do not fit in 100 give no result.
      && recommendedAllocation({ totalUsd: 5000, targetStablePct: 98, bufferTargetUsd: 0, targetRwaPct: 4 }) === null) || JSON.stringify({ big, small, tiny, before });
  });
  add("RT-11: the monthly-plan guard still passes for a user with an RWA target — the plan is fed the crypto / stables part (100 between them); fed the three-way shares it would fail closed (the gold plan row is stage 5, not built)", () => {
    const t = rail(true, OPTED_IN, [sol(5400), usdc(4200), paxg(true, 3)]).targetContext?.canonicalTargetAllocation;
    if (!t?.rwa) return "no RWA target";
    const only = { enabledGrowthTargetIds: ["sol"] };
    const fed = buildGrowthTargetAllocationPolicyResult({ targetStablePct: t.targetStablePct, targetVolatilePct: t.targetCryptoPct, sourceEngineVersion: "fixture" }, only);
    const threeWay = buildGrowthTargetAllocationPolicyResult({ targetStablePct: t.rwa.portfolioStablePct, targetVolatilePct: t.rwa.portfolioCryptoPct, sourceEngineVersion: "fixture" }, only);
    return (fed.status === "configured" && fed.blockers.length === 0 && fed.stableBucketTargetPct + fed.growthBucketTargetPct === 100
      && threeWay.status === "invalid" && threeWay.blockers.includes("target_allocation_invalid")) || `${fed.status} ${fed.blockers.join(",")} / ${threeWay.status}`;
  });
  add("RT-12: WHOLE ENGINE — the monthly plan of a user WITH an RWA target is the plan he had without one: same plan card, same review, for four wallets with gold held (second half of GC-13)", () => {
    const wallets: Array<[string, WalletPosition[]]> = [
      ["on target", [sol(5400), usdc(4200), paxg(true, 3)]], ["short of crypto", [sol(2000), usdc(6000), paxg(true, 2)]], ["small gold share", [sol(54000), usdc(42000), paxg(true, 1)]], ["no gold yet", [sol(5400), usdc(4200)]],
    ];
    for (const [label, ps] of wallets) {
      const a = rail(true, DEMO_GOAL, ps), b = rail(true, OPTED_IN, ps);
      const plan = (r: typeof a) => JSON.stringify({ cards: r.cards.filter((c) => c.type === "dca_buy" || c.type === "get_usdc"), review: r.contributionReviewById, dca: r.dcaReviewById ?? null });
      if (!a.cards.some((c) => c.type === "dca_buy")) return `${label}: no monthly plan card to compare`;
      if (plan(a) !== plan(b)) return `${label}: the plan changed`;
      if (/PAXG|RWA|gold/i.test(plan(b))) return `${label}: the plan mentions gold (the gold plan row is stage 5)`;
    }
    return true;
  });

  // ---------------- Stage 3: measurement ----------------
  add("RT-13: DECISION 5 (\"A\") — with an RWA target every Rebalance percentage is a share of the WHOLE portfolio: SOL $5,400 + USDC $4,200 + 3 PAXG reads 26.47 / 20.59 / 52.94 against 53.76 / 42.24 / 4 (second half of GC-10)", () => {
    const ps = [sol(5400), usdc(4200), paxg(true, 3)];
    const noTarget = measure(TWO_WAY, ps), r = measure(WITH_RWA, ps);
    const m = r.rwa;
    if (!m) return "no RWA measurement";
    return ("rwa" in noTarget === false && noTarget.currentCryptoPct === 56.25 && noTarget.direction === "within_threshold"
      && m.base === "whole_portfolio" && m.basePortfolioValueUsd === 20400 && m.goldValueUsd === 10800
      && r.currentCryptoPct === 26.47 && r.currentStablePct === 20.59 && m.currentRwaPct === 52.94 && r.targetCryptoPct === 53.76 && r.targetStablePct === 42.24 && m.targetRwaPct === 4
      // Gold's own difference against its own target.
      && near(m.rawRwaDeltaPct, (10800 / 20400) * 100 - 4) && m.rwaDeltaPct === 48.94
      // The plan's base is still crypto + stables (the plan stage is not built).
      && r.allocatableAssetValueUsd === 9600 && r.otherClassifiedAssetValueUsd === 10800 && r.grossAssetValueUsd === 20400 && r.cryptoAssetValueUsd === 5400 && r.stableAssetValueUsd === 4200) || JSON.stringify({ c: r.currentCryptoPct, s: r.currentStablePct, m });
  });
  add("RT-14: DECISION 1 (\"C\") — the 10% line, both sides: a gold sale is indicated at exactly 10% and above, not at 9.99%; between the target and 10% nothing is bought and nothing is sold", () => {
    // 1 PAXG = $3,600. The rest of the portfolio sets the share.
    const at = (restUsd: number) => measure(WITH_RWA, [sol(restUsd / 2), usdc(restUsd / 2), paxg(true, 1)]).rwa;
    const exactly10 = at(32400), justUnder = at(32404), over = at(30000), six = at(56400), atTarget = at(86400), three = at(116400);
    if (!exactly10 || !justUnder || !over || !six || !atTarget || !three) return "no RWA measurement";
    return (RWA_SALE_LINE_PCT === 10
      && near(exactly10.rawRwaDeltaPct, 6) && exactly10.goldSaleIndicated === true
      && justUnder.currentRwaPct === 10 /* shown rounded */ && (justUnder.rawRwaDeltaPct as number) < 6 && justUnder.goldSaleIndicated === false
      && over.goldSaleIndicated === true
      // Between target (4%) and 10%: nothing bought, nothing sold.
      && six.currentRwaPct === 6 && six.goldSaleIndicated === false && six.monthlyPlanMayBuyGold === false
      // "stop at the target": at the target the plan no longer buys; below it, it may (Safety Buffer complete).
      && atTarget.currentRwaPct === 4 && atTarget.goldSaleIndicated === false && atTarget.monthlyPlanMayBuyGold === false
      && three.currentRwaPct === 3 && three.goldSaleIndicated === false && three.monthlyPlanMayBuyGold === true) || JSON.stringify({ exactly10, justUnder, six, atTarget, three });
  });
  add("RT-15: DECISION 6 — \"no gold is bought while the buffer is incomplete\": below target the monthly plan may buy gold only while the Safety Buffer is complete; no gold held and a complete buffer → it may", () => {
    const ps = [sol(58200), usdc(58200), paxg(true, 1)]; // RWA 3% of $120,000
    const complete = measure(WITH_RWA, ps, { requiredBufferUsd: 3000 }).rwa;
    const short = measure(WITH_RWA, ps, { requiredBufferUsd: 60000 }).rwa;
    const noGold = measure(WITH_RWA, [sol(5400), usdc(4200)], { requiredBufferUsd: 3000 }).rwa;
    const noGoldShort = measure(WITH_RWA, [sol(5400), usdc(1000)], { requiredBufferUsd: 3000 }).rwa;
    return (complete?.monthlyPlanMayBuyGold === true && short?.monthlyPlanMayBuyGold === false && short?.currentRwaPct === 3
      && noGold?.currentRwaPct === 0 && noGold.monthlyPlanMayBuyGold === true && noGold.goldSaleIndicated === false
      && noGoldShort?.monthlyPlanMayBuyGold === false) || JSON.stringify({ complete, short, noGold, noGoldShort });
  });
  add("RT-16: Rebalance never buys gold and gold is never a source: over in crypto → SOL to USDC only; short of crypto → USDC to SOL only; the destinations are SOL and USDC (second half of GC-11 and GC-12)", () => {
    const over = measure(WITH_RWA, [sol(12000), usdc(3100), paxg(true, 1)]); // $18,700: crypto 64.17% against 53.76%
    const short = measure(WITH_RWA, [sol(2000), usdc(6000)]); // RWA on, none held: the card shows because 25% is far under the two-way 56%, and it swaps up to the three-way 53.76% of $8,000 (2026-12-28)
    const under = measure(WITH_RWA, [sol(54000), usdc(42400), paxg(true, 1)]); // $100,000: RWA 3.6%, under its 4% target
    return (over.direction === "crypto_to_stables" && over.requiredCorrectionUsd === 1946.88 && over.proposedDestination?.assetId === "usdc"
      && over.sourceCandidates.length > 0 && !over.sourceCandidates.some((c) => c.mint === APPROVED_GOLD_MINT || c.symbol === "PAXG")
      && short.direction === "stables_to_crypto" && short.requiredCorrectionUsd === 2300.8 && short.proposedDestination?.assetId === "sol" && short.rwa?.currentRwaPct === 0
      && !short.sourceCandidates.some((c) => c.mint === APPROVED_GOLD_MINT)
      // Under its target: Rebalance does nothing about gold (only the monthly plan buys).
      && under.rwa?.currentRwaPct === 3.6 && under.direction === "within_threshold" && under.proposedDestination === null && under.sourceCandidates.length === 0
      && JSON.stringify(Object.keys(REBALANCE_DESTINATIONS)) === JSON.stringify(["crypto_to_stables", "stables_to_crypto"])
      && Object.values(REBALANCE_DESTINATIONS).every((d) => d.assetId === "usdc" || d.assetId === "sol")) || `${over.direction} ${over.requiredCorrectionUsd} | ${short.direction} ${short.requiredCorrectionUsd} | ${under.direction}`;
  });
  add("RT-17: PROPOSED (needs owner approval) — only stables ABOVE their own target are moved into crypto: RWA 8%, crypto 40%, stables 52% of $45,000 → the need is $6,192 but only $4,392 of USDC is over target; a gold-heavy wallet with stables under target moves none", () => {
    const ps = [sol(18000), usdc(23400), paxg(true, 1)];
    const r = measure(WITH_RWA, ps);
    const source = withGoldClass(true, () => selectRebalanceUsdcSource(splitCountedPositions(ps).counted, 0, NOW, 0));
    const limited = limitUsdcSourceToStablesAboveTarget(source, r);
    const noTarget = measure(TWO_WAY, ps);
    const heavy = measure(WITH_RWA, [sol(5400), usdc(4200), paxg(true, 3)]); // stables 20.59% against 42.24%
    const heavySource = limitUsdcSourceToStablesAboveTarget(source, heavy);
    return (r.direction === "stables_to_crypto" && r.requiredCorrectionUsd === 6192 && r.rwa?.stableExcessOverTargetUsd === 4392 && r.eligibleSourceCapacityUsd === 4392
      && source.verifiedExcessValueUsd === 23400 && limited.verifiedExcessValueUsd === 4392 && limited.selectionState === "selected" && limited !== source
      // No RWA target: the very same object comes back, and the capacity is everything above the buffer, as before.
      && limitUsdcSourceToStablesAboveTarget(source, noTarget) === source && noTarget.eligibleSourceCapacityUsd === 23400
      // Stables under their own target: nothing to move, although crypto is 27 points short.
      && heavy.direction === "stables_to_crypto" && heavy.rwa?.stableExcessOverTargetUsd === 0 && heavy.eligibleSourceCapacityUsd === 0
      && heavySource.verifiedExcessValueUsd === 0 && heavySource.selectionState === "no_excess") || `${r.requiredCorrectionUsd} ${r.rwa?.stableExcessOverTargetUsd} ${r.eligibleSourceCapacityUsd} ${limited.verifiedExcessValueUsd} ${heavy.eligibleSourceCapacityUsd}`;
  });
  add("RT-18: WHOLE ENGINE, user with an RWA target — the Rebalance card speaks in shares of the whole portfolio (\"Crypto makes up 40% of your portfolio, below your 61% target\") and moves only the USDC above target ($7,632)", () => {
    const r = rail(true, OPTED_IN, [sol(18000), usdc(23400), paxg(true, 1)]); // $45,000; target 60.96 / 35.04 / 4
    const card = r.cards.find((c) => c.type === "rebalance_to_plan");
    const noTarget = rail(true, DEMO_GOAL, [sol(18000), usdc(23400), paxg(true, 1)]).cards.find((c) => c.type === "rebalance_to_plan");
    return (card?.description === "Crypto makes up 40% of your portfolio, below your 61% target. Swap $7,632 of USDC above your Safety Buffer into SOL to move closer to your target."
      // The same wallet with no RWA target: measured over crypto + stables ($41,400), and as built before (the words "Not counting RWA" were added and withdrawn on 2026-12-28).
      && /^Crypto makes up 43\.5% of your portfolio, below your 63\.5% target\./.test(noTarget?.description ?? "")
      && !/PAXG|RWA|gold/i.test(JSON.stringify(r.cards))) || `${card?.description} | ${noTarget?.description}`;
  });
  add("RT-19: WHOLE ENGINE, the gold-heavy wallet (SOL $5,400 + USDC $4,200 + 3 PAXG) with an RWA target: no Rebalance card (stables are under target, gold is not sold), no On Track card, and no card or swap names PAXG (second half of GC-14)", () => {
    const r = rail(true, OPTED_IN, [sol(5400), usdc(4200), paxg(true, 3)]);
    const text = JSON.stringify({ cards: r.cards, review: r.reviewDetailsById, swaps: r.swapActionById });
    return (!r.cards.some((c) => c.type === "rebalance_to_plan") && !r.cards.some((c) => /^on_track/.test(String(c.type))) && r.cards.length > 0
      && !/PAXG|RWA|gold/i.test(text) && !text.includes(APPROVED_GOLD_MINT)) || cardLines(r).join(" ; ");
  });
  add("RT-20: DECISION 7 — On Track never shows while a gold sale is indicated: crypto and stables inside the review range with RWA at 10% → blocked (\"gold_sale_indicated\"); the same wallet at 9.99% → On Track", () => {
    // Target 53.76 / 42.24 / 4. $36,000: SOL 50%, USDC 40%, PAXG 10%.
    const sale = measure(WITH_RWA, [sol(18000), usdc(14400), paxg(true, 1)]);
    const noSale = measure(WITH_RWA, [sol(18000), usdc(14404), paxg(true, 1)]);
    const a = onTrack(sale), b = onTrack(noSale);
    const goal = { financialGoal: "build_long_term_wealth", timeline: "5_years", monthlyExpensesUsd: 1000 };
    return (sale.direction === "within_threshold" && sale.rwa?.goldSaleIndicated === true && noSale.direction === "within_threshold" && noSale.rwa?.goldSaleIndicated === false
      && a.fallbackEligibilityGate === "blocked" && a.presentationState === "hidden_material_rebalance" && a.blockingReasons.includes("gold_sale_indicated") && a.rwaGoldSaleIndicated === true
      && a.materialRebalanceNeed === false && buildOnTrackCardsFromAssessment(a, goal, NOW).length === 0
      && b.fallbackEligibilityGate === "allowed" && b.presentationState === "eligible_scoped_status" && b.rwaGoldSaleIndicated === false && buildOnTrackCardsFromAssessment(b, goal, NOW).length > 0) || `${a.presentationState} ${a.blockingReasons.join(",")} | ${b.presentationState} ${b.blockingReasons.join(",")}`;
  });
  add("RT-21: DECISION 7 — the On Track sentence says \"your allocation\" for a user with an RWA target whose RWA has reached it and still \"your crypto allocation\" for everyone else; the new sentence lives in approvedCopy, owner-approved 2026-12-23 (\"wording looks good\")", () => {
    const withTarget = onTrack(measure(WITH_RWA, [sol(18000), usdc(14404), paxg(true, 1)]));
    const noTarget = onTrack(measure(TWO_WAY, [sol(5400), usdc(4200)]));
    const goal = { financialGoal: "build_long_term_wealth", timeline: "5_years", monthlyExpensesUsd: 1000 };
    const copy = src("state/approvedCopy.ts");
    return (SUGGESTION_ON_TRACK_DESCRIPTION === "Your Safety Buffer is fully funded, and your crypto allocation is within the current review range."
      && SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET === SUGGESTION_ON_TRACK_DESCRIPTION.replace("your crypto allocation", "your allocation")
      && withTarget.recommendedDescription === SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET && noTarget.recommendedDescription === SUGGESTION_ON_TRACK_DESCRIPTION
      && "rwaGoldSaleIndicated" in noTarget === false
      && buildOnTrackCardsFromAssessment(withTarget, goal, NOW).every((c) => c.description_key === "suggestion.on_track.description_with_rwa_target")
      && buildOnTrackCardsFromAssessment(noTarget, goal, NOW).every((c) => c.description_key === "suggestion.on_track.description") && buildOnTrackCardsFromAssessment(noTarget, goal, NOW).length > 0
      && SUGGESTION_COPY["suggestion.on_track.description_with_rwa_target"] === SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET
      && (!copy || (/OWNER-APPROVED WORDING, 2026-12-23 \(Ashot: "wording looks good"(?:(?!export const)[^])*\*\/\nexport const SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET =/.test(copy)
        && !/PROPOSED, NEEDS OWNER APPROVAL(?:(?!export const)[^])*\*\/\nexport const SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET =/.test(copy)))) || `${withTarget.recommendedDescription} | ${noTarget.recommendedDescription}`;
  });
  add("RT-22: DECISION 7 — PAXG with no price, user with an RWA target: no RWA percentage, no gold sale or purchase indicated, and crypto and stables are measured exactly as if the gold were not held — every card too", () => {
    const unpriced = paxg(true, 1, false);
    const base = measure(WITH_RWA, [sol(12000), usdc(3100)]);
    // As the rail does it (the unpriced row left out, and said so) and with the row handed in as it is.
    const viaRail = measure(WITH_RWA, [sol(12000), usdc(3100)], { goldUnpriced: true });
    const direct = withGoldClass(true, () => deriveRebalanceAssessment({ positions: [sol(12000), usdc(3100), unpriced], targetAllocation: WITH_RWA, requiredBufferUsd: 0, generatedAt: NOW }));
    const strip = (r: RebalanceAssessment) => { const { rwa: _rwa, ...rest } = r; return JSON.stringify(rest); };
    for (const [label, ps] of [["over in crypto", [sol(12000), usdc(3100)]], ["short of crypto", [sol(2000), usdc(6000)]], ["on target", [sol(5400), usdc(4200)]]] as Array<[string, WalletPosition[]]>) {
      const without = rail(true, OPTED_IN, ps), held = rail(true, OPTED_IN, [...ps, unpriced]);
      const view = (r: typeof without) => JSON.stringify({ cards: r.cards, review: r.reviewDetailsById, plan: r.contributionReviewById, swaps: r.swapActionById, target: r.targetContext?.canonicalTargetAllocation });
      if (view(without) !== view(held)) return `${label}: the cards differ with an unpriced PAXG held`;
      // …and the rail says RWA is not measured (it left the unpriced row out before measuring).
      const m = held.rwaMeasurement;
      if (!m || m.currentRwaPct !== null || m.goldPriced !== false || m.goldSaleIndicated !== false || m.monthlyPlanMayBuyGold !== false) return `${label}: the rail measured an unpriced PAXG: ${JSON.stringify(m)}`;
      if (without.rwaMeasurement?.currentRwaPct !== 0 || rail(true, DEMO_GOAL, [...ps, unpriced]).rwaMeasurement !== undefined) return `${label}: the rail's RWA measurement is wrong without gold, or present with no target`;
    }
    return (base.rwa?.currentRwaPct === 0 && base.rwa.goldPriced === true && base.rwa.monthlyPlanMayBuyGold === true
      && viaRail.rwa?.currentRwaPct === null && viaRail.rwa.rawRwaDeltaPct === null && viaRail.rwa.rwaDeltaPct === null && viaRail.rwa.goldPriced === false
      && viaRail.rwa.goldSaleIndicated === false && viaRail.rwa.monthlyPlanMayBuyGold === false && strip(viaRail) === strip(base)
      && direct.rwa?.currentRwaPct === null && direct.rwa.goldSaleIndicated === false && direct.rwa.monthlyPlanMayBuyGold === false
      && direct.currentCryptoPct === base.currentCryptoPct && direct.currentStablePct === base.currentStablePct && direct.requiredCorrectionUsd === base.requiredCorrectionUsd) || JSON.stringify({ base: base.rwa, viaRail: viaRail.rwa, direct: direct.rwa });
  });
  add("RT-23: OWNER, 2026-12-28 (GOLD_COUNT_RECORD) — Trim counts the WHOLE portfolio with or without an RWA target: BONK $600 is 2.94% of $20,400 and shows no Trim card in either; without the PAXG it is 6.25% of $9,600 and does (second half of GC-28)", () => {
    const rest = [sol(5000), usdc(4000), bonk(600)], ps = [...rest, paxg(true, 3)];
    const t = withGoldClass(true, () => deriveTrimAssessment({ positions: splitCountedPositions(ps).counted, generatedAt: NOW }));
    const bonkCards = (goal: SavedGoal, rows: WalletPosition[]) => cardLines(rail(true, goal, rows)).filter((l) => /BONK/.test(l));
    return (t.denominatorValueUsd === 20400 && t.denominatorValueUsd === t.grossAssetValueUsd && t.candidatePortfolioShare === 600 / 20400
      && bonkCards(OPTED_IN, ps).length === 0 && bonkCards(DEMO_GOAL, ps).length === 0
      && [OPTED_IN, DEMO_GOAL].every((g) => /Reduce BONK Exposure\|BONK represents 6\.3% of your portfolio/.test(bonkCards(g, rest)[0] ?? ""))
      // Gold itself is still never trimmed.
      && !t.candidateHoldings.some((h) => h.mint === APPROVED_GOLD_MINT)) || `${t.denominatorValueUsd} | ${bonkCards(OPTED_IN, ps).join()} | ${bonkCards(DEMO_GOAL, ps).join()}`;
  });
  add("RT-24: the rail's target summary carries the three shares for a user with an RWA target (for the Dashboard's later third row) and is unchanged for everyone else", () => {
    const ps = [sol(5400), usdc(4200), paxg(true, 3)];
    const a = rail(true, DEMO_GOAL, ps).targetSummary, b = rail(true, OPTED_IN, ps).targetSummary;
    if (!a || !b || !b.rwa) return "no summary";
    const { rwa, ...rest } = b;
    return (JSON.stringify(rest) === JSON.stringify(a) && "rwa" in a === false && rwa.targetRwaPct === 4 && rwa.portfolioCryptoPct + rwa.portfolioStablePct + rwa.targetRwaPct === 100
      && near(rwa.portfolioStablePct, ((b.targetStablePct as number) * 96) / 100)) || JSON.stringify(b);
  });

  // ---------------- Decision 2 is answered and RECORDED ONLY; the records ----------------
  add("RT-25: DECISION 2 IS RECORDED ONLY (first \"Why we need to sell $500 at a time?\", then \"no fixed size, cost limit decides, 1% is ok\") — AMENDED 2026-12-24, stage 6: with the sale's own switches off (as built) there is no sale direction, destination, amount, request or card; the measurement's flag is a boolean and nothing else", () => {
    const sale = measure(WITH_RWA, [sol(5400), usdc(4200), paxg(true, 3)]);
    const m = sale.rwa;
    if (!m) return "no RWA measurement";
    const policy = src("suggestions/rwaTargetSharePolicy.ts"), assessment = src("suggestions/rebalanceAssessment.ts");
    const r = rail(true, OPTED_IN, [sol(5400), usdc(4200), paxg(true, 3)]);
    return (m.goldSaleIndicated === true && typeof m.goldSaleIndicated === "boolean"
      // The measurement has no amount, size or cost for a sale.
      && !Object.keys(m).some((k) => /sale(Amount|Usd|Size|Cost)|sellUsd|saleUsd/i.test(k))
      && sale.proposedDestination?.assetId !== "PAXG" && !sale.sourceCandidates.some((c) => c.mint === APPROVED_GOLD_MINT)
      && !["gold_to_stables", "rwa_to_stables", "gold_to_usdc"].includes(sale.direction)
      && r.goldSaleRequest === undefined && !Object.values(r.swapActionById ?? {}).some((a) => JSON.stringify(a).includes(APPROVED_GOLD_MINT)) && !r.cards.some((c) => /PAXG|gold|RWA/i.test(`${c.title} ${c.description}`))
      // No dollar figure for a sale is written into the policy or the assessment (source not present in every runner).
      && (!policy || (!/\b500\b/.test(policy.replace(/Why we need to sell \$500 at a time\?/g, "")) && /NOT DECIDED \(decision 2\)/.test(policy)))
      && (!assessment || !/gold_to_|sellGold|goldSaleUsd|goldSaleAmount/.test(assessment))
      // His answer is on record, as recorded-only; no file of the swap lane knows a gold sale or its 1% limit. (Amended
      // 2026-12-24, stage 5: the pair registry now asks the monthly plan's PURCHASE rule — one way, USDC to PAXG, its own
      // switch, off; fixture RP-19. Amended 2026-12-24, stage 6: the policy file holds the sale's 1% limit; fixture SL-3
      // checks who can reach it. The action adapters still name no gold at all.)
      && GOLD_RWA_ANSWERS_RECORD.ownerWords[0].answer === "no fixed size, cost limit decides, 1% is ok" && GOLD_RWA_ANSWERS_RECORD.ownerWords[0].status === "recorded_nothing_built"
      && !/gold|rwa|PAXG/i.test(src("suggestions/swapQuote/swapActionContext.ts"))
      && ["suggestions/swapQuote/swapPairRegistry.ts", "suggestions/swapQuote/goldPurchaseSwapRule.ts"].every((f) => !/(gold|rwa|paxg)\w*(sale|sell)|(sale|sell)\w*(gold|rwa|paxg)|1\.0|exitMax/i.test(src(f).replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "")))) || JSON.stringify(m);
  });
  add("RT-26: the RWA-target decisions are a NEW dated entry quoting his words; the stage-1 record above it is unchanged; the undecided list and its check moved together, and decision 2 heads it", () => {
    const r = GOLD_RWA_TARGET_RECORD;
    const old = GOLD_CLASS_DECISION.notDecidedHere;
    return (GOLD_RWA_TARGET_RECORD_VALIDATION.valid && validateGoldRwaTargetRecord().errors.length === 0 && validateGoldClassDecision().errors.length === 0
      && r.decidedAt === "2026-12-23" && r.decidedByRole === "ws_product_owner" && r.authoredByAutomatedAgent === false
      && JSON.stringify(r.ownerWords.map((w) => w.answer)) === JSON.stringify(["B", "RWA is good", "Yes keep PAXG where it says sol usdc etc", "yes, use the share rule", "yes", "agree", "stop at the target", "C", "Why we need to sell $500 at a time?", "A", "A", "A",
        "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete.", "agree on both"])
      // The old list is still there, line for line (12), and each line is accounted for.
      && old.length === 12 && r.oldUndecidedList.length === 12 && r.oldUndecidedList.every((e, i) => old[i].includes(e.was))
      && r.oldUndecidedList.filter((e) => e.now === "still_not_decided").length === 5
      // The list as it stands now: decision 2 first, with his question; the PROPOSED parts listed as not decided.
      && r.stillNotDecided.length === 12 && r.stillNotDecided[0].includes("Why we need to sell $500 at a time?") && r.stillNotDecided[0].includes("no sale card, no sale amount, no sale lane")
      && ["over its own target", "unpriced PAXG", "half shares", "Turning the switch on", "Total Portfolio Value"].every((k) => r.stillNotDecided.some((s) => s.includes(k)))) || GOLD_RWA_TARGET_RECORD_VALIDATION.errors.join("; ");
  });
  add("RT-27: the build switch is read in ONE place for all of this (wallet/goldClass.ts): the policy, the target object, the rail and the assessments never read it themselves", () => {
    const files = ["suggestions/rwaTargetSharePolicy.ts", "suggestions/canonicalTargetAllocation.ts", "suggestions/railTargetContext.ts", "suggestions/recommendedAllocationDisplay.ts", "suggestions/rebalanceAssessment.ts", "suggestions/trimAssessment.ts", "suggestions/onTrackAssessment.ts", "suggestions/onTrackSuggestion.ts", "suggestions/useRailSuggestions.ts", "state/goalState.ts"];
    if (!src(files[0])) return true; // source not present in this runner
    const bad = files.filter((f) => /isGoldClassEnabled|GOLD_CLASS_ENABLED|withGoldClass/.test(src(f).replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "")));
    return (bad.length === 0 && /return isGoldClassEnabled\(\) && storedAnswer === true;/.test(src("wallet/goldClass.ts"))
      && /if \(!userSwitchedGoldOn\(savedRwaOptIn\(goal\)\)\) return \{ hasTarget: false, reason: "gold_not_switched_on" \};/.test(src(files[0]))) || `also read in: ${bad.join(", ")}`;
  });

  // ---------------- Review of 2026-12-23: what it found, pinned ----------------
  add("RT-28: PROPOSED (needs owner approval) — the market adjustment figure is scaled to the whole portfolio for a user with an RWA target: 6 points of the crypto / stables split read 5.76 at a 4% share; with no RWA target it is still 6", () => {
    const six = { ...TWO_WAY, marketAdjustmentVsProfileOnlyPct: 6 } as CanonicalTargetAllocation;
    const ps = [sol(5000), usdc(4000), paxg(true, 1)];
    const withTarget = measure({ ...six, rwa: WITH_RWA.rwa }, ps), noTarget = measure(six, ps);
    return (near(withTarget.marketAdjustmentVsProfileOnlyPct, 5.76) && noTarget.marketAdjustmentVsProfileOnlyPct === 6
      // The assessment names where its targets came from: the RWA policy record too, only for a user with a target.
      && withTarget.targetSource.includes(`${RWA_TARGET_SHARE_POLICY_ID} ${RWA_TARGET_SHARE_POLICY_VERSION}`) && !/RWA|rwa/.test(noTarget.targetSource)) || `${withTarget.marketAdjustmentVsProfileOnlyPct} ${noTarget.marketAdjustmentVsProfileOnlyPct} | ${withTarget.targetSource}`;
  });
  add("RT-29: TRIM'S SHARE NEVER MOVES WITH THE READ OR THE SWITCH (AMENDED 2026-12-28, GOLD_COUNT_RECORD): with the market file loaded, loading, malformed or failed, and with or without an RWA target, \"BONK represents 7% of your portfolio\" (7.04% of the whole $21,300), never 14.3%", () => {
    const ps = [sol(5000), usdc(4000), bonk(1500), paxg(true, 3)];
    const bonkLine = (goal: SavedGoal, state: "loaded" | "loading" | "malformed" | "failed") => withGoldClass(true, () => {
      const r = deriveRailSuggestions({ positions: splitCountedPositions(ps).counted, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: state === "loaded" ? buildDemoMarketCacheInput(NOW) : null, marketConditionsCacheState: state === "loaded" ? DEMO_MARKET_CACHE_STATE : state, targetGeneratedAt: NOW });
      return { line: r.cards.find((c) => /BONK/.test(c.description ?? ""))?.description ?? "", hasThreeShares: r.targetSummary?.rwa !== undefined };
    });
    const states = ["loaded", "loading", "malformed", "failed"] as const;
    const withTarget = states.map((s) => bonkLine(OPTED_IN, s)), noTarget = states.map((s) => bonkLine(DEMO_GOAL, s));
    return (withTarget.every((x) => x.line.startsWith("BONK represents 7% of your portfolio.")) && noTarget.every((x) => x.line.startsWith("BONK represents 7% of your portfolio."))
      // The case the review found: with the file still loading there are no three shares on this read, and the base must not move.
      && withTarget[0].hasThreeShares === true && withTarget[1].hasThreeShares === false && noTarget.every((x) => x.hasThreeShares === false)
      // With the build switch off a stored answer changes nothing.
      && withGoldClass(false, () => deriveRwaTargetShare(OPTED_IN).hasTarget) === false) || JSON.stringify({ withTarget, noTarget });
  });
  add("RT-30: SWITCHING RWA ON NEVER ADDS OR REMOVES A REBALANCE CARD (owner, 2026-12-23, \"Ok\"; AMENDED 2026-12-28, GOLD_THREE_PART_RECORD: the card's figures are now the three-way ones) — SOL $36,000 + USDC $14,000 has no card before and none after; SOL $26,000 + USDC $24,000 keeps its card, now \"52% … below your 61% target … Swap $4,480\" (it was $5,750 against 63.5%); for ten wallets the card is there or not, and points the same way, with RWA on as with RWA off; and SOL to USDC never grows", () => {
    const a = [sol(36000), usdc(14000)], b = [sol(26000), usdc(24000)];
    const reb = (goal: SavedGoal, ps: WalletPosition[]) => rail(true, goal, ps).cards.find((c) => c.type === "rebalance_to_plan");
    if (reb(DEMO_GOAL, a) || reb(OPTED_IN, a)) return "wallet a has a Rebalance card";
    if (reb(OPTED_IN, b)?.description !== "Crypto makes up 52% of your portfolio, below your 61% target. Swap $4,480 of USDC above your Safety Buffer into SOL to reach your target." || !/Swap \$5,750 of USDC/.test(reb(DEMO_GOAL, b)?.description ?? "")) return `wallet b: ${reb(OPTED_IN, b)?.description} || ${reb(DEMO_GOAL, b)?.description}`;
    const wallets: Array<[string, WalletPosition[]]> = [
      ["SOL $36,000 + USDC $14,000", a], ["SOL $26,000 + USDC $24,000", b], ["over in crypto", [sol(12000), usdc(3100)]], ["short of crypto", [sol(2000), usdc(6000)]], ["on target", [sol(5400), usdc(4200)]],
      ["a + 0.3 PAXG (2.1%)", [...a, paxg(true, 0.3)]], ["b + 0.3 PAXG (2.1%)", [...b, paxg(true, 0.3)]], ["over + 0.05 PAXG", [sol(12000), usdc(3100), paxg(true, 0.05)]],
      ["a + PAXG with no price", [...a, paxg(true, 1, false)]], ["b + PAXG with no price", [...b, paxg(true, 1, false)]],
    ];
    let toSol = 0, toUsdc = 0;
    for (const [label, ps] of wallets) {
      const off = reb(DEMO_GOAL, ps), on = reb(OPTED_IN, ps);
      const way = (c: typeof off) => (c == null ? "none" : /of USDC to SOL/.test(c.impact_text) ? "USDC>SOL" : /SOL to USDC/.test(c.impact_text) ? "SOL>USDC" : c.impact_text);
      const usd = (c: typeof off) => Number((c?.impact_text.match(/\$([\d,]+)/)?.[1] ?? "").replace(/,/g, ""));
      if (way(off) !== way(on)) return `${label}: ${way(off)} with RWA off, ${way(on)} with RWA on`;
      if (on && off && way(on) === "SOL>USDC") { toUsdc += 1; if (usd(on) !== usd(off)) return `${label}: SOL to USDC changed from ${usd(off)} to ${usd(on)}`; }
      if (on && off && way(on) === "USDC>SOL") { toSol += 1; if (!(usd(on) <= usd(off))) return `${label}: USDC to SOL is larger: ${usd(off)} -> ${usd(on)}`; }
      if (/Not counting RWA/.test(on?.description ?? "")) return `${label}: "Not counting RWA" with RWA on`;
      const m = rail(true, OPTED_IN, ps).rwaMeasurement;
      if (!m || m.base !== "whole_portfolio" || m.reached !== false || m.goldSaleIndicated !== false) return `${label}: not measured over the whole, under target: ${JSON.stringify(m)}`;
    }
    const w = GOLD_RWA_ANSWERS_RECORD.ownerWords.find((x) => x.n === 1);
    return (toSol >= 3 && toUsdc >= 2 && w?.answer === "Ok" && GOLD_THREE_PART_RECORD.ownerWords === "yes, build the three-part Rebalance now, wording ok") || `${toSol} to SOL, ${toUsdc} to USDC`;
  });
  add("RT-30b: FOUND IN REVIEW, 2026-12-28 — (1) a small wallet keeps its Rebalance card when RWA is switched on: SOL $320 + USDC $280, Safety Buffer $200: \"Swap $61\" before; the three-way gap is only $45.76, under the $50 minimum, so the card swaps $50 and does not vanish. (2) Where the Safety Buffer sets the stablecoins (SOL $500 + USDC $4,500, buffer $3,000) the card names the Dashboard card's own crypto target (37.5%) and swaps $1,376.85 to it, not all $1,500 above the buffer: the $123.15 left is the RWA figure (REBALANCE_BUFFER_FIRST_RECORD)", () => {
    const target = { ...TWO_WAY, targetCryptoPct: 63.5, targetStablePct: 36.5, rwa: { ...(WITH_RWA.rwa as NonNullable<CanonicalTargetAllocation["rwa"]>), portfolioCryptoPct: 60.96, portfolioStablePct: 35.04 } } as CanonicalTargetAllocation;
    const two = { ...target, rwa: undefined } as CanonicalTargetAllocation;
    const small = [sol(320), usdc(280)], on = measure(target, small, { requiredBufferUsd: 200 }), off = measure(two, small, { requiredBufferUsd: 200 });
    const buf = measure(target, [sol(500), usdc(4500)], { requiredBufferUsd: 3000 });
    return (off.direction === "stables_to_crypto" && off.requiredCorrectionUsd === 61 && on.direction === "stables_to_crypto" && on.requiredCorrectionUsd === 50 && on.maximumCurrentlySupportableUsd === 50 && on.rwa?.stableExcessOverTargetUsd === 69.76
      && buf.direction === "stables_to_crypto" && buf.requiredCorrectionUsd === 1376.85 && near(buf.targetCryptoPct, 37.537, 0.001) && buf.targetStablePct === 60 && buf.rwa?.stableExcessOverTargetUsd === 1500 && near(buf.rwa.recommendedRwaUsd, 123.15, 0.01) && buf.rwa.recommendedStableUsd === 3000) || JSON.stringify({ off: off.requiredCorrectionUsd, on: [on.requiredCorrectionUsd, on.maximumCurrentlySupportableUsd, on.rwa?.stableExcessOverTargetUsd], buf: [buf.requiredCorrectionUsd, buf.rwa] });
  });
  add("RT-31: OWNER, 2026-12-23, \"Yes\" — ON A SMALL PORTFOLIO THE PLAN STOPS BUYING AT THE CARD'S BUFFER-FIRST FIGURE, not the plain table share: $5,000 with a complete $3,000 Safety Buffer → the card recommends RWA $123.15 (2.46%); with $150 of PAXG (3%, under the plain 4%) the plan may NOT buy; with $100 it may; on a large portfolio the figure is the plain share. The flag reads the very amount the card shows, and nothing reads the flag yet", () => {
    const target = { ...TWO_WAY, targetCryptoPct: 63.5, targetStablePct: 36.5, rwa: { ...(WITH_RWA.rwa as NonNullable<CanonicalTargetAllocation["rwa"]>), portfolioCryptoPct: 60.96, portfolioStablePct: 35.04 } } as CanonicalTargetAllocation;
    const at = (goldUsd: number, requiredBufferUsd = 3000) => measure(target, [sol(2000 - goldUsd), usdc(3000), paxg(true, goldUsd / 3600)], { requiredBufferUsd }).rwa;
    const held150 = at(150), held100 = at(100), held123 = at(123), held124 = at(124);
    const card = recommendedAllocation({ totalUsd: 5000, targetStablePct: 35.04, bufferTargetUsd: 3000, targetRwaPct: 4 });
    const big = measure(target, [sol(58200), usdc(58200), paxg(true, 1)], { requiredBufferUsd: 3000 }).rwa; // 3% of $120,000
    const shortBuffer = measure(target, [sol(2900), usdc(2000), paxg(true, 100 / 3600)], { requiredBufferUsd: 3000 }).rwa;
    if (!held150 || !held100 || !held123 || !held124 || !card || !big || !shortBuffer) return "no measurement";
    const readers = ["suggestions/useRailSuggestions.ts", "suggestions/contributionAllocationSplit.ts", "suggestions/contributionProductInput.ts", "suggestions/engine.ts", "components/DashboardBody.tsx"].filter((f) => /monthlyPlanMayBuyGold/.test(src(f).replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "")));
    const w = GOLD_RWA_ANSWERS_RECORD.ownerWords.find((x) => x.n === 2);
    return (card.bufferFloorApplied === true && Math.round((card.rwaUsd as number) * 100) / 100 === 123.15 && Math.round((card.rwaPct as number) * 100) / 100 === 2.46
      // The measurement carries the card's own figure, to the last digit.
      && near(held150.recommendedRwaUsd, card.rwaUsd as number, 1e-6) && near(held150.recommendedRwaPct, card.rwaPct as number, 1e-6)
      // $150 held: 3% is under the plain 4% ($200) and OVER the card's $123.15 → the plan stops.
      && held150.currentRwaPct === 3 && held150.targetRwaPct === 4 && held150.monthlyPlanMayBuyGold === false
      // Both sides of the card's figure: $123 may buy, $124 may not; $100 may.
      && held100.monthlyPlanMayBuyGold === true && held123.monthlyPlanMayBuyGold === true && held124.monthlyPlanMayBuyGold === false
      // Large portfolio: the buffer does not bind, the figure is the plain 4% ($4,800), and 3% may buy.
      && near(big.recommendedRwaUsd, 4800, 1e-6) && near(big.recommendedRwaPct, 4, 1e-9) && big.monthlyPlanMayBuyGold === true
      // "no gold is bought while the buffer is incomplete" still holds.
      && shortBuffer.monthlyPlanMayBuyGold === false
      // Stage 5 (2026-12-24): the rail reads the flag, once, for the monthly plan — and nothing else does.
      && (!src("suggestions/useRailSuggestions.ts") || readers.join() === "suggestions/useRailSuggestions.ts") && w?.answer === "Yes" && /buffer-first figure/.test(w.putToHim)) || JSON.stringify({ held150, held100, held123, held124, big, shortBuffer, readers });
  });
  add("RT-32: an answer that is not one of ours gives NO cell, also when it names something every object has (\"constructor\", \"__proto__\", \"toString\"): the reason is a missing answer, never a table cell of 0", () => {
    const odd = ["constructor", "__proto__", "toString", "hasOwnProperty"];
    return (odd.every((k) => rwaShareCellPct({ riskTolerance: "medium", timeline: k, financialGoal: null }) === null && rwaShareCellPct({ riskTolerance: k, timeline: "5_years", financialGoal: null }) === null)
      && withGoldClass(true, () => odd.every((k) => { const s = deriveRwaTargetShare({ ...OPTED_IN, timeline: k as SavedGoal["timeline"] }); return s.hasTarget === false && s.reason === "answers_missing"; }))) || "an inherited key was read as an answer";
  });

  // ---------------- The owner's answers to the review, 2026-12-23 ----------------
  add("RT-33: THE ARITHMETIC (AMENDED 2026-12-28, GOLD_THREE_PART_RECORD) — with an RWA target every figure is a share of the WHOLE against the three-way targets, under the RWA target too. While under, WHETHER a card shows is still the two-way test of the part not held as RWA (72% against 56%: +16), a SOL to USDC amount is that test's own ($8,000, never the larger $9,120 to the three-way target), and a USDC to SOL amount goes to the three-way target. Both sides of the line: 0.3 PAXG of $27,000 is exactly 4% (reached); one dollar more USDC is 3.9999% (not reached)", () => {
    const none = [sol(36000), usdc(14000)], under = [sol(36000), usdc(14000), paxg(true, 0.3)];
    const a = measure(WITH_RWA, none), b = measure(WITH_RWA, under), a2 = measure(TWO_WAY, none), b2 = measure(TWO_WAY, under);
    const at = measure(WITH_RWA, [sol(16470), usdc(9450), paxg(true, 0.3)]), justUnder = measure(WITH_RWA, [sol(16470), usdc(9451), paxg(true, 0.3)]);
    const source = withGoldClass(true, () => selectRebalanceUsdcSource(splitCountedPositions([sol(2000), usdc(6000)]).counted, 0, NOW, 0));
    const shortUnder = measure(WITH_RWA, [sol(2000), usdc(6000)]), limited = limitUsdcSourceToStablesAboveTarget(source, shortUnder);
    return (a.rwa?.base === "whole_portfolio" && a.rwa.reached === false && a.rwa.basePortfolioValueUsd === 50000 && a.currentCryptoPct === 72 && a.targetCryptoPct === 53.76 && a.targetStablePct === 42.24 && a.rwa.currentRwaPct === 0
      // The trigger and a SOL to USDC amount are the ones of a user with no RWA target.
      && a.rawCryptoDeltaPct === a2.rawCryptoDeltaPct && a.direction === "crypto_to_stables" && a2.direction === a.direction && a.requiredCorrectionUsd === 8000 && a2.requiredCorrectionUsd === 8000
      && b.rwa?.base === "whole_portfolio" && b.rwa.basePortfolioValueUsd === 51080 && b.currentCryptoPct === 70.48 && near(b.rawCryptoDeltaPct, 16) && b.requiredCorrectionUsd === b2.requiredCorrectionUsd && b.requiredCorrectionUsd === 8000
      && b.rwa.currentRwaPct === 2.11 && near(b.rwa.rawRwaDeltaPct, (1080 / 51080) * 100 - 4) && !("goldLeftOut" in b2)
      // The line itself.
      && at.rwa?.reached === true && at.rwa.basePortfolioValueUsd === 27000 && at.targetCryptoPct === 53.76 && at.targetStablePct === 42.24 && at.currentCryptoPct === 61 && at.rwa.currentRwaPct === 4
      && justUnder.rwa?.reached === false && justUnder.rwa.base === "whole_portfolio" && justUnder.rwa.basePortfolioValueUsd === 27001 && justUnder.targetCryptoPct === 53.76 && justUnder.rwa.currentRwaPct === 4 /* shown rounded */ && (justUnder.rwa.rawRwaDeltaPct as number) < 0
      && near(justUnder.rawCryptoDeltaPct, (16470 / 25921) * 100 - 56) && justUnder.direction === "within_threshold"
      // The function itself: gold held with a price, at or above the table share. No gold, a smaller share, no price → under.
      && rwaShareReachedTarget({ goldUsd: 1080, wholePortfolioUsd: 27000, targetRwaPct: 4 }) === true && rwaShareReachedTarget({ goldUsd: 1079.99, wholePortfolioUsd: 27000, targetRwaPct: 4 }) === false
      && rwaShareReachedTarget({ goldUsd: 3600, wholePortfolioUsd: 90000, targetRwaPct: 4 }) === true && rwaShareReachedTarget({ goldUsd: 0, wholePortfolioUsd: 27000, targetRwaPct: 4 }) === false
      && rwaShareReachedTarget({ goldUsd: 5000, wholePortfolioUsd: 27000, targetRwaPct: 4, goldPriced: false }) === false && rwaShareReachedTarget({ goldUsd: 405, wholePortfolioUsd: 27000, targetRwaPct: 1.5 }) === true
      // USDC to SOL, under target: up to crypto's 53.76% of the $8,000 ($2,300.80), from the USDC above the stablecoins' own 42.24% ($2,620.80).
      && shortUnder.direction === "stables_to_crypto" && shortUnder.requiredCorrectionUsd === 2300.8 && shortUnder.rwa?.stableExcessOverTargetUsd === 2620.8 && shortUnder.eligibleSourceCapacityUsd === 2620.8
      && limited !== source && limited.verifiedExcessValueUsd === 2620.8 && near(shortUnder.rwa.stableExcessOverTargetUsd - shortUnder.requiredCorrectionUsd, 320)) || JSON.stringify({ a: a.rwa, ad: a.requiredCorrectionUsd, b: b.rwa, bd: [b.currentCryptoPct, b.rawCryptoDeltaPct, b.requiredCorrectionUsd], ju: [justUnder.rawCryptoDeltaPct, justUnder.direction], s: [shortUnder.requiredCorrectionUsd, shortUnder.rwa, shortUnder.eligibleSourceCapacityUsd, limited.verifiedExcessValueUsd] });
  });
  add("RT-34: TRIM, RWA UNDER ITS TARGET (AMENDED 2026-12-28, GOLD_COUNT_RECORD; before, PAXG was left out here: 14.3% of $10,500) — BONK $1,500 beside SOL $5,000 + USDC $4,000 + 0.1 PAXG ($360) reads 13.8% of the whole $10,860 with or without an RWA target, in every state of the market file; with 3 PAXG 7%", () => {
    const line = (goal: SavedGoal, ps: WalletPosition[], state: "loaded" | "loading" | "malformed" | "failed") => withGoldClass(true, () =>
      deriveRailSuggestions({ positions: splitCountedPositions(ps).counted, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: state === "loaded" ? buildDemoMarketCacheInput(NOW) : null, marketConditionsCacheState: state === "loaded" ? DEMO_MARKET_CACHE_STATE : state, targetGeneratedAt: NOW }).cards.find((c) => /BONK/.test(c.description ?? ""))?.description ?? "");
    const under = [sol(5000), usdc(4000), bonk(1500), paxg(true, 0.1)], reached = [sol(5000), usdc(4000), bonk(1500), paxg(true, 3)];
    const states = ["loaded", "loading", "malformed", "failed"] as const;
    return states.every((st) => [OPTED_IN, DEMO_GOAL].every((g) => line(g, under, st).startsWith("BONK represents 13.8% of your portfolio.") && line(g, reached, st).startsWith("BONK represents 7% of your portfolio.")))
      || states.map((st) => `${st}: ${line(OPTED_IN, under, st)} | ${line(DEMO_GOAL, reached, st)}`).join(" ; ");
  });
  add("RT-35: HIS \"Ok\", ON TRACK; THE REVIEW AMENDED 2026-12-28 (GOLD_THREE_PART_RECORD) — while RWA is under target the On Track assessment and its cards are the ones from before gold was switched on (\"your crypto allocation\", no gold-sale field); the Rebalance review shows shares of the whole and its \"Current RWA allocation\" row whenever PAXG is held (50.9 + 47 + 2.1)", () => {
    const goal = { financialGoal: "build_long_term_wealth", timeline: "5_years", monthlyExpensesUsd: 1000 };
    const underPs = [sol(5400), usdc(4200), paxg(true, 0.1)]; // $360 of $9,960: 3.6%
    const under = onTrack(measure(WITH_RWA, underPs)), before = onTrack(measure(TWO_WAY, underPs));
    const reached = onTrack(measure(WITH_RWA, [sol(18000), usdc(14404), paxg(true, 1)]));
    const cards = (a: ReturnType<typeof onTrack>) => JSON.stringify(buildOnTrackCardsFromAssessment(a, goal, NOW));
    const rows = (ps: WalletPosition[]) => (rail(true, OPTED_IN, ps).reviewDetailsById?.rebalance_to_plan?.metrics ?? []).map((m) => `${m.label}=${m.value}`);
    const underRows = rows([sol(26000), usdc(24000), paxg(true, 0.3)]), reachedRows = rows([sol(18000), usdc(23400), paxg(true, 1)]);
    // (The two percentages it carries are the three-way ones now; no On Track card shows them.)
    const same = (a: typeof under) => JSON.stringify({ ...a, observedAt: 0, currentCryptoPct: 0, targetCryptoPct: 0 });
    return (same(under) === same(before) && under.targetCryptoPct !== before.targetCryptoPct && cards(under) === cards(before) && buildOnTrackCardsFromAssessment(under, goal, NOW).length > 0
      && under.recommendedDescription === SUGGESTION_ON_TRACK_DESCRIPTION && "rwaGoldSaleIndicated" in under === false
      && reached.recommendedDescription === SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET && reached.rwaGoldSaleIndicated === false
      && underRows.join() === "Send=5,138 USDC,Receive=~34.3 SOL,Current crypto allocation=50.9,Crypto allocation after swap=60.96,Current stablecoin allocation=46.99,Stablecoin allocation after swap=36.93,Current RWA allocation=2.1" && reachedRows[reachedRows.length - 1] === "Current RWA allocation=8") || JSON.stringify({ d: under.recommendedDescription, underRows, reachedRows });
  });
  add("RT-36: HIS ANSWERS TO THE REVIEW ARE A NEW DATED ENTRY quoting his words as typed; the three records above it are unchanged and still pass; each of their open lists is gone through line by line; decision 2 and \"sells down to the target\" are recorded as NOT BUILT; the must-be-settled list lost only the line he answered; and the four approved strings are the ones in approvedCopy", () => {
    const r = GOLD_RWA_ANSWERS_RECORD, v = validateGoldRwaAnswersRecord();
    return (v.valid && GOLD_RWA_ANSWERS_RECORD_VALIDATION.valid && r.decidedAt === "2026-12-23" && r.decidedByRole === "ws_product_owner" && r.authoredByAutomatedAgent === false
      && JSON.stringify(r.ownerWords.map((w) => w.answer)) === JSON.stringify(["no fixed size, cost limit decides, 1% is ok", "Ok", "Yes", "Agree", "Agree", "Agree", "Ok", "Ok", "Both I think", "wording looks good"])
      && r.ownerWords.filter((w) => w.status === "recorded_nothing_built").length === 2
      // The older records: untouched, still valid, their lists still as long as they were.
      && validateGoldClassDecision().valid && validateGoldRwaTargetRecord().valid && validateGoldRwaSurfacesRecord().valid && validateGoldRwaReviewRecord().valid
      && GOLD_RWA_TARGET_RECORD.stillNotDecided.length === 12 && GOLD_RWA_REVIEW_RECORD.builtBeyondHisWords.length === 7 && GOLD_RWA_REVIEW_RECORD.mustBeSettledBeforeTheSwitchIsOn.length === 3
      && GOLD_RWA_TARGET_RECORD.ownerWords.find((w) => w.n === 2)?.answer === "Why we need to sell $500 at a time?"
      && r.oldStillNotDecided.length === 12 && r.oldBuiltBeyondHisWords.length === 7 && r.oldMustBeSettled.length === 3
      && r.oldBuiltBeyondHisWords.filter((e) => e.now === "still_proposed").length === 3
      // Only the answered line left the must-be-settled list (the switch was still off). Since 2026-12-30 it is on, and this
      // record's check passes only because GOLD_TURN_ON_RECORD goes through the two lines left, one by one.
      && r.mustBeSettledBeforeTheSwitchIsOnNow.length === 2 && r.mustBeSettledBeforeTheSwitchIsOnNow[0].includes("63.5% crypto / 36.5% stablecoin")
      && GOLD_CLASS_ENABLED === true && turnOnAccountsFor(r.id, r.mustBeSettledBeforeTheSwitchIsOnNow) && !turnOnAccountsFor(r.id, [...r.mustBeSettledBeforeTheSwitchIsOnNow, "one more line"])
      && r.proposedNeedsOwnerApproval.length === 12 && r.decidedNotBuilt.length === 2
      // The approved wording, letter for letter.
      && r.approvedWording[0] === ALLOCATION_RWA_UNPRICED && r.approvedWording[1] === SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET && r.approvedWording[2] === REVIEW_LABEL_CURRENT_RWA_ALLOCATION
      && r.approvedWording[3] === "Your monthly plan adds PAXG until RWA reaches your target.") || v.errors.join("; ");
  });

  add("RT-38: \"all recommended\" (2026-12-24) — ON A SMALL PORTFOLIO RWA IS AT TARGET AT THE CARD'S BUFFER-FIRST FIGURE FOR THE CARDS TOO: $5,000 with a $3,000 Safety Buffer, figure $123.15 — $123 is under, $124 and $150 are at target (all three measured over the whole against 60.96 since 2026-12-28) although under the plain 4% ($200); the plan may buy exactly while it is under. Trim always counts the whole (AMENDED 2026-12-28). With no figure to test (target not worked out) the plain share is used; PAXG with no price is under", () => {
    const target = { ...TWO_WAY, targetCryptoPct: 63.5, targetStablePct: 36.5, rwa: { ...(WITH_RWA.rwa as NonNullable<CanonicalTargetAllocation["rwa"]>), portfolioCryptoPct: 60.96, portfolioStablePct: 35.04 } } as CanonicalTargetAllocation;
    const at = (g: number) => measure(target, [sol(2000 - g), usdc(3000), paxg(true, g / 3600)], { requiredBufferUsd: 3000 });
    const u = at(123), o = at(124), p = at(150);
    const q = { goldUsd: 150, wholePortfolioUsd: 5000, targetRwaPct: 4 };
    // Through the rail: BONK $400 is 8% of $5,000, under the figure or over it (AMENDED 2026-12-28, GOLD_COUNT_RECORD).
    const bonkLine = (state: "loaded" | "loading", g: number) => withGoldClass(true, () =>
      deriveRailSuggestions({ positions: splitCountedPositions([sol(1600 - g), usdc(3000), bonk(400), paxg(true, g / 3600)]).counted, pricedAsOf: NOW, goal: OPTED_IN, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: state === "loaded" ? buildDemoMarketCacheInput(NOW) : null, marketConditionsCacheState: state === "loaded" ? DEMO_MARKET_CACHE_STATE : state, targetGeneratedAt: NOW }).cards.find((c) => /BONK/.test(c.description ?? ""))?.description ?? "");
    const lines = [bonkLine("loaded", 150), bonkLine("loaded", 100), bonkLine("loading", 150)];
    const v = validateGoldRwaFourthAnswersRecord();
    return (u.rwa?.reached === false && u.rwa.base === "whole_portfolio" && near(u.targetCryptoPct, 37.537, 0.001) /* the buffer first: (5,000 − 3,000) × 60.96 / 64.96 */ && u.rwa.monthlyPlanMayBuyGold === true
      && o.rwa?.reached === true && near(o.targetCryptoPct, 37.537, 0.001) && o.rwa.monthlyPlanMayBuyGold === false
      && p.rwa?.reached === true && p.rwa.basePortfolioValueUsd === 5000 && p.rwa.currentRwaPct === 3 && p.rwa.goldSaleIndicated === false
      && rwaShareReachedTarget({ ...q, recommendedRwaUsd: 123.15 }) === true && rwaShareReachedTarget(q) === false && rwaShareReachedTarget({ ...q, recommendedRwaUsd: null }) === false
      && rwaShareReachedTarget({ ...q, recommendedRwaUsd: 123.15, goldPriced: false }) === false && rwaShareReachedTarget({ ...q, goldUsd: 0, recommendedRwaUsd: 0 }) === false
      && lines.every((l) => l.startsWith("BONK represents 8% of your portfolio."))
      && v.valid && GOLD_RWA_FOURTH_ANSWERS_RECORD.ownerWords === "all recommended") || JSON.stringify({ u: u.rwa, o: o.rwa, p: p.rwa, lines, e: v.errors });
  });

  return checks;
}
