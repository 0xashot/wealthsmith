/** Buying PAXG from the monthly plan: every step and every ending (/testing/gold). */
import type { GoldCase } from "./goldCase";
import GoldRailStage, { lastMonth, openedMonth, type GoldStageSetup, type GoldWallet, type PressStep } from "./GoldRailStage";
import type { GoldEdges } from "./goldEdges";

const WALLET: GoldWallet = { solUsd: 16470, usdcUsd: 14000 };
const month = (nowMs: number) => openedMonth(WALLET, lastMonth(nowMs), nowMs);
const BUY = "Swap USDC for PAXG";
const stage = (s: Partial<GoldStageSetup>) => () => <GoldRailStage setup={{ wallet: WALLET, record: month, open: "plan", ...s }} />;
/** The plan's PAXG button is pressed, then `more`, with this outside world. */
const buy = (edges: GoldEdges, ...more: PressStep[]) => stage({ edges, press: [BUY, ...more] });
/** The wallet after the plan's $40 of PAXG was bought on the phone. */
const BOUGHT_THERE: GoldWallet = { ...WALLET, usdcUsd: 13960, paxg: 0.011079 };
const SECOND = 1_000, MINUTE = 60 * SECOND;
/** 62 seconds pass on the open review, so the price has 3 seconds left (25, and 40 more to sign) when Approve is pressed. */
const ALMOST_TOO_LATE: PressStep = { when: "Min received", run: (c) => c.wait(62 * SECOND) };
/** The cost moves a little with every new price. */
const movingCost = () => { let n = 0; return () => 0.3 + 0.02 * n++; };

export const BUYING_CASES: GoldCase[] = [
  {
    key: "buy-normal", title: "Buy PAXG, all goes well",
    setup: "The monthly plan is $1,000. $40 of it is for PAXG, and the wallet has enough USDC.",
    look: ["The PAXG row is $40, with the button “Swap USDC for PAXG”.", "Once the purchase is confirmed the plan comes back by itself: the row says “Allocated”, and $40 of the $1,000 is invested.", "There is no “Swap Complete” page, and the screen does not flash between the two."],
    steps: ["Press Swap USDC for PAXG.", "Press Approve. The pretend wallet signs by itself."],
    render: stage({}),
  },
  {
    key: "buy-preparing", title: "The swap is being prepared, and it takes long",
    setup: "The button for PAXG was just pressed. The server does not answer.",
    look: ["For the first 15 seconds the plan stays, and the button spins and says “Preparing Swap”.", "After 15 seconds the PAXG review opens with its amounts, Cancel and a spinning button."],
    steps: ["Wait 15 seconds."],
    render: buy({ plans: ["never"] }),
  },
  {
    key: "buy-terms", title: "Review Swap",
    setup: "The swap is ready. Nothing is signed yet.",
    look: ["You swap 40 USDC and receive about 0.011081 PAXG.", "The least you can receive, the price impact, the network fee and the route.", "Cancel and Approve. The back arrow also returns to the plan."],
    render: buy({}),
  },
  {
    key: "buy-renewing", title: "The price is renewed while you read",
    setup: "A price is good for 25 seconds. Here the first one ends after 4 seconds, so you see it sooner.",
    look: ["Approve turns into a spinner for a few seconds. The old figures stay.", "Then Approve comes back with slightly different figures."],
    render: () => buy({ plans: [{ ttlMs: 4 * SECOND }, "slow"], costPct: movingCost() })(),
  },
  {
    key: "buy-gave-up", title: "The price was renewed 6 times, the review closes",
    setup: "Nobody presses Approve. Here each price lasts 1 second, so it takes about 15 seconds instead of 3 minutes.",
    look: ["Review Swap closes by itself and the plan is back.", "A message says “Swap Quote Expired”. It leaves after 6 seconds."],
    steps: ["Wait about 15 seconds."],
    render: buy({ plans: [{ ttlMs: SECOND }] }),
  },
  {
    key: "buy-waiting", title: "Waiting for the wallet",
    setup: "Approve was pressed. The wallet is open and not answered.",
    look: ["One spinning button says “Waiting for Wallet”.", "Cancel is gone and the back arrow is off. Only the X still closes."],
    render: buy({ wallet: ["never"] }, "Approve"),
  },
  {
    key: "buy-declined", title: "Declined in the wallet",
    setup: "The user pressed Reject in the wallet.",
    look: ["“Swap Canceled” and “Your funds haven’t moved.”", "Only Close. The plan then offers PAXG again."],
    render: buy({ wallet: ["decline"] }, "Approve"),
  },
  {
    key: "buy-not-sent", title: "The wallet could not send it",
    setup: "The wallet answered with an error.",
    look: ["“Your Swap Wasn’t Sent” and “No transaction was submitted.”", "Cancel and Try Again."],
    steps: ["Press Try Again, then Approve. This time it works."],
    render: buy({ wallet: ["error", "approve"] }, "Approve"),
  },
  {
    key: "buy-confirming", title: "Signed, being confirmed",
    setup: "The wallet signed. The network has not answered yet.",
    look: ["The button spins and says “Confirming”.", "No Cancel, and no link to Solscan yet."],
    render: buy({ chain: ["pending"] }, "Approve"),
  },
  {
    key: "buy-complete", title: "The purchase arrived",
    setup: "The purchase arrived.",
    look: ["The plan is back at once, with no “Swap Complete” page.", "The PAXG row says “Allocated” beside $40, and has no second line.", "“$40 invested” and “$960 remaining”."],
    render: buy({}, "Approve"),
  },
  {
    key: "buy-complete-unread", title: "The purchase arrived, amount not known",
    setup: "The purchase arrived, but the amount received could not be read.",
    look: ["The same as the case before: the plan is back, and the PAXG row says “Allocated” beside $40."],
    render: buy({ chain: ["landsUnread"] }, "Approve"),
  },
  {
    key: "buy-done", title: "Back in the plan after buying",
    setup: "The purchase arrived. Nothing else was pressed.",
    look: ["The PAXG row says “Allocated” beside $40, and has no second line.", "“$40 invested” and “$960 remaining”.", "SOL can be bought once the balance is updated (hover the greyed button)."],
    render: buy({}, "Approve"),
  },
  {
    key: "buy-awaiting", title: "Confirmation takes too long",
    setup: "The network has not answered for more than 90 seconds. This page moves its clock on, so you do not wait.",
    look: ["“Awaiting Confirmation” and “Your swap may still complete.”", "View on Solscan and Close. There is no Try Again."],
    render: buy({ chain: ["pending"] }, "Approve", { when: "Confirming", run: (c) => c.wait(95 * SECOND) }),
  },
  {
    key: "buy-failed", title: "Failed on the network",
    setup: "The purchase was signed, but the network rejected it.",
    look: ["The plan is back at once, with no “Your Swap Failed” page.", "The PAXG row has a red warning icon and says, in red, “Your last PAXG purchase didn’t go through.”", "Swap USDC for PAXG can be pressed again at once. The SOL button works too."],
    render: buy({ chain: ["fails"] }, "Approve"),
  },
  {
    key: "buy-failed-fee-unknown", title: "Failed on the network, fee not known",
    setup: "The same failure, but the fee could not be read.",
    look: ["The same as the case before. No fee is named anywhere."],
    render: buy({ chain: ["failsFeeUnknown"] }, "Approve"),
  },
  {
    key: "buy-signed-too-late", title: "Signed too late",
    setup: "The wallet signed after the time for this purchase had ended. It never reached the network.",
    look: ["The plan is back at once, with no “Your Swap Expired” page.", "The PAXG row has a red warning icon and says, in red, “Your last PAXG purchase didn’t go through.”"],
    render: buy({ chain: ["expired"] }, "Approve"),
  },
  {
    key: "buy-try-again-refused", title: "Buying again after a failure",
    setup: "The purchase failed on the network, and the plan came back with its warning line.",
    look: ["Swap USDC for PAXG can be pressed again."],
    steps: ["Press Swap USDC for PAXG, then Approve. This time it arrives: the row says “Allocated”, and the warning line is gone."],
    render: buy({ chain: ["fails", "lands"] }, "Approve"),
  },
  {
    key: "buy-failed-then-closed", title: "The plan after a failed purchase",
    setup: "The purchase failed on the network.",
    look: ["The plan is back at once, with no “Your Swap Failed” page.", "The PAXG row has a red warning icon and says, in red, “Your last PAXG purchase didn’t go through.”", "Swap USDC for PAXG can be pressed again at once. The SOL button works too."],
    steps: ["Press Swap USDC for PAXG. Review Swap opens again."],
    render: buy({ chain: ["fails"] }, "Approve"),
  },
  {
    key: "buy-quote-expired", title: "Approve pressed after the price ran out",
    setup: "The review stayed open while the computer slept. Approve was pressed after the price had ended, so the wallet was not asked.",
    look: ["“Your Swap Quote Expired” and “No transaction was submitted.”", "Cancel and Get New Quote."],
    steps: ["Press Get New Quote. Review Swap comes back with a new price.", "Press Approve. This time it works."],
    render: buy({}, ALMOST_TOO_LATE, "Approve"),
  },
  {
    key: "buy-late-signature", title: "Signed after the price expired",
    setup: "The wallet waits too long, then the user signs after all. The app must follow that purchase.",
    look: ["First “Waiting for Wallet”.", "After about 45 seconds “Your Swap Quote Expired”.", "About 10 seconds later it changes by itself to “Confirming”, then to “Swap Complete”."],
    steps: ["Wait about a minute and press nothing."],
    render: buy({ plans: [{ ttlMs: 3 * SECOND }], wallet: [{ approveAfterMs: 50 * SECOND }] }, "Approve"),
  },
  {
    key: "buy-closed-while-confirming", title: "Closed while it is being confirmed",
    setup: "The purchase was signed, and the review was closed with the X.",
    look: ["The PAXG row says “Pending”. Hover it: “Your PAXG purchase was sent and is being confirmed.”", "The SOL button is off. Point at it to read why."],
    steps: ["Press “The purchase arrives”: the row becomes “Allocated”.", "Or press Start Over, then “3 minutes pass, nothing arrived”: PAXG can be bought again."],
    render: stage({ edges: { chain: ["pending"] }, press: [BUY, "Approve", { when: "Confirming", press: "Close review details" }], pretend: [{ label: "The purchase arrives", run: (c) => c.setWallet((w) => ({ ...w, usdcUsd: 13920, paxg: 0.011079 })) }, { label: "3 minutes pass, nothing arrived", run: (c) => c.wait(3 * MINUTE + SECOND) }] }),
  },
  {
    key: "buy-closed-then-failed", title: "Closed while being confirmed, then it fails",
    setup: "The purchase was signed and the review was closed with the X. A few seconds later the blockchain says that it failed.",
    look: ["First the PAXG row says “Pending”.", "A few seconds later both PAXG and SOL can be bought again."],
    steps: ["Wait about 20 seconds."],
    render: stage({ edges: { chain: ["fails"], pendingReads: 4 }, press: [BUY, "Approve", { when: "Confirming", press: "Close review details" }] }),
  },
  {
    key: "buy-closed-before-signing", title: "Closed first, signed after",
    setup: "The review was closed while the wallet was open. A few seconds later the user signs in the wallet.",
    look: ["The row’s button spins and says “Preparing Swap” while the wallet still asks, so PAXG cannot be bought twice.", "About 6 seconds later it says “Pending”.", "Then the row says “Allocated”."],
    steps: ["Wait about 15 seconds."],
    render: buy({ wallet: [{ approveAfterMs: 8 * SECOND }] }, "Approve", { when: "Waiting for Wallet", afterMs: 2 * SECOND, press: "Close review details" }),
  },
  {
    key: "buy-no-route", title: "No swap within our limits",
    setup: "Every price found costs more than we allow.",
    look: ["The window is named “Buy PAXG”.", "“No swap currently meets our limits”.", "Close and Check Again."],
    render: buy({ quotes: ["noRoute"] }),
  },
  {
    key: "buy-quotes-down", title: "Prices could not be loaded",
    setup: "The price server does not work.",
    look: ["“Route comparison is unavailable right now” in the window “Buy PAXG”.", "Close and Check Again."],
    render: buy({ quotes: ["unavailable"] }),
  },
  {
    key: "buy-checking-again", title: "Check Again is running",
    setup: "Check Again was pressed, and the answer has not come yet.",
    look: ["The text stays. The Check Again button spins."],
    render: buy({ quotes: ["noRoute", "noRoute", "never"] }, "Check Again"),
  },
  {
    key: "buy-check-again-found", title: "Check Again finds a swap",
    setup: "At first no swap was within our limits. Check Again was pressed and found one.",
    look: ["“Review Swap” with the amounts, Cancel and Approve."],
    steps: ["Press Approve to go on."],
    render: buy({ quotes: ["noRoute", "noRoute", "ok"] }, "Check Again"),
  },
  {
    key: "buy-cannot-prepare", title: "The swap could not be prepared",
    setup: "The server could not build the swap.",
    look: ["“Couldn’t Prepare Your Swap” and “We couldn’t load a swap quote right now.”", "Cancel and Try Again."],
    steps: ["Press Try Again. This time Review Swap opens."],
    render: buy({ plans: [{ error: "unavailable" }, "ok"] }),
  },
  {
    key: "buy-not-verified", title: "The transaction did not match the price",
    setup: "The app checked the transaction and it was not what was shown, so the wallet was not asked.",
    look: ["“We Couldn’t Verify This Swap”.", "Only Close."],
    render: buy({ plans: [{ error: "invalid_plan" }] }),
  },
  {
    key: "buy-changed-on-press", title: "Already bought on another device",
    setup: "PAXG was bought on the phone. Then the button was pressed here.",
    look: ["No swap opens, and there is no snackbar.", "The PAXG row now says “Allocated”, and its check pulses once.", "A moment later the wallet is read again: the chart shows the PAXG, and the suggestions follow."],
    steps: ["Press Start Over to see it again."],
    render: stage({ edges: { monthServer: ["boughtElsewhere"] }, press: [BUY], nextRead: BOUGHT_THERE }),
  },
  {
    key: "buy-changed-on-approve", title: "Bought on another device while Review Swap was open",
    setup: "PAXG was bought on the phone after Review Swap opened here. Then Approve was pressed.",
    look: ["Review Swap closes. The wallet is not asked, and there is no snackbar.", "The row says “Allocated”, its check pulses once, and the wallet is read again."],
    steps: ["Press Start Over to see it again."],
    render: stage({ edges: { monthServer: ["same", "boughtElsewhere"] }, press: [BUY, "Approve"], nextRead: BOUGHT_THERE }),
  },
  {
    key: "buy-unchecked-on-press", title: "The plan could not be checked",
    setup: "The button was pressed, but our server did not answer. The app cannot tell if PAXG was already bought.",
    look: ["No swap opens.", "A message says “Can’t check your plan. Try again.” It leaves after 6 seconds."],
    steps: ["Press Start Over to see the message again."],
    render: buy({ monthServer: ["offline"] }),
  },
  {
    key: "buy-unchecked-on-approve", title: "The plan could not be checked on Approve",
    setup: "Review Swap was open. Our server stopped answering before Approve was pressed.",
    look: ["Review Swap closes. The wallet is not asked.", "The message “Can’t check your plan. Try again.”"],
    steps: ["Press Start Over to see the message again."],
    render: buy({ monthServer: ["same", "offline"] }, "Approve"),
  },
  {
    key: "buy-wallet-reopens", title: "The wallet link was closed, and it reopens",
    setup: "The page was reloaded, so the link to the wallet is closed. The wallet answers when asked.",
    look: ["It goes on to Review Swap by itself. It only takes a little longer."],
    steps: ["Press Swap USDC for PAXG."],
    render: stage({ edges: { link: "reconnects" } }),
  },
  {
    key: "buy-reconnect", title: "The wallet did not reconnect",
    setup: "The link to the wallet is closed, and the wallet refuses to open it.",
    look: ["After about a second the PAXG review opens, with Cancel and Reconnect Wallet."],
    steps: ["Press Reconnect Wallet. The wallet refuses again, and the button comes back."],
    render: buy({ link: "refuses" }),
  },
  {
    key: "buy-reconnected-hangs", title: "Reconnected",
    setup: "The wallet refused once. Then Reconnect Wallet was pressed and it worked.",
    look: ["“Review Swap” with the amounts, Cancel and Approve."],
    steps: ["Press Approve to go on."],
    render: buy({ link: "refusesOnce" }, "Reconnect Wallet"),
  },
  {
    key: "buy-connect", title: "No wallet is known",
    setup: "There is no wallet to reconnect to.",
    look: ["The PAXG review opens at once, with Cancel and Connect Wallet."],
    steps: ["Press Connect Wallet. The window closes, and in the app the list of wallets opens."],
    render: buy({ link: "none" }),
  },
  {
    key: "buy-over-limit", title: "At the last moment the purchase costs over 0.5%",
    setup: "When the button was pressed, the server found that the purchase would cost more than 0.5% and stopped it.",
    look: ["“Swap Costs Too Much Right Now” and “Swapping USDC to PAXG would cost more than 0.5% right now. Your funds haven’t moved.”", "Cancel and Try Again."],
    steps: ["Press Try Again. This time the cost is fine and Review Swap opens."],
    render: buy({ plans: [{ error: "gold_purchase_over_limit" }, "ok"] }),
  },
];
