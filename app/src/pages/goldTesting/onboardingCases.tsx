/**
 * Onboarding with the RWA question, one case at a time, at /testing/onboarding (Ashot, 2026-12-29: "build the page to test it, like
 * we did for gold"; the cases were group H of /testing/gold before). It is the REAL Onboarding page (desktop), called with the gold
 * class on, exactly as goalCases.tsx calls the Goal page. Nothing in the product was changed for this page: a case reaches its
 * state by pressing the conversation's own answers and typing into its own amount field, the way a user would, so Smith types
 * every message on the way (a late case takes some seconds to arrive).
 *
 * There is no wallet here. The page beside the conversation is the real one for a wallet that is not read, and what Finish would
 * save is shown in a line of this test page, above the app.
 */
import { useEffect, useState } from "react";
import PageHeader from "../../components/PageHeader";
import PortfolioAllocationDonuts from "../../components/PortfolioAllocationDonuts";
import ToastHost, { type ToastData } from "../../components/ToastHost";
import { GOAL_METHOD_CRYPTO_ONLY, GOAL_METHOD_CRYPTO_RWA, ONBOARDING_SEND, ONBOARDING_UNDO } from "../../state/approvedCopy";
import { buildSavedGoal } from "../../state/onboardingState";
import { sessionFlags } from "../../state/sessionFlags";
import type { SavedGoal } from "../../types/goal";
import { withGoldClass } from "../../wallet/goldClass";
import OnboardingExperience, { type TourStage } from "../OnboardingExperience";
import type { GoldCase, GoldCaseGroup } from "./goldCase";
import { GOLD_GOAL } from "./GoldRailStage";

/** Press the answer or button with this text · type an amount and send it · press a header button by its name. */
type Step = string | { amount: string } | { named: string };

const panel = () => document.querySelector(".onboarding-panel");
const buttons = () => [...(panel()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.disabled);
/** Does one step if the conversation is ready for it (Smith has finished typing, so the answers are live). */
function act(step: Step): boolean {
  if (typeof step === "string") {
    const b = buttons().find((x) => x.textContent?.trim() === step);
    b?.click();
    return b !== undefined;
  }
  if ("named" in step) {
    const b = buttons().find((x) => x.getAttribute("aria-label") === step.named);
    b?.click();
    return b !== undefined;
  }
  const field = panel()?.querySelector<HTMLInputElement>("#onb-amount");
  if (!field || field.disabled) return false;
  if (field.value !== step.amount) {
    // Typed the way a browser does it, so the conversation's own field takes the value.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, step.amount);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return false;
  }
  return act({ named: ONBOARDING_SEND });
}

function OnboardingStage({ steps, goldClassOn = true }: { steps: Step[]; goldClassOn?: boolean }) {
  const [tourStage, setTourStage] = useState<TourStage>(null);
  const [tourGoal, setTourGoal] = useState<SavedGoal | null>(null);
  const [toasts, setToasts] = useState<ToastData[]>([]);
  // What Finish handed over. Kept on the page (a toast would be gone before the reviewer looks).
  const [finished, setFinished] = useState<SavedGoal | null>(null);
  const toast = (message: string, helper?: string) => setToasts((t) => [...t, { id: Date.now(), message, helper, variant: "info" }]);
  useEffect(() => {
    let i = 0;
    const timer = setInterval(() => {
      if (i >= steps.length) clearInterval(timer);
      else if (act(steps[i])) i += 1;
    }, 150);
    return () => clearInterval(timer);
  }, [steps]);
  return (
    <>
      {finished && (
        <p className="testing-page__cell-label" role="status" style={{ margin: 0, padding: "10px 16px" }}>
          Test page: Onboarding ends here and the Dashboard opens. Saved Method: {finished.rwa_opt_in === undefined ? "nothing saved" : finished.rwa_opt_in ? `${GOAL_METHOD_CRYPTO_RWA} (rwa_opt_in: true)` : `${GOAL_METHOD_CRYPTO_ONLY} (rwa_opt_in: false)`}
        </p>
      )}
      <ExperienceInScope
        goldClassOn={goldClassOn}
        mode="connected" tourStage={tourStage} tourGoal={tourGoal} onSetTourStage={setTourStage} onSaveTourGoal={setTourGoal} pushToast={toast}
        onConnectWallet={() => {}} onTryDemo={() => {}}
        onDisconnect={() => toast("Test page: Undo at the first question disconnects the wallet.")}
        onTour={(answers) => { setTourGoal(buildSavedGoal(answers)); setTourStage("portfolio"); }}
        onComplete={setFinished}
      />
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </>
  );
}
/**
 * The page's own function, called inside the scope, so it sees the gold class as on, tells the conversation to ask the Method and
 * shows the Method on the tour's Goal page. With `goldClassOn` false it sees the class as off, as the product had it until 2026-12-30
 * (the page reads the switch once, here, and hands it down: its children are drawn after the scope has ended — OB-14).
 */
function ExperienceInScope({ goldClassOn, ...props }: Parameters<typeof OnboardingExperience>[0] & { goldClassOn: boolean }) {
  return withGoldClass(goldClassOn, () => OnboardingExperience(props));
}

const RWA = GOAL_METHOD_CRYPTO_RWA, CRYPTO = GOAL_METHOD_CRYPTO_ONLY, WEALTH = "Build Long-Term Wealth", BIG = "Save For Big Purchase", UNDO: Step = { named: ONBOARDING_UNDO };
const MONEY: Step[] = [{ amount: "6000" }, { amount: "3500" }, "Monthly", { amount: "500" }];
/** The loading picture Smith shows once per visit is skipped, so every case starts at the conversation. */
const chat = (...steps: Step[]) => () => { sessionFlags.onboardingIntroShown = true; return <OnboardingStage steps={steps} />; };
/** The same conversation with the gold class forced off (the product until 2026-12-30; it is on since), so the RWA question is not asked. */
const chatAsToday = (...steps: Step[]) => () => { sessionFlags.onboardingIntroShown = true; return <OnboardingStage steps={steps} goldClassOn={false} />; };
const NO_WALLET = "This test page has no wallet, so the Dashboard beside the conversation is empty.";
const ANSWERS = "Crypto & RWA, Build Long-Term Wealth, 5 Years, Medium, income $6,000, expenses $3,500, Monthly, $500";
const SLOW = "The page answers every question by itself, which takes about 15 seconds.";

const QUESTION: GoldCase[] = [
  { key: "onb-rwa-question", title: "The first question is about RWA", setup: `A new user has just connected a wallet. ${NO_WALLET}`,
    look: ["Smith says \"I’ve updated your Financial Snapshot with your wallet data.\" then \"Now let’s personalize your plan. First, what would you like to invest in?\" and, in a paragraph of its own, \"Besides crypto, I can put a small share of your portfolio into real-world assets (RWA): tokens backed by assets outside the crypto market.\"", "Two answers: Crypto & RWA and Crypto Only, the same names as Method on the Goal page.", "The progress bar is at step 2 of 10 (a fifth filled), not 2 of 9.", "Gold and PAXG are not named."], render: chat() },
  { key: "onb-rwa-goal", title: "Crypto & RWA: the goal question", setup: "Crypto & RWA was chosen.",
    look: ["Smith says \"Got it — Crypto & RWA.\" and then \"What’s your main financial goal?\"", "All five goals are offered: Retire Early, Build Long-Term Wealth, Generate Passive Income, Save For Big Purchase and Not Sure Yet.", "Your answer \"Crypto & RWA\" stands above it."], render: chat(RWA) },
  { key: "onb-off-today", title: "With gold switched off: no RWA question", setup: `The same new user with gold switched off in the build, as the app was until 2026-12-30. ${NO_WALLET}`,
    look: ["After \"Now let’s personalize your plan.\" Smith asks \"What’s your main financial goal?\" straight away.", "The five goals are the answers. Crypto & RWA and Crypto Only are not offered.", "The progress bar is at step 2 of 9."],
    steps: ["Answer the questions: all six timelines are offered, no sentence names RWA, and the summary has no Method line."], render: chatAsToday() },
];

const HIDDEN: GoldCase[] = [
  { key: "onb-rwa-timeline", title: "Crypto & RWA: the timeline question", setup: "Crypto & RWA was chosen, then Build Long-Term Wealth. Any goal except Save For Big Purchase gives the same.",
    look: ["Smith says \"Great — focusing on Build Long-Term Wealth. I’ll align your projections and recommendations around that outcome.\" and asks \"What’s your time horizon for this goal? Just roughly is fine.\"", "Four timelines are offered: 2 Years, 5 Years, 10+ Years and Not Sure Yet.", "6 Months and 1 Year are not offered at all, because they have no RWA share."], render: chat(RWA, WEALTH) },
  { key: "onb-rwa-big-purchase", title: "Crypto & RWA, big purchase: the timeline question", setup: "Crypto & RWA was chosen, then Save For Big Purchase.",
    look: ["Smith says \"Great — focusing on Save For Big Purchase.\"", "Only 5 Years and 10+ Years are offered.", "2 Years and Not Sure Yet are missing too: a big purchase has no RWA share with them."], render: chat(RWA, BIG) },
  { key: "onb-rwa-risk", title: "Crypto & RWA: every risk level is offered", setup: "Crypto & RWA, Build Long-Term Wealth, 5 Years.",
    look: ["Smith says \"Got it—you’re aiming to build long-term wealth with a 5 year timeline.\" and asks for the risk level.", "All five are offered: Very Low, Low, Medium, High and Very High. Each of them has an RWA share."], render: chat(RWA, WEALTH, "5 Years") },
];

const SHARE: GoldCase[] = [
  { key: "onb-rwa-share", title: "After the risk answer: the RWA share", setup: "Crypto & RWA, Build Long-Term Wealth, 5 Years, Medium.",
    look: ["Smith's answer has one new sentence: \"With your answers, about 4% of your portfolio would go to RWA.\"", "It stands between \"Understood — Medium risk level it is. I’ll tune your recommended allocation and growth expectations to match your comfort level.\" and \"To make your plan realistic, I just need a quick sense of your finances. What’s your monthly income?\""], render: chat(RWA, WEALTH, "5 Years", "Medium") },
  { key: "onb-rwa-share-half", title: "The RWA share with 2 Years", setup: "Crypto & RWA, Build Long-Term Wealth, 2 Years, High. 2 Years gives half of the full share (High is 5%).",
    look: ["The sentence says \"With your answers, about 2.5% of your portfolio would go to RWA.\"", "The half percent is printed as \"2.5%\", not rounded."], steps: ["Press Undo twice (the arrow at the top of the conversation) and choose another timeline or risk level to see its share: 2 Years with Medium gives \"2%\", with Low \"1.5%\"."], render: chat(RWA, WEALTH, "2 Years", "High") },
  { key: "onb-rwa-big-purchase-share", title: "The RWA share for a big purchase", setup: "Crypto & RWA, Save For Big Purchase, 5 Years, Medium. A big purchase with 5 Years gets what other goals get with 2 Years: half of the full share.",
    look: ["The sentence says \"With your answers, about 2% of your portfolio would go to RWA.\"", "Build Long-Term Wealth with the same answers says \"4%\" (the case \"After the risk answer\")."], render: chat(RWA, BIG, "5 Years", "Medium") },
  { key: "onb-rwa-summary", title: "The plan summary with Method", setup: `${ANSWERS}. ${SLOW}`,
    look: ["Under \"Your personalized plan is ready.\" and \"Here’s what I’ve used:\" there are seven lines.", "The new one comes after \"Risk level — Medium\": \"Method — Crypto & RWA\".", "The others are as before: Goal — Build Long-Term Wealth, Timeline — 5 years, Monthly income — $6,000, Monthly expenses — $3,500, Contribution — $500 per month.", "Two buttons: Open Portfolio and Finish Onboarding."], render: chat(RWA, WEALTH, "5 Years", "Medium", ...MONEY) },
];

const CRYPTO_ONLY: GoldCase[] = [
  { key: "onb-crypto-only", title: "Crypto Only: every timeline is offered", setup: "Crypto Only was chosen, then Build Long-Term Wealth.",
    look: ["Above, Smith answered \"Understood — Crypto Only. You can change this anytime on your Goal page.\" and asked for the goal.", "All six timelines are offered: 6 Months, 1 Year, 2 Years, 5 Years, 10+ Years and Not Sure Yet."], render: chat(CRYPTO, WEALTH) },
  { key: "onb-crypto-only-risk", title: "Crypto Only: no RWA sentence", setup: "Crypto Only, Build Long-Term Wealth, 1 Year, Medium.",
    look: ["Smith says \"Understood — Medium risk level it is. I’ll tune your recommended allocation and growth expectations to match your comfort level.\" and goes straight on to \"To make your plan realistic, I just need a quick sense of your finances. What’s your monthly income?\"", "There is no sentence about RWA.", "From here on the conversation is the one a user gets with gold switched off."],
    steps: ["Answer the remaining questions: the summary shows \"Method — Crypto Only\", and the Portfolio tour says \"your total portfolio value split between crypto and stables.\""], render: chat(CRYPTO, WEALTH, "1 Year", "Medium") },
  { key: "onb-rwa-undo", title: "Going back to change the answer", setup: "Crypto & RWA and Build Long-Term Wealth were chosen, then Undo was pressed twice. Undo takes back one answer at a time, so the goal went first and then the Method.",
    look: ["The RWA question is asked again: \"First, what would you like to invest in?\"", "Both earlier answers are gone from the conversation.", "There is no other way back: the Method cannot change while a later answer is kept."],
    steps: ["Choose Crypto Only, then a goal: all six timelines are offered.", "Open More (the button beside Undo) and press Restart Onboarding: it clears everything too."], render: chat(RWA, WEALTH, UNDO, UNDO) },
];

const AFTER: GoldCase[] = [
  { key: "onb-rwa-tour", title: "The Portfolio tour names RWA", setup: `${ANSWERS}, then Open Portfolio. ${SLOW} This test page has no wallet, so the Portfolio beside the conversation stays grey, as while loading.`,
    look: ["Smith says \"Here’s your portfolio.\" and \"You can see:\"", "The first line reads \"Balance Overview — your total portfolio value split between crypto, stables and RWA.\"", "The rest of the tour is as before. Two buttons: Open Goal and Finish Onboarding."],
    steps: ["Press Open Goal to go on to the tour's Goal page (the next case)."], render: chat(RWA, WEALTH, "5 Years", "Medium", ...MONEY, "Open Portfolio") },
  { key: "onb-rwa-goal-tour", title: "The tour's Goal page shows the Method", setup: `${ANSWERS}, then Open Portfolio and Open Goal. ${SLOW}`,
    look: ["Smith says \"This is your Goal page, where you can review and update your plan details anytime.\"", "The Goal page beside the conversation ends with a card \"Investments\": Method, Crypto & RWA.", "The cards above it show the answers just given: Financial Goal Build Long-Term Wealth, Risk Tolerance Medium, Income $ 6000, Expenses $ 3500, Monthly Contribution $ 500, Contribution Frequency Monthly, Timeline 5 Years.", "Nothing can be changed here: the Edit Mode switch is greyed out, and on hover it says \"Unable to edit your goal during the onboarding.\"", "One button in the conversation: Finish Setup."],
    steps: ["Press Finish Setup: the line at the top of this test page says \"Saved Method: Crypto & RWA (rwa_opt_in: true)\"."], render: chat(RWA, WEALTH, "5 Years", "Medium", ...MONEY, "Open Portfolio", "Open Goal") },
  { key: "onb-crypto-only-goal-tour", title: "The tour's Goal page after Crypto Only", setup: `Crypto Only, Build Long-Term Wealth, 1 Year, Medium, income $6,000, expenses $3,500, Monthly, $500, then Open Portfolio and Open Goal. ${SLOW}`,
    look: ["Smith told this user \"You can change this anytime on your Goal page.\" The page shows where: the card \"Investments\" reads Method, Crypto Only.", "Timeline reads 1 Year.", "The Edit Mode switch is greyed out here too. The Method can be changed on the Goal page once Onboarding is finished."], render: chat(CRYPTO, WEALTH, "1 Year", "Medium", ...MONEY, "Open Portfolio", "Open Goal") },
  { key: "onb-off-goal-tour", title: "With gold switched off: the tour's Goal page", setup: `With gold switched off in the build, as the app was until 2026-12-30: Build Long-Term Wealth, 5 Years, Medium, income $6,000, expenses $3,500, Monthly, $500, then Open Portfolio and Open Goal. ${SLOW}`,
    look: ["The Goal page has no \"Investments\" card: the Method was never asked.", "Its last card is \"Contribution and Timeline\"."], render: chatAsToday(WEALTH, "5 Years", "Medium", ...MONEY, "Open Portfolio", "Open Goal") },
  { key: "onb-rwa-finish", title: "Finishing saves the Method", setup: `${ANSWERS}, then Finish Onboarding. ${SLOW} In the app the Dashboard opens next. Here a line of this test page, above the app, says what was saved.`,
    look: ["The line at the top says \"Test page: Onboarding ends here and the Dashboard opens. Saved Method: Crypto & RWA (rwa_opt_in: true)\".", "It is the same saved answer as Method on the Goal page."], render: chat(RWA, WEALTH, "5 Years", "Medium", ...MONEY, "Finish Onboarding") },
  { key: "onb-empty-portfolio", title: "Empty Portfolio with RWA on", setup: "The Portfolio's two charts for a wallet that holds nothing, when the saved goal has Method set to Crypto & RWA. Only the charts are drawn here.",
    look: ["Under Balance Overview: \"Your split between crypto, stablecoins and RWA will appear here.\"", "With Crypto Only it stays \"Your split between crypto and stablecoins will appear here.\""],
    render: () => (
      <div className="app-shell"><div className="dashboard"><main className="dashboard__main">
        <PageHeader header={{ title: "Portfolio" }} />
        {/* Called, not mounted, so the charts see the gold class as on (PortfolioTestingPage.tsx). */}
        {withGoldClass(true, () => PortfolioAllocationDonuts({ positions: [], completeness: null, goal: GOLD_GOAL }))}
      </main></div></div>
    ) },
  { key: "onb-by-hand", title: "The whole conversation, to try by hand", setup: `Nothing is pressed for you. ${NO_WALLET}`,
    look: ["Every answer, Undo and Restart Onboarding work here as in the app."], steps: ["Try both answers to the first question and compare the timelines offered.", "Open Portfolio, then Open Goal: the Goal page shows the Method you chose.", "Finish Onboarding or Finish Setup shows what would be saved, in a line above the app."], render: chat() },
];

/** Every Onboarding case of /testing/onboarding, in the order to go through them. */
export const ONBOARDING_CASE_GROUPS: GoldCaseGroup[] = [
  { letter: "A", title: "The RWA question", cases: QUESTION },
  { letter: "B", title: "Answers that are hidden", cases: HIDDEN },
  { letter: "C", title: "Percentage and summary", cases: SHARE },
  { letter: "D", title: "Crypto Only and going back", cases: CRYPTO_ONLY },
  { letter: "E", title: "After Onboarding", cases: AFTER },
];
