/**
 * planCases — the monthly plan with a PAXG part, in every state (/testing/gold). Months that need an earlier purchase, skip or
 * wait are built with the product's own functions, never written by hand.
 *
 * Every case stands on the 10th of the current month, 10:00 UTC, unless it says otherwise: "25 hours ago" then never falls in
 * the month before, whatever day the page is opened on.
 */
import {
  contributionPeriodAt, markGoldBoughtInApp, markGoldSwapSent, markLegCompleted, markSolBoughtInApp, markSolSwapSent, skipGoldPart,
  type ContributionPeriodRecord,
} from "../../suggestions/contributionSchedule";
import type { SavedGoal } from "../../types/goal";
import type { GoldCase } from "./goldCase";
import { moveGoldClock } from "./goldClock";
import GoldRailStage, { GOLD_GOAL, lastMonth, NO_GOLD_GOAL, openedMonth, type DeriveOptions, type GoldStageControls, type GoldStageSetup, type GoldWallet } from "./GoldRailStage";

type Rec = ContributionPeriodRecord;
const SEC = 1_000, MIN = 60 * SEC, HOUR = 60 * MIN;
/** $1,000 free above the $3,000 Safety Buffer: the month is $960 of SOL and $40 of PAXG. */
const W: GoldWallet = { solUsd: 5400, usdcUsd: 4000 };
/** The same wallet after its SOL, its PAXG, or both were bought. */
const SOL_DONE: GoldWallet = { solUsd: 6360, usdcUsd: 3040 };
const GOLD_DONE: GoldWallet = { solUsd: 5400, usdcUsd: 3960, paxg: 0.011111 };
const ALL_DONE: GoldWallet = { solUsd: 6360, usdcUsd: 3000, paxg: 0.011111 };
const raw = (usd: number) => String(Math.round(usd * 1e6));
const goal = (change: Partial<SavedGoal>): SavedGoal => ({ ...GOLD_GOAL, ...change });

const dayOfMonth = (day: number, hour = 10, minute = 0, back = 0) => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, day, hour, minute); };
const plan = (s: Partial<GoldStageSetup>, at: () => number = () => dayOfMonth(10)) => () => {
  moveGoldClock(at() - Date.now());
  return <GoldRailStage setup={{ wallet: W, record: opened, open: "plan", ...s }} />;
};

// ── Months ──
/** This month, $40 of PAXG in it, opened a minute ago. */
const opened = (now: number): Rec => openedMonth(W, lastMonth(now), now - MIN)!;
const goldSent = (now: number, ago: number, usdc = 4000): Rec => markGoldSwapSent(openedMonth(W, lastMonth(now), now - ago - MIN)!, { walletUsdcRawBefore: raw(usdc), walletPaxgRawBefore: "0", nowMs: now - ago });
/** SOL bought, and the wallet has shown it. */
const solBought = (now: number): Rec => openedMonth(SOL_DONE, markSolBoughtInApp(opened(now), { walletUsdcRawBefore: raw(4000), nowMs: now - 40 * SEC }), now - 20 * SEC)!;
const bothBought = (now: number): Rec => openedMonth(ALL_DONE, markGoldBoughtInApp(solBought(now), { walletUsdcRawBefore: raw(3040), nowMs: now - 10 * SEC }), now - 5 * SEC)!;
const solBoughtGoldSkipped = (now: number): Rec => skipGoldPart(solBought(now), now - 10 * SEC);
const finish = (r: Rec, now: number): Rec => r.legs.reduce((x, l) => markLegCompleted(x, l.targetId, l.targetId === "usdc" ? "usdc_held" : "in_app_swap", now), r);
/** `before` periods of this frequency, each finished without PAXG: their shares have added up. */
const finishedPeriods = (g: SavedGoal, before: number) => (now: number): Rec | null => {
  const starts: number[] = [];
  for (let at = now; starts.length < before;) { const p = contributionPeriodAt(g.contribution_frequency, at); if (!p) break; at = p.dueAtMs - 1; starts.unshift(at); }
  return starts.reduce<Rec | null>((r, at) => { const o = openedMonth(W, r, at - MIN, { goal: g }); return o && finish(o, at); }, null);
};
/** An occasional plan; `second`: the one after a finished first. PAXG's share is $40 each time. */
const OCCASIONAL = goal({ contribution_frequency: "occasional" });
const OCCASIONAL_ANY = goal({ contribution_frequency: "occasional", monthly_saving_goal: null });
const occasional = (now: number, second: boolean): Rec => {
  const first = openedMonth(W, null, now - 10 * MIN, { goal: OCCASIONAL })!;
  return second ? openedMonth(W, finish(first, now - 8 * MIN), now - 5 * MIN, { goal: OCCASIONAL })! : first;
};

// ── What the reviewer cannot do in the product ──
/** The change comes once the review is open: some of these states hide the card its review opens from. */
const onceOpen = (run: (c: GoldStageControls) => void) => (c: GoldStageControls) => {
  const timer = setInterval(() => { if (document.querySelector('[role="dialog"]')) { clearInterval(timer); run(c); } }, 200);
};
const walletBecomes = (label: string, wallet: GoldWallet) => ({ pretend: [{ label, run: onceOpen((c) => c.setWallet(() => wallet)) }], press: [label] });
const wait = (label: string, ms: number) => ({ label, run: (c: GoldStageControls) => c.wait(ms) });
/** The blockchain answers about the purchase this browser sent. */
const chain = (label: string, answer: "confirmed" | "failed") => ({ label, run: (c: GoldStageControls) => c.chainSays(answer) });
const shows = (label: string, wallet: GoldWallet) => ({ label, run: (c: GoldStageControls) => { c.setWallet(() => wallet); c.readWallet(); } });
const rwa = (on: boolean) => ({ label: on ? "Change Method to Crypto & RWA" : "Change Method to Crypto Only", run: (c: GoldStageControls) => c.setGoal((g) => ({ ...g, rwa_opt_in: on })) });
const WITH_BTC_ETH: Partial<DeriveOptions> = { btc: "0.0033", eth: "0.1" };

export const PLAN_CASES: GoldCase[] = [
  // ── The normal path ──
  {
    key: "plan-first-month-card", title: "First month: the plan card",
    setup: "The user saves $1,000 a month and has just switched RWA on. 4% of it, $40, is for PAXG.",
    look: ["The card has two rows: SOL $960 and PAXG $40. Every month is the same until RWA reaches its target."],
    steps: ["Press Review on the plan card."],
    render: plan({ record: undefined, open: undefined }),
  },
  {
    key: "plan-adding-up", title: "Small monthly amount: no PAXG in the first month",
    setup: "The user saves $200 a month. 4% of it is $8, less than the smallest PAXG purchase of $10.",
    look: ["SOL is 100%, $200.", "Below it, a PAXG row with \"—\". Its info icon: \"PAXG’s part is $8, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.\"", "Behind the review, \"Buy PAXG\" is the Top Pick: \"Swap $376 of USDC to PAXG to reach your target.\" It uses USDC that the plan does not need."],
    render: plan({ goal: goal({ monthly_saving_goal: 200 }), record: undefined }),
  },
  {
    key: "plan-ready-card", title: "Small monthly amount: PAXG joins in the second month",
    setup: "The same $200 a month. Last month's $8 and this month's $8 make $16, so PAXG can be bought.",
    look: ["The card has two rows: SOL $184 and PAXG $16."],
    steps: ["Press Review on the plan card."],
    render: plan({ open: undefined, goal: goal({ monthly_saving_goal: 200 }), record: finishedPeriods(goal({ monthly_saving_goal: 200 }), 1) }),
  },
  {
    key: "plan-ready-holding", title: "PAXG can be bought, and some is already held",
    setup: "The $1,000 a month again. The wallet already holds a little PAXG ($72).",
    look: ["Both rows have an active button.", "The PAXG row also shows the amount in tokens: \"≈ 0.011111 PAXG\". With no PAXG in the wallet, that part is missing."],
    render: plan({ wallet: { ...W, paxg: 0.02 }, record: lastMonth }),
  },
  {
    key: "plan-big-first-month", title: "Monthly amount with cents",
    setup: "The user saves $1,333.33 a month. 4% of it is $53.33.",
    look: ["PAXG is 4%, $53.33.", "Cents show because the monthly amount has cents."],
    render: plan({ record: undefined, goal: goal({ monthly_saving_goal: 1333.33 }), wallet: { solUsd: 5400, usdcUsd: 4500 } }),
  },
  {
    key: "plan-limit-500", title: "The most PAXG in one month: $500",
    setup: "Very High risk and $15,000 a month. 5% of it would be $750, but one purchase is at most $500.",
    look: ["PAXG is $500 and SOL is $14,500.", "An info icon beside $500 says why it is $500. It shows only when the limit made the amount smaller."],
    steps: ["Hover over the icon beside $500."],
    render: plan({ record: undefined, wallet: { solUsd: 80000, usdcUsd: 40000 }, goal: goal({ risk_tolerance: "very_high", timeline: "10_plus_years", financial_goal: "retire_early", monthly_saving_goal: 15000 }) }),
  },
  {
    key: "plan-usdc-arrived", title: "Three parts: USDC is done, SOL and PAXG are left",
    setup: "The user had too little USDC when the month started, then added $1,000.",
    look: ["USDC $353 is \"Allocated\".", "SOL $607 and PAXG $40 can both be bought.", "Close the review: the card says \"You have $647 left to invest in SOL and PAXG.\""],
    render: plan({ record: (now) => openedMonth({ solUsd: 5400, usdcUsd: 3100 }, lastMonth(now), now - MIN), wallet: { solUsd: 5400, usdcUsd: 4100 } }),
  },
  {
    key: "plan-small-contribution", title: "Very small amount: SOL keeps its $50, no PAXG",
    setup: "The user saves $55 a month. $2.20 a month is for PAXG, and after five months that is $11. Buying it would leave $44, less than the smallest SOL purchase of $50.",
    look: ["SOL is 100%, $55.", "Below it, a PAXG row with \"—\". Its info icon: \"PAXG’s part is $11, but buying it would leave less than $50 for SOL. PAXG joins your plan when your contribution covers both.\"", "The figure stays at $11 for as long as PAXG is left out for this reason: next month the icon says $11 again. (Until 2026-12-31 it kept growing: $13 next month, then $15.)", "Until 2026-12-30 this month was PAXG $11 and USDC $44, with no SOL."],
    render: plan({ goal: goal({ monthly_saving_goal: 55 }), record: (now) => lastMonth(now, { beforeUsd: 6.6, ownUsd: 2.2 }) }),
  },
  // ── No PAXG, or less of it ──
  {
    key: "plan-last-purchase", title: "Last purchase before the target",
    setup: "This month's share is $40, but only $25 is missing to the RWA target.",
    look: ["PAXG is $25, not $40."],
    render: plan({ wallet: { solUsd: 16470, usdcUsd: 9475.2, paxg: 0.293 }, record: lastMonth }),
  },
  {
    key: "plan-target-reached", title: "RWA is at its target when the month starts",
    setup: "The wallet holds $1,080 of PAXG, which is the 4% target.",
    look: ["There is no PAXG row. The plan is only SOL and USDC."],
    render: plan({ wallet: { solUsd: 16470, usdcUsd: 9450, paxg: 0.3 }, record: lastMonth }),
  },
  {
    key: "plan-small-portfolio", title: "Small portfolio: RWA already has enough",
    setup: "A $5,000 portfolio with $144 of PAXG. The Dashboard recommends less than that, because the Safety Buffer comes first.",
    look: ["PAXG is not in the plan: \"Your plan needs 1,000 USDC: $1,000 to buy SOL.\"", "The plan card itself is hidden until USDC is added."],
    render: plan({ open: undefined, wallet: { solUsd: 1856, usdcUsd: 3000, paxg: 0.04 }, record: lastMonth }),
  },
  {
    key: "plan-no-price", title: "PAXG has no price when the month starts",
    setup: "The wallet holds some PAXG but the price of PAXG could not be loaded.",
    look: ["The plan is SOL and USDC. PAXG is a row with \"—\" and an info icon that says why.", "If the price comes back before anything is bought, PAXG $40 is in the plan.", "After SOL is bought, PAXG stays out this month, and the icon no longer says it will be added."],
    steps: ["Hover over the icon beside \"—\"."],
    render: plan({ wallet: { solUsd: 16470, usdcUsd: 9450, paxg: 0.15, paxgPriced: false }, record: lastMonth, pretend: [shows("The price comes back", { solUsd: 16470, usdcUsd: 9450, paxg: 0.15 })] }),
  },
  {
    key: "plan-buffer-incomplete", title: "Safety Buffer is not full: no monthly plan",
    setup: "The wallet has $1,500 of USDC. The Safety Buffer needs $3,000.",
    look: ["The only suggestion is \"Top Up Your Safety Buffer\". There is no plan card and no PAXG."],
    render: plan({ open: undefined, wallet: { solUsd: 16470, usdcUsd: 1500 }, record: lastMonth }),
  },
  // ── Not enough USDC ──
  {
    key: "plan-usdc-short", title: "Not enough USDC for the plan",
    setup: "Only $100 of USDC is free above the Safety Buffer. The plan needs $1,000.",
    look: ["\"Add USDC for Your Plan\" names every part: \"$607 to buy SOL, $40 to buy PAXG and $353 to keep in USDC.\"", "The plan card is hidden until USDC is added."],
    steps: ["Press Review on that card."],
    render: plan({ open: undefined, record: lastMonth, wallet: { solUsd: 5400, usdcUsd: 3100 } }),
  },
  {
    key: "plan-usdc-short-review", title: "Add USDC for Your Plan: the review",
    setup: "The same wallet, with the review of that suggestion open.",
    look: ["Needed $1,000, available $100, still needed $900.", "The sentence includes \"$40 to buy PAXG\"."],
    render: plan({ open: { cardId: "contribution_get_usdc" }, record: lastMonth, wallet: { solUsd: 5400, usdcUsd: 3100 } }),
  },
  {
    key: "plan-usdc-none", title: "No free USDC at all",
    setup: "The wallet has exactly the $3,000 of its Safety Buffer.",
    look: ["\"Add $1,000 of USDC\". The sentence stops after the parts and does not say how much is already available."],
    render: plan({ open: undefined, record: lastMonth, wallet: { solUsd: 5400, usdcUsd: 3000 } }),
  },
  {
    key: "plan-usdc-short-open", title: "USDC drops while the review is open",
    setup: "The plan review was open when $900 of USDC left the wallet. This page makes that change by itself.",
    look: ["The banner: \"Add 900 USDC to Continue\".", "Both swap buttons are greyed. Hover each one to see how much USDC is missing.", "PAXG: \"Your USDC goes to SOL first. PAXG needs $40 on top of that.\""],
    render: plan({ ...walletBecomes("$900 of USDC leaves the wallet", { solUsd: 5400, usdcUsd: 3100 }) }),
  },
  {
    key: "plan-sol-first", title: "Enough USDC for SOL, not for PAXG",
    setup: "$975 of USDC is free. SOL needs $960 and PAXG needs $40.",
    look: ["SOL can be bought. PAXG is greyed.", "Hover \"Swap USDC for PAXG\": \"Add $25 of USDC to your wallet to buy PAXG.\"", "Close the review: both \"Add USDC for Your Plan\" and the plan card show."],
    render: plan({ record: lastMonth, wallet: { solUsd: 5400, usdcUsd: 3975 } }),
  },
  {
    key: "plan-no-sol-usdc-short", title: "No SOL in the plan: PAXG can be bought",
    setup: "The wallet has a lot of SOL, so this month is PAXG $40 and USDC $960. $500 of USDC is free.",
    look: ["PAXG can be bought, although \"Add 500 USDC to Continue\" shows above it.", "Only the USDC part waits for more USDC."],
    render: plan({ record: lastMonth, wallet: { solUsd: 16470, usdcUsd: 3500 } }),
  },
  {
    key: "plan-paxg-left-short", title: "SOL is bought, too little USDC left for PAXG",
    setup: "After SOL was bought, $30 of USDC left the wallet. This page makes that change by itself. $10 is free.",
    look: ["PAXG: \"Needs $40 of USDC in your wallet. $10 is available.\"", "Hover the greyed button: \"Add $30 of USDC to your wallet to buy PAXG.\"", "Close the review: only \"Add USDC for Your Plan\" shows, for $30."],
    render: plan({ record: solBought, wallet: SOL_DONE, ...walletBecomes("$30 of USDC leaves the wallet", { solUsd: 6360, usdcUsd: 3010 }) }),
  },
  // ── Buying, one after the other ──
  {
    key: "plan-paxg-sent", title: "PAXG was sent and is being confirmed",
    setup: "The user approved the PAXG purchase and closed the swap. It is not confirmed yet.",
    look: ["PAXG shows \"Pending\". Hover it: \"Your PAXG purchase was sent and is being confirmed.\"", "SOL is greyed. Hover it: \"Your other purchase is still being confirmed.\""],
    steps: ["Press \"The blockchain says it worked\" at the top and wait 5 seconds. PAXG becomes \"Allocated\".", "Then press \"The wallet shows the PAXG\". SOL can be bought.", "Or press Start Over, then \"The blockchain says it failed\". In 5 seconds both PAXG and SOL can be bought again."],
    render: plan({ followed: true, record: (now) => goldSent(now, 10 * SEC), pretend: [chain("The blockchain says it worked", "confirmed"), shows("The wallet shows the PAXG", GOLD_DONE), chain("The blockchain says it failed", "failed")] }),
  },
  {
    key: "plan-paxg-unclear", title: "USDC is gone, but no PAXG shows",
    setup: "10 minutes after the purchase, the $40 of USDC has left the wallet and no PAXG shows. The blockchain gave no answer.",
    look: ["PAXG shows \"Pending\" and says: \"We couldn’t confirm your PAXG purchase yet. This can take up to 24 hours.\"", "SOL is greyed."],
    steps: ["Press \"Wait 24 hours\" at the top. The plan opens again."],
    render: plan({ record: (now) => goldSent(now, 10 * MIN), wallet: { solUsd: 5400, usdcUsd: 3960 }, pretend: [wait("Wait 24 hours", 24 * HOUR)] }),
  },
  {
    key: "plan-paxg-unclear-over", title: "24 hours later: PAXG can be bought again",
    setup: "Rare: a day has passed and the blockchain never gave an answer. The $40 of USDC is still gone and no PAXG shows.",
    look: ["PAXG is no longer \"Pending\", and SOL can be bought.", "The PAXG row says: \"We couldn’t verify your last PAXG purchase. After buying SOL, you’ll need another $40 for PAXG.\""],
    steps: ["Press \"USDC is added\" at the top. PAXG can be bought, and the row says: \"We couldn’t verify your last PAXG purchase.\""],
    render: plan({ followed: true, record: (now) => goldSent(now, 25 * HOUR), wallet: { solUsd: 5400, usdcUsd: 3960 }, pretend: [shows("USDC is added", { solUsd: 5400, usdcUsd: 4960 })] }),
  },
  {
    key: "plan-paxg-other-device-worked", title: "A day later, on another device: it worked",
    setup: "PAXG was bought on a phone, and the phone was closed at once. A day later the app is opened on this computer, and no PAXG shows in the wallet.",
    look: ["In a second or two PAXG becomes \"Allocated\": this computer asks the blockchain too.", "Nobody is asked for another $40."],
    render: plan({ followed: "confirmed", record: (now) => goldSent(now, 25 * HOUR), wallet: { solUsd: 5400, usdcUsd: 3960 } }),
  },
  {
    key: "plan-paxg-other-device-failed", title: "A day later, on another device: it failed",
    setup: "The same, but the purchase failed. The $40 of USDC was spent on something else.",
    look: ["In a second or two the PAXG row says: \"Your last PAXG purchase didn’t go through. After buying SOL, you’ll need another $40 for PAXG.\""],
    render: plan({ followed: "failed", record: (now) => goldSent(now, 25 * HOUR), wallet: { solUsd: 5400, usdcUsd: 3960 } }),
  },
  {
    key: "plan-paxg-never-landed", title: "The PAXG purchase never went through",
    setup: "The purchase was sent, but the USDC never left the wallet.",
    look: ["First, PAXG shows \"Pending\".", "As soon as the blockchain says so, both PAXG and SOL can be bought again.", "The PAXG row says: \"Your last PAXG purchase didn’t go through.\""],
    steps: ["Press \"The blockchain says it failed\" at the top and wait 5 seconds.", "Or press Start Over, then \"Wait 4 minutes\": without an answer from the blockchain, the wallet's USDC settles it."],
    render: plan({ followed: true, record: (now) => goldSent(now, 10 * SEC), pretend: [chain("The blockchain says it failed", "failed"), wait("Wait 4 minutes", 4 * MIN)] }),
  },
  {
    key: "plan-paxg-just-bought", title: "PAXG was just bought, the wallet is not updated yet",
    setup: "The PAXG purchase is confirmed. The balances on screen are still the old ones.",
    look: ["PAXG is \"Allocated\", $40 invested.", "SOL stays greyed for up to 3 minutes. Hover it: \"Updating your balance. This can take up to 3 minutes.\""],
    steps: ["Press \"The wallet shows the PAXG\" at the top. SOL can be bought."],
    render: plan({ record: (now) => markGoldBoughtInApp(opened(now), { walletUsdcRawBefore: raw(4000), nowMs: now - 10 * SEC }), pretend: [shows("The wallet shows the PAXG", GOLD_DONE)] }),
  },
  {
    key: "plan-paxg-bought", title: "PAXG is bought, SOL is left",
    setup: "PAXG was bought first, and the wallet shows it.",
    look: ["PAXG is \"Allocated\". SOL can be bought.", "Close the review: the card says \"You have $960 left to invest in SOL.\""],
    render: plan({ record: (now) => markGoldBoughtInApp(opened(now), { walletUsdcRawBefore: raw(4000), nowMs: now - 30 * SEC }), wallet: GOLD_DONE }),
  },
  {
    key: "plan-sol-sent", title: "SOL was sent, PAXG waits",
    setup: "The user approved the SOL purchase first. It is not confirmed yet.",
    look: ["SOL shows \"Pending\". Hover it: \"Your SOL purchase was sent and is being confirmed.\"", "PAXG is greyed. Hover it: \"Your other purchase is still being confirmed.\""],
    steps: ["Press \"The wallet shows the SOL\" at the top to finish it.", "Or start over and press \"Wait 4 minutes\": the purchase never went through, and both can be bought again. The SOL row says: \"Your last SOL purchase didn’t go through.\""],
    render: plan({ record: (now) => markSolSwapSent(opened(now), { walletUsdcRawBefore: raw(4000), nowMs: now - 10 * SEC }), pretend: [shows("The wallet shows the SOL", SOL_DONE), wait("Wait 4 minutes", 4 * MIN)] }),
  },
  {
    key: "plan-sol-just-bought", title: "SOL was just bought, the wallet is not updated yet",
    setup: "The SOL purchase is confirmed. The balances on screen are still the old ones.",
    look: ["SOL is \"Allocated\", $960 invested.", "PAXG stays greyed for up to 3 minutes. Hover it: \"Updating your balance. This can take up to 3 minutes.\""],
    steps: ["Press \"The wallet shows the SOL\" at the top. PAXG can be bought."],
    render: plan({ record: (now) => markSolBoughtInApp(opened(now), { walletUsdcRawBefore: raw(4000), nowMs: now - 10 * SEC }), pretend: [shows("The wallet shows the SOL", SOL_DONE)] }),
  },
  {
    key: "plan-sol-bought", title: "SOL is bought, PAXG is left",
    setup: "SOL was bought first, and the wallet shows it.",
    look: ["SOL is \"Allocated\". PAXG can be bought.", "Close the review: the card says \"You have $40 left to invest in PAXG.\""],
    render: plan({ record: solBought, wallet: SOL_DONE }),
  },
  {
    key: "plan-finished-review", title: "Both are bought: the finished review",
    setup: "SOL was bought before. The PAXG arrives while the review is open. This page makes that change by itself.",
    look: ["Both rows are \"Allocated\": $1,000 invested, $0 remaining.", "The button at the bottom is now \"Done\"."],
    steps: ["Press Done. The plan card is replaced by \"Monthly Investment Complete\"."],
    render: plan({ record: (now) => markGoldSwapSent(solBought(now), { walletUsdcRawBefore: raw(3040), walletPaxgRawBefore: "0", nowMs: now - 10 * SEC }), wallet: SOL_DONE, ...walletBecomes("The wallet shows the PAXG", ALL_DONE) }),
  },
  {
    key: "plan-finished", title: "Both are bought: the month is complete",
    setup: "SOL and PAXG were both bought this month.",
    look: ["\"Monthly Investment Complete\": \"You’ve invested $1,000 according to your financial plan.\"", "It counts the days to the next contribution."],
    render: plan({ open: undefined, record: bothBought, wallet: ALL_DONE }),
  },
  // ── PAXG cannot be bought, or is skipped ──
  {
    key: "plan-paxg-unavailable", title: "PAXG can't be bought right now",
    setup: "A part of the wallet could not be read, so the app does not offer PAXG.",
    look: ["The PAXG row has no text. Hover the greyed button: \"PAXG can’t be bought right now.\"", "\"Skip\" is active. \"Swap USDC for PAXG\" is greyed.", "SOL can still be bought."],
    steps: ["Press Skip."],
    render: plan({ walletReadPartial: true }),
  },
  {
    key: "plan-paxg-unavailable-after-sol", title: "SOL is bought, then PAXG can't be bought",
    setup: "SOL was bought. The wallet also holds a little PAXG from elsewhere, and its price is now missing.",
    look: ["The PAXG row offers \"Skip\".", "Close the review: the card still says \"You have $40 left to invest in PAXG.\""],
    steps: ["Press Skip. The month is finished."],
    render: plan({ record: solBought, wallet: { ...SOL_DONE, paxg: 0.05, paxgPriced: false } }),
  },
  {
    key: "plan-skipped", title: "PAXG is skipped, SOL is left",
    setup: "PAXG could not be bought, and the user pressed Skip. This page presses it by itself. SOL is not bought yet.",
    look: ["PAXG is \"Skipped\", with a small undo arrow beside it and no second line.", "The amount remaining drops to $960.", "Close the review: the card says \"Remaining\" beside SOL and \"Skipped\" beside PAXG."],
    steps: ["Press the undo arrow: PAXG is open again, and $1,000 remains."],
    render: plan({ walletReadPartial: true, press: ["Skip"] }),
  },
  {
    key: "plan-finished-skipped-review", title: "PAXG is skipped last: the finished review",
    setup: "SOL was bought before. PAXG could not be bought, and the user pressed Skip. This page presses it by itself.",
    look: ["SOL is \"Allocated\" and PAXG is \"Skipped\": $960 invested, $0 remaining.", "The button at the bottom is now \"Done\"."],
    render: plan({ record: solBought, wallet: { ...SOL_DONE, paxg: 0.05, paxgPriced: false }, press: ["Skip"] }),
  },
  {
    key: "plan-finished-skipped", title: "PAXG was skipped: the month is complete",
    setup: "SOL was bought and PAXG was skipped.",
    look: ["\"Monthly Investment Complete\" says $960, not $1,000."],
    render: plan({ open: undefined, record: solBoughtGoldSkipped, wallet: SOL_DONE }),
  },
  {
    key: "plan-target-reached-after", title: "RWA reaches its target during the month",
    setup: "SOL was bought and PAXG $40 is left. Then PAXG arrives from somewhere else, and RWA is at its 4% target.",
    look: ["After: PAXG closes by itself. It is \"Skipped\", with an info icon that says why: \"Your RWA share has reached your target.\"", "The month is finished, with $960 invested."],
    steps: ["Press \"PAXG arrives from another wallet\" at the top.", "Press Done. The card says \"Monthly Investment Complete\"."],
    render: plan({ record: solBought, wallet: SOL_DONE, pretend: [shows("PAXG arrives from another wallet", { ...SOL_DONE, paxg: 0.11 })] }),
  },
  {
    key: "plan-cut-after-start", title: "PAXG becomes smaller during the month",
    setup: "SOL was bought. PAXG arrived from somewhere else, so only $25 is missing to the RWA target, not $40.",
    look: ["PAXG is $25 and can be bought.", "The info icon at the end of the PAXG line says why it is no longer $40, and that the other $15 stays in USDC.", "\"$960 invested\" and \"$25 remaining\"."],
    render: plan({ record: solBought, wallet: { ...SOL_DONE, paxg: 0.1013 } }),
  },
  {
    key: "plan-with-gold-sale", title: "PAXG was left in the plan, and RWA is far above target",
    setup: "SOL was bought. Then a lot of PAXG arrived from somewhere else: RWA is 13.3%.",
    look: ["\"Rebalance Your Allocation\": \"Swap $1,006 of PAXG to USDC to reach your target.\"", "The plan asks for no PAXG: \"Monthly Investment Complete\", further down."],
    render: plan({ open: undefined, record: solBought, wallet: { ...SOL_DONE, paxg: 0.4 } }),
  },
  // ── On hold ──
  {
    key: "plan-buffer-drops", title: "Safety Buffer drops while the review is open",
    setup: "SOL was bought. Then $580 of USDC left the wallet, and the Safety Buffer is no longer full. This page makes that change by itself.",
    look: ["The banner: \"Top up your Safety Buffer first\".", "The PAXG button is greyed.", "Close the review: the plan card is replaced by \"Complete Your Safety Buffer\"."],
    render: plan({ record: solBought, wallet: SOL_DONE, ...walletBecomes("$580 of USDC leaves the wallet", { solUsd: 6360, usdcUsd: 2460 }) }),
  },
  {
    key: "plan-on-hold", title: "The plan is on hold while the review is open",
    setup: "SOL was bought. Then the app read the wallet again, but the prices could not be loaded. This page makes that change by itself.",
    look: ["The banner: \"This contribution is on hold. We couldn’t load some prices. You can continue once they load.\" \"Refresh\" is below it.", "The PAXG button is greyed."],
    steps: ["Press Refresh. This page lets the first try fail: the banner stays.", "Press Refresh again. The prices load, the banner goes and PAXG can be bought."],
    render: plan({ record: solBought, wallet: SOL_DONE, pretend: [{ label: "Prices fail to load", run: onceOpen((c) => c.setOptions({ pricesFailed: true })) }], refreshTries: 2, press: ["Prices fail to load"] }),
  },
  // ── The next month ──
  {
    key: "plan-next-after-purchase", title: "Next month, after PAXG was bought",
    setup: "SOL and PAXG were both bought last month. A new month has started.",
    look: ["PAXG is $40 again.", "SOL is $828. USDC $132 is already \"Allocated\"."],
    render: plan({ record: () => bothBought(dayOfMonth(10, 10, 0, 1)), wallet: { solUsd: 6360, usdcUsd: 4000, paxg: 0.011111 } }),
  },
  {
    key: "plan-next-after-skip", title: "Next month, after PAXG was skipped",
    setup: "SOL was bought and PAXG was skipped last month. A new month has started.",
    look: ["PAXG is $40 again, not $80. The skipped $40 is not carried over.", "SOL is $854. USDC $106 is already \"Allocated\"."],
    render: plan({ record: () => solBoughtGoldSkipped(dayOfMonth(10, 10, 0, 1)), wallet: { solUsd: 6360, usdcUsd: 4040 } }),
  },
  {
    key: "plan-next-not-bought", title: "Next month, after PAXG was left open",
    setup: "Last month the user bought SOL, but neither bought nor skipped PAXG. A new month has started.",
    look: ["PAXG is $40 again, not $80. Last month's $40 is not added."],
    render: plan({ record: () => solBought(dayOfMonth(10, 10, 0, 1)), wallet: { solUsd: 6360, usdcUsd: 4040 } }),
  },
  {
    key: "plan-next-month-waits", title: "New month, but last month's PAXG is still on its way",
    setup: "The PAXG purchase was sent two minutes before midnight on the last day. It is now the 1st.",
    look: ["The title still names last month. PAXG shows \"Pending\" and SOL is greyed.", "Hover the greyed button: \"Your next plan opens once your PAXG purchase is confirmed.\""],
    steps: ["Press \"The wallet shows the PAXG\" at the top. The plan of the new month takes its place."],
    render: plan({ record: (now) => goldSent(now - 7 * MIN, 0), wallet: { solUsd: 5400, usdcUsd: 3960 }, pretend: [shows("The wallet shows the PAXG", GOLD_DONE)] }, () => dayOfMonth(1, 0, 5)),
  },
  // ── Method changed during the month ──
  {
    key: "plan-switched-off", title: "RWA is switched off, nothing bought yet",
    setup: "$1,000 a month. This month has $960 for SOL and $40 for PAXG.",
    look: ["Before: SOL $960 and PAXG $40.", "After: only SOL, $1,000. No PAXG row.", "Switched on again: SOL $960 and PAXG $40 are back."],
    steps: ["Press \"Change Method to Crypto Only\" at the top.", "Then press \"Change Method to Crypto & RWA\"."],
    render: plan({ pretend: [rwa(false), rwa(true)] }),
  },
  {
    key: "plan-switched-off-after-sol", title: "RWA is switched off after SOL was bought",
    setup: "SOL $960 is bought and PAXG $40 is left.",
    look: ["After: PAXG is \"Skipped\" and the month is finished, with $960 invested.", "The info icon beside \"Skipped\" says why: \"RWA is switched off in your goal.\""],
    steps: ["Press \"Change Method to Crypto Only\" at the top.", "Press Done."],
    render: plan({ record: solBought, wallet: SOL_DONE, pretend: [rwa(false)] }),
  },
  {
    key: "plan-switched-off-while-sent", title: "RWA is switched off while PAXG is on its way",
    setup: "The PAXG purchase was sent and is not confirmed yet.",
    look: ["After switching off, PAXG stays \"Pending\".", "If the purchase never went through, the PAXG row goes away and SOL is $1,000."],
    steps: ["Press \"Change Method to Crypto Only\" at the top.", "Press \"Wait 4 minutes\".", "Or start over, change Method to Crypto Only and press \"The wallet shows the PAXG\": the row becomes \"Allocated\"."],
    render: plan({ record: (now) => goldSent(now, 10 * SEC), pretend: [rwa(false), wait("Wait 4 minutes", 4 * MIN), shows("The wallet shows the PAXG", GOLD_DONE)] }),
  },
  {
    key: "plan-switched-on", title: "RWA is switched on: PAXG joins at once",
    setup: "The user saves $1,000 a month and had RWA off. Only SOL is in the plan.",
    look: ["Before: SOL $1,000. After: SOL $960 and PAXG $40."],
    steps: ["Press \"Change Method to Crypto & RWA\" at the top."],
    render: plan({ goal: NO_GOLD_GOAL, record: undefined, pretend: [rwa(true)] }),
  },
  {
    key: "plan-switched-on-large", title: "RWA is switched on, small monthly amount",
    setup: "The user saves $200 a month and had RWA off. 4% of it is $8, less than the smallest PAXG purchase of $10.",
    look: ["A PAXG row appears, with \"—\". Its info icon: \"PAXG’s part is $8, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.\"", "Close the review: a \"Buy PAXG\" card has appeared as the Top Pick, for $376."],
    steps: ["Press \"Change Method to Crypto & RWA\" at the top."],
    render: plan({ goal: { ...NO_GOLD_GOAL, monthly_saving_goal: 200 }, record: undefined, pretend: [rwa(true)] }),
  },
  {
    key: "plan-switched-on-late", title: "RWA is switched on after something was bought",
    setup: "RWA is off. The user also holds BTC and has recorded this month's BTC purchase. This page records it by itself. SOL is left.",
    look: ["SOL and BTC stay the same. A PAXG row appears, with \"—\". Its info icon: \"You already bought part of this plan, so its amounts can’t change. PAXG will join your next plan.\""],
    steps: ["Press \"Change Method to Crypto & RWA\" at the top."],
    render: plan({ goal: NO_GOLD_GOAL, record: undefined, btc: "0.0033", press: ["Record BTC Buy"], pretend: [rwa(true)] }),
  },
  // ── Other schedules ──
  {
    key: "plan-weekly", title: "Weekly plan: PAXG's share is adding up",
    setup: "The same $1,000 a month, invested every week: $230.77.",
    look: ["The title is \"Your Weekly Investment\".", "There is no PAXG row: its share is $9.23 a week.", "Close the review: a \"Buy PAXG\" card is the Top Pick, for $376. It uses USDC the plan does not need."],
    render: plan({ goal: goal({ contribution_frequency: "weekly" }), record: undefined }),
  },
  {
    key: "plan-weekly-ready", title: "Weekly plan: PAXG can be bought",
    setup: "The second week. Two shares of $9.23 make $18.46.",
    look: ["SOL is $212.31 and PAXG is $18.46, 8% of this week.", "Close the review: a \"Buy PAXG\" card is the Top Pick, for $357. That is the $376 RWA target less the plan's $18.46."],
    render: plan({ goal: goal({ contribution_frequency: "weekly" }), record: finishedPeriods(goal({ contribution_frequency: "weekly" }), 1) }),
  },
  {
    key: "plan-biweekly", title: "Bi-weekly plan: PAXG every time",
    setup: "The same $1,000 a month, invested every two weeks: $461.54.",
    look: ["The title is \"Your Bi-Weekly Investment\".", "SOL is $443.08 and PAXG is $18.46.", "Close the review: a \"Buy PAXG\" card is the Top Pick, for $244. That is the USDC above the stablecoin target that the plan does not need."],
    render: plan({ goal: goal({ contribution_frequency: "biweekly" }), record: undefined }),
  },
  {
    key: "plan-quarterly", title: "Quarterly plan: PAXG in the first quarter",
    setup: "The same $1,000 a month, invested every quarter: $3,000. 4% of it is $120.",
    look: ["The title is \"Your Quarterly Investment\".", "SOL is $2,880 and PAXG is $120. Both can be bought."],
    render: plan({ goal: goal({ contribution_frequency: "quarterly" }), record: undefined, wallet: { solUsd: 5400, usdcUsd: 7000 } }),
  },
  // ── Occasional ──
  {
    key: "plan-occasional", title: "Occasional plan: PAXG can be bought",
    setup: "The user invests $1,000 from time to time, with no fixed dates.",
    look: ["The title is \"Your $1,000 Investment\", with no month.", "SOL is $960 and PAXG is $40. Both can be bought."],
    render: plan({ goal: OCCASIONAL, record: (now) => occasional(now, false) }),
  },
  {
    key: "plan-occasional-short", title: "Occasional plan: not enough USDC",
    setup: "The second contribution, with only $100 of USDC free.",
    look: ["The banner: \"Add 900 USDC to Continue\". Both swap buttons are greyed.", "Close the review: the plan card stays, and there is no \"Add USDC for Your Plan\"."],
    render: plan({ goal: OCCASIONAL, record: (now) => occasional(now, true), wallet: { solUsd: 5400, usdcUsd: 3100 } }),
  },
  {
    key: "plan-occasional-bought", title: "Occasional plan: PAXG is bought, SOL is left",
    setup: "PAXG was bought from the second contribution.",
    look: ["\"Skip Remaining\" is at the bottom, beside \"Close\". Hover it to read what it does."],
    steps: ["Press Skip Remaining. A new $1,000 plan takes its place, with PAXG $40 again."],
    render: plan({ goal: OCCASIONAL, record: (now) => markGoldBoughtInApp(occasional(now, true), { walletUsdcRawBefore: raw(4000), nowMs: now - MIN }), wallet: GOLD_DONE }),
  },
  {
    key: "plan-occasional-finished", title: "Occasional plan: both are bought",
    setup: "SOL was bought before. The PAXG arrives while the review is open. This page makes that change by itself.",
    look: ["Both rows are \"Allocated\" and the button is \"Done\".", "There is no \"Complete\" card behind the review."],
    steps: ["Press Done. The next $1,000 plan opens at once, on the card."],
    render: plan({ goal: OCCASIONAL, record: (now) => markGoldSwapSent(openedMonth(SOL_DONE, markSolBoughtInApp(occasional(now, true), { walletUsdcRawBefore: raw(4000), nowMs: now - 40 * SEC }), now - 20 * SEC, { goal: OCCASIONAL })!, { walletUsdcRawBefore: raw(3040), walletPaxgRawBefore: "0", nowMs: now - 10 * SEC }), wallet: SOL_DONE, ...walletBecomes("The wallet shows the PAXG", ALL_DONE) }),
  },
  {
    key: "plan-occasional-new-usdc", title: "Occasional plan with no amount: new USDC arrived",
    setup: "The user set no amount. $1,500 of new USDC arrived, and 4% of it is $60.",
    look: ["The title is \"Your New Investment\".", "SOL is $848, PAXG is $60 and USDC is $592.", "\"Discard Plan\" is at the bottom, beside \"Close\"."],
    steps: ["Hover \"Discard Plan\": \"Removes this plan. Your USDC stays in your wallet. A new plan opens when more USDC arrives.\"", "Press it. The review closes, the plan card is gone, and a message says \"Plan discarded.\""],
    render: plan({ goal: OCCASIONAL_ANY, record: (now) => openedMonth({ solUsd: 5400, usdcUsd: 3000 }, null, now - MIN, { goal: OCCASIONAL_ANY }), wallet: { solUsd: 5400, usdcUsd: 4500 } }),
  },
  {
    key: "plan-occasional-sent", title: "Occasional plan: PAXG is on its way",
    setup: "The $1,500 plan again. The PAXG purchase was sent and is not confirmed yet.",
    look: ["PAXG shows \"Pending\" and SOL is greyed.", "\"Discard Plan\" is gone from the bottom."],
    steps: ["Press \"The wallet shows the PAXG\" at the top. PAXG becomes \"Allocated\", and \"Skip Remaining\" is at the bottom, beside \"Close\"."],
    render: plan({ goal: OCCASIONAL_ANY, record: (now) => markGoldSwapSent(openedMonth({ solUsd: 5400, usdcUsd: 4500 }, openedMonth({ solUsd: 5400, usdcUsd: 3000 }, null, now - 3 * MIN, { goal: OCCASIONAL_ANY }), now - 2 * MIN, { goal: OCCASIONAL_ANY })!, { walletUsdcRawBefore: raw(4500), walletPaxgRawBefore: "0", nowMs: now - 10 * SEC }), wallet: { solUsd: 5400, usdcUsd: 4500 }, pretend: [shows("The wallet shows the PAXG", { solUsd: 5400, usdcUsd: 4440, paxg: 0.016667 })] }),
  },
  {
    key: "plan-occasional-new-usdc-small", title: "Occasional plan with no amount: too little for PAXG",
    setup: "$200 of new USDC arrived. 4% of it is $8, less than $10.",
    look: ["PAXG shows \"—\". Its info icon: \"PAXG’s part is $8, but the smallest purchase is $10. PAXG joins your plan once its part adds up to $10.\""],
    render: plan({ goal: OCCASIONAL_ANY, record: (now) => openedMonth({ solUsd: 5400, usdcUsd: 3000 }, null, now - MIN, { goal: OCCASIONAL_ANY }), wallet: { solUsd: 5400, usdcUsd: 3200 } }),
  },
  // ── With BTC and ETH ──
  {
    key: "plan-btc-eth-ready", title: "With BTC and ETH: PAXG can be bought",
    setup: "The user also added BTC and ETH by hand.",
    look: ["Four rows: SOL $288, BTC $384, ETH $288 and PAXG $40.", "SOL and PAXG are swapped here. BTC and ETH are bought elsewhere and recorded."],
    render: plan({ record: lastMonth, ...WITH_BTC_ETH }),
  },
  {
    key: "plan-btc-recorded", title: "With BTC and ETH: BTC is recorded",
    setup: "The user pressed Record BTC Buy. This page presses it by itself.",
    look: ["BTC is \"Allocated\", with a small undo arrow beside it and no second line.", "PAXG can still be bought.", "Close the review: \"You have $616 left to invest in SOL, ETH and PAXG.\""],
    steps: ["Press the undo arrow. BTC can be recorded again."],
    render: plan({ record: lastMonth, ...WITH_BTC_ETH, press: ["Record BTC Buy"] }),
  },
  {
    key: "plan-btc-eth-no-usdc", title: "With BTC and ETH: no free USDC",
    setup: "The same user, with no USDC above the Safety Buffer.",
    look: ["BTC and ETH can still be recorded. SOL and PAXG are greyed. Scroll inside the review to see PAXG.", "The banner asks for 772 USDC: BTC and ETH are not counted in it.", "Close the review: \"Add USDC for Your Plan\" and the plan card both show."],
    render: plan({ record: lastMonth, ...WITH_BTC_ETH, wallet: { solUsd: 5400, usdcUsd: 3000 } }),
  },
  {
    key: "plan-paxg-cant-sell", title: "PAXG purchases pause while \"Can't sell\" shows",
    setup: "The token check says PAXG can be bought but not sold. Without that, this $200-a-month user would buy $16 of PAXG with the plan and see a \"Buy PAXG\" card for $360.",
    look: ["The PAXG row has no text. Hover the greyed button: \"PAXG purchases are paused because it can’t be sold right now.\"", "\"Skip\" is active. \"Swap USDC for PAXG\" is greyed.", "SOL can still be bought.", "Close the review: there is no \"Buy PAXG\" card."],
    render: plan({ goldSellBlocked: true, goal: goal({ monthly_saving_goal: 200 }), record: finishedPeriods(goal({ monthly_saving_goal: 200 }), 1) }),
  },
  {
    key: "plan-occasional-target", title: "Occasional plan: PAXG is left, but RWA has reached its target",
    setup: "SOL was bought. Then a lot of PAXG arrived from somewhere else: RWA is above its target.",
    look: ["The plan card: \"Your RWA share has reached your target. Skip PAXG to finish this contribution.\"", "\"Rebalance Your Allocation\" suggests swapping some PAXG to USDC."],
    steps: ["Press Review on the plan card, then Skip, then Done. The next $1,000 plan has no PAXG."],
    render: plan({ open: undefined, goal: OCCASIONAL, record: (now) => openedMonth(SOL_DONE, markSolBoughtInApp(occasional(now, true), { walletUsdcRawBefore: raw(4000), nowMs: now - 40 * SEC }), now - 20 * SEC, { goal: OCCASIONAL }), wallet: { ...SOL_DONE, paxg: 0.4 } }),
  },
  {
    key: "plan-switched-on-usdc-added", title: "RWA is switched on after this month's USDC was added",
    setup: "RWA was off when the plan opened. Then the user added $1,000 of USDC for it. Nothing is bought yet.",
    look: ["SOL stays $1,000. PAXG shows \"—\". Its info icon: \"This plan has already started, so its amounts can’t change. PAXG will join your next plan.\""],
    steps: ["Press \"Change Method to Crypto & RWA\" at the top."],
    render: plan({ goal: NO_GOLD_GOAL, record: (now) => openedMonth({ solUsd: 5400, usdcUsd: 3000 }, null, now - MIN, { goal: NO_GOLD_GOAL }), wallet: { solUsd: 5400, usdcUsd: 4000 }, pretend: [rwa(true)] }),
  },
  {
    key: "plan-switched-on-sol-sent", title: "RWA is switched on while SOL is being confirmed",
    setup: "RWA was off when the plan opened. The user also holds BTC. The SOL purchase was sent and is not confirmed yet.",
    look: ["SOL shows \"Pending\". PAXG shows \"—\". Its info icon: \"This plan has already started, so its amounts can’t change. PAXG will join your next plan.\""],
    steps: ["Press \"Change Method to Crypto & RWA\" at the top."],
    render: plan({ goal: NO_GOLD_GOAL, btc: "0.0033", record: (now) => markSolSwapSent(openedMonth(W, null, now - MIN, { goal: NO_GOLD_GOAL, btc: "0.0033" })!, { walletUsdcRawBefore: raw(4000), nowMs: now - 10 * SEC }), pretend: [rwa(true)] }),
  },
  {
    key: "plan-occasional-new-usdc-bought", title: "Occasional plan with no amount: PAXG is bought, SOL is left",
    setup: "The $1,500 plan of new USDC again. PAXG $60 was bought from it.",
    look: ["PAXG is \"Allocated\". \"Skip Remaining\" is at the bottom, beside \"Close\"."],
    steps: ["Hover it: \"What you’ve already invested stays invested. The remaining parts are dropped. A new plan opens when more USDC arrives.\"", "Press it. The review closes, the plan card is gone, and a message says \"Remaining parts skipped.\""],
    render: plan({ goal: OCCASIONAL_ANY, record: (now) => markGoldBoughtInApp(openedMonth({ solUsd: 5400, usdcUsd: 4500 }, openedMonth({ solUsd: 5400, usdcUsd: 3000 }, null, now - 3 * MIN, { goal: OCCASIONAL_ANY }), now - 2 * MIN, { goal: OCCASIONAL_ANY })!, { walletUsdcRawBefore: raw(4500), nowMs: now - MIN }), wallet: { solUsd: 5400, usdcUsd: 4440, paxg: 0.016667 } }),
  },
  {
    key: "plan-occasional-amount-removed", title: "Occasional plan: the amount was removed from the goal",
    setup: "A $1,000 plan was open, and nothing was bought. Then the user removed the amount from the goal.",
    look: ["The $1,000 plan is still there, with \"Discard Plan\" beside \"Close\"."],
    steps: ["Press Discard Plan. The review closes, the plan card is gone, and a message says \"Plan discarded.\""],
    render: plan({ goal: OCCASIONAL_ANY, record: (now) => occasional(now, true) }),
  },
  // ── SOL keeps its $50 (owner, 2026-12-30) ──
  {
    key: "plan-sol-keeps-50", title: "$60 a month: SOL $50 and PAXG $10",
    setup: "The user saves $60 a month. $2.40 a month is for PAXG, and with what added up before that is $11. Buying all of it would leave $49 for SOL.",
    look: ["SOL is $50 and PAXG is $10: PAXG gets what the $60 has beyond SOL's $50.", "There is no \"—\" row and no info icon: PAXG is in the plan.", "The $1 that was not bought is not carried over."],
    render: plan({ goal: goal({ monthly_saving_goal: 60 }), record: (now) => lastMonth(now, { beforeUsd: 6.4, ownUsd: 2.4 }) }),
  },
  // ── Our server refuses the purchase (2026-12-30; suggestions/goldPurchaseRefused.ts). No new wording. ──
  {
    key: "plan-paxg-server-refuses", title: "Our server refuses the PAXG purchase",
    setup: "PAXG purchases are switched off on our server, and this visit has already been told so: the app asked for a PAXG quote and the server refused the pair. Without that, this $200-a-month user would buy $16 of PAXG with the plan and see a \"Buy PAXG\" card for $360.",
    look: ["The PAXG row has no text. Hover the greyed button: \"PAXG can\u2019t be bought right now.\"", "\"Skip\" is active. \"Swap USDC for PAXG\" is greyed.", "SOL can still be bought.", "Close the review: there is no \"Buy PAXG\" card."],
    render: plan({ goldPurchaseRefused: true, goal: goal({ monthly_saving_goal: 200 }), record: finishedPeriods(goal({ monthly_saving_goal: 200 }), 1) }),
  },
  // ── The row names the part that keeps its $50 (owner, 2026-12-31: "4. agree") ──
  {
    key: "plan-btc-keeps-50", title: "$55 a month with BTC added: BTC keeps its $50, no PAXG",
    setup: "The user saves $55 a month and added BTC by hand, so the whole $55 goes to BTC. $2.20 a month is for PAXG, and with what added up before that is $11. Buying it would leave $44 for BTC.",
    look: ["BTC is 100%, $55.", "Below it, a PAXG row with \"—\". Its info icon: \"PAXG’s part is $11, but buying it would leave less than $50 for BTC. PAXG joins your plan when your contribution covers both.\"", "Until 2026-12-31 this plan had no PAXG row at all: the sentence could only name SOL.", "The figure stays at $11 next month too."],
    render: plan({ goal: goal({ monthly_saving_goal: 55 }), btc: "0.0033", record: (now) => lastMonth(now, { beforeUsd: 6.6, ownUsd: 2.2 }) }),
  },
  // ── Two or more parts would fall under $50: the row names none of them (owner, 2026-12-31: "Yes, I approve") ──
  {
    key: "plan-two-parts-keep-50", title: "$170 a month with BTC and ETH added: two parts keep their $50, no PAXG",
    setup: "The user saves $170 a month and added BTC and ETH by hand, so the plan is BTC $68, ETH $51 and SOL $51. $6.80 a month is for PAXG, and with what added up before that is $15. Buying even $10 of it would leave less than $50 for ETH and for SOL.",
    look: ["SOL is $51, BTC is $68 and ETH is $51.", "Below them, a PAXG row with \"—\". Its info icon: \"PAXG’s part is $15, but buying it would leave less than $50 for another part of your plan. PAXG joins your plan when your contribution covers them all.\"", "No part is named: two of them would fall under $50.", "Until 2026-12-31 this plan had no PAXG row at all.", "The figure stays at $15 next month too."],
    render: plan({ goal: goal({ monthly_saving_goal: 170 }), btc: "0.0033", eth: "0.1", record: (now) => lastMonth(now, { beforeUsd: 6.6, ownUsd: 2.2 }) }),
  },
];
