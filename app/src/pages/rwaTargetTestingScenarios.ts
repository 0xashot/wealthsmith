/**
 * rwaTargetTestingScenarios — the wallets behind the internal /testing gallery tab "RWA Target"
 * (/testing?tab=rwa_target), and behind the fixture checks RS-* (suggestions/fixtures/rwaSurfaces.fixtures.ts).
 * One list, so what the owner looks at and what the checks measure are the same wallets.
 *
 * THE GOLD CLASS IS OFF IN THE PRODUCT (wallet/goldClass.ts). Everything here is built inside `withGoldClass(true, …)`,
 * the scope that file provides for fixtures and the internal testing pages: the PAXG row is named and priced by the
 * wallet read's own steps, and the target summary comes from the real rail (`deriveRailSuggestions`), exactly as a
 * connected wallet's would with the switch on. Nothing here turns the switch on for the app.
 *
 * SINCE 2026-12-30 THE THREE SWITCHES ARE ON IN THE PRODUCT (wallet/goldClass.ts, GOLD_TURN_ON_RECORD). These cases are stages 1 to 4: they were drawn
 * while the suggested sale and the PAXG purchase had their own switches off ("10% or more: sale indicated, no card"). So the
 * rail is run with those two FORCED OFF, and each case still shows what its label says. With them on: the Sale and Plan cases.
 *
 * Round fixture figures only (PAXG $3,600, SOL $150) — not quotes. No real wallet address is in this file.
 */
import type { SavedGoal } from "../types/goal";
import type { WalletPosition } from "../wallet/walletPosition";
import { APPROVED_GOLD_MINT, withGoldClass } from "../wallet/goldClass";
import { applyPrice, toTokenPosition } from "../wallet/portfolioPositionDerivation";
import { DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../suggestions/demoMarketConditions";
import { deriveRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import { withGoldPurchaseButton } from "../suggestions/swapQuote/goldPurchaseSwapRule";
import { withGoldSaleSuggestion } from "../suggestions/swapQuote/goldSaleSwapRule";

export const RWA_GALLERY_PRICED_AS_OF = Date.parse("2026-12-07T10:00:00Z");
const PAXG_PRICE_USD = 3600;
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const sol = (usd: number): WalletPosition => ({ id: "rwa-gallery-sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", icon: "assets/icons/token/sol.svg", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance", apy: null });
const usdc = (usd: number): WalletPosition => ({ id: "rwa-gallery-usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", icon: "assets/icons/token/usdc.svg", mint: USDC_MINT, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance", apy: null });
/** A PAXG row as the wallet read builds it with the gold class on. `priced: false` = no price arrived. */
function paxg(tokens: number, priced = true): WalletPosition[] {
  return withGoldClass(true, () => {
    const row = toTokenPosition({ pubkey: "rwa-gallery-paxg", account: { data: { parsed: { info: { mint: APPROVED_GOLD_MINT, tokenAmount: { amount: String(Math.round(tokens * 1e6)), decimals: 6, uiAmount: tokens } } } } } } as never);
    if (!row) return [];
    return [priced ? applyPrice(row, new Map([[APPROVED_GOLD_MINT, { priceUsd: PAXG_PRICE_USD }]])) : row];
  });
}

/** The same rows, for the monthly-plan cases (rwaPlanTestingScenarios.ts). */
export { paxg as rwaGalleryPaxg, sol as rwaGallerySol, usdc as rwaGalleryUsdc };

/** Medium, 5 Years, Build Long-Term Wealth: the table cell is 4%. `rwa_opt_in: true` = he switched gold on himself. */
const NOT_SWITCHED_ON: SavedGoal = DEMO_GOAL;
const SWITCHED_ON: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
/** Low, 2 Years: half of 3% = 1.5% — the half share that must not read as "2%". */
const SWITCHED_ON_HALF_SHARE: SavedGoal = { ...DEMO_GOAL, risk_tolerance: "low", timeline: "2_years", rwa_opt_in: true };

export type RwaGalleryStateKey = "no_gold" | "gold_no_target" | "target_below" | "target_met" | "sale_line" | "unpriced" | "half_share" | "rebalance"
  | "on_no_gold_over" | "on_no_gold_short" | "under_with_rebalance" | "small_portfolio" | "just_under_sale_line";

export interface RwaGalleryScenario {
  key: RwaGalleryStateKey;
  label: string;
  /** What the owner should see, in plain words. */
  when: string;
  goal: SavedGoal;
  positions: WalletPosition[];
}

export const RWA_GALLERY_SCENARIOS: RwaGalleryScenario[] = [
  {
    key: "no_gold",
    label: "1 · No gold, gold never switched on",
    when: "SOL $16,470 + USDC $10,530. No RWA target. The card is the one a user without RWA has, and every user while gold is switched off: two rows on each side.",
    goal: NOT_SWITCHED_ON,
    positions: [sol(16470), usdc(10530)],
  },
  {
    key: "gold_no_target",
    label: "2 · PAXG held, no RWA target (gold never switched on)",
    when: "SOL $16,470 + USDC $9,450 + 0.3 PAXG ($1,080). Gold stage 1 as built: a third Current bar, a Recommended RWA row at $0.",
    goal: NOT_SWITCHED_ON,
    positions: [sol(16470), usdc(9450), ...paxg(0.3)],
  },
  {
    key: "target_below",
    label: "3 · RWA target 4%, RWA below target",
    when: "SOL $16,470 + USDC $9,990 + 0.15 PAXG ($540) = $27,000. RWA is 2.0% against 4.0%. Three rows on each side, one decimal in every hover. All three Recommended rows are shares of the whole (61.0 / 35.0 / 4.0), also while RWA is under its target (2026-12-28).",
    goal: SWITCHED_ON,
    positions: [sol(16470), usdc(9990), ...paxg(0.15)],
  },
  {
    key: "target_met",
    label: "4 · RWA target 4%, target met",
    when: "SOL $16,470 + USDC $9,450 + 0.3 PAXG ($1,080) = $27,000. RWA is exactly 4.0%: the target is reached, so crypto and stables are now measured over the whole portfolio. Hover any bar: Difference 0.0%.",
    goal: SWITCHED_ON,
    positions: [sol(16470), usdc(9450), ...paxg(0.3)],
  },
  {
    key: "sale_line",
    label: "5 · RWA target 4%, RWA at 10% or more",
    when: "SOL $16,470 + USDC $9,450 + 1 PAXG ($3,600) = $29,520. RWA is 12.2%: a gold sale is indicated inside the engine. Its card has its own switch, off here (cases 22 to 27 show it). On Track does not show.",
    goal: SWITCHED_ON,
    positions: [sol(16470), usdc(9450), ...paxg(1)],
  },
  {
    key: "unpriced",
    label: "6 · RWA target 4%, PAXG has no price",
    when: "SOL $16,470 + USDC $9,450 + 0.3 PAXG with no price. The Current RWA row shows no bar and no amount; a line under the bars says why. The Recommended RWA row stays. Crypto and Stables read as if the gold were not held.",
    goal: SWITCHED_ON,
    positions: [sol(16470), usdc(9450), ...paxg(0.3, false)],
  },
  {
    key: "half_share",
    label: "7 · A half share: RWA target 1.5% (Low risk, 2 Years)",
    when: "SOL $12,000 + USDC $14,676 + 0.09 PAXG ($324) = $27,000. RWA is 1.2% against 1.5%. Hover the RWA bars: the Difference reads 0.3%. Every row shows one decimal (Recommended 50.7 / 47.8 / 1.5).",
    goal: SWITCHED_ON_HALF_SHARE,
    positions: [sol(12000), usdc(14676), ...paxg(0.09)],
  },
  {
    key: "rebalance",
    label: "8 · RWA target 4%, with a Rebalance suggestion",
    when: "SOL $18,000 + USDC $23,400 + 1 PAXG ($3,600) = $45,000. RWA is 8.0%, above target, so everything is measured over the whole portfolio. Crypto is 40% against 61%. The Rebalance sentence and its review rows are shares of the whole portfolio, the same as the bars; the review has one more row, Current RWA allocation.",
    goal: SWITCHED_ON,
    positions: [sol(18000), usdc(23400), ...paxg(1)],
  },
  // ---- Added 2026-12-23 with the owner's answers to the review ----
  {
    key: "on_no_gold_over",
    label: "9 · RWA on, no PAXG yet: no Rebalance card appears (SOL $36,000 + USDC $14,000)",
    when: "Whether a Rebalance card shows is still decided as before RWA was switched on (72% against 63.5%: none). The bars count all three since 2026-12-28: Current 72.0 / 28.0 / 0.0, Recommended 61.0 / 35.0 / 4.0. Hover Crypto: Difference +11.0%.",
    goal: SWITCHED_ON,
    positions: [sol(36000), usdc(14000)],
  },
  {
    key: "on_no_gold_short",
    label: "10 · Gold switched on, no PAXG yet: the Rebalance card stays (SOL $26,000 + USDC $24,000)",
    when: "The card stays, with three-way figures since 2026-12-28: 52% against 61%, \"Swap $4,480 of USDC above your Safety Buffer into SOL\". Hover Crypto: Difference -9.0%.",
    goal: SWITCHED_ON,
    positions: [sol(26000), usdc(24000)],
  },
  {
    key: "under_with_rebalance",
    label: "11 · RWA under target with PAXG held, and a Rebalance suggestion",
    when: "SOL $26,000 + USDC $24,000 + 0.3 PAXG ($1,080) = $51,080. RWA is 2.1% against 4.0%. The Rebalance card and its review are shares of the whole $51,080 since 2026-12-28: 50.9% against 61%, $5,138, with a Current RWA allocation row (2.1%).",
    goal: SWITCHED_ON,
    positions: [sol(26000), usdc(24000), ...paxg(0.3)],
  },
  {
    key: "small_portfolio",
    label: "12 · Small portfolio: the plan stops at the card's figure",
    when: "SOL $1,856 + USDC $3,000 + 0.04 PAXG ($144) = $5,000, Safety Buffer $3,000. The card recommends RWA $123 (2.5%), not the plain 4% ($200). $144 is above $123, so the monthly plan may not buy more gold (shown under the card).",
    goal: SWITCHED_ON,
    positions: [sol(1856), usdc(3000), ...paxg(0.04)],
  },
  {
    key: "just_under_sale_line",
    label: "13 · RWA at 9.99%: shown as 9.9%, no sale",
    when: "SOL $18,000 + USDC $14,436 + 1 PAXG ($3,600) = $36,036. RWA is 9.99%: under the 10% line, so no sale is indicated, and the spoken summary says 9.9%, never 10%.",
    goal: SWITCHED_ON,
    positions: [sol(18000), usdc(14436), ...paxg(1)],
  },
];

/** The real rail on one scenario's wallet, with the gold class on (fixtures and the testing page only). */
export function runRwaGalleryRail(sc: RwaGalleryScenario): RailSuggestions {
  const data = withGoldClass(true, () => withGoldSaleSuggestion(false, () => withGoldPurchaseButton(false, () =>
    deriveRailSuggestions({
      positions: sc.positions,
      pricedAsOf: RWA_GALLERY_PRICED_AS_OF,
      goal: sc.goal,
      dataMode: "real_wallet",
      externalMeasurementPositions: [],
      marketConditionsCacheInput: buildDemoMarketCacheInput(RWA_GALLERY_PRICED_AS_OF),
      marketConditionsCacheState: DEMO_MARKET_CACHE_STATE,
      targetGeneratedAt: RWA_GALLERY_PRICED_AS_OF,
    }),
  )));
  return { ...data, loading: false };
}
