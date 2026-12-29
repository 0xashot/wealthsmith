/**
 * directUsdcLendingBufferShareAmendment — an immutable amendment to the Kamino Direct product decision
 * (16H-S.1) that changes ONE thing: which USDC a deposit may include.
 *
 * WHAT CHANGED. The S.1 decision said "Direct USDC lending is NOT eligible to fund the Safety Buffer"
 * and "Only USDC classified as excess capital … is eligible". On 2026-12-01 the product owner decided
 * that money in the Safety Buffer can earn too ("even the money on safety buffer can make money"), and
 * — shown that this reverses the S.1 rule, with the three choices side by side — chose "Part of the
 * buffer": a deposit covers the USDC above the buffer PLUS the share of the required buffer that the
 * existing capital policy (yieldStrategyCapitalPolicy, `vaultAllocationPct`) already allows to earn
 * yield — 70% for a Medium risk profile, 50% for High. The rest of the buffer stays in the wallet.
 *
 * WHAT THIS IS. A product decision by ws_product_owner (Ashot Gyulzatyan), encoded — not authored — by
 * the evidence preparer. A SEPARATE artifact: the S.1 decision and its manifest are not rewritten.
 *
 * WHAT DID NOT CHANGE.
 *   - The Safety Buffer must already be COMPLETE on verified liquid coverage. Lending never fills a
 *     shortfall: `safetyBufferFundingEligible` stays false in the category policy, and with an
 *     incomplete buffer there is still no card.
 *   - The automated assessment is untouched (aggregate 5.93, below the universal 7; the product passes
 *     only its own category floor). This record does NOT claim the product meets the Safety Buffer bar.
 *     It records that the product owner accepted that for the allowed share, with the wallet floor.
 *   - Compatible risk profiles (Medium, High), the single reserve, every market, capacity, freshness,
 *     suitability and existing-position gate.
 *
 * EXTENDED 2026-12-25 (directUsdcLendingVeryHighAmendment): Very High is now a compatible profile too, with High's rules.
 *
 * The shares are READ from the capital policy — never restated here — so the two cannot drift.
 */
import { authorizeReviewerAction, PRODUCT_OWNER_REVIEWER_ID, getReviewer } from "./riskReviewerRegistry";
import { DIRECT_USDC_LENDING_PRODUCT_DECISION, DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH } from "./directUsdcLendingProductDecision";
import { getEffectiveCompatibleRiskProfileIds, isRiskProfileCompatible } from "./directUsdcLendingHumanReviewAmendment";
import { getYieldStrategyBufferAllocation } from "./yieldStrategyCapitalPolicy";

export const DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID = "direct_usdc_lending_product_decision_amendment_buffer_share_v1" as const;

export const BUFFER_SHARE_APPROVER_AUTHORIZATION = authorizeReviewerAction({
  reviewerId: PRODUCT_OWNER_REVIEWER_ID,
  role: "product_approver",
  productType: "direct_lending",
  protocolId: "kamino",
});

export const BUFFER_SHARE_AMENDMENT_RECORD = {
  recordId: DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID,
  recordVersion: "1.0.0",
  recordType: "product_decision_amendment" as const,
  candidateId: "kamino_usdc_lending",

  amendsDecisionId: DIRECT_USDC_LENDING_PRODUCT_DECISION.decisionId,
  amendsDecisionManifest: DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH, // unchanged — S.1 is not rewritten
  amendedClauses: {
    safetyBufferExclusion: DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion,
    excessUsdcOnlyRule: DIRECT_USDC_LENDING_PRODUCT_DECISION.excessUsdcOnlyRule,
  },

  approverId: PRODUCT_OWNER_REVIEWER_ID,
  approverDisplayLabel: getReviewer(PRODUCT_OWNER_REVIEWER_ID)?.displayLabel ?? null,
  approverActorKind: "human" as const,
  approverRole: "product_approver" as const,
  approverAuthorized: BUFFER_SHARE_APPROVER_AUTHORIZATION.authorized,
  authoredByAutomatedAgent: false,
  isAutomatedConclusion: false,

  amendedAt: "2026-12-01T11:22:41.000Z",
  decision: "buffer_share_eligible" as const,
  productOwnerWords: "even the money on safety buffer can make money",
  optionChosen: "Part of the buffer",
  optionsOffered: ["Part of the buffer", "All USDC", "Keep as is"],

  rule:
    "A deposit may include the USDC above the Safety Buffer and, once the buffer is complete on verified liquid " +
    "coverage, the share of the REQUIRED buffer that the capital policy allows to earn yield for the user's risk " +
    "profile. The rest of the required buffer stays in the wallet.",
  bufferShareSource: "yieldStrategyCapitalPolicy.allocationByRiskId[*].vaultAllocationPct",
  bufferMustBeCompleteFirst: true,
  lendingMayFillABufferShortfall: false,

  doesNotClaim: [
    "the product meets the universal Safety Buffer threshold",
    "the product is safe",
    "principal is protected",
    "withdrawals are instant or guaranteed",
    "the deposited share is a cash equivalent",
  ],
  acceptedRisk:
    "The deposited share of the buffer depends on the reserve having liquidity when the user withdraws, and carries " +
    "the lending, oracle, smart-contract and principal-loss risk of the product. It keeps counting toward the Safety " +
    "Buffer only while it is verified withdrawable (safetyBufferCoverage).",

  invalidationTriggers: [
    "assessment invalidated", "capital policy allocation changes", "product decision superseded",
    "material incident or exploit disclosed", "withdrawal mechanics change",
  ],
  supersession: "Superseded only by a later product-decision amendment for the same candidate. Does not mutate any prior record.",
} as const;

/** True while the amendment is in force (authorized human approver, bound to the unchanged S.1 decision). */
export function isBufferShareEligible(): boolean {
  return BUFFER_SHARE_AMENDMENT_RECORD.approverAuthorized === true && BUFFER_SHARE_AMENDMENT_RECORD.decision === "buffer_share_eligible";
}

/**
 * The share of the REQUIRED Safety Buffer a deposit may include for this risk profile — read from the
 * capital policy, and only for a profile the human review found compatible. 0 for anything else.
 */
export function getEffectiveBufferSharePct(userRiskProfileId: string | null | undefined): number {
  if (!isBufferShareEligible() || !isRiskProfileCompatible(userRiskProfileId)) return 0;
  return getYieldStrategyBufferAllocation(userRiskProfileId ?? undefined)?.vaultAllocationPct ?? 0;
}

export function validateBufferShareAmendment(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = BUFFER_SHARE_AMENDMENT_RECORD;
  if (!BUFFER_SHARE_APPROVER_AUTHORIZATION.authorized) errors.push("approver not authorized for product_approver");
  if (r.approverId !== "ws_product_owner") errors.push("amendment must be attributed to ws_product_owner");
  if (r.authoredByAutomatedAgent !== false || r.isAutomatedConclusion !== false || r.approverActorKind !== "human") errors.push("must not be an automated conclusion");
  if (r.amendsDecisionManifest !== DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH) errors.push("decision manifest binding drifted");
  // The S.1 clauses are quoted, not rewritten.
  if (DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion !== "Direct USDC lending is NOT eligible to fund the Safety Buffer.") errors.push("the S.1 decision was rewritten");
  if (r.bufferMustBeCompleteFirst !== true || r.lendingMayFillABufferShortfall !== false) errors.push("lending must never fill a buffer shortfall");
  // Shares come from the capital policy, for compatible profiles only, and always leave a wallet floor.
  for (const id of getEffectiveCompatibleRiskProfileIds()) {
    const share = getEffectiveBufferSharePct(id);
    const policy = getYieldStrategyBufferAllocation(id);
    if (!policy || share !== policy.vaultAllocationPct) errors.push(`share for '${id}' is not the capital policy's`);
    if (!(share > 0 && share < 1)) errors.push(`share for '${id}' must leave part of the buffer in the wallet`);
  }
  for (const id of ["very_low", "low", "unknown", "", null, undefined]) if (getEffectiveBufferSharePct(id) !== 0) errors.push(`incompatible profile '${String(id)}' was given a buffer share`);
  return { valid: errors.length === 0, errors };
}

export const BUFFER_SHARE_AMENDMENT_VALIDATION = validateBufferShareAmendment();
