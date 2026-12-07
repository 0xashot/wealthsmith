/**
 * DcaCountdown — "Next DCA in 25 days", on the completed DCA card (Ashot, 2026-12-07).
 *
 * The card carries WHEN the next contribution is due, never the time left as text: this reads the clock itself and
 * keeps the line current while the card is on screen — every half minute, which is finer than anything it prints
 * (days, then hours, then minutes). The wording is the engine's (dcaCountdownText).
 *
 * It only tells the time. Replacing the card with the new contribution when the date arrives is the rail's job
 * (useContributionDueTick), not this component's.
 */
import { createContext, useContext, useEffect, useState } from "react";
import ButtonIcon from "./ButtonIcon";
import { dcaCountdownText } from "../suggestions/contributionSplitSuggestion";
import calendarSyncUrl from "../../../assets/icons/ui/calendar-sync.svg";

const REFRESH_MS = 30_000;

/**
 * REVIEW SURFACES ONLY: how far the surface's own clock is from the real one (the DCA walkthrough can jump days ahead
 * to show the countdown moving). The app never provides it, so there the offset is 0 and this reads the real clock.
 */
export const DcaClockOffsetContext = createContext(0);

export default function DcaCountdown({ targetAtMs }: { targetAtMs: number }) {
  const offsetMs = useContext(DcaClockOffsetContext);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), REFRESH_MS);
    return () => clearInterval(timer);
  }, [targetAtMs]);
  return (
    <p className="suggestion-card__apy-row">
      {/* role="timer": a live clock — announced on request, not every time it changes. */}
      <span className="badge badge--grey suggestion-card__apy-chip" role="timer">
        <ButtonIcon src={calendarSyncUrl} size={16} />
        {dcaCountdownText(targetAtMs, nowMs + offsetMs)}
      </span>
    </p>
  );
}
