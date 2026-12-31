/** Selling PAXG down to its share: the suggestion in every state, and every step and ending of the sale (/testing/gold). */
import { paxgRow } from "./GoldPortfolioStage";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { FixtureCost } from "../rwaSaleTestingScenarios";
import type { GoldCase } from "./goldCase";
import GoldRailStage, { NO_GOLD_GOAL, GOLD_GOAL, RISING_COST, type GoldStageControls, type GoldStageSetup, type GoldWallet, type PressStep } from "./GoldRailStage";
import type { GoldEdges } from "./goldEdges";

/** $29,520, 12.2% of it in PAXG. */
const WALLET: GoldWallet = { solUsd: 16470, usdcUsd: 9450, paxg: 1 };
/** $20,400, 52.9% in PAXG: selling down to 4% at once costs too much. */
const MUCH_GOLD: GoldWallet = { solUsd: 5400, usdcUsd: 4200, paxg: 3 };
/** $36,000, exactly 10% in PAXG, and too little crypto. */
const TWO_THINGS: GoldWallet = { solUsd: 14000, usdcUsd: 18400, paxg: 1 };
/** $28,700 with $72 of PAXG, and crypto 28.6 points under its target (the wallet of the real test of 2026-12-30, in round figures). */
const BESIDE: GoldWallet = { solUsd: 10000, usdcUsd: 18628, paxg: 0.02 };
const TOO_DEAR: FixtureCost = () => 1.3;
const UP_TO_1000: FixtureCost = (usd) => (usd <= 1000 ? 0.9 : 1.1);
const SECOND = 1_000;
const NO_PRICE = { id: "jup", source: "wallet", type: "token", symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1", uiAmount: 1, decimals: 6, priceUsd: null, valueUsd: null } as unknown as WalletPosition;

/** The gold sale at rest, on the Dashboard. */
const card = (s: Partial<GoldStageSetup> = {}) => () => <GoldRailStage setup={{ wallet: WALLET, sale: RISING_COST, ...s }} />;
/** The sale's review is open and `press` is done, with this outside world. */
const sell = (edges: GoldEdges, press: PressStep[], s: Partial<GoldStageSetup> = {}) => card({ open: "sale", edges, press, ...s });
const ALMOST_TOO_LATE: PressStep = { when: "Min received", run: (c) => c.wait(62 * SECOND) };
const READ_AGAIN = { label: "The wallet is read again", run: (c: GoldStageControls) => c.readWallet() };
const movingCost = () => { let n = 0; return () => 0.73 + 0.01 * n++; };

export const SELLING_CASES: GoldCase[] = [
  {
    key: "sell-card", title: "Sell down to the target in one go",
    setup: "PAXG is 12.2% of the portfolio, and the target is 4.0%. Selling enough costs less than 1%.",
    look: ["First card: “Swap $2,419 of PAXG to USDC to reach your target.”"],
    render: card(),
  },
  {
    key: "sell-card-limited", title: "Only part can be sold within 1%",
    setup: "PAXG is 52.9% of the portfolio. Selling all of the extra at once would cost more than 1%.",
    look: ["“Swap $5,149 of PAXG to USDC to move closer to your target.”", "The reason: “A larger swap would cost more than 1% right now.”"],
    render: card({ wallet: MUCH_GOLD }),
  },
  {
    key: "sell-card-crypto-first", title: "Two things are off: crypto is further, so it comes first",
    setup: "PAXG is exactly 10.0% against 4.0%, 6 points off. Crypto is 38.9% against 61%, 22 points off.",
    look: ["The first card: “Swap $5,786 of USDC above your Safety Buffer into SOL to move closer to your target.”", "No card about PAXG yet. It waits until crypto is bought."],
    render: card({ wallet: TWO_THINGS }),
  },
  {
    key: "sell-card-checking", title: "The cost of selling is still being checked",
    setup: "PAXG is 12.2%, as in the first case. The prices have not come back yet.",
    look: ["No Rebalance card at all, and nothing says that one is coming."],
    steps: ["Press “The answers arrive”. The PAXG card appears first."],
    render: card({ sale: "checking", pretend: [{ label: "The answers arrive", run: (c) => c.setOptions({ sale: RISING_COST }) }] }),
  },
  {
    key: "sell-card-over-limit", title: "Any sale would cost over 1%",
    setup: "PAXG is 12.2%, but even a $50 sale costs more than 1%.",
    look: ["The card is grey and its Review button is off. No reason is written on the card.", "It reads “RWA makes up 12.2% of your portfolio, above your 4.0% target.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31).", "Hover Review: “Swapping PAXG to USDC would cost more than 1% right now.”"],
    render: card({ sale: TOO_DEAR }),
  },
  {
    key: "sell-card-no-quote", title: "No price for the sale",
    setup: "PAXG is 12.2%, but the price server does not answer.",
    look: ["The card is grey and its Review button is off. No reason is written on the card.", "It reads “RWA makes up 12.2% of your portfolio, above your 4.0% target.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31).", "Hover Review: “We couldn’t get a quote for PAXG right now.”"],
    render: card({ sale: () => null }),
  },
  {
    key: "sell-card-blocked-other-shows", title: "PAXG cannot be sold: the other Rebalance shows",
    setup: "PAXG is 10.0% and crypto is too low. Selling PAXG costs over 1%.",
    look: ["Two cards named “Rebalance Your Allocation”.", "First: “Swap $5,786 of USDC above your Safety Buffer into SOL”.", "Below it the grey card about PAXG. In bold under its description: “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31)."],
    render: card({ wallet: TWO_THINGS, sale: TOO_DEAR }),
  },
  {
    key: "sell-card-blocked-sol-shows", title: "PAXG cannot be sold, and there is too much crypto",
    setup: "PAXG is 11.6% and crypto is above its target too. Selling PAXG costs over 1%.",
    look: ["First: “Swap $7,715 of excess SOL to USDC”.", "Below it the grey card about PAXG. In bold under its description: “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31)."],
    steps: ["Press “Selling costs less again”. The grey card goes away. The card about SOL stays: crypto is further from its target, so PAXG waits."],
    render: card({ wallet: { solUsd: 36000, usdcUsd: 5000, paxg: 1.5 }, sale: TOO_DEAR, pretend: [{ label: "Selling costs less again", run: (c) => c.setOptions({ sale: RISING_COST }) }] }),
  },
  {
    key: "sell-none-under-line", title: "Just under 10%: PAXG is not sold",
    setup: "PAXG is 9.99% of the portfolio. Above the 4.0% target, but selling starts at 10%.",
    look: ["No card about selling PAXG.", "The usual Rebalance shows: “Swap $1,809 of USDC above your Safety Buffer into SOL”."],
    render: card({ wallet: { solUsd: 18000, usdcUsd: 14436, paxg: 1 } }),
  },
  {
    key: "sell-off", title: "RWA is off: sell all the PAXG",
    setup: "The Goal page says Crypto Only, and the wallet holds $3,600 of PAXG.",
    look: ["First card: “Your investment method is Crypto Only, but PAXG makes up 12.2% of your portfolio. Swap $3,600 of PAXG to USDC.”"],
    steps: ["Press Review: RWA goes from 12.2% to 0.0%."],
    render: card({ goal: NO_GOLD_GOAL }),
  },
  {
    key: "sell-none-no-price", title: "PAXG has no price",
    setup: "The wallet has 1 PAXG, but its price could not be read.",
    look: ["No card about selling PAXG.", "In the hover box of both RWA bars: “We couldn’t price your PAXG, so your RWA share isn’t shown.”"],
    render: card({ wallet: { ...WALLET, paxgPriced: false } }),
  },
  {
    key: "sell-none-not-movable", title: "PAXG is frozen",
    setup: "PAXG is 12.2%, but its issuer has frozen it in this wallet.",
    look: ["The Rebalance card is grey: “RWA makes up 12.2% of your portfolio, above your 4.0% target.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31).", "Hover its greyed button: “Your PAXG is frozen by its issuer, so it can’t be sold right now.”", "Its button cannot be pressed, and it is not the Top Pick. The other cards show as usual."],
    render: card({ wallet: { ...WALLET, paxg: undefined, others: [paxgRow(1, "frozen")] } }),
  },
  {
    key: "sell-none-paused", title: "PAXG transfers are paused",
    setup: "PAXG is 12.2%, but its issuer has paused all PAXG transfers.",
    look: ["The Rebalance card is grey: “RWA makes up 12.2% of your portfolio, above your 4.0% target.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31).", "Hover its greyed button: “PAXG can’t be sold right now.”", "Its button cannot be pressed, and it is not the Top Pick. The other cards show as usual."],
    render: card({ wallet: { ...WALLET, paxg: undefined, others: [paxgRow(1, "paused")] } }),
  },
  {
    key: "sell-none-move-unknown", title: "Not known if PAXG can be moved",
    setup: "PAXG is 12.2%, but the app could not find out whether it can be sent or sold.",
    look: ["The Rebalance card is grey: “RWA makes up 12.2% of your portfolio, above your 4.0% target.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31).", "Hover its greyed button: “We couldn’t check whether your PAXG can be sold right now.”", "Its button cannot be pressed, and it is not the Top Pick. The other cards show as usual."],
    render: card({ wallet: { ...WALLET, paxg: undefined, others: [paxgRow(1, "hook_unresolved")] } }),
  },
  {
    key: "sell-none-buffer-short", title: "The Safety Buffer comes first",
    setup: "PAXG is above 10%, but the Safety Buffer is $1,500 short.",
    look: ["Only one card: “Top Up Your Safety Buffer”.", "No card about selling PAXG."],
    render: card({ wallet: { ...WALLET, usdcUsd: 1500 } }),
  },
  {
    key: "sell-none-other-no-price", title: "Another token has no price",
    setup: "PAXG is far above its target. The wallet also has a JUP token whose price could not be read.",
    look: ["No notice above the suggestions.", "A grey Rebalance card: “RWA is above your target. We’ll suggest how much PAXG to swap to USDC once all your assets have a price.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31). Its Review button is off.", "Hover Review: “JUP has no price right now, so we can’t measure your portfolio to size this swap.” It names the token since 2026-12-30."],
    render: card({ wallet: { ...WALLET, others: [NO_PRICE] } }),
  },
  {
    key: "sell-none-under-50", title: "The sale would be under $50",
    setup: "A small portfolio of $520. PAXG is just over 10%, but only about $32 would have to be sold.",
    look: ["No card about selling PAXG. This is intended: the amount is under our $50 minimum, and the next contribution lowers the RWA share."],
    render: card({ wallet: { solUsd: 300, usdcUsd: 167, paxg: 0.014722 }, goal: { ...GOLD_GOAL, expenses_monthly: 20 } }),
  },

  {
    key: "sell-normal", title: "Sell PAXG, all goes well",
    setup: "The review of the first card is open.",
    look: ["Send 0.672 PAXG, receive about 2,401 USDC.", "RWA goes from 12.2% to 4.0%.", "The cost is only in the Swap Route part: “$17.85 · 0.738%”."],
    steps: ["Press Swap.", "Press Approve. The pretend wallet signs by itself.", "Press Done."],
    render: sell({}, []),
  },
  {
    key: "sell-review-limited", title: "The review when only part is sold",
    setup: "The wallet with 52.9% in PAXG.",
    look: ["Send 1.4304 PAXG, receive about 5,099 USDC.", "RWA goes from 52.9% to 27.7%.", "The cost is 0.98%, just under the 1% limit."],
    render: sell({}, [], { wallet: MUCH_GOLD }),
  },
  {
    key: "sell-review-loading", title: "The route is still being compared",
    setup: "Review was pressed, and the prices do not come.",
    look: ["For 6 seconds the Review button on the card spins.", "Then the review opens with “Comparing available routes” and a spinning button."],
    steps: ["Wait 6 seconds."],
    render: sell({ quotes: ["never"] }, []),
  },
  {
    key: "sell-no-route", title: "No swap within our limits now",
    setup: "The card was ready, but when the review opened, every price was over the limit.",
    look: ["“No swap currently meets our limits”.", "There is no Swap Route part, and no cost. Close and Check Again."],
    render: sell({ quotes: ["noRoute"] }, []),
  },
  {
    key: "sell-quotes-down", title: "Prices could not be loaded",
    setup: "The price server stopped working when the review opened.",
    look: ["“Route comparison is unavailable right now”.", "Close and Check Again."],
    render: sell({ quotes: ["unavailable"] }, []),
  },
  {
    key: "sell-checking-again", title: "Check Again is running",
    setup: "Check Again was pressed, and the answer has not come yet.",
    look: ["The review stays as it is. The Check Again button spins."],
    render: sell({ quotes: ["noRoute", "noRoute", "never"] }, ["Check Again"]),
  },
  {
    key: "sell-check-again-found", title: "Check Again finds a swap",
    setup: "At first no swap was within our limits. Check Again was pressed and found one.",
    look: ["The line “No swap currently meets our limits” is gone.", "The Swap Route part and the Swap button are back."],
    steps: ["Press Swap to go on."],
    render: sell({ quotes: ["noRoute", "noRoute", "ok"] }, ["Check Again"]),
  },
  {
    key: "sell-preparing", title: "Swap pressed, being prepared",
    setup: "Swap was pressed. The server has not answered yet.",
    look: ["The review stays as it is. The Swap button spins."],
    render: sell({ plans: ["never"] }, ["Swap"]),
  },
  {
    key: "sell-terms", title: "Review Swap",
    setup: "The sale is ready. Nothing is signed yet.",
    look: ["You swap 0.671999 PAXG and receive about 2,401.36 USDC.", "“Total cost” 0.738%, the same cost as in the review before. Buying PAXG has no such box.", "Cancel and Approve. The back arrow returns to the review."],
    render: sell({}, ["Swap"]),
  },
  {
    key: "sell-renewing", title: "The price is renewed while you read",
    setup: "A price is good for 25 seconds. Here the first one ends after 4 seconds, so you see it sooner.",
    look: ["Approve turns into a spinner for a few seconds. The old figures stay.", "Then Approve comes back. “Total cost” goes from 0.74% to 0.75%."],
    render: () => sell({ plans: [{ ttlMs: 4 * SECOND }, "slow"], costPct: movingCost() }, ["Swap"])(),
  },
  {
    key: "sell-gave-up", title: "The price was renewed 6 times, the review closes",
    setup: "Nobody presses Approve. Here each price lasts 1 second, so it takes about 15 seconds instead of 3 minutes.",
    look: ["The review closes by itself.", "A message says “Swap Quote Expired”. It leaves after 6 seconds.", "The PAXG card is still there."],
    steps: ["Wait about 15 seconds."],
    render: sell({ plans: [{ ttlMs: SECOND }] }, ["Swap"]),
  },
  {
    key: "sell-waiting", title: "Waiting for the wallet",
    setup: "Approve was pressed. The wallet is open and not answered.",
    look: ["One spinning button says “Waiting for Wallet”.", "Cancel is gone and the back arrow is off. Only the X still closes."],
    render: sell({ wallet: ["never"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-declined", title: "Declined in the wallet",
    setup: "The user pressed Reject in the wallet.",
    look: ["“Swap Canceled” and “Your funds haven’t moved.”", "Only Close. The PAXG card is still there afterwards."],
    render: sell({ wallet: ["decline"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-not-sent", title: "The wallet could not send it",
    setup: "The wallet answered with an error.",
    look: ["“Your Swap Wasn’t Sent” and “No transaction was submitted.”", "Cancel and Try Again."],
    steps: ["Press Try Again, then Approve. This time it works."],
    render: sell({ wallet: ["error", "approve"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-confirming", title: "Signed, being confirmed",
    setup: "The wallet signed. The network has not answered yet.",
    look: ["The button spins and says “Confirming”.", "No Cancel, and no link to Solscan yet."],
    render: sell({ chain: ["pending"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-complete", title: "Swap Complete",
    setup: "The sale arrived.",
    look: ["“You received” 2,401.36 USDC, and “Swapped: 0.672 PAXG”.", "View on Solscan and Done."],
    render: sell({}, ["Swap", "Approve"]),
  },
  {
    key: "sell-complete-unread", title: "Swap Complete, amount not known",
    setup: "The sale arrived, but the received amount could not be read.",
    look: ["“Your swap succeeded. We couldn’t load the exact USDC amount received.”", "“Swapped: 0.672 PAXG” is still shown."],
    render: sell({ chain: ["landsUnread"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-awaiting", title: "Confirmation takes too long",
    setup: "The network has not answered for more than 90 seconds. This page moves its clock on, so you do not wait.",
    look: ["“Awaiting Confirmation” and “Your swap may still complete.”", "View on Solscan and Close. There is no Try Again."],
    steps: ["Press Close. The PAXG card stays, and its button spins: the same sale cannot be made twice."],
    render: sell({ chain: ["pending"] }, ["Swap", "Approve", { when: "Confirming", run: (c) => c.wait(95 * SECOND) }]),
  },
  {
    key: "sell-failed", title: "Failed on the network",
    setup: "The sale was signed, but the network rejected it.",
    look: ["“Your Swap Failed” and “Your tokens weren’t swapped.”", "The fee is named: “0.000019 SOL (<$0.01)”."],
    steps: ["Press Try Again, then Approve. This time it works."],
    render: sell({ chain: ["fails", "lands"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-failed-fee-unknown", title: "Failed on the network, fee not known",
    setup: "The same failure, but the fee could not be read.",
    look: ["“A network fee was charged.” No amount."],
    render: sell({ chain: ["failsFeeUnknown"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-signed-too-late", title: "Signed too late",
    setup: "The wallet signed after the time for this sale had ended. It never reached the network.",
    look: ["“Your Swap Expired” and “Your funds haven’t moved.”", "It asks to approve right away next time. No link to Solscan."],
    steps: ["Press Try Again, then Approve. This time it works."],
    render: sell({ chain: ["expired", "lands"] }, ["Swap", "Approve"]),
  },
  {
    key: "sell-quote-expired", title: "The price expired in the wallet",
    setup: "The wallet stayed open too long without an answer. This page moves its clock on, so it takes a few seconds.",
    look: ["“Your Swap Quote Expired” and “No transaction was submitted.”", "Cancel and Get New Quote."],
    steps: ["Press Get New Quote. Review Swap comes back with a new price."],
    render: sell({ wallet: ["never", "approve"] }, ["Swap", ALMOST_TOO_LATE, "Approve"]),
  },
  {
    key: "sell-late-signature", title: "Signed after the price expired",
    setup: "The price expired while the wallet was open. A few seconds later the user signs after all.",
    look: ["First “Your Swap Quote Expired”.", "It changes by itself to “Confirming”, then to “Swap Complete”."],
    steps: ["Wait about 25 seconds and press nothing."],
    render: sell({ wallet: [{ approveAfterMs: 12 * SECOND }] }, ["Swap", ALMOST_TOO_LATE, "Approve"]),
  },
  {
    key: "sell-cannot-prepare", title: "At the last moment the sale costs over 1%",
    setup: "The review showed 0.74%. When Swap was pressed, the server found that the sale would now cost more than 1% and stopped it.",
    look: ["“Swap Costs Too Much Right Now” and “Swapping PAXG to USDC would cost more than 1% right now. Your funds haven’t moved.”", "Cancel and Try Again."],
    steps: ["Press Try Again. This time the cost is fine again."],
    render: sell({ plans: [{ error: "gold_sale_over_limit" }, "ok"] }, ["Swap"]),
  },
  {
    key: "sell-not-verified", title: "The transaction did not match the price",
    setup: "The app checked the transaction and it was not what was shown, so the wallet was not asked.",
    look: ["“We Couldn’t Verify This Swap”.", "Only Close."],
    render: sell({ plans: [{ error: "invalid_plan" }] }, ["Swap"]),
  },
  {
    key: "sell-wallet-reopens", title: "The wallet link was closed, and it reopens",
    setup: "The page was reloaded, so the link to the wallet is closed. The wallet answers when asked.",
    look: ["The Swap button spins a little longer, then Review Swap opens by itself."],
    steps: ["Press Swap."],
    render: sell({ link: "reconnects" }, []),
  },
  {
    key: "sell-reconnect", title: "The wallet did not reconnect",
    setup: "Swap was pressed. The link to the wallet is closed, and the wallet refused to open it.",
    look: ["The review stays. Reconnect Wallet stands in place of Swap."],
    steps: ["Press Reconnect Wallet. It works this time, and Swap comes back.", "Press Swap to go on."],
    render: sell({ link: "refusesOnce" }, ["Swap"]),
  },
  {
    key: "sell-connect", title: "No wallet is known",
    setup: "There is no wallet to reconnect to.",
    look: ["The review is complete, but Connect Wallet stands in place of Swap."],
    steps: ["Press Connect Wallet. The review closes, and in the app the list of wallets opens."],
    render: sell({ link: "none" }, []),
  },
  {
    key: "sell-closed-while-confirming", title: "Closed while it is being confirmed",
    setup: "The sale was signed, and the review was closed with the X. The wallet has not been read since.",
    look: ["The PAXG card is still there, and its button spins. It cannot be pressed.", "Hover over the button: \"Your PAXG sale was sent and is being confirmed.\""],
    steps: ["Wait about 10 seconds, until the sale is through.", "Press “The wallet is read again”. The card goes away."],
    render: sell({}, ["Swap", "Approve", { when: "Confirming", press: "Close review details" }], { unreadLandings: 1, pretend: [READ_AGAIN] }),
  },
  {
    key: "sell-closed-before-signing", title: "Closed first, signed after",
    setup: "The review was closed while the wallet was open, and the user signed a few seconds later. $5,149 of PAXG is sold, but the wallet has not been read since.",
    look: ["The PAXG card is still there with the same amount.", "Its button spins from the moment the wallet is asked, so the sale cannot be started twice. If the user declines in the wallet, the button works again."],
    steps: ["Wait 15 seconds, until the sale is through.", "Press “The wallet is read again”. The PAXG card goes away and a card about crypto shows first: “Swap $2,168 of USDC above your Safety Buffer into SOL”. RWA is still above its target, but crypto is now further from its own, so the PAXG card waits."],
    render: sell({ wallet: [{ approveAfterMs: 8 * SECOND }, "approve"] }, ["Swap", "Approve", { when: "Waiting for Wallet", afterMs: 2 * SECOND, press: "Close review details" }], { wallet: MUCH_GOLD, unreadLandings: 1, pretend: [READ_AGAIN] }),
  },
  {
    key: "sell-done-not-read", title: "Right after the sale: the wallet is not read again yet",
    setup: "Done was pressed after Swap Complete. The app still has the old figures of the wallet.",
    look: ["The PAXG card is gone at once, so it cannot be pressed twice.", "The allocation card still shows RWA $3,600."],
    steps: ["Press “The wallet is read again”. RWA becomes $1,181."],
    render: sell({}, ["Swap", "Approve", "Done"], { unreadLandings: 1, pretend: [READ_AGAIN] }),
  },
  {
    key: "sell-done", title: "After the sale: at the target",
    setup: "Done was pressed after Swap Complete, and the wallet was read again.",
    look: ["The PAXG card is gone.", "In the allocation card RWA is now $1,181, which is the 4.0% target."],
    render: sell({}, ["Swap", "Approve", "Done"]),
  },
  {
    key: "sell-done-more-to-sell", title: "After a part was sold: the next sale",
    setup: "The wallet with 52.9% in PAXG, after the first sale.",
    look: ["RWA is now 27.8%.", "The next card is about crypto, not PAXG: crypto is 26.5% against 61%, further from its target than RWA. The PAXG card comes back after that swap."],
    render: sell({}, ["Swap", "Approve", "Done"], { wallet: MUCH_GOLD }),
  },
  {
    key: "sell-done-under-line", title: "After a part was sold: it stops under 10%",
    setup: "Here only a sale under about $1,000 costs less than 1%. It was made.",
    look: ["RWA is now $2,625. That is 8.9%, still above the 4.0% target.", "No card about selling more, because selling starts at 10%."],
    render: sell({}, ["Swap", "Approve", "Done"], { sale: UP_TO_1000 }),
  },
  {
    key: "sell-after-crypto", title: "After crypto is bought: the PAXG card comes",
    setup: "Crypto was further from its target, so SOL was bought first. PAXG is still 10.0%.",
    look: ["The first card is now about PAXG: “Swap $2,162 of PAXG to USDC to reach your target.”"],
    render: card({ wallet: TWO_THINGS, open: { cardId: "rebalance_to_plan" }, edges: {}, press: ["Swap", "Approve", "Done"] }),
  },
  // Added 2026-12-25 and later, at the end so that the numbers of the cases above stay.
  {
    key: "sell-card-gold-first", title: "Two things are off: PAXG is further, so it comes first",
    setup: "PAXG is 16.2% against 4.0%, 12.2 points off. Crypto is 71.5% against 61%, 10.5 points off.",
    look: ["Only the card about PAXG shows.", "The card about selling SOL waits until PAXG is sold."],
    render: card({ wallet: { solUsd: 28600, usdcUsd: 4920, paxg: 1.8 } }),
  },
  {
    key: "sell-off-small", title: "RWA is off, and only a little PAXG",
    setup: "PAXG is $1,080, 4.0% of the portfolio. With RWA off the 10% line does not count.",
    look: ["The card suggests swapping all of the $1,080."],
    render: card({ goal: NO_GOLD_GOAL, wallet: { solUsd: 16470, usdcUsd: 9450, paxg: 0.3 } }),
  },
  {
    key: "sell-off-part", title: "RWA is off, and only part can be sold within 1%",
    setup: "The wallet holds $10,800 of PAXG. Selling it all at once would cost more than 1%.",
    look: ["The card suggests a part of it.", "The reason: “A larger swap would cost more than 1% right now.”"],
    render: card({ goal: NO_GOLD_GOAL, wallet: MUCH_GOLD }),
  },
  {
    key: "sell-off-over-limit", title: "RWA is off, and any sale would cost over 1%",
    setup: "Even a $50 sale costs more than 1%.",
    look: ["The card is grey and its Review button is off. No reason is written on the card.", "It reads “Your investment method is Crypto Only, but PAXG makes up 12.2% of your portfolio.” and, in bold under it, “Swap PAXG to USDC”, with no amount (the line is new since 2026-12-31).", "Hover Review: “Swapping PAXG to USDC would cost more than 1% right now.”"],
    render: card({ goal: NO_GOLD_GOAL, sale: TOO_DEAR }),
  },
  {
    key: "sell-off-buffer-short", title: "RWA is off, and the Safety Buffer is not full",
    setup: "The Safety Buffer is $1,500 short, and the wallet holds $3,600 of PAXG.",
    look: ["Two cards: “Top Up Your Safety Buffer”, then selling the PAXG. The USDC from it can fill the buffer."],
    render: card({ goal: NO_GOLD_GOAL, wallet: { ...WALLET, usdcUsd: 1500 } }),
  },
  // Added 2026-12-30 (owner: "beside"): with RWA off the PAXG sale shows beside the crypto / stablecoin Rebalance card.
  {
    key: "sell-off-beside", title: "RWA is off, and crypto is far below target: both cards show",
    setup: "The Goal page says Crypto Only. The wallet holds $72 of PAXG out of $28,700, and crypto is 34.9% against 63.5%, 28.6 points off.",
    look: ["Two Rebalance cards. The first, with Top Pick: “Swap $8,179 of USDC above your Safety Buffer into SOL to reach your target.”", "Right below it: “Your investment method is Crypto Only, but PAXG makes up 0.3% of your portfolio. Swap $72 of PAXG to USDC.”", "Neither waits for the other. Before 2026-12-30 the PAXG card did not show until crypto was bought."],
    steps: ["Press Review on each card: each opens its own review, with its own swap."],
    render: card({ goal: NO_GOLD_GOAL, wallet: BESIDE }),
  },
  {
    key: "sell-off-beside-one-at-a-time", title: "RWA is off, both cards: one swap at a time",
    setup: "The same wallet. The PAXG sale was signed, and its review was closed with the X. The wallet has not been read since.",
    look: ["Both cards are still there, and both buttons spin. Neither can be pressed: the card about crypto was worked out before the USDC from the sale arrived.", "Hover over the PAXG card's button: \"Your PAXG sale was sent and is being confirmed.\""],
    steps: ["Wait about 10 seconds, until the sale is through.", "Press “The wallet is read again”. The PAXG card goes away, and the card about crypto now says $8,224 instead of $8,179: the new USDC is counted. Its button works again."],
    render: sell({}, ["Swap", "Approve", { when: "Confirming", press: "Close review details" }], { goal: NO_GOLD_GOAL, wallet: BESIDE, unreadLandings: 1, pretend: [READ_AGAIN] }),
  },
  {
    // Last in the group, so no case the owner already knows by its number moves (added 2026-12-31 with the action line).
    // REWRITTEN 2026-12-31 (owner: "1. agree" — RWA_OFF_SALE_UNPRICED_RECORD): it showed one grey PAXG card, "Swap PAXG to USDC" with
    // no amount. With RWA off the sale no longer waits for another token's price. The wallet is the one of "both cards show".
    key: "sell-off-other-no-price", title: "RWA is off, and another token has no price: the PAXG sale still goes ahead",
    setup: "The Goal page says Crypto Only. The wallet holds $72 of PAXG, and crypto is far below target. It also has a JUP token whose price could not be read.",
    look: [
      "Two Rebalance cards. The first, with Top Pick: “Your investment method is Crypto Only, but you hold PAXG.” and, in bold under it, “Swap $72 of PAXG to USDC”. Its Review button works. It names no percentage: the portfolio's total is not known while JUP has no price.",
      "Right below it a grey Rebalance card: “Your allocation may be off target. We’ll suggest what to swap once all your assets have a price.” and, in bold under it, “Swap between crypto and stablecoins”. The second sentence and the bold line are new since 2026-12-31; the line names no direction and no amount. Its Review button is off. Hover it: “JUP has no price right now, so we can’t measure your portfolio to size this swap.”",
      "Until 2026-12-31 there was one grey PAXG card here, with “Swap PAXG to USDC” and no amount.",
    ],
    steps: ["Press Review on the first card. The review shows Send and Receive and the swap route. It has no “Current RWA allocation” and no “RWA allocation after swap” row."],
    render: card({ goal: NO_GOLD_GOAL, wallet: { ...BESIDE, others: [NO_PRICE] } }),
  },
  // Two more, last again so that no number moves (2026-12-31, later): the text the owner approved ("approve"), and a correction after review.
  {
    key: "sell-off-part-other-no-price", title: "RWA is off, another token has no price, and only part can be sold within 1%",
    setup: "The Goal page says Crypto Only. The wallet holds $10,800 of PAXG, and selling it all at once would cost more than 1%. It also has a JUP token whose price could not be read.",
    look: [
      "The first card: “Your investment method is Crypto Only, but you hold PAXG. A larger swap would cost more than 1% right now.” The second sentence is new since 2026-12-31: before, the card did not say why it suggests only a part.",
      "In bold under it, “Swap $5,072 of PAXG to USDC”. Its Review button works. It names no percentage.",
    ],
    steps: ["Press Review on that card: the same two sentences are the reason there, above Send and Receive."],
    render: card({ goal: NO_GOLD_GOAL, wallet: { ...MUCH_GOLD, others: [NO_PRICE] } }),
  },
  {
    key: "sell-none-paxg-and-other-no-price", title: "PAXG and another token both have no price: the grey card has no bold line",
    setup: "RWA is on. SOL $36,000, USDC $8,000, and PAXG and a JUP token whose prices could not be read.",
    look: [
      "One grey Rebalance card: “Your allocation may be off target. We’ll suggest what to swap once all your assets have a price.”",
      "Nothing in bold under it. In other cases it says “Swap between crypto and stablecoins”, but here that may turn out untrue: once PAXG has a price, the app may suggest selling PAXG instead.",
      "Hover its Review button: “JUP has no price right now, so we can’t measure your portfolio to size this swap.”",
    ],
    render: card({ wallet: { solUsd: 36000, usdcUsd: 8000, paxg: 2.2222, paxgPriced: false, others: [NO_PRICE] } }),
  },
];
