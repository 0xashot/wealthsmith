/**
 * goldSaleSuggestion — PURE. The card and the review of the suggested gold sale (RWA target, stage 6, 2026-12-24).
 *
 * It is a REBALANCE card (same title, same place, same rank), with its own id and card type, so that nothing that builds
 * the USDC / SOL swap of the ordinary Rebalance card can ever pick it up (railSwapActions matches the card type, and gives
 * this one its own PAXG → USDC swap, for exactly the amount that was quoted). Its review ends in the app's Swap button.
 *
 * ORDER (owner, 2026-12-28: "suggest whichever is further from its target first" — GOLD_SALE_ORDER_RECORD; it was gold
 * first, always): `rebalanceGoesFirst`. One of the two cards shows, the other waits for the next wallet read. When no sale
 * can be suggested, the crypto / stablecoin card shows, so a gold sale that is never possible cannot block it for good.
 *
 * AMENDED 2026-12-30 (owner: "beside" — RWA_OFF_SALE_BESIDE_RECORD in wallet/goldClass.ts): WITH RWA SWITCHED OFF the sale of all
 * the PAXG shows BESIDE the crypto / stablecoin card, and neither waits for the other (useRailSuggestions does not ask
 * `rebalanceGoesFirst` then). They are still made one after the other: `besideHolds`. With an RWA target the order above stands.
 *
 * AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD in wallet/goldClass.ts): WITH RWA SWITCHED OFF the sale goes
 * ahead while ANOTHER asset has no price (`request.wholeUnknown`). The share of the portfolio cannot be trusted then, so the card
 * reads the sentence with no percentage (REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION, approved 2026-12-29) above its own action
 * line with the amount, and the review leaves out its two RWA allocation rows. Nothing was written for it.
 * AMENDED LATER THAT DAY (owner: "approve"): when the 1% limit cut that sale, the sentence also says so, still with no percentage
 * (GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION), on the card and as the review's reason.
 *
 * AMENDED 2026-12-31, LATER (owner: "2. Agree" — state/approvedCopy.ts, GOLD_SALE_IMPACT_TEXT_NO_AMOUNT): THE GREYED CARD (the sale
 * cannot be made now: over the 1% limit, no quote, PAXG frozen, cannot be sold, could not be checked) carries the action line
 * with NO amount under its description, with an RWA target and with RWA switched off alike, also while another asset has no
 * price. No amount: what can be sold within the limit is not known. Its description and its button's reason did not change.
 *
 * PROPOSED, NEEDS OWNER APPROVAL:
 *   - When the sale cannot be suggested, the card stays, greyed, and says why. On Track is hidden either way (decided).
 *   - Every sentence (state/approvedCopy.ts, the stage 6 block).
 */
import {
  GOLD_SALE_AFTER_LABEL, GOLD_SALE_BLOCKED_DESCRIPTION, GOLD_SALE_BLOCKED_REASON, GOLD_SALE_FROZEN_REASON, GOLD_SALE_FULL_DESCRIPTION, GOLD_SALE_IMPACT_TEXT, GOLD_SALE_IMPACT_TEXT_NO_AMOUNT,
  GOLD_SALE_NO_QUOTE_REASON, GOLD_SALE_NOT_CHECKED_REASON, GOLD_SALE_OFF_BLOCKED_DESCRIPTION, GOLD_SALE_OFF_DESCRIPTION, GOLD_SALE_OFF_PARTIAL_DESCRIPTION, GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION, GOLD_SALE_ONE_ACCOUNT_DESCRIPTION, GOLD_SALE_OVER_LIMIT_REASON, GOLD_SALE_PARTIAL_DESCRIPTION, REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION, REVIEW_LABEL_CURRENT_RWA_ALLOCATION,
} from "../state/approvedCopy";
import { APPROVED_GOLD_TOKEN } from "../wallet/goldClass";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import { GUARDRAIL_STATUS_NOT_EVALUATED, SUGGESTION_ENGINE_VERSION } from "./engineThresholds";
import type { GoldCannotMove, GoldSaleRequest, GoldSaleSizing } from "./goldSaleSizing";
import { GOLD_SALE_ACTION_ID } from "./goldSaleSizing";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { REBALANCE_SUGGESTION_ID } from "./rebalanceSuggestion";
import { rwaShareShownPct } from "./rwaTargetSharePolicy";
import { buildReviewDetails, metric } from "./suggestionReviewDetails";
import { SWAP_USDC } from "./swapQuote/swapActionContext";
import { SWAP_GOLD_SALE_COST_POLICY } from "./swapQuote/swapQuotePolicy";

export const GOLD_SALE_SUGGESTION_ID = GOLD_SALE_ACTION_ID;

const CANNOT_MOVE_REASON: Record<GoldCannotMove, string> = { frozen: GOLD_SALE_FROZEN_REASON, blocked: GOLD_SALE_BLOCKED_REASON, unknown: GOLD_SALE_NOT_CHECKED_REASON };

const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct1 = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;
const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

/**
 * PURE. What this read can say about the sale. `sizing` undefined: this caller asks no quotes (the server's copy of the
 * engine, a page with no quote server) — nothing is shown and nothing is held back, exactly as before stage 6.
 */
export function goldSaleOutcome(request: GoldSaleRequest | null, sizing: GoldSaleSizing | undefined): GoldSaleSizing | null {
  if (request === null || sizing === undefined) return null;
  // The wallet read says it cannot be sold: no quote is waited for, and none can say otherwise.
  if (request.cannotMove) return { forKey: request.key, outcome: "cannot_move", why: request.cannotMove };
  if (sizing.forKey !== request.key) return { forKey: request.key, outcome: "checking" };
  // Never past the target, never under the minimum, never over the limit — whatever the host handed over.
  if (sizing.outcome === "ready") {
    const ok = /^[1-9][0-9]*$/.test(sizing.amountRaw) && BigInt(sizing.amountRaw) <= BigInt(request.fullRaw) && BigInt(sizing.amountRaw) >= BigInt(request.minRaw)
      && sizing.costPct <= SWAP_GOLD_SALE_COST_POLICY.maxTotalCostPctInclusive;
    if (!ok) return { forKey: request.key, outcome: "unavailable" };
  }
  return sizing;
}

/** The crypto / stablecoin Rebalance card waits while a sale is being checked or can be suggested — unless it goes first, below. */
export function goldSaleHoldsRebalance(outcome: GoldSaleSizing | null): boolean {
  return outcome?.outcome === "checking" || outcome?.outcome === "ready";
}

/**
 * PURE. Crypto is further from its target than RWA (or as far), in percentage points as the two cards state them, and there
 * is a crypto / stablecoin card the user can act on: that card shows and the gold sale waits. No quote has to come back first.
 */
export function rebalanceGoesFirst(request: GoldSaleRequest | null, rebalanceCard: EngineSuggestion | null, rawCryptoDeltaPct: number | null): boolean {
  return request !== null && rebalanceCard?.is_actionable === true && rawCryptoDeltaPct !== null && Math.abs(rawCryptoDeltaPct) >= request.currentRwaPct - request.targetRwaPct;
}

/**
 * PURE. RWA OFF, THE TWO CARDS BESIDE EACH OTHER (owner, 2026-12-30: "beside"): which Review button waits. Both cards were
 * worked out from one wallet read, and each swap changes what the other would say (the sale adds USDC to the stablecoin
 * side), so they are made one after the other: while the PAXG sale is with the wallet, or not yet seen to have ended, the
 * crypto / stablecoin card waits, and while that swap is on its way the sale waits. The read that shows how it ended works
 * the other card out again. `beside` false (an RWA target: one of the two shows) holds nothing, as before.
 */
export function besideHolds(beside: boolean, saleOnItsWay: boolean, rebalanceOnItsWay: boolean): { rebalance: boolean; sale: boolean } {
  return { rebalance: beside && saleOnItsWay, sale: beside && rebalanceOnItsWay };
}
/**
 * PURE. Is this the crypto / stablecoin card that waits for the sale? HELD BY CARD, NOT BY SWAP (2026-12-30): when its USDC
 * sits in Kamino the card has no ready swap, and its review's button is the withdrawal — of an amount worked out before the
 * sale's USDC arrived (the wallet this was decided on: "Withdraw $4,475 from Kamino and swap it to SOL").
 */
export function isBesideRebalanceCard(id: string, hasRebalanceSwap: boolean): boolean {
  return id === REBALANCE_SUGGESTION_ID || hasRebalanceSwap;
}
/** PURE. The cards whose Review button waits, of the ones on the rail (besideHolds). */
export function besideHeldIds(held: { rebalance: boolean; sale: boolean }, cardIds: ReadonlyArray<string>, hasRebalanceSwap: (id: string) => boolean): string[] {
  return [...(held.rebalance ? cardIds.filter((id) => isBesideRebalanceCard(id, hasRebalanceSwap(id))) : []), ...(held.sale ? [GOLD_SALE_SUGGESTION_ID] : [])];
}

/** PURE. The card, or null when there is nothing to say yet. */
export function buildGoldSaleCard(request: GoldSaleRequest | null, outcome: GoldSaleSizing | null, generatedAt: number): EngineSuggestion | null {
  if (request === null || outcome === null || outcome.outcome === "checking") return null;
  const delta = request.currentRwaPct - request.targetRwaPct;
  const ratio = Math.min(Math.abs(delta) / 100, 1);
  // The 10% line means nothing with RWA off: its share is simply rounded, and a small one never reads "0.0".
  const off = request.rwaOff === true;
  // Another asset has no price (RWA off only, owner 2026-12-31): the whole is not known, so no share of it is stated anywhere.
  const wholeUnknown = off && request.wholeUnknown === true;
  const shown = (pct: number) => (off ? (pct > 0 ? Math.max(0.1, pct) : 0) : rwaShareShownPct(pct)).toFixed(1);
  const shares = { current: shown(request.currentRwaPct), target: pct1(request.targetRwaPct).slice(0, -1) };
  const common = {
    id: GOLD_SALE_SUGGESTION_ID, category: "rebalance" as const, cardTypeOverride: GOLD_SALE_SUGGESTION_ID, reason_codes: ["rwa_above_target" as const],
    title_key: "suggestion.rebalance.title", description_key: "suggestion.rebalance.gold_sale.description", is_top_pick: false,
    from: { symbol: APPROVED_GOLD_TOKEN.symbol, mint: APPROVED_GOLD_TOKEN.mint }, to: { symbol: SWAP_USDC.symbol, mint: SWAP_USDC.mint },
    delta_percent: delta, protocolSelection: notApplicableProtocolSelection("selection_not_required"),
    scores: { impact: ratio * 0.9, urgency: ratio, efficiency: null }, engine_version: SUGGESTION_ENGINE_VERSION, timestamp: generatedAt,
  };
  const checks = (cost: SuggestionGuardrail["status"]): SuggestionGuardrail[] => [
    { code: "pricing_available", status: "passed" }, { code: "buffer_protection", status: "passed" }, { code: "allocation_delta", status: "passed" }, { code: "min_trade_size", status: "passed" },
    { code: "cost_available", status: cost },
    // The pool a sale goes through cannot be read (GOLD_SALE_LANE_POLICY.poolRuleBlindSpot): never claimed as checked.
    { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED }, { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
  ];
  if (outcome.outcome !== "ready") {
    return {
      ...common, action_kind: "disabled", is_actionable: false,
      descriptionOverride: wholeUnknown ? REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION : fill(off ? GOLD_SALE_OFF_BLOCKED_DESCRIPTION : GOLD_SALE_BLOCKED_DESCRIPTION, shares),
      // The action line with no amount (owner, 2026-12-31: "2. Agree"), as on the card greyed for a missing price.
      impactTextOverride: GOLD_SALE_IMPACT_TEXT_NO_AMOUNT,
      disabledReasonOverride: outcome.outcome === "cannot_move" ? CANNOT_MOVE_REASON[outcome.why] : outcome.outcome === "none_within_limit" ? GOLD_SALE_OVER_LIMIT_REASON : GOLD_SALE_NO_QUOTE_REASON,
      // The reason is the greyed Review button's tooltip, never a line on the card (owner, 2026-12-29: G5, "same for G6", "same for G12, G13, G14").
      disabledReasonOnHover: true,
      guardrails: checks(outcome.outcome === "none_within_limit" ? "failed" : GUARDRAIL_STATUS_NOT_EVALUATED),
    };
  }
  const tokens = Number(outcome.amountRaw) / 10 ** APPROVED_GOLD_TOKEN.decimals;
  const amountUsd = tokens * request.priceUsd;
  const amount = usd0(amountUsd);
  // The whole of one token account, and there is more PAXG in another, or GLDx / XAUt0: the target is not reached, and cost is not why.
  const reaches = outcome.full && request.reachesTarget;
  // Another asset with no price: no percentage. Cut by the 1% limit, the sentence says so (owner, 2026-12-31: "approve"); not cut, the plain one.
  const text = wholeUnknown ? (outcome.limitedByCost ? GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION : REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION) : fill(off ? (outcome.limitedByCost ? GOLD_SALE_OFF_PARTIAL_DESCRIPTION : GOLD_SALE_OFF_DESCRIPTION) : reaches ? GOLD_SALE_FULL_DESCRIPTION : outcome.limitedByCost ? GOLD_SALE_PARTIAL_DESCRIPTION : GOLD_SALE_ONE_ACCOUNT_DESCRIPTION, { ...shares, amount });
  // The review's two RWA shares count every RWA token, as the Dashboard does; the card's own share is what the sale is about.
  const otherUsd = request.otherRwaUsd ?? 0;
  const nowText = otherUsd > 0 ? shown(((request.goldUsd + otherUsd) / request.wholeUsd) * 100) : shares.current;
  const leftUsd = (reaches && off ? 0 : request.goldUsd - amountUsd) + otherUsd;
  const guardrails = checks("passed");
  const receive = Number(outcome.receiveUsdc);
  return {
    ...common, action_kind: "review_only", is_actionable: true, guardrails,
    descriptionOverride: text, impactTextOverride: fill(GOLD_SALE_IMPACT_TEXT, { amount }),
    amount: { valueUsd: amountUsd, label: reaches ? "Suggested rebalance" : "Suggested partial rebalance" },
    reviewDetails: {
      ...buildReviewDetails({
        category: "rebalance", actionKind: "review_only", guardrails, protocolSelection: common.protocolSelection, reason: text, hideMetricsHeading: true, hideGuardrails: true,
        metrics: [
          { ...metric("Send", `${tokens.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${APPROVED_GOLD_TOKEN.symbol}`, "count"), subValue: amount },
          { ...metric("Receive", `~${Math.round(receive).toLocaleString("en-US")} USDC`, "count"), subValue: usd0(receive) },
          // Both are shares of the whole portfolio: left out while a value in it is missing, never shown from a whole that is too small.
          ...(wholeUnknown ? [] : [
            metric(REVIEW_LABEL_CURRENT_RWA_ALLOCATION, `${nowText}%`, "percent"),
            metric(GOLD_SALE_AFTER_LABEL, `${shown((leftUsd / request.wholeUsd) * 100)}%`, "percent"),
          ]),
          // No cost here (owner, 2026-12-28: "remove the estimated cost box from the top"): the Swap Route part below shows the live quote's.
        ],
      }),
    },
  };
}
