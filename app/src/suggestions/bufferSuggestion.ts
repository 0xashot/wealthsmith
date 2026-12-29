/**
 * bufferSuggestion — the canonical production Safety Buffer card mapper (Step 21C).
 *
 * `buildSafetyBufferCardFromAssessment` is the ONE authoritative buffer-card builder. It renders the existing
 * `top_up_buffer` contract from the canonical `SafetyBufferAssessment` (safetyBufferAssessment.ts), which projects
 * the canonical `computeSafetyBufferCoverage` result WITHOUT re-running stable identity, verified-liquidity, or
 * interval reasoning. It is honest by construction:
 *   - a DEFINITE shortfall amount is the CONFIRMED minimum (never the verified-only worst case, never a plan amount);
 *   - an UNRESOLVED coverage state shows NO definite amount (recognized-but-unresolved value might close the gap);
 *   - a below-$50 confirmed gap is an INFORMATIONAL "nearly funded" state (no disabled action button);
 *   - target/coverage-unavailable are informational states, never a false "below target" claim.
 *
 * The pre-canonical direct rule was relocated in Step 21C and DELETED in Step 21F, and is no longer reachable
 * from any mounted/Demo/testing-production path — the engine consumes only the fail-closed `bufferOverride`.
 */
import type { EngineSuggestion, SuggestionGuardrail, SuggestionReasonCode, ReviewMetric } from "./engineTypes";
import { SUGGESTION_ENGINE_VERSION, GUARDRAIL_STATUS_NOT_EVALUATED } from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails, usdMetric, metric } from "./suggestionReviewDetails";
import type { SafetyBufferAssessment } from "./safetyBufferAssessment";
import { SUGGESTION_BUFFER_SHORTFALL_DETAIL, SUGGESTION_BUFFER_RANGE_DETAIL, SUGGESTION_BUFFER_NEARTARGET_DETAIL, SUGGESTION_BUFFER_NEARLY_FUNDED_DETAIL, SUGGESTION_BUFFER_PLAN_DETAIL, SUGGESTION_BUFFER_PLAN_PARTIAL_DETAIL, SUGGESTION_BUFFER_FROZEN_DETAIL, SUGGESTION_BUFFER_FROZEN_ONE, SUGGESTION_BUFFER_FROZEN_MANY } from "../state/approvedCopy";
import type { ReviewExcludedAsset } from "./engineTypes";
import { KAMINO_APP_URL } from "./lendExecution/lendReviewModels";
import { bufferCoverageText } from "./lendExecution/bufferMove";
import {
  BUFFER_MOVE_CARD_CTA, BUFFER_MOVE_CARD_TITLE, BUFFER_ADD_AMOUNT_LABEL, BUFFER_AFTER_ADDING_LABEL, BUFFER_MOONPAY_VALUE,
  BUFFER_ADD_PLAN_INTRO, bufferAddPlanPartialIntro, bufferAddFrozenIntro, bufferBeingVerifiedNote, bufferAddIntro, bufferAddRangeIntro, bufferAddTitle,
  bufferMoveTitle, BUFFER_DEPOSIT_AMOUNT_LABEL, BUFFER_INTO_LABEL, BUFFER_KAMINO_SOL_BTC_VALUE, BUFFER_AFTER_MOVE_LABEL,
  BUFFER_WITHDRAW_AFTER_LABEL, BUFFER_WITHDRAW_AMOUNT_LABEL, BUFFER_WITHDRAW_CARD_CTA, BUFFER_WITHDRAW_CURRENT_LABEL, BUFFER_WITHDRAW_FROM_LABEL, kaminoVaultVenueValue, bufferWithdrawModalIntro, bufferWithdrawModalTitle, bufferWithdrawOpenLabel,
  bufferWithdrawUnreadIntro,
  bufferMoveCardDescription, bufferMoveModalIntro,
} from "../state/approvedCopy";

/** Approved token icon for a known stablecoin symbol (excluded-holding table); undefined → neutral fallback. */
const STABLE_ICON: Record<string, string> = { USDC: "assets/icons/token/usdc.svg", USDT: "assets/icons/token/usdt.svg" };

/** Stable suggestion ID (IDs must not change across runs/copy/state updates). */
export const BUFFER_SUGGESTION_ID = "top_up_buffer";

const round1 = (n: number): number => Math.round(n * 10) / 10;
/** Whole-dollar display, matching the card mapper's `usd0` so the card-face sentence reads identically. */
const usd0 = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;
/** USD keeping cents only when present (e.g. 49.99 → "$49.99", 50 → "$50") — for the exact below-minimum gap. */
const usd2 = (n: number): string => Number.isInteger(n) ? usd0(n) : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "{n} month" / "{n} months" (n rounded to 1dp; e.g. 4 → "4 months", 1 → "1 month"). */
const monthsPhrase = (n: number): string => { const v = round1(n); return `${v} month${v === 1 ? "" : "s"}`; };
/** Precise months for the "Current coverage" card (up to 2dp, trailing zeros dropped; e.g. 2.95 → "2.95", 4 → "4"). */
const months2 = (n: number): string => String(Number(n.toFixed(2)));
/** Whole dollars, rounded up (a cent's float noise is not a dollar): 99.75 → 100, 1,000.40 → 1,001, 1,000 → 1,000. */
const wholeUp = (n: number): number => Math.ceil(Math.round(n * 100) / 100 - 1e-9);
/** "1,000 USDC", "99.75 USDC" — the amount a review's heading and first card name. */
const usdcAmount = (n: number): string => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`;
/**
 * READ-ONLY external handoff for topping up the Safety Buffer: a fiat on-ramp to buy USDC. Rendered as the modal's
 * sticky-footer primary button (opens MoonPay's own page in a new tab). WealthSmith never auto-opens it, buys, moves
 * funds, or requests a signature — the user chooses to continue on MoonPay.
 */
const BUFFER_MOONPAY_LINK = { label: "Buy USDC on Moonpay", ctaLabel: "Buy USDC on Moonpay", url: "https://www.moonpay.com/buy/usdc", opensInNewTab: true } as const;

/**
 * Build the canonical `top_up_buffer` card from a SafetyBufferAssessment, or `null` when coverage is COMPLETE
 * (no card; downstream may be evaluated). Every other state produces exactly one buffer-category card. NEVER
 * falls back to the legacy direct rule.
 */
/**
 * THE IN-APP MOVE (product decision 2026-12-16, directUsdcLendingBufferFullAmendment), when the rail found one it can run
 * (bufferMove.deriveBufferMoveAction): the vault position's value, what step 2 will deposit (the buffer gap, capped at the
 * vault), and what stays in the wallet — USD, display only. Absent → the review-only card, exactly as before.
 */
export interface BufferMoveCardFigures { vaultUsd: number; depositUsd: number; staysUsd: number }

/**
 * WITHDRAW ONLY (owner decision 2026-12-17): the profile may not lend, so the card never points to Kamino SOL/BTC. It
 * withdraws to the wallet. `inApp`: the review's footer runs it (bufferMove.deriveBufferWithdrawAction). Otherwise the
 * review opens the protocol's own app. `nowUsd`: the buffer's verified value from the coverage read — the assessment has
 * none when there is no target (no risk profile, no expenses), and the two buffer cards still have its dollars to show.
 */
export interface BufferWithdrawOnly { inApp: boolean; nowUsd?: number }

export function buildSafetyBufferCardFromAssessment(a: SafetyBufferAssessment, generatedAt: number, opts?: { move?: BufferMoveCardFigures | null; withdrawOnly?: BufferWithdrawOnly | null }): EngineSuggestion | null {
  if (a.presentationState === "complete") return null;

  const base = {
    id: BUFFER_SUGGESTION_ID,
    category: "buffer" as const,
    protocolSelection: notApplicableProtocolSelection("selection_not_required"),
    is_top_pick: false, // set only by selectTopPick
    engine_version: SUGGESTION_ENGINE_VERSION,
    timestamp: generatedAt,
  };

  const target = a.targetUsd;
  const verified = a.verifiedLiquidStableValueUsd;
  const proven = a.provenMinimumShortfallUsd ?? 0;
  const worst = a.verifiedOnlyShortfallUsd ?? proven;
  const isRange = worst > proven; // some unresolved value exists but is insufficient to prove full funding
  /** A buffer card: its dollars, and under them its coverage of the target ("0.4/6 months") when there is one. */
  const bufferCard = (label: string, bufferUsd: number): ReviewMetric => {
    const coverage = bufferCoverageText(bufferUsd, target, a.targetMonths);
    return { ...usdMetric(label, bufferUsd), ...(coverage ? { subValue: coverage } : {}) };
  };

  // ---- Detected unvetted USDC lending position → the SPECIFIC "Review Your Safety Buffer USDC" card + move modal. ----
  // Present ONLY when the engine confidently identified the position + an approved destination (else null → the generic
  // states below). The USDC is already EXCLUDED from coverage upstream; this card never counts, moves, or signs, and it
  // never calls the position unsafe — it states only that the position has not yet passed WealthSmith's vetting.
  if (a.bufferPositionReview) {
    const r = a.bufferPositionReview;
    const detected = r.amountDisplay != null ? r.amountDisplay : r.token; // "2,000 USDC" or "USDC"
    const cardDescription =
      `We found ${detected} in ${r.product} on ${r.protocol}. This lending position has not yet passed ` +
      `WealthSmith's vetting for Safety Buffer use, so we do not currently count it toward your buffer.`;
    // AMENDED 2026-12-17: the last sentence was "Move the funds to {token} lending in {destination}, which is currently
    // approved for your Safety Buffer." — owner decision 2026-12-16 (Kamino SOL/BTC is for Medium and High, and Very High since 2026-12-25).
    const move = opts?.move ?? null;
    // ANY REVIEW THAT CANNOT MOVE IS A WITHDRAWAL (2026-12-17): the USDC counts once it is in the wallet. The older
    // "Move to SOL/BTC Market" link is gone — a profile that may lend puts it into Kamino SOL/BTC from Earn Yield later.
    const withdrawOnly = move ? null : opts?.withdrawOnly ?? { inApp: false };
    const moveCopy = move ? { detected, product: r.product, protocol: r.protocol, deposit: usd2(Math.floor(move.depositUsd * 100) / 100), stays: move.staysUsd >= 0.01 ? usd2(Math.floor(move.staysUsd * 100) / 100) : null } : null;
    // THE AMOUNT COULD NOT BE READ (owner, 2026-12-17): the wallet read found the vault but not how much is in it — a
    // failed network read, which reading again normally fixes. The review says so and offers Try Again (where the
    // host can read the wallet again); Kamino stays as the way out once a second read could not get it either.
    const amountUnread = !move && withdrawOnly?.inApp !== true && r.amountDisplay == null;
    const modalIntro = move
      ? bufferMoveModalIntro(move.staysUsd >= 0.01 ? usdcAmount(Math.floor(move.staysUsd * 100) / 100) : null)
      : amountUnread ? bufferWithdrawUnreadIntro(r.token) : bufferWithdrawModalIntro(r.token);
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "buffer_protection", status: "passed" },
      { code: "coverage_confidence", status: "unresolved" },
      { code: "liquidity_verification", status: "unresolved" },
      { code: "min_trade_size", status: "not_applicable" },
      { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    ];
    // THE APPROVED LAYOUT (owner, 2026-12-17): what is withdrawn, from where (Kamino's logo), the buffer now and after,
    // in the default colour, no "Excluded" table. The move adds what is deposited and where. The value is the position's
    // own; USDC with no price counts its amount. A figure that is not known has no card: nothing is invented.
    // USDC counts by its amount, as the withdrawal step does (review, 2026-12-17: a $0.9995 price made the two differ).
    const withdrawUsd = r.token === "USDC" && r.uiAmount != null ? r.uiAmount : r.valueUsd;
    const nowUsd = verified ?? withdrawOnly?.nowUsd ?? null;
    const fromCard: ReviewMetric = { ...metric(BUFFER_WITHDRAW_FROM_LABEL, kaminoVaultVenueValue(r.product), "count"), protocolIcon: "kamino.svg" };
    const metrics: ReviewMetric[] = [
      ...(r.amountDisplay != null ? [metric(BUFFER_WITHDRAW_AMOUNT_LABEL, r.amountDisplay, "count")] : []),
      fromCard,
      ...(move ? [
        metric(BUFFER_DEPOSIT_AMOUNT_LABEL, usdcAmount(Math.floor(move.depositUsd * 100) / 100), "count"),
        { ...metric(BUFFER_INTO_LABEL, BUFFER_KAMINO_SOL_BTC_VALUE, "count"), protocolIcon: "kamino.svg" },
      ] : []),
      ...(nowUsd != null ? [bufferCard(BUFFER_WITHDRAW_CURRENT_LABEL, nowUsd)] : []),
      ...(nowUsd != null && withdrawUsd != null ? [bufferCard(move ? BUFFER_AFTER_MOVE_LABEL : BUFFER_WITHDRAW_AFTER_LABEL, nowUsd + withdrawUsd)] : []),
    ];
    return {
      ...base,
      reason_codes: ["buffer_low", "buffer_position_not_vetted"],
      title_key: "suggestion.buffer.title",
      description_key: "suggestion.buffer.description",
      titleOverride: moveCopy ? BUFFER_MOVE_CARD_TITLE : "Review Your Safety Buffer USDC",
      descriptionOverride: moveCopy ? bufferMoveCardDescription(moveCopy) : cardDescription,
      // In-app (two wallet approvals) — said by the button's label; the card itself still executes nothing (the safety
      // booleans stay false: the review's footer runs the steps, from the rail's lendReviewById entry).
      ...(moveCopy ? { ctaLabelOverride: BUFFER_MOVE_CARD_CTA } : withdrawOnly?.inApp ? { ctaLabelOverride: BUFFER_WITHDRAW_CARD_CTA } : {}),
      action_kind: "review_only",
      is_actionable: true,
      to: { bucket: "stables" },
      post_buffer_months: a.targetMonths ?? undefined,
      scores: { impact: 0, urgency: 0, efficiency: null },
      guardrails,
      reviewDetails: buildReviewDetails({
        category: "buffer",
        actionKind: "review_only",
        guardrails,
        protocolSelection: base.protocolSelection,
        title: move ? bufferMoveTitle(detected) : bufferWithdrawModalTitle(detected),
        reason: modalIntro,
        metrics,
        hideMetricsHeading: true,
        hideGuardrails: true,
        // Where the app cannot make the withdrawal itself, the button opens Kamino. (An in-app one replaces this footer.)
        externalLink: {
          label: r.protocol,
          ctaLabel: bufferWithdrawOpenLabel(r.protocol),
          url: KAMINO_APP_URL, // a review is only ever made for a Kamino position (bufferPositionVetting)
          opensInNewTab: true,
          secondaryLabel: "Cancel",
        },
        ...(amountUnread ? { amountUnreadable: true as const } : {}),
      }),
    };
  }

  // ---- Definite shortfall (coverageState incomplete, proven ≥ $50) → review-only, amount = confirmed minimum. ----
  if (a.presentationState === "definite_shortfall") {
    const planReady = a.contribution.contributionPlanState !== "none" && a.contribution.planIsReady === true;
    const score = target != null && target > 0 ? Math.min(proven / target, 1) : 0;
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "buffer_protection", status: "passed" },
      { code: "coverage_confidence", status: "passed" },
      { code: "min_trade_size", status: "passed" },
      { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    ];
    // Numbers-rich body + focused metric set for a CLEAN shortfall (no covering plan). Two shapes: a definite
    // shortfall (no unresolved value) and a range (some stablecoin value still being verified). Both spell out the
    // real numbers on the card AND modal, drop the "Key metrics" heading, and hide the Guardrails checklist.
    const hasMonths = a.targetMonths != null && a.monthsCoveredVerified != null;
    const coverageCard = hasMonths ? [metric("Current coverage", `${months2(a.monthsCoveredVerified as number)} of ${months2(a.targetMonths as number)} months`, "count")] : [];
    /**
     * The single figure the modal is asking the user to act on. Ordered LAST so the
     * cards read as a story — where you are (Current, Current coverage), where
     * you're aiming (Target), then what to do — and emphasized in the primary
     * color so that answer is findable at a glance.
     */
    const amountToAdd = { ...usdMetric(isRange ? "Minimum amount to add" : "Amount to add", proven), emphasis: "primary" as const };
    let detailedBody: string | undefined;
    /**
     * True only when `detailedBody` states the position and carries NO instruction
     * of its own. The card pairs the body with its action line ("Add $2,000 to
     * your Safety Buffer."), but that line does not travel into the modal — so the
     * modal appends it to the reason, and the user sees the same two facts in both
     * places. Every other variant already ends with its own instruction; appending
     * there would say it twice.
     */
    let bodyOmitsAction = false;
    let focusedMetrics: ReviewMetric[] | undefined;
    let bufferTitleOverride: string | undefined;
    let excludedReviewAssets: ReviewExcludedAsset[] | undefined;
    const frozenHoldings = a.excludedStableHoldings ?? [];
    // A next planned contribution that FULLY covers the confirmed gap → "Complete Your Safety Buffer" (direct the
    // contribution to USDC). Only when the plan actually closes the gap (partial plans keep the general copy).
    const planFullyCovers = planReady && a.contribution.plannedContributionUsd != null &&
      (a.contribution.remainingProvenShortfallAfterPlanUsd === 0 || (a.contribution.plannedContributionUsd as number) >= proven);
    if (planFullyCovers && verified != null && target != null && hasMonths) {
      bufferTitleOverride = "Complete Your Safety Buffer";
      detailedBody = SUGGESTION_BUFFER_PLAN_DETAIL.replace("{shortfall}", usd0(proven));
      focusedMetrics = [usdMetric("Current", verified), ...coverageCard, usdMetric("Target", target), usdMetric("Next planned contribution", a.contribution.plannedContributionUsd as number), amountToAdd];
    } else if (planReady && a.contribution.plannedContributionUsd != null && verified != null && target != null && hasMonths) {
      // Plan-backed PARTIAL: the next contribution reduces but does NOT close the confirmed gap. Primary amount stays
      // the confirmed gap; direct the contribution to USDC and note the remainder still needs adding afterward.
      detailedBody = SUGGESTION_BUFFER_PLAN_PARTIAL_DETAIL.replace("{shortfall}", usd0(proven));
      focusedMetrics = [usdMetric("Current", verified), ...coverageCard, usdMetric("Target", target), usdMetric("Next planned contribution", a.contribution.plannedContributionUsd as number), amountToAdd];
    } else if (!planReady && verified != null && target != null && hasMonths) {
      if (!isRange && frozenHoldings.length > 0) {
        // A frozen (not transferable) stablecoin is excluded from the eligible reserve → name the eligible amount and
        // the excluded holding(s), and surface them in an "Excluded from Safety Buffer" table.
        const frozenClause = frozenHoldings.length === 1 ? SUGGESTION_BUFFER_FROZEN_ONE : SUGGESTION_BUFFER_FROZEN_MANY.replace("{n}", String(frozenHoldings.length));
        // Position + reason only; the amount and target live on the card's action
        // line and the modal's metric cards, so the modal appends the action line.
        bodyOmitsAction = true;
        detailedBody = SUGGESTION_BUFFER_FROZEN_DETAIL
          .replace("{verified}", usd0(verified))
          .replace("{frozenClause}", frozenClause);
        focusedMetrics = [usdMetric("Current", verified), ...coverageCard, usdMetric("Target", target), amountToAdd];
        excludedReviewAssets = frozenHoldings.map((h) => ({ symbol: h.symbol, ...(h.uiAmount != null ? { amount: h.uiAmount } : {}), ...(h.valueUsd != null ? { valueUsd: h.valueUsd } : {}), reason: h.reason, ...(STABLE_ICON[h.symbol] ? { icon: STABLE_ICON[h.symbol] } : {}) }));
      } else if (!isRange) {
        // When the covered months round to the target months (e.g. 2.95 → "3" vs target "3"), the
        // "covering N of your N-month target" phrasing reads as funded — state the gap directly instead.
        const nearTarget = monthsPhrase(a.monthsCoveredVerified as number) === monthsPhrase(a.targetMonths as number);
        // The near-target line ends with its own "Add …" instruction; the shortfall
        // body deliberately does not (the card's action line carries it).
        bodyOmitsAction = !nearTarget;
        detailedBody = nearTarget
          ? SUGGESTION_BUFFER_NEARTARGET_DETAIL.replace(/\{shortfall\}/g, usd0(proven)).replace("{months}", months2(a.targetMonths as number))
          : SUGGESTION_BUFFER_SHORTFALL_DETAIL
              .replace("{current}", usd0(verified))
              // Bare numbers — the sentence supplies "-month target" itself. Same
              // round1 the near-target branch compares on, so the copy can never
              // disagree with the branch that selected it.
              .replace("{coveredMonths}", String(round1(a.monthsCoveredVerified as number)))
              .replace("{targetMonths}", String(round1(a.targetMonths as number)));
        focusedMetrics = [usdMetric("Current", verified), ...coverageCard, usdMetric("Target", target), amountToAdd];
      } else if (a.maximumPossibleCoverageUsd != null) {
        const beingVerified = a.maximumPossibleCoverageUsd - verified;
        const additional = worst - proven;
        detailedBody = SUGGESTION_BUFFER_RANGE_DETAIL
          .replace("{current}", usd0(verified))
          .replace("{beingVerified}", usd0(beingVerified))
          .replace("{target}", usd0(target))
          .replace("{shortfall}", usd0(proven))
          .replace("{additional}", usd0(additional));
        focusedMetrics = [usdMetric("Current", verified), ...coverageCard, usdMetric("Being verified", beingVerified), usdMetric("Target", target), amountToAdd];
      }
    }
    // A PLAN-BACKED REVIEW IS ABOUT THIS CONTRIBUTION (owner, 2026-12-17, option 1): what it asks for — heading, You Add,
    // After Adding, the button, the rail's line — is the next planned contribution (a range: its top), capped at the gap;
    // whatever the gap still needs after it is said in the body. Next period the card comes back for the rest.
    const gapWhole = wholeUp(proven);
    const planAsk = planReady && a.contribution.plannedContributionUsd != null ? Math.min(gapWhole, wholeUp(a.contribution.plannedContributionUsd)) : null;
    const askUsd = planAsk ?? gapWhole;
    const planRemainingUsd = planAsk != null ? gapWhole - planAsk : 0;
    // The card's action line. The modal has no separate action line, so when the
    // body carries no instruction of its own the reason appends this — same two
    // facts (where you are, what to do) in both surfaces, stated once each.
    const bufferActionLine = isRange && planAsk == null
      ? `Add at least ${usd0(askUsd)} to your Safety Buffer.`
      : `Add ${usd0(askUsd)} to your Safety Buffer.`;
    // Name the amount on the primary button too, so the modal's answer and its
    // action agree without the user re-reading the metric cards.
    const bufferBuyCtaLabel = isRange && planAsk == null ? `Buy at least ${usd0(askUsd)} in USDC` : `Buy ${usd0(askUsd)} in USDC`;
    const bufferModalReason = detailedBody
      ? (bodyOmitsAction ? `${detailedBody} ${bufferActionLine}` : detailedBody)
      : undefined;
    const metrics: ReviewMetric[] = focusedMetrics ?? [
          usdMetric("Verified liquid reserve", verified ?? 0),
          ...(isRange && a.maximumPossibleCoverageUsd != null ? [usdMetric("Maximum possible coverage", a.maximumPossibleCoverageUsd)] : []),
          ...(target != null ? [usdMetric("Safety Buffer target", target)] : []),
          usdMetric("Amount needed", proven),
          ...(isRange ? [usdMetric("Maximum amount needed", worst)] : []),
          ...(a.monthsCoveredVerified != null ? [metric("Expenses covered", round1(a.monthsCoveredVerified), "months", "months")] : []),
          ...(a.targetMonths != null ? [metric("Target months", a.targetMonths, "months", "months")] : []),
          ...(planReady && a.contribution.plannedContributionUsd != null ? [usdMetric(a.contribution.planIsRange ? "Next planned contribution (max)" : "Next planned contribution", a.contribution.plannedContributionUsd)] : []),
          ...(planReady && a.contribution.remainingProvenShortfallAfterPlanUsd != null ? [usdMetric("Confirmed gap after contribution", a.contribution.remainingProvenShortfallAfterPlanUsd)] : []),
          ...(planReady && isRange && a.contribution.remainingVerifiedOnlyShortfallAfterPlanUsd != null ? [usdMetric("Maximum remaining gap after plan", a.contribution.remainingVerifiedOnlyShortfallAfterPlanUsd)] : []),
        ];
    // THE APPROVED LAYOUT (owner, 2026-12-17), for every top-up with a target: "Add 1,000 USDC", one or two short
    // sentences, then You Add, From MoonPay (its logo) — or Next Contribution when the plan pays for it — and the buffer
    // now and after. The card on the rail keeps its own text. No "Excluded" table: the sentence names a frozen holding.
    const aligned = detailedBody != null && verified != null && target != null && hasMonths;
    // Whole dollars, rounded UP, everywhere the amount appears (heading, You Add, the button, the rail's line), so they
    // agree and never ask for less than the gap (review, 2026-12-17: "Add 99.75 USDC" sat over "Buy $100 in USDC").
    const addAmount = usdcAmount(askUsd);
    const alignedReason = !aligned ? null
      : planAsk != null ? (planRemainingUsd > 0 ? bufferAddPlanPartialIntro(usd0(planRemainingUsd)) : BUFFER_ADD_PLAN_INTRO)
      : isRange && a.maximumPossibleCoverageUsd != null ? bufferAddRangeIntro(usd0(a.maximumPossibleCoverageUsd - (verified as number)), usd0(worst - proven))
      : frozenHoldings.length > 0 ? bufferAddFrozenIntro(frozenHoldings.length === 1 ? SUGGESTION_BUFFER_FROZEN_ONE : SUGGESTION_BUFFER_FROZEN_MANY.replace("{n}", String(frozenHoldings.length)))
      : bufferAddIntro(months2(a.targetMonths as number));
    // STILL BEING VERIFIED (owner, 2026-12-17, option 1): After Adding counts only confirmed money, so its line names the
    // value still being verified — "2.5/3 months +$500 being verified". Named, never counted or promised.
    const afterAddingBase = aligned ? bufferCard(BUFFER_AFTER_ADDING_LABEL, (verified as number) + askUsd) : null;
    const beingVerifiedUsd = isRange && planAsk == null && a.maximumPossibleCoverageUsd != null && verified != null ? a.maximumPossibleCoverageUsd - verified : 0;
    const afterAddingCard: ReviewMetric | null = afterAddingBase && beingVerifiedUsd > 0 && afterAddingBase.subValue
      ? { ...afterAddingBase, subValue: bufferBeingVerifiedNote(afterAddingBase.subValue, usd0(beingVerifiedUsd)) }
      : afterAddingBase;
    const alignedMetrics: ReviewMetric[] | null = aligned && afterAddingCard ? [
      metric(BUFFER_ADD_AMOUNT_LABEL, addAmount, "count"),
      // The contribution is bought like any top-up (option 1, 2026-12-17: the "Next Contribution" card is gone).
      { ...metric(BUFFER_WITHDRAW_FROM_LABEL, BUFFER_MOONPAY_VALUE, "count"), protocolIcon: "Moonpay.svg" },
      bufferCard(BUFFER_WITHDRAW_CURRENT_LABEL, verified as number),
      afterAddingCard,
    ] : null;
    const reason_codes: SuggestionReasonCode[] = ["buffer_low", "buffer_shortfall_confirmed"];
    return {
      ...base,
      reason_codes,
      title_key: "suggestion.buffer.title",
      ...(bufferTitleOverride ? { titleOverride: bufferTitleOverride } : {}),
      description_key: planReady ? "suggestion.buffer.plan.description" : isRange ? "suggestion.buffer.range.description" : "suggestion.buffer.description",
      ...(detailedBody ? { descriptionOverride: detailedBody } : {}),
      action_kind: "review_only",
      is_actionable: true,
      amount: { valueUsd: proven, label: isRange ? "Minimum amount needed" : "Amount needed" },
      impactTextOverride: bufferActionLine,
      to: { bucket: "stables" },
      post_buffer_months: a.targetMonths ?? undefined,
      scores: { impact: score, urgency: score, efficiency: null },
      guardrails,
      reviewDetails: buildReviewDetails({
        category: "buffer", actionKind: "review_only",
        ...(aligned && alignedReason ? { title: bufferAddTitle(addAmount, isRange && planAsk == null), reason: alignedReason, hideMetricsHeading: true, hideGuardrails: true }
          : detailedBody ? { reason: bufferModalReason as string, hideMetricsHeading: true, hideGuardrails: true } : {}),
        ...(!aligned && excludedReviewAssets ? { excludedAssets: excludedReviewAssets } : {}),
        guardrails, protocolSelection: base.protocolSelection, metrics: alignedMetrics ?? metrics, externalLink: { ...BUFFER_MOONPAY_LINK, ctaLabel: bufferBuyCtaLabel },
      }),
    };
  }

  // ---- Below minimum (0 < proven < $50) → informational "nearly funded" (NO disabled action button). ----
  if (a.presentationState === "definite_shortfall_below_minimum") {
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "buffer_protection", status: "passed" },
      { code: "coverage_confidence", status: "passed" },
      { code: "min_trade_size", status: "not_applicable" },
      { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    ];
    const metrics: ReviewMetric[] = [
      usdMetric("Verified liquid reserve", verified ?? 0),
      ...(target != null ? [usdMetric("Safety Buffer target", target)] : []),
      usdMetric("Confirmed remaining gap", proven),
      ...(a.targetMonths != null ? [metric("Target months", a.targetMonths, "months", "months")] : []),
    ];
    return {
      ...base,
      reason_codes: ["buffer_low", "buffer_nearly_funded"],
      title_key: "suggestion.buffer.nearly_funded.title",
      description_key: "suggestion.buffer.nearly_funded.description",
      descriptionOverride: SUGGESTION_BUFFER_NEARLY_FUNDED_DETAIL.replace("{shortfall}", usd2(proven)),
      impactTextOverride: `${usd2(proven)} remaining`,
      action_kind: "informational",
      is_actionable: false,
      amount: { valueUsd: proven, label: "Confirmed remaining gap" },
      post_buffer_months: a.targetMonths ?? undefined,
      scores: { impact: 0, urgency: 0, efficiency: null },
      guardrails,
      reviewDetails: buildReviewDetails({ category: "buffer", actionKind: "informational", guardrails, protocolSelection: base.protocolSelection, metrics }),
    };
  }

  // ---- Unresolved coverage → informational verification state (NO definite amount, NO plan-as-required). ----
  if (a.presentationState === "coverage_unresolved") {
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "buffer_protection", status: "passed" },
      { code: "coverage_confidence", status: "unresolved" },
      { code: "liquidity_verification", status: "unresolved" },
      { code: "min_trade_size", status: "not_applicable" },
      { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    ];
    // Metadata only (no primary amount). When magnitude is open we present NO finite gap range.
    const metrics: ReviewMetric[] = [
      usdMetric("Verified liquid reserve", verified ?? 0),
      ...(target != null ? [usdMetric("Safety Buffer target", target)] : []),
      ...(a.unresolvedStableValueUsd != null && !a.maximumCoverageIsOpen ? [usdMetric("Stable value awaiting verification", a.unresolvedStableValueUsd)] : []),
      ...(!a.maximumCoverageIsOpen && worst > 0 ? [usdMetric("Possible remaining gap (up to)", worst)] : []),
    ];
    return {
      ...base,
      reason_codes: ["buffer_low", "buffer_coverage_unresolved"],
      title_key: "suggestion.buffer.unresolved.title",
      description_key: "suggestion.buffer.unresolved.description",
      action_kind: "informational",
      is_actionable: false,
      post_buffer_months: a.targetMonths ?? undefined,
      scores: { impact: 0, urgency: 0, efficiency: null },
      guardrails,
      reviewDetails: buildReviewDetails({ category: "buffer", actionKind: "informational", guardrails, protocolSelection: base.protocolSelection, metrics }),
    };
  }

  // ---- Target unavailable → informational profile-completion state (NO amount, NO "below target"). ----
  if (a.presentationState === "target_unavailable") {
    const guardrails: SuggestionGuardrail[] = [
      { code: "buffer_protection", status: "passed" },
      { code: "coverage_confidence", status: "unresolved" },
      { code: "min_trade_size", status: "not_applicable" },
      { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
      { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    ];
    return {
      ...base,
      reason_codes: ["buffer_target_unavailable"],
      title_key: "suggestion.buffer.target_unavailable.title",
      description_key: "suggestion.buffer.target_unavailable.description",
      action_kind: "informational",
      is_actionable: false,
      scores: { impact: 0, urgency: 0, efficiency: null },
      guardrails,
      reviewDetails: buildReviewDetails({ category: "buffer", actionKind: "informational", guardrails, protocolSelection: base.protocolSelection, metrics: [] }),
    };
  }

  // ---- Coverage unavailable (valid target, coverage not classifiable) → informational, no amount. ----
  const guardrails: SuggestionGuardrail[] = [
    { code: "buffer_protection", status: "passed" },
    { code: "coverage_confidence", status: "unresolved" },
    { code: "liquidity_verification", status: "unresolved" },
    { code: "min_trade_size", status: "not_applicable" },
    { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
  ];
  return {
    ...base,
    reason_codes: ["buffer_coverage_unavailable"],
    title_key: "suggestion.buffer.coverage_unavailable.title",
    description_key: "suggestion.buffer.coverage_unavailable.description",
    action_kind: "informational",
    is_actionable: false,
    ...(target != null ? { post_buffer_months: a.targetMonths ?? undefined } : {}),
    scores: { impact: 0, urgency: 0, efficiency: null },
    guardrails,
    reviewDetails: buildReviewDetails({ category: "buffer", actionKind: "informational", guardrails, protocolSelection: base.protocolSelection, metrics: [] }),
  };
}
