/**
 * safetyBufferAssetsAmendment — an immutable record of ONE owner decision: USDT and USDH held in the wallet no longer
 * count toward the Safety Buffer.
 *
 * WHAT CHANGED. Until 2026-12-22 the Safety Buffer counted every wallet stablecoin on the shared stables list
 * (walletSummary `STABLE_SYMBOLS`: USDC, USDT, USDH, DAI). That list was never a recorded owner decision about buffer
 * assets — USDT and USDH came in through it. On 2026-12-22 the owner was asked, in the token rubric brief, what to do
 * with the two tokens in the buffer, and answered "Remove now". From this record on, a wallet USDT or USDH balance is
 * treated by the Safety Buffer exactly like any other stable-tagged token that is not a buffer asset (PYUSD, USD1, EURC —
 * ui-copy-rules.md, decided 2026-11-27): counted in every total, on the stables side; not counted in the buffer.
 *
 * WHAT THIS IS. A product decision by ws_product_owner (Ashot Gyulzatyan), 2026-12-22, encoded — not authored — by the
 * evidence preparer. A SEPARATE artifact: the texts it amends are quoted below and left in place, with a dated note
 * beside them. The reason recorded is the one given to the owner with the question; it is the token rubric's PROPOSAL,
 * not a finished review of either token.
 *
 * WHAT DID NOT CHANGE.
 *   - USDC in the wallet counts in full, as before.
 *   - USDC lent in Kamino SOL/BTC counts while it is verified withdrawable (directUsdcLendingBufferFullAmendment,
 *     2026-12-16). That rule does not read the stablecoin list and is not touched.
 *   - `STABLE_SYMBOLS` / `isStablecoin` (walletSummary). USDT and USDH stay on the stables side of every total, the
 *     allocation, the donut and the Portfolio grouping; they stay Trim "core" assets (never trimmed) and stable_yield
 *     assets in productAssetOwnership; no suggestion tells the user to sell or swap them.
 *   - The Safety Buffer target, and every card's wording.
 *
 * A FACT RECORDED WITH THE DECISION. Wallet USDH already did not count from 2026-12-14: the Hubble change of that day
 * excluded every position whose source is "hubble" (written for loan collateral), and a wallet USDH token carries that
 * source from the token registry. That was a side effect, not a decision. This record makes it the rule.
 *
 * EXTENDED 2026-12-23 (record 1.1.0 — the 2026-12-22 entry above and below is unchanged). Two things the first change
 * left behind were put to the owner on 2026-12-23, and he answered both ("Agree", "Count USDC only"):
 *   1. USDT or USDH lent or supplied in a protocol. It never counted, but it left the buffer "unresolved" — the wallet
 *      read "Verify Your Safety Buffer", which says the gap is unknown. After 2026-12-22 the gap is known: that money
 *      can never count. Such a position is now "not a Safety Buffer asset" too, so the wallet gets the existing
 *      shortfall card. Decided by the position's own asset: every token it holds (debt aside) must be USDT or USDH.
 *      A position with any other token in it — USDC lent, a USDT/USDC pool, a loan with USDC collateral — is read
 *      exactly as before (isProtocolPositionRemovedFromSafetyBuffer).
 *   2. The older "Put Stablecoins to Work" card (removed 2026-12-25) totalled wallet USDC and USDT and says they support the Safety Buffer.
 *      It now totals wallet USDC only (stableYieldSuggestion reads isRemovedFromSafetyBuffer).
 * No wording was written or changed for either. USDT and USDH are still stablecoins everywhere else, in a protocol too:
 * on the stables side of every total (walletSummary, not edited), and nothing suggests selling or swapping them.
 */
import { authorizeReviewerAction, PRODUCT_OWNER_REVIEWER_ID, getReviewer } from "./riskReviewerRegistry";
import { TOKEN_REGISTRY } from "../wallet/walletPosition";

export const SAFETY_BUFFER_ASSETS_AMENDMENT_ID = "safety_buffer_assets_amendment_usdt_usdh_removed_v1" as const;

export const SAFETY_BUFFER_ASSETS_APPROVER_AUTHORIZATION = authorizeReviewerAction({
  reviewerId: PRODUCT_OWNER_REVIEWER_ID,
  role: "product_approver",
});

/** The question as it was put to the owner, and his answer, verbatim (token rubric brief, 2026-12-22). */
export const SAFETY_BUFFER_ASSETS_PRODUCT_OWNER_WORDS = [
  { question: "USDT and USDH in the buffer: keep until each is reviewed, remove now, or keep regardless. Proposed: keep until reviewed, then you rule by name.", answer: "Remove now" },
] as const;

/** The two tokens, by exact mint (other tokens also use the ticker "USDH"; the registry's mint is meant; the accessor also refuses by ticker, the safe side). */
const REMOVED_WALLET_STABLECOINS = [
  { symbol: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" },
  { symbol: "USDH", mint: "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX" },
] as const;

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/**
 * ADDED 2026-12-23 (record 1.1.0). The two follow-up questions put to the owner on 2026-12-23 and his answers. The
 * answers are his words, verbatim; the questions are as they were passed on with his answers. `effect` is what the
 * evidence preparer built from each answer — a description, not his words.
 */
export const SAFETY_BUFFER_ASSETS_FOLLOW_UP_WORDS = [
  {
    askedOn: "2026-12-23",
    question: "USDT or USDH lent in a protocol: the wallet still sees 'Verify Your Safety Buffer', which is no longer true. Recommended: treat it as not a buffer asset so the normal top-up card shows.",
    answer: "Agree",
    effect: "protocol_position_held_only_in_usdt_or_usdh_is_not_a_safety_buffer_asset",
  },
  {
    askedOn: "2026-12-23",
    question: "'Put Stablecoins to Work' card: it still totals USDT and says it supports the buffer. Recommended: count USDC only.",
    answer: "Count USDC only",
    effect: "put_stablecoins_to_work_totals_wallet_usdc_only",
  },
] as const;

export const SAFETY_BUFFER_ASSETS_AMENDMENT_RECORD = {
  recordId: SAFETY_BUFFER_ASSETS_AMENDMENT_ID,
  /** 1.1.0 on 2026-12-23: the two follow-up answers were added (`followUps`). Was "1.0.0" (2026-12-22). */
  recordVersion: "1.1.0",
  recordType: "product_decision_amendment" as const,

  /** The texts that named USDT / USDH as buffer assets. Quoted; neither is rewritten (each carries a dated note). */
  amendedTexts: [
    {
      where: "patterns/dashboard-layout.md — Safety Buffer",
      text: "Safety Buffer counts ONLY recognized stablecoins (wallet USDC/USDT/USDH/DAI plus stablecoin-only protocol positions like supplied USDC)",
    },
    {
      where: "app/src/wallet/walletSummary.ts — STABLE_SYMBOLS",
      text: "Stablecoin symbols eligible for the Safety Buffer / stables category.",
    },
    {
      where: "app/src/wallet/safetyBufferCoverage.ts — PRODUCT-OWNER RULE",
      text: "Direct wallet stablecoins (registry-recognized, priced) are verified liquid.",
    },
  ],

  approverId: PRODUCT_OWNER_REVIEWER_ID,
  approverDisplayLabel: getReviewer(PRODUCT_OWNER_REVIEWER_ID)?.displayLabel ?? null,
  approverActorKind: "human" as const,
  approverRole: "product_approver" as const,
  approverAuthorized: SAFETY_BUFFER_ASSETS_APPROVER_AUTHORIZATION.authorized,
  authoredByAutomatedAgent: false,
  isAutomatedConclusion: false,

  amendedAt: "2026-12-22T12:00:00.000Z",
  decision: "usdt_usdh_removed_from_safety_buffer" as const,
  productOwnerWords: SAFETY_BUFFER_ASSETS_PRODUCT_OWNER_WORDS,
  optionChosen: "Remove now",

  /** ADDED 2026-12-23: two follow-up answers by the same owner. They extend where the decision applies; they do not change it. */
  extendedAt: "2026-12-23T12:00:00.000Z",
  followUps: SAFETY_BUFFER_ASSETS_FOLLOW_UP_WORDS,
  /**
   * How a protocol position is read (follow-up 1). The reading that changes least: only a position held in nothing but
   * USDT / USDH changes; anything with another token in it keeps the rule it had.
   */
  protocolPositionRule: {
    notABufferAsset: "every token the position holds (debt legs aside) is USDT or USDH; with no legs, the position's own mint or ticker is",
    unchanged: [
      "a position in USDC, or in any token other than USDT and USDH",
      "a position holding USDT or USDH together with another token (a USDT/USDC pool, a SOL/USDT pool)",
      "a loan whose collateral is not USDT or USDH, whatever it owes",
      "a borrowed balance and Hubble collateral, which never counted",
    ],
  },

  /** What the brief proposed. He chose otherwise. */
  proposedToOwner: "keep until reviewed, then you rule by name",
  /** The sentence shown to him with the question (token rubric brief, 2026-12-22). Its "both count toward the buffer now"
   *  was wrong for USDH, which had already stopped counting on 2026-12-14 (see below). */
  reasonShownToOwner:
    "USDT (backing one point under the floor) and USDH (no right to $1) would not be buffer-grade, yet both count toward the buffer now.",
  /** The token rubric's reasoning behind that sentence. A proposal — NOT a finished review of either token. */
  rubricReasoning:
    "Under the token rubric USDT's backing is not all cash and short government debt, and USDH (Hubble) gives no written " +
    "right to $1 and is backed by another stablecoin.",
  reasonStatus: "token_rubric_proposal_not_a_finished_review" as const,

  removed: REMOVED_WALLET_STABLECOINS,
  /** What a removed token is to the Safety Buffer now: the same as any stable-tagged token that is not a buffer asset. */
  treatment: "counted_in_totals_on_the_stables_side_not_in_the_safety_buffer" as const,
  unchanged: [
    "USDC in the wallet counts in full",
    "USDC in Kamino SOL/BTC lending counts while verified withdrawable (owner decision 2026-12-16)",
    "USDT and USDH stay on the stables side of every total (STABLE_SYMBOLS / isStablecoin are not edited)",
    "USDT and USDH stay Trim core assets and are never suggested for sale or swap",
    "the Safety Buffer target and every card's wording",
    // Added 2026-12-23 with the follow-ups:
    "USDT and USDH lent in a protocol stay on the stables side of every total",
  ],
  priorBehaviour: {
    usdt: "counted in full until this record",
    usdh: "not counted from 2026-12-14 — a side effect of the Hubble collateral exclusion (source \"hubble\"), not a decision",
  },

  doesNotClaim: "That either token is unsafe, or that it has been reviewed. A recorded review may restore or confirm it.",
  supersession: "Superseded only by a later recorded owner decision about Safety Buffer assets. Does not mutate any prior record.",
} as const;

/** True while the amendment is in force (authorized human approver). */
export function isSafetyBufferAssetsAmendmentInForce(): boolean {
  return SAFETY_BUFFER_ASSETS_AMENDMENT_RECORD.approverAuthorized === true &&
    SAFETY_BUFFER_ASSETS_AMENDMENT_RECORD.decision === "usdt_usdh_removed_from_safety_buffer";
}

/**
 * THE ACCESSOR. Was this wallet stablecoin removed from the Safety Buffer by the 2026-12-22 decision?
 * By exact mint; and by ticker too, so a recognized stablecoin row called USDT or USDH is never counted when its mint is
 * missing (fail closed — `isStablecoin` has already required a registry-recognized token before this is asked).
 */
export function isRemovedFromSafetyBuffer(token: { mint?: string | null; symbol?: string | null }): boolean {
  if (!isSafetyBufferAssetsAmendmentInForce()) return false;
  return REMOVED_WALLET_STABLECOINS.some((r) => r.mint === token.mint || r.symbol === token.symbol);
}

/**
 * ADDED 2026-12-23 (follow-up 1: "Agree"). Is this PROTOCOL position — lent, supplied or deposited, in any protocol —
 * held in nothing but USDT / USDH? Then it is not a Safety Buffer asset either, and it can never complete the buffer.
 *   - With legs: every held leg (debt legs aside) must be one of the two tokens, by the registry's mint. One other
 *     token among them (USDC, SOL, anything) → false, and the position keeps the rule it had before.
 *   - Without held legs (the adapters' rows carry the underlying mint only): the row's own mint or ticker decides.
 * Asked only of `type: "protocol"` rows; a wallet token is asked through `isRemovedFromSafetyBuffer`.
 */
export function isProtocolPositionRemovedFromSafetyBuffer(position: {
  mint?: string | null;
  symbol?: string | null;
  legs?: ReadonlyArray<{ mint: string; side?: "long" | "debt" }> | null;
}): boolean {
  const held = (position.legs ?? []).filter((l) => l.side !== "debt");
  if (held.length > 0) return held.every((l) => isRemovedFromSafetyBuffer({ mint: l.mint }));
  return isRemovedFromSafetyBuffer({ mint: position.mint, symbol: position.symbol });
}

export function validateSafetyBufferAssetsAmendment(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = SAFETY_BUFFER_ASSETS_AMENDMENT_RECORD;
  if (!SAFETY_BUFFER_ASSETS_APPROVER_AUTHORIZATION.authorized) errors.push("approver not authorized for product_approver");
  if (r.approverId !== "ws_product_owner") errors.push("amendment must be attributed to ws_product_owner");
  if (r.authoredByAutomatedAgent !== false || r.isAutomatedConclusion !== false || r.approverActorKind !== "human") errors.push("must not be an automated conclusion");
  if (r.productOwnerWords.length !== 1 || r.productOwnerWords[0].answer !== "Remove now" || r.optionChosen !== r.productOwnerWords[0].answer) errors.push("the owner's answer must be recorded verbatim");
  if (!r.productOwnerWords[0].question.includes("keep until each is reviewed, remove now, or keep regardless")) errors.push("the question must be recorded as it was put");
  if (!r.amendedAt.startsWith("2026-12-22")) errors.push("the decision date drifted");
  if (r.reasonStatus !== "token_rubric_proposal_not_a_finished_review") errors.push("the reason must stay marked as a proposal");
  if (r.removed.length !== 2) errors.push("exactly USDT and USDH are removed");
  for (const t of r.removed) {
    // Each removed token is the registry's own token of that ticker — the record names real, approved mints.
    if (TOKEN_REGISTRY[t.mint]?.symbol !== t.symbol) errors.push(`${t.symbol} is not the registry token at its recorded mint`);
    if (!isRemovedFromSafetyBuffer({ mint: t.mint, symbol: t.symbol })) errors.push(`${t.symbol} is not removed`);
  }
  // USDC is untouched.
  if (TOKEN_REGISTRY[USDC_MINT]?.symbol !== "USDC" || isRemovedFromSafetyBuffer({ mint: USDC_MINT, symbol: "USDC" })) errors.push("USDC must not be removed");
  if (r.amendedTexts.length !== 3 || r.amendedTexts.some((t) => t.text.trim().length === 0)) errors.push("the amended texts must be quoted");
  // The 2026-12-23 follow-ups: both answers in his words, dated, in the order given.
  if (r.recordVersion !== "1.1.0" || !r.extendedAt.startsWith("2026-12-23")) errors.push("the 2026-12-23 extension must be versioned and dated");
  if (r.followUps.length !== 2 || r.followUps[0].answer !== "Agree" || r.followUps[1].answer !== "Count USDC only" ||
    r.followUps.some((f) => f.askedOn !== "2026-12-23" || f.question.trim().length === 0)) errors.push("the two follow-up answers must be recorded verbatim");
  // Follow-up 1: only a position held in nothing but USDT / USDH is removed.
  const [usdt, usdh] = r.removed;
  if (!isProtocolPositionRemovedFromSafetyBuffer({ mint: usdt.mint, symbol: usdt.symbol, legs: [{ mint: usdt.mint, side: "long" }] }) ||
    !isProtocolPositionRemovedFromSafetyBuffer({ mint: usdh.mint, symbol: usdh.symbol }) ||
    isProtocolPositionRemovedFromSafetyBuffer({ mint: USDC_MINT, symbol: "USDC", legs: [{ mint: USDC_MINT, side: "long" }] }) ||
    isProtocolPositionRemovedFromSafetyBuffer({ symbol: "USDT-USDC", legs: [{ mint: usdt.mint, side: "long" }, { mint: USDC_MINT, side: "long" }] }) ||
    isProtocolPositionRemovedFromSafetyBuffer({})) errors.push("only a protocol position held in nothing but USDT or USDH is removed");
  return { valid: errors.length === 0, errors };
}

export const SAFETY_BUFFER_ASSETS_AMENDMENT_VALIDATION = validateSafetyBufferAssetsAmendment();
