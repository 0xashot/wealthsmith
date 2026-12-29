/**
 * The Goal page with its Investments card, at every state (/testing/gold). It is the REAL GoalPage, called with the gold class on, on a
 * goal kept in this frame only. The page presses its own buttons, so a case opens at its state. The dialog on leaving with
 * unsaved changes is drawn by the app, not by the page, so it is drawn here the way App.tsx does. 
 */
import { useEffect, useState, type ReactNode } from "react";
import ConfirmDialog from "../../components/ConfirmDialog";
import ToastHost, { type ToastData } from "../../components/ToastHost";
import { GOAL_DISCARD, GOAL_DISCARD_CONFIRM_BODY, GOAL_DISCARD_CONFIRM_CANCEL, GOAL_DISCARD_CONFIRM_TITLE } from "../../state/approvedCopy";
import { labelFor, RISK_OPTIONS, TIMELINE_OPTIONS } from "../../state/goalState";
import { rwaShareCellPct } from "../../suggestions/rwaTargetSharePolicy";
import type { SavedGoal } from "../../types/goal";
import { withGoldClass } from "../../wallet/goldClass";
import GoalPage from "../GoalPage";
import type { GoldCase } from "./goldCase";
import { GOLD_GOAL, NO_GOLD_GOAL, scrollToMiddle } from "./GoldRailStage";

/** Press the control with this name, or move to it (which shows its hover text). */
type Step = string | { focus: string };
const first = (el: Element) => document.getElementById(el.getAttribute("aria-labelledby")?.split(" ")[0] ?? "")?.textContent?.trim();
const control = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button, .global-nav a")].filter((b) => b.offsetParent !== null && !b.disabled && (first(b) === name || b.textContent?.trim() === name)).pop();

const NONE: Step[] = [];

interface GoalStageProps {
  saved: SavedGoal;
  steps?: Step[];
  below?: ReactNode;
}
function GoalStage({ saved, steps = NONE, below }: GoalStageProps) {
  const [goal, setGoal] = useState(saved);
  const [dirty, setDirty] = useState(false);
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const [visit, setVisit] = useState(0);
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const toast = (message: string, helper?: string, variant?: ToastData["variant"]) => setToasts((t) => [...t, { id: Date.now(), message, helper, variant }]);
  const leave = (id: string) => { setVisit((v) => v + 1); toast(`Test page: the ${id[0].toUpperCase()}${id.slice(1)} page opens here.`, undefined, "info"); };
  useEffect(() => {
    // The Investments card is the last on the page: first show it, then act on the page as a user would.
    let i = -1;
    const timer = setInterval(() => {
      if (i < 0) scrollToMiddle(document.getElementById("goal-method")?.closest("section"));
      else {
        const step = steps[i];
        const el = step ? control(typeof step === "string" ? step : step.focus) : undefined;
        if (step && !el) return;
        if (el?.getAttribute("aria-haspopup") === "menu") scrollToMiddle(el);
        if (typeof step === "string") el?.click();
        else el?.focus({ preventScroll: true });
      }
      i += 1;
      if (i < steps.length) return;
      clearInterval(timer);
      // Edit Mode's bar covers the end of the card: down to the end of the page, unless a menu is open.
      if (steps.length > 0) setTimeout(() => { if (!document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"]')) window.scrollTo(0, document.documentElement.scrollHeight); }, 100);
    }, 250);
    return () => clearInterval(timer);
  }, [steps]);
  return (
    <>
      <PageInScope
        key={visit} savedGoal={goal} onSaveGoal={setGoal} pushToast={toast} onDirtyChange={setDirty} onDisconnect={() => {}}
        onNavigate={(id) => { if (id === "goal") return; if (dirty) setLeavingTo(id); else leave(id); }}
      />
      {below}
      {leavingTo && (
        <ConfirmDialog
          title={GOAL_DISCARD_CONFIRM_TITLE} body={GOAL_DISCARD_CONFIRM_BODY} cancelLabel={GOAL_DISCARD_CONFIRM_CANCEL} confirmLabel={GOAL_DISCARD} danger
          onCancel={() => setLeavingTo(null)}
          onConfirm={() => { setLeavingTo(null); setDirty(false); leave(leavingTo); }}
        />
      )}
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </>
  );
}
/** The page's own function, called inside the scope, so it sees the gold class as on and shows the Investments card. */
function PageInScope(props: Parameters<typeof GoalPage>[0]) {
  return withGoldClass(true, () => GoalPage(props));
}

/** The approved table, read from the product's own rule. For the reviewer, not product markup. The space under it is for Edit Mode's bar. */
function ShareTable() {
  const share = (riskTolerance: string, timeline: string, financialGoal: string) => { const pct = rwaShareCellPct({ riskTolerance, timeline, financialGoal }); return pct ? `${pct}%` : "none"; };
  const table = (title: string, financialGoal: string) => (
    <table style={{ borderSpacing: "16px 4px" }}>
      <caption style={{ textAlign: "left", fontWeight: 600 }}>{title}</caption>
      <thead><tr><th />{TIMELINE_OPTIONS.map((t) => <th key={t.value} align="left">{t.label}</th>)}</tr></thead>
      <tbody>{RISK_OPTIONS.map((r) => <tr key={r.value}><th align="left">{labelFor(RISK_OPTIONS, r.value)}</th>{TIMELINE_OPTIONS.map((t) => <td key={t.value}>{share(r.value, t.value, financialGoal)}</td>)}</tr>)}</tbody>
    </table>
  );
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "10px 16px 96px" }}>
      {table("Any goal except Save For Big Purchase", "build_long_term_wealth")}
      {table("Save For Big Purchase", "save_for_big_purchase")}
    </div>
  );
}

const EDIT = "Edit Mode", METHOD = "Method", RWA = "Crypto & RWA", CRYPTO = "Crypto Only", SAVE = "Save Changes", DISCARD = "Discard Changes";
const HOVER_RWA = { focus: RWA };
const off = (g: Partial<SavedGoal> = {}): SavedGoal => ({ ...NO_GOLD_GOAL, ...g });
const on = (g: Partial<SavedGoal> = {}): SavedGoal => ({ ...GOLD_GOAL, ...g });
const page = (saved: SavedGoal, ...steps: Step[]) => () => <GoalStage saved={saved} steps={steps} />;
const EDITING: Step[] = [EDIT];

export const GOAL_CASES: GoldCase[] = [
  { key: "method-off", title: "Crypto Only, just reading", setup: "What every user sees first: Method was never changed.",
    look: ["A card called Investments with one field, Method.", "Method shows Crypto Only.", "There is no description, and the field looks like the others on this page."], render: page(off()) },
  { key: "method-menu", title: "The Method menu", setup: "Edit Mode is on and the Method menu is open. Medium risk, 5 Years.",
    look: ["The menu opens upward.", "Two options: Crypto & RWA and Crypto Only.", "Crypto Only has the check mark. Both can be chosen."], render: page(off(), EDIT, METHOD) },
  { key: "method-chosen", title: "Crypto & RWA chosen, not saved yet", setup: "Edit Mode is on and Crypto & RWA was just chosen.",
    look: ["Method shows Crypto & RWA.", "Save Changes is active."], render: page(off(), EDIT, METHOD, RWA) },
  { key: "method-saved", title: "Crypto & RWA chosen and saved", setup: "The page chooses Crypto & RWA and presses Save Changes by itself.",
    look: ["The message \"Goal settings saved\" shows for 6 seconds. Press Start Over to see it again.", "Method still shows Crypto & RWA, and Edit Mode is off again."], render: page(off(), EDIT, METHOD, RWA, SAVE) },
  { key: "method-on", title: "Crypto & RWA, just reading", setup: "Crypto & RWA was saved earlier.",
    look: ["Method shows Crypto & RWA."], render: page(on()) },
  { key: "method-back", title: "Back to Crypto Only, not saved yet", setup: "Crypto & RWA was saved. In Edit Mode, Crypto Only was just chosen.",
    look: ["Method shows Crypto Only and Save Changes is active.", "Nothing extra is asked, now or after saving."], render: page(on(), EDIT, METHOD, CRYPTO) },
  { key: "method-all-shares", title: "When Crypto & RWA can be chosen", setup: "Edit Mode is on and every answer can be chosen. The table at the bottom is only for this test page: it shows the RWA target for each mix of answers.",
    look: ["Where the table says \"none\", Crypto & RWA is grey in the Method menu.", "Everywhere else it can be chosen."],
    steps: ["Change Timeline just above the card. Financial Goal and Risk Tolerance are at the top of the page.", "Open Method and compare with the table."], render: () => <GoalStage saved={off()} steps={EDITING} below={<ShareTable />} /> },
  { key: "goal-lock-timeline", title: "Crypto & RWA: 6 Months and 1 Year are locked", setup: "Method is Crypto & RWA. The Timeline menu is open, with the hover text of 1 Year showing.",
    look: ["6 Months and 1 Year are grey and cannot be chosen.", "The hover text says \"To choose 1 year or less, change Method to Crypto Only first.\"", "The other answers can be chosen."], render: page(on(), EDIT, "Timeline", { focus: "1 Year" }) },
  { key: "goal-lock-big-purchase", title: "Crypto & RWA with 2 Years: big purchase is locked", setup: "Method is Crypto & RWA with 2 Years. The Financial Goal menu is open, with the hover text of Save For Big Purchase showing.",
    look: ["Only Save For Big Purchase is grey.", "The hover text says \"To save for a big purchase, choose a timeline of 5 years or more, or change Method to Crypto Only first.\""], render: page(on({ timeline: "2_years" }), EDIT, "Financial Goal", { focus: "Save For Big Purchase" }) },
  { key: "goal-lock-big-purchase-timeline", title: "Crypto & RWA, big purchase: under 5 Years is locked", setup: "Method is Crypto & RWA and the goal is Save For Big Purchase. The Timeline menu is open, with the hover text of 2 Years showing.",
    look: ["Only 5 Years and 10+ Years can be chosen.", "2 Years and Not Sure Yet say \"When saving for a big purchase, RWA needs 5 years or more. Change Method to Crypto Only first.\"", "6 Months and 1 Year say \"To choose 1 year or less, change Method to Crypto Only first.\""],
    steps: ["Move the pointer over the grey answers."], render: page(on({ financial_goal: "save_for_big_purchase" }), EDIT, "Timeline", { focus: "2 Years" }) },
  { key: "method-short-timeline", title: "1 Year: Crypto & RWA cannot be chosen", setup: "The timeline is 1 Year. The Method menu is open, with the hover text of Crypto & RWA showing. 6 Months gives the same.",
    look: ["Crypto & RWA is grey and cannot be chosen.", "The hover text says \"To include RWA, choose a timeline longer than 1 year.\""], render: page(off({ timeline: "1_year" }), EDIT, METHOD, HOVER_RWA) },
  { key: "method-big-purchase-short", title: "Big purchase in 2 Years: Crypto & RWA cannot be chosen", setup: "The goal is Save For Big Purchase and the timeline is 2 Years. The Method menu is open.",
    look: ["Crypto & RWA is grey.", "The hover text says \"To include RWA when saving for a big purchase, choose a timeline of 5 years or more.\""], render: page(off({ financial_goal: "save_for_big_purchase", timeline: "2_years" }), EDIT, METHOD, HOVER_RWA) },
  { key: "method-off-then-1-year", title: "Crypto Only, then 1 Year chosen", setup: "Crypto & RWA was saved. In one edit it was changed to Crypto Only and the timeline to 1 Year. The Method menu is open.",
    look: ["1 Year is accepted, because Method is Crypto Only.", "Crypto & RWA is now grey: \"To include RWA, choose a timeline longer than 1 year.\""], render: page(on(), EDIT, METHOD, CRYPTO, "Timeline", "1 Year", METHOD, HOVER_RWA) },
  { key: "method-discard", title: "Discard the change", setup: "Crypto & RWA was chosen, not saved, and Discard Changes was pressed.",
    look: ["The dialog says \"You have unsaved changes. Are you sure you want to discard them?\"", "Cancel keeps Crypto & RWA, still not saved.", "Discard Changes puts Method back to Crypto Only and leaves Edit Mode."], render: page(off(), EDIT, METHOD, RWA, DISCARD) },
  { key: "method-leave", title: "Leaving the page with an unsaved change", setup: "Crypto & RWA was chosen, not saved, and Portfolio was pressed in the top menu.",
    look: ["The same dialog shows and the page does not change yet.", "Cancel stays here with Crypto & RWA still chosen.", "Discard Changes loses the change and goes to Portfolio. This test page only says so in a message."], render: page(off(), EDIT, METHOD, RWA, "Portfolio") },
  { key: "method-stored-1-year", title: "Saved as Crypto & RWA, but with 1 Year", setup: "This page never lets a user save this. It could only come from somewhere else, such as older data. Edit Mode is on and the Timeline menu is open.",
    look: ["Method shows Crypto & RWA, and no text says that RWA has no target with 1 Year.", "1 Year stays chosen. In the Timeline menu only 6 Months is locked.", "Save Changes is grey. Its hover text says \"There are no changes to save yet.\""],
    steps: ["Set Method to Crypto Only. After that Crypto & RWA cannot be chosen again while 1 Year is chosen."], render: page(on({ timeline: "1_year" }), EDIT, "Timeline") },
  { key: "method-stored-big-purchase", title: "Saved as Crypto & RWA, but big purchase in 2 Years", setup: "This too cannot be saved on this page. Edit Mode is on and the Timeline menu is open.",
    look: ["In the Timeline menu, 5 Years, 10+ Years and the chosen 2 Years are free. The others are locked."], render: page(on({ financial_goal: "save_for_big_purchase", timeline: "2_years" }), EDIT, "Timeline") },
  { key: "goal-by-hand", title: "The whole page, to try by hand", setup: "Crypto Only, Medium risk, 5 Years. Nothing is pressed for you.",
    look: ["Everything on the Goal page works here. What you save is kept until Start Over."], steps: ["Scroll up and turn on Edit Mode.", "Try any mix of answers, Save Changes and Discard Changes."], render: page(off()) },
  { key: "goal-edit-off", title: "Edit Mode switched off with an unsaved change", setup: "Crypto & RWA was chosen, not saved, and Edit Mode was pressed again.",
    look: ["The same dialog as for Discard Changes shows. Edit Mode is still on behind it.", "Cancel keeps Crypto & RWA, still not saved, and Edit Mode stays on.", "Discard Changes puts Method back to Crypto Only and turns Edit Mode off."], render: page(off(), EDIT, METHOD, RWA, EDIT) },
];
