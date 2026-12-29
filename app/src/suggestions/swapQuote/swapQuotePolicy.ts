/**
 * swapQuotePolicy — Step 23A. The single VERSIONED source of truth for every operational + threshold constant
 * the Live Swap-Quote Comparison layer uses. Nothing is hard-coded at a call site; every limit lives here with
 * an explicit version so it is reviewable and can change under governance without touching engine logic.
 *
 * READ-ONLY: these values gate a quote comparison. They never authorize a transaction, simulation, or signature.
 */
import { APPROVED_SWAP_PROVIDER_IDS, type SwapProviderId, type SuggestionSwapCategory, type SwapPairClass } from "./swapQuoteContracts";

/**
 * 1.2.0 (2026-12-15): Orca left the approved comparison set — part of the cache key, so no older assessment is served.
 * 1.3.0 (2026-12-16): the route-pool liquidity minimum no longer applies to an LST exit (SWAP_EXIT_LIQUIDITY_POLICY).
 * 1.4.0 (2026-12-16): an LST exit may cost up to 1.0% (total cost ≤ 1.0%, price impact < 1.0%) — SWAP_EXIT_COST_POLICY.
 */
export const SWAP_QUOTE_POLICY_VERSION = "swap_quote_policy_1.4.0" as const;

/**
 * The APPROVED deterministic provider tie-break order: Jupiter → Raydium (lower number ranks first).
 * AMENDED 2026-12-15 (orcaExecutionDecision): was Jupiter → Raydium → Orca; Orca is no longer compared. Its number
 * stays in the map only because "orca" is still a member of the id union (a known, non-approved provider).
 * This is a DETERMINISTIC ordering, not a preference. It is consulted ONLY after every economic tie-break
 * (net output → cost % → price impact → minimum output → freshness → latency) is equivalent under the epsilon —
 * a meaningfully better economic route from ANY provider always wins first, and Jupiter is never chosen merely
 * for having the highest priority. Versioned so the order is reviewable.
 */
export const SWAP_PROVIDER_PRIORITY: Record<SwapProviderId, number> = { jupiter: 0, raydium: 1, orca: 2 };
export const SWAP_PROVIDER_PRIORITY_ORDER: readonly SwapProviderId[] = ["jupiter", "raydium"] as const;

/**
 * Providers whose route can be approved INSIDE WealthSmith (a confirm step, then the user's own
 * wallet). Every other provider's route can only be shown.
 *
 * Used for exactly one thing: between routes that are ECONOMICALLY EQUIVALENT — net outputs
 * within `economicallyEquivalentEpsilon`, 0.05% — the one that can be approved here is
 * selected. It never beats a route that is better by more than that band; a meaningfully better
 * route still wins on its economics, whoever provides it.
 *
 * Why it exists: two quotes a fraction of a cent apart trade places from one request to the
 * next. Selecting on that noise made the suggested route flip between a provider the user can
 * act on here and one they cannot, on a difference too small to matter to them — measured at
 * $0.0002–$0.0009 on a $4 swap, with the "winner" changing between consecutive comparisons.
 *
 * Must list the same providers as `EXECUTABLE_PROVIDER_IDS` (executionEligibility.ts). They are
 * separate lists because this one belongs to the quote layer, which the server runs without the
 * execution modules; fixture SWXE-20 fails if they ever differ.
 */
export const SWAP_IN_APP_PROVIDER_IDS: readonly SwapProviderId[] = ["jupiter", "raydium"] as const;

/* ------------------------------------------------------------------ *
 * Cost + risk thresholds (documented Protocol Decision Logic — authoritative, not inferred).
 * ------------------------------------------------------------------ */
export const SWAP_COST_THRESHOLDS = {
  /** Estimated total cost ≤ 0.30% for MAJOR pairs (inclusive boundary — exactly 0.30% is accepted). */
  majorMaxTotalCostPct: 0.3,
  /** Estimated total cost ≤ 0.50% for MINOR pairs (inclusive boundary — exactly 0.50% is accepted). */
  minorMaxTotalCostPct: 0.5,
  /** Price impact must be strictly BELOW 0.50% (exclusive — exactly 0.50% is rejected). */
  maxPriceImpactPctExclusive: 0.5,
  /**
   * AMENDED 2026-12-16 (SWAP_EXIT_COST_POLICY): an LST EXIT only (isExitLiquidityExempt) — estimated total cost
   * ≤ 1.00% (inclusive, like the pair caps above). Replaces the pair's cap for that swap; every other swap keeps it.
   */
  exitMaxTotalCostPct: 1.0,
  /**
   * AMENDED 2026-12-16 (SWAP_EXIT_COST_POLICY): an LST EXIT only — price impact strictly BELOW 1.00% (exclusive,
   * like the 0.50% ceiling above). Every other swap keeps 0.50%.
   */
  exitMaxPriceImpactPctExclusive: 1.0,
  /**
   * Every on-chain pool route leg must have ≥ $100,000 fresh liquidity (inclusive — exactly $100k accepted).
   * AMENDED 2026-12-16: except an LST exit (converting a held token TO SOL) — see SWAP_EXIT_LIQUIDITY_POLICY.
   */
  minRouteLegLiquidityUsd: 100_000,
} as const;

const SOL_MINT = "So11111111111111111111111111111111111111112";

/* ------------------------------------------------------------------ *
 * AMENDED 2026-12-16 — EXIT LIQUIDITY (owner decision, option "A": "A for convert").
 *
 * The $100k route-pool minimum above does NOT apply to an EXIT: converting a held liquid-staking token TO SOL —
 * the swap category `lst_convert`, used by the LST exit cards and by the Portfolio row's Convert (the app's own
 * LSTs, and the Sanctum-list tokens). Every other limit stays exactly as it is: the price-impact ceiling (strictly
 * below 0.50%), the pair's total-cost cap (minor: 0.50%), a positive output and the on-chain minimum output, quote
 * freshness, and FRESH, READABLE liquidity on every pool leg (an unreadable or stale leg is still
 * `liquidity_unresolved` — the minimum is waived, the reading is not).
 *
 * Why: the pool-depth minimum is a proxy for how much a trade will cost. When the user is LEAVING a token — often one
 * that failed our own review — a thin pool matters less than what the trade actually costs, and that cost is measured
 * directly by the limits kept above. Evidence: hSOL → SOL, 0.833 hSOL, whose only route was one Raydium CLMM pool with
 * $32,814 of liquidity at 0.25% price impact for 0.9998 SOL, was refused as `liquidity_low` in production.
 *
 * Buying in (`lst_add`) and every other category keep the $100k rule unchanged.
 *
 * Decided on the SERVER, from facts it checks itself: the category must be `lst_convert` (one of the categories the
 * quote route already validates) AND the request itself must be an exit — output SOL, and a pair the server classifies
 * as MINOR (the registry's SOL ↔ LST pairs, or a Sanctum-list token the server just read as convertible). A browser
 * that labels any other swap `lst_convert` gets no exemption: USDC → SOL is MAJOR, anything → USDC has output USDC,
 * and SOL → token has input SOL.
 * ------------------------------------------------------------------ */
export const SWAP_EXIT_LIQUIDITY_POLICY = {
  exemptCategory: "lst_convert" as SuggestionSwapCategory,
  exitOutputMint: SOL_MINT,
  decidedOn: "2026-12-16",
  methodologyVersion: "swap_exit_liquidity_1.0.0",
} as const;

/** PURE. Whether this swap is an LST exit to which the route-pool liquidity minimum does not apply. */
export function isExitLiquidityExempt(input: {
  suggestionCategory: SuggestionSwapCategory | string | null | undefined;
  inputMint: string;
  outputMint: string;
  pairClass: SwapPairClass;
}): boolean {
  return (
    input.suggestionCategory === SWAP_EXIT_LIQUIDITY_POLICY.exemptCategory &&
    input.outputMint === SWAP_EXIT_LIQUIDITY_POLICY.exitOutputMint &&
    input.inputMint !== SWAP_EXIT_LIQUIDITY_POLICY.exitOutputMint &&
    input.pairClass === "minor"
  );
}

/* ------------------------------------------------------------------ *
 * AMENDED 2026-12-16 — EXIT COST (owner decision, option "A": "A").
 *
 * For an EXIT only — the same swaps as SWAP_EXIT_LIQUIDITY_POLICY, decided by isExitLiquidityExempt on facts the
 * server checks itself (category `lst_convert`, a non-SOL input, output SOL, a pair the server classifies MINOR) — the
 * two cost limits are 1.0% instead of 0.5%:
 *   • estimated total cost ≤ 1.00% (inclusive, as the pair caps are), and
 *   • price impact strictly below 1.00% (exclusive, as the 0.50% ceiling is).
 * Buying in (`lst_add`) and every other category keep 0.50% for both, unchanged.
 *
 * Evidence (2026-12-16, real test): converting 0.878 hSOL → SOL was refused with `price_impact_high` and
 * `estimated_cost_high`. Jupiter reported ~0.83–0.89% price impact at ANY size tried (0.3, 0.44 and 0.88 hSOL):
 * hSOL's only pool trades ~0.8% below fair value, so the cost does not shrink with a smaller amount — under 0.5% the
 * user could never leave the token at all.
 *
 * The same ceiling holds where the transaction is built: the execution server re-checks price impact on its own
 * fresh quote with `priceImpactCeilingPct(exit)`, deciding `exit` from the same server-verified conditions.
 * ------------------------------------------------------------------ */
export const SWAP_EXIT_COST_POLICY = {
  appliesTo: "isExitLiquidityExempt",
  maxTotalCostPctInclusive: SWAP_COST_THRESHOLDS.exitMaxTotalCostPct,
  maxPriceImpactPctExclusive: SWAP_COST_THRESHOLDS.exitMaxPriceImpactPctExclusive,
  decidedOn: "2026-12-16",
  methodologyVersion: "swap_exit_cost_1.0.0",
} as const;

/** PURE. The price-impact ceiling (exclusive) for a swap: 1.0% for an LST exit, 0.5% for everything else. */
export function priceImpactCeilingPct(isExit: boolean, thresholds: typeof SWAP_COST_THRESHOLDS = SWAP_COST_THRESHOLDS): number {
  return isExit ? thresholds.exitMaxPriceImpactPctExclusive : thresholds.maxPriceImpactPctExclusive;
}

/** PURE. The total-cost cap (inclusive) for a swap: 1.0% for an LST exit, the pair's cap otherwise. */
export function totalCostCapPct(isExit: boolean, pairClass: SwapPairClass, thresholds: typeof SWAP_COST_THRESHOLDS = SWAP_COST_THRESHOLDS): number {
  if (isExit) return thresholds.exitMaxTotalCostPct;
  return pairClass === "major" ? thresholds.majorMaxTotalCostPct : thresholds.minorMaxTotalCostPct;
}

/* ------------------------------------------------------------------ *
 * ADDED 2026-12-24 — THE SUGGESTED GOLD SALE (RWA target, stage 6): PAXG -> USDC, category `gold_sale`, only with the
 * allowance goldSaleSwapRule.ts makes (its own switch, off). Nothing above changes, and no other swap reaches these limits.
 *
 * Owner decision, 2026-12-23 (Ashot): "no fixed size, cost limit decides, 1% is ok". So: estimated total cost <= 1.00%
 * (inclusive, like every total-cost cap here), and no size limit.
 *
 * PROPOSED, NEEDS OWNER APPROVAL:
 *   - price impact strictly below 1.00%, as for the staking-token exit above. He named a cost, not the price impact; under
 *     the ordinary 0.50% every recorded sale would be refused (0.53% to 0.65% at $100 to $5,000, 2026-12-22).
 *   - the $100,000 pool minimum is NOT waived for a pool that can be read (the staking-token exit waives it). The pools it
 *     cannot read are the recorded blind spot (GOLD_SALE_LANE_POLICY.poolRuleBlindSpot).
 * ------------------------------------------------------------------ */
export const SWAP_GOLD_SALE_COST_POLICY = {
  category: "gold_sale",
  maxTotalCostPctInclusive: 1.0,
  maxPriceImpactPctExclusive: 1.0,
  decidedOn: "2026-12-23",
  methodologyVersion: "swap_gold_sale_cost_1.0.0",
} as const;

/* ------------------------------------------------------------------ *
 * Freshness + concurrency operational policy. Values are proposed defaults; they are versioned so they can be
 * tuned under governance. All provider requests (when a later slice mounts them) run concurrently over ONE
 * action snapshot; nothing here permits a client-side provider call.
 * ------------------------------------------------------------------ */
export const SWAP_QUOTE_OPERATIONAL_POLICY = {
  /** Per-provider request budget. A provider slower than this is excluded as `quote_timeout` (not a system error). */
  providerTimeoutMs: 2_500,
  /** Overall comparison budget across all three providers (concurrent, so ≈ the slowest permitted provider). */
  comparisonTimeoutMs: 3_000,
  /**
   * A quote with no provider `expiresAt` is usable only while younger than this window; older → `stale`.
   * When the provider DOES supply `expiresAt`, that value wins over this window.
   */
  freshnessWindowMs: 20_000,
  /** How long a completed comparison result may be reused before a refresh is required. */
  cacheDurationMs: 15_000,
  /** No infinite retries. At most this many transport retries per provider within the timeout budget. */
  maxRetriesPerProvider: 1,
  /**
   * Two eligible candidates whose net output is within this fraction of the larger are "economically equivalent";
   * the deterministic provider tie-break decides and `economicallyEquivalent` is recorded. 0.0005 == 0.05%.
   */
  economicallyEquivalentEpsilon: 0.0005,
} as const;

/* ------------------------------------------------------------------ *
 * Network-fee methodology. WealthSmith constructs/simulates NO transaction, so it never derives a per-route fee
 * from unsigned instructions or compute units. A single conservative, disclosed estimate is applied CONSISTENTLY
 * to every candidate unless every provider exposes a directly-comparable quote-level network estimate. Tiny,
 * unverifiable fee differences must never decide the winner (net-output ranking dominates).
 * ------------------------------------------------------------------ */
export const SWAP_NETWORK_FEE_POLICY = {
  /** Conservative flat Solana network-fee estimate applied to all candidates when comparable data is absent. */
  conservativeNetworkFeeUsd: 0.01,
  /** Rent is not incurred by a read-only quote comparison; modeled as 0 unless a provider discloses otherwise. */
  conservativeRentFeeUsd: 0,
  /** Marks that the applied network fee is an ESTIMATE (never a simulated/measured value). */
  networkFeeIsEstimated: true,
  methodologyVersion: "swap_network_fee_1.0.0",
} as const;

/* ------------------------------------------------------------------ *
 * RFQ disposition. For the first implementation RFQ routers are EXCLUDED (they have no pool TVL, so the pool-depth
 * rule cannot be applied honestly). They become eligible only after an explicit approved RFQ-liquidity policy.
 * ------------------------------------------------------------------ */
export const SWAP_RFQ_POLICY = {
  rfqRoutesApproved: false,
  reason: "RFQ routes have no pool TVL; the $100k pool-depth rule cannot be applied. Excluded until a dedicated RFQ-liquidity policy is approved.",
  methodologyVersion: "swap_rfq_1.0.0",
} as const;

/* ------------------------------------------------------------------ *
 * Aggregator disposition. An aggregator (Jupiter) routes across dozens of venues; the approved pool-liquidity
 * sources read only a few of them, so most aggregator legs cannot be scored against the $100k pool-depth rule —
 * not because the depth is absent, but because we cannot see it. Failing those closed excluded Jupiter from
 * essentially every live comparison, which made the rule's effect "never compare the aggregator" rather than
 * "verify depth".
 *
 * These routes are therefore governed by the controls that do NOT require reading a pool:
 *   • the price-impact ceiling in swapQuoteEligibility (strictly below 0.50%), computed by the provider over
 *     the whole route — the direct observable the depth rule was a proxy for; and
 *   • the guaranteed minimum output, which for a swap is enforced ON-CHAIN: the transaction reverts rather
 *     than filling below it.
 *
 * The honest limit: a route can still revert if depth moves between quote and execution. That costs a network
 * fee, not value — the user cannot receive less than the minimum either way.
 *
 * This applies to legs we cannot read, never to legs we can: a leg an approved source DOES price is still held
 * to the $100k rule, and a route mixing both is only as strong as its weakest readable leg.
 * ------------------------------------------------------------------ */
export const SWAP_AGGREGATOR_POLICY = {
  aggregatorRoutesApproved: true,
  reason:
    "Aggregator legs route through venues the approved pool sources cannot read. Governed by the price-impact ceiling and the on-chain-enforced minimum output instead of pool depth.",
  methodologyVersion: "swap_aggregator_1.0.0",
} as const;

/**
 * Blocked intermediate assets / underlying venues (deny-list, versioned). An eligible route may not hop through
 * a blocked intermediate mint or draw liquidity from a blocked venue. Empty by default; entries require review.
 */
export const SWAP_BLOCKED_INTERMEDIATE_MINTS: readonly string[] = [] as const;
export const SWAP_BLOCKED_UNDERLYING_VENUES: readonly string[] = [] as const;

/** The immutable, versioned policy bundle passed into eligibility/ranking (never mutated at a call site). */
export interface SwapQuotePolicy {
  version: string;
  approvedProviderIds: readonly SwapProviderId[];
  thresholds: typeof SWAP_COST_THRESHOLDS;
  operational: typeof SWAP_QUOTE_OPERATIONAL_POLICY;
  networkFee: typeof SWAP_NETWORK_FEE_POLICY;
  rfq: typeof SWAP_RFQ_POLICY;
  blockedIntermediateMints: readonly string[];
  blockedUnderlyingVenues: readonly string[];
}

export const DEFAULT_SWAP_QUOTE_POLICY: SwapQuotePolicy = {
  version: SWAP_QUOTE_POLICY_VERSION,
  approvedProviderIds: APPROVED_SWAP_PROVIDER_IDS,
  thresholds: SWAP_COST_THRESHOLDS,
  operational: SWAP_QUOTE_OPERATIONAL_POLICY,
  networkFee: SWAP_NETWORK_FEE_POLICY,
  rfq: SWAP_RFQ_POLICY,
  blockedIntermediateMints: SWAP_BLOCKED_INTERMEDIATE_MINTS,
  blockedUnderlyingVenues: SWAP_BLOCKED_UNDERLYING_VENUES,
};
