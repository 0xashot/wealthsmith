/**
 * tokenCheckService — SERVER. Reads what is publicly known about Solana tokens, for the token check
 * (suggestions/tokenCheck). The app asks `GET /api/token-check?mints=a,b,…`; this answers with one facts record per
 * mint. READ-ONLY and public data: no wallet, no transaction.
 *
 * FREE SOURCES (owner, 2026-12-29: "yes, build the free version" — the paid CoinGecko plan ended with the hackathon):
 *   Jupiter      /tokens/v2/search?query=a,b,…   ONE call for the whole request: does it know the token, is it
 *                                                verified, who can mint or freeze it (as the chain says), holder
 *                                                count, when its first pool opened, 24h buys and sells.
 *   DexScreener  /token-pairs/v1/solana/{mint}   one call per token: the size of its biggest pool against SOL, USDC
 *                                                or USDT.
 *   Our own RPC  getTokenLargestAccounts         one call per token: the share its ten largest accounts hold.
 *   Jupiter      /swap/v1/quote                  ONLY for the tokens in TOKEN_CHECK_SALE_TESTED_MINTS (PAXG): can it
 *                                                be sold for USDC right now.
 * Jupiter is the answer the others are added to: with no answer from Jupiter a token gets no answer at all. A
 * DexScreener or RPC read that fails leaves its own fields unknown.
 *
 * HOW LONG AN ANSWER IS KEPT. A complete record: TOKEN_CHECK_CACHE_MS. A record with a failed read, or of a token
 * Jupiter does not know: a short while only (so a struggling source is not asked again by every request, and a
 * hiccup is not shown for ten minutes). The sale test has its own, short life (SALE_TEST_CACHE_MS) and is laid over
 * the record each time. Reads in progress are SHARED: two requests for the same token wait for one read.
 *
 * JUPITER'S ALLOWANCE IS THE SWAPS' ALLOWANCE (one bucket per organisation). The token check therefore spaces its own
 * Jupiter calls (TOKEN_CHECK_JUPITER_GAP_MS, default 1500 ms) and gives up — no answer — rather than queue for long.
 *
 * OFF SWITCH: env TOKEN_CHECK_ENABLED must be the literal "true" — otherwise every request answers 503 and NO
 * outside call is made. No key is needed. Where JUPITER_API_KEY is set it rides only to api.jup.ag
 * (wallet/jupiterApi); the RPC address is read from SOLANA_RPC_URL, used only to call it, and never logged or returned.
 */
import {
  TOKEN_CHECK_CACHE_MS,
  TOKEN_CHECK_MAX_MINTS,
  TOKEN_CHECK_SALE_TESTED_MINTS,
  TOKEN_CHECK_THRESHOLDS,
  type TokenCheckCoin,
  type TokenCheckDocument,
  type TokenCheckFacts,
} from "../../suggestions/tokenCheck/tokenCheckContracts";
import { JUPITER_API_HOST, readJupiterApiKey, withJupiterApiKey } from "../../wallet/jupiterApi";

const JUPITER_BASE = `https://${JUPITER_API_HOST}`;
const DEXSCREENER_BASE = "https://api.dexscreener.com";
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const READ_TIMEOUT_MS = 5_000;
/** Listing the largest accounts of a token with a million holders takes our RPC 3–4 s (measured 2026-12-29). */
const RPC_TIMEOUT_MS = 9_000;
/** One request answers within this; a token still being read then is left out (its read goes on and is kept). */
const REQUEST_DEADLINE_MS = 12_000;
/** At most this many DexScreener / RPC reads at once, across ALL requests. */
const CONCURRENCY = 6;
/** A record with a failed read is served this long, then read again. */
const PARTIAL_CACHE_MS = 60_000;
/** A token Jupiter does not know (or left out of its answer) is asked about again after this. */
const UNKNOWN_CACHE_MS = 5 * 60_000;
/** How long one sale test stands. Short: purchases follow it. */
const SALE_TEST_CACHE_MS = 60_000;
/** With no new answer, the last sale answer stands this long (owner: "No answer pauses nothing" — nor does it lift a pause). */
const SALE_ANSWER_STANDS_MS = 60 * 60_000;
/** The cache never holds more records than this (any address can be asked about). */
const MAX_CACHED = 3_000;
const JUPITER_GAP_DEFAULT_MS = 1_500;
/** A Jupiter call that would wait longer than this for its turn is not made. */
const JUPITER_MAX_WAIT_MS = 6_000;
/** Pool and first-trade dates outside this window are bad data. */
const EARLIEST_DATE_MS = Date.parse("2020-01-01T00:00:00Z");
/** The sale test asks what about this many dollars of the token would fetch. */
const SALE_TEST_USD = 50;
/** Jupiter's answers that mean "there is no way to sell this" — anything else that is not a quote is no answer. */
const NO_SALE_ERROR_CODES: ReadonlySet<string> = new Set(["TOKEN_NOT_TRADABLE", "COULD_NOT_FIND_ANY_ROUTE", "NO_ROUTES_FOUND"]);

type Env = (key: string) => string | undefined;

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const pos = (v: unknown): number | null => { const n = num(v); return n != null && n >= 0 ? n : null; };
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
 * PURE. Jupiter's record of wrapped SOL → SOL's coin facts. Jupiter reports SOL's whole supply and market value
 * under the wrapped mint. Rank, volume across exchanges and the 24h range have no free source and stay null
 * (owner, 2026-12-29); USDC and USDT get no coin facts at all — Jupiter's figures for them cover Solana only.
 */
export function tokenCheckSolCoinFrom(token: unknown): TokenCheckCoin | null {
  if (!token || typeof token !== "object") return null;
  const t = token as Record<string, unknown>;
  return {
    rank: null,
    marketCapUsd: pos(t.mcap),
    volume24hUsd: null,
    priceUsd: pos(t.usdPrice),
    high24hUsd: null,
    low24hUsd: null,
    circulatingSupply: pos(t.circSupply),
    totalSupply: pos(t.totalSupply),
  };
}

const DAY_MS = 86_400_000;
const saneDate = (ms: number, observedAt: string): boolean => Number.isFinite(ms) && ms >= EARLIEST_DATE_MS && ms <= Date.parse(observedAt) + DAY_MS;

/** What the reads beside Jupiter's found. `undefined` = that read failed or was not made; null = made, nothing to say. */
export interface TokenCheckExtras {
  /** DexScreener's pools for the token. */
  pairs?: unknown;
  /** Share of the supply in the ten largest accounts, percent. */
  top10Pct?: number | null;
  /** The sale test: true = Jupiter has no way to sell it, false = it quoted a sale. */
  cantSell?: boolean | null;
}

/**
 * PURE. The answers → our facts. `token` is Jupiter's record (null: Jupiter does not know the mint). Only fields we
 * use are read; nothing from outside is passed through unchecked.
 *
 * ONLY POOLS AGAINST SOL, USDC OR USDT COUNT (2026-12-02). A pool's dollar size comes from the price of BOTH its
 * tokens, so anyone can pair a token of their own at an absurd price and make a pool "worth" billions. The main pool
 * is therefore the LARGEST pool whose other side is SOL, USDC or USDT (for SOL itself: USDC or USDT). A token with no
 * such pool has unknown liquidity — never a figure we cannot stand behind. DexScreener lists a token's pools 30 at a
 * time, some of them other tokens' pools quoted in ours: those are passed over the same way.
 *
 * WHERE DEXSCREENER HAS NO SUCH POOL (a token still on its launchpad's curve, say) Jupiter's own liquidity figure
 * stands in — but only while it is SMALL (under the "Use caution" line). We cannot see which pools Jupiter counted,
 * so its figure may add a warning and never take one away. Where neither has anything — DexScreener answered with no
 * pool of the token at all, and Jupiter gives no liquidity — the token has NO pool: liquidity 0, not unknown.
 *
 * WHO CAN MINT OR FREEZE: Jupiter names the authority's address while one is set, and says "disabled" once it is
 * given up. Neither → unknown, never "nobody can".
 */
export function tokenCheckFactsFrom(mint: string, token: unknown, extras: TokenCheckExtras, observedAt: string): TokenCheckFacts {
  const t = (token && typeof token === "object" ? token : null) as Record<string, any> | null;
  const all = (Array.isArray(extras.pairs) ? extras.pairs : []) as Array<Record<string, any>>;
  let liquidity: number | null = null;
  let oldest: number | null = null;
  let poolBuys: number | null = null, poolSells: number | null = null, poolVolume: number | null = null;
  let listed = 0;
  for (const p of all) {
    const base = p?.baseToken?.address, quote = p?.quoteToken?.address;
    if (base !== mint && quote !== mint) continue;
    listed++;
    const tokenIsQuote = quote === mint && base !== mint;
    const other = tokenIsQuote ? base : quote;
    if (typeof other !== "string" || other === mint || !TRUSTED_PAIRS.has(other)) continue;
    const r = num(p.liquidity?.usd);
    if (r != null && r >= 0 && (liquidity == null || r > liquidity)) liquidity = r;
    const created = num(p.pairCreatedAt);
    if (created != null && saneDate(created, observedAt) && (oldest == null || created < oldest)) oldest = created;
    // A pool's buys and sells are of its BASE token: where ours is the quote side, they are reversed.
    const h = p.txns?.h24;
    const b = pos(tokenIsQuote ? h?.sells : h?.buys), s = pos(tokenIsQuote ? h?.buys : h?.sells), v = pos(p.volume?.h24);
    if (b != null) poolBuys = (poolBuys ?? 0) + b;
    if (s != null) poolSells = (poolSells ?? 0) + s;
    if (v != null) poolVolume = (poolVolume ?? 0) + v;
  }
  const authority = (address: unknown, disabled: unknown): "active" | "revoked" | null =>
    typeof address === "string" && MINT_RE.test(address) ? "active" : disabled === true ? "revoked" : null;
  // Jupiter counts every pool it routes through — its 24h trades and its first pool are the token's own, where
  // DexScreener's are only those of the pools it listed. DexScreener's stand in for a token Jupiter does not know.
  const stats = t?.stats24h;
  const jupBuys = pos(stats?.numBuys), jupSells = pos(stats?.numSells);
  const jupVolume = pos(stats?.buyVolume) != null && pos(stats?.sellVolume) != null ? pos(stats.buyVolume)! + pos(stats.sellVolume)! : null;
  const firstPool = typeof t?.firstPool?.createdAt === "string" ? Date.parse(t.firstPool.createdAt) : NaN;
  const first = saneDate(firstPool, observedAt) ? firstPool : oldest;
  const jupLiquidity = pos(t?.liquidity);
  if (liquidity == null && jupLiquidity != null && jupLiquidity > 0 && jupLiquidity < TOKEN_CHECK_THRESHOLDS.cautionLiquidityUsd) liquidity = jupLiquidity;
  // NO POOL ANYWHERE (owner, 2026-12-29: "Do it"): Jupiter knows the token, DexScreener answered and lists not one pool
  // of it, and Jupiter has no liquidity for it either. That is a settled zero, not an unknown.
  if (liquidity == null && t != null && Array.isArray(extras.pairs) && listed === 0 && !(jupLiquidity != null && jupLiquidity > 0)) liquidity = 0;
  const top10 = extras.top10Pct ?? null;
  const holders = pos(t?.holderCount);
  return {
    mint,
    found: t != null || listed > 0,
    symbol: text(t?.symbol, 16),
    name: text(t?.name, 48),
    trustScore: null, // CoinGecko's own score; no free source has one (owner, 2026-12-29: the line and its rule are gone)
    verified: typeof t?.isVerified === "boolean" ? t.isVerified : null,
    mintAuthority: t ? authority(t.mintAuthority, t.audit?.mintAuthorityDisabled) : null,
    freezeAuthority: t ? authority(t.freezeAuthority, t.audit?.freezeAuthorityDisabled) : null,
    honeypot: extras.cantSell ?? null,
    holderCount: holders != null ? Math.round(holders) : null,
    top10Pct: top10 != null && top10 > 0 && top10 <= 100 ? top10 : null,
    liquidityUsd: liquidity,
    firstTradedAt: first != null ? new Date(first).toISOString() : null,
    volume24hUsd: jupVolume ?? poolVolume,
    buys24h: jupBuys != null && jupSells != null ? jupBuys : poolBuys,
    sells24h: jupBuys != null && jupSells != null ? jupSells : poolSells,
    observedAt,
  };
}

/** PURE. The ten largest accounts' share of the supply, percent — null when either is missing or makes no sense. */
export function top10PctFrom(largest: unknown, supply: number | null): number | null {
  if (!Array.isArray(largest) || largest.length === 0 || supply == null || !(supply > 0)) return null;
  let sum = 0;
  for (const a of largest.slice(0, 10)) {
    const n = pos((a as { uiAmountString?: unknown })?.uiAmountString);
    if (n == null) return null;
    sum += n;
  }
  const pct = (100 * sum) / supply;
  return pct > 0 && pct <= 100.5 ? Math.min(100, pct) : null;
}

export interface TokenCheckService {
  check(mints: readonly string[]): Promise<TokenCheckDocument>;
}

export function isTokenCheckEnabled(env: Env): boolean {
  return env("TOKEN_CHECK_ENABLED") === "true";
}

type Read = { ok: boolean; status: number; json: unknown };
type Kept = { facts: TokenCheckFacts; until: number };

export function createTokenCheckService(deps: { env: Env; fetchImpl?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void> }): TokenCheckService {
  const plainFetch = deps.fetchImpl ?? fetch;
  // The Jupiter key, where one is configured, goes to api.jup.ag and nowhere else (wallet/jupiterApi).
  const jupiterFetch = withJupiterApiKey(plainFetch, () => readJupiterApiKey(deps.env));
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const cache = new Map<string, Kept>();
  const inFlight = new Map<string, Promise<TokenCheckFacts | null>>();
  const sale = new Map<string, { cantSell: boolean; at: number; testedAt: number }>();
  const saleInFlight = new Map<string, Promise<void>>();

  const keep = (mint: string, facts: TokenCheckFacts, forMs: number): void => {
    cache.delete(mint);
    if (cache.size >= MAX_CACHED) { const oldest = cache.keys().next().value; if (oldest !== undefined) cache.delete(oldest); }
    cache.set(mint, { facts, until: now() + forMs });
  };
  const kept = (mint: string): TokenCheckFacts | null => {
    const hit = cache.get(mint);
    if (!hit) return null;
    if (now() < hit.until) return hit.facts;
    cache.delete(mint);
    return null;
  };

  const read = async (fetchImpl: typeof fetch, url: string, init?: { method: string; body: string }, timeoutMs = READ_TIMEOUT_MS): Promise<Read> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, {
        ...(init ?? {}),
        headers: { accept: "application/json", ...(init ? { "content-type": "application/json" } : {}) },
        signal: controller.signal,
      });
      let json: unknown = null;
      try { json = await r.json(); } catch { /* not JSON: judged by its status alone */ }
      return { ok: r.ok, status: r.status, json };
    } catch {
      return { ok: false, status: 0, json: null };
    } finally {
      clearTimeout(timer);
    }
  };

  // DexScreener and RPC reads: a few at a time, however many requests are being answered.
  let running = 0;
  const waiting: Array<() => void> = [];
  const limited = async <T>(job: () => Promise<T>): Promise<T> => {
    if (running >= CONCURRENCY) await new Promise<void>((r) => waiting.push(r));
    running++;
    try { return await job(); } finally { running--; waiting.shift()?.(); }
  };

  // Jupiter calls take turns, spaced apart. false = the queue is too long: that call is not made.
  let jupiterFreeAt = 0;
  const jupiterTurn = async (): Promise<boolean> => {
    const set = Number(deps.env("TOKEN_CHECK_JUPITER_GAP_MS"));
    const gap = Number.isFinite(set) && set >= 0 && (deps.env("TOKEN_CHECK_JUPITER_GAP_MS") ?? "").trim() !== "" ? set : JUPITER_GAP_DEFAULT_MS;
    const wait = Math.max(0, jupiterFreeAt - now());
    if (wait > JUPITER_MAX_WAIT_MS) return false;
    jupiterFreeAt = Math.max(now(), jupiterFreeAt) + gap;
    if (wait > 0) await sleep(wait);
    return true;
  };

  /** Jupiter's records for the mints, by mint. null = no answer (failed read, or no turn); a mint Jupiter does not know is absent. */
  const jupiterTokens = async (mints: readonly string[]): Promise<Map<string, unknown> | null> => {
    if (!(await jupiterTurn())) return null;
    const res = await read(jupiterFetch, `${JUPITER_BASE}/tokens/v2/search?query=${mints.join(",")}`);
    if (!res.ok || !Array.isArray(res.json)) return null;
    const byMint = new Map<string, unknown>();
    for (const row of res.json as Array<{ id?: unknown }>) if (typeof row?.id === "string" && mints.includes(row.id)) byMint.set(row.id, row);
    return byMint;
  };

  /** DexScreener's pools. undefined = failed read. A token it has never seen answers an empty list. */
  const pairsOf = async (mint: string): Promise<unknown[] | undefined> => {
    const res = await limited(() => read(plainFetch, `${DEXSCREENER_BASE}/token-pairs/v1/solana/${mint}`));
    return res.ok && Array.isArray(res.json) ? res.json : undefined;
  };

  /** The ten largest accounts' share, from OUR RPC. undefined = failed read; null = no figure: no RPC configured, or
   *  the RPC's settled refusal (some refuse this read for the very largest mints, USDC among them). */
  const top10Of = async (mint: string, supply: number | null): Promise<number | null | undefined> => {
    const url = deps.env("SOLANA_RPC_URL");
    if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
    const res = await limited(() => read(plainFetch, url, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenLargestAccounts", params: [mint, { commitment: "confirmed" }] }) }, RPC_TIMEOUT_MS));
    const body = res.json as { result?: { value?: unknown }; error?: { code?: unknown; message?: unknown } } | null;
    // "Too many accounts requested" is the RPC's settled answer for a very large mint; any other error is no answer.
    if (body?.error?.code === -32600 && typeof body.error.message === "string" && /too many accounts/i.test(body.error.message)) return null;
    if (!res.ok || !body || !Array.isArray(body.result?.value)) return undefined;
    return top10PctFrom(body.result.value, supply);
  };

  /** One sale quote: true = Jupiter has no way to sell it; false = it quoted; undefined = no answer. */
  const quoteSale = async (mint: string, raw: number): Promise<boolean | undefined> => {
    if (!(await jupiterTurn())) return undefined;
    const res = await read(jupiterFetch, `${JUPITER_BASE}/swap/v1/quote?inputMint=${mint}&outputMint=${USDC}&amount=${raw}&slippageBps=50`);
    const body = res.json as { outAmount?: unknown; errorCode?: unknown } | null;
    if (res.ok) { const out = pos(body?.outAmount); return out != null && out > 0 ? false : undefined; }
    return res.status === 400 && typeof body?.errorCode === "string" && NO_SALE_ERROR_CODES.has(body.errorCode) ? true : undefined;
  };

  /**
   * The sale test: can about $50 of it be sold for USDC right now? "It cannot" pauses purchases, so it is believed
   * only when a SECOND quote says the same. With no price from Jupiter (a token that stopped trading loses it) one
   * hundredth of a token is asked about instead, so the quote itself decides.
   */
  const testSale = async (mint: string, token: unknown): Promise<void> => {
    const t = token as { usdPrice?: unknown; decimals?: unknown } | null;
    const price = pos(t?.usdPrice), decimals = num(t?.decimals);
    if (decimals == null || !Number.isInteger(decimals) || decimals < 0 || decimals > 12) return;
    const units = price != null && price > 0 ? SALE_TEST_USD / price : 0.01;
    const raw = Math.max(1, Math.round(units * 10 ** decimals));
    if (!Number.isSafeInteger(raw)) return;
    let answer = await quoteSale(mint, raw);
    if (answer === true) answer = await quoteSale(mint, raw);
    const before = sale.get(mint);
    if (answer !== undefined) sale.set(mint, { cantSell: answer, at: now(), testedAt: now() });
    // No answer: the last one stands, and the test is not repeated at once.
    else sale.set(mint, { cantSell: before?.cantSell ?? false, at: before?.at ?? -Infinity, testedAt: now() });
  };
  /** The sale answer to lay over a record: tested again when the last test is old; null when there is no answer to stand on. */
  const saleAnswer = async (mint: string, token: unknown): Promise<boolean | null> => {
    const last = sale.get(mint);
    if (!last || now() - last.testedAt >= SALE_TEST_CACHE_MS) {
      let job = saleInFlight.get(mint);
      if (!job) { job = testSale(mint, token).finally(() => saleInFlight.delete(mint)); saleInFlight.set(mint, job); }
      await job;
    }
    const got = sale.get(mint);
    return got && now() - got.at < SALE_ANSWER_STANDS_MS ? got.cantSell : null;
  };

  const one = async (mint: string, tokens: ReadonlyMap<string, unknown>): Promise<TokenCheckFacts | null> => {
    const token = tokens.get(mint) ?? null;
    const [pairs, top10Pct] = await Promise.all([
      // SOL's drawer shows nothing from pools or holders (they would be wrapped SOL's): null = not read, on purpose.
      mint === WSOL ? Promise.resolve(null) : pairsOf(mint),
      // A token Jupiter does not know has no supply to take a share of.
      mint === WSOL || token == null ? Promise.resolve(null) : top10Of(mint, pos((token as { totalSupply?: unknown }).totalSupply)),
    ]);
    // Jupiter does not know it and DexScreener gave no answer: we cannot say "no market" — no answer at all.
    if (token == null && pairs === undefined) return null;
    const facts = tokenCheckFactsFrom(mint, token, { pairs: pairs ?? undefined, top10Pct }, new Date(now()).toISOString());
    const record: TokenCheckFacts = mint === WSOL ? { ...facts, coin: tokenCheckSolCoinFrom(token) } : facts;
    keep(mint, record, pairs === undefined || top10Pct === undefined ? PARTIAL_CACHE_MS : token == null ? UNKNOWN_CACHE_MS : TOKEN_CHECK_CACHE_MS);
    return record;
  };

  /** The record with the sale test laid over it (sale-tested tokens Jupiter knows only). */
  const withSale = async (facts: TokenCheckFacts, token: unknown): Promise<TokenCheckFacts> =>
    TOKEN_CHECK_SALE_TESTED_MINTS.includes(facts.mint) ? { ...facts, honeypot: await saleAnswer(facts.mint, token) } : facts;
  // What the sale test needs of Jupiter's record, remembered with the record's own life.
  const saleInputs = new Map<string, unknown>();

  const answer = async (mints: readonly string[]): Promise<TokenCheckFacts[]> => {
    const jobs = new Map<string, Promise<TokenCheckFacts | null>>();
    const fresh: string[] = [];
    for (const m of mints) {
      const hit = kept(m);
      if (hit) { jobs.set(m, Promise.resolve(hit)); continue; }
      const shared = inFlight.get(m);
      if (shared) { jobs.set(m, shared); continue; }
      fresh.push(m);
    }
    if (fresh.length > 0) {
      // ONE Jupiter call for everything this request has to read. A FAILED one (network, rate limit, no turn) gives
      // those tokens no answer at all — never "not listed".
      const search = jupiterTokens(fresh);
      for (const m of fresh) {
        const job = search.then((tokens) => {
          if (!tokens) return null;
          if (TOKEN_CHECK_SALE_TESTED_MINTS.includes(m) && tokens.has(m)) saleInputs.set(m, tokens.get(m));
          return one(m, tokens);
        }).catch(() => null).finally(() => { if (inFlight.get(m) === job) inFlight.delete(m); });
        inFlight.set(m, job);
        jobs.set(m, job);
      }
    }
    const out: TokenCheckFacts[] = [];
    await Promise.all(mints.map(async (m) => {
      const f = await jobs.get(m)!;
      if (f) jobs.set(m, Promise.resolve(saleInputs.has(m) ? await withSale(f, saleInputs.get(m)) : f));
    }));
    for (const m of mints) { const f = await jobs.get(m)!; if (f) out.push(f); }
    return out;
  };

  return {
    async check(mints) {
      const unique = [...new Set(mints)].filter((m) => MINT_RE.test(m)).slice(0, TOKEN_CHECK_MAX_MINTS);
      // The whole answer has a deadline. What is still being read then is left out; its read goes on and is kept.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const all = answer(unique).catch(() => [] as TokenCheckFacts[]);
      const late = new Promise<null>((r) => { timer = setTimeout(() => r(null), REQUEST_DEADLINE_MS); });
      const got = await Promise.race([all, late]);
      if (timer) clearTimeout(timer);
      const tokens = got ?? unique.map((m) => kept(m)).filter((f): f is TokenCheckFacts => f != null);
      return { schemaVersion: 1, generatedAt: new Date(now()).toISOString(), tokens };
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
