/**
 * goldTopUpSuggestion — PURE. RWA is below its target and NO CONTRIBUTION will ever bring it there (2026-12-28).
 *
 * The monthly plan is what buys PAXG. A user with RWA on and no contribution at all was told nothing (/testing/gold, C2).
 * Owner, 2026-12-28: "yes, build both now, wording ok" (wallet/goldClass.ts, GOLD_TOP_UP_RECORD). One of two cards shows:
 *   BUY PAXG                     the wallet has USDC above BOTH the Safety Buffer and the stablecoin target: that USDC → PAXG;
 *   ADD A MONTHLY CONTRIBUTION   otherwise. It only sends the user to the Goal page.
 * A user with any contribution (monthly, weekly… or occasional) sees neither: his plan does it.
 * AMENDED 2026-12-28 (owner: "yes, build the three-part Rebalance now, wording ok" — GOLD_THREE_PART_RECORD): BUY PAXG is
 * for EVERY user with RWA on and USDC above the stablecoin target, never from USDC this period's contribution has spoken
 * for. ADD A MONTHLY CONTRIBUTION is still only for a user with none.
 *
 * THE LIMITS ARE THE PLAN'S: $10 to $500, never past the Dashboard card's own RWA figure, only with the Safety Buffer
 * complete and PAXG priced (`monthlyPlanMayBuyGold`), one purchase at a time, nothing but USDC as the source. The swap
 * is the plan's purchase (category "dca", goldPurchaseSwapRule), so the servers hold it to the same cost, route and size.
 *
 * While a crypto / stablecoin Rebalance card can be acted on, both wait ("sol should be the priority").
 */
import {
  DCA_GOLD_LIMIT_INFO, DCA_GOLD_REVIEW_TITLE, GOLD_ADD_CONTRIBUTION_DESCRIPTION, GOLD_ADD_CONTRIBUTION_TITLE, GOLD_SALE_AFTER_LABEL, GOLD_TOP_UP_FULL_DESCRIPTION, GOLD_TOP_UP_IMPACT_TEXT,
  GOLD_TOP_UP_PARTIAL_DESCRIPTION, REVIEW_LABEL_CURRENT_RWA_ALLOCATION, SUGGESTION_ON_TRACK_REVIEW_GOAL_CTA,
} from "../state/approvedCopy";
import type { SavedGoal } from "../types/goal";
import { APPROVED_GOLD_TOKEN } from "../wallet/goldClass";
import { isOccasionalFrequency } from "./contributionSchedule";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import { GUARDRAIL_STATUS_NOT_EVALUATED, SUGGESTION_ENGINE_VERSION } from "./engineThresholds";
import { GOLD_PLAN_MAX_PURCHASE_USD, GOLD_PLAN_MIN_PURCHASE_USD, goldRoomIsEnough } from "./goldPlanPolicy";
import { notApplicableProtocolSelection } from "./protocolSelection";
import type { RebalanceRwaMeasurement } from "./rebalanceAssessment";
import { rwaShareShownPct } from "./rwaTargetSharePolicy";
import { buildReviewDetails, metric } from "./suggestionReviewDetails";
import { buildDcaSwapAction, SWAP_USDC } from "./swapQuote/swapActionContext";
import type { SwapActionReadiness } from "./swapQuote/swapQuoteContracts";

export const GOLD_TOP_UP_SUGGESTION_ID = "buy_paxg";
export const GOLD_ADD_CONTRIBUTION_SUGGESTION_ID = "add_monthly_contribution";

const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

export type GoldTopUp =
  | { kind: "buy"; amountUsd: number; /** The amount brings RWA to its target. */ reaches: boolean; /** "$500 per purchase" made it smaller. */ atLimit: boolean; rwa: RebalanceRwaMeasurement }
  | { kind: "contribution"; rwa: RebalanceRwaMeasurement };

/** PURE. No contribution of any kind: no amount, and not an occasional plan (that one buys PAXG too). */
export function hasNoContribution(goal: Pick<SavedGoal, "monthly_saving_goal" | "contribution_frequency"> | null | undefined): boolean {
  return goal != null && !(typeof goal.monthly_saving_goal === "number" && goal.monthly_saving_goal > 0) && !isOccasionalFrequency(goal.contribution_frequency);
}

/** PURE. Which of the two cards this read calls for, if any. */
export function decideGoldTopUp(args: {
  goal: SavedGoal | null | undefined;
  /** Gold against its target; null for a user with no RWA target. */
  rwa: RebalanceRwaMeasurement | null;
  bufferTargetUsd: number | null;
  stableUsd: number;
  /** The wallet's own USDC above the Safety Buffer, less what this period's contribution has spoken for; null when prices or the buffer are not known. */
  walletUsdcAboveBufferUsd: number | null;
  /** USDC this period's contribution has spoken for (its purchases and the USDC it keeps): all of it is left out of the USDC above the stablecoin target. */
  planReservedUsd: number;
  /** The PAXG this period's contribution is still to buy: the two together never pass the RWA target. */
  planGoldOpenUsd: number;
  /** A crypto / stablecoin Rebalance card can be acted on. */
  rebalanceShows: boolean;
  /** An earlier PAXG or SOL purchase of the plan is not settled yet. */
  purchaseOnItsWay: boolean;
}): GoldTopUp | null {
  const { rwa } = args;
  if (rwa == null || rwa.recommendedStableUsd == null || args.bufferTargetUsd == null || !rwa.monthlyPlanMayBuyGold || rwa.recommendedRwaUsd == null || args.walletUsdcAboveBufferUsd == null) return null;
  const roomUsd = rwa.recommendedRwaUsd - rwa.goldValueUsd - Math.max(0, args.planGoldOpenUsd);
  if (!goldRoomIsEnough(roomUsd) || args.rebalanceShows || args.purchaseOnItsWay) return null;
  // Above the stablecoin target ON SCREEN: the Dashboard card's own Recommended amount, a share of the whole portfolio, the
  // Safety Buffer first (AMENDED 2026-12-28, GOLD_THREE_PART_RECORD: USDC to PAXG stays in the whole, so the target does not move).
  const aboveTargetUsd = args.stableUsd - rwa.recommendedStableUsd - Math.max(0, args.planReservedUsd);
  const spareUsd = Math.min(args.walletUsdcAboveBufferUsd, aboveTargetUsd, args.stableUsd - args.bufferTargetUsd);
  // Whole dollars, rounded down, as the plan's: never into the buffer, under the stablecoin target or past the RWA target.
  const wantedUsd = Math.floor(Math.min(spareUsd, roomUsd) + 1e-9);
  const amountUsd = Math.min(wantedUsd, GOLD_PLAN_MAX_PURCHASE_USD);
  // "Add a Monthly Contribution" is only for a user with no contribution at all: anyone else's plan buys PAXG.
  if (!(amountUsd >= GOLD_PLAN_MIN_PURCHASE_USD)) return hasNoContribution(args.goal) ? { kind: "contribution", rwa } : null;
  // "To reach your target" only when THIS purchase does: not while the plan still has PAXG of its own to buy.
  return { kind: "buy", amountUsd, reaches: amountUsd === Math.floor(rwa.recommendedRwaUsd - rwa.goldValueUsd + 1e-9), atLimit: wantedUsd > GOLD_PLAN_MAX_PURCHASE_USD, rwa };
}

/** The two shares, one decimal. Below the target by $10 or more is never written as equal to it ("4.0%, below your 4.0%"). */
function shares(rwa: RebalanceRwaMeasurement): { current: string; target: string } {
  const target = Math.round((rwa.recommendedRwaPct ?? rwa.targetRwaPct) * 10) / 10;
  const now = rwa.rwaShareOfUsd > 0 ? rwaShareShownPct((rwa.goldValueUsd / rwa.rwaShareOfUsd) * 100) : 0;
  return { current: Math.max(0, now >= target ? target - 0.1 : now).toFixed(1), target: target.toFixed(1) };
}

const checks = (cost: SuggestionGuardrail["status"], minTrade: SuggestionGuardrail["status"]): SuggestionGuardrail[] => [
  { code: "pricing_available", status: "passed" }, { code: "buffer_protection", status: "passed" }, { code: "allocation_delta", status: "passed" }, { code: "min_trade_size", status: minTrade },
  { code: "cost_available", status: cost }, { code: "liquidity_available", status: cost }, { code: "slippage_available", status: cost },
];

/** PURE. The card for what was decided, or null. */
export function buildGoldTopUpCard(decided: GoldTopUp | null, generatedAt: number): EngineSuggestion | null {
  if (decided == null) return null;
  const { rwa } = decided, shown = shares(rwa);
  const delta = (rwa.goldValueUsd / rwa.rwaShareOfUsd) * 100 - (rwa.recommendedRwaPct ?? rwa.targetRwaPct);
  const common = {
    reason_codes: ["rwa_below_target" as const], is_top_pick: false, delta_percent: delta, protocolSelection: notApplicableProtocolSelection("selection_not_required"),
    engine_version: SUGGESTION_ENGINE_VERSION, timestamp: generatedAt,
  };
  if (decided.kind === "contribution") {
    return {
      ...common, id: GOLD_ADD_CONTRIBUTION_SUGGESTION_ID, category: "on_track", cardTypeOverride: GOLD_ADD_CONTRIBUTION_SUGGESTION_ID,
      title_key: "suggestion.on_track.title", description_key: "suggestion.on_track.description_with_rwa_target",
      titleOverride: GOLD_ADD_CONTRIBUTION_TITLE, descriptionOverride: fill(GOLD_ADD_CONTRIBUTION_DESCRIPTION, shown), ctaLabelOverride: SUGGESTION_ON_TRACK_REVIEW_GOAL_CTA,
      action_kind: "informational", is_actionable: false, scores: { impact: 0, urgency: 0, efficiency: null }, guardrails: checks("not_applicable", "not_applicable"),
    };
  }
  const amount = usd0(decided.amountUsd), ratio = Math.min(Math.abs(delta) / 100, 1);
  const text = fill(decided.reaches ? GOLD_TOP_UP_FULL_DESCRIPTION : GOLD_TOP_UP_PARTIAL_DESCRIPTION, { ...shown, amount });
  const guardrails = checks(GUARDRAIL_STATUS_NOT_EVALUATED, "passed");
  const after = ((rwa.goldValueUsd + decided.amountUsd) / rwa.rwaShareOfUsd) * 100;
  return {
    ...common, id: GOLD_TOP_UP_SUGGESTION_ID, category: "rebalance", cardTypeOverride: GOLD_TOP_UP_SUGGESTION_ID,
    title_key: "suggestion.rebalance.title", description_key: "suggestion.rebalance.gold_top_up.description", titleOverride: DCA_GOLD_REVIEW_TITLE,
    from: { symbol: SWAP_USDC.symbol, mint: SWAP_USDC.mint }, to: { symbol: APPROVED_GOLD_TOKEN.symbol, mint: APPROVED_GOLD_TOKEN.mint },
    scores: { impact: ratio * 0.9, urgency: ratio, efficiency: null }, action_kind: "review_only", is_actionable: true, guardrails,
    descriptionOverride: text, impactTextOverride: fill(GOLD_TOP_UP_IMPACT_TEXT, { amount }), amount: { valueUsd: decided.amountUsd },
    reviewDetails: buildReviewDetails({
      category: "rebalance", actionKind: "review_only", guardrails, protocolSelection: common.protocolSelection, title: DCA_GOLD_REVIEW_TITLE, reason: text, hideMetricsHeading: true, hideGuardrails: true,
      metrics: [
        { ...metric("Send", `${decided.amountUsd.toLocaleString("en-US")} ${SWAP_USDC.symbol}`, "count"), subValue: amount, ...(decided.atLimit ? { tooltip: fill(DCA_GOLD_LIMIT_INFO, { max: usd0(GOLD_PLAN_MAX_PURCHASE_USD) }) } : {}) },
        metric(REVIEW_LABEL_CURRENT_RWA_ALLOCATION, `${shown.current}%`, "percent"),
        metric(GOLD_SALE_AFTER_LABEL, `${decided.reaches ? shown.target : rwaShareShownPct(after).toFixed(1)}%`, "percent"),
      ],
    }),
  };
}

/**
 * PURE. The swap: the plan's own USDC → PAXG purchase, plus what the wallet held on this read. The server that builds the
 * transaction refuses it when the wallet holds more PAXG by then: it was bought meanwhile, here or on another device.
 */
export function goldTopUpSwapAction(amountUsd: number, walletPaxgRaw: string, generatedAt: string): SwapActionReadiness {
  const action = buildDcaSwapAction({
    actionId: GOLD_TOP_UP_SUGGESTION_ID, suggestionId: GOLD_TOP_UP_SUGGESTION_ID, generatedAt, planKind: "staged_excess_usdc_dca", sourceAssetId: SWAP_USDC.mint, sourceUnitPriceUsd: 1,
    targetAssetId: APPROVED_GOLD_TOKEN.mint, targetSymbol: APPROVED_GOLD_TOKEN.symbol, targetDecimals: APPROVED_GOLD_TOKEN.decimals, amountUsd,
  });
  return action.status === "ready" ? { status: "ready", legs: action.legs.map((l) => ({ ...l, outputHeldAtMostRaw: walletPaxgRaw })) } : action;
}
