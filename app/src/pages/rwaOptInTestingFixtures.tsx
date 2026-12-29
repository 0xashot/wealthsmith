/**
 * rwaOptInTestingFixtures — the Goal page's Investments card, for the internal /testing gallery ("RWA Target" tab, case 28): the REAL
 * GoalSettings on a sample goal kept in this page only. Every state of it is on /testing/gold. The product's switch is not read or changed.
 */
import { useState, type ReactNode } from "react";
import GoalSettings from "../components/GoalSettings";
import { DEMO_GOAL } from "../suggestions/demoContributionScenario";
import type { SavedGoal } from "../types/goal";

function InteractiveGoal() {
  const [goal, setGoal] = useState<SavedGoal>(DEMO_GOAL);
  return (
    <div className="dashboard__main">
      <GoalSettings savedGoal={goal} onSaveGoal={setGoal} pushToast={() => {}} rwaAvailable />
      <p className="testing-page__cell-label">Saved RWA answer: {goal.rwa_opt_in === undefined ? "none stored (off)" : goal.rwa_opt_in ? "on" : "off"}</p>
    </div>
  );
}

export const RWA_OPT_IN_GALLERY_CASES: Array<{ key: string; label: string; when: string; node: ReactNode }> = [
  { key: "rwa_goal_page", label: "28 · The Goal page with the Investments card (try it)", when: "Edit Mode, then: set Method to Crypto & RWA and open Timeline (6 Months and 1 Year are locked); or choose 1 Year first and open Method.", node: <InteractiveGoal /> },
];
