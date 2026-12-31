/** The Portfolio page and the Vetting page for someone who holds PAXG, or another gold token (/testing/gold). */
import { useEffect } from "react";
import { PORT_DEPLOYMENT_TITLE } from "../../state/approvedCopy";
import { withGoldClass } from "../../wallet/goldClass";
import { sanitizeTokenListing } from "../../wallet/tokenListings";
import type { WalletPosition } from "../../wallet/walletPosition";
import { splitCountedPositions } from "../../wallet/verifiedTokenIdentity";
import SupportPage from "../SupportPage";
import VettingPage from "../VettingPage";
import type { GoldCase } from "./goldCase";
import { goldPortfolio, paxgRow, PAXG_CHECK, type GoldPortfolioSetup } from "./GoldPortfolioStage";
import { NO_GOLD_GOAL } from "./GoldRailStage";

/** The page opens at the Liquid Assets table. */
const AT_TABLE = { scrollTo: PORT_DEPLOYMENT_TITLE };
const HELD = { solUsd: 16470, usdcUsd: 9450, paxg: 0.3 };
const page = (s: Partial<GoldPortfolioSetup> = {}) => () => goldPortfolio({ wallet: HELD, ...s });

/** The logos Jupiter lists for these tokens (read 2026-12-28), as its answer carries them in the app. The made-up PAXG has none. */
const LISTED_ICONS: Record<string, string> = {
  GLDx: "https://static.datapi.jup.ag/token-icons/4b57f2ddf52a0b96ed41fa9678f5540a6f08ca0aa81e735a884c8106e7ea8add.webp",
  XAUt0: "https://static.datapi.jup.ag/token-icons/a6a1454064e64f34824eec710948bb1fcc62b962b81fdae7804d08c55b6038bf.webp",
  JLP: "https://static.datapi.jup.ag/token-icons/440e487b2a189574be366562c5ec3a60fdcbaf1fb00dd26b26cddaa641a0a74a.webp",
};
/** A token outside our own list, named by the app's own reading of Jupiter's answer (which refuses the ticker PAXG on another mint). */
const outside = (symbol: string, name: string, mint: string, uiAmount: number, valueUsd: number | null, tags: string[] = []): WalletPosition => {
  const listing = withGoldClass(true, () => sanitizeTokenListing({ id: mint, isVerified: valueUsd != null || symbol === "PAXG", symbol, name, tags, icon: LISTED_ICONS[symbol] }, mint));
  return { id: `gold-${symbol}`, source: "wallet", type: "token", symbol: `${mint.slice(0, 4)}…${mint.slice(-4)}`, name: "Unknown token", mint, amount: String(Math.round(uiAmount * 1e6)), uiAmount, decimals: 6, priceUsd: valueUsd == null ? null : valueUsd / uiAmount, valueUsd, detection: "direct_wallet_balance", apy: null, ...(listing ? { listing } : {}) };
};
export const GLDX = outside("GLDx", "Gold xStock", "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re", 3, 1080);
const XAUT0 = outside("XAUt0", "Tether Gold", "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P", 0.3, 1080);
const FAKE_MINT = "FakeGo1dTokenMadeUpForThisPage1111111111Fake";
/** Priced at $36,000 by its maker, and "verified" as PAXG: both are refused. */
const FAKE = splitCountedPositions([{ ...outside("PAXG", "PAX Gold", FAKE_MINT, 10, 36_000) }]).leftOut;
const known = (symbol: string, name: string, mint: string, decimals: number, priceUsd: number, usd: number, iconFile = `${symbol.toLowerCase()}.svg`): WalletPosition => ({ id: `gold-${symbol}`, source: "wallet", type: "token", symbol, name, icon: `assets/icons/token/${iconFile}`, mint, amount: String(Math.round((usd / priceUsd) * 10 ** decimals)), uiAmount: usd / priceUsd, decimals, priceUsd, valueUsd: usd, detection: "direct_wallet_balance", apy: null });
const MANY = [
  known("BONK", "Bonk", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", 5, 0.00001, 5000),
  known("WIF", "dogwifhat", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", 6, 0.5, 2500, "wif.png"),
  known("JUP", "Jupiter", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", 6, 0.2, 2400),
  outside("JLP", "Jupiter Perps", "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", 500, 2300),
];
const many = (paxg: number) => page({ wallet: { solUsd: 9000, usdcUsd: 9450, paxg, others: MANY } });

/** The page's own function, called inside the scope, so it lists PAXG as it does while gold is switched on. */
function VettingInScope() {
  return withGoldClass(true, () => VettingPage({ mode: "connected", onNavigate: () => {}, onDisconnect: () => {} }));
}
/** The Vetting page with this already typed in its search field and, if asked, the first row's details open. */
function VettingSearched({ text, openFirst }: { text: string; openFirst?: boolean }) {
  useEffect(() => {
    const field = document.querySelector<HTMLInputElement>(".gold-testing__screen input");
    if (!field) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    if (!openFirst) return;
    const timer = setTimeout(() => document.querySelector<HTMLElement>(".gold-testing__screen .vetting-scores-table__row")?.click(), 100);
    return () => clearTimeout(timer);
  }, [text, openFirst]);
  return <VettingInScope />;
}

/** The Support page inside the scope, with the answer on vetting found and opened. */
function SupportInScope() {
  return withGoldClass(true, () => SupportPage({ mode: "connected", pushToast: () => {}, onNavigate: () => {}, onDisconnect: () => {} }));
}
function SupportVettingAnswer() {
  useEffect(() => {
    const timer = setTimeout(() => {
      const header = [...document.querySelectorAll<HTMLButtonElement>(".gold-testing__screen button[aria-expanded]")].find((b) => b.textContent?.includes("How are yield protocols"));
      if (header?.getAttribute("aria-expanded") === "false") header.click();
      header?.scrollIntoView({ block: "center" });
    }, 100);
    return () => clearTimeout(timer);
  }, []);
  return <SupportInScope />;
}

// ── A token with no price (owner, 2026-12-30: "As you recommend"). For every user, so RWA is off in these cases. ──
/**
 * A staked-SOL token as the wallet read names it from Sanctum's list (not one of the app's own). `usd` null: no price arrived
 * for it — and, unless `priceReadFailed`, every price source answered and none had one (`noPriceConfirmed`, the mark the
 * wallet read puts on such a row). `priceReadFailed`: a price call failed on this read, so nothing is known and the row
 * carries no mark (UNPRICED_ASSET_RECORD.narrowedAfterReview).
 */
const listToken = (symbol: string, name: string, mint: string, tokens: number, usd: number | null, priceReadFailed = false): WalletPosition => ({
  id: `gold-${symbol}`, source: "sanctum", type: "lst", symbol, name, mint, lstProgram: "Spl", amount: String(Math.round(tokens * 1e9)), uiAmount: tokens, decimals: 9,
  detection: "recognized_lst_mint", priceUsd: usd == null ? null : usd / tokens, valueUsd: usd, apy: null, ...(usd == null && !priceReadFailed ? { noPriceConfirmed: true } : {}),
} as WalletPosition);
/** The wallet read of these rows, split as the app splits it: what counts, the tokens we couldn't verify, and the staking tokens with no price. */
const NO_PRICE_READ = splitCountedPositions([listToken("BNSOL", "Binance Staked SOL", "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", 12, null), outside("MOON", "Moon Token", "MoonTokenMadeUpForThisPage11111111111111Moon", 5000, null)]);
const PRICED_READ = splitCountedPositions([listToken("BNSOL", "Binance Staked SOL", "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", 12, 2400)]);
/** The same token on a read whose price call failed: it is not known to have no price, so it stays counted. */
const PRICE_FAILED_READ = splitCountedPositions([listToken("BNSOL", "Binance Staked SOL", "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", 12, null, true)]);
/** The app's own tokens, with no price on this read: they stay counted. */
const JITOSOL_NO_PRICE = { id: "gold-JitoSOL", source: "jito", type: "lst", symbol: "JitoSOL", name: "Jito Staked SOL", icon: "assets/icons/token/jitosol.svg", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", protocol: "Jito", amount: "20000000000", uiAmount: 20, decimals: 9, detection: "recognized_lst_mint", priceUsd: null, valueUsd: null, apy: null } as unknown as WalletPosition;
const JUP_NO_PRICE: WalletPosition = { ...known("JUP", "Jupiter", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", 6, 0.2, 2400), priceUsd: null, valueUsd: null };
const MUCH_SOL = { solUsd: 26000, usdcUsd: 4000 };
const NO_PRICE_CASES: GoldCase[] = [
  { key: "port-list-token-no-price", title: "A staking token with no price: left out, nothing is blocked",
    setup: "RWA is off. SOL $26,000, USDC $4,000 and 12 BNSOL, a staked-SOL token from Sanctum's list that is not one of ours. Both price sources answered and neither has a price for it. Until 2026-12-30 this greyed the Rebalance card for as long as the token was held.",
    look: ["Both charts show $30,000: BNSOL is not in the totals.", "The Rebalance card on the right is active and sized on the $30,000: \"Swap $6,950 of excess SOL to USDC\".", "Scroll down to Staked Assets: the total is $0. BNSOL is listed with 12 and \"—\" for its value.", "Under the title: \"1 token without a price isn’t included in your totals.\"", "Press the More button of the BNSOL row: Add and Convert to SOL are still there. (Add is greyed on this page, as for any list token whose pool was not checked.)", "No Sell or Burn card is suggested for it."],
    render: page({ goal: NO_GOLD_GOAL, wallet: MUCH_SOL, unpriced: NO_PRICE_READ.unpriced }) },
  { key: "port-list-token-priced", title: "The same token once it has a price: counted again",
    setup: "The same wallet on a read that prices BNSOL: 12 BNSOL, $2,400.",
    look: ["Both charts show $32,400.", "Staked Assets: $2,400, and the sentence about a token without a price is gone.", "The suggestions are worked out with it again; its own \"Convert BNSOL to SOL\" card is back."],
    render: page({ goal: NO_GOLD_GOAL, wallet: { ...MUCH_SOL, others: PRICED_READ.counted }, unpriced: PRICED_READ.unpriced }) },
  { key: "port-list-token-price-failed", title: "The same token when a price source failed: counted, the grey card names it (proposed, not yet confirmed)",
    setup: "The same wallet on a read where one of the two price sources did not answer. BNSOL has no value on this read, but nobody can say it has no price: it may be worth a lot. Proposed by the builder after review; the owner has not confirmed it.",
    look: ["The Rebalance card is grey: \"Your allocation may be off target. We’ll suggest what to swap once all your assets have a price.\" and, in bold under it, \"Swap between crypto and stablecoins\". The second sentence and the bold line are new since 2026-12-31.", "Hover its Review button: \"BNSOL has no price right now, so we can’t measure your portfolio to size this swap.\"", "Both charts show \"—\" in place of a total.", "Staked Assets lists BNSOL with \"—\" and has no sentence about a token without a price.", "This is what the app showed before 2026-12-30, but for the name on the button and, since 2026-12-31, the card's second sentence and bold line."],
    render: page({ goal: NO_GOLD_GOAL, wallet: { ...MUCH_SOL, others: PRICE_FAILED_READ.counted }, unpriced: PRICE_FAILED_READ.unpriced }) },
  { key: "port-both-left-out", title: "Two kinds of tokens that are not counted",
    setup: "The wallet with BNSOL and no price, and also a token nobody has verified.",
    look: ["Liquid Assets: \"1 token we couldn’t verify isn’t included in your totals.\" The unverified token is its last row.", "Staked Assets: \"1 token without a price isn’t included in your totals.\" BNSOL is its only row.", "Each sentence is in the card that lists its token. Neither token is in the other card."],
    render: page({ goal: NO_GOLD_GOAL, wallet: MUCH_SOL, unpriced: NO_PRICE_READ.unpriced, leftOut: { positions: NO_PRICE_READ.leftOut, dispositions: new Map() }, ...AT_TABLE }) },
  { key: "port-own-token-no-price", title: "One of our own tokens has no price: the grey card names it",
    setup: "RWA is off. SOL $26,000, USDC $4,000 and 20 JitoSOL, whose price did not arrive on this read. JitoSOL is one of our own tokens, so it stays counted, as before.",
    look: ["The Rebalance card is grey: \"Your allocation may be off target. We’ll suggest what to swap once all your assets have a price.\" and, in bold under it, \"Swap between crypto and stablecoins\". The second sentence and the bold line are new since 2026-12-31.", "Hover its Review button: \"JitoSOL has no price right now, so we can’t measure your portfolio to size this swap.\" Before, it said \"Some of your assets have no price right now, so we can’t size this swap.\"", "Both charts show \"—\" in place of a total, as before."],
    render: page({ goal: NO_GOLD_GOAL, wallet: { ...MUCH_SOL, others: [JITOSOL_NO_PRICE] } }) },
  { key: "port-own-tokens-no-price", title: "Several assets have no price",
    setup: "The same wallet, with JitoSOL and JUP both without a price, and BNSOL without one too.",
    look: ["The grey Rebalance card reads \"Your allocation may be off target. We’ll suggest what to swap once all your assets have a price.\" and, in bold under it, \"Swap between crypto and stablecoins\". The second sentence and the bold line are new since 2026-12-31.", "Hover the grey Rebalance card's Review button: \"JitoSOL and 1 more have no price right now, so we can’t measure your portfolio to size this swap.\"", "The first asset with no price is named, in the order the wallet lists them. BNSOL is not one of the \"1 more\": it is left out of the totals and holds nothing back."],
    render: page({ goal: NO_GOLD_GOAL, wallet: { ...MUCH_SOL, others: [JITOSOL_NO_PRICE, JUP_NO_PRICE] }, unpriced: NO_PRICE_READ.unpriced }) },
];

export const PORTFOLIO_CASES: GoldCase[] = [
  { key: "port-normal", title: "Portfolio with PAXG",
    setup: "$27,000 in all: SOL, USDC and 0.3 PAXG ($1,080). It looks the same with RWA on or off.",
    look: ["Balance Overview has three parts: Crypto 61%, Stables 35%, RWA 4%.", "Asset Allocation shows PAXG 4% in the same light purple.", "Scroll down to Liquid Assets: 0.3 PAXG, $1,080. The row has no Buy or Sell.", "The 24h Change figures are made up, on every page of this group."],
    render: page() },
  { key: "port-check", title: "Token check for PAXG, nothing to warn about",
    setup: "The PAXG row was pressed. All the figures in the drawer are made up.",
    look: ["\"PAX Gold\" with the green chip \"Verified token\".", "\"New supply\" says \"Issuer can add\", and \"Freezing\" says \"Issuer can freeze\". Both have the note \"Normal for stablecoins and tokenized assets.\"", "There is no Sell or Buy button in the drawer."],
    render: page({ openRow: "PAXG" }) },
  { key: "port-check-caution", title: "Token check for PAXG with its real figures",
    setup: "Public figures of December 28: 93% of the supply with the top 10 holders. Another token over 50% would get \"Use caution\".",
    look: ["Only the green \"Verified token\" chip, no \"Use caution\". PAXG is judged like a stablecoin.", "\"Top 10 holders\" still says 93% of supply, without an orange dot.", "The PAXG row in the table has no chip."],
    steps: ["Close the drawer and scroll down to the PAXG row."],
    render: page({ openRow: "PAXG", paxgCheck: { liquidityUsd: 100_093, top10Pct: 93.17, holderCount: 1870, buys24h: 623, sells24h: 620 } }) },
  { key: "port-check-caution-all", title: "Token check for PAXG: weak figures, still no caution",
    setup: "The same drawer with every figure that would give another token \"Use caution\".",
    look: ["No \"Use caution\" chip and no orange dots.", "There is no \"Main pool\" line: PAXG is not judged by it.", "The other figures and their notes still show: \"Top 10 holders\" 62% of supply, \"Last 24h\" 120 buys · 310 sells", "There is no trust score line. The footer says \"Data by Jupiter and DexScreener\"."],
    render: page({ openRow: "PAXG", paxgCheck: { liquidityUsd: 46_000, top10Pct: 62, buys24h: 120, sells24h: 310 } }) },
  { key: "port-check-high-risk", title: "Token check for PAXG: no verified mark at Jupiter",
    setup: "The same drawer if Jupiter stops marking PAXG as verified. Our own list still says it is.",
    look: ["Only the green \"Verified token\" chip, no \"High risk\".", "\"New supply\" still says \"Issuer can add\", and \"Freezing\" says \"Issuer can freeze\"."],
    render: page({ openRow: "PAXG", paxgCheck: { verified: false } }) },
  { key: "port-check-cant-sell", title: "Token check for PAXG: Can't sell",
    setup: "The same drawer when our test sale of about $50 of PAXG for USDC finds no route at Jupiter.",
    look: ["Only the red \"Can't sell\" chip in the drawer. The green \"Verified token\" is not shown beside it.", "No sentence under the chip. Hover the chip: \"We found no way to sell this token right now.\"", "The first line is \"Selling\", with \"Not possible now\" and \"Jupiter found no route to sell it for USDC.\"", "The PAXG row in the table has the \"Can't sell\" chip too."],
    render: page({ openRow: "PAXG", paxgCheck: { honeypot: true } }) },
  { key: "port-check-no-data", title: "Token check for PAXG: No market data",
    setup: "The same drawer if neither Jupiter nor DexScreener knows PAXG.",
    look: ["Two chips: \"No market data\" and \"Verified token\".", "No sentence under the chips. Hover \"No market data\": \"We found no market for this token, so there is nothing to check it against.\"", "The line \"Market data\" says \"None\" with \"No exchange we check lists this token.\"", "The row still counts: $1,080."],
    render: page({ openRow: "PAXG", paxgCheck: { found: false } }) },
  { key: "port-no-check", title: "Token check for PAXG: it could not be loaded",
    setup: "The token check did not come back for PAXG. The PAXG row still opens.",
    look: ["Only the green \"Verified token\" chip. No \"No market data\" chip.", "\"We couldn’t load this token’s market data right now.\" and a Try Again button. There are no fact lines.", "The PAXG row in the table has no chip."],
    render: page({ openRow: "PAXG", paxgCheck: null }) },
  { key: "port-unpriced", title: "PAXG has no price",
    setup: "0.3 PAXG is held, but its price did not arrive.",
    look: ["Both charts show \"—\" in place of a total, and Balance Overview has no RWA part.", "Point at either \"—\": \"We couldn’t price your PAXG, so your total isn’t shown.\"", "Liquid Assets shows $25,920, the sum of the rows that have a price, with \"Excludes positions without a sourced price.\"", "The PAXG row says \"Current value could not be verified\", with 0.3 PAXG and no value."],
    render: page({ wallet: { ...HELD, paxgPriced: false } }) },
  { key: "port-tiny", title: "A very small amount of PAXG",
    setup: "0.0001 PAXG, worth 36 cents.",
    look: ["The PAXG row, last in Liquid Assets, says \"<0.01 PAXG\" and \"<$1\".", "Scroll up: the charts show \"<1%\", for RWA and for PAXG. Point at the PAXG part: \"<$1\"."],
    render: page({ wallet: { solUsd: 16470, usdcUsd: 10530, paxg: 0.0001 }, ...AT_TABLE }) },
  { key: "port-many-other", title: "Many tokens, PAXG inside Other",
    setup: "Seven tokens. PAXG is the smallest: $720 of $31,370.",
    look: ["Balance Overview: RWA 2%.", "Asset Allocation has no PAXG of its own. Point at the gray \"Other\" 2%: the box lists PAXG.", "In Liquid Assets, PAXG is on page 2."],
    steps: ["Scroll down and press 2 under the table."],
    render: many(0.2) },
  { key: "port-many-hidden", title: "Many tokens, a very small \"Other\"",
    setup: "The same wallet with less PAXG: $360 of $31,010.",
    look: ["Both charts show $31,010. Balance Overview: RWA 1%.", "Asset Allocation has \"Other\" 1%. Point at the gray part: the box lists PAXG.", "No other token is light purple: that color means RWA.", "In Liquid Assets, PAXG is on page 2."],
    steps: ["Scroll down and press 2 under the table."],
    render: many(0.1) },
  { key: "port-frozen", title: "PAXG is frozen by its issuer",
    setup: "0.3 PAXG that the issuer has frozen: it cannot be sold or sent.",
    look: ["The PAXG row has the note \"Frozen by its issuer\".", "The amount and the value still show and still count: RWA 4%, 0.3 PAXG, $1,080."],
    render: page({ wallet: { solUsd: 16470, usdcUsd: 9450, others: [paxgRow(0.3, "frozen")] }, ...AT_TABLE }) },
  { key: "port-move-unknown", title: "PAXG: not known if it can be moved",
    setup: "0.3 PAXG, but the app could not find out whether it can be sent or sold.",
    look: ["The PAXG row has the note \"Transferability could not be verified\".", "The amount and the value still show and still count."],
    render: page({ wallet: { solUsd: 16470, usdcUsd: 9450, others: [paxgRow(0.3, "hook_unresolved")] }, ...AT_TABLE }) },
  { key: "port-only-paxg", title: "The wallet holds only PAXG",
    setup: "1 PAXG ($3,600) and nothing else.",
    look: ["Balance Overview: one full circle, RWA 100%. Crypto and Stables are only in the list beside it.", "Asset Allocation: PAXG 100%.", "The only card is \"Top Up Your Safety Buffer\". No sale of PAXG is suggested."],
    render: page({ wallet: { solUsd: 0, usdcUsd: 0, paxg: 1 } }) },
  { key: "port-only-unpriced", title: "Only PAXG, and it has no price",
    setup: "1 PAXG and nothing else, and its price did not arrive.",
    look: ["Both charts show a grey ring with \"—\", and no sentence under it. An empty wallet still shows $0 and its sentences.", "The PAXG row is still there: 1 PAXG, \"Current value could not be verified\".", "Point at any \"—\" in place of a total: \"We couldn’t price your PAXG, so your total isn’t shown.\""],
    render: page({ wallet: { solUsd: 0, usdcUsd: 0, paxg: 1, paxgPriced: false } }) },
  { key: "port-gldx", title: "Another gold token: GLDx",
    setup: "No PAXG. The wallet holds $1,080 of GLDx, a verified token for a gold fund. XAUt0 (Tether Gold) works the same way.",
    look: ["GLDx counts as RWA: Crypto 61%, Stables 35%, RWA 4%.", "The row says 3 GLDx, $1,080.", "The monthly investment has no PAXG part: GLDx already fills the 4% target."],
    render: page({ wallet: { solUsd: 16470, usdcUsd: 9450, others: [GLDX] } }) },
  { key: "port-three-golds", title: "PAXG, GLDx and XAUt0 together",
    setup: "Three gold tokens, $1,080 each.",
    look: ["RWA is 11%: all three are in it. Crypto is only the SOL, 56%.", "In the second chart each has its own part, and only PAXG is light purple.", "RWA is over 10%, so a card suggests selling the $1,080 of PAXG. GLDx and XAUt0 are never sold."],
    render: page({ wallet: { ...HELD, others: [GLDX, XAUT0] } }) },
  { key: "port-fake", title: "A fake PAXG next to the real one",
    setup: "A second token calls itself PAXG and claims to be worth $36,000. The app refuses the name and the value.",
    look: ["The fake is the last row: \"Fake…Fake\", a piece of its address, with no value.", "Above the table: \"1 token we couldn’t verify isn’t included in your totals.\"", "The total stays $27,000, and RWA stays 4%.", "The last card in the panel offers to remove it: \"Burn 1 Low-Value Token\"."],
    steps: ["Press the row of the fake token. Its drawer has a \"Burn\" button.", "Press Burn to see the review. The button that goes on is not there, because no wallet is connected on this page."],
    render: page({ ...AT_TABLE, leftOut: { positions: FAKE, dispositions: new Map([[FAKE_MINT, { kind: "burn", reason: "no_route", valueUsd: null }]]) }, checks: [{ ...PAXG_CHECK, mint: FAKE_MINT, found: false, symbol: null, name: null, observedAt: new Date(0).toISOString() }] }) },
  { key: "port-loading", title: "Portfolio while it is loading",
    setup: "The wallet is still being read.",
    look: ["Gray shapes in place of both charts and the table.", "Each chart has two gray dots beside it, so the third one, RWA, appears only when the data arrives.", "The panel says \"Preparing your personalized suggestions\"."],
    render: page({ loading: true }) },
  { key: "port-vetting", title: "Vetting page: PAXG in the list",
    setup: "The Vetting page with \"PAXG\" typed in the search. The entry appears only while gold is switched on.",
    look: ["One row: Paxos, \"PAXG tokenized gold\", Dec 28, 2026, score 4.80 in amber.", "Clear the search and go to page 2: it is in its alphabetical place, between Orca and Raydium."],
    steps: ["Press the row to see its details."],
    render: () => <VettingSearched text="PAXG" /> },
  { key: "port-vetting-details", title: "Vetting page: PAXG details",
    setup: "The PAXG row was pressed. The facts are real: keys, pools and prices were read on Dec 28, 2026, KPMG's November report the same day, the code audits and the price history on Dec 22. You approved the text and the scores.",
    look: ["Your text, in three short paragraphs.", "It says the score, 4.80, is below the usual threshold of 7, and why.", "Six parts instead of the usual twelve: Backing 8, Keys 3, Selling 5, Price tracking 3, Code 3, Record 4."],
    steps: ["Press each part to read \"Why this score\" and \"What holds it back\"."],
    render: () => <VettingSearched text="PAXG" openFirst /> },
  { key: "port-check-high-risk-pool", title: "Token check for PAXG: an almost empty pool changes nothing",
    setup: "The same drawer if the main PAXG pool we can see held only $900. For another token that is \"High risk\". PAXG is no longer judged by this figure (your decision of December 29): our free source misses its largest pool.",
    look: ["Only the green \"Verified token\" chip, no \"High risk\".", "There is no \"Main pool\" line at all.", "The PAXG row in the table has no chip."],
    render: page({ openRow: "PAXG", paxgCheck: { liquidityUsd: 900 } }) },
  { key: "port-checks-fail", title: "Token check could not be loaded for any token",
    setup: "The server does not answer the token check. The wallet itself was read.",
    look: ["Every row still opens: SOL, USDC and PAXG.", "Each drawer says \"We couldn’t load this token’s market data right now.\" with a Try Again button, and no fact lines.", "No row in the table has a chip."],
    steps: ["Close the drawer, then press the SOL and PAXG rows."],
    render: page({ openRow: "USDC", checksFail: true }) },
  { key: "port-support-vetting", title: "Support answer about vetting",
    setup: "The Support page, with \"How are yield protocols (staking/vaults) vetted?\" open. This text shows only while gold is switched on.",
    look: ["The third paragraph now ends with \"unless the Vetting page explains why we made an exception.\""],
    render: () => <SupportVettingAnswer /> },
  ...NO_PRICE_CASES,
];
