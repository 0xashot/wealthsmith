/**
 * rebalanceSuggestion — the canonical production Rebalance card mapper (Steps 18C/18D/18F).
 *
 * `buildRebalanceCardFromAssessment` is the ONE authoritative card builder. It renders BOTH supported
 * directions behind the same `rebalance_to_plan` contract, from the canonical `RebalanceAssessment` plus the
 * direction-specific verified source (direct-wallet USDC for stables→crypto; direct-wallet native SOL for
 * crypto→stables). Amounts are capped by both the required correction and the verified source; review-only;
 * no route/quote/transaction/signature/execution behavior.
 *
 * The pre-canonical bucket calculation was relocated to `rebalanceSuggestionLegacy.ts` (Step 18G) and is no
 * longer reachable from any mounted/Demo/testing-production path — the engine no longer falls back to it.
 */
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import {
  SUGGESTION_ENGINE_VERSION,
  MIN_SUGGESTION_AMOUNT_USD,
  GUARDRAIL_STATUS_NOT_EVALUATED,
} from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails, pctMetric, metric } from "./suggestionReviewDetails";
import type { RebalanceAssessment, RebalanceUsdcSource, NativeSolRebalanceSourceAssessment } from "./rebalanceAssessment";
import { cryptoToStablesSourceGate } from "./rebalanceAssessment";
import { GOLD_SALE_IMPACT_TEXT_NO_AMOUNT, REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION, REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT, REBALANCE_UNPRICED_REASON, rebalanceUnpricedNamedReason, REBALANCE_UNPRICED_RWA_DESCRIPTION, REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION, REVIEW_LABEL_CURRENT_RWA_ALLOCATION } from "../state/approvedCopy";
import { rwaShareShownPct } from "./rwaTargetSharePolicy";
import type { WalletPosition } from "../wallet/walletPosition";
import { unpricedAssetsNamed } from "../wallet/verifiedTokenIdentity";

const LAMPORTS_PER_SOL = 1_000_000_000;

/** Percent display: 1-decimal, trailing .0 dropped (e.g. 10 → "10", 70.5 → "70.5"). Matches the allocation cards. */
const pctText = (n: number): string => (Math.round(n * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 });

/**
 * Market-data disclosures were removed from the Rebalance review body per product copy (Step 24J dropped the
 * market-INCLUDED paragraph; the DEGRADED-exclusion note was dropped later). The market factor still drives the
 * target calculation — the degraded state shows up in the target numbers themselves, never as body text, and
 * never as timing/score/band language.
 */
/** Stable suggestion ID (IDs must not change across runs/copy updates). */
export const REBALANCE_SUGGESTION_ID = "rebalance_to_plan";

/**
 * Step 18C/18F — the PHASE-ONE production Rebalance card, built from the canonical RebalanceAssessment behind
 * the SAME `rebalance_to_plan` contract (id/category/title/review-only unchanged). Emits a card for the two
 * fully-verifiable directions:
 *   • stables_to_crypto — selected direct-wallet USDC source above the Safety Buffer → native SOL (18C/18D);
 *   • crypto_to_stables — available direct-wallet native SOL (minus the approved 0.1 SOL operating reserve)
 *     → canonical wallet USDC (18F).
 * Both are capped by BOTH the required correction and verified source availability, ≥ $50, read-only. Never
 * falls back to the legacy uncapped bucket amount; never emits for `within_threshold` / `unresolved`. No
 * route, quote, swap venue, slippage, execution fee, or received-amount is ever computed.
 */
export function buildRebalanceCardFromAssessment(
  assessment: RebalanceAssessment,
  usdcSource: RebalanceUsdcSource,
  nativeSolSource: NativeSolRebalanceSourceAssessment,
  solPriceUsd: number | null,
  solPriceFresh: boolean,
  generatedAt: number
): EngineSuggestion | null {
  if (assessment.calculationGate.status !== "allowed") return null;
  if (assessment.destinationEligibilityGate.status !== "allowed") return null;
  if (assessment.direction === "stables_to_crypto") return buildStablesToCryptoCard(assessment, usdcSource, solPriceUsd, solPriceFresh, generatedAt);
  if (assessment.direction === "crypto_to_stables") return buildCryptoToStablesCard(assessment, nativeSolSource, solPriceUsd, solPriceFresh, generatedAt);
  return null;
}

/**
 * AMENDED 2026-12-28 (GOLD_THREE_PART_RECORD): the row shows for EVERY user with an RWA target who holds priced PAXG, under
 * the target too — the crypto and stablecoin rows are shares of the whole for all of them now. The text below is as written.
 * RWA TARGET, STAGE 4 (2026-12-23). For a user WITH an RWA target whose RWA share has REACHED its target, the review
 * also shows his RWA share of the whole portfolio, beside the crypto and stablecoin rows (all three on the same base —
 * owner, decision 5: "A"). The row's label is owner-approved (2026-12-23: "wording looks good"). A figure only: a
 * crypto / stablecoin swap does not change it, and it names no gold sale (no sale is built). Nobody else gets the row:
 * the assessment carries `rwa` only for a user with an RWA target; PAXG with no price shows no RWA percentage
 * (decision 7); and while RWA is UNDER its target the review is the one from before gold was switched on (his "Ok" of
 * 2026-12-23 — the crypto and stablecoin rows are then shares of the part not held as RWA, so an RWA row would not add up).
 */
function rwaAllocationMetric(assessment: RebalanceAssessment) {
  const rwa = assessment.rwa;
  if (!rwa || rwa.base !== "whole_portfolio" || rwa.rawRwaDeltaPct === null || rwa.goldValueUsd <= 0) return [];
  // The share AS SHOWN (his "Agree" of 2026-12-23): one decimal, and a share under the 10% sale line never reads "10"
  // (9.99% → 9.9). Worked out from the exact share, not from the measurement's own 2-decimal rounding.
  return [pctMetric(REVIEW_LABEL_CURRENT_RWA_ALLOCATION, rwaShareShownPct(rwa.rawRwaDeltaPct + rwa.targetRwaPct))];
}

/** 18C/18D — verified excess direct-wallet USDC → native SOL (unchanged output). */
function buildStablesToCryptoCard(
  assessment: RebalanceAssessment,
  source: RebalanceUsdcSource,
  solPriceUsd: number | null,
  solPriceFresh: boolean,
  generatedAt: number
): EngineSuggestion | null {
  if (source.selectionState !== "selected") return null;
  const requiredCorrectionUsd = assessment.requiredCorrectionUsd;
  // Cap by BOTH required correction and verified USDC excess (never the Safety Buffer, never negative).
  const suggestedAmountUsd = Math.min(requiredCorrectionUsd, source.verifiedExcessValueUsd);
  if (suggestedAmountUsd < MIN_SUGGESTION_AMOUNT_USD) return null;
  const partial = suggestedAmountUsd < requiredCorrectionUsd;
  const solOk = solPriceFresh && typeof solPriceUsd === "number" && solPriceUsd > 0;
  const estimatedDestinationSol = solOk ? suggestedAmountUsd / (solPriceUsd as number) : null;
  const delta = assessment.rawCryptoDeltaPct ?? 0; // Slice 3.1 — raw magnitude drives scoring; display rounding never scores.
  const ratio = Math.min(Math.abs(delta) / 100, 1);

  // 24J — plain-language card/modal copy + a focused before/after-swap card set. The "after swap" allocation is
  // derived deterministically from how much of the required correction the suggested amount covers (a full swap
  // reaches the target; a partial swap moves proportionally toward it). Stable falls by exactly what crypto rises.
  const curCrypto = assessment.currentCryptoPct ?? 0;
  const tgtCrypto = assessment.targetCryptoPct ?? 0;
  const curStable = assessment.currentStablePct ?? 0;
  const swapFraction = requiredCorrectionUsd > 0 ? Math.min(suggestedAmountUsd / requiredCorrectionUsd, 1) : 0;
  const swapUsdText = `$${Math.round(suggestedAmountUsd).toLocaleString("en-US")}`;
  const afterCrypto = curCrypto + swapFraction * (tgtCrypto - curCrypto);
  const afterStable = curStable - (afterCrypto - curCrypto);
  const goalClause = partial ? "to move closer to your target" : "to reach your target";
  // "USDC above your Safety Buffer" states the source AND the protection in one
  // phrase — the old copy said "excess USDC … while keeping your Safety Buffer
  // fully funded", which spent a clause restating what "above your buffer"
  // already means. The buffer guarantee is unchanged: the source is still only
  // ever the excess above it (see the buffer_protection guardrail below).
  //
  // Kamino-sourced variant (product decision): when the USDC sits in the vetted
  // Kamino lending position, the card states BOTH steps — withdraw, then swap —
  // and never pretends the funds are already in the wallet.
  const fromKamino = source.requiresPriorWithdrawal === true;
  const cardBody = fromKamino
    ? `Crypto is ${pctText(curCrypto)}% of your portfolio, compared with your ${pctText(tgtCrypto)}% target. ` +
      `You have ${swapUsdText} of USDC in Kamino above your required Safety Buffer. ` +
      `Moving this amount into SOL would bring your portfolio closer to its target while keeping your Safety Buffer intact.`
    : `Crypto makes up ${pctText(curCrypto)}% of your portfolio, below your ${pctText(tgtCrypto)}% target. ` +
      `Swap ${swapUsdText} of USDC above your Safety Buffer into SOL ${goalClause}.`;

  const guardrails: SuggestionGuardrail[] = [
    { code: "pricing_available", status: "passed" },
    { code: "buffer_protection", status: "passed" }, // source is excess ABOVE the buffer; buffer untouched
    { code: "allocation_delta", status: "passed" },
    { code: "min_trade_size", status: "passed" },
    { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
  ];
  const protocolSelection = notApplicableProtocolSelection("selection_not_required");
  const reviewDetails = buildReviewDetails({
    category: "rebalance",
    actionKind: "review_only",
    guardrails,
    protocolSelection,
    // Modal reason is exactly the plain-language card body.
    reason: cardBody,
    // Kamino-sourced: the primary handoff is STEP ONE (withdraw on Kamino's own
    // page). The swap-route section is gated not-ready for this source, so the
    // modal never shows a "Swap on <provider>" footer that skips the withdrawal.
    // Kamino-sourced: the primary handoff is STEP ONE (withdraw on Kamino's own page). The swap-route
    // section is gated not-ready for this source, so the modal never shows a "Swap on <provider>"
    // footer that skips the withdrawal.
    // Wallet-sourced: NO link out. The swap is approved in the review itself (Swap → terms →
    // the user's wallet); when no swap can be offered the review says so and offers Close. There
    // used to be a static "Swap on Jupiter" link here as a fallback, which is exactly the control
    // the review no longer shows anywhere. See fixture RC-32.
    ...(fromKamino
      ? {
          externalLink: { label: "Kamino", ctaLabel: "Withdraw on Kamino", url: "https://app.kamino.finance", opensInNewTab: true, secondaryLabel: "Cancel" },
          // No swap-route section at all on this review. It used to show "Route comparison not available
          // yet — withdraw the USDC from Kamino first": true, and beside a Withdraw button, noise. The
          // route is compared on the NEXT review, once the USDC is in the wallet and can be quoted.
          hideSwapRoute: true,
        }
      : {}),
    hideMetricsHeading: true,
    hideGuardrails: true,
    metrics: [
      { ...metric("Send", `${Math.round(suggestedAmountUsd).toLocaleString("en-US")} USDC`, "count"), subValue: swapUsdText },
      ...(estimatedDestinationSol !== null ? [{ ...metric("Receive", `~${pctText(estimatedDestinationSol)} SOL`, "count"), subValue: swapUsdText }] : []),
      pctMetric("Current crypto allocation", curCrypto),
      pctMetric("Crypto allocation after swap", afterCrypto),
      pctMetric("Current stablecoin allocation", curStable),
      pctMetric("Stablecoin allocation after swap", afterStable),
      ...rwaAllocationMetric(assessment),
    ],
    // No "How this was calculated" section for Rebalance — the before/after cards carry the source→target context;
    // the read-only "Swap Route" section carries the execution figures.
  });

  return {
    id: REBALANCE_SUGGESTION_ID,
    category: "rebalance",
    reason_codes: ["crypto_underweight"], // full/partial is conveyed via review details, not a new code
    title_key: "suggestion.rebalance.title",
    // 18D — source/destination/buffer + full-vs-partial are communicated in the PRIMARY card copy.
    description_key: partial
      ? "suggestion.rebalance.stables_to_crypto.partial.description"
      : "suggestion.rebalance.stables_to_crypto.full.description",
    descriptionOverride: cardBody,
    action_kind: "review_only",
    is_actionable: true,
    is_top_pick: false,
    amount: { valueUsd: suggestedAmountUsd, label: partial ? "Suggested partial rebalance" : "Suggested rebalance" },
    // 23C.1 — direct, direction-aware card line (source → destination). Read-only: the CTA stays "Review".
    impactTextOverride: fromKamino
      ? `Withdraw ${swapUsdText} from Kamino and swap it to SOL`
      : `Swap $${Math.round(suggestedAmountUsd).toLocaleString("en-US")} of USDC to SOL`,
    from: { bucket: "stables" },
    to: { bucket: "crypto" },
    delta_percent: delta,
    protocolSelection,
    reviewDetails,
    scores: { impact: ratio * 0.9, urgency: ratio, efficiency: null },
    guardrails,
    engine_version: SUGGESTION_ENGINE_VERSION,
    timestamp: generatedAt,
  };
}

/**
 * Step 18F — available direct-wallet native SOL (minus the approved fixed 0.1 SOL operating reserve) →
 * canonical wallet USDC. A card requires: crypto_to_stables direction, calc gate allowed, canonical USDC
 * destination allowed, native-SOL source gate allowed, a fresh authoritative SOL price, technically-available
 * source value ≥ $50, and a suggested amount ≥ $50. The suggested amount is capped by BOTH the required
 * correction and the verified source value; the approximate source SOL is additionally capped in EXACT
 * lamports so it can never exceed the available (post-reserve) balance. The 0.1 SOL reserve is never part of
 * the source. NO route/quote/swap-venue/slippage/execution-fee/received-USDC amount is computed — review-only.
 */
function buildCryptoToStablesCard(
  assessment: RebalanceAssessment,
  nativeSol: NativeSolRebalanceSourceAssessment,
  solPriceUsd: number | null,
  solPriceFresh: boolean,
  generatedAt: number
): EngineSuggestion | null {
  // Source gate: reserve approved + wallet fresh + price fresh + ≥ $50 available (fail-closed otherwise).
  if (cryptoToStablesSourceGate(nativeSol).status !== "allowed") return null;
  const solOk = solPriceFresh && typeof solPriceUsd === "number" && solPriceUsd > 0;
  if (!solOk) return null; // a fresh authoritative SOL price is REQUIRED for a crypto→stables card
  const availableValueUsd = nativeSol.technicallyAvailableValueUsd ?? 0;
  if (availableValueUsd < MIN_SUGGESTION_AMOUNT_USD) return null;

  const requiredCorrectionUsd = assessment.requiredCorrectionUsd;
  // Cap by BOTH required correction and verified available native-SOL value (never negative, never the reserve).
  const suggestedAmountUsd = Math.min(requiredCorrectionUsd, availableValueUsd);
  if (suggestedAmountUsd < MIN_SUGGESTION_AMOUNT_USD) return null;
  const partial = availableValueUsd < requiredCorrectionUsd; // available cannot cover the whole correction

  // Approximate source SOL for the informational metric — capped in EXACT lamports so it never exceeds the
  // available (post-reserve) balance. Deterministic floor when converting USD→SOL→lamports.
  const availableLamports = nativeSol.technicallyAvailableLamports ?? 0;
  const rawApproxLamports = BigInt(Math.floor((suggestedAmountUsd / (solPriceUsd as number)) * LAMPORTS_PER_SOL));
  const cappedApproxLamports = rawApproxLamports < BigInt(availableLamports) ? rawApproxLamports : BigInt(availableLamports);
  const approximateSourceSol = Number(cappedApproxLamports) / LAMPORTS_PER_SOL;

  const delta = assessment.rawCryptoDeltaPct ?? 0; // Slice 3.1 — raw magnitude drives scoring; display rounding never scores.
  const ratio = Math.min(Math.abs(delta) / 100, 1);

  // 24J — mirror of the USDC→SOL card: plain-language copy + a focused before/after-swap card set. Crypto falls by
  // how much of the required correction the suggested amount covers (full → target); stable rises by the same amount.
  const curCrypto = assessment.currentCryptoPct ?? 0;
  const tgtCrypto = assessment.targetCryptoPct ?? 0;
  const curStable = assessment.currentStablePct ?? 0;
  const swapFraction = requiredCorrectionUsd > 0 ? Math.min(suggestedAmountUsd / requiredCorrectionUsd, 1) : 0;
  const swapUsdText = `$${Math.round(suggestedAmountUsd).toLocaleString("en-US")}`;
  // RWA on and under its target: the amount is the one from before RWA was switched on, smaller than the gap to the
  // three-way target, so "after swap" is worked out from the dollars, not from the target (GOLD_THREE_PART_RECORD).
  const ownAmount = assessment.rwa && assessment.rwa.base === "whole_portfolio" && !assessment.rwa.reached && assessment.rwa.basePortfolioValueUsd > 0;
  const afterCrypto = ownAmount ? curCrypto - (suggestedAmountUsd / (assessment.rwa as NonNullable<typeof assessment.rwa>).basePortfolioValueUsd) * 100 : curCrypto - swapFraction * (curCrypto - tgtCrypto);
  const afterStable = curStable + (curCrypto - afterCrypto);
  const cardBody =
    `Your crypto allocation is above target. ` +
    // "To reach your target" when the swap lands on it (owner, 2026-12-28: "yes, change the SOL to USDC wording."); otherwise, and
    // under the RWA target where less SOL is sold on purpose, "to move closer" as before.
    `Swap $${Math.round(suggestedAmountUsd).toLocaleString("en-US")} of excess SOL to USDC ${!partial && !ownAmount ? "to reach your target" : "to move closer to your target"} ` +
    `while keeping 0.1 SOL available for fees and wallet activity.`;

  const guardrails: SuggestionGuardrail[] = [
    { code: "pricing_available", status: "passed" },
    { code: "buffer_protection", status: "passed" }, // Safety Buffer governed separately; still gated by calc
    { code: "allocation_delta", status: "passed" },
    { code: "min_trade_size", status: "passed" },
    // No route/quote/slippage infrastructure is used — honestly not_evaluated (never invented).
    { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
  ];
  const protocolSelection = notApplicableProtocolSelection("selection_not_required");
  const reviewDetails = buildReviewDetails({
    category: "rebalance",
    actionKind: "review_only",
    guardrails,
    protocolSelection,
    // Modal reason is exactly the plain-language card body.
    reason: cardBody,
    // No link out — the swap is approved in the review itself. See the USDC→SOL card above.
    hideMetricsHeading: true,
    hideGuardrails: true,
    metrics: [
      { ...metric("Send", `~${pctText(approximateSourceSol)} SOL`, "count"), subValue: swapUsdText },
      { ...metric("Receive", `~${Math.round(suggestedAmountUsd).toLocaleString("en-US")} USDC`, "count"), subValue: swapUsdText },
      pctMetric("Current crypto allocation", curCrypto),
      pctMetric("Crypto allocation after swap", afterCrypto),
      pctMetric("Current stablecoin allocation", curStable),
      pctMetric("Stablecoin allocation after swap", afterStable),
      ...rwaAllocationMetric(assessment),
    ],
    // No "How this was calculated" section — the before/after cards carry the source→target context; the read-only
    // "Swap Route" section carries the execution figures.
  });

  return {
    id: REBALANCE_SUGGESTION_ID,
    category: "rebalance",
    reason_codes: ["crypto_overweight"], // full/partial is conveyed via review details, not a new code
    title_key: "suggestion.rebalance.title",
    description_key: partial
      ? "suggestion.rebalance.crypto_to_stables.partial.description"
      : "suggestion.rebalance.crypto_to_stables.full.description",
    descriptionOverride: cardBody,
    action_kind: "review_only",
    is_actionable: true,
    is_top_pick: false,
    amount: { valueUsd: suggestedAmountUsd, label: partial ? "Suggested partial rebalance" : "Suggested rebalance" },
    // 23C.1 — direct, direction-aware card line (source → destination). Read-only: the CTA stays "Review".
    impactTextOverride: `Swap $${Math.round(suggestedAmountUsd).toLocaleString("en-US")} of SOL to USDC`,
    from: { bucket: "crypto" },
    to: { bucket: "stables" },
    delta_percent: delta,
    protocolSelection,
    reviewDetails,
    scores: { impact: ratio * 0.9, urgency: ratio, efficiency: null },
    guardrails,
    engine_version: SUGGESTION_ENGINE_VERSION,
    timestamp: generatedAt,
  };
}

/**
 * The same assessment with the unknown value (an asset with no price) taken out of what holds it back; null when no value is
 * unknown. ONLY to ask which Rebalance would be there otherwise (buildRebalanceUnpricedCard): never to size or offer one.
 */
export function rebalanceIfPricesWereKnown(assessment: RebalanceAssessment): RebalanceAssessment | null {
  const gate = assessment.calculationGate, reasons = gate.reasons.filter((r) => r !== "unknown_asset_value");
  if (reasons.length === gate.reasons.length) return null;
  return { ...assessment, calculationGate: { status: reasons.length === 0 ? "allowed" : gate.status, reasons } };
}

/**
 * AN ASSET HAS NO PRICE (owner, 2026-12-29): the Rebalance that would be there otherwise shows GREYED, its reason the Review
 * button's tooltip, with no amount, no percentage and no review — nothing can be sized from a portfolio that is not all there.
 * `sale`: the PAXG sale (RWA over its line, or RWA switched off) — it stands in that card's place; `allocation`: the crypto /
 * stablecoin one. The caller asks the real cards' own rules first (rebalanceIfPricesWereKnown), so none shows that never would.
 */
/**
 * WHICH ASSET HAS NO PRICE (owner, 2026-12-30: "As you recommend" — wallet/verifiedTokenIdentity.ts, UNPRICED_ASSET_RECORD):
 * the greyed button's words, naming it. `positions`: the ones the Rebalance was measured from.
 *   one asset → "{SYMBOL} has no price right now, …";  several → "{SYMBOL} and {n} more have no price right now, …".
 * Which one is named, and how the others are counted: wallet/verifiedTokenIdentity.ts, unpricedAssetsNamed. Nothing to
 * name → the sentence of 2026-12-29.
 */
export function rebalanceUnpricedReason(positions: readonly WalletPosition[]): string {
  const { named, others } = unpricedAssetsNamed(positions);
  return named == null ? REBALANCE_UNPRICED_REASON : rebalanceUnpricedNamedReason(named, others);
}

export function buildRebalanceUnpricedCard(of: { kind: "sale"; saleCardId: string; rwaOff: boolean; deltaPct: number } | { kind: "allocation"; deltaPct: number; /** The prices may bring a PAXG sale in this card's place: no action line. */ paxgSaleMayFollow?: boolean }, generatedAt: number, /** rebalanceUnpricedReason: the asset, named. */ reason: string = REBALANCE_UNPRICED_REASON): EngineSuggestion {
  const ratio = Math.min(Math.abs(of.deltaPct) / 100, 1);
  return {
    ...(of.kind === "sale" ? { id: of.saleCardId, cardTypeOverride: of.saleCardId } : { id: REBALANCE_SUGGESTION_ID }), category: "rebalance",
    reason_codes: [of.kind === "sale" ? "rwa_above_target" : of.deltaPct > 0 ? "crypto_overweight" : "crypto_underweight"],
    title_key: "suggestion.rebalance.title", description_key: "suggestion.rebalance.unpriced.description",
    descriptionOverride: of.kind === "allocation" ? REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION : of.rwaOff ? REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION : REBALANCE_UNPRICED_RWA_DESCRIPTION,
    // The PAXG sale keeps its action line, without the amount (owner, 2026-12-31: "similar to other rebalance cards, including the
    // description + actionable text"). The crypto / stablecoin one had none until later that day (owner: "3. Agree"): its line
    // names no direction, as its description names none. No line while the card that follows may be a PAXG sale (`paxgSaleMayFollow`,
    // 2026-12-31, after review): "crypto and stablecoins" would then be untrue.
    impactTextOverride: of.kind === "sale" ? GOLD_SALE_IMPACT_TEXT_NO_AMOUNT : of.paxgSaleMayFollow === true ? "" : REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT,
    action_kind: "disabled", is_actionable: false, is_top_pick: false,
    disabledReasonOverride: reason, disabledReasonOnHover: true,
    delta_percent: of.deltaPct, protocolSelection: notApplicableProtocolSelection("selection_not_required"),
    guardrails: [{ code: "pricing_available", status: "failed" }],
    scores: { impact: ratio * 0.9, urgency: ratio, efficiency: null }, engine_version: SUGGESTION_ENGINE_VERSION, timestamp: generatedAt,
  };
}
