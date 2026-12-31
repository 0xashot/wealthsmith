/**
 * Types for the connected Goal Settings page.
 *
 * SavedGoal is the local, in-memory saved plan state (initialized from the
 * approved connected fixture's `goal` block; the fixture is never mutated).
 * The Goal page edits a string-based draft and commits it back to SavedGoal on
 * Save — no product logic, no recalculation, no derived values here.
 */

export interface GoalOption {
  label: string;
  value: string;
}

export interface SavedGoal {
  /** Structured option IDs (patterns/goal-settings.md — Approved Field Options). */
  financial_goal: string;
  risk_tolerance: string;
  timeline: string;
  contribution_frequency: string;
  /** Monthly USD amounts. */
  income_monthly: number;
  expenses_monthly: number;
  /** Optional — null when not set (never coerced to 0). */
  monthly_saving_goal: number | null;
  /**
   * RWA TARGET, STAGE 1 (2026-12-23) — the user's own "Include RWA" answer (today RWA is gold, PAXG). OPTIONAL: absent (every saved goal
   * today) means OFF, exactly like `false`. Only `true` is on. Written by the Goal page's Investments
   * card (Method: Crypto & RWA, 2026-12-25), which shows only while GOLD_CLASS_ENABLED is on; the server stores it as walletGoal.rwa_opt_in. The engine reads it ONLY through `userSwitchedGoldOn`
   * (wallet/goldClass.ts), which also requires GOLD_CLASS_ENABLED — so while that switch is off this field does nothing.
   * 2026-12-30: that switch is ON since that day (wallet/goldClass.ts, GOLD_TURN_ON_RECORD), so a stored `true` now takes effect.
   */
  rwa_opt_in?: boolean;
}
