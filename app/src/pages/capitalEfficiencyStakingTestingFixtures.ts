/**
 * stakingTestingFixtures — Step 24A. Production-derived STAKING cards for the /testing gallery: SOL
 * staking (`deriveStakingSuggestion`). (The JUP staking cards were removed 2026-12-17 with the suggestion: JUP staking
 * did not pass vetting, jupStakingRubricV1Assessment.) Each fixture builds a canonical
 * `SuggestionEngineInputs` snapshot via the PRODUCTION adapter over deterministic, RPC-independent
 * positions + a funded Safety Buffer, then runs the PRODUCTION rule. The gallery renders the resulting
 * EngineSuggestion through the production SuggestionCard + SuggestionReviewModal — no hand-built card.
 *
 * The generic Capital Efficiency "Review Idle Assets" fixtures were RETIRED here (Step 24A): the rule no
 * longer exists, so there is no production card to derive. Only card-producing scenarios are included.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import type { SafetyBuffer } from "../wallet/walletSummary";
import { buildSuggestionEngineInputs } from "../suggestions/engineInputAdapter";
import { deriveStakingSuggestion } from "../suggestions/stakingSuggestion";
import type { EngineSuggestion } from "../suggestions/engineTypes";
import { DEMO_LIVE_MARKET_FIGURES } from "../suggestions/marketData/demoMarketFigures";

const GEN = 1_700_000_000_000;

/** A funded Safety Buffer literal (complete coverage) — the deployment precondition both rules require. */
function fundedBuffer(targetUsd = 3000): SafetyBuffer {
  return {
    stableUsd: targetUsd,
    targetUsd,
    targetMonths: 3,
    coveragePct: 100,
    monthsCovered: 3,
    fullyFunded: true,
    coverageState: "complete",
  };
}

/** Priced, truly-liquid native wallet SOL — the only source the SOL staking rule reviews. */
const liquidSol = (uiAmount: number, priceUsd = 150): WalletPosition => ({
  id: "sol",
  source: "wallet",
  type: "native",
  symbol: "SOL",
  name: "Solana",
  amount: String(Math.round(uiAmount * 1e9)),
  uiAmount,
  decimals: 9,
  detection: "direct_wallet_balance",
  priceUsd,
  valueUsd: uiAmount * priceUsd,
});

function inputs(positions: WalletPosition[], totalUsd: number) {
  return buildSuggestionEngineInputs({
    positions,
    pricedAsOf: GEN,
    value: { totalUsd, anyUnpriced: false },
    safetyBuffer: fundedBuffer(),
    // A review surface, never a connected wallet: sample market figures, like Demo. A real wallet's
    // figures come only from useMarketData.
    liveMarket: DEMO_LIVE_MARKET_FIGURES,
  });
}

export interface CategoryTestingFixture {
  id: string;
  label: string;
  card: EngineSuggestion | null;
}

/**
 * Staking — production cards over truly-liquid wallet SOL (`deriveStakingSuggestion`, fee reserve kept).
 */
export function getStakingTestingFixtures(): CategoryTestingFixture[] {
  return [
    {
      id: "staking_sol_modest",
      label: "1. SOL Staking — modest liquid SOL above the fee reserve",
      card: deriveStakingSuggestion(inputs([liquidSol(4)], 10_000), GEN),
    },
    {
      id: "staking_sol_large",
      label: "2. SOL Staking — larger liquid SOL balance",
      card: deriveStakingSuggestion(inputs([liquidSol(12.5)], 12_000), GEN),
    },
  ];
}
