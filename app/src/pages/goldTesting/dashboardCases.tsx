/** The Dashboard card "Current vs Recommended Allocation" in every RWA state (/testing/gold). Older cases 1 to 13 are in here. */
import type { SavedGoal } from "../../types/goal";
import type { GoldCase } from "./goldCase";
import GoldRailStage, { GOLD_GOAL, NO_GOLD_GOAL, type GoldStageSetup, type GoldWallet } from "./GoldRailStage";

const CARD = "Current vs Recommended Allocation";
const stage = (wallet: GoldWallet, s: Partial<GoldStageSetup> = {}) => () => <GoldRailStage setup={{ wallet, scrollTo: CARD, ...s }} />;
const goalWith = (g: Partial<SavedGoal>): SavedGoal => ({ ...GOLD_GOAL, ...g });
/** The card while data is loading: nothing this frame asks for ever arrives. */
function stillLoading() {
  globalThis.fetch = () => new Promise<Response>(() => {});
  return stage({ solUsd: 16470, usdcUsd: 9990, paxg: 0.15 }, { loading: true, bodyLoading: true })();
}

const RISKS = [["Very Low", "very_low"], ["Low", "low"], ["Medium", "medium"], ["High", "high"], ["Very High", "very_high"]] as const;

export const DASHBOARD_CASES: GoldCase[] = [
  // ---- RWA on, on the way to the target ----
  { key: "dash-on-no-paxg", title: "RWA just switched on, no PAXG yet", setup: "$16,470 of SOL and $10,530 of USDC. RWA is on with a 4% target.",
    look: ["Current has an RWA row with $0. Recommended has RWA $1,080.", "RWA is light purple in the bars and in the legend.", "There is no line under the bars.", "The monthly plan, further down, has PAXG $40."], render: stage({ solUsd: 16470, usdcUsd: 10530 }) },
  { key: "dash-below", title: "Some PAXG, below the target", setup: "$16,470 of SOL, $9,990 of USDC and $540 of PAXG. That is 2% in RWA, and the target is 4%.",
    look: ["RWA is $540 now and $1,080 recommended.", "Recommended is $16,459, $9,461 and $1,080. The three add up to the whole $27,000, also while RWA is below its target.", "After the button, RWA is at its target. Recommended stays the same."],
    steps: ["Press \"PAXG reaches the target\" at the top and watch the Recommended bars."],
    render: stage({ solUsd: 16470, usdcUsd: 9990, paxg: 0.15 }, { pretend: [
      { label: "PAXG reaches the target", run: (c) => c.setWallet((w) => ({ ...w, usdcUsd: 9450, paxg: 0.3 })) },
      { label: "Back to below the target", run: (c) => c.setWallet((w) => ({ ...w, usdcUsd: 9990, paxg: 0.15 })) },
    ] }) },
  { key: "dash-below-hover", title: "Below the target: the hover box of RWA", setup: "The same wallet, with the hover box of the Current RWA bar open.",
    look: ["Current $540, Recommended $1,080, Difference -2.0%.", "On the Recommended RWA bar the Difference is +2.0%."], steps: ["Point at the other bars too."], render: stage({ solUsd: 16470, usdcUsd: 9990, paxg: 0.15 }, { focusOn: "Current RWA" }) },
  { key: "dash-below-crypto-hover", title: "Below the target: the hover box of Crypto", setup: "$36,000 of SOL and $14,000 of USDC, no PAXG. The hover box of Current Crypto is open.",
    look: ["Current $36,000, Recommended $30,480, Difference +11.0%.", "With RWA off the hover box says Recommended $31,750, Difference +8.5%. With RWA on all three parts are counted, so the figures differ.", "Switching RWA on does not add a Rebalance card.", "The monthly plan, further down: PAXG $40 and USDC $960. With RWA off all $1,000 stays in USDC, so the card says \"Monthly Investment Complete\". With RWA on again the plan is back."],
    steps: ["Press \"RWA off\", then \"RWA on\", and compare."],
    render: stage({ solUsd: 36000, usdcUsd: 14000 }, { focusOn: "Current Crypto", pretend: [{ label: "RWA off", run: (c) => c.setGoal(() => NO_GOLD_GOAL) }, { label: "RWA on", run: (c) => c.setGoal(() => GOLD_GOAL) }] }) },
  { key: "dash-below-rebalance", title: "Below the target, with a Rebalance suggestion", setup: "$26,000 of SOL, $24,000 of USDC and $1,080 of PAXG. The hover box of Current Crypto is open.",
    look: ["The hover box says $26,000 now, $31,138 recommended, Difference -10.1%.", "The Rebalance card, at the top of the suggestions, says 50.9% against 61%: the same 10.1% apart. It asks to swap $5,138 of USDC to SOL.", "Without the PAXG the hover box says $30,480 recommended, Difference -9.0%. The card says 52% against 61% and $4,480."],
    steps: ["Scroll up to read the Rebalance card.", "Press \"Without the PAXG\"."],
    render: stage({ solUsd: 26000, usdcUsd: 24000, paxg: 0.3 }, { focusOn: "Current Crypto", pretend: [{ label: "Without the PAXG", run: (c) => c.setWallet((w) => ({ ...w, paxg: 0 })) }, { label: "With the PAXG", run: (c) => c.setWallet((w) => ({ ...w, paxg: 0.3 })) }] }) },
  { key: "dash-near", title: "Less than $10 to the target", setup: "RWA is $1,073 and the target is $1,080. The smallest purchase is $10, so the plan buys nothing.",
    look: ["RWA is $1,073 now and $1,080 recommended.", "The monthly plan, further down, has no PAXG row."], render: stage({ solUsd: 16470, usdcUsd: 9457.2, paxg: 0.298 }) },
  // ---- At the target and above ----
  { key: "dash-met", title: "RWA is at its target", setup: "$16,470 of SOL, $9,450 of USDC and $1,080 of PAXG, exactly 4%. The hover box of Current RWA is open.",
    look: ["Current $1,080, Recommended $1,080, Difference 0.0%.", "Every other bar also says 0.0%.", "There is no line under the bars."], steps: ["Point at the other bars."], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.3 }, { focusOn: "Current RWA" }) },
  { key: "dash-between", title: "Above the target, under 10%", setup: "RWA is $2,160 of $28,080, which is 7.7%. Nothing is bought and nothing is sold. The hover box of Current RWA is open.",
    look: ["RWA is $2,160 now and $1,123 recommended.", "The hover box says: \"We suggest selling only when it reaches 10% of your portfolio.\"", "The Recommended RWA bar says the same.", "There is no card about selling PAXG."], steps: ["Point at the Recommended RWA bar too."], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.6 }, { focusOn: "Current RWA" }) },
  { key: "dash-above-rebalance", title: "Above the target, with a Rebalance suggestion", setup: "$18,000 of SOL, $23,400 of USDC and $3,600 of PAXG (8%). The hover box of Current Crypto is open.",
    look: ["Current $18,000, Recommended $27,432, Difference -21.0%.", "The Rebalance card, at the top of the suggestions, says 40% against 61%: the same 21% apart.", "It asks to swap USDC to SOL. PAXG is not touched."], steps: ["Scroll up to read the Rebalance card."], render: stage({ solUsd: 18000, usdcUsd: 23400, paxg: 1 }, { focusOn: "Current Crypto" }) },
  { key: "dash-just-under-10", title: "RWA at 9.99%, just under the 10% line", setup: "$3,600 of PAXG in a portfolio of $36,036. The hover box of Current RWA is open.",
    look: ["RWA is $3,600 now and $1,441 recommended, Difference +6.0%.", "There is no card about selling PAXG, because 9.99% is under 10%. The hover box says so.", "The Rebalance card, at the top of the suggestions, is only about USDC and SOL."], render: stage({ solUsd: 18000, usdcUsd: 14436, paxg: 1 }, { focusOn: "Current RWA" }) },
  { key: "dash-over-10", title: "RWA over 10%", setup: "$3,600 of PAXG in a portfolio of $29,520, which is 12.2%. The hover box of Current RWA is open.",
    look: ["RWA is $3,600 now and $1,181 recommended, Difference +8.2%.", "The card itself says nothing about selling. The Rebalance card does: \"Swap $2,419 of PAXG to USDC to reach your target.\""], steps: ["Scroll up to read the Rebalance card."], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 1 }, { focusOn: "Current RWA" }) },
  // ---- Other targets ----
  { key: "dash-half-share", title: "A half share: target 1.5%", setup: "Low risk and 2 Years, so the target is 1.5%. The wallet has $324 of PAXG in $27,000.",
    look: ["RWA is $324 now and $405 recommended.", "The Difference is -0.3%, with one decimal.", "No \"Earn Yield on USDC\" card: Low risk does not use Kamino lending.", "The top suggestion is \"Buy PAXG\" for $66. With the $15 of PAXG in the monthly plan, that reaches the target."], render: stage({ solUsd: 12000, usdcUsd: 14676, paxg: 0.09 }, { goal: goalWith({ risk_tolerance: "low", timeline: "2_years" }), focusOn: "Current RWA" }) },
  { key: "dash-other-shares", title: "The target for every risk level", setup: "$27,000 with $540 of PAXG and 5 Years. The buttons at the top change the risk level.",
    look: ["Recommended RWA: Very Low $540, Low $810, Medium $1,080, High and Very High $1,350.", "Very Low is already at its target.", "Medium, High and Very High also get \"Earn Yield on USDC\". Very Low and Low do not."], steps: ["Press the risk levels one by one."],
    render: stage({ solUsd: 16470, usdcUsd: 9990, paxg: 0.15 }, { goal: goalWith({ risk_tolerance: "very_low" }), pretend: RISKS.map(([name, risk]) => ({ label: `${name} risk`, run: (c) => c.setGoal((g) => ({ ...g, risk_tolerance: risk })) })) }) },
  // ---- The Safety Buffer first ----
  { key: "dash-buffer-short", title: "The Safety Buffer is not complete", setup: "$16,470 of SOL and $1,500 of USDC. The Safety Buffer needs $3,000. RWA is on, no PAXG yet.",
    look: ["RWA is $0 now and $719 recommended.", "The top suggestion is \"Top Up Your Safety Buffer\"."], render: stage({ solUsd: 16470, usdcUsd: 1500 }) },
  { key: "dash-buffer-takes-all", title: "The Safety Buffer needs the whole portfolio", setup: "$500 of SOL and $1,500 of USDC. The Safety Buffer needs $3,000, more than the user has.",
    look: ["Recommended is all in Stables: $2,000. Crypto and RWA are $0."], render: stage({ solUsd: 500, usdcUsd: 1500 }) },
  { key: "dash-small", title: "A small portfolio: a smaller RWA target", setup: "$5,000 in all, and $3,000 of it is the Safety Buffer. RWA is $144.",
    look: ["Recommended RWA is $123, not $200 (4% of $5,000), because the Safety Buffer comes first.", "RWA is already above $123."], render: stage({ solUsd: 1856, usdcUsd: 3000, paxg: 0.04 }) },
  // ---- RWA off ----
  { key: "dash-off-no-paxg", title: "RWA off, no PAXG", setup: "RWA was never switched on. This is the card of every user without RWA, and of every user while gold is switched off.",
    look: ["Two rows on each side: Crypto and Stables. RWA is nowhere.", "The hover box of Current Crypto says -2.5%, and the one of Recommended Crypto says +2.5%."], render: stage({ solUsd: 16470, usdcUsd: 10530 }, { goal: NO_GOLD_GOAL, focusOn: "Current Crypto" }) },
  { key: "dash-off-paxg", title: "RWA off, PAXG in the wallet", setup: "The user holds $1,080 of PAXG but never switched RWA on.",
    look: ["Current has an RWA row with $1,080. Recommended has one with $0 and an empty bar.", "The hover box of Current RWA says Current $1,080, Recommended $0, Difference +4.0%. The one of Recommended RWA says -4.0%.", "The Recommended amounts add up to the whole $27,000.", "The first suggestion is to sell all the PAXG: \"Swap $1,080 of PAXG to USDC.\""], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.3 }, { goal: NO_GOLD_GOAL }) },
  { key: "dash-off-large", title: "RWA off, more than half in PAXG", setup: "$10,800 of PAXG in a portfolio of $20,400, and RWA was never switched on.",
    look: ["RWA is the longest Current bar. Recommended RWA is $0. In the hover box the Difference is +52.9%.", "The first suggestion is about selling PAXG, because RWA is off."], render: stage({ solUsd: 5400, usdcUsd: 4200, paxg: 3 }, { goal: NO_GOLD_GOAL }) },
  // ---- PAXG with no price ----
  { key: "dash-unpriced", title: "No price for PAXG, RWA on", setup: "The user holds PAXG, but its price did not arrive.",
    look: ["Current RWA shows a dash and no bar. Recommended RWA is $1,037.", "The hover boxes of both RWA bars say Recommended $1,037 and Current \"Price unavailable\", with no Difference.", "Under them the box says \"We couldn’t price your PAXG, so your RWA share isn’t shown.\" There is no such line under the bars."], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.3, paxgPriced: false }, { focusOn: "Recommended RWA" }) },
  { key: "dash-unpriced-off", title: "No price for PAXG, RWA off", setup: "The same wallet, but RWA was never switched on.",
    look: ["There is no RWA row at all.", "At the top of the page, the total says \"Crypto + Stablecoins · excludes unpriced positions\"."], steps: ["Scroll up to Total Portfolio Value."], problem: "Nothing on the Dashboard says that PAXG is the one without a price.", render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.3, paxgPriced: false }, { goal: NO_GOLD_GOAL }) },
  { key: "dash-only-unpriced", title: "Only PAXG in the wallet, and no price", setup: "The wallet holds 1 PAXG and nothing else. Its price did not arrive. RWA is on.",
    look: ["The total at the top is a dash: \"Portfolio value needs pricing data before it can be shown.\"", "Both sides have an RWA row. Current RWA is a dash. The hover boxes of both RWA bars say \"Price unavailable\" and \"We couldn’t price your PAXG, so your RWA share isn’t shown.\"", "The hover boxes of Crypto and Stables say $0 on both sides, with no Difference."], steps: ["Scroll up to Total Portfolio Value."],
    problem: "The Recommended bars are filled while their amounts are $0.", render: stage({ solUsd: 0, usdcUsd: 0, paxg: 1, paxgPriced: false }) },
  // ---- Unusual wallets ----
  { key: "dash-only-paxg", title: "Only PAXG in the wallet, RWA on", setup: "The wallet holds $3,600 of PAXG and nothing else.",
    look: ["RWA is the whole Current side: $3,600.", "Recommended is Crypto $563, Stables $3,000 and RWA $37. The Safety Buffer comes first.", "The only suggestion is \"Top Up Your Safety Buffer\". It does not suggest selling PAXG."], render: stage({ solUsd: 0, usdcUsd: 0, paxg: 1 }) },
  { key: "dash-only-paxg-off", title: "Only PAXG in the wallet, RWA off", setup: "The same wallet, but RWA was never switched on.",
    look: ["RWA is $3,600 on the Current side. In its hover box the Difference is +100.0%.", "Recommended is Crypto $600, Stables $3,000 and RWA $0. No text is grey.", "Two suggestions: \"Top Up Your Safety Buffer\", then selling the PAXG."], render: stage({ solUsd: 0, usdcUsd: 0, paxg: 1 }, { goal: NO_GOLD_GOAL }) },
  { key: "dash-paxg-usdc", title: "PAXG and USDC, no crypto", setup: "$9,000 of USDC and $1,080 of PAXG, which is 10.7%. RWA is on.",
    look: ["Current Crypto is $0. Recommended is Crypto $6,145, Stables $3,532 and RWA $403.", "Crypto is 61 points off its target and RWA 6.7, so the Rebalance card is about crypto first: \"Swap $5,000 of USDC above your Safety Buffer into SOL to move closer to your target.\"", "The card about selling PAXG comes after that."], steps: ["Scroll up to read the Rebalance card."], render: stage({ solUsd: 0, usdcUsd: 9000, paxg: 0.3 }) },
  { key: "dash-empty", title: "Empty wallet, RWA on", setup: "Nothing is in the wallet. A goal with RWA on is saved.",
    look: ["Crypto, Stables and RWA show $0 on both sides.", "The Recommended bars show the target: 61%, 35% and 4%.", "Hover over any of the six bars: Current $0 and Recommended $0, with no Difference, because there is nothing to compare yet.", "Projected Growth, just above, says \"Add funds to your wallet to see your projected growth.\""], steps: ["Press \"RWA is off\": the RWA rows go away, and the four bars left have the same hover boxes."],
    render: stage({ solUsd: 0, usdcUsd: 0 }, { pretend: [{ label: "RWA is off", run: (c) => c.setGoal(() => NO_GOLD_GOAL) }] }) },
  { key: "dash-no-goal", title: "PAXG in the wallet, no goal yet", setup: "$16,470 of SOL, $9,450 of USDC and $1,080 of PAXG. The user has not filled in a goal.",
    look: ["Current shows all three rows. Recommended has the same three, all $0 and in grey.", "The line says \"Add your goal and risk to view your ideal portfolio mix.\""], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.3 }, { noGoal: true }) },
  // ---- Data not there ----
  { key: "dash-loading", title: "The Dashboard is loading", setup: "The wallet is still being read. In this case it never finishes.",
    look: ["Grey placeholders, with two rows on each side.", "There is no third row for RWA yet. For a user with RWA on, it appears when the data arrives."], render: stillLoading },
  { key: "dash-target-failed", title: "The market data is still loading", setup: "RWA is on and a goal is saved. The wallet was read, but the market data has not arrived yet. If a load fails, the app tries twice more by itself.",
    steps: ["Press \"The market data arrives\": Recommended appears, with RWA $1,058.", "Press \"It could not be loaded\": Recommended appears too. It is worked out without market data, so Crypto and Stables differ by a few dollars."],
    look: ["Current still shows RWA $540.", "Recommended has loading bars, as many rows as Current, and there is no line under the chart."], render: stage({ solUsd: 16470, usdcUsd: 9450, paxg: 0.15 }, { marketState: "loading", pretend: [
      { label: "The market data arrives", run: (c) => c.setOptions({ marketState: undefined }) },
      { label: "It could not be loaded", run: (c) => c.setOptions({ marketState: "failed" }) },
    ] }) },
  { key: "dash-market-missing", title: "No market data: slightly different targets", setup: "The same wallet as \"Some PAXG, below the target\". There is no market data, so the target is worked out without it.",
    look: ["Recommended is Crypto $16,416 and Stables $9,504. With market data it is $16,459 and $9,461.", "Recommended RWA stays $1,080.", "Nothing you can see says that market data is missing. Only the text read out by a screen reader does."], render: stage({ solUsd: 16470, usdcUsd: 9990, paxg: 0.15 }, { marketMissing: true }) },
];
