/**
 * tokenCheckClient — the app's one request for token-check facts: GET /api/token-check?mints=… on OUR server, which
 * reads Jupiter, DexScreener and the chain. The browser never calls them itself for this.
 *
 * Returns the facts by mint, or null (server off, unreachable, or an answer that does not parse). null shows nothing.
 * Every field is re-checked here: the server is ours, but a chip must never rest on a value of the wrong shape.
 */
import { resolveStakeApiBase } from "../stakeExecution/stakeExecutionClient";
import { TOKEN_CHECK_MAX_MINTS, type TokenCheckCoin, type TokenCheckFacts } from "./tokenCheckContracts";

export const TOKEN_CHECK_PATH = "/api/token-check";

const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const authority = (v: unknown): "active" | "revoked" | null => (v === "active" || v === "revoked" ? v : null);
const boolOrNull = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

function parseCoin(v: unknown): TokenCheckCoin | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return {
    rank: numOrNull(o.rank), marketCapUsd: numOrNull(o.marketCapUsd), volume24hUsd: numOrNull(o.volume24hUsd),
    priceUsd: numOrNull(o.priceUsd), high24hUsd: numOrNull(o.high24hUsd), low24hUsd: numOrNull(o.low24hUsd),
    circulatingSupply: numOrNull(o.circulatingSupply), totalSupply: numOrNull(o.totalSupply),
  };
}

function parseFacts(v: unknown, asked: ReadonlySet<string>): TokenCheckFacts | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.mint !== "string" || !asked.has(o.mint) || typeof o.found !== "boolean" || typeof o.observedAt !== "string") return null;
  return {
    mint: o.mint,
    found: o.found,
    symbol: strOrNull(o.symbol),
    name: strOrNull(o.name),
    trustScore: numOrNull(o.trustScore),
    verified: boolOrNull(o.verified),
    mintAuthority: authority(o.mintAuthority),
    freezeAuthority: authority(o.freezeAuthority),
    honeypot: boolOrNull(o.honeypot),
    holderCount: numOrNull(o.holderCount),
    top10Pct: numOrNull(o.top10Pct),
    liquidityUsd: numOrNull(o.liquidityUsd),
    firstTradedAt: strOrNull(o.firstTradedAt),
    volume24hUsd: numOrNull(o.volume24hUsd),
    buys24h: numOrNull(o.buys24h),
    sells24h: numOrNull(o.sells24h),
    observedAt: o.observedAt,
    ...("coin" in o ? { coin: parseCoin(o.coin) } : {}),
  };
}

export async function fetchTokenChecks(
  mints: readonly string[],
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string } = {},
): Promise<Map<string, TokenCheckFacts> | null> {
  const asked = [...new Set(mints)].slice(0, TOKEN_CHECK_MAX_MINTS);
  if (asked.length === 0) return new Map();
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveStakeApiBase();
  try {
    const res = await fetchImpl(`${base}${TOKEN_CHECK_PATH}?mints=${asked.map(encodeURIComponent).join(",")}`, { method: "GET", signal: opts.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { schemaVersion?: unknown; tokens?: unknown };
    if (body?.schemaVersion !== 1 || !Array.isArray(body.tokens)) return null;
    const askedSet = new Set(asked);
    const out = new Map<string, TokenCheckFacts>();
    for (const t of body.tokens) {
      const f = parseFacts(t, askedSet);
      if (f) out.set(f.mint, f);
    }
    return out;
  } catch {
    return null;
  }
}
