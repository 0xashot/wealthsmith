/**
 * tokenCheckContracts — the long-tail token check (Long Tail hackathon, Superteam × CoinGecko, 2026-12).
 *
 * For each wallet token that is not SOL, a stablecoin or a staking token, our server asks CoinGecko's onchain API
 * what is publicly known about it — who can still mint or freeze it, how much liquidity its main pool has, how old
 * its market is, how concentrated its holders are, what traded in the last 24 hours — and the app turns those facts
 * into one word (the verdict) and a list of plain sentences (the drawer).
 *
 * REMOVABLE BY DESIGN (Ashot, 2026-12-02: "be ready to cancel this feature if we don't win"): everything lives in
 * suggestions/tokenCheck/, server/tokenCheck/ and components/TokenCheck*. One app switch (`TOKEN_CHECK_ENABLED`
 * below) and one server switch (env `TOKEN_CHECK_ENABLED`) turn it off; off, the app shows nothing and the server
 * makes no CoinGecko call.
 *
 * The CoinGecko key never reaches the browser: the app asks OUR server, which holds it (env `COINGECKO_API_KEY`).
 */

/** App-side off switch. False: no chip, no drawer, no request. */
export const TOKEN_CHECK_ENABLED = true;

/** How many tokens one request may ask about. A wallet with more is asked about its most valuable ones first. */
export const TOKEN_CHECK_MAX_MINTS = 25;

/** A server read is reused this long — the facts move slowly, and each token costs two CoinGecko calls. */
export const TOKEN_CHECK_CACHE_MS = 10 * 60_000;

/** The facts about ONE token, as our server read them from CoinGecko. Every field may be unknown (null). */
export interface TokenCheckFacts {
  mint: string;
  /** CoinGecko knows the token (its info or at least one pool). */
  found: boolean;
  symbol: string | null;
  name: string | null;
  /** CoinGecko's GeckoTerminal trust score, 0–100. */
  trustScore: number | null;
  /** Verified by CoinGecko (GeckoTerminal). */
  verified: boolean | null;
  /** Whether someone can still create more of it ("active") or nobody can ("revoked"). */
  mintAuthority: "active" | "revoked" | null;
  /** Whether someone can still freeze holders' tokens. */
  freezeAuthority: "active" | "revoked" | null;
  /** Flagged as a honeypot (can be bought, cannot be sold). CoinGecko answers "unknown" for most Solana tokens → null. */
  honeypot: boolean | null;
  holderCount: number | null;
  /** Share of the supply held by the 10 largest holders, percent (includes exchange and treasury wallets). */
  top10Pct: number | null;
  /** Liquidity of the token's main pool (CoinGecko's own ranking), USD. */
  liquidityUsd: number | null;
  /** When the token's OLDEST listed pool was created — how long it has traded. */
  firstTradedAt: string | null;
  /** Last 24 hours across its listed pools. */
  volume24hUsd: number | null;
  buys24h: number | null;
  sells24h: number | null;
  /** When our server read these facts (ISO). */
  observedAt: string;
  /**
   * SOL, USDC and USDT only (Ashot, 2026-12-02): CoinGecko's market data for the COIN itself — across all exchanges —
   * which says more about them than their pools do (and for SOL, the pools are wrapped SOL's). Null when the read
   * failed; absent for every other token.
   */
  coin?: TokenCheckCoin | null;
}

/** CoinGecko's market data for one coin (/coins/markets). Every field may be unknown. */
export interface TokenCheckCoin {
  rank: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  priceUsd: number | null;
  high24hUsd: number | null;
  low24hUsd: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
}

/** What `GET /api/token-check?mints=…` answers. */
export interface TokenCheckDocument {
  schemaVersion: 1;
  generatedAt: string;
  tokens: TokenCheckFacts[];
}

export type TokenCheckVerdict = "cant_sell" | "high_risk" | "caution" | "no_red_flags" | "no_data";

/** The rules' thresholds — Ashot's approved draft, 2026-12-02. */
export const TOKEN_CHECK_THRESHOLDS = {
  /** Under this in the main pool: almost any sale moves the price → High risk. */
  highRiskLiquidityUsd: 1_000,
  /** Under this: a larger sale could move the price → Use caution. */
  cautionLiquidityUsd: 50_000,
  /** Traded for less than this → Use caution. */
  cautionMarketAgeDays: 7,
  /** Top 10 holders own more than this percent → Use caution. */
  cautionTop10Pct: 50,
  /** CoinGecko trust score under this → Use caution. */
  cautionTrustScore: 50,
  /** Sells more than this many times the buys over 24h (with at least `minTrades24h` trades) → Use caution. */
  cautionSellToBuyRatio: 2,
  minTrades24h: 20,
} as const;
