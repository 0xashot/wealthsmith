/**
 * directUsdcLendingBufferFullAmendment — an immutable amendment to the Kamino Direct product decision (16H-S.1)
 * and to its buffer-share amendment of 2026-12-01 (directUsdcLendingBufferShareAmendment). It changes TWO things,
 * for the Medium and High risk profiles only:
 *
 *   1. HOW MUCH OF THE SAFETY BUFFER MAY SIT IN KAMINO SOL/BTC. Up to 100% of the required buffer (Dec 1: the
 *      capital policy's share — 70% Medium, 50% High). The capital policy itself is NOT changed: it also sizes
 *      other yield-strategy logic. This record overrides only the Kamino Direct buffer share, through one accessor
 *      (getEffectiveKaminoDirectBufferSharePct), exactly as the Dec 1 record overrode the S.1 exclusion.
 *   2. WHETHER LENDING MAY FILL A BUFFER SHORTFALL. Yes — but only through the Safety Buffer "Move" card: USDC in a
 *      Kamino vault that has not passed WealthSmith's vetting is withdrawn to the wallet, and ONLY the buffer gap
 *      measured when the card was built is deposited into Kamino SOL/BTC lending (where it counts toward the buffer
 *      while verified withdrawable). The rest stays in the wallet as USDC above the buffer, for Rebalance / the plan
 *      ("We don't want them all to go to Kamino SOL/BTC"). The Earn Yield card keeps its "buffer complete first" gate.
 *
 * WHAT THIS IS. A product decision by ws_product_owner (Ashot Gyulzatyan), 2026-12-16, encoded — not authored — by
 * the evidence preparer. A SEPARATE artifact: S.1 and the Dec 1 record are quoted, never rewritten.
 *
 * WHAT DID NOT CHANGE.
 *   - The automated assessment (aggregate 5.93, below the universal 7; passes its category floor only). This record
 *     does NOT claim the product meets the Safety Buffer bar; it records that the owner accepted it for these profiles.
 *   - `safetyBufferFundingEligible` in the category policy (inside a manifest hash) stays false.
 *   - Every other profile: no Kamino lending at all (Low, Very Low, Very High, unknown).
 *   - The single reserve, market freshness, trusted-rate, capacity and existing-position gates.
 *
 * EXTENDED 2026-12-25 (directUsdcLendingVeryHighAmendment): the owner gave Very High the same rules as High. This record
 * and its quotes are not rewritten; the accessors below add that record's profiles.
 */
import { authorizeReviewerAction, PRODUCT_OWNER_REVIEWER_ID, getReviewer } from "./riskReviewerRegistry";
import { DIRECT_USDC_LENDING_PRODUCT_DECISION, DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH } from "./directUsdcLendingProductDecision";
import {
  BUFFER_SHARE_AMENDMENT_RECORD, BUFFER_SHARE_AMENDMENT_VALIDATION, DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID, getEffectiveBufferSharePct,
} from "./directUsdcLendingBufferShareAmendment";
import { COMPATIBLE_RISK_PROFILE_IDS, getEffectiveCompatibleRiskProfileIds, isRiskProfileCompatible } from "./directUsdcLendingHumanReviewAmendment";
import { getProfilesAddedToLending } from "./directUsdcLendingVeryHighAmendment";
import { KLEND_DIRECT_USDC_IDENTITY } from "./klendDirectUsdcMarketData";

export const DIRECT_USDC_LENDING_BUFFER_FULL_AMENDMENT_ID = "direct_usdc_lending_product_decision_amendment_buffer_full_v1" as const;

export const BUFFER_FULL_APPROVER_AUTHORIZATION = authorizeReviewerAction({
  reviewerId: PRODUCT_OWNER_REVIEWER_ID,
  role: "product_approver",
  productType: "direct_lending",
  protocolId: "kamino",
});

/** The owner's words, verbatim, in the order they were given (chat, 2026-12-16). */
export const BUFFER_FULL_PRODUCT_OWNER_WORDS = [
  { question: "(the owner's own statement)", answer: "I think 100% of safety buffer can be on Kamino SOL/BTC" },
  { question: "Which risk profiles?", answer: "Medium and High only" },
  {
    question: "May lending fill a buffer gap?",
    answer: "I think B is closer to us. I'm just thinking if there is more of USDC. We don't want them all to go to Kamino SOL/BTC. We want some of them to be swapped for SOL for instance.",
  },
  { question: "Shown the worked example below: is this the rule?", answer: "Yes, exactly that" },
] as const;

export const BUFFER_FULL_WORKED_EXAMPLE = {
  text:
    "Example: buffer target $3,000, wallet $1,000, Allez vault $5,000 (Medium profile). Step 1 withdraws all $5,000 from " +
    "Allez to the wallet. Step 2 deposits only the $2,000 gap into Kamino SOL/BTC, which then counts as buffer. The other " +
    "$3,000 stays in the wallet as excess, and the Rebalance card can swap it into SOL according to your plan.",
  targetUsd: 3000,
  walletUsd: 1000,
  vaultUsd: 5000,
  depositUsd: 2000,
  staysInWalletUsd: 3000,
  profile: "medium",
} as const;

export const BUFFER_FULL_AMENDMENT_RECORD = {
  recordId: DIRECT_USDC_LENDING_BUFFER_FULL_AMENDMENT_ID,
  recordVersion: "1.0.0",
  recordType: "product_decision_amendment" as const,
  candidateId: "kamino_usdc_lending",

  amendsDecisionId: DIRECT_USDC_LENDING_PRODUCT_DECISION.decisionId,
  amendsDecisionManifest: DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH, // unchanged — S.1 is not rewritten
  amendsAmendmentId: DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID, // the Dec 1 record — not rewritten either
  amendedClauses: {
    safetyBufferExclusion: DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion,
    bufferShareRule: BUFFER_SHARE_AMENDMENT_RECORD.rule,
    bufferMustBeCompleteFirst: BUFFER_SHARE_AMENDMENT_RECORD.bufferMustBeCompleteFirst,
    lendingMayFillABufferShortfall: BUFFER_SHARE_AMENDMENT_RECORD.lendingMayFillABufferShortfall,
  },

  approverId: PRODUCT_OWNER_REVIEWER_ID,
  approverDisplayLabel: getReviewer(PRODUCT_OWNER_REVIEWER_ID)?.displayLabel ?? null,
  approverActorKind: "human" as const,
  approverRole: "product_approver" as const,
  approverAuthorized: BUFFER_FULL_APPROVER_AUTHORIZATION.authorized,
  authoredByAutomatedAgent: false,
  isAutomatedConclusion: false,

  amendedAt: "2026-12-16T12:00:00.000Z",
  decision: "buffer_full_eligible" as const,
  productOwnerWords: BUFFER_FULL_PRODUCT_OWNER_WORDS,
  optionChosen:
    "Lending may fill a buffer gap, up to 100% of the buffer, Medium/High only. The card deposits just the gap; the rest " +
    "is left for Rebalance. 2 approvals. Recorded as a new amendment to the Dec 1 rule.",
  workedExample: BUFFER_FULL_WORKED_EXAMPLE,
  relatedConfirmation: {
    on: "2026-12-16",
    statement: "Kamino SOL/BTC Market is our approved USDC lending product (vettingState K-Lend 5.93, result passed)",
  },

  profiles: ["medium", "high"] as readonly string[],
  maxBufferSharePct: 1,
  lendingMayFillABufferShortfall: true,
  /** Where a shortfall may be filled: ONLY the Move card (unvetted Kamino vault → the gap). The Earn card still waits for a complete buffer. */
  shortfallFillScope: "move_from_unvetted_kamino_vault_only" as const,
  depositAmountRule:
    "The buffer gap measured when the card was built (target − verified liquid coverage), capped at the USDC step 1 " +
    "returned to the wallet. Nothing else is deposited; the rest stays in the wallet as USDC above the buffer.",
  reserve: KLEND_DIRECT_USDC_IDENTITY.reserveAddress,
  otherProfiles: "unchanged — no Kamino lending",

  doesNotClaim: BUFFER_SHARE_AMENDMENT_RECORD.doesNotClaim,
  acceptedRisk:
    "The whole Safety Buffer may depend on the reserve having liquidity when the user withdraws, and carries the lending, " +
    "oracle, smart-contract and principal-loss risk of the product. It keeps counting toward the Safety Buffer only while " +
    "it is verified withdrawable (safetyBufferCoverage).",

  invalidationTriggers: [
    "assessment invalidated", "product decision superseded", "buffer-share amendment superseded",
    "material incident or exploit disclosed", "withdrawal mechanics change",
  ],
  supersession: "Superseded only by a later product-decision amendment for the same candidate. Does not mutate any prior record.",
} as const;

/** True while the amendment is in force (authorized human approver, bound to the unchanged S.1 decision). */
export function isBufferFullInForce(): boolean {
  return BUFFER_FULL_AMENDMENT_RECORD.approverAuthorized === true && BUFFER_FULL_AMENDMENT_RECORD.decision === "buffer_full_eligible";
}

/** Medium, High, or (since 2026-12-25) Very High, compatible under the human review, while this amendment is in force. */
export function isBufferFullProfile(userRiskProfileId: string | null | undefined): boolean {
  return isBufferFullInForce() && typeof userRiskProfileId === "string" &&
    (BUFFER_FULL_AMENDMENT_RECORD.profiles.includes(userRiskProfileId) || getProfilesAddedToLending().includes(userRiskProfileId)) && isRiskProfileCompatible(userRiskProfileId);
}

/**
 * THE ONE ACCESSOR for the share of the REQUIRED Safety Buffer that may sit in Kamino SOL/BTC lending: 1 for a profile
 * this amendment covers, otherwise the Dec 1 share (unchanged; 0 for an incompatible profile).
 */
export function getEffectiveKaminoDirectBufferSharePct(userRiskProfileId: string | null | undefined): number {
  return isBufferFullProfile(userRiskProfileId) ? BUFFER_FULL_AMENDMENT_RECORD.maxBufferSharePct : getEffectiveBufferSharePct(userRiskProfileId);
}

/** May a Kamino SOL/BTC deposit fill a Safety Buffer gap (Move card only — see shortfallFillScope)? */
export function mayLendingFillBufferGap(userRiskProfileId: string | null | undefined): boolean {
  return isBufferFullProfile(userRiskProfileId);
}

export function validateBufferFullAmendment(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = BUFFER_FULL_AMENDMENT_RECORD;
  if (!BUFFER_FULL_APPROVER_AUTHORIZATION.authorized) errors.push("approver not authorized for product_approver");
  if (r.approverId !== "ws_product_owner") errors.push("amendment must be attributed to ws_product_owner");
  if (r.authoredByAutomatedAgent !== false || r.isAutomatedConclusion !== false || r.approverActorKind !== "human") errors.push("must not be an automated conclusion");
  if (r.amendsDecisionManifest !== DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH) errors.push("decision manifest binding drifted");
  if (DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion !== "Direct USDC lending is NOT eligible to fund the Safety Buffer.") errors.push("the S.1 decision was rewritten");
  // The Dec 1 record is quoted, not rewritten: its own flags and validation still hold.
  if (BUFFER_SHARE_AMENDMENT_RECORD.bufferMustBeCompleteFirst !== true || BUFFER_SHARE_AMENDMENT_RECORD.lendingMayFillABufferShortfall !== false) errors.push("the Dec 1 record was rewritten");
  if (!BUFFER_SHARE_AMENDMENT_VALIDATION.valid) errors.push("the Dec 1 record no longer validates");
  if (r.profiles.length !== COMPATIBLE_RISK_PROFILE_IDS.length || r.profiles.some((p) => !COMPATIBLE_RISK_PROFILE_IDS.includes(p))) errors.push("this record's profiles must be exactly the 2026-07-18 set (Medium, High)");
  for (const id of getEffectiveCompatibleRiskProfileIds()) if (getEffectiveKaminoDirectBufferSharePct(id) !== 1) errors.push(`share for '${id}' must be 100%`);
  for (const id of ["very_low", "low", "unknown", "", null, undefined]) {
    if (getEffectiveKaminoDirectBufferSharePct(id) !== 0) errors.push(`incompatible profile '${String(id)}' was given a buffer share`);
    if (mayLendingFillBufferGap(id)) errors.push(`incompatible profile '${String(id)}' may fill a buffer gap`);
  }
  if (r.productOwnerWords.length !== 4 || r.productOwnerWords.some((w) => w.answer.trim().length === 0)) errors.push("the four owner quotes must be recorded");
  if (r.lendingMayFillABufferShortfall !== true || r.shortfallFillScope !== "move_from_unvetted_kamino_vault_only") errors.push("shortfall scope must be the Move card only");
  return { valid: errors.length === 0, errors };
}

export const BUFFER_FULL_AMENDMENT_VALIDATION = validateBufferFullAmendment();
