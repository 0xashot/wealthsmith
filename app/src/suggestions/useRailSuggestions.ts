/**
 * useRailSuggestions — the SINGLE real-wallet Suggestion Engine entry point for
 * the UI. Both the Dashboard (DashboardBody) and the Portfolio
 * (RealWalletPortfolio) call this hook with their own already-read wallet data,
 * so Dashboard and Portfolio show identical deterministic suggestions for the
 * same wallet + saved goal — no per-page suggestion logic, ranking, Top Pick, or
 * ordering is duplicated.
 *
 * `deriveRailSuggestions` is the pure computation: from live positions +
 * pricedAsOf + savedGoal it derives the priced value, the RISK-BASED Safety
 * Buffer, and the bucket-level allocation (all via the existing approved
 * helpers), runs `runSuggestionEngine`, and maps the result with
 * `toSuggestionCards` — recalculating no pricing, buffer target, allocation
 * target, or Top Pick. The hook wraps it with a signature-gated lift so the
 * consuming page's setState only fires when a value-bearing display field
 * changes (never a render loop, never a stale amount).
 *
 * Never uses demo data — real-wallet positions only.
 */
import { useContext, useEffect, useRef, useState } from "react";
import type { WalletPosition } from "../wallet/walletPosition";
import type { SavedGoal } from "../types/goal";
import type { SuggestionCardState } from "../types/dashboard";
import type { SuggestionReviewDetails } from "./engineTypes";
import {
  deriveValueBreakdown,
  deriveSafetyBuffer,
  deriveStableValue,
} from "../wallet/walletSummary";
import { allocationBaseUsd, APPROVED_GOLD_TOKEN, goldHeldRaw, holdsUnvaluedCountedRwa, isGoldPosition, isUnpricedGold, userSwitchedGoldOn, withoutUnpricedGold } from "../wallet/goldClass";
import { computeContributionAllocationSplit, dcaEligibleGrowthTargetIds, type ContributionAllocationSplit } from "./contributionAllocationSplit";
import { decideGoldPart, goalOlderThanGoldPlan, goldAddedUpBefore, goldLeftOutForPrice, goldLeftOutWhy, goldPartAtLimit, goldPartBesideCrypto, goldPartKeepingCrypto, goldPartOffered, splitWithGoldPart, withGoldPlanMemory, type GoldPlanPart, type GoldPurchaseBlock } from "./goldPlanPolicy";
import { isGoldPurchaseButtonEnabled } from "./swapQuote/goldPurchaseSwapRule";
import { buildGetUsdcSuggestion, computeDcaUsdcFunding, dcaCanUseWalletUsdc, dcaCommittedUsd, walletUsdcAboveBufferUsd, type DcaUsdcFunding } from "./dcaUsdcFunding";
import {
  assessDcaEligibility, contributionAmountPerPeriodUsd, contributionCadenceWord, detectLegCompletions, withUsdcNotContributed, isOccasionalFrequency, goldPartSkipped, unskipGoldPart, goldSwapAttemptUsd, goldSwapAwaitingConfirmation, solLastFailed, goldLastFailed, goldLeftUnclear, goldSwapUnclear, inAppPurchaseUnsettled, skipGoldPart, type GoldPlanMemory, markLegCompleted, openContributionPeriod, contributionPeriodProgress, openLegs, pendingSwapSpendUsd, periodCompleted, periodNeedsReopening, periodAmountsFixed, periodSplitMoved, recordForPeriod, solSwapAttemptUsd, solSwapAwaitingConfirmation,
  type ContributionPeriod, type ContributionPeriodBaseline, type ContributionPeriodProgress, type ContributionPeriodRecord, type DcaBlocker,
} from "./contributionSchedule";
import { buildContributionSplitCards, buildDcaCompletedCard, CONTRIBUTION_DCA_CARD_ID, type ContributionLegPrices, type DcaCardProgress } from "./contributionSplitSuggestion";
import {
  cancelOccasionalContribution, followOccasionalWatermarkDown, isOccasionalRecord, occasionalActedOn, occasionalNewUsdcMoved, occasionalNewUsdcUsd, occasionalSourceOf, occasionalWatching, readBeforeOccasionalRecord,
  occasionalGoalAmountUsd, openOccasionalContribution, openOccasionalWatch, reopenedOccasional, settleFinishedOccasional, OCCASIONAL_MIN_CONTRIBUTION_USD, OCCASIONAL_NEXT_AFTER_MS, type OccasionalRequest,
} from "./occasionalContribution";
import { buildDcaGoldPurchaseReview, buildDcaReview, buildDcaSolPurchaseReview, dcaGoldPurchaseFunded, dcaSolPurchaseFunded, goldKeptPartsToSay, DCA_GOLD_ACTION_ID, DCA_SOL_ACTION_ID, type DcaReview } from "./dcaReview";
import { useSolPurchasesFollowed } from "./solPurchaseSent";
import { getSaleUsdc, markSaleUsdcCounted, saleUsdcSeen, useSaleUsdc } from "./saleUsdc";
import { goldSaleUnsettled, useGoldSaleSent } from "./goldSaleSent";
import { getContributionPeriodRecord, goalKnownAt, noteWalletReadAt, saveContributionPeriodRecord, saveDerivedContributionPeriodRecord, useContributionDueTick, useContributionPeriodReady, useContributionPeriodRecord, useOccasionalRequest } from "./contributionPeriodStore";
import { buildDcaSwapAction, SWAP_USDC, SWAP_WSOL } from "./swapQuote/swapActionContext";
import { LendExecutionSeamContext } from "../components/lend/lendExecutionSeam";
import { useLendWallet } from "../components/lend/useLendWallet";
import { getSafetyBufferTargetMonths } from "../wallet/safetyBufferTarget";
import { buildSuggestionEngineInputs } from "./engineInputAdapter";
import { runSuggestionEngine } from "./engine";
import { computePortfolioCompleteness, deriveCompletenessGates, type PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";
import { computeSafetyBufferCoverage } from "../wallet/safetyBufferCoverage";
import { deriveSafetyBufferAssessment, type SafetyBufferContributionPlanInput } from "./safetyBufferAssessment";
import { deriveBufferPositionReview } from "./bufferPositionVetting";
import { buildSafetyBufferCardFromAssessment, BUFFER_SUGGESTION_ID } from "./bufferSuggestion";
import { buildBufferMoveLendReview, buildBufferWithdrawLendReview, bufferMoveUsd, deriveBufferMoveAction, deriveBufferWithdrawAction } from "./lendExecution/bufferMove";
import { deriveRailSwapActions } from "./swapQuote/railSwapActions";
import type { SwapActionReadiness } from "./swapQuote/swapQuoteContracts";
import type { SwapQuoteFetcher } from "./swapQuote/swapQuoteClient";
import type { ContributionPlanSuggestion } from "./contributionIntegrationTypes";
import { deriveRebalanceAssessment, limitUsdcSourceToStablesAboveTarget, selectRebalanceUsdcSource, isRebalanceMaterial, isMaterialCryptoToStables, deriveNativeSolRebalanceSource, REBALANCE_NATIVE_SOL_RESERVE_POLICY, type RebalanceRwaMeasurement, type RebalanceTargetState } from "./rebalanceAssessment";
import type { CanonicalTargetAllocation } from "./canonicalTargetAllocation";
import { buildRebalanceCardFromAssessment, buildRebalanceUnpricedCard, rebalanceIfPricesWereKnown, rebalanceUnpricedReason } from "./rebalanceSuggestion";
import { deriveGoldOffSaleRequest, deriveGoldSaleRequest, type GoldSaleRequest, type GoldSaleSizing } from "./goldSaleSizing";
import { useGoldSellBlocked } from "./tokenCheck/useGoldSellBlocked";
import { useGoldPurchaseRefused } from "./goldPurchaseRefused";
import { buildGoldTopUpCard, goldTopUpSwapAction, decideGoldTopUp, GOLD_TOP_UP_SUGGESTION_ID } from "./goldTopUpSuggestion";
import { buildGoldSaleCard, GOLD_SALE_SUGGESTION_ID, goldSaleHoldsRebalance, goldSaleOutcome, rebalanceGoesFirst } from "./goldSaleSuggestion";
import { isGoldSaleSuggestionEnabled } from "./swapQuote/goldSaleSwapRule";
import { MIN_SUGGESTION_AMOUNT_USD } from "./engineThresholds";
import { useGoldSaleSizing } from "./useGoldSaleSizing";
import { deriveTrimAssessment } from "./trimAssessment";
import { buildTrimCardFromAssessment } from "./trimSuggestion";
import { derivePositionOptimizationAssessment } from "./positionOptimizationAssessment";
import { buildPositionOptimizationCardFromAssessment } from "./positionOptimizationSuggestion";
import { derivePortfolioAssetAccounting } from "../wallet/portfolioAssetAccounting";
import { toSuggestionCards } from "./toSuggestionCard";
import { deriveContributionSuggestion } from "./contributionProductInput";
import { deriveStableYieldPlanSuggestion } from "./stableYieldProductInput";
import { evaluateDirectLendingForRail, type RuntimeSuppressionReason } from "./directUsdcLendingRuntimeAdapter";
import { KLEND_DIRECT_USDC_IDENTITY, toRuntimeMarketInput, capacityCoversAmount, type KlendDirectUsdcMarketSnapshot } from "./klendDirectUsdcMarketData";
import { deriveDirectLendingDepositCapital, deriveDirectLendingSuitability, deriveUsdcAboveBufferUsd } from "./directUsdcLendingRailInputs";
import { aboveBufferRawFromUsd, walletUsdcOf } from "./lendExecution/lendAmountEntry";
import { buildLendDepositReview, buildLendWithdrawReview, depositAmountRawFromExcess, withdrawAmountRawFromSuggestion, type RailLendReview } from "./lendExecution/lendReviewModels";
import { kaminoWithdrawableRaw } from "./lendExecution/lendExecutionContracts";
import { stakeApyText, type RailStakeAction } from "./stakeExecution/stakeReviewModels";
import { TOKEN_CLEANUP_SUGGESTIONS_ENABLED, type BurnReview } from "./tokenCleanup/tokenCleanupContracts";
import { buildLeftOutCleanupRail, solPriceFromPositions, withLeftOutCleanup } from "../tokenCleanup/leftOutCleanupRail";
import { rebalanceWalletRead, type RebalanceWalletRead } from "./rebalanceSent";
import { useLeftOutDispositions } from "../tokenCleanup/leftOutDispositions";
import type { LiveMarketFigures } from "./marketData/marketDataContracts";
import { useMarketData } from "./marketData/useMarketData";
import { DEMO_LIVE_MARKET_FIGURES } from "./marketData/demoMarketFigures";
import { LEND_CARD_REVIEW_LABEL } from "../state/approvedCopy";
import type { StableYieldReviewPresentation } from "./yieldStrategyPlanPresentationTypes";
import { CANONICAL_CONTRIBUTION_PRICE_SOURCE_ID } from "./contributionPricePolicy";
import type { ContributionPlanReviewDetails } from "./contributionPlanReviewDetails";
import { buildRailTargetContext, type RailTargetContext, type MarketConditionsCacheState } from "./railTargetContext";
import { useMarketConditionsCache } from "./useMarketConditionsCache";

/** Engine cards + partial-pricing notice for the right rail (engine order). */
export interface RailSuggestionsData {
  cards: SuggestionCardState[];
  /**
   * Structured Review Details keyed by suggestion id (Step 10A/10B). The Review
   * modal renders these; cards themselves never carry them. Engine-owned.
   */
  reviewDetailsById: Record<string, SuggestionReviewDetails>;
  /**
   * Step 15H — plan-backed contribution review sections keyed by suggestion id. The shared review
   * modal renders these for a plan-backed card; other cards use `reviewDetailsById`. Engine-owned.
   */
  contributionReviewById: Record<string, ContributionPlanReviewDetails>;
  /**
   * Step 16H-D — plan-backed Stable Yield review presentations keyed by suggestion id. The shared
   * review modal renders these for a Stable Yield card; engine-owned, never recalculated in React.
   */
  stableYieldReviewById: Record<string, StableYieldReviewPresentation>;
  /**
   * Step 23C.1 — the exact, read-only `SwapActionReadiness` per card (Rebalance / Trim / eligible DCA), derived
   * from the production assessments via the Step-23A boundary adapters. The Review modal passes it to the
   * "Suggested route" section (fetched only when the modal opens). Cards with no swap have no entry. It NEVER
   * changes the financial suggestion. Absent for callers that don't derive it.
   */
  swapActionById?: Record<string, SwapActionReadiness>;
  /**
   * Step 23C.1 — an optional injected quote fetcher. Demo supplies a DETERMINISTIC sanitized fetcher (no live
   * providers); real wallet leaves it undefined so the modal uses the live `/api/swap-quote` client.
   */
  swapQuoteFetcher?: SwapQuoteFetcher;
  /**
   * The in-app Kamino deposit review per card (today: the direct USDC-lending card, real wallet only).
   * A card with an entry opens the deposit review — amount, APY, risk disclosure, then a confirm step
   * approved in the user's own wallet. A card without one stays review-only. Absent for callers that
   * don't derive it.
   */
  lendReviewById?: Record<string, RailLendReview>;
  /**
   * The in-app native stake per card (today: the SOL staking card when it suggests the approved
   * validator). A card with an entry keeps its own review, which then ends in Stake — for exactly this
   * amount — instead of a link out. Absent for callers that don't derive it.
   */
  stakeActionById?: Record<string, RailStakeAction>;
  /**
   * The Burn review per card (today: the Burn card for tokens we do not count — Long Tail hackathon). Added by
   * withLeftOutCleanup, never by the engine. Absent for callers that don't add it.
   */
  burnReviewById?: Record<string, BurnReview>;
  notice?: string;
  /** The wallet was read and no price came with it. Means something only once the read has finished. */
  pricesMissing?: boolean;
  /** True when the engine produced at least one card. */
  available: boolean;
  /**
   * Step 16H-S.3 — the exact machine-readable reason the Kamino Direct USDC-lending suggestion was
   * suppressed this run (null when it emitted). Internal diagnostic; never rendered as user copy and
   * never carries a score or threshold.
   */
  directLendingSuppression?: RuntimeSuppressionReason | null;
  /**
   * The wallet's USDC above the Safety Buffer, raw (6 decimals) — "0" when all of it is buffer money; null
   * when it cannot be sized. For the Portfolio row's Deposit (2026-12-04): the part of a typed amount beyond
   * this is Safety Buffer money, and the review says so. Real wallet only.
   */
  walletUsdcAboveBufferRaw?: string | null;
  /**
   * DCA scheduling (only when the caller supplied `contributionSchedule`): this period, the record the host should
   * now hold for it (opened on first sight, updated when the wallet shows an asset done; null when no period is
   * open), whether that differs from the record it passed in, and why no DCA card is shown, when none is.
   */
  contributionPeriod?: { period: ContributionPeriod | null; record: ContributionPeriodRecord | null; changed: boolean; blockers: DcaBlocker[]; progress: ContributionPeriodProgress | null };
  /** The USDC the Solana part of the shown DCA needs, what the wallet has for it, and the shortfall (dcaUsdcFunding). */
  dcaUsdcFunding?: DcaUsdcFunding;
  /**
   * The consolidated investment review behind "Review", keyed by the DCA card's id (dcaReview.ts): one row and
   * one action per asset. Rebuilt on every wallet read, so the open review always shows what is done — and, when the
   * contribution can no longer go ahead (the Safety Buffer check, made again), that it is on hold. Present while the
   * card shows AND, with a schedule, for as long as this period has a record (so a finished period reads as done).
   * The SOL purchase's own review and swap live under DCA_SOL_ACTION_ID in contributionReviewById / swapActionById.
   */
  dcaReviewById?: Record<string, DcaReview>;
  /** The wallet's own USDC on this read, raw (6 decimals) — what an in-app SOL purchase is recorded against. */
  dcaWalletUsdcRaw?: string;
  /** The wallet's PAXG on the same read, raw — only while the PAXG purchase can be opened. */
  dcaWalletPaxgRaw?: string;
  /**
   * The Kamino USDC lending position's in-app actions, for Review Yield Positions (2026-12-07) — the same Deposit /
   * Withdraw as the Portfolio row: the wallet's USDC and the part above the Safety Buffer (Deposit), what can be
   * withdrawn (null → Withdraw shown greyed), the sourced APY and USDC price. Real wallet with such a position only.
   */
  kaminoUsdcActions?: { walletUsdcRaw: string; aboveBufferRaw: string | null; positionRaw: string | null; apyPct: number | null; priceUsd: number | null };
  /**
   * Step 17H.1 — the canonical portfolio-completeness result, computed ONCE over the final merged
   * positions. The dashboard reads `blockingIssues`/`warnings`; Smith AI reads the dimension states. Never
   * recomputed by the UI. Optional so non-real-wallet callers omit it.
   */
  portfolioCompleteness?: PortfolioCompletenessResult;
  /**
   * Step 22F (slice 2) — the ONE shared canonical-target context per refresh (real-wallet only): the single
   * MarketConditionAssessment + five-factor TargetAllocationAssessment + canonical target-adapter result. NOT yet
   * consumed by any suggestion category, the dashboard, or the review modals — it is the seam that Slices 3–5 read.
   * Absent for Demo (which never loads the real cache) and for callers that pass no cache state.
   */
  targetContext?: RailTargetContext;
  /**
   * Step 22F (slice 5) — the MINIMUM safe canonical-target summary for the dashboard allocation display. It carries
   * the SAME shared target Rebalance + DCA consume, so the dashboard shows identical percentages. Never the raw
   * TargetAllocationAssessment, market cache, income/expenses, factor weights, or provider payload. Absent (undefined)
   * for callers with no target context (e.g. Demo/testing) so the dashboard keeps its existing display there.
   */
  targetSummary?: RailTargetSummary;
  /**
   * Step 22F (slice 6) — the minimum safe market-display summary for the dashboard Market Conditions surface.
   * Absent (undefined) for Demo/testing and callers with no target context.
   */
  marketSummary?: RailMarketSummary;
  /**
   * RWA TARGET (2026-12-23) — ONLY for a user with an RWA target: gold measured against its own target on this read
   * (its share of the whole portfolio; `currentRwaPct` null when PAXG has no price), and which base crypto and stables
   * were measured over (`base`). MEASUREMENT ONLY — it is no card and carries no sale amount (no gold sale is built). No product screen reads it:
   * the Dashboard card works its RWA row out from the wallet and the target summary (rwaAllocationCard.ts); only the
   * internal /testing gallery prints the sale flag. Absent for everyone else.
   */
  rwaMeasurement?: RebalanceRwaMeasurement;
  /** The gold sale the host is to size with live quotes (goldSaleSizing.ts). Only with the sale's own switch on (ON since 2026-12-30). */
  goldSaleRequest?: GoldSaleRequest;
  /** The PAXG this read found (sale switched on only): what a sale already sent is settled against (goldSaleSent). */
  goldSaleWallet?: { paxgRaw: string; readAtMs: number };
  /** The PAXG and USDC this read found (purchase switched on only): what a one-off PAXG purchase already sent is settled against (goldSaleSent). */
  goldTopUpWallet?: { paxgRaw: string; usdcRaw: string; readAtMs: number };
  /**
   * The saved goal's Method is Crypto Only and the PAXG sale is switched on (owner, 2026-12-30: "beside" — RWA_OFF_SALE_BESIDE_RECORD):
   * the PAXG sale and the crypto / stablecoin Rebalance card may show beside each other, so while one is on its way the
   * other's button waits (goldSaleSuggestion.besideHolds). From the saved goal alone, so it is there while the wallet is being read too. Absent with an RWA target.
   */
  goldSaleBesideRebalance?: boolean;
}

/** The minimum safe target fields the dashboard consumes (Step 22F slice 5). */
export interface RailTargetSummary {
  /** `full`/`degraded_market_excluded` carry percentages; `unavailable`/`blocked`/`unresolved`/`loading` do not. */
  state: RebalanceTargetState;
  targetCryptoPct: number | null;
  targetStablePct: number | null;
  /** True only for a degraded (market-excluded) target — drives the minimal renormalization disclosure. */
  marketExcluded: boolean;
  /**
   * OPTIONAL — only for a user with an RWA target (2026-12-23): the three shares of the WHOLE portfolio (they add up
   * to 100). `targetCryptoPct` / `targetStablePct` above stay the split of crypto + stables, which is what the
   * Dashboard card draws for everyone else. For these users the card reads THIS (stage 4, rwaAllocationCard.ts): three
   * Recommended rows, every one a share of the whole portfolio.
   */
  rwa?: { targetRwaPct: number; portfolioCryptoPct: number; portfolioStablePct: number };
}

export type RailMarketSummaryState = "loading" | "full" | "degraded" | "stale" | "unavailable" | "blocked";
/**
 * Step 22F (slice 6) — the MINIMUM safe market-display summary for the dashboard Market Conditions surface. Derived
 * ONCE from the already-shared MarketConditionAssessment + canonical target (no recompute of score/band/freshness/
 * target). Score/band/observedAt/attribution appear ONLY in the `full` state; every excluded/blocked/loading state
 * carries nulls so the UI never shows a stale score/band or a fake Neutral. Never the raw assessment/cache,
 * retrievedAt, validUntil, provider endpoint/payload, income/expenses, or an API key.
 */
export interface RailMarketSummary {
  state: RailMarketSummaryState;
  score: number | null;
  band: string | null;
  bandLabel: string | null;
  /** ISO — the approved observedAt, only in the `full` state (never retrievedAt/validUntil). */
  observedAt: string | null;
  sourceName: "CoinMarketCap" | null;
  scopeLabel: string | null;
  targetWeightPct: 10;
  marketIncluded: boolean;
  marketExcluded: boolean;
  marketAdjustmentVsProfileOnlyPct: number | null;
  targetConfidence: string | null;
}

/** Derive the safe market-display summary from the ONE shared target context (never recomputes anything). */
function deriveRailMarketSummary(ctx: RailTargetContext): RailMarketSummary {
  const mca = ctx.marketConditionAssessment;
  const ct = ctx.canonicalTargetAllocation;
  const confidence = ctx.targetAllocationAssessment.targetConfidence;
  let state: RailMarketSummaryState;
  if (ctx.targetLoadingState === "loading") state = "loading";
  else
    switch (mca.overallReadiness) {
      case "full": state = "full"; break;
      case "excluded_market_stale": state = "stale"; break;
      case "excluded_market_unavailable":
      case "excluded_market_failed": state = "degraded"; break;
      case "excluded_market_unapproved":
      case "blocked_invalid_score":
      case "blocked_methodology_mismatch": state = "blocked"; break;
      default: state = "unavailable"; // unresolved
    }
  const full = state === "full";
  return {
    state,
    score: full ? mca.score : null,
    band: full ? mca.band : null,
    bandLabel: full ? mca.displayBand : null,
    observedAt: full ? mca.observedAt : null,
    sourceName: full ? "CoinMarketCap" : null,
    scopeLabel: full ? "Broad crypto-market sentiment" : null,
    targetWeightPct: 10,
    marketIncluded: full,
    marketExcluded: state === "degraded" || state === "stale",
    marketAdjustmentVsProfileOnlyPct: full ? (ct?.marketAdjustmentVsProfileOnlyPct ?? null) : null,
    targetConfidence: confidence,
  };
}

/** The lifted rail payload (adds the live-read loading flag). */
export interface RailSuggestions extends RailSuggestionsData {
  loading: boolean;
  /**
   * Whose contribution period this rail's DCA belongs to (contributionPeriodStore): the connected wallet's address,
   * or Demo's own scope. Set by whoever keeps the record; the rail component records a landed SOL purchase under it
   * and never reads a wallet itself. Absent: there is no period to record on (fixtures, review surfaces).
   */
  dcaPeriodScope?: string;
  /** Whose PAXG sales are remembered (goldSaleSent). Unlike `dcaPeriodScope` it is there while the wallet is being read too. */
  goldSaleScope?: string;
  /** Whose one-off PAXG purchases are remembered (goldSaleSent), there while the wallet is being read too. */
  goldTopUpScope?: string;
  /** Whose sent Rebalance swaps this rail remembers (rebalanceSent): the connected wallet's address, during a wallet read too. */
  rebalanceScope?: string;
  /** The wallet's own SOL and USDC on the read this rail was built from — what a sent Rebalance swap is settled against. */
  rebalanceWallet?: RebalanceWalletRead;
}

/**
 * Step 21C — normalize a plan-backed BUFFER contribution suggestion into the assessment's contribution input.
 * Reads only the plan's SOURCE amount/cadence (never recomputes the buffer). Non-buffer suggestions → null.
 */
function normalizeBufferContributionPlan(
  sug: { category?: string; amount?: { valueUsd?: number } | null; contributionPlan?: { amountKind?: string; exactAmountUsd?: number; minimumAmountUsd?: number; maximumAmountUsd?: number; contributionFrequencyId?: string } } | null | undefined
): SafetyBufferContributionPlanInput | null {
  if (!sug || sug.category !== "buffer") return null;
  const p = sug.contributionPlan;
  const planned = typeof sug.amount?.valueUsd === "number" ? sug.amount.valueUsd : p?.exactAmountUsd ?? p?.maximumAmountUsd ?? null;
  return {
    planIsReady: true,
    planIsRange: p?.amountKind === "range",
    plannedContributionUsd: typeof planned === "number" ? planned : null,
    plannedContributionMinUsd: p?.minimumAmountUsd ?? null,
    plannedContributionMaxUsd: p?.maximumAmountUsd ?? null,
    cadence: p?.contributionFrequencyId ?? null,
  };
}

/**
 * Pure: live wallet data + saved goal → engine cards. All inputs are derived
 * here via the approved helpers; the engine recalculates nothing.
 */
export function deriveRailSuggestions(args: {
  positions: WalletPosition[];
  pricedAsOf?: number | null;
  goal?: SavedGoal | null;
  /**
   * Step 15H — data provenance. Defaults to `real_wallet` (the Dashboard/Portfolio path). The Demo
   * dashboard passes `demo_fixture` so the SAME shared engine runs against the canonical Demo state
   * with explicitly fixture-scoped price/liquidity classification.
   */
  dataMode?: "real_wallet" | "demo_fixture";
  /**
   * Step 16H-S.4 — optional LIVE Kamino Direct inputs supplied by the component layer (a hook that
   * reads the reserve via the existing RPC provider builds the snapshot; the deterministic excess
   * amount comes from the 16F eligible-capital snapshot; suitability from the user profile). When any
   * is absent the direct-lending adapter fail-closes and appends no card. The pure rail never fetches.
   */
  klendMarketSnapshot?: KlendDirectUsdcMarketSnapshot;
  directLendingExcessUsd?: number | null;
  directLendingSuitability?: { profileComplete: boolean; suitableForCategory: boolean; prohibitsDefiLending: boolean };
  /**
   * Step 22F (slice 2) — the published market-conditions cache read by the component-layer hook
   * (`useMarketConditionsCache`), passed in like `klendMarketSnapshot`. The pure rail NEVER fetches. When
   * `marketConditionsCacheState` is provided (real-wallet), the rail derives the ONE shared target context; when
   * absent (Demo / callers without the cache), no context is derived and behavior is byte-identical to before.
   */
  /**
   * Manually added External Holdings (BTC/ETH). They join the ALLOCATION
   * MEASUREMENT only — the Rebalance assessment below — so the dashboard's
   * "Current vs Recommended Allocation" card and the Rebalance suggestion always
   * agree about how much crypto the user holds. They are deliberately NOT added
   * to `positions`, so the Safety Buffer, completeness, the contribution/DCA
   * pipeline, and every funding-source selection keep reading the real connected
   * wallet alone. They can never become a Rebalance SOURCE (enforced inside
   * rebalanceAssessment by the `manual_entry` exclusion).
   */
  externalMeasurementPositions?: WalletPosition[];
  marketConditionsCacheInput?: unknown | null;
  marketConditionsCacheState?: MarketConditionsCacheState;
  targetGeneratedAt?: number;
  /**
   * Live market figures (staking rates, commission, epoch length), read by our server and already
   * checked for age by the hook that loaded them. The pure rail never fetches. Real-wallet with none
   * supplied → no card that needs a rate. Demo with none supplied uses Demo's own sample figures.
   */
  liveMarket?: LiveMarketFigures | null;
  /**
   * DCA SCHEDULING (2026-12-07). The host's clock and the contribution-period record it keeps for this wallet (null
   * when it has none). With it, DCA cards follow the schedule: only once the Safety Buffer is funded, an amount and a
   * frequency are set, the scheduled date has arrived and this period's contribution is not completed — and the
   * period's amounts come from the RECORD, so a refresh or a recalculation never produces a second set. The rail
   * answers with `contributionPeriod` for the host to save. ABSENT (Demo, review surfaces): the cards behave as
   * before the schedule existed — monthly plans only, shown whenever the other conditions hold.
   */
  contributionSchedule?: {
    nowMs: number; record: ContributionPeriodRecord | null;
    /** OCCASIONAL plans: what the user asked for since the record was last saved — to start a contribution, or to end the open one. */
    occasionalRequest?: OccasionalRequest | null;
    /** The SOL purchases of `record` (by `sentAtMs`) that the host follows by their signature (solPurchaseSent). Their own transaction says how they ended, never the balance. */
    solFollowedAtMs?: ReadonlyArray<number>;
  };
  /**
   * The wallet's period record is still being fetched from the host's server (contributionPeriodStore): NO DCA of any
   * kind is produced until it is — what another device already completed is not known yet, and must not be offered.
   */
  contributionPeriodPending?: boolean;
  /**
   * REVIEW SURFACES AND FIXTURES ONLY (2026-12-15): show the Orca exit card although the recorded decision keeps it
   * hidden until ORCA_EXECUTION_ENABLED is on in production (orcaExecutionDecision.exitCard.enabled). The hook below
   * and the Demo dashboard never pass it — absent, the record answers.
   */
  orcaExitCardEnabled?: boolean;
  /**
   * RWA target, stage 6: what the host's live quotes said about the suggested gold sale (useGoldSaleSizing.ts). Used only
   * when it was worked out for THIS read's `goldSaleRequest`; for another one the sale reads as still being checked.
   * ABSENT (Demo, the server's copy, fixtures): no sale is shown and nothing is held back.
   */
  goldSaleSizing?: GoldSaleSizing;
  /** Part of this wallet read failed, so a token that is missing may still be held. Read only by the PAXG part of the plan. */
  walletReadPartial?: boolean;
  /** …and the USDC is among what could not be read. */
  walletUsdcMissing?: boolean;
  /** The price of a holding entered by hand (BTC, ETH) is still being loaded: "no price" is not said yet. */
  externalPricesLoading?: boolean;
  /** CoinGecko says PAXG cannot be sold right now: it is not bought either (useGoldSellBlocked). */
  goldSellBlocked?: boolean;
  /** GLDx or XAUt0 is held with no value on this read, so the RWA share is not known: no PAXG is bought (holdsUnvaluedCountedRwa). */
  countedRwaUnvalued?: boolean;
  /**
   * Our quote server explicitly refused the PAXG purchase on this visit (goldPurchaseRefused.ts, 2026-12-30): PAXG then reads
   * exactly as with the purchase button switched off. The browser only: the server's copy of the rail never sets it.
   */
  goldPurchaseRefused?: boolean;
  /** When this page learned the user's present "Include RWA" answer (contributionPeriodStore.goalKnownAt). The app only. */
  goalKnownAtMs?: number;
}): RailSuggestionsData {
  const { pricedAsOf, goal, klendMarketSnapshot, directLendingExcessUsd, directLendingSuitability } = args;
  // GOLD WITH NO PRICE stops only the portfolio total (owner, 2026-12-23, question 4: "Yes" — wallet/goldClass.ts). Every
  // suggestion below is worked out from the positions WITHOUT it, so Rebalance and the monthly plan read as they would
  // if it were not held; the completeness result handed back for the total is worked out from the FULL list (see the
  // return). No unpriced gold (always, while the gold class is off) → `positions` is the very same array.
  const positions = withoutUnpricedGold(args.positions);
  const dataMode = args.dataMode ?? "real_wallet";
  // Step 22F (slice 7D) — the canonical target path is UNCONDITIONAL now (the transitional branch is deleted). This
  // flag governs only whether the rail EXPOSES the dashboard target/market SUMMARIES: real-wallet ALWAYS exposes them
  // (fail-closed unresolved when it has no cache), and Demo/testing expose them only when they supply a DETERMINISTIC
  // governed cache. Demo/testing WITHOUT a cache expose no summary (the dashboard keeps its existing display) yet still
  // fail closed on the target itself — there is no risk-only fallback in any mode.
  const canonicalSummaryEligible = dataMode === "real_wallet" || args.marketConditionsCacheState !== undefined;

  const value = deriveValueBreakdown(positions);

  // Step 21C — ONE canonical SafetyBufferCoverage per refresh, shared by the Safety Buffer summary, the
  // SafetyBufferAssessment, completeness, Rebalance, Trim, and Position Optimization. The risk-based target is
  // computed once; coverage is computed once against it (no second deriveSafetyBuffer reclassification).
  const bufferTargetMonths = getSafetyBufferTargetMonths(goal?.risk_tolerance);
  const monthlyExpensesUsd = goal?.expenses_monthly ?? null;
  const bufferTargetUsd =
    pricedAsOf != null && typeof monthlyExpensesUsd === "number" && monthlyExpensesUsd > 0 && typeof bufferTargetMonths === "number" && bufferTargetMonths > 0
      ? monthlyExpensesUsd * bufferTargetMonths
      : 0;
  const bufferCoverage = computeSafetyBufferCoverage(positions, bufferTargetUsd);
  // Risk-based Safety Buffer summary (only once priced, so a 0 reserve is real). Reuses the shared coverage.
  const buffer =
    pricedAsOf != null
      ? deriveSafetyBuffer(positions, goal?.expenses_monthly, bufferTargetMonths, bufferCoverage)
      : null;

  // Current allocation total (bucket-level), from sourced value only — sizes the canonical target context below.
  const total = value.totalUsd ?? 0;
  const showAllocation = value.totalUsd != null && total > 0;
  // Step 22F (slice 7D) — the legacy risk-only allocation input is REMOVED: the engine no longer has a legacy DCA
  // fallback, so there is no `allocation` to feed it. DCA comes ONLY from the canonical contribution pipeline
  // (`planDca`). The engine `allocation` input is always null now.
  const allocationInput = null;

  // Step 22F (slice 2) — the ONE shared canonical-target context per refresh. Derived here (real-wallet only, and
  // only when the component-layer hook has provided a cache state) so Slices 3–5 can read a single
  // MarketConditionAssessment + TargetAllocationAssessment + canonical target. NOT consumed by any suggestion,
  // the dashboard, or the modals yet — the legacy risk-only path above is untouched, and there is NO risk-only
  // fallback in this canonical path. Demo passes no cache state → no context → behavior is byte-identical.
  const targetContext: RailTargetContext | undefined =
    args.marketConditionsCacheState !== undefined
      ? buildRailTargetContext({
          goal,
          cacheInput: args.marketConditionsCacheInput ?? null,
          cacheState: args.marketConditionsCacheState,
          generatedAt: args.targetGeneratedAt ?? pricedAsOf ?? Date.now(),
          // The target's dollar amounts are a share of crypto + stables: gold, its own class, is left out (no gold → unchanged).
          totalPricedUsd: showAllocation ? allocationBaseUsd(total, positions) : null,
          // …and, ONLY for a user with an RWA target, the three shares' dollar amounts are a share of the whole portfolio.
          wholePortfolioUsd: showAllocation ? total : null,
        })
      : undefined;

  // Step 22F (slice 3.1/4/7D) — the ONE shared five-factor canonical target per refresh, resolved ONCE and consumed by
  // BOTH Rebalance and DCA/contribution (§5 "one shared target"). EVERY mode (real-wallet, Demo, testing) uses the
  // canonical path UNCONDITIONALLY: missing cache state, missing targetContext, or a null canonical target FAIL CLOSED
  // (unresolved/loading/unavailable/blocked → no Rebalance and no target-based DCA), with NO risk-only fallback and no
  // risk-only flicker. The transitional risk-only target has been DELETED — there is no non-canonical branch.
  let rebalanceTarget: CanonicalTargetAllocation | null;
  let rebalanceTargetState: RebalanceTargetState;
  if (!targetContext) {
    // No cache state / no context (real-wallet with an omitted cache, or Demo/testing without a deterministic market
    // input) → fail closed, NEVER transitional.
    rebalanceTarget = null;
    rebalanceTargetState = "unresolved";
  } else if (targetContext.targetLoadingState === "loading") {
    // Loading → no card, and no transient risk-only render.
    rebalanceTarget = null;
    rebalanceTargetState = "loading";
  } else {
    rebalanceTarget = targetContext.canonicalTargetAllocation ?? null;
    rebalanceTargetState = targetContext.targetAllocationAssessment.targetConfidence as RebalanceTargetState;
  }

  // Step 15H / 22F(slice 4/7D) — the deterministic plan-backed contribution suggestion from REAL wallet state (never
  // fixtures). ALL modes consume the SAME shared canonical target (fail closed on any non-usable state); the target is
  // ALWAYS passed (a null canonical target → the pipeline fails closed, never a risk-only fallback). Merged into the
  // engine BEFORE its sort/Top-Pick pass so ordering is engine-owned. Real-wallet positions are priced exclusively
  // through the canonical token-price service, so `token_price_service` is a DEMONSTRABLE provenance (not fabricated).
  const contribution = deriveContributionSuggestion({
    dataMode, positions, pricedAsOf, goal, buffer,
    priceProvenance: { sourceId: CANONICAL_CONTRIBUTION_PRICE_SOURCE_ID },
    targetAllocation: rebalanceTarget, targetState: rebalanceTargetState,
  });

  // Step 16H-D — the shared Stable Yield orchestration prepares the optional 16G plan decision → 16H-A
  // suggestion. Real Wallet uses the production pipeline (no approved product → no_plan → null); Demo
  // uses injected demo-only data. Merged into the engine BEFORE its sort/Top-Pick pass (never marked
  // Top Pick here). The presentation review is keyed by the SAME suggestion id the card uses.
  const stableYield = deriveStableYieldPlanSuggestion({ dataMode, positions, pricedAsOf, goal, buffer });

  // Step 17H.1 — the canonical portfolio-completeness gates, computed ONCE over the SAME final merged
  // positions + the production Safety Buffer target. Passed to the engine to NARROW (never enable) the
  // On Track / staking / DCA / direct-lending candidates; the completeness result + blockingIssues/warnings
  // are returned for the dashboard + Smith AI to consume without recomputing.
  // Step 18D/21C — the shared canonical coverage (computed ONCE above) feeds completeness AND the Rebalance /
  // Trim / Position Optimization assessments (same positions + same requiredBufferUsd; no recomputation).
  const requiredBufferUsd = buffer?.targetUsd ?? bufferTargetUsd;
  const completeness = deriveCompletenessGates(positions, { requiredBufferUsd, bufferCoverage });

  // Step 18C/22F — one authoritative Rebalance result from the canonical assessment, computed ONCE over the same
  // merged positions + mounted completeness + the SAME canonical coverage object, consuming the canonical target
  // above. `material` preserves conflict suppression even without a card.
  // Measurement includes manually added external holdings; sources cannot (above).
  const external = args.externalMeasurementPositions ?? [];
  const measuredPositions = external.length > 0 ? [...positions, ...external] : positions;
  const rebalanceAssessment = deriveRebalanceAssessment({
    positions: measuredPositions, portfolioCompleteness: completeness.result, safetyBufferCoverage: bufferCoverage,
    targetAllocation: rebalanceTarget, targetState: rebalanceTargetState, requiredBufferUsd, generatedAt: pricedAsOf ?? Date.now(),
    // RWA target only (decision 7): PAXG with no price was left out of `positions` above — RWA is then measured as unknown.
    ...(rebalanceTarget?.rwa && args.positions.some(isUnpricedGold) ? { goldUnpriced: true } : {}),
  });
  const solPrice = positions.find((p) => p.type === "native")?.priceUsd ?? null;
  const solPriceFresh = pricedAsOf != null && typeof solPrice === "number";
  // Step 18F — ONE canonical native-SOL source derivation per refresh (over the SAME merged positions),
  // with the APPROVED fixed 0.1 SOL Rebalance operating reserve. Wallet freshness reuses the shared
  // completeness result (no new portfolio/buffer/completeness derivation). No RPC.
  const walletFresh = completeness.result.freshnessState !== "stale";
  const nativeSolSource = deriveNativeSolRebalanceSource(positions, solPrice, solPriceFresh, REBALANCE_NATIVE_SOL_RESERVE_POLICY, walletFresh, pricedAsOf ?? Date.now());
  // (The Rebalance CARD is built further down, once this period's contribution has said which wallet USDC it needs —
  // "DCA first", 2026-12-08. The assessment above is the one measurement both of them read.)

  // Step 19C — ONE canonical Trim assessment per refresh over the SAME merged positions + shared completeness +
  // shared SafetyBufferCoverage (no second wallet aggregation, no second completeness/buffer derivation). The
  // card is built from the canonical assessment behind the existing trim_long_tail_assets contract; the engine
  // never invokes the legacy symbol-based rule in production. Trim coexists with Rebalance and Capital Efficiency.
  const trimAssessment = deriveTrimAssessment({
    positions, portfolioCompleteness: completeness.result, safetyBufferCoverage: bufferCoverage,
    requiredBufferUsd, generatedAt: pricedAsOf ?? Date.now(),
  });
  const trimOverride = {
    candidate: buildTrimCardFromAssessment(trimAssessment, pricedAsOf ?? 0),
    materialReviewNeed: trimAssessment.overallReadiness.status === "allowed",
  };

  // Step 20C — ONE canonical Position Optimization assessment per refresh over the SAME merged positions +
  // shared completeness + shared SafetyBufferCoverage + the SHARED gross-asset accounting (no second wallet
  // aggregation / completeness / buffer / accounting derivation, no RPC). Production uses the canonical APY
  // freshness-policy registry (fixture-only approved policies are NEVER injected here). Coexists with all.
  const portfolioAccounting = derivePortfolioAssetAccounting(positions, completeness.result);
  const positionOptimizationAssessment = derivePositionOptimizationAssessment({
    positions, portfolioCompleteness: completeness.result, safetyBufferCoverage: bufferCoverage,
    requiredBufferUsd, portfolioAccounting, generatedAt: pricedAsOf ?? Date.now(),
    // Measurement only — widens the share denominator to the portfolio the user
    // sees; the manual positions themselves are never flaggable.
    externalMeasurementValueUsd: external.reduce((s, p) => s + (typeof p.valueUsd === "number" ? p.valueUsd : 0), 0),
  });
  const positionOptimizationOverride = {
    candidate: buildPositionOptimizationCardFromAssessment(positionOptimizationAssessment, pricedAsOf ?? 0),
    reviewNeed: positionOptimizationAssessment.overallReadiness.status === "allowed",
  };

  // Step 21C — ONE canonical SafetyBufferAssessment per refresh over the SHARED coverage. The plan-backed buffer's
  // SOURCE plan is normalized into the assessment (never injected as a prebuilt engine candidate). The ONE buffer
  // card comes from `buildSafetyBufferCardFromAssessment` behind the `top_up_buffer` contract. `blocksDownstream`
  // is true for every non-complete state (definite / below-minimum / unresolved / unavailable), so downstream
  // deployment and On Track stay suppressed until coverage is proven complete. Coverage is unavailable before pricing.
  const bufferContributionPlan = normalizeBufferContributionPlan(contribution.suggestion);
  const safetyBufferAssessment = deriveSafetyBufferAssessment({
    coverage: pricedAsOf != null ? bufferCoverage : null,
    monthlyExpensesUsd,
    targetMonths: bufferTargetMonths,
    contributionPlan: bufferContributionPlan,
    // Step 22 — a detected USDC lending position not yet vetted for Safety Buffer use (already excluded from coverage).
    bufferPositionReview: pricedAsOf != null ? deriveBufferPositionReview(bufferCoverage, positions) : null,
    generatedAt: pricedAsOf ?? Date.now(),
  });
  // THE IN-APP SAFETY BUFFER MOVE (product decision 2026-12-16): Medium/High (Very High since 2026-12-25), an unvetted Kamino vault named by the
  // review, a trusted Kamino SOL/BTC rate. The GAP is measured HERE, when the card is built: target − verified liquid.
  // Null → the review-only card, as before.
  const bufferMove = pricedAsOf != null
    ? deriveBufferMoveAction({
        dataMode,
        review: safetyBufferAssessment.bufferPositionReview,
        positions,
        gapUsd: safetyBufferAssessment.verifiedOnlyShortfallUsd,
        userRiskProfileId: deriveDirectLendingSuitability(goal).userRiskProfileId,
        market: klendMarketSnapshot,
        generatedAt: new Date(pricedAsOf).toISOString(),
      })
    : null;
  // A PROFILE THAT MAY NOT LEND (Low, Very Low, none recognized; Very High may since 2026-12-25) IS NEVER SENT TO KAMINO SOL/BTC (owner
  // decision 2026-12-17): its card withdraws to the wallet, in the app where the app can reach the vault. So does
  // a profile that may lend, whenever the two-step move cannot run (aligned reviews, 2026-12-17).
  const bufferProfileId = deriveDirectLendingSuitability(goal).userRiskProfileId;
  const bufferWithdraw = pricedAsOf != null
    ? deriveBufferWithdrawAction({
        dataMode, review: safetyBufferAssessment.bufferPositionReview, positions,
        userRiskProfileId: bufferProfileId, generatedAt: new Date(pricedAsOf).toISOString(),
        buffer: { nowUsd: bufferCoverage.verifiedLiquidStableValueUsd, targetUsd: safetyBufferAssessment.targetUsd, targetMonths: safetyBufferAssessment.targetMonths },
      })
    : null;
  const bufferOverride = {
    candidate: buildSafetyBufferCardFromAssessment(safetyBufferAssessment, pricedAsOf ?? 0, {
      move: bufferMove ? bufferMoveUsd(bufferMove) : null,
      withdrawOnly: bufferMove ? null : { inApp: bufferWithdraw != null, nowUsd: bufferCoverage.verifiedLiquidStableValueUsd },
    }),
    bufferSatisfied: safetyBufferAssessment.presentationState === "complete",
    blocksDownstream: safetyBufferAssessment.presentationState !== "complete",
  };
  // "Maintain the recommended allocation" contribution split — when the buffer is funded and a usable
  // target exists, the monthly contribution is deployed to KEEP the portfolio at target (not dumped into
  // SOL). It emits up to two cards (SOL leg + USDC leg) and REPLACES the single SOL DCA. Skipped when
  // ANY material Rebalance owns the drift (the same conflict authority the engine applies to its DCA —
  // never a Rebalance card and a contribution card pulling in parallel), and for non-monthly cadences
  // (the split copy is monthly-denominated; other cadences keep the cadence-aware pipeline DCA).
  // What the wallet shows now, for the period record: its own USDC and the amounts entered by hand.
  // PAXG is read from the FULL list: held without a price is still held, and reading it as "none" could offer a purchase
  // that landed a second time (review 2026-12-24). Not known at all on an incomplete read: then nothing is settled on it.
  const walletPaxgRaw = args.walletReadPartial ? undefined : goldHeldRaw(args.positions);
  // The plan's SOL purchases this browser follows by their signature: those are not settled by the wallet's balance (resolveSolSwapAttempt).
  const solFollowedAtMs = args.contributionSchedule?.solFollowedAtMs ?? [];
  const scheduleNow: ContributionPeriodBaseline | null = args.contributionSchedule
    ? (() => {
        let usdcRaw = 0n;
        for (const p of positions) {
          if (p.mint === KLEND_DIRECT_USDC_IDENTITY.liquidityMint && p.type === "token" && p.detection === "direct_wallet_balance") {
            try { usdcRaw += BigInt(p.amount); } catch { /* malformed base units → ignored */ }
          }
        }
        const manual = (sym: string) => external.find((e) => e.symbol.toUpperCase() === sym)?.amount ?? null;
        return { walletUsdcRaw: usdcRaw.toString(), manualBtc: manual("BTC"), manualEth: manual("ETH") };
      })()
    : null;
  // THE USDC COULD NOT BE READ (2026-12-29): it reads as none. Nothing is settled, opened or split on that — a sent SOL purchase
  // would read as landed ("the USDC is gone"), and a period opened on it would take the whole balance as arrived on the next read.
  const usdcMissing = args.walletUsdcMissing === true;
  // ONE MEASUREMENT OF THE PORTFOLIO for Rebalance and the DCA split (2026-12-08): the Rebalance assessment's own
  // crypto and total, and only while that calculation is allowed (no unknown or stale value in it). Before, the
  // split measured for itself — and a period opened on a read the Rebalance would not have trusted said the opposite
  // of the Rebalance card beside it. Not measurable → no split is made (a period the user acted on keeps its own).
  const allocationMeasure = rebalanceAssessment.calculationGate.status === "allowed" && rebalanceAssessment.allocatableAssetValueUsd > 0
    ? { totalUsd: rebalanceAssessment.allocatableAssetValueUsd, stableUsd: Math.max(0, rebalanceAssessment.allocatableAssetValueUsd - rebalanceAssessment.cryptoAssetValueUsd) }
    : null;
  // RWA TARGET, STAGE 5 (goldPlanPolicy.ts) — THE GOLD PART OF THE PLAN. Everything here is null for a user with no RWA
  // target (always, while the gold class is off), and the plan below is then exactly the one it was. It needs the period
  // record (what adds up to a purchase has to be remembered), so the plan without a schedule (Demo, review surfaces) never has one.
  // HOW MUCH is off the top of the contribution; WHETHER is the measurement's own flag: PAXG priced, RWA below the
  // Dashboard card's buffer-first figure, the Safety Buffer complete. The rest splits crypto / stables as before.
  const goldMeasure = args.contributionSchedule && rebalanceTarget?.rwa ? rebalanceAssessment.rwa ?? null : null;
  /** What is missing to the Dashboard card's RWA figure on this read. */
  const goldRoomUsd = goldMeasure ? (goldMeasure.recommendedRwaUsd ?? 0) - goldMeasure.goldValueUsd : 0;
  const goldPartOf = (contributionUsd: number, addedUpBeforeUsd: number): GoldPlanPart | null => (goldMeasure && allocationMeasure
    ? decideGoldPart({ sharePct: goldMeasure.targetRwaPct, contributionUsd, addedUpBeforeUsd, mayBuy: goldMeasure.monthlyPlanMayBuyGold, roomUsd: goldRoomUsd })
    : null);
  // The split this contribution would have had before gold was switched on (set below; RWA target only). What the plan
  // sets aside for OTHER cards is worked out from it, so switching gold on changes no other card (his "Ok"; `dcaClaim`).
  let splitBeforeGold: ContributionAllocationSplit | null = null;
  // Does this read say whether he has a target at all? Not while the target cannot be worked out: what has added up stays.
  const goldKnown = args.contributionSchedule != null && rebalanceTarget != null && allocationMeasure != null;
  // Off on this page, but switched on elsewhere since it was opened: the record is left exactly as it is.
  const goldOffIsOld = (record: ContributionPeriodRecord | null): boolean => goal != null && !userSwitchedGoldOn(goal.rwa_opt_in) && goalOlderThanGoldPlan(record, args.goalKnownAtMs);
  // THE TARGET IS GONE ON THIS READ, BUT HE STILL WANTS GOLD (owner, 2026-12-24, answer 7): what had added up is kept, and
  // nothing is added to it. He switched gold off himself (or never on) → nothing is kept.
  const goldMemoryOf = (now: GoldPlanPart | null, from: ContributionPeriodRecord | null, periodId: string | null): GoldPlanMemory | null => {
    const goalAtMs = Math.max(args.goalKnownAtMs ?? 0, from?.goldPlan?.goalAtMs ?? 0);
    if (now) return goalAtMs > 0 ? { ...now.memory, goalAtMs } : now.memory;
    // (Off only because this page's goal is older than the plan: kept too, for the page that knows better.)
    const beforeUsd = (goal?.rwa_opt_in === true || goldOffIsOld(from)) && from?.goldPlan ? goldAddedUpBefore(from, periodId) : 0;
    return from?.goldPlan && beforeUsd > 0 ? { sharePct: from.goldPlan.sharePct, beforeUsd, ownUsd: 0, ...(goalAtMs > 0 ? { goalAtMs } : {}) } : null;
  };
  // GOLD SWITCHED OFF IN A MONTH ALREADY ACTED ON (owner, 2026-12-24, answer 4): the open PAXG part closes by itself, exactly
  // as "Skip PAXG" closes it. (A month nothing was done in is split again without it, as before.) No goal read → not known.
  // `couldSplit`: this read had a fresh split without PAXG, and the record kept its own — the contribution's USDC has
  // arrived, so its amounts stand (periodSplitMoved). The PAXG part then closes the same way (review 2026-12-24).
  const closeGoldIfOff = (record: ContributionPeriodRecord, nowMs: number, couldSplit: boolean): ContributionPeriodRecord =>
    (goal != null && !userSwitchedGoldOn(goal.rwa_opt_in) && !goldOffIsOld(record) && (couldSplit || occasionalActedOn(record)) ? skipGoldPart(record, nowMs) : record);
  /** RWA is at its target on this read, or less than the smallest purchase is missing: an open PAXG part of `plannedUsd` buys nothing. */
  const goldTargetReachedFor = (plannedUsd: number): boolean =>
    goldMeasure != null && goldMeasure.goldPriced && goldMeasure.recommendedRwaUsd != null
    && (goldMeasure.goldValueUsd >= goldMeasure.recommendedRwaUsd || goldPartOffered(plannedUsd, goldRoomUsd) === 0);
  // THE TARGET IS REACHED IN A MONTH ALREADY STARTED (owner, 2026-12-28, E39: "yes"): the open PAXG part reads as skipped, and the
  // month as finished. WORKED OUT ON EVERY READ, NEVER SAVED (the saved record keeps its part open: `contributionPeriod` below).
  // A read can miss a part of the portfolio without saying so (a stake or lending read that timed out, BTC typed in and not
  // loaded yet, a token with no price this time); the whole is then too small and RWA looks at its target. Saved, that would
  // take the part away for good; like this the next read puts it right. Not for an occasional contribution, which starts the
  // next one when it finishes, and that is saved: there the button waits with its reason and "Skip" stays. Nor while a
  // purchase is on its way or nobody could verify one: the PAXG in the wallet may be that purchase.
  const closedAtTarget = (record: ContributionPeriodRecord, nowMs: number): ContributionPeriodRecord => {
    const leg = record.legs.find((l) => l.targetId === "paxg" && l.completedAtMs == null);
    if (!leg || !goldTargetReachedFor(leg.usd)) return record;
    const trusted = allocationMeasure != null && walletPaxgRaw != null && args.countedRwaUnvalued !== true && safetyBufferAssessment.presentationState === "complete";
    const settled = !inAppPurchaseUnsettled(record, "sol", nowMs) && !inAppPurchaseUnsettled(record, "paxg", nowMs) && goldLeftUnclear(record) == null;
    return trusted && settled ? skipGoldPart(record, nowMs) : record;
  };
  // RWA switched off, and a contribution that finished with nothing done by the user (all of it stayed in USDC): what had added
  // up goes from it too, or it would be carried on for the day RWA is switched on again (answer 7: nothing is kept).
  const dropGoldIfOff = (record: ContributionPeriodRecord): ContributionPeriodRecord =>
    (goal != null && goal.rwa_opt_in !== true && record.goldPlan && !goldOffIsOld(record) && openLegs(record).length === 0 && !occasionalActedOn(record) ? withGoldPlanMemory(record, null) : record);
  /** A PAXG purchase landed and this read does not show it yet. Bounded by the confirmation window (inAppPurchaseUnsettled). */
  const goldSpendNotSeen = (record: ContributionPeriodRecord, nowMs: number): boolean =>
    scheduleNow != null && inAppPurchaseUnsettled(record, "paxg", nowMs) && inAppPurchaseUnsettled(usdcMissing ? record : detectLegCompletions(record, scheduleNow, nowMs, { readAtMs: pricedAsOf ?? null, walletPaxgRaw, solFollowedAtMs }), "paxg", nowMs);
  const rwaPlanWords = (): Pick<ContributionAllocationSplit, "rwa"> => {
    const t = rebalanceTarget?.rwa;
    if (!goldMeasure || !t) return {};
    return { rwa: { targetRwaPct: t.targetRwaPct, portfolioCryptoPct: t.portfolioCryptoPct, portfolioStablePct: t.portfolioStablePct, reached: goldMeasure.reached } };
  };
  // The wallet's OWN USDC above the Safety Buffer on this read (USDC lent or held in a position is not available for
  // immediate use) — what a contribution's Solana part can be paid from. null: prices unresolved, or no buffer verdict.
  const usdcAboveBufferNow: number | null = (() => {
    // …or the USDC could not be read: then nobody knows, and nothing asks for USDC the wallet may hold (2026-12-29).
    if (buffer == null || pricedAsOf == null || usdcMissing) return null;
    let walletUsdcUsd = 0;
    for (const p of positions) {
      if (p.mint === KLEND_DIRECT_USDC_IDENTITY.liquidityMint && p.type === "token" && p.detection === "direct_wallet_balance" && typeof p.uiAmount === "number" && typeof p.priceUsd === "number") {
        walletUsdcUsd += p.uiAmount * p.priceUsd;
      }
    }
    return walletUsdcAboveBufferUsd({ walletUsdcUsd, bufferTargetUsd: buffer.targetUsd, bufferCountedStableUsd: buffer.stableUsd ?? 0 });
  })();
  // The schedule's verdict on this period, and its record after what the wallet shows now is taken into account.
  const sched: { period: ContributionPeriod | null; record: ContributionPeriodRecord | null; blockers: DcaBlocker[]; /** `record` reads PAXG as skipped on this read only (closedAtTarget). */ goldClosedForNow?: boolean } = { period: null, record: null, blockers: [] };
  const splitContributionPlanned = (() => {
    if (args.contributionPeriodPending) return null;
    // AN OCCASIONAL PLAN HAS NO SCHEDULE (Ashot, 2026-12-08: "new money + manual" — occasionalContribution.ts). A
    // contribution of the amount in the goal is simply there (no amount is typed: it is changed in the goal); with no
    // amount in the goal, one is opened by USDC arriving in the wallet above the Safety Buffer;
    // from there it is split, recorded and acted on exactly like a scheduled one. Between contributions the record
    // only watches the wallet's USDC.
    if (args.contributionSchedule && scheduleNow && isOccasionalFrequency(goal?.contribution_frequency)) {
      const { nowMs, record } = args.contributionSchedule;
      const request = args.contributionSchedule.occasionalRequest ?? null;
      const bufferFunded = safetyBufferAssessment.presentationState === "complete";
      sched.blockers = bufferFunded ? [] : ["safety_buffer_not_fully_funded"];
      const targetCryptoPct = rebalanceTarget != null && typeof rebalanceTarget.targetCryptoPct === "number" ? rebalanceTarget.targetCryptoPct : null;
      const eligibleGrowthIds = dcaEligibleGrowthTargetIds(external.map((e) => e.symbol));
      // What they invest each time, from their goal — null: none given (or below the minimum).
      const goalAmountUsd = occasionalGoalAmountUsd(goal?.monthly_saving_goal);
      // Today's split of an amount. `inWallet`: the money is ALREADY part of the measured portfolio (USDC that arrived)
      // — it is taken out of the measurement first, so it is not counted both as held and as the contribution.
      const planOf = (amountUsd: number, inWallet: boolean) => {
        if (!allocationMeasure || targetCryptoPct == null) return null;
        const measure = inWallet
          ? { totalUsd: Math.max(0, allocationMeasure.totalUsd - amountUsd), stableUsd: Math.max(0, allocationMeasure.stableUsd - amountUsd) }
          : allocationMeasure;
        return { ...measure, monthlyContributionUsd: amountUsd, targetCryptoPct, heldGrowthTargetIds: eligibleGrowthIds, riskLevel: goal?.risk_tolerance ?? null };
      };
      // The PAXG part of an amount. Left out so that a crypto part keeps its $50, its share does not add up (owner, 2026-12-31).
      const goldOf = (amountUsd: number, inWallet: boolean, addedUpBeforeUsd: number): GoldPlanPart | null => goldPartKeepingCrypto(planOf(amountUsd, inWallet), goldPartOf(amountUsd, addedUpBeforeUsd));
      const splitOf = (amountUsd: number, inWallet: boolean, gold: GoldPlanPart | null) => {
        const plan = planOf(amountUsd, inWallet);
        if (!plan) return null;
        splitBeforeGold = gold ? splitWithGoldPart(plan, null) : null;
        return splitWithGoldPart(plan, gold);
      };
      // What the gold share has added up to follows the plan from one record to the next (RWA target only).
      const carryGold = (next: ContributionPeriodRecord, from: ContributionPeriodRecord): ContributionPeriodRecord =>
        (next === from || !from.goldPlan ? next : withGoldPlanMemory(next, { sharePct: from.goldPlan.sharePct, beforeUsd: goldAddedUpBefore(from, null), ownUsd: 0 }));
      const legsOf = (split: ContributionAllocationSplit | null) => (split ? split.legs.filter((l) => l.applies).map((l) => ({ targetId: l.targetId, usd: l.usd })) : []);
      const manualPrice = (sym: string) => { const price = external.find((e) => e.symbol.toUpperCase() === sym)?.priceUsd; return typeof price === "number" && price > 0 ? price : null; };

      // THE USDC COULD NOT BE READ (2026-12-29): taking that as "none left" made all of it look new on the next read. The
      // record waits as it is; with none yet, none is made.
      const partial = usdcMissing;
      if (partial && !isOccasionalRecord(record)) return null;
      // …and one made before the record's last change (a second tab) says nothing about new USDC either.
      const olderRead = isOccasionalRecord(record) && readBeforeOccasionalRecord(record, pricedAsOf, nowMs);
      let usdcKnown = !partial && !olderRead;
      // (A finished contribution with a part taken back — Undo — is open again.)
      let current = isOccasionalRecord(record) ? reopenedOccasional(record) : null;
      // 1. AN OPEN CONTRIBUTION: what the wallet now shows as done; the user's Cancel; and, untouched, money that moved.
      if (current && !partial && !occasionalWatching(current)) {
        current = detectLegCompletions(current, scheduleNow, nowMs, { btc: manualPrice("BTC"), eth: manualPrice("ETH"), readAtMs: pricedAsOf ?? null, walletPaxgRaw, solFollowedAtMs });
        // (Not while a purchase is on its way: it would be recorded nowhere, and offered again.)
        if (request?.kind === "cancel" && request.atMs >= current.openedAtMs && !goldSwapAwaitingConfirmation(current) && !solSwapAwaitingConfirmation(current)) {
          // A purchase this read does not show yet: what it spent would look new. The next read says.
          if (current.pendingSwapSpend) usdcKnown = false;
          current = carryGold(cancelOccasionalContribution(current, scheduleNow, nowMs, olderRead), current);
        }
        else if (usdcKnown) current = carryGold(occasionalNewUsdcMoved(current, scheduleNow, nowMs) ?? current, current);
      }
      // 2. A FINISHED ONE starts watching; with no record at all, the watching starts now — what is already in the
      // wallet is not "new".
      current = current ? (partial ? current : settleFinishedOccasional(current, scheduleNow.walletUsdcRaw, olderRead)) : openOccasionalWatch({ baseline: scheduleNow, nowMs });
      // A scheduled plan changed to an occasional one: what the gold share has added up to comes along (review 2026-12-24).
      if (record && !isOccasionalRecord(record)) current = carryGold(current, record);
      current = dropGoldIfOff(current);
      // 3. WATCHING → THE NEXT CONTRIBUTION.
      //   WITH AN AMOUNT IN THE GOAL (Ashot, 2026-12-08: no entry card — "start directly with Your $1,000 Investment"):
      //   the contribution of that amount is simply there, whenever one can be made. After Skip Remaining, or the first
      //   time, at once; after one is FINISHED, when its review is closed (the host asks) or a minute later — so the
      //   review on screen reads "done" before a fresh one takes its place.
      //   WITHOUT ONE: USDC that arrived opens a contribution of that money.
      if (!partial && occasionalWatching(current)) {
        if (usdcKnown) current = followOccasionalWatermarkDown(current, scheduleNow.walletUsdcRaw);
        // (After a PAXG purchase, not from a read that does not show it yet: the next one would be measured against it.)
        const canOpen = !goldSpendNotSeen(current, nowMs) && bufferFunded && targetCryptoPct != null && allocationMeasure != null;
        const finishedAtMs = current.legs.reduce((latest, l) => Math.max(latest, l.completedAtMs ?? 0), 0);
        const nextAsked = request?.kind === "open" && request.atMs >= finishedAtMs;
        const goalDue = goalAmountUsd != null && (current.legs.length === 0 || nextAsked || nowMs - finishedAtMs >= OCCASIONAL_NEXT_AFTER_MS);
        const newUsd = goalAmountUsd == null && usdcKnown ? occasionalNewUsdcUsd(current, scheduleNow.walletUsdcRaw, usdcAboveBufferNow) : 0;
        const goldBefore = goldAddedUpBefore(current, null);
        const goldNext = goalDue && goalAmountUsd != null ? goldOf(goalAmountUsd, false, goldBefore) : goldOf(newUsd, true, goldBefore);
        const opening = !canOpen ? null
          : goalDue && goalAmountUsd != null ? { source: "manual" as const, split: splitOf(goalAmountUsd, false, goldNext) }
          : newUsd >= OCCASIONAL_MIN_CONTRIBUTION_USD ? { source: "new_usdc" as const, split: splitOf(newUsd, true, goldNext) }
          : null;
        const openingLegs = legsOf(opening?.split ?? null);
        // A goal contribution with nothing to BUY (the whole amount stays in USDC) is not opened: there would be nothing
        // for the user to do, it would finish by itself, and the next one would open — again and again.
        const somethingToDo = opening?.source === "new_usdc" || openingLegs.some((l) => l.targetId !== "usdc");
        if (opening?.split && openingLegs.length > 0 && somethingToDo) {
          current = withGoldPlanMemory(openOccasionalContribution({ source: opening.source, contributionUsd: opening.split.contributionUsd, legs: openingLegs, baseline: scheduleNow, openedAtMs: nowMs, eligibleGrowthIds }), goldMemoryOf(goldNext, current, null));
        }
      }
      sched.record = current;
      if (occasionalWatching(current)) return null;
      const source = occasionalSourceOf(current) ?? "manual";
      // 4. UNTIL THE USER ACTS, IT FOLLOWS THE PLAN AS IT IS NOW — the scheduled DCA's own rule (periodSplitMoved).
      let couldSplit = false;
      if (!partial && !occasionalActedOn(current) && !goldOffIsOld(current)) {
        // One the user started follows THE GOAL'S AMOUNT too: changed in the goal section, it is split again for the
        // new amount (periodNeedsReopening — the scheduled DCA's own rule). Money that arrived is what it is.
        const wantUsd = source === "manual" && goalAmountUsd != null ? goalAmountUsd : current.contributionUsd;
        const goldNow = goldOf(wantUsd, source === "new_usdc", goldAddedUpBefore(current, current.periodId));
        const goldMemory = goldMemoryOf(goldNow, current, current.periodId);
        const fresh = splitOf(wantUsd, source === "new_usdc", goldNow);
        const freshLegs = legsOf(fresh);
        couldSplit = freshLegs.length > 0;
        if (source === "manual" && fresh && freshLegs.length > 0 && !freshLegs.some((l) => l.targetId !== "usdc")) {
          // The plan has moved so that nothing is left to buy: the untouched contribution is withdrawn (see above).
          sched.record = carryGold(cancelOccasionalContribution(current, scheduleNow, nowMs), current);
          return null;
        }
        if (fresh && freshLegs.length > 0 && (periodNeedsReopening(current, { eligibleGrowthIds, contributionUsd: wantUsd }) || periodSplitMoved(current, freshLegs, scheduleNow.walletUsdcRaw))) {
          const { settledGoldAttemptAtMs, goldUnclear, failedSolAttemptsAtMs } = current;
          current = openOccasionalContribution({ source, contributionUsd: fresh.contributionUsd, legs: freshLegs,
            // Split again on an older read: the balance it was opened on stays, or the money it is for would look new again.
            baseline: olderRead ? { ...scheduleNow, walletUsdcRaw: current.baseline.walletUsdcRaw } : scheduleNow, openedAtMs: current.openedAtMs, eligibleGrowthIds });
          if (settledGoldAttemptAtMs) current = { ...current, settledGoldAttemptAtMs, ...(goldUnclear ? { goldUnclear } : {}) };
          if (failedSolAttemptsAtMs) current = { ...current, failedSolAttemptsAtMs };
          sched.record = current;
        }
        if (goldKnown) { current = withGoldPlanMemory(current, goldMemory); sched.record = current; }
      }
      current = closeGoldIfOff(current, nowMs, couldSplit);
      sched.record = current;
      if (!bufferFunded || targetCryptoPct == null) return null;
      const open = new Set(openLegs(current).map((l) => l.targetId));
      if (open.size === 0) return null;
      const growth = current.legs.filter((l) => l.targetId !== "usdc" && l.targetId !== "paxg");
      const frozen: ContributionAllocationSplit = {
        totalUsd: allocationMeasure?.totalUsd ?? allocationBaseUsd(deriveValueBreakdown(measuredPositions).totalUsd ?? total, measuredPositions),
        stableUsd: allocationMeasure?.stableUsd ?? deriveStableValue(measuredPositions),
        contributionUsd: current.contributionUsd,
        legs: current.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, applies: open.has(l.targetId) })),
        cryptoUsd: growth.reduce((sum, l) => sum + l.usd, 0),
        usdcUsd: current.legs.find((l) => l.targetId === "usdc")?.usd ?? 0,
        growthSubAllocated: growth.length > 1,
        targetCryptoPct, targetStablePct: 100 - targetCryptoPct,
        occasionalSource: source,
        ...rwaPlanWords(),
      };
      return frozen;
    }
    if (args.contributionSchedule && scheduleNow) {
      const { nowMs, record } = args.contributionSchedule;
      const eligibility = assessDcaEligibility({
        safetyBufferFullyFunded: safetyBufferAssessment.presentationState === "complete",
        monthlySavingGoalUsd: goal?.monthly_saving_goal, contributionFrequency: goal?.contribution_frequency, nowMs, record,
      });
      // A PAXG PURCHASE STILL ON ITS WAY HOLDS ITS OWN PERIOD OPEN (RWA target only; review 2026-12-24): the next one starts
      // once the wallet has said how it ended, or shows one that landed. Otherwise it would be recorded on the wrong month, or its dollars planned again.
      const held = eligibility.period && record && record.periodId !== eligibility.period.periodId && record.frequency !== "occasional"
        && (goldSwapAwaitingConfirmation(record) || goldSpendNotSeen(record, nowMs))
        ? { periodId: record.periodId, frequency: record.frequency, dueAtMs: record.dueAtMs, nextDueAtMs: record.nextDueAtMs } : null;
      if (held) eligibility.period = held;
      sched.period = eligibility.period;
      sched.blockers = eligibility.blockers;
      // THIS period's record, with anything the wallet now shows as done — kept even when no card can show.
      const current = eligibility.period ? recordForPeriod(record, eligibility.period) : null;
      // A BTC / ETH amount raised by hand is valued at ITS price now — once, as it is confirmed (never again).
      const manualPrice = (sym: string) => { const p = external.find((e) => e.symbol.toUpperCase() === sym)?.priceUsd; return typeof p === "number" && p > 0 ? p : null; };
      const detected = current && !usdcMissing ? detectLegCompletions(current, scheduleNow, nowMs, { btc: manualPrice("BTC"), eth: manualPrice("ETH"), readAtMs: pricedAsOf ?? null, walletPaxgRaw, solFollowedAtMs }) : current;
      // A period nothing has been done in yet follows the plan as it is NOW: BTC or ETH added by hand since, or a new
      // contribution amount, splits it again below. Once any part is done its amounts are fixed.
      const openedFor = { eligibleGrowthIds: dcaEligibleGrowthTargetIds(external.map((e) => e.symbol)), contributionUsd: eligibility.contributionUsd };
      // Today's split of one contribution — when the portfolio can be measured and the target is known.
      const plan = allocationMeasure && eligibility.contributionUsd != null && rebalanceTarget != null && typeof rebalanceTarget.targetCryptoPct === "number"
        ? {
            ...allocationMeasure, monthlyContributionUsd: eligibility.contributionUsd,
            targetCryptoPct: rebalanceTarget.targetCryptoPct,
            heldGrowthTargetIds: openedFor.eligibleGrowthIds,
            riskLevel: goal?.risk_tolerance ?? null,
          }
        : null;
      // The PAXG part of this contribution (RWA target only; null for everyone else). Left out so that a crypto part keeps its
      // $50, its share does not add up (owner, 2026-12-31).
      const goldNow = eligibility.period && eligibility.contributionUsd != null ? goldPartKeepingCrypto(plan, goldPartOf(eligibility.contributionUsd, goldAddedUpBefore(record, eligibility.period.periodId))) : null;
      const goldMemory = goldMemoryOf(goldNow, record, eligibility.period?.periodId ?? null);
      const fresh = plan ? splitWithGoldPart(plan, goldNow) : null;
      if (plan && goldNow) splitBeforeGold = splitWithGoldPart(plan, null);
      const freshLegs = fresh ? fresh.legs.filter((l) => l.applies).map((l) => ({ targetId: l.targetId, usd: l.usd })) : [];
      // …and until the user acts, the period follows it (periodSplitMoved) — it never contradicts the Rebalance card.
      // A period the user did nothing in can already be COMPLETE: all of it was USDC to keep, and the wallet held it. It follows
      // the plan too (RWA switched on: its PAXG part; 2026-12-25), so being complete does not hold it back. It is split again only
      // when that can happen on this read; otherwise it stays complete.
      const splitAgain = !usdcMissing && detected != null && !goldOffIsOld(detected) && (periodNeedsReopening(detected, openedFor) || periodSplitMoved(detected, freshLegs, scheduleNow.walletUsdcRaw));
      if (splitAgain && detected && periodCompleted(detected)) {
        const others = eligibility.blockers.filter((b) => b !== "period_already_completed");
        if (others.length === 0 && freshLegs.length > 0) {
          eligibility.blockers = others;
          eligibility.actionable = true;
          sched.blockers = others;
          sched.record = null;
        } else sched.record = detected;
      } else sched.record = splitAgain ? null : detected;
      // Until the user acts, what the gold share adds up to follows his plan too (RWA target only; else the same record).
      if (sched.record && goldKnown && !goldOffIsOld(sched.record) && eligibility.contributionUsd != null && !periodCompleted(sched.record) && !occasionalActedOn(sched.record)) {
        sched.record = withGoldPlanMemory(sched.record, goldMemory);
      }
      if (sched.record) sched.record = dropGoldIfOff(closeGoldIfOff(sched.record, nowMs, !usdcMissing && freshLegs.length > 0));
      if (sched.record) {
        const shown = closedAtTarget(sched.record, nowMs);
        sched.goldClosedForNow = shown !== sched.record;
        sched.record = shown;
      }
      if (!eligibility.actionable || eligibility.period == null || eligibility.contributionUsd == null) return null;
      // A REBALANCE CARD NO LONGER HOLDS THE DCA BACK (Ashot, 2026-12-08: "show both, DCA below Rebalance"). They use
      // different money — Rebalance moves what is already held, the DCA invests this period's contribution — and a
      // period that is never offered lapses for good. The DCA is listed below the Rebalance card (see the placement).
      if (rebalanceTarget == null || typeof rebalanceTarget.targetCryptoPct !== "number") return null;
      const measuredTotal = allocationMeasure?.totalUsd ?? allocationBaseUsd(deriveValueBreakdown(measuredPositions).totalUsd ?? total, measuredPositions);
      const stableUsd = allocationMeasure?.stableUsd ?? deriveStableValue(measuredPositions);
      const words = { cadenceWord: contributionCadenceWord(eligibility.period.frequency), schedule: { dueAtMs: eligibility.period.dueAtMs, nextDueAtMs: eligibility.period.nextDueAtMs } };
      if (sched.record) {
        // The period is open: ITS amounts, and a card only for what is still to do. Nothing is recalculated.
        const open = new Set(openLegs(sched.record).map((l) => l.targetId));
        if (open.size === 0) return null;
        const growth = sched.record.legs.filter((l) => l.targetId !== "usdc" && l.targetId !== "paxg");
        const frozen: ContributionAllocationSplit = {
          totalUsd: measuredTotal, stableUsd, contributionUsd: sched.record.contributionUsd,
          legs: sched.record.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, applies: open.has(l.targetId) })),
          cryptoUsd: growth.reduce((s, l) => s + l.usd, 0),
          usdcUsd: sched.record.legs.find((l) => l.targetId === "usdc")?.usd ?? 0,
          growthSubAllocated: growth.length > 1,
          targetCryptoPct: rebalanceTarget.targetCryptoPct, targetStablePct: 100 - rebalanceTarget.targetCryptoPct,
          ...words,
          ...rwaPlanWords(),
        };
        return frozen;
      }
      // No record for this period (first look, or re-split above): open it with today's split, exactly these amounts.
      if (usdcMissing || !fresh || freshLegs.length === 0) return null;
      sched.record = openContributionPeriod({
        period: eligibility.period, contributionUsd: fresh.contributionUsd,
        legs: freshLegs,
        baseline: scheduleNow, nowMs,
        openedFor: { eligibleGrowthIds: openedFor.eligibleGrowthIds, contributionUsd: eligibility.contributionUsd },
        ...(goldMemory ? { goldPlan: goldMemory } : {}),
      });
      if (detected?.failedSolAttemptsAtMs && detected.periodId === sched.record.periodId) sched.record = { ...sched.record, failedSolAttemptsAtMs: detected.failedSolAttemptsAtMs };
      if (detected?.settledGoldAttemptAtMs) sched.record = { ...sched.record, settledGoldAttemptAtMs: detected.settledGoldAttemptAtMs, ...(detected.goldUnclear && detected.periodId === sched.record.periodId ? { goldUnclear: detected.goldUnclear } : {}) };
      return { ...fresh, ...words, ...rwaPlanWords() };
    }
    if (safetyBufferAssessment.presentationState !== "complete") return null;
    // A Rebalance card that is shown no longer suppresses the contribution plan (2026-12-08, as above): both show,
    // the contribution below the Rebalance card.
    if (rebalanceTarget == null || typeof rebalanceTarget.targetCryptoPct !== "number") return null;
    if (goal?.contribution_frequency !== "monthly") return null;
    const monthly = goal?.monthly_saving_goal;
    if (!(typeof monthly === "number" && monthly > 0)) return null;
    // DCA ELIGIBILITY (Ashot, 2026-12-07), each asset on its own: SOL always (held or not), USDC always, BTC and
    // ETH only if the user added them by hand (External Holdings). One rule, in dcaEligibleGrowthTargetIds.
    const heldGrowthTargetIds = dcaEligibleGrowthTargetIds(external.map((e) => e.symbol));
    // Measured total/stable (includes external holdings) so the split agrees with
    // the allocation card and the Rebalance measurement.
    if (!allocationMeasure) return null;
    return computeContributionAllocationSplit({
      ...allocationMeasure,
      monthlyContributionUsd: monthly,
      targetCryptoPct: rebalanceTarget.targetCryptoPct,
      heldGrowthTargetIds,
      riskLevel: goal?.risk_tolerance ?? null,
    });
  })();
  // "STOP AT THE TARGET", ALSO ONCE THE MONTH'S AMOUNTS ARE FIXED (goldPlanPolicy.ts, P7): an open PAXG part is offered only
  // for what is still missing on this read. Under $10 missing it keeps its planned amount and reads as target reached (below).
  const goldLegPlannedUsd = goldMeasure?.goldPriced && goldMeasure.recommendedRwaUsd != null ? splitContributionPlanned?.legs.find((l) => l.targetId === "paxg" && l.applies)?.usd ?? null : null;
  const goldLegNowUsd = goldLegPlannedUsd != null ? goldPartOffered(goldLegPlannedUsd, goldRoomUsd) : null;
  const goldCut = goldLegNowUsd != null && goldLegNowUsd > 0 && goldLegNowUsd !== goldLegPlannedUsd ? goldLegNowUsd : null;
  const splitContributionRaw = splitContributionPlanned && goldCut != null
    ? { ...splitContributionPlanned, legs: splitContributionPlanned.legs.map((l) => (l.targetId === "paxg" ? { ...l, usd: goldCut } : l)) }
    : splitContributionPlanned;
  // CAN AN OPEN PAXG PART BE BOUGHT ON THIS READ? (RWA target, stage 5.) Not once RWA has reached the target ("stop at the
  // target") — also when the period's amounts are already fixed — and not while PAXG has no price, gold is switched off
  // or the purchase button is off (goldPurchaseSwapRule.ts; it is off), nor while CoinGecko says PAXG cannot be sold (owner,
  // 2026-12-28: GOLD_SELL_BLOCKED_RECORD). Then the user may skip the part.
  // 2026-12-30: the purchase button is ON (wallet/goldClass.ts, GOLD_TURN_ON_RECORD). And a purchase our own quote server
  // has explicitly refused on this visit (`goldPurchaseRefused`) is the button switched off: same row, same sentence, Skip.
  const goldPurchaseOn = isGoldPurchaseButtonEnabled() && args.goldPurchaseRefused !== true;
  const goldBlock: GoldPurchaseBlock | null =
    goldMeasure && goldMeasure.goldPriced && goldMeasure.recommendedRwaUsd != null && (goldMeasure.goldValueUsd >= goldMeasure.recommendedRwaUsd || goldLegNowUsd === 0) ? "target_reached"
    : goldMeasure?.monthlyPlanMayBuyGold === true && goldPurchaseOn && walletPaxgRaw != null && args.countedRwaUnvalued !== true ? (args.goldSellBlocked === true ? "cant_sell" : null) : "unavailable";
  // USDC FUNDING for the Solana part of the DCA (2026-12-07, dcaUsdcFunding): required = the SOL purchase and the
  // USDC contribution still to do (never BTC or ETH); available = the wallet's own USDC above the Safety Buffer, less
  // what this period has already committed. Short → a "Get USDC" card before the DCA cards; enough → none.
  let splitContribution = splitContributionRaw;
  let dcaFunding: DcaUsdcFunding | null = null;
  // The same funding figures with some of the wallet's USDC taken by another card (Rebalance — see "DCA first" below).
  let dcaFundingLess: ((takenUsd: number) => DcaUsdcFunding) | null = null;
  if (splitContributionRaw && splitContributionRaw.legs.some((l) => l.applies) && buffer != null) {
    // Prices unresolved → no funding verdict, and no card built on a guess.
    const aboveBufferUsd = usdcAboveBufferNow;
    if (aboveBufferUsd != null) {
      const fundingOf = (split: ContributionAllocationSplit, record: ContributionPeriodRecord | null, availableUsd: number = aboveBufferUsd): DcaUsdcFunding => computeDcaUsdcFunding({
        // A SOL purchase that was sent and is not confirmed needs no MORE USDC: its amount is spoken for (below).
        // A PAXG part that cannot be bought now asks for no USDC either.
        legs: split.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, open: l.applies && !(l.targetId === "sol" && solSwapAwaitingConfirmation(record)) && !(l.targetId === "paxg" && (goldBlock != null || goldSwapAwaitingConfirmation(record))) })),
        usdcAboveBufferUsd: availableUsd,
        // The USDC contribution once held; an in-app SOL purchase this wallet read does not show yet; and one that was
        // sent and is still to be confirmed.
        committedUsd: record ? record.legs.filter((l) => l.targetId === "usdc" && l.completedAtMs != null).reduce((sum, l) => sum + l.usd, 0) + pendingSwapSpendUsd(record) + solSwapAttemptUsd(record) + goldSwapAttemptUsd(record, scheduleNow?.walletUsdcRaw) : 0,
      });
      dcaFunding = fundingOf(splitContributionRaw, sched.record);
      // ENOUGH USDC is in the wallet for everything still planned: the USDC contribution is simply held — done. From
      // here its amount is committed, so it can no longer also pay for the SOL purchase.
      // AN OCCASIONAL CONTRIBUTION counts its USDC part LAST (Ashot, 2026-12-08: after Skip Remaining the fresh plan
      // must read $0 — USDC that merely sits in the wallet is not something the user has invested). It is what is left
      // once every other part is done; only then is it held.
      const usdcMayBeHeld = sched.record == null || sched.record.frequency !== "occasional" || sched.record.legs.every((l) => l.targetId === "usdc" || l.completedAtMs != null);
      if (args.contributionSchedule && sched.record && usdcMayBeHeld && dcaFunding.shortfallUsd === 0 && dcaFunding.usdcUsd > 0) {
        // "usdc_held": it was simply there — fulfilled, but not an action of the user's (the period stays pending).
        sched.record = markLegCompleted(sched.record, "usdc", "usdc_held", args.contributionSchedule.nowMs);
        splitContribution = { ...splitContributionRaw, legs: splitContributionRaw.legs.map((l) => (l.targetId === "usdc" ? { ...l, applies: false } : l)) };
        dcaFunding = fundingOf(splitContribution, sched.record);
      }
      const splitForFunding = splitContribution ?? splitContributionRaw;
      const recordForFunding = sched.record;
      dcaFundingLess = (takenUsd) => fundingOf(splitForFunding, recordForFunding, Math.max(0, aboveBufferUsd - takenUsd));
    }
  }
  const splitApplies = !!splitContribution && splitContribution.legs.some((l) => l.applies);
  // WHAT THE PLAN KEEPS FROM THE OTHER CARDS while a PAXG part is open (RWA target only; everyone else: `dcaFunding` itself).
  // The PAXG dollars stay set aside also while PAXG cannot be bought, although the user is not asked to add USDC for them.
  // Until he acts, it is what the plan kept before gold was switched on, to the dollar (`splitBeforeGold`). PROPOSED: P9.
  const dcaClaim: DcaUsdcFunding | null = (() => {
    const aboveUsd = usdcAboveBufferNow, record = sched.record;
    const goldOpenUsd = splitApplies && splitContribution ? splitContribution.legs.filter((l) => l.targetId === "paxg" && l.applies).reduce((sum, l) => sum + l.usd, 0) : 0;
    if (!(goldOpenUsd > 0) || aboveUsd == null || dcaFunding == null || !splitContribution) return dcaFunding;
    const planned = record?.legs.find((l) => l.targetId === "usdc");
    if (!splitBeforeGold || !record || occasionalActedOn(record)) {
      // He has acted (or the plan cannot be worked out): what is still open, PAXG included, and what is committed.
      return computeDcaUsdcFunding({
        legs: splitContribution.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, open: l.applies && !(l.targetId === "sol" && solSwapAwaitingConfirmation(record)) && !(l.targetId === "paxg" && goldSwapAwaitingConfirmation(record)) })),
        usdcAboveBufferUsd: aboveUsd, committedUsd: dcaCommittedUsd(dcaFunding),
      });
    }
    const before = splitBeforeGold.legs.filter((l) => l.applies);
    const solanaUsd = before.filter((l) => l.targetId === "sol" || l.targetId === "usdc").reduce((sum, l) => sum + l.usd, 0);
    // Nothing but USDC to keep: once it is there that plan was finished at once and kept nothing back (and an occasional
    // contribution of the goal's amount was never opened for it). A PAXG part that can be bought now is a purchase of its
    // own, so its dollars are still set aside.
    if (before.every((l) => l.targetId === "usdc") && (aboveUsd + 0.005 >= solanaUsd || occasionalSourceOf(record) === "manual")) {
      return computeDcaUsdcFunding({ legs: goldBlock == null ? [{ targetId: "paxg", usd: goldOpenUsd, open: true }] : [], usdcAboveBufferUsd: aboveUsd });
    }
    // Its USDC part, once held or arrived, is committed. (Counted as held only because PAXG asks for no USDC: not held here.)
    const heldNow = planned?.completedAtMs != null && (planned.completedBy === "usdc_arrived" || aboveUsd + 0.005 < record.legs.reduce((sum, l) => sum + (l.targetId === "sol" || l.targetId === "usdc" ? l.usd : 0), 0));
    return computeDcaUsdcFunding({
      legs: before.map((l) => ({ targetId: l.targetId, usd: l.usd, open: !(l.targetId === "usdc" && heldNow) })),
      usdcAboveBufferUsd: aboveUsd, committedUsd: heldNow ? before.find((l) => l.targetId === "usdc")?.usd ?? 0 : 0,
    });
  })();
  // THE CONTRIBUTION COMES FIRST (Ashot — the Kamino card, 2026-12-07; Rebalance, 2026-12-08: "DCA first"). While this
  // period's DCA is showing, the wallet USDC it has spoken for — what it will use of the USDC above the Safety Buffer,
  // plus what it is already holding as its USDC part — is not offered by another card as well. Two cards never claim
  // the same dollars. The same for every kind of contribution — scheduled, or an occasional one (whose card is always
  // there: it keeps first call on the wallet's spare USDC up to what it needs, and Rebalance has the rest).
  const dcaReservedUsdAll = splitApplies && dcaClaim ? dcaClaim.reservedForDcaUsd : 0;
  // …UNLESS THE PLAN CANNOT USE THAT USDC YET (Ashot, 2026-12-08, on seeing "$700 there, $1,000 needed" leave nothing
  // to do but add USDC): its SOL purchase is not covered, so the USDC in the wallet would only sit there. Then only
  // what the plan has ALREADY committed stays set aside; Rebalance may use the rest NOW — and whatever it takes is no
  // longer counted as the plan's (below), so the two still never promise the same dollars.
  const dcaCanAct = dcaClaim != null && dcaCanUseWalletUsdc(dcaClaim);
  const dcaSpokenForUsd = splitApplies && dcaClaim ? (dcaCanAct ? dcaClaim.reservedForDcaUsd : dcaCommittedUsd(dcaClaim)) : 0;
  // REBALANCE'S USDC, AFTER THE CONTRIBUTION'S (its card was held back until here for this). Its need is the shared
  // measurement's; only the wallet USDC it may draw on is reduced — to nothing, if the contribution needs it all, in
  // which case the Kamino position is the source as usual, or there is no card.
  // (RWA target only: limited to the stables above their own target — PROPOSED, see limitUsdcSourceToStablesAboveTarget.
  // With no RWA target the very same object comes back. Under the RWA target too since 2026-12-28, GOLD_THREE_PART_RECORD.)
  const usdcSource = limitUsdcSourceToStablesAboveTarget(selectRebalanceUsdcSource(positions, requiredBufferUsd, pricedAsOf ?? Date.now(), dcaSpokenForUsd), rebalanceAssessment);
  // RWA TARGET, STAGE 6 — THE SUGGESTED GOLD SALE. All null while its switches are off, and while no PAXG is held;
  // the Rebalance card is then the very one it was. Whichever is further from its target goes first (owner, 2026-12-28); the
  // other waits for the next wallet read. A sale that is not possible holds nothing back (goldSaleHoldsRebalance).
  // RWA switched off (owner, 2026-12-25): all of it. Not without a saved goal, nor when it was switched on elsewhere since.
  // AMENDED 2026-12-30 (owner: "beside" — RWA_OFF_SALE_BESIDE_RECORD): WITH RWA OFF NEITHER CARD WAITS FOR THE OTHER. The
  // PAXG sale and the crypto / stablecoin Rebalance card both show, each with its own swap; the Top Pick is the engine's
  // usual choice between them, and it is listed first. With an RWA target `oneWaits` is what it was: one of the two shows.
  // Made one after the other, never both from the same wallet read: while one is on its way the other's button waits
  // (goldSaleSuggestion.besideHolds, RealWalletSuggestionsRail), and is worked out again from the read that shows how it ended.
  const rwaIsOff = goal != null && goal.rwa_opt_in !== true && args.contributionPeriodPending !== true && !goldOffIsOld(args.contributionSchedule?.record ?? null);
  // Nor while a PAXG purchase is on its way: both are settled from the same balances, and the sale would hide it.
  const goldBuyOnItsWay = goldSwapAwaitingConfirmation(sched.record ?? args.contributionSchedule?.record);
  // (Nor a PAXG sale on a read without the USDC: its size comes from the same too-small portfolio — review 2026-12-29.)
  // AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD): with RWA off, ANOTHER asset with no price no longer
  // holds the sale of all the PAXG back (`wholeUnknown`: no share of the portfolio is shown). Not while a price is still on
  // its way (an amount entered by hand): the card would be worded for a missing value that is about to arrive.
  const goldSaleRequestAsked = usdcMissing || (rwaIsOff && goldBuyOnItsWay) ? null : rwaIsOff ? deriveGoldOffSaleRequest(rebalanceAssessment, positions) : deriveGoldSaleRequest(rebalanceAssessment, positions);
  const goldSaleRequest = goldSaleRequestAsked?.wholeUnknown === true && args.externalPricesLoading === true ? null : goldSaleRequestAsked;
  const goldSaleNow = goldSaleOutcome(goldSaleRequest, args.goldSaleSizing);
  // Not on a read without the USDC (2026-12-29): the stablecoin side is measured too low, and the card would sell SOL for it.
  const rebalanceCardOf = (assessment: typeof rebalanceAssessment) => buildRebalanceCardFromAssessment(assessment, usdcSource, nativeSolSource, solPrice, solPriceFresh, pricedAsOf ?? 0);
  const rebalanceCardNow = usdcMissing ? null : rebalanceCardOf(rebalanceAssessment);
  const oneWaits = !rwaIsOff && goldSaleHoldsRebalance(goldSaleNow), goldSaleWaits = oneWaits && rebalanceGoesFirst(goldSaleRequest, rebalanceCardNow, rebalanceAssessment.rawCryptoDeltaPct);
  const goldSaleCardKnown = goldSaleWaits ? null : buildGoldSaleCard(goldSaleRequest, goldSaleNow, pricedAsOf ?? 0);
  const rebalanceCardKnown = oneWaits && !goldSaleWaits ? null : rebalanceCardNow;
  // AN ASSET HAS NO PRICE (owner, 2026-12-29): the Rebalance that would be there otherwise shows greyed, and says why on its button.
  // It stands in the place of the card it holds back: the PAXG sale's, else the crypto / stablecoin one's — by THEIR own rules, so
  // it never shows where they never would. Not on a read without the USDC, nor while a price is still on its way.
  // (RWA off, 2026-12-30: still ONE greyed card, the sale's when PAXG would be sold — the reason is one, and it is said once.)
  // AMENDED 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD): with RWA off the PAXG sale no longer waits for another
  // asset's price, so it has its OWN card (or is still being checked) and the greyed one never stands in for it: the crypto /
  // stablecoin card is then the greyed one, BESIDE the sale, as when everything has a price. The sale's greyed stand-in is left
  // for a user with an RWA target, and for RWA off when the USDC itself has no price (no sale request then).
  const offSaleGoesAhead = rwaIsOff && goldSaleRequest != null;
  const unpricedCard = (() => {
    const known = usdcMissing || args.externalPricesLoading === true || (goldSaleCardKnown != null && !offSaleGoesAhead) || rebalanceCardKnown != null ? null : rebalanceIfPricesWereKnown(rebalanceAssessment);
    if (known == null) return null;
    const sale = offSaleGoesAhead ? null : rwaIsOff ? (goldBuyOnItsWay ? null : deriveGoldOffSaleRequest(known, positions)) : deriveGoldSaleRequest(known, positions);
    // The button names the asset with no price (owner, 2026-12-30), from the positions the Rebalance was measured from.
    const reason = rebalanceUnpricedReason(measuredPositions);
    if (sale) return buildRebalanceUnpricedCard({ kind: "sale", saleCardId: GOLD_SALE_SUGGESTION_ID, rwaOff: rwaIsOff, deltaPct: sale.currentRwaPct - sale.targetRwaPct }, pricedAsOf ?? 0, reason);
    // WITH AN RWA TARGET, WHILE THE RWA VALUE ITSELF IS NOT KNOWN, the prices may bring a PAXG sale in this card's place (2026-12-31,
    // after review): PAXG with no price, or GLDx / XAUt0 with none beside PAXG worth selling. The card then has no action line. With RWA
    // off it keeps it: the sale is a card of its own there, beside this one.
    const paxgSaleMayFollow = known.rwa != null && isGoldSaleSuggestionEnabled()
      && (!known.rwa.goldPriced || (args.countedRwaUnvalued === true && positions.some((p) => isGoldPosition(p) && (p.valueUsd ?? 0) >= MIN_SUGGESTION_AMOUNT_USD)));
    return rebalanceCardOf(known)
      ? buildRebalanceUnpricedCard({ kind: "allocation", deltaPct: rebalanceAssessment.rawCryptoDeltaPct ?? 0, ...(paxgSaleMayFollow ? { paxgSaleMayFollow } : {}) }, pricedAsOf ?? 0, reason) : null;
  })();
  const goldSaleCard = unpricedCard?.id === GOLD_SALE_SUGGESTION_ID ? unpricedCard : goldSaleCardKnown;
  const rebalanceCard = unpricedCard != null && unpricedCard.id !== GOLD_SALE_SUGGESTION_ID ? unpricedCard : rebalanceCardKnown;
  // (A Rebalance card that waits for the gold sale keeps its claim on its USDC: no other card offers those dollars meanwhile.)
  // The plan could not use the wallet's USDC, and Rebalance is taking some of it (wallet USDC only — never what it
  // draws from Kamino): those dollars are Rebalance's now. The plan's figures leave them out — "You need 1,000 USDC",
  // not "you already have 700" — on its card, in its review and in Add USDC for Your Plan alike.
  const rebalanceTakesWalletUsd = rebalanceCardNow != null && rebalanceAssessment.direction === "stables_to_crypto" && usdcSource.sourceType === "direct_wallet_usdc"
    ? Math.max(0, Math.min(rebalanceCardNow.amount?.valueUsd ?? 0, usdcSource.verifiedExcessValueUsd))
    : 0;
  if (splitApplies && dcaFunding && !dcaCanAct && dcaFundingLess && rebalanceTakesWalletUsd > 0) dcaFunding = dcaFundingLess(rebalanceTakesWalletUsd);
  // RWA BELOW ITS TARGET (owner, 2026-12-28): buy PAXG with USDC above the stablecoin target (any user with RWA on, never
  // from what this period's contribution has spoken for: GOLD_THREE_PART_RECORD), or, with no contribution at all, ask for
  // one. Null for everyone else, and while the class or the purchase button is switched off. Waits for the crypto /
  // stablecoin Rebalance card. Not on an incomplete read (`walletPaxgRaw`).
  // An earlier period's record is settled against this read first: nothing else does it once the contribution is gone.
  // `allocationMeasure`: only on a portfolio the Rebalance and the plan trust too (no unknown or stale value in it).
  const topUpNowMs = args.contributionSchedule?.nowMs ?? Date.now(), storedRecord = args.contributionSchedule?.record ?? null;
  const recordNow = sched.record ?? (storedRecord && scheduleNow && !usdcMissing ? detectLegCompletions(storedRecord, scheduleNow, topUpNowMs, { readAtMs: pricedAsOf ?? null, walletPaxgRaw, solFollowedAtMs }) : storedRecord);
  const goldTopUp = goldPurchaseOn && args.goldSellBlocked !== true && args.countedRwaUnvalued !== true && allocationMeasure != null && args.contributionPeriodPending !== true && walletPaxgRaw != null
    ? decideGoldTopUp({
        goal, rwa: goldMeasure, bufferTargetUsd: requiredBufferUsd, stableUsd: rebalanceAssessment.stableAssetValueUsd,
        // Never the USDC this period's contribution has spoken for (owner, 2026-12-28: GOLD_THREE_PART_RECORD).
        walletUsdcAboveBufferUsd: usdcAboveBufferNow == null ? null : Math.max(0, usdcAboveBufferNow - dcaReservedUsdAll),
        planReservedUsd: dcaReservedUsdAll, planGoldOpenUsd: recordNow ? openLegs(recordNow).reduce((sum, l) => sum + (l.targetId === "paxg" ? l.usd : 0), 0) : 0,
        rebalanceShows: rebalanceCard?.is_actionable === true,
        purchaseOnItsWay: goldBuyOnItsWay || (recordNow != null && (inAppPurchaseUnsettled(recordNow, "paxg", topUpNowMs) || inAppPurchaseUnsettled(recordNow, "sol", topUpNowMs))),
      })
    : null;
  const goldTopUpCard = buildGoldTopUpCard(goldTopUp, pricedAsOf ?? 0);
  // Its USDC is not offered to Kamino as well.
  const goldTopUpTakesUsd = goldTopUp?.kind === "buy" ? goldTopUp.amountUsd : 0;
  // Step 18E — a PROVEN material crypto_to_stables need (calculation allowed) suppresses new staking.
  const rebalanceOverride = {
    card: rebalanceCard,
    ...(goldSaleCard ? { goldSale: goldSaleCard, ...(rwaIsOff ? { goldSaleBesideBuffer: true } : {}) } : {}),
    ...(goldTopUpCard ? (goldTopUp?.kind === "buy" ? { goldTopUp: goldTopUpCard } : { goldAddContribution: goldTopUpCard }) : {}),
    material: isRebalanceMaterial(rebalanceAssessment),
    materialCryptoToStables: isMaterialCryptoToStables(rebalanceAssessment),
  };
  // Sourced per-asset prices for the modal's token amounts: SOL from the wallet
  // read, BTC/ETH from the manual positions' own sourced price feed.
  const legPrices: ContributionLegPrices = {};
  if (typeof solPrice === "number" && solPrice > 0) legPrices.sol = solPrice;
  const heldGoldPrice = positions.find(isGoldPosition)?.priceUsd; // only while the gold class is on and PAXG is held
  if (typeof heldGoldPrice === "number" && heldGoldPrice > 0) legPrices.paxg = heldGoldPrice;
  for (const e of external) {
    const sym = e.symbol.toUpperCase();
    if (typeof e.priceUsd === "number" && e.priceUsd > 0) {
      if (sym === "BTC") legPrices.btc = e.priceUsd;
      if (sym === "ETH") legPrices.eth = e.priceUsd;
    }
  }
  // PROGRESS (2026-12-07): read from the period's execution records — the recorded USD values, never today's prices.
  // What the host saves: never a PAXG part closed on this read only (closedAtTarget).
  const recordToSave = sched.goldClosedForNow && sched.record ? unskipGoldPart(sched.record) : sched.record;
  const periodProgress = args.contributionSchedule && sched.record
    // A PAXG part cut to the target (P7): what remains is what can still be bought.
    ? contributionPeriodProgress(goldCut != null ? { ...sched.record, legs: sched.record.legs.map((l) => (l.targetId === "paxg" && l.completedAtMs == null ? { ...l, usd: goldCut } : l)) } : sched.record)
    : null;
  const executedUsdById = Object.fromEntries((sched.record?.legs ?? []).filter((l) => l.completedAtMs != null && l.executedUsd != null).map((l) => [l.targetId, l.executedUsd])) as DcaCardProgress["executedUsdById"];
  const cardProgress: DcaCardProgress | null = periodProgress && periodProgress.status !== "completed"
    ? { status: periodProgress.status, completedUsd: periodProgress.completedUsd, remainingUsd: periodProgress.remainingUsd, percent: periodProgress.percent, executedUsdById, ...(sched.record && goldPartSkipped(sched.record) ? { goldSkipped: true } : {}),
        ...(sched.record && splitContribution?.occasionalSource != null && closedAtTarget(sched.record, args.contributionSchedule?.nowMs ?? 0) !== sched.record ? { goldAtTarget: true } : {}) }
    : null;
  const dcaCards = splitApplies && splitContribution ? buildContributionSplitCards(splitContribution, legPrices, cardProgress) : null;
  // "Get USDC" goes BEFORE the DCA cards. It is derived, never stored: with enough USDC it is not produced.
  // …but NOT for an occasional contribution (2026-12-08): its card is always there, so a card (and Top Pick) asking for
  // USDC would be there for good. Its own review says what is missing ("Add 601 USDC to Continue").
  const getUsdc = dcaCards && dcaFunding && splitContribution?.occasionalSource == null ? buildGetUsdcSuggestion(dcaFunding) : null;
  const splitCards = dcaCards && getUsdc
    ? { cards: [getUsdc.card, ...dcaCards.cards], contributionReviewById: { ...dcaCards.contributionReviewById, [getUsdc.card.id]: getUsdc.review } }
    : dcaCards;

  // INVESTMENT EXECUTION (2026-12-07, dcaReview): "Review" opens one review with a row and an action per asset.
  // SOL is the in-app USDC → SOL swap for the SOL amount, built here and ONLY while the wallet's eligible USDC (above
  // the Safety Buffer, on this read) covers it — the source is USDC that is in the wallet, never an assumed one.
  const generatedAtIso = new Date(pricedAsOf ?? Date.now()).toISOString();
  const openSolUsd = splitApplies && splitContribution ? splitContribution.legs.filter((l) => l.targetId === "sol" && l.applies).reduce((sum, l) => sum + l.usd, 0) : 0;
  const scheduleNowMs = args.contributionSchedule?.nowMs ?? Date.now();
  // One purchase at a time (inAppPurchaseUnsettled). The SOL half can only ever wait for a user with an RWA target.
  const solWaits = inAppPurchaseUnsettled(sched.record, "paxg", scheduleNowMs), goldWaits = inAppPurchaseUnsettled(sched.record, "sol", scheduleNowMs);
  const dcaSolSwap = openSolUsd > 0 && !solWaits && dcaSolPurchaseFunded(dcaFunding)
    ? buildDcaSwapAction({
        actionId: DCA_SOL_ACTION_ID, suggestionId: DCA_SOL_ACTION_ID, generatedAt: generatedAtIso,
        planKind: "staged_excess_usdc_dca", sourceAssetId: SWAP_USDC.mint, sourceUnitPriceUsd: 1,
        targetAssetId: SWAP_WSOL.mint, targetSymbol: SWAP_WSOL.symbol, targetDecimals: SWAP_WSOL.decimals, amountUsd: openSolUsd,
      })
    : null;
  // The PAXG purchase (RWA target, stage 5), the same way — ONLY while the purchase button is switched on (ON since 2026-12-30),
  // and never while one is on its way.
  const openGoldUsd = splitApplies && splitContribution && goldBlock == null ? splitContribution.legs.filter((l) => l.targetId === "paxg" && l.applies).reduce((sum, l) => sum + l.usd, 0) : 0;
  const dcaGoldSwap = openGoldUsd > 0 && !goldWaits && !solWaits && dcaGoldPurchaseFunded(dcaFunding)
    ? buildDcaSwapAction({
        actionId: DCA_GOLD_ACTION_ID, suggestionId: DCA_GOLD_ACTION_ID, generatedAt: generatedAtIso,
        planKind: "staged_excess_usdc_dca", sourceAssetId: SWAP_USDC.mint, sourceUnitPriceUsd: 1,
        targetAssetId: APPROVED_GOLD_TOKEN.mint, targetSymbol: APPROVED_GOLD_TOKEN.symbol, targetDecimals: APPROVED_GOLD_TOKEN.decimals, amountUsd: openGoldUsd,
      })
    : null;
  // NOTHING TO DO IN THE DCA BUT GET USDC → ONLY GET USDC SHOWS (Ashot, 2026-12-07). While Get USDC is on the rail,
  // the DCA card is left out when nothing in it can be done without more USDC: no BTC / ETH to update, and the SOL
  // purchase cannot be made (not enough USDC, or one already being confirmed). When BTC or ETH is still to do, or
  // SOL can already be bought, the DCA card stays below Get USDC — insufficient USDC never blocks those. Once the
  // USDC arrives, Get USDC goes and the DCA card is back by itself. Its review (dcaReviewById) is still built either
  // way, so a review already open keeps showing what the wallet does.
  const dcaHiddenBehindGetUsdc = getUsdc != null && splitContribution != null &&
    !splitContribution.legs.some((l) => l.applies && (l.targetId === "btc" || l.targetId === "eth")) &&
    dcaSolSwap?.status !== "ready" && dcaGoldSwap?.status !== "ready";
  const shownSplitCards = splitCards && dcaHiddenBehindGetUsdc
    ? { ...splitCards, cards: splitCards.cards.filter((c) => c.id !== CONTRIBUTION_DCA_CARD_ID) }
    : splitCards;
  const dcaReview = (() => {
    // A record that only watches (an occasional plan between contributions) has nothing to review.
    const fromRecord = args.contributionSchedule && sched.record && sched.record.legs.length > 0 ? sched.record : null;
    const legs = splitApplies && splitContribution
      ? splitContribution.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, open: l.applies, executedUsd: executedUsdById[l.targetId] ?? null, addedAmount: sched.record?.legs.find((r) => r.targetId === l.targetId)?.addedAmount ?? null }))
      : fromRecord ? fromRecord.legs.map((l) => ({ targetId: l.targetId, usd: l.usd, open: l.completedAtMs == null, executedUsd: l.executedUsd, addedAmount: l.addedAmount ?? null })) : null;
    if (!legs) return null;
    // No card, and the period is not finished: the contribution cannot go ahead on this read.
    // On a read without the USDC the whole review waits, whatever the Safety Buffer looks like: nothing is recorded on it either.
    const paused = usdcMissing && !(fromRecord != null && periodCompleted(fromRecord)) ? "usdc" as const : splitApplies || (fromRecord != null && periodCompleted(fromRecord))
      ? null
      // The wallet's USDC has no price: the buffer looks short, but nobody knows that it is.
      : sched.blockers.includes("safety_buffer_not_fully_funded") ? (args.positions.some((p) => p.mint === KLEND_DIRECT_USDC_IDENTITY.liquidityMint && p.type === "token" && (p.uiAmount ?? 0) > 0 && p.valueUsd == null) ? "prices" as const : "safety_buffer" as const)
        : "other" as const;
    // THE CRYPTO PART KEEPS ITS $50 (owner, 2026-12-30): would PAXG be left out of this plan for that, on this read? `mayBuy`
    // null: as the measurement says; true: as if PAXG had a price (the no-price row promises that it comes back).
    const goldKeptForCrypto = (mayBuy: true | null) => {
      if (!fromRecord || !goldMeasure || !allocationMeasure || rebalanceTarget == null || typeof rebalanceTarget.targetCryptoPct !== "number") return null;
      const usd = fromRecord.contributionUsd;
      // USDC that arrived is already in the measured portfolio (`splitOf`): taken out, as when the contribution was split.
      const inWallet = isOccasionalRecord(fromRecord) && occasionalSourceOf(fromRecord) === "new_usdc" && !occasionalActedOn(fromRecord);
      const measure = inWallet ? { totalUsd: Math.max(0, allocationMeasure.totalUsd - usd), stableUsd: Math.max(0, allocationMeasure.stableUsd - usd) } : allocationMeasure;
      const part = decideGoldPart({ sharePct: goldMeasure.targetRwaPct, contributionUsd: usd, addedUpBeforeUsd: goldAddedUpBefore(fromRecord, fromRecord.periodId),
        mayBuy: mayBuy ?? goldMeasure.monthlyPlanMayBuyGold, roomUsd: mayBuy ? goldMeasure.recommendedRwaUsd ?? 0 : goldRoomUsd });
      return goldPartBesideCrypto({ ...measure, monthlyContributionUsd: usd, targetCryptoPct: rebalanceTarget.targetCryptoPct, heldGrowthTargetIds: dcaEligibleGrowthTargetIds(external.map((e) => e.symbol)), riskLevel: goal?.risk_tolerance ?? null }, part).leftOut;
    };
    // PAXG has no price, and that alone keeps it out: the review says so (owner, 2026-12-28).
    const goldNoPrice = fromRecord && goldMeasure && scheduleNow && goldKeptForCrypto(true) == null && goldLeftOutForPrice({
      goldPriced: goldMeasure.goldPriced, bufferComplete: safetyBufferAssessment.presentationState === "complete", sharePct: goldMeasure.targetRwaPct,
      contributionUsd: fromRecord.contributionUsd, addedUpBeforeUsd: goldAddedUpBefore(fromRecord, fromRecord.periodId), recommendedRwaUsd: goldMeasure.recommendedRwaUsd,
    }) ? { kind: "no_price" as const, returns: !periodAmountsFixed(fromRecord, scheduleNow.walletUsdcRaw) } : null;
    // Its share is too small, or RWA was switched on after something was bought: the review says that too (owner, 2026-12-29).
    // The NEXT plan's amount, in the cadence's own amount (review 2026-12-31): the goal's figure is PER MONTH, so a weekly,
    // bi-weekly or quarterly plan is one week's, two weeks' or one quarter's of it ($50 a month paid quarterly is $150). A monthly
    // plan's is the figure itself, and an occasional plan's the amount per contribution, both exactly as before.
    const goalPerMonthUsd = occasionalGoalAmountUsd(goal?.monthly_saving_goal);
    const nextPlanUsd = goalPerMonthUsd != null && fromRecord && !isOccasionalRecord(fromRecord) ? contributionAmountPerPeriodUsd(goalPerMonthUsd, goal?.contribution_frequency) ?? goalPerMonthUsd : goalPerMonthUsd;
    const goldLeftOutNow = fromRecord && goldMeasure && allocationMeasure && scheduleNow && args.countedRwaUnvalued !== true
      ? goldLeftOutWhy(fromRecord, { sharePct: goldMeasure.targetRwaPct, mayBuy: goldMeasure.monthlyPlanMayBuyGold, roomUsd: goldRoomUsd, nextUsd: nextPlanUsd,
          fixed: isOccasionalRecord(fromRecord) ? occasionalActedOn(fromRecord) : periodAmountsFixed(fromRecord, scheduleNow.walletUsdcRaw), keepsCrypto: goldKeptForCrypto(null) }) : null;
    // The approved sentence names the ONE part PAXG would take from: SOL, or BTC or ETH added by hand (owner, 2026-12-31:
    // "4. agree"). Two or more parts dropping out: the row has the sentence that names none (owner, 2026-12-31: "Yes, I
    // approve"; until then that plan's review said nothing about PAXG).
    const goldKeptPart = goldLeftOutNow?.kind === "keeps_crypto" ? goldKeptPartsToSay(goldLeftOutNow.forIds) : null;
    const goldLeftOut = goldNoPrice || (goldLeftOutNow?.kind !== "keeps_crypto" ? goldLeftOutNow
      : goldKeptPart ? { kind: "keeps_crypto" as const, partUsd: goldLeftOutNow.partUsd, forId: goldKeptPart } : null);
    return buildDcaReview({
      goldLeftOut,
      cardId: CONTRIBUTION_DCA_CARD_ID,
      cadenceWord: splitContribution?.cadenceWord ?? (fromRecord ? contributionCadenceWord(fromRecord.frequency) : undefined),
      periodDueAtMs: splitContribution?.schedule?.dueAtMs ?? fromRecord?.dueAtMs ?? null,
      contributionUsd: splitContribution?.contributionUsd ?? fromRecord?.contributionUsd ?? 0,
      legs,
      funding: splitApplies ? dcaFunding : null,
      progress: periodProgress,
      solSwapReady: dcaSolSwap?.status === "ready",
      solConfirming: solSwapAwaitingConfirmation(fromRecord),
      ...(solLastFailed(fromRecord) ? { solLastFailed: true } : {}),
      prices: legPrices,
      paused,
      occasionalSource: splitContribution?.occasionalSource ?? occasionalSourceOf(fromRecord),
      ...(occasionalGoalAmountUsd(goal?.monthly_saving_goal) == null ? { nextNeedsUsdc: true } : {}),
      ...(args.walletUsdcMissing ? { readPartial: true } : {}),
      ...(periodProgress ? { actedOn: periodProgress.status === "partially_completed" } : {}),
      ...(legs.some((l) => l.targetId === "paxg")
        ? { gold: { block: goldBlock, swapReady: dcaGoldSwap?.status === "ready", skipped: fromRecord != null && goldPartSkipped(fromRecord), ...(goal == null ? {} : !userSwitchedGoldOn(goal.rwa_opt_in) ? { skipFixedBy: "rwa_off" as const } : goldTargetReachedFor(legs.find((l) => l.targetId === "paxg")?.usd ?? 0) ? { skipFixedBy: "target_reached" as const } : { canUnskip: true }), ...(goldSwapAwaitingConfirmation(fromRecord) ? { confirming: true, unclear: goldSwapUnclear(fromRecord, args.contributionSchedule?.nowMs ?? 0) } : goldLeftUnclear(fromRecord) ? { leftUnclear: true } : goldLastFailed(fromRecord) ? { lastFailed: true } : {}), ...(goldCut != null && goldLegPlannedUsd != null ? { cutFromUsd: goldLegPlannedUsd } : {}), ...(goldPartAtLimit(legs.find((l) => l.targetId === "paxg")?.usd ?? 0, sched.record?.goldPlan) ? { atLimit: true } : {}) } }
        : {}),
      ...(solWaits && fromRecord?.nextDueAtMs != null && fromRecord.frequency !== "occasional" && scheduleNowMs >= fromRecord.nextDueAtMs ? { nextPlanWaits: true } : {}),
      ...(solWaits ? { waitsForOther: "sol" as const } : goldWaits ? { waitsForOther: "paxg" as const } : {}),
      ...((solWaits && !goldSwapAwaitingConfirmation(sched.record)) || (!solWaits && goldWaits && !solSwapAwaitingConfirmation(sched.record)) ? { otherFinished: true } : {}),
    });
  })();

  // The plan-backed BUFFER candidate is now normalized into the assessment above — do not also pass it to the
  // engine as a contributionSuggestion. When the split applies it REPLACES the single SOL DCA candidate.
  // WITH A SCHEDULE the split is the one scheduled DCA: the older single-asset DCA never steps in when the schedule
  // shows none (period completed, date not arrived, no frequency…) — it knows nothing of periods and would be the
  // duplicate the period record exists to prevent (found 2026-12-07: "Add $1,000 of SOL" after a completed December).
  // While DCA cards show, the older stable-yield card (Demo's Kamino card) is listed by the rail BELOW them, not
  // ranked by the engine above them. The real-wallet in-app deposit card has its own rule (appended last).
  const stableYieldBelowDca = splitApplies && stableYield.suggestion != null;
  const contributionCandidate = splitApplies || args.contributionSchedule ? null : (contribution.suggestion?.category === "buffer" ? null : contribution.suggestion);

  // THE KAMINO DEPOSIT CARD IS DECIDED BEFORE THE ENGINE RUNS: while it shows there is something left to do, so the
  // engine must not say "On Track". It is the only card for a real wallet's idle USDC: the older "Put Stablecoins to
  // Work" review, which had no in-app step, was removed (owner, 2026-12-25: "remove the old card"). Evaluated
  // through the SAME deterministic runtime adapter the /testing page uses; real-wallet path only.
  const directLending = dataMode !== "real_wallet" ? null : (() => {
    // Exact-mint canonical USDC only (16H-S.4): aggregate direct wallet balances of the exact mint —
    // never symbol matches, never cTokens/vault shares/bridged/receipt tokens.
    let canonicalUsdcRawUnits: bigint | null = null;
    let canonicalUsdcUsd = 0;
    for (const p of positions) {
      if (p.mint === KLEND_DIRECT_USDC_IDENTITY.liquidityMint && p.type === "token" && p.detection === "direct_wallet_balance") {
        try { canonicalUsdcRawUnits = (canonicalUsdcRawUnits ?? 0n) + BigInt(p.amount); } catch { /* malformed base units → ignore leg */ }
        if (typeof p.uiAmount === "number" && typeof p.priceUsd === "number") canonicalUsdcUsd += p.uiAmount * p.priceUsd;
      }
    }
    const checkedAt = pricedAsOf != null ? new Date(pricedAsOf).toISOString() : new Date().toISOString();
    // Suitability via the EXISTING rule (fail-closed; no invented questionnaire). Derived first: the
    // capital policy below needs the user's recognized risk profile to size anything.
    const derivedSuitability = deriveDirectLendingSuitability(goal);
    const suitability = directLendingSuitability ?? derivedSuitability;
    // Deterministic amount via the EXISTING 16F builder (component override wins if supplied): the USDC
    // above the Safety Buffer plus the share of the buffer that may sit in Kamino SOL/BTC (product-decision
    // amendments of 2026-12-01 and 2026-12-16 — up to 100% of the buffer for Medium, High and, since 2026-12-25, Very High). Buffer money already
    // in Kamino SOL/BTC is passed in so it is not counted twice. The name `excessUsd` is historical — it is the
    // whole eligible amount.
    const kaminoDirectBufferUsd = bufferCoverage.sources
      .filter((s) => s.positionClass === "kamino_direct")
      .reduce((sum, s) => sum + (Number.isFinite(s.verifiedLiquidValueUsd) ? s.verifiedLiquidValueUsd : 0), 0);
    const capital = directLendingExcessUsd !== undefined
      ? null
      : deriveDirectLendingDepositCapital({ buffer, canonicalUsdcUsd, bufferCountedUsdcUsd: buffer?.stableUsd ?? 0, pricesFresh: pricedAsOf != null, checkedAt, userRiskProfileId: derivedSuitability.userRiskProfileId, kaminoDirectBufferUsd });
    // THE DCA COMES FIRST (Ashot, 2026-12-07): the USDC it has spoken for is not offered to Kamino as well — it comes
    // out of the part above the Safety Buffer, never out of the buffer share. (All of it, as always: where the plan
    // cannot use it yet, it is Rebalance that may — see above — not a deposit.)
    // AND SO DOES REBALANCE (owner decision 2026-12-17, from his 2026-12-16 words "We don't want them all to go to Kamino SOL/BTC"): the wallet USDC
    // its card swaps into SOL is left out the same way. The two never overlap (Rebalance draws on what the DCA leaves),
    // except where the plan cannot use its USDC yet — then the cap below holds the sum to what is above the buffer.
    // WHAT IS ABOVE THE BUFFER IS MEASURED WITHOUT THE POLICY'S $250 MINIMUM (found in review, 2026-12-17): under $250 the
    // policy's own "above" is 0, and those dollars were then offered to Kamino as buffer money while the DCA held them.
    const aboveBufferNowUsd = Math.max(capital?.aboveBufferUsd ?? 0, usdcAboveBufferNow ?? 0);
    const planReservedUsd = capital ? Math.min(dcaReservedUsdAll + rebalanceTakesWalletUsd + goldTopUpTakesUsd, aboveBufferNowUsd) : 0;
    const capitalAfterPlan = capital && planReservedUsd > 0
      ? (() => {
          // Out of the part above the buffer first; and never more than the wallet's USDC less what is spoken for.
          const aboveUsd = Math.max(0, capital.aboveBufferUsd - planReservedUsd);
          const totalUsd = Math.max(0, Math.min(aboveUsd + capital.fromBufferUsd, canonicalUsdcUsd - planReservedUsd));
          const round = (n: number) => Math.round(n * 100) / 100;
          const aboveBufferUsd = round(Math.min(aboveUsd, totalUsd));
          return { totalUsd: round(totalUsd), aboveBufferUsd, fromBufferUsd: round(totalUsd - aboveBufferUsd) };
        })()
      : capital;
    const excessUsd = directLendingExcessUsd !== undefined ? directLendingExcessUsd : capitalAfterPlan && capitalAfterPlan.totalUsd > 0 ? capitalAfterPlan.totalUsd : null;
    const market: KlendDirectUsdcMarketSnapshot | undefined = klendMarketSnapshot;
    const capacityCovers = market != null && excessUsd != null ? capacityCoversAmount(market, excessUsd) : false;
    const marketInput = market ? toRuntimeMarketInput(market) : undefined;
    const dl = evaluateDirectLendingForRail({
      canonicalUsdcMint: canonicalUsdcRawUnits != null ? KLEND_DIRECT_USDC_IDENTITY.liquidityMint : null,
      canonicalUsdcRawUnits: canonicalUsdcRawUnits != null ? Number(canonicalUsdcRawUnits) : null,
      pricesFresh: pricedAsOf != null,
      bufferRequiredResolved: buffer != null,
      bufferSufficiencyResolved: buffer != null,
      bufferFullyFundedByLiquidCoverage: buffer?.fullyFunded === true,
      excessDeterministicAmountUsd: excessUsd,
      suitability,
      // 17A — read the canonical mounted existing-position (never an independent cToken scan that can drift).
      holdsExactCToken: positions.some((p) => p.candidateId === "kamino_usdc_lending" && p.existingPositionOnly === true),
      approvedTopUpRulePasses: false,
      klendMarket: marketInput && capacityCovers
        ? { apy: marketInput.apy, availability: marketInput.availability, capacity: { fresh: marketInput.capacity.fresh, sufficientForAmount: capacityCovers } }
        : marketInput, // when capacity does not cover the amount, keep the snapshot's own (insufficient) capacity
    });
    const depositRaw = depositAmountRawFromExcess({ excessUsd, walletUsdcRaw: canonicalUsdcRawUnits, walletUsdcUsd: canonicalUsdcUsd });
    return {
      dl,
      // 17H.1 — AND-narrowed with the completeness direct-lending gate (never enables; only suppresses).
      shows: dl.emit && completeness.gates.directLending === "allowed",
      depositRaw,
      // How much of the deposit is Safety Buffer money, and what is left in the wallet — shown on the review.
      fromBufferRaw: depositRaw != null && capitalAfterPlan != null && capitalAfterPlan.fromBufferUsd > 0
        ? depositAmountRawFromExcess({ excessUsd: capitalAfterPlan.fromBufferUsd, walletUsdcRaw: canonicalUsdcRawUnits, walletUsdcUsd: canonicalUsdcUsd })
        : null,
      staysInWalletRaw: depositRaw != null && canonicalUsdcRawUnits != null ? (canonicalUsdcRawUnits - BigInt(depositRaw)).toString() : null,
      measuredApyPct: marketInput?.apy.measuredApyPct ?? null,
      checkedAt,
      // For the Portfolio row's Deposit: the same snapshot, the part above the buffer only.
      aboveBufferRaw: aboveBufferRawFromUsd({
        aboveBufferUsd: buffer == null ? null : deriveUsdcAboveBufferUsd({ buffer, canonicalUsdcUsd, bufferCountedUsdcUsd: buffer.stableUsd ?? 0, pricesFresh: pricedAsOf != null, checkedAt, userRiskProfileId: derivedSuitability.userRiskProfileId }),
        walletUsdcRaw: canonicalUsdcRawUnits ?? 0n,
        walletUsdcUsd: canonicalUsdcUsd,
      }),
    };
  })();
  const engineResult = runSuggestionEngine(
    buildSuggestionEngineInputs({
      positions,
      pricedAsOf,
      savedGoal: goal ?? null,
      value: { totalUsd: value.totalUsd, anyUnpriced: value.anyUnpriced },
      safetyBuffer: buffer,
      allocation: allocationInput,
      liveMarket: args.liveMarket ?? (dataMode === "demo_fixture" ? DEMO_LIVE_MARKET_FIGURES : null),
      ...(args.orcaExitCardEnabled !== undefined ? { orcaExitCardEnabled: args.orcaExitCardEnabled } : {}),
    }),
    pricedAsOf ?? 0,
    contributionCandidate,
    stableYield.suggestion,
    completeness.gates,
    rebalanceOverride,
    trimOverride,
    positionOptimizationOverride,
    bufferOverride,
    // Step 21E — the canonical On Track inputs. The engine derives ONE OnTrackAssessment in Stage B (after the
    // actual candidate set is assembled) from the SHARED Safety Buffer + Rebalance assessments + completeness;
    // the legacy bucket-allocation On Track rule is no longer mounted. No second calculation is introduced.
    // No On Track while PAXG is to be sold with RWA off (its measurement has no RWA part to say so; owner's decision 7).
    rwaIsOff && goldSaleRequest ? undefined : { safetyBufferAssessment, rebalanceAssessment, portfolioCompleteness: completeness.result },
    // The rail lists two cards itself: the in-app deposit card (last), and, while a DCA shows, Demo's Kamino card (right
    // below the DCA cards, never Top Pick). Both still count as something left to do, so On Track does not appear.
    { inAppDepositShows: directLending?.shows === true, stableYieldListedByRail: stableYieldBelowDca },
  );
  const cards = toSuggestionCards(engineResult.suggestions);
  const placedSplitCards = shownSplitCards;
  // Insert the allocation-split contribution cards (SOL leg + USDC leg) BEFORE any review-style card
  // (Position Optimization "Review Your SOL Exposure" / Capital Efficiency "Review Idle Assets"):
  // actionable contribution plans read above the informational reviews. Otherwise appended last.
  // Never Top Pick, never reorders anything else.
  if (placedSplitCards) {
    // THE DCA'S PLACE IN THE PRIORITY ORDER (topPick.CATEGORY_PRIORITY: … staking 5, stable_yield 6, dca 7,
    // position_optimization 8, on_track 99): after everything ranked above it, before the reviews and the informational
    // On Track cards. No other card changes place because of it.
    const reviewIdx = cards.findIndex((c) => c.type === "review_yield_strategy" || c.type === "review_idle_assets" || c.type.startsWith("on_track"));
    if (reviewIdx >= 0) cards.splice(reviewIdx, 0, ...placedSplitCards.cards);
    else cards.push(...placedSplitCards.cards);
    // BELOW THE REBALANCE CARD, always (2026-12-08): wherever the engine listed Rebalance, the DCA cards (Add USDC for
    // Your Plan included) come after it.
    const rebalanceAt = rebalanceOverride.card ? cards.findIndex((c) => c.id === rebalanceOverride.card?.id) : -1;
    const firstDcaAt = cards.findIndex((c) => placedSplitCards.cards.some((d) => d.id === c.id));
    if (rebalanceAt >= 0 && firstDcaAt >= 0 && firstDcaAt < rebalanceAt) {
      const moved = cards.filter((c) => placedSplitCards.cards.some((d) => d.id === c.id));
      const rest = cards.filter((c) => !moved.includes(c));
      const at = rest.findIndex((c) => c.id === rebalanceOverride.card?.id);
      cards.splice(0, cards.length, ...rest.slice(0, at + 1), ...moved, ...rest.slice(at + 1));
    }
    // KAMINO GOES JUST BELOW THE DCA (Ashot, 2026-12-07) — as the in-app deposit card already does for real wallets
    // (it is appended last). The older stable-yield card (Demo) is listed here, after the last DCA card, never Top Pick.
    if (stableYieldBelowDca && stableYield.suggestion) {
      const [yieldCard] = toSuggestionCards([{ ...stableYield.suggestion, is_top_pick: false }]);
      const lastDca = cards.reduce((at, c, i) => (placedSplitCards.cards.some((d) => d.id === c.id) ? i : at), -1);
      if (yieldCard) cards.splice(lastDca + 1, 0, yieldCard);
    }
  }

  // Step 16H-S.3/S.4 — the approved Kamino Direct USDC-lending suggestion, evaluated through the SAME
  // deterministic runtime adapter the /testing page uses. Governance is derived from the activation
  // record (never hardcoded). LIVE inputs wired here: exact-canonical-USDC raw balance (16H-S.4),
  // verified liquid Safety Buffer coverage, and — when supplied by the caller's live market hook — the
  // on-chain KLend APY/availability/capacity snapshot. The deterministic excess amount (16F
  // eligible-capital) and the live market snapshot are supplied by the component layer; when absent
  // the adapter FAIL-CLOSES and appends no card (production output unchanged). Demo never emits
  // (real-wallet-only path). Appended last → never Top Pick, never reorders other suggestions.
  let directLendingSuppression: RuntimeSuppressionReason | null = null;
  const lendReviewById: Record<string, RailLendReview> = {};
  // A REBALANCE WHOSE USDC SITS IN KAMINO STARTS WITH A WITHDRAWAL. Where an in-app withdrawal can
  // reach that position, the Rebalance review's own button withdraws EXACTLY the amount the card
  // names — the user is never asked to type it. Otherwise the review keeps its hand-off to Kamino.
  // Once the withdrawal lands and the wallet is read again, the same card is the ordinary USDC → SOL swap.
  if (rebalanceCard?.is_actionable === true && usdcSource.requiresPriorWithdrawal === true) {
    const kamino = positions.find((p) => p.id === usdcSource.selectedSourcePositionIds[0]);
    const withdrawal = kamino ? withdrawAmountRawFromSuggestion({ suggestedUsd: rebalanceCard.amount?.valueUsd ?? null, positionRaw: kaminoWithdrawableRaw(kamino) }) : null;
    if (withdrawal != null) {
      lendReviewById[rebalanceCard.id] = {
        ...buildLendWithdrawReview({ id: rebalanceCard.id, ...withdrawal }),
        generatedAt: pricedAsOf != null ? new Date(pricedAsOf).toISOString() : new Date().toISOString(),
      };
    }
  }
  // The Safety Buffer move's two steps run from its review's footer (step 1: the vault, everything; step 2: the gap).
  if (bufferMove != null && cards.some((c) => c.id === BUFFER_SUGGESTION_ID)) {
    lendReviewById[BUFFER_SUGGESTION_ID] = buildBufferMoveLendReview(BUFFER_SUGGESTION_ID, bufferMove);
  } else if (bufferWithdraw != null && cards.some((c) => c.id === BUFFER_SUGGESTION_ID)) {
    lendReviewById[BUFFER_SUGGESTION_ID] = buildBufferWithdrawLendReview(BUFFER_SUGGESTION_ID, bufferWithdraw);
  }
  if (directLending) {
    const { dl } = directLending;
    // 17H.1 — AND-narrow with the completeness direct-lending gate (never enables; only suppresses).
    if (dl.emit && directLending.shows) {
      // The card can open the in-app deposit review when the excess converts to a depositable amount
      // (whole cents, at least 1 USDC, never more than the wallet holds). Otherwise it stays as it was.
      if (directLending.depositRaw != null) {
        // No trusted rate (2026-12-01): the same review, saying the rate is not available and handing off to Kamino's
        // own app — no in-app deposit. Its button is then plain "Review", as on the staking card without a rate.
        const rateUnavailable = dl.rateAvailable === false;
        lendReviewById[dl.card.id] = {
          ...buildLendDepositReview({ id: dl.card.id, amountRaw: directLending.depositRaw, measuredApyPct: rateUnavailable ? null : directLending.measuredApyPct, fromBufferRaw: directLending.fromBufferRaw, staysInWalletRaw: directLending.staysInWalletRaw, rateUnavailable }),
          generatedAt: directLending.checkedAt,
        };
        cards.push({ ...dl.card, cta: { ...dl.card.cta, label: rateUnavailable ? "Review" : LEND_CARD_REVIEW_LABEL } });
      } else {
        cards.push(dl.card);
      }
    } else directLendingSuppression = dl.suppressionReason;
  }

  // GET USDC IS THE TOP PICK WHENEVER IT SHOWS (Ashot, 2026-12-07): without the USDC the scheduled contribution cannot
  // start, so it is the one thing to do first. There is exactly one Top Pick, so whichever card the engine chose gives
  // it up for as long as Get USDC is on the rail — and gets it back, by the engine's own choice, once the USDC is there.
  // …EXCEPT BESIDE A REBALANCE CARD (2026-12-08): the DCA and its Add USDC card sit below Rebalance, which keeps the
  // Top Pick the engine gave it.
  // …and beside a gold sale that can be suggested (stage 6, PROPOSED): it stands in the Rebalance card's place.
  const rebalanceShown = (rebalanceOverride.card?.is_actionable === true && cards.some((c) => c.id === rebalanceOverride.card?.id)) || (goldSaleCard?.is_actionable === true && cards.some((c) => c.id === goldSaleCard.id));
  if (getUsdc && !rebalanceShown) {
    for (let i = 0; i < cards.length; i++) {
      const top = cards[i].id === getUsdc.card.id;
      if (cards[i].is_top_pick !== top || top) cards[i] = { ...cards[i], is_top_pick: top, badge: top ? "Top Pick" : "" };
    }
  }

  // THE TOP PICK IS ALWAYS THE FIRST CARD IN THE FEED (Ashot, 2026-12-07: "top pick always should be on the top of
  // suggestions"). Whichever card holds it — the engine's choice, or Get USDC — is moved to the top; every other card
  // keeps its place relative to the rest. (The card mapper still does not sort — fixture "Mh"; this is the rail's own
  // last word on the order.) The cards added after this — the Kamino deposit, Sell / Burn, the completed DCA — are
  // never the Top Pick, so they cannot end up above it.
  // The USDC could not be read (2026-12-29): the Safety Buffer only LOOKS short. Nothing asks to top it up on that.
  if (usdcMissing) { const at = cards.findIndex((c) => c.id === BUFFER_SUGGESTION_ID); if (at >= 0) cards.splice(at, 1); }
  const topPickAt = cards.findIndex((c) => c.is_top_pick);
  if (topPickAt > 0) cards.unshift(...cards.splice(topPickAt, 1));

  // THE COMPLETED PERIOD (Ashot, 2026-12-07): every planned asset is fulfilled → the DCA card is gone (nothing is left
  // to do) and ONE compact card stands LAST in the feed: the total invested, from the recorded values, and the
  // countdown to the next scheduled contribution. It comes from the current period's record alone, so completed cards
  // never pile up, and when the next period opens it gives way to that period's actionable DCA card.
  // An OCCASIONAL contribution has no next date to count down to: once done, the entry card is simply back.
  if (args.contributionSchedule && sched.record && sched.record.frequency !== "occasional" && periodProgress?.status === "completed") {
    cards.push(buildDcaCompletedCard({
      cadenceWord: contributionCadenceWord(sched.record.frequency),
      investedUsd: periodProgress.completedUsd,
      nextDueAtMs: sched.record.nextDueAtMs,
    }));
  }

  // Engine-owned review details, keyed by the SAME stable suggestion id the
  // cards use, so the rail can open the Review modal without re-running anything.
  const reviewDetailsById: Record<string, SuggestionReviewDetails> = {};
  const stakeActionById: Record<string, RailStakeAction> = {};
  for (const s of engineResult.suggestions) {
    if (s.reviewDetails) reviewDetailsById[s.id] = s.reviewDetails;
    // A suggestion the engine marked as an in-app native stake carries its exact amount to the review's footer.
    if (s.stakeExecution && /^[1-9][0-9]*$/.test(s.stakeExecution.amountLamports)) {
      stakeActionById[s.id] = { id: s.id, amountLamports: s.stakeExecution.amountLamports, apyText: stakeApyText(s.stakeExecution.apyPct), generatedAt: new Date(pricedAsOf ?? Date.now()).toISOString() };
    }
    // …or, when JitoSOL was the better option, the same footer carries the swap of that SOL for JitoSOL.
    const lst = s.lstStakeExecution;
    if (!s.stakeExecution && lst && /^[1-9][0-9]*$/.test(lst.amountLamports)) {
      stakeActionById[s.id] = {
        id: s.id, amountLamports: lst.amountLamports, apyText: stakeApyText(lst.apyPct), generatedAt: new Date(pricedAsOf ?? Date.now()).toISOString(),
        lst: { mint: lst.mint, symbol: lst.symbol, solPriceUsd: lst.solPriceUsd },
      };
    }
  }
  // Step 22F (slice 5) — the dashboard allocation summary consumes the SAME shared canonical target as Rebalance/DCA
  // (real-wallet only). Percentages appear only for a usable target (full/degraded); every non-usable state
  // (unavailable/blocked/unresolved/loading) carries null percentages so the dashboard shows a safe state, never a
  // risk-only fallback. Demo/testing get no summary (undefined) → the dashboard keeps its existing display.
  const targetSummary: RailTargetSummary | undefined =
    canonicalSummaryEligible
      ? {
          state: rebalanceTarget != null ? (rebalanceTarget.targetConfidence as RebalanceTargetState) : rebalanceTargetState,
          targetCryptoPct: rebalanceTarget?.targetCryptoPct ?? null,
          targetStablePct: rebalanceTarget?.targetStablePct ?? null,
          marketExcluded: rebalanceTarget?.marketExcluded ?? false,
          ...(rebalanceTarget?.rwa ? { rwa: { targetRwaPct: rebalanceTarget.rwa.targetRwaPct, portfolioCryptoPct: rebalanceTarget.rwa.portfolioCryptoPct, portfolioStablePct: rebalanceTarget.rwa.portfolioStablePct } } : {}),
        }
      : undefined;
  // Step 22F (slice 6/7) — the safe market-display summary (canonical path; derived ONCE from the shared context).
  const marketSummary: RailMarketSummary | undefined =
    canonicalSummaryEligible && targetContext ? deriveRailMarketSummary(targetContext) : undefined;
  // The plan-backed BUFFER contribution shares the buffer card's id (`top_up_buffer`) and is folded into the
  // SafetyBufferAssessment, so it is never rendered as its own card. When the buffer surfaces the specific
  // "unvetted USDC position" review, the authoritative modal is the buffer card's own reviewDetails ("Move Your
  // Safety Buffer USDC"); the contribution review would otherwise SHADOW it (the rail resolves contribution reviews
  // before reviewDetails), opening the wrong "Directing $X from your next contribution" modal. Drop it in that case.
  const contributionReviewById: Record<string, ContributionPlanReviewDetails> = {
    ...contribution.reviewById,
    ...(splitCards ? splitCards.contributionReviewById : {}),
    ...(dcaSolSwap?.status === "ready" && splitContribution
      ? { [DCA_SOL_ACTION_ID]: buildDcaSolPurchaseReview({ solUsd: openSolUsd, contributionUsd: splitContribution.contributionUsd, cadenceWord: splitContribution.cadenceWord, occasional: splitContribution.occasionalSource != null }) }
      : {}),
    ...(dcaGoldSwap?.status === "ready" && splitContribution
      ? { [DCA_GOLD_ACTION_ID]: buildDcaGoldPurchaseReview({ goldUsd: openGoldUsd, contributionUsd: splitContribution.contributionUsd, cadenceWord: splitContribution.cadenceWord, occasional: splitContribution.occasionalSource != null }) }
      : {}),
  };
  if (safetyBufferAssessment.bufferPositionReview != null) delete contributionReviewById[BUFFER_SUGGESTION_ID];
  // Step 23C.1 — exact quote-ready swap actions per card, derived ONLY through the Step-23A boundary adapters
  // (no financial recalculation here). USDC funding uses the coverage's $1 basis; native SOL uses the fresh SOL
  // price; the 0.1 SOL reserve is already enforced inside `nativeSolSource.technicallyAvailableLamports`.
  const swapActionById = deriveRailSwapActions({
    cards,
    generatedAt: generatedAtIso,
    rebalance: { assessment: rebalanceAssessment, usdcSource, nativeSolSource, usdcUnitPriceUsd: 1, solUnitPriceUsd: solPrice },
    trimHoldings: trimAssessment.candidateHoldings,
    contributionSuggestion: (contribution.suggestion as ContributionPlanSuggestion | null),
    ...(goldSaleNow?.outcome === "ready" && goldSaleRequest ? { goldSale: { amountRaw: goldSaleNow.amountRaw, unitPriceUsd: goldSaleRequest.priceUsd } } : {}),
  });
  // The consolidated DCA's SOL purchase — keyed by its own id, never by a card's (the DCA card itself has no swap).
  if (dcaSolSwap) swapActionById[DCA_SOL_ACTION_ID] = dcaSolSwap;
  if (dcaGoldSwap) swapActionById[DCA_GOLD_ACTION_ID] = dcaGoldSwap;
  // The one-off PAXG purchase, for its own card.
  if (goldTopUp?.kind === "buy" && walletPaxgRaw != null && cards.some((c) => c.id === GOLD_TOP_UP_SUGGESTION_ID)) swapActionById[GOLD_TOP_UP_SUGGESTION_ID] = goldTopUpSwapAction(goldTopUp.amountUsd, walletPaxgRaw, generatedAtIso);
  // Review Yield Positions' Kamino row (2026-12-07): the Portfolio row's Deposit / Withdraw, from the same figures.
  const kaminoUsdcActions = (() => {
    if (dataMode !== "real_wallet") return null;
    const row = positions.find((p) => p.candidateId === "kamino_usdc_lending" && p.existingPositionOnly === true && p.mint === KLEND_DIRECT_USDC_IDENTITY.liquidityMint);
    if (!row) return null;
    const wallet = walletUsdcOf(positions);
    return {
      walletUsdcRaw: wallet.raw.toString(),
      aboveBufferRaw: directLending?.aboveBufferRaw ?? null,
      positionRaw: kaminoWithdrawableRaw(row),
      apyPct: typeof row.apy === "number" ? row.apy : null,
      priceUsd: wallet.priceUsd ?? (typeof row.priceUsd === "number" ? row.priceUsd : null),
    };
  })();
  return {
    cards,
    reviewDetailsById,
    contributionReviewById,
    stableYieldReviewById: stableYield.reviewById,
    swapActionById,
    lendReviewById,
    stakeActionById,
    ...(args.pricedAsOf == null && args.positions.length > 0 ? { pricesMissing: true } : {}),
    available: cards.length > 0,
    directLendingSuppression,
    ...(directLending ? { walletUsdcAboveBufferRaw: directLending.aboveBufferRaw } : {}),
    ...(dcaFunding && splitApplies ? { dcaUsdcFunding: dcaFunding } : {}),
    ...(dcaReview ? { dcaReviewById: { [dcaReview.cardId]: dcaReview } } : {}),
    ...(scheduleNow ? { dcaWalletUsdcRaw: scheduleNow.walletUsdcRaw } : {}),
    ...(dcaGoldSwap?.status === "ready" ? { dcaWalletPaxgRaw: walletPaxgRaw } : {}),
    ...(kaminoUsdcActions ? { kaminoUsdcActions } : {}),
    ...(args.contributionSchedule
      ? { contributionPeriod: { period: sched.period, record: recordToSave, changed: recordToSave != null && JSON.stringify(recordToSave) !== JSON.stringify(args.contributionSchedule.record), blockers: sched.blockers, progress: periodProgress } }
      : {}),
    // 17H.1 — canonical completeness for the dashboard + Smith AI (computed once; never recomputed). THE ONE EXCEPTION
    // (gold class on, PAXG held with no price — never otherwise): that row was left out of the suggestions above, and the
    // total must still say it could not be verified, so the result handed back is worked out from the FULL list. It feeds
    // no gate and no card; the one above still decides every card. It does feed ONE message: when the rail has no card at
    // all, RealWalletSuggestionsRail uses it to say that On Track is unavailable.
    portfolioCompleteness: positions === args.positions ? completeness.result : computePortfolioCompleteness(args.positions, { requiredBufferUsd, bufferCoverage }),
    // 22F slice 2 — the shared canonical-target context (real-wallet only; undefined otherwise).
    ...(targetContext ? { targetContext } : {}),
    // 22F slice 5 — the minimum safe target summary for the dashboard allocation display.
    ...(targetSummary ? { targetSummary } : {}),
    // 22F slice 6 — the minimum safe market-display summary for the dashboard Market Conditions surface.
    ...(marketSummary ? { marketSummary } : {}),
    // RWA target only: gold against its own target (measurement only; absent for everyone else).
    ...(rebalanceAssessment.rwa ? { rwaMeasurement: rebalanceAssessment.rwa } : {}),
    ...(goldSaleRequest ? { goldSaleRequest } : {}),
    // RWA off: the PAXG sale may stand beside the crypto / stablecoin Rebalance card (2026-12-30); the rail component holds one while the other is on its way.
    ...(isGoldSaleSuggestionEnabled() && goal != null && goal.rwa_opt_in !== true ? { goldSaleBesideRebalance: true } : {}),
    ...(isGoldSaleSuggestionEnabled() && walletPaxgRaw != null && pricedAsOf != null ? { goldSaleWallet: { paxgRaw: walletPaxgRaw, readAtMs: pricedAsOf } } : {}),
    ...(isGoldPurchaseButtonEnabled() && scheduleNow && walletPaxgRaw != null && pricedAsOf != null ? { goldTopUpWallet: { paxgRaw: walletPaxgRaw, usdcRaw: scheduleNow.walletUsdcRaw, readAtMs: pricedAsOf } } : {}),
  };
}

/**
 * Derive + lift the rail payload to the page. `onSuggestions` fires only when a
 * value-bearing display field changes (signature-gated) so the parent setState
 * never loops and the rail never shows a stale value.
 */
export function useRailSuggestions(args: {
  positions: WalletPosition[];
  pricedAsOf?: number | null;
  goal?: SavedGoal | null;
  loading: boolean;
  onSuggestions?: (data: RailSuggestions) => void;
  /** Step 16H-S.5 — the live Kamino Direct market snapshot from useKlendDirectUsdcMarketSnapshot (fresh or null). */
  klendMarketSnapshot?: KlendDirectUsdcMarketSnapshot | null;
  /** Manually added External Holdings — allocation MEASUREMENT only (see deriveRailSuggestions). */
  externalMeasurementPositions?: WalletPosition[];
  /**
   * The wallet's tokens WealthSmith does not count. Never reach the engine: they only feed the Sell and Burn cards
   * (Long Tail hackathon, 2026-12-02), each decided by a live quote.
   */
  leftOutPositions?: WalletPosition[];
  /** Part of this wallet read failed (deriveRailSuggestions). */
  walletReadPartial?: boolean;
  /** …and the USDC is among what could not be read. */
  walletUsdcMissing?: boolean;
  /** The price of a holding entered by hand (BTC, ETH) is still being loaded: "no price" is not said yet. */
  externalPricesLoading?: boolean;
}): { portfolioCompleteness?: PortfolioCompletenessResult; targetSummary?: RailTargetSummary; marketSummary?: RailMarketSummary; walletUsdcAboveBufferRaw?: string | null } {
  const { positions, pricedAsOf, goal, loading, onSuggestions, klendMarketSnapshot, externalMeasurementPositions, leftOutPositions, walletReadPartial, walletUsdcMissing, externalPricesLoading } = args;
  // SELL / BURN of tokens we do not count: one live quote per token, then two cards after the engine's own.
  const dispositions = useLeftOutDispositions(leftOutPositions ?? [], { enabled: TOKEN_CLEANUP_SUGGESTIONS_ENABLED && !loading });
  // Step 22F (slice 2) — load the published, same-origin market-conditions cache (real-wallet path only; the hook
  // never calls CoinMarketCap and holds no key). The parsed artifact + state feed the pure rail, which derives the
  // ONE shared target context. Nothing consumes it yet, so no user-facing behavior changes.
  const marketCache = useMarketConditionsCache();
  // Live market figures from our server (staking rates, commission, epoch length). Only figures still
  // inside their age window come back; with none, the cards that need one are simply not produced.
  const liveMarket = useMarketData();
  // DCA SCHEDULING (2026-12-07): this wallet's contribution period, kept by the app between recalculations so a
  // refresh never produces a second DCA for the same period. Only on a settled, priced read of a connected wallet —
  // an empty or failed read must never be taken for "the wallet's USDC went down".
  // The SIGNED-IN wallet, not the open wallet link: a page refresh closes the link, and the period must not vanish
  // with it (found 2026-12-08 — after a refresh the record was not read and a completed part could be offered again).
  const { sessionPublicKey: contributionScope } = useLendWallet(useContext(LendExecutionSeamContext));
  const periodRecord = useContributionPeriodRecord(contributionScope);
  // With a host server: not before it has answered for this wallet (the record may hold another device's actions).
  const periodReady = useContributionPeriodReady(contributionScope);
  // OCCASIONAL plans: an amount the user typed, or their Cancel, waiting for the next derivation to act on it.
  const occasionalRequest = useOccasionalRequest(contributionScope);
  // The plan's SOL purchases followed by their signature in this browser: the balance does not settle those (2026-12-30).
  const solFollowed = useSolPurchasesFollowed(contributionScope), solFollowedKey = solFollowed.join();
  // THE USDC OF A PAXG SALE MADE IN THE APP IS NOT NEW MONEY (saleUsdc.ts, 2026-12-30). The first wallet read that shows it moves
  // the plan's levels up by it: for this derivation here, and for good in the effect below, once per sale. Only with the
  // sale's own switch on (ON since 2026-12-30): otherwise nothing is remembered, and the record goes in exactly as it is kept.
  const saleUsdcScope = isGoldSaleSuggestionEnabled() ? contributionScope : null;
  const saleUsdc = useSaleUsdc(saleUsdcScope), saleSentNow = useGoldSaleSent(saleUsdcScope);
  const scheduleOn = contributionScope != null && !loading && pricedAsOf != null && positions.length > 0 && periodReady;
  const usdcFromSale = scheduleOn && pricedAsOf != null && saleUsdc != null && !saleUsdc.counted && !walletUsdcMissing
    ? (() => {
        const nowMs = Date.now(), paxgRaw = walletReadPartial ? undefined : goldHeldRaw(positions);
        const onItsWay = saleSentNow != null && saleSentNow.sentAtMs === saleUsdc.sentAtMs && goldSaleUnsettled(saleSentNow, paxgRaw != null ? { paxgRaw, readAtMs: pricedAsOf } : null, nowMs);
        return saleUsdcSeen(saleUsdc, { usdcRaw: rebalanceWalletRead(positions, pricedAsOf).usdcRaw ?? "", ...(paxgRaw != null ? { paxgRaw } : {}), readAtMs: pricedAsOf }, onItsWay, nowMs);
      })()
    : null;
  const periodRecordNow = periodRecord && usdcFromSale != null ? withUsdcNotContributed(periodRecord, usdcFromSale) : periodRecord;
  const usdcFromSaleKey = saleUsdc != null && usdcFromSale != null ? `${saleUsdc.sentAtMs}:${usdcFromSale}` : null;
  useEffect(() => {
    if (usdcFromSaleKey == null || !saleUsdcScope) return;
    const [sentAt, raw] = usdcFromSaleKey.split(":"), kept = getSaleUsdc(saleUsdcScope);
    // Another rail, or another tab, has done it.
    if (kept == null || kept.counted || String(kept.sentAtMs) !== sentAt) return;
    const stored = getContributionPeriodRecord(saleUsdcScope);
    // Written before the derived record below is: that one was worked out from the same raised levels.
    if (stored) saveContributionPeriodRecord(saleUsdcScope, withUsdcNotContributed(stored, raw));
    markSaleUsdcCounted(saleUsdcScope, kept.sentAtMs);
  }, [usdcFromSaleKey, saleUsdcScope]);
  const contributionSchedule = scheduleOn
    ? { nowMs: Date.now(), record: periodRecordNow, occasionalRequest, ...(solFollowedKey !== "" ? { solFollowedAtMs: solFollowed } : {}) }
    : null;
  // Every finished read's own stamp, the server's: a SOL purchase sent from here is never dated before it (noteWalletReadAt).
  useEffect(() => { if (!loading) noteWalletReadAt(contributionScope, pricedAsOf); }, [contributionScope, loading, pricedAsOf]);
  // THE SUGGESTED GOLD SALE (stage 6): the rail names the sale, this hook asks the quotes, and the rail reads the answer. With
  // the switch off (it is ON since 2026-12-30) nothing is passed, no request comes back and no quote is asked.
  const [goldSaleSizing, setGoldSaleSizing] = useState<GoldSaleSizing | null>(null);
  const goldSaleScope = isGoldSaleSuggestionEnabled() ? contributionScope : null;
  const goldTopUpScope = isGoldPurchaseButtonEnabled() ? contributionScope : null;
  // "CAN'T SELL": PAXG is not bought while the token check says so. Asked only for a user with RWA on, and only with the purchase on.
  const goldSellBlocked = useGoldSellBlocked(isGoldPurchaseButtonEnabled() && goal?.rwa_opt_in === true && !loading, pricedAsOf ?? null);
  // OUR QUOTE SERVER REFUSED THE PAXG PURCHASE ON THIS VISIT (goldPurchaseRefused.ts): the rail then reads PAXG as not available.
  const goldPurchaseRefused = useGoldPurchaseRefused();
  // `targetContext` is derived inside deriveRailSuggestions (available to Slices 3–5 + fixtures); the hook does not
  // read it yet — nothing consumes the canonical target in Slice 2, so it is intentionally not lifted to the page.
  // EVERY `…ById` the pure rail returns must be lifted below. `stakeActionById` was left out until
  // 2026-12-01: a real wallet's staking review then opened with no footer at all (no Cancel, no Stake) —
  // while the walkthrough, which builds its rail with the pure function, looked fine. NSF-12 pins this.
  const { cards: engineCards, reviewDetailsById: engineDetailsById, contributionReviewById, stableYieldReviewById, swapActionById: engineSwapActionById, lendReviewById, stakeActionById, burnReviewById: engineBurnReviewById, notice, pricesMissing, available: engineAvailable, portfolioCompleteness, targetSummary, marketSummary, walletUsdcAboveBufferRaw, dcaReviewById, dcaWalletUsdcRaw, dcaWalletPaxgRaw, goldSaleWallet, goldTopUpWallet, kaminoUsdcActions, contributionPeriod, goldSaleRequest, goldSaleBesideRebalance } = deriveRailSuggestions({
    positions,
    pricedAsOf,
    goal,
    klendMarketSnapshot: klendMarketSnapshot ?? undefined,
    ...(externalMeasurementPositions ? { externalMeasurementPositions } : {}),
    marketConditionsCacheInput: marketCache.cacheInput,
    marketConditionsCacheState: marketCache.cacheState,
    targetGeneratedAt: pricedAsOf ?? undefined,
    liveMarket,
    ...(contributionSchedule ? { contributionSchedule } : {}),
    ...(contributionScope && !periodReady ? { contributionPeriodPending: true } : {}),
    ...(walletReadPartial ? { walletReadPartial } : {}),
    ...(walletUsdcMissing ? { walletUsdcMissing } : {}),
    ...(externalPricesLoading ? { externalPricesLoading } : {}),
    ...(goldSellBlocked ? { goldSellBlocked } : {}),
    ...(goldPurchaseRefused ? { goldPurchaseRefused } : {}),
    ...(holdsUnvaluedCountedRwa(leftOutPositions ?? []) ? { countedRwaUnvalued: true } : {}),
    ...(contributionScope && goal ? { goalKnownAtMs: goalKnownAt(goal) } : {}),
    ...(isGoldSaleSuggestionEnabled() ? { goldSaleSizing: goldSaleSizing ?? { forKey: "", outcome: "checking" } } : {}),
  });
  useGoldSaleSizing(loading ? null : goldSaleRequest ?? null, pricedAsOf ?? null, setGoldSaleSizing);
  // When the next scheduled contribution becomes due, derive again by itself: the completed card (or a lapsed DCA)
  // gives way to the new period's actionable DCA, built from the wallet, plan and eligible assets as they are then.
  useContributionDueTick(contributionSchedule ? contributionPeriod?.period?.nextDueAtMs : null);
  const derivedFrom = JSON.stringify([pricedAsOf, goal, (externalMeasurementPositions ?? []).map((p) => [p.symbol, p.uiAmount])]);
  // Keep what the rail answered with: the period opened on first sight, and every part the wallet now shows done.
  const periodRecordJson = contributionPeriod?.changed && contributionPeriod.record ? JSON.stringify(contributionPeriod.record) : null;
  useEffect(() => {
    if (periodRecordJson == null || !contributionScope) return;
    // Another mounted rail may have saved it first — the store ignores an identical record.
    if (JSON.stringify(getContributionPeriodRecord(contributionScope)) === periodRecordJson) return;
    saveDerivedContributionPeriodRecord(contributionScope, JSON.parse(periodRecordJson), derivedFrom);
  }, [periodRecordJson, contributionScope, derivedFrom]);
  // The Sell and Burn cards for tokens we do not count, after the engine's own (never part of the engine's input).
  const cleanup = TOKEN_CLEANUP_SUGGESTIONS_ENABLED && !loading
    ? buildLeftOutCleanupRail({ leftOut: leftOutPositions ?? [], dispositions, solPriceUsd: solPriceFromPositions(positions), generatedAt: new Date(pricedAsOf ?? 0).toISOString() })
    : null;
  const engine = { cards: engineCards, reviewDetailsById: engineDetailsById, swapActionById: engineSwapActionById, burnReviewById: engineBurnReviewById, available: engineAvailable };
  const { cards, reviewDetailsById, swapActionById, burnReviewById, available } = cleanup ? withLeftOutCleanup(engine, cleanup) : engine;

  // What a sent Rebalance swap is settled against: only a finished wallet read may say so.
  const rebalanceWallet = contributionScope && !loading && pricedAsOf != null && positions.length > 0 ? rebalanceWalletRead(positions, pricedAsOf) : null;
  const signature = JSON.stringify({
    rebalanceScope: contributionScope ?? null,
    rebalanceWallet,
    cards: cards.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      impact_text: c.impact_text,
      is_top_pick: c.is_top_pick,
      status: c.status,
      actionability: c.actionability,
      disabled_reason_text: c.disabled_reason_text ?? "",
      cta: c.cta.label,
      // DCA progress and the completed card's due date: a change in either lifts a fresh card.
      progress: c.progress ?? null,
      rows: c.allocationRows ?? null,
      nextDcaAtMs: c.nextDcaAtMs ?? null,
    })),
    // Include review details so a details-only change (same card display) still
    // lifts a fresh payload for the modal. The rail has ≤5 cards, so this stays small.
    reviewDetailsById,
    // The Burn card's tokens and amounts: a different set lifts a fresh review even under the same title.
    burn: burnReviewById ?? null,
    notice: notice ?? "",
    ...(pricesMissing ? { pricesMissing } : {}),
    loading,
    // Slice 5 — a target-state/percentage change lifts a fresh payload so the dashboard summary updates once.
    targetSummary: targetSummary ?? null,
    // Slice 6 — a market-state/score/band change lifts a fresh payload so the Market Conditions surface updates once.
    marketSummary: marketSummary ?? null,
    // The open DCA review is rebuilt from every read: a part done, or the contribution put on hold, lifts it.
    dca: dcaReviewById ?? null,
    dcaWalletUsdcRaw: dcaWalletUsdcRaw ?? null,
    dcaSolSwapReady: engineSwapActionById?.[DCA_SOL_ACTION_ID]?.status ?? null,
    ...(dcaWalletPaxgRaw != null ? { dcaWalletPaxgRaw } : {}),
    ...(goldSaleWallet && !loading ? { goldSaleWallet } : {}),
    ...(goldSaleScope ? { goldSaleScope } : {}),
    ...(goldSaleBesideRebalance ? { goldSaleBesideRebalance } : {}),
    ...(goldTopUpWallet && !loading ? { goldTopUpWallet } : {}),
    ...(goldTopUpScope ? { goldTopUpScope } : {}),
    kaminoUsdcActions: kaminoUsdcActions ?? null,
  });
  const lastSignature = useRef<string | null>(null);
  useEffect(() => {
    if (!onSuggestions) return;
    if (signature === lastSignature.current) return;
    lastSignature.current = signature;
    onSuggestions({ cards, reviewDetailsById, contributionReviewById, stableYieldReviewById, swapActionById, lendReviewById, stakeActionById, ...(burnReviewById ? { burnReviewById } : {}), ...(dcaReviewById ? { dcaReviewById } : {}), ...(dcaWalletUsdcRaw != null ? { dcaWalletUsdcRaw } : {}), ...(dcaWalletPaxgRaw != null ? { dcaWalletPaxgRaw } : {}), ...(goldSaleWallet && !loading ? { goldSaleWallet } : {}), ...(goldSaleScope ? { goldSaleScope } : {}), ...(goldSaleBesideRebalance ? { goldSaleBesideRebalance } : {}), ...(goldTopUpWallet && !loading ? { goldTopUpWallet } : {}), ...(goldTopUpScope ? { goldTopUpScope } : {}), ...(kaminoUsdcActions ? { kaminoUsdcActions } : {}), ...(contributionSchedule && contributionScope ? { dcaPeriodScope: contributionScope } : {}), ...(contributionScope ? { rebalanceScope: contributionScope } : {}), ...(rebalanceWallet ? { rebalanceWallet } : {}), notice, ...(pricesMissing ? { pricesMissing } : {}), available, loading, portfolioCompleteness, ...(targetSummary ? { targetSummary } : {}), ...(marketSummary ? { marketSummary } : {}) });
    // Signature gates the update; card objects are intentionally omitted from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, onSuggestions]);

  // Step 17H.2 — expose the SAME already-computed completeness result to the portfolio body (banner +
  // position reasons + On Track UI). No second computation: it is destructured from deriveRailSuggestions.
  // Slice 5/6 — also return the shared canonical target + market summaries for the dashboard (real-wallet only).
  // The Portfolio row's Deposit reads the wallet's USDC above the Safety Buffer from the same run (2026-12-04).
  return { portfolioCompleteness, ...(targetSummary ? { targetSummary } : {}), ...(marketSummary ? { marketSummary } : {}), ...(walletUsdcAboveBufferRaw !== undefined ? { walletUsdcAboveBufferRaw } : {}) };
}
