/**
 * onboardingRwa.fixtures — RWA in Onboarding (Ashot, 2026-12-29): asked first and only while the gold class is on; answers with no
 * RWA share are hidden after Crypto & RWA; the share sentence; the Method line; the tour texts; what is saved.
 *
 * OB-1 compares the switched-off flow with what Onboarding did BEFORE this change. The figures in BEFORE were recorded on
 * 2026-12-29 from the untouched code: a SHA-256 of every step, option, message, tour text and saved goal for the three answer
 * sets below, and of the panel's own markup. They are a record, not a result of the code under test — do not regenerate them.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import OnboardingPanel from "../../components/OnboardingPanel";
import GoalSettings from "../../components/GoalSettings";
import PortfolioAllocationDonuts from "../../components/PortfolioAllocationDonuts";
import { GOAL_METHOD_CRYPTO_ONLY, GOAL_METHOD_CRYPTO_RWA, PORT_BALANCE_EMPTY, PORT_BALANCE_EMPTY_RWA } from "../../state/approvedCopy";
import { draftFromSaved, goalFromDraft } from "../../state/goalDraft";
import { FINANCIAL_GOAL_OPTIONS, RISK_OPTIONS, TIMELINE_OPTIONS } from "../../state/goalState";
import { METHOD_CRYPTO_ONLY, METHOD_CRYPTO_RWA, rwaShareReachable } from "../../state/investmentMethod";
import { SCRIPT_CONNECTED, SCRIPT_WELCOME, goalTourMessage, portfolioTourMessage, stepLeadMessage, summaryMessage, type MessageBlock } from "../../state/onboardingScript";
import { buildSavedGoal, goalSetupSteps, initialOnboardingAnswers, onboardingOptions, onboardingRwaSharePct, onboardingStepIds, stepOrdinal, type OnboardingAnswers } from "../../state/onboardingState";
import { sessionFlags } from "../../state/sessionFlags";
import type { SavedGoal } from "../../types/goal";
import { GOLD_CLASS_ENABLED, isGoldClassEnabled, withGoldClass } from "../../wallet/goldClass";
import { rwaShareCellPct } from "../rwaTargetSharePolicy";
import type { FixtureCheck } from "./fixtureCheck";

const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Recorded from the code as it was before RWA was added to Onboarding (2026-12-29).
 *  AMENDED ONCE, the same day, for a change the owner asked for in BOTH flows ("let's remove this as well: You can see your current
 *  allocation on the left."): the sentence left the desktop opener. Measured before the record was touched: only `messages` moved, and
 *  the whole shrank by exactly 3 × 49 characters (16,878 → 16,731) — that sentence in the three answer sets' first desktop message. */
const BEFORE = {
  all: "5c567386533d99199aab199e557278761b7fbb4549ac92c3dc2964f3828be2d2",
  length: 16731,
  sections: { steps: "005972da3168ac0f", total: "19581e27de7ced00", setup: "7857848bbccc7894", ordinals: "298ab8d3d2b03b4b", messages: "e9d65b7f41d76052", tour: "73346606e7fd2239", goalTour: "06e6f22fcaa13cf1", welcome: "82d0e1b1a0ca0fe2", connected: "212c5c0d22150442", saved: "3fcb473f9b94e5ac", initial: "cbda8e14824f2384" } as Record<string, string>,
  panelConnected: "40699a7657a4a4cd0d26f87bf9bce15699c45a8d261b3664c051d890cb2c9901",
  panelDisconnected: "ac89f66d01ba232bdfa935e0173825c508d25941c7d4596eee62df3e6f443132",
  firstMessage: "I’ve updated your Financial Snapshot with your wallet data.\n\nNow let’s personalize your plan. What’s your main financial goal?",
  firstMessageMobile: "Now let’s personalize your plan. What’s your main financial goal?",
  riskAck: "Understood — Medium risk level it is.\nI’ll tune your recommended allocation and growth expectations to match your comfort level.\n\nTo make your plan realistic, I just need a quick sense of your finances.\nWhat’s your monthly income?",
  balanceBullet: "your total portfolio value split between crypto and stables.",
};

/** The three answer sets the record was taken with. None carries a Method answer: it was never asked. */
const SETS: OnboardingAnswers[] = [
  { financial_goal: "build_long_term_wealth", risk_tolerance: "medium", timeline: "5_years", contribution_frequency: "monthly", income: "6000", expenses: "3,500", saving: "500" },
  { financial_goal: "save_for_big_purchase", risk_tolerance: "very_high", timeline: "1_year", contribution_frequency: "occasional", income: "$9000", expenses: "4000", saving: "" },
  { financial_goal: "generate_passive_income", risk_tolerance: "low", timeline: "10_plus_years", contribution_frequency: "biweekly", income: "", expenses: "", saving: "250" },
];
const A = SETS[0];
const withMethod = (method: string, over: Partial<OnboardingAnswers> = {}): OnboardingAnswers => ({ ...A, ...over, method });
const rwa = (over: Partial<OnboardingAnswers> = {}) => withMethod(METHOD_CRYPTO_RWA, over), cryptoOnly = (over: Partial<OnboardingAnswers> = {}) => withMethod(METHOD_CRYPTO_ONLY, over);

/** Everything the flow says and does with the Method question NOT asked, in the shape the record was taken in. */
function flowWithoutMethod(): Record<string, unknown> {
  const setup = goalSetupSteps(false);
  return {
    steps: onboardingStepIds(false), total: onboardingStepIds(false).length, setup, ordinals: [...setup.map((s) => stepOrdinal(s.id)), stepOrdinal("review")],
    messages: SETS.map((a) => [false, true].map((m) => [...setup.map((s) => stepLeadMessage(s.id, a, m)), summaryMessage(a, m)])),
    tour: portfolioTourMessage(A), goalTour: goalTourMessage(A), welcome: SCRIPT_WELCOME, connected: SCRIPT_CONNECTED,
    saved: SETS.map(buildSavedGoal), initial: initialOnboardingAnswers,
  };
}

const noop = () => {};
/** The panel's own markup at its first connected question (or the welcome). The first-open loading beat is skipped, as the record was taken. */
function panelHtml(mode: "connected" | "disconnected", askMethod?: boolean): string {
  const shown = sessionFlags.onboardingIntroShown;
  sessionFlags.onboardingIntroShown = true;
  try {
    return renderToStaticMarkup(createElement(OnboardingPanel, { mode, onConnectWallet: noop, onTryDemo: noop, onDisconnect: noop, onComplete: noop, onTour: noop, tourStage: null, tourGoal: null, onSetTourStage: noop, ...(askMethod === undefined ? {} : { askMethod }) }));
  } finally { sessionFlags.onboardingIntroShown = shown; }
}
const chips = (html: string): string[] => [...html.matchAll(/class="choice-chip"[^>]*>([^<]*)</g)].map((m) => m[1].replace(/&amp;/g, "&"));
const bullets = (m: MessageBlock[]) => m.flatMap((b) => (b.type === "bullets" ? b.items : []));
const values = (step: string, a: OnboardingAnswers) => onboardingOptions(goalSetupSteps(true).find((s) => s.id === step)!, a).map((o) => o.value).join();
const RISKS = RISK_OPTIONS.map((o) => o.value), TIMELINES = TIMELINE_OPTIONS.map((o) => o.value), GOALS = FINANCIAL_GOAL_OPTIONS.map((o) => o.value);
const share = (financialGoal: string, timeline: string, riskTolerance: string) => rwaShareCellPct({ financialGoal, timeline, riskTolerance }) ?? 0;

export function runOnboardingRwaFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, run: () => true | string) => {
    let r: true | string;
    try { r = run(); } catch (e) { r = `threw: ${(e as Error).message}`; }
    checks.push(r === true ? { name, pass: true, detail: "" } : { name, pass: false, detail: r });
  };

  add("OB-1: SWITCH OFF, NOTHING CHANGED — with the gold class off every step, option, message, tour text and saved goal is byte for byte what it was before 2026-12-29 (compared with the record taken from the untouched code), and so is the panel's markup", () => withGoldClass(false, () => {
    const now = flowWithoutMethod(), dump = JSON.stringify(now);
    const moved = Object.keys(BEFORE.sections).filter((k) => sha(JSON.stringify(now[k])).slice(0, 16) !== BEFORE.sections[k]);
    if (moved.length > 0) return `changed since the record: ${moved.join(", ")}`;
    if (sha(dump) !== BEFORE.all || dump.length !== BEFORE.length) return `the flow as a whole differs from the record (${dump.length} characters, was ${BEFORE.length})`;
    const first = goalSetupSteps(false)[0];
    if (stepLeadMessage(first.id, A) !== BEFORE.firstMessage || stepLeadMessage(first.id, A, true) !== BEFORE.firstMessageMobile || stepLeadMessage("monthly_income", A) !== BEFORE.riskAck) return "a message differs from the one written down";
    if (bullets(portfolioTourMessage(A))[0].text !== BEFORE.balanceBullet) return "the tour's Balance Overview line changed";
    if (onboardingStepIds(false).length !== 9 || goalSetupSteps(false).length !== 7 || goalSetupSteps(false).some((s) => s.id === "investment_method")) return "the number of steps changed";
    if (SETS.some((a) => "rwa_opt_in" in buildSavedGoal(a))) return "an RWA answer is saved though none was asked";
    if ("method" in initialOnboardingAnswers) return "the answers start with a Method nobody chose";
    const connected = [panelHtml("connected"), panelHtml("connected", false)], welcome = [panelHtml("disconnected"), panelHtml("disconnected", false)];
    if (connected.some((h) => sha(h) !== BEFORE.panelConnected)) return `the connected panel's markup changed: ${chips(connected[0]).join(" / ")}`;
    if (welcome.some((h) => sha(h) !== BEFORE.panelDisconnected)) return "the welcome panel's markup changed";
    return true;
  }));

  add("OB-2: THE SWITCH DECIDES, AND IT IS ON SINCE 2026-12-30 (owner: \"got it. turn on for everyone. I'll test one more time on real website\"; it was off) — the Onboarding page reads the gold class once and hands it to the panel as `askMethod` (and to the tour's Goal page, OB-11); the panel shows the goal question's five answers and \"Step 2 of 9\" without it, the two Method answers and \"Step 2 of 10\" with it; nothing else in Onboarding reads the switch", () => {
    const off = panelHtml("connected", false), on = panelHtml("connected", true);
    if (GOLD_CLASS_ENABLED !== true) return "the build switch is off";
    if (chips(off).join() !== FINANCIAL_GOAL_OPTIONS.map((o) => o.label).join() || !off.includes("Step 2 of 9") || off !== withGoldClass(true, () => panelHtml("connected", false))) return `switch off: ${chips(off).join(" / ")}`;
    if (chips(on).join("|") !== `${GOAL_METHOD_CRYPTO_RWA}|${GOAL_METHOD_CRYPTO_ONLY}` || !on.includes("Step 2 of 10")) return `switch on: ${chips(on).join(" / ")}`;
    const page = src("pages/OnboardingExperience.tsx"), reads = (rel: string) => (src(rel).match(/isGoldClassEnabled\(|userSwitchedGoldOn\(|GOLD_CLASS_ENABLED/g) ?? []).length;
    if (!page.includes("  const askMethod = isGoldClassEnabled();\n") || !/<OnboardingPanel\s[^>]*askMethod=\{askMethod\}\s*\/>/.test(page) || reads("pages/OnboardingExperience.tsx") !== 1) return "the page does not hand the switch to the panel";
    if (!src("components/OnboardingPanel.tsx").includes("  askMethod = false,\n}: Props) {")) return "the panel asks the Method without being told to";
    return [reads("components/OnboardingPanel.tsx"), reads("state/onboardingScript.ts"), reads("state/onboardingState.ts"), reads("state/investmentMethod.ts")].join() === "0,0,0,0" || "Onboarding reads the switch somewhere else";
  });

  add("OB-3: RWA IS THE FIRST QUESTION — his sentence, after \"Now let’s personalize your plan.\", on desktop and on mobile; two answers under the Goal page's own names; the seven other questions follow in their old order; ten steps", () => {
    const steps = goalSetupSteps(true), [first, ...rest] = steps;
    const q = "First, what would you like to invest in?\n\nBesides crypto, I can put a small share of your portfolio into real-world assets (RWA): tokens backed by assets outside the crypto market.";
    if (first.id !== "investment_method" || JSON.stringify(first.options) !== JSON.stringify([{ value: METHOD_CRYPTO_RWA, label: GOAL_METHOD_CRYPTO_RWA }, { value: METHOD_CRYPTO_ONLY, label: GOAL_METHOD_CRYPTO_ONLY }])) return "the first question is not the Method";
    if (GOAL_METHOD_CRYPTO_RWA !== "Crypto & RWA" || GOAL_METHOD_CRYPTO_ONLY !== "Crypto Only") return "the labels are not the Goal page's";
    if (JSON.stringify(rest) !== JSON.stringify(goalSetupSteps(false))) return "the other questions changed";
    if (stepLeadMessage(first.id, initialOnboardingAnswers) !== `I’ve updated your Financial Snapshot with your wallet data.\n\nNow let’s personalize your plan. ${q}`) return stepLeadMessage(first.id, initialOnboardingAnswers);
    if (stepLeadMessage(first.id, initialOnboardingAnswers, true) !== `Now let’s personalize your plan. ${q}`) return "the mobile message differs";
    if (onboardingStepIds(true).join() !== ["welcome", "investment_method", ...onboardingStepIds(false).slice(1)].join() || stepOrdinal("investment_method", true) !== 2 || stepOrdinal("financial_goal", true) !== 3 || stepOrdinal("review", true) !== 10) return "the progress steps are off";
    const html = panelHtml("connected", true);
    if (chips(html).join("|") !== "Crypto & RWA|Crypto Only" || !html.includes("Step 2 of 10") || !panelHtml("disconnected", true).includes("Step 1 of 10")) return `the panel shows: ${chips(html).join(" / ")}`;
    return true;
  });

  add("OB-4: THE ACKNOWLEDGMENTS, THEN THE GOAL QUESTION — \"Got it — Crypto & RWA.\" and \"Understood — Crypto Only. You can change this anytime on your Goal page.\", the same on mobile; PAXG and gold are named nowhere in Onboarding", () => {
    const goalQ = "What’s your main financial goal?";
    for (const mobile of [false, true]) {
      if (stepLeadMessage("financial_goal", rwa(), mobile) !== `Got it — Crypto & RWA.\n\n${goalQ}`) return stepLeadMessage("financial_goal", rwa(), mobile);
      if (stepLeadMessage("financial_goal", cryptoOnly(), mobile) !== `Understood — Crypto Only. You can change this anytime on your Goal page.\n\n${goalQ}`) return stepLeadMessage("financial_goal", cryptoOnly(), mobile);
    }
    const said: string[] = [SCRIPT_WELCOME, SCRIPT_CONNECTED];
    for (const a of [rwa(), cryptoOnly(), rwa({ financial_goal: "save_for_big_purchase", timeline: "2_years" })]) for (const m of [false, true]) {
      said.push(...goalSetupSteps(true).map((s) => stepLeadMessage(s.id, a, m)), JSON.stringify([summaryMessage(a, m), portfolioTourMessage(a), goalTourMessage(a)]));
    }
    const named = said.find((t) => /paxg|gold/i.test(t));
    return named === undefined || `gold is named: ${named.slice(0, 120)}`;
  });

  add("OB-5: HIDDEN ANSWERS FOLLOW THE SHARE TABLE — after Crypto & RWA, 6 Months and 1 Year are not offered; for a big purchase 2 Years and Not Sure Yet are not offered either; every goal and every risk level stays; every path that is offered ends with a share and every hidden answer has none at any risk level", () => {
    if (values("timeline", rwa()) !== "2_years,5_years,10_plus_years,not_sure_yet") return `a normal goal is offered: ${values("timeline", rwa())}`;
    if (values("timeline", rwa({ financial_goal: "save_for_big_purchase" })) !== "5_years,10_plus_years") return `a big purchase is offered: ${values("timeline", rwa({ financial_goal: "save_for_big_purchase" }))}`;
    // The goal is asked before the timeline: whatever timeline the answers still hold from before must not hide a goal.
    for (const timeline of TIMELINES) if (values("financial_goal", rwa({ timeline })) !== GOALS.join()) return `a goal is hidden while the timeline reads ${timeline}`;
    for (const goal of GOALS) {
      if (!TIMELINES.some((t) => RISKS.some((r) => share(goal, t, r) > 0))) return `${goal} has no timeline with a share, so it would have to be hidden`;
      const offered = values("timeline", rwa({ financial_goal: goal })).split(",");
      const byTable = TIMELINES.filter((t) => RISKS.some((r) => share(goal, t, r) > 0));
      if (offered.join() !== byTable.join()) return `${goal}: offered ${offered.join()}, the table gives ${byTable.join()}`;
      for (const timeline of offered) {
        const risks = values("risk_tolerance", rwa({ financial_goal: goal, timeline }));
        if (risks !== RISKS.filter((r) => share(goal, timeline, r) > 0).join() || risks !== RISKS.join()) return `${goal} ${timeline}: risk levels offered ${risks}`;
        for (const risk of RISKS) if (onboardingRwaSharePct(rwa({ financial_goal: goal, timeline, risk_tolerance: risk })) == null) return `${goal} ${timeline} ${risk} was offered and has no share`;
      }
    }
    // Questions that have nothing to do with the share are never filtered.
    for (const id of ["investment_method", "contribution_frequency"]) if (values(id, rwa()) !== goalSetupSteps(true).find((s) => s.id === id)!.options!.map((o) => o.value).join()) return `${id} lost an option`;
    if (!rwaShareReachable({}) || rwaShareReachable({ timeline: "1_year" }) || !rwaShareReachable({ timeline: "2_years" }) || rwaShareReachable({ financialGoal: "save_for_big_purchase", timeline: "2_years" }) || !rwaShareReachable({ financialGoal: "save_for_big_purchase" })) return "rwaShareReachable disagrees with the table";
    return true;
  });

  add("OB-6: THE HIDING IS READ FROM THE POLICY AND THE PANEL USES IT — no timeline or goal is written into the Onboarding code, and the panel draws its answers from onboardingOptions", () => {
    const state = src("state/onboardingState.ts"), method = src("state/investmentMethod.ts"), panel = src("components/OnboardingPanel.tsx");
    const reach = method.slice(method.indexOf("const SHARE_MENUS"));
    if (/6_months|1_year|2_years|not_sure_yet|10_plus_years|save_for_big_purchase/.test(state) || /_months|_years?\b|not_sure|big_purchase/.test(reach) || reach.length < 100) return "an answer is written into the code";
    if (!state.includes("return options.filter((o) => rwaShareReachable({ ...given, [field]: o.value }));")) return "onboardingOptions does not ask the policy";
    return (panel.includes("{onboardingOptions(currentStep!, answers).map((o) => (") && !panel.includes("currentStep!.options!.map") && !panel.includes("GOAL_SETUP_STEPS")) || "the panel does not draw its answers from onboardingOptions";
  });

  add("OB-7: THE SHARE SENTENCE — after the risk answer with Crypto & RWA: 4% for Medium and 5 Years, halves for 2 Years (1.5%, 2.5%), one step down for a big purchase; whole numbers stay whole; it stands between the risk acknowledgment and the income question", () => {
    const sentence = (over: Partial<OnboardingAnswers>) => stepLeadMessage("monthly_income", rwa(over)).split("\n\n")[1];
    const want: [Partial<OnboardingAnswers>, string][] = [
      [{}, "4"], [{ risk_tolerance: "low", timeline: "2_years" }, "1.5"], [{ risk_tolerance: "high", timeline: "2_years" }, "2.5"], [{ risk_tolerance: "very_low", timeline: "not_sure_yet" }, "1"],
      [{ risk_tolerance: "very_high", timeline: "10_plus_years" }, "5"], [{ financial_goal: "save_for_big_purchase" }, "2"], [{ financial_goal: "save_for_big_purchase", risk_tolerance: "low", timeline: "10_plus_years" }, "1.5"],
    ];
    for (const [over, pct] of want) if (sentence(over) !== `With your answers, about ${pct}% of your portfolio would go to RWA.`) return `${JSON.stringify(over)}: ${sentence(over)}`;
    for (const goal of GOALS) for (const timeline of TIMELINES) for (const risk of RISKS) {
      const a = rwa({ financial_goal: goal, timeline, risk_tolerance: risk }), pct = share(goal, timeline, risk), text = stepLeadMessage("monthly_income", a);
      if (pct > 0 ? !text.includes(`about ${pct}% of your portfolio would go to RWA.`) : text.includes("RWA")) return `${goal} ${timeline} ${risk}: ${text}`;
    }
    const full = "Understood — Medium risk level it is.\nI’ll tune your recommended allocation and growth expectations to match your comfort level.\n\nWith your answers, about 4% of your portfolio would go to RWA.\n\nTo make your plan realistic, I just need a quick sense of your finances.\nWhat’s your monthly income?";
    return (stepLeadMessage("monthly_income", rwa()) === full && stepLeadMessage("monthly_income", rwa(), true) === full) || stepLeadMessage("monthly_income", rwa());
  });

  add("OB-8: CRYPTO ONLY — nothing is hidden at any question and no share sentence is said; after the Method acknowledgment every message is the one a user gets with the switch off", () => {
    for (const goal of GOALS) for (const timeline of TIMELINES) {
      const a = cryptoOnly({ financial_goal: goal, timeline });
      for (const step of goalSetupSteps(true)) if (step.options && onboardingOptions(step, a) !== step.options) return `${step.id} is filtered for Crypto Only`;
      if (onboardingRwaSharePct(a) !== null) return "a share is worked out for Crypto Only";
    }
    for (const a of SETS) for (const m of [false, true]) for (const step of goalSetupSteps(false).slice(1)) {
      if (stepLeadMessage(step.id, { ...a, method: METHOD_CRYPTO_ONLY }, m) !== stepLeadMessage(step.id, a, m)) return `${step.id} reads differently for Crypto Only`;
      if (step.options && onboardingOptions(step, a) !== step.options) return `${step.id} is filtered with the question never asked`;
    }
    return !stepLeadMessage("monthly_income", cryptoOnly()).includes("RWA") || "a share sentence is said for Crypto Only";
  });

  add("OB-9: THE PLAN SUMMARY HAS A METHOD LINE — after Risk level, with the chosen label, on desktop and mobile; with the question never asked the summary has its six old lines", () => {
    for (const m of [false, true]) {
      const line = (a: OnboardingAnswers) => bullets(summaryMessage(a, m)).map((b) => `${b.label}: ${b.text}`);
      if (line(rwa()).join(" | ") !== "Goal: Build Long-Term Wealth | Timeline: 5 years | Risk level: Medium | Method: Crypto & RWA | Monthly income: $6,000 | Monthly expenses: $3,500 | Contribution: $500 per month") return line(rwa()).join(" | ");
      if (line(cryptoOnly())[3] !== "Method: Crypto Only" || line(cryptoOnly()).length !== 7) return line(cryptoOnly()).join(" | ");
      if (line(A).length !== 6 || line(A).some((l) => l.startsWith("Method"))) return "a Method line shows though it was never asked";
      if (JSON.stringify(summaryMessage(rwa(), m).filter((b) => b.type === "p")) !== JSON.stringify(summaryMessage(A, m).filter((b) => b.type === "p"))) return "the summary's sentences changed";
    }
    return true;
  });

  add("OB-10: THE TOUR AND THE EMPTY PORTFOLIO NAME RWA ONLY FOR A USER WHO CHOSE IT — \"…split between crypto, stables and RWA.\" in the tour; \"Your split between crypto, stablecoins and RWA will appear here.\" on the empty Portfolio, only with RWA saved on AND the gold class on", () => {
    const balance = (a: OnboardingAnswers) => bullets(portfolioTourMessage(a))[0];
    if (balance(rwa()).label !== "Balance Overview" || balance(rwa()).text !== "your total portfolio value split between crypto, stables and RWA.") return balance(rwa()).text;
    if (balance(cryptoOnly()).text !== BEFORE.balanceBullet || balance(A).text !== BEFORE.balanceBullet) return "the tour changed for a user without RWA";
    if (JSON.stringify(portfolioTourMessage(rwa())).replace(", stables and RWA.", " and stables.") !== JSON.stringify(portfolioTourMessage(A))) return "more than the one line differs";
    if (PORT_BALANCE_EMPTY !== "Your split between crypto and stablecoins will appear here." || PORT_BALANCE_EMPTY_RWA !== "Your split between crypto, stablecoins and RWA will appear here.") return "the empty line's wording";
    const goal = (over: Partial<SavedGoal>): SavedGoal => ({ ...buildSavedGoal(A), ...over });
    const empty = (g?: SavedGoal) => renderToStaticMarkup(createElement(PortfolioAllocationDonuts, { positions: [], completeness: null, ...(g ? { goal: g } : {}) }));
    const says = (html: string) => (html.includes(PORT_BALANCE_EMPTY_RWA) ? "rwa" : html.includes(PORT_BALANCE_EMPTY) ? "plain" : "neither");
    const got = [says(withGoldClass(true, () => empty(goal({ rwa_opt_in: true })))), says(withGoldClass(true, () => empty(goal({ rwa_opt_in: false })))), says(withGoldClass(true, () => empty(goal({})))), says(withGoldClass(true, () => empty())), says(withGoldClass(false, () => empty(goal({ rwa_opt_in: true })))), says(withGoldClass(false, () => empty()))];
    if (got.join() !== "rwa,plain,plain,plain,plain,plain") return `the empty Portfolio says: ${got.join()}`;
    if (withGoldClass(false, () => empty(goal({ rwa_opt_in: true })) !== empty())) return "with the switch off the empty Portfolio differs for a goal with RWA";
    return src("components/RealWalletPortfolio.tsx").includes("completeness={rail.portfolioCompleteness} goal={goal} />") || "the Portfolio does not pass the goal to its charts";
  });

  add("OB-11: THE ANSWER IS SAVED AS THE GOAL PAGE SAVES IT — Crypto & RWA stores rwa_opt_in true, Crypto Only stores false, never asked stores nothing; the goal is the very object the Goal page's Method would write; the tour and Finish both commit it", () => {
    const base = buildSavedGoal(A);
    if (buildSavedGoal(rwa()).rwa_opt_in !== true || buildSavedGoal(cryptoOnly()).rwa_opt_in !== false || "rwa_opt_in" in base) return "the stored answer is wrong";
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(buildSavedGoal(rwa()), goalFromDraft({ ...draftFromSaved(base), rwa: true }, base, true)) || !same(buildSavedGoal(cryptoOnly()), goalFromDraft(draftFromSaved({ ...base, rwa_opt_in: false }), { ...base, rwa_opt_in: false }, true))) return "the Goal page would save a different goal";
    if (!same({ ...buildSavedGoal(rwa()), rwa_opt_in: undefined }, { ...base, rwa_opt_in: undefined })) return "something besides rwa_opt_in changed";
    // The tour's Goal page keeps the answer if the previewed plan were saved again — with its Method card shown (as it is since
    // 2026-12-29, read-only: GO-4 in rwaOptIn.fixtures) or hidden.
    if ([true, false].some((shown) => goalFromDraft({ ...draftFromSaved(buildSavedGoal(rwa())), income: "9000" }, buildSavedGoal(rwa()), shown).rwa_opt_in !== true)) return "the tour's Goal page drops the answer";
    const tourPage = src("pages/OnboardingExperience.tsx");
    if (tourPage && !tourPage.includes("        rwaAvailable={askMethod}\n")) return "the tour's Goal page does not show the Method that was asked";
    const panel = src("components/OnboardingPanel.tsx"), app = src("App.tsx");
    return (panel.includes("const finishGoal = () => tourGoal ?? buildSavedGoal(answers);") && panel.includes("onClick={() => onComplete(buildSavedGoal(answers))}") && app.includes("setTourGoal(buildSavedGoal(answers));") && /const handleOnboardingComplete = \(goal: SavedGoal\) => \{\s*setSavedGoal\(goal\);/.test(app)) || "the answers are not committed as before";
  });

  add("OB-12: GOING BACK — Undo steps back one question and clears that question's answer, so the Method can only be changed after the goal, timeline and risk answers were cleared and are asked again under the new Method; Restart clears everything", () => {
    const panel = src("components/OnboardingPanel.tsx");
    if (!/const prevStep = steps\[prev\];\s*setAnswers\(\(a\) => \(\{\s*\.\.\.a,\s*\[prevStep\.draftKey\]:\s*prevStep\.fieldType === "currency" \? "" : initialOnboardingAnswers\[prevStep\.draftKey\],\s*\}\)\);\s*setStepIndex\(prev\);/.test(panel)) return "Undo no longer clears the answer it steps back over";
    if (!/const restart = \(\) => \{\s*setAnswers\(initialOnboardingAnswers\);\s*setStepIndex\(0\);/.test(panel)) return "Restart no longer clears the answers";
    // Cleared = the Method is unanswered again, so nothing is hidden and nothing would be saved until it is answered anew.
    const cleared: OnboardingAnswers = { ...rwa(), method: initialOnboardingAnswers.method };
    return (cleared.method === undefined && values("timeline", cleared) === TIMELINES.join() && !("rwa_opt_in" in buildSavedGoal(cleared))) || "a cleared Method still acts";
  });

  add("OB-13: ONBOARDING HAS ITS OWN REVIEW PAGE (owner, 2026-12-29: \"build the page to test it, like we did for gold\") — /testing/onboarding, behind the same build-time gate as the other review pages, drawn by the gold review page with its own title and its own list of checked cases; five groups A to E; every case key is used once; the tour's Goal page has its cases; the gold page no longer lists Onboarding", () => {
    const app = src("App.tsx"), route = src("pages/internalTestingRoute.ts"), page = src("pages/OnboardingTestingPage.tsx"), cases = src("pages/goldTesting/onboardingCases.tsx"), gold = src("pages/goldTesting/goldCases.ts");
    if (!app) return true; // sources are not readable where the checks run from a bundle only
    if (!route.includes('export const ONBOARDING_TESTING_PAGE_ROUTE = "/testing/onboarding";')) return "the route constant";
    if (!app.includes('const OnboardingTestingPage = lazy(() => import("./pages/OnboardingTestingPage"));') || !/isTestingPageEnabled\(\) &&\s*typeof window !== "undefined" &&\s*window\.location\.pathname === ONBOARDING_TESTING_PAGE_ROUTE\s*\) \{\s*return \(\s*<Suspense fallback=\{null\}>\s*<OnboardingTestingPage \/>/.test(app)) return "the page is not registered behind the testing gate";
    if (!page.includes('groups: ONBOARDING_CASE_GROUPS, route: ONBOARDING_TESTING_PAGE_ROUTE, title: "Onboarding cases", checkedKey: "wealthsmith.onboardingTesting.checked.v1"') || !page.includes("<CaseReviewPage page={PAGE} />")) return "the page is not the review page with its own title and checked list";
    const keys = [...cases.matchAll(/\{ key: "([a-z0-9-]+)", title: "/g)].map((m) => m[1]), letters = [...cases.matchAll(/\{ letter: "([A-Z])", title: "[^"]+", cases: [A-Z_]+ \}/g)].map((m) => m[1]);
    if (letters.join("") !== "ABCDE" || keys.length !== 20 || new Set(keys).size !== keys.length || keys.some((k) => !k.startsWith("onb-"))) return `groups ${letters.join("")}, ${keys.length} cases, ${new Set(keys).size} different keys`;
    if (!["onb-rwa-goal-tour", "onb-crypto-only-goal-tour", "onb-off-goal-tour"].every((k) => keys.includes(k))) return "the tour's Goal page has no case";
    return (!/onboarding/i.test(gold) && !gold.includes('letter: "H"')) || "the gold page still lists Onboarding";
  });

  add("OB-14: A REVIEW CASE THAT FORCES THE SWITCH OFF STILL SHOWS IT OFF NOW THAT THE BUILD IS ON (2026-12-30) \u2014 the review page calls the Onboarding page's own function inside the scope (pages/goldTesting/onboardingCases.tsx, ExperienceInScope); React draws the page's children AFTER that call has returned, when the build's own value (on) is back, so a child that asked the switch then would read ON (measured here with a probe). The page asks once, inside its own function, and hands the answer down as props (OB-2). Its two children that show the switch, drawn here exactly that way (read in the scope, drawn after it): forced off \u2014 the goal question's five answers, \"Step 2 of 9\", no Method answer, and the tour's Goal page has no Investments card even for a goal saved with RWA on; forced on \u2014 the two Method answers, \"Step 2 of 10\" and the Investments card", () => {
    if (GOLD_CLASS_ENABLED !== true) return "the build switch is off";
    const seen: { inScope: boolean | null; child: boolean | null } = { inScope: null, child: null };
    const Probe = () => { seen.child = isGoldClassEnabled(); return null; };
    const goal = { ...buildSavedGoal(SETS[0]), rwa_opt_in: true } as SavedGoal;
    // As pages/OnboardingExperience.tsx does it: one read in the page's own function, then the children as elements.
    const Scoped = ({ on, stage }: { on: boolean; stage: "goal" | null }) => withGoldClass(on, () => {
      const askMethod = isGoldClassEnabled();
      seen.inScope = askMethod;
      return createElement("div", null, createElement(Probe),
        stage === "goal" ? createElement(GoalSettings, { savedGoal: goal, onSaveGoal: noop, pushToast: noop, editingDisabled: true, rwaAvailable: askMethod }) : null,
        createElement(OnboardingPanel, { mode: "connected", onConnectWallet: noop, onTryDemo: noop, onDisconnect: noop, onComplete: noop, onTour: noop, tourStage: null, tourGoal: null, onSetTourStage: noop, askMethod }));
    });
    const page = (on: boolean, stage: "goal" | null) => {
      const shown = sessionFlags.onboardingIntroShown;
      sessionFlags.onboardingIntroShown = true;
      try { return renderToStaticMarkup(createElement(Scoped, { on, stage })); } finally { sessionFlags.onboardingIntroShown = shown; }
    };
    const off = page(false, null);
    // The concern itself, measured: inside the scope the switch reads off, and a child drawn afterwards reads the build (on).
    if (seen.inScope !== false || seen.child !== true || isGoldClassEnabled() !== true) return `the scope: inside ${seen.inScope}, a child ${seen.child}`;
    const on = page(true, null), offGoal = page(false, "goal"), onGoal = page(true, "goal");
    const method = GOAL_METHOD_CRYPTO_RWA.replace("&", "&amp;"), investments = (html: string) => />Investments</.test(html);
    if (chips(off).join() !== FINANCIAL_GOAL_OPTIONS.map((o) => o.label).join() || !off.includes("Step 2 of 9") || off.includes(method) || /\bRWA\b/.test(off)) return `forced off: ${chips(off).join(" / ")}`;
    if (chips(on).join("|") !== `${GOAL_METHOD_CRYPTO_RWA}|${GOAL_METHOD_CRYPTO_ONLY}` || !on.includes("Step 2 of 10")) return `forced on: ${chips(on).join(" / ")}`;
    if (investments(offGoal) || /\bRWA\b/.test(offGoal)) return "forced off: the tour's Goal page shows the Investments card";
    if (!investments(onGoal) || !onGoal.includes(method)) return "forced on: the tour's Goal page has no Investments card";
    const pageSrc = src("pages/OnboardingExperience.tsx"), cases = src("pages/goldTesting/onboardingCases.tsx");
    if (pageSrc && (!pageSrc.includes("        rwaAvailable={askMethod}\n") || !pageSrc.includes("  const askMethod = isGoldClassEnabled();\n") || (pageSrc.match(/askMethod/g) ?? []).length !== 4)) return "the page no longer hands its one read to both children";
    return (!cases || (cases.includes("  return withGoldClass(goldClassOn, () => OnboardingExperience(props));\n") && (cases.match(/render: chatAsToday\(/g) ?? []).length === 2 && cases.includes("return <OnboardingStage steps={steps} goldClassOn={false} />; };"))) || "the review page no longer forces the switch this way";
  });

  return checks;
}
