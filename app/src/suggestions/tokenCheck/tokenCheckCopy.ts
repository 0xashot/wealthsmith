/**
 * tokenCheckCopy — every word the token check shows. Kept with the feature (not in approvedCopy.ts) so the whole
 * feature can be removed in one go if it is cancelled (Ashot, 2026-12-02). Drafted; not yet reviewed by Ashot.
 */
import type { TokenCheckVerdict } from "./tokenCheckContracts";

export const TOKEN_CHECK_VERDICT_LABEL: Record<TokenCheckVerdict, string> = {
  cant_sell: "Can't sell",
  high_risk: "High risk",
  caution: "Use caution",
  no_red_flags: "No red flags",
  no_data: "No market data",
};

/** One sentence under the drawer's title, saying what the verdict means. None for "No red flags" (Ashot, 2026-12-02):
 *  the rows below say it. */
export const TOKEN_CHECK_VERDICT_SUMMARY: Record<Exclude<TokenCheckVerdict, "no_red_flags">, string> = {
  cant_sell: "CoinGecko flags this token as one that can be bought but not sold.",
  high_risk: "Something about this token can work against the people who hold it. See why below.",
  caution: "Nothing here is a hard stop, but some of it is worth knowing before you add more.",
  no_data: "CoinGecko has no market for this token, so there is nothing to check it against.",
};

const usd = (n: number): string =>
  n >= 1_000_000_000 ? `$${(n / 1_000_000_000).toFixed(n >= 100_000_000_000 ? 0 : 1)}B` : n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k` : `$${Math.round(n)}`;
const count = (n: number): string => n.toLocaleString("en-US");
const millions = (n: number): string => `${(n / 1_000_000).toFixed(1)}M`;
const dollars = (n: number): string => `$${n.toFixed(n >= 10 ? 2 : 4)}`;

const ageText = (days: number): string => {
  if (days < 1) return "Less than a day ago";
  if (days < 2) return "1 day ago";
  if (days < 60) return `${Math.floor(days)} days ago`;
  const months = Math.floor(days / 30.4);
  if (months < 24) return `${months} months ago`;
  return `${Math.floor(days / 365)} years ago`;
};

/**
 * A fact as one row of the drawer (2026-12-02, after the Mobbin review — Base's "Asset Statistics", Coinbase's stats):
 * the LABEL on the left, the VALUE on the right, and an optional NOTE in small grey type under the label saying why
 * it matters. The note never repeats the value.
 */
export interface TokenCheckFactWords { label: string; value: string; note?: string }
const w = (label: string, value: string, note?: string): TokenCheckFactWords => (note ? { label, value, note } : { label, value });

const ISSUER_NORMAL = "Normal for stablecoins and tokenized assets.";

export const TOKEN_CHECK_FACT_COPY = {
  noData: w("Market data", "None", "CoinGecko doesn't list this token or any market for it."),
  honeypot: w("Selling", "May be blocked", "CoinGecko flags it as a honeypot."),
  mint: {
    activeUnverified: w("New supply", "Creator can add", "More of it can dilute what you hold."),
    activeVerified: w("New supply", "Issuer can add", ISSUER_NORMAL),
    revoked: w("New supply", "Locked"),
    unknown: w("New supply", "Not known"),
  },
  freeze: {
    activeUnverified: w("Freezing", "Creator can freeze", "Your tokens could be stopped from moving or selling."),
    activeVerified: w("Freezing", "Issuer can freeze", ISSUER_NORMAL),
    revoked: w("Freezing", "Not possible"),
    unknown: w("Freezing", "Not known"),
  },
  liquidityTiny: (n: number) => w("Main pool", usd(n), "Almost any sale moves the price."),
  liquiditySmall: (n: number) => w("Main pool", usd(n), "A larger sale could move the price."),
  liquidityOk: (n: number) => w("Main pool", usd(n)),
  liquidityUnknown: w("Main pool", "Not known"),
  age: (days: number) => w("First traded", ageText(days)),
  ageUnknown: w("First traded", "Not known"),
  holders: (pct: number, holders: number | null) =>
    w("Top 10 holders", `${pct.toFixed(pct < 10 ? 1 : 0)}% of supply`, holders != null ? `${count(holders)} holders in all.` : undefined),
  holdersUnknown: w("Top 10 holders", "Not available yet"),
  trades: (buys: number, sells: number, selling: boolean) =>
    w("Last 24h", `${count(buys)} buys · ${count(sells)} sells`, selling ? "Mostly selling." : undefined),
  score: (s: number) => w("CoinGecko trust score", `${Math.round(s)}/100`),
  verified: w("CoinGecko", "Verified"),
  // SOL, USDC, USDT — CoinGecko's market data for the coin itself (2026-12-02).
  coinMarket: (rank: number, cap: number) => w("Market value", usd(cap), `Ranked #${rank} of all coins.`),
  coinVolume: (v: number) => w("24h volume", usd(v), "Across all exchanges."),
  solSupply: (circulating: number, total: number) =>
    w("In circulation", `${millions(circulating)} SOL`, `Of ${millions(total)} in total. New SOL is created every epoch as staking rewards.`),
  peg: (low: number, high: number) => w("24h range", `${dollars(low)} – ${dollars(high)}`),
  coinUnavailable: w("Market data", "Not available right now"),
} as const;

export const TOKEN_CHECK_TITLE = "Token check";
/** SOL's name under its ticker, like "USD Coin" under USDC. CoinGecko's onchain name for it is "Wrapped SOL". */
export const TOKEN_CHECK_SOL_NAME = "Solana";
export const TOKEN_CHECK_ATTRIBUTION = "Data by CoinGecko API";
export const TOKEN_CHECK_ATTRIBUTION_URL = "https://www.coingecko.com/en/api";
/** Shown under the facts: when they were read. */
export const tokenCheckReadAt = (minutesAgo: number): string =>
  minutesAgo < 1 ? "Checked just now." : minutesAgo < 60 ? `Checked ${Math.round(minutesAgo)} min ago.` : "Checked over an hour ago.";
