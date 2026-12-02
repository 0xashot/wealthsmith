/**
 * tokenCheckService — SERVER. Reads what CoinGecko's onchain API knows about Solana tokens, for the long-tail token
 * check (suggestions/tokenCheck). The app asks `GET /api/token-check?mints=a,b,…`; this answers with one facts
 * record per mint. READ-ONLY and public data: no wallet, no transaction.
 *
 * Two CoinGecko calls per token, both on our plan:
 *   /onchain/networks/solana/tokens/{mint}/info   — mint / freeze authority, honeypot flag, holders, trust score
 *   /onchain/networks/solana/tokens/{mint}/pools  — main pool liquidity, oldest pool's age, 24h buys / sells / volume
 * Each token's facts are kept TOKEN_CHECK_CACHE_MS; a failed read is not cached (the next request tries again).
 *
 * OFF SWITCH: env TOKEN_CHECK_ENABLED must be the literal "true", and COINGECKO_API_KEY set — otherwise every request
 * answers 503 and NO CoinGecko call is made. The key is sent only to CoinGecko, in its header, and never logged.
 */
import {
  TOKEN_CHECK_CACHE_MS,
  TOKEN_CHECK_MAX_MINTS,
  type TokenCheckCoin,
  type TokenCheckDocument,
  type TokenCheckFacts,
} from "../../suggestions/tokenCheck/tokenCheckContracts";

const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const READ_TIMEOUT_MS = 8_000;
/** At most this many tokens read at once — keeps a big wallet from bursting the plan's per-minute limit. */
const CONCURRENCY = 4;

type Env = (key: string) => string | undefined;

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const authority = (v: unknown): "active" | "revoked" | null => (v === "yes" ? "active" : v === "no" ? "revoked" : null);
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t.length > 0 && t.length <= max && /^[\x20-\x7E]+$/.test(t) ? t : null;
};

/** The pairings we trust a pool's dollar figures from: the token against SOL, USDC or USDT. */
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const TRUSTED_PAIRS: ReadonlySet<string> = new Set([WSOL, USDC, USDT]);
/**
 * SOL, USDC and USDT read CoinGecko's COIN market data too (Ashot, 2026-12-02) — one /coins/markets call for all
 * three, kept TOKEN_CHECK_CACHE_MS. SOL is asked by its wrapped mint, the only mint it has.
 */
export const TOKEN_CHECK_COIN_IDS: Readonly<Record<string, string>> = { [WSOL]: "solana", [USDC]: "usd-coin", [USDT]: "tether" };

/** PURE. One /coins/markets row → our coin facts. Only the fields we use; anything off-shape stays null. */
export function tokenCheckCoinFrom(row: unknown): TokenCheckCoin | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const pos = (v: unknown): number | null => { const n = num(v); return n != null && n >= 0 ? n : null; };
  const rank = num(r.market_cap_rank);
  return {
    rank: rank != null && rank >= 1 ? Math.round(rank) : null,
    marketCapUsd: pos(r.market_cap),
    volume24hUsd: pos(r.total_volume),
    priceUsd: pos(r.current_price),
    high24hUsd: pos(r.high_24h),
    low24hUsd: pos(r.low_24h),
    circulatingSupply: pos(r.circulating_supply),
    totalSupply: pos(r.total_supply),
  };
}

const mintOf = (rel: unknown): string | null => {
  const id = (rel as { data?: { id?: unknown } } | undefined)?.data?.id;
  return typeof id === "string" && id.startsWith("solana_") ? id.slice("solana_".length) : null;
};

/**
 * PURE. CoinGecko's two answers → our facts. Either answer may be missing (404 / failed): every field it would have
 * supplied stays null. Only fields we use are read; nothing from CoinGecko is passed through unchecked.
 *
 * ONLY POOLS AGAINST SOL, USDC OR USDT COUNT (2026-12-02). A pool's dollar size comes from the price of BOTH its
 * tokens, so anyone can pair a token of their own at an absurd price and make a pool "worth" billions — CoinGecko's
 * top-ranked pool for wrapped SOL was such a "MONERO / SOL" pool at $2.3B, while the real SOL / USDC pool held $19M.
 * The main pool is therefore the LARGEST pool whose other side is SOL, USDC or USDT (for SOL itself: USDC or USDT),
 * and trades and age are read from those same pools. A token with no such pool has unknown liquidity — never a
 * figure we cannot stand behind.
 */
export function tokenCheckFactsFrom(mint: string, info: unknown, pools: unknown, observedAt: string): TokenCheckFacts {
  const a = ((info as { data?: { attributes?: Record<string, unknown> } } | null)?.data?.attributes ?? null) as Record<string, any> | null;
  const all = ((pools as { data?: unknown[] } | null)?.data ?? []) as Array<{ attributes?: Record<string, any>; relationships?: Record<string, unknown> }>;
  const trusted: Array<{ p: Record<string, any>; tokenIsQuote: boolean }> = [];
  for (const pool of all) {
    const base = mintOf(pool.relationships?.base_token), quote = mintOf(pool.relationships?.quote_token);
    const tokenIsQuote = quote === mint && base !== mint;
    const other = tokenIsQuote ? base : base === mint ? quote : null;
    if (other && other !== mint && TRUSTED_PAIRS.has(other)) trusted.push({ p: pool.attributes ?? {}, tokenIsQuote });
  }
  let liquidity: number | null = null;
  let first: number | null = null;
  let buys: number | null = null, sells: number | null = null, volume: number | null = null;
  for (const { p, tokenIsQuote } of trusted) {
    const r = num(p.reserve_in_usd);
    if (r != null && r >= 0 && (liquidity == null || r > liquidity)) liquidity = r;
    const created = typeof p.pool_created_at === "string" ? Date.parse(p.pool_created_at) : NaN;
    if (Number.isFinite(created) && (first == null || created < first)) first = created;
    // CoinGecko counts a pool's buys and sells of its BASE token: where ours is the quote side, they are reversed.
    const h = p.transactions?.h24;
    const b = num(tokenIsQuote ? h?.sells : h?.buys), s = num(tokenIsQuote ? h?.buys : h?.sells), v = num(p.volume_usd?.h24);
    if (b != null) buys = (buys ?? 0) + b;
    if (s != null) sells = (sells ?? 0) + s;
    if (v != null) volume = (volume ?? 0) + v;
  }
  const list = all;
  const honeypot = a?.is_honeypot === true ? true : a?.is_honeypot === false ? false : null;
  const top10 = num(a?.holders?.distribution_percentage?.top_10);
  return {
    mint,
    found: a != null || list.length > 0,
    symbol: text(a?.symbol, 16),
    name: text(a?.name, 48),
    trustScore: (() => { const s = num(a?.gt_score); return s != null && s >= 0 && s <= 100 ? s : null; })(),
    verified: typeof a?.gt_verified === "boolean" ? a.gt_verified : null,
    mintAuthority: authority(a?.mint_authority),
    freezeAuthority: authority(a?.freeze_authority),
    honeypot,
    holderCount: (() => { const c = num(a?.holders?.count); return c != null && c >= 0 ? Math.round(c) : null; })(),
    // CoinGecko answers 0 when it has not computed the share (seen for ANT): a real top 10 never holds nothing.
    top10Pct: top10 != null && top10 > 0 && top10 <= 100 ? top10 : null,
    liquidityUsd: liquidity,
    firstTradedAt: first != null ? new Date(first).toISOString() : null,
    volume24hUsd: volume,
    buys24h: buys,
    sells24h: sells,
    observedAt,
  };
}

export interface TokenCheckService {
  check(mints: readonly string[]): Promise<TokenCheckDocument>;
}

export function isTokenCheckEnabled(env: Env): boolean {
  return env("TOKEN_CHECK_ENABLED") === "true" && (env("COINGECKO_API_KEY") ?? "").trim().length > 0;
}

export function createTokenCheckService(deps: { env: Env; fetchImpl?: typeof fetch; now?: () => number }): TokenCheckService {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { facts: TokenCheckFacts; at: number }>();

  const read = async (path: string): Promise<{ ok: boolean; json: unknown }> => {
    const key = (deps.env("COINGECKO_API_KEY") ?? "").trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    try {
      const r = await fetchImpl(`${COINGECKO_PRO_BASE}${path}`, { headers: { "x-cg-pro-api-key": key, accept: "application/json" }, signal: controller.signal });
      if (r.status === 404) return { ok: true, json: null }; // "not listed" is an answer, not a failure
      if (!r.ok) return { ok: false, json: null };
      return { ok: true, json: await r.json() };
    } catch {
      return { ok: false, json: null };
    } finally {
      clearTimeout(timer);
    }
  };

  // SOL / USDC / USDT coin data: all three in one call, kept like the token facts. A failed read is not kept.
  let coinCache: { at: number; byId: Map<string, TokenCheckCoin | null> } | null = null;
  const coins = async (): Promise<Map<string, TokenCheckCoin | null> | null> => {
    if (coinCache && now() - coinCache.at < TOKEN_CHECK_CACHE_MS) return coinCache.byId;
    const ids = [...new Set(Object.values(TOKEN_CHECK_COIN_IDS))];
    const res = await read(`/coins/markets?vs_currency=usd&ids=${ids.join(",")}`);
    if (!res.ok || !Array.isArray(res.json)) return null;
    const byId = new Map<string, TokenCheckCoin | null>();
    for (const row of res.json as Array<{ id?: unknown }>) if (typeof row?.id === "string" && ids.includes(row.id)) byId.set(row.id, tokenCheckCoinFrom(row));
    coinCache = { at: now(), byId };
    return byId;
  };

  const one = async (mint: string): Promise<TokenCheckFacts | null> => {
    const hit = cache.get(mint);
    if (hit && now() - hit.at < TOKEN_CHECK_CACHE_MS) return hit.facts;
    const [info, pools] = await Promise.all([
      read(`/onchain/networks/solana/tokens/${mint}/info`),
      read(`/onchain/networks/solana/tokens/${mint}/pools?page=1`),
    ]);
    // A FAILED read (network, rate limit, server error) gives no answer at all — never "not listed".
    if (!info.ok || !pools.ok) return null;
    const facts = tokenCheckFactsFrom(mint, info.json, pools.json, new Date(now()).toISOString());
    cache.set(mint, { facts, at: now() });
    return facts;
  };

  return {
    async check(mints) {
      const unique = [...new Set(mints)].filter((m) => MINT_RE.test(m)).slice(0, TOKEN_CHECK_MAX_MINTS);
      const out: TokenCheckFacts[] = [];
      for (let i = 0; i < unique.length; i += CONCURRENCY) {
        const batch = await Promise.all(unique.slice(i, i + CONCURRENCY).map(one));
        for (const f of batch) if (f) out.push(f);
      }
      if (out.some((f) => TOKEN_CHECK_COIN_IDS[f.mint])) {
        const byId = await coins();
        for (let i = 0; i < out.length; i++) {
          const id = TOKEN_CHECK_COIN_IDS[out[i]!.mint];
          if (id) out[i] = { ...out[i]!, coin: byId?.get(id) ?? null };
        }
      }
      return { schemaVersion: 1, generatedAt: new Date(now()).toISOString(), tokens: out };
    },
  };
}

/** The route: `GET /api/token-check?mints=a,b,…` → 200 document, 400 bad request, 503 switched off. */
export function createTokenCheckHandler(deps: { env: Env; service: TokenCheckService }) {
  return async (query: URLSearchParams): Promise<{ status: number; body: unknown }> => {
    if (!isTokenCheckEnabled(deps.env)) return { status: 503, body: { error: "token_check_disabled" } };
    const raw = (query.get("mints") ?? "").split(",").map((m) => m.trim()).filter(Boolean);
    if (raw.length === 0 || raw.length > TOKEN_CHECK_MAX_MINTS || !raw.every((m) => MINT_RE.test(m))) {
      return { status: 400, body: { error: "invalid_mints" } };
    }
    return { status: 200, body: await deps.service.check(raw) };
  };
}
