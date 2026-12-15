/**
 * demoContributionScenario — Step 15H finalization. Routes the CANONICAL Demo profile + portfolio
 * through the SAME deterministic contribution pipeline (`deriveContributionSuggestion`, dataMode
 * `demo_fixture`) and maps the ready plan to the shared `SuggestionCardState` + review sections. The
 * canonical Demo is Safety-Buffer-incomplete, so the pipeline produces the plan-backed buffer plan;
 * the Demo dashboard enriches/replaces its existing buffer card with this (one buffer card, still Top
 * Pick), never a SOL DCA. Fixture data stays inside `demo_fixture` mode; this module imports NO
 * /testing scenarios and is never used by Real Wallet.
 *
 * Canonical Demo inputs (pinned — not changed here): goal Build Long-Term Wealth · Medium risk ·
 * 5-year horizon · income $4,000 · expenses $1,000 · saving goal $1,000 · Monthly; portfolio
 * SOL $5,500 · BONK $1,200 · USDC $800 (3-month buffer target $3,000 vs $800 eligible → incomplete).
 */
import type { ContributionPeriodRecord } from "./contributionSchedule";
import type { OccasionalRequest } from "./occasionalContribution";
import type { LiveMarketFigures } from "./marketData/marketDataContracts";
import type { WalletPosition } from "../wallet/walletPosition";
import type { SavedGoal } from "../types/goal";
import { deriveRailSuggestions, type RailSuggestions } from "./useRailSuggestions";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "./demoMarketConditions";

/** Fixed deterministic snapshot time so the Demo plan id is stable across rerenders. */
export const DEMO_PRICED_AS_OF = Date.UTC(2026, 6, 15, 0, 0, 0);

export const DEMO_POSITIONS: WalletPosition[] = [
  { id: "demo-sol", source: "wallet", type: "native", symbol: "SOL", amount: "0", detection: "direct_wallet_balance", valueUsd: 5500, priceUsd: 150 },
  { id: "demo-bonk", source: "wallet", type: "token", symbol: "BONK", name: "Bonk", amount: "0", detection: "direct_wallet_balance", valueUsd: 1200 },
  { id: "demo-usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", amount: "0", detection: "direct_wallet_balance", valueUsd: 800 },
];

export const DEMO_GOAL: SavedGoal = { financial_goal: "build_long_term_wealth", risk_tolerance: "medium", timeline: "5_years", contribution_frequency: "monthly", income_monthly: 4000, expenses_monthly: 1000, monthly_saving_goal: 1000 };

/**
 * Build the default-Demo suggestion rail by running the canonical Demo through the SAME shared engine
 * (`deriveRailSuggestions`, dataMode `demo_fixture`). The canonical Demo is Safety-Buffer-incomplete,
 * so the buffer override yields exactly one plan-backed Safety Buffer card (Top Pick) — no SOL DCA,
 * no duplicate buffer, no stable contribution. Rendered through the shared `RealWalletSuggestionsRail`
 * → shared card + shared review modal.
 */
export function buildDemoContributionRail(
  goal: SavedGoal = DEMO_GOAL,
  positions: WalletPosition[] = DEMO_POSITIONS,
  /** Manually added External Holdings — allocation MEASUREMENT only, exactly as
   *  the live rail receives them, so the Demo allocation card and the Demo
   *  Rebalance suggestion can never contradict each other. */
  externalMeasurementPositions?: WalletPosition[],
  /** Review surfaces only: the live market figures to build under (default: Demo's sample figures). */
  liveMarket?: LiveMarketFigures,
  /**
   * The Demo UI only (useDemoContributionRail): the DCA schedule and this period's record, so Demo's DCA behaves as a
   * connected wallet's does — one contribution per period, a completed part stays completed. Absent for every fixture
   * and review surface, which stay byte-identical and clock-free.
   */
  contributionSchedule?: { nowMs: number; record: ContributionPeriodRecord | null; occasionalRequest?: OccasionalRequest | null },
  /**
   * Review surfaces and fixtures only (2026-12-15): show the Orca exit card, which the recorded decision keeps hidden
   * until ORCA_EXECUTION_ENABLED is on in production. The Demo UI never passes it.
   */
  review?: { orcaExitCardEnabled?: boolean },
): RailSuggestions {
  // Step 22F (slice 7) — Demo consumes the SAME production five-factor target path via a DETERMINISTIC governed market
  // fixture (no real cache, no provider, no wall-clock). The canonical target + Market Conditions surface are derived,
  // not transitional.
  //
  // `goal`/`positions` default to the canonical DEMO_GOAL + DEMO_POSITIONS (so every fixture/no-arg caller is
  // byte-identical). The Demo UI passes the (editable) sample goal and the richer demo holdings so the Demo Dashboard +
  // Portfolio recompute exactly like the connected app. Snapshot time and market cache stay fixed for determinism.
  const data = deriveRailSuggestions({ positions, pricedAsOf: DEMO_PRICED_AS_OF, goal, dataMode: "demo_fixture", ...(externalMeasurementPositions?.length ? { externalMeasurementPositions } : {}), ...(liveMarket ? { liveMarket } : {}), ...(contributionSchedule ? { contributionSchedule } : {}), ...(review?.orcaExitCardEnabled !== undefined ? { orcaExitCardEnabled: review.orcaExitCardEnabled } : {}), marketConditionsCacheInput: buildDemoMarketCacheInput(DEMO_PRICED_AS_OF), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: DEMO_PRICED_AS_OF });
  return { ...data, loading: false };
}
