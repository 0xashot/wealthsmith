/**
 * End-to-End gallery scenarios — the ONLY place in the gallery that exercises the
 * real pipeline instead of a preset.
 *
 * Every other tab hands SuggestionReviewModal a `swapAction` built by hand
 * (swapQuoteTestingFixtures.GALLERY_MODAL_PRESETS). That proves the route section
 * RENDERS given a readiness; it cannot prove anything ever produces one. The
 * Step-23C route comparison shipped broken for exactly that reason:
 * `deriveRailSwapActions` compared cards against the ENGINE's category names,
 * which a card never carries, so it returned {} for every real rail while the
 * gallery and all 8225 fixture checks looked healthy.
 *
 * These scenarios run positions → deriveRailSuggestions → engine → toSuggestionCard
 * → deriveRailSwapActions and render the production rail component, so Review opens
 * with the readiness the app itself derived. If that derivation breaks again, this
 * tab goes empty.
 *
 * Offline and deterministic: sample positions, the canonical demo goal, a pinned
 * snapshot time, and the demo swap-quote fetcher. No wallet, no provider call.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { buildDemoContributionRail, DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { markSolBoughtInApp, markSolSwapSent } from "../suggestions/contributionSchedule";
import type { SavedGoal } from "../types/goal";
import { demoSwapQuoteFetcher } from "../suggestions/swapQuote/demoSwapQuote";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function sol(uiAmount: number): WalletPosition {
  return {
    id: "e2e-sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana",
    uiAmount, decimals: 9, amount: String(Math.round(uiAmount * 1e9)),
    priceUsd: 150, valueUsd: uiAmount * 150, detection: "direct_wallet_balance",
  } as unknown as WalletPosition;
}

function usdc(uiAmount: number): WalletPosition {
  return {
    id: "e2e-usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin",
    mint: USDC_MINT, uiAmount, decimals: 6, amount: String(Math.round(uiAmount * 1e6)),
    priceUsd: 1, valueUsd: uiAmount, detection: "direct_wallet_balance",
  } as unknown as WalletPosition;
}

/** BTC / ETH as the user adds them by hand under External Holdings — measurement only, never a wallet position. */
function manual(symbol: "BTC" | "ETH", uiAmount: number, priceUsd: number): WalletPosition {
  return {
    id: `e2e-manual-${symbol}`, source: "wallet", type: "token", symbol, name: symbol,
    uiAmount, decimals: 8, amount: String(uiAmount),
    priceUsd, valueUsd: uiAmount * priceUsd, detection: "manual_entry",
  } as unknown as WalletPosition;
}
const MANUAL_BTC_ETH = [manual("BTC", 2000 / 90000, 90000), manual("ETH", 2000 / 3000, 3000)];

/**
 * One contribution period taken through its states by the real pipeline. A wallet on its target with $1,200 of USDC
 * above the Safety Buffer and $300 of BTC added by hand: the period opens, BTC is raised by 0.002 BTC (valued then),
 * and — for "completed" — SOL is bought in the app and the wallet read shows it. The clock is the real one, so the
 * completed card's countdown is live.
 */
function dcaProgressRail(stage: "partial" | "confirming" | "completed"): RailSuggestions {
  const nowMs = Date.now();
  const btc = (uiAmount: number) => [manual("BTC", uiAmount, 90000)];
  const wallet = [sol(5400 / 150), usdc(4200)];
  const opened = buildDemoContributionRail(DEMO_GOAL, wallet, btc(300 / 90000), undefined, { nowMs, record: null });
  const partial = buildDemoContributionRail(DEMO_GOAL, wallet, btc(300 / 90000 + 0.002), undefined, { nowMs, record: opened.contributionPeriod?.record ?? null });
  const record = partial.contributionPeriod?.record ?? null;
  if (stage === "partial" || record == null) return partial;
  const solUsd = record.legs.find((l) => l.targetId === "sol")?.usd ?? 0;
  // The SOL purchase left the wallet and is not confirmed: the same wallet read, with the attempt on the record.
  if (stage === "confirming") {
    const sent = markSolSwapSent(record, { walletUsdcRawBefore: "4200000000", nowMs, usd: solUsd });
    return buildDemoContributionRail(DEMO_GOAL, wallet, btc(300 / 90000 + 0.002), undefined, { nowMs, record: sent });
  }
  const bought = markSolBoughtInApp(record, { walletUsdcRawBefore: "4200000000", nowMs, executedUsd: solUsd });
  return buildDemoContributionRail(DEMO_GOAL, [sol((5400 + solUsd) / 150), usdc(4200 - solUsd)], btc(300 / 90000 + 0.002), undefined, { nowMs, record: bought });
}

export interface EndToEndScenario {
  key: string;
  label: string;
  /** What the pipeline should produce, so an empty rail reads as a failure, not an empty state. */
  expectation: string;
  rail: RailSuggestions;
}

export const PENGU_MINT = "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv";
export const FARTCOIN_MINT = "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";
const FROZEN_MINT = "FRZNvQ7mXh3kJ2pLw8sT5yBn4cRd6eUa9gHiKoMzPq1x";
// The icons Jupiter's verified list gives these two mints (read 2026-11-26).
const PENGU_ICON = "https://static.datapi.jup.ag/token-icons/108a00de537962c1ee525997222af5639243507d92d4a7a116deb77226f7bf87.webp";
const FARTCOIN_ICON = "https://static.datapi.jup.ag/token-icons/9143de2479fd1d3cb732b764234b75fd68a505993b7ff091d20eace5147452d2.webp";

/** A wallet token the registry cannot name, carrying a Jupiter-verified MEME listing. */
function listedMeme(id: string, mint: string, symbol: string, name: string, uiAmount: number, priceUsd: number, iconUrl: string | null): WalletPosition {
  return {
    id, source: "wallet", type: "token", symbol: `${mint.slice(0, 4)}…${mint.slice(-4)}`, name: "Unknown token", mint,
    uiAmount, decimals: 6, amount: String(Math.round(uiAmount * 1e6)),
    priceUsd, valueUsd: uiAmount * priceUsd, detection: "direct_wallet_balance",
    listing: { symbol, name, iconUrl, meme: true, source: "jupiter_verified" },
  } as unknown as WalletPosition;
}

/** A non-core long-tail token, the input the Trim rule looks for. */
function tail(id: string, symbol: string, mint: string, uiAmount: number, priceUsd: number): WalletPosition {
  return {
    id, source: "wallet", type: "token", symbol, name: symbol, mint,
    uiAmount, decimals: 5, amount: String(Math.round(uiAmount * 1e5)),
    priceUsd, valueUsd: uiAmount * priceUsd, detection: "direct_wallet_balance",
  } as unknown as WalletPosition;
}

export const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
export const WIF_MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
/** A thinly traded token for the walkthrough: its sale is refused on price impact. */
export const MOBY_MINT = "Cy1GS2FqefgaMbi45UunrUzin1rfEmTUYnomddzBpump";

/**
 * Trim rails for the swap walkthrough's live simulation: the same near-target wallet the Trim
 * scenario below uses, holding one, or three, long-tail tokens. Built by the real pipeline; the
 * walkthrough supplies its own pretend quotes.
 */
export function buildTrimWalkthroughRail(tokens: "three" | "one" | "listed" | "frozen"): RailSuggestions {
  return buildDemoContributionRail(DEMO_GOAL, trimWalkthroughPositions(tokens));
}

/** The sample wallet behind a Trim walkthrough rail — also what its dashboard view (`&dash=1`) draws. */
export function trimWalkthroughPositions(tokens: "three" | "one" | "listed" | "frozen"): WalletPosition[] {
  return tokens === "one"
    ? [sol(8000 / 150), usdc(5748), tail("e2e-bonk", "BONK", BONK_MINT, 2000 / 0.00003, 0.00003)]
    : tokens === "listed"
      // Two meme coins OUTSIDE the approved list that Jupiter has verified and tagged meme, beside
      // BONK from the list. The engine still sees an address and "Unknown token" for the first two;
      // their identity, name and icon come from the listing (wallet/verifiedMemeIdentity.ts).
      ? [
          sol(8000 / 150),
          usdc(5748),
          tail("e2e-bonk", "BONK", BONK_MINT, 900 / 0.00003, 0.00003),
          listedMeme("e2e-pengu", PENGU_MINT, "PENGU", "Pudgy Penguins", 800 / 0.012, 0.012, PENGU_ICON),
          listedMeme("e2e-fart", FARTCOIN_MINT, "Fartcoin", "Fartcoin", 600 / 0.3, 0.3, FARTCOIN_ICON),
        ]
    : tokens === "frozen"
      // One token that can be sold and one Token-2022 token frozen in the wallet: it stays in the
      // list, greyed, with the reason — the total above still adds up.
      ? [
          sol(8000 / 150),
          usdc(5748),
          tail("e2e-bonk", "BONK", BONK_MINT, 1200 / 0.00003, 0.00003),
          tail("e2e-wif", "WIF", WIF_MINT, 800 / 3, 3),
          { ...tail("e2e-frzn", "FRZN", FROZEN_MINT, 300 / 2, 2), tokenProgram: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", transferabilityState: "frozen" } as unknown as WalletPosition,
        ]
    : [
        sol(8000 / 150),
        usdc(5748),
        tail("e2e-bonk", "BONK", BONK_MINT, 1200 / 0.00003, 0.00003),
        tail("e2e-wif", "WIF", WIF_MINT, 800 / 3, 3),
        tail("e2e-moby", "MOBY", MOBY_MINT, 300 / 0.002, 0.002),
      ];
}

/**
 * Risk `high` puts the buffer target at ONE month of expenses and no monthly
 * contribution means the allocation split never applies, which is the only way to
 * reach the single (unsplit) DCA card — see the note on the DCA scenario below.
 */
const HIGH_RISK_NO_CONTRIBUTION: SavedGoal = {
  ...DEMO_GOAL,
  risk_tolerance: "high",
  monthly_saving_goal: 0,
};

/**
 * Each scenario keeps enough stable value to fund its Safety Buffer target — the
 * Buffer Override returns the buffer suggestion ALONE while the buffer is short,
 * which would leave nothing here to review. The Rebalance ones are deliberately far
 * off target; the Trim and DCA ones sit NEAR target, because Rebalance suppresses
 * the lower-priority families when it applies.
 */
export const END_TO_END_SCENARIOS: EndToEndScenario[] = [
  {
    key: "e2e-stables-heavy",
    label: "Stable-heavy wallet — crypto below target",
    expectation: "Rebalance card with a ready USDC → SOL route",
    rail: { ...buildDemoContributionRail(DEMO_GOAL, [sol(6.67), usdc(20000)]), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  {
    key: "e2e-crypto-heavy",
    label: "Crypto-heavy wallet — crypto above target",
    expectation: "Rebalance card with a ready SOL → USDC route (0.1 SOL reserve kept)",
    rail: { ...buildDemoContributionRail(DEMO_GOAL, [sol(600), usdc(3500)]), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  {
    key: "e2e-trim",
    label: "Near target, holding non-core long-tail tokens",
    // The demo fetcher prices only USDC and WSOL (demoSwapQuote.demoPriceUsd), and a
    // non-core token is neither, so each leg lands on the unavailable view. That is the
    // fetcher having no offline price, not the derivation failing: what this scenario
    // proves is that a ready MULTI-LEG readiness was derived and the per-leg comparison
    // mounted. Expect "swap actions 1" above, and one section per token below.
    expectation: "Trim card with a ready 2-leg comparison (BONK, WIF); legs show the unavailable view — the demo fetcher prices only SOL/USDC",
    rail: {
      ...buildDemoContributionRail(DEMO_GOAL, [
        sol(8000 / 150),
        usdc(5748),
        tail("e2e-bonk", "BONK", BONK_MINT, 1200 / 0.00003, 0.00003),
        tail("e2e-wif", "WIF", WIF_MINT, 800 / 3, 3),
      ]),
      swapQuoteFetcher: demoSwapQuoteFetcher,
    },
  },
  {
    key: "e2e-dca",
    label: "Near target, excess SOL staged for gradual entry (no monthly contribution)",
    expectation: "DCA card with a ready route",
    rail: {
      ...buildDemoContributionRail(HIGH_RISK_NO_CONTRIBUTION, [sol(9200 / 150), usdc(5748)]),
      swapQuoteFetcher: demoSwapQuoteFetcher,
    },
  },
  // THE CONSOLIDATED DCA REVIEW (2026-12-07). A $1,000 monthly contribution against a $3,000 Safety Buffer, with BTC
  // and ETH added by hand. "Review" opens one review with a row and an action per asset; what differs between
  // the three is only how much USDC the wallet holds above the buffer.
  {
    key: "e2e-dca-review-short",
    label: "Consolidated DCA — $100 of USDC above the Safety Buffer",
    expectation: "Add USDC for Your Plan (Top Pick) then the DCA card. In Review: Swap USDC for SOL is shown but disabled with the missing amount, Buy USDC on Moonpay links to MoonPay, Record BTC Buy and Record ETH Buy work (with Undo)",
    rail: { ...buildDemoContributionRail(DEMO_GOAL, [sol(2200 / 150), usdc(3100)], MANUAL_BTC_ETH), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  {
    key: "e2e-dca-review-sol-funded",
    label: "Consolidated DCA — enough USDC for SOL, not for the USDC part",
    expectation: "In Review: Swap USDC for SOL opens the swap review with a ready USDC → SOL route; USDC still links to MoonPay; swap actions 1",
    rail: { ...buildDemoContributionRail(DEMO_GOAL, [sol(2200 / 150), usdc(3400)], MANUAL_BTC_ETH), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  {
    key: "e2e-dca-review-funded",
    label: "Consolidated DCA — enough USDC for everything",
    expectation: "PENDING. No Add USDC for Your Plan card; the card's button is Review. In it: Swap USDC for SOL is ready, BTC and ETH wait for an updated amount",
    rail: { ...buildDemoContributionRail(DEMO_GOAL, [sol(2200 / 150), usdc(4200)], MANUAL_BTC_ETH), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  // PROGRESS AND COMPLETION (2026-12-07). The same period, taken through its states by the real pipeline: opened,
  // then BTC raised by hand (partially completed), then SOL bought in the app as well (completed).
  {
    key: "e2e-dca-partial",
    label: "Consolidated DCA — partially completed (BTC updated, SOL still to buy)",
    expectation: "The DCA card shows invested and remaining amounts, a progress bar, BTC moved to the bottom with a green check, and the button reads Review",
    rail: { ...dcaProgressRail("partial"), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  {
    key: "e2e-dca-confirming",
    label: "Consolidated DCA — SOL purchase sent, not yet confirmed",
    expectation: "The DCA card stays (Review). In the review the SOL row says the purchase is being confirmed and Swap USDC for SOL is disabled — it cannot be sent twice; swap actions 0",
    rail: { ...dcaProgressRail("confirming"), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
  {
    key: "e2e-dca-completed",
    label: "Consolidated DCA — completed",
    expectation: "No DCA card. One compact card LAST in the feed: Monthly Investment Complete, the total invested, a live countdown to the next DCA, no button",
    rail: { ...dcaProgressRail("completed"), swapQuoteFetcher: demoSwapQuoteFetcher },
  },
];
