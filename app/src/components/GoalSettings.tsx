/**
 * GoalSettings — the Goal Settings content (patterns/goal-settings.md): the
 * prototype note, Edit Mode toggle, and the Goal & Risk / Finances / Contribution
 * & Timeline sections with Save/Discard. Extracted from GoalPage so the exact same
 * content can be rendered both on the standalone Goal page (inside its shell) and
 * in the onboarding tour's main column — the rendered Goal page is unchanged.
 *
 * View Mode (default) shows the saved values; Edit Mode edits a local draft and
 * Save commits it via onSaveGoal. Save-first, no product logic: no Safety Buffer /
 * projection / allocation / suggestion / Top Pick recalculation, no wallet
 * signature, no transaction. The examples/ fixture is never mutated.
 */
import { useEffect, useState } from "react";
import {
  FINANCIAL_GOAL_OPTIONS,
  RISK_OPTIONS,
  CONTRIBUTION_OPTIONS,
  TIMELINE_OPTIONS,
  savedRwaOptIn,
} from "../state/goalState";
import { draftFromSaved, draftHasChanges, goalFromDraft, validate, type Draft } from "../state/goalDraft";
import {
  GOAL_PAGE_TITLE,
  GOAL_SECTION_GOAL_RISK,
  GOAL_SECTION_FINANCES,
  GOAL_SECTION_CONTRIBUTION,
  GOAL_SECTION_INVESTMENTS,
  GOAL_EDIT_MODE_LABEL,
  GOAL_FIELD_FINANCIAL_GOAL,
  GOAL_FIELD_RISK,
  GOAL_FIELD_INCOME,
  GOAL_FIELD_EXPENSES,
  GOAL_FIELD_SAVING,
  GOAL_FIELD_CONTRIBUTION,
  GOAL_FIELD_TIMELINE,
  GOAL_FIELD_METHOD,
  GOAL_OPTIONAL,
  GOAL_HELPER_INCOME,
  GOAL_HELPER_EXPENSES,
  GOAL_HELPER_SAVING,
  GOAL_SAVE,
  GOAL_SAVE_NO_CHANGES,
  GOAL_DISCARD,
  GOAL_SAVED_TOAST,
  GOAL_EDIT_DISABLED_TOOLTIP,
  GOAL_DISCARD_CONFIRM_TITLE,
  GOAL_DISCARD_CONFIRM_BODY,
  GOAL_DISCARD_CONFIRM_CANCEL,
} from "../state/approvedCopy";
import type { GoalOption, SavedGoal } from "../types/goal";
import PageHeader from "./PageHeader";
import ToggleSwitch from "./ToggleSwitch";
import SelectMenu from "./SelectMenu";
import { METHOD_CRYPTO_RWA, METHOD_OPTIONS, methodLockedReason, methodOf, rwaLockedAnswerReason } from "../state/investmentMethod";
import ConfirmDialog from "./ConfirmDialog";

interface Props {
  savedGoal: SavedGoal;
  onSaveGoal: (goal: SavedGoal) => void;
  pushToast: (message: string, helper?: string) => void;
  /** When true, editing is not allowed (onboarding tour / demo): the Edit Mode
   *  toggle is disabled and shows an explanatory tooltip. */
  editingDisabled?: boolean;
  /**
   * Shows the Investments card. Asked for only while the gold class is on: by the connected Goal page (GoalPage), and by the
   * onboarding tour's Goal page, read-only, when Onboarding asked the Method (OnboardingExperience, 2026-12-29).
   */
  rwaAvailable?: boolean;
  /** Reports whether there are unsaved edits, so the parent can guard navigation away. */
  onDirtyChange?: (dirty: boolean) => void;
}

export default function GoalSettings({
  savedGoal,
  onSaveGoal,
  pushToast,
  editingDisabled = false,
  rwaAvailable = false,
  onDirtyChange,
}: Props) {
  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => draftFromSaved(savedGoal));
  const [showErrors, setShowErrors] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const errors = validate(draft);
  const hasErrors = Object.keys(errors).length > 0;
  const hasChanges = draftHasChanges(draft, savedGoal);
  const dirty = editMode && hasChanges;

  // Report unsaved-edits state up so the parent can guard navigation away.
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  // Edit Mode toggle. On: seed a fresh draft from saved. Off: the same as Discard Changes — unsaved changes are
  // asked about first, never silently dropped or saved (Ashot, 2026-12-25: "show the same Discard changes modal").
  const onToggleEdit = (next: boolean) => {
    if (next) {
      setDraft(draftFromSaved(savedGoal));
      setShowErrors(false);
      setEditMode(true);
    } else requestDiscard();
  };

  const discard = () => {
    setDraft(draftFromSaved(savedGoal));
    setShowErrors(false);
    setEditMode(false);
    setShowDiscardConfirm(false);
  };

  // Discard Changes, or Edit Mode switched off: confirm first when there are unsaved edits; otherwise just leave edit mode.
  const requestDiscard = () => {
    if (hasChanges) setShowDiscardConfirm(true);
    else discard();
  };

  const save = () => {
    setShowErrors(true);
    if (hasErrors) {
      const firstKey = (["income", "expenses", "saving"] as const).find((k) => errors[k]);
      if (firstKey) document.getElementById(`goal-${firstKey}`)?.focus();
      return;
    }
    onSaveGoal(goalFromDraft(draft, savedGoal, rwaAvailable));
    setEditMode(false);
    setShowErrors(false);
    pushToast(GOAL_SAVED_TOAST);
  };

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // While the method is Crypto & RWA, an answer that would leave RWA no share stays in its menu, disabled, with the reason.
  const shareAnswers = { riskTolerance: draft.risk_tolerance, timeline: draft.timeline, financialGoal: draft.financial_goal };
  const rwaLock = (field: "timeline" | "financialGoal") => (option: string) =>
    rwaLockedAnswerReason(rwaAvailable && draft.rwa, shareAnswers, field, option);

  // ---- field renderers -----------------------------------------------------

  const selectField = (
    id: string,
    label: string,
    options: GoalOption[],
    value: string,
    onSelect: (v: string) => void,
    savedValue: string,
    disabledReason?: (option: string) => string | null,
    preferAbove = false
  ) => (
    <div className="goal-field">
      <span className="goal-field__label" id={id}>
        {label}
      </span>
      <SelectMenu
        labelId={id}
        options={options}
        value={editMode ? value : savedValue}
        onChange={onSelect}
        disabledReason={disabledReason}
        preferAbove={preferAbove}
        readOnly={!editMode}
      />
    </div>
  );

  const currencyField = (
    key: "income" | "expenses" | "saving",
    label: string,
    helper: string,
    savedValue: number | null,
    optional: boolean
  ) => {
    const id = `goal-${key}`;
    const helperId = `${id}-helper`;
    const errorId = `${id}-error`;
    const error = editMode && showErrors ? errors[key] : undefined;
    const readOnlyValue = savedValue == null ? "" : String(savedValue);
    return (
      <div className="goal-field">
        <label className="goal-field__label" htmlFor={id}>
          {label}
          {optional && <span className="goal-field__optional"> ({GOAL_OPTIONAL})</span>}
        </label>
        <div className="goal-currency">
          <span className="goal-currency__prefix" aria-hidden="true">
            $
          </span>
          <input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className="goal-input goal-currency__input"
            value={editMode ? draft[key] : readOnlyValue}
            readOnly={!editMode}
            tabIndex={editMode ? undefined : -1}
            onChange={(e) => set({ [key]: e.target.value } as Partial<Draft>)}
            aria-describedby={error ? `${helperId} ${errorId}` : helperId}
            aria-invalid={error ? true : undefined}
          />
        </div>
        <p className="goal-field__helper" id={helperId}>
          {helper}
        </p>
        {error && (
          <p className="goal-field__error" id={errorId} role="alert">
            {error}
          </p>
        )}
      </div>
    );
  };

  const editLabelId = "goal-edit-mode-label";

  return (
    <>
      {/* Page title + Edit Mode toggle on one aligned row. */}
      <div className="goal-header">
        <PageHeader header={{ title: GOAL_PAGE_TITLE }} />
        <div className="goal-toolbar">
          <ToggleSwitch
            checked={editMode}
            onChange={onToggleEdit}
            label={GOAL_EDIT_MODE_LABEL}
            labelId={editLabelId}
            disabled={editingDisabled}
            tooltip={GOAL_EDIT_DISABLED_TOOLTIP}
          />
        </div>
      </div>

      {/* One layer for the cards: an open menu scrolls under the footer and the top bar (Ashot, 2026-12-25). */}
      <div className="goal-sections">
        <section className="card" aria-labelledby="goal-sec-1">
          <h2 id="goal-sec-1" className="card__title">
            {GOAL_SECTION_GOAL_RISK}
          </h2>
          <div className="goal-fields">
            {selectField(
              "goal-financial-goal",
              GOAL_FIELD_FINANCIAL_GOAL,
              FINANCIAL_GOAL_OPTIONS,
              draft.financial_goal,
              (v) => set({ financial_goal: v }),
              savedGoal.financial_goal,
              rwaLock("financialGoal")
            )}
            {selectField(
              "goal-risk",
              GOAL_FIELD_RISK,
              RISK_OPTIONS,
              draft.risk_tolerance,
              (v) => set({ risk_tolerance: v }),
              savedGoal.risk_tolerance
            )}
          </div>
        </section>

        <section className="card" aria-labelledby="goal-sec-2">
          <h2 id="goal-sec-2" className="card__title">
            {GOAL_SECTION_FINANCES}
          </h2>
          <div className="goal-fields">
            {currencyField("income", GOAL_FIELD_INCOME, GOAL_HELPER_INCOME, savedGoal.income_monthly, false)}
            {currencyField("expenses", GOAL_FIELD_EXPENSES, GOAL_HELPER_EXPENSES, savedGoal.expenses_monthly, false)}
            {currencyField("saving", GOAL_FIELD_SAVING, GOAL_HELPER_SAVING, savedGoal.monthly_saving_goal, false)}
          </div>
        </section>

        <section className="card" aria-labelledby="goal-sec-3">
          <h2 id="goal-sec-3" className="card__title">
            {GOAL_SECTION_CONTRIBUTION}
          </h2>
          <div className="goal-fields">
            {selectField(
              "goal-contribution",
              GOAL_FIELD_CONTRIBUTION,
              CONTRIBUTION_OPTIONS,
              draft.contribution_frequency,
              (v) => set({ contribution_frequency: v }),
              savedGoal.contribution_frequency
            )}
            {selectField(
              "goal-timeline",
              GOAL_FIELD_TIMELINE,
              TIMELINE_OPTIONS,
              draft.timeline,
              (v) => set({ timeline: v }),
              savedGoal.timeline,
              rwaLock("timeline")
            )}
          </div>
        </section>

        {rwaAvailable && (
          <section className="card" aria-labelledby="goal-sec-4">
            <h2 id="goal-sec-4" className="card__title">
              {GOAL_SECTION_INVESTMENTS}
            </h2>
            <div className="goal-fields">
              {selectField(
                "goal-method",
                GOAL_FIELD_METHOD,
                METHOD_OPTIONS,
                methodOf(draft.rwa),
                (v) => set({ rwa: v === METHOD_CRYPTO_RWA }),
                methodOf(savedRwaOptIn(savedGoal)),
                (option) => methodLockedReason(draft.rwa, shareAnswers, option),
                true // the page's last field: its menu opens upward (Ashot, 2026-12-25)
              )}
            </div>
          </section>
        )}
      </div>

      {editMode && (
        <>
          {/* Reserve space so the fixed footer never covers the last section. */}
          <div className="goal-edit-actions-spacer" aria-hidden="true" />
          <div className="goal-edit-actions">
            <div className="goal-edit-actions__inner">
              <button type="button" className="goal-btn goal-btn--secondary" onClick={requestDiscard}>
                {GOAL_DISCARD}
              </button>
              {/* aria-disabled, not disabled: the keyboard can still reach it and hear why. */}
              <span className="swap-confirm__approve-wrap">
                <button
                  type="button"
                  className="goal-btn goal-btn--primary"
                  onClick={hasChanges ? save : undefined}
                  aria-disabled={hasChanges ? undefined : true}
                  aria-describedby={hasChanges ? undefined : "goal-save-why"}
                >
                  {GOAL_SAVE}
                </button>
                {!hasChanges && (
                  <span className="swap-confirm__approve-tip" role="tooltip" id="goal-save-why">
                    {GOAL_SAVE_NO_CHANGES}
                  </span>
                )}
              </span>
            </div>
          </div>
        </>
      )}

      {showDiscardConfirm && (
        <ConfirmDialog
          title={GOAL_DISCARD_CONFIRM_TITLE}
          body={GOAL_DISCARD_CONFIRM_BODY}
          cancelLabel={GOAL_DISCARD_CONFIRM_CANCEL}
          confirmLabel={GOAL_DISCARD}
          danger
          onCancel={() => setShowDiscardConfirm(false)}
          onConfirm={discard}
        />
      )}
    </>
  );
}
