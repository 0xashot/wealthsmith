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

/** One sentence under the drawer's title, saying what the verdict means. */
export const TOKEN_CHECK_VERDICT_SUMMARY: Record<TokenCheckVerdict, string> = {
  cant_sell: "CoinGecko flags this token as one that can be bought but not sold.",
  high_risk: "Something about this token can work against the people who hold it. See why below.",
  caution: "Nothing here is a hard stop, but some of it is worth knowing before you add more.",
  no_red_flags: "Nothing in its public onchain data stands out.",
  no_data: "CoinGecko has no market for this token, so there is nothing to check it against.",
};

const usd = (n: number): string =>
  n >= 1_000_000_000 ? `$${(n / 1_000_000_000).toFixed(n >= 100_000_000_000 ? 0 : 1)}B` : n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k` : `$${Math.round(n)}`;
const count = (n: number): string => n.toLocaleString("en-US");
const millions = (n: number): string => `${(n / 1_000_000).toFixed(1)}M`;
const dollars = (n: number): string => `$${n.toFixed(n >= 10 ? 2 : 4)}`;

const ageText = (days: number): string => {
  if (days < 1) return "less than a day ago";
  if (days < 2) return "1 day ago";
  if (days < 60) return `${Math.floor(days)} days ago`;
  const months = Math.floor(days / 30.4);
  if (months < 24) return `${months} months ago`;
  return `${Math.floor(days / 365)} years ago`;
};

export const TOKEN_CHECK_FACT_COPY = {
  noData: "CoinGecko doesn't list this token or any market for it.",
  honeypot: "Flagged as a honeypot: it may be impossible to sell.",
  mint: {
    activeUnverified: "Its creator can still create more of it, which can dilute what you hold.",
    activeVerified: "Its issuer can still create more of it — normal for stablecoins and tokenized assets.",
    revoked: "No one can create more of it.",
    unknown: "Not known whether more of it can be created.",
  },
  freeze: {
    activeUnverified: "Its creator can freeze holders' tokens, so they couldn't be moved or sold.",
    activeVerified: "Its issuer can freeze tokens — normal for stablecoins and tokenized assets.",
    revoked: "No one can freeze it.",
    unknown: "Not known whether it can be frozen.",
  },
  liquidityTiny: (n: number) => `Only ${usd(n)} in its main pool — almost any sale moves the price.`,
  liquiditySmall: (n: number) => `${usd(n)} in its main pool — a larger sale could move the price.`,
  liquidityOk: (n: number) => `${usd(n)} in its main pool.`,
  liquidityUnknown: "Its liquidity isn't known.",
  age: (days: number) => `First traded ${ageText(days)}.`,
  ageUnknown: "When it started trading isn't known.",
  holders: (pct: number, holders: number | null) =>
    `Top 10 holders own ${pct.toFixed(pct < 10 ? 1 : 0)}%${holders != null ? ` of the supply (${count(holders)} holders)` : " of the supply"}.`,
  holdersUnknown: "Holder data isn't available yet.",
  trades: (buys: number, sells: number, selling: boolean) =>
    `Last 24h: ${count(buys)} buys, ${count(sells)} sells${selling ? " — mostly selling" : ""}.`,
  score: (s: number) => `CoinGecko trust score ${Math.round(s)}/100.`,
  verified: "Verified by CoinGecko.",
  // SOL, USDC, USDT — CoinGecko's market data for the coin itself (2026-12-02).
  solMarket: (rank: number, cap: number) => `Solana's own coin — #${rank} by market value (${usd(cap)}).`,
  coinMarket: (rank: number, cap: number) => `#${rank} by market value (${usd(cap)}).`,
  coinVolume: (v: number) => `${usd(v)} traded in the last 24 hours, across all exchanges.`,
  solSupply: (circulating: number, total: number) =>
    `${millions(circulating)} SOL in circulation, of ${millions(total)} in total. New SOL is created every epoch as staking rewards.`,
  peg: (low: number, high: number) => `Traded between ${dollars(low)} and ${dollars(high)} in the last 24 hours.`,
  coinUnavailable: "Its market figures aren't available right now.",
} as const;

export const TOKEN_CHECK_TITLE = "Token check";
export const TOKEN_CHECK_ATTRIBUTION = "Data by CoinGecko API";
export const TOKEN_CHECK_ATTRIBUTION_URL = "https://www.coingecko.com/en/api";
/** Shown under the facts: when they were read. */
export const tokenCheckReadAt = (minutesAgo: number): string =>
  minutesAgo < 1 ? "Checked just now." : minutesAgo < 60 ? `Checked ${Math.round(minutesAgo)} min ago.` : "Checked over an hour ago.";
