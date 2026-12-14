/**
 * stakingSuggestion — the deterministic "Put Idle SOL to Work" rule (category
 * `staking`; rules/suggestion-engine-rules.md). Pure over
 * SuggestionEngineInputs: no fetching, no pricing, no AI, no protocol choice.
 *
 * SAFETY BUFFER COMES FIRST: staking is a deployment suggestion, so it only
 * exists once the Safety Buffer is fully funded (the engine's Buffer Override
 * also enforces this). It reviews only TRULY LIQUID wallet SOL — never LSTs,
 * native stake, or protocol SOL — and always keeps a small fee reserve, so it
 * never proposes staking the whole balance.
 *
 * "Actionable" is review-only. No APY, no protocol, no amount is invented; the
 * eligible value is priced SOL × the sourced SOL price.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import type { SuggestionEngineInputs } from "./engineInputs";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import {
  SUGGESTION_ENGINE_VERSION,
  SOL_FEE_RESERVE,
  MIN_STAKING_SUGGESTION_USD,
  GUARDRAIL_STATUS_NOT_EVALUATED,
} from "./engineThresholds";
import { notEvaluatedProtocolSelection, selectedProtocolSelection } from "./protocolSelection";
import { getProtocolCandidatesForSelection } from "./protocolRegistry";
import { buildReviewDetails, usdMetric, metric } from "./suggestionReviewDetails";
import { selectJitoSolReadOnlyBeta } from "./protocolSolLiquidStakingSelector";
import {
  isJitoSolBetaReadOnlyEnabled,
  getJitoSolBetaProtocolSelectionDisplay,
  getJitoSolBetaRouteEvaluationDisplay,
  getJitoSolExternalStakingLink,
  getJitoSolBetaMarketData,
  JITOSOL_BETA_LST_SYMBOL,
} from "./jitoSolBetaActivation";
import { STAKE_RATE_UNAVAILABLE_TOOLTIP, STAKE_RATE_UNAVAILABLE_VALUE, SUGGESTION_STAKING_NO_RATE_DETAIL, SUGGESTION_STAKING_SELECTED_DETAIL, stakeExternalCtaLabel, stakeValidatorFeeText, stakingLstTitle, stakingLstDetail, STAKING_LST_TOKEN_LABEL, stakingLstTokenSub, STAKING_SAFETY_LABEL, stakingSafetyValue, stakingLstChoiceTooltip, STAKING_LST_EXIT_LABEL, STAKING_LST_EXIT_VALUE, stakingLstExitTooltip, STAKING_LST_WALLET_NOTE } from "../state/approvedCopy";

/** Jupiter's own staking page — the approved hand-off link (the one the native-staking baseline review records). */
export const NATIVE_STAKING_EXTERNAL_URL = "https://jup.ag/stake";
import { buildMsolReadOnlyReviewCandidateDisplay } from "./solLiquidStakingMsolReadOnlyApproval";
import { buildJupsolReadOnlyReviewCandidateDisplay } from "./solLiquidStakingJupsolReadOnlyApproval";
import { buildBsolReadOnlyReviewCandidateDisplay } from "./solLiquidStakingBsolReadOnlyApproval";
import { buildNativeStakingReviewCandidateDisplay } from "./solNativeStakingBaselineReadOnlyApproval";
import type { ProtocolSelection, ReviewSafetyNote, ReviewMetric, SuggestionReviewDetails } from "./engineTypes";
import {
  NATIVE_STAKING_EXECUTION_PROTOCOL_ID,
  NATIVE_STAKING_MIN_SUGGESTION_SOL,
  NATIVE_STAKING_RATE_SOURCE_NAME,
  isNativeStakingExecutionSuggestionEnabled,
} from "./solNativeStakingExecutionApproval";
import { JITOSOL_MINT, JUPSOL_MINT, STAKING_APY_SANITY_RANGE_PCT, epochLengthText } from "./marketData/marketDataContracts";
import { STAKING_OPTION_SCORES, chooseStakingOption, usableStakingApy } from "./stakingOptionChoice";
import { NATIVE_STAKE_VALIDATOR_NAME, NATIVE_STAKE_VOTE_ACCOUNT } from "./stakeExecution/nativeStakeVerification";
import { stakeAmountLamportsFromSol } from "./stakeExecution/stakeExecutionContracts";

/** Stable suggestion ID. */
export const STAKING_SUGGESTION_ID = "staking_idle_sol";

/** Exact liquid-SOL symbols. "Contains SOL" is NOT enough (excludes LSTs). */
const LIQUID_SOL_SYMBOLS = new Set(["SOL", "WSOL"]);

/**
 * A position is TRULY LIQUID wallet SOL only when its symbol is exactly SOL or
 * WSOL, it is a native/token wallet holding (not an LST, native stake, or
 * protocol position), and it carries a sourced price + value + amount.
 */
function isLiquidSol(p: WalletPosition): boolean {
  return (
    LIQUID_SOL_SYMBOLS.has(p.symbol) &&
    (p.type === "native" || p.type === "token") &&
    p.source === "wallet" &&
    typeof p.priceUsd === "number" &&
    typeof p.valueUsd === "number" &&
    typeof p.uiAmount === "number"
  );
}

/**
 * Trigger: fully funded Safety Buffer ∧ pricing ∧ a priced total ∧ liquid SOL
 * whose amount above the fee reserve is worth at least the minimum. Anything
 * missing → null (no invented amount; LST/stake/protocol SOL never counts).
 */
export function deriveStakingSuggestion(
  inputs: SuggestionEngineInputs,
  generatedAt: number
): EngineSuggestion | null {
  const sb = inputs.safetyBuffer;
  if (!sb || !sb.fullyFunded) return null;
  if (!inputs.dataQuality.hasPricing) return null;

  const totalPricedUsd = inputs.value.totalUsd;
  if (totalPricedUsd == null || totalPricedUsd <= 0) return null;

  const liquid = inputs.positions.filter(isLiquidSol);
  if (liquid.length === 0) return null;

  const totalLiquidSol = liquid.reduce((s, p) => s + (p.uiAmount as number), 0);
  const eligibleSol = Math.max(totalLiquidSol - SOL_FEE_RESERVE, 0);
  if (eligibleSol <= 0) return null;

  // Sourced SOL price (all liquid SOL is priced by the same SOL mint).
  const solPrice = liquid[0].priceUsd as number;
  const eligibleValueUsd = eligibleSol * solPrice;
  if (eligibleValueUsd < MIN_STAKING_SUGGESTION_USD) return null;

  // NATIVE STAKING IS THE SUGGESTION (solNativeStakingExecutionApproval). Solana's minimum for one
  // stake is 1 SOL, and below it there is no staking card at all — not this one, not a fallback.
  const nativeEnabled = isNativeStakingExecutionSuggestionEnabled();
  if (nativeEnabled && eligibleSol < NATIVE_STAKING_MIN_SUGGESTION_SOL) return null;
  // The exact amount a stake would be built for: the eligible SOL, to four decimals, rounded DOWN.
  const nativeStakeLamports = nativeEnabled ? stakeAmountLamportsFromSol(eligibleSol) : null;

  const guardrails: SuggestionGuardrail[] = [
    { code: "pricing_available", status: "passed" },
    { code: "buffer_protection", status: "passed" },
    { code: "sol_fee_reserve", status: "passed" },
    { code: "min_trade_size", status: "passed" },
    // protocol_selection guardrail is derived centrally from protocolSelection.
    { code: "liquidity_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "slippage_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
    { code: "cost_available", status: GUARDRAIL_STATUS_NOT_EVALUATED },
  ];

  // Static candidate protocols (Step 12C) — metadata only, NOT a recommendation;
  // status stays not_evaluated and no protocol is named.
  const candidateProtocolIds = getProtocolCandidatesForSelection("liquid_staking", "SOL").map((c) => c.id);

  // Selection defaults to not_evaluated (no data source). The JitoSOL READ-ONLY
  // beta (Step 13G) may surface an APPROVED protocol to review when its flag is
  // on and the input is idle SOL above the minimum. This is a review-only
  // recommendation: it never creates a transaction, requests a signature, or
  // moves funds. Beta OFF → the not_evaluated rollback path below is unchanged.
  let protocolSelection: ProtocolSelection = notEvaluatedProtocolSelection(
    ["missing_apy_data", "missing_tvl_data", "missing_risk_data", "missing_lockup_data"],
    candidateProtocolIds
  );
  let protocolSelectionDisplay: SuggestionReviewDetails["protocolSelectionDisplay"] | undefined;
  let safetyNotesOverride: ReviewSafetyNote[] | undefined;
  let routeEvaluationDisplay: SuggestionReviewDetails["routeEvaluation"] | undefined;
  let externalLink: SuggestionReviewDetails["externalLink"] | undefined;
  let otherProtocolsToReview: SuggestionReviewDetails["otherProtocolsToReview"] | undefined;
  // 24J — plain-language body + an estimated-income chip, populated only once a protocol + its sourced APY are known.
  let descriptionOverride: string | undefined;
  let apyIncomeChip: string | undefined;
  let focusedStakingMetrics: ReviewMetric[] | undefined;
  const eligibleSolText = Number(eligibleSol.toFixed(4)).toLocaleString("en-US", { maximumFractionDigits: 4 });
  // What the card and the review state as the amount. For a native stake it is read back from the
  // exact lamports, so the card, the review and the transaction can never disagree.
  let stakeSolText = eligibleSolText;
  let stakeExecution: EngineSuggestion["stakeExecution"];
  let lstStakeExecution: EngineSuggestion["lstStakeExecution"];
  let titleOverride: string | undefined;

  if (nativeStakeLamports != null) {
    const stakeSol = Number(BigInt(nativeStakeLamports)) / 1_000_000_000;
    const stakeValueUsd = stakeSol * solPrice;
    stakeSolText = stakeSol.toLocaleString("en-US", { maximumFractionDigits: 4 });
    // LIVE FIGURES ONLY. The rate is the validator's realized rate as our server read it from the chain.
    // A wallet that already holds stake with this validator carries the same reading on that position,
    // which stands in when the server's is absent. With neither there is NO staking card — never a
    // recorded or assumed rate.
    const live = inputs.liveMarket ?? null;
    const held = inputs.positions.find((p) => p.type === "stake" && p.stake?.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT);
    const heldApyPct = typeof held?.apy === "number" && Number.isFinite(held.apy) && held.apy >= STAKING_APY_SANITY_RANGE_PCT.min && held.apy <= STAKING_APY_SANITY_RANGE_PCT.max ? held.apy : null;
    const apyPct = live?.nativeStaking?.apyPct ?? heldApyPct;
    const commissionPct = live?.nativeStaking?.commissionPct ?? null;
    // "about 1 day" — how long an epoch lasts now, measured. Unknown → the wording carries no duration.
    const epochAbout = epochLengthText(live?.network?.epochSeconds);
    const stakeUsdText = `$${Math.round(stakeValueUsd).toLocaleString("en-US")}`;
    const stakeMetric: ReviewMetric = { label: "Stake", value: `${stakeSolText} SOL`, kind: "count", subValue: stakeUsdText };
    const validatorMetric: ReviewMetric = { label: "Validator", value: NATIVE_STAKE_VALIDATOR_NAME, kind: "count", ...(commissionPct != null ? { subValue: stakeValidatorFeeText(commissionPct.toLocaleString("en-US", { maximumFractionDigits: 1 })) } : {}) };
    const startsEarningMetric: ReviewMetric = { label: "Starts earning", value: "Next epoch", kind: "count", tooltip: epochAbout ? `A new stake starts earning when the current epoch ends, within ${epochAbout}.` : "A new stake starts earning when the current epoch ends." };
    const unstakeMetric: ReviewMetric = { label: "Unstake", value: epochAbout ? epochAbout.replace(/^about /, "~") : "Next epoch", kind: "count", tooltip: "Unstaking takes until the current epoch ends. There is no unstaking fee." };
    // THE BEST OPTION, NOT AN "OR" (stakingOptionChoice, 2026-12-11): native staking and JitoSOL, the two options
    // that passed vetting, are weighed by live APY x safety score on this read's figures. Native keeps everything
    // below when it wins (or when neither has a live rate: the no-rate path). An option with no live rate does not
    // compete, so JitoSOL with a live rate is suggested when native's rate is missing.
    const jitoApyPct = usableStakingApy(live?.jitoSol?.apyPct);
    // JupSOL passed with JitoSOL (the top two liquid staking tokens, stakingVettingReview20261214): weighed the same way.
    const jupApyPct = usableStakingApy(live?.jupSol?.apyPct);
    const choice = chooseStakingOption({ native: apyPct, jitosol: jitoApyPct, jupsol: jupApyPct });
    const lst = choice.chosen === "jitosol" && jitoApyPct != null
      ? { id: "jitosol" as const, apyPct: jitoApyPct, mint: JITOSOL_MINT, symbol: "JitoSOL", protocolId: "jito", protocolName: "Jito", dataSource: "Jito stake pool" }
      : choice.chosen === "jupsol" && jupApyPct != null
        ? { id: "jupsol" as const, apyPct: jupApyPct, mint: JUPSOL_MINT, symbol: "JupSOL", protocolId: "jupiter", protocolName: "Jupiter", dataSource: "JupSOL stake pool" }
        : null;
    if (lst) {
      const apyText = lst.apyPct.toLocaleString("en-US", { maximumFractionDigits: 2 });
      const annualIncomeUsd = stakeValueUsd * (lst.apyPct / 100);
      const nativeRanked = choice.ranked.find((o) => o.id === "native");
      protocolSelection = selectedProtocolSelection({
        protocolId: lst.protocolId,
        protocolName: lst.protocolName,
        lstSymbol: lst.symbol,
        strategyType: "liquid_staking",
        evaluatedAt: new Date(generatedAt).toISOString(),
        dataSources: [lst.dataSource],
      });
      titleOverride = stakingLstTitle(lst.symbol);
      descriptionOverride = stakingLstDetail(lst.symbol)
        .replace("{amount}", stakeSolText)
        .replace("{apy}", apyText)
        .replace("{reserve}", String(SOL_FEE_RESERVE));
      apyIncomeChip = `+$${Math.round(annualIncomeUsd).toLocaleString("en-US")}/year (${apyText}% APY)`;
      focusedStakingMetrics = [
        stakeMetric,
        { label: STAKING_LST_TOKEN_LABEL, value: lst.symbol, kind: "count", subValue: stakingLstTokenSub(lst.protocolName) },
        { label: "Estimated APY", value: `${apyText}%`, kind: "count" },
        { label: "Estimated yearly rewards", value: `~$${Math.round(annualIncomeUsd).toLocaleString("en-US")}`, kind: "count" },
        {
          label: STAKING_SAFETY_LABEL, value: stakingSafetyValue(STAKING_OPTION_SCORES[lst.id]), kind: "count",
          tooltip: stakingLstChoiceTooltip(
            nativeRanked ? nativeRanked.apyPct.toLocaleString("en-US", { maximumFractionDigits: 2 }) : null,
            STAKING_OPTION_SCORES.native,
            // The other liquid staking token that was weighed with a live rate (JitoSOL or JupSOL), so the "why" names it too.
            choice.ranked
              .filter((o) => o.id !== "native" && o.id !== lst.id)
              .map((o) => ({ symbol: o.id === "jitosol" ? "JitoSOL" : "JupSOL", apyText: o.apyPct.toLocaleString("en-US", { maximumFractionDigits: 2 }), score: o.score })),
          ),
        },
        { label: STAKING_LST_EXIT_LABEL, value: STAKING_LST_EXIT_VALUE, kind: "count", tooltip: stakingLstExitTooltip(lst.symbol) },
      ];
      safetyNotesOverride = [
        { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
        { kind: "informational", text: STAKING_LST_WALLET_NOTE },
      ];
      lstStakeExecution = { mint: lst.mint, symbol: lst.symbol, amountLamports: nativeStakeLamports, apyPct: lst.apyPct, solPriceUsd: solPrice };
    } else if (apyPct == null) {
      // NO LIVE RATE (Ashot, 2026-12-01). The card is NOT hidden: it says the rate is not available — still
      // no recorded or assumed figure, no income estimate — and its review hands off to Jupiter's own
      // staking page instead of the in-app stake. No `stakeExecution`, so nothing here builds a transaction.
      protocolSelection = selectedProtocolSelection({
        protocolId: NATIVE_STAKING_EXECUTION_PROTOCOL_ID,
        protocolName: NATIVE_STAKE_VALIDATOR_NAME,
        strategyType: "staking",
        evaluatedAt: new Date(generatedAt).toISOString(),
        dataSources: [],
      });
      descriptionOverride = SUGGESTION_STAKING_NO_RATE_DETAIL
        .replace("{amount}", stakeSolText)
        .replace("{protocol}", NATIVE_STAKE_VALIDATOR_NAME)
        .replace("{reserve}", String(SOL_FEE_RESERVE));
      focusedStakingMetrics = [
        stakeMetric,
        validatorMetric,
        { label: "Estimated APY", value: STAKE_RATE_UNAVAILABLE_VALUE, kind: "count", tooltip: STAKE_RATE_UNAVAILABLE_TOOLTIP },
        startsEarningMetric,
        unstakeMetric,
      ];
      externalLink = { label: "Open Jupiter Staking Page", url: NATIVE_STAKING_EXTERNAL_URL, opensInNewTab: true, ctaLabel: stakeExternalCtaLabel(NATIVE_STAKE_VALIDATOR_NAME) };
      safetyNotesOverride = [
        { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
        { kind: "informational", text: "You choose whether to continue on Jupiter." },
        { kind: "no_transaction", text: "No transaction is created from this suggestion." },
      ];
    } else {
    const apyText = apyPct.toLocaleString("en-US", { maximumFractionDigits: 2 });
    const annualIncomeUsd = stakeValueUsd * (apyPct / 100);
    protocolSelection = selectedProtocolSelection({
      protocolId: NATIVE_STAKING_EXECUTION_PROTOCOL_ID,
      protocolName: NATIVE_STAKE_VALIDATOR_NAME,
      strategyType: "staking",
      evaluatedAt: new Date(generatedAt).toISOString(),
      dataSources: [NATIVE_STAKING_RATE_SOURCE_NAME],
    });
    descriptionOverride = SUGGESTION_STAKING_SELECTED_DETAIL
      .replace("{amount}", stakeSolText)
      // The name alone — "Jupiter", not "Jupiter’s validator" (Ashot, 2026-12-01).
      .replace("{protocol}", NATIVE_STAKE_VALIDATOR_NAME)
      .replace("{apy}", apyText)
      .replace("{reserve}", String(SOL_FEE_RESERVE));
    apyIncomeChip = `+$${Math.round(annualIncomeUsd).toLocaleString("en-US")}/year (${apyText}% APY)`;
    focusedStakingMetrics = [
      stakeMetric,
      validatorMetric,
      { label: "Estimated APY", value: `${apyText}%`, kind: "count" },
      { label: "Estimated yearly rewards", value: `~$${Math.round(annualIncomeUsd).toLocaleString("en-US")}`, kind: "count" },
      startsEarningMetric,
      unstakeMetric,
    ];
    safetyNotesOverride = [
      { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
      { kind: "informational", text: "You approve the stake in your own wallet." },
    ];
    stakeExecution = { amountLamports: nativeStakeLamports, apyPct };
    }
  } else if (isJitoSolBetaReadOnlyEnabled()) {
    const betaSelection = selectJitoSolReadOnlyBeta({
      assetSymbol: "SOL",
      eligibleAmountSol: eligibleSol,
      eligibleAmountUsd: eligibleValueUsd,
      asOf: new Date(generatedAt).toISOString(),
    });
    if (betaSelection.status === "selected") {
      protocolSelection = selectedProtocolSelection({
        protocolId: betaSelection.selectedProtocolId as string,
        protocolName: betaSelection.selectedProtocolName as string,
        lstSymbol: betaSelection.selectedLstSymbol ?? JITOSOL_BETA_LST_SYMBOL,
        strategyType: "liquid_staking",
        evaluatedAt: new Date(generatedAt).toISOString(),
        dataSources: ["Verified source data"],
      });
      protocolSelectionDisplay = getJitoSolBetaProtocolSelectionDisplay();
      // Read-only route/liquidity/slippage evaluation (Step 13I). Direct protocol
      // stake → route cost reviewed; DEX liquidity/slippage not applicable. No tx.
      routeEvaluationDisplay = getJitoSolBetaRouteEvaluationDisplay({
        inputAmountSol: Math.round(eligibleSol * 10000) / 10000,
        checkedAt: new Date(generatedAt).toISOString(),
      });
      // Read-only external handoff (Step 13J): a user-click link to Jito's staking
      // page in a new tab. Never auto-opened, never a transaction/signature.
      externalLink = { ...getJitoSolExternalStakingLink(), ctaLabel: "Stake SOL" };
      // Read-only "alternatives to review" (Steps 14L/14M/14N): approved mSOL, JupSOL, and
      // bSOL are shown for review only alongside the selected JitoSOL. None is
      // selected/winner and none has an execution path. Freshness is relative to
      // generation time; each display self-labels stale ("Evidence needs refresh") if its
      // evidence has lapsed.
      otherProtocolsToReview = [
        buildMsolReadOnlyReviewCandidateDisplay({ checkedAt: new Date(generatedAt).toISOString() }),
        buildJupsolReadOnlyReviewCandidateDisplay({ checkedAt: new Date(generatedAt).toISOString() }),
        buildBsolReadOnlyReviewCandidateDisplay({ checkedAt: new Date(generatedAt).toISOString() }),
        // Step 14T — Jupiter Native Stake as a "Baseline to review" (not an LST; native
        // stake account). Review-only; never selected/winner; no execution path.
        buildNativeStakingReviewCandidateDisplay({ checkedAt: new Date(generatedAt).toISOString() }),
      ];
      // Estimated income from the selected protocol's sourced market data (real numbers; never a promised return).
      // Drives the card body, the "+$X/year (Y% APY)" chip, and the focused modal card set.
      // ROLLBACK PATH (the Jito read-only recommendation, off while native staking is the suggestion).
      // Its rate is the live JitoSOL reading whenever one is supplied; the figures in
      // getJitoSolBetaMarketData are the recorded ones this path was approved with and must be replaced
      // by live readings before this path is ever switched back on.
      const md = getJitoSolBetaMarketData();
      const jitoApyPct = inputs.liveMarket?.jitoSol?.apyPct ?? md.apyPct;
      const apyText = jitoApyPct.toLocaleString("en-US", { maximumFractionDigits: 2 });
      const annualIncomeUsd = eligibleValueUsd * (jitoApyPct / 100);
      const stakeUsdText = `$${Math.round(eligibleValueUsd).toLocaleString("en-US")}`;
      descriptionOverride = SUGGESTION_STAKING_SELECTED_DETAIL
        .replace("{amount}", eligibleSolText)
        .replace("{protocol}", betaSelection.selectedProtocolName as string)
        .replace("{apy}", apyText)
        .replace("{reserve}", String(SOL_FEE_RESERVE));
      apyIncomeChip = `+$${Math.round(annualIncomeUsd).toLocaleString("en-US")}/year (${apyText}% APY)`;
      // Focused modal card set (Stake / Receive with USD sub-values, APY, yearly rewards, unstake timing + fee note).
      focusedStakingMetrics = [
        { label: "Stake", value: `${eligibleSolText} SOL`, kind: "count", subValue: stakeUsdText },
        { label: "Receive", value: `~${eligibleSolText} ${betaSelection.selectedLstSymbol ?? JITOSOL_BETA_LST_SYMBOL}`, kind: "count", subValue: stakeUsdText },
        { label: "Current APY", value: `${apyText}%`, kind: "count" },
        { label: "Estimated yearly rewards", value: `~$${Math.round(annualIncomeUsd).toLocaleString("en-US")}`, kind: "count" },
        { label: "Direct Unstake", value: `~${md.directUnstakeTimeHours} hours`, kind: "count" },
        { label: "Direct Unstake Fee", value: `${md.directUnstakeFeePct}%`, kind: "count", tooltip: "Applied to the unstaked amount" },
      ];
      // Read-only recommendation copy — never implies a transaction/signature.
      safetyNotesOverride = [
        { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
        { kind: "informational", text: "You choose whether to continue externally." },
        { kind: "no_transaction", text: "No transaction is created from this suggestion." },
        { kind: "no_signature", text: "No wallet signature is requested." },
      ];
    }
  }

  const reviewDetails = buildReviewDetails({
    category: "staking",
    actionKind: "review_only",
    guardrails,
    protocolSelection,
    // Name the selected protocol in the modal title, matching the card ("Stake SOL on Jito").
    ...(titleOverride ? { title: titleOverride } : protocolSelection.status === "selected" && protocolSelection.selectedProtocolName ? { title: `Stake SOL on ${protocolSelection.selectedProtocolName}` } : {}),
    // Modal intro mirrors the card body when a protocol + APY are known.
    ...(descriptionOverride ? { reason: descriptionOverride } : {}),
    ...(protocolSelectionDisplay ? { protocolSelectionDisplay } : {}),
    ...(safetyNotesOverride ? { safetyNotesOverride } : {}),
    ...(routeEvaluationDisplay ? { routeEvaluationDisplay } : {}),
    ...(externalLink ? { externalLink } : {}),
    ...(otherProtocolsToReview ? { otherProtocolsToReview } : {}),
    // 24J — a selected protocol with sourced APY drives the focused modal (description + a self-explanatory card set,
    // no ancillary sections). The full metric/protocol/route data stays on the object; the focused layout just hides it.
    ...(focusedStakingMetrics ? { focusedLayout: true } : {}),
    metrics: focusedStakingMetrics ?? [
      metric("Liquid SOL", Math.round(totalLiquidSol * 10000) / 10000, "token_amount", "SOL"),
      metric("SOL operating reserve", SOL_FEE_RESERVE, "token_amount", "SOL"),
      metric("SOL eligible for staking", Math.round(eligibleSol * 10000) / 10000, "token_amount", "SOL"),
      usdMetric("Eligible SOL value", eligibleValueUsd),
    ],
    involvedAssets: [
      { symbol: "SOL", valueUsd: eligibleValueUsd, amount: eligibleSol, role: "liquid_sol", mint: "So11111111111111111111111111111111111111112", icon: "assets/icons/token/sol.svg" },
    ],
    calculations: [
      {
        label: "Eligible SOL",
        formula: "liquid SOL − fee reserve",
        currentValue: totalLiquidSol,
        threshold: SOL_FEE_RESERVE,
        difference: eligibleSol,
        unit: "SOL",
      },
    ],
  });

  return {
    id: STAKING_SUGGESTION_ID,
    category: "staking",
    reason_codes: ["idle_sol", "sol_not_staked", "liquid_sol_available"],

    title_key: "suggestion.staking.title",
    description_key: "suggestion.staking.description",
    ...(descriptionOverride ? { descriptionOverride } : {}),
    ...(apyIncomeChip ? { apyIncomeChip } : {}),

    action_kind: "review_only",
    is_actionable: true,
    is_top_pick: false, // set only by selectTopPick

    amount: {
      valueUsd: eligibleValueUsd,
      label: "Eligible SOL value",
    },
    // Card action line: the token amount to stake (e.g. "Stake 12.4 SOL"), matching the JUP staking card.
    // The `amount`/USD value still drive the Review modal's Key metrics.
    impactTextOverride: `Stake ${stakeSolText} SOL`,
    ...(stakeExecution ? { stakeExecution } : {}),
    ...(lstStakeExecution ? { lstStakeExecution } : {}),
    ...(titleOverride ? { titleOverride } : {}),
    // Token side of the review (no protocol chosen — that's a later step).
    from: { symbol: "SOL", bucket: "crypto" },

    // A staking protocol WILL be chosen once real data exists (APY/TVL/risk/
    // withdrawal); no data source yet, so selection stays not_evaluated.
    protocolSelection,
    reviewDetails,

    scores: {
      // Useful but lower priority than buffer/rebalance (category rank handles
      // ordering); modest fixed urgency, decent efficiency.
      impact: Math.min(eligibleValueUsd / totalPricedUsd, 1),
      urgency: 0.35,
      efficiency: 0.6,
    },
    guardrails,

    engine_version: SUGGESTION_ENGINE_VERSION,
    timestamp: generatedAt,
  };
}
