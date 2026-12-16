/**
 * engine — the deterministic Suggestion Engine MVP entry point
 * (rules/suggestion-engine-rules.md). Pure product logic: same inputs (and
 * generatedAt) → same output. No AI, no fetching, no invented values.
 *
 * Step 3 scope: ONLY the Safety Buffer rule runs. Rebalance, On Track, and
 * Top Pick selection are later steps — every suggestion leaves this engine
 * with `is_top_pick: false` until Top Pick Logic exists.
 *
 * Nothing here is imported by UI code yet; rendering (via the copy mapper) is
 * a later step. Demo Mode never calls this engine.
 */
import { deriveLstExitSuggestions } from "./lstExitSuggestion";
import { deriveMeteoraExitSuggestions } from "./meteoraExitSuggestion";
import { deriveHubbleExitSuggestions } from "./hubbleExitSuggestion";
import { deriveOrcaExitSuggestions } from "./orcaExitSuggestion";
import type { SuggestionEngineInputs } from "./engineInputs";
import type {
  SuggestionEngineResult,
  SuggestionReasonCode,
  EngineSuggestion,
} from "./engineTypes";
import { deriveStakingSuggestion } from "./stakingSuggestion";
import { deriveJupStakingSuggestion } from "./jupStakingSuggestion";
import { deriveStableYieldSuggestion } from "./stableYieldSuggestion";
import { buildOnTrackCardsFromAssessment } from "./onTrackSuggestion";
import { deriveOnTrackAssessment, type OnTrackMaterialSignal } from "./onTrackAssessment";
import type { SafetyBufferAssessment } from "./safetyBufferAssessment";
import type { RebalanceAssessment } from "./rebalanceAssessment";
import { completenessAllows, type CompletenessGateMap, type CompletenessDecision, type PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";
import { selectTopPick } from "./topPick";
import { ensureExecutionGuardrails } from "./guardrails";
import { reconcileProtocolGuardrail } from "./protocolSelection";
import { SUGGESTION_ENGINE_VERSION } from "./engineThresholds";

/**
 * Run the engine over an input snapshot. `generatedAt` defaults to now but can
 * be pinned (fixtures/tests) so the whole result is reproducible.
 *
 * Ordering (SAFETY BUFFER COMES FIRST):
 *   1. Build the Safety Buffer suggestion.
 *   2. Buffer Override: if the buffer is NOT fully funded, return the buffer
 *      suggestion alone — no deployment/yield/rebalance, no On Track.
 *   3. If the buffer is fully funded, collect the actionable candidates in
 *      category-priority order: Rebalance, Capital Efficiency (idle assets),
 *      Trim (non-core long-tail review), Staking (idle SOL), Stable Yield
 *      (excess stablecoins), DCA (contribution-funded gradual entry), then
 *      Position Optimization (review of deployed positions). Stable Yield and
 *      DCA are SUPPRESSED when Rebalance applies; the others may coexist.
 *   4. If there are no candidates, fall back to On Track ("aligned").
 * Finally, deterministic Top Pick selection (topPick.ts) marks at most one
 * eligible actionable suggestion by category priority — never the UI or AI.
 */
export function runSuggestionEngine(
  inputs: SuggestionEngineInputs,
  generatedAt: number = Date.now(),
  /**
   * Step 15H — an optional pre-built plan-backed contribution suggestion (from the deterministic
   * 15A–15G pipeline). A `buffer`-category one enriches/replaces the generic Safety Buffer
   * suggestion; a `dca`-category one takes the DCA slot and suppresses the legacy DCA. It is merged
   * BEFORE the existing sort/Top-Pick pass, so the frontend receives already-ordered output.
   */
  contributionSuggestion?: EngineSuggestion | null,
  /**
   * Step 16H-A — an optional pre-built plan-backed Stable Yield suggestion (converted from a Step 16G
   * ready plan by `buildStableYieldPlanSuggestion`). When provided (category `stable_yield`), it takes
   * the Stable Yield slot and suppresses the legacy "Put Stablecoins to Work" rule (one stable-yield
   * card). It is merged BEFORE the sort/Top-Pick pass so the frontend receives already-ordered output.
   */
  stableYieldPlanSuggestion?: EngineSuggestion | null,
  /**
   * Step 17H.1 — optional portfolio-completeness gate map. Each present entry can only SUPPRESS a candidate
   * whose existing rule already produced it (AND-narrowing): `newAllowed = existingEligibility AND
   * gate==="allowed"`. Absent map (or entry) ⇒ no additional gating, so all prior behavior is preserved.
   * It NEVER enables an otherwise-ineligible suggestion, reorders candidates, or changes Top Pick.
   */
  completenessGates?: CompletenessGateMap,
  /**
   * Step 18C/18G — the production Rebalance result. `card` (or null) is the ONE authoritative Rebalance
   * suggestion (built from the canonical RebalanceAssessment behind `rebalance_to_plan`). `material` is the
   * SEPARATE "material Rebalance need" signal (drift breach + valid calculation) that preserves conflict
   * suppression even when no card is emitted. There is NO legacy bucket fallback: when this is ABSENT the
   * engine produces NO Rebalance candidate (fail closed). The mounted rail always supplies it.
   */
  rebalanceOverride?: { card: EngineSuggestion | null; material: boolean; materialCryptoToStables?: boolean },
  /**
   * Step 19C — the production Trim result. `candidate` (or null) is the ONE authoritative Trim suggestion
   * (built from the canonical TrimAssessment behind `trim_long_tail_assets`). There is NO legacy symbol-based
   * fallback: when this is ABSENT the engine produces NO Trim candidate (fail closed). `materialReviewNeed`
   * mirrors overall readiness (audit signal); Trim never suppresses another suggestion. The mounted rail
   * always supplies it. Trim coexists with Rebalance and Capital Efficiency and keeps its category-4 order.
   */
  trimOverride?: { candidate: EngineSuggestion | null; materialReviewNeed?: boolean },
  /**
   * Step 20C — the production Position Optimization result. `candidate` (or null) is the ONE authoritative
   * review suggestion (built from the canonical PositionOptimizationAssessment behind
   * `position_optimization_review`). There is NO legacy fallback: when ABSENT the engine produces NO card
   * (fail closed). `reviewNeed` mirrors overall readiness (audit signal); it never suppresses another
   * suggestion. The mounted rail always supplies it. Keeps its lowest (category-8) order; coexists with all.
   */
  positionOptimizationOverride?: { candidate: EngineSuggestion | null; reviewNeed?: boolean },
  /**
   * Step 21C — the production Safety Buffer result. `candidate` (or null) is the ONE authoritative buffer card
   * (built from the canonical SafetyBufferAssessment behind the `top_up_buffer` contract). `bufferSatisfied` is
   * true ONLY when coverage is proven COMPLETE; `blocksDownstream` is true for every non-complete state (definite
   * shortfall / below-minimum / unresolved / target-or-coverage-unavailable) so downstream deployment and On Track
   * stay suppressed until the buffer is proven complete. There is NO legacy fallback: when this is ABSENT the
   * engine produces NO buffer candidate and blocks downstream (fail closed). The mounted rail always supplies it.
   */
  bufferOverride?: { candidate: EngineSuggestion | null; bufferSatisfied: boolean; blocksDownstream: boolean },
  /**
   * Step 21E — the canonical On Track inputs for Stage B. The engine derives ONE `OnTrackAssessment` (from the
   * shared SafetyBufferAssessment + RebalanceAssessment + completeness + the ACTUAL post-Stage-A candidate context)
   * and appends the scoped informational card only when eligible. There is NO legacy `deriveOnTrackSuggestion`
   * fallback: when this is ABSENT the engine emits NO On Track card (fail closed). The mounted rail always supplies it.
   */
  onTrackOverride?: {
    safetyBufferAssessment: SafetyBufferAssessment | null;
    rebalanceAssessment: RebalanceAssessment | null;
    portfolioCompleteness: PortfolioCompletenessResult | null;
    materialSignals?: OnTrackMaterialSignal[];
  },
  /**
   * `stableYieldReplacedByInAppDeposit` — the rail is showing the in-app Kamino deposit card for this wallet's
   * USDC, so the review-only "Put Stablecoins to Work" card (same money, no in-app step) is not shown beside it
   * (Ashot, 2026-12-01). It NARROWS only: the stable-yield candidate still counts as an open opportunity — so
   * "On Track" does not appear in its place — but it is left out of the list BEFORE the Top Pick is chosen, so
   * the badge goes to the best card the user will actually see. Absent or false ⇒ nothing changes.
   */
  options?: { stableYieldReplacedByInAppDeposit?: boolean },
): SuggestionEngineResult {
  const warnings: SuggestionReasonCode[] = [];
  if (inputs.value.anyUnpriced) warnings.push("partial_pricing");
  const allows = (d: CompletenessDecision) => completenessAllows(completenessGates, d);

  const suggestions: EngineSuggestion[] = [];
  // Step 21C — the plan-backed BUFFER candidate is no longer injected via `contributionSuggestion`; its source
  // plan is normalized into the canonical SafetyBufferAssessment upstream and rendered by the ONE buffer mapper.
  // Only the DCA/Stable-Yield plan candidates still merge here.
  const planDca = contributionSuggestion?.category === "dca" ? contributionSuggestion : null;
  const planStableYield = stableYieldPlanSuggestion?.category === "stable_yield" ? stableYieldPlanSuggestion : null;

  // 1) Safety Buffer — the ONE authoritative buffer card comes exclusively from the canonical SafetyBufferAssessment
  // via `bufferOverride` (built by `buildSafetyBufferCardFromAssessment` behind the `top_up_buffer` contract). There
  // is NO legacy `deriveBufferSuggestion` fallback and NO plan-backed replacement branch: honest complete / definite /
  // below-minimum / unresolved / target-or-coverage-unavailable states are all decided by the assessment. When the
  // override is ABSENT the engine emits no buffer card and blocks downstream (fail closed). Mounted rail always supplies it.
  const bufferCard = bufferOverride?.candidate ?? null;
  if (bufferCard) suggestions.push(bufferCard);

  // 2) Buffer Override: downstream deployment + On Track are evaluated ONLY when coverage is proven COMPLETE. Every
  // non-complete state (including the informational unresolved / unavailable cards) blocks downstream. Keyed on the
  // canonical `blocksDownstream`/`bufferSatisfied` signal — never on card presence, amount, or actionability.
  const bufferSatisfied = bufferOverride?.blocksDownstream === false && bufferOverride?.bufferSatisfied === true;
  if (bufferSatisfied) {
    // 3) Actionable candidates in engine (category-priority) order.
    const candidates: EngineSuggestion[] = [];
    // Step 18C/18G — the ONE authoritative Rebalance result comes exclusively from the canonical assessment
    // via `rebalanceOverride`; its OWN direction-specific gates already applied (the over-broad completeness
    // `allows` is NOT re-applied). There is NO legacy bucket fallback: when the override is absent (missing
    // canonical input), the engine produces NO Rebalance candidate (fail closed). The mounted rail always
    // passes the override, so production never depends on this default.
    const rebalance = rebalanceOverride?.card ?? null;
    const rebalanceApplies = rebalanceOverride?.material ?? false;
    if (rebalance) candidates.push(rebalance);
    // Step 24A — the generic "Review Idle Assets" Capital Efficiency candidate was RETIRED here. It
    // aggregated unrelated wallet tokens (BONK/WIF/JUP) into one actionless card with swap-route
    // guardrails, and is no longer approved. Meme/long-tail assets are owned by Trim; JUP by the new
    // dedicated JUP Staking branch (below, in the Staking category); yield-bearing assets are already
    // earning. No compatibility wrapper is left behind (productAssetOwnership.ts governs ownership).
    // Step 19C/19D — the ONE authoritative Trim result comes exclusively from the canonical TrimAssessment via
    // `trimOverride` (built by `buildTrimCardFromAssessment` behind the SAME `trim_long_tail_assets` contract).
    // Its OWN Trim-specific gates already applied; the obsolete Rebalance-copied Trim completeness gate was
    // removed in 19D. NO legacy fallback: when the override is absent, the engine produces NO Trim candidate
    // (fail closed). Trim coexists with Rebalance AND Capital Efficiency — neither suppresses it (both may fire).
    const trim = trimOverride?.candidate ?? null;
    if (trim) candidates.push(trim);
    // An exit card per held LST that did not pass our safety review (lstExitSuggestion, 2026-12-11): after Trim,
    // before Staking. Converting to SOL changes no allocation (an LST counts as SOL), so nothing above suppresses it.
    candidates.push(...deriveLstExitSuggestions(inputs, generatedAt));
    // An exit card per held Meteora position worth $50+ (meteoraExitSuggestion, 2026-12-12), beside the LST ones: withdrawing
    // returns the same two tokens to the wallet, which the cards below then see on the next read.
    candidates.push(...deriveMeteoraExitSuggestions(inputs, generatedAt));
    // An exit card per Hubble loan (hubbleExitSuggestion, hubbleDecision AMENDED 2026-12-15), beside them: close the loan
    // (repay all + withdraw all) or, with nothing owed, withdraw all. Nothing else suggests anything about a Hubble row.
    candidates.push(...deriveHubbleExitSuggestions(inputs, generatedAt));
    // An exit card per held Orca Whirlpool position worth $50+ that the app can withdraw (orcaExitSuggestion,
    // orcaExecutionDecision 2026-12-15), beside them: the Meteora card's twin. Smith AI never suggests adding to one.
    // AMENDED 2026-12-15: HIDDEN until Orca is switched on — the rule returns nothing unless the record's
    // `exitCard.enabled` is true or a review surface passes `inputs.orcaExitCardEnabled`.
    // AMENDED 2026-12-16: `exitCard.enabled` is now true (the owner's real test passed; shipped with the switch).
    candidates.push(...deriveOrcaExitSuggestions(inputs, generatedAt));
    // Step 18E — a PROVEN material crypto_to_stables need suppresses a new staking suggestion (staking
    // preserves crypto exposure and reduces liquid SOL; Rebalance outranks yield optimization). Narrows
    // only — never enables staking. Keyed on the material NEED, independent of Rebalance-card presence.
    const staking = deriveStakingSuggestion(inputs, generatedAt);
    if (staking && allows("staking") && rebalanceOverride?.materialCryptoToStables !== true) candidates.push(staking);
    // Step 24A — the dedicated JUP Staking card (Staking category, SEPARATE card from SOL — never
    // aggregated). One card per eligible asset; it may select a different protocol/product (Jupiter). It
    // shares the Staking category's global gates (completeness + crypto→stables suppression) but never
    // enters the SOL candidate selector; JUP and JupSOL stay distinct identities.
    const jupStaking = deriveJupStakingSuggestion(inputs, generatedAt);
    if (jupStaking && allows("staking") && rebalanceOverride?.materialCryptoToStables !== true) candidates.push(jupStaking);
    // Stable Yield and DCA only when Rebalance does not apply. 18C: keyed on MATERIAL Rebalance NEED
    // (rebalanceApplies), not card presence — so crypto_to_stables (or insufficient-USDC) material drift
    // still suppresses conflicting deployment even when no Rebalance card can safely be shown.
    if (!rebalanceApplies) {
      // Step 16H-A — prefer the plan-backed Stable Yield suggestion; it suppresses the legacy rule
      // (one stable-yield card per run). Production passes none (no approved product → no ready plan).
      // 17H.1 — the direct-USDC-lending completeness gate narrows this (never enables it).
      const stableYield = planStableYield ?? deriveStableYieldSuggestion(inputs, generatedAt);
      if (stableYield && allows("directLending")) candidates.push(stableYield);
      // Step 22F (slice 7D) — DCA has ONE source in EVERY mode: the canonical contribution plan (`planDca`). A null
      // `planDca` yields NO DCA (fail closed). The legacy transitional evaluator and its per-mode opt-in were DELETED
      // here — there is no risk-only target and no `??`/`||` fallback; DCA is never inferred from a null plan.
      const dca: EngineSuggestion | null = planDca;
      if (dca && allows("dca")) candidates.push(dca);
    }
    // Step 20C — the ONE authoritative Position Optimization result comes exclusively from the canonical
    // PositionOptimizationAssessment via `positionOptimizationOverride` (built by
    // `buildPositionOptimizationCardFromAssessment` behind the SAME `position_optimization_review` contract).
    // Its OWN trigger-specific gates already applied; the obsolete Rebalance-copied SOL-exposure gate is not
    // used. NO legacy fallback: when the override is absent, the engine produces NO card (fail closed). It is
    // the lowest-priority actionable candidate and coexists with every higher category (reviews deployed positions).
    const positionOpt = positionOptimizationOverride?.candidate ?? null;
    if (positionOpt) candidates.push(positionOpt);

    if (candidates.length > 0) {
      // Stage A produced a visible actionable candidate → On Track (the final informational fallback) never shows.
      // A stable-yield candidate the in-app deposit card replaces is an opportunity all the same (so no On Track),
      // but it is not listed — the deposit card the rail appends is the one card for that USDC.
      suggestions.push(...(options?.stableYieldReplacedByInAppDeposit === true ? candidates.filter((c) => c.category !== "stable_yield") : candidates));
    } else if (onTrackOverride) {
      // 4) Stage B — the canonical On Track fallback (Step 21E). Build the ACTUAL candidate context from Stage A
      // (empty here), derive ONE OnTrackAssessment, and append the SCOPED informational card only when eligible.
      // Candidate emptiness controls VISIBILITY only; the assessment (Safety Buffer verified complete + canonical
      // allocation inside the ±10pp review range + authoritative accounting + no proven material Rebalance need)
      // establishes the claim. `deriveOnTrackSuggestion`, `canShowOnTrack`, and the legacy bucket delta are gone.
      const onTrackAssessment = deriveOnTrackAssessment({
        safetyBufferAssessment: onTrackOverride.safetyBufferAssessment,
        rebalanceAssessment: onTrackOverride.rebalanceAssessment,
        portfolioCompleteness: onTrackOverride.portfolioCompleteness,
        candidateContext: {
          visibleCandidateCount: candidates.length,
          visibleActionableCandidateCount: candidates.length,
          visibleInformationalCandidateCount: 0,
          hasHigherPriorityVisibleCandidate: candidates.length > 0,
          materialSignals: onTrackOverride.materialSignals ?? [],
          suppressedMaterialSignals: [],
          filteredMaterialSignals: [],
          unresolvedPotentialSignals: [],
          candidateSetState: "empty",
        },
        generatedAt,
      });
      const onTrackCards = buildOnTrackCardsFromAssessment(
        onTrackAssessment,
        { financialGoal: inputs.goal.financialGoal, timeline: inputs.goal.timeline, monthlyExpensesUsd: inputs.goal.monthlyExpenses },
        generatedAt,
      );
      suggestions.push(...onTrackCards);
    }
  }

  // Honest unavailability: required inputs missing (no wallet data, no
  // pricing, or no derived Safety Buffer) → "missing_data". A fully funded,
  // in-target portfolio with complete inputs is NOT unavailable — it produces
  // the On Track state above.
  const missingRequired =
    !inputs.dataQuality.hasWalletData ||
    !inputs.dataQuality.hasPricing ||
    inputs.safetyBuffer == null;

  // Deterministic Top Pick: mark at most one eligible actionable suggestion.
  const ranked = selectTopPick(suggestions);

  // Guarantee every suggestion carries the market-execution guardrails
  // (cost/liquidity/slippage) — appended as not_evaluated if a rule omitted
  // them — and a `protocol_selection` guardrail whose status mirrors the
  // suggestion's protocolSelection model (absent → not_applicable). Honest
  // coverage; never upgrades a status to passed.
  const withGuardrails = ranked.map((s) => ({
    ...s,
    guardrails: reconcileProtocolGuardrail(
      ensureExecutionGuardrails(s.guardrails),
      s.protocolSelection
    ),
  }));

  return {
    engine_version: SUGGESTION_ENGINE_VERSION,
    generated_at: generatedAt,
    suggestions: withGuardrails,
    warnings,
    unavailable_reason:
      ranked.length === 0 && missingRequired ? "missing_data" : undefined,
  };
}
