/**
 * rebalanceAssessment — Step 18B. The canonical, deterministic, liability-aware foundation for the
 * REPLACEMENT Rebalance calculation (Strategy B from the 18A audit). It is NOT mounted into the production
 * card yet — `deriveRebalanceSuggestion` / `rebalance_to_plan` / ordering / Top Pick are untouched. This
 * module only builds a pure `RebalanceAssessment` that separates:
 *   1. authoritative market-value allocation (gross assets, NOT net worth);
 *   2. liabilities (their own dimension — never "negative crypto");
 *   3. directional drift (unchanged ±10pt trigger, $50 minimum);
 *   4. a source inventory of technically-available / unavailable / unresolved capital by position class;
 *   5. an exact, registry-bound destination;
 *   6-8. three SEPARATE gates: calculation, source-actionability, destination-eligibility.
 *
 * READ-ONLY. No transaction/route/swap/signature. Recognized market value is NEVER assumed actionable;
 * source eligibility comes only from the canonical 17-series liquidity/transferability/lifecycle fields.
 * mSOL underlying-SOL normalization is NOT required for the market-value allocation. Reuses the mounted
 * PortfolioCompletenessResult + SafetyBufferCoverage (never recomputes them when supplied).
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { isVerifiedStableToken } from "../wallet/verifiedTokenIdentity";
import { deriveGoldValue, isGoldPosition, isRwaPosition, isUnpricedGold } from "../wallet/goldClass";
import { RWA_SALE_LINE_PCT, rwaShareReachedTarget } from "./rwaTargetSharePolicy";
import { recommendedAllocation } from "./recommendedAllocationDisplay";
import type { CanonicalTargetAllocation } from "./canonicalTargetAllocation";
import { TARGET_ALLOCATION_ASSESSMENT_VERSION } from "./targetAllocationAssessment";
import { REBALANCE_DELTA_THRESHOLD_PCT, MIN_SUGGESTION_AMOUNT_USD } from "./engineThresholds";
import { isStablecoin } from "../wallet/walletSummary";
import {
  computePortfolioCompleteness, classifyPositionClass,
  type PortfolioCompletenessResult, type PositionClass,
} from "../wallet/portfolioCompleteness";
import { computeSafetyBufferCoverage, type SafetyBufferCoverage } from "../wallet/safetyBufferCoverage";
import { derivePortfolioAssetAccounting } from "../wallet/portfolioAssetAccounting";

export const REBALANCE_ASSESSMENT_VERSION = "1.0.0" as const;
export const CANONICAL_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as const;
export const CANONICAL_SOL_ASSET = "SOL_NATIVE" as const;

export type GateStatus = "allowed" | "blocked" | "unresolved";
export interface Gate { status: GateStatus; reasons: string[] }

export type RebalanceDirection = "crypto_to_stables" | "stables_to_crypto" | "within_threshold" | "unresolved";
export type SourceEligibilityState =
  | "eligible" | "technically_available_route_unverified" | "unavailable" | "locked"
  | "existing_position_only" | "unsupported" | "stale" | "unresolved" | "below_minimum";
export type AmountClassification =
  | "full_correction_available" | "partial_correction_available" | "below_minimum"
  | "no_verified_source" | "unresolved" | "within_threshold";

export interface RebalanceSourceCandidate {
  positionId: string;
  dedupeKey: string | null;
  positionClass: PositionClass;
  protocol: string | null;
  product: string | null;
  mint: string | null;
  symbol: string;
  bucket: "crypto" | "stable";
  recognizedValueUsd: number | null;
  verifiedTransferableValueUsd: number | null;
  verifiedWithdrawableValueUsd: number | null;
  technicallyAvailableValueUsd: number;
  eligibilityState: SourceEligibilityState;
  exclusionReasons: string[];
  transferabilityState: string | null;
  liquidityState: string | null;
  lifecycleState: string | null;
  existingPositionOnly: boolean;
  requiresPriorWithdrawal: boolean;
  routeEligibilityState: "unverified" | "not_required";
}

export interface RebalanceDestination {
  assetId: string;
  mint: string | null;
  native: boolean;
  bucket: "crypto" | "stable";
  destinationRole: "wallet_stable" | "core_asset";
  recommendationEligible: boolean;
  supportedRiskProfiles: readonly string[] | "all";
  enabled: boolean;
  invalidationReason: string | null;
}

/** §11 — registry-driven destinations (extensible for future approved BTC/ETH/RWA core assets). */
export const REBALANCE_DESTINATIONS: Record<"crypto_to_stables" | "stables_to_crypto", RebalanceDestination> = {
  crypto_to_stables: {
    assetId: "usdc", mint: CANONICAL_USDC_MINT, native: false, bucket: "stable",
    destinationRole: "wallet_stable", recommendationEligible: true, supportedRiskProfiles: "all", enabled: true, invalidationReason: null,
  },
  stables_to_crypto: {
    assetId: "sol", mint: null, native: true, bucket: "crypto",
    destinationRole: "core_asset", recommendationEligible: true, supportedRiskProfiles: "all", enabled: true, invalidationReason: null,
  },
};

/** Step 22F — the canonical target lifecycle state the rail passes alongside the (possibly null) target. */
export type RebalanceTargetState = "full" | "degraded_market_excluded" | "unavailable" | "blocked" | "unresolved" | "loading";

export interface RebalanceInput {
  positions: WalletPosition[];
  portfolioCompleteness?: PortfolioCompletenessResult;
  safetyBufferCoverage?: SafetyBufferCoverage;
  /**
   * Step 22F — the CANONICAL five-factor target (from `RailTargetContext.canonicalTargetAllocation`), or a
   * transitional Demo/`/testing` target. `null` when the target is unusable (loading/unavailable/blocked/unresolved).
   * Rebalance CONSUMES this target — it never derives a risk-only target and never falls back to one.
   */
  targetAllocation: CanonicalTargetAllocation | null;
  /** Drives the calc gate when `targetAllocation` is null (loading/unresolved → unresolved; unavailable/blocked → blocked). */
  targetState?: RebalanceTargetState;
  requiredBufferUsd?: number;
  generatedAt?: number;
  /**
   * RWA target (stage 3): the caller left PAXG WITH NO PRICE out of `positions` (the rail does — withoutUnpricedGold).
   * Read ONLY when the target carries an RWA block: RWA is then measured as unknown (decision 7). Optional.
   */
  goldUnpriced?: boolean;
}

/**
 * RWA TARGET, STAGE 3 (2026-12-23) — gold measured against its own target. Present ONLY when the target carries an RWA
 * block (a user with an RWA target). MEASUREMENT ONLY: it produces no card, no amount and no swap. The cost and size
 * of a suggested gold sale were not decided when this was built (owner, decision 2: "Why we need to sell $500 at a
 * time?"); he answered later the same day ("no fixed size, cost limit decides, 1% is ok" — GOLD_RWA_ANSWERS_RECORD in
 * wallet/goldClass.ts). That answer is RECORDED ONLY: no sale is built here.
 * AMENDED 2026-12-24 (stage 6): still true of this file. The suggested sale is worked out from this measurement in
 * goldSaleSizing.ts, behind its own switches, off.
 */
export interface RebalanceRwaMeasurement {
  /**
   * What this assessment's currentCryptoPct / currentStablePct are a share of, and which targets they are held against.
   *   "whole_portfolio"       — ALWAYS, since 2026-12-28 (GOLD_THREE_PART_RECORD): shares of the whole portfolio, gold
   *                             included, against the three-way targets. See `reached` below.
   *   "part_not_held_as_rwa"  — NO LONGER PRODUCED. Until 2026-12-28: RWA UNDER its target, not held, or no price ("Ok" —
   *                             GOLD_RWA_ANSWERS_RECORD): shares of (whole portfolio − gold held), against the two-way
   *                             target. Exactly the measurement the same wallet has before gold is switched on.
   * The test is `rwaShareReachedTarget` (rwaTargetSharePolicy.ts) — the arithmetic is written out there.
   */
  base: "whole_portfolio" | "part_not_held_as_rwa";
  /**
   * AMENDED 2026-12-28 (GOLD_THREE_PART_RECORD): `base` is "whole_portfolio" for EVERY user with an RWA target, under the
   * target too (PAXG with no price is simply not in the whole). `reached` is the old test (rwaShareReachedTarget): RWA at or above its
   * target. While it is false, whether a Rebalance card shows is still decided by the measurement from before RWA was
   * switched on (the assessment's rawCryptoDeltaPct), and a SOL to USDC amount is the one from before.
   */
  reached: boolean;
  /** The Dashboard card's own Recommended stablecoin amount (buffer first), beside `recommendedRwaUsd`. null as that one. */
  recommendedStableUsd: number | null;
  /** What currentCryptoPct / currentStablePct are a share of (see `base`). */
  basePortfolioValueUsd: number;
  goldValueUsd: number;
  targetRwaPct: number;
  /**
   * The RWA share of the WHOLE portfolio, gold included — always, whatever `base` is.
   * null: PAXG is held with no price (decision 7 — no RWA percentage), or there is nothing to measure against.
   */
  currentRwaPct: number | null;
  /** currentRwaPct − targetRwaPct, full precision. null when RWA is not measured. */
  rawRwaDeltaPct: number | null;
  /** Display rounding (2dp) of rawRwaDeltaPct. Never gate on it. */
  rwaDeltaPct: number | null;
  goldPriced: boolean;
  /**
   * Decision 1 ("C"): true ONLY when RWA is 10% of the portfolio or more AND above its target. Between the target and
   * 10% it is false: nothing is bought and nothing is sold. A FLAG — no sale card, amount or lane exists (decision 2).
   * On Track does not show while it is true (decision 7).
   */
  goldSaleIndicated: boolean;
  /**
   * RWA is over the same line, but only because of GLDx or XAUt0: no PAXG worth selling ($50) is held, so nothing can be suggested
   * about it (owner, 2026-12-28: "yes, all OK, show the three information cards", COUNTED_RWA_RECORD). Then
   * `goldSaleIndicated` is false and On Track may show. Always false for a wallet with no GLDx or XAUt0.
   */
  overLineNothingToSell: boolean;
  /**
   * The Dashboard card's own Recommended RWA amount and share for this wallet — "buffer first" (decision 6;
   * recommendedAllocationDisplay.ts, the very function the card calls, with the same Safety Buffer target). On a large
   * portfolio it is the plain table share; on a small one it is smaller ($5,000 with a $3,000 buffer → $123.15, 2.46%).
   * null when the three shares do not fit or there is nothing to measure against.
   */
  recommendedRwaUsd: number | null;
  recommendedRwaPct: number | null;
  /**
   * What the RWA share is a share of: everything counted, LESS WHAT IS BORROWED — the Dashboard card's own total (its
   * bars take a loan off). With no loan it is the gross value, the very same number. His "Yes" names the card's figure as
   * where the plan stops, so the engine reads the card's total. PROPOSED, NEEDS OWNER APPROVAL: that a loan is taken off
   * for RWA at all (review of stages 5 and 6, 2026-12-24). Crypto and stables are still measured without the loan, as before.
   */
  rwaShareOfUsd: number;
  /**
   * Whether the MONTHLY PLAN may buy gold on this read (stage 5, built 2026-12-24: goldPlanPolicy.ts, read by the rail):
   * RWA is priced and BELOW its target ("stop at the target"), and the Safety Buffer is complete ("no gold is bought
   * while the buffer is incomplete"). Rebalance itself never buys gold ("agree"). AMENDED 2026-12-28: with no contribution at
   * all, the "Buy PAXG" card may buy on the same flag (goldTopUpSuggestion.ts). The Rebalance card still never does.
   *
   * WHICH TARGET (owner, 2026-12-23, "Yes" — GOLD_RWA_ANSWERS_RECORD): on a small portfolio the plan stops buying at
   * the CARD'S BUFFER-FIRST FIGURE (`recommendedRwaUsd` above), not at the plain table share. $5,000 with a complete
   * $3,000 Safety Buffer: the card recommends RWA $123.15, so with $150 of PAXG held this flag is false, although $150
   * is 3% against a table share of 4% (fixture RT-31). Before his answer this flag used the plain table share.
   */
  monthlyPlanMayBuyGold: boolean;
  /**
   * Stables above their own target share of the whole portfolio, in USD (0 when at or under it; under the RWA target with
   * a USDC to SOL correction never less than that correction). For every user with an
   * RWA target (AMENDED 2026-12-28, GOLD_THREE_PART_RECORD; before, only once RWA had reached its target).
   * PROPOSED, NEEDS OWNER APPROVAL: a rebalance that moves USDC into crypto is limited to this amount ("only a share
   * that is over its own target may be a source" was proposed to the owner, never answered in his words). Without it a
   * gold-heavy wallet would be told to move stablecoins into crypto while its stablecoins are themselves under target.
   */
  stableExcessOverTargetUsd: number;
}

export interface RebalanceAssessment {
  grossAssetValueUsd: number;
  recognizedLiabilitiesUsd: number;
  netWorthUsd: number;
  cryptoAssetValueUsd: number;
  stableAssetValueUsd: number;
  otherClassifiedAssetValueUsd: number;
  allocatableAssetValueUsd: number;
  currentCryptoPct: number | null;
  currentStablePct: number | null;
  targetCryptoPct: number | null;
  targetStablePct: number | null;
  /** Step 22F — canonical target metadata for review copy (never raw income/expenses/score/governance). */
  targetConfidence: string | null;
  targetMethodologyVersion: string | null;
  marketIncluded: boolean;
  marketExclusionReason: string | null;
  marketAdjustmentVsProfileOnlyPct: number | null;
  profileOnlyTargetStablePct: number | null;
  /**
   * Step 22F (slice 3.1) — RAW, full-precision drift, NEVER rounded: the crypto share minus the PLAIN target percentage.
   * SINCE 2026-12-28 NOT ALWAYS currentCryptoPct − targetCryptoPct: `targetCryptoPct` is the buffer-first figure on a small
   * portfolio, and under the RWA target this is the two-way measurement from before RWA was switched on.
   * This is the CANONICAL eligibility value. Materiality, direction, trigger eligibility, amount, On Track
   * compatibility, and conflict suppression MUST all compare `rawCryptoDeltaPct` against the ±threshold —
   * a raw ±9.999 stays inside the review range and must not round up to ±10 before the comparison.
   */
  rawCryptoDeltaPct: number | null;
  /**
   * DISPLAY-only rounding of `rawCryptoDeltaPct` (2dp). Used solely for presentation; display rounding can
   * never create or remove a Rebalance signal. Do not gate on this field. (Field name preserved for
   * downstream display/diagnostic compatibility — On Track & the card mapper read this for rendering.)
   */
  cryptoDeltaPct: number | null;
  direction: RebalanceDirection;
  requiredCorrectionUsd: number;
  sourceCandidates: RebalanceSourceCandidate[];
  eligibleSourceCapacityUsd: number;
  unresolvedSourceCapacityUsd: number;
  excludedSourceValueUsd: number;
  verifiedSourceCapacityUsd: number;
  maximumCurrentlySupportableUsd: number;
  amountClassification: AmountClassification;
  proposedDestination: RebalanceDestination | null;
  calculationGate: Gate;
  sourceActionabilityGate: Gate;
  destinationEligibilityGate: Gate;
  overallReadiness: Gate;
  blockingReasons: string[];
  warnings: string[];
  observedAt: string;
  methodologyVersion: string;
  targetSource: string;
  thresholdSource: string;
  /** OPTIONAL — only for a user with an RWA target (the target carries an RWA block). Absent for everyone else. */
  rwa?: RebalanceRwaMeasurement;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A fresh-valued STABLE asset (registry stablecoin OR a recognized stable protocol position). Never symbol-only. */
function isStableAsset(p: WalletPosition): boolean {
  if (p.side === "borrowed") return false;
  if (isStablecoin(p)) return true;
  // A Jupiter-verified stablecoin outside our registry: stable for the allocation split.
  if (isVerifiedStableToken(p)) return true;
  if (p.type === "protocol" && typeof p.valueUsd === "number") {
    // Jupiter Lend USDC, once valued (2026-12-09), is USDC lent out — the stable side, like the Kamino positions.
    if (p.candidateId === "kamino_usdc_lending" || p.candidateId === "kamino_steakhouse_usdc" || p.candidateId === "jupiter_lend_usdc") return true;
    if (p.legs && p.legs.length > 0 && p.legs.every((l) => l.side !== "debt") && p.legs.every((l) => /USDC|USDT|USDH|DAI/i.test(l.mint) || false)) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ *
 * Source inventory — one candidate per overweight-bucket position (§6/§7).
 * ------------------------------------------------------------------ */
function buildSourceCandidate(p: WalletPosition, bucket: "crypto" | "stable"): RebalanceSourceCandidate {
  const cls = classifyPositionClass(p);
  const recognized = num(p.valueUsd);
  const base: RebalanceSourceCandidate = {
    positionId: p.id, dedupeKey: p.dedupeKey ?? null, positionClass: cls, protocol: p.protocol ?? null,
    product: p.candidateId ?? p.lstProductId ?? null, mint: p.mint ?? null, symbol: p.symbol, bucket,
    recognizedValueUsd: recognized, verifiedTransferableValueUsd: null, verifiedWithdrawableValueUsd: null,
    technicallyAvailableValueUsd: 0, eligibilityState: "unresolved", exclusionReasons: [],
    transferabilityState: p.transferabilityState ?? null, liquidityState: p.withdrawalState ?? null,
    lifecycleState: p.stakeLifecycleState ?? p.lstNormalizationState ?? null,
    existingPositionOnly: p.existingPositionOnly === true, requiresPriorWithdrawal: false, routeEligibilityState: "unverified",
  };
  const exclude = (state: SourceEligibilityState, reason: string): RebalanceSourceCandidate => ({ ...base, eligibilityState: state, exclusionReasons: [reason] });

  // Manually stated External Holdings (BTC/ETH) COUNT toward the allocation
  // measurement but can never be a source: WealthSmith cannot verify the balance,
  // quote a route, or confirm a sale. Excluded here (not at the call site) so no
  // caller can turn one into a sell recommendation.
  if (p.detection === "manual_entry") return exclude("unsupported", "manually stated holding; not verifiable or transferable by WealthSmith");

  /**
   * Kamino Direct USDC — the ONE vetted lending position (candidateId-bound). Its
   * VERIFIED currently-withdrawable value (17A redemption + reserve-liquidity
   * math) is an approved stables_to_crypto source, as a TWO-STEP action: withdraw
   * on Kamino, then swap. `requiresPriorWithdrawal` marks it so the card states
   * both steps and the swap is never quoted as if the funds were in the wallet.
   * (Product decision: the previous blanket exclusion could leave a wallet whose
   * stables all sit in Kamino with a large drift and no Rebalance card at all.)
   * Anything not fully withdrawable — or any OTHER protocol stable — stays
   * excluded exactly as before.
   */
  if (cls === "kamino_direct") {
    const liquid = num(p.liquidValueUsd);
    if (bucket === "stable" && p.candidateId === "kamino_usdc_lending" && p.withdrawalState === "fully_withdrawable" && liquid !== null && liquid > 0) {
      return { ...base, verifiedWithdrawableValueUsd: liquid, technicallyAvailableValueUsd: liquid, requiresPriorWithdrawal: true, eligibilityState: "eligible", exclusionReasons: [] };
    }
    return exclude("existing_position_only", "Kamino Direct is not currently withdrawable-verified (or not a stable-bucket source)");
  }
  if (cls === "steakhouse") return exclude("existing_position_only", "Steakhouse is existing-position-only / excluded from suggestions");
  // Counted in the allocation once valued, but never a source: Jupiter Lend is not a suggested product, so the app
  // never proposes moving money out of it (the user may still withdraw from its Portfolio row).
  if (cls === "jupiter_lend") return exclude("existing_position_only", "Jupiter Lend is existing-position-only; never source-eligible");
  if (cls === "lp") return exclude("unavailable", "LP is visibility-only; unwind required");
  if (cls === "hubble_debt") return exclude("unsupported", "debt is a liability, not an asset source");
  if (cls === "unknown_token" || cls === "layered_receipt") return exclude("unsupported", "unknown / layered receipt is never source-eligible");
  if (recognized === null) return exclude("unresolved", "no fresh recognized value");

  // Stable bucket sources (stables_to_crypto): only DIRECT-WALLET stable is verified transferable; the
  // buffer is netted once at the assessment level. Protocol stables are existing-position-only.
  if (bucket === "stable") {
    if (cls === "protocol_stable" || cls === "protocol_other") return exclude("existing_position_only", "protocol-held stable is not a Rebalance source");
    if (cls === "token_2022") {
      const liq = num(p.liquidValueUsd);
      if (p.withdrawalState === "fully_withdrawable" || p.withdrawalState === "partially_withdrawable") return { ...base, verifiedTransferableValueUsd: liq, technicallyAvailableValueUsd: liq ?? 0, eligibilityState: liq !== null ? "eligible" : "unresolved", exclusionReasons: liq !== null ? [] : ["transferable amount unresolved"] };
      return exclude("unavailable", "Token-2022 not transferable");
    }
    // Classic direct-wallet stablecoin.
    return { ...base, verifiedTransferableValueUsd: recognized, technicallyAvailableValueUsd: recognized, eligibilityState: "eligible", exclusionReasons: [] };
  }

  // Crypto bucket sources (crypto_to_stables). All need a swap ROUTE that is unverified in MVP.
  if (cls === "native_sol") return { ...base, verifiedTransferableValueUsd: recognized, technicallyAvailableValueUsd: recognized, eligibilityState: "technically_available_route_unverified", exclusionReasons: ["swap route to stables + native fee-reserve policy not yet defined"] };
  if (cls === "classic_spl" || cls === "stablecoin") return { ...base, verifiedTransferableValueUsd: recognized, technicallyAvailableValueUsd: recognized, eligibilityState: "technically_available_route_unverified", exclusionReasons: ["swap route to stables not yet verified"] };
  if (cls === "token_2022") {
    const liq = num(p.liquidValueUsd);
    if (p.withdrawalState === "fully_withdrawable" || p.withdrawalState === "partially_withdrawable") return { ...base, verifiedTransferableValueUsd: liq, technicallyAvailableValueUsd: liq ?? 0, eligibilityState: liq !== null ? "technically_available_route_unverified" : "unresolved", exclusionReasons: liq !== null ? ["swap route to stables not yet verified"] : ["transferability unresolved"] };
    if (p.withdrawalState === "unresolved" || p.withdrawalState === "stale") return exclude("unresolved", "Token-2022 transferability unresolved");
    return exclude("unavailable", "Token-2022 frozen / non-transferable / paused");
  }
  if (cls === "native_stake") {
    const withdrawable = num(p.liquidValueUsd) ?? 0;
    if (p.stake?.anyUnresolved || (p.stakeLifecycleState ?? "").includes("unresolved")) return exclude("unresolved", "stake lifecycle unresolved");
    if (withdrawable <= 0) return exclude("unavailable", "no immediately-withdrawable stake (active/activating/deactivating/locked)");
    return { ...base, verifiedWithdrawableValueUsd: withdrawable, technicallyAvailableValueUsd: withdrawable, requiresPriorWithdrawal: true, eligibilityState: "technically_available_route_unverified", exclusionReasons: ["requires a prior stake withdrawal + swap route (multi-step; not yet approved as a source)"] };
  }
  if (cls === "lst_supported" || cls === "lst_msol") return { ...base, verifiedTransferableValueUsd: recognized, technicallyAvailableValueUsd: recognized, eligibilityState: "technically_available_route_unverified", exclusionReasons: ["LST market route not yet verified; redemption backing is not source liquidity"] };
  return exclude("unsupported", "unsupported source class");
}

/* ------------------------------------------------------------------ *
 * The canonical assessment.
 * ------------------------------------------------------------------ */
export function deriveRebalanceAssessment(input: RebalanceInput): RebalanceAssessment {
  const requiredBufferUsd = input.requiredBufferUsd ?? input.safetyBufferCoverage?.requiredBufferUsd ?? 0;
  const completeness = input.portfolioCompleteness ?? computePortfolioCompleteness(input.positions, { requiredBufferUsd });
  const buffer = input.safetyBufferCoverage ?? computeSafetyBufferCoverage(input.positions, requiredBufferUsd);
  const blockingReasons: string[] = [];
  const warnings: string[] = [];

  // --- Allocation + liabilities (gross assets, NOT net worth). Step 19C: gross/liability/net-worth accounting
  // is the SHARED canonical helper (also consumed by Trim); only the crypto↔stable SPLIT is Rebalance-specific. ---
  const accounting = derivePortfolioAssetAccounting(input.positions, completeness);
  const byId = new Map(input.positions.map((p) => [p.id, p]));
  // RWA (`gold` below: PAXG, and since 2026-12-28 GLDx and XAUt0 — wallet/goldClass.ts; only ever present while the gold class is switched on): its own class — neither crypto nor
  // stables. It stays in gross assets and net worth. For a user with NO RWA target it is left OUT of what the percentages
  // are a share of; for a user WITH one the percentages are shares of the whole portfolio, gold included (see below).
  let crypto = 0, stable = 0, gold = 0;
  for (const a of accounting.authoritativeAssetValues) {
    const p = byId.get(a.positionId);
    if (p && isRwaPosition(p)) gold += a.valueUsd;
    else if (p && isStableAsset(p)) stable += a.valueUsd; else crypto += a.valueUsd;
  }
  const unresolvedAsset = accounting.unresolvedAssetPositions.length > 0;
  const liabilityUnresolved = accounting.unresolvedLiabilityPositions.length > 0;
  const malformedNegativeAsset = accounting.malformedNegativeAssetPositions.length > 0;
  const grossAssetValueUsd = accounting.grossAssetValueUsd;
  const recognizedLiabilitiesUsd = accounting.recognizedLiabilitiesUsd;
  const netWorthUsd = accounting.netWorthUsd;
  // No gold held → the very same number as before (never a recomputed one).
  const allocatableAssetValueUsd = gold > 0 ? round2(Math.max(0, accounting.grossAssetValueUsd - gold)) : accounting.grossAssetValueUsd;
  const otherClassifiedAssetValueUsd = gold > 0 ? round2(gold) : 0; // Gold only; every other fresh-valued asset is crypto or stable.
  // RWA TARGET (stage 3; owner decision 5, "A"; AMENDED by his "Ok" of 2026-12-23 — GOLD_RWA_ANSWERS_RECORD).
  // `rwaTarget` is null for everyone with no RWA target (always, while the gold class is off) and then `measureBaseUsd`
  // IS `allocatableAssetValueUsd` — the very same number, so nothing below changes for them.
  // (AMENDED 2026-12-28 — see `threeWay` below: the two cases now differ only in the trigger and the SOL to USDC amount.)
  // For a user WITH an RWA target there were two cases, decided by `rwaShareReachedTarget` (rwaTargetSharePolicy.ts):
  //   REACHED (priced gold at or above his table share of the whole): every percentage is a share of the WHOLE
  //     portfolio, gold included, against the three-way targets.
  //   UNDER (no gold, a smaller share, or PAXG with no price): crypto and stables are measured over the part NOT held
  //     as RWA — `allocatableAssetValueUsd`, the same number a user with no RWA target is measured over — against the
  //     two-way target. That is the measurement this wallet had before gold was switched on, so no card changes.
  // `allocatableAssetValueUsd` itself stays crypto + stables for everyone: it is what the monthly plan measures over.
  const rwaTarget = input.targetAllocation?.rwa ?? null;
  // PAXG with no price (decision 7): no RWA percentage, no gold sale or purchase indicated; crypto and stables are
  // worked out as if it were not held (the row carries no value, so it is in neither the base nor a bucket).
  const goldPriced = !(input.goldUnpriced === true || input.positions.some(isUnpricedGold));
  // The RWA share's own total: a loan taken off, as on the Dashboard card (RebalanceRwaMeasurement.rwaShareOfUsd).
  const rwaShareOfUsd = recognizedLiabilitiesUsd > 0 ? Math.max(0, netWorthUsd) : grossAssetValueUsd;
  // The Dashboard card's own buffer-first Recommended RWA figure (decision 6) — the same function, the same Safety
  // Buffer target (the rail hands both the same `requiredBufferUsd`). The monthly plan stops buying THERE (his "Yes").
  const cardRecommended = rwaTarget && rwaShareOfUsd > 0
    ? recommendedAllocation({ totalUsd: rwaShareOfUsd, targetStablePct: rwaTarget.portfolioStablePct, bufferTargetUsd: requiredBufferUsd, targetRwaPct: rwaTarget.targetRwaPct })
    : null;
  const recommendedRwaUsd = cardRecommended && cardRecommended.rwaUsd !== undefined ? cardRecommended.rwaUsd : null;
  // "At target" is that same figure for the cards too (owner, 2026-12-24: "all recommended").
  const rwaReached = rwaTarget !== null && rwaShareReachedTarget({ goldUsd: gold, wholePortfolioUsd: rwaShareOfUsd, targetRwaPct: rwaTarget.targetRwaPct, goldPriced, recommendedRwaUsd });
  // AMENDED 2026-12-28 (owner: "yes, build the three-part Rebalance now, wording ok" — GOLD_THREE_PART_RECORD in
  // wallet/goldClass.ts). A user with an RWA target whose PAXG is priced (or not held) is ALWAYS measured over the whole
  // portfolio against the three-way targets — what the card, its review and the Dashboard bars say. Only WHETHER a card
  // shows, and in which direction, is still decided as before while RWA is under its target (`rawCryptoDeltaPct` below),
  // so switching RWA on never adds or removes a Rebalance card. PAXG with no price is in no figure here (decision 7): the
  // user reads exactly as with RWA on and no PAXG held.
  const threeWay = rwaTarget !== null;
  const underTrigger = threeWay && !rwaReached;
  const measureBaseUsd = threeWay ? accounting.grossAssetValueUsd : allocatableAssetValueUsd;
  // Slice 3.1 — keep a RAW (full-precision) current % for eligibility; the public currentCryptoPct stays display-rounded.
  const rawCurrentCryptoPct = measureBaseUsd > 0 ? (crypto / measureBaseUsd) * 100 : null;
  const currentCryptoPct = rawCurrentCryptoPct !== null ? round2(rawCurrentCryptoPct) : null;
  const currentStablePct = measureBaseUsd > 0 ? round2((stable / measureBaseUsd) * 100) : null;

  // --- Target (Step 22F — the CANONICAL five-factor target is CONSUMED here; the assessment derives no target). ---
  // RWA share REACHED: the crypto and stables shares OF THE WHOLE PORTFOLIO (the three add up to 100).
  // RWA share UNDER its target: the same three-way shares since 2026-12-28 (GOLD_THREE_PART_RECORD). Until then (owner,
  // 2026-12-23, "Ok") the two-way target, as before gold was switched on — still what decides WHETHER a card shows. Before
  // his answer the three-way targets applied from the moment he switched gold on, and switching gold on alone could add
  // a "swap SOL to USDC" card (Medium, 5 Years, SOL $36,000 + USDC $14,000: "Swap $5,520") or remove a "USDC into SOL"
  // one (SOL $26,000 + USDC $24,000: "Swap $5,750"). Fixture RT-30 now proves neither wallet changes.
  const policyTargetCryptoPct = rwaTarget && threeWay ? rwaTarget.portfolioCryptoPct : input.targetAllocation?.targetCryptoPct ?? null;
  const policyTargetStablePct = rwaTarget && threeWay ? rwaTarget.portfolioStablePct : input.targetAllocation?.targetStablePct ?? null;
  // THE SAFETY BUFFER FIRST, FOR EVERYONE (owner, 2026-12-28: "Can we do it now?" — REBALANCE_BUFFER_FIRST_RECORD in
  // wallet/goldClass.ts). Where the Safety Buffer is more than the stablecoins' percentage of this portfolio, the targets the
  // card NAMES are the ones the Dashboard card shows (recommendedAllocationDisplay.ts, the very function): the buffer in
  // stablecoins, the rest in crypto (and RWA, in proportion). Until then the card named the plain percentage, which the
  // Safety Buffer never lets such a portfolio reach. WHETHER a card shows is still the plain percentage's test
  // (`rawCryptoDeltaPct`), so no card appears or disappears for a user with no RWA target, and his amount is the same: it was
  // always held to the USDC above the buffer. On a larger portfolio the function hands the plain percentages back.
  const bufferFirst = policyTargetStablePct !== null && measureBaseUsd > 0
    ? recommendedAllocation({ totalUsd: measureBaseUsd, targetStablePct: policyTargetStablePct, bufferTargetUsd: requiredBufferUsd, ...(rwaTarget && threeWay ? { targetRwaPct: rwaTarget.targetRwaPct } : {}) })
    : null;
  const targetCryptoPct = bufferFirst?.bufferFloorApplied ? bufferFirst.cryptoPct : policyTargetCryptoPct;
  const targetStablePct = bufferFirst?.bufferFloorApplied ? bufferFirst.stablePct : policyTargetStablePct;
  const targetConfidence = input.targetAllocation?.targetConfidence ?? null;
  const targetMethodologyVersion = input.targetAllocation?.methodologyVersion ?? null;
  // Market copy shows only for a REAL five-factor full target (transitional Demo/testing targets carry the sentinel).
  const marketIncluded = input.targetAllocation != null && targetConfidence === "full" && targetMethodologyVersion === TARGET_ALLOCATION_ASSESSMENT_VERSION;
  const marketExclusionReason = input.targetAllocation?.marketExclusionReason ?? null;
  // The market adjustment is in points of the crypto / stables split; while the targets are the three-way shares (RWA
  // share reached) it is scaled to the whole portfolio like them (the split is the part of the portfolio that is not
  // RWA): 6 points at a 4% share read 5.76 (fixture RT-28). PROPOSED, NEEDS OWNER APPROVAL. No screen reads these two
  // figures for a user with an RWA target today (the monthly plan works out its own from the two-way target).
  const twoWayMarketAdjustment = input.targetAllocation?.marketAdjustmentVsProfileOnlyPct ?? null;
  const marketAdjustmentVsProfileOnlyPct = rwaTarget && threeWay && twoWayMarketAdjustment != null ? (twoWayMarketAdjustment * (100 - rwaTarget.targetRwaPct)) / 100 : twoWayMarketAdjustment;
  const profileOnlyTargetStablePct = marketIncluded && policyTargetStablePct != null && marketAdjustmentVsProfileOnlyPct != null
    ? round2(policyTargetStablePct - marketAdjustmentVsProfileOnlyPct) : null;

  // --- Drift (unchanged ±10pt / $50). Slice 3.1: eligibility compares the RAW, full-precision delta. ---
  // rawCryptoDeltaPct is the CANONICAL value; display rounding (cryptoDeltaPct) can never create/remove a signal.
  // While RWA is under its target the TRIGGER is the measurement from before RWA was switched on: crypto's share of the
  // part not held as RWA against the two-way target. It differs from currentCryptoPct − targetCryptoPct then (GOLD_THREE_PART_RECORD, rule 4).
  const twoWayTargetCryptoPct = input.targetAllocation?.targetCryptoPct ?? null;
  const rawCryptoDeltaPct = underTrigger
    ? (allocatableAssetValueUsd > 0 && twoWayTargetCryptoPct !== null ? (crypto / allocatableAssetValueUsd) * 100 - twoWayTargetCryptoPct : null)
    : rawCurrentCryptoPct !== null && policyTargetCryptoPct !== null ? rawCurrentCryptoPct - policyTargetCryptoPct : null;
  const cryptoDeltaPct = rawCryptoDeltaPct !== null ? round2(rawCryptoDeltaPct) : null;
  let direction: RebalanceDirection = "unresolved";
  if (rawCryptoDeltaPct !== null) direction = rawCryptoDeltaPct >= REBALANCE_DELTA_THRESHOLD_PCT ? "crypto_to_stables" : rawCryptoDeltaPct <= -REBALANCE_DELTA_THRESHOLD_PCT ? "stables_to_crypto" : "within_threshold";
  // A correction is only required when the drift actually breaches the ±threshold direction — raw magnitude, no pre-rounding.
  // RWA under its target (GOLD_THREE_PART_RECORD): USDC into SOL goes up to crypto's three-way share of the whole, and the
  // USDC left above the stablecoin target is what "Buy PAXG" may use; SOL into USDC is the amount from before RWA was
  // switched on, never more ("never sell SOL to make room for RWA" — it is always the smaller of the two).
  const threeWayGapUsd = underTrigger && rawCurrentCryptoPct !== null && policyTargetCryptoPct !== null ? (measureBaseUsd * Math.abs(rawCurrentCryptoPct - policyTargetCryptoPct)) / 100 : 0;
  // What is missing to the crypto target the card names (the Safety Buffer first). Nothing when crypto is at or over it.
  const toCryptoGapUsd = rawCurrentCryptoPct !== null && targetCryptoPct !== null && rawCurrentCryptoPct < targetCryptoPct ? (measureBaseUsd * (targetCryptoPct - rawCurrentCryptoPct)) / 100 : 0;
  const plainUsd = rawCryptoDeltaPct !== null ? ((underTrigger ? allocatableAssetValueUsd : measureBaseUsd) * Math.abs(rawCryptoDeltaPct)) / 100 : 0;
  // USDC INTO SOL: never past the target the card names. Under the RWA target it is never under the $50 minimum when the
  // amount from before RWA was switched on reached it, or switching RWA on would remove the card (rule 4; found in review,
  // 2026-12-28) — except where the Safety Buffer sets the target: the card never swaps past the target it names, so with
  // less than $50 missing there is none, and the USDC above the buffer is RWA's.
  // SOL INTO USDC under the RWA target: the amount from before RWA was switched on, never more.
  const requiredCorrectionUsd = !((direction === "crypto_to_stables" || direction === "stables_to_crypto") && rawCryptoDeltaPct !== null) ? 0
    : direction === "stables_to_crypto"
      ? round2(underTrigger ? (bufferFirst?.bufferFloorApplied ? toCryptoGapUsd : Math.max(toCryptoGapUsd, Math.min(plainUsd, MIN_SUGGESTION_AMOUNT_USD))) : bufferFirst?.bufferFloorApplied ? Math.min(plainUsd, toCryptoGapUsd) : plainUsd)
      : round2(underTrigger ? Math.min(plainUsd, threeWayGapUsd) : plainUsd);

  // --- RWA measured against its own target (only with an RWA target; measurement only — no card, no amount). ---
  // The RWA share is ALWAYS a share of the whole portfolio, gold included, whichever base crypto and stables use.
  const wholePortfolioUsd = rwaShareOfUsd;
  const rawCurrentRwaPct = rwaTarget && goldPriced && wholePortfolioUsd > 0 ? (gold / wholePortfolioUsd) * 100 : null;
  // By the value that is known: PAXG with no price adds nothing to it.
  const knownRwaPct = wholePortfolioUsd > 0 ? (gold / wholePortfolioUsd) * 100 : 0;
  const overSaleLine = rwaTarget !== null && knownRwaPct >= RWA_SALE_LINE_PCT && knownRwaPct > rwaTarget.targetRwaPct;
  // One PAXG account is sold from (goldSaleSizing), so the largest row decides. Only beside a counted token: with PAXG alone, as before.
  const largestPaxgUsd = Math.max(0, ...input.positions.filter(isGoldPosition).map((p) => p.valueUsd ?? 0));
  const nothingToSell = gold > deriveGoldValue(input.positions) + 0.005 && largestPaxgUsd < MIN_SUGGESTION_AMOUNT_USD;
  const rawRwaDeltaPct = rwaTarget && rawCurrentRwaPct !== null ? rawCurrentRwaPct - rwaTarget.targetRwaPct : null;
  // What a USDC to SOL card needs under the RWA target is never cut by this limit (the $50 minimum above).
  const stableTargetUsd = targetStablePct !== null ? (measureBaseUsd * targetStablePct) / 100 : 0;
  const stableExcessOverTargetUsd = rwaTarget && threeWay && targetStablePct !== null
    ? round2(Math.max(0, stable - stableTargetUsd, underTrigger && direction === "stables_to_crypto" ? requiredCorrectionUsd : 0)) : 0;
  const recommendedRwaPct = cardRecommended && cardRecommended.rwaPct !== undefined ? cardRecommended.rwaPct : null;

  // --- Calculation gate (§9) — market-value allocation only; NO portfolio-wide liquidity / SOL exposure. ---
  const calcReasons: string[] = [];
  let calcStatus: GateStatus = "allowed";
  // Step 22F — the target gate replaces the risk-only gate. A usable canonical target (full/degraded) → allowed;
  // otherwise fail closed to the canonical target state (no risk-only fallback).
  if (input.targetAllocation == null) {
    const ts = input.targetState ?? "unresolved";
    if (ts === "blocked") { calcReasons.push("target_blocked"); calcStatus = "blocked"; }
    else if (ts === "unavailable") { calcReasons.push("target_unavailable"); calcStatus = "blocked"; }
    else { calcReasons.push("target_unresolved"); calcStatus = "unresolved"; } // loading / unresolved
  }
  if (measureBaseUsd <= 0) { calcReasons.push("no_allocatable_assets"); calcStatus = "blocked"; }
  if (malformedNegativeAsset) { calcReasons.push("malformed_asset_value"); calcStatus = "blocked"; }
  if (buffer.coverageState === "incomplete") { calcReasons.push("safety_buffer_incomplete"); calcStatus = "blocked"; }
  if (unresolvedAsset || completeness.hasUnknownMagnitudeValue) { calcReasons.push("unknown_asset_value"); if (calcStatus === "allowed") calcStatus = "unresolved"; }
  if (liabilityUnresolved || completeness.liabilitiesState !== "complete") { calcReasons.push("liabilities_unresolved"); if (calcStatus === "allowed") calcStatus = "unresolved"; }
  if (completeness.deduplicationState !== "complete") { calcReasons.push("duplicate_economic_position"); if (calcStatus === "allowed") calcStatus = "unresolved"; }
  if (completeness.freshnessState === "stale") { calcReasons.push("stale_value_in_allocation"); if (calcStatus === "allowed") calcStatus = "unresolved"; }
  if (buffer.coverageState === "unresolved") { calcReasons.push("safety_buffer_unresolved"); if (calcStatus === "allowed") calcStatus = "unresolved"; }
  const calculationGate: Gate = { status: calcStatus, reasons: calcReasons };

  // --- Source inventory for the OVERWEIGHT bucket (§6/§7). ---
  const overweightBucket: "crypto" | "stable" | null = direction === "crypto_to_stables" ? "crypto" : direction === "stables_to_crypto" ? "stable" : null;
  const sourceCandidates: RebalanceSourceCandidate[] = overweightBucket === null ? []
    // Gold is in neither bucket, so it is never a source for a crypto / stables rebalance, and Rebalance never buys it
    // (owner, 2026-12-23: "agree"): the destinations are SOL and USDC only (REBALANCE_DESTINATIONS). A gold SALE above
    // target may be suggested (his "yes", only at 10% or more: "C") — it is only flagged (`rwa.goldSaleIndicated`), never
    // built here: its cost and size are not decided. For a user with no RWA target gold is never bought or sold (default).
    : input.positions.filter((p) => p.side !== "borrowed" && !isRwaPosition(p) && (overweightBucket === "stable" ? isStableAsset(p) : (typeof p.valueUsd === "number" && p.valueUsd >= 0 && !isStableAsset(p))))
        .map((p) => buildSourceCandidate(p, overweightBucket));

  const sumBy = (pred: (c: RebalanceSourceCandidate) => boolean) => round2(sourceCandidates.filter(pred).reduce((s, c) => s + c.technicallyAvailableValueUsd, 0));
  const eligibleTransferable = sumBy((c) => c.eligibilityState === "eligible");
  // stables_to_crypto: verified capacity is direct-wallet stable ABOVE the required buffer (never protocol / never the buffer).
  const aboveBufferCapacityUsd = direction === "stables_to_crypto" ? round2(Math.max(0, eligibleTransferable - requiredBufferUsd)) : round2(eligibleTransferable);
  // With the RWA share reached (PROPOSED, NEEDS OWNER APPROVAL — see RebalanceRwaMeasurement.stableExcessOverTargetUsd):
  // USDC moved into crypto is limited to the stables ABOVE their own target, for every user with an RWA target (AMENDED
  // 2026-12-28). No RWA target → the very same number as before.
  const eligibleSourceCapacityUsd = rwaTarget && threeWay && direction === "stables_to_crypto" ? round2(Math.min(aboveBufferCapacityUsd, stableExcessOverTargetUsd)) : aboveBufferCapacityUsd;
  const unresolvedSourceCapacityUsd = sumBy((c) => c.eligibilityState === "technically_available_route_unverified" || c.eligibilityState === "unresolved");
  const excludedSourceValueUsd = sumBy((c) => ["unavailable", "locked", "existing_position_only", "unsupported", "stale", "below_minimum"].includes(c.eligibilityState));
  const verifiedSourceCapacityUsd = eligibleSourceCapacityUsd;
  const maximumCurrentlySupportableUsd = round2(Math.min(requiredCorrectionUsd, verifiedSourceCapacityUsd));

  // --- Source-actionability gate (§10) — direction-specific; NOT portfolio-wide liquidity. ---
  const srcReasons: string[] = [];
  let srcStatus: GateStatus;
  if (direction === "within_threshold") { srcStatus = "blocked"; srcReasons.push("within_threshold"); }
  else if (direction === "unresolved") { srcStatus = "unresolved"; srcReasons.push("allocation_unresolved"); }
  else if (verifiedSourceCapacityUsd >= MIN_SUGGESTION_AMOUNT_USD) { srcStatus = "allowed"; }
  else if (verifiedSourceCapacityUsd + unresolvedSourceCapacityUsd >= MIN_SUGGESTION_AMOUNT_USD) { srcStatus = "unresolved"; srcReasons.push("unresolved_source_capacity_could_meet_minimum"); }
  else { srcStatus = "blocked"; srcReasons.push(verifiedSourceCapacityUsd <= 0 && unresolvedSourceCapacityUsd <= 0 ? "no_verified_source" : "below_minimum"); }
  const sourceActionabilityGate: Gate = { status: srcStatus, reasons: srcReasons };

  // --- Destination-eligibility gate (§11) — registry-bound; cannot enable source/calc. ---
  const dest = direction === "crypto_to_stables" || direction === "stables_to_crypto" ? REBALANCE_DESTINATIONS[direction] : null;
  const destReasons: string[] = [];
  let destStatus: GateStatus = "allowed";
  if (dest === null) { destStatus = direction === "within_threshold" ? "blocked" : "unresolved"; destReasons.push(direction === "within_threshold" ? "no_correction_needed" : "direction_unresolved"); }
  else if (!dest.enabled || !dest.recommendationEligible) { destStatus = "blocked"; destReasons.push(dest.invalidationReason ?? "destination_not_enabled"); }
  const destinationEligibilityGate: Gate = { status: destStatus, reasons: destReasons };

  // --- Overall readiness (§12) — calc AND source AND destination, deterministic precedence. ---
  let overallStatus: GateStatus;
  const overallReasons: string[] = [];
  if (calculationGate.status !== "allowed") { overallStatus = calculationGate.status; overallReasons.push(...calcReasons); }
  else if (sourceActionabilityGate.status === "blocked") { overallStatus = "blocked"; overallReasons.push(...srcReasons); }
  else if (destinationEligibilityGate.status === "blocked") { overallStatus = "blocked"; overallReasons.push(...destReasons); }
  else if (sourceActionabilityGate.status === "unresolved" || destinationEligibilityGate.status === "unresolved") { overallStatus = "unresolved"; overallReasons.push(...srcReasons, ...destReasons); }
  else overallStatus = "allowed";
  const overallReadiness: Gate = { status: overallStatus, reasons: overallReasons };
  blockingReasons.push(...overallReasons);

  // --- Amount classification (§13) — deterministic assessment output for 18C. ---
  let amountClassification: AmountClassification;
  if (direction === "within_threshold") amountClassification = "within_threshold";
  else if (verifiedSourceCapacityUsd <= 0 && unresolvedSourceCapacityUsd <= 0) amountClassification = "no_verified_source";
  else if (verifiedSourceCapacityUsd < MIN_SUGGESTION_AMOUNT_USD && verifiedSourceCapacityUsd + unresolvedSourceCapacityUsd >= MIN_SUGGESTION_AMOUNT_USD) amountClassification = "unresolved";
  else if (maximumCurrentlySupportableUsd < MIN_SUGGESTION_AMOUNT_USD) amountClassification = "below_minimum";
  else if (verifiedSourceCapacityUsd >= requiredCorrectionUsd) amountClassification = "full_correction_available";
  else amountClassification = "partial_correction_available";

  if (direction === "crypto_to_stables" && verifiedSourceCapacityUsd < requiredCorrectionUsd) warnings.push("crypto→stables source capacity requires verified market routing (18C)");

  const rwa: RebalanceRwaMeasurement | null = rwaTarget
    ? {
        base: threeWay ? "whole_portfolio" : "part_not_held_as_rwa",
        reached: rwaReached,
        recommendedStableUsd: cardRecommended ? cardRecommended.stableUsd : null,
        basePortfolioValueUsd: measureBaseUsd,
        goldValueUsd: round2(gold),
        targetRwaPct: rwaTarget.targetRwaPct,
        currentRwaPct: rawCurrentRwaPct !== null ? round2(rawCurrentRwaPct) : null,
        rawRwaDeltaPct,
        rwaDeltaPct: rawRwaDeltaPct !== null ? round2(rawRwaDeltaPct) : null,
        goldPriced,
        // Decision 1 ("C"): 10% of the portfolio or more, AND above target. Raw percentages — rounding never decides.
        goldSaleIndicated: goldPriced && overSaleLine && !nothingToSell,
        overLineNothingToSell: overSaleLine && nothingToSell,
        recommendedRwaUsd,
        recommendedRwaPct,
        rwaShareOfUsd,
        // "stop at the target" — the card's buffer-first figure (his "Yes", 2026-12-23) — + "no gold is bought while
        // the buffer is incomplete". The monthly plan reads it (goldPlanPolicy.ts, through the rail).
        // Compared in whole cents, so a wallet exactly AT its figure never reads as a hair under it (4% of $90,000 worked
        // out through the three shares is 3600.0000000000005).
        monthlyPlanMayBuyGold: rawCurrentRwaPct !== null && recommendedRwaUsd !== null && Math.round(gold * 100) < Math.round(recommendedRwaUsd * 100) && buffer.coverageState === "complete",
        stableExcessOverTargetUsd,
      }
    : null;

  return {
    grossAssetValueUsd, recognizedLiabilitiesUsd, netWorthUsd, cryptoAssetValueUsd: round2(crypto), stableAssetValueUsd: round2(stable),
    otherClassifiedAssetValueUsd, allocatableAssetValueUsd, currentCryptoPct, currentStablePct, targetCryptoPct, targetStablePct,
    targetConfidence, targetMethodologyVersion, marketIncluded, marketExclusionReason, marketAdjustmentVsProfileOnlyPct, profileOnlyTargetStablePct,
    rawCryptoDeltaPct, cryptoDeltaPct, direction, requiredCorrectionUsd, sourceCandidates, eligibleSourceCapacityUsd, unresolvedSourceCapacityUsd,
    excludedSourceValueUsd, verifiedSourceCapacityUsd, maximumCurrentlySupportableUsd, amountClassification,
    proposedDestination: dest, calculationGate, sourceActionabilityGate, destinationEligibilityGate, overallReadiness,
    blockingReasons, warnings, observedAt: new Date(input.generatedAt ?? Date.now()).toISOString(),
    methodologyVersion: `rebalance_assessment_${REBALANCE_ASSESSMENT_VERSION}`,
    // With the RWA share reached the targets above are the three-way shares, so the source names the RWA policy record too.
    targetSource: `canonical five-factor TargetAllocationAssessment (targetAllocationAssessment.ts) — confidence ${targetConfidence ?? "none"}` + (rwaTarget && threeWay ? `; RWA share off the top of the whole portfolio (${rwaTarget.policyId} ${rwaTarget.policyVersion})` : ""),
    thresholdSource: `REBALANCE_DELTA_THRESHOLD_PCT=${REBALANCE_DELTA_THRESHOLD_PCT}, MIN_SUGGESTION_AMOUNT_USD=${MIN_SUGGESTION_AMOUNT_USD} (engineThresholds.ts) — unchanged`,
    ...(rwa ? { rwa } : {}),
  };
}

/**
 * RWA target only (PROPOSED, NEEDS OWNER APPROVAL — RebalanceRwaMeasurement.stableExcessOverTargetUsd): the USDC a
 * stables→crypto rebalance may draw is limited to the stables above their own target share of the whole portfolio.
 * With no RWA target or any other direction the SAME object is handed back — nothing is copied or changed. (AMENDED
 * 2026-12-28, GOLD_THREE_PART_RECORD: under the RWA target too; a USDC to SOL card's own amount is never cut by it.)
 */
export function limitUsdcSourceToStablesAboveTarget(source: RebalanceUsdcSource, assessment: RebalanceAssessment): RebalanceUsdcSource {
  if (!assessment.rwa || assessment.rwa.base !== "whole_portfolio" || assessment.direction !== "stables_to_crypto" || source.selectionState !== "selected") return source;
  const limit = assessment.rwa.stableExcessOverTargetUsd;
  if (source.verifiedExcessValueUsd <= limit) return source;
  const verifiedExcessValueUsd = round2(Math.max(0, limit));
  const selectionState: UsdcSourceSelectionState = verifiedExcessValueUsd <= 0 ? "no_excess" : verifiedExcessValueUsd < MIN_SUGGESTION_AMOUNT_USD ? "below_minimum" : "selected";
  return { ...source, verifiedExcessValueUsd, selectionState, exclusionReasons: [...source.exclusionReasons, "limited to stables above their target share (RWA target)"] };
}

/* ------------------------------------------------------------------ *
 * Step 18C — phase-one EXACT source selector: verified excess DIRECT-WALLET canonical USDC only.
 * ------------------------------------------------------------------ */
export const CLASSIC_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as const;
export type UsdcSourceSelectionState = "selected" | "no_excess" | "below_minimum" | "stale" | "unresolved" | "duplicate_invalid" | "unsupported";

export interface RebalanceUsdcSource {
  assetId: "USDC";
  mint: string;
  tokenProgram: string;
  displaySymbol: string;
  sourceType: "direct_wallet_usdc" | "kamino_direct_usdc";
  /**
   * True when the funds must be withdrawn from a protocol before they can be
   * swapped (kamino_direct_usdc). The card states both steps and the swap quote
   * is gated not-ready — a quote must never pretend the funds are in the wallet.
   */
  requiresPriorWithdrawal: boolean;
  selectedSourcePositionIds: string[];
  verifiedTransferableValueUsd: number;
  reservedForSafetyBufferUsd: number;
  /**
   * Wallet USDC above the Safety Buffer that this period's CONTRIBUTION (DCA) has spoken for, and that is therefore
   * not offered to Rebalance as well (Ashot, 2026-12-08: "DCA first"). Already taken out of `verifiedExcessValueUsd`.
   * Absent or 0: nothing is set aside. Never applies to USDC in Kamino — a contribution only ever uses wallet USDC.
   */
  reservedForContributionUsd?: number;
  verifiedExcessValueUsd: number;
  selectionState: UsdcSourceSelectionState;
  exclusionReasons: string[];
  observedAt: string;
}

/**
 * Aggregate every DIRECT-WALLET canonical-USDC token account (exact mint + classic SPL Token Program,
 * no protocol receipt / candidate / borrow / lock / stale / unresolved-transferability) into ONE logical
 * source, then reserve the Safety Buffer — counted from the vetted Kamino Direct position FIRST, and only
 * the rest out of the wallet: `verifiedExcess = max(0, Σ transferable − (requiredBufferUsd − covered by Kamino))`.
 * Never counts protocol-held / Kamino / Steakhouse / jlUSDC / Token-2022-other-mint / recognized-only value
 * as a SOURCE here; the Kamino position only covers the buffer (and is the fallback source below).
 */
export function selectRebalanceUsdcSource(
  positions: WalletPosition[],
  requiredBufferUsd: number,
  generatedAt?: number,
  /**
   * THE CONTRIBUTION COMES FIRST (Ashot, 2026-12-08): the wallet USDC this period's DCA will use or is holding
   * (dcaUsdcFunding's `reservedForDcaUsd`). It is taken out of the wallet's excess before Rebalance may use it, so the
   * two cards never offer the same dollars. What is left may be nothing — then, as always, the Kamino position is the
   * source, or there is none.
   */
  reservedForContributionUsd: number = 0,
): RebalanceUsdcSource {
  const ids: string[] = [];
  const exclusionReasons = new Set<string>();
  let transferable = 0;
  const seen = new Set<string>();
  for (const p of positions) {
    if (p.mint !== CANONICAL_USDC_MINT) continue; // exact mint only (never symbol)
    if (p.side === "borrowed") { exclusionReasons.add("borrowed USDC excluded"); continue; }
    if (typeof p.candidateId === "string" || p.existingPositionOnly === true) { exclusionReasons.add("protocol-receipt / existing-position USDC excluded"); continue; }
    if (p.type !== "token") { exclusionReasons.add("non-wallet-token USDC row excluded"); continue; }
    if ((p.tokenProgram ?? CLASSIC_TOKEN_PROGRAM) !== CLASSIC_TOKEN_PROGRAM) { exclusionReasons.add("non-classic-SPL USDC excluded"); continue; }
    if (typeof p.withdrawalState === "string" && p.withdrawalState !== "fully_withdrawable") { exclusionReasons.add("USDC transferability not fully resolved"); continue; }
    if (typeof p.transferabilityState === "string" && p.transferabilityState !== "fully_transferable") { exclusionReasons.add("USDC transferability not fully resolved"); continue; }
    const v = num(p.valueUsd);
    if (v === null) { exclusionReasons.add("stale/unpriced USDC excluded"); continue; }
    if (seen.has(p.id)) { exclusionReasons.add("duplicate USDC row"); continue; }
    seen.add(p.id); ids.push(p.id); transferable += v;
  }
  /**
   * THE SAFETY BUFFER IS COUNTED FROM KAMINO FIRST (Ashot, 2026-11-30). The vetted Kamino Direct
   * position counts toward the buffer; whatever of the buffer it covers is NOT held back from the
   * wallet. Only the part Kamino cannot cover is reserved out of wallet USDC.
   *
   * Why: a Rebalance funded from Kamino tells the user to withdraw an amount and swap it. Reserving
   * the buffer out of the wallet first meant the USDC they had just withdrawn was partly "the buffer"
   * the moment it arrived — withdraw $7,650, then be offered a swap of $4,650 — while the buffer's
   * worth of USDC still in Kamino was ignored. Counted from Kamino first, the buffer stays where it
   * earns yield and the whole withdrawal is free to swap. The same dollars are still never both
   * reserve and source: the two reservations always add up to the required buffer, never more.
   */
  const kamino = positions.find((p) => p.candidateId === "kamino_usdc_lending" && p.existingPositionOnly === true && p.withdrawalState === "fully_withdrawable" && num(p.liquidValueUsd) !== null && (num(p.liquidValueUsd) as number) > 0);
  const requiredBuffer = Math.max(0, requiredBufferUsd);
  const bufferCoveredByKaminoUsd = kamino ? Math.min(num(kamino.liquidValueUsd) as number, requiredBuffer) : 0;
  const bufferLeftForWalletUsd = requiredBuffer - bufferCoveredByKaminoUsd;
  const reservedForSafetyBufferUsd = round2(Math.min(transferable, bufferLeftForWalletUsd));
  const excessBeforeContributionUsd = Math.max(0, transferable - bufferLeftForWalletUsd);
  // Never more than the excess that is there, never negative, and nothing for a figure that is not a number.
  const contributionReservedUsd = round2(Math.min(excessBeforeContributionUsd, Number.isFinite(reservedForContributionUsd) ? Math.max(0, reservedForContributionUsd) : 0));
  const verifiedExcessValueUsd = round2(Math.max(0, excessBeforeContributionUsd - contributionReservedUsd));
  let selectionState: UsdcSourceSelectionState;
  if (ids.length === 0) selectionState = "unsupported";
  else if (verifiedExcessValueUsd <= 0) selectionState = "no_excess";
  else if (verifiedExcessValueUsd < MIN_SUGGESTION_AMOUNT_USD) selectionState = "below_minimum";
  else selectionState = "selected";

  /**
   * Kamino Direct fallback — SINGLE-SOURCE, WALLET-FIRST. Direct-wallet USDC is
   * always preferred (one step beats two); the vetted Kamino Direct position's
   * VERIFIED withdrawable value funds the Rebalance only when the wallet source
   * cannot be selected. The Safety Buffer is reserved out of the Kamino value
   * first (see above — the buffer COUNTS that position, so the same dollars are
   * never both reserve and source). Mixed wallet+Kamino funding is deliberately
   * not offered — one source, one honest instruction.
   */
  if (selectionState !== "selected") {
    if (kamino) {
      const kLiquid = num(kamino.liquidValueUsd) as number;
      const kReserved = round2(Math.min(kLiquid, Math.max(0, requiredBufferUsd)));
      const kExcess = round2(Math.max(0, kLiquid - Math.max(0, requiredBufferUsd)));
      const kState: UsdcSourceSelectionState = kExcess <= 0 ? "no_excess" : kExcess < MIN_SUGGESTION_AMOUNT_USD ? "below_minimum" : "selected";
      if (kState === "selected") {
        return {
          assetId: "USDC", mint: CANONICAL_USDC_MINT, tokenProgram: CLASSIC_TOKEN_PROGRAM, displaySymbol: "USDC",
          sourceType: "kamino_direct_usdc", requiresPriorWithdrawal: true, selectedSourcePositionIds: [kamino.id],
          verifiedTransferableValueUsd: round2(kLiquid), reservedForSafetyBufferUsd: kReserved,
          verifiedExcessValueUsd: kExcess, selectionState: kState,
          exclusionReasons: [...exclusionReasons],
          observedAt: new Date(generatedAt ?? Date.now()).toISOString(),
        };
      }
    }
  }

  return {
    assetId: "USDC", mint: CANONICAL_USDC_MINT, tokenProgram: CLASSIC_TOKEN_PROGRAM, displaySymbol: "USDC",
    sourceType: "direct_wallet_usdc", requiresPriorWithdrawal: false, selectedSourcePositionIds: ids, verifiedTransferableValueUsd: round2(transferable),
    reservedForSafetyBufferUsd, ...(contributionReservedUsd > 0 ? { reservedForContributionUsd: contributionReservedUsd } : {}),
    verifiedExcessValueUsd, selectionState, exclusionReasons: [...exclusionReasons],
    observedAt: new Date(generatedAt ?? Date.now()).toISOString(),
  };
}

/**
 * §15 — "material Rebalance need" is SEPARATE from card availability: a real drift breach with a valid
 * calculation. Used to preserve conflict suppression even when no card can safely be emitted (e.g.
 * crypto_to_stables, or stables_to_crypto with insufficient verified USDC).
 */
export function isRebalanceMaterial(a: RebalanceAssessment): boolean {
  return a.calculationGate.status === "allowed" && (a.direction === "crypto_to_stables" || a.direction === "stables_to_crypto");
}

/** True only for a PROVEN material crypto_to_stables need (used to suppress a contradictory new staking suggestion). */
export function isMaterialCryptoToStables(a: RebalanceAssessment): boolean {
  return a.calculationGate.status === "allowed" && a.direction === "crypto_to_stables";
}

/* ------------------------------------------------------------------ *
 * Step 18E — canonical DIRECT-WALLET native-SOL source assessment (NON-MOUNTED foundation for a future
 * crypto_to_stables source). Fail-closed: NO approved native-SOL fee-reserve policy exists in the
 * repository, so `technicallyAvailable` stays null and eligibility is `reserve_policy_missing` — missing
 * policy is NEVER treated as "all SOL available", and the reserve is NEVER defaulted to zero.
 * ------------------------------------------------------------------ */
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112" as const;

export type NativeSolReservePolicyState = "approved" | "missing" | "stale" | "unsupported" | "unresolved";
export type NativeSolSourceEligibilityState =
  | "eligible" | "reserve_policy_missing" | "stale" | "price_unresolved" | "duplicate_invalid" | "unsupported" | "unavailable" | "unresolved";

export type NativeSolReserveKind = "fixed_sol" | "fixed_usd_to_sol" | "transaction_budget" | "hybrid";

/** A native-SOL fee-reserve policy (supplied ONLY when product-approved; never invented here). */
export interface NativeSolReservePolicy {
  state: NativeSolReservePolicyState;
  requiredReserveLamports: number | null; // exact integer lamports, only when state === "approved"
  policyId: string | null;
  kind?: NativeSolReserveKind;
  methodologyVersion?: string;
}
/** The current repository state: NO approved Rebalance native-SOL reserve policy (fail-closed default). */
export const NATIVE_SOL_RESERVE_POLICY_MISSING: NativeSolReservePolicy = { state: "missing", requiredReserveLamports: null, policyId: null };

/* ------------------------------------------------------------------ *
 * Step 18F — the APPROVED Rebalance-owned native-SOL operating reserve.
 *
 * PRODUCT DECISION: a FIXED 0.1 SOL (100,000,000 lamports) operating reserve is withheld from Rebalance
 * source capacity for the crypto_to_stables (direct-wallet native SOL → canonical USDC) direction.
 *
 *   • It is a PRODUCT OPERATING RESERVE that protects normal wallet operability — NOT a transaction-fee
 *     estimate, gas prediction, or rent calculation. No transaction is ever constructed here.
 *   • It is INTENTIONALLY EXCLUDED from Rebalance source capacity (available = recognized − this reserve).
 *   • It is REBALANCE-OWNED and MAY CHANGE INDEPENDENTLY of staking policy. It deliberately does NOT
 *     import, alias, or reuse the staking `SOL_FEE_RESERVE` (engineThresholds.ts), even though that value
 *     currently also happens to be 0.1 SOL — the two policies are unrelated and may diverge.
 *   • It is a FIXED lamport amount: not price-dependent (a stale/missing SOL price never changes it), never
 *     negative, no env-var fallback, no hidden default, and not UI-configurable.
 * ------------------------------------------------------------------ */
export const REBALANCE_NATIVE_SOL_RESERVE_LAMPORTS = 100_000_000n; // 0.1 SOL, exact BigInt (source of truth)
export const REBALANCE_NATIVE_SOL_RESERVE_POLICY: NativeSolReservePolicy = {
  state: "approved",
  kind: "fixed_sol",
  // 100_000_000 is well within Number.MAX_SAFE_INTEGER; the BigInt const above is the exact source of truth
  // and the derivation converts back to BigInt for the raw lamport subtraction (no float raw-unit authority).
  requiredReserveLamports: Number(REBALANCE_NATIVE_SOL_RESERVE_LAMPORTS),
  policyId: "rebalance_native_sol_reserve",
  methodologyVersion: "rebalance_native_sol_reserve_1.0.0",
};

export interface NativeSolRebalanceSourceAssessment {
  assetId: "SOL";
  identity: "native_sol";
  sourceType: "direct_wallet_native_sol";
  positionIds: string[];
  recognizedLamports: number | null;
  recognizedSol: number | null;
  recognizedValueUsd: number | null;
  transferableLamports: number | null;
  transferableSol: number | null;
  transferableValueUsd: number | null;
  requiredNativeReserveLamports: number | null;
  requiredNativeReserveSol: number | null;
  requiredNativeReserveUsd: number | null;
  technicallyAvailableLamports: number | null;
  technicallyAvailableSol: number | null;
  technicallyAvailableValueUsd: number | null;
  priceUsd: number | null;
  priceState: "fresh" | "stale" | "unresolved";
  freshnessState: "fresh" | "stale" | "unresolved";
  reservePolicyState: NativeSolReservePolicyState;
  sourceEligibilityState: NativeSolSourceEligibilityState;
  unresolvedPotentialValueUsd: number;
  exclusionReasons: string[];
  observedAt: string;
  methodologyVersion: string;
}

const LAMPORTS_PER_SOL = 1_000_000_000;

/**
 * Direct-wallet native SOL ONLY (WalletPosition `type: "native"`). Excludes wrapped SOL, native stake,
 * immediately-withdrawable stake, LSTs/backing, LP legs, protocol collateral, borrowed SOL. `walletFresh`
 * gates transferability. Missing/absent reserve policy → technicallyAvailable null, eligibility fail-closed.
 */
export function deriveNativeSolRebalanceSource(
  positions: WalletPosition[],
  solPriceUsd: number | null,
  solPriceFresh: boolean,
  reservePolicy: NativeSolReservePolicy = NATIVE_SOL_RESERVE_POLICY_MISSING,
  walletFresh = true,
  generatedAt?: number,
): NativeSolRebalanceSourceAssessment {
  const exclusionReasons = new Set<string>();
  const ids: string[] = [];
  const dedupeKeys = new Set<string>();
  let duplicateNative = false;
  let lamports = 0n;
  for (const p of positions) {
    if (p.type !== "native") {
      if (p.type === "stake") exclusionReasons.add("native stake excluded (requires withdrawal)");
      else if (p.type === "lst") exclusionReasons.add("LST / LST backing excluded");
      else if (p.mint === WRAPPED_SOL_MINT) exclusionReasons.add("wrapped SOL excluded (separate policy)");
      continue;
    }
    // native SOL row: amount is lamports. A wallet has exactly ONE native (system-account) balance, so a
    // second native row is a duplicate economic identity → fail closed (never double-count SOL).
    if (typeof p.amount === "string" && /^[0-9]+$/.test(p.amount)) {
      if (ids.length > 0) duplicateNative = true;
      if (p.dedupeKey) { if (dedupeKeys.has(p.dedupeKey)) duplicateNative = true; dedupeKeys.add(p.dedupeKey); }
      ids.push(p.id); lamports += BigInt(p.amount);
    }
  }
  const recognizedLamports = ids.length > 0 ? Number(lamports) : null;
  const recognizedSol = recognizedLamports !== null ? recognizedLamports / LAMPORTS_PER_SOL : null;
  const priceOk = solPriceFresh && typeof solPriceUsd === "number" && solPriceUsd > 0;
  const priceState: NativeSolRebalanceSourceAssessment["priceState"] = priceOk ? "fresh" : typeof solPriceUsd === "number" ? "stale" : "unresolved";
  const freshnessState: NativeSolRebalanceSourceAssessment["freshnessState"] = ids.length === 0 ? "unresolved" : walletFresh ? "fresh" : "stale";
  const recognizedValueUsd = priceOk && recognizedSol !== null ? recognizedSol * (solPriceUsd as number) : null;
  // Transferable only when wallet ownership + freshness are complete.
  const transferableLamports = ids.length > 0 && walletFresh ? recognizedLamports : null;
  const transferableSol = transferableLamports !== null ? transferableLamports / LAMPORTS_PER_SOL : null;
  const transferableValueUsd = priceOk && transferableSol !== null ? transferableSol * (solPriceUsd as number) : null;
  const reserveLamports = reservePolicy.state === "approved" ? reservePolicy.requiredReserveLamports : null;
  const requiredNativeReserveSol = reserveLamports !== null ? reserveLamports / LAMPORTS_PER_SOL : null;
  const requiredNativeReserveUsd = priceOk && requiredNativeReserveSol !== null ? requiredNativeReserveSol * (solPriceUsd as number) : null;

  // Technically available: ONLY when the reserve policy is approved AND inputs are fresh. Never default reserve to 0.
  // The raw lamport subtraction is EXACT BigInt (no float raw-unit authority); it is clamped at 0 (never negative)
  // and can never exceed the recognized balance. USD conversion happens only at the presentation boundary below.
  let technicallyAvailableLamports: number | null = null;
  let sourceEligibilityState: NativeSolSourceEligibilityState;
  if (ids.length === 0) { sourceEligibilityState = "unavailable"; exclusionReasons.add("no direct-wallet native SOL"); }
  else if (duplicateNative) { sourceEligibilityState = "duplicate_invalid"; exclusionReasons.add("duplicate native SOL economic identity — fail closed"); }
  else if (reservePolicy.state !== "approved" || reserveLamports === null) { sourceEligibilityState = "reserve_policy_missing"; exclusionReasons.add("no approved native-SOL fee-reserve policy — source sizing blocked"); }
  else if (!walletFresh) { sourceEligibilityState = "stale"; exclusionReasons.add("wallet balance stale"); }
  else if (!priceOk) { sourceEligibilityState = "price_unresolved"; exclusionReasons.add("SOL price stale/unresolved"); }
  else {
    const reserveBig = BigInt(reserveLamports);
    const availableBig = lamports > reserveBig ? lamports - reserveBig : 0n; // exact; clamped ≥ 0; ≤ recognized
    technicallyAvailableLamports = Number(availableBig);
    sourceEligibilityState = "eligible";
  }

  const technicallyAvailableSol = technicallyAvailableLamports !== null ? technicallyAvailableLamports / LAMPORTS_PER_SOL : null;
  const technicallyAvailableValueUsd = priceOk && technicallyAvailableSol !== null ? technicallyAvailableSol * (solPriceUsd as number) : null;
  const unresolvedPotentialValueUsd = sourceEligibilityState !== "eligible" && sourceEligibilityState !== "unavailable" ? round2(recognizedValueUsd ?? 0) : 0;

  return {
    assetId: "SOL", identity: "native_sol", sourceType: "direct_wallet_native_sol", positionIds: ids,
    recognizedLamports, recognizedSol, recognizedValueUsd,
    transferableLamports, transferableSol, transferableValueUsd,
    requiredNativeReserveLamports: reserveLamports, requiredNativeReserveSol, requiredNativeReserveUsd,
    technicallyAvailableLamports, technicallyAvailableSol, technicallyAvailableValueUsd,
    priceUsd: priceOk ? solPriceUsd : null, priceState, freshnessState, reservePolicyState: reservePolicy.state,
    sourceEligibilityState, unresolvedPotentialValueUsd, exclusionReasons: [...exclusionReasons],
    observedAt: new Date(generatedAt ?? Date.now()).toISOString(),
    methodologyVersion: `native_sol_rebalance_source_${REBALANCE_ASSESSMENT_VERSION}`,
  };
}

/**
 * §11 — the FUTURE crypto_to_stables direct-SOL source gate (NON-MOUNTED; never emits a card in this task).
 * allowed only when reserve policy approved AND ≥ $50 technically available; blocked when conclusively < $50;
 * unresolved when reserve missing / price stale / balance stale / duplicate.
 */
export function cryptoToStablesSourceGate(src: NativeSolRebalanceSourceAssessment): Gate {
  const reasons: string[] = [];
  if (src.sourceEligibilityState === "reserve_policy_missing") return { status: "unresolved", reasons: ["native_sol_reserve_policy_missing"] };
  if (src.sourceEligibilityState === "stale" || src.sourceEligibilityState === "price_unresolved" || src.sourceEligibilityState === "unresolved" || src.sourceEligibilityState === "duplicate_invalid") return { status: "unresolved", reasons: [src.sourceEligibilityState] };
  if (src.sourceEligibilityState === "unavailable" || src.sourceEligibilityState === "unsupported") return { status: "blocked", reasons: [src.sourceEligibilityState] };
  const usd = src.technicallyAvailableValueUsd ?? 0;
  if (usd >= MIN_SUGGESTION_AMOUNT_USD) return { status: "allowed", reasons: [] };
  reasons.push("below_minimum_native_sol_source");
  return { status: "blocked", reasons };
}

/**
 * §8 — product-policy OPTIONS for the missing native-SOL fee reserve (informational; no amount selected).
 * A `fixed_sol` floor of 0.1 SOL already exists for the STAKING product (`SOL_FEE_RESERVE`), but it is NOT
 * an approved REBALANCE native-SOL reserve and is not reused here.
 */
export const NATIVE_SOL_RESERVE_POLICY_OPTIONS = [
  { id: "fixed_sol", summary: "One configured SOL floor; deterministic, price-independent; must be product-approved.", failureBehavior: "n/a (always available once approved)" },
  { id: "fixed_usd_to_sol", summary: "Configured USD reserve ÷ fresh SOL price; stable user-value protection; unusable when price stale.", failureBehavior: "unresolved when SOL price stale" },
  { id: "transaction_budget", summary: "Expected ops × approved max fee/rent budget; precise but needs a source-backed fee methodology.", failureBehavior: "inappropriate before transaction construction exists" },
  { id: "hybrid", summary: "max(fixed SOL floor, USD reserve → SOL, tx budget); conservative; needs explicit policy ownership.", failureBehavior: "unresolved if any required input is stale" },
] as const;
