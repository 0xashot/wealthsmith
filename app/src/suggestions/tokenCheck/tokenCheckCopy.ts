/**
 * tokenCheckCopy — every word the token check shows. Kept with the feature (not in approvedCopy.ts) so the whole
 * feature can be removed in one go if it is cancelled (Ashot, 2026-12-02). Drafted; Reviewed and approved by Ashot 2026-12-14.
 * The lines that named CoinGecko were reworded for the free sources on 2026-12-29 (marked below), with the lines added that day —
 * approved by Ashot 2026-12-29: "all wording approved".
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
  cant_sell: "We found no way to sell this token right now.", // 2026-12-29
  high_risk: "Something about this token can work against the people who hold it. See why below.",
  caution: "Nothing here is a hard stop, but some of it is worth knowing before you add more.",
  no_data: "We found no market for this token, so there is nothing to check it against.", // 2026-12-29
};

/** A token our server gave no answer about (Ashot, 2026-12-28, D8: "make Paxg still clickable. in the drawer something similar
 *  as we have in d7"; then "yes, do the same for all tokens, wording ok"). Not D7's own sentence: nothing was read, so nothing is said about its market. */
/** 2026-12-29 (Ashot, on case E1): no "Try again later.", no "Market data — Not available right now" line; a Try Again button instead. */
export const TOKEN_CHECK_NO_ANSWER_SUMMARY = "We couldn\u2019t load this token\u2019s market data right now.";
export const TOKEN_CHECK_RETRY_LABEL = "Try Again";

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
export interface TokenCheckFactWords {
  label: string; value: string; note?: string;
  /** The 24h trades line only: its two halves, each drawn with its own icon — buys rising in green, sells falling in red
   *  (Ashot, 2026-12-29). `value` stays the whole line in words, for a screen reader. */
  trades?: { buys: string; sells: string };
}
const w = (label: string, value: string, note?: string): TokenCheckFactWords => (note ? { label, value, note } : { label, value });

const ISSUER_NORMAL = "Normal for stablecoins and tokenized assets.";

export const TOKEN_CHECK_FACT_COPY = {
  noData: w("Market data", "None", "No exchange we check lists this token."), // 2026-12-29
  honeypot: w("Selling", "Not possible now", "Jupiter found no route to sell it for USDC."), // 2026-12-29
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
  liquidityNone: w("Main pool", "None found", "There is no pool to sell it into."), // 2026-12-29
  liquidityTiny: (n: number) => w("Main pool", usd(n), "Almost any sale moves the price."),
  liquiditySmall: (n: number) => w("Main pool", usd(n), "A larger sale could move the price."),
  liquidityOk: (n: number) => w("Main pool", usd(n)),
  liquidityUnknown: w("Main pool", "Not known"),
  age: (days: number) => w("First traded", ageText(days)),
  ageUnknown: w("First traded", "Not known"),
  holders: (pct: number, holders: number | null) =>
    w("Top 10 holders", `${pct.toFixed(pct < 10 ? 1 : 0)}% of supply`, holders != null ? `${count(holders)} ${holders === 1 ? "holder" : "holders"} in all.` : undefined),
  holdersUnknown: w("Top 10 holders", "Not available yet"),
  // No "Mostly selling." note (Ashot, 2026-12-29: "let's remove Mostly selling"): the orange dot and the two figures say it.
  trades: (buys: number, sells: number): TokenCheckFactWords =>
    ({ ...w("Last 24h", `${count(buys)} buys · ${count(sells)} sells`), trades: { buys: `${count(buys)} buys`, sells: `${count(sells)} sells` } }),
  // SOL — market data for the coin itself (2026-12-02). No rank since 2026-12-29: no free source ranks coins.
  coinMarket: (rank: number | null, cap: number) => w("Market value", usd(cap), rank != null ? `Ranked #${rank} of all coins.` : undefined),
  coinVolume: (v: number) => w("24h volume", usd(v), "Across all exchanges."),
  // "596.7M / 640M SOL": in circulation over the total, no note (Ashot, 2026-12-29).
  solSupply: (circulating: number, total: number) =>
    w("In circulation", `${millions(circulating)} / ${millions(total).replace(/\.0M$/, "M")} SOL`),
  peg: (low: number, high: number) => w("24h range", `${dollars(low)} – ${dollars(high)}`),
  coinUnavailable: w("Market data", "Not available right now"),
} as const;

export const TOKEN_CHECK_TITLE = "Token check";
/** SOL's name under its ticker, like "USD Coin" under USDC. The sources' name for it is "Wrapped SOL". */
export const TOKEN_CHECK_SOL_NAME = "Solana";
/** Where the facts come from, in the drawer's footer: "Data by Jupiter and DexScreener" (2026-12-29), each name a link. */
export const TOKEN_CHECK_ATTRIBUTION_LEAD = "Data by";
export const TOKEN_CHECK_ATTRIBUTION_JOIN = "and";
export const TOKEN_CHECK_SOURCES: ReadonlyArray<{ label: string; url: string }> = [
  { label: "Jupiter", url: "https://jup.ag" },
  { label: "DexScreener", url: "https://dexscreener.com" },
];
/** What a screen reader calls the list of facts. */
export const TOKEN_CHECK_FACTS_LABEL = "Token facts";
