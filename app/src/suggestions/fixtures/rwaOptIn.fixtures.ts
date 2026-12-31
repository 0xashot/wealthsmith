/** rwaOptIn.fixtures — the Goal page's Investments card (2026-12-25): the two methods, when Crypto & RWA can be chosen, which answers it locks, what is saved, where it shows. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import GoalSettings from "../../components/GoalSettings";
import { METHOD_CRYPTO_ONLY, METHOD_CRYPTO_RWA, METHOD_OPTIONS, methodLockedReason, methodOf, rwaLockedAnswerReason } from "../../state/investmentMethod";
import { draftFromSaved, draftHasChanges, goalFromDraft, type Draft } from "../../state/goalDraft";
import { FINANCIAL_GOAL_OPTIONS, TIMELINE_OPTIONS } from "../../state/goalState";
import type { SavedGoal } from "../../types/goal";
import { GOAL_SECTION_INVESTMENTS } from "../../state/approvedCopy";
import { deriveRwaTargetShare } from "../rwaTargetSharePolicy";
import { DEMO_GOAL } from "../demoContributionScenario";
import type { FixtureCheck } from "./fixtureCheck";
import { GOLD_CLASS_ENABLED, turnOnAccountsFor, GOLD_OPT_IN_SCREEN_RECORD, INVESTMENTS_METHOD_RECORD, RWA_SERVER_STEP_RECORD, RWA_SWITCH_RECORD, GOLD_PLAN_STAGE5_RECORD, withGoldClass } from "../../wallet/goldClass";

const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };
const SHORT = "To include RWA, choose a timeline longer than 1 year.", BIG = "To include RWA when saving for a big purchase, choose a timeline of 5 years or more.";
const TIMELINES = TIMELINE_OPTIONS.map((o) => o.value), GOALS = FINANCIAL_GOAL_OPTIONS.map((o) => o.value);
type Answers = { riskTolerance: string; timeline: string; financialGoal: string };
const EDIT: Answers = { riskTolerance: "medium", timeline: "5_years", financialGoal: "build_long_term_wealth" };

export function runRwaOptInFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, run: () => true | string) => {
    let r: true | string;
    try { r = run(); } catch (e) { r = `threw: ${(e as Error).message}`; }
    checks.push(r === true ? { name, pass: true, detail: "" } : { name, pass: false, detail: r });
  };

  add("GO-1: CRYPTO & RWA CAN BE CHOSEN EXACTLY WHEN THE ENGINE GIVES A TARGET — for all 5 risk levels, 6 timelines and 5 goals; otherwise its hover gives the reason (\"do not let to turn on gold. And tell why on hover\"); Crypto Only, and the method he has now, are never locked", () => {
    for (const riskTolerance of ["very_low", "low", "medium", "high", "very_high"]) for (const timeline of TIMELINES) for (const financialGoal of GOALS) {
      const now = { riskTolerance, timeline, financialGoal }, t = withGoldClass(true, () => deriveRwaTargetShare({ rwa_opt_in: true, risk_tolerance: riskTolerance, timeline, financial_goal: financialGoal }));
      const got = [methodLockedReason(false, now, METHOD_CRYPTO_RWA), methodLockedReason(true, now, METHOD_CRYPTO_RWA), methodLockedReason(true, now, METHOD_CRYPTO_ONLY), methodLockedReason(false, now, METHOD_CRYPTO_ONLY)];
      if (JSON.stringify(got) !== JSON.stringify([t.hasTarget ? null : financialGoal === "save_for_big_purchase" ? BIG : SHORT, null, null, null])) return `${riskTolerance} ${timeline} ${financialGoal}: ${JSON.stringify(got)}`;
    }
    return true;
  });
  add("GO-7: WHILE IT IS ON — \"Same if someone turned on gold, dont let to change timeline to 1 year or less\": 6 Months and 1 Year are locked with the reason, the rest are free; a big purchase and a timeline under 5 years lock each other; nothing is locked while it is off, and never the answer he has now", () => {
    const at = (field: "timeline" | "financialGoal", over: Partial<Answers> = {}, on = true) => (field === "timeline" ? TIMELINES : GOALS).filter((v) => rwaLockedAnswerReason(on, { ...EDIT, ...over }, field, v)).sort().join();
    const why = (field: "timeline" | "financialGoal", v: string, over: Partial<Answers> = {}) => rwaLockedAnswerReason(true, { ...EDIT, ...over }, field, v);
    const big = { financialGoal: "save_for_big_purchase" };
    const bad = [
      [at("timeline") === "1_year,6_months" && why("timeline", "1_year") === "To choose 1 year or less, change Method to Crypto Only first." && why("timeline", "6_months") === why("timeline", "1_year"), "short timelines"],
      [at("timeline", big) === "1_year,2_years,6_months,not_sure_yet" && why("timeline", "2_years", big) === "When saving for a big purchase, RWA needs 5 years or more. Change Method to Crypto Only first." && why("timeline", "1_year", big) === why("timeline", "1_year"), "timelines for a big purchase"],
      [at("financialGoal") === "" && at("financialGoal", { timeline: "2_years" }) === "save_for_big_purchase" && at("financialGoal", { timeline: "not_sure_yet" }) === "save_for_big_purchase" && why("financialGoal", "save_for_big_purchase", { timeline: "2_years" }) === "To save for a big purchase, choose a timeline of 5 years or more, or change Method to Crypto Only first.", "goals"],
      [at("timeline", {}, false) === "" && at("financialGoal", { timeline: "2_years" }, false) === "", "nothing while off"],
      [at("timeline", { timeline: "1_year" }) === "6_months" && at("financialGoal", { timeline: "1_year" }) === "", "stored as on with 1 Year"],
    ].filter(([ok]) => !ok).map(([, name]) => name);
    return bad.length === 0 || bad.join("; ");
  });
  add("GO-9: THE HOVER'S ADVICE WORKS — whenever Crypto & RWA is locked, doing what the reason says (any timeline it allows) unlocks it", () => {
    for (const timeline of TIMELINES) for (const financialGoal of GOALS) {
      const why = methodLockedReason(false, { ...EDIT, timeline, financialGoal }, METHOD_CRYPTO_RWA);
      if (why === null) continue;
      const allowed = why === BIG ? ["5_years", "10_plus_years"] : ["2_years", "5_years", "10_plus_years"];
      for (const t of allowed) if (methodLockedReason(false, { ...EDIT, timeline: t, financialGoal }, METHOD_CRYPTO_RWA)) return `${financialGoal} ${timeline}: "${why}" → ${t} is still locked`;
    }
    return true;
  });
  add("GO-8: NO WAY ROUND IT — every order of choices in Method, Timeline, Financial Goal and Risk Tolerance, from every starting goal with RWA off or properly on: RWA on and no share never happen together, and no state is a dead end", () => {
    const RISKS = ["very_low", "low", "medium", "high", "very_high"];
    type S = { rwa: boolean; riskTolerance: string; timeline: string; financialGoal: string };
    const share = (s: S) => withGoldClass(true, () => deriveRwaTargetShare({ rwa_opt_in: true, risk_tolerance: s.riskTolerance, timeline: s.timeline, financial_goal: s.financialGoal }).hasTarget);
    const seen = new Set<string>(), queue: S[] = [];
    const visit = (s: S) => { const k = JSON.stringify(s); if (!seen.has(k)) { seen.add(k); queue.push(s); } };
    for (const riskTolerance of RISKS) for (const timeline of TIMELINES) for (const financialGoal of GOALS) {
      const s = { rwa: false, riskTolerance, timeline, financialGoal };
      visit(s); if (share(s)) visit({ ...s, rwa: true });
    }
    while (queue.length) {
      const s = queue.pop()!;
      if (s.rwa && !share(s)) return `on with no share: ${JSON.stringify(s)}`;
      if (s.rwa && methodLockedReason(true, s, METHOD_CRYPTO_ONLY)) return `cannot go back to Crypto Only: ${JSON.stringify(s)}`;
      for (const o of METHOD_OPTIONS) if (!methodLockedReason(s.rwa, s, o.value)) visit({ ...s, rwa: o.value === METHOD_CRYPTO_RWA });
      for (const riskTolerance of RISKS) visit({ ...s, riskTolerance });
      for (const timeline of TIMELINES) if (!rwaLockedAnswerReason(s.rwa, s, "timeline", timeline)) visit({ ...s, timeline });
      for (const financialGoal of GOALS) if (!rwaLockedAnswerReason(s.rwa, s, "financialGoal", financialGoal)) visit({ ...s, financialGoal });
    }
    // The menus ask this rule, and a locked option cannot be picked.
    const page = src("components/GoalSettings.tsx"), menu = src("components/SelectMenu.tsx");
    const wired = page.includes('rwaLock("timeline")') && page.includes('rwaLock("financialGoal")') && page.includes("rwaLockedAnswerReason(rwaAvailable && draft.rwa, shareAnswers, field, option)") && page.includes("disabledReason={disabledReason}")
      && menu.includes("onClick={() => { if (!reason) select(o.value); }}") && menu.includes("aria-disabled={reason ? true : undefined}") && menu.includes('role="tooltip"') && menu.includes("onFocus={() => setLocked(reason ? { index: i, reason } : null)}") && menu.includes("onMouseEnter={() => setLocked(reason ? { index: i, reason } : null)}")
      && page.includes("(option) => methodLockedReason(draft.rwa, shareAnswers, option),\n                true //") && page.includes("preferAbove={preferAbove}") && menu.includes("if (preferAbove && popHeight <= spaceAbove) {")
      // An open menu scrolls under the footer and the top bar ("it shouldn't go above the footer"), and opens between them.
      && page.indexOf('className="goal-sections"') < page.indexOf('id="goal-sec-1"') && page.indexOf('className="goal-edit-actions"') > page.indexOf('id="goal-sec-4"')
      && /\.goal-sections \{\s*isolation: isolate;/.test(src("styles/dashboard.css")) && menu.includes("area.bottom - rect.bottom") && menu.includes("rect.top - area.top");
    return (seen.size === 240 && wired) || `states ${seen.size}, wired ${wired}`;
  });
  add("GO-6: THE CARD — heading \"Investments\", one selector \"Method\" with Crypto & RWA and Crypto Only in his order, Crypto Only until he chooses; \"we don't need this description\": no other text in it, saved either way", () => {
    const card = (goal: SavedGoal) => /<section class="card" aria-labelledby="goal-sec-4">[^]*?<\/section>/.exec(renderToStaticMarkup(createElement(GoalSettings, { savedGoal: goal, onSaveGoal: () => {}, pushToast: () => {}, rwaAvailable: true })))?.[0].replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
    const got = [card(DEMO_GOAL), card({ ...DEMO_GOAL, rwa_opt_in: false }), card({ ...DEMO_GOAL, rwa_opt_in: true }), METHOD_OPTIONS.map((o) => o.label).join(), methodOf(false), methodOf(true)].join(" ");
    return got === "|Investments|Method|Crypto Only| |Investments|Method|Crypto Only| |Investments|Method|Crypto &amp; RWA| Crypto & RWA,Crypto Only crypto_only crypto_rwa" || got;
  });
  add("GO-10: SAVE CHANGES SAYS WHY IT IS GREY — on hover and on keyboard focus, only while nothing differs from the saved goal, and pressing it then saves nothing", () => {
    const page = src("components/GoalSettings.tsx");
    return page.includes("onClick={hasChanges ? save : undefined}") && page.includes("aria-disabled={hasChanges ? undefined : true}") && /\{!hasChanges && \(\s*<span className="swap-confirm__approve-tip" role="tooltip" id="goal-save-why">\s*\{GOAL_SAVE_NO_CHANGES\}/.test(page) || "the hover is not wired";
  });
  add("GO-11: EDIT MODE SWITCHED OFF IS DISCARD CHANGES — \"show the same Discard changes modal\" (2026-12-25): the switch and the button run the same step, which asks first when something changed and just leaves when nothing did", () => {
    const text = src("components/GoalSettings.tsx");
    return /\} else requestDiscard\(\);/.test(text) && /onClick=\{requestDiscard\}/.test(text) && /const requestDiscard = \(\) => \{\s*if \(hasChanges\) setShowDiscardConfirm\(true\);\s*else discard\(\);/.test(text) && (text.match(/setEditMode\(false\)/g) ?? []).length === 2 || "the switch does not ask";
  });
  add("GO-4: WHERE IT SHOWS — the Goal page draws it only when asked; the page asks only outside Demo Mode with the gold class on; the onboarding tour's Goal page shows it only when Onboarding asked the Method (the gold class on), with the answer just given and read-only like the rest of that page (2026-12-29: Smith says \"You can change this anytime on your Goal page\"; before that the tour never showed it); the build switch is ON since 2026-12-30 (owner: \"got it. turn on for everyone. I'll test one more time on real website\"; it was off, and nobody saw it), so the Goal page of every signed-in user shows it, and Demo Mode still does not", () => {
    const html = (rwaAvailable?: boolean) => renderToStaticMarkup(createElement(GoalSettings, { savedGoal: DEMO_GOAL, onSaveGoal: () => {}, pushToast: () => {}, ...(rwaAvailable === undefined ? {} : { rwaAvailable }) }));
    const page = src("pages/GoalPage.tsx"), tour = src("pages/OnboardingExperience.tsx");
    if (!(!html().includes(GOAL_SECTION_INVESTMENTS) && !html(false).includes(GOAL_SECTION_INVESTMENTS) && html(true).includes(GOAL_SECTION_INVESTMENTS) && html(false) === html()
      && page.includes("rwaAvailable={!isDemo && isGoldClassEnabled()}") && GOLD_CLASS_ENABLED === true)) return "the card shows where it should not";
    // The tour: asked for with the very value the panel's Method question is asked with, on the page that cannot be edited.
    if (!tour.includes("  const askMethod = isGoldClassEnabled();\n") || !/<GoalSettings\s[^>]*\beditingDisabled\b[^>]*\brwaAvailable=\{askMethod\}\s*\/>/.test(tour.replace(/\/\/[^\n]*\n/g, "")) || (tour.match(/rwaAvailable/g) ?? []).length !== 1) return "the tour's Goal page does not ask for the card with the Method question's own switch";
    const tourHtml = (goal: SavedGoal, rwaAvailable: boolean) => renderToStaticMarkup(createElement(GoalSettings, { savedGoal: goal, onSaveGoal: () => { throw new Error("the tour's Goal page saved"); }, pushToast: () => {}, editingDisabled: true, rwaAvailable }));
    const card = (h: string) => { const at = h.indexOf('aria-labelledby="goal-sec-4"'); return at < 0 ? "" : h.slice(at, h.indexOf("</section>", at)); };
    const on = tourHtml({ ...DEMO_GOAL, rwa_opt_in: true }, true), only = tourHtml({ ...DEMO_GOAL, rwa_opt_in: false }, true), notAsked = tourHtml(DEMO_GOAL, false);
    const label = (v: string) => (METHOD_OPTIONS.find((o) => o.value === v)?.label ?? "?").replace(/&/g, "&amp;");
    if (card(notAsked) !== "" || notAsked.includes(GOAL_SECTION_INVESTMENTS)) return "the tour shows the card though the Method was never asked";
    if (!card(on).includes(GOAL_SECTION_INVESTMENTS) || !card(on).includes(label(METHOD_CRYPTO_RWA)) || card(on).includes(label(METHOD_CRYPTO_ONLY))) return `the tour's card after Crypto & RWA: ${card(on).replace(/<[^>]+>/g, " ")}`;
    if (!card(only).includes(label(METHOD_CRYPTO_ONLY)) || card(only).includes(label(METHOD_CRYPTO_RWA))) return `the tour's card after Crypto Only: ${card(only).replace(/<[^>]+>/g, " ")}`;
    // Read-only: the Edit Mode switch is disabled, no field can be opened or typed in, and no Save is offered.
    const editable = renderToStaticMarkup(createElement(GoalSettings, { savedGoal: DEMO_GOAL, onSaveGoal: () => {}, pushToast: () => {}, rwaAvailable: true }));
    const toggle = (h: string) => h.slice(h.indexOf('class="goal-toolbar"'), h.indexOf('class="goal-sections"'));
    if (!/\sdisabled=""/.test(toggle(on)) || /\sdisabled=""/.test(toggle(editable))) return "the tour's Edit Mode switch can be used";
    if (/<input(?![^>]*\b(readonly|disabled)\b)[^>]*>/i.test(on.slice(on.indexOf('class="goal-sections"'))) || on.includes("goal-edit-actions") || /role="(listbox|option)"/.test(card(on))) return "something on the tour's Goal page can be edited";
    return true;
  });
  add("GO-5: WHAT IS SAVED, BY VALUE — editing only the income keeps the RWA answer as it was (on, off or never answered); off to on and on to off are saved; with the card hidden nothing is ever written; the selector is wired to the draft", () => {
    const save = (saved: SavedGoal, over: Partial<Draft>, shown = true) => goalFromDraft({ ...draftFromSaved(saved), ...over }, saved, shown);
    const ON: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true }, OFF: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: false };
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const s = src("components/GoalSettings.tsx");
    const bad = [
      [same(save(DEMO_GOAL, { income: "9000" }), { ...DEMO_GOAL, income_monthly: 9000 }), "never answered stays unanswered"],
      [save(ON, { income: "9000" }).rwa_opt_in === true && save(OFF, { income: "9000" }).rwa_opt_in === false, "an answer is kept"],
      [save(DEMO_GOAL, { rwa: true }).rwa_opt_in === true && save(ON, { rwa: false }).rwa_opt_in === false, "a change is saved"],
      [!("rwa_opt_in" in save(DEMO_GOAL, { rwa: true }, false)) && save(ON, { rwa: false }, false).rwa_opt_in === true, "nothing is written while the card is hidden"],
      [draftHasChanges({ ...draftFromSaved(DEMO_GOAL), rwa: true }, DEMO_GOAL) && !draftHasChanges(draftFromSaved(ON), ON) && !draftHasChanges(draftFromSaved(DEMO_GOAL), DEMO_GOAL), "Save Changes wakes up only for a change"],
      [s.includes("methodOf(draft.rwa),\n                (v) => set({ rwa: v === METHOD_CRYPTO_RWA }),\n                methodOf(savedRwaOptIn(savedGoal)),"), "the selector is wired to the draft"],
      [INVESTMENTS_METHOD_RECORD.ownerWords.includes("a card with heading Investments, and then have a selector called 'Method'") && INVESTMENTS_METHOD_RECORD.amends === RWA_SWITCH_RECORD.id, "his words of 2026-12-25"],
      [GOLD_OPT_IN_SCREEN_RECORD.ownerWords === "wording ok, start the screen where users switch gold on", "his words as typed"],
      [RWA_SERVER_STEP_RECORD.startedOnHisWords === "yes, start the server step" && RWA_SERVER_STEP_RECORD.newOwnerWords.length === 0 && RWA_SERVER_STEP_RECORD.closesOnceDeployed.record === GOLD_PLAN_STAGE5_RECORD.id
        && GOLD_PLAN_STAGE5_RECORD.notBuilt[RWA_SERVER_STEP_RECORD.closesOnceDeployed.notBuilt[0]].startsWith("The server's half of the period record")
        // 2026-12-30: the switch is on, and only because the turn-on record goes through that record's list line by line (it was: the switch stays off).
        && GOLD_CLASS_ENABLED === true && turnOnAccountsFor(GOLD_PLAN_STAGE5_RECORD.id, GOLD_PLAN_STAGE5_RECORD.mustBeSettledBeforeTheSwitchIsOnNow), "the server step closes the lines it names, and the switch is on only with the turn-on record accounting for them"],
      [RWA_SWITCH_RECORD.ownerWords[0].words === "Let's have Include RWA instead, because we'll add tokenized stocks soon." && RWA_SWITCH_RECORD.ownerWords[2].words === "If someone has 1 year timeline - do not let to turn on gold. And tell why on hover. Same if someone turned on gold, dont let to change timeline to 1 year or less", "his later words as typed"],
    ].filter(([ok]) => !ok).map(([, name]) => name);
    return bad.length === 0 || bad.join("; ");
  });
  return checks;
}
