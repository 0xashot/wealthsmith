/**
 * rwaPlanTestingFixtures — the monthly plan's PAXG part in every state (RWA target, stage 5), for the internal /testing
 * gallery tab "RWA Target" (/testing?tab=rwa_target), after the Dashboard cases.
 *
 * Each case is the REAL rail on a sample wallet and month (rwaPlanTestingScenarios.ts), drawn with the product's own card
 * and review. The month's record lives in this page's memory only: nothing is saved, sent or signed, and no wallet is read
 * (this component calls no wallet hook). "Skip PAXG" works on that record, so the month can be seen to close.
 */
import { useState, type ReactNode } from "react";
import SuggestionCard from "../components/SuggestionCard";
import DcaReviewModal from "../components/DcaReviewModal";
import { DCA_GOLD_ACTION_ID } from "../suggestions/dcaReview";
import { markLegCompleted, skipGoldPart, unskipGoldPart, type ContributionPeriodRecord } from "../suggestions/contributionSchedule";
import { RWA_PLAN_SCENARIOS, runRwaPlanRail, type RwaPlanScenario } from "./rwaPlanTestingScenarios";

const PLAN_CARD_TYPES = ["dca_buy", "dca_completed", "get_usdc"];

function RwaPlanPreview({ scenario }: { scenario: RwaPlanScenario }) {
  const [record, setRecord] = useState<ContributionPeriodRecord | null>(scenario.record);
  const [open, setOpen] = useState(false);
  const rail = runRwaPlanRail(scenario, record);
  const now = rail.contributionPeriod?.record ?? null;
  const review = Object.values(rail.dcaReviewById ?? {})[0];
  const cards = rail.cards.filter((c) => PLAN_CARD_TYPES.includes(c.type));
  const others = now?.legs.filter((l) => l.targetId !== "paxg" && l.completedAtMs == null) ?? [];
  const swap = rail.swapActionById?.[DCA_GOLD_ACTION_ID];
  const pretendOthersDone = () => {
    if (now) setRecord(others.reduce((r, l) => markLegCompleted(r, l.targetId, l.targetId === "sol" ? "in_app_swap" : "usdc_arrived", now.openedAtMs), now));
  };
  return (
    <div className="dashboard__main">
      {cards.length === 0 && <p className="testing-page__cell-label">No monthly plan card on this wallet.</p>}
      {cards.map((c) => <SuggestionCard key={c.id} card={c} onReview={() => setOpen(true)} />)}
      <div className="card">
        <p className="testing-page__cell-label">
          This month&apos;s record: {now ? `${now.status}; ${now.legs.map((l) => `${l.targetId.toUpperCase()} $${l.usd}${l.completedAtMs != null ? ` (${l.completedBy})` : ""}`).join(" · ")}` : "none"}.
          {now?.goldPlan && ` PAXG share added up: $${now.goldPlan.beforeUsd} before + $${now.goldPlan.ownUsd} this time.`}
          {swap?.status === "ready" && ` PAXG swap prepared (not opened on this page): ${swap.legs[0].inputAmountRaw} raw USDC to ${swap.legs[0].outputAsset.symbol}.`}
        </p>
        {others.length > 0 && (
          <button type="button" className="dca-review__button" onClick={pretendOthersDone}>
            Testing only: pretend the other parts are done
          </button>
        )}
      </div>
      {open && review && (
        <DcaReviewModal
          review={review}
          onLegAction={(leg) => { if (now && leg.action?.kind === "skip") setRecord(skipGoldPart(now, now.openedAtMs)); }}
          onLegUndo={(leg) => { if (now && leg.targetId === "paxg") setRecord(unskipGoldPart(now)); }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

export const RWA_PLAN_GALLERY_CASES: Array<{ key: string; label: string; when: string; node: ReactNode }> = RWA_PLAN_SCENARIOS.map((scenario) => ({
  key: `rwa_plan_${scenario.key}`,
  label: scenario.label,
  when: scenario.when,
  node: <RwaPlanPreview scenario={scenario} />,
}));
