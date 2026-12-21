/**
 * tokenCheckRules — which wallet rows get the long-tail check, and what its facts mean. PURE.
 *
 *   tokenCheckSubject  what to ask CoinGecko about for a row, and what KIND of row it is:
 *                        "token"  — every plain wallet token except SOL, stablecoins, staking tokens and NFTs
 *                                   (Ashot, 2026-12-02). That includes BONK, WIF and JUP from our own registry:
 *                                   Jupiter's verified-list lookup only runs for tokens OUTSIDE the registry.
 *                        "sol"    — SOL itself (Ashot, 2026-12-02). CoinGecko's onchain data only knows WRAPPED
 *                                   SOL, so SOL's drawer reads CoinGecko's COIN market data instead — rank and market
 *                                   value, 24h volume across all exchanges, supply — and nothing from wSOL's pools.
 *                        "stable" — our registry's stablecoins and Jupiter-verified ones. Their top holders are
 *                                   always exchanges and the issuer, so concentration is shown, never counted.
 *                                   USDC and USDT read the coin market data too (market value, 24h volume, how close
 *                                   to $1 they traded) in place of their pool figures.
 *                      SOL and stablecoins open the drawer but never get a chip and never a caution.
 *   assessTokenCheck   the one-word verdict and every fact as a label | value row (plus a note) with its tone.
 *
 * THE VERDICT (thresholds in tokenCheckContracts, approved by Ashot 2026-12-02), first match wins:
 *   no_data       CoinGecko does not know the token.
 *   cant_sell     flagged as a honeypot.
 *   high_risk     someone can still mint or freeze an UNVERIFIED token, or its main pool holds under $1,000.
 *   caution       main pool under $50,000, traded for under 7 days, top 10 holders over 50%, trust score under 50,
 *                 or 24h sells more than twice the buys.
 *   no_red_flags  none of the above.
 * A VERIFIED token whose issuer can still mint or freeze (stablecoins, tokenized stocks) shows that as a fact, not a
 * risk — it is how those assets work. A VERIFIED token has no age line (Ashot, 2026-12-02): its age is rarely what
 * matters, and our figure (the oldest of its 20 largest pools) understates old tokens.
 */
import type { WalletPosition } from "../../wallet/walletPosition";
import { isStablecoin } from "../../wallet/walletSummary";
import { isVerifiedStableToken } from "../../wallet/verifiedTokenIdentity";
import { TOKEN_CHECK_THRESHOLDS as T, type TokenCheckFacts, type TokenCheckVerdict } from "./tokenCheckContracts";
import { TOKEN_CHECK_FACT_COPY as C, type TokenCheckFactWords } from "./tokenCheckCopy";

/** Registry tokens that are dollars in all but name: treated like the stablecoins. */
const DOLLAR_LIKE_REGISTRY_SYMBOLS: ReadonlySet<string> = new Set(["USDY"]);
/** Wrapped SOL — what CoinGecko's onchain data calls SOL. */
export const TOKEN_CHECK_WSOL_MINT = "So11111111111111111111111111111111111111112";

export type TokenCheckKind = "token" | "sol" | "stable";
export interface TokenCheckSubject { mint: string; kind: TokenCheckKind }

export function tokenCheckSubject(p: WalletPosition): TokenCheckSubject | null {
  // Held in the wallet itself. Not `source` alone: the registry names an issuer for a few plain tokens (USDH "hubble",
  // USDY "ondo") that still sit directly in the wallet, and their rows were left without a check (Ashot, 2026-12-21).
  if (p.source !== "wallet" && !(p.type === "token" && p.detection === "direct_wallet_balance")) return null;
  if (p.type === "native" && p.symbol === "SOL") return { mint: TOKEN_CHECK_WSOL_MINT, kind: "sol" };
  if (p.type !== "token") return null;
  if (typeof p.mint !== "string" || p.mint.length < 32) return null;
  if (p.mint === TOKEN_CHECK_WSOL_MINT) return { mint: p.mint, kind: "sol" };
  // NFTs and other whole-unit items: not tokens anyone trades in a pool.
  if (p.decimals === 0) return null;
  if (isStablecoin(p) || isVerifiedStableToken(p)) return { mint: p.mint, kind: "stable" };
  if (p.name !== "Unknown token" && DOLLAR_LIKE_REGISTRY_SYMBOLS.has(p.symbol)) return { mint: p.mint, kind: "stable" };
  return { mint: p.mint, kind: "token" };
}

export type TokenCheckFactTone = "risk" | "caution" | "ok" | "info" | "unknown";
/** One row of the drawer: label | value, with an optional note under the label (wording in tokenCheckCopy). */
export interface TokenCheckFactLine extends TokenCheckFactWords { key: string; tone: TokenCheckFactTone }
export interface TokenCheckAssessment { verdict: TokenCheckVerdict; facts: TokenCheckFactLine[] }

const DAY_MS = 86_400_000;

/** Days the token has traded, or null. A future date (clock skew) counts as zero. */
export function marketAgeDays(facts: TokenCheckFacts, nowMs: number): number | null {
  if (!facts.firstTradedAt) return null;
  const t = Date.parse(facts.firstTradedAt);
  return Number.isFinite(t) ? Math.max(0, (nowMs - t) / DAY_MS) : null;
}

export function assessTokenCheck(facts: TokenCheckFacts | null | undefined, nowMs: number, kind: TokenCheckKind = "token"): TokenCheckAssessment {
  if (!facts || !facts.found) return { verdict: "no_data", facts: [{ key: "no_data", tone: "unknown", ...C.noData }] };
  const coin = facts.coin;

  // SOL: the coin's own market data, then the one onchain fact that is true of SOL itself. Nothing from wrapped SOL.
  if (kind === "sol") {
    const sol: TokenCheckFactLine[] = [];
    if (coin && coin.rank != null && coin.marketCapUsd != null) sol.push({ key: "market", tone: "ok", ...C.coinMarket(coin.rank, coin.marketCapUsd) });
    if (coin && coin.volume24hUsd != null) sol.push({ key: "volume", tone: "ok", ...C.coinVolume(coin.volume24hUsd) });
    if (coin && coin.circulatingSupply != null && coin.totalSupply != null) sol.push({ key: "supply", tone: "info", ...C.solSupply(coin.circulatingSupply, coin.totalSupply) });
    if (sol.length === 0) sol.push({ key: "market", tone: "unknown", ...C.coinUnavailable });
    sol.push({ key: "freeze", tone: "ok", ...C.freeze.revoked });
    return { verdict: "no_red_flags", facts: sol };
  }

  // USDC / USDT with coin data: market value, volume and the $1 range come first, in place of the pool figures.
  const coinFirst: TokenCheckFactLine[] = [];
  const useCoin = kind === "stable" && coin != null;
  if (useCoin) {
    if (coin.rank != null && coin.marketCapUsd != null) coinFirst.push({ key: "market", tone: "ok", ...C.coinMarket(coin.rank, coin.marketCapUsd) });
    if (coin.volume24hUsd != null) coinFirst.push({ key: "volume", tone: "ok", ...C.coinVolume(coin.volume24hUsd) });
    if (coin.low24hUsd != null && coin.high24hUsd != null) {
      const held = coin.low24hUsd >= 0.99 && coin.high24hUsd <= 1.01;
      coinFirst.push({ key: "peg", tone: held ? "ok" : "info", ...C.peg(coin.low24hUsd, coin.high24hUsd) });
    }
    if (coinFirst.length === 0) coinFirst.push({ key: "market", tone: "unknown", ...C.coinUnavailable });
  }
  const lines: TokenCheckFactLine[] = [];
  let risk = false, caution = false;
  const verified = facts.verified === true;

  // Honeypot — only when CoinGecko says so; "unknown" (most Solana tokens) is not shown at all.
  if (facts.honeypot === true) lines.push({ key: "honeypot", tone: "risk", ...C.honeypot });

  // Mint / freeze authority.
  for (const [key, state, words] of [["mint", facts.mintAuthority, C.mint], ["freeze", facts.freezeAuthority, C.freeze]] as const) {
    if (state === "active") {
      if (verified) lines.push({ key, tone: "info", ...words.activeVerified });
      else { lines.push({ key, tone: "risk", ...words.activeUnverified }); risk = true; }
    } else if (state === "revoked") lines.push({ key, tone: "ok", ...words.revoked });
    else lines.push({ key, tone: "unknown", ...words.unknown });
  }

  // Liquidity of the main pool (not when the coin's own market data says more).
  if (useCoin) { /* market value and 24h volume above */ }
  else if (facts.liquidityUsd == null) lines.push({ key: "liquidity", tone: "unknown", ...C.liquidityUnknown });
  else if (facts.liquidityUsd < T.highRiskLiquidityUsd) { lines.push({ key: "liquidity", tone: "risk", ...C.liquidityTiny(facts.liquidityUsd) }); risk = true; }
  else if (facts.liquidityUsd < T.cautionLiquidityUsd) { lines.push({ key: "liquidity", tone: "caution", ...C.liquiditySmall(facts.liquidityUsd) }); caution = true; }
  else lines.push({ key: "liquidity", tone: "ok", ...C.liquidityOk(facts.liquidityUsd) });

  // How long it has traded — not for a verified token (Ashot, 2026-12-02).
  if (!verified) {
    const age = marketAgeDays(facts, nowMs);
    if (age == null) lines.push({ key: "age", tone: "unknown", ...C.ageUnknown });
    else if (age < T.cautionMarketAgeDays) { lines.push({ key: "age", tone: "caution", ...C.age(age) }); caution = true; }
    else lines.push({ key: "age", tone: "ok", ...C.age(age) });
  }

  // Holder concentration — shown but never counted for a stablecoin (exchanges and the issuer always hold most of it).
  {
    if (facts.top10Pct == null) lines.push({ key: "holders", tone: "unknown", ...C.holdersUnknown });
    else if (kind === "stable") lines.push({ key: "holders", tone: "info", ...C.holders(facts.top10Pct, facts.holderCount) });
    else if (facts.top10Pct > T.cautionTop10Pct) { lines.push({ key: "holders", tone: "caution", ...C.holders(facts.top10Pct, facts.holderCount) }); caution = true; }
    else lines.push({ key: "holders", tone: "ok", ...C.holders(facts.top10Pct, facts.holderCount) });
  }

  // Last 24 hours (pools) — not when the coin's own 24h volume is shown.
  if (!useCoin && facts.buys24h != null && facts.sells24h != null) {
    const trades = facts.buys24h + facts.sells24h;
    const selling = trades >= T.minTrades24h && facts.sells24h > T.cautionSellToBuyRatio * facts.buys24h;
    lines.push({ key: "trades", tone: selling ? "caution" : "ok", ...C.trades(facts.buys24h, facts.sells24h, selling) });
    if (selling) caution = true;
  }

  // CoinGecko's own score (a pool-based score: not beside the coin data), and its verification.
  if (!useCoin && facts.trustScore != null) {
    const low = facts.trustScore < T.cautionTrustScore;
    lines.push({ key: "score", tone: low ? "caution" : "ok", ...C.score(facts.trustScore) });
    if (low) caution = true;
  }
  // No "CoinGecko · Verified" row (Ashot, 2026-12-02): the drawer's own "Verified token" chip says what matters.

  // SOL and stablecoins never get a caution (Ashot, 2026-12-02); what they show is information.
  if (kind !== "token") {
    caution = false;
    for (const l of lines) if (l.tone === "caution") l.tone = "info";
  }

  const verdict: TokenCheckVerdict = facts.honeypot === true ? "cant_sell" : risk ? "high_risk" : caution ? "caution" : "no_red_flags";
  // Order: the reasons for the verdict first (risk, then caution), then everything else as read. A stablecoin with
  // coin data leads with it.
  const rank: Record<TokenCheckFactTone, number> = { risk: 0, caution: 1, info: 2, ok: 3, unknown: 4 };
  const sorted = [...lines].sort((a, b) => rank[a.tone] - rank[b.tone]);
  return { verdict, facts: useCoin ? [...sorted.filter((l) => l.tone === "risk"), ...coinFirst, ...sorted.filter((l) => l.tone !== "risk")] : sorted };
}
