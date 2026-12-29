/**
 * investmentMethod — the Goal page's Investments › Method: Crypto & RWA or Crypto Only, and which answers lock each other.
 * PURE: no switch read, no saving. What is saved is still the one answer rwa_opt_in; Crypto Only is the default.
 *
 * RWA AND A SHORT TIMELINE EXCLUDE EACH OTHER (owner, 2026-12-24: "If someone has 1 year timeline - do not let to turn on gold.
 * And tell why on hover. Same if someone turned on gold, dont let to change timeline to 1 year or less"):
 *   - with no share for his answers Crypto & RWA cannot be chosen; Crypto Only always can;
 *   - while the method is Crypto & RWA, an answer that would leave no share cannot be chosen.
 * A locked option stays in its menu, disabled, with the reason. His words name the timeline. A big purchase with 2 Years or Not Sure
 * Yet has no share either (his table), so it is locked the same way, from both menus ("keep the big purchase lock").
 */
import { RWA_ONE_STEP_DOWN_GOAL, RWA_SHARE_STEP_BY_TIMELINE, rwaShareCellPct, type RwaShareAnswers } from "../suggestions/rwaTargetSharePolicy";
import type { GoalOption } from "../types/goal";
import { FINANCIAL_GOAL_OPTIONS, RISK_OPTIONS, TIMELINE_OPTIONS } from "./goalState";
import {
  GOAL_METHOD_CRYPTO_ONLY, GOAL_METHOD_CRYPTO_RWA, GOAL_RWA_BIG_PURCHASE_NEEDS_5_YEARS, GOAL_RWA_LOCKS_BIG_PURCHASE, GOAL_RWA_LOCKS_SHORT_TIMELINE,
  GOAL_RWA_LOCKS_TIMELINE_BIG_PURCHASE, GOAL_RWA_NEEDS_LONGER_TIMELINE,
} from "./approvedCopy";

export const METHOD_CRYPTO_RWA = "crypto_rwa", METHOD_CRYPTO_ONLY = "crypto_only";
export const METHOD_OPTIONS: GoalOption[] = [
  { value: METHOD_CRYPTO_RWA, label: GOAL_METHOD_CRYPTO_RWA },
  { value: METHOD_CRYPTO_ONLY, label: GOAL_METHOD_CRYPTO_ONLY },
];
export const methodOf = (rwa: boolean): string => (rwa ? METHOD_CRYPTO_RWA : METHOD_CRYPTO_ONLY);

const hasShare = (a: RwaShareAnswers): boolean => (rwaShareCellPct(a) ?? 0) > 0;
/** No share whatever the goal is: 6 Months and 1 Year. */
const tooShort = (timeline: string | null | undefined): boolean => typeof timeline === "string" && Object.hasOwn(RWA_SHARE_STEP_BY_TIMELINE, timeline) && RWA_SHARE_STEP_BY_TIMELINE[timeline] === "none";
/** Why his answers have no share. A big purchase needs 5 Years whatever his timeline is now: "longer than 1 year" would send him to 2 Years, which has none either. */
const noShareReason = (a: RwaShareAnswers): string => (a.financialGoal === RWA_ONE_STEP_DOWN_GOAL ? GOAL_RWA_BIG_PURCHASE_NEEDS_5_YEARS : GOAL_RWA_NEEDS_LONGER_TIMELINE);

/** Why this method cannot be chosen, or null when it can. The one he has now is never locked. */
export function methodLockedReason(rwaOn: boolean, now: RwaShareAnswers, option: string): string | null {
  return option === METHOD_CRYPTO_RWA && !rwaOn && !hasShare(now) ? noShareReason(now) : null;
}

/**
 * Why this answer cannot be chosen while RWA is on, or null when it can. The answer he has now is never locked, and when his
 * answers already have no share the goal menu is left free (every goal would be locked for the timeline's fault).
 */
export function rwaLockedAnswerReason(rwaOn: boolean, now: RwaShareAnswers, field: "timeline" | "financialGoal", option: string): string | null {
  if (!rwaOn || now[field] === option) return null;
  const next = { ...now, [field]: option };
  if (rwaShareCellPct(next) !== 0) return null;
  if (field === "financialGoal") return hasShare(now) ? GOAL_RWA_LOCKS_BIG_PURCHASE : null;
  return tooShort(option) ? GOAL_RWA_LOCKS_SHORT_TIMELINE : GOAL_RWA_LOCKS_TIMELINE_BIG_PURCHASE;
}

/**
 * ONBOARDING (Ashot, 2026-12-29): after Crypto & RWA is chosen, an answer that would leave no RWA share is not offered at all.
 * Can these answers still end with a share? `given` holds the answers already made; a missing one is tried with every option of
 * its menu. Read from the share policy alone, so it follows the table: no list of answers is written here.
 */
const SHARE_MENUS: [keyof RwaShareAnswers, GoalOption[]][] = [["financialGoal", FINANCIAL_GOAL_OPTIONS], ["timeline", TIMELINE_OPTIONS], ["riskTolerance", RISK_OPTIONS]];
export function rwaShareReachable(given: Partial<RwaShareAnswers>): boolean {
  const open = SHARE_MENUS.find(([field]) => given[field] == null);
  if (!open) return hasShare(given as RwaShareAnswers);
  return open[1].some((o) => rwaShareReachable({ ...given, [open[0]]: o.value }));
}
