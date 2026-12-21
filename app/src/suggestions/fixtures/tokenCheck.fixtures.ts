/**
 * tokenCheck.fixtures — the long-tail token check (Long Tail hackathon). Facts are REAL CoinGecko answers recorded
 * for the Demo Mode tokens (demoTokenChecks.ts), judged at the moment they were recorded so ages do not drift.
 */
import { assessTokenCheck, tokenCheckSubject, TOKEN_CHECK_WSOL_MINT } from "../tokenCheck/tokenCheckRules";
const isTokenCheckCandidate = (p: WalletPosition): boolean => tokenCheckSubject(p)?.kind === "token";
import { DEMO_TOKEN_CHECKS, DEMO_TOKEN_CHECK_RECORDED_AT } from "../tokenCheck/demoTokenChecks";
import type { TokenCheckFacts } from "../tokenCheck/tokenCheckContracts";
import { createTokenCheckHandler, createTokenCheckService, tokenCheckFactsFrom } from "../../server/tokenCheck/tokenCheckService";
import type { WalletPosition } from "../../wallet/walletPosition";
import { tokenCheckMints } from "../tokenCheck/useTokenChecks";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import type { FixtureCheck } from "./fixtureCheck";

const NOW = Date.parse(DEMO_TOKEN_CHECK_RECORDED_AT);
const DEMO_MINTS: Record<string, string> = {
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  TRUMP: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", CHUBBY: "8GgEJE1ujS52C6TeStRSauqLYa5HFxFUUx2s7Lzkpump",
  CAT: "BqscMS3Kvdhp8oUSwSRBWwqstfCruyMoYVWowqB3pump", AURA: "35Kv7XK83172amaa75erRbxuihA1eiAhGjiery2Wpump",
};
/** By address — CoinGecko's own symbols carry a "$" for some (e.g. "$WIF"). */
const bySymbol = (s: string): TokenCheckFacts | undefined => DEMO_TOKEN_CHECKS.find((f) => f.mint === DEMO_MINTS[s.toUpperCase()]);
const unknown = (): TokenCheckFacts | undefined => DEMO_TOKEN_CHECKS.find((f) => !f.found);
const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

const token = (over: Partial<WalletPosition>): WalletPosition => ({
  id: "t", source: "wallet", type: "token", symbol: "BONK", name: "Bonk", mint: MINT, amount: "1", uiAmount: 1, decimals: 5, ...over,
} as WalletPosition);

export async function runTokenCheckFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  add("TK-1: every plain wallet token is checked as a token; SOL and stablecoins as their own kinds; staking tokens, NFTs and protocol rows not at all", (() => {
    const yes = [token({}), token({ symbol: "WIF", name: "dogwifhat" }), token({ symbol: "?", name: "Unknown token" })];
    const sol = tokenCheckSubject(token({ type: "native", symbol: "SOL", name: "Solana", mint: undefined }));
    const wsol = tokenCheckSubject(token({ symbol: "SOL", name: "Wrapped SOL", mint: TOKEN_CHECK_WSOL_MINT }));
    const stables = [token({ symbol: "USDC", name: "USD Coin" }), token({ symbol: "USDY", name: "Ondo US Dollar Yield" })].map(tokenCheckSubject);
    const none = [
      token({ type: "lst", symbol: "JitoSOL", name: "Jito Staked SOL" }),
      token({ decimals: 0, symbol: "?", name: "Unknown token" }),
      token({ source: "kamino", type: "protocol" }),
      token({ mint: undefined }),
    ];
    return yes.every(isTokenCheckCandidate) && sol?.kind === "sol" && sol.mint === TOKEN_CHECK_WSOL_MINT && wsol?.kind === "sol"
      && stables.every((s) => s?.kind === "stable") && none.every((p) => tokenCheckSubject(p) === null);
  })(), "tokens: BONK, WIF, an unnamed token · SOL (asked as wrapped SOL) · USDC / USDY stable · never JitoSOL / an NFT / a protocol row / no mint");

  add("TK-1b: a registry token tagged with its issuer but held in the wallet (USDH \"hubble\", USDY \"ondo\") is checked as a stable; the same token reported by a protocol is not (2026-12-21)", (() => {
    const usdh = tokenCheckSubject(token({ source: "hubble", symbol: "USDH", name: "USDH Stablecoin", mint: "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", decimals: 6, detection: "direct_wallet_balance" }));
    const usdy = tokenCheckSubject(token({ source: "ondo", symbol: "USDY", name: "Ondo US Dollar Yield", decimals: 6, detection: "direct_wallet_balance" }));
    const viaProtocol = tokenCheckSubject(token({ source: "hubble", symbol: "USDH", name: "USDH Stablecoin", detection: "protocol_api" }));
    const protocolRow = tokenCheckSubject(token({ source: "kamino", type: "protocol", detection: "protocol_api" }));
    return usdh?.kind === "stable" && usdy?.kind === "stable" && viaProtocol === null && protocolRow === null;
  })(), "USDH / USDY in the wallet checked; protocol-reported rows not");

  add("TK-2: an unnamed token whose symbol happens to be USDC is still checked — only the registry's dollar is skipped", (() =>
    isTokenCheckCandidate(token({ symbol: "USDC", name: "Unknown token" }))
  )(), "a fake 'USDC' outside the registry is exactly what the check is for");

  add("TK-3: recorded real tokens get the verdicts the approved rules give", (() => {
    const v = (s: string) => assessTokenCheck(bySymbol(s), NOW).verdict;
    return v("BONK") === "no_red_flags" && v("WIF") === "no_red_flags" && v("TRUMP") === "caution"
      && v("CAT") === "high_risk" && v("AURA") === "high_risk" && v("CHUBBY") === "caution"
      && assessTokenCheck(unknown(), NOW).verdict === "no_data";
  })(), "BONK/WIF no red flags · TRUMP caution (top 10 own 88%) · $CAT high risk (tiny pool) · AURA high risk ($2 pool) · Chubby caution · unknown no data");

  add("TK-4: the reasons for the verdict come first, in plain words", (() => {
    // An unverified token whose creator can still mint and freeze (no demo meme has that — launchpads revoke both).
    const ant = assessTokenCheck({ ...bySymbol("CHUBBY")!, mintAuthority: "active", freezeAuthority: "active" }, NOW).facts;
    const trump = assessTokenCheck(bySymbol("TRUMP"), NOW).facts;
    return ant[0]?.tone === "risk" && ant[0].key === "mint" && /dilute/.test(ant[0].note ?? "") && ant[1]?.tone === "risk" && ant[1].key === "freeze"
      && trump[0]?.tone === "caution" && trump[0].label === "Top 10 holders" && trump[0].value === "88% of supply";
  })(), "an unverified token that can be minted and frozen leads with mint then freeze; TRUMP leads with holder concentration");

  add("TK-5: a VERIFIED token whose issuer can still mint or freeze shows it as information, not a risk", (() => {
    const base = bySymbol("WIF")!;
    const r = assessTokenCheck({ ...base, verified: true, mintAuthority: "active", freezeAuthority: "active" }, NOW);
    return r.verdict === "no_red_flags" && r.facts.filter((f) => f.key === "mint" || f.key === "freeze").every((f) => f.tone === "info");
  })(), "how stablecoins and tokenized stocks work");

  add("TK-6: a honeypot flag wins over everything; a mostly-selling day needs enough trades to count", (() => {
    const base = bySymbol("BONK")!;
    const honeypot = assessTokenCheck({ ...base, honeypot: true }, NOW).verdict === "cant_sell";
    const fewTrades = assessTokenCheck({ ...base, buys24h: 2, sells24h: 15 }, NOW).verdict === "no_red_flags";
    const dumping = assessTokenCheck({ ...base, buys24h: 10, sells24h: 30 }, NOW).verdict === "caution";
    return honeypot && fewTrades && dumping;
  })(), "honeypot → Can't sell; 17 trades never trip the sell ratio; 10 buys vs 30 sells does");

  add("TK-7: the normalizer reads only what it needs and never invents a value", (() => {
    const info = { data: { attributes: { symbol: "X", name: "X Token", gt_score: 140, gt_verified: "yes", mint_authority: "maybe", freeze_authority: "no", is_honeypot: "unknown", holders: { count: "12", distribution_percentage: { top_10: "0" } } } } };
    const pair = (base: string, quote: string) => ({ base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${quote}` } } });
    const pools = { data: [
      { relationships: pair(MINT, WSOL), attributes: { reserve_in_usd: "5000.5", pool_created_at: "2026-11-30T00:00:00Z", volume_usd: { h24: "100" }, transactions: { h24: { buys: 3, sells: 4 } } } },
      { relationships: pair(MINT, USDC), attributes: { reserve_in_usd: "9", pool_created_at: "2026-11-01T00:00:00Z", volume_usd: { h24: "50" }, transactions: { h24: { buys: 1, sells: 1 } } } },
    ] };
    const f = tokenCheckFactsFrom(MINT, info, pools, "2026-12-02T00:00:00.000Z");
    const none = tokenCheckFactsFrom(MINT, null, null, "2026-12-02T00:00:00.000Z");
    return f.found && f.trustScore === null && f.verified === null && f.mintAuthority === null && f.freezeAuthority === "revoked"
      && f.honeypot === null && f.top10Pct === null && f.holderCount === 12 && f.liquidityUsd === 5000.5
      && f.firstTradedAt === "2026-11-01T00:00:00.000Z" && f.buys24h === 4 && f.sells24h === 5 && f.volume24hUsd === 150
      && !none.found && none.liquidityUsd === null;
  })(), "score out of range, a non-boolean 'verified', an unknown authority word, 'unknown' honeypot and a 0% top-10 all stay unknown; main pool = largest trusted pool; age = oldest pool; 24h summed");

  add("TK-18: a pool against a token of someone's own, priced at anything, never counts — only pools against SOL, USDC or USDT do", (() => {
    const pair = (base: string, quote: string) => ({ base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${quote}` } } });
    const FAKE = "MoNeRoFakeToken111111111111111111111111111";
    const tx = (buys: number, sells: number) => ({ h24: { buys, sells } });
    // Wrapped SOL as CoinGecko ranked it on 2026-12-02: a $2.3B "MONERO / SOL" pool first, the real SOL / USDC second.
    const pools = { data: [
      { relationships: pair(FAKE, WSOL), attributes: { reserve_in_usd: "2321331544", pool_created_at: "2026-11-01T00:00:00Z", volume_usd: { h24: "1900106" }, transactions: tx(100, 82) } },
      { relationships: pair(WSOL, USDC), attributes: { reserve_in_usd: "19113248", pool_created_at: "2024-01-01T00:00:00Z", volume_usd: { h24: "75274549" }, transactions: tx(40000, 40739) } },
      { relationships: pair(WSOL, USDT), attributes: { reserve_in_usd: "3000000", pool_created_at: "2024-06-01T00:00:00Z", volume_usd: { h24: "1000" }, transactions: tx(10, 20) } },
    ] };
    const sol = tokenCheckFactsFrom(WSOL, null, pools, "2026-12-02T00:00:00.000Z");
    // A token that is the QUOTE side of its pool: CoinGecko's buys/sells are of the base token, so they flip.
    const quoted = tokenCheckFactsFrom(MINT, null, { data: [{ relationships: pair(USDC, MINT), attributes: { reserve_in_usd: "70000", transactions: tx(5, 9) } }] }, "2026-12-02T00:00:00.000Z");
    const onlyMeme = tokenCheckFactsFrom(MINT, null, { data: [{ relationships: pair(MINT, FAKE), attributes: { reserve_in_usd: "9999999", transactions: tx(1, 1) } }] }, "2026-12-02T00:00:00.000Z");
    return sol.liquidityUsd === 19113248 && sol.buys24h === 40010 && sol.sells24h === 40759 && sol.firstTradedAt === "2024-01-01T00:00:00.000Z"
      && quoted.liquidityUsd === 70000 && quoted.buys24h === 9 && quoted.sells24h === 5
      && onlyMeme.found && onlyMeme.liquidityUsd === null && onlyMeme.buys24h === null;
  })(), "wrapped SOL: $19M (SOL / USDC), not the fake $2.3B; a token paired only with another meme has unknown liquidity");

  // Server: switch, key, validation, the CoinGecko calls it makes, caching and failure.
  const calls: string[] = [];
  const headers: string[] = [];
  let failNext = false;
  const fetchStub = (async (url: string, init?: { headers?: Record<string, string> }) => {
    calls.push(url);
    headers.push(init?.headers?.["x-cg-pro-api-key"] ?? "");
    if (failNext) return new Response("{}", { status: 429 });
    if (url.includes("/info")) return new Response(JSON.stringify({ data: { attributes: { symbol: "BONK", gt_verified: true, mint_authority: "no", freeze_authority: "no" } } }), { status: 200 });
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  }) as unknown as typeof fetch;
  let clock = NOW;
  const envOn = (k: string) => (k === "TOKEN_CHECK_ENABLED" ? "true" : k === "COINGECKO_API_KEY" ? "test-key" : undefined);
  const service = createTokenCheckService({ env: envOn, fetchImpl: fetchStub, now: () => clock });
  const handler = createTokenCheckHandler({ env: envOn, service });
  const q = (s: string) => new URLSearchParams(s);

  const off = await createTokenCheckHandler({ env: (k) => (k === "COINGECKO_API_KEY" ? "test-key" : undefined), service })(q(`mints=${MINT}`));
  const noKey = await createTokenCheckHandler({ env: (k) => (k === "TOKEN_CHECK_ENABLED" ? "true" : undefined), service })(q(`mints=${MINT}`));
  add("TK-8: switched off, or without a key, the route answers 503 and calls CoinGecko not once", off.status === 503 && noKey.status === 503 && calls.length === 0,
    `off ${off.status}, no key ${noKey.status}, CoinGecko calls ${calls.length}`);

  const bad = await handler(q("mints=not-a-mint"));
  const empty = await handler(q(""));
  const tooMany = await handler(q(`mints=${Array.from({ length: 26 }, () => MINT).join(",")}`));
  add("TK-9: anything but a list of up to 25 token addresses is refused before any call", bad.status === 400 && empty.status === 400 && tooMany.status === 400 && calls.length === 0,
    `bad ${bad.status}, empty ${empty.status}, 26 mints ${tooMany.status}`);

  const first = await handler(q(`mints=${MINT},${MINT}`));
  const afterFirst = calls.length;
  const second = await handler(q(`mints=${MINT}`));
  const doc = first.body as { tokens: TokenCheckFacts[] };
  add("TK-10: two CoinGecko calls per token (info + pools), the key only in CoinGecko's header, repeats answered from memory", first.status === 200 && doc.tokens.length === 1
    && afterFirst === 2 && calls.length === 2 && second.status === 200
    && calls.every((u) => u.startsWith("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/") && !u.includes("test-key"))
    && headers.every((h) => h === "test-key"),
    `calls ${calls.length}, tokens ${doc.tokens.length}`);

  clock += 11 * 60_000;
  failNext = true;
  const failed = await handler(q(`mints=${MINT}`));
  add("TK-11: a failed read (rate limit, outage) leaves the token out — never reported as 'not listed'",
    failed.status === 200 && (failed.body as { tokens: unknown[] }).tokens.length === 0, "429 from CoinGecko → no facts for that token");

  add("TK-12: the app asks about its most valuable tokens first, each once, and never more than 25", (() => {
    const many = Array.from({ length: 30 }, (_, i) => token({ id: `t${i}`, mint: `${MINT.slice(0, -2)}${String(i).padStart(2, "A").replace(/[0OIl]/g, "A")}`, valueUsd: i }));
    const mints = tokenCheckMints([...many, many[29]!]);
    return mints.length === 25 && mints[0] === many[29]!.mint && new Set(mints).size === 25 && !mints.includes(many[0]!.mint!);
  })(), "30 tokens → the 25 most valuable, no duplicates");

  add("TK-13: the browser never calls CoinGecko and never sees the key — only our server does", (() => {
    const root = join(process.cwd(), "src");
    const appSide = [
      ...readdirSync(join(root, "suggestions/tokenCheck")).map((f) => join(root, "suggestions/tokenCheck", f)),
      join(root, "components/TokenCheckDrawer.tsx"), join(root, "components/LiquidAssetsCard.tsx"),
    ].filter((f) => !f.endsWith("tokenCheckCopy.ts")).map((f) => readFileSync(f, "utf8"))
      // Code only: a comment may name the server's variable to explain where the key lives.
      .map((t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")).join("\n");
    const server = readFileSync(join(root, "server/tokenCheck/tokenCheckService.ts"), "utf8");
    const anywhere = [appSide, server, readFileSync(join(process.cwd(), "vite.config.ts"), "utf8")].join("\n");
    return !/coingecko\.com\/api\/v3|pro-api\.coingecko|x-cg-pro-api-key|COINGECKO_API_KEY/.test(appSide)
      && /x-cg-pro-api-key/.test(server) && !/VITE_COINGECKO|VITE_TOKEN_CHECK/.test(anywhere);
  })(), "no CoinGecko URL, header or key name in app code; no VITE_ variable for it anywhere");

  add("TK-16: SOL reads the coin's own market data and nothing from wrapped SOL; USDC/USDT lead with theirs; neither ever gets a caution", (() => {
    const sol = DEMO_TOKEN_CHECKS.find((f) => f.mint === TOKEN_CHECK_WSOL_MINT);
    const usdt = DEMO_TOKEN_CHECKS.find((f) => f.mint === USDT);
    if (!sol || !usdt || !sol.coin || !usdt.coin) return false;
    const s = assessTokenCheck(sol, NOW, "sol");
    const u = assessTokenCheck(usdt, NOW, "stable");
    const asToken = assessTokenCheck({ ...usdt, coin: undefined }, NOW, "token");
    const keys = (a: { facts: { key: string }[] }) => a.facts.map((f) => f.key).join(",");
    return s.verdict === "no_red_flags" && keys(s) === "market,volume,supply,freeze"
      && s.facts[0]!.label === "Market value" && /^\$[\d.]+B$/.test(s.facts[0]!.value) && /^Ranked #\d+ of all coins\.$/.test(s.facts[0]!.note ?? "")
      && /New SOL is created every epoch as staking rewards\./.test(s.facts[2]!.note ?? "")
      && u.verdict === "no_red_flags" && keys(u).startsWith("market,volume,peg,") && !/liquidity|trades|score|age/.test(keys(u))
      && u.facts.find((f) => f.key === "holders")?.tone === "info" && !u.facts.some((f) => f.tone === "caution")
      && asToken.verdict === "caution";
  })(), "SOL: market value, 24h volume, supply, cannot be frozen · USDT: market value, volume, $1 range, then issuer facts · as a plain token USDT would be Use caution");

  {
    // TK-19: the coin data for SOL / USDC / USDT is ONE call for all three, kept like the rest; a failed one is not kept.
    const urls: string[] = [];
    let marketsDown = true;
    const stub = (async (url: string) => {
      urls.push(url);
      if (url.includes("/coins/markets")) {
        if (marketsDown) return new Response("{}", { status: 503 });
        return new Response(JSON.stringify([{ id: "solana", market_cap_rank: 7, market_cap: 4.29e10, total_volume: 2.2e9, circulating_supply: 5.9e8, total_supply: 6.4e8, current_price: 72.5, high_24h: 74, low_24h: 72 }, { id: "tether", market_cap_rank: 3, market_cap: 1.8e11, total_volume: 6e10, current_price: 1, high_24h: 1.001, low_24h: 0.999 }]), { status: 200 });
      }
      if (url.includes("/info")) return new Response(JSON.stringify({ data: { attributes: { symbol: "X", gt_verified: true } } }), { status: 200 });
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    let t = NOW;
    const env = (k: string) => (k === "TOKEN_CHECK_ENABLED" ? "true" : k === "COINGECKO_API_KEY" ? "test-key" : undefined);
    const svc = createTokenCheckService({ env, fetchImpl: stub, now: () => t });
    const down = await svc.check([TOKEN_CHECK_WSOL_MINT, MINT]);
    const downSol = down.tokens.find((f) => f.mint === TOKEN_CHECK_WSOL_MINT);
    const downBonk = down.tokens.find((f) => f.mint === MINT);
    marketsDown = false;
    t += 1000;
    const up = await svc.check([TOKEN_CHECK_WSOL_MINT, USDT, MINT]);
    const again = await svc.check([TOKEN_CHECK_WSOL_MINT, USDT]);
    const marketCalls = urls.filter((u) => u.includes("/coins/markets"));
    const upSol = up.tokens.find((f) => f.mint === TOKEN_CHECK_WSOL_MINT);
    const upUsdt = up.tokens.find((f) => f.mint === USDT);
    const upBonk = up.tokens.find((f) => f.mint === MINT);
    add("TK-19: SOL, USDC and USDT share ONE coin-data call, kept like the rest; when it fails SOL says its figures aren't available, and other tokens never carry it",
      downSol?.coin === null && assessTokenCheck(downSol, NOW, "sol").facts[0]?.value === "Not available right now"
        && downBonk !== undefined && !("coin" in downBonk)
        && marketCalls.length === 2 && /ids=solana,usd-coin,tether/.test(marketCalls[1]!)
        && upSol?.coin?.rank === 7 && upUsdt?.coin?.rank === 3 && upBonk !== undefined && !("coin" in upBonk)
        && again.tokens.find((f) => f.mint === TOKEN_CHECK_WSOL_MINT)?.coin?.rank === 7,
      `coin calls ${marketCalls.length} (failed, then one for all three; the repeat answered from memory)`);
  }

  add("TK-17: a verified token has no age line; an unverified one keeps it", (() => {
    const bonk = assessTokenCheck(bySymbol("BONK"), NOW);
    const chubby = assessTokenCheck(bySymbol("CHUBBY"), NOW);
    return !bonk.facts.some((f) => f.key === "age") && chubby.facts.some((f) => f.key === "age");
  })(), "Ashot, 2026-12-02");

  add("TK-15: 'No red flags' shows no chip; the row still opens the drawer — and the drawer has no 'Token check' label or recorded date", (() => {
    const drawer = readFileSync(join(process.cwd(), "src/components/TokenCheckDrawer.tsx"), "utf8");
    return /if \(verdict === "no_red_flags"\) return null;/.test(drawer) && !/token-check__eyebrow|tokenCheckRecordedOn/.test(drawer);
  })(), "Ashot, 2026-12-02");

  add("TK-14: a row gets a chip only once its facts are in — never 'No market data' while loading or after a failed read", (() => {
    const card = readFileSync(join(process.cwd(), "src/components/LiquidAssetsCard.tsx"), "utf8");
    return /const checked = subject \? tokenChecks\.get\(subject\.mint\) : undefined;/.test(card) && /\{checked && <TokenCheckChip facts=\{checked\} kind=\{subject\?\.kind\} \/>\}/.test(card)
      && /className: "portfolio-table__row--opens"/.test(card);
  })(), "chip renders from the facts map only");

  add("TK-18: no component or hook calls a hook after an early return — the Portfolio page went blank for real wallets (React #310) when the token check put hooks above Liquid Assets' loading return", (() => {
    const offenders = hooksAfterEarlyReturn(join(process.cwd(), "src"));
    if (offenders.length > 0) console.log(`  TK-18 offenders:\n    ${offenders.join("\n    ")}`);
    return offenders.length === 0;
  })(), "2026-12-03 production incident");

  return checks;
}

/** Every `useX(...)` called directly in a component or hook body after one of that body's own `return` statements. */
function hooksAfterEarlyReturn(root: string): string[] {
  const files: string[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts")) files.push(p);
    }
  };
  walk(root);
  const isHook = (n: string): boolean => /^use[A-Z0-9]/.test(n);
  const isFn = (n: ts.Node): n is ts.FunctionLikeDeclaration =>
    ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
  const nameOf = (n: ts.FunctionLikeDeclaration): string | null => {
    if (n.name && ts.isIdentifier(n.name)) return n.name.text;
    const p = n.parent;
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
    if (ts.isCallExpression(p) && ts.isVariableDeclaration(p.parent) && ts.isIdentifier(p.parent.name)) return p.parent.name.text;
    return null;
  };
  /** Visits this body's own nodes, not those of functions nested inside it. */
  const own = (body: ts.Node, f: (n: ts.Node) => void): void => {
    const visit = (n: ts.Node): void => { if (n !== body && isFn(n)) return; f(n); ts.forEachChild(n, visit); };
    visit(body);
  };
  const out: string[] = [];
  for (const file of files) {
    const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node): void => {
      if (isFn(n) && n.body && ts.isBlock(n.body)) {
        const name = nameOf(n);
        if (name && (/^[A-Z]/.test(name) || isHook(name))) {
          const body = n.body;
          const returnEnds: number[] = [];
          own(body, (x) => { if (ts.isReturnStatement(x)) returnEnds.push(x.getEnd()); });
          if (returnEnds.length > 0) {
            const firstEnd = Math.min(...returnEnds);
            own(body, (x) => {
              if (!ts.isCallExpression(x)) return;
              const e = x.expression;
              const hook = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : null;
              if (hook && isHook(hook) && x.getStart() > firstEnd) {
                out.push(`${file.slice(root.length + 1)}:${src.getLineAndCharacterOfPosition(x.getStart()).line + 1} ${name} calls ${hook}() after a return`);
              }
            });
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  return out;
}
