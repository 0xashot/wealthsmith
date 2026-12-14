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
 */
export const HUBBLE_DECISION_ID = "hubble_decision_v1" as const;

export const HUBBLE_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-14",
  ownerWords: "good",
  scope: "reading_fixes_only" as const,
  inAppActions: [] as readonly string[],
  exitCard: false,
  smithAiSuggests: false,
  vetting: "not_assessed" as const,
  rowShows: ["zero_debt_loans", "borrow_rate_as_cost", "manage_link"] as const,
  borrowRatePlacement: "debt_line" as const,
  ignoresDust: ["FTT", "SRM", "Sollet BTC"] as const,
  knownGaps: ["valued_loan_booked_as_liability_and_stable_in_engine_accounting"] as const,
  /** The borrowing program and the main market's fee as measured (annual basis points). */
  program: "HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T",
  measured: { mainMarketStabilityFeeBps: 1500, measuredAt: "2026-12-14", unit: "annual_basis_points" as const },
} as const;
