/**
 * goalDraft — the Goal page's edit draft: what it starts from, when it is valid, when it counts as changed, and the goal Save
 * Changes writes. PURE. Moved out of components/GoalSettings.tsx (2026-12-24, unchanged) so that saving can be checked by value.
 */
import { GOAL_ERR_INVALID_AMOUNT, GOAL_ERR_POSITIVE_AMOUNT, GOAL_ERR_REQUIRED_AMOUNT } from "./approvedCopy";
import { carryRwaOptIn, savedRwaOptIn } from "./goalState";
import type { SavedGoal } from "../types/goal";

/** String-based edit draft (currency fields kept as raw text while typing). */
export interface Draft {
  financial_goal: string;
  risk_tolerance: string;
  timeline: string;
  contribution_frequency: string;
  income: string;
  expenses: string;
  saving: string;
  rwa: boolean;
}

export function draftFromSaved(s: SavedGoal): Draft {
  return {
    financial_goal: s.financial_goal,
    risk_tolerance: s.risk_tolerance,
    timeline: s.timeline,
    contribution_frequency: s.contribution_frequency,
    income: String(s.income_monthly),
    expenses: String(s.expenses_monthly),
    saving: s.monthly_saving_goal == null ? "" : String(s.monthly_saving_goal),
    rwa: savedRwaOptIn(s),
  };
}

type Parsed = { blank: boolean; valid: boolean; negative: boolean; value: number };

/** Parse a currency field. Input format only — no financial interpretation. */
function parseAmount(raw: string): Parsed {
  const t = raw.trim().replace(/[$,\s]/g, "");
  if (t === "") return { blank: true, valid: true, negative: false, value: 0 };
  if (!/^-?\d+(\.\d+)?$/.test(t))
    return { blank: false, valid: false, negative: false, value: NaN };
  const value = Number(t);
  if (value < 0) return { blank: false, valid: false, negative: true, value };
  return { blank: false, valid: true, negative: false, value };
}

/** Validation errors keyed by currency field (selects are always valid). */
export function validate(d: Draft) {
  const errs: { income?: string; expenses?: string; saving?: string } = {};
  const check = (raw: string, required: boolean) => {
    const p = parseAmount(raw);
    if (p.blank) return required ? GOAL_ERR_REQUIRED_AMOUNT : undefined;
    if (p.negative) return GOAL_ERR_POSITIVE_AMOUNT;
    if (!p.valid) return GOAL_ERR_INVALID_AMOUNT;
    return undefined;
  };
  const inc = check(d.income, true);
  if (inc) errs.income = inc;
  const exp = check(d.expenses, true);
  if (exp) errs.expenses = exp;
  const sav = check(d.saving, true);
  if (sav) errs.saving = sav;
  return errs;
}

export function draftHasChanges(d: Draft, s: SavedGoal): boolean {
  if (
    d.financial_goal !== s.financial_goal ||
    d.risk_tolerance !== s.risk_tolerance ||
    d.timeline !== s.timeline ||
    d.contribution_frequency !== s.contribution_frequency ||
    d.rwa !== savedRwaOptIn(s)
  )
    return true;
  const inc = parseAmount(d.income);
  if (inc.blank || !inc.valid || inc.value !== s.income_monthly) return true;
  const exp = parseAmount(d.expenses);
  if (exp.blank || !exp.valid || exp.value !== s.expenses_monthly) return true;
  const sav = parseAmount(d.saving);
  if (sav.blank) return s.monthly_saving_goal !== null;
  return !sav.valid || sav.value !== s.monthly_saving_goal;
}

/** The goal Save Changes writes. Call it only on a draft that `validate` passes. */
export function goalFromDraft(d: Draft, saved: SavedGoal, rwaAvailable: boolean): SavedGoal {
  const sav = parseAmount(d.saving);
  return {
    financial_goal: d.financial_goal,
    risk_tolerance: d.risk_tolerance,
    timeline: d.timeline,
    contribution_frequency: d.contribution_frequency,
    income_monthly: parseAmount(d.income).value,
    expenses_monthly: parseAmount(d.expenses).value,
    monthly_saving_goal: sav.blank ? null : sav.value,
    // The stored RWA answer is carried over as it was (absent stays absent), and replaced only when he changed it here.
    ...carryRwaOptIn(saved),
    ...(rwaAvailable && d.rwa !== savedRwaOptIn(saved) ? { rwa_opt_in: d.rwa } : {}),
  };
}
