/**
 * rwaSaleTestingFixtures — the suggested gold sale in every state (RWA target, stage 6), for the internal /testing gallery
 * tab "RWA Target" (/testing?tab=rwa_target), after the monthly-plan cases.
 *
 * Each case is the REAL rail on a sample wallet (rwaSaleTestingScenarios.ts), drawn with the product's own card and review.
 * The costs are made up. Nothing is quoted, saved, sent or signed, and no wallet is read here.
 */
import { useState, type ReactNode } from "react";
import SuggestionCard from "../components/SuggestionCard";
import SuggestionReviewModal from "../components/SuggestionReviewModal";
import { GOLD_SALE_SUGGESTION_ID } from "../suggestions/goldSaleSuggestion";
import { RWA_SALE_SCENARIOS, runRwaSaleRail, type RwaSaleScenario } from "./rwaSaleTestingScenarios";

function RwaSalePreview({ scenario }: { scenario: RwaSaleScenario }) {
  const [open, setOpen] = useState(false);
  const { rail, request, asked } = runRwaSaleRail(scenario);
  const shown = rail.cards.filter((c) => c.id === GOLD_SALE_SUGGESTION_ID || c.type === "rebalance_to_plan");
  const others = rail.cards.filter((c) => !shown.includes(c));
  const details = rail.reviewDetailsById[GOLD_SALE_SUGGESTION_ID];
  return (
    <div className="dashboard__main">
      {shown.map((c) => <SuggestionCard key={c.id} card={c} onReview={() => { if (c.id === GOLD_SALE_SUGGESTION_ID) setOpen(true); }} />)}
      <div className="card">
        <p className="testing-page__cell-label">Other cards on this wallet: {others.map((c) => c.title).join(" · ") || "none"}.</p>
        {request && (
          <p className="testing-page__cell-label">
            Inside the engine (not shown to users): amounts asked, in order: {asked.map((raw) => `$${Math.round((Number(raw) / 1e6) * request.priceUsd).toLocaleString("en-US")}`).join(", ")}. The costs are made up for this page.
          </p>
        )}
      </div>
      {open && details && <SuggestionReviewModal details={details} onClose={() => setOpen(false)} />}
    </div>
  );
}

export const RWA_SALE_GALLERY_CASES: Array<{ key: string; label: string; when: string; node: ReactNode }> = RWA_SALE_SCENARIOS.map((scenario) => ({
  key: `rwa_sale_${scenario.key}`,
  label: scenario.label,
  when: scenario.when,
  node: <RwaSalePreview scenario={scenario} />,
}));
