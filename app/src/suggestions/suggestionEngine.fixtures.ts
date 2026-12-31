import { runRecordedObligationFixtureChecks } from "./fixtures/recordedObligation.fixtures";
import { runObservationDismissalFixtureChecks } from "./fixtures/observationDismissal.fixtures";
import { runSwapExecutionFixtureChecks } from "./fixtures/swapExecution.fixtures";
import { runSwapExecutionServerFixtureChecks } from "./fixtures/swapExecutionServer.fixtures";
import { runTokenListingsFixtureChecks } from "./fixtures/tokenListings.fixtures";
import { runJupiterApiFixtureChecks } from "./fixtures/jupiterApi.fixtures";
import { runRaydiumExecutionFixtureChecks } from "./fixtures/raydiumExecution.fixtures";
import { runKaminoLendExecutionFixtureChecks } from "./fixtures/kaminoLendExecution.fixtures";
import { runNativeStakeExecutionFixtureChecks } from "./fixtures/nativeStakeExecution.fixtures";
import { runNativeStakeFlowFixtureChecks } from "./fixtures/nativeStakeFlow.fixtures";
import { runDcaRemoteFixtureChecks } from "./fixtures/dcaRemote.fixtures";
import { runSolSwapSettlingFixtureChecks } from "./fixtures/solSwapSettling.fixtures";
import { runSaleUsdcFixtureChecks } from "./fixtures/saleUsdc.fixtures";
import { runDismissalRemoteFixtureChecks } from "./fixtures/dismissalRemote.fixtures";
import { runNativeStakeSuggestionFixtureChecks } from "./fixtures/nativeStakeSuggestion.fixtures";
import { runEpochTimingFixtureChecks } from "./fixtures/epochTiming.fixtures";
import { runLiveMarketDataFixtureChecks } from "./fixtures/liveMarketData.fixtures";
import { runTokenCheckFixtureChecks } from "./fixtures/tokenCheck.fixtures";
import { runTokenCleanupFixtureChecks } from "./fixtures/tokenCleanup.fixtures";
import { runKaminoLiveRateFixtureChecks } from "./fixtures/kaminoLiveRate.fixtures";
import { runLendAmountEntryFixtureChecks } from "./fixtures/lendAmountEntry.fixtures";
import { runLendSubmitFixtureChecks } from "./fixtures/lendSubmit.fixtures";
import { runJupiterLendExecutionFixtureChecks } from "./fixtures/jupiterLendExecution.fixtures";
import { runKaminoVaultExecutionFixtureChecks } from "./fixtures/kaminoVaultExecution.fixtures";
import { runLstExecutionRouteFixtureChecks } from "./fixtures/lstExecutionRoute.fixtures";
import { runLstSwapFixtureChecks } from "./fixtures/lstSwap.fixtures";
import { runStakingOptionChoiceFixtureChecks } from "./fixtures/stakingOptionChoice.fixtures";
import { runLstExitFixtureChecks } from "./fixtures/lstExit.fixtures";
import { runMeteoraExitFixtureChecks } from "./fixtures/meteoraExit.fixtures";
import { runMeteoraAddFixtureChecks } from "./fixtures/meteoraAdd.fixtures";
import { runReadRetryFixtureChecks } from "./fixtures/readRetry.fixtures";
import { runWalletReadFailureFixtureChecks } from "./fixtures/walletReadFailure.fixtures";
import { runHubbleFixtureChecks } from "./fixtures/hubble.fixtures";
import { runHubbleExitFixtureChecks } from "./fixtures/hubbleExit.fixtures";
import { runHubbleRepayWithdrawFixtureChecks } from "./fixtures/hubbleRepayWithdraw.fixtures";
import { runSanctumListFixtureChecks } from "./fixtures/sanctumList.fixtures";
import { runSanctumPart2FixtureChecks } from "./fixtures/sanctumPart2.fixtures";
import { runDecisions20261216FixtureChecks } from "./fixtures/decisions20261216.fixtures";
import { runDecisions20261222FixtureChecks } from "./fixtures/decisions20261222.fixtures";
import { runVettingTableFixtureChecks } from "./fixtures/vettingTable.fixtures";
import { runStakingVettingReviewFixtureChecks } from "./fixtures/stakingVettingReview.fixtures";
import { runHubbleVettingFixtureChecks } from "./fixtures/hubbleVetting.fixtures";
import { runJupStakingVettingFixtureChecks } from "./fixtures/jupStakingVetting.fixtures";
import { runPopoverPlacementFixtureChecks } from "./fixtures/popoverPlacement.fixtures";
import { runPaxgVettingFixtureChecks } from "./fixtures/paxgVetting.fixtures";
import { runStsolExitFixtureChecks } from "./fixtures/stsolExit.fixtures";
import { runJupStakeFixtureChecks } from "./fixtures/jupStake.fixtures";
import { runJupStakeExecutionFixtureChecks } from "./fixtures/jupStakeExecution.fixtures";
import { runJupStakeFlowFixtureChecks } from "./fixtures/jupStakeFlow.fixtures";
import { runOrcaVettingFixtureChecks } from "./fixtures/orcaVetting.fixtures";
import { runOrcaExecutionDecisionFixtureChecks } from "./fixtures/orcaExecutionDecision.fixtures";
import { runBufferMoveFixtureChecks } from "./fixtures/bufferMove.fixtures";
import { runOrcaExecutionFixtureChecks } from "./fixtures/orcaExecution.fixtures";
import { runOrcaReaderFixtureChecks } from "./fixtures/orcaReader.fixtures";
import { runOrcaClientFixtureChecks } from "./fixtures/orcaClient.fixtures";
import { runOrcaExitFixtureChecks } from "./fixtures/orcaExit.fixtures";
import { runMeteoraRemoveFixtureChecks } from "./fixtures/meteoraRemove.fixtures";
import { runMeteoraWithdrawFixtureChecks } from "./fixtures/meteoraWithdraw.fixtures";
import { runMeteoraExecutionDecisionFixtureChecks } from "./fixtures/meteoraExecutionDecision.fixtures";
import { runStakeAmountEntryFixtureChecks } from "./fixtures/stakeAmountEntry.fixtures";
import { runDemoKaminoFixtureChecks } from "./fixtures/demoKamino.fixtures";
import { runKaminoScopeRefreshFixtureChecks } from "./fixtures/kaminoScopeRefresh.fixtures";
import { runContributionScheduleFixtureChecks } from "./fixtures/contributionSchedule.fixtures";
import { runDcaUsdcFundingFixtureChecks } from "./fixtures/dcaUsdcFunding.fixtures";
import { runDcaReviewFixtureChecks } from "./fixtures/dcaReview.fixtures";
import { runDcaProgressFixtureChecks } from "./fixtures/dcaProgress.fixtures";
import { runDcaAcceptanceFixtureChecks } from "./fixtures/dcaAcceptance.fixtures";
import { runOccasionalContributionFixtureChecks } from "./fixtures/occasionalContribution.fixtures";
import { runSmithTextFixtureChecks } from "./fixtures/smithText.fixtures";
import { runDcaWalkthroughFixtureChecks } from "./fixtures/dcaWalkthrough.fixtures";
import { runStakeActivationFixtureChecks } from "./fixtures/stakeActivation.fixtures";
import { runKaminoVaultApyFixtureChecks } from "./fixtures/kaminoVaultApy.fixtures";
import { withNativeStakingSuggestion } from "./solNativeStakingExecutionApproval";
import { runSwapExecutionVerificationFixtureChecks } from "./fixtures/swapExecutionVerification.fixtures";
import { runSwapQuoteServerFixtureChecks, runSwapQuoteServerGuardChecks } from "../server/swapQuote/swapQuoteServerFixtures";
import { runContributionFinalizationFixtureChecks, runDcaCopy23CFixtureChecks, runInternalTestingRouteFixtureChecks, runPositionOptimizationAssessmentFixtureChecks, runRebalanceCanonicalMountFixtureChecks, runSlice7BRebalanceMigrationFixtureChecks, runStep22GCloseoutFixtureChecks, runTrimAssessmentFixtureChecks } from "./fixtures/assessmentMounts.fixtures";
import { runBufferPositionReviewFixtureChecks, runOnTrackAssessmentFixtureChecks, runSafetyBufferAssessmentFixtureChecks } from "./fixtures/bufferOnTrack.fixtures";
import { runAuthorityResolutionFixtureChecks, runBinaryDateCorrectionFixtureChecks, runBlockerOrderAmendmentFixtureChecks, runDirectAssessmentFixtureChecks, runDirectLendingComponentActivationFixtureChecks, runDirectLendingGovernanceActivationFixtureChecks, runDirectLendingProfileCompatibilityFixtureChecks, runDirectLendingRuntimeFixtureChecks, runDirectReviewBriefFixtureChecks, runDirectUsdcLendingIntegrationFixtureChecks, runIncidentAliasAmendmentFixtureChecks, runJupIdlAmendmentFixtureChecks, runJupProvisionalAssessmentFixtureChecks, runJupiterLendExistingPositionFixtureChecks, runJupiterLendShareAccountingFixtureChecks, runJupiterPackageFixtureChecks, runKaminoSecuritySourcesAmendmentFixtureChecks, runSourceCompletionFixtureChecks, runTeamDisclosureFixtureChecks } from "./fixtures/directLendingGovernance.fixtures";
import { runKlendAvailabilityFixtureChecks, runKlendConstraintsFixtureChecks, runKlendDirectExistingPositionFixtureChecks, runKlendDirectPositionFailClosedFixtureChecks, runKlendMarketDataFixtureChecks, runKlendPositionFixtureChecks, runKlendReserveCapacityFixtureChecks } from "./fixtures/klendDirect.fixtures";
import { runStableYieldIdentityResolutionFixtureChecks, runStableYieldPolicyFixtureChecks, runStableYieldProductionAdapterFixtureChecks, runStableYieldSourcePathFixtureChecks, runYieldStrategyComparisonFixtureChecks, runYieldStrategyEligibilityFixtureChecks, runYieldStrategyMarketDataFixtureChecks, runYieldStrategyPlanFixtureChecks, runYieldStrategyPlanPresentationFixtureChecks, runYieldStrategyPositionFixtureChecks, runYieldStrategyProductLaneFixtureChecks, runYieldStrategyRegistryFixtureChecks } from "./fixtures/stableYieldStrategy.fixtures";
import { runKvaultCapacitySemanticsFixtureChecks, runBsolRubricV1AssessmentFixtureChecks, runJitosolRubricV1AssessmentFixtureChecks, runJupsolRubricV1AssessmentFixtureChecks, runMeteoraRubricV1AssessmentFixtureChecks, runOrcaRubricV1AssessmentFixtureChecks, runRaydiumRubricV1AssessmentFixtureChecks, runInfRubricV1AssessmentFixtureChecks, runJupiterLendIncidentAmendmentFixtureChecks, runNativeStakingRubricV1AssessmentFixtureChecks, runMsolRubricV1AssessmentFixtureChecks, runRiskEvidencePackageFixtureChecks, runRiskGovernanceDecisionFixtureChecks, runRiskGovernanceFixtureChecks, runSteakhouseBlockCtokenFixtureChecks, runSteakhouseCapacityReconciliationFixtureChecks, runSteakhouseEvidenceClosureFixtureChecks, runSteakhouseExistingPositionFixtureChecks, runSteakhouseGateFixtureChecks, runSteakhouseRiskEvidenceFixtureChecks } from "./fixtures/steakhouseRiskGovernance.fixtures";
import { runAllocationMethodologyCopyFixtureChecks, runCanonicalTargetAdapterFixtureChecks, runCoinMarketCapMarketConditionFixtureChecks, runDashboardTargetMountFixtureChecks, runDemoMarketMigrationFixtureChecks, runMarketConditionFixtureChecks, runRailTargetContextFixtureChecks, runTargetAllocationAssessmentFixtureChecks, runTargetAllocationPolicyFixtureChecks } from "./fixtures/targetAllocationMarket.fixtures";
import { runCompletenessGalleryFixtureChecks, runCompletenessUiFixtureChecks, runLstNormalizationFixtureChecks, runMeasuredSlotDurationApyFixtureChecks, runNativeStakeFixtureChecks, runNftExclusionFixtureChecks, runPortfolioCompletenessFixtureChecks, runSafetyBufferCoverageFixtureChecks, runToken2022FixtureChecks } from "./fixtures/walletPositionAssessment.fixtures";
import { runToken2022PaxosLayoutFixtureChecks, runToken2022PaxosReadPathFixtureChecks } from "./fixtures/token2022PaxosLayout.fixtures";
import { runGoldClassFixtureChecks } from "./fixtures/goldClass.fixtures";
import { runRwaTargetFixtureChecks } from "./fixtures/rwaTarget.fixtures";
import { runRwaSurfacesFixtureChecks } from "./fixtures/rwaSurfaces.fixtures";
import { runRwaPlanFixtureChecks } from "./fixtures/rwaPlan.fixtures";
import { runGoldTopUpFixtureChecks } from "./fixtures/goldTopUp.fixtures";
import { runGoldSaleFixtureChecks } from "./fixtures/goldSale.fixtures";
import { runUnpricedAssetFixtureChecks } from "./fixtures/unpricedAsset.fixtures";
import { runGoldTradeFixtureChecks } from "./fixtures/goldTrade.fixtures";
import { runRwaOptInFixtureChecks } from "./fixtures/rwaOptIn.fixtures";
import { runOnboardingRwaFixtureChecks } from "./fixtures/onboardingRwa.fixtures";
import { runRailSwapActionFixtureChecks, runSwapQuoteFixtureChecks, runSwapQuoteUiFixtureChecks } from "./swapQuote/swapQuoteFixtures";
export { runRecordedObligationFixtureChecks, runObservationDismissalFixtureChecks };
// Step 17C.2 — source-backed binding: the INSTALLED KLend codegen decoder + config-update enum, so the
// block_ctoken_usage fixtures assert against deployed definitions (not a name-inferred assumption).
// Step 17D — Jupiter Lend USDC (jlUSDC) read-only existing-position detection.
// Step 17D.1 — Jupiter Lend share-accounting verification + applicability determination.
// Step 17E — Token-2022 transferability assessment + source binding to the installed spl-token library.
// Step 17F — native Solana stake lifecycle + decomposition.
// Step 17G — supported-LST underlying-SOL normalization.
// Step 17H — canonical portfolio-completeness result + decision gates.
// Step 17H.2 — pure UI selectors over the mounted completeness result.
// Step 18B — canonical Rebalance assessment (foundation for the replacement calculation; not yet mounted).
/**
 * suggestionEngine.fixtures — documented fixture scenarios for the Suggestion
 * Engine MVP (no test framework exists in this app, so these are executable
 * fixtures instead of a test suite).
 *
 * Run all checks from app/:
 *   npx esbuild src/suggestions/suggestionEngine.fixtures.ts --bundle --format=esm --platform=node --outfile=/tmp/fixtures.mjs && node -e "import('/tmp/fixtures.mjs').then(m => m.printFixtureResults())"
 *
 * Each scenario builds SuggestionEngineInputs through the REAL adapter
 * (buildSuggestionEngineInputs) with a fixture-derived Safety Buffer shaped
 * exactly like deriveSafetyBuffer's output (the risk-based derivation itself
 * is product logic verified separately in walletSummary/safetyBufferTarget).
 * Values are sample scenario data — never rendered in the app, never demo
 * suggestion cards.
 */
// Step 24A — asset-ownership registry + dedicated JUP staking modules (fixtures below).

import { runSuggestionEngineFixtureChecks, runMapperFixtureChecks, runContractFixtureChecks, runFullQaFixtureChecks, runGuardrailFixtureChecks, runReviewDetailsFixtureChecks, runReviewModalFixtureChecks, runReviewRefinementFixtureChecks, runFinalSmokeFixtureChecks, runIncidentSearchFixtureChecks, runTestingPageFixtureChecks } from "./fixtures/engineCore.fixtures";
import { runProtocolSelectionFixtureChecks, runProtocolRegistryFixtureChecks, runProtocolAdapterFixtureChecks, runProtocolEligibilityFixtureChecks, runRouteGuardrailFixtureChecks, runProtocolScoringFixtureChecks, runProtocolSelectionQaFixtureChecks, runProtocolReadinessFixtureChecks, runProtocolSelectionGoNoGoFixtureChecks, runProtocolRiskRubricFixtureChecks, runProtocolRiskApprovalDecisionFixtureChecks, runProtocolRiskScoreAssignmentFixtureChecks } from "./fixtures/protocolSelection.fixtures";
import { runSolLiquidStakingMappingFixtureChecks, runSolLiquidStakingDryRunFixtureChecks, runSolLiquidStakingSourceFixtureChecks, runSolLiquidStakingStage2FixtureChecks, runSolLiquidStakingSourceCandidateFixtureChecks, runSolLiquidStakingEvidenceFixtureChecks, runSolLiquidStakingEvidenceCompletionFixtureChecks, runSolLiquidStakingSourceVerificationFixtureChecks, runSolLiquidStakingSourceValueConfirmationFixtureChecks, runSolLiquidStakingRealValueFixtureChecks, runSolLiquidStakingGatherDecisionFixtureChecks, runJitoSolEvidenceReadinessFixtureChecks, runSolLstProductionMetadataFixtureChecks, runSolLstSelectorShellFixtureChecks, runSolLstSelectorPreviewFixtureChecks, runSolLstSelectorPreviewRouteFixtureChecks, runInternalSolStakingRecommendationFixtureChecks, runJitoSolBetaActivationFixtureChecks, runJitoSolRouteEvaluationFixtureChecks, runJitoSolExternalLinkFixtureChecks, runSolLstCandidateRegistryFixtureChecks, runSolLstSourceValueConfirmationFixtureChecks, runSolLstRiskScoringGateFixtureChecks, runSolLstFreshEvidenceIntakeFixtureChecks, runSolLstFreshEvidenceRecordsFixtureChecks, runSolLstMsolFreshEvidenceFixtureChecks, runSolLstEpochUnstakeTimingFixtureChecks, runSolLstMsolRiskScoreFixtureChecks, runSolLstMsolReadOnlyApprovalFixtureChecks, runSolLstMsolReviewExposureFixtureChecks, runSolLstJupsolReviewExposureFixtureChecks, runSolLstBsolReviewExposureFixtureChecks, runSolLstInfReviewExposureFixtureChecks } from "./fixtures/solLiquidStaking.fixtures";
import { runStakingFixtureChecks, runJupStakingFixtureChecks, runSolNativeStakingBaselineFixtureChecks, runNativeValidatorMarketDataFixtureChecks, runNativeStakingMarinadeFixtureChecks, runSolStakingMarketRefreshFixtureChecks, runSolStakingNormalizationFixtureChecks, runSolStakingSelectorComparisonFixtureChecks, runSolStakingSelectorSensitivityFixtureChecks, runSolStakingSelectorPresentationFixtureChecks, runSolStakingProductIntegrationFixtureChecks, runDemoExactSolStakingScenarioFixtureChecks, runDemoExactSolStakingMarketDataFixtureChecks } from "./fixtures/solStakingProduct.fixtures";
import { runDcaFixtureChecks, runInvestmentTargetRegistryFixtureChecks, runContributionFrequencyNormalizationFixtureChecks, runContributionPlanningPolicyFixtureChecks, runContributionAllocationGapFixtureChecks, runContributionPriorityFixtureChecks, runContributionFundingFixtureChecks, runContributionPlanFixtureChecks, runContributionIntegrationFixtureChecks, runContributionUiTurnFixtureChecks, runDcaContributionCanonicalMountFixtureChecks, runSlice7CTestingMigrationFixtureChecks, runSlice7DTeardownFixtureChecks } from "./fixtures/contributionPlan.fixtures";
import { runStableYieldFixtureChecks, runCapitalEfficiencyFixtureChecks, runYieldStrategyPlanSuggestionFixtureChecks, runYieldStrategyPlanUiFixtureChecks, runStableYieldProductIntegrationFixtureChecks, runStableYieldReleaseGateFixtureChecks, runMarketConditionsSurfaceFixtureChecks } from "./fixtures/stableYieldProduct.fixtures";
import { runSafetyBufferPhase0GuardFixtureChecks, runSafetyBufferProductionFixtureChecks, runOnTrackProductionFixtureChecks, runSafetyBufferOnTrackCloseoutFixtureChecks, runCompletenessIntegrationFixtureChecks, runTrimFixtureChecks, runTrimProductionFixtureChecks, runPositionOptimizationProductionFixtureChecks, runRebalanceAssessmentFixtureChecks, runRebalanceProductionFixtureChecks, runRebalancePhaseOneCloseoutFixtureChecks, runRebalanceStep18EFixtureChecks, runRebalanceStep18FFixtureChecks, runRebalanceStep18GFixtureChecks } from "./fixtures/productionSurfaces.fixtures";
// FixtureCheck lives with the split-out fixture files (see fixtures/fixtureCheck.ts);
// re-exported here so existing importers keep working during the migration.
export type { FixtureCheck } from "./fixtures/fixtureCheck";


/**
 * THE JITO-ERA SUITES. These were written step by step while the SOL staking suggestion was the Jito
 * read-only recommendation, and each re-asserts that the live suggestion "is still Jito". Since
 * 2026-11-30 the suggestion is native staking with Jupiter's validator (solNativeStakingExecutionApproval),
 * so they run with that switched to its ROLLBACK setting: they keep proving that turning it off returns
 * exactly the old behaviour. The live suggestion has its own suite (nativeStakeSuggestion.fixtures).
 */
const jitoEra = <T,>(run: () => T): T => withNativeStakingSuggestion(false, run);

export async function printFixtureResults(): Promise<void> {
  const checks = [
    ...runSwapQuoteFixtureChecks(),
    ...runSwapExecutionFixtureChecks(),
    ...(await runSwapExecutionServerFixtureChecks()),
    ...(await runMeteoraRemoveFixtureChecks()),
    ...(await runDecisions20261216FixtureChecks()),
    ...runDecisions20261222FixtureChecks(),
    ...(await runMeteoraWithdrawFixtureChecks()),
    ...(await runTokenListingsFixtureChecks()),
    ...(await runJupiterApiFixtureChecks()),
    ...(await runRaydiumExecutionFixtureChecks()),
    ...(await runKaminoLendExecutionFixtureChecks()),
    ...(await runNativeStakeExecutionFixtureChecks()),
    ...(await runNativeStakeFlowFixtureChecks()),
    ...(await runDcaRemoteFixtureChecks()),
    ...runSolSwapSettlingFixtureChecks(),
    ...runSaleUsdcFixtureChecks(),
    ...(await runDismissalRemoteFixtureChecks()),
    ...runNativeStakeSuggestionFixtureChecks(),
    ...(await runEpochTimingFixtureChecks()),
    ...(await runLiveMarketDataFixtureChecks()),
    ...(await runTokenCheckFixtureChecks()),
    ...(await runTokenCleanupFixtureChecks()),
    ...(await runKaminoLiveRateFixtureChecks()),
    ...(await runLendAmountEntryFixtureChecks()),
    ...(await runLendSubmitFixtureChecks()),
    ...(await runJupiterLendExecutionFixtureChecks()),
    ...(await runKaminoVaultExecutionFixtureChecks()),
    ...runLstExecutionRouteFixtureChecks(),
    ...runLstSwapFixtureChecks(),
    ...runStakingOptionChoiceFixtureChecks(),
    ...runLstExitFixtureChecks(),
    ...runMeteoraExitFixtureChecks(),
    ...(await runMeteoraAddFixtureChecks()),
    ...(await runReadRetryFixtureChecks()),
    ...runWalletReadFailureFixtureChecks(),
    ...runHubbleFixtureChecks(),
    ...(await runHubbleExitFixtureChecks()),
    ...(await runHubbleRepayWithdrawFixtureChecks()),
    ...runSanctumListFixtureChecks(),
    ...(await runSanctumPart2FixtureChecks()),
    ...runVettingTableFixtureChecks(),
    ...runStakingVettingReviewFixtureChecks(),
    ...runHubbleVettingFixtureChecks(),
    ...runJupStakingVettingFixtureChecks(),
    ...runPaxgVettingFixtureChecks(),
    ...runPopoverPlacementFixtureChecks(),
    ...(await runStsolExitFixtureChecks()),
    ...(await runJupStakeFixtureChecks()),
    ...(await runJupStakeExecutionFixtureChecks()),
    ...(await runJupStakeFlowFixtureChecks()),
    ...runOrcaVettingFixtureChecks(),
    ...runMeteoraExecutionDecisionFixtureChecks(),
    ...runOrcaExecutionDecisionFixtureChecks(),
    ...runBufferMoveFixtureChecks(),
    ...(await runOrcaExecutionFixtureChecks()),
    ...(await runOrcaReaderFixtureChecks()),
    ...(await runOrcaClientFixtureChecks()),
    ...runOrcaExitFixtureChecks(),
    ...(await runStakeAmountEntryFixtureChecks()),
    ...runDemoKaminoFixtureChecks(),
    ...(await runKaminoScopeRefreshFixtureChecks()),
    ...runContributionScheduleFixtureChecks(),
    ...runDcaUsdcFundingFixtureChecks(),
    ...runDcaReviewFixtureChecks(),
    ...runDcaProgressFixtureChecks(),
    ...runDcaAcceptanceFixtureChecks(),
    ...runOccasionalContributionFixtureChecks(),
    ...runSmithTextFixtureChecks(),
    ...runDcaWalkthroughFixtureChecks(),
    ...runStakeActivationFixtureChecks(),
    ...(await runKaminoVaultApyFixtureChecks()),
    ...(await runSwapExecutionVerificationFixtureChecks()),
    ...runSwapQuoteUiFixtureChecks(),
    ...runRailSwapActionFixtureChecks(),
    ...runDcaCopy23CFixtureChecks(),
    ...runSwapQuoteServerGuardChecks(),
    ...(await runSwapQuoteServerFixtureChecks()),
    ...runStep22GCloseoutFixtureChecks(),
    ...runBufferPositionReviewFixtureChecks(),
    ...runKaminoSecuritySourcesAmendmentFixtureChecks(),
    ...runSlice7DTeardownFixtureChecks(),
    ...runSlice7CTestingMigrationFixtureChecks(),
    ...runSlice7BRebalanceMigrationFixtureChecks(),
    ...runDemoMarketMigrationFixtureChecks(),
    ...runAllocationMethodologyCopyFixtureChecks(),
    ...runMarketConditionsSurfaceFixtureChecks(),
    ...runDashboardTargetMountFixtureChecks(),
    ...runTargetAllocationPolicyFixtureChecks(),
    ...runMarketConditionFixtureChecks(),
    ...runTargetAllocationAssessmentFixtureChecks(),
    ...runCoinMarketCapMarketConditionFixtureChecks(),
    ...runCanonicalTargetAdapterFixtureChecks(),
    ...runRailTargetContextFixtureChecks(),
    ...runRebalanceCanonicalMountFixtureChecks(),
    ...runDcaContributionCanonicalMountFixtureChecks(),
    ...runSteakhouseGateFixtureChecks(),
    ...runSteakhouseBlockCtokenFixtureChecks(),
    ...runJupiterLendExistingPositionFixtureChecks(),
    ...runJupiterLendShareAccountingFixtureChecks(),
    ...runToken2022FixtureChecks(),
    ...runToken2022PaxosLayoutFixtureChecks(),
    ...(await runToken2022PaxosReadPathFixtureChecks()),
    ...runGoldClassFixtureChecks(),
    ...runRwaTargetFixtureChecks(),
    ...runRwaSurfacesFixtureChecks(),
    ...(await runRwaPlanFixtureChecks()),
    ...(await runGoldSaleFixtureChecks()),
    ...(await runUnpricedAssetFixtureChecks()),
    ...(await runGoldTopUpFixtureChecks()),
    ...(await runGoldTradeFixtureChecks()),
    ...runRwaOptInFixtureChecks(),
    ...runOnboardingRwaFixtureChecks(),
    ...runNftExclusionFixtureChecks(),
    ...runNativeStakeFixtureChecks(),
    ...runLstNormalizationFixtureChecks(),
    ...runPortfolioCompletenessFixtureChecks(),
    ...runCompletenessIntegrationFixtureChecks(),
    ...runCompletenessUiFixtureChecks(),
    ...runCompletenessGalleryFixtureChecks(),
    ...runRebalanceAssessmentFixtureChecks(),
    ...runRebalanceProductionFixtureChecks(),
    ...runRebalancePhaseOneCloseoutFixtureChecks(),
    ...runRebalanceStep18EFixtureChecks(),
    ...runRebalanceStep18FFixtureChecks(),
    ...runRebalanceStep18GFixtureChecks(),
    ...runTrimAssessmentFixtureChecks(),
    ...runTrimProductionFixtureChecks(),
    ...runPositionOptimizationAssessmentFixtureChecks(),
    ...runPositionOptimizationProductionFixtureChecks(),
    ...runSteakhouseExistingPositionFixtureChecks(),
    ...runSafetyBufferCoverageFixtureChecks(),
    ...runSafetyBufferPhase0GuardFixtureChecks(),
    ...runSafetyBufferAssessmentFixtureChecks(),
    ...runSafetyBufferProductionFixtureChecks(),
    ...runOnTrackAssessmentFixtureChecks(),
    ...runOnTrackProductionFixtureChecks(),
    ...runSafetyBufferOnTrackCloseoutFixtureChecks(),
    ...runKlendDirectPositionFailClosedFixtureChecks(),
    ...runKlendDirectExistingPositionFixtureChecks(),
    ...runObservationDismissalFixtureChecks(),
    ...runRecordedObligationFixtureChecks(),
    ...runDirectLendingProfileCompatibilityFixtureChecks(),
    ...runDirectLendingComponentActivationFixtureChecks(),
    ...runKlendMarketDataFixtureChecks(),
    ...runDirectLendingRuntimeFixtureChecks(),
    ...runDirectLendingGovernanceActivationFixtureChecks(),
    ...runDirectUsdcLendingIntegrationFixtureChecks(),
    ...runJupProvisionalAssessmentFixtureChecks(),
    ...runDirectReviewBriefFixtureChecks(),
    ...runTeamDisclosureFixtureChecks(),
    ...runIncidentSearchFixtureChecks(),
    ...runSourceCompletionFixtureChecks(),
    ...runJupIdlAmendmentFixtureChecks(),
    ...runJupiterPackageFixtureChecks(),
    ...runBinaryDateCorrectionFixtureChecks(),
    ...runDirectAssessmentFixtureChecks(),
    ...runAuthorityResolutionFixtureChecks(),
    ...runRiskEvidencePackageFixtureChecks(),
    ...runBsolRubricV1AssessmentFixtureChecks(),
    ...runJitosolRubricV1AssessmentFixtureChecks(),
    ...runJupsolRubricV1AssessmentFixtureChecks(),
    ...runMsolRubricV1AssessmentFixtureChecks(),
    ...runMeteoraRubricV1AssessmentFixtureChecks(),
    ...runOrcaRubricV1AssessmentFixtureChecks(),
    ...runRaydiumRubricV1AssessmentFixtureChecks(),
    ...runInfRubricV1AssessmentFixtureChecks(),
    ...runJupiterLendIncidentAmendmentFixtureChecks(),
    ...runNativeStakingRubricV1AssessmentFixtureChecks(),
    ...runIncidentAliasAmendmentFixtureChecks(),
    ...runSteakhouseCapacityReconciliationFixtureChecks(),
    ...runKlendConstraintsFixtureChecks(),
    ...runKlendAvailabilityFixtureChecks(),
    ...runBlockerOrderAmendmentFixtureChecks(),
    ...runKlendPositionFixtureChecks(),
    ...runKlendReserveCapacityFixtureChecks(),
    ...runMeasuredSlotDurationApyFixtureChecks(),
    ...runSuggestionEngineFixtureChecks(),
    ...runMapperFixtureChecks(),
    ...runContractFixtureChecks(),
    ...jitoEra(() => runStakingFixtureChecks()),
    ...runStableYieldFixtureChecks(),
    ...runCapitalEfficiencyFixtureChecks(),
    ...runJupStakingFixtureChecks(),
    ...runDcaFixtureChecks(),
    ...runTrimFixtureChecks(),
    ...runFullQaFixtureChecks(),
    ...runGuardrailFixtureChecks(),
    ...jitoEra(() => runProtocolSelectionFixtureChecks()),
    ...runReviewDetailsFixtureChecks(),
    ...runReviewModalFixtureChecks(),
    ...runReviewRefinementFixtureChecks(),
    ...runFinalSmokeFixtureChecks(),
    ...jitoEra(() => runProtocolRegistryFixtureChecks()),
    ...jitoEra(() => runProtocolAdapterFixtureChecks()),
    ...jitoEra(() => runProtocolEligibilityFixtureChecks()),
    ...jitoEra(() => runRouteGuardrailFixtureChecks()),
    ...jitoEra(() => runProtocolScoringFixtureChecks()),
    ...jitoEra(() => runProtocolSelectionQaFixtureChecks()),
    ...jitoEra(() => runProtocolReadinessFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingMappingFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingDryRunFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingSourceFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingStage2FixtureChecks()),
    ...jitoEra(() => runProtocolSelectionGoNoGoFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingSourceCandidateFixtureChecks()),
    ...jitoEra(() => runProtocolRiskRubricFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingEvidenceFixtureChecks()),
    ...jitoEra(() => runProtocolRiskApprovalDecisionFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingEvidenceCompletionFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingSourceVerificationFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingSourceValueConfirmationFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingRealValueFixtureChecks()),
    ...jitoEra(() => runSolLiquidStakingGatherDecisionFixtureChecks()),
    ...jitoEra(() => runJitoSolEvidenceReadinessFixtureChecks()),
    ...jitoEra(() => runProtocolRiskScoreAssignmentFixtureChecks()),
    ...jitoEra(() => runSolLstProductionMetadataFixtureChecks()),
    ...jitoEra(() => runSolLstSelectorShellFixtureChecks()),
    ...runSolLstSelectorPreviewFixtureChecks(),
    ...runSolLstSelectorPreviewRouteFixtureChecks(),
    ...runInternalSolStakingRecommendationFixtureChecks(),
    ...runDemoExactSolStakingScenarioFixtureChecks(),
    ...jitoEra(() => runDemoExactSolStakingMarketDataFixtureChecks()),
    ...jitoEra(() => runJitoSolBetaActivationFixtureChecks()),
    ...runTestingPageFixtureChecks(),
    ...jitoEra(() => runJitoSolRouteEvaluationFixtureChecks()),
    ...jitoEra(() => runJitoSolExternalLinkFixtureChecks()),
    ...jitoEra(() => runSolLstCandidateRegistryFixtureChecks()),
    ...jitoEra(() => runSolLstSourceValueConfirmationFixtureChecks()),
    ...jitoEra(() => runSolLstRiskScoringGateFixtureChecks()),
    ...jitoEra(() => runSolLstFreshEvidenceIntakeFixtureChecks()),
    ...jitoEra(() => runSolLstFreshEvidenceRecordsFixtureChecks()),
    ...jitoEra(() => runSolLstMsolFreshEvidenceFixtureChecks()),
    ...jitoEra(() => runSolLstEpochUnstakeTimingFixtureChecks()),
    ...jitoEra(() => runSolLstMsolRiskScoreFixtureChecks()),
    ...jitoEra(() => runSolLstMsolReadOnlyApprovalFixtureChecks()),
    ...jitoEra(() => runSolLstMsolReviewExposureFixtureChecks()),
    ...jitoEra(() => runSolLstJupsolReviewExposureFixtureChecks()),
    ...jitoEra(() => runSolLstBsolReviewExposureFixtureChecks()),
    ...jitoEra(() => runSolLstInfReviewExposureFixtureChecks()),
    ...jitoEra(() => runSolNativeStakingBaselineFixtureChecks()),
    ...jitoEra(() => runNativeValidatorMarketDataFixtureChecks()),
    ...jitoEra(() => runNativeStakingMarinadeFixtureChecks()),
    ...jitoEra(() => runSolStakingMarketRefreshFixtureChecks()),
    ...jitoEra(() => runSolStakingNormalizationFixtureChecks()),
    ...jitoEra(() => runSolStakingSelectorComparisonFixtureChecks()),
    ...jitoEra(() => runSolStakingSelectorSensitivityFixtureChecks()),
    ...jitoEra(() => runSolStakingSelectorPresentationFixtureChecks()),
    ...jitoEra(() => runSolStakingProductIntegrationFixtureChecks()),
    ...jitoEra(() => runInvestmentTargetRegistryFixtureChecks()),
    ...jitoEra(() => runContributionFrequencyNormalizationFixtureChecks()),
    ...jitoEra(() => runContributionPlanningPolicyFixtureChecks()),
    ...jitoEra(() => runContributionAllocationGapFixtureChecks()),
    ...jitoEra(() => runContributionPriorityFixtureChecks()),
    ...jitoEra(() => runContributionFundingFixtureChecks()),
    ...jitoEra(() => runContributionPlanFixtureChecks()),
    ...jitoEra(() => runContributionIntegrationFixtureChecks()),
    ...jitoEra(() => runContributionUiTurnFixtureChecks()),
    ...runContributionFinalizationFixtureChecks(),
    ...runStableYieldPolicyFixtureChecks(),
    ...runYieldStrategyRegistryFixtureChecks(),
    ...runYieldStrategyMarketDataFixtureChecks(),
    ...runYieldStrategyEligibilityFixtureChecks(),
    ...runYieldStrategyProductLaneFixtureChecks(),
    ...runYieldStrategyComparisonFixtureChecks(),
    ...runYieldStrategyPositionFixtureChecks(),
    ...runYieldStrategyPlanFixtureChecks(),
    ...runYieldStrategyPlanSuggestionFixtureChecks(),
    ...runYieldStrategyPlanPresentationFixtureChecks(),
    ...runYieldStrategyPlanUiFixtureChecks(),
    ...runStableYieldProductIntegrationFixtureChecks(),
    ...runStableYieldReleaseGateFixtureChecks(),
    ...runStableYieldProductionAdapterFixtureChecks(),
    ...runStableYieldIdentityResolutionFixtureChecks(),
    ...runStableYieldSourcePathFixtureChecks(),
    ...runSteakhouseRiskEvidenceFixtureChecks(),
    ...runKvaultCapacitySemanticsFixtureChecks(),
    ...runRiskGovernanceFixtureChecks(),
    ...runRiskGovernanceDecisionFixtureChecks(),
    ...runInternalTestingRouteFixtureChecks(),
    ...runSteakhouseEvidenceClosureFixtureChecks(),
  ];
  for (const c of checks) {
    // eslint-disable-next-line no-console
    console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.name}  (${c.detail})`);
  }
  const failed = checks.filter((c) => !c.pass).length;
  // eslint-disable-next-line no-console
  console.log(`${checks.length - failed}/${checks.length} fixture checks passed`);
  if (failed > 0 && typeof process !== "undefined") process.exitCode = 1;
}
