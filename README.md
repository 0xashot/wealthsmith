# WealthSmith

**Non-custodial portfolio guidance for Solana.**

WealthSmith reads a wallet, explains what's in it, and recommends what to do next — without ever holding funds, requesting a seed phrase, or moving money on the user's behalf.

🔗 **Live app:** [app.wealthsmith.ai](https://app.wealthsmith.ai)

🎬 **Demo video (under 3 min):** [loom.com/share/e44e516b…](https://www.loom.com/share/e44e516b80f74f149aa4d61219d4c71d)

---

## New since 1 December 2026: the long-tail token check

*Built for **Long Tail** (Superteam × CoinGecko API), Consumer Apps track.* Everything in this section was built from
1 December 2026. It is a separate feature on top of the existing app, with its own files and its own off switches
(listed at the end of this section).

*Update, 29 December 2026: the hackathon entry read CoinGecko's onchain API. Since then the token check reads free
sources instead — Jupiter, DexScreener and the chain itself — and needs no API key. This section describes it as it
works now; the entry as submitted is at commit `c89fe82`.*

### The problem

A Solana wallet fills up with tokens nobody vetted: airdrops, memecoins, a token a friend sent. Until now WealthSmith
could only call them "Unknown token" and leave them out of the totals. Someone new to crypto can't tell a real
memecoin from a token whose creator can still print more of it, or one with $600 of liquidity that nobody can sell.

### What we built

**1. Token check.** Every token row in the Portfolio's *Liquid Assets* table now carries a one-word verdict when
something is worth a look: **High risk**, **Use caution**, **Can't sell** or **No market data**. Clicking the row opens
a drawer with the facts behind it, one line each, in plain words:

| Fact | Example | Counts against the token when |
|---|---|---|
| Main pool | $620 — "Almost any sale moves the price." | none found or under $1,000 → High risk; under $50,000 → Use caution |
| First traded | Less than a day ago | under 7 days → Use caution |
| Top 10 holders | 88% of supply | over 50% → Use caution |
| Last 24h | 22 buys · 20 sells | sells more than 2× buys (20+ trades) → Use caution |
| New supply / Freezing | Creator can add / Not possible | an unverified token whose creator can still mint or freeze → High risk |
| Selling | Not possible now | no route to sell it for USDC → Can't sell (tested for PAXG only) |

A token with no pool anywhere reads "Main pool — None found" and is High risk. SOL and stablecoins never get a verdict:
SOL's drawer shows the coin's market value and supply, a stablecoin's its issuer facts, main pool and 24-hour trades.

**2. Trim and Burn.** For the tokens WealthSmith doesn't count, a live quote decides what to suggest:

- **Trim** — the token can be sold for more than selling costs. It joins the wallet's Trim suggestion ("Reduce
  Non-Core Exposure"): swapped to USDC, each sale approved in the user's own wallet.
- **Burn** — no route, or worth less than the fees. The tokens are burned and their accounts closed.

Either way the emptied token accounts are closed in one more transaction, and the SOL each one holds as rent
(about 0.002 SOL) comes back to the wallet. A token's drawer has the same action as a button: **Trim** or **Burn**.

### Where the data comes from

Three free sources, all read **server-side** (the browser asks only our own server):

| Source | What we take from it |
|---|---|
| Jupiter `GET /tokens/v2/search?query={addresses}` — one call for the whole wallet | verified flag, mint and freeze authority, holder count, when the first pool opened, last-24h buys and sells |
| DexScreener `GET /token-pairs/v1/solana/{address}` | the size of the token's largest pool |
| Solana RPC `getTokenLargestAccounts` | the share of the supply in the ten largest accounts |
| Jupiter `GET /swap/v1/quote` (PAXG only) | whether about $50 of it can be sold for USDC right now |

- **Only pools paired with SOL, USDC or USDT count.** Without that rule a token can point at a pool against a
  worthless token of its own and look liquid (wrapped SOL's "main pool" once came back as a $2.3B pool against a junk
  token).
- A complete answer is kept **10 minutes** in memory, an incomplete one a minute; at most 25 tokens per request.
  A failed read shows nothing rather than a guess.
- Jupiter counts these calls in the same allowance as swaps, so the token check spaces its own calls apart and gives
  up rather than queue.
- Every drawer shows **"Data by Jupiter and DexScreener"**, linked.
- **Demo Mode** shows answers recorded on 3 December 2026 (from CoinGecko, the source at the time), so it works with
  no server at all.

Code: [`app/src/server/tokenCheck/tokenCheckService.ts`](app/src/server/tokenCheck/tokenCheckService.ts) (the calls),
[`app/src/suggestions/tokenCheck/tokenCheckRules.ts`](app/src/suggestions/tokenCheck/tokenCheckRules.ts) (the verdict),
[`app/src/components/TokenCheckDrawer.tsx`](app/src/components/TokenCheckDrawer.tsx) (the drawer).

### How Solana is used

- **Reading the wallet** — native SOL, SPL Token and Token-2022 balances over Solana RPC; every token is identified
  by its mint address, which is also what the token check asks about.
- **Trim** — swaps to USDC through Jupiter. The server prepares an unsigned transaction, the app verifies and
  simulates it, and the user signs it in their own wallet.
- **Burn and close** — the server reads the wallet's own token accounts, builds an unsigned transaction of
  `BurnChecked` + `CloseAccount` instructions (SPL Token or Token-2022), and **simulates it on mainnet**: the wallet's
  SOL must rise by exactly the accounts' rent minus the fee, and every account must be gone. The app then re-checks the
  transaction's own bytes before the wallet sees it — only those instructions, only the named tokens, rent only to the
  signing wallet. WealthSmith never signs, never holds a key, and never burns a token on its approved list.

Code: [`app/src/server/tokenCleanup/`](app/src/server/tokenCleanup/),
[`app/src/suggestions/tokenCleanup/`](app/src/suggestions/tokenCleanup/),
[`app/src/components/tokenCleanup/`](app/src/components/tokenCleanup/).

### Try it

**Live** — [app.wealthsmith.ai](https://app.wealthsmith.ai): connect a wallet, open **Portfolio → Liquid Assets**, and
click any token row. *(Or press **Try Demo Mode** on the first screen — no wallet needed.)*

**Locally, no server** — Demo Mode has three real long-tail tokens ($CAT, $AURA, Chubby) with recorded
answers, plus a placeholder address that shows the "No market data" case:

```bash
cd app
npm install
npm run dev            # http://localhost:5173 → Try Demo Mode → Portfolio
```

On page 2 of *Liquid Assets*: **$CAT** and **$AURA** (High risk), **Chubby** (Use caution), and a token no source
knows (No market data). The Smith AI rail shows the Trim and Burn suggestions for them.

**Locally, live data** — run the server (it reads the shell's environment; no key is needed):

```bash
cd app
TOKEN_CHECK_ENABLED=true npm run swap:serve-execute    # :8788

# in another terminal
curl "http://localhost:8788/api/token-check?mints=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
```

With `npm run dev` running too, a connected wallet's tokens are checked live (the dev server forwards
`/api/token-check` to `:8788`). With `SOLANA_RPC_URL` set the drawer also shows the top-10 holders' share. Burn needs `BURN_EXECUTION_ENABLED=true` and `SOLANA_RPC_URL` on the same server.

**Every screen and edge case** (development builds only):

- `http://localhost:5173/swap-walkthrough` → *Trim and Burn of uncounted tokens* — the real flows on a pretend wallet,
  server and chain: a burn that lands, one declined, a token frozen by its issuer, a Trim joined by an uncounted token…
- `http://localhost:5173/testing` → *Uncounted Tokens* — every state side by side.
- `http://localhost:5173/testing/token-check` — every token check verdict and drawer, one case at a time.

### Screenshots

*Screenshots are from Demo Mode as submitted: a sample wallet, with CoinGecko data recorded on 3 December 2026. The
drawer no longer has the trust score line, and its footer now names Jupiter and DexScreener.*

**The token check.** Each uncounted token in *Liquid Assets* carries its verdict; $CAT's drawer shows why it is High
risk, with every fact and a Burn button.

![Liquid Assets with verdict chips and $CAT's token check drawer](docs/long-tail/token-check-drawer.png)

**The suggestions.** Smith AI turns the check into actions: Trim the token that can still be sold, burn the rest.

![Smith AI suggestions: Reduce Chubby Exposure and Burn 3 Low-Value Tokens](docs/long-tail/portfolio-suggestions.png)

**Choosing what to burn**, with the SOL that comes back as the tokens are ticked.

![Select Tokens to Burn](docs/long-tail/burn-select.png)

**Review Burn** — one transaction for all of them, checked and simulated before the user approves it in their wallet.

![Review Burn](docs/long-tail/burn-review.png)

### Off switches

| Switch | Where | Off means |
|---|---|---|
| `TOKEN_CHECK_ENABLED` | server env, must be `"true"` | `/api/token-check` answers 503 and makes no outside call |
| `BURN_EXECUTION_ENABLED` | server env, must be `"true"` | `/api/burn-execute` answers 503; nothing is built |
| `TOKEN_CHECK_ENABLED` | `app/src/suggestions/tokenCheck/tokenCheckContracts.ts` | no chips, no drawers |
| `TOKEN_CLEANUP_SUGGESTIONS_ENABLED` | `app/src/suggestions/tokenCleanup/tokenCleanupContracts.ts` | no Trim/Burn of uncounted tokens |

Fixture checks for the feature: `TK-*` (token check) and `BRN-*` (Trim and Burn) in `npm test`.

---

## The idea

Most Solana portfolio tools either show you a balance table and stop, or they take custody and act for you. WealthSmith sits deliberately between the two: it does the analysis a financial advisor would do, presents one clear recommendation, and then hands the user off to the protocol to execute it themselves.

The user keeps their keys. We keep the reasoning.

**What it does**

- Connects a wallet read-only and detects live positions — native SOL, SPL and Token-2022 balances, staking, and lending positions
- Computes net contributions and portfolio value against the user's stated goal
- Tracks a **Safety Buffer** — the liquid reserve a user should hold before yield-seeking
- Generates ranked, deterministic suggestions and surfaces exactly one **Top Pick**
- Hands off to the chosen protocol with a prefilled deep link
- Explains any of the above in plain language through **Smith AI**

**What it deliberately does not do**

```
hold user funds            ask for seed phrases
control wallets            ask for private keys
move funds automatically   guarantee returns
execute anything without your approval in your own wallet
```

---

## Architecture

The core design constraint is a hard separation between the system that *decides* and the system that *explains*:

```
Suggestion Engine  →  deterministic product logic
Top Pick Logic     →  deterministic ranking, single selection
Protocol Logic     →  deterministic destination selection
Smith AI           →  explanation layer
UI                 →  renderer
```

Which enforces one rule:

> **AI explains. AI does not decide. UI renders. UI does not invent.**

Every recommendation is reproducible from inputs without a model in the loop. The LLM can describe a suggestion and answer questions about it, but it can never originate one, change a ranking, or invent a number. This is what makes the financial logic auditable — and it's why the engine is covered by fixture tests rather than prompt evaluation.

Market data (staking yields, stablecoin yields, market conditions) is fetched offline by refresh scripts and published as static cache artifacts, so the client never depends on a third-party API being up at render time.

---

## What's in this repository

This repo holds the **frontend application and the design system it's built on** — the full client, the suggestion engine, the product rules, and the component contracts. The backend API is a separate private service.

```
app/            React + TypeScript + Vite application
  src/
    suggestions/    deterministic suggestion engine + fixtures
    wallet/         read-only wallet and portfolio reads
    components/     UI components
    state/          application state
  scripts/          market-data refresh and cache publishing

rules/          product behavior rules — the source of truth
content/        approved copy and voice
components/     component contracts
patterns/       page and flow behavior
tokens/         design tokens
assets/         approved visual files
examples/       completed-state references
templates/      reusable object shapes
docs/           design system spec and engineering handoffs
```

**Source-of-truth order.** When documents conflict, `rules/` wins, then `content/`, then `components/`, then `patterns/`, then `tokens/`. Rules define behavior; everything downstream renders it. The full specification is in **[docs/design-system.md](docs/design-system.md)**.

---

## Running it locally

```bash
cd app
npm install
npm run dev
```

The app runs at `http://localhost:5173` and works out of the box in demo mode with no configuration.

**To connect a real wallet**, copy `app/.env.example` to `app/.env.local` and set a dedicated Solana RPC endpoint:

```bash
VITE_SOLANA_RPC_URL=https://your-rpc-provider/...
```

This is needed because keyless public RPC nodes serve `getBalance` but generally refuse `getParsedTokenAccountsByOwner`, so token balances won't read without one. `.env.example` documents every other variable, including which must never be `VITE_`-prefixed and why.

**Other commands**

```bash
npm test          # run the suggestion-engine fixture suite
npm run build     # typecheck and build
npm run tokens    # rebuild design tokens from source
```

---

## Scope

**Wallets:** Phantom · Solflare · Backpack

**Protocols:** Hubble · Jito · Jupiter · Kamino · Marinade · Meteora · Ondo · Orca · Raydium · Sanctum

Support is intentionally narrow. Protocols are added through the rules in [`rules/protocol-selection-rules.md`](rules/protocol-selection-rules.md), not ad hoc in the UI.

---

## Status

The design system and product rules are complete. The application implements live wallet connection, portfolio reads, the suggestion engine, Top Pick selection, protocol handoff, and Smith AI. Swaps, Trim, native SOL staking, Kamino deposits and Burn run in the app, and never without the user: each is an unsigned transaction the app checks and simulates, then the user approves and signs in their own wallet. WealthSmith never signs, never holds a key, and never moves funds on its own.

---

## License

Licensed under the [Apache License 2.0](LICENSE).
