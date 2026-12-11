/**
 * lstExecutionRouteDecision — a product decision, recorded: HOW the app gets a user into and out of a liquid-staking
 * token (JitoSOL, mSOL, bSOL, JupSOL) when they press Add or Convert to SOL on its Portfolio row.
 *
 * THE DECISION (Ashot Gyulzatyan, product owner, 2026-12-10). Both directions, all four tokens, go through a SWAP —
 * the swap flow and checks already live for Rebalance, DCA and Trim. No direct stake-pool deposit or withdrawal, no
 * Marinade-specific path. In his words: "agree, go with Jupiter for both" (a swap, against the pool route), then,
 * asked whether that swap compares providers like every other swap or uses Jupiter alone: "Compare, cheapest wins" —
 * Jupiter and Raydium are both quoted and the lower total cost wins, the app-wide rule of 2026-11-27. Raydium is
 * used only when it is the cheaper route; the measurements below are Jupiter's.
 *
 * WHY — measured, not assumed (tools/lst-compare, 2026-12-10 15:38 UTC, epoch 1110, SOL $59.20). Against each
 * token's OFFICIAL rate (SOL per token, from its own pool on chain; mSOL's from Marinade's state, matched byte for
 * byte against Marinade's published price):
 *   • Add via Jupiter returned MORE backing than a direct deposit for every token (the market sits 0.04–0.19% under
 *     the backing). A direct deposit gets the backing exactly — bSOL's even charges 0.08%.
 *   • Convert via Jupiter cost 0.06–0.19% of backing; the pools' instant SOL withdrawal charges 0.10% AND is capped
 *     by the pool's reserve (JupSOL held 10 SOL, about $600), and a stake-account withdrawal takes about a day.
 *   • Size barely matters up to $10,000: cost moved by at most 0.007% (mSOL Add) between $100 and $10,000.
 *   • The app values an LST at MARKET price, so what a user actually pays is the round trip: about 0.01–0.02%.
 *
 * WHAT THIS IS NOT. Not a vetting result and not a change to one: JitoSOL passed (7.16); mSOL (6.34), bSOL (6.95)
 * and JupSOL did not. Whether a not-passed token may be added at all is the roadmap rule of 2026-12-01 (only when
 * the user already holds it) — unchanged here. This record decides the ROUTE only.
 *
 * WHEN TO LOOK AGAIN. The figures are a snapshot. If, re-measured, Jupiter costs noticeably more than the pool route
 * (ROUTE_REVIEW_THRESHOLD_BPS) for a direction and size the app offers, the record is to be reviewed — never
 * switched silently.
 */
import { authorizeReviewerAction, getReviewer, PRODUCT_OWNER_REVIEWER_ID } from "./riskReviewerRegistry";
import { SUPPORTED_LSTS } from "../wallet/lstUnderlyingNormalization";

export const LST_EXECUTION_ROUTE_DECISION_ID = "lst_execution_route_decision_v1" as const;

/** The swap flow's own comparison (Jupiter vs Raydium, lowest total cost wins) — not one provider. */
export type LstExecutionRoute = "swap_lowest_cost";
export type LstExecutionDirection = "add" | "convert_to_sol";

/** A route review is due when Jupiter costs more than the pool route by this much (basis points, 0.10%). */
export const ROUTE_REVIEW_THRESHOLD_BPS = 10;

export const LST_ROUTE_APPROVER_AUTHORIZATION = authorizeReviewerAction({
  reviewerId: PRODUCT_OWNER_REVIEWER_ID,
  role: "product_approver",
  productType: "liquid_staking",
});

/** One measured row: cost against the official rate, in basis points. Negative = more backing than paid. */
interface MeasuredRow { usd: number; addBps: number; convertBps: number; addRoute: string; convertRoute: string }

/** The four tokens, bound by MINT to the app's own LST identities (lstUnderlyingNormalization). */
const PRODUCTS = ["jitosol", "msol", "bsol", "jupsol"] as const;

export const LST_EXECUTION_ROUTE_DECISION = {
  recordId: LST_EXECUTION_ROUTE_DECISION_ID,
  recordVersion: "1.0.0",
  recordType: "product_decision" as const,

  approverId: PRODUCT_OWNER_REVIEWER_ID,
  approverDisplayLabel: getReviewer(PRODUCT_OWNER_REVIEWER_ID)?.displayLabel ?? null,
  approverActorKind: "human" as const,
  approverRole: "product_approver" as const,
  approverAuthorized: LST_ROUTE_APPROVER_AUTHORIZATION.authorized,
  authoredByAutomatedAgent: false,
  isAutomatedConclusion: false,

  decidedAt: "2026-12-10T15:55:00.000Z",
  productOwnerWords: "agree, go with Jupiter for both",
  optionsOffered: ["Jupiter swap for both directions", "Direct pool deposit / withdrawal where cheaper"],
  optionChosen: "Jupiter swap for both directions",
  /** The follow-up the same day: which swap. */
  providerSelectionWords: "Compare, cheapest wins",
  providerSelectionOptionsOffered: ["Compare, cheapest wins", "Jupiter only"],
  providerSelection: "lowest_total_cost" as const,

  products: PRODUCTS.map((id) => ({ productId: id, symbol: SUPPORTED_LSTS[id].symbol, mint: SUPPORTED_LSTS[id].mint })),
  route: { add: "swap_lowest_cost", convert_to_sol: "swap_lowest_cost" } as Record<LstExecutionDirection, LstExecutionRoute>,
  directPoolRouteUsed: false,

  measurement: {
    tool: "wealthsmith-port/tools/lst-compare/compare.mts",
    resultFile: "wealthsmith-port/tools/lst-compare/result-2026-12-10.json",
    measuredAt: "2026-12-10T15:38:23.554Z",
    epoch: 1110,
    solUsd: 59.2,
    officialRateSource: {
      JitoSOL: "SPL stake pool Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb",
      mSOL: "Marinade state 8szGkuLTAux9XMgZ2vtY39jVSowEcpBfFfD8hXSEqdGC (msol_price, matched to Marinade's published price)",
      bSOL: "SPL stake pool stk9ApL5HeVAwPLr3TLhDXdZS8ptVu7zp6ov8HFDuMi",
      JupSOL: "SPL stake pool 8VpRhuxa7sUUepdY3kQiTmX9rS5vx4WgaXiAnXq4KCtr",
    },
    officialRate: { JitoSOL: 1.315969, mSOL: 1.423083, bSOL: 1.330352, JupSOL: 1.223889 },
    /** What the pool itself charges: deposit (SOL in) and instant SOL withdrawal; null = not measured. */
    poolFees: {
      JitoSOL: { depositPct: 0, instantWithdrawPct: 0.1, reserveSol: 741 },
      mSOL: { depositPct: 0, instantWithdrawPct: null, reserveSol: null },
      bSOL: { depositPct: 0.08, instantWithdrawPct: 0.1, reserveSol: 1504 },
      JupSOL: { depositPct: 0, instantWithdrawPct: 0.1, reserveSol: 10 },
    },
    jupiter: {
      JitoSOL: [
        { usd: 100, addBps: -8.3, convertBps: 9.3, addRoute: "JupLend AMM", convertRoute: "JupLend AMM" },
        { usd: 1_000, addBps: -8.3, convertBps: 9.3, addRoute: "Meteora + JupLend AMM", convertRoute: "JupLend AMM" },
        { usd: 10_000, addBps: -8.0, convertBps: 9.7, addRoute: "JupLend AMM + Whirlpool + Meteora", convertRoute: "JupLend AMM + Whirlpool + Raydium CLMM" },
      ],
      mSOL: [
        { usd: 100, addBps: -17.5, convertBps: 19.0, addRoute: "JupLend AMM + Whirlpool", convertRoute: "Meteora" },
        { usd: 1_000, addBps: -17.0, convertBps: 19.0, addRoute: "Raydium CLMM + Meteora + Whirlpool", convertRoute: "Raydium CLMM" },
        { usd: 10_000, addBps: -16.8, convertBps: 19.2, addRoute: "Meteora + Raydium CLMM", convertRoute: "Raydium CLMM + Meteora" },
      ],
      bSOL: [
        { usd: 100, addBps: -7.1, convertBps: 9.1, addRoute: "Whirlpool", convertRoute: "Meteora" },
        { usd: 1_000, addBps: -7.1, convertBps: 9.1, addRoute: "Whirlpool + Meteora", convertRoute: "Whirlpool" },
        { usd: 10_000, addBps: -6.8, convertBps: 9.4, addRoute: "Whirlpool + Meteora", convertRoute: "Meteora + Whirlpool" },
      ],
      JupSOL: [
        { usd: 100, addBps: -3.8, convertBps: 5.5, addRoute: "Whirlpool", convertRoute: "Meteora DLMM + JupLend AMM" },
        { usd: 1_000, addBps: -3.8, convertBps: 5.5, addRoute: "Whirlpool", convertRoute: "Meteora DLMM + JupLend AMM" },
        { usd: 10_000, addBps: -3.7, convertBps: 5.8, addRoute: "Whirlpool", convertRoute: "Meteora DLMM + JupLend AMM + Whirlpool" },
      ],
    } as Record<string, readonly MeasuredRow[]>,
    excludes: ["network fees (~0.00001 SOL)", "Marinade's own liquid-unstake and delayed-unstake costs (not measured)", "sizes above $10,000"],
  },

  rationale: [
    "Add: Jupiter returned more backing than a direct deposit for every token and size measured.",
    "Convert: Jupiter cost the same as or less than a pool's instant withdrawal, and is not capped by a pool reserve.",
    "Instant in both directions; one flow (the live swap flow and its checks) for every token.",
  ],
  doesNotClaim: [
    "the tokens are safe or vetted (only JitoSOL passed)",
    "Jupiter is always the cheapest route (the swap compares; Raydium wins when cheaper)",
    "a conversion is free",
    "the measured costs hold at any time or size",
  ],
  invalidationTriggers: [
    `re-measured, Jupiter costs more than the pool route by over ${ROUTE_REVIEW_THRESHOLD_BPS} bps for an offered direction and size`,
    "a token's mint or pool changes",
    "the app offers sizes above $10,000 without re-measuring",
    "Jupiter's swap API the app uses is retired or its terms change",
  ],
} as const;

/** The route for a supported LST and direction — the one place a flow reads it. null for anything else. */
export function lstExecutionRoute(mint: string, direction: LstExecutionDirection): LstExecutionRoute | null {
  if (!LST_EXECUTION_ROUTE_DECISION.products.some((p) => p.mint === mint)) return null;
  return LST_EXECUTION_ROUTE_DECISION.route[direction] ?? null;
}

/**
 * PURE. Whether a re-measurement asks for the record to be reviewed: Jupiter's cost (bps against the official
 * rate) exceeds the pool route's by more than the threshold. Pool costs that are unknown never trigger it.
 */
export function lstRouteReviewDue(jupiterCostBps: number, poolRouteCostBps: number | null): boolean {
  if (poolRouteCostBps == null || !Number.isFinite(jupiterCostBps) || !Number.isFinite(poolRouteCostBps)) return false;
  return jupiterCostBps - poolRouteCostBps > ROUTE_REVIEW_THRESHOLD_BPS;
}

export function validateLstExecutionRouteDecision(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = LST_EXECUTION_ROUTE_DECISION;
  if (!LST_ROUTE_APPROVER_AUTHORIZATION.authorized) errors.push("approver not authorized for product_approver");
  if (r.approverId !== "ws_product_owner" || r.approverActorKind !== "human" || r.authoredByAutomatedAgent || r.isAutomatedConclusion) errors.push("must be the product owner's own decision");
  if (r.route.add !== "swap_lowest_cost" || r.route.convert_to_sol !== "swap_lowest_cost" || r.directPoolRouteUsed) errors.push("route must be the swap (lowest cost) for both directions");
  if (r.providerSelection !== "lowest_total_cost" || r.providerSelectionWords !== "Compare, cheapest wins") errors.push("provider selection must be the product owner's: compare, cheapest wins");
  for (const p of r.products) {
    const rows = r.measurement.jupiter[p.symbol];
    if (!rows || rows.length !== 3) { errors.push(`${p.symbol}: three measured sizes required`); continue; }
    const fees = r.measurement.poolFees[p.symbol as keyof typeof r.measurement.poolFees];
    for (const row of rows) {
      // The evidence behind the decision: Jupiter's Add never cost more than the pool's deposit fee, and its Convert
      // never more than the pool's instant withdrawal (where known), at any measured size.
      if (lstRouteReviewDue(row.addBps, fees.depositPct * 100)) errors.push(`${p.symbol} $${row.usd}: Add evidence contradicts the decision`);
      if (lstRouteReviewDue(row.convertBps, fees.instantWithdrawPct == null ? null : fees.instantWithdrawPct * 100)) errors.push(`${p.symbol} $${row.usd}: Convert evidence contradicts the decision`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export const LST_EXECUTION_ROUTE_DECISION_VALIDATION = validateLstExecutionRouteDecision();
