/**
 * Every token check case of /testing/token-check, in the order to go through them (Ashot, 2026-12-29, after the check moved
 * from CoinGecko's paid data to Jupiter, DexScreener and our own RPC). Texts here are for the reviewer, never product copy.
 *
 * The screen is the real Portfolio page (GoldPortfolioStage). What our server would answer about each token is given by the
 * case — figures are made up unless a case says they were read live.
 */
import { PORT_DEPLOYMENT_TITLE } from "../../state/approvedCopy";
import type { TokenCheckFacts } from "../../suggestions/tokenCheck/tokenCheckContracts";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { GoldCase, GoldCaseGroup } from "./goldCase";
import { goldPortfolio, type GoldPortfolioSetup } from "./GoldPortfolioStage";

const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
/** Made-up addresses of tokens the app does not count. Each starts differently: the row is named by its first and last four letters. */
const NEWC = "NewCoinMadeUpForThisPage11111111111111111New";
const DEAD = "DeadCoinMadeUpForThisPage1111111111111111Dead";
const MINT = "MintCoinMadeUpForThisPage1111111111111111Mint";
const NONE = "NoneCoinMadeUpForThisPage1111111111111111None";
const CURV = "CurveCoinMadeUpForThisPage111111111111111Curv";

const known = (symbol: string, name: string, mint: string, decimals: number, priceUsd: number, usd: number, iconFile = `${symbol.toLowerCase()}.svg`): WalletPosition =>
  ({ id: `tc-${symbol}`, source: "wallet", type: "token", symbol, name, icon: `assets/icons/token/${iconFile}`, mint, amount: String(Math.round((usd / priceUsd) * 10 ** decimals)), uiAmount: usd / priceUsd, decimals, priceUsd, valueUsd: usd, detection: "direct_wallet_balance", apy: null }) as WalletPosition;
const uncounted = (mint: string, uiAmount: number): WalletPosition =>
  ({ id: `tc-${mint.slice(0, 4)}`, source: "wallet", type: "token", symbol: `${mint.slice(0, 4)}…${mint.slice(-4)}`, name: "Unknown token", mint, amount: String(Math.round(uiAmount * 1e6)), uiAmount, decimals: 6 }) as WalletPosition;
const rowOf = (mint: string): string => `${mint.slice(0, 4)}…${mint.slice(-4)}`;

const COUNTED = [known("BONK", "Bonk", BONK, 5, 0.00001, 5000), known("WIF", "dogwifhat", WIF, 6, 0.5, 2500, "wif.png"), known("JUP", "Jupiter", JUP, 6, 0.2, 2400)];
const WALLET = { solUsd: 9000, usdcUsd: 6000, others: COUNTED };
const AT_TABLE = { scrollTo: PORT_DEPLOYMENT_TITLE };

/** A healthy, verified token: nothing to warn about. A case changes the figures it is about. */
const facts = (mint: string, o: Partial<TokenCheckFacts> = {}): TokenCheckFacts => ({
  mint, found: true, symbol: null, name: null, trustScore: null, verified: true, mintAuthority: "revoked", freezeAuthority: "revoked", honeypot: null,
  holderCount: 1_018_986, top10Pct: 40.47, liquidityUsd: 208_000, firstTradedAt: "2023-05-11T17:09:10.000Z", volume24hUsd: 1_200_000, buys24h: 27_131, sells24h: 27_899,
  observedAt: new Date().toISOString(), ...o,
});
const daysAgo = (n: number): string => new Date(Date.now() - n * 86_400_000).toISOString();
/** SOL, USDC and USDT as our server answered on December 29 (read live that day). */
const sol = (): TokenCheckFacts => ({ ...facts(WSOL, { symbol: "SOL", name: "Wrapped SOL", holderCount: 3_820_662, top10Pct: null, liquidityUsd: null }), coin: { rank: null, marketCapUsd: 35_900_000_000, volume24hUsd: null, priceUsd: 60.2, high24hUsd: null, low24hUsd: null, circulatingSupply: 596_700_000, totalSupply: 640_000_000 } });
const usdc = (o: Partial<TokenCheckFacts> = {}): TokenCheckFacts => facts(USDC, { symbol: "USDC", name: "USD Coin", mintAuthority: "active", freezeAuthority: "active", holderCount: 5_248_202, top10Pct: null, liquidityUsd: 1_800_000, buys24h: 2_837_234, sells24h: 3_073_643, ...o });
const everyday = (): TokenCheckFacts[] => [sol(), usdc(), facts(BONK, { symbol: "Bonk" }), facts(WIF, { symbol: "WIF", holderCount: 240_000, top10Pct: 31, liquidityUsd: 1_100_000 }), facts(JUP, { symbol: "JUP", holderCount: 833_623, top10Pct: 22, liquidityUsd: 1_400_000 })];

/** The page for one wallet; `checks` are built when the frame opens, so "2 days ago" is counted from then. */
const show = (s: () => Partial<GoldPortfolioSetup> & { checks?: TokenCheckFacts[] }) => () => {
  const { checks = [], ...rest } = s();
  return goldPortfolio({ wallet: WALLET, paxgCheck: null, ...rest, checks: [...everyday(), ...checks] });
};
/** SOL and USDC only, so the uncounted token's row is on the table's first page. */
const SMALL = { solUsd: 9000, usdcUsd: 6000 };
const junk = (mint: string, kind: "burn" | "none" = "burn"): Pick<GoldPortfolioSetup, "leftOut" | "wallet"> =>
  ({ wallet: SMALL, leftOut: { positions: [uncounted(mint, 250_000)], dispositions: new Map(kind === "burn" ? [[mint, { kind: "burn", reason: "no_route", valueUsd: null }]] : []) } });

const ORDINARY: GoldCase[] = [
  { key: "tc-table", title: "The table: which rows get a chip",
    setup: "A wallet with SOL, USDC, BONK, WIF and JUP. BONK is healthy, WIF has a small pool, JUP has 64% of its supply in ten accounts.",
    look: ["BONK has no chip.", "WIF has the orange \"Use caution\" chip.", "JUP has no chip: it is never warned about for its holders (your decision of December 29).", "SOL and USDC never have a chip.", "Every row opens a drawer when pressed."],
    steps: ["Press each row in turn."],
    render: show(() => ({ ...AT_TABLE, checks: [facts(WIF, { symbol: "WIF", liquidityUsd: 12_200 }), facts(JUP, { symbol: "JUP", top10Pct: 64.2, holderCount: 833_623 })] })) },
  { key: "tc-clean", title: "Nothing to warn about",
    setup: "BONK as our server answered on December 29: both authorities given up, a $208k main pool, 40% with the top ten accounts.",
    look: ["Only the green \"Verified token\" chip. There is no sentence under it.", "Five lines: \"New supply\" Locked, \"Freezing\" Not possible, \"Main pool\" $208k, \"Top 10 holders\" 40% of supply with \"1,018,986 holders in all.\", \"Last 24h\" 27,131 buys · 27,899 sells.", "There is no \"trust score\" line any more.", "The footer says \"Data by Jupiter and DexScreener\". Both names are links."],
    render: show(() => ({ openRow: "BONK" })) },
  { key: "tc-caution-holders", title: "Use caution: top 10 holders over 50%",
    setup: "WIF if 64% of its supply sat in its ten largest accounts. This figure now comes from our own connection to the chain.",
    look: ["The orange \"Use caution\" chip beside \"Verified token\".", "\"Nothing here is a hard stop, but some of it is worth knowing before you add more.\"", "The first line is \"Top 10 holders\" 64% of supply, with an orange dot."],
    render: show(() => ({ openRow: "WIF", checks: [facts(WIF, { symbol: "WIF", top10Pct: 64.2, holderCount: 240_000, liquidityUsd: 1_100_000 })] })) },
  { key: "tc-jup", title: "JUP: 64% with ten accounts, no warning",
    setup: "JUP as read on December 29. Most of that 64% is Jupiter's own treasury, team and staking accounts. Your decision that day: JUP, and only JUP, is not warned about for this.",
    look: ["Only \"Verified token\". No \"Use caution\", on the row either.", "\"Top 10 holders\" still says 64% of supply with \"833,623 holders in all.\", with a blue dot instead of an orange one."],
    render: show(() => ({ openRow: "JUP", checks: [facts(JUP, { symbol: "JUP", top10Pct: 64.2, holderCount: 833_623, liquidityUsd: 1_400_000, buys24h: 30_864, sells24h: 30_197 })] })) },
  { key: "tc-jup-pool", title: "JUP still gets its other warnings",
    setup: "JUP if its main pool fell to $12,000.",
    look: ["\"Use caution\", for the pool: \"Main pool\" $12k with \"A larger sale could move the price.\"", "\"Top 10 holders\" 64% still has a blue dot."],
    render: show(() => ({ openRow: "JUP", checks: [facts(JUP, { symbol: "JUP", top10Pct: 64.2, holderCount: 833_623, liquidityUsd: 12_000 })] })) },
  { key: "tc-caution-pool", title: "Use caution: main pool under $50,000",
    setup: "WIF with a main pool of $12,200.",
    look: ["\"Use caution\".", "The first line is \"Main pool\" $12k with \"A larger sale could move the price.\""],
    render: show(() => ({ openRow: "WIF", checks: [facts(WIF, { symbol: "WIF", liquidityUsd: 12_200 })] })) },
  { key: "tc-caution-selling", title: "Use caution: mostly selling",
    setup: "WIF on a day with 120 buys and 310 sells. Sells over twice the buys, with at least 20 trades, give the warning.",
    look: ["\"Use caution\".", "The first line is \"Last 24h\", with an orange dot: a green rising icon with \"120 buys\" and a red falling icon with \"310 sells\".", "There is no \"Mostly selling.\" note."],
    render: show(() => ({ openRow: "WIF", checks: [facts(WIF, { symbol: "WIF", liquidityUsd: 1_100_000, top10Pct: 31, buys24h: 120, sells24h: 310 })] })) },
  { key: "tc-few-trades", title: "A quiet day is not \"mostly selling\"",
    setup: "WIF with 2 buys and 15 sells. Fewer than 20 trades never count.",
    look: ["Only \"Verified token\", no \"Use caution\".", "\"Last 24h\": 2 buys in green, 15 sells in red, with a green dot."],
    render: show(() => ({ openRow: "WIF", checks: [facts(WIF, { symbol: "WIF", liquidityUsd: 1_100_000, top10Pct: 31, buys24h: 2, sells24h: 15 })] })) },
  { key: "tc-high-pool", title: "High risk: main pool under $1,000",
    setup: "WIF with a main pool of $618.",
    look: ["Only the red \"High risk\" chip. The green \"Verified token\" is not shown beside red.", "\"Something about this token can work against the people who hold it. See why below.\"", "The first line is \"Main pool\" $618 with \"Almost any sale moves the price.\"", "The WIF row in the table has the \"High risk\" chip too."],
    render: show(() => ({ openRow: "WIF", checks: [facts(WIF, { symbol: "WIF", liquidityUsd: 618 })] })) },
  { key: "tc-old-score", title: "No trust score: a token it used to flag",
    setup: "A token that had \"Use caution\" only because CoinGecko's trust score was 42 out of 100. Everything else about it is fine. The score no longer exists, so the warning is gone.",
    look: ["Only \"Verified token\". No \"Use caution\" and no score line."],
    render: show(() => ({ openRow: "WIF", checks: [facts(WIF, { symbol: "WIF", holderCount: 240_000, top10Pct: 31, liquidityUsd: 1_100_000 })] })) },
];

const UNCOUNTED: GoldCase[] = [
  { key: "tc-new", title: "A token two days old",
    setup: "A token the app does not count, first traded two days ago. Under seven days gives \"Use caution\". The date is now the opening of its first pool, as Jupiter records it.",
    look: ["The row is under \"not included in totals\" and has the orange chip.", "The drawer has no \"Verified token\" chip.", "The first line is \"First traded\" 2 days ago, with an orange dot.", "A Burn button at the bottom right."],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(NEWC), ...junk(NEWC), checks: [facts(NEWC, { symbol: "NEW", name: "New Coin", verified: false, holderCount: 412, top10Pct: 38, liquidityUsd: 86_000, firstTradedAt: daysAgo(2), buys24h: 640, sells24h: 590 })] })) },
  { key: "tc-curve", title: "Still on its launch curve",
    setup: "A token that has no pool DexScreener can size, because it still trades on its launchpad's curve. Jupiter's own liquidity figure, $12,200, stands in. We use Jupiter's figure only when it is under $50,000, so it can add a warning but never remove one.",
    look: ["\"Use caution\".", "\"Main pool\" $12k with \"A larger sale could move the price.\"", "\"Top 10 holders\" 100% of supply with \"4 holders in all.\""],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(CURV), ...junk(CURV), checks: [facts(CURV, { symbol: "CURVE", name: "Curve Coin", verified: null, holderCount: 4, top10Pct: 100, liquidityUsd: 12_200, firstTradedAt: daysAgo(40), buys24h: 34, sells24h: 26 })] })) },
  { key: "tc-mint", title: "High risk: the creator can still add supply and freeze",
    setup: "An unverified token whose creator kept both keys. Who holds them is read from Jupiter, which reports what the chain says.",
    look: ["The red \"High risk\" chip.", "The first two lines: \"New supply\" Creator can add, with \"More of it can dilute what you hold.\", and \"Freezing\" Creator can freeze, with \"Your tokens could be stopped from moving or selling.\""],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(MINT), ...junk(MINT), checks: [facts(MINT, { symbol: "MINT", name: "Mint Coin", verified: false, mintAuthority: "active", freezeAuthority: "active", holderCount: 9_300, top10Pct: 28, liquidityUsd: 140_000, firstTradedAt: daysAgo(90), buys24h: 800, sells24h: 760 })] })) },
  { key: "tc-dead", title: "High risk: no pool anywhere",
    setup: "A token Jupiter still knows, with one holder, that has no pool on any exchange. On December 29 the real $CAT read this way. Your decision that day: this is \"High risk\".",
    look: ["The red \"High risk\" chip, on the row too.", "The first line is \"Main pool\" None found, with \"There is no pool to sell it into.\"", "\"Top 10 holders\" 100% of supply with \"1 holder in all.\"", "There is no \"Last 24h\" line."],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(DEAD), ...junk(DEAD), checks: [facts(DEAD, { symbol: "DEAD", name: "Dead Coin", verified: null, holderCount: 1, top10Pct: 100, liquidityUsd: 0, firstTradedAt: daysAgo(26), volume24hUsd: null, buys24h: null, sells24h: null })] })) },
  { key: "tc-pool-unknown", title: "A pool we cannot size is not \"no pool\"",
    setup: "The same token if DexScreener did not answer, or lists a pool without a figure. Then we do not know, and unknown is never a warning.",
    look: ["\"Use caution\" only, because one holder has everything.", "\"Main pool\" says \"Not known\", with a grey dot."],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(DEAD), ...junk(DEAD), checks: [facts(DEAD, { symbol: "DEAD", name: "Dead Coin", verified: null, holderCount: 1, top10Pct: 100, liquidityUsd: null, firstTradedAt: daysAgo(26), volume24hUsd: null, buys24h: null, sells24h: null })] })) },
  { key: "tc-none", title: "No market data",
    setup: "A token neither Jupiter nor DexScreener knows.",
    look: ["The grey \"No market data\" chip on the row and in the drawer.", "No sentence under the chips. Hover \"No market data\": \"We found no market for this token, so there is nothing to check it against.\"", "One line: \"Market data\" None, with \"No exchange we check lists this token.\""],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(NONE), ...junk(NONE), checks: [facts(NONE, { found: false, verified: null, mintAuthority: null, freezeAuthority: null, holderCount: null, top10Pct: null, liquidityUsd: null, firstTradedAt: null, volume24hUsd: null, buys24h: null, sells24h: null })] })) },
  { key: "tc-pools-only", title: "A token only DexScreener knows",
    setup: "Jupiter does not list the token, but DexScreener shows a pool of it. We then know its pool and trades, and nothing about its keys or holders.",
    look: ["\"New supply\" and \"Freezing\" both say \"Not known\".", "\"Top 10 holders\" says \"Not available yet\".", "\"Main pool\" $64k and the trades still show.", "No chip: unknown is not a warning."],
    render: show(() => ({ ...AT_TABLE, openRow: rowOf(NEWC), ...junk(NEWC, "none"), checks: [facts(NEWC, { verified: null, mintAuthority: null, freezeAuthority: null, holderCount: null, top10Pct: null, liquidityUsd: 64_000, firstTradedAt: daysAgo(200), buys24h: 85, sells24h: 70 })] })) },
];

const MAJORS: GoldCase[] = [
  { key: "tc-sol", title: "SOL",
    setup: "SOL as our server answered on December 29. Rank among all coins, volume across exchanges and the 24h range are gone: no free source has them.",
    look: ["No chip on the row; the drawer has \"Verified token\" only.", "Three lines: \"Market value\" $35.9B (no \"Ranked #\" note), \"In circulation\" 596.7M / 640M SOL (in circulation over the total, with no note), and \"Freezing\" Not possible.", "Nothing about pools or holders: those would be wrapped SOL's."],
    render: show(() => ({ openRow: "SOL" })) },
  { key: "tc-usdc", title: "USDC",
    setup: "USDC as answered on December 29. Our connection to the chain refuses to list the largest holders of a token this big, so the holders line is left out.",
    look: ["No chip on the row.", "\"New supply\" Issuer can add and \"Freezing\" Issuer can freeze, both with \"Normal for stablecoins and tokenized assets.\"", "\"Main pool\" $1.8M and \"Last 24h\" 2,837,234 buys · 3,073,643 sells.", "No \"Top 10 holders\" line, and no \"Market value\", \"24h volume\" or \"24h range\" lines."],
    render: show(() => ({ openRow: "USDC" })) },
  { key: "tc-usdc-holders", title: "USDC when the holders figure is available",
    setup: "The same drawer if the connection does give the figure: 26% with the top ten.",
    look: ["\"Top 10 holders\" 26% of supply, with a grey dot. A stablecoin never gets \"Use caution\" for it."],
    render: show(() => ({ openRow: "USDC", checks: [usdc({ top10Pct: 25.7 })] })) },
];

const PAXG_ROW = { solUsd: 9000, usdcUsd: 6000, paxg: 0.3 };
const paxgCase = (paxgCheck: Partial<TokenCheckFacts>) => () => goldPortfolio({ wallet: PAXG_ROW, openRow: "PAXG", paxgCheck: { liquidityUsd: 4_553, top10Pct: 93.17, holderCount: 1_862, buys24h: 1_094, sells24h: 1_182, honeypot: false, ...paxgCheck }, checks: [sol(), usdc()] });
const GOLD: GoldCase[] = [
  { key: "tc-paxg", title: "PAXG with its real figures of December 29",
    setup: "What our server answered that day, with gold released. The test sale of about $50 of PAXG for USDC got a quote, so it can be sold. The only PAXG pools DexScreener lists against USDC hold about $4,600; its largest one, about $100,000, is on an exchange it does not list.",
    look: ["Only \"Verified token\", no orange dots: PAXG is judged like a stablecoin.", "\"New supply\" Issuer can add, \"Freezing\" Issuer can freeze. CoinGecko had no answer for these two.", "There is no \"Main pool\" line: PAXG is not judged by that figure (your decision of December 29).", "\"Top 10 holders\" 93% of supply, \"Last 24h\" 1,094 buys · 1,182 sells."],
    render: paxgCase({}) },
  { key: "tc-paxg-small-pool", title: "PAXG: the pool we see shrinks to $900",
    setup: "For any other token a main pool under $1,000 is \"High risk\".",
    look: ["Still only \"Verified token\". No \"High risk\", no \"Main pool\" line, and no chip on the row."],
    render: paxgCase({ liquidityUsd: 900 }) },
  { key: "tc-paxg-cant-sell", title: "PAXG: Can't sell",
    setup: "The test sale found no route at Jupiter, twice in a row. This is what pauses PAXG purchases in the monthly plan (gold case E68).",
    look: ["Only the red \"Can't sell\" chip, on the row too.", "No sentence under the chip. Hover the chip: \"We found no way to sell this token right now.\"", "The first line is \"Selling\" Not possible now, with \"Jupiter found no route to sell it for USDC.\""],
    render: paxgCase({ honeypot: true }) },
  { key: "tc-paxg-no-test", title: "PAXG: the test sale gave no answer",
    setup: "Jupiter did not answer the test (busy, or over its limit) and there is no earlier answer to stand on.",
    look: ["The drawer looks as in the first PAXG case: no \"Selling\" line and no red chip.", "Purchases are not paused: no answer pauses nothing."],
    render: paxgCase({ honeypot: null }) },
];

const FAILURES: GoldCase[] = [
  { key: "tc-fail-all", title: "Nothing could be loaded, then Try Again works",
    setup: "Our server gives no answer for any token: Jupiter did not answer, or the check is switched off. On this page the second try succeeds.",
    look: ["No row has a chip. Every row still opens.", "The drawer says only \"We couldn’t load this token’s market data right now.\" and has a Try Again button with an outline. There are no fact lines and no \"No market data\" chip.", "Try Again shows a spinner for about a second.", "Then the drawer fills with USDC's facts, and WIF and the other rows get their chips."],
    steps: ["Press Try Again."],
    render: show(() => ({ openRow: "USDC", checksFail: 1, checks: [facts(WIF, { symbol: "WIF", liquidityUsd: 12_200 })] })) },
  { key: "tc-fail-again", title: "Try Again fails too",
    setup: "The same drawer when the server still does not answer.",
    look: ["For about a second the button shows a spinner in place of its words and keeps its size.", "Then it says Try Again once more, and the drawer stays as it was."],
    steps: ["Press Try Again."],
    render: show(() => ({ openRow: "USDC", checksFail: true })) },
  { key: "tc-fail-pool", title: "DexScreener or our chain connection did not answer",
    setup: "Jupiter answered for BONK; the pool and holder reads failed. The server tries those two again after a minute.",
    look: ["Only \"Verified token\".", "\"Main pool\" Not known and \"Top 10 holders\" Not available yet, both with grey dots.", "The other lines are as usual."],
    render: show(() => ({ openRow: "BONK", checks: [facts(BONK, { symbol: "Bonk", liquidityUsd: null, top10Pct: null })] })) },
];

export const TOKEN_CHECK_CASE_GROUPS: GoldCaseGroup[] = [
  { letter: "A", title: "Tokens the app counts", cases: ORDINARY },
  { letter: "B", title: "Tokens the app does not count", cases: UNCOUNTED },
  { letter: "C", title: "SOL and stablecoins", cases: MAJORS },
  { letter: "D", title: "PAXG", cases: GOLD },
  { letter: "E", title: "When a source does not answer", cases: FAILURES },
];
