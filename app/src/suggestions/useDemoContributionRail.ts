/**
 * useDemoContributionRail — the Demo pages' suggestion rail, with the SAME DCA scheduling a connected wallet gets.
 *
 * Demo Mode keeps its own contribution period (contributionPeriodStore, scope "demo"), so Demo's DCA is one
 * contribution per period and a part completed in the consolidated review stays completed while the tab is open.
 * Everything else is buildDemoContributionRail, unchanged; fixtures and review surfaces keep calling that directly.
 */
import { useEffect, useMemo, useState } from "react";
import type { SavedGoal } from "../types/goal";
import type { WalletPosition } from "../wallet/walletPosition";
import type { RailSuggestions } from "./useRailSuggestions";
import { buildDemoContributionRail } from "./demoContributionScenario";
import { DEMO_CONTRIBUTION_SCOPE, saveContributionPeriodRecord, useContributionDueTick, useContributionPeriodRecord, useOccasionalRequest } from "./contributionPeriodStore";

export function useDemoContributionRail(goal: SavedGoal, positions: WalletPosition[], externalMeasurementPositions: WalletPosition[]): RailSuggestions {
  const record = useContributionPeriodRecord(DEMO_CONTRIBUTION_SCOPE);
  // An occasional plan in Demo: the visitor's Start New Investment, or their Cancel, for the next derivation.
  const occasionalRequest = useOccasionalRequest(DEMO_CONTRIBUTION_SCOPE);
  // Derived again by itself when the next contribution becomes due (the completed card gives way to the new DCA).
  const [nextDueAtMs, setNextDueAtMs] = useState<number | null>(null);
  const dueTick = useContributionDueTick(nextDueAtMs);
  const rail = useMemo(
    () => buildDemoContributionRail(goal, positions, externalMeasurementPositions, undefined, { nowMs: Date.now(), record, occasionalRequest }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goal, positions, externalMeasurementPositions, record, occasionalRequest, dueTick],
  );
  const due = rail.contributionPeriod?.period?.nextDueAtMs ?? null;
  useEffect(() => setNextDueAtMs(due), [due]);
  // Keep what the rail answered with: the period opened on first sight, and every part now shown as done.
  const period = rail.contributionPeriod;
  useEffect(() => {
    if (period?.changed && period.record) saveContributionPeriodRecord(DEMO_CONTRIBUTION_SCOPE, period.record);
  }, [period]);
  // Demo's own scope travels with the rail, so a part completed in its review is recorded on Demo's period.
  return useMemo(() => ({ ...rail, dcaPeriodScope: DEMO_CONTRIBUTION_SCOPE }), [rail]);
}
