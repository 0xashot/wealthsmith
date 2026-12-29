/**
 * directUsdcLendingRailInputs — Step 16H-S.5. Pure derivations that feed the direct-lending runtime
 * adapter from real rail state: the deterministic excess-USDC amount (via the existing 16F
 * eligible-capital builder — NOT a new formula) and the user-suitability result (via the existing
 * rules — NOT a new questionnaire). Both are deterministic and fail-closed.
 */
import type { SafetyBuffer } from "../wallet/walletSummary";
import type { SavedGoal } from "../types/goal";
import { buildYieldStrategyEligibleCapitalSnapshot } from "./yieldStrategyEligibleCapital";
import { buildYieldStrategyPositionSet } from "./yieldStrategyPositionEngine";
import { RECOGNIZED_PROFILE_RISK_IDS } from "./contributionTargetSuitability";
import { getEffectiveCompatibleRiskProfileIds, isRiskProfileCompatible } from "./directUsdcLendingHumanReviewAmendment";
import { getEffectiveKaminoDirectBufferSharePct, isBufferFullProfile } from "./directUsdcLendingBufferFullAmendment";

const PROD_OWNER = "wealthsmith_real_wallet";

interface DirectLendingCapitalArgs {
  buffer: SafetyBuffer | null;
  canonicalUsdcUsd: number;      // direct liquid canonical-USDC USD value (fresh price only)
  bufferCountedUsdcUsd: number;  // canonical USDC currently counted toward the Safety Buffer
  pricesFresh: boolean;
  checkedAt: string;
  /**
   * The user's recognized risk profile. The capital policy cannot size anything without it — it blocks
   * with "user_risk_profile_missing" — so with none there is no excess and no card. Until 2026-12-01 the
   * rail never passed it, which meant this always returned null and the deposit card could not be
   * produced for any wallet (only the owner test card ever showed it).
   */
  userRiskProfileId?: string | null;
  /**
   * Buffer money ALREADY in Kamino SOL/BTC lending (Kamino Direct, verified withdrawable — it counts toward the buffer).
   * Under the 2026-12-16 amendment it is subtracted from the share of the buffer a new deposit may take, so the buffer is
   * never counted twice. Absent = 0.
   */
  kaminoDirectBufferUsd?: number;
}

/** The EXISTING 16F eligible-capital snapshot for this wallet — or null when nothing can be sized. */
function eligibleCapitalSnapshot(args: DirectLendingCapitalArgs) {
  if (args.buffer == null || !args.pricesFresh) return null; // unresolved buffer/price → no excess
  if (!args.userRiskProfileId) return null; // no recognized risk profile → the policy sizes nothing
  const positionSet = buildYieldStrategyPositionSet({ ownerAddress: PROD_OWNER, checkedAt: args.checkedAt, positions: [] });
  const snapshot = buildYieldStrategyEligibleCapitalSnapshot({
    ownerAddress: PROD_OWNER,
    canonicalSafetyBuffer: {
      requiredBufferUsd: args.buffer.targetUsd,
      bufferComplete: args.buffer.fullyFunded === true,
      directWalletEligibleBufferUsd: args.bufferCountedUsdcUsd,
      available: true,
    },
    directWalletLiquiditySnapshot: { directLiquidUsdcUsd: args.canonicalUsdcUsd, available: args.pricesFresh },
    positionSet,
    checkedAt: args.checkedAt,
    userRiskProfileId: args.userRiskProfileId,
  });
  // A blocked snapshot sizes nothing, whatever its raw figures say.
  return snapshot.status === "blocked" ? null : snapshot;
}

/**
 * Deterministic excess canonical-USDC — the part ABOVE the Safety Buffer — from the EXISTING 16F builder
 * (`excessYieldEligibleCapitalUsd`). Null when the snapshot yields no positive excess.
 */
export function deriveDirectLendingExcessUsd(args: DirectLendingCapitalArgs): number | null {
  const excess = eligibleCapitalSnapshot(args)?.excessYieldEligibleCapitalUsd;
  return typeof excess === "number" && excess > 0 ? excess : null;
}

/**
 * The wallet's USDC ABOVE the Safety Buffer, in USD — 0 when none is (all of it is buffer money). The same
 * 16F snapshot as the deposit card. null when it cannot be sized (buffer or prices unresolved, no risk profile).
 * Used by the Portfolio row's Deposit (2026-12-04) to say how much of a typed amount is Safety Buffer money.
 */
export function deriveUsdcAboveBufferUsd(args: DirectLendingCapitalArgs): number | null {
  const excess = eligibleCapitalSnapshot(args)?.excessYieldEligibleCapitalUsd;
  return typeof excess === "number" && Number.isFinite(excess) ? Math.max(0, excess) : null;
}

export interface DirectLendingDepositCapital {
  /** What the deposit card names: above-buffer USDC plus the allowed share of the buffer. */
  totalUsd: number;
  aboveBufferUsd: number;
  fromBufferUsd: number;
}

const cents = (x: number): number => Math.round(Math.max(0, x) * 100) / 100;

/**
 * What a Kamino deposit may include. Two product-decision amendments, read through ONE accessor
 * (getEffectiveKaminoDirectBufferSharePct):
 *   - 2026-12-01 (directUsdcLendingBufferShareAmendment): the USDC above the Safety Buffer AND the share of the
 *     required buffer the capital policy lets earn yield — both read from the SAME 16F snapshot (its excess lane and
 *     its buffer lane). Still the rule for any profile the newer amendment does not cover.
 *   - 2026-12-16 (directUsdcLendingBufferFullAmendment), Medium and High (Very High since 2026-12-25): up to 100% of the required buffer. The 16F
 *     buffer lane is capped by the capital policy (which is NOT changed — other yield logic reads it), so for these
 *     profiles the buffer part is the wallet's USDC that is buffer money (all of it but the part above the buffer),
 *     up to the required buffer less what already sits in Kamino SOL/BTC (counted once, never twice).
 * Either way the buffer must already be complete on verified liquid coverage (the Earn card never fills a shortfall —
 * only the Move card may, see the 2026-12-16 record), and never more than the wallet's USDC. Null when nothing is eligible.
 */
export function deriveDirectLendingDepositCapital(args: DirectLendingCapitalArgs): DirectLendingDepositCapital | null {
  const snapshot = eligibleCapitalSnapshot(args);
  if (snapshot == null || args.buffer == null) return null;
  const above = Math.max(0, snapshot.excessYieldEligibleCapitalUsd);
  const shareCapUsd = args.buffer.targetUsd * getEffectiveKaminoDirectBufferSharePct(args.userRiskProfileId);
  // The buffer lane: 0 when no amendment covers the profile. Full-buffer profiles: the complete-first gate is explicit here.
  const fromBuffer = isBufferFullProfile(args.userRiskProfileId)
    ? (args.buffer.fullyFunded === true
      ? Math.max(0, Math.min(args.canonicalUsdcUsd - above, shareCapUsd - Math.max(0, args.kaminoDirectBufferUsd ?? 0)))
      : 0)
    : Math.max(0, Math.min(snapshot.bufferYieldEligibleCapitalUsd, shareCapUsd));
  const totalUsd = cents(Math.min(args.canonicalUsdcUsd, above + fromBuffer));
  if (!(totalUsd > 0)) return null;
  const aboveBufferUsd = cents(Math.min(above, totalUsd));
  return { totalUsd, aboveBufferUsd, fromBufferUsd: cents(totalUsd - aboveBufferUsd) };
}

export interface DirectLendingSuitability {
  profileComplete: boolean;
  suitableForCategory: boolean;
  prohibitsDefiLending: boolean;
  userRiskProfileId: string | null;
  riskProfileCompatible: boolean;
  unresolvedReason: string | null;
}

/**
 * Suitability from EXISTING rules + the governance-derived effective compatible profile list (16H-S.6
 * human-review amendment → getEffectiveCompatibleRiskProfileIds). Medium, High and Very High may PASS the risk-profile
 * gate; Low/very_low/very_high/unknown/incomplete fail closed. Compatibility is NOT hardcoded here — it
 * is read from the amendment record. Profile compatibility is only one gate: the adapter still enforces
 * buffer, excess, market freshness, capacity, availability and existing-position rules.
 */
export function deriveDirectLendingSuitability(goal: SavedGoal | null | undefined): DirectLendingSuitability {
  const rawId = goal?.risk_tolerance ?? null;
  const recognized = typeof rawId === "string" && RECOGNIZED_PROFILE_RISK_IDS.includes(rawId);
  const profileComplete = !!(goal && recognized);
  const userRiskProfileId = recognized ? rawId : null;
  // Governance-derived compatibility (fail-closed for unknown/incomplete).
  const riskProfileCompatible = profileComplete && isRiskProfileCompatible(userRiskProfileId);
  return {
    profileComplete,
    suitableForCategory: riskProfileCompatible, // one gate; all other adapter gates still apply
    prohibitsDefiLending: false,
    userRiskProfileId,
    riskProfileCompatible,
    unresolvedReason: !profileComplete
      ? "user profile incomplete or unknown risk tolerance (fail-closed)"
      : riskProfileCompatible
        ? null
        : `risk profile '${userRiskProfileId}' is not in the effective compatible set [${getEffectiveCompatibleRiskProfileIds().join(", ")}]`,
  };
}
