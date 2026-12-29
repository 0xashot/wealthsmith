/**
 * tokenCheckContracts — the long-tail token check (built for the Long Tail hackathon, Superteam × CoinGecko, 2026-12;
 * on free sources since 2026-12-29, owner: "yes, build the free version").
 *
 * For each wallet token that is not SOL, a stablecoin or a staking token, our server reads from Jupiter, DexScreener
 * and the chain what is publicly known about it — who can still mint or freeze it, how much liquidity its main pool has, how old
 * its market is, how concentrated its holders are, what traded in the last 24 hours — and the app turns those facts
 * into one word (the verdict) and a list of plain sentences (the drawer).
 *
 * REMOVABLE BY DESIGN (Ashot, 2026-12-02: "be ready to cancel this feature if we don't win"): everything lives in
 * suggestions/tokenCheck/, server/tokenCheck/ and components/TokenCheck*. One app switch (`TOKEN_CHECK_ENABLED`
 * below) and one server switch (env `TOKEN_CHECK_ENABLED`) turn it off; off, the app shows nothing and the server
 * makes no outside call.
 *
 * The app asks OUR server and never the sources themselves: the Jupiter key and the RPC address stay on the server.
 */

/** App-side off switch. False: no chip, no drawer, no request. */
export const TOKEN_CHECK_ENABLED = true;

/** How many tokens one request may ask about. A wallet with more is asked about its most valuable ones first. */
export const TOKEN_CHECK_MAX_MINTS = 25;

/** A complete server read is reused this long — the facts move slowly, and each token costs a DexScreener and an RPC call. */
export const TOKEN_CHECK_CACHE_MS = 10 * 60_000;

/**
 * Tokens whose sale is TESTED with a real Jupiter quote (about $50 of it for USDC), at most once a minute: PAXG, the approved
 * gold token (owner, 2026-12-29: "PAXG pause: I'd pause purchases when Jupiter returns no sale route for PAXG" — "all
 * your recommendations ok"). Every other token's `honeypot` stays unknown: no free source flags it, and a quote per
 * wallet token would spend the allowance our swaps share.
 */
export const TOKEN_CHECK_SALE_TESTED_MINTS: readonly string[] = ["5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW"];

/**
 * Tokens never warned about for holder concentration: JUP (owner, 2026-12-29: "I just don't think that for jup we should show Use
 * Caution" — asked which tokens: "JUP only"). Its ten largest accounts hold about 64%, most of it Jupiter's own treasury, team and
 * staking accounts. The share still shows, as information. Every other token keeps the rule (TRUMP at 88% among them, 2026-12-02).
 */
export const TOKEN_CHECK_CONCENTRATION_EXEMPT_MINTS: readonly string[] = ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"];

/** The facts about ONE token, as our server read them. Every field may be unknown (null). */
export interface TokenCheckFacts {
  mint: string;
  /** Jupiter knows the token, or DexScreener lists a pool of it. */
  found: boolean;
  symbol: string | null;
  name: string | null;
  /** Was CoinGecko's trust score. Always null since 2026-12-29 (no free source has one); kept so the answer's shape did not change. */
  trustScore: number | null;
  /** On Jupiter's verified list. */
  verified: boolean | null;
  /** Whether someone can still create more of it ("active") or nobody can ("revoked"). */
  mintAuthority: "active" | "revoked" | null;
  /** Whether someone can still freeze holders' tokens. */
  freezeAuthority: "active" | "revoked" | null;
  /** The sale test (TOKEN_CHECK_SALE_TESTED_MINTS only): true = Jupiter has no way to sell it for USDC right now, false = it quoted a
   *  sale, null = not tested or no answer. */
  honeypot: boolean | null;
  holderCount: number | null;
  /** Share of the supply in the 10 largest accounts, percent (includes pool, exchange and treasury accounts). Read from our RPC. */
  top10Pct: number | null;
  /** Liquidity of the token's largest pool against SOL, USDC or USDT (DexScreener), USD. 0 = no pool of it found anywhere; null = not known. */
  liquidityUsd: number | null;
  /** When the token's first pool was created — how long it has traded. */
  firstTradedAt: string | null;
  /** Last 24 hours across its pools. */
  volume24hUsd: number | null;
  buys24h: number | null;
  sells24h: number | null;
  /** When our server read these facts (ISO). */
  observedAt: string;
  /**
   * SOL only (owner, 2026-12-29; SOL, USDC and USDT while CoinGecko's coin data was read): market value and supply of
   * the COIN itself, which say more than wrapped SOL's pools do. Absent for every other token.
   */
  coin?: TokenCheckCoin | null;
}

/** Market data for one coin. Every field may be unknown; rank, volume and the 24h range have had no source since 2026-12-29. */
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
  /** Sells more than this many times the buys over 24h (with at least `minTrades24h` trades) → Use caution. */
  cautionSellToBuyRatio: 2,
  minTrades24h: 20,
} as const;
