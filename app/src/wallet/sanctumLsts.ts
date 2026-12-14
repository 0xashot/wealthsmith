/**
 * sanctumLsts — READ-ONLY recognition of the full Sanctum LST universe.
 *
 * Sanctum maintains a public registry of every Sanctum-powered liquid-staking
 * token (245+ LSTs). We fetch it once (cached) and build a mint → { symbol, name }
 * map so ANY held Sanctum LST is identified with its real symbol/name instead of
 * showing as an "Unknown token".
 *
 * The list also says WHICH PROGRAM runs each token and, for a stake-pool token, ITS POOL ACCOUNT (2026-12-14):
 *   - the pool lets `lstApy.ts` read the token's own stake pool directly (one cheap read, accepted only if the pool's
 *     on-chain mint is this token) instead of scanning three programs for it — a scan that public RPCs refuse and
 *     that could time out the APY of every staking token in the wallet;
 *   - the program says whose token it is: the list is "every LST Sanctum can route", NOT "every Sanctum LST". 33 of
 *     its tokens run on the official SPL stake-pool program (BNSOL, PSOL, JSOL, vSOL, …) and one is Lido's stSOL —
 *     those were all shown as "Sanctum" (sanctumProtocolLabel).
 *
 * The registry is served as TOML from a CDN; parsed with a small field extractor
 * (no TOML dependency). READ-ONLY: a single HTTP GET; no signing, no chain writes.
 */
export interface SanctumLstInfo {
  symbol: string;
  name: string;
  /** The list's program name: "SanctumSpl", "SanctumSplMulti", "SPool" (INF), "Spl", "Lido", "Marinade", "ReservePool". */
  program?: string;
  /** The token's stake-pool account, when the list gives one (not for INF, stSOL, mSOL, SOL). */
  pool?: string;
  /**
   * The token's logo, from the list's `logo_uri` — HTTPS only (2026-12-14, Ashot: "add logos"). Shown on the token's
   * Portfolio row the way a Jupiter-verified token's listed logo is; a logo that fails to load falls back to the generic icon.
   */
  logoUri?: string;
}

/** Programs that ARE Sanctum's: its two stake-pool forks, and the Infinity pool (INF). */
const SANCTUM_PROGRAMS: ReadonlySet<string> = new Set(["SanctumSpl", "SanctumSplMulti", "SPool"]);

/**
 * PURE. The protocol a list token is shown under. "Sanctum" only for a token on one of Sanctum's own programs;
 * "Lido" for stSOL; none for a token on the official SPL stake-pool program (its issuer is not Sanctum, and the list
 * does not name it — the Staked Assets row shows the token's own name under its symbol). An entry with no program (an older list shape) keeps
 * "Sanctum", as before.
 */
export function sanctumProtocolLabel(program: string | undefined): string | undefined {
  if (program === undefined) return "Sanctum";
  if (SANCTUM_PROGRAMS.has(program)) return "Sanctum";
  if (program === "Lido") return "Lido";
  return undefined;
}

/** Sanctum's canonical LST list (igneous-labs/sanctum-lst-list), via CDN. */
const SANCTUM_LST_LIST_URL =
  "https://cdn.jsdelivr.net/gh/igneous-labs/sanctum-lst-list@master/sanctum-lst-list.toml";

/** Session cache — the list rarely changes, so fetch/parse it at most once. */
let cache: Map<string, SanctumLstInfo> | null = null;

/** First top-level `key = "value"` in a list block. */
function field(block: string, key: string): string | undefined {
  const m = block.match(new RegExp(`\\b${key}\\s*=\\s*"([^"]*)"`));
  return m ? m[1] : undefined;
}

/** An https URL with no spaces or quotes: the only shape a logo address is accepted in. */
const HTTPS_URL = /^https:\/\/[^\s"'<>]+$/;

/** A base58 account address (32 bytes): the only shape a pool address is accepted in. */
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** PURE. The list's TOML → mint → { symbol, name, program, pool }. Blocks without a mint or symbol are skipped. */
export function parseSanctumLstList(toml: string): Map<string, SanctumLstInfo> {
  const map = new Map<string, SanctumLstInfo>();
  for (const block of toml.split("[[sanctum_lst_list]]").slice(1)) {
    const mint = field(block, "mint");
    const symbol = field(block, "symbol");
    if (!mint || !symbol) continue;
    // `\bprogram` is the pool table's program: "token_program" has no word boundary before "program".
    const program = field(block, "program");
    const pool = field(block, "pool");
    const logoUri = field(block, "logo_uri");
    map.set(mint, {
      symbol,
      name: field(block, "name") ?? symbol,
      ...(program ? { program } : {}),
      ...(pool && ADDRESS.test(pool) ? { pool } : {}),
      ...(logoUri && HTTPS_URL.test(logoUri) ? { logoUri } : {}),
    });
  }
  return map;
}

/** PURE. For lstApy: every list token → its pool (undefined when the list gives none). */
export function sanctumListPools(map: ReadonlyMap<string, SanctumLstInfo> | undefined): Map<string, string | undefined> {
  const pools = new Map<string, string | undefined>();
  for (const [mint, info] of map ?? []) pools.set(mint, info.pool);
  return pools;
}

/** Map of Sanctum LST mint → { symbol, name, program, pool }. Empty (uncached) on failure. */
export async function fetchSanctumLstMap(): Promise<Map<string, SanctumLstInfo>> {
  if (cache) return cache;
  let map = new Map<string, SanctumLstInfo>();
  try {
    const res = await fetch(SANCTUM_LST_LIST_URL);
    if (!res.ok) return map; // don't cache a failure
    map = parseSanctumLstList(await res.text());
    if (map.size > 0) cache = map;
  } catch {
    // best-effort; caller falls back to "Unknown token"
  }
  return map;
}
