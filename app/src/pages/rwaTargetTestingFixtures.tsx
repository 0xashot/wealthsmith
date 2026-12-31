/**
 * rwaTargetTestingFixtures — the Dashboard card "Current vs Recommended Allocation" in every RWA-target state, for the
 * internal /testing gallery ("RWA Target" tab; open directly with /testing?tab=rwa_target).
 *
 * THE GOLD CLASS WAS OFF IN THE PRODUCT UNTIL 2026-12-30 (it is on since). Each case renders the REAL DashboardBody, fed a sample wallet the way Demo Mode
 * is, inside `withGoldClass(true, …)` — the scope wallet/goldClass.ts provides for fixtures and the internal testing
 * pages, and the same way the Portfolio testing page previews the gold slice. The body's own function is called inside
 * that scope, so its card arithmetic reads the gold class as on for this one synchronous pass and for nothing else;
 * the product's switch is never changed.
 *
 * ONLY WHILE NO WALLET IS CONNECTED (review 2026-12-23). The body's own live hooks run inside that same scope (rules of
 * hooks — in Demo their output is thrown away, but they still run). With a wallet connected they would read THAT wallet
 * with the gold class forced on, and the rail hook could save a contribution-period record for it worked out that
 * way. So with a wallet connected nothing is drawn and a line says why. With none connected the live read is an empty
 * wallet: nothing is read and nothing is saved.
 *
 * Under each card: the suggestions the real engine gives on that wallet (text only — nothing here can be opened or
 * signed). The gold sale's own switch is off in these cases, so "RWA at 10% or more" shows no gold card here; the sale's
 * states are cases 22 to 27.
 */
import { useContext, type ReactNode } from "react";
import DashboardBody from "../components/DashboardBody";
import { LendExecutionSeamContext } from "../components/lend/lendExecutionSeam";
import { useLendWallet } from "../components/lend/useLendWallet";
import { withGoldClass } from "../wallet/goldClass";
import { withGoldSaleSuggestion } from "../suggestions/swapQuote/goldSaleSwapRule";
import { RWA_GALLERY_PRICED_AS_OF, RWA_GALLERY_SCENARIOS, runRwaGalleryRail, type RwaGalleryScenario } from "./rwaTargetTestingScenarios";
import { RWA_PLAN_GALLERY_CASES } from "./rwaPlanTestingFixtures";
import { RWA_SALE_GALLERY_CASES } from "./rwaSaleTestingFixtures";
import { RWA_OPT_IN_GALLERY_CASES } from "./rwaOptInTestingFixtures";
import "../styles/dashboard.css";

interface Case {
  key: string;
  label: string;
  when: string;
  node: ReactNode;
}

/** Review figure as the review modal prints it: one decimal, dropped when whole. */
const pct1 = (n: number) => { const r = Math.round(n * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };

/** Internal testing page text (not product copy): shown in place of every case while a wallet is connected. */
const WALLET_CONNECTED_NOTE = "Disconnect your wallet to view this preview. It draws the Dashboard with the gold class on, and must never read a connected wallet that way.";

/** The guard: the same wallet the rail hook would key its saved record by. With one present, no body is drawn. */
function RwaDashboard({ scenario }: { scenario: RwaGalleryScenario }) {
  const { sessionPublicKey } = useLendWallet(useContext(LendExecutionSeamContext));
  if (sessionPublicKey) return <p className="testing-page__cell-label">{WALLET_CONNECTED_NOTE}</p>;
  return <RwaDashboardPreview scenario={scenario} />;
}

function RwaDashboardPreview({ scenario }: { scenario: RwaGalleryScenario }) {
  const rail = runRwaGalleryRail(scenario);
  const rebalance = rail.cards.find((c) => c.id === "rebalance_to_plan");
  const reviewRows = rebalance ? rail.reviewDetailsById?.[rebalance.id]?.metrics ?? [] : [];
  // The body's own function, called inside the gold-class scope (see the header). Its hooks run as this component's.
  // The sale's switch forced off, as when these cases were drawn (it is on in the product since 2026-12-30): no sale hover here.
  const body = withGoldClass(true, () => withGoldSaleSuggestion(false, () =>
    DashboardBody({
      goal: scenario.goal,
      demo: { positions: scenario.positions, pricedAsOf: RWA_GALLERY_PRICED_AS_OF, netContributionsUsd: 0, targetSummary: rail.targetSummary },
    }),
  ));
  return (
    <div className="dashboard__main">
      {body}
      <div className="card">
        <p className="testing-page__cell-label"><strong>Suggestions the engine gives on this wallet</strong></p>
        {rail.cards.length === 0 && <p className="testing-page__cell-label">None.</p>}
        {rail.cards.map((c) => (
          <p key={c.id} className="testing-page__cell-label">{c.title}: {c.description}</p>
        ))}
        {rail.rwaMeasurement && (
          <p className="testing-page__cell-label">
            Inside the engine (not shown to users): crypto and stables measured over the whole portfolio (RWA has {rail.rwaMeasurement.reached ? "reached" : rail.rwaMeasurement.goldPriced ? "not reached" : "no price, so it has not reached"} its target).
            {" "}Monthly plan may buy gold: {rail.rwaMeasurement.monthlyPlanMayBuyGold ? "yes" : "no"} (its PAXG part: cases 14 to 21).
            {" "}Gold sale indicated: {rail.rwaMeasurement.goldSaleIndicated ? "yes" : "no"}. Its card is behind its own switch, off here (cases 22 to 27).
          </p>
        )}
        {reviewRows.length > 0 && (
          <p className="testing-page__cell-label">
            Rebalance review rows: {reviewRows.map((m) => `${m.label} ${typeof m.value === "number" && m.kind === "allocation_pct" ? `${pct1(m.value)}%` : m.value}`).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}

/** The Dashboard cases (1 to 13), the monthly plan's PAXG part (stage 5, 14 to 21), the suggested gold sale (stage 6, 22 to 27), the Goal page's Investments card (28). */
export const RWA_TARGET_GALLERY_CASES: Case[] = [...RWA_GALLERY_SCENARIOS.map((scenario) => ({
  key: `rwa_${scenario.key}`,
  label: scenario.label,
  when: scenario.when,
  node: <RwaDashboard scenario={scenario} />,
})), ...RWA_PLAN_GALLERY_CASES, ...RWA_SALE_GALLERY_CASES, ...RWA_OPT_IN_GALLERY_CASES];
