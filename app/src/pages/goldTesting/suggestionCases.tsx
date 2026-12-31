/** The other suggestions for a wallet with an RWA target or with PAXG: On Track, Rebalance, Trim, Safety Buffer (/testing/gold). */
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";
import type { GoldCase } from "./goldCase";
import { GOLD_TOP_UP_SUGGESTION_ID } from "../../suggestions/goldTopUpSuggestion";
import { paxgRow } from "./GoldPortfolioStage";
import { GLDX } from "./portfolioCases";
import GoldRailStage, { GOLD_GOAL, NO_GOLD_GOAL, type GoldStageControls, type GoldStageSetup } from "./GoldRailStage";

const stage = (setup: GoldStageSetup) => () => <GoldRailStage setup={setup} />;
const REBALANCE = { cardId: "rebalance_to_plan" };
const rwa = (on: boolean) => ({ label: on ? "Turn RWA on" : "Turn RWA off", run: (c: GoldStageControls) => c.setGoal((g) => ({ ...g, rwa_opt_in: on })) });

/** SOL already staked and USDC already lent: with no monthly plan either, nothing is left to suggest. */
const stakedSol = (usd: number): WalletPosition => ({ id: "gold-staked-sol", source: "wallet", type: "stake", symbol: "SOL", name: "Staked SOL", icon: "assets/icons/token/sol.svg", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, liquidValueUsd: 0, detection: "native_stake", protocol: "Jupiter", stakeLifecycleState: "active", apy: null });
const lentUsdc = (usd: number): WalletPosition => ({ id: "gold-lent-usdc", source: "kamino", type: "protocol", symbol: "USDC", name: "Kamino Direct USDC", icon: "assets/icons/token/usdc.svg", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", side: "supplied", existingPositionOnly: true, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, recognizedValueUsd: usd, liquidValueUsd: usd, withdrawalState: "fully_withdrawable", detection: "protocol_api", protocol: "Kamino", candidateId: "kamino_usdc_lending", apy: null });
const bonk = (usd: number): WalletPosition => ({ id: "gold-bonk", source: "wallet", type: "token", symbol: "BONK", name: "Bonk", icon: "assets/icons/token/bonk.svg", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", amount: String(Math.round(usd * 1e10)), uiAmount: usd * 1e5, decimals: 5, priceUsd: 0.00001, valueUsd: usd, detection: "direct_wallet_balance", apy: null });
/** Any crypto that is neither staked nor SOL: with all of it in one stake, the "large single position" card shows instead of On Track. */
const jlp = (usd: number): WalletPosition => ({ id: "gold-jlp", source: "wallet", type: "token", symbol: "27G8…idD4", name: "Unknown token", mint: "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", amount: String(Math.round((usd / 4.5) * 1e6)), uiAmount: usd / 4.5, decimals: 6, priceUsd: 4.5, valueUsd: usd, detection: "direct_wallet_balance", apy: null, listing: { symbol: "JLP", name: "Jupiter Perps", iconUrl: "https://static.datapi.jup.ag/token-icons/440e487b2a189574be366562c5ec3a60fdcbaf1fb00dd26b26cddaa641a0a74a.webp", source: "jupiter_verified" } });
const NO_PLAN: SavedGoal = { ...GOLD_GOAL, monthly_saving_goal: null } as unknown as SavedGoal;
const settled = (paxg: number, more: Partial<GoldStageSetup> = {}) => stage({ wallet: { solUsd: 0, usdcUsd: 0, paxg, others: [stakedSol(11970), jlp(4500), lentUsdc(9450)] }, goal: NO_PLAN, ...more });

/** The same user with some of the USDC in the wallet: `lent` on Kamino, `inWallet` not. */
const spareWallet = (paxg: number, lent: number, inWallet: number) => ({ solUsd: 0, usdcUsd: inWallet, paxg, others: [stakedSol(11970), jlp(4500), lentUsdc(lent)] });
const spare = (more: Partial<GoldStageSetup>) => stage({ wallet: spareWallet(0.1, 6910, 3000), goal: NO_PLAN, ...more });
/** That many dollars of GLDx, which counts as RWA and is never bought or sold. */
const gldx = (usd: number): WalletPosition => ({ ...GLDX, amount: String(Math.round((usd / 360) * 1e6)), uiAmount: usd / 360, valueUsd: usd });
const TOP_UP = { cardId: GOLD_TOP_UP_SUGGESTION_ID };

const OVER = { solUsd: 18000, usdcUsd: 23400, paxg: 1 };
const UNDER = { solUsd: 26000, usdcUsd: 24000, paxg: 0.3 };
const CRYPTO_HEAVY = { solUsd: 36000, usdcUsd: 9000, paxg: 0.6 };
const TRIM = { solUsd: 5000, usdcUsd: 4000, paxg: 3, others: [bonk(1500)] };

export const SUGGESTION_CASES: GoldCase[] = [
  { key: "other-ontrack-met", title: "On Track, RWA at its target",
    setup: "Everything is at its target: RWA is 4% ($1,080 of $27,000). The SOL is staked, the USDC earns yield, the rest is a token called JLP, and there is no monthly contribution.",
    look: ["Three cards that only inform: Goal Check, Expense Benchmark, and Safety Buffer: 100% Funded.", "None of them mentions RWA or PAXG.", "No other suggestion shows.", "Projected Growth says what is missing: \"Projected Growth needs a monthly contribution before it can be shown.\""],
    render: settled(0.3) },
  { key: "other-ontrack-below", title: "On Track, RWA below its target",
    setup: "The same user with less PAXG: RWA is $360, and the Recommended row says $1,051. There is no monthly contribution.",
    look: ["One more card above the three On Track cards: \"Add a Monthly Contribution\".", "It says \"RWA makes up 1.4% of your portfolio, below your 4.0% target. Add a monthly contribution to your goal so your plan can buy PAXG.\"", "All the USDC is lent on Kamino, so there is none in the wallet to buy PAXG with."],
    steps: ["Press Review Goal. This page only shows a message; the app opens the Goal page."],
    render: settled(0.1) },
  { key: "topup-card", title: "Buy PAXG, paid from spare USDC",
    setup: "The same user, with $9,910 of stablecoins, $3,000 of it in the wallet. The Recommended row says $9,370.",
    look: ["\"Buy PAXG\" says \"RWA makes up 1.3% of your portfolio, below your 4.0% target. Swap $500 of USDC to PAXG to move closer to your target.\"", "The stablecoins are $540 above their target ($9,910 against $9,370). One purchase is $500 at most, so $40 is left for the next one.", "The On Track cards are gone, because there is something to do."],
    render: spare({}) },
  { key: "topup-card-full", title: "Buy PAXG, enough to reach the target",
    setup: "RWA is $900, and its target is $1,094. The spare USDC covers the difference.",
    look: ["It swaps $194, and the text ends with \"to reach your target.\""],
    render: spare({ wallet: spareWallet(0.25, 6480, 3500) }) },
  { key: "topup-review", title: "Buy PAXG: the review",
    setup: "The same card with its review open.",
    look: ["Three boxes: Send, Current RWA allocation, RWA allocation after swap.", "An info icon beside Send says why it is $500. It shows only when the limit made the amount smaller.", "The total cost is below, on the Jupiter route."],
    steps: ["Hover over the icon beside Send."],
    render: spare({ open: TOP_UP }) },
  { key: "topup-too-expensive", title: "Buy PAXG: the swap costs too much",
    setup: "No route costs 0.50% or less right now.",
    look: ["The review says that no route is available, and there is nothing to approve."],
    render: spare({ open: TOP_UP, edges: { quotes: ["noRoute"] } }) },
  { key: "topup-bought", title: "Buy PAXG: bought",
    setup: "The review was opened, and the swap was approved.",
    look: ["Swap Complete.", "After Done, RWA is 3.2%, and \"Buy PAXG\" offers $40 more: the stablecoins are still $40 above their target."],
    steps: ["Press Done."],
    render: spare({ open: TOP_UP, press: ["Swap", "Approve"] }) },
  { key: "topup-confirming", title: "Buy PAXG: closed while being confirmed",
    setup: "The swap was signed and its review closed. The network has not answered yet.",
    look: ["The card stays and its button shows a spinner. It cannot be pressed.", "Hover over the button: \"Your PAXG purchase was sent and is being confirmed.\""],
    steps: ["Press The purchase arrives. RWA is 3.2%, and the card now offers $40 more."],
    render: spare({ open: TOP_UP, edges: { chain: ["pending"] }, press: ["Swap", "Approve", { when: "Confirming", press: "Close review details" }], pretend: [{ label: "The purchase arrives", run: (c) => c.setWallet((w) => ({ ...w, usdcUsd: w.usdcUsd - 500, paxg: (w.paxg ?? 0) + 500 / 3600 })) }] }) },
  { key: "topup-bought-elsewhere", title: "Buy PAXG: already bought on another device",
    setup: "PAXG was bought on a phone after this review was opened. The server sees more PAXG in the wallet and prepares nothing.",
    look: ["\"Couldn’t Prepare Your Swap\". No transaction was submitted."],
    render: spare({ open: TOP_UP, edges: { plans: [{ error: "no_route" }] }, press: ["Swap"] }) },
  { key: "topup-rebalance-first", title: "Rebalance comes before buying PAXG",
    setup: "RWA is below its target and there is no monthly contribution, but crypto is 10 points or more below its target too.",
    look: ["The Rebalance card, USDC to SOL, comes first. Neither PAXG card shows until crypto is bought."],
    render: stage({ wallet: UNDER, goal: NO_PLAN }) },
  { key: "other-ontrack-frozen", title: "RWA over 10%, but PAXG cannot be moved",
    setup: "RWA is 11% of the portfolio ($3,240 of $29,160), which would normally suggest a sale. The issuer has frozen this PAXG, so it cannot be sold.",
    look: ["One grey Rebalance card: \"RWA makes up 11.1% of your portfolio, above your 4.0% target.\" and, in bold under it, \"Swap PAXG to USDC\", with no amount (the line is new since 2026-12-31).", "Hover its greyed button: \"Your PAXG is frozen by its issuer, so it can’t be sold right now.\"", "Its button cannot be pressed, and it is not the Top Pick."],
    render: settled(0.9, { wallet: { solUsd: 0, usdcUsd: 0, others: [paxgRow(0.9, "frozen"), stakedSol(11970), jlp(4500), lentUsdc(9450)] } }) },
  { key: "other-rebalance-usdc", title: "Rebalance USDC to SOL, RWA above target",
    setup: "RWA is 8% of $45,000, above its 4% target but under the 10% where a sale starts. Crypto is too low.",
    look: ["The card says \"Crypto makes up 40% of your portfolio, below your 61% target.\"", "It moves $7,632 of USDC to SOL. PAXG is never part of it.", "The percentages count the whole portfolio, PAXG included."],
    render: stage({ wallet: OVER }) },
  { key: "other-rebalance-usdc-review", title: "Review of USDC to SOL, with a Current RWA box",
    setup: "The same wallet, with the Rebalance review open.",
    look: ["Crypto goes from 40% to 57%, and stablecoins from 52% to 35%.", "One more box at the end: \"Current RWA allocation\" 8%.", "There is no \"after swap\" box for RWA, because the swap does not change it."],
    render: stage({ wallet: OVER, open: REBALANCE }) },
  { key: "other-rebalance-sol", title: "Rebalance SOL to USDC, RWA above target",
    setup: "The other direction: $36,000 of SOL is too much. RWA is 4.6%, a little above its 4% target.",
    look: ["The card says \"Your crypto allocation is above target. Swap $7,251 of excess SOL to USDC to reach your target\".", "PAXG is not part of it.", "\"Monthly Investment Complete\" shows although nothing was bought: this month is all USDC, and the wallet already holds enough of it."],
    render: stage({ wallet: CRYPTO_HEAVY }) },
  { key: "other-rebalance-sol-review", title: "Review of SOL to USDC, with a Current RWA box",
    setup: "The same wallet, with the Rebalance review open.",
    look: ["Crypto goes from 76.3% to 61%, and stablecoins from 19.1% to 34.5%.", "\"Current RWA allocation\" is 4.6%."],
    render: stage({ wallet: CRYPTO_HEAVY, open: REBALANCE }) },
  { key: "other-rebalance-under", title: "Rebalance while RWA is below its target",
    setup: "RWA is on, and $1,080 of PAXG is held out of $51,080. That is 2.1%, below the 4% target.",
    look: ["The card says \"Crypto makes up 50.9% of your portfolio, below your 61% target.\" It moves $5,138 of USDC to SOL.", "The bars beside it count the same way. The Recommended row says Crypto $31,138, Stables $17,898 and RWA $2,043, which add up to the portfolio. Hover over the Current Crypto bar: Difference -10.1%."],
    render: stage({ wallet: UNDER }) },
  { key: "other-rebalance-under-review", title: "Review below the RWA target, with a Current RWA box",
    setup: "The same wallet, with the Rebalance review open.",
    look: ["The text at the top starts with \"Crypto makes up 50.9% of your portfolio\".", "Crypto goes from 50.9% to 61%, and stablecoins from 47% to 36.9%.", "One more box at the end: \"Current RWA allocation\" 2.1%."],
    render: stage({ wallet: UNDER, open: REBALANCE }) },
  { key: "other-trim-on", title: "Trim BONK beside PAXG, RWA on",
    setup: "RWA is on. The wallet holds $1,500 of BONK and $10,800 of PAXG, $21,300 in all.",
    look: ["First the PAXG sale, then \"Reduce BONK Exposure\".", "\"BONK represents 7% of your portfolio.\" This counts the whole portfolio, PAXG included.", "Trim never offers PAXG itself."],
    render: stage({ wallet: TRIM, pretend: [rwa(false), rwa(true)] }) },
  { key: "other-trim-off", title: "Trim BONK beside PAXG, RWA off",
    setup: "The same wallet, but RWA was never turned on.",
    look: ["\"BONK represents 7% of your portfolio.\" It is the same as with RWA on: Trim always counts the whole portfolio.", "Another card suggests selling all the PAXG."],
    render: stage({ wallet: TRIM, goal: NO_GOLD_GOAL }) },
  { key: "other-trim-small", title: "A small BONK amount: no Trim card, RWA on or off",
    setup: "A smaller BONK amount, $600, beside $10,800 of PAXG. The page opens with RWA on.",
    look: ["There is no BONK card: BONK is 2.9% of the whole portfolio, under the 5% line.", "Turning RWA off does not bring it back.", "With RWA off the PAXG card suggests selling all of it, not down to a target."],
    steps: ["Press Turn RWA off at the top.", "Press Turn RWA on to go back."],
    render: stage({ wallet: { solUsd: 5400, usdcUsd: 4200, paxg: 3, others: [bonk(600)] }, pretend: [rwa(false), rwa(true)] }) },
  { key: "other-buffer-short", title: "Safety Buffer is not full, RWA below target",
    setup: "The Safety Buffer has $1,500 of the $3,000 it needs. RWA is on, and $180 of PAXG is held.",
    look: ["Only one card: \"Top Up Your Safety Buffer\", with \"Add $1,000 to your Safety Buffer.\"", "There is no monthly plan card, so no PAXG can be bought.", "Recommended Stables is $3,000: the Safety Buffer comes first."],
    render: stage({ wallet: { solUsd: 6000, usdcUsd: 1500, paxg: 0.05 } }) },
  { key: "other-off-large", title: "RWA off, more than half in PAXG: the suggestions",
    setup: "RWA was never turned on. The wallet holds $10,800 of PAXG out of $20,400. The allocation card of this wallet is in group B.",
    look: ["The first card suggests selling PAXG to USDC. Below it: \"Stake SOL on Jupiter\", the monthly investment, and \"Earn Yield on USDC\".", "The whole $1,000 of the monthly investment goes to SOL, and nothing to PAXG."],
    render: stage({ wallet: { solUsd: 5400, usdcUsd: 4200, paxg: 3 }, goal: NO_GOLD_GOAL }) },
  { key: "other-off-rebalance", title: "RWA off, PAXG held, and crypto is below target",
    setup: "RWA was never turned on. The wallet holds $3,600 of PAXG out of $53,600.",
    look: ["The card says \"Crypto makes up 52% of your portfolio, below your 63.5% target.\" The PAXG is left out of that 52%, so the bars beside it show 48.5%.", "The usual Rebalance, USDC to SOL, comes first, with Top Pick.", "Right below it a second Rebalance card suggests swapping the $3,600 of PAXG to USDC. With RWA off neither card waits for the other (changed 2026-12-30)."],
    render: stage({ wallet: { solUsd: 26000, usdcUsd: 24000, paxg: 1 }, goal: NO_GOLD_GOAL }) },
  { key: "other-rebalance-sol-under", title: "Rebalance SOL to USDC, RWA below its target",
    setup: "$36,000 of SOL is too much. RWA is on, and $1,080 of PAXG is held out of $46,080. That is 2.3%, below the 4% target.",
    look: ["The card says \"Your crypto allocation is above target. Swap $7,425 of excess SOL to USDC to move closer to your target\". $7,425 is the same amount as with RWA off.", "The review starts the same way, and its percentages count the whole portfolio: crypto goes from 78.1% to 62%, stablecoins from 19.5% to 35.6%, and \"Current RWA allocation\" is 2.3%."],
    steps: ["Press Review on the first card."],
    render: stage({ wallet: { solUsd: 36000, usdcUsd: 9000, paxg: 0.3 } }) },
  { key: "other-gldx-over", title: "RWA over 10% because of GLDx, with some PAXG",
    setup: "$2,520 of GLDx and $1,080 of PAXG. RWA is on, and only PAXG can be sold.",
    look: ["The card suggests selling the PAXG only, and says \"to move closer to your target\".", "In the review, \"RWA allocation after swap\" is what the GLDx leaves."],
    steps: ["Press Review on the Rebalance card."],
    render: settled(0.3, { wallet: { solUsd: 0, usdcUsd: 0, paxg: 0.3, others: [gldx(2520), stakedSol(11970), jlp(4500), lentUsdc(9450)] } }) },
  { key: "other-gldx-over-alone", title: "RWA over 10%, all of it GLDx",
    setup: "$3,600 of GLDx and no PAXG. RWA is on.",
    look: ["The bars show RWA above its target.", "Nothing suggests selling GLDx or buying PAXG.", "Three cards that only inform: Goal Check, Expense Benchmark, and Safety Buffer: 100% Funded."],
    render: settled(0, { wallet: { solUsd: 0, usdcUsd: 0, others: [gldx(3600), stakedSol(11970), jlp(4500), lentUsdc(9450)] } }) },
  { key: "other-gldx-far-over", title: "Most of the portfolio in GLDx",
    setup: "$30,000 of GLDx beside the same wallet, and no PAXG. RWA is on.",
    look: ["Crypto and Stables are both below their targets, only because GLDx is so large.", "The same three cards that only inform show."],
    render: settled(0, { wallet: { solUsd: 0, usdcUsd: 0, others: [gldx(30000), stakedSol(11970), jlp(4500), lentUsdc(9450)] } }) },
  { key: "other-gldx-off", title: "RWA off, PAXG and GLDx held",
    setup: "RWA was never turned on. The wallet holds $1,800 of PAXG and $1,800 of GLDx.",
    look: ["The card suggests selling all the PAXG, and names PAXG's own share.", "GLDx is not mentioned. In the review, \"RWA allocation after swap\" is not 0%, because the GLDx stays."],
    render: stage({ wallet: { solUsd: 16470, usdcUsd: 9450, paxg: 0.5, others: [gldx(1800)] }, goal: NO_GOLD_GOAL }) },
];
