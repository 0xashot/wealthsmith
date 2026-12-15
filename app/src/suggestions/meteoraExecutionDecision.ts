/**
 * meteoraExecutionDecision — a product decision, recorded: WHAT the app will let a user do with a Meteora liquidity
 * position, before any of it is built.
 *
 * THE DECISION (Ashot Gyulzatyan, product owner, 2026-12-11: "agree with recommendations", on the Meteora plan).
 *   1. Pool types — DLMM and DAMM v2: Add and Remove. DAMM v1 (the older pool type): Remove only.
 *   2. Add — only to a position the user already holds, keeping its price range: one token's amount is typed, the
 *      other follows from the range; outside the range only one token goes in. No new positions (choosing a range
 *      is too complex for someone new to crypto).
 *      ADD DETAILS (Ashot, 2026-12-12): DLMM spreads the new tokens EVENLY across the position's range (Meteora's "Spot");
 *      the most that may go in is SPARE funds only (USDC above the Safety Buffer, SOL less the 0.1 SOL reserve); the
 *      label is "Add"; it SHARES Withdraw's switch (METEORA_EXECUTION_ENABLED) — one switch per venue, as every lane —
 *      so it is pushed only after Ashot's real test on localhost. Built in meteoraAddContracts / meteoraAddVerification.
 *   3. The row's figure — "Fees earned" (the position's unclaimed fees, read on chain) instead of an APY. Meteora's
 *      API only reaches back 24 hours, and its "APY" compounds a single day of fees (1.3% in a day shown as 11,269%);
 *      no steady APY exists for an LP position. This AMENDS the rule that every live position shows an APY, for
 *      Meteora LP positions only.
 *      AMENDED 2026-12-15 (orcaExecutionDecision — Ashot, 2026-12-14 "good" on the sprint plan): no longer Meteora
 *      only. An Orca Whirlpool position's row shows "Fees earned" the same way (read on chain by orcaWhirlpools).
 *   4. An exit card, like the LST one: "Withdraw from Meteora" for a held position worth at least $50, ending in
 *      Remove 100%.
 *      AMENDED 2026-12-12 (Ashot, "agree with recommendations" on three questions): ONE CARD PER POSITION; ALL THREE pool
 *      types get it (the review scored DLMM and DAMM v1; the same operator and concerns apply to DAMM v2, so the card
 *      shows 5.83 as Meteora's liquidity-pool rating); its button goes STRAIGHT TO THE REVIEW of withdrawing everything
 *      (the server's 100% plan), with Keep (the Dismiss menu) beside it. Built in meteoraExitSuggestion.
 *
 * The rule of 2026-12-01 stands: Meteora did not pass vetting (5.83 — DLMM + DAMM v1, 2026-08-11), so actions exist
 * only for positions the user already holds, and Smith AI never suggests adding. DAMM v2 was not part of that review.
 *
 * Before any screen is built: a tiny real withdrawal from localhost and from the live domain, because Phantom blocked
 * the Kamino deposit on the live domain, and because a wide DLMM position can split into several transactions (one
 * Ledger approval each). The server builds and checks every transaction; it never signs. A switch keeps it off.
 */
export const METEORA_EXECUTION_DECISION_ID = "meteora_execution_decision_v1" as const;

export type MeteoraPoolType = "dlmm" | "damm_v2" | "damm_v1";
export type MeteoraAction = "add" | "remove";

export const METEORA_EXECUTION_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-11",
  ownerWords: "agree with recommendations",
  actions: { dlmm: ["add", "remove"], damm_v2: ["add", "remove"], damm_v1: ["remove"] } as Readonly<Record<MeteoraPoolType, readonly MeteoraAction[]>>,
  addToExistingPositionOnly: true,
  rowFigure: "fees_earned_unclaimed" as const,
  amendsLivePositionApyRule: true,
  add: { dlmmShape: "spot" as const, limits: "spare_funds_only" as const, label: "Add" as const, switch: "METEORA_EXECUTION_ENABLED" as const, decidedAt: "2026-12-12" },
  exitCard: { enabled: true, minUsd: 50, endsIn: "remove_all" as const, perPosition: true, poolTypes: ["dlmm", "damm_v2", "damm_v1"] as const, opensReviewDirectly: true, amendedAt: "2026-12-12" },
  /** The programs, confirmed executable on mainnet 2026-12-11. */
  programs: {
    dlmm: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
    damm_v2: "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
    damm_v1: "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB",
  } as Readonly<Record<MeteoraPoolType, string>>,
} as const;

/** PURE. Whether the decision allows this action on this pool type. */
export function meteoraActionAllowed(pool: MeteoraPoolType, action: MeteoraAction): boolean {
  return METEORA_EXECUTION_DECISION.actions[pool].includes(action);
}
