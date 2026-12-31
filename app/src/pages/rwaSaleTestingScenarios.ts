/**
 * rwaSaleTestingScenarios — the suggested gold sale (RWA target, stage 6) in every state: the wallets behind cases 22 to 27
 * of the internal /testing gallery tab "RWA Target", and behind the fixture checks SL-*
 * (suggestions/fixtures/goldSale.fixtures.ts). One list, so what the owner looks at and what is checked are the same.
 *
 * THE GOLD CLASS AND THE SALE'S SWITCH ARE OFF IN THE PRODUCT. Both are on here only inside `withGoldClass` /
 * `withGoldSaleSuggestion`, for one synchronous run of the real rail. Nothing here is quoted, saved, sent or signed.
 * SINCE 2026-12-30 THE THREE SWITCHES ARE ON IN THE PRODUCT (wallet/goldClass.ts, GOLD_TURN_ON_RECORD). The sale's switch is still set by
 * each run (`on`), and the PAXG PURCHASE button is forced off, as when these cases were drawn.
 *
 * Round fixture figures only (PAXG $3,600, SOL $150). THE COSTS ARE MADE UP to reach each state; they are not quotes. (The
 * quotes recorded on 2026-12-22 are replayed by fixture SL-2.) No real wallet address is in this file.
 */
import type { SavedGoal } from "../types/goal";
import type { WalletPosition } from "../wallet/walletPosition";
import { withGoldClass } from "../wallet/goldClass";
import { DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../suggestions/demoMarketConditions";
import { stepGoldSale, type GoldSaleQuoteAnswer, type GoldSaleRequest, type GoldSaleSizing } from "../suggestions/goldSaleSizing";
import { withGoldSaleSuggestion } from "../suggestions/swapQuote/goldSaleSwapRule";
import { withGoldPurchaseButton } from "../suggestions/swapQuote/goldPurchaseSwapRule";
import { deriveRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import { RWA_GALLERY_PRICED_AS_OF, rwaGalleryPaxg, rwaGallerySol as sol, rwaGalleryUsdc as usdc } from "./rwaTargetTestingScenarios";

/** Medium, 5 Years: the target is 4%. */
const GOAL: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
/** A PAXG row the wallet read found freely movable, as it finds the real token (fixture GC-7). */
const paxg = (tokens: number): WalletPosition[] => rwaGalleryPaxg(tokens).map((p) => ({ ...p, withdrawalState: "fully_withdrawable", liquidValueUsd: p.valueUsd ?? null }));

/** A made-up cost, in percent, for a sale of this many dollars. null: no answer. */
export type FixtureCost = (usd: number) => number | null;
/** Rises with size and passes 1% at about $5,333. */
const RISING: FixtureCost = (usd) => 0.52 + (usd / 1000) * 0.09;

export type RwaSaleStateKey = "full" | "limited" | "over_limit" | "no_quote" | "gold_first" | "gold_blocked_rebalance_shows";
export interface RwaSaleScenario { key: RwaSaleStateKey; label: string; when: string; goal: SavedGoal; positions: WalletPosition[]; cost: FixtureCost }

export const RWA_SALE_SCENARIOS: RwaSaleScenario[] = [
  { key: "full", label: "22 · Gold sale: fits in one go", goal: GOAL, positions: [sol(16470), usdc(9450), ...paxg(1)], cost: RISING,
    when: "SOL $16,470 + USDC $9,450 + 1 PAXG ($3,600) = $29,520. RWA is 12.2% against 4.0%. The sale down to the target is $2,419 and costs under 1%, so all of it is suggested. Press Review to see its figures (this page shows no Swap button; in the app the review ends in Swap, like every other swap)." },
  { key: "limited", label: "23 · Gold sale: limited by the 1% cost", goal: GOAL, positions: [sol(5400), usdc(4200), ...paxg(3)], cost: RISING,
    when: "SOL $5,400 + USDC $4,200 + 3 PAXG ($10,800) = $20,400. RWA is 52.9%. Down to the target would be about $9,984, which costs over 1%. The app suggests the largest amount that passed (this fixture's cost reaches 1% at about $5,333)." },
  { key: "over_limit", label: "24 · Gold sale: nothing within 1%", goal: GOAL, positions: [sol(16470), usdc(9450), ...paxg(1)], cost: () => 1.3,
    when: "The wallet of case 22, but even $50 would cost 1.3%. The card stays, greyed, and says why. On Track does not show." },
  { key: "no_quote", label: "25 · Gold sale: no quote", goal: GOAL, positions: [sol(16470), usdc(9450), ...paxg(1)], cost: () => null,
    when: "The wallet of case 22, but the quote server does not answer. The card stays, greyed, with another reason." },
  { key: "gold_first", label: "26 · Gold first: the other Rebalance waits", goal: GOAL, positions: [sol(28600), usdc(4920), ...paxg(1.8)], cost: RISING,
    when: "SOL $28,600 + USDC $4,920 + 1.8 PAXG ($6,480) = $40,000. RWA is 16.2% against 4.0%, and crypto 71.5% against 61.0%. RWA is further from its target, so only the gold sale shows; crypto and stablecoins are checked again after it." },
  { key: "gold_blocked_rebalance_shows", label: "27 · Gold cannot be sold: the other Rebalance shows", goal: GOAL, positions: [sol(14000), usdc(18400), ...paxg(1)], cost: () => 1.3,
    when: "SOL $14,000 + USDC $18,400 + 1 PAXG ($3,600) = $36,000. RWA is exactly 10%, crypto is far under its target too, and no sale passes the 1% limit. The gold card is greyed, and the usual \"USDC into SOL\" card shows, so it is not blocked for good." },
];

/** Answers every question `stepGoldSale` asks from a made-up cost. Returns the answer and the amounts asked (raw). */
export function sizeFromFixtureCost(request: GoldSaleRequest, cost: FixtureCost): { sizing: GoldSaleSizing; asked: string[] } {
  const answers: GoldSaleQuoteAnswer[] = [], asked: string[] = [];
  for (;;) {
    const next = stepGoldSale(request, answers);
    if ("done" in next) return { sizing: next.done, asked };
    asked.push(next.ask);
    const usd = (Number(next.ask) / 1e6) * request.priceUsd, pct = cost(usd);
    answers.push(pct === null ? { kind: "unanswered" } : pct > 1 ? { kind: "over" } : { kind: "within", costPct: pct, costUsd: (usd * pct) / 100, receiveUsdc: (usd * (1 - pct / 100)).toFixed(6) });
  }
}

/** The real rail with the sale switched on, and `sizing` as the host would hand it over (undefined: this host asks no quotes). */
export function runRailWithSale(goal: SavedGoal, positions: WalletPosition[], sizing: GoldSaleSizing | undefined, on = true): RailSuggestions {
  const asOf = RWA_GALLERY_PRICED_AS_OF;
  const data = withGoldClass(true, () => withGoldPurchaseButton(false, () => withGoldSaleSuggestion(on, () => deriveRailSuggestions({
    positions, pricedAsOf: asOf, goal, dataMode: "real_wallet", externalMeasurementPositions: [],
    marketConditionsCacheInput: buildDemoMarketCacheInput(asOf), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: asOf,
    ...(sizing ? { goldSaleSizing: sizing } : {}),
  }))));
  return { ...data, loading: false };
}

/** One case, the way the host runs it: the rail names the sale, it is sized, and the rail reads the answer. */
export function runRwaSaleRail(sc: Pick<RwaSaleScenario, "goal" | "positions" | "cost">): { rail: RailSuggestions; request: GoldSaleRequest | null; sizing: GoldSaleSizing | null; asked: string[] } {
  const request = runRailWithSale(sc.goal, sc.positions, undefined).goldSaleRequest ?? null;
  const sized = request ? sizeFromFixtureCost(request, sc.cost) : null;
  return { rail: runRailWithSale(sc.goal, sc.positions, sized?.sizing), request, sizing: sized?.sizing ?? null, asked: sized?.asked ?? [] };
}
