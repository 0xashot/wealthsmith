/**
 * directUsdcLendingVeryHighAmendment — the owner's decision of 2026-12-25 that the Very High risk profile may use
 * Kamino SOL/BTC lending with the same rules as High.
 *
 * WHAT CHANGED. The human-review amendment of 2026-07-18 named Medium and High only, and the full-buffer amendment of
 * 2026-12-16 said "Medium and High only". Very High is added to both: "Earn Yield on USDC", up to 100% of a complete
 * Safety Buffer, and the Safety Buffer Move card (which alone may fill a shortfall).
 *
 * WHAT DID NOT CHANGE. The earlier records are quoted here and not rewritten: their own lists and manifest hashes stay
 * as they were signed. Low, Very Low, unknown and incomplete profiles still get no Kamino lending. The automated
 * assessment (5.93, category floor only), and every market, freshness, capacity and existing-position gate, are the same.
 *
 * This file is a leaf: it imports no other lending record, so the accessors in those records can read it. The effective
 * answers stay where they were (getEffectiveCompatibleRiskProfileIds, isBufferFullProfile).
 */
import { authorizeReviewerAction, PRODUCT_OWNER_REVIEWER_ID } from "./riskReviewerRegistry";

const authorizedAs = (role: "risk_reviewer" | "product_approver") =>
  authorizeReviewerAction({ reviewerId: PRODUCT_OWNER_REVIEWER_ID, role, productType: "direct_lending", protocolId: "kamino" }).authorized;

export const VERY_HIGH_LENDING_AMENDMENT_RECORD = {
  recordId: "direct_usdc_lending_very_high_amendment_v1",
  recordVersion: "1.0.0",
  recordType: "risk_profile_amendment",
  candidateId: "kamino_usdc_lending",

  /** The two records this adds to, by id. Neither is rewritten. */
  amendsReviewAmendmentId: "direct_usdc_lending_human_review_amendment_v1",
  amendsBufferAmendmentId: "direct_usdc_lending_product_decision_amendment_buffer_full_v1",

  approverId: PRODUCT_OWNER_REVIEWER_ID,
  approverActorKind: "human",
  /** Compatibility is a risk-review judgment; the buffer share is a product decision. The owner holds both roles. */
  authorizedAsRiskReviewer: authorizedAs("risk_reviewer"),
  authorizedAsProductApprover: authorizedAs("product_approver"),
  authoredByAutomatedAgent: false,
  isAutomatedConclusion: false,

  amendedOn: "2026-12-25",
  productOwnerWords: {
    question: "Should Very High risk users get the Kamino deposit, with the same rules as High?",
    answer: "yes for Very High",
  },

  addedProfiles: ["very_high"] as readonly string[],
  sameRulesAs: "high",
  otherProfiles: "unchanged — no Kamino lending (Low, Very Low, unknown, incomplete)",
  supersession: "Superseded only by a later amendment for the same candidate. Does not mutate any prior record.",
} as const;

/** The profiles this record adds; none if the approver is not authorized for both roles. */
export function getProfilesAddedToLending(): readonly string[] {
  const r = VERY_HIGH_LENDING_AMENDMENT_RECORD;
  return r.authorizedAsRiskReviewer && r.authorizedAsProductApprover ? r.addedProfiles : [];
}
