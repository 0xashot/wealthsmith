/**
 * leftOutCleanupRail — the two Smith AI suggestions for tokens WealthSmith does NOT count (decided by Ashot 2026-12-02,
 * changed 2026-12-03):
 *
 *   Trim                     — the ones a live quote says can be sold for more than selling costs. They JOIN the
 *                              wallet's Trim ("Reduce Non-Core Exposure") — the same card, modal and flow; with no Trim
 *                              of its own, the wallet gets one in Trim's own wording ("sell_left_out"). Every Trim ends
 *                              with ONE transaction that closes the accounts its sales emptied.
 *   Burn  ("burn_left_out")  — the rest: no market, no route, or worth less than selling costs. One card, one
 *                              transaction (burn + close), its own kill switch.
 *
 * PURE. Which token is which is decided elsewhere (the dispositions: a live quote per token, or Demo Mode's recorded
 * ones); this only builds the cards, the Sell card's review and swap legs, and the Burn card's review.
 *
 * NEVER: an NFT (0 decimals), a token with nothing in it, wrapped SOL or anything on our approved list — those are
 * counted, or may be worth what no market shows.
 * PAXG (the gold mint): sold like any other left-out token while the gold class is off, never burned; out of both while
 * the class is on (isCleanupCandidate, isBurnCandidate).
 */
import { CONTRIBUTION_DCA_COMPLETED_CARD_TYPE } from "../suggestions/contributionSplitSuggestion";
import type { SuggestionCardState } from "../types/dashboard";
import type { SuggestionReviewDetails } from "../suggestions/engineTypes";
import type { SwapActionReadiness } from "../suggestions/swapQuote/swapQuoteContracts";
import { buildTrimSwapAction } from "../suggestions/swapQuote/swapActionContext";
import { lookupMint, positionDisplaySymbol, type WalletPosition } from "../wallet/walletPosition";
import { APPROVED_GOLD_MINT, isCountedRwaMint, isGoldOutOfCleanup } from "../wallet/goldClass";
import type { BurnReview } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import {
  BURN_CARD_DESCRIPTION, BURN_CARD_TITLE, BURN_REASON_NO_MARKET, BURN_REASON_NO_ROUTE, SELL_CARD_DESCRIPTION, SELL_CARD_TITLE,
  burnCardImpact, burnReasonWorthLess, sellCardImpact,
} from "../suggestions/tokenCleanup/tokenCleanupCopy";

export const SELL_LEFT_OUT_SUGGESTION_ID = "sell_left_out_tokens";
export const BURN_LEFT_OUT_SUGGESTION_ID = "burn_left_out_tokens";
/**
 * A token account's usual rent, for the card's "Get ~X SOL back" before a plan states the exact figure. Measured on
 * mainnet 2026-12-03 at 0.00148844 SOL per account → ~0.0015 (the same estimate the Burn review uses).
 */
const TYPICAL_RENT_SOL = 0.0015;
const WSOL = "So11111111111111111111111111111111111111112";

export type LeftOutDisposition =
  | { kind: "sell"; expectedUsd: number | null }
  | { kind: "burn"; reason: "no_market" | "no_route" | "worth_less"; valueUsd: number | null };

/** SOL's price as the read states it (value ÷ amount), for the dollar figures. Null when SOL is not priced. */
export function solPriceFromPositions(positions: readonly WalletPosition[]): number | null {
  const sol = positions.find((p) => p.type === "native" && p.symbol === "SOL");
  return sol && typeof sol.valueUsd === "number" && sol.uiAmount ? sol.valueUsd / sol.uiAmount : null;
}

/** A token that may be acted on at all: in the wallet, fungible, holding something, not on our list. */
export function isCleanupCandidate(p: WalletPosition): boolean {
  if (p.source !== "wallet" || p.type !== "token" || typeof p.mint !== "string") return false;
  // lookupMint is the approved list (it knows the gold mint only while the gold class is on). The gold mint (PAXG):
  //   class ON, or a row that arrives stamped gold — never cleaned up at all (owner, 2026-12-23, question 5: "Yes";
  //     fixtures GC-16, GC-23);
  //   class OFF — a candidate for the SALE only, as in production before the gold work (owner, 2026-12-29: "yes, let the
  //     Sell card offer PAXG while gold is off"; PAXG_SALE_AS_TODAY_RECORD). NEVER for Burn: isBurnCandidate below.
  // The switch itself is read in wallet/goldClass.ts (isGoldOutOfCleanup), never here (fixture GC-21).
  // GLDx and XAUt0, which the app never sells, only while the class is on (COUNTED_RWA_RECORD).
  if (isGoldOutOfCleanup(p)) return false;
  if (p.mint === WSOL || isCountedRwaMint(p.mint) || lookupMint(p.mint) != null) return false;
  if (!(typeof p.decimals === "number" && p.decimals > 0)) return false;
  return typeof p.amount === "string" && /^[0-9]+$/.test(p.amount) && BigInt(p.amount) > 0n;
}

/**
 * A token that may be offered for BURN: a clean-up candidate that is not the gold mint. PAXG is never burned, gold class
 * on or off (owner, 2026-12-23, question 5: "Yes"): when no sale is worth making it simply gets no suggestion.
 */
export function isBurnCandidate(p: WalletPosition): boolean {
  return isCleanupCandidate(p) && p.mint !== APPROVED_GOLD_MINT;
}

/**
 * The one action a left-out token's drawer offers, from its disposition: "sell", "burn", or null (no button). Never
 * "burn" for a token that may not be burned, whatever the disposition says.
 */
export function leftOutDrawerAction(p: WalletPosition, disposition: LeftOutDisposition | undefined): "sell" | "burn" | null {
  if (disposition == null || !isCleanupCandidate(p)) return null;
  if (disposition.kind === "sell") return "sell";
  return isBurnCandidate(p) ? "burn" : null;
}

/**
 * The Burn card's id names exactly what it burns (each token and amount). A Burn has no read time of its own, so the
 * rail — which hides a card it just acted on until that card changes — sees a different set as a different card.
 */
export function burnCardId(burn: readonly WalletPosition[]): string {
  let h = 5381;
  for (const ch of burn.map((p) => `${p.mint}:${p.amount}`).join("|")) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return `${BURN_LEFT_OUT_SUGGESTION_ID}:${h.toString(36)}`;
}

const usdText = (usd: number | null): string => (usd == null ? "" : usd < 0.01 ? "<$0.01" : `$${usd.toFixed(2)}`);
const amountText = (p: WalletPosition): string => `${(p.uiAmount ?? 0).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${positionDisplaySymbol(p)}`;

export interface LeftOutCleanupRail {
  cards: SuggestionCardState[];
  reviewDetailsById: Record<string, SuggestionReviewDetails>;
  swapActionById: Record<string, SwapActionReadiness>;
  burnReviewById: Record<string, BurnReview>;
}

export function buildLeftOutCleanupRail(input: {
  leftOut: readonly WalletPosition[];
  dispositions: ReadonlyMap<string, LeftOutDisposition>;
  solPriceUsd: number | null;
  generatedAt: string;
  iconUrlFor?: (p: WalletPosition) => string | null;
  /** Demo Mode's cards: their reviews never ask a server or a wallet. */
  demo?: boolean;
}): LeftOutCleanupRail {
  const out: LeftOutCleanupRail = { cards: [], reviewDetailsById: {}, swapActionById: {}, burnReviewById: {} };
  const candidates = input.leftOut.filter(isCleanupCandidate);
  const sell = candidates.filter((p) => input.dispositions.get(p.mint as string)?.kind === "sell");
  const burn = candidates.filter((p) => isBurnCandidate(p) && input.dispositions.get(p.mint as string)?.kind === "burn");
  const icon = (p: WalletPosition) => input.iconUrlFor?.(p) ?? p.listing?.iconUrl ?? null;

  if (sell.length > 0) {
    const expected = sell.map((p) => { const d = input.dispositions.get(p.mint as string); return d?.kind === "sell" ? d.expectedUsd : null; });
    const total = expected.every((v): v is number => v != null) ? expected.reduce((s, v) => s + v, 0) : null;
    const swap = buildTrimSwapAction({
      actionId: SELL_LEFT_OUT_SUGGESTION_ID,
      suggestionId: SELL_LEFT_OUT_SUGGESTION_ID,
      generatedAt: input.generatedAt,
      holdings: sell.map((p, i) => ({
        holdingId: p.id, mint: p.mint as string, decimals: p.decimals as number, rawBalance: p.amount as string, uiAmount: p.uiAmount ?? null,
        recognizedValueUsd: expected[i] ?? null, symbol: positionDisplaySymbol(p),
        reviewEligibilityState: "eligible", actionabilityState: "transferable", coreAssetState: "non_core",
      })),
    });
    if (swap.status === "ready") {
      // Trim's own card, modal and flow (Ashot, 2026-12-03) — joined into the wallet's Trim when it has one
      // (withLeftOutCleanup); on its own otherwise.
      const first = positionDisplaySymbol(sell[0]);
      const totalText = total == null ? null : total < 0.01 ? "<$0.01" : `$${total.toFixed(2)}`;
      const title = SELL_CARD_TITLE(sell.length, first);
      const description = SELL_CARD_DESCRIPTION(sell.length, first, totalText);
      out.cards.push({
        id: SELL_LEFT_OUT_SUGGESTION_ID, title, type: "sell_left_out", category: "portfolio_health", badge: "", is_top_pick: false,
        status: "active", actionability: "actionable", severity: "info", description, impact_text: sellCardImpact(sell.length, first, totalText),
        accessibleCtaLabel: `${title}. ${description} Review.`,
        cta: { label: "Review", action: null, executes_transaction: false, requires_wallet_signature: false, completion_on_click: false },
      });
      out.swapActionById[SELL_LEFT_OUT_SUGGESTION_ID] = swap;
      out.reviewDetailsById[SELL_LEFT_OUT_SUGGESTION_ID] = {
        summary: { title, reason: description, categoryLabel: "Portfolio health" },
        metrics: [],
        // The rows Trim's Involved assets table shows. No portfolio share: these tokens are not in the totals ("—").
        involvedAssets: sell.map((p, i) => ({
          symbol: positionDisplaySymbol(p), role: "long_tail_asset" as const, mint: p.mint as string,
          ...(p.uiAmount != null ? { amount: p.uiAmount } : {}),
          ...(expected[i] != null ? { valueUsd: expected[i] as number } : {}),
          ...(icon(p) ? { iconUrl: icon(p) as string } : {}),
          actionability: "transferable" as const,
        })),
        involvedPositions: [], calculations: [], guardrailSummary: { checked: [], notEvaluated: [], notApplicable: [] },
        limitations: [], safetyNotes: [], ...(input.demo ? { demoCard: true } : {}),
      };
    }
  }

  if (burn.length > 0) {
    const burnId = burnCardId(burn);
    const title = BURN_CARD_TITLE(burn.length);
    const description = BURN_CARD_DESCRIPTION(burn.length);
    out.cards.push({
      id: burnId, title, type: "burn_left_out", category: "portfolio_health", badge: "", is_top_pick: false,
      status: "active", actionability: "actionable", severity: "info", description,
      impact_text: burnCardImpact((TYPICAL_RENT_SOL * Math.min(burn.length, 8)).toFixed(4)),
      accessibleCtaLabel: `${title}. ${description} Review.`,
      cta: { label: "Review", action: null, executes_transaction: false, requires_wallet_signature: false, completion_on_click: false },
    });
    out.burnReviewById[burnId] = {
      id: burnId,
      solPriceUsd: input.solPriceUsd,
      ...(input.demo ? { demo: true } : {}),
      tokens: burn.map((p) => {
        const d = input.dispositions.get(p.mint as string);
        const reasonText = d?.kind !== "burn" ? BURN_REASON_NO_MARKET
          : d.reason === "no_market" ? BURN_REASON_NO_MARKET
          : d.reason === "no_route" ? BURN_REASON_NO_ROUTE
          : burnReasonWorthLess(usdText(d.valueUsd) || "<$0.01");
        return { mint: p.mint as string, symbol: positionDisplaySymbol(p), iconUrl: icon(p), amountText: amountText(p), amountRaw: p.amount as string, decimals: p.decimals as number, reasonText };
      }),
    };
  }
  return out;
}

/** One token's own review, for the Burn button in its drawer. */
export function burnReviewForToken(p: WalletPosition, disposition: LeftOutDisposition | undefined, solPriceUsd: number | null, iconUrl: string | null): BurnReview | null {
  if (!isBurnCandidate(p) || disposition?.kind !== "burn") return null;
  const rail = buildLeftOutCleanupRail({ leftOut: [p], dispositions: new Map([[p.mint as string, disposition]]), solPriceUsd, generatedAt: "", iconUrlFor: () => iconUrl });
  return Object.values(rail.burnReviewById)[0] ?? null;
}

/**
 * Add the Trim and Burn cards to a rail, AFTER the engine's own cards (they never become the Top Pick and never move
 * an engine card). When the rail already has a Trim, the uncounted tokens worth selling JOIN it — its Involved assets
 * rows and its swaps, the same modal and flow (Ashot, 2026-12-03) — instead of a second Trim card.
 */
export function withLeftOutCleanup<R extends { cards: SuggestionCardState[]; reviewDetailsById: Record<string, SuggestionReviewDetails>; swapActionById?: Record<string, SwapActionReadiness>; burnReviewById?: Record<string, BurnReview>; available: boolean }>(
  rail: R,
  extra: LeftOutCleanupRail,
): R {
  if (extra.cards.length === 0) return rail;
  const reviewDetailsById = { ...rail.reviewDetailsById };
  const swapActionById = { ...(rail.swapActionById ?? {}) };
  let added = extra.cards;
  const trim = rail.cards.find((c) => c.type === "trim_long_tail");
  const sellDetails = extra.reviewDetailsById[SELL_LEFT_OUT_SUGGESTION_ID];
  const sellSwap = extra.swapActionById[SELL_LEFT_OUT_SUGGESTION_ID];
  const trimDetails = trim ? reviewDetailsById[trim.id] : undefined;
  if (trim && trimDetails && !trimDetails.hideSwapRoute && sellDetails && sellSwap?.status === "ready") {
    const existing = swapActionById[trim.id];
    const base = existing?.status === "ready" ? existing.legs : [];
    // The Trim's own read time stays its stamp; the joined legs take its id, so they are its legs.
    const generatedAt = base[0]?.generatedAt ?? sellSwap.legs[0]?.generatedAt ?? "";
    const joined = sellSwap.legs.map((l, i) => ({
      ...l, actionId: trim.id, suggestionId: trim.id, legId: `${trim.id}:${l.legId.slice(SELL_LEFT_OUT_SUGGESTION_ID.length + 1)}`,
      legIndex: base.length + i, generatedAt,
    }));
    const total = base.length + joined.length;
    swapActionById[trim.id] = { status: "ready", legs: [...base, ...joined].map((l) => ({ ...l, totalLegs: total })) };
    reviewDetailsById[trim.id] = { ...trimDetails, involvedAssets: [...trimDetails.involvedAssets, ...sellDetails.involvedAssets] };
    added = extra.cards.filter((c) => c.id !== SELL_LEFT_OUT_SUGGESTION_ID);
  } else {
    Object.assign(reviewDetailsById, extra.reviewDetailsById);
    Object.assign(swapActionById, extra.swapActionById);
  }
  if (added.length === 0 && rail.cards.length === 0) return rail;
  return {
    ...rail,
    // After the engine's cards — but the completed DCA's compact card stays LAST in the feed (2026-12-07).
    cards: [...rail.cards.filter((c) => c.type !== CONTRIBUTION_DCA_COMPLETED_CARD_TYPE), ...added, ...rail.cards.filter((c) => c.type === CONTRIBUTION_DCA_COMPLETED_CARD_TYPE)],
    reviewDetailsById,
    swapActionById,
    burnReviewById: { ...(rail.burnReviewById ?? {}), ...extra.burnReviewById },
    available: rail.available || added.length > 0,
  };
}
