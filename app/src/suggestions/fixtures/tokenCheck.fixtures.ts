/**
 * tokenCheck.fixtures — the long-tail token check (Long Tail hackathon). Facts are REAL answers (CoinGecko's, the source then) recorded
 * for the Demo Mode tokens (demoTokenChecks.ts), judged at the moment they were recorded so ages do not drift.
 */
import { assessTokenCheck, tokenCheckSubject, TOKEN_CHECK_WSOL_MINT } from "../tokenCheck/tokenCheckRules";
const isTokenCheckCandidate = (p: WalletPosition): boolean => tokenCheckSubject(p)?.kind === "token";
import { DEMO_TOKEN_CHECKS, DEMO_TOKEN_CHECK_RECORDED_AT } from "../tokenCheck/demoTokenChecks";
import { TOKEN_CHECK_SALE_TESTED_MINTS, type TokenCheckFacts } from "../tokenCheck/tokenCheckContracts";
import { createTokenCheckHandler, createTokenCheckService, isTokenCheckEnabled, tokenCheckFactsFrom, tokenCheckSolCoinFrom, top10PctFrom } from "../../server/tokenCheck/tokenCheckService";
import { TOKEN_CHECK_FACT_COPY, TOKEN_CHECK_SOURCES, TOKEN_CHECK_VERDICT_SUMMARY } from "../tokenCheck/tokenCheckCopy";
import { goldSellBlockedFrom } from "../tokenCheck/useGoldSellBlocked";
import { APPROVED_GOLD_MINT } from "../../wallet/goldClass";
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

  const pairOf = (base: string, quote: string, usd: number | null, created: number | null, buys: number, sells: number, volume = 0) =>
    ({ chainId: "solana", baseToken: { address: base }, quoteToken: { address: quote }, liquidity: usd == null ? null : { usd }, pairCreatedAt: created, txns: { h24: { buys, sells } }, volume: { h24: volume } });

  add("TK-7: the normalizer reads only what it needs and never invents a value", (() => {
    // Jupiter's record: an authority is "active" only as an address, "revoked" only when Jupiter says disabled.
    const token = { id: MINT, symbol: "X", name: "X Token", isVerified: "yes", mintAuthority: "maybe", audit: { freezeAuthorityDisabled: true, topHoldersPercentage: 5.25 }, holderCount: "12", organicScore: 97,
      firstPool: { createdAt: "2026-10-15T00:00:00Z" }, stats24h: { numBuys: 30, numSells: 41, buyVolume: 100.5, sellVolume: 50 }, totalSupply: 1000 };
    const pairs = [
      pairOf(MINT, WSOL, 5000.5, Date.parse("2026-11-30T00:00:00Z"), 3, 4, 100),
      pairOf(MINT, USDC, 9, Date.parse("2026-11-01T00:00:00Z"), 1, 1, 50),
    ];
    const f = tokenCheckFactsFrom(MINT, token, { pairs, top10Pct: 0 }, "2026-12-02T00:00:00.000Z");
    // A token Jupiter does not know, listed by DexScreener: its pools stand in for the trades and the age.
    const poolsOnly = tokenCheckFactsFrom(MINT, null, { pairs }, "2026-12-02T00:00:00.000Z");
    const none = tokenCheckFactsFrom(MINT, null, { pairs: [] }, "2026-12-02T00:00:00.000Z");
    const paxg = tokenCheckFactsFrom(MINT, { id: MINT, mintAuthority: "vrmi2ELTKnUYZnNMiv6nkZv5SKptA2uu9nFSYrehgj1", freezeAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk", audit: {}, isVerified: true }, { cantSell: true, top10Pct: 93.17 }, "2026-12-02T00:00:00.000Z");
    return f.found && f.trustScore === null && f.verified === null && f.mintAuthority === null && f.freezeAuthority === "revoked"
      && f.honeypot === null && f.top10Pct === null && f.holderCount === 12 && f.liquidityUsd === 5000.5
      && f.firstTradedAt === "2026-10-15T00:00:00.000Z" && f.buys24h === 30 && f.sells24h === 41 && f.volume24hUsd === 150.5
      && poolsOnly.found && poolsOnly.mintAuthority === null && poolsOnly.firstTradedAt === "2026-11-01T00:00:00.000Z" && poolsOnly.buys24h === 4 && poolsOnly.sells24h === 5 && poolsOnly.volume24hUsd === 150
      && !none.found && none.liquidityUsd === null
      && paxg.mintAuthority === "active" && paxg.freezeAuthority === "active" && paxg.verified === true && paxg.honeypot === true && paxg.top10Pct === 93.17
      && top10PctFrom([{ uiAmountString: "600" }, { uiAmountString: "331.7" }], 1000) === 93.17 && top10PctFrom([], 1000) === null && top10PctFrom([{ uiAmountString: "5" }], null) === null
      && top10PctFrom(Array.from({ length: 20 }, () => ({ uiAmountString: "10" })), 1000) === 10 && top10PctFrom([{ uiAmountString: "5000" }], 1000) === null;
  })(), "no trust score from any source; a non-boolean 'verified', an authority that is not an address, Jupiter's own 'top holders' figure and a 0% top-10 all stay unknown; main pool = largest trusted pool; first pool and 24h trades are Jupiter's, the pools' own only where Jupiter does not know the token; top 10 = the ten largest accounts over the supply");

  add("TK-18: a pool against a token of someone's own, priced at anything, never counts — only pools against SOL, USDC or USDT do", (() => {
    const FAKE = "MoNeRoFakeToken111111111111111111111111111";
    const OTHER = "9PYSXuv2pump1111111111111111111111111111111";
    // Wrapped SOL as CoinGecko ranked it on 2026-12-02: a $2.3B "MONERO / SOL" pool first, the real SOL / USDC second.
    const pairs = [
      pairOf(FAKE, WSOL, 2321331544, Date.parse("2026-11-01T00:00:00Z"), 100, 82, 1900106),
      pairOf(WSOL, USDC, 19113248, Date.parse("2024-01-01T00:00:00Z"), 40000, 40739, 75274549),
      pairOf(WSOL, USDT, 3000000, Date.parse("2024-06-01T00:00:00Z"), 10, 20, 1000),
    ];
    const sol = tokenCheckFactsFrom(WSOL, null, { pairs }, "2026-12-02T00:00:00.000Z");
    // A token that is the QUOTE side of its pool: a pool's buys/sells are of the base token, so they flip.
    const quoted = tokenCheckFactsFrom(MINT, null, { pairs: [pairOf(USDC, MINT, 70000, null, 5, 9)] }, "2026-12-02T00:00:00.000Z");
    const onlyMeme = tokenCheckFactsFrom(MINT, null, { pairs: [pairOf(MINT, FAKE, 9999999, null, 1, 1)] }, "2026-12-02T00:00:00.000Z");
    // DexScreener pads a token's list with other tokens' pools, and a bonding-curve pool has no liquidity figure.
    const padded = tokenCheckFactsFrom(MINT, null, { pairs: [pairOf(OTHER, WSOL, 500000, null, 9, 9), pairOf(MINT, WSOL, null, null, 2, 3), pairOf(MINT, USDC, 1200, null, 1, 1)] }, "2026-12-02T00:00:00.000Z");
    const strangersOnly = tokenCheckFactsFrom(MINT, null, { pairs: [pairOf(OTHER, WSOL, 500000, null, 9, 9)] }, "2026-12-02T00:00:00.000Z");
    // No pool DexScreener can size: Jupiter's figure stands in while it is small, and is not believed when it is large.
    const dead = (pairs: unknown[] | undefined, liq: number | null = null) => tokenCheckFactsFrom(MINT, { id: MINT, liquidity: liq, holderCount: 1 }, { pairs }, "2026-12-02T00:00:00.000Z").liquidityUsd;
    const noPool = assessTokenCheck({ ...bySymbol("BONK")!, liquidityUsd: 0 }, NOW);
    const curve = (liq: number, pairs: unknown[] = [pairOf(MINT, USDC, null, null, 30, 23)]) => tokenCheckFactsFrom(MINT, { id: MINT, liquidity: liq }, { pairs }, "2026-12-02T00:00:00.000Z").liquidityUsd;
    return sol.liquidityUsd === 19113248 && sol.buys24h === 40010 && sol.sells24h === 40759 && sol.firstTradedAt === "2024-01-01T00:00:00.000Z"
      && quoted.liquidityUsd === 70000 && quoted.buys24h === 9 && quoted.sells24h === 5
      && onlyMeme.found && onlyMeme.liquidityUsd === null && onlyMeme.buys24h === null
      && padded.liquidityUsd === 1200 && padded.buys24h === 3 && padded.sells24h === 4 && !strangersOnly.found
      && curve(12223.09) === 12223.09 && curve(618) === 618 && curve(9_900_000) === null && curve(50_000) === null && curve(12223.09, [pairOf(MINT, USDC, 80_000, null, 1, 1)]) === 80_000
      // No pool anywhere is a settled zero, and High risk — only when Jupiter knows the token and DexScreener ANSWERED with none of its pools.
      && dead([]) === 0 && dead(undefined) === null && dead([pairOf(MINT, USDC, null, null, 1, 1)]) === null && dead([pairOf(MINT, FAKE, 500, null, 1, 1)]) === null && dead([], 9_900_000) === null
      && tokenCheckFactsFrom(MINT, null, { pairs: [] }, "2026-12-02T00:00:00.000Z").liquidityUsd === null
      && noPool.verdict === "high_risk" && noPool.facts[0]?.key === "liquidity" && noPool.facts[0].value === "None found" && assessTokenCheck({ ...bySymbol("BONK")!, liquidityUsd: null }, NOW).verdict !== "high_risk";
  })(), "wrapped SOL: $19M (SOL / USDC), not the fake $2.3B; a token paired only with another meme has unknown liquidity; another token's pool in the list is not ours; with no pool to size, Jupiter's liquidity figure is used only under $50,000; no pool anywhere at all is High risk (owner, 2026-12-29)");

  // Server: switch, validation, the outside calls it makes, caching and failure.
  // Built from fragments: no fixture file holds a full API address as one literal (16H-G-BJ).
  const JUP = "https://" + "api.jup.ag", DEX = "https://" + "api.dexscreener.com";
  const PAXG = TOKEN_CHECK_SALE_TESTED_MINTS[0]!;
  const RPC = "https://rpc.example/secret-path";
  const calls: string[] = [];
  const jupiterKeys: Array<{ url: string; key: string }> = [];
  const keysElsewhere: string[] = [];
  const down = { jupiter: false, dex: false, rpc: false, rpcBusy: false };
  let quote: { status: number; body: unknown } = { status: 200, body: { outAmount: "49000000" } };
  const jupToken = (id: string) => id === PAXG
    ? { id, symbol: "PAXG", name: "PAX Gold", decimals: 6, usdPrice: 3588.2, totalSupply: 1000, isVerified: true, mintAuthority: "vrmi2ELTKnUYZnNMiv6nkZv5SKptA2uu9nFSYrehgj1", freezeAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk", audit: {}, holderCount: 1862 }
    : id === WSOL ? { id, symbol: "SOL", name: "Wrapped SOL", decimals: 9, usdPrice: 60.2, mcap: 3.59e10, circSupply: 5.967e8, totalSupply: 6.4e8, isVerified: true, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true } }
    : { id, symbol: "BONK", decimals: 5, usdPrice: 0.0000019, totalSupply: 1000, isVerified: true, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true }, holderCount: 1018979 };
  const UNLISTED = "9nX2FN47mqwYNhLaDkqJEkwvYpHUwHoeo3grKDsMei1y";
  const fetchStub = (async (url: string, init?: { headers?: Record<string, string>; body?: string }) => {
    calls.push(url);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.startsWith(JUP + "/")) jupiterKeys.push({ url, key: init?.headers?.["x-api-key"] ?? "" });
    else if (/x-api-key|test-key/i.test(JSON.stringify(init?.headers ?? {}))) keysElsewhere.push(url);
    if (url.startsWith(JUP + "/tokens/v2/search?query=")) {
      if (down.jupiter) return json({}, 429);
      return json(url.split("query=")[1]!.split(",").filter((m) => m !== UNLISTED).map(jupToken));
    }
    if (url.startsWith(JUP + "/swap/v1/quote?")) return json(quote.body, quote.status);
    if (url.startsWith(DEX + "/token-pairs/v1/solana/")) {
      if (down.dex) return json({}, 500);
      const m = url.split("/solana/")[1]!;
      return json(m === UNLISTED ? [] : [pairOf(m, USDC, 4552.75, Date.parse("2026-06-25T00:00:00Z"), 15, 20)]);
    }
    if (url === RPC) {
      if (down.rpc) return json({}, 503);
      if (down.rpcBusy) return json({ jsonrpc: "2.0", error: { code: -32005, message: "Node is behind" }, id: 1 });
      const mint = (JSON.parse(init?.body ?? "{}") as { params?: [string] }).params?.[0];
      if (mint === USDC) return json({ jsonrpc: "2.0", error: { code: -32600, message: "Too many accounts requested" }, id: 1 });
      return json({ jsonrpc: "2.0", id: 1, result: { value: [{ uiAmountString: "600" }, { uiAmountString: "331.7" }] } });
    }
    return json({}, 404);
  }) as unknown as typeof fetch;
  let clock = NOW;
  const envOn = (k: string) => (k === "TOKEN_CHECK_ENABLED" ? "true" : k === "SOLANA_RPC_URL" ? RPC : k === "JUPITER_API_KEY" ? "test-key" : undefined);
  // Waiting for a Jupiter turn moves this clock instead of real time.
  const service = createTokenCheckService({ env: envOn, fetchImpl: fetchStub, now: () => clock, sleep: (ms) => Promise.resolve().then(() => { clock += ms; }) });
  const handler = createTokenCheckHandler({ env: envOn, service });
  const q = (s: string) => new URLSearchParams(s);

  const off = await createTokenCheckHandler({ env: (k) => (k === "SOLANA_RPC_URL" ? RPC : undefined), service })(q(`mints=${MINT}`));
  add("TK-8: switched off, the route answers 503 and makes not one outside call; switched on it needs no key of its own", off.status === 503 && calls.length === 0 && isTokenCheckEnabled((k) => (k === "TOKEN_CHECK_ENABLED" ? "true" : undefined)),
    `off ${off.status}, outside calls ${calls.length}`);

  const bad = await handler(q("mints=not-a-mint"));
  const empty = await handler(q(""));
  const tooMany = await handler(q(`mints=${Array.from({ length: 26 }, () => MINT).join(",")}`));
  add("TK-9: anything but a list of up to 25 token addresses is refused before any call", bad.status === 400 && empty.status === 400 && tooMany.status === 400 && calls.length === 0,
    `bad ${bad.status}, empty ${empty.status}, 26 mints ${tooMany.status}`);

  const first = await handler(q(`mints=${MINT},${MINT}`));
  const afterFirst = calls.length;
  const second = await handler(q(`mints=${MINT}`));
  const doc = first.body as { tokens: TokenCheckFacts[] };
  const bonk = doc.tokens[0];
  add("TK-10: one Jupiter call for the request, then one DexScreener and one RPC call per token; no sale quote for a token that is not sale-tested; the Jupiter key rides only to Jupiter and the RPC address is in no answer; repeats answered from memory", first.status === 200 && doc.tokens.length === 1
    && afterFirst === 3 && calls.length === 3 && second.status === 200
    && calls[0] === `${JUP}/tokens/v2/search?query=${MINT}` && calls.includes(`${DEX}/token-pairs/v1/solana/${MINT}`) && calls.includes(RPC)
    && jupiterKeys.length === 1 && jupiterKeys[0]!.key === "test-key" && !calls.some((u) => u.includes("test-key")) && keysElsewhere.length === 0
    && bonk?.verified === true && bonk.mintAuthority === "revoked" && bonk.liquidityUsd === 4552.75 && bonk.top10Pct === 93.17 && bonk.honeypot === null && bonk.holderCount === 1018979
    && !JSON.stringify(first.body).includes("rpc.example") && !JSON.stringify(first.body).includes("test-key"),
    `calls ${calls.length}, tokens ${doc.tokens.length}`);

  clock += 11 * 60_000;
  down.jupiter = true;
  const failed = await handler(q(`mints=${MINT}`));
  down.jupiter = false;
  add("TK-11: a failed Jupiter read (rate limit, outage) leaves the token out — never reported as 'not listed'",
    failed.status === 200 && (failed.body as { tokens: unknown[] }).tokens.length === 0, "429 from Jupiter → no facts for that token");

  {
    // TK-20: the other reads only add to Jupiter's answer. One that fails leaves its own lines unknown; that record is kept a minute only.
    clock += 11 * 60_000;
    down.dex = true; down.rpc = true;
    const before = calls.length;
    const partial = ((await handler(q(`mints=${MINT},${UNLISTED}`))).body as { tokens: TokenCheckFacts[] }).tokens;
    const afterPartial = calls.length;
    down.dex = false; down.rpc = false;
    clock += 30_000;
    const soon = ((await handler(q(`mints=${MINT}`))).body as { tokens: TokenCheckFacts[] }).tokens;
    const afterSoon = calls.length;
    clock += 31_000;
    const whole = ((await handler(q(`mints=${MINT},${UNLISTED},${USDC}`))).body as { tokens: TokenCheckFacts[] }).tokens;
    const afterWhole = calls.length;
    const repeat = ((await handler(q(`mints=${MINT},${UNLISTED},${USDC}`))).body as { tokens: TokenCheckFacts[] }).tokens;
    const afterRepeat = calls.length;
    // A token no source knows is asked about again after five minutes, not ten; an RPC error that is not its settled refusal is a failed read.
    clock += 5 * 60_000 + 1000;
    down.rpcBusy = true;
    await handler(q(`mints=${UNLISTED}`));
    const unlistedAgain = calls.length - afterRepeat;
    clock += 6 * 60_000;
    const busy = ((await handler(q(`mints=${MINT}`))).body as { tokens: TokenCheckFacts[] }).tokens[0];
    down.rpcBusy = false;
    clock += 61_000;
    const healed = ((await handler(q(`mints=${MINT}`))).body as { tokens: TokenCheckFacts[] }).tokens[0];
    const p = partial.find((f) => f.mint === MINT), w = whole.find((f) => f.mint === MINT), gone = whole.find((f) => f.mint === UNLISTED), usdc = whole.find((f) => f.mint === USDC);
    add("TK-20: DexScreener or our RPC down → the token is still answered, with its pool and holder lines unknown, kept one minute and then read again; a token neither source knows is 'no market' only when DexScreener answered, and is asked about again after five minutes; the RPC's refusal for a very large mint is kept as 'no figure', any other RPC error is a failed read",
      partial.length === 1 && p?.verified === true && p.liquidityUsd === null && p.top10Pct === null
        && afterPartial - before === 4 /* Jupiter, 2 × DexScreener, 1 × RPC (none for the unlisted token) */
        && soon[0]?.liquidityUsd === null && afterSoon === afterPartial
        && w?.liquidityUsd === 4552.75 && w.top10Pct === 93.17 && gone?.found === false && usdc?.top10Pct === null && usdc.found
        && afterWhole - afterSoon === 6 /* Jupiter, 3 × DexScreener, 2 × RPC */ && afterRepeat === afterWhole && repeat.length === 3
        && unlistedAgain === 2 && busy?.top10Pct === null && busy.liquidityUsd === 4552.75 && healed?.top10Pct === 93.17,
      `partial: ${afterPartial - before} calls, soon: ${afterSoon - afterPartial}, whole: ${afterWhole - afterSoon}, repeat: ${afterRepeat - afterWhole}, unlisted again: ${unlistedAgain}`);
  }

  {
    // TK-22: reads in progress are shared, Jupiter calls take turns, and the answer has no room for bad dates.
    clock += 11 * 60_000;
    const before = calls.length;
    const [a, b] = await Promise.all([handler(q(`mints=${MINT},${USDT}`)), handler(q(`mints=${MINT}`))]);
    const made = calls.slice(before);
    const tokensOf = (r: { body: unknown }) => (r.body as { tokens: TokenCheckFacts[] }).tokens;
    // Eight requests for eight new tokens at once: each Jupiter call waits its turn; those too far back get no answer.
    const NEW = Array.from({ length: 8 }, (_, i) => `${MINT.slice(0, -2)}${"ABCDEFGH"[i]}${"ABCDEFGH"[i]}`);
    clock += 11 * 60_000;
    const jupBefore = jupiterKeys.length;
    const crowd = await Promise.all(NEW.map((m) => handler(q(`mints=${m}`))));
    const answered = crowd.filter((r) => tokensOf(r).length === 1).length;
    const badDate = tokenCheckFactsFrom(MINT, null, { pairs: [pairOf(MINT, USDC, 5000, 9e18, 1, 1)] }, "2026-12-02T00:00:00.000Z");
    const future = tokenCheckFactsFrom(MINT, { id: MINT, firstPool: { createdAt: "2031-01-01T00:00:00Z" } }, { pairs: [pairOf(MINT, USDC, 5000, Date.parse("2026-11-01T00:00:00Z"), 1, 1)] }, "2026-12-02T00:00:00.000Z");
    add("TK-22: two requests for the same token at the same moment share ONE read; the token check's Jupiter calls are spaced 1.5 s apart and one that would wait over 6 s is not made (the swaps share that allowance) — its tokens get no answer; a pool date that makes no sense is dropped, never a crash",
      tokensOf(a).length === 2 && tokensOf(b).length === 1
        && made.filter((u) => u.startsWith(JUP + "/")).length === 1 && made.filter((u) => u.includes(`/solana/${MINT}`)).length === 1 && made.filter((u) => u === RPC).length === 2 && made.length === 5
        && answered === 5 && jupiterKeys.length - jupBefore === 5
        && badDate.liquidityUsd === 5000 && badDate.firstTradedAt === null && future.firstTradedAt === "2026-11-01T00:00:00.000Z",
      `shared: ${made.length} calls; crowd answered ${answered} of 8`);
  }

  {
    // TK-21: PAXG's sale is tested with a real quote of about $50 of it for USDC — on its own short clock, apart from the record.
    const quotes = () => calls.filter((u) => u.startsWith(JUP + "/swap/v1/quote?")).length;
    const ask = async (aheadMs = 61_000) => { clock += aheadMs; return ((await handler(q(`mints=${PAXG}`))).body as { tokens: TokenCheckFacts[] }).tokens[0]; };
    const sold = await ask(11 * 60_000);
    const quoteUrl = calls.find((u) => u.startsWith(JUP + "/swap/v1/quote?")) ?? "";
    const q0 = quotes();
    const within = await ask(30_000);
    const noNewTest = quotes() === q0;
    quote = { status: 400, body: { error: "The token is not tradable", errorCode: "TOKEN_NOT_TRADABLE" } };
    const blocked = await ask();
    const confirmedTwice = quotes() === q0 + 2;
    quote = { status: 200, body: { outAmount: "49000000" } };
    const soldAgain = await ask();
    quote = { status: 400, body: { error: "Could not find any route", errorCode: "COULD_NOT_FIND_ANY_ROUTE" } };
    const noRoute = await ask();
    quote = { status: 429, body: {} };
    const limited = await ask();
    quote = { status: 400, body: { error: "bad amount" } };
    const otherError = await ask();
    quote = { status: 200, body: { outAmount: "0" } };
    const empty0 = await ask();
    const longSilence = await ask(61 * 60_000);
    quote = { status: 200, body: { outAmount: "49000000" } };
    const back = await ask();
    // With no price from Jupiter, a hundredth of a token is quoted; a "no" that is not repeated is not believed.
    let flips = 0;
    const flaky = createTokenCheckService({ env: envOn, now: () => clock, sleep: (ms) => Promise.resolve().then(() => { clock += ms; }), fetchImpl: (async (url: string) => {
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.startsWith(JUP + "/tokens/")) return json([{ id: PAXG, decimals: 6, isVerified: true }]);
      if (url.startsWith(JUP + "/swap/")) { flakyQuote = url; return ++flips === 1 ? json({ errorCode: "COULD_NOT_FIND_ANY_ROUTE" }, 400) : json({ outAmount: "35000000" }); }
      return json(url === RPC ? { result: { value: [] } } : []);
    }) as unknown as typeof fetch });
    let flakyQuote = "";
    const once = (await flaky.check([PAXG])).tokens[0];
    const map = (f: TokenCheckFacts | undefined) => new Map(f ? [[PAXG, f]] : []);
    add("TK-21: PAXG's sale is tested at most once a minute, apart from the ten-minute record — a quote means it can be sold; Jupiter's 'not tradable' or 'no route' means it cannot only when a second quote says the same; anything else (rate limit, another error, an empty quote) is no answer, and the last answer then stands for up to an hour: it neither starts nor ends the purchase pause",
      PAXG === APPROVED_GOLD_MINT && TOKEN_CHECK_SALE_TESTED_MINTS.length === 1
        && sold?.honeypot === false && new RegExp(`inputMint=${PAXG}&outputMint=${USDC}&amount=13935&slippageBps=50$`).test(quoteUrl) && within?.honeypot === false && noNewTest
        && blocked?.honeypot === true && confirmedTwice && assessTokenCheck(blocked, NOW, "gold").verdict === "cant_sell" && soldAgain?.honeypot === false && noRoute?.honeypot === true
        && limited?.honeypot === true && limited.verified === true && otherError?.honeypot === true && empty0?.honeypot === true
        && longSilence?.honeypot === null && back?.honeypot === false
        && once?.honeypot === false && flips === 2 && /amount=10000&/.test(flakyQuote)
        && goldSellBlockedFrom(map(blocked), false) && !goldSellBlockedFrom(map(sold), true)
        && goldSellBlockedFrom(map(longSilence), true) && !goldSellBlockedFrom(map(longSilence), false) && goldSellBlockedFrom(null, true)
        && jupiterKeys.every((c) => c.key === "test-key") && keysElsewhere.length === 0,
      `sold ${sold?.honeypot}, not tradable ${blocked?.honeypot}, no route ${noRoute?.honeypot}, 429 ${limited?.honeypot}, an hour of silence ${longSilence?.honeypot}`);
  }

  add("TK-12: the app asks about its most valuable tokens first, each once, and never more than 25", (() => {
    const many = Array.from({ length: 30 }, (_, i) => token({ id: `t${i}`, mint: `${MINT.slice(0, -2)}${String(i).padStart(2, "A").replace(/[0OIl]/g, "A")}`, valueUsd: i }));
    const mints = tokenCheckMints([...many, many[29]!]);
    return mints.length === 25 && mints[0] === many[29]!.mint && new Set(mints).size === 25 && !mints.includes(many[0]!.mint!);
  })(), "30 tokens → the 25 most valuable, no duplicates");

  add("TK-13: the browser never calls the sources for the token check and never sees a key or the RPC address — only our server does; nothing asks CoinGecko's paid API any more", (() => {
    const root = join(process.cwd(), "src");
    const appSide = [
      ...readdirSync(join(root, "suggestions/tokenCheck")).map((f) => join(root, "suggestions/tokenCheck", f)),
      join(root, "components/TokenCheckDrawer.tsx"), join(root, "components/LiquidAssetsCard.tsx"),
    ].filter((f) => !f.endsWith("tokenCheckCopy.ts")).map((f) => readFileSync(f, "utf8"))
      // Code only: a comment may name the server's variable to explain where the key lives.
      .map((t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")).join("\n");
    const server = readFileSync(join(root, "server/tokenCheck/tokenCheckService.ts"), "utf8");
    const anywhere = [appSide, server, readFileSync(join(process.cwd(), "vite.config.ts"), "utf8")].join("\n");
    return !/api\.jup\.ag|api\.dexscreener\.com|SOLANA_RPC_URL|JUPITER_API_KEY|x-api-key|coingecko\.com\/api/.test(appSide)
      && /api\.dexscreener\.com/.test(server) && /withJupiterApiKey/.test(server)
      && !/pro-api\.coingecko|x-cg-pro-api-key|COINGECKO_API_KEY/.test(anywhere) && !/VITE_COINGECKO|VITE_TOKEN_CHECK|VITE_JUPITER_API_KEY|VITE_SOLANA_RPC_URL/.test(anywhere);
  })(), "no source URL, header or key name in app code; no VITE_ variable for it anywhere; no CoinGecko key or paid host in the server");

  add("TK-16: SOL shows the coin's own market value and supply and nothing from wrapped SOL; USDC/USDT show their issuer and pool facts; neither ever gets a caution; no row names a rank, a trust score or CoinGecko", (() => {
    const sol = DEMO_TOKEN_CHECKS.find((f) => f.mint === TOKEN_CHECK_WSOL_MINT);
    const usdt = DEMO_TOKEN_CHECKS.find((f) => f.mint === USDT);
    if (!sol || !usdt || !sol.coin || "coin" in usdt) return false;
    const s = assessTokenCheck(sol, NOW, "sol");
    const u = assessTokenCheck(usdt, NOW, "stable");
    const noHolders = assessTokenCheck({ ...usdt, top10Pct: null }, NOW, "stable");
    const asToken = assessTokenCheck(usdt, NOW, "token");
    const scored = assessTokenCheck({ ...bySymbol("BONK")!, trustScore: 12 }, NOW);
    const keys = (a: { facts: { key: string }[] }) => a.facts.map((f) => f.key).join(",");
    // JUP alone is never warned about for its holders (owner, 2026-12-29); its other warnings still apply.
    const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
    const jup = assessTokenCheck({ ...bySymbol("BONK")!, mint: JUP_MINT, top10Pct: 64.2 }, NOW);
    const words = JSON.stringify([s, u, asToken, ...DEMO_TOKEN_CHECKS.map((f) => assessTokenCheck(f, NOW))]) + JSON.stringify(TOKEN_CHECK_VERDICT_SUMMARY) + JSON.stringify(TOKEN_CHECK_SOURCES);
    return s.verdict === "no_red_flags" && keys(s) === "market,supply,freeze"
      && s.facts[0]!.label === "Market value" && /^\$[\d.]+B$/.test(s.facts[0]!.value) && s.facts[0]!.note === undefined
      && /^[\d.]+M \/ [\d.]+M SOL$/.test(s.facts[1]!.value) && s.facts[1]!.note === undefined
      && TOKEN_CHECK_FACT_COPY.solSupply(596_746_170, 640_037_785).value === "596.7M / 640M SOL" && TOKEN_CHECK_FACT_COPY.solSupply(596_746_170, 640_437_785).value === "596.7M / 640.4M SOL"
      && u.verdict === "no_red_flags" && /liquidity/.test(keys(u)) && !/market|volume|peg|score/.test(keys(u))
      && u.facts.find((f) => f.key === "holders")?.tone === "info" && !u.facts.some((f) => f.tone === "caution")
      && !noHolders.facts.some((f) => f.key === "holders")
      && asToken.verdict === "caution"
      && scored.verdict === assessTokenCheck(bySymbol("BONK"), NOW).verdict && !scored.facts.some((f) => f.key === "score")
      && DEMO_TOKEN_CHECKS.every((f) => f.trustScore === null)
      && jup.verdict === "no_red_flags" && jup.facts.find((f) => f.key === "holders")?.tone === "info" && /64% of supply/.test(jup.facts.find((f) => f.key === "holders")?.value ?? "")
      && assessTokenCheck({ ...bySymbol("BONK")!, top10Pct: 64.2 }, NOW).verdict === "caution" && assessTokenCheck({ ...bySymbol("BONK")!, mint: JUP_MINT, top10Pct: 64.2, liquidityUsd: 12_000 }, NOW).verdict === "caution"
      && !/CoinGecko|trust score|Ranked #|Across all exchanges/i.test(words) && TOKEN_CHECK_SOURCES.map((x) => x.label).join(",") === "Jupiter,DexScreener";
  })(), "SOL: market value, supply, cannot be frozen · USDT: issuer facts and its main pool, holders only when our RPC gave a figure · as a plain token USDT would be Use caution · a trust score, were one sent, changes nothing");

  {
    // TK-19: SOL's coin facts come from the same Jupiter answer as everything else — no call of their own.
    clock += 11 * 60_000;
    const before = calls.length;
    const got = ((await handler(q(`mints=${TOKEN_CHECK_WSOL_MINT},${MINT},${USDT}`))).body as { tokens: TokenCheckFacts[] }).tokens;
    const sol = got.find((f) => f.mint === TOKEN_CHECK_WSOL_MINT), bonk2 = got.find((f) => f.mint === MINT), usdt = got.find((f) => f.mint === USDT);
    const made = calls.slice(before);
    add("TK-19: SOL's market value and supply ride on the one Jupiter answer, with no rank, volume or 24h range; no other token carries coin facts; wrapped SOL's pools and holders are never read",
      sol?.coin != null && sol.coin.marketCapUsd === 3.59e10 && sol.coin.circulatingSupply === 5.967e8 && sol.coin.totalSupply === 6.4e8
        && sol.coin.rank === null && sol.coin.volume24hUsd === null && sol.coin.high24hUsd === null && sol.coin.low24hUsd === null
        && bonk2 !== undefined && !("coin" in bonk2) && usdt !== undefined && !("coin" in usdt)
        && made.filter((u) => u.startsWith(JUP + "/")).length === 1 && made.filter((u) => u === RPC).length === 2 && made.length === 5 && !made.some((u) => u.includes(`/solana/${TOKEN_CHECK_WSOL_MINT}`))
        && tokenCheckSolCoinFrom(null) === null,
      `calls ${made.length}: 1 Jupiter, 2 DexScreener (none for wrapped SOL), 2 RPC`);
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

  add("TK-14b: every checkable row opens its drawer also when no answer came for its token (Ashot, 2026-12-28, D8: \"do the same for all tokens\"), only once the read has ended and only if it was asked about; the drawer says the data could not be loaded, never that the token has no market", (() => {
    const card = readFileSync(join(process.cwd(), "src/components/LiquidAssetsCard.tsx"), "utf8"), drawer = readFileSync(join(process.cwd(), "src/components/TokenCheckDrawer.tsx"), "utf8");
    return card.includes('const opens = checked != null || (subject != null && tokenChecksUnanswered.has(subject.mint));') && card.includes('unanswered={tokenChecksUnanswered.has(tokenCheckSubject(tokenCheckOpen)?.mint ?? "")}')
      && drawer.includes("const summary = unanswered && !facts ? TOKEN_CHECK_NO_ANSWER_SUMMARY :");
  })(), "D8");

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
