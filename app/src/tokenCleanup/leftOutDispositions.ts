/**
 * leftOutDispositions — for each token WealthSmith does not count: SELL it or BURN it (Ashot, 2026-12-02).
 *
 *   sell  — a LIVE quote to USDC passes the same checks every Trim sale gets (price impact, total cost, a fresh
 *           quote). Because the emptied account is closed after the sale, its rent comes back either way — so a sale
 *           is worth it whenever the quote itself passes.
 *   burn  — no route at all ("Can't be sold"), or a route the checks refuse whose sale would return less than $1
 *           ("Worth …"). Demo Mode's token with no CoinGecko market at all reads "No market".
 *   —     — the quote could not be had (service down), or the token has real value that Trim cannot sell within its
 *           limits: NO suggestion. Never burn on a guess, and never burn value (Ashot, 2026-12-03).
 *
 * Demo Mode never calls a quote service: its dispositions are recorded (Jupiter, 2026-12-02 — tools/quote-long-tail).
 */
import { useEffect, useMemo, useState } from "react";
import type { WalletPosition } from "../wallet/walletPosition";
import { positionDisplaySymbol } from "../wallet/walletPosition";
import { buildTrimSwapAction } from "../suggestions/swapQuote/swapActionContext";
import { fetchSwapQuoteComparison, type SwapQuoteClientResult, type SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import { deriveExecutionOffer } from "../suggestions/swapExecution/executionOffer";
import { isBurnCandidate, isCleanupCandidate, type LeftOutDisposition } from "./leftOutCleanupRail";

/** How many tokens are quoted per wallet read. Most valuable first; the rest wait for a later read. */
export const LEFT_OUT_QUOTE_LIMIT = 12;

/**
 * Recorded for the Demo Mode tokens: Jupiter routes 310,000 Chubby to about $0.62 (via Pump.fun); nothing routes $CAT;
 * 48,000 $AURA is worth about $0.00004; the unknown token has no market anywhere.
 */
export const DEMO_LEFT_OUT_DISPOSITIONS: ReadonlyMap<string, LeftOutDisposition> = new Map<string, LeftOutDisposition>([
  ["8GgEJE1ujS52C6TeStRSauqLYa5HFxFUUx2s7Lzkpump", { kind: "sell", expectedUsd: 0.62 }],
  ["BqscMS3Kvdhp8oUSwSRBWwqstfCruyMoYVWowqB3pump", { kind: "burn", reason: "no_route", valueUsd: null }],
  ["35Kv7XK83172amaa75erRbxuihA1eiAhGjiery2Wpump", { kind: "burn", reason: "worth_less", valueUsd: 0.00004 }],
  ["WSdemoUnknownToken1111111111111111111111111", { kind: "burn", reason: "no_market", valueUsd: null }],
]);

/** The one-token sale a quote is asked for. Null when the position cannot be sold at all. */
export function leftOutSaleLeg(p: WalletPosition, generatedAt: string) {
  if (!isCleanupCandidate(p)) return null;
  const swap = buildTrimSwapAction({
    actionId: `left_out:${p.mint}`, suggestionId: `left_out:${p.mint}`, generatedAt,
    holdings: [{
      holdingId: p.id, mint: p.mint as string, decimals: p.decimals as number, rawBalance: p.amount as string, uiAmount: p.uiAmount ?? null,
      recognizedValueUsd: p.valueUsd ?? null, symbol: positionDisplaySymbol(p),
      reviewEligibilityState: "eligible", actionabilityState: "transferable", coreAssetState: "non_core",
    }],
  });
  return swap.status === "ready" ? swap.legs[0] ?? null : null;
}

/** PURE. A quote's answer → sell, burn, or nothing (undefined: the quote could not be had). */
export function dispositionFromQuote(p: WalletPosition, leg: NonNullable<ReturnType<typeof leftOutSaleLeg>>, result: SwapQuoteClientResult, nowMs: number): LeftOutDisposition | undefined {
  if (!result.ok) return undefined;
  const a = result.assessment;
  const offer = deriveExecutionOffer({ action: leg, assessment: a, nowMs, perLegApproval: true });
  const agedOnly = !offer.offered && offer.blockReasons.length === 1 && offer.blockReasons[0] === "quote_expired";
  if (offer.offered || agedOnly) {
    const out = a.expectedOutputTokens != null ? Number(a.expectedOutputTokens) : NaN;
    return { kind: "sell", expectedUsd: Number.isFinite(out) ? out : null };
  }
  if (a.status === "not_ready_for_quote" || a.status === "not_required" || a.status === "unresolved") return undefined;
  // A token that is never burned (PAXG, gold class on or off) has only the sale: with no sale worth making, no suggestion.
  if (!isBurnCandidate(p)) return undefined;
  // What the best route would actually return, refused or not.
  const values = a.candidates.map((c) => c.expectedOutputUsd).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (values.length === 0) return { kind: "burn", reason: "no_route", valueUsd: null };
  const best = Math.max(...values);
  // NEVER BURN VALUE (Ashot, 2026-12-03): a route the checks refuse is a Burn only when the sale would return less than
  // BURN_MAX_SALE_VALUE_USD. A token with real value that Trim cannot sell within its limits gets no suggestion at all —
  // its drawer still explains it. (A $15 token whose sale costs 1.8% is not "worth less than selling".)
  if (best < BURN_MAX_SALE_VALUE_USD) return { kind: "burn", reason: "worth_less", valueUsd: best };
  return undefined;
}

/** Below this a refused sale is not worth making, and the token is offered as a Burn. */
export const BURN_MAX_SALE_VALUE_USD = 1;

/**
 * One answer per token and amount for a minute, shared: the rail and a token's drawer both ask, and must neither
 * double the quotes nor disagree. A failed answer is not kept.
 */
const DISPOSITION_TTL_MS = 60_000;
const dispositionCache = new Map<string, { at: number; value: Promise<LeftOutDisposition | undefined> }>();
function cachedDisposition(p: WalletPosition, fetcher: SwapQuoteFetcher): Promise<LeftOutDisposition | undefined> {
  const key = `${p.mint}:${p.amount}`;
  const hit = dispositionCache.get(key);
  if (hit && Date.now() - hit.at < DISPOSITION_TTL_MS) return hit.value;
  const value = (async () => {
    const leg = leftOutSaleLeg(p, new Date().toISOString());
    if (leg == null) return undefined;
    return dispositionFromQuote(p, leg, await fetcher(leg, { slippageBps: 50 }), Date.now());
  })();
  dispositionCache.set(key, { at: Date.now(), value });
  void value.then((d) => { if (d === undefined) dispositionCache.delete(key); }, () => dispositionCache.delete(key));
  return value;
}

/**
 * The dispositions for a wallet's uncounted tokens. Demo Mode: recorded. Real wallet: one live quote per token (at
 * most LEFT_OUT_QUOTE_LIMIT), re-asked when the set of tokens or their amounts change.
 */
export function useLeftOutDispositions(leftOut: readonly WalletPosition[], opts: { demo?: boolean; fetcher?: SwapQuoteFetcher; enabled?: boolean } = {}): ReadonlyMap<string, LeftOutDisposition> {
  const { demo = false, fetcher = fetchSwapQuoteComparison, enabled = true } = opts;
  const candidates = useMemo(
    () => leftOut.filter(isCleanupCandidate).sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0)).slice(0, LEFT_OUT_QUOTE_LIMIT),
    [leftOut],
  );
  const key = candidates.map((p) => `${p.mint}:${p.amount}`).join("|");
  const [live, setLive] = useState<ReadonlyMap<string, LeftOutDisposition>>(new Map());
  useEffect(() => {
    if (demo || !enabled || candidates.length === 0) { setLive(new Map()); return; }
    let cancelled = false;
    void Promise.all(candidates.map(async (p) => {
      const d = await cachedDisposition(p, fetcher).catch(() => undefined);
      return d ? ([p.mint as string, d] as const) : null;
    })).then((entries) => {
      if (cancelled) return;
      setLive(new Map(entries.filter((e): e is readonly [string, LeftOutDisposition] => e != null)));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, demo, enabled]);
  return demo ? DEMO_LEFT_OUT_DISPOSITIONS : live;
}
