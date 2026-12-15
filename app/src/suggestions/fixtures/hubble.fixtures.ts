/**
 * hubble.fixtures — what a Hubble holder sees (hubbleDecision, 2026-12-14: reading fixes only).
 *   HBL-1 a loan with debt: a borrowed row — collateral legs add, the USDH debt subtracts; its borrow rate is a cost
 *         (annual basis points → percent), never an APY
 *   HBL-2 a loan with NO debt but collateral left is kept, as a plain collateral row (not a liability, no rate)
 *   HBL-3 only collateral with a usable price is valued; anything else — and collateral the SDK does not know —
 *         makes the row unpriceable ("—"), never a value that leaves collateral out
 *   HBL-4 a loan with nothing in it is no row; a fee that could not be read is null, never zero
 *   HBL-5 classification: a debt row is the liability class; a no-debt row is an ordinary protocol asset, never an
 *         LP or a stablecoin position
 *   HBL-6 wiring (the debt sits on a grey line under the collateral): the reader keeps no-debt loans and reads the fee from the loan's own market; the cost sits on the
 *         grey debt line (APY stays "—") and is never fed to Est. Earnings; the row links to Hubble's app
 *   HBL-8 collateral the SDK does not know, on its own, reads "1 unrecognised token" (never a row called "+1 more");
 *         a closed loan with only lamport-level leftovers is no row; tiny amounts read "<0.0001", never "0"; one
 *         number format in every locale
 *   HBL-9 Hubble collateral is never Safety Buffer capital, never SOL the plan counts, never a "Review Yield Positions"
 *         card; an unvalued Hubble row is a holding (it flags the value as unresolved) and sits with lending, not pools
 *   HBL-10 dust of FTT, SRM and Sollet BTC is named in the text but never blocks the value
 *   HBL-7 the decision is recorded: reading fixes only, no actions, no card, not assessed
 *         AMENDED 2026-12-15 (Ashot: "start building repay, withdraw and exit card"): exit actions — Repay and Withdraw,
 *         an exit card, Smith AI suggests the exit only; still not assessed; Manage stays
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import type { WalletPosition } from "../../wallet/walletPosition";
import { HUBBLE_MANAGE_URL, hubbleLoanToPosition, type HubbleLoanFacts } from "../../wallet/hubble";
import { classifyPositionClass } from "../../wallet/portfolioCompleteness";
import { manageUrlFor } from "../../components/deployTable";
import { HUBBLE_DECISION } from "../hubbleDecision";
import { borrowCostText } from "../../state/approvedCopy";
import { computeSafetyBufferCoverage } from "../../wallet/safetyBufferCoverage";
import { deriveSolEconomicExposureUsd } from "../contributionPortfolioAdapter";
import { assessPositionCompleteness } from "../../wallet/portfolioCompleteness";
import { yieldRowGroup } from "../../components/yieldPositionActions";

export function runHubbleFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const SOL = "So11111111111111111111111111111111111111112";
  const MSOL = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So";
  const USDH = "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX";
  const loan = (over: Partial<HubbleLoanFacts>): HubbleLoanFacts => ({ id: "hubble-loan-A", debtUsdh: 0, base: {}, extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500, ...over });

  const debt = hubbleLoanToPosition(loan({ debtUsdh: 190.5, base: { sol: 2, msol: 1.5 } }));
  add("HBL-1: a loan with debt is a borrowed row — collateral adds, USDH debt subtracts; the borrow rate is a cost, not an APY",
    debt != null && debt.side === "borrowed" && debt.symbol === "USDH" && debt.name === "Hubble Loan" && debt.source === "hubble"
      && debt.amount === "2 SOL + 1.5 mSOL" && debt.amountNote === "190.5 USDH debt"
      && JSON.stringify(debt.legs) === JSON.stringify([{ mint: SOL, uiAmount: 2, side: "long" }, { mint: MSOL, uiAmount: 1.5, side: "long" }, { mint: USDH, uiAmount: 190.5, side: "debt" }])
      && debt.borrowRatePct === 15 && debt.apy === null && debt.valueUsd === null
      && debt.icon === "assets/icons/token/usdh.png"
      && hubbleLoanToPosition(loan({ debtUsdh: 10, base: { sol: 1 }, stabilityFeeBps: 25 }))?.borrowRatePct === 0.25
      && hubbleLoanToPosition(loan({ debtUsdh: 10, base: { sol: 1 }, stabilityFeeBps: 0 }))?.borrowRatePct === 0,
    JSON.stringify(debt));

  const repaid = hubbleLoanToPosition(loan({ base: { sol: 3 } }));
  const repaidTwo = hubbleLoanToPosition(loan({ base: { sol: 3, msol: 1 } }));
  add("HBL-2: a loan with no debt but collateral left is kept — a collateral row, not a liability, with no rate",
    repaid != null && repaid.side === undefined && repaid.symbol === "SOL" && repaid.name === "Hubble Collateral" && repaid.amount === "3 SOL" && repaid.amountNote === "No debt"
      && JSON.stringify(repaid.legs) === JSON.stringify([{ mint: SOL, uiAmount: 3, side: "long" }])
      && repaid.borrowRatePct === undefined && repaid.apy === null
      && repaid.icon === "assets/icons/token/sol.svg" && repaidTwo?.icon === undefined
      && hubbleLoanToPosition(loan({ base: { sol: 1, msol: 1, eth: 1 } }))?.symbol === "Collateral"
      && repaidTwo?.symbol === "SOL/mSOL" && repaidTwo.amount === "3 SOL + 1 mSOL" && repaidTwo.legs?.length === 2,
    JSON.stringify(repaid));

  const mints = (p: ReturnType<typeof hubbleLoanToPosition>) => (p?.legs ?? []).filter((l) => l.side !== "debt").map((l) => l.mint);
  const priced = hubbleLoanToPosition(loan({ debtUsdh: 5, base: { sol: 1, msol: 1, eth: 0.1, ray: 20 }, extras: [{ tokenId: 8, amount: 2 }, { tokenId: 7, amount: 4 }] }));
  const thin = hubbleLoanToPosition(loan({ debtUsdh: 5, base: { btc: 0.01, srm: 30, ftt: 4 }, extras: [{ tokenId: 11, amount: 3 }, { tokenId: 23, amount: 100 }] }));
  const unknown = hubbleLoanToPosition(loan({ debtUsdh: 2, unknownCollateralCount: 1 }));
  add("HBL-3: SOL, mSOL, ETH, RAY, stSOL and daoSOL are valued; thin or unpriced collateral and collateral the SDK does not know are unpriceable",
    mints(priced).every((m) => m !== "UNPRICEABLE") && mints(priced).length === 6
      && priced?.amount === "1 SOL + 1 mSOL + 0.1 ETH + 20 RAY + 2 stSOL + 4 daoSOL" && priced.amountNote === "5 USDH debt"
      && mints(thin).length === 5 && mints(thin).every((m) => m === "UNPRICEABLE")
      && thin?.amount === "0.01 BTC + 30 SRM + 4 FTT + 3 LDO + 100 kUSDH-USDC"
      // A loan whose only collateral is unknown to the SDK used to be a debt-only row worth MINUS its debt.
      && JSON.stringify(mints(unknown)) === JSON.stringify(["UNPRICEABLE"]) && unknown?.amount === "1 unrecognised token" && unknown.amountNote === "2 USDH debt",
    JSON.stringify({ priced: priced?.amount, thin: thin?.amount, unknown: unknown?.amount }));

  const empty = hubbleLoanToPosition(loan({}));
  const noFee = hubbleLoanToPosition(loan({ debtUsdh: 1, base: { sol: 1 }, stabilityFeeBps: null }));
  const badFee = hubbleLoanToPosition(loan({ debtUsdh: 1, base: { sol: 1 }, stabilityFeeBps: Number.NaN }));
  add("HBL-4: an empty loan is no row; a fee that could not be read is null, never zero",
    empty === null && noFee?.borrowRatePct === null && badFee?.borrowRatePct === null,
    JSON.stringify({ empty, noFee: noFee?.borrowRatePct, badFee: badFee?.borrowRatePct }));

  add("HBL-5: a debt row is the liability class; a no-debt row is an ordinary protocol asset (never an LP, never a stablecoin position)",
    debt != null && classifyPositionClass(debt) === "hubble_debt"
      && repaid != null && classifyPositionClass(repaid) === "protocol_other"
      && repaidTwo != null && classifyPositionClass(repaidTwo) === "protocol_other",
    `${debt && classifyPositionClass(debt)} / ${repaid && classifyPositionClass(repaid)} / ${repaidTwo && classifyPositionClass(repaidTwo)}`);

  const reader = readFileSync(`${process.cwd()}/src/wallet/hubble.ts`, "utf8");
  const table = readFileSync(`${process.cwd()}/src/components/EarningAssetsCard.tsx`, "utf8");
  add("HBL-6: the reader keeps no-debt loans and reads the fee from the loan's market; the table shows the cost and never earns from it; Manage → Hubble",
    !reader.includes("if (!(debt > 0)) return;") && reader.includes("hubble.getUserMetadatas(") && reader.includes("calculateTotalDebt(meta, market)")
      && reader.includes("stabilityFeeBps: feeBps == null ? null : num(feeBps)")
      && table.includes('<span className="portfolio-table__amount-note">')
      && table.includes("`${p.amountNote} · ${borrowCostText(p.borrowRatePct)}`") && !table.includes("BORROW_COST_INFO") && !table.includes('typeof p.borrowRatePct === "number" ? (')
      && /function estimateYearlyUsd[\s\S]{0,160}typeof p\.apy !== "number"/.test(table) && !/estimateYearlyUsd[\s\S]{0,300}borrowRatePct/.test(table)
      && borrowCostText(15) === "15% a year" && borrowCostText(0.25) === "0.25% a year"
      && debt != null && manageUrlFor(debt) === HUBBLE_MANAGE_URL && repaid != null && manageUrlFor(repaid) === HUBBLE_MANAGE_URL
      && HUBBLE_MANAGE_URL === "https://app.hubbleprotocol.io/borrow",
    "wiring");

  const unknownOnly = hubbleLoanToPosition(loan({ unknownCollateralCount: 1 }));
  const unknownTwo = hubbleLoanToPosition(loan({ unknownCollateralCount: 2, debtUsdh: 3 }));
  const dustOnly = hubbleLoanToPosition(loan({ base: { msol: 1e-9, sol: 5.6e-8 } }));
  const dustDebt = hubbleLoanToPosition(loan({ debtUsdh: 0.00001, base: { sol: 1e-9 } }));
  const big = hubbleLoanToPosition(loan({ base: { ray: 1234.5 } }));
  add("HBL-8: unknown collateral alone reads \"1 unrecognised token\"; lamport leftovers are no row; tiny amounts read \"<0.0001\"; one number format",
    unknownOnly?.symbol === "Collateral" && unknownOnly.amount === "1 unrecognised token"
      && unknownTwo?.amount === "2 unrecognised tokens"
      && dustOnly === null
      && dustDebt?.amount === "<0.0001 SOL" && dustDebt.amountNote === "<0.0001 USDH debt"
      && big?.symbol === "RAY" && big.amount === "1,234.5 RAY",
    JSON.stringify({ u: unknownOnly?.amount, d: dustOnly, dd: dustDebt?.amount, big: big?.amount }));

  const SOL_ROW: WalletPosition = { id: "native-sol", source: "wallet", type: "native", symbol: "SOL", amount: "1000000000", uiAmount: 1, decimals: 9, detection: "direct_wallet_balance", priceUsd: 140, valueUsd: 140 };
  const USDC_ROW: WalletPosition = { id: "usdc", source: "wallet", type: "token", symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "500000000", uiAmount: 500, decimals: 6, detection: "direct_wallet_balance", priceUsd: 1, valueUsd: 500 };
  const collateral30: WalletPosition = { ...(hubbleLoanToPosition(loan({ base: { sol: 30 } })) as WalletPosition), valueUsd: 4200 };
  const withoutHubble = computeSafetyBufferCoverage([SOL_ROW, USDC_ROW], 3000);
  const withHubble = computeSafetyBufferCoverage([SOL_ROW, USDC_ROW, collateral30], 3000);
  const unvalued = hubbleLoanToPosition(loan({ base: { btc: 0.5 } })) as WalletPosition;
  const unvaluedUnknown = hubbleLoanToPosition(loan({ unknownCollateralCount: 1 })) as WalletPosition;
  const po = readFileSync(`${process.cwd()}/src/suggestions/positionOptimizationAssessment.ts`, "utf8");
  add("HBL-9: Hubble collateral is not buffer capital, not plan SOL, not a review card; an unvalued row is a holding; it sits with lending",
    withHubble.coverageState === withoutHubble.coverageState && withHubble.unresolvedStableValueUsd === withoutHubble.unresolvedStableValueUsd
      && deriveSolEconomicExposureUsd([SOL_ROW, collateral30]) === 140
      && po.includes('if (p.source === "hubble" && p.side !== "borrowed") continue;')
      && assessPositionCompleteness(unvalued).valueState === "unresolved" && assessPositionCompleteness(unvaluedUnknown).valueState === "unresolved"
      && yieldRowGroup(collateral30) === 0 && debt != null && yieldRowGroup(debt) === 0 && repaidTwo != null && yieldRowGroup(repaidTwo) === 0,
    JSON.stringify({ with: withHubble.coverageState, without: withoutHubble.coverageState, sol: deriveSolEconomicExposureUsd([SOL_ROW, collateral30]) }));

  const ftt = hubbleLoanToPosition(loan({ debtUsdh: 3360.25, extras: [{ tokenId: 7, amount: 71.6458 }], base: { ftt: 0.017371 } }));
  const fttBig = hubbleLoanToPosition(loan({ debtUsdh: 10, base: { sol: 1, ftt: 1.2 } }));
  const btcDust = hubbleLoanToPosition(loan({ base: { sol: 5, btc: 0.000005 } }));
  const onlyDust = hubbleLoanToPosition(loan({ base: { ftt: 0.01 } }));
  add("HBL-10: FTT, SRM and Sollet BTC dust is named but left out of the value, name and icon; larger amounts stay unpriceable",
    ftt != null && ftt.amount === "0.0174 FTT + 71.6458 daoSOL" && (ftt.legs ?? []).every((l) => l.mint !== "UNPRICEABLE")
      && fttBig != null && (fttBig.legs ?? []).some((l) => l.mint === "UNPRICEABLE")
      && btcDust?.symbol === "SOL" && btcDust.icon === "assets/icons/token/sol.svg" && btcDust.legs?.length === 1 && btcDust.amount === "5 SOL + <0.0001 BTC"
      && onlyDust === null
      && HUBBLE_DECISION.ignoresDust.length === 3 && HUBBLE_DECISION.borrowRatePlacement === "debt_line",
    JSON.stringify({ ftt: ftt?.legs?.map((l) => l.mint.slice(0, 4)), btc: btcDust?.amount }));

  add("HBL-7: the decision is recorded — AMENDED 2026-12-15: reviewed, 4.05 not passed (was not assessed); AMENDED 2026-12-15: exit actions (Repay, Withdraw), an exit card, the exit suggested only",
    /* AMENDED 2026-12-15: was scope === "reading_fixes_only" && inAppActions.length === 0 && exitCard === false
       && smithAiSuggests === false (2026-12-14). Ashot, 2026-12-15: "start building repay, withdraw and exit card". */
    HUBBLE_DECISION.scope === "exit_actions" && JSON.stringify(HUBBLE_DECISION.inAppActions) === JSON.stringify(["repay", "withdraw"])
      /* AMENDED 2026-12-15 (Ashot: "show 4.05, wording approved"): was safetyFact === "not_reviewed". */
      && HUBBLE_DECISION.exitCard.enabled === true && HUBBLE_DECISION.exitCard.amendedAt === "2026-12-15" && HUBBLE_DECISION.exitCard.safetyFact === "score_not_passed"
      && HUBBLE_DECISION.smithAiSuggests === true && HUBBLE_DECISION.amendedAt === "2026-12-15"
      && HUBBLE_DECISION.actionRules.withdrawRequiresNoDebt === true && HUBBLE_DECISION.actionRules.switch === "HUBBLE_EXECUTION_ENABLED"
      && HUBBLE_DECISION.rowShows.includes("manage_link")
      /* AMENDED 2026-12-15 (Ashot: "show 4.05, wording approved"): was vetting === "not_assessed". */
      && HUBBLE_DECISION.vetting === "hubble_rubric_v1_assessment_2026_12_15" && HUBBLE_DECISION.decidedAt === "2026-12-14"
      && HUBBLE_DECISION.measured.mainMarketStabilityFeeBps === 1500,
    JSON.stringify(HUBBLE_DECISION.scope));
  return checks;
}
