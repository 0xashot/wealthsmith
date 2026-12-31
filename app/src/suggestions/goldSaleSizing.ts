/**
 * goldSaleSizing — PURE. How much PAXG the app suggests selling (RWA target, stage 6, 2026-12-24).
 *
 * OWNER DECISIONS (Ashot, 2026-12-23): a sale is suggested only at RWA >= 10% of the portfolio ("C", tested on the exact
 * share: "Agree"); it sells down to the target, as far as the 1% cost limit allows ("Agree"); "no fixed size, cost limit
 * decides, 1% is ok". Unpriced PAXG: no sale ("agree on both"). A user with no RWA target: never ("A").
 * AMENDED 2026-12-25 (owner: "if rwa is off, let's tell user to sell his paxg" — RWA_OFF_SALE_RECORD): with RWA switched off
 * all of it is to be sold, at any share (`deriveGoldOffSaleRequest`). The 10% line is for users with an RWA target only.
 * AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD in wallet/goldClass.ts): with RWA switched off ANOTHER
 * asset with no price no longer holds that sale back — all the PAXG goes whatever the rest is worth. The request then says the
 * whole is not known (`wholeUnknown`), and nothing made from the whole is shown. With an RWA target nothing changed.
 *
 * Two steps. `deriveGoldSaleRequest` works out the full amount from the wallet. `stepGoldSale` then says which amount to
 * ask a live quote for next, or gives the answer. It asks nothing itself: the host asks (useGoldSaleSizing.ts), and the
 * fixtures and the gallery answer from recorded or fixture figures.
 *
 * PROPOSED, NEEDS OWNER APPROVAL:
 *   - WHICH TARGET: the Dashboard card's own Recommended RWA amount (buffer first), the figure his "Yes" made the plan stop
 *     at. On a large portfolio that is the plain table share; on a small one it is smaller, so slightly more is sold.
 *   - THE STEPPING, below; and that the smallest sale is the app's own $50 minimum.
 *   - No sale while the allocation cannot be measured (an unknown or stale value, a debt that cannot be read, an incomplete
 *     Safety Buffer). As for Rebalance. (PAXG that cannot be moved: AMENDED 2026-12-28, GOLD_SALE_CANNOT_MOVE_RECORD — the
 *     request says why, no quote is asked, and the card is greyed with that reason.)
 */
import { APPROVED_GOLD_TOKEN, deriveGoldValue, deriveRwaValue, goldHeldRaw, isGoldPosition } from "../wallet/goldClass";
import type { WalletPosition } from "../wallet/walletPosition";
import { MIN_SUGGESTION_AMOUNT_USD } from "./engineThresholds";
import type { RebalanceAssessment } from "./rebalanceAssessment";
import { usdToRaw } from "./swapQuote/swapAmountMath";
import type { SwapActionContext, SwapExclusionReason } from "./swapQuote/swapQuoteContracts";
import type { SwapQuoteClientResult } from "./swapQuote/swapQuoteClient";
import { SWAP_GOLD_SALE_COST_POLICY } from "./swapQuote/swapQuotePolicy";
import { isGoldSaleSuggestionEnabled } from "./swapQuote/goldSaleSwapRule";
import { SWAP_USDC } from "./swapQuote/swapActionContext";

/** What the wallet says: the sale down to the target, and the smallest one worth suggesting. Raw units (6 decimals). */
export interface GoldSaleRequest {
  /** The two amounts the quotes depend on. A sizing worked out for another key is not used. */
  key: string;
  fullRaw: string;
  minRaw: string;
  /** False: `fullRaw` is all that one token account holds, and selling it does not bring RWA down to the target (more PAXG elsewhere, or GLDx / XAUt0, which are never sold). */
  reachesTarget: boolean;
  priceUsd: number;
  /** What `currentRwaPct` is made of: all the RWA held — with RWA switched off, the PAXG alone, which the card names. */
  goldUsd: number;
  /** RWA switched off only: GLDx and XAUt0 held beside the PAXG. They stay, so the RWA share after the sale is not 0. */
  otherRwaUsd?: number;
  wholeUsd: number;
  /** Exact, not rounded for display. */
  currentRwaPct: number;
  targetRwaPct: number;
  /** RWA is switched off: everything goes, whatever its share. The card says so in its own words. */
  rwaOff?: true;
  /** The PAXG held cannot be sold, or it is not known to be sellable: nothing is quoted, and the card says why. */
  cannotMove?: GoldCannotMove;
  /**
   * RWA switched off only (owner, 2026-12-31): another asset has no price, so `wholeUsd` is too small by an amount nobody knows
   * and `currentRwaPct` too large. The sale itself is all the PAXG either way. No figure made from the whole may be shown.
   */
  wholeUnknown?: true;
}

/** `frozen`: by the issuer. `blocked`: anything else that is known to stop it. `unknown`: it could not be read. */
export type GoldCannotMove = "frozen" | "blocked" | "unknown";

export type GoldSaleSizing =
  | { forKey: string; outcome: "checking" }
  /** `amountRaw` is always an amount that was itself quoted, within the limit. `full`: it is the request's whole amount (which reaches the target only when the request says so: `reachesTarget`). */
  | { forKey: string; outcome: "ready"; amountRaw: string; full: boolean; /** The next larger amount was refused for its COST (not for want of a route, nor of an answer): only then may the card say so. */ limitedByCost?: true; costPct: number; costUsd: number; receiveUsdc: string }
  | { forKey: string; outcome: "none_within_limit" }
  | { forKey: string; outcome: "unavailable" }
  /** Never from a quote: the wallet read itself says so (`GoldSaleRequest.cannotMove`). */
  | { forKey: string; outcome: "cannot_move"; why: GoldCannotMove };

/** One quote's answer, as the sizing reads it. */
export type GoldSaleQuoteAnswer =
  | { kind: "within"; costPct: number; costUsd: number; receiveUsdc: string }
  /** Too costly, or no route this large (`noRoute`): a smaller amount may do. */
  | { kind: "over"; noRoute?: true }
  /** No answer about the price (server, provider, stale quote): says nothing about the size. */
  | { kind: "unanswered" };

/**
 * PROPOSED. At most this many quotes for one sizing: the quote server lets one caller ask 8 at once before it refuses
 * (server/swapQuote/rateLimit.ts, perCallerBurst). Fixture SL-9 holds the two together.
 */
export const GOLD_SALE_MAX_QUOTES = 8;

/** PURE. The sale this wallet calls for, or null: switched off, not indicated, not measurable, or under $50. */
export function deriveGoldSaleRequest(assessment: RebalanceAssessment, positions: readonly WalletPosition[]): GoldSaleRequest | null {
  if (!isGoldSaleSuggestionEnabled()) return null;
  const rwa = assessment.rwa;
  if (!rwa || !rwa.goldSaleIndicated || !rwa.goldPriced || rwa.rawRwaDeltaPct === null || rwa.recommendedRwaUsd === null || rwa.recommendedRwaPct === null) return null;
  if (assessment.calculationGate.status !== "allowed") return null;
  return saleRequest(positions, Math.max(0, rwa.goldValueUsd - rwa.recommendedRwaUsd), {
    goldUsd: rwa.goldValueUsd, wholeUsd: rwa.rwaShareOfUsd, currentRwaPct: rwa.rawRwaDeltaPct + rwa.targetRwaPct, targetRwaPct: rwa.recommendedRwaPct,
  });
}

/** What does not stop the sale of a user with RWA off: it depends on no target, and USDC only helps the Safety Buffer. PROPOSED. */
const NOT_A_REASON_WITH_RWA_OFF: readonly string[] = ["target_blocked", "target_unavailable", "target_unresolved", "no_allocatable_assets", "safety_buffer_incomplete", "safety_buffer_unresolved"];

/** The gate's word for a counted holding whose value is not known (an asset with no price). */
const UNKNOWN_VALUE_REASON = "unknown_asset_value";

/**
 * PURE. One of the sale's OWN two tokens is held with no value: the PAXG it sells, or the USDC it is paid in (the review counts
 * a USDC as a dollar, and the Safety Buffer is measured from it). By the exact mints.
 */
function saleTokenUnvalued(positions: readonly WalletPosition[]): boolean {
  return positions.some((p) => (p.mint === APPROVED_GOLD_TOKEN.mint || p.mint === SWAP_USDC.mint) && p.side !== "borrowed" && !(typeof p.valueUsd === "number" && Number.isFinite(p.valueUsd)));
}

/**
 * PURE. RWA IS SWITCHED OFF (the caller knows: a saved goal says so): the sale of all the PAXG held, from $50, at any share.
 * Still none when the portfolio cannot be measured for another reason (a debt that cannot be read, a stale or malformed value),
 * or the PAXG has no price.
 * AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD): ANOTHER asset with no price does not stop it. The
 * amount is all the PAXG, which depends on nothing else held; only the share of the portfolio does, and the request marks it
 * as not known (`wholeUnknown`). Not when the token with no value is the PAXG or the USDC itself: as before, none.
 */
export function deriveGoldOffSaleRequest(assessment: RebalanceAssessment, positions: readonly WalletPosition[]): GoldSaleRequest | null {
  if (!isGoldSaleSuggestionEnabled()) return null;
  const reasons = assessment.calculationGate.reasons.filter((r) => !NOT_A_REASON_WITH_RWA_OFF.includes(r));
  if (reasons.some((r) => r !== UNKNOWN_VALUE_REASON)) return null;
  const wholeUnknown = reasons.length > 0;
  if (wholeUnknown && saleTokenUnvalued(positions)) return null;
  const goldUsd = deriveGoldValue(positions);
  const wholeUsd = assessment.recognizedLiabilitiesUsd > 0 ? assessment.netWorthUsd : assessment.grossAssetValueUsd;
  if (!(goldUsd > 0) || !(wholeUsd > 0)) return null;
  const all = saleRequest(positions, null, { goldUsd, wholeUsd, currentRwaPct: (goldUsd / wholeUsd) * 100, targetRwaPct: 0 });
  const otherRwaUsd = Math.max(0, deriveRwaValue(positions) - goldUsd);
  return all && { ...all, rwaOff: true, ...(otherRwaUsd > 0 ? { otherRwaUsd } : {}), ...(wholeUnknown ? { wholeUnknown: true as const } : {}) };
}

/** PURE. Null: freely movable. A state nobody has read is unknown, never "movable" and never "frozen". */
function whyGoldCannotMove(p: WalletPosition): GoldCannotMove | null {
  if (p.withdrawalState === "fully_withdrawable") return null;
  if (p.transferabilityState === "frozen") return "frozen";
  return p.withdrawalState == null || p.withdrawalState === "unresolved" || p.withdrawalState === "stale" ? "unknown" : "blocked";
}

/** `sellUsd` null: everything. */
function saleRequest(positions: readonly WalletPosition[], sellUsd: number | null, shares: Pick<GoldSaleRequest, "goldUsd" | "wholeUsd" | "currentRwaPct" | "targetRwaPct">): GoldSaleRequest | null {
  // One token account is sold from: the largest PAXG row that the wallet read found freely movable. With none, the largest one
  // that is not: the sale is worked out all the same, only to say why it cannot be made.
  const row = positions
    .filter((p) => isGoldPosition(p) && /^[1-9][0-9]*$/.test(p.amount) && typeof p.priceUsd === "number" && p.priceUsd > 0)
    .sort((a, b) => Number(whyGoldCannotMove(a) !== null) - Number(whyGoldCannotMove(b) !== null) || (BigInt(b.amount) > BigInt(a.amount) ? 1 : -1))[0];
  if (!row) return null;
  const cannotMove = whyGoldCannotMove(row);
  const priceUsd = row.priceUsd as number;
  const decimals = APPROVED_GOLD_TOKEN.decimals;
  const toTarget = sellUsd === null ? goldHeldRaw(positions) : usdToRaw(sellUsd, priceUsd, decimals);
  const minimum = usdToRaw(MIN_SUGGESTION_AMOUNT_USD, priceUsd, decimals);
  if (toTarget === null || minimum === null) return null;
  const full = BigInt(toTarget) < BigInt(row.amount) ? BigInt(toTarget) : BigInt(row.amount);
  const min = BigInt(minimum) + 1n; // rounded up, so the smallest sale is never under $50
  if (full < min) return null;
  return {
    key: `${full}|${min}`, fullRaw: full.toString(), minRaw: min.toString(), reachesTarget: full === BigInt(toTarget), priceUsd,
    ...shares, ...(cannotMove ? { cannotMove } : {}),
  };
}

/**
 * PURE. THE STEPPING (PROPOSED, NEEDS OWNER APPROVAL). `answers` are the quotes so far, in the order they were asked.
 *   1. The full amount, down to the target. Within 1% -> that is the sale.
 *   2. Otherwise the smallest sale ($50). Over 1% too -> no sale can be suggested; two quotes, not eight.
 *   3. Otherwise search between the largest amount that passed and the smallest that did not, each time at the middle of
 *      the two (as a ratio), until GOLD_SALE_MAX_QUOTES are used. The answer is the largest amount that PASSED.
 * A quote that gives no answer in 1 or 2 ends as "unavailable"; in 3 the search stops with the best amount so far.
 * It assumes that a larger sale never costs a smaller percentage. If that is untrue it can miss a larger sale; it can never
 * suggest one over the limit, because the amount suggested was itself quoted.
 */
export function stepGoldSale(req: Pick<GoldSaleRequest, "key" | "fullRaw" | "minRaw">, answers: readonly GoldSaleQuoteAnswer[]): { ask: string } | { done: GoldSaleSizing } {
  const forKey = req.key;
  const ready = (amountRaw: string, a: Extract<GoldSaleQuoteAnswer, { kind: "within" }>, limitedByCost = false): { done: GoldSaleSizing } =>
    ({ done: { forKey, outcome: "ready", amountRaw, full: amountRaw === req.fullRaw, ...(limitedByCost ? { limitedByCost: true as const } : {}), costPct: a.costPct, costUsd: a.costUsd, receiveUsdc: a.receiveUsdc } });
  // The smallest sale did not pass: too costly — or nobody routes it at all, which is not a cost and must not be called one.
  const none = (a: Extract<GoldSaleQuoteAnswer, { kind: "over" }>): { done: GoldSaleSizing } => ({ done: { forKey, outcome: a.noRoute ? "unavailable" : "none_within_limit" } });
  const [first, second, ...rest] = answers;
  if (!first) return { ask: req.fullRaw };
  if (first.kind === "within") return ready(req.fullRaw, first);
  if (first.kind === "unanswered") return { done: { forKey, outcome: "unavailable" } };
  if (req.fullRaw === req.minRaw) return none(first);
  if (!second) return { ask: req.minRaw };
  if (second.kind === "over") return none(second);
  if (second.kind === "unanswered") return { done: { forKey, outcome: "unavailable" } };
  let passed = BigInt(req.minRaw), failed = BigInt(req.fullRaw), best = second, byCost = !first.noRoute;
  const middle = () => {
    const m = BigInt(Math.round(Math.sqrt(Number(passed) * Number(failed))));
    return m <= passed ? passed + 1n : m >= failed ? failed - 1n : m;
  };
  for (const a of rest) {
    if (a.kind === "unanswered") return ready(passed.toString(), best, byCost);
    const m = middle();
    if (a.kind === "within") { passed = m; best = a; } else { failed = m; byCost = !a.noRoute; }
  }
  return answers.length >= GOLD_SALE_MAX_QUOTES || failed - passed <= 1n ? ready(passed.toString(), best, byCost) : { ask: middle().toString() };
}

/** The suggested sale's id: its card, its card type and its swap. */
export const GOLD_SALE_ACTION_ID = "rwa_sale_to_target" as const;

/** The exact swap a quote is asked for — and, once sized, the one the review's Swap button opens (railSwapActions). */
export function goldSaleQuoteAction(amountRaw: string, generatedAt: string): SwapActionContext {
  const g = APPROVED_GOLD_TOKEN;
  return {
    actionId: GOLD_SALE_ACTION_ID, suggestionId: GOLD_SALE_ACTION_ID, suggestionCategory: SWAP_GOLD_SALE_COST_POLICY.category,
    legId: "rwa_sale_to_target:paxg_to_usdc", legIndex: 0, totalLegs: 1,
    inputAsset: { symbol: g.symbol, mint: g.mint, decimals: g.decimals }, outputAsset: SWAP_USDC,
    inputAmountRaw: amountRaw, inputAmountTokens: String(Number(amountRaw) / 10 ** g.decimals), inputAmountUsd: null,
    sourceAvailability: "wallet_transferable", generatedAt,
  };
}

/** Refusals that a smaller amount can cure. Everything else (timeout, stale, unreadable) says nothing about the size. */
const SIZE_REASONS: readonly SwapExclusionReason[] = ["price_impact_high", "estimated_cost_high", "liquidity_low"];

/** PURE. Read our server's comparison for `amountRaw`. The 1% is checked again here: a "selected" route over it is "over". */
export function readGoldSaleQuote(result: SwapQuoteClientResult, amountRaw: string): GoldSaleQuoteAnswer {
  if (!result.ok) return { kind: "unanswered" };
  const a = result.assessment;
  const route = a.selectedProviderId ? a.candidates.find((c) => c.providerId === a.selectedProviderId) : undefined;
  if (route) {
    const { estimatedTotalCostPct: costPct, estimatedTotalCostUsd: costUsd, expectedOutputTokens } = a;
    if (route.inputAmountRaw !== amountRaw || costPct === null || costUsd === null || expectedOutputTokens === null || route.priceImpactPct === null) return { kind: "unanswered" };
    const p = SWAP_GOLD_SALE_COST_POLICY;
    return costPct <= p.maxTotalCostPctInclusive && route.priceImpactPct < p.maxPriceImpactPctExclusive ? { kind: "within", costPct, costUsd, receiveUsdc: expectedOutputTokens } : { kind: "over" };
  }
  if (a.status !== "no_valid_route" || a.candidates.length === 0) return { kind: "unanswered" };
  const sized = a.candidates.filter((c) => c.exclusionReasons.length > 0 && c.exclusionReasons.every((r) => SIZE_REASONS.includes(r)));
  // A pool that is too small is not a cost, and must not be called one.
  if (sized.length > 0) return sized.some((c) => c.exclusionReasons.some((r) => r !== "liquidity_low")) ? { kind: "over" } : { kind: "over", noRoute: true };
  return a.candidates.every((c) => c.exclusionReasons.includes("no_route")) ? { kind: "over", noRoute: true } : { kind: "unanswered" };
}
