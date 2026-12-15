/**
 * hubbleDecision — a product decision, recorded: WHAT the app does with a Hubble position.
 *
 * THE DECISION (Ashot Gyulzatyan, product owner, 2026-12-14: "good", on the sprint plan's recommendations; "start on
 * hubble").
 *   1. READING FIXES ONLY this sprint — no in-app actions, no exit card, no Smith AI suggestion. Hubble is dormant
 *      but not wound down (about 325 loans exist, about $190 of debt each; the team now runs Kamino); an exit lane
 *      is built only if a WealthSmith wallet is found holding a loan.
 *   2. The row tells the truth (wallet/hubble.ts):
 *        - a loan with no debt left but collateral still deposited is shown (it was dropped);
 *        - more collateral is valued; collateral with no usable price keeps the value at "—", never understated;
 *        - the loan's borrow rate is shown as a COST, read live from its market. This CORRECTS the earlier note
 *          that USDH borrowing is interest-free: the main market charges 1500 basis points a year, added hourly
 *          (measured on chain 2026-12-14: 0.7485 USDH an hour on 43,716 USDH of debt = 15.0% a year).
 *   3. The row offers "Manage" → Hubble's own app, where Repay and Withdraw still work.
 *      AMENDED 2026-12-14 (Ashot): the rate sits on the grey debt line under the collateral ("190.5 USDH debt · 15% a
 *      year"), not in the APY column (a loan earns nothing: APY "—"), with no info icon. Two-token collateral is named
 *      like a pool ("SOL/mSOL") and shows both logos. Dust of FTT, SRM and Sollet BTC below HUBBLE_IGNORABLE_DUST
 *      (hubble.ts) is named in the text but left out of the value ("ignore the dust").
 *   KNOWN GAP (not changed, recorded 2026-12-14): for a valued loan the suggestion engine's asset accounting books
 *      the loan's net value (collateral minus debt) as a liability, and the allocation counts it as USDH (stable).
 *      Pre-existing; changing it moves Rebalance and Trim figures for loan holders, so it needs its own decision.
 *   4. NO VETTING RUBRIC is written: Hubble is not assessed, and under the rule of 2026-12-01 an unassessed protocol
 *      is never suggested and never added to. The stability pool and staked HBB are not read (no holder known).
 *
 * AMENDED 2026-12-15 (Ashot, in chat: "start building repay, withdraw and exit card"). This lifts point 1 for the
 *   EXIT DIRECTION ONLY — the rule of 2026-12-01 still forbids adding to or borrowing on Hubble:
 *   - IN-APP ACTIONS on any Hubble loan the reader finds (all three markets): REPAY (USDH, with Max = the whole debt
 *     plus a small buffer, because the debt grows hourly and the program caps an over-repay at the debt; any USDH the
 *     wallet lacks is converted from its USDC 1:1 through Hubble's own swap module, the PSM, in the same transaction)
 *     and WITHDRAW (v1: ALL deposited collateral, every token, in one transaction, only when the debt is 0 — greyed
 *     with a reason while debt remains). Built in suggestions/hubbleExecution + server/hubbleExecution; the server
 *     never signs; its own switch HUBBLE_EXECUTION_ENABLED, off by default.
 *   - AN EXIT CARD on the Smith AI rail, one per loan: with debt, "close the loan" (convert any shortfall + repay all +
 *     withdraw all, one transaction); collateral only, withdraw all. Smith AI suggests the EXIT only, never Hubble.
 *   - Manage (Hubble's own app) stays on the row, beside the new actions, for anything v1 does not do (a partial
 *     withdrawal while in debt).
 *   - Still NOT ASSESSED: the card says "Not reviewed" (Hubble has no score), never a rating.
 *     AMENDED 2026-12-15 (below): superseded — Hubble is now assessed, 4.05, not passed.
 *
 * AMENDED 2026-12-15 (Ashot, in chat: "show 4.05, wording approved"). Point 4 and the "Still NOT ASSESSED" bullet are
 *   superseded: Hubble's USDH borrowing has a rubric V1 review (hubbleRubricV1Assessment): 4.05 / 10, NOT PASSED. The
 *   two audit blockers apply, but the Vetting row SHOWS the score (the Jupiter Lend precedent), not a blocked state.
 *   The exit card's Safety review fact shows "4.05 / 10" · "Not passed" with the approved tooltip, never "Not reviewed".
 *   Not passed keeps the rule of 2026-12-01: never suggested, never added to; Smith AI suggests the exit only.
 */
import { HUBBLE_RUBRIC_V1_ASSESSMENT_ID } from "./hubbleRubricV1Assessment";

export const HUBBLE_DECISION_ID = "hubble_decision_v1" as const;

export const HUBBLE_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-14",
  ownerWords: "good",
  /** AMENDED 2026-12-15: was "reading_fixes_only" with no actions, no card, no suggestion (2026-12-14). */
  scope: "exit_actions" as const,
  inAppActions: ["repay", "withdraw"] as readonly string[],
  /** The exit card — one per loan; with debt it closes the loan (repay all + withdraw all), otherwise withdraws all. */
  /* AMENDED 2026-12-15 ("show 4.05, wording approved"): safetyFact was "not_reviewed"; now the score, not passed. */
  exitCard: { enabled: true, perLoan: true, endsIn: ["close_loan", "withdraw_all"] as const, safetyFact: "score_not_passed" as const, amendedAt: "2026-12-15" },
  /** AMENDED 2026-12-15: true for the EXIT CARD ONLY — Smith AI suggests leaving Hubble, never adding to it. */
  smithAiSuggests: true,
  /** v1 limits: withdraw takes every token and only with no debt; repay converts a USDH shortfall from USDC via the PSM. */
  actionRules: { withdrawAllOnly: true, withdrawRequiresNoDebt: true, repayShortfallFrom: "usdc_via_psm" as const, switch: "HUBBLE_EXECUTION_ENABLED" as const, amendedAt: "2026-12-15" },
  amendedAt: "2026-12-15",
  amendedOwnerWords: "start building repay, withdraw and exit card",
  /** AMENDED 2026-12-15 (Ashot: "show 4.05, wording approved"): was "not_assessed" (2026-12-14). 4.05, not passed. */
  vetting: HUBBLE_RUBRIC_V1_ASSESSMENT_ID,
  rowShows: ["zero_debt_loans", "borrow_rate_as_cost", "manage_link"] as const,
  borrowRatePlacement: "debt_line" as const,
  ignoresDust: ["FTT", "SRM", "Sollet BTC"] as const,
  knownGaps: ["valued_loan_booked_as_liability_and_stable_in_engine_accounting"] as const,
  /** The borrowing program and the main market's fee as measured (annual basis points). */
  program: "HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T",
  measured: { mainMarketStabilityFeeBps: 1500, measuredAt: "2026-12-14", unit: "annual_basis_points" as const },
} as const;
