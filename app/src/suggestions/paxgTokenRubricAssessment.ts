/**
 * paxgTokenRubricAssessment — the review of PAXG (PAX Gold on Solana) under the 6-part TOKEN rubric, for Trust → Vetting.
 *
 * TWO DIFFERENT THINGS ARE RECORDED HERE, and neither replaces the other:
 *   1. THE REVIEW'S RESULT: 4.80, under the pass mark of 7 and under the keys floor of 5. Proposed by an AI from the
 *      evidence; the owner approved the scores on 2026-12-28.
 *   2. THE OWNER'S RULING: PAXG passed "as the most reliable one on Solana". It is his decision, not the score's.
 *
 * Evidence: wealthsmith-port/tools/token-reviews-2026-12-22-gold/ (review_PAXG.md, check.md, rows_final.json), with the keys,
 * programs, frozen accounts, supply, pools and quotes read again on 2026-12-28 (refresh-2026-12-28/): same scores.
 * KPMG's report as of 2026-11-30 (signed 2026-12-21) was read on 2026-12-28: 448,141 tokens, 448,142 ounces, 4,435 of them on
 * Solana, this mint named, opinion unqualified (refresh-2026-12-28/kpmg-2026-11/).
 * Not read again: the audits and build checks, the OCC list and the price history (to 2026-12-21).
 * The average did not choose PAXG: of the six reviewed, VNXAU (5.65), GLDx (4.90) and GOLD (4.90) scored higher. PAXG has
 * the best backing score (8; the others 6 or less).
 * Shown only while the gold class is on (state/vettingState.visibleVettingRows).
 */
import { APPROVED_GOLD_MINT } from "../wallet/goldClass";

export const PAXG_TOKEN_ASSESSMENT = {
  mint: APPROVED_GOLD_MINT,
  vettedOn: "Dec 28, 2026",
  scores: {
    backing: { score: 8, weight: 25 },
    keys: { score: 3, weight: 20 },
    selling: { score: 5, weight: 20 },
    price_tracking: { score: 3, weight: 10 },
    code: { score: 3, weight: 10 },
    record: { score: 4, weight: 15 },
  } as Readonly<Record<string, { score: number; weight: number }>>,
  weightedPoints: 480,
  aggregate: 4.8,
  passMark: 7,
  floors: { backing: 6, keys: 5 },
  meetsPassMark: false,
  /** The main text: his, word for word (2026-12-28, "update the text, to:"). The part scores and part texts: "yes, download the November report, scores and texts ok" (2026-12-28). */
  mainTextApprovedByOwner: true,
  partScoresAndTextsApprovedByOwner: true,
  /** Older records in wallet/goldClass.ts that this one answers; they stay as written. */
  answers: [
    "\"The Vetting row\", listed as not decided on 2026-12-22 and 2026-12-23: built, text and scores approved 2026-12-28.",
    "COUNTED_RWA_RECORD, \"the Vetting page is unchanged\": still true for GLDx and XAUt0, which have no row.",
    "The opt-in screen still does not list Paxos's powers; only the Vetting page does.",
  ],
  ruling: {
    decidedByRole: "ws_product_owner" as const,
    result: "passed" as const,
    ownerWords: [
      { at: "2026-12-22", words: "Yes. It's passed in comparison with other golds" },
      { at: "2026-12-23", words: "Passed as the most reliable one on Solana" },
      { at: "2026-12-28", words: "for d21. let;s already add Paxg vetting details" },
      { at: "2026-12-28", words: "yes, download the November report, scores and texts ok" },
    ],
  },
} as const;
