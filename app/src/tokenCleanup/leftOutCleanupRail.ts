/**
 * leftOutCleanupRail — the two Smith AI suggestions for tokens WealthSmith does NOT count (decided by Ashot 2026-12-02):
 *
 *   Sell  ("sell_left_out")  — the ones a live quote says can be sold for more than selling costs. Its own Trim-style
 *                              card: the same choose-and-sell steps as Trim, then ONE transaction closes every account
 *                              the sales emptied. The existing "Reduce Non-Core Exposure" Trim is untouched.
 *   Burn  ("burn_left_out")  — the rest: no market, no route, or worth less than selling costs. One card, one
 *                              transaction (burn + close), its own kill switch.
 *
 * PURE. Which token is which is decided elsewhere (the dispositions: a live quote per token, or Demo Mode's recorded
 * ones); this only builds the cards, the Sell card's review and swap legs, and the Burn card's review.
 *
 * NEVER: an NFT (0 decimals), a token with nothing in it, wrapped SOL or anything on our approved list — those are
 * counted, or may be worth what no market shows.
 */
import type { SuggestionCardState } from "../types/dashboard";
import type { SuggestionReviewDetails } from "../suggestions/engineTypes";
import type { SwapActionReadiness } from "../suggestions/swapQuote/swapQuoteContracts";
import { buildTrimSwapAction } from "../suggestions/swapQuote/swapActionContext";
import { TOKEN_REGISTRY, positionDisplaySymbol, type WalletPosition } from "../wallet/walletPosition";
import type { BurnReview } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import {
  BURN_CARD_DESCRIPTION, BURN_CARD_TITLE, BURN_REASON_NO_MARKET, BURN_REASON_NO_ROUTE, SELL_CARD_DESCRIPTION, SELL_CARD_TITLE,
  SELL_REVIEW_REASON, burnCardImpact, burnReasonWorthLess, sellCardImpact,
} from "../suggestions/tokenCleanup/tokenCleanupCopy";

export const SELL_LEFT_OUT_SUGGESTION_ID = "sell_left_out_tokens";
export const BURN_LEFT_OUT_SUGGESTION_ID = "burn_left_out_tokens";
/** A token account's usual rent, for the card's "Get ~X SOL back" before a plan states the exact figure. */
const TYPICAL_RENT_SOL = 0.00203928;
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
  if (p.mint === WSOL || TOKEN_REGISTRY[p.mint] != null) return false;
  if (!(typeof p.decimals === "number" && p.decimals > 0)) return false;
  return typeof p.amount === "string" && /^[0-9]+$/.test(p.amount) && BigInt(p.amount) > 0n;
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
  const burn = candidates.filter((p) => input.dispositions.get(p.mint as string)?.kind === "burn");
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
      const title = SELL_CARD_TITLE(sell.length);
      const description = SELL_CARD_DESCRIPTION(sell.length);
      out.cards.push({
        id: SELL_LEFT_OUT_SUGGESTION_ID, title, type: "sell_left_out", category: "portfolio_health", badge: "", is_top_pick: false,
        status: "active", actionability: "actionable", severity: "info", description, impact_text: sellCardImpact(total),
        accessibleCtaLabel: `${title}. ${description} Review.`,
        cta: { label: "Review", action: null, executes_transaction: false, requires_wallet_signature: false, completion_on_click: false },
      });
      out.swapActionById[SELL_LEFT_OUT_SUGGESTION_ID] = swap;
      out.reviewDetailsById[SELL_LEFT_OUT_SUGGESTION_ID] = {
        summary: { title, reason: SELL_REVIEW_REASON(sell.length), categoryLabel: "Portfolio health" },
        metrics: [],
        involvedAssets: sell.map((p, i) => ({
          symbol: positionDisplaySymbol(p), role: "long_tail_asset" as const, mint: p.mint as string,
          ...(p.uiAmount != null ? { amount: p.uiAmount } : {}),
          ...(expected[i] != null ? { valueUsd: expected[i] as number } : {}),
          ...(icon(p) ? { iconUrl: icon(p) as string } : {}),
          actionability: "transferable" as const,
        })),
        involvedPositions: [], calculations: [], guardrailSummary: { checked: [], notEvaluated: [], notApplicable: [] },
        limitations: [], safetyNotes: [], focusedLayout: true, hideGuardrails: true, sellLeftOut: true, ...(input.demo ? { demoCard: true } : {}),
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
  if (!isCleanupCandidate(p) || disposition?.kind !== "burn") return null;
  const rail = buildLeftOutCleanupRail({ leftOut: [p], dispositions: new Map([[p.mint as string, disposition]]), solPriceUsd, generatedAt: "", iconUrlFor: () => iconUrl });
  return Object.values(rail.burnReviewById)[0] ?? null;
}

/**
 * Add the Sell and Burn cards to a rail, AFTER the engine's own cards (they never become the Top Pick and never move
 * an engine card). A rail that is still loading is returned as it is.
 */
export function withLeftOutCleanup<R extends { cards: SuggestionCardState[]; reviewDetailsById: Record<string, SuggestionReviewDetails>; swapActionById?: Record<string, SwapActionReadiness>; burnReviewById?: Record<string, BurnReview>; available: boolean }>(
  rail: R,
  extra: LeftOutCleanupRail,
): R {
  if (extra.cards.length === 0) return rail;
  return {
    ...rail,
    cards: [...rail.cards, ...extra.cards],
    reviewDetailsById: { ...rail.reviewDetailsById, ...extra.reviewDetailsById },
    swapActionById: { ...(rail.swapActionById ?? {}), ...extra.swapActionById },
    burnReviewById: { ...(rail.burnReviewById ?? {}), ...extra.burnReviewById },
    available: true,
  };
}
