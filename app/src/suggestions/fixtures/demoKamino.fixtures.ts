/**
 * demoKamino.fixtures — Demo Mode's Kamino works like the real app's; only the final button differs (Ashot, 2026-12-06:
 * "in demo mode we should always have the same functionality. The only difference is that the final button for
 * sending transaction is disabled with a tooltip on it"). Held here:
 *
 *   DK-1  the demo "Earn Yield on USDC" card opens the SAME in-app deposit review as the real card, from its own figures;
 *   DK-2  the demo Kamino USDC row is the real Portfolio's Kamino row (Deposit / Withdraw); other rows are untouched;
 *   DK-3  the demo step's pretend terms: exactly what was asked, no account to open, never expiring, no transaction;
 *   DK-4  wiring: Demo Mode never fetches a plan, Approve (card) / Deposit-Withdraw (row) are disabled with the tooltip,
 *         and both demo pages use the shared rail in `demo` and the shared Yield Strategies table.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { buildDemoContributionRail, DEMO_GOAL } from "../demoContributionScenario";
import { demoWalletPositions } from "../../state/demoWalletPositions";
import { withDemoLeftOutCleanup } from "../../tokenCleanup/demoLeftOutCleanup";
import { asDemoKaminoUsdcRow, demoLendPlan, withDemoKaminoLendReview } from "../lendExecution/demoKaminoDeposit";
import { kaminoWithdrawableRaw } from "../lendExecution/lendExecutionContracts";
import { LEND_CARD_REVIEW_LABEL, lendConfirmDemoDisabled } from "../../state/approvedCopy";

export function runDemoKaminoFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const src = (p: string) => readFileSync(join(root, p), "utf8");

  const base = withDemoLeftOutCleanup(buildDemoContributionRail(DEMO_GOAL, demoWalletPositions), demoWalletPositions);
  const rail = withDemoKaminoLendReview(base);

  add("DK-1: the demo Kamino card opens the in-app deposit review, from the card's own figures", (() => {
    const card = rail.cards.find((c) => base.stableYieldReviewById[c.id]?.protocolName === "Kamino");
    if (!card) return false;
    const sy = base.stableYieldReviewById[card.id];
    const lr = rail.lendReviewById?.[card.id];
    return lr != null && lr.kind === "deposit" && lr.amountRaw === (BigInt(sy.amountCents) * 10_000n).toString() &&
      lr.apyText === "~5.15%" && lr.fromBufferRaw === "2100000000" && lr.staysInWalletRaw === "900000000" && lr.handoff == null &&
      card.cta?.label === LEND_CARD_REVIEW_LABEL && rail.demoAboveBufferRaw === "500000000" &&
      // Every other card is exactly as it was.
      rail.cards.filter((c) => c.id !== card.id).every((c) => base.cards.some((b) => b === c));
  })(), "card");

  add("DK-2: the demo Kamino USDC row is the real Kamino row (Deposit / Withdraw); the SOL lend row is untouched", (() => {
    const rows = demoWalletPositions.filter((p) => p.source === "kamino").map(asDemoKaminoUsdcRow);
    const usdc = rows.find((p) => p.mint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    const sol = rows.find((p) => p.symbol === "SOL");
    return usdc != null && kaminoWithdrawableRaw(usdc) === "2000000000" && sol != null && sol.candidateId == null && kaminoWithdrawableRaw(sol) === null &&
      // The demo holdings themselves are not changed (the engine reads them).
      demoWalletPositions.every((p) => p.candidateId == null);
  })(), "row");

  add("DK-3: the demo step's terms — exactly what was asked, no account to open, never expiring, no transaction", (() => {
    const now = Date.parse("2026-12-06T10:00:00Z");
    const d = demoLendPlan("deposit", "2600000000", { nowMs: now });
    const w = demoLendPlan("withdraw", "300000000", { nowMs: now });
    const all = demoLendPlan("withdraw", "all", { approxAllRaw: "2000000000", nowMs: now });
    return d.terms.amountRaw === "2600000000" && d.terms.amountTokens === "2600" && d.verification.simulatedAssetDeltaRaw === "-2600000000" &&
      d.terms.firstTimeSetup === false && d.terms.accountRentLamports === "0" && d.unsignedTransaction === "" &&
      Date.parse(d.expiresAt) - now >= 3600_000 &&
      w.verification.simulatedAssetDeltaRaw === "300000000" && all.terms.withdrawAll === true && all.terms.amountRaw === "2000000000";
  })(), "plan");

  add("DK-4: wiring — no plan is fetched in Demo Mode, the final button is disabled with the tooltip, both demo pages use the shared parts", (() => {
    const flow = src("components/lend/LendFlowSection.tsx");
    const section = src("components/lend/LendExecutionSection.tsx");
    const sheet = src("components/lend/LendConfirmSheet.tsx");
    const dash = src("pages/DemoDashboardPage.tsx");
    const port = src("pages/DemoPortfolioPage.tsx");
    // The demo branch answers BEFORE the wallet / fetch path, and the demo plan never ages out.
    const demoAt = flow.indexOf("if (demo) {");
    const fetchAt = flow.indexOf("void planFetcher(");
    return demoAt > 0 && fetchAt > demoAt && /resolution: \{ ok: true, plan: demoLendPlan\(kind, amountRaw,/.test(flow) &&
      /if \(frozen \|\| demo \|\| state\.phase !== "ready" \|\| state\.plan == null\) return;\s*const ms = /.test(flow) &&
      /if \(frozen \|\| demo \|\| sendingRef\.current/.test(flow) &&
      /if \(demo && direct && entry === "continue"\) \{/.test(section) && /\{lendConfirmDemoDisabled\(kind\)\}/.test(section) &&
      /\{ready && demo && \(/.test(sheet) && /\{lendConfirmDemoDisabled\(kind\)\}/.test(sheet) &&
      lendConfirmDemoDisabled("deposit") === "Demo Mode uses a sample portfolio. Connect your wallet to make a real deposit." &&
      lendConfirmDemoDisabled("withdraw") === "Demo Mode uses a sample portfolio. Connect your wallet to make a real withdrawal." &&
      /withDemoKaminoLendReview\(withDemoLeftOutCleanup\(demoContributionRail, demoWalletPositions\)\)/.test(dash) && /\n\s*demo\n\s*\/>/.test(dash) &&
      /<PortfolioYieldStrategies[\s\S]{0,400}demo\n\s*\/>/.test(port) && /getProtocolPositions\(demoWalletPositions\)\.map\(asDemoKaminoUsdcRow\)/.test(port) &&
      /rail=\{\{ \.\.\.demoRail, swapQuoteFetcher: demoSwapQuoteFetcher \}\}[\s\S]{0,120}demo\n\s*\/>/.test(port);
  })(), "wiring");

  return checks;
}
