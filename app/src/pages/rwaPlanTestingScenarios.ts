/**
 * rwaPlanTestingScenarios — the monthly plan's PAXG part (RWA target, stage 5), in every state: the wallets and months
 * behind the last cases of the internal /testing gallery tab "RWA Target", and behind the fixture checks RP-*
 * (suggestions/fixtures/rwaPlan.fixtures.ts). One list, so what the owner looks at and what is checked are the same.
 *
 * THE GOLD CLASS AND THE PURCHASE BUTTON ARE OFF IN THE PRODUCT. Both are on here only inside `withGoldClass` /
 * `withGoldPurchaseButton`, for one synchronous run of the real rail. Nothing here is saved, sent or signed.
 * SINCE 2026-12-30 THE THREE SWITCHES ARE ON IN THE PRODUCT (wallet/goldClass.ts, GOLD_TURN_ON_RECORD). Each case still names its own
 * purchase button (on only where `purchaseButton` says so), and the suggested SALE is off unless the caller asks for it (`saleSuggestion`),
 * as when these cases were drawn.
 *
 * Round fixture figures only (PAXG $3,600, SOL $150) — not quotes. No real wallet address is in this file.
 */
import type { SavedGoal } from "../types/goal";
import type { WalletPosition } from "../wallet/walletPosition";
import { withGoldClass } from "../wallet/goldClass";
import { DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../suggestions/demoMarketConditions";
import type { OccasionalRequest } from "../suggestions/occasionalContribution";
import type { ContributionPeriodRecord } from "../suggestions/contributionSchedule";
import { withGoldPurchaseButton } from "../suggestions/swapQuote/goldPurchaseSwapRule";
import { withGoldSaleSuggestion } from "../suggestions/swapQuote/goldSaleSwapRule";
import { deriveRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import { rwaGalleryPaxg as paxg, rwaGallerySol as sol, rwaGalleryUsdc as usdc } from "./rwaTargetTestingScenarios";

/** Medium, 5 Years, $1,000 a month: 4% is $40 a month. */
const GOAL: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
const DEC = Date.parse("2026-12-07T10:00:00Z");

/** A finished month before this one, whose gold share was not spent: `addedUp` dollars wait for this month's. */
export function finishedNovember(addedUp: { beforeUsd: number; ownUsd: number }): ContributionPeriodRecord {
  const done = Date.parse("2026-11-03T10:00:00Z");
  return {
    schemaVersion: 1, status: "completed", periodId: "monthly:2026-11-01", frequency: "monthly",
    dueAtMs: Date.UTC(2026, 10, 1), nextDueAtMs: Date.UTC(2026, 11, 1), contributionUsd: 1000,
    legs: [{ targetId: "sol", usd: 1000, completedAtMs: done, completedBy: "in_app_swap", executedUsd: 1000 }],
    baseline: { walletUsdcRaw: "0", manualBtc: null, manualEth: null }, openedAtMs: done, goldPlan: { sharePct: 4, ...addedUp },
  };
}

export type RwaPlanStateKey = "adding_up" | "part_blocked" | "part_ready" | "purchase_limit" | "target_reached" | "small_portfolio_stop" | "unpriced" | "buffer_incomplete";

export interface RwaPlanScenario {
  key: RwaPlanStateKey;
  label: string;
  when: string;
  goal: SavedGoal;
  positions: WalletPosition[];
  /** What the host kept from before: last month's record, or none. */
  record: ContributionPeriodRecord | null;
  /** The purchase button's switch, on for this case; without it the case forces it off (it is on in the product since 2026-12-30). */
  purchaseButton?: boolean;
  /** The wallet read was incomplete. */
  walletReadPartial?: boolean;
  /** When the page learned the goal's "Include RWA" answer. */
  goalKnownAtMs?: number;
  /** BTC or ETH added by hand. */
  external?: WalletPosition[];
}

export const RWA_PLAN_SCENARIOS: RwaPlanScenario[] = [
  {
    key: "adding_up",
    label: "14 · Monthly plan: the PAXG share is adding up",
    when: "First month, $200, share 4% = $8. Under $10, so no PAXG row yet: the whole $200 splits as before.",
    goal: { ...GOAL, monthly_saving_goal: 200 }, positions: [sol(16470), usdc(14000)], record: null,
  },
  {
    key: "part_blocked",
    label: "15 · Monthly plan: a PAXG part, purchase not possible",
    when: "$40 waiting from before (set by hand on this page) + $40 = $80 of PAXG, off the top; the other $920 splits as before. The purchase button's switch is forced off for this case (it is on in the product since 2026-12-30), so it is disabled and \"Skip PAXG\" is beside it. Skip it here and the rest can close the month.",
    goal: GOAL, positions: [sol(16470), usdc(14000)], record: finishedNovember({ beforeUsd: 0, ownUsd: 40 }),
  },
  {
    key: "part_ready",
    label: "16 · Preview only: how the PAXG row looks once it can be bought",
    when: "The same month with the purchase button switched on for this preview. The button does nothing on this page: in the app it opens the swap review, like SOL's.",
    goal: GOAL, positions: [sol(16470), usdc(14000)], record: finishedNovember({ beforeUsd: 0, ownUsd: 40 }), purchaseButton: true,
  },
  {
    key: "purchase_limit",
    label: "17 · Monthly plan: the $500 limit",
    when: "Very High risk, $15,000 a month: 5% is $750, limited to $500 per purchase. The other $14,500 splits as before.",
    goal: { ...GOAL, risk_tolerance: "very_high", timeline: "10_plus_years", financial_goal: "retire_early", monthly_saving_goal: 15000 }, positions: [sol(80000), usdc(40000)], record: null,
  },
  {
    key: "target_reached",
    label: "18 · Monthly plan: RWA has reached the target",
    when: "SOL $16,470 + USDC $9,450 + 0.3 PAXG ($1,080): RWA is 4.0%. $80 has added up, and nothing is bought.",
    goal: GOAL, positions: [sol(16470), usdc(9450), ...paxg(0.3)], record: finishedNovember({ beforeUsd: 40, ownUsd: 40 }),
  },
  {
    key: "small_portfolio_stop",
    label: "19 · Monthly plan: a small portfolio stops at the card's figure",
    when: "SOL $1,856 + USDC $3,000 + 0.04 PAXG ($144) = $5,000. The card recommends $123, so nothing is bought, although $144 is under the plain 4% ($200).",
    goal: GOAL, positions: [sol(1856), usdc(3000), ...paxg(0.04)], record: finishedNovember({ beforeUsd: 40, ownUsd: 40 }),
  },
  {
    key: "unpriced",
    label: "20 · Monthly plan: PAXG has no price",
    when: "$80 has added up, but PAXG has no price this time: no PAXG row, and the $80 waits.",
    goal: GOAL, positions: [sol(16470), usdc(9450), ...paxg(0.15, false)], record: finishedNovember({ beforeUsd: 40, ownUsd: 40 }),
  },
  {
    key: "buffer_incomplete",
    label: "21 · Monthly plan: the Safety Buffer is incomplete",
    when: "SOL $16,470 + USDC $1,500 against a $3,000 Safety Buffer. No monthly plan and no PAXG; the $80 waits.",
    goal: GOAL, positions: [sol(16470), usdc(1500)], record: finishedNovember({ beforeUsd: 40, ownUsd: 40 }),
  },
];

/** The real rail for one case, on 7 December 2026, with `record` as the host would hand it over. */
export function runRwaPlanRail(sc: Pick<RwaPlanScenario, "goal" | "positions" | "purchaseButton" | "walletReadPartial" | "goalKnownAtMs" | "external">, record: ContributionPeriodRecord | null, nowMs: number = DEC, occasionalRequest?: OccasionalRequest, saleSuggestion = false): RailSuggestions {
  const data = withGoldClass(true, () => withGoldSaleSuggestion(saleSuggestion, () => withGoldPurchaseButton(sc.purchaseButton === true, () =>
    deriveRailSuggestions({
      positions: sc.positions, pricedAsOf: nowMs, goal: sc.goal, dataMode: "real_wallet", externalMeasurementPositions: sc.external ?? [],
      marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
      contributionSchedule: { nowMs, record, ...(occasionalRequest ? { occasionalRequest } : {}) },
      ...(sc.walletReadPartial ? { walletReadPartial: true } : {}),
      ...(sc.goalKnownAtMs != null ? { goalKnownAtMs: sc.goalKnownAtMs } : {}),
    }))));
  return { ...data, loading: false };
}
