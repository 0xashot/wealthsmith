# UI Copy Rules

This file defines WealthSmith’s global UI copy rules.

It covers short, reusable product language used across components and screens.

UI copy includes:

```text
Navigation labels
Button labels
CTA labels
Section titles
Field labels
Helper text
Validation messages
Badges
Toasts
Modal titles
Tooltip copy
Menu labels
Empty states
Loading copy
Error copy
External-link copy
```

UI copy should be short, clear, grounded in product state, and consistent with WealthSmith’s voice.

---

## Purpose

UI copy helps users understand:

```text
Where they are
What something means
What action is available
What will happen next
What state the product is in
What is missing
What went wrong
What is not happening automatically
```

UI copy must not create financial logic.

UI copy must not invent product behavior.

UI copy must not imply custody, execution, or guaranteed returns.

---

## Core Rule

Hard Rule:

```text
UI copy must describe real product state and real available actions.
```

Hard Rule:

```text
UI copy must not imply WealthSmith holds funds, guarantees returns, or controls the user’s wallet.
```

Hard Rule:

```text
UI copy must not imply WealthSmith executes a transaction on the user’s behalf.
```

MSP added one narrow exception, and only to the second of those rules: a swap the
user approves transaction-by-transaction in their own wallet (`handoff_type:
in_app_confirm` — see `rules/wallet-and-custody-rules.md` → Execution Boundary).

Copy for that step may describe a transaction being prepared, checked and
submitted, because that is what happens. It still may not describe WealthSmith as
deciding to act, acting without approval, or holding anything at any point. The
first and third rules above are unchanged and have no exception.

Everything outside that one step remains a handoff, and the rules apply in full.
See Swap Confirmation Copy.

Hard Rule:

```text
UI copy must never ask for seed phrases or private keys.
```

---

## Writing Style

Use:

```text
Short labels
Plain language
Specific actions
Consistent terminology
Sentence case for helper/error text
Title case for short nav/section labels
```

Avoid:

```text
Hype
Pressure
Fear
Vague errors
Unclear CTAs
AI magic language
Protocol promotion
Financial certainty
```

Good:

```text
Connect Wallet
Your funds stay in your wallet.
```

Bad:

```text
Authorize WealthSmith to manage assets.
```

---

## Capitalization

Use title case for:

```text
Navigation labels
Primary page titles
Short section headings
Primary action labels
Product concepts
```

Examples:

```text
Dashboard
Portfolio
Goal
Support
Ask Smith AI
Connect Wallet
Try Demo Mode
Safety Buffer
Top Pick
Projected Growth
Current vs Recommended Allocation
```

Use sentence case for:

```text
Helper text
Descriptions
Validation messages
Error messages
Loading explanations
Smith AI responses
Longer card copy
```

Examples:

```text
Connect your wallet so WealthSmith can read balances and positions.
```

```text
Your funds stay in your wallet.
```

Rules:

- Do not use all caps.
- Do not overuse exclamation marks.
- Keep punctuation minimal in short labels.

---

## Punctuation

Rules:

- Short labels do not need periods.
- Full sentences should use periods.
- Loading copy may use ellipses.
- Avoid exclamation marks in financial copy.
- Avoid scary punctuation in errors.

Use:

```text
Loading...
Building your suggestions...
Saving...
```

Avoid:

```text
Huge opportunity!!!
Critical!!!
```

---

## Primary Navigation Labels

Approved labels:

```text
Dashboard
Portfolio
Goal
Support
```

Rules:

- Do not rename navigation labels without product decision.
- Do not abbreviate labels.
- Do not use icons without visible labels on desktop.
- Active state is visual/programmatic, not copy-based.

Related component:

```text
components/global-nav.md
```

---

## Global Nav Action Labels

Approved labels:

```text
Try Demo Mode
Connect Wallet
Ask Smith AI
```

Wallet pill format:

```text
{Wallet Provider} • {short address}
```

Example:

```text
Phantom • 6fQ9
```

Rules:

- Do not use `Start Earning`.
- Do not use `Authorize Wallet`.
- Do not use `AI Advisor`.
- Do not show full wallet address in Global Nav by default.
- Do not show wallet icon without wallet name.

---

## Page Titles

Approved MVP page titles:

```text
Dashboard
Portfolio
Goal
Support
```

Rules:

- Page title should match primary nav label.
- Do not change title based on panel state.
- Do not use marketing-style page titles inside the app.
- Keep page titles short and stable.

---

## Section Titles

Approved common section titles:

```text
Financial Snapshot
Safety Buffer
Projected Growth
Current vs Recommended Allocation
Balance Overview
Crypto Assets Allocation
Asset Deployment Overview
Liquid Assets
Staked Assets
Yield Strategies
Goal & Risk Tolerance
Finances
Contribution and Timeline
Getting Started
Wallet
Demo Mode
Suggestions
Contact Us
```

Rules:

- Section titles should be nouns or noun phrases.
- Do not make section titles into full instructions.
- Do not use hype words in section titles.
- Keep capitalization consistent.

---

## Button and CTA Rules

CTAs must describe what happens next.

Use:

```text
Connect Wallet
Try Demo Mode
Ask Smith AI
Open protocol
Review on Jupiter
Manage on Kamino
Save Changes
Discard Changes
Send Message
Cancel
Exit Demo
Continue
Back
Restart Onboarding
Undo
```

Avoid:

```text
Execute now
Trade now
Confirm trade
Maximize profits
Start earning
Lock in yield
Let AI decide
Authorize funds
Move funds
```

Hard Rule:

```text
If an action only opens an external protocol, CTA copy must not imply in-app execution.
```

Good:

```text
Review on Jupiter
```

Bad:

```text
Swap now
```

unless WealthSmith actually executes a swap flow, which is not MVP behavior.

---

## CTA Intent by Surface

### Wallet

Use:

```text
Connect Wallet
Disconnect Wallet
```

Do not use:

```text
Authorize Funds
Give Access
Secure Wallet
```

### Suggestions

Use:

```text
Open protocol
Review on Jupiter
Review on Kamino
Manage on Jito
```

Do not use:

```text
Execute
Trade
Confirm
Complete
```

### Goal Settings

Use:

```text
Save Changes
Discard Changes
Edit Mode
```

Do not use:

```text
Apply Strategy
Invest Now
```

### Contact Us

Use:

```text
Send Message
Cancel
```

Do not use:

```text
Submit Ticket Now!
Guarantee Response
```

---

## Helper Text Rules

Helper text should explain why a field or action matters.

Good helper copy:

```text
Estimate your average monthly income.
```

```text
We’ll use this to model your contribution plan.
```

```text
Connect your wallet so WealthSmith can read balances and positions.
```

Rules:

- Keep helper text to one sentence when possible.
- Explain purpose, not product internals.
- Do not over-explain simple fields.
- Do not use helper text to hide critical safety information.
- Do not imply automatic execution.

Avoid:

```text
This will let WealthSmith invest for you.
```

---

## Form Field Labels

Approved Goal field labels:

```text
Financial Goal
Risk Tolerance
Income
Expenses
Monthly Saving Goal
Contribution Frequency
Timeline
```

Approved Contact Us labels:

```text
Your Email
Description
```

Approved prompt labels/placeholders:

```text
Ask Smith AI
Ask a question...
```

Rules:

- Field labels must be visible.
- Placeholder text must not replace a label.
- Currency prefix must not replace the label.
- Optional fields should be clearly marked.

Approved optional format:

```text
Monthly Saving Goal
Optional
```

---

## Validation Message Rules

Validation messages should be calm, specific, and recoverable.

Use:

```text
Enter your email so we can reply.
Enter a valid email address.
Describe what you need help with.
Enter a monthly income amount.
Enter monthly expenses so we can calculate your Safety Buffer.
Monthly saving goal is optional, but it must be a positive amount if entered.
```

Avoid:

```text
Invalid.
Wrong.
Bad value.
Error.
Required!
```

Rules:

- Place validation near the affected field.
- Preserve user input.
- Do not blame the user.
- Do not shame income, expenses, or savings values.
- Do not imply funds are affected.

---

## Toast Copy Rules

Toasts confirm short-lived state changes.

Approved examples:

```text
Wallet connected
Wallet disconnected
Goal settings saved
Message sent
Copied
```

Rules:

- Toasts should be short.
- Toasts should not replace persistent state.
- Toasts should not imply transactions executed unless product actually executed them.
- Toasts should not say funds moved.
- Toasts should be announced politely.

Avoid:

```text
Funds moved
Trade complete
Strategy executed
```

---

## Badge Copy Rules

Badges must reflect structured state.

Approved badges:

```text
Top Pick
Critical
High Priority
Locked
Demo
Estimated
Unavailable
Stale
```

Suggestion-related badges may include:

```text
Top Pick
Unlock after Buffer is Full
```

Rules:

- Badge meaning must come from structured product state.
- `Top Pick` may appear on exactly one actionable suggestion.
- Locked badges should not look like active CTAs.
- Badges should not rely on color alone.
- Do not invent badges in UI components.

Avoid:

```text
Best
Guaranteed
Safe
Risk-Free
Perfect
```

---

## Modal Copy Rules

Modal titles should be clear and specific.

Approved modal titles:

```text
Connect Wallet
Contact Us
```

Connect Wallet modal baseline copy:

```text
Choose a wallet to continue.
WealthSmith reads balances and positions only.
Your funds stay in your wallet.
```

Contact Us modal baseline copy:

```text
Contact Us
Do not include seed phrases, private keys, or passwords.
```

Rules:

- Modal titles should describe the task.
- Modal body should set expectations.
- Action buttons should be direct.
- Do not hide security warnings in small print.
- Do not use modals for hype.

---

## Menu Copy Rules

Approved menu items:

```text
Disconnect Wallet
Restart Onboarding
```

Rules:

- Menu items should be verbs or verb phrases.
- Destructive/risky actions should be clear.
- Do not use vague items like `Settings` unless there is a settings destination.
- Do not use icon-only menu items without accessible labels.

---

## Tooltip Copy Rules

Tooltips should clarify, not carry critical information.

Good:

```text
Estimated APY can change.
```

```text
This opens the protocol in a new tab.
```

Rules:

- Keep tooltips short.
- Do not hide critical financial warnings in tooltips.
- Do not rely on hover-only behavior.
- Tooltip copy should be accessible.

Avoid:

```text
Long educational paragraphs.
```

---

## Empty State Copy Rules

Empty states should explain what is missing and give one next action.

Approved examples:

```text
No suggestions yet
Complete your plan or connect a wallet to generate personalized suggestions.
```

```text
No wallet connected
Connect your wallet or try Demo Mode to explore WealthSmith.
```

```text
No help articles found
Try another keyword, ask Smith AI, or contact us.
```

Rules:

- Do not show fake data.
- Do not blame the user.
- Do not create urgency.
- Provide one clear next step when possible.

---

## Loading Copy Rules

Use loading copy only when loading is actually visible.

Approved examples:

```text
Loading...
Saving...
Sending...
Refreshing...
Building your suggestions...
Preparing strategy insights...
Loading wallet positions...
```

Rules:

- Loading copy must describe the real process.
- Do not imply transactions are executing.
- Do not imply funds are moving.
- Do not imply AI is making unsupervised decisions.

Avoid:

```text
Executing your strategy...
Moving assets...
Trading...
Securing funds...
Optimizing profits...
```

---

## Error Copy Rules

Errors should explain what happened and what the user can do next.

Approved examples:

```text
We couldn’t load suggestions right now.
Your dashboard is still available. Try again in a moment.
```

```text
We couldn’t send your message right now.
Your message is still here. Try again in a moment.
```

```text
We couldn’t load all wallet positions.
Some portfolio sections may be incomplete.
```

```text
We couldn’t save your goal settings right now.
Your changes are still here. Try again in a moment.
```

Rules:

- Keep copy calm.
- Do not blame the user.
- Do not imply funds are affected.
- Do not use scary language.
- Preserve user input where relevant.
- Offer retry or next step when possible.

Avoid:

```text
Failed.
Error.
Critical failure.
Wallet unsafe.
Something went terribly wrong.
```

---

## Stale and Partial Data Copy

Use when some data may be outdated or incomplete.

Approved examples:

```text
This data may be outdated. Refresh to update your portfolio.
```

```text
Some portfolio sections may be incomplete.
```

```text
Current APY could not be loaded.
```

Rules:

- Be explicit about what is stale or unavailable.
- Do not show stale data as current.
- Do not invent fallback values.
- Do not hide partial states if they matter.

---

## External Link Copy

Protocol actions open external protocols in new tabs. This is the default and the
fallback: every action is a handoff unless Protocol Logic has marked it
`in_app_confirm`, and a swap whose terms we cannot show or check falls back here.

The one exception is covered by Swap Confirmation Copy. A confirm step is not a
handoff and must never be described as one.

Use:

```text
Open protocol
Review on Jupiter
Review on Kamino
Manage on Jito
```

Optional helper:

```text
Opens in a new tab.
```

Rules:

- Tell users when they are leaving WealthSmith if context needs it.
- Do not imply WealthSmith executes the action.
- Do not mark action as completed after opening a link.
- Do not show success copy that implies transaction execution.

Good toast if needed:

```text
Opened Jupiter in a new tab.
```

Avoid:

```text
Trade submitted.
Rebalance complete.
Funds moved.
```

---

## Swap Confirmation Copy

Applies ONLY to a swap Protocol Logic has marked `in_app_confirm` and that
satisfies the Execution Boundary. Everything else uses External Link Copy.

What is true at this step, and what the copy must therefore reflect:

```text
WealthSmith prepares an unsigned transaction.
WealthSmith checks that it performs the terms shown.
The user approves it in their own wallet, once, for that transaction only.
WealthSmith never holds funds and never approves anything.
```

### Getting to the confirm step: Review, then Swap

Decided 2026-11-26, after the first real swap attempt in production. The path
is two presses, and each one waits IN PLACE:

```text
[ Review ]   on the suggestion card   → spins on the card until the route is chosen
[ Swap ]     in the review            → spins in the review until the terms are loaded
[ Approve ]  in the confirm step      → the user's own wallet
```

Hard Rules:

```text
The review opens with its route ALREADY selected. No loading state inside the
review, and no footer that changes while one resolves.

The selected route does not change while the review is open. It is a snapshot
of one proposal: a price refresh behind it changes nothing in front of the
reader, and a comparison that has aged stays on screen.

Pressing Swap changes nothing on screen except the button, until the confirm
step has terms to show. The review keeps its heading and its body the whole
time.

The review's footer is Cancel and Swap. There is NO link out to a swap
provider — no "Swap on Jupiter", "Swap on Raydium" or similar — in any state,
including the confirm step's failure screens.
```

The footer never renders nothing. Its states:

```text
A swap can be offered            [Cancel]  [Swap]
A wait is in flight              [Cancel]  [ ◌ ]                 spinner, same size as the button pressed
Wallet link could not be opened  [Cancel]  [Reconnect Wallet]
No wallet known to reconnect to  [Cancel]  [Connect Wallet]      closes the review, opens the Connect Wallet dialog
No swap can be offered           [Close]   [Check Again]         a banner under the title says why
Checking again                   [Close]   [ ◌ ]                 spinner, same size as Check Again
```

**Signed in, wallet link closed.** A session survives a page refresh; the
wallet's live connection does not (auto-connect is off by design). The header
still names the wallet, so the review must not tell that person to reconnect.

```text
Swap stays a working button. Pressing it reopens the wallet link first —
spinning in place — and then continues to the terms. It is the wallet's own
connect request: no signature, no transaction.

Only if that fails (declined in the wallet, a different account from the one
signed in, or no answer within 30 seconds) does Reconnect Wallet take Swap's
place. Pressing it tries again; it does not continue into the swap by itself.
When a wallet that can sign is connected, the footer is Cancel and Swap again.

Never show a greyed Swap beside a header that says the wallet is connected.
```

**No wallet known to reconnect to** (the session's wallet is not installed in
this browser). Connect Wallet takes Swap's place. It closes the review and
opens the app's own Connect Wallet dialog: choosing a wallet signs a session
in, possibly for a different wallet than the review was drawn for, so the
review is not kept open behind it. Use the same label as the header and the
dialog — it is the same action.

When the dialog closes with a wallet connected, the same suggestion's review
reopens by itself — through the ordinary Review path, so its amounts and route
are fresh. It does not reopen if the dialog was dismissed, if the suggestion is
no longer there, or (where the app has a signed-in session) if a different
wallet was connected than the one the review was drawn for.

Only on a surface that cannot open that dialog does a greyed Swap remain, with
its reason as a tooltip on hover and on focus — nothing is written beside it:

```text
Reconnect your wallet to swap
```

Use `aria-disabled`, not `disabled`, so the button stays focusable: the tooltip
is the only place the reason is given, and a truly disabled button would put it
out of reach of a keyboard and of a tap.

**No swap can be offered.** Said first: an Info banner directly under the
review's title, above the recommendation. The recommendation still stands; what
is blocked is executing it, and the reader should learn that before reading
the amounts to send and receive.

```text
(i)  No swap currently meets our limits
     None of the available quotes met WealthSmith’s execution limits. No
     transaction was submitted. Check again for updated quotes.

                                                  [Close]  [Check Again]
```

Hard Rules:

```text
A rejected quote is never shown as executable. In this state there is no Swap
button (not even greyed), no selected route, no provider, and no quote figures.

The notice is not repeated lower in the review, and there is no "Refresh
comparison" control in the body. Re-running the comparison is the footer's
primary action, Check Again.

Check Again waits in place like Swap does: the button spins at its own size,
and the banner and the rest of the review do not change until the answer is in.
If a route is found, the banner goes, the route appears and the footer becomes
Cancel and Swap — in one change. Check Again never opens the confirm step by
itself: asking whether a route exists is not pressing Swap.
```

When the comparison itself could not be completed (a failed request), the same
banner and footer are used with this copy:

```text
(i)  Route comparison is unavailable right now
     Your financial suggestion is unchanged. You can try the comparison again
     later.
```

An aged comparison is not a reason to take Swap away: the terms someone
approves are the plan's own, fetched when Swap is pressed. If the comparison
has actually expired, Swap re-runs it first, quietly, still spinning in place.

Between routes whose outcomes are within 0.05% of each other, the route that
can be approved in WealthSmith is the one selected. A route that is better by
more than that still wins on its price, whoever provides it.

These rules cover the REVIEW. The confirm step's own failure screens are
governed below; none of them links out to a provider either — see "Refusals".

### Trim: choose tokens, then one at a time

Decided 2026-11-26. A Trim sells long-tail tokens for USDC, and each token is its
own transaction. The review's button is **Trim**, not Swap.

```text
One token      [Cancel] [Trim]  → that token's terms → approval
Several        [Cancel] [Trim]  → Select Tokens to Trim → one token at a time → summary
```

Hard Rules:

```text
One approval is one transaction. Tokens are never batched and nothing is signed
unseen: each token shows its own terms and gets its own approval in the user's
wallet. The flow moves to the next token by itself after each result.

Any token may be sold if THAT sale passes the checks — there is no approved
list. A token that fails stays in the selector, unticked and disabled, with its
reason. It is never hidden, so the total above still adds up.

A reason is about this sale, never a verdict on the token: "Price impact is too
high for this amount", not "illiquid" or "risky".

A token with only one eligible route may be sold (Trim only), and is offered like
any other: the selector does not mark it out or add a line about it.

A failure does not stop the others. Cancel does: tokens already swapped stay
swapped, and the summary says exactly which.

"Trim Complete" only when every chosen token was swapped. Otherwise "Trim Partly
Completed" or "Nothing Was Trimmed".

Try Again is offered only for what went wrong on our side or the network's: a
swap that could not be prepared, was not sent, failed on-chain, or whose quote
expired. It is never offered for:
  - what the user cancelled — a swap declined in the wallet, or tokens not
    reached because they pressed Cancel. Their no is not asked twice; the Trim
    stays on the dashboard if they change their mind;
  - a swap that was sent and not confirmed — it may still land, and a second swap
    beside it could execute both;
  - a swap whose verification was refused — it would be refused again.

WealthSmith is never the actor: the user picks the tokens and approves each one.
```

Selector:

```text
Select Tokens to Trim
Each token is swapped to USDC in its own transaction. You approve them one at a time.

☑ BONK   $1,200.00                          ~1,199.16 USDC
☑ WIF      $800.00                            ~799.44 USDC
☐ MOBY     $300.00      Price impact is too high for this amount

                                            [Cancel] [Trim 2 Tokens]
```

Reasons a token cannot be ticked:

```text
Price impact is too high for this amount
Swap cost is too high for this amount
No swap route available
This token can’t be transferred
Can’t be swapped right now            (anything else)
```

While it runs, the step is titled "Review Swap · 1 of 2" and each token's row
shows where it stands: Waiting, In progress, "Received 1,199.16 USDC", or the
name of what went wrong (the same title its full screen uses, e.g. "Couldn’t
Prepare Your Swap", "Swap Canceled"). A decline is the user's own choice and is
not drawn as an error.

Summary:

```text
Trim Complete            You received 1,998.60 USDC from 2 of 2 tokens.      [Done]
Trim Partly Complete     You received 1,199.16 USDC from 1 of 2 tokens.      [Done] [Try Again]   a swap failed
Trim Partly Complete     You received 1,199.16 USDC from 1 of 2 tokens.      [Done]               the rest was cancelled by the user
Nothing Was Trimmed       No token was swapped, and your funds haven’t moved. [Done] [Try Again]   or [Close] when cancelled
```

When nothing was swapped, the line is shown in the Info banner directly under the
title — the same banner the review uses for "No swap currently meets our limits" —
not as a loose centred sentence. The same slot carries the "still awaiting
confirmation" note when a sent swap was not confirmed.

The total is the sum of what the chain says arrived, never the estimates. If an
amount could not be read, the summary says how many tokens were swapped and gives
no figure.

### Verified meme coins are Trim candidates

Decided 2026-11-26. A token outside the approved list has an identity — and is a
Trim candidate — when Jupiter has verified that exact mint **and** Jupiter itself
tags it a meme coin. It is then treated the way the approved list's own meme
coins (BONK, WIF) are: an ordinary, priced, non-core wallet token, named and
pictured by its listing in the Trim card, review and selector.

  - Not candidates: verified tokens that are not tagged meme (utility and DeFi
    tokens, tokenized stocks, stablecoins such as PYUSD, staking tokens);
    anything unverified; JUP (decided 2026-12-17: "let's not tell to sell JUP",
    until tokens get their own vetting).
  - "Almost all" meme coins, not all: a meme coin Jupiter has not tagged is not
    listed.
  - Plus PUMP, by name (decided 2026-11-27: "all meme tokens + PUMP"). Jupiter
    tags it defi rather than meme, so it is listed by its exact mint; it must
    still be Jupiter-verified. Stablecoins, JUP and LP tokens are never trimmed:
    none of them carries the meme tag (checked against Jupiter's list).
  - Superseded 2026-11-27 by "Tokens outside the approved list: counted or left
    out" below: other tokens outside the list no longer stop Trim or Rebalance.

### Tokens outside the approved list: counted or left out

Decided 2026-11-27. The approved list is twelve tokens, and a wallet holding
anything else used to get no portfolio total, no On Track, no Rebalance and no
Trim (34 of 40 real wallets sampled). Jupiter's verified list now decides, by
exact mint:

  - **Counted** — verified by Jupiter and we have a sourced price. Its value is
    part of every total. Tagged a stablecoin by Jupiter (PYUSD, USD1, EURC): it
    sits on the stables side of the crypto/stables split, and is **not** part of
    the Safety Buffer, which stays limited to our approved stablecoins. Anything
    else: the crypto side.
  - **Left out** — everything else: not verified, or verified with no sourced
    price. It is in no total, no chart and no suggestion, and it never blocks
    one. A quoted price does not change this: anyone can airdrop a token with a
    price nobody can sell at.

Where the user sees it — the Liquid Assets card:

```text
Liquid Assets
$1,880
Assets sitting in connected wallet, not earning passive income. 2 tokens we
couldn't verify aren't included in your totals.

9xQe…VFin                      1,200 9xQe…VFin        —
```

Left-out tokens are listed after everything that counts, with no value. Since
2026-12-02 (Ashot) there is no note under the name — the "—" and the caption say it. The sentence is singular for one ("1 token we couldn't
verify isn't included in your totals.").

### Raydium is an executable route

Since 2026-11-27 a route through Raydium can be approved in the app, like one
through Jupiter. The route that wins the comparison is the one that is executed;
the terms read "Route: Raydium". Nothing else on screen changes.

  - The server builds the transaction with the provider that won, and never with
    another: a plan from a different provider would carry terms the user was not
    shown. If it cannot be built, the user sees "Couldn't Prepare Your Swap" and
    Try Again re-runs the comparison.
  - A Raydium transaction is offered only if it is one transaction, calls only
    Raydium's router, and contains exactly one swap whose amount in and minimum
    out equal the displayed terms to the unit — and then passes the same
    simulation as a Jupiter one.
  - Orca is still shown in the comparison and cannot be executed here.

### One route is enough

Decided 2026-11-27: any suggestion with a swap — Rebalance, Trim, a scheduled buy —
may go ahead when at least one route meets our limits. Every available route is
still compared and the best taken; this only covers the case where one survives.
The route section then reads "Only eligible route found" and says no second route
was available to compare against. Every limit applies to that one route as it
would to a winner. (Until this date a lone route was enough for Trim only.)

### After a swap lands

A suggestion whose swap landed is out of date the moment it lands. When its review
is closed — from "Swap Complete", or from a Trim summary where at least one token
was swapped — the suggestion leaves the dashboard at once and the wallet is read
again, exactly as Refresh dashboard does. The user is never left looking at the
suggestion they just carried out.

  - It stays hidden only while the dashboard is still built from the wallet read
    the swap was made from. When the fresh read arrives the engine decides: usually
    the suggestion is gone; a Trim where one token was declined may return listing
    only what is left.
  - A swap that was sent but not confirmed re-reads the wallet on close without
    hiding anything — it may or may not have landed.
  - A swap that was declined, failed or never sent changes nothing: the suggestion
    stays.
  - If that was the only suggestion, the rail shows "Preparing your personalized
    suggestions" until the fresh read arrives, not an empty or unavailable state.

### Tokens outside the approved list

A token the approved registry does not know is shown as a shortened address
(`2b1k…4GXo`) with the generic icon: a token can call itself anything, so the app
trusts no name it has not approved.

When Jupiter has **verified that exact mint**, the row shows the ticker, name and
icon Jupiter lists instead. This is a display name only:

  - the position's own symbol and name are not replaced, so the engine counts,
    classifies and suggests exactly as before — a listed "PayPal USD" is not a
    stablecoin to the Safety Buffer, and is not a Trim candidate, because of its
    listing (one exception follows);
  - a listing may never carry a ticker the app already uses for an approved asset
    (a second "USDC" keeps its address);
  - tickers and names are plain text only — no emoji, look-alike letters or
    control characters; a longer name is cut with an ellipsis;
  - an icon is loaded only over https from an allow-listed host, with no referrer;
    a missing or failed icon falls back to the generic one;
  - a token Jupiter has not verified, or a lookup that fails, keeps the address.

### Terms

Five terms are required before approval, per the Execution Boundary: what is
sold, what is received, the minimum received after slippage, price impact, and
fees. None may be omitted, and none may be estimated when it can be exact.

Labels:

```text
You swap        0.01 SOL
You receive     ~0.721313 USDC
Min received    0.717707 USDC
Price impact    0.008%
Network fee     ~$0.01
Route           Jupiter
```

Hard Rule:

```text
The minimum received is the only figure the user is guaranteed. It must be shown
with equal or greater prominence than the estimated amount, never below the fold,
and never described as an estimate.

Prominence comes from its label and from the absence of a tilde, not from a
larger type size. Every amount in the sheet is set at the same size: a column of
figures reads as a column, and one amount a step larger looks like a styling
slip rather than emphasis. The minimum is the one with no “~”.
```

Mark an estimate on the **figure**, with a leading `~`, and nowhere else. No
label says “(estimated)”: the tilde is the only marker, so the mark travels with
the number and scanning the values alone shows which are approximate. The one
figure with no tilde is the guaranteed one.

Because the tilde is the only marker, rendering an estimated value without it
silently removes the distinction while every copy constant still reads
correctly. Estimated figures must go through the shared formatters rather than
being interpolated directly.

Never put a tilde on the minimum's TOKEN figure. It is exact and enforced
on-chain, and marking it approximate would undo the only promise this sheet
makes. Its dollar value is a different matter: converting tokens to dollars
needs a price, so that line is marked like any other estimate. Exact in tokens,
approximate in dollars — which is precisely what the guarantee is.

Token amounts carry thousands separators — `30,453.030446 USDC`, not
`30453.030446 USDC`. Group the integer part of the STRING and copy the fraction
through untouched: the minimum is the figure the chain enforces, and sending it
through `Number` or `toLocaleString` to make it prettier is how a guarantee
quietly becomes `30,453.03`.

A number we cannot obtain renders as “—”; it is never replaced with a different
number, and never written as “~—” — marking the precision of a figure we do not
have is worse than saying nothing.

The minimum carries an info icon with the explanation, rather than a line of body
copy — it is a definition, and definitions belong in a tooltip (see Tooltip Copy
Rules):

```text
The least you will receive. This is enforced by the network: if the swap would
deliver less, it fails and your funds stay in your wallet.
```

That sentence may only be used where it is literally true — where the minimum is
enforced on-chain by the transaction itself. It must not be used to describe a
tolerance, a target, or a provider’s promise.

### States

```text
Checking:   ⟳                       (spinner only; label announced, not shown)
Ready:      Approve
Approved:   ⟳ Waiting for wallet
Sent:       ⟳ Confirming
Expired:    Your swap quote expired. No transaction was submitted.
```

**The review's footer button says `Swap`.** It opens the confirm step rather
than swapping anything, which is the convention every wallet uses — Phantom's
equivalent says "Swap Now" and also only opens a confirmation. The next screen
shows the terms and asks for Approve, so a reader who expected an immediate
swap is corrected before any transaction exists. It stays inside the rule that
matters: it names what the USER is doing, never WealthSmith.

**Every waiting state lives in the primary button, and there is no status
line.** There used to be one under the terms for everything before Approve.
Two places meant the reader had to know which to watch, and during a quote
renewal a sentence appeared under the figures while the button below it said
nothing at all.

**Fetching terms is silent; everything after Approve is not.** While a quote is
being fetched or renewed nothing is at stake — no transaction exists, nothing
is in flight, the reader has approved nothing — so the button shows a spinner
and no words. After Approve the label stays, because those states are not
interchangeable: "Waiting for wallet" means nothing was sent, while
"Confirming" means the transaction is already on the chain and closing the tab
will not stop it. A bare spinner cannot say which, and that difference belongs
to the user.

A hidden label is still in the DOM: it is the live region a screen reader
reads, so the silence is visual only.

The button slot is therefore occupied in every phase before completion —
Approve when there is something to approve, a spinner and a word when there is
not. That is also what keeps the footer still: nothing appears, disappears or
shifts underneath someone who is about to press it.

**No explorer link while the swap is in flight.** During those two states the
sheet is already polling the chain on the reader's behalf and will say what
happened; a link beside a spinner invites them to go and do that job themselves,
in another tab, at the moment they have nothing to decide. It appears the
instant we stop — on success it is their record, and on a timeout or a revert it
is their only recourse. Deferred, never denied.

A spinner alone would be shorter, but it cannot tell someone whose wallet is
merely open from someone whose transaction is already on the chain, and only the
second means closing the tab will not stop it. That distinction is worth two
words. `submitting` and `confirming` share a label on purpose: the difference
between sent and confirmed is ours, not the user's.

**When the quote gives up, the review closes.** After it has quietly re-quoted
its full allowance with the modal in front of someone and still has no
decision, a dead-end card offering yet another attempt is an obstacle rather
than a remedy. The review closes itself and a toast says what happened:

```text
Swap Quote Expired
```

One line, no helper. A toast is a notification, not a screen: it names which
thing just happened and gets out of the way. The explanation — nothing
submitted, open the suggestion again — belongs on the card, which is one click
away and states it in full.

It carries the card's name for the ending, because it is the same ending on a
different surface and a reader who meets both should not have to work out
whether they are two events. Shorter by one word: the card addresses someone
mid-decision and names the swap as theirs, while a toast slides past the corner
of a screen they may already have left, where "Your" is a syllable in the way.

**Toasts dismiss themselves after six seconds**, in `ToastHost` rather than in
each caller. The timer was the caller's job until a caller forgot and left one
on screen indefinitely; "every caller must remember" is not a guarantee. It still accounts for the money — the first thing
anyone wants to know when a window closes by itself is whether something
happened — and it does not offer a new quote as a button, because there is no
longer one to press.

This applies ONLY to that one ending. Every other expiry (a backgrounded tab,
no way to re-quote) leaves the expired card in place with its Refresh button,
so a reader who was not watching comes back to an explanation rather than to a
vanished modal and a toast that dismissed itself while they were away.

**The expired card names the quote, not our bookkeeping.**

```text
Your Swap Quote Expired
No transaction was submitted. Get a new quote to review the latest price and fees.
[ Get New Quote ]
```

"Terms" is our word. What expired, from the reader's side, is the quote they
were looking at — so the heading says so, the description leads with the money,
and the button names the thing the press produces rather than the mechanic that
produces it. "Refresh" told them what the app does; "Get New Quote" tells them
what they get, and matches the heading's noun so the button is visibly the
answer to the sentence above it. The second half of the description says why a
new quote is worth reading rather than clicking through: the price and fees may
have moved while they were deciding.

**Two kinds of mark, and most endings get neither.** A failure state may carry
one 72px disc above its description. Which one — and whether it appears at all
— is decided by `failureMarkFor`, not by the component:

| Ending | Mark | Why |
| --- | --- | --- |
| `plan_unavailable`, `verification_failed`, `submit_failed` | amber alert | Something went wrong and the reader did not choose it. |
| `expired` | primary-coloured clock | Nothing went wrong. A quote aged out and a new one fixes it, so the mark matches the action offered, not the vocabulary of failure. |
| `confirm_timeout` | primary-coloured clock |  Nothing broke: our deadline ran out, not the transaction. Same mark as an expiry, because both are about time rather than failure. |
| `declined` | danger-coloured cross | The reader's own No, confirmed the way every wallet confirms a rejected request. The red does not claim a problem — the copy says "Swap Canceled" — it makes the refusal unmistakable at a glance. |
| `cancelled` | none | Never rests on screen — cancelling leaves the step rather than resting in it. |

An amber alert over an expiry would tell the reader something broke, which is
untrue; no mark at all leaves an unexplained change of screen mid-decision with
nothing to anchor it. Three kinds, three colours, none standing in for another:
collapse any two and the mark stops telling the reader which kind of ending
they are looking at.

**A finished swap answers a different question, so it is a different screen.**

```text
            ( ✓ )

        You received
    ⬤ 30,606.06 USDC
  Swapped: 204.1833 SOL

[ View on Solscan ]  [ Done ]
```

Before the swap the reader is deciding and needs every term, which is why that
screen is a table. Afterwards they want one number and a way out. Leaving the
terms table up after confirmation meant a completed swap was still displaying a
tilde’d expectation and a “Min received” floor — promises, shown as though they
were the outcome.

**The figure is what the chain delivered, never the quote.** It is read from the
landed transaction’s own token balances, server-side. It is never replaced by
the estimate: that number was a prediction made before the swap, and it is not
evidence of what the swap did.

**The outcome never waits for the figure.** This rule used to read "the figure
travels with the confirmation, so no screen can say a swap completed while the
amount is still loading" — and production disagreed. The chain reports a
transaction as landed through `getSignatureStatuses` seconds before
`getTransaction` can return it: observed 2026-11-25, where a freshly landed
swap read as fee-null for over five seconds and then returned the exact figure.
Our poll asks at precisely that instant and then stops, so the old rule would
have shown "we couldn’t load the exact amount" for swaps whose amount was
available a second later.

So the outcome is reported the moment it is known, and the figures get a few
more attempts of their own. A late figure may fill a gap and nothing else: it
cannot change the phase, the failure or the signature, and it fills a field
only while that field is still null, so a later null can never erase a number
already on screen. If they never arrive, the fallback copy below stands.

When that read produces nothing — no RPC, a pruned transaction, an output that
is not an SPL balance — the amount is omitted and the sentence takes its place:

```text
            ( ✓ )

Your swap succeeded. We couldn’t load the exact USDC amount received.
View the transaction on Solscan for details.
        Swapped: 204.1833 SOL

[ View on Solscan ]  [ Done ]
```

It leads with the OUTCOME, so a reader meeting a screen without its number is
not left wondering whether the missing figure means a missing swap. It names the
token we could not count rather than saying “the exact amount”, and points at
the one place that does have it — which is also the button below. The swapped
line stays: it comes from the terms, which we have either way.

**Rounded for reading, not for brevity.** Two decimals from a thousand up, four
below it, and never to zero — a balance that would round away keeps enough
decimals to show four significant digits. Rounding is a reading aid; it may not
change what the number says.

**Done, not Close.** Nothing is being closed unfinished. Solscan sits beside it
as the secondary action rather than as a link in the body, because after the
fact it is one of the two things a reader might actually want to do.

**Try Again is offered on exactly one ending.** The wallet or the network
refused to broadcast: nothing reached the chain, nothing was charged, and the
terms themselves were fine, so a second attempt is the remedy rather than a
workaround.

```text
Your Swap Wasn’t Sent
No transaction was submitted. Your funds haven’t moved. Please try again.
[ Cancel ]  [ Try Again ]
```

It re-quotes rather than resending — terms that failed to send are older than
the ones the reader would be agreeing to now.

**The same key with a signature is a different event**, and it keeps the retry
with a warning attached rather than losing it:

```text
Your Swap Failed
Your tokens weren’t swapped. A network fee of 0.000019 SOL (<$0.01) was charged.
You can review a new quote and try again. Another attempt may incur a network fee.
[ Cancel ]  [ Try Again ]
```

That transaction reached the chain, ran, failed and took a fee, so a retry can
cost money again. Removing the button would not protect anyone — somebody whose
swap reverted still wants the swap, and would go and retry it somewhere with no
warning at all. The answer is disclosure: the second paragraph says what another
attempt may cost, and the person decides. It is a separate paragraph because a
cost warning may not be buried at the end of a line about tokens.

**A fee under a cent is "<$0.01", never "$0.00".** Real Solana fees are a
fraction of a cent — swaps measured on 2026-11-26 paid $0.0013 to $0.0035 — and
a two-decimal format prints every one of them as zero dollars, on the one screen
whose sentence says a fee WAS charged. From a cent up it reads "~$0.02". The mark
travels with the figure, so the sentence adds none.

**A swap into SOL is read from lamports.** The route pays wrapped SOL into a
temporary account that is created and closed inside the transaction, so no token
balance survives to be read. The delivered figure is the taker's lamport delta
plus the fee — the same rule the pre-signing verification applies to the promised
minimum, so "delivered" has one definition on both sides of the signature.

**The fee is the one the chain took.** Read from the landed transaction, priced
from the same public source the terms used, and never the conservative constant
the quote disclosed beforehand — “was charged” is a statement about something
that already happened, and that constant described a different moment. When the
read produces nothing the sentence keeps the fact and drops the figure: “A
network fee was charged.” A reader who checks Solscan sees the real one either
way.

Before this, the description asked the reader to try again while the footer
offered only Cancel and another venue — the same class of untruth as copy
naming a Refresh button that is not on screen.

**When we do not know the outcome, the screen offers nothing that could start a
second swap.**

```text
            ( 🕐 )

Awaiting Confirmation
Confirmation is taking longer than expected. Your swap may still complete.
Check its status before starting another swap.

View on Solscan                                            [ Close ]
```

WE stopped watching; the transaction did not stop. "Taking longer than
expected" names whose deadline ran out — ours — and leaves the swap's own
status open. It may never say failed, lost or gone.

The real risk here is not confusion, it is a SECOND swap. Someone who reads
"we don't know" and starts again can end up executing both, so there is no
hand-off on this screen. A revert can be retried with a cost warning because we
know the first attempt is dead; here we know nothing yet, and could not even
tell them what another attempt might cost. The last sentence says to check
first, and the only outward link is the explorer, which is how they check.

**A decline is the reader's decision, so the screen stops asking.**

```text
Swap Canceled
Your funds haven’t moved. The request was declined in your wallet, so no
transaction was submitted.
[ Close ]
```

The same sentence closes every flow's decline: stake, the lending venues,
Meteora, and Burn (said of the tokens: "Your tokens haven’t moved."). Flows
whose review can be shown again offer it beside Close; Swap and Burn don't,
because their quote ages too fast to return to.

"Not approved" was a verdict in the passive voice: it named the state of the
request rather than what the person did. The description says where the
decision was made, because the wallet and this screen are two surfaces, and
accounts for the money twice — nothing submitted, nothing moved — which are
separate reassurances, since a transaction can be submitted and still fail.

No provider hand-off here — or on any other ending. A link to the provider's
own page under a refusal asks the same question again in a venue where none of
this screen's checks apply.

The one remaining button says **Close**, not Cancel. "Cancel" is correct beside
a primary action, where it means "not that one". Standing alone, with nothing
left to decide, it would be asking the reader to cancel their own cancellation. Both marks share their geometry so the layout does not
shift between outcomes, settle once rather than looping — a pulsing mark on a
money screen nags rather than informs — and are `aria-hidden`, because the
sentence beside them already says what happened.

**No countdown.** The quote renews itself while the sheet is open, so a clock
would be reporting our bookkeeping rather than anything the reader must act on.
It is also pressure: a timer on a financial confirmation pushes people to
approve before they have finished reading, which is the opposite of what a
confirmation step is for. Wallets that re-quote continuously show no clock
either. The plan still expires — after a few renewals the sheet falls through to
the expired state above — the reader is simply not made to watch it.

**A reverted swap is not an unsent one.** Both arrive as `submit_failed`, and
they are different events for the user:

```text
Wallet could not send it:  The swap wasn’t sent
                           Your funds stayed in your wallet. …

Chain ran it and it failed: The swap didn’t go through
                           It reached the network and failed, so your tokens
                           weren’t swapped. The network fee was still charged. …
```

A revert reached the network, cost a fee, and produced a signature the sheet
links to — so the old shared copy put "wasn't sent" directly above a link to the
transaction that was sent. Say the fee was taken: it is small, the user will see
it on the explorer anyway, and finding it unmentioned is what turns a failed
swap into a reason to distrust us. Which copy applies is decided by whether a
signature exists, never by `failureDetail`, which is never rendered.

The check is a statement about this transaction, not reassurance in general. Do
not write “Verified”, “Safe”, “Secure”, or anything implying an endorsement of
the trade itself. We checked that the transaction matches the terms. We did not
check that the swap is a good idea.

**Demo Mode is the one place this sheet shows an action that cannot be taken.**
Everywhere else an unavailable action is absent rather than greyed out, because
a dead button reads as “almost” and explains nothing. Demo Mode earns the
exception: it exists to show people the product before they commit a wallet, so
hiding the final step would hide the thing they came to see. The button stays,
visibly unavailable, and gives the reason on hover and on keyboard focus:

```text
Demo Mode uses a sample portfolio. Connect your wallet to make a real swap.
```

A fact about the mode, never a refusal of the person, and it names the way out.
Use `aria-disabled`, not `disabled` — a truly disabled button leaves the tab
order and fires no pointer events, which would make the explanation unreachable
by keyboard and absent on hover, defeating the point of showing it.

**A failed step is titled by its failure, in the modal's own header.** The
subpage heading is the step's one title, so a step that failed must not be
announced as "Review Swap" above a body explaining why there are no terms to
review. The body then carries only the explanation — repeating the title under
it reads as a heading for the paragraph.

```text
Couldn't Prepare Your Swap
We couldn't load a swap quote right now. No transaction was submitted, and
your funds haven't moved.

                                              [Cancel]  [Try Again]
```

No failure offers the provider's own page (decided 2026-11-26: a swap
WealthSmith suggests is approved here or not at all). Each ending gets the
remedy that actually fixes it, or Close:

```text
Couldn't Prepare Your Swap       [Cancel]  [Try Again]       nothing was built or sent; asking again is free
Your Swap Wasn't Sent            [Cancel]  [Try Again]
Your Swap Failed (reverted)      [Cancel]  [Try Again]       with the network-fee warning
Your Swap Quote Expired          [Cancel]  [Get New Quote]
We Couldn't Verify This Swap     [Close]                     a retry would be refused again
Swap Canceled                    [Close]
Awaiting Confirmation            [Close]                     the first swap may still land
```

No button appears without the means to deliver it.

**The passed state says nothing at all.** It is the resting state — terms on
screen, Approve available — and that is already the message. The word
“Success” sat directly above an unpressed Approve button and read as though the
swap had gone through, while the screen that really does complete says “Swap
complete”. A verdict that appears only before anything happens, and never when
it does, is worse than silence.

The line still keeps its place when it empties, so the button underneath does
not move at the moment someone is reaching for it. Whenever **we** are doing
something — preparing, checking, waiting on the wallet, confirming — it must
say so; silence is only for states where the user is the one to act.

### Actions

```text
Primary:    Approve
Secondary:  Cancel
```

“Approve” is permitted here, while “Confirm trade” and “Execute now” remain
forbidden, because the user approves in their own wallet and the label describes
their action rather than ours.

Cancelling is always available before submission and always free. Copy must never
suggest a cost, a penalty, or a lost opportunity for declining.

### Outcomes

```text
Approved:        Swap Complete
Declined:        Swap Canceled. Your funds haven’t moved. The request was
                 declined in your wallet, so no transaction was submitted.
Not sent:        Your Swap Wasn’t Sent. No transaction was submitted. Your
                 funds haven’t moved. Please try again.
Reverted:        Your Swap Failed. Your tokens weren’t swapped. A network fee
                 of [amount] SOL (~$[value]) was charged.
Still pending:   Awaiting Confirmation. Confirmation is taking longer than
                 expected. Your swap may still complete.
```

Hard Rule:

```text
Success copy may be shown only after the transaction is confirmed on-chain, and
must state the amount actually received — never the estimate shown beforehand.
If the received amount cannot be read, show the success state without a figure.
```

Hard Rule:

```text
A transaction that was submitted and not yet confirmed must never be described as
failed. It is on-chain and may still succeed; saying otherwise is a false claim
about the user’s money.
```

A transaction link (e.g. Solscan) may be offered on a completed or still-pending
swap. Label it plainly and never as a required step.

### Refusals

When a check fails, the copy says what WE refused and why, without blaming the
user or the provider. It does not send the reader to the provider's own page:

```text
We Couldn’t Verify This Swap
The transaction details didn’t match the swap quote, so we stopped before
requesting your approval. No transaction was submitted.

                                                              [Close]
```

This is the one place the copy should feel slightly alarming. A refusal the user
skims past is a refusal that did nothing.

---

## Wallet Copy Rules

Approved baseline:

```text
Connect your wallet so WealthSmith can read balances and positions.
Your funds stay in your wallet.
```

Security warning:

```text
Never share your seed phrase or private key.
```

Message signing explanation if needed:

```text
Sign this message to confirm wallet ownership.
This is not a transaction and will not move funds.
```

Rules:

- Do not say WealthSmith protects funds.
- Do not say WealthSmith manages funds.
- Do not ask for secrets.
- Do not imply connecting wallet approves transactions.
- Do not imply disconnecting wallet moves funds.

---

## Demo Mode Copy Rules

Approved baseline:

```text
You’re in demo mode.
```

```text
Sample portfolio
```

```text
Sample suggestions
```

```text
Exit Demo
```

```text
Connect your wallet to personalize WealthSmith with your real portfolio.
```

Rules:

- Always label demo data.
- Do not call demo data the user’s real wallet.
- Smith AI should say “in this demo” when explaining demo values.
- Demo suggestions must not sound like real wallet advice.

---

## Suggestion Copy Rules

Suggestion card copy must come from structured suggestion data and approved templates.

Use:

```text
Fund your Safety Buffer
Reduce volatile exposure
Review idle USDC
Unlock after your Safety Buffer is fully funded
```

Rules:

- Suggestion titles should be action-oriented but not pushy.
- Suggestion reasons should explain why.
- Suggestion CTAs should use review/open language.
- Do not invent missing values.
- Do not use guaranteed/hype language.
- Do not imply automatic execution.

Avoid:

```text
Best trade now
Guaranteed yield
Execute this move
AI found the winner
```

---

## Smith AI UI Copy Rules

Approved labels:

```text
Ask Smith AI
Smith AI Suggestions
Smith AI Strategy Insights
Smith AI can make mistakes. Check important info.
```

Rules:

- Do not label Smith AI as financial advisor.
- Do not say Smith AI decides recommendations.
- Do not say Smith AI executes actions.
- Keep safety note visible where appropriate.
- Feedback labels should be accessible.

---

## Support Copy Rules

Approved labels:

```text
Support
Search help articles or keywords
Getting Started
Wallet
Contact Us
Your Email
Description
Send Message
Cancel
```

Rules:

- FAQ answers are canonical support content.
- Do not invent product policy in UI.
- Contact form must not ask for seed phrases/private keys.
- Contact Us should be available when FAQ search has no results.

---

## Content Variables

Use structured variables only when product data provides them.

Examples:

```text
{wallet_provider}
{short_address}
{token_symbol}
{protocol_label}
{covered_months}
{target_months}
{buffer_gap_usd}
{estimated_apy}
{timeline}
```

Rules:

- Do not show unresolved variables.
- Do not invent values.
- Provide fallback copy when variable is missing.
- Format values consistently.

Good:

```text
Phantom • 6fQ9
```

Bad:

```text
{wallet_provider} • {short_address}
```

shown to user.

---

## Good / Bad Examples

### CTA

Good:

```text
Review on Jupiter
```

Bad:

```text
Execute swap
```

### Wallet

Good:

```text
Your funds stay in your wallet.
```

Bad:

```text
We protect your funds.
```

### Error

Good:

```text
We couldn’t load suggestions right now.
```

Bad:

```text
Failed.
```

### Demo

Good:

```text
In this demo portfolio...
```

Bad:

```text
Your real portfolio...
```

### Suggestion

Good:

```text
This appears because your Safety Buffer is below target.
```

Bad:

```text
AI found the perfect move.
```

---

## Forbidden UI Copy

Never use:

```text
Guaranteed returns
Guaranteed APY
Risk-free yield
Perfect strategy
Best investment
AI found the best trade
We will invest for you
We will rebalance for you
We moved your funds
Funds are safe with us
Secure your assets with WealthSmith
Send your seed phrase
Send your private key
Execute now
Confirm trade
```

“Execute now” and “Confirm trade” stay forbidden even at an approved confirm
step: both describe WealthSmith acting. The permitted label there is “Approve”,
which describes what the user does in their own wallet. See Swap Confirmation
Copy.

“Rebalance complete”, “Trade submitted” and “Funds moved” also stay forbidden.
“Swap Complete” is permitted ONLY after on-chain confirmation of a transaction
the user approved, and only with the amount actually received.

Use safer alternatives:

```text
Estimated
Suggested
Review
Open protocol
No action will be taken automatically
Your funds stay in your wallet
Based on your current plan
```

---

## Copy ID Guidance

For implementation, reusable copy should use stable IDs.

Examples:

```text
nav.dashboard
nav.portfolio
nav.goal
nav.support
global_nav.try_demo
global_nav.connect_wallet
global_nav.ask_smith_ai
wallet.connected_toast
wallet.disconnected_toast
demo.banner.title
goal.save_success
support.contact_success
error.suggestions_load_failed
loading.suggestions_building
```

Rules:

- Use stable IDs for repeated or state-dependent copy.
- Do not duplicate conflicting copy across components.
- Do not hardcode financial recommendation copy into reusable UI components.
- Let content templates own recommendation language.

---

## Accessibility Copy Rules

Rules:

- Icon-only actions must have accessible labels.
- Disabled actions should have explanation when needed.
- New-tab protocol links should communicate new-tab behavior where practical.
- Error messages should be associated with fields.
- Loading state should have readable status text.
- Toasts should be announced politely.
- Do not rely on visual symbols only.

Accessible label examples:

```text
Open Ask Smith AI
Connected wallet: Phantom, address ending 6fQ9. Open wallet menu.
Close Contact Us modal
Search support articles
```

---

## Related Files

Content:

```text
content/voice-and-tone.md
content/suggestion-card-copy.md
content/wallet-copy.md
content/demo-mode-copy.md
content/empty-error-loading-copy.md
content/smith-ai-copy.md
content/support-faq-content.md
content/onboarding-copy.md
content/glossary.md
```

Rules:

```text
rules/financial-logic-boundaries.md
rules/wallet-and-custody-rules.md
rules/suggestion-engine-rules.md
rules/top-pick-rules.md
rules/protocol-selection-rules.md
rules/smith-ai-rules.md
rules/demo-mode-rules.md
rules/loading-state-rules.md
```

Components:

```text
components/global-nav.md
components/button.md
components/input.md
components/modal.md
components/toast.md
components/alert.md
components/empty-state.md
components/suggestion-card.md
```

---

## Claude Code Rules

Claude Code should:

- Use approved labels and CTA copy.
- Keep UI copy short and specific.
- Use structured variables only from product data.
- Use safe fallback copy when variables are missing.
- Use review/open language for protocol handoffs.
- Use non-custodial wallet copy.
- Use demo-aware copy in Demo Mode.
- Use calm validation/error copy.
- Use accessible labels for icon-only controls.
- Keep financial recommendation copy in content templates.

Claude Code must not:

- Invent financial recommendation copy.
- Invent support policy.
- Use CTAs that imply execution for external handoffs.
- Use wallet copy that implies custody.
- Use copy that implies guaranteed returns.
- Use copy that asks for seed phrases or private keys.
- Use demo copy for real wallet data.
- Use real-wallet copy for demo data.
- Show unresolved variables.
- Hide critical meaning inside tooltips.
- Put state-dependent financial copy directly into components without content guidance.

---

## Do

- Use clear labels.
- Use consistent product terms.
- Use short CTAs.
- Explain next steps.
- Keep errors recoverable.
- Keep wallet copy non-custodial.
- Keep demo copy clearly labeled.
- Keep external handoff copy honest.
- Use accessible labels.
- Keep financial copy grounded in data.

---

## Do Not

- Do not hype.
- Do not pressure.
- Do not use vague errors.
- Do not imply execution.
- Do not imply custody.
- Do not imply guaranteed outcomes.
- Do not ask for wallet secrets.
- Do not invent support policy.
- Do not invent recommendation copy.
- Do not use icons without labels where identity matters.
- Do not show unresolved placeholders.

---

## Done Criteria

UI copy is implemented correctly when:

- Navigation labels are consistent.
- CTAs describe the actual next action.
- Wallet copy says funds stay in the user’s wallet.
- Protocol CTAs use review/open language.
- Demo Mode copy clearly labels sample data.
- Validation messages are specific and non-blaming.
- Toasts are short and accurate.
- Error messages are calm and recoverable.
- Loading copy does not imply execution.
- Badges reflect structured state.
- Suggestion copy does not invent financial logic.
- Accessibility labels are present.
- No UI copy implies guaranteed returns, custody, automatic execution, or risk-free yield.
- No UI copy asks for seed phrases or private keys.

## Kamino deposit and withdraw: what the server may build (2026-11-28)

Decisions by Ashot, 2026-11-28: the "Earn yield on excess USDC" card may open an in-app deposit; its button reads **Review Deposit**; the risk disclosure stays on the review itself; deposit and withdraw ship together. The server lane is OFF by default (`LEND_EXECUTION_ENABLED`).

- **The card's button opens a review, it does not deposit.** "Review Deposit" → the review (amount, variable APY, key facts, risk disclosure) → **Deposit** → the confirm step with exact terms → **Approve** in the user's own wallet. The words are always deposit / withdraw — never invest, earn now, start earning or move funds.
- **The review says only what the card was approved to say.** Its title, description, key facts and risk disclosure are the approved card copy, reused word for word.
- **The amount is the engine's excess**, in whole cents, never more than the excess and never more than the wallet holds. A card whose excess is under 1 USDC keeps its old review-only button.
- **Every state is reviewable at `/swap-walkthrough?lend=<key>`** (30 states). Review surfaces use a pretend wallet through a seam and can never reach a real one.

- **One destination.** The server builds only for the one approved Kamino USDC reserve. A request that names a market, reserve or token is refused.
- **Never more than shown.** A deposit takes the amount shown or up to 0.000002 USDC less (the protocol rounds in the user's favour) — never more. A withdrawal lands within 0.1% of the amount asked for.
- **First deposit has a one-time cost.** Opening a wallet's Kamino account locks about 0.03 SOL of account rent (measured: 0.0298 SOL). It is Kamino's and Solana's cost, not a WealthSmith fee. Approved by Ashot 2026-11-28: the review step shows it as its own line for first-time users ("One-time Kamino account setup: ~0.03 SOL"), and a wallet without enough SOL is told so before signing rather than left to a failed transaction.
- **Nothing is offered unverified.** Every plan is checked against the rule set and simulated first; the app re-checks the same transaction before the wallet is asked to sign.

## The back control in a confirm step (2026-11-28)

Ashot: a control that cannot be used right now is shown disabled, not removed; and a finished step has no back control. One rule for swaps, Trim and Kamino deposit / withdraw:

- **Available** while nothing has been sent — it returns to the review.
- **Disabled** (shown, greyed) while going back is not possible right now: from Approve until the chain answers, and for the whole of a Trim that is under way.
- **Absent** once it has ended on chain — "Swap Complete", "Deposit Complete", "Trim Complete", a failed transaction, or one still awaiting confirmation. There is nothing to go back to.

## Kamino withdraw from the Portfolio (2026-11-28)

- **Where it starts.** The Kamino USDC lending row on the Portfolio shows **Withdraw** in place of the Manage handoff — only for a position held in the wallet's Kamino account (how Kamino's app and our deposit hold it). Every other row keeps Manage.
- **The user chooses the amount.** The review asks for an amount in USDC with a **Max** shortcut and shows what is available. Withdraw is visibly unavailable until the amount is valid: at least 1 USDC, at most the position, up to 6 decimals.
- **The whole position is "everything", not a number.** A position grows every block, so Max (or typing the full amount) asks to withdraw everything. Until the transaction is built the amount reads "All (about X USDC)"; the confirm step then states the exact figure, and that is what the user approves.
- **Rent comes back on a full withdrawal.** Emptying the position closes the wallet's Kamino account; its rent returns (measured: 0.0242 SOL) and the confirm step shows it as "Kamino account rent returned".

## The wallet link in a deposit / withdraw review (2026-11-30)

The same rule as Swap, with the same words. A page refresh closes the wallet's live link while the session stays signed in, so:

- **Deposit / Withdraw stays a working button.** Pressing it reopens the link, spinning in place, and carries on into the confirm step. It is not greyed and it is not replaced by Connect Wallet.
- **Reconnect Wallet** takes its place only after reopening was tried and failed (declined in the wallet, or the wallet is on a different account). It tries again and does not carry on by itself.
- **Connect Wallet** is offered only when no wallet is known here to reconnect to.
- A withdrawal still asks for its amount first: Withdraw is unavailable until a valid amount is typed.

## No "What to know" banner on the deposit / withdraw review (2026-11-30)

Ashot, 2026-11-30: remove all "What to know" banners. Both were on the Kamino reviews and both are gone:

- **Deposit review:** the banner carried the risk disclosure ("Your principal can be reduced after lending losses, and withdrawals can be delayed or temporarily paused."). This supersedes the 2026-11-28 decision that the risk disclosure stays on the review. The key facts are unchanged and still say "Withdrawals depend on available market liquidity". The approved card copy keeps its `riskDisclosure` text; the review no longer shows it.
- **Withdraw review:** the banner said "USDC you leave in Kamino keeps earning the variable rate." Removed with its text.

## The Kamino withdrawal comes from the suggestion, for the amount it names (2026-11-30)

Ashot, 2026-11-30: "we don't need an input where user will write how much he wants to withdraw". This replaces "Kamino withdraw from the Portfolio" above.

- **Where it starts.** The Rebalance suggestion, when the USDC it moves sits in Kamino ("Withdraw $6,820 from Kamino and swap it to SOL"). Its own review keeps everything it showed and ends in **Cancel / Withdraw** instead of the "Withdraw on Kamino" link out. Withdraw opens the confirm step in that same review.
- **The amount is the suggestion's.** Exactly the whole-dollar figure the card and the review show, in USDC. Nothing is typed, and there is no Max.
- **Everything, when a remainder would be stranded.** If taking the amount would leave less than 1 USDC in the position, the whole position is withdrawn; the confirm step shows the exact figure the simulation saw arrive, and the Kamino account rent coming back.
- **Then the swap.** Once the withdrawal lands and the wallet is read again, the same card is the ordinary "Swap ... of USDC to SOL".
- **When the app cannot reach the position** (receipt tokens loose in the wallet rather than in the wallet's Kamino account), the review keeps the "Withdraw on Kamino" link.
- **The Portfolio row** keeps its Manage link. It has no Withdraw button: with no amount to type, only a suggestion names one.

## A deposit / withdraw step that timed out (2026-11-30)

Ashot's wording, replacing "Your Deposit Review Expired":

```
Title:      Your Deposit Timed Out          (withdrawal: Your Withdrawal Timed Out)
Body:       Your funds haven’t moved. The transaction expired before it was submitted. Refresh your deposit details to try again.
Primary:    Refresh
Secondary:  Cancel
```

Refresh fetches fresh details and returns to the confirm step. Every other ending that can be repeated keeps **Try Again**.

## The Kamino lending card's title and description (2026-11-30)

Ashot's wording. The card and the deposit review share it word for word:

```
Title:        Earn Yield on Excess USDC
Description:  Deposit USDC into Kamino’s SOL/BTC lending market. Your deposit stays in USDC.
```

Replaces "Earn yield on excess USDC" / "Supply excess USDC directly to Kamino’s SOL/BTC lending market."

## A deposit that landed (2026-11-30)

Ashot's wording:

```
Title:  Deposit Complete            (withdrawal: Withdrawal Complete)
Body:   Your USDC was deposited into Kamino’s SOL/BTC lending market.
```

Replaces the earlier "Deposit Completed" title and "Your USDC is now in Kamino’s USDC lending market." The market is named as the card names it. Swap and Trim followed on the same day — see below.

## Button labels are in title case (2026-11-30)

Ashot: every button label starts each word with a capital — "Preparing Transaction", not "Preparing transaction". Small joining words stay lower-case, as in "Earn Yield on Excess USDC": "Waiting for Wallet", "Skip for Now".

Changed on 2026-11-30: Preparing Transaction, Waiting for Wallet (deposit / withdraw and swap), Checking Transaction, Refresh Comparison, View Details, Learn How It Works, Open Jupiter / BlazeStake / Marinade Staking Page, Skip for Now.

This is about what is written ON a button. Row labels ("Network fee", "You deposit"), section headings and screen-reader names are not buttons and keep their case.

## "Complete", not "Completed" (2026-11-30)

Ashot: the titles of a finished action read **Swap Complete**, **Trim Complete** (and **Trim Partly Complete**), **Deposit Complete**, **Withdrawal Complete**. Every mention above was updated to match.

## Dollar equivalents in the deposit / withdraw confirm step (2026-11-30)

Ashot: show a USD equivalent beside both SOL costs, as in swap and Trim.

- Each SOL figure — the one-time Kamino account setup, the network fee, and the Kamino account rent returned on a full withdrawal — has its dollar equivalent on a line under it, in the same style as the dollars under a swap's token amounts.
- A sub-cent figure reads `<$0.01`, never `$0.00`; from a cent up it is approximate and says so (`~$4.47`).
- The price is SOL's price when the transaction was prepared, stated by the server with the plan. No price, no dollar line — never a guess.

## An approximate dollar figure is marked "~" (2026-11-30)

Ashot: show "~", not "≈". One mark for every approximate figure in the app: `~$4.47`, `~$0.02`. A sub-cent figure is still `<$0.01`. This covers the fee sentences of swap and Trim as well as the deposit / withdraw confirm step.

## The tooltip on "One-time Kamino account setup" (2026-11-30)

Ashot's wording:

```
This SOL funds the creation of your Kamino lending account. It isn’t a WealthSmith fee.
```

Replaces the longer text that also said most of the SOL is returned on a full withdrawal. That fact is still shown where it happens: a withdrawal of everything has its own "Kamino account rent returned" line.

## A deposit / withdrawal declined in the wallet (2026-11-30)

Ashot's wording:

```
Title:      Deposit Canceled                (withdrawal: Withdrawal Canceled)
Body:       Your funds haven’t moved. The request was declined in your wallet, so no transaction was submitted.
Primary:    Review Deposit                  (withdrawal: Review Withdrawal)
Secondary:  Close
```

Review Deposit returns to the confirm step of the same name, with freshly prepared terms; nothing is requested from the wallet until Approve is pressed again. It is not "Try Again": nothing failed.

## A deposit / withdrawal that couldn't be prepared (2026-11-30)

Ashot's wording:

```
Title:      Couldn’t Prepare Your Deposit   (withdrawal: Couldn’t Prepare Your Withdrawal)
Body:       Your funds haven’t moved. No transaction was submitted. Please try again.
Primary:    Try Again
Secondary:  Cancel
```

## Not Enough USDC (2026-11-30)

Ashot's wording:

```
Title:  Not Enough USDC
Body:   You’re trying to deposit [amount] USDC, but only [balance] USDC is available in your wallet. Add USDC to continue.
```

- `[amount]` is the deposit asked for. `[balance]` is the wallet's USDC as the server read it when it refused the deposit, shown to the cent and rounded down — never more than the wallet holds.
- If the balance is not known, the same sentence without numbers: "You’re trying to deposit more USDC than is available in your wallet. Add USDC to continue." A figure is never guessed.

## Not Enough SOL for Setup (2026-11-30)

Ashot: the same shape as "Not Enough USDC". The wording is mine, on that pattern — to be confirmed by him:

```
Title:  Not Enough SOL for Setup
Body:   You need about 0.03 SOL to set up your Kamino account, but only [balance] SOL is available in your wallet. Add SOL to continue.
```

- `[balance]` is the wallet's SOL as the server read it when it refused the deposit, shown to four decimals and rounded down.
- "about 0.03 SOL" is the measured one-time setup cost (0.0298 SOL), as before.
- If the balance is not known: "You need about 0.03 SOL to set up your Kamino account. Add SOL to continue."

## A deposit / withdrawal the app stopped (2026-11-30)

Ashot's wording, replacing "We Couldn’t Verify This Deposit":

```
Title:  Deposit Stopped                     (withdrawal: Withdrawal Stopped)
Body:   We couldn’t verify that the prepared transaction matched your deposit details, so we stopped before requesting wallet approval. Your funds haven’t moved.
Button: Close
```

Shown when the app's own check of the server's transaction fails. There is no Try Again: a transaction that does not match is not something a retry fixes.

## No route notice on the Kamino-sourced Rebalance review (2026-11-30)

Ashot: remove "Route comparison not available yet — Withdraw the USDC from Kamino first. Once it arrives in your wallet, WealthSmith can compare swap routes for the exact amount." from Rebalance Your Allocation.

The review whose USDC sits in Kamino now has no swap-route section at all. It ends in the withdrawal; the route is compared on the next review, once the USDC is in the wallet. The wallet-sourced Rebalance review is unchanged and still shows its route.

## The Safety Buffer is counted from Kamino first (2026-11-30)

A product rule, decided by Ashot on 2026-11-30 ("yes, count the buffer from Kamino first").

When a Rebalance works out how much wallet USDC may be swapped, the Safety Buffer is taken out of the vetted Kamino USDC position first. Only the part Kamino cannot cover is held back from the wallet.

- **Why.** A Rebalance funded from Kamino tells the user to withdraw an amount and swap it. With the buffer held back from the wallet first, the follow-up swap was smaller than the withdrawal (withdraw $7,650, then "Swap $4,650"), and the buffer's worth of USDC sat idle in the wallet. Now the buffer stays in Kamino, earning yield, and the follow-up reads "Swap $7,650 of USDC to SOL".
- **Scope.** Every wallet that holds both wallet USDC and a Kamino USDC position, not only right after a withdrawal: such a wallet may now be offered a larger swap than before.
- **Unchanged.** A Kamino position that is not verified as withdrawable, or any other product, covers nothing. With no Kamino position the wallet holds back the whole buffer, as before. The two reservations never add up to more than the required buffer.

## The amount of a withdrawal of everything (2026-11-30)

Ashot: show `15,496.523861 USDC`, not `All (about 15,496.523861 USDC)`.

Before the transaction is prepared the figure is the position's value as last read; once it is prepared, the confirm step shows the exact amount the simulation saw arrive. Both are written the same plain way.

## Analytics for deposit / withdraw (2026-11-30)

The Kamino deposit / withdraw flow reports the same kind of funnel as swap, through the same host seam:

| Event | When | Properties |
|---|---|---|
| `lend_confirm_opened` | the confirm step opened and terms were asked for (once per review) | `kind` |
| `lend_terms_ready` | terms prepared and checked; Approve available (once per review) | `kind`, `firstTimeSetup` |
| `lend_approved` | Approve pressed | `kind` |
| `lend_submitted` | the wallet sent it | `kind` |
| `lend_confirmed` | it landed | `kind`, `durationMs` (Approve → confirmation) |
| `lend_declined` | declined in the wallet | `kind` |
| `lend_confirm_timeout` | we stopped watching; it may still land | `kind` |
| `lend_not_offered` | terms could not be offered | `kind`, `reason` (unavailable, insufficient_balance, insufficient_sol, no_position, verification_failed, expired) |
| `lend_failed` | approved, then not completed | `kind`, `reason` (submit_failed, reverted) |

`kind` is `deposit` or `withdraw`. **Never a property:** an amount, a balance, a SOL cost, a price, an APY figure, a wallet address or a transaction signature. A Try Again, Refresh or Review Deposit does not count as a second "opened" or "terms ready".


## Native SOL staking — stake, unstake, withdraw (2026-11-30)

Decided by Ashot on 2026-11-30: the SOL staking card suggests **native staking with Jupiter's validator**, staked in the app; Jito is no longer the suggestion; the review names no other protocol (it first kept Jito under "Other protocols" with a link out — Ashot removed that section on 2026-12-01); no staking card is shown below 1 SOL (Solana's minimum for one stake); unstake ships together with stake. All strings live in `app/src/state/approvedCopy.ts` (the "Native SOL staking" block). **Wording marked (draft) below was written by Claude on the Kamino pattern and has not been reviewed by Ashot yet.**

**Card and review.** Title "Stake SOL on Jupiter" (the existing "Stake SOL on {protocol}" pattern). Body: "You have {amount} SOL available to stake. Stake it through Jupiter’s validator to earn an estimated {apy}% APY, while keeping 0.1 SOL available for wallet activity." Review metrics: Stake · Validator (Jupiter, "{commission}% commission") · Estimated APY · Estimated yearly rewards · Starts earning (Next epoch) · Unstake ("~1 day" — the epoch's measured length). Nothing is "received" — native stake has no token. (draft)

**Every figure on it is live (2026-11-30, Ashot: "we need live market data for everything").** The APY, the commission and the epoch's length are read by our server and are never written into the copy. No source or "updated" line is shown (Ashot's decision). When a figure is missing its line simply carries none: no commission sub-line; "Unstake — Next epoch" in place of "~1 day". With no live APY there is no staking card at all.

**The amount is never typed.** A stake is for the card's amount (eligible SOL, to four decimals, rounded down). An unstake ticks whole stake accounts, like choosing tokens to Trim; with one account there is nothing to choose. A withdrawal takes back every cooled-down account.

**Buttons** (title case): Stake, Unstake, Withdraw; subpage titles "Review Stake", "Review Unstake", "Review Withdrawal". The step reuses the shared labels: Approve, Cancel, Close, Done, Try Again, Refresh, Preparing Transaction, Waiting for Wallet, Confirming.

**Confirm step rows.** "You stake / You unstake / You withdraw" · "With / From — Jupiter" (the name alone since 2026-12-01, not "Jupiter validator"); a withdrawal has no such row ("To — Your wallet" was removed 2026-12-01) · "Estimated APY" (stake) · "Starts earning — In about 35 hours" (stake) · "Ready to withdraw — In about 35 hours" (unstake) · "Stake accounts — 3" (when more than one) · "Stake account rent" with the tooltip "This SOL keeps your stake account open on Solana. It’s returned when you withdraw your stake. It isn’t a WealthSmith fee." · "Network fee". Every SOL figure has its dollar equivalent under it, marked "~" ("<$0.01" under a cent). Timing is always "about …" and comes from the measured pace (an epoch lasted about 26 hours on 2026-11-30, not 2 days); with no estimate it reads "When the current epoch ends" — a duration is never written in. (draft)

**Endings.** "Staking Confirmed" (was "Stake Complete" until 2026-12-01) — "Your SOL is staked with Jupiter. It starts earning in about 35 hours." · "Withdrawal Complete" — "The SOL is back in your wallet." · **"Unstaking Started"** (Ashot, 2026-12-01; it read "Unstake Started" before), not "Unstake Complete" — "Your SOL will be ready to withdraw in about 35 hours." An unstake is the one exception to "… Complete": when its transaction lands the SOL is still cooling down and has to be withdrawn afterwards, so "Complete" would be untrue. (Reviewed by Ashot 2026-12-01.)

**Failures** follow the Kamino pattern ("Your funds haven’t moved. …"; timed out → Refresh + Cancel; declined → "Review Stake" + Close). Staking's own: "Not Enough SOL" — "You’re trying to stake {amount}, but only {balance} is available in your wallet. Add SOL to continue." · "Below the Minimum Stake" · "Already Unstaking" · "Not Ready to Withdraw Yet" · "Stake Is Locked" · "Couldn’t Find This Stake". (draft)

**Portfolio.** A staked-SOL row with Jupiter's validator shows **Unstake** while stake is active and **Withdraw** once stake has cooled down. A row with either button has **no Manage link** (Ashot, 2026-12-01: "when unstake is available, remove manage button"). Stake with any other validator keeps Manage only. Reviews: "Unstake SOL" — "Choose which stake to unstake. Each one is unstaked in full. Your SOL keeps earning until the current epoch ends, then it’s ready to withdraw." · "Withdraw SOL" — "Your unstaked SOL has finished cooling down. Withdrawing returns it to your wallet." (draft)

**Analytics** (`stake_*` events, same boundary as swap and lend): which action, how many stake accounts (a count), one of our failure keys, a duration. Never an amount, a balance, an address or a signature.

**Every state:** `/swap-walkthrough?stake=<key>` — start with `?stake=card`.

## Kamino deposit: buffer money, and one card for the wallet's USDC (2026-12-01)

Decisions by Ashot, 2026-12-01.

- **A deposit may include part of the Safety Buffer.** "Even the money on safety buffer can make money." The card names the USDC above the buffer **plus** the share of the required buffer the capital policy lets earn yield: 70% for a Medium risk profile, 50% for High. The rest of the buffer stays in the wallet. This reverses the July rule that lending took only USDC above the buffer; the decision is recorded in `directUsdcLendingBufferShareAmendment.ts` and the July record is quoted there, not rewritten.
- **Never to fill a shortfall.** The buffer must already be complete. With an incomplete buffer there is no Kamino card.
- **The title is "Earn Yield on USDC".** "Excess" was removed because it would no longer be true. The card's amount line reads "Estimated for $X eligible USDC".
- **The review says where the money comes from.** When buffer money is in the deposit, two lines follow the amount and the rate: **From your Safety Buffer** (with a tooltip: "This part still counts toward your Safety Buffer while it can be withdrawn from Kamino.") and **Stays in your wallet**. A deposit of only above-buffer USDC shows neither. These three strings were reviewed by Ashot 2026-12-01.
- **One card for the wallet's USDC.** When the Kamino deposit card shows, the older "Put Stablecoins to Work" review is not listed beside it. *(Removed 2026-12-25: that card never shows now.)* It returns whenever the deposit card cannot be shown (no measured rate yet, rates disagree, read too old). The Top Pick is chosen among the cards actually shown; the deposit card is never the Top Pick.

## Staking review: the validator's fee and the button (2026-12-01)

Ashot, 2026-12-01.

- **"5% fee on staking rewards", not "5% commission".** The line under the validator's name says what the validator keeps in plain words. The figure is still read live from the validator's on-chain account; the rate shown is already after it.
- **The validator is named "Jupiter" everywhere,** never "Jupiter validator" or "Jupiter’s validator": the confirm step ("With — Jupiter"), the card ("Stake it through Jupiter to earn…"), the review ("Stake SOL natively with Jupiter.") and the confirmation ("Your SOL is staked with Jupiter.").
- **Stake account rent tooltip:** "This SOL keeps your stake account open on Solana. It’s returned when you withdraw your stake." The sentence "It isn’t a WealthSmith fee." was removed.
- **The button is plain "Stake".** Naming the amount on it ("Stake 59.9 SOL") was tried and dropped the same day: "let's have just Stake for now". The amount is on the review's "Stake" line.

## Demo Mode follows the buffer-share rule (2026-12-01)

Ashot, 2026-12-01: "update Demo Mode too".

- **Title and tag:** the demo card is "Earn Yield on USDC" with the tag "USDC Yield" (was "Earn Yield on Excess USDC" / "Excess USDC Yield").
- **Amount:** the demo's own story ($3,500 of USDC, a $3,000 Safety Buffer, Medium risk) is sized by the same rule as a real wallet: $500 above the buffer plus 70% of the buffer = **$2,600**; $900 stays in the wallet.
- **Card and review sentence:** "Deposit $2,600 of your USDC on Kamino to earn an estimated 5.15% APY. $2,100 of it comes from your Safety Buffer; $900 stays in your wallet." (Reviewed by Ashot 2026-12-01. "Looks good.")
- **Review:** adds the same two lines as the real deposit review, "From your Safety Buffer" and "Stays in your wallet".
- **Still a fixed illustration.** As before, the demo card's figures are not computed from the demo portfolio shown on the dashboard.

## Staking with no live rate: the card stays and hands off to Jupiter (2026-12-01)

Ashot, 2026-12-01: "instead of hiding that card, we can just show that live rate is not available and add button like Stake on Jupiter (with 'open in new' icon)". This replaces "no live rate → no staking card".

- **The card is shown without a rate.** "You have {amount} SOL available to stake. The live staking rate isn’t available right now. You can still stake it on Jupiter, while keeping 0.1 SOL available for wallet activity." No APY, no yearly estimate, no income chip. Still never a stale or written-in figure.
- **The review** shows Stake, Validator, "Estimated APY — Not available" (tooltip: "The live staking rate isn’t available right now, so no estimate is shown."), Starts earning and Unstake. There is no "Estimated yearly rewards" line.
- **The button is "Stake on Jupiter"** with the open-in-new icon. It opens https://jup.ag/stake in a new tab. There is no in-app stake without a rate.
- **Footer buttons stay on one line and one row at phone width** (tighter side padding under 480px), so the longer label does not wrap or drop under Cancel.
- The three new strings were reviewed by Ashot 2026-12-01.

## No "Current comparison" on the staking review (2026-12-01)

Ashot, 2026-12-01: remove "Current comparison — More market data is needed. We need at least two fresh eligible protocols before showing a current top protocol."

- **The native staking review never shows the liquid-staking comparison,** with or without a live rate. It ranks liquid-staking tokens; the suggestion is native staking with Jupiter.
- **When that comparison has nothing to show, it shows nothing.** The "More market data is needed" block is gone from every review; it described our data, not the user's money.

## Unstake SOL review: description and selected total (2026-12-01)

Ashot, 2026-12-01. This replaces the earlier "Choose which stake to unstake…" description.

- **Description, two lines.** "Select one or more stakes. Each selected stake will be unstaked in full." / "Your SOL will become available after the unstaking period, estimated at {time}." `{time}` is the live epoch length ("about 1 day"), the same estimate the staking card's "Unstake" line uses. With no live figure the second line ends at "…after the unstaking period." The exact time left is shown on the confirm step ("Ready to withdraw").
- **One stake:** nothing to select, so the description is ONE sentence (Ashot, 2026-12-01): "Your entire stake will be unstaked and is expected to be ready to withdraw in {time}." Without a live figure: "…expected to be ready to withdraw after the unstaking period."
- **Key facts (every unstake):** "No unstaking fee" · "Once ready, select Withdraw in your Portfolio to move the SOL to your wallet." (Ashot, 2026-12-01; it read "Unstaked SOL is withdrawn to your wallet in a second step".)
- **No card when stakes are ticked.** The selected total sits at the left of the modal footer, opposite the buttons: "17.6135 SOL ~$2,642.03". Nothing ticked shows no figure, and the line keeps its place so the footer never changes height. On a phone the total has a row of its own above the buttons.
- A review with one fixed amount (a stake, a single unstake, a withdrawal) keeps its amount card.

## Portfolio: a stake that is cooling down shows "Unstaking" (2026-12-01)

Ashot, 2026-12-01: "For cooling down, remove the manage button, let's show disabled button showing Unstaking. And on the left from it, add info icon … that on hover will show: 'Estimated ready in ~X days'".

- **The row** (stake with Jupiter that was unstaked and has not finished cooling) has no Manage link. It shows a disabled **Unstaking** button, flush right like every other row button.
- **The info icon** sits on the button's left and opens on hover, focus or tap: **"Estimated ready in ~14 hours"**. The time is what is left of the current epoch, from our server. If the server has not sent it: "Estimated ready within ~1 day" (one epoch's length). With neither: "Ready when the current epoch ends". Never a written-in duration.
- A row can show it beside Unstake or Withdraw when different stake accounts are in different states.
- Stake with any other validator is unchanged.

## Portfolio tables: no row buttons — a More menu and a state chip (2026-12-01)

Ashot, 2026-12-01: "this is just a table showing my portfolio, and it's not a primary action… Let's remove buttons at all." This replaces the row buttons and the disabled "Unstaking" button with its info icon, both from earlier the same day.

- **One More button per row** (the ⋮ button and popover Smith AI uses, without icons on the left of the items). It opens what is available for that row.
- **Items:** **Unstake** and **Withdraw** when the row has stake they can act on; **Manage** only when nothing else is available. Manage opens the protocol's own page in a new tab and keeps the open-in-new icon at the item's right.
- **A row with nothing to offer** (no in-app action and no page to manage it on) has no More button.
- **Stake that is cooling down** shows an amber chip to the left of the More button: **"Unstaking ~14 hours"** (no dot — tried with one and removed the same day). The time is what is left of the current epoch. If the server has not sent it: "Unstaking up to ~1 day". With no timing at all: "Unstaking".
- **A row that is only unstaking** (no Unstake or Withdraw available) offers nothing, not even Manage: its More button is shown **disabled**.
- **While its menu is open** the More button keeps its active look; hovering it changes nothing. This applies to Smith AI's More button too.
- Applies to the Staked Assets and Yield Strategies tables, for a real wallet and in Demo Mode.
- **Phones:** unchanged for now. The last column is hidden there and tapping a row opens the protocol's page.

## A transaction signed too late (2026-12-01)

Found by Ashot on a Ledger: a stake approved after its transaction's life had run out never reached the chain, and the screen stayed on "Confirming".

- **Why it happens.** A transaction can land only for 150 blocks after it is prepared, about half a minute at today's network speed. Reading the confirm step and approving on a hardware wallet both use that time.
- **Approve prepares a fresh transaction.** The wallet is handed a transaction prepared at the moment of the press, checked the same way, and only if it states exactly the figures on screen. If any figure differs, the new figures are shown and approved again.
- **A definite ending.** Once the chain has finalized past the transaction's last valid block and has never seen it, the flow ends: **"Your Stake Expired"** — "Your funds haven’t moved. The transaction wasn’t approved in time, so it expired before it reached the network. Try again, and approve it in your wallet right away." with **Try Again**. No transaction link: it never existed on chain. (Reviewed by Ashot 2026-12-01.)
- **"Awaiting Confirmation" stays** for the case where we stopped watching and it may still land.
- **Scope today:** staking, unstaking and withdrawing — and, since later the same day, Kamino deposits and withdrawals ("Your Deposit Expired" / "Your Withdrawal Expired", the same sentence). Since 2026-12-02, Jupiter swaps too ("Your Swap Expired", the same sentence, Try Again prepares a new quote; no fresh transaction at Approve — a quote changes every few seconds, so that needs a tolerance rule Ashot has not set). Raydium swaps keep the earlier behaviour: Raydium's service does not say how long its transaction lives, so there is no block to check against.
- **Kamino, one allowance:** a withdrawal of everything states the position's value, which grows every second, so a fresh transaction never states the same figure to the last digit. It is signed in place of the shown one when it is not less than the amount shown and within the tolerance a withdrawal already has (0.1%).
- **Not solved by this:** an approval that takes longer than about half a minute still expires. Removing the limit needs a different kind of transaction (a durable nonce).

## The stake list: a staked row opens its stakes (2026-12-01)

Asked for by Ashot after his first real stake: the row could not say that newly staked SOL was still activating, or when it would be active.

- **A native-stake row is clickable.** A click (or Enter / Space on the row) opens a drawer — the same drawer as Trust → Vetting — listing every stake behind the row. Stake with any validator opens it; a liquid staking token row (JitoSOL) has no stakes and does not. Clicks on the row's asset link and its More menu keep their own behaviour. On a phone the tap opens the list instead of the protocol's page.
- **Each stake shows** its amount in bold; under it, grey and smaller, its value and the start and end of its address ("~$446.31 · 2Qx9…emEK"); and a status chip centred beside the two lines:
  - **Activating** (amber) — staked, not active yet. Tooltip on the chip: **"Active in ~14 hours"**.
  - **Active** (green).
  - **Unstaking** (amber, the same word as the row's chip). Tooltip on the chip: **"Ready in ~14 hours"**.
  - **Ready to withdraw** (blue) — said only when this wallet can withdraw it now.
  - **Not staked** (grey) — not staked and not withdrawable by this wallet now.
  - No chip when the wallet read did not establish the status. Nothing is guessed.
- **The time** is the time left in the current epoch. When that is not known: "Active within ~1 day" (one epoch's length); when neither is known: "Active when the current epoch ends" — no number.
- **Each stake has the row's More button** (Ashot, 2026-12-01), to the right of its chip: **Unstake** for a stake that is active or activating, **Withdraw** for one that is ready. While a stake is unstaking the button is shown disabled, as on the row. Stake with a validator the app cannot act on has no More button. An item opens the review for that one stake; the list closes for it and reopens when the review closes.
- **Total is whole SOL** — "42 SOL" (cut, never rounded up; under 1 SOL the exact amount). Each stake keeps its exact amount.
- **Top of the drawer:** three cards — Total, Value, APY — the row's own figures. The list has no heading.
- **The time is a tooltip, not a line** (Ashot's review, 2026-12-01): it shows on hover, and on keyboard focus of the chip.
- Reviewed by Ashot 2026-12-01. The drawer's layout was seen on his real wallet the same day ("looks good").

## Kamino with no trusted rate: the card stays and hands off to Kamino (2026-12-01)

Ashot, reviewing the staking card without a rate: "Do the same for Kamino."

- **When:** the rate is missing (the server has read the reserve once, not twice), disputed (measured on chain and published differ by more than 10%), or too old — or there is no fresh read of the reserve at all.
- **The card stays,** with no figure on it: no APY, no "Estimated for". Its sentence: "Deposit USDC into Kamino’s SOL/BTC lending market. Your deposit stays in USDC. The live lending rate isn’t available right now. You can still deposit it on Kamino." The amount line: "$2,600.00 eligible USDC". The button: **Review**.
- **The review** shows the same amount and the Safety Buffer lines, **"Variable APY — Not available"** (tooltip: "The live lending rate isn’t available right now, so no estimate is shown."), and ends in **"Deposit on Kamino"** with the open-in-new icon. It opens https://app.kamino.finance (the approved protocol page) in a new tab. **There is no in-app deposit without a rate.**
- **Still hidden** when a FRESH read says no: the reserve or market is in emergency mode, deposits are off, or the market is too full for the amount. Then the older "Put Stablecoins to Work" card shows instead. *(Removed 2026-12-25: that card never shows now.)* A read of the wrong reserve counts as no read.
- The older card stays aside while the Kamino card shows, with or without a rate.
- Wording drafted from the staking card's, not yet seen by Ashot.

## One chip on the Portfolio row (2026-12-02)

Ashot, the same day: "instead of having several chips, let's have only 1 … on clicking we will show the drawer … make it the same as our Top pick chip, including colors", and "if there [is] only 1 status, like unstaking, show just 'Unstaking ~14 hours', in blue as well".

- A staked SOL row has at most **one chip**, to the left of its More button, styled exactly like **Top Pick** (`badge badge--info`, its blue text and tint).
- It counts **kinds** of update among the row's stakes: **activating**, **unstaking**, **ready to withdraw**.
  - One kind (however many stakes): its own words — **"Activating ~14 hours"**, **"Unstaking ~14 hours"**, **"Ready to withdraw"**.
  - Two or three kinds: **"2 updates"**, **"3 updates"**.
  - No update (all stake active): no chip.
- **Clicking the chip opens the stake list**, where each stake says what and when. Screen readers hear e.g. "3 updates: 1 activating, 2 unstaking, 1 ready to withdraw. View stakes".
- The time is the time left in the current epoch (activating and unstaking both end there).
- A row that is **only unstaking** with nothing to do in the app still shows its More button disabled.
- Any validator: a stake's status is a fact about the account. (A "Ready to withdraw" stake with another validator has no in-app Withdraw; the chip only tells.)
- **Colours (Ashot, later the same day):** "Unstaking" and "Activating" are **grey** — Gray 100 (`#F3F4F6`, token `color.subdued.neutral.background.solid`) with primary text — on the row and in the stake list; amber read as an error. "Ready to withdraw" and "N updates" keep the Top Pick blue. The chip has **no hover** look.
- **Short times on chips:** "Unstaking ~14h", "Activating ~14h" ("~1.5d", "<1h", "up to ~1d"). The stake list's chips show the time too, with **no tooltip** (removed the same day); screen readers hear the long form ("Activating. Active in ~14 hours").
- It needs each stake's state from the wallet read (backend `43b3c73`). It replaces the amber "Unstaking" chip (2026-12-01) and the amber "Activating" chip (earlier on 2026-12-02).

## Stake list: each address opens Solscan (2026-12-02)

Ashot's list, item 4. In the stake list, each stake's short address ("2Qx9…emEK") is a link to that stake account on Solscan (`https://solscan.io/account/<address>`), in a new tab. It stays **grey** (the colour of its line), **underlined** so it reads as a link, and turns primary on hover. Briefly the Link blue (#003DFF); Ashot put it back to grey the same day — "too many colors" beside the blue and grey chips. Screen readers hear "View stake account 2Qx9…emEK on Solscan (opens in a new tab)". It is the stake list's only link; it never starts anything.
- **Separator (2026-12-02):** the stake list's grey line uses a middle dot "·", not a bullet "•" — smaller, as in Jupiter's own stake list.

## "Verified token" in the token's drawer (2026-12-02)

Every token WealthSmith counts — our approved tokens and Jupiter-verified ones — shows a green chip at the top of its
detail drawer:

```text
Verified token
```

A token left out of the totals never shows it. (It was first a check badge on the table row with this on hover; Ashot
moved it into the drawer the same day.) The drawer shows no "No red flags" chip — the sentence under it says so.

## Staked JUP: one row, with an estimated APY (2026-12-17)

Ashot, 2026-12-17: actions for "someone already staking", "We can show 17% with info icon, and tell why it's 17%", and "do not hide" the position review card.

- **One row in Staked Assets** (JUP, Jupiter) for a wallet that **already** has staked JUP. A wallet without any sees nothing: JUP staking is never offered, and JUP is never suggested for sale.
- **APY is an estimate, and looks like one:** a whole percent ("17%") with an info icon that always says why. It is four quarters of 50 million JUP divided by all the JUP staked now, read live. It shows only while the JUP is staked; while it is unstaking, ready to withdraw, or the total can't be read, the cell is "—".
- **The estimate is used nowhere else.** Est. Earnings stays "—", and no projection, yield review or Smith AI text may use it as an APY.
- **The chip** uses the staked-SOL words: grey "Unstaking ~5d", blue "Ready to withdraw", and in the last two minutes grey "Almost ready to withdraw". No chip while it is simply staked.
- ~~**Phones** hide the chip's column, so the same words sit on the grey line under the amount.~~ Superseded 2026-12-18, below.

### Aligned with SOL staking (2026-12-18)

Ashot, 2026-12-18: "can you make all this flows consistent with Solana staking? e.g. the drawer, chips etc". Staked JUP moves toward staked SOL; SOL itself does not change.

- **The row and its chip open a stake drawer**, as staked SOL's do: the SOL drawer's Total (whole JUP, cut) / Value / APY cards, then the stake with its amount, value, stake-account address (Solscan), its chip and its own More button. The chip has no tooltip (SOL's chips have none); its screen-reader name ends "View stakes". On a phone a tap on the row opens the drawer, so there is no phone line.
- **The asset links to the JUP token page**, as staked SOL's links to SOL's; the stake account links from the drawer.
- **JUP's own, because the facts differ:** the APY card is the estimate with its info icon (never two decimals); grey "Almost ready to withdraw" (the 60 s ready margin and the 2-minute Cancel cutoff) and grey "Waiting on separate unstake"; JUP in separate unstakes started on Jupiter is a row of its own with a grey "Separate unstake" chip (no time: their dates are not read) and Manage alone. While the JUP is ready to withdraw, the drawer says "Withdraw before claiming rewards." (the warning the chip used to carry on hover).
- **The menu** says "Stake More" (dialog "Stake More JUP"), and hides Withdraw while the JUP simply waits, as SOL's row does; Withdraw stays greyed, with its reason, while a separate unstake is open. A row with only separate unstakes left has Manage alone.
- **The dialogs** use the staked-SOL words: "Review Unstake", "You unstake", "From — Jupiter", "Ready to withdraw — In about 7 days", "Unstaking Started", "Withdrawal Complete", SOL's failure titles and texts; Stake More is direct (no review step) as Stake More SOL. Cancel Unstaking keeps its own words.
- **A separate unstake** started on Jupiter's site is named on the grey line: "Includes 300 JUP in a separate unstake".
- **Manage**, and the position review card's link, open `https://vote.jup.ag` — never jup.ag, which stakes SOL.
- **After review (2026-12-18):** Stake More JUP shows Stake More SOL's figure cards under the field, always ("—" until they apply): "Estimated APY" (the estimate with its info icon), "Est. earnings" always "—" (the estimate is never turned into dollars), "Staked after", "Stays in your wallet". No Min chip (SOL's Stake More has none); the 1 JUP minimum is said under the field. Max reads, for a screen reader, "Stake all the JUP available". Cancel while it prepares goes back to the amount screen. The drawer's stake offers only what is done to it (Unstake, Cancel Unstaking, Withdraw — no Stake More), and its More button is disabled when all of it is greyed.
- The tooltip and the new strings are for Ashot's review.

## USDT and USDH no longer count toward the Safety Buffer (2026-12-22)

A product decision by Ashot, 2026-12-22. Asked, in the token rubric brief, "USDT and USDH in the buffer: keep until each is reviewed, remove now, or keep regardless. Proposed: keep until reviewed, then you rule by name.", he answered: **"Remove now"**.

- **The reason given with the question** (the token rubric's proposal, not a finished review of either token): USDT's backing is not all cash and short government debt; USDH (Hubble) gives no written right to $1 and is backed by another stablecoin.
- **What changes.** USDT or USDH held in the wallet adds nothing to the Safety Buffer. For the buffer they are treated like any other stablecoin that is not a buffer asset (PYUSD, USD1, EURC — "Tokens outside the approved list", 2026-11-27). Of the wallet stablecoins, only USDC counts now (DAI has no approved mint).
- **Unchanged.** USDC in the wallet. USDC lent in Kamino SOL/BTC, which counts while it can be withdrawn (2026-12-16). USDT and USDH are still stablecoins everywhere else: in every total, on the stables side of the allocation, in the Stablecoins group. They are never trimmed, and nothing suggests selling or swapping them.
- **What a user sees.** No new wording. A wallet whose buffer was completed by USDT now gets the existing buffer card ("Top Up Your Safety Buffer" / "Complete Your Safety Buffer" / "Safety Buffer Is Nearly Funded") for the part USDC does not cover, and — by the existing buffer-first rule — no other suggestion until the buffer is complete. The card does not mention the USDT or USDH the wallet holds.
- **USDH.** Wallet USDH had already stopped counting on 2026-12-14, as a side effect of the Hubble collateral change (not a decision). This decision makes it the rule.
- **The record.** `app/src/suggestions/safetyBufferAssetsAmendment.ts` (his words, the reason, the two mints). The older texts that named USDT and USDH as buffer assets (`patterns/dashboard-layout.md`, the comments in `walletSummary.ts` and `safetyBufferCoverage.ts`) are left in place with a dated note. Tests: `decisions20261222.fixtures.ts`.
- **Not decided here.** Whether the buffer card should say that held USDT/USDH is not counted; whether the app should ever suggest swapping USDT to USDC; whether "Put Stablecoins to Work" should stop adding wallet USDT to its total; whether "stablecoin reserve" should read "USDC". No wording was written for any of these.
- **Added 2026-12-23 (Ashot, two follow-ups; no new wording).**
  - Asked about USDT or USDH lent in a protocol (the wallet still read "Verify Your Safety Buffer", which says the gap is unknown), he answered **"Agree"** to treating it as not a buffer asset. A protocol position held in nothing but USDT or USDH now gives the existing buffer card with its amount ("Top Up Your Safety Buffer" / "Complete Your Safety Buffer" / "Safety Buffer Is Nearly Funded"), never "Verify Your Safety Buffer". A position with USDC or any other token in it (USDC lent, a USDT/USDC pool, a loan on USDC collateral) is read as before.
  - Asked about "Put Stablecoins to Work" (it totalled wallet USDT and says the stablecoins support the Safety Buffer), he answered **"Count USDC only"**. The card now totals and lists wallet USDC only; its sentences are unchanged and are true of what it totals. A wallet with no USDC to review (under $100) gets no such card.
  - Of the "Not decided here" list above, the "Put Stablecoins to Work" item is now decided. The other three are still open.
  - Recorded in the same record, version 1.1.0 (`followUps`). Tests: D22-8 to D22-11 in `decisions20261222.fixtures.ts`.

## "Put Stablecoins to Work" is removed; Very High may use Kamino lending (2026-12-25)

Two decisions by Ashot, 2026-12-25, in one answer: **"remove the old card, and yes for Very High"**.

- **The old card.** "Put Stablecoins to Work" was a review with no in-app step. Its rule and texts are deleted. Idle USDC has one card, "Earn Yield on USDC". Where that card cannot show (Low and Very Low risk, or Kamino refusing deposits), there is no stablecoin card, and with nothing else to suggest the user sees the On Track cards. On Track never stands beside "Earn Yield on USDC".
- **Very High.** Asked "Should Very High risk users get the Kamino deposit, with the same rules as High?", he answered yes: "Earn Yield on USDC", up to 100% of a complete Safety Buffer, and the Safety Buffer Move card. Low and Very Low still get no Kamino lending. The record is `app/src/suggestions/directUsdcLendingVeryHighAmendment.ts`; the records of 2026-07-18 and 2026-12-16 are quoted, not rewritten.
- **One text follows.** The line that says who this yield is for now reads "users with a Medium, High or Very High risk profile" (was "Medium or High").

## The allocation hover boxes show one decimal, with RWA off too (2026-12-25)

Ashot, 2026-12-25: **"yes, change the hover boxes to one decimal"**. The "Difference" in the Current and Recommended hover boxes was a whole number while RWA is off, so one gap of 2.5 read -2% on one bar and +3% on the other. It is now -2.5% and +2.5%, by the same rule as with RWA on.
