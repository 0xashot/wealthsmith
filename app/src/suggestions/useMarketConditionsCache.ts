/**
 * useMarketConditionsCache — Step 22F (slice 2). The thin, read-only component-layer hook that loads the PUBLISHED,
 * same-origin market-conditions cache artifact (`/generated/market-conditions-cache.json`) once per mount, trying a
 * load that failed twice more (owner, 2026-12-28) before it says so. It mirrors
 * the existing static-cache hooks (SOL staking / Kamino): it NEVER calls CoinMarketCap, carries no API key, holds no
 * provider endpoint, and reads no raw provider payload — the offline `market:refresh-conditions` script produces the
 * artifact; this hook only reads it. Fetch is aborted on unmount and stale async results are dropped, so there is no
 * race, no duplicate fetch per render, and no state write after unmount.
 *
 * The parsed JSON + ingestion state are handed to the PURE `buildRailTargetContext` (railTargetContext.ts) — this hook
 * does no assessment work itself. Demo never mounts this hook (Demo calls `deriveRailSuggestions` directly), so Demo
 * never consumes the real cache.
 */
import { useEffect, useState } from "react";
import type { MarketConditionsCacheState } from "./railTargetContext";

/** Same-origin published artifact path (matches the `/generated/*.json` convention; produced offline, never fetched from a provider). */
export const MARKET_CONDITIONS_CACHE_URL = "/generated/market-conditions-cache.json";

export interface MarketConditionsCacheHookState {
  cacheInput: unknown | null;
  cacheState: MarketConditionsCacheState;
}

/** Waits before the second and the third try. */
export const MARKET_CONDITIONS_RETRY_WAITS_MS: readonly number[] = [1_000, 2_000];
/** One try is given up after this long, so a connection that hangs cannot keep the target loading. */
export const MARKET_CONDITIONS_TRY_LIMIT_MS = 4_000;

/** One try, its body included. Never throws: no answer in time is a failed load. */
async function tryOnce(fetchFile: typeof fetch, signal: AbortSignal, limitMs: number): Promise<MarketConditionsCacheHookState> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, limitMs);
  try {
    const res = await fetchFile(MARKET_CONDITIONS_CACHE_URL, { signal: controller.signal, cache: "no-store" });
    if (res.status === 404) return { cacheInput: null, cacheState: "missing" };
    if (!res.ok) return { cacheInput: null, cacheState: "failed" };
    const text = await res.text();
    try {
      return { cacheInput: JSON.parse(text), cacheState: "loaded" };
    } catch {
      return { cacheInput: null, cacheState: "malformed" };
    }
  } catch {
    return { cacheInput: null, cacheState: "failed" };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

/** Up to three tries. A file that is there, or is not published (404), ends it; a failed or cut-off load is tried again. */
export async function loadMarketConditionsCache(o: { signal: AbortSignal; fetchFile?: typeof fetch; waitsMs?: readonly number[]; limitMs?: number }): Promise<MarketConditionsCacheHookState> {
  const waits = o.waitsMs ?? MARKET_CONDITIONS_RETRY_WAITS_MS;
  for (let i = 0; ; i++) {
    const got = await tryOnce(o.fetchFile ?? fetch, o.signal, o.limitMs ?? MARKET_CONDITIONS_TRY_LIMIT_MS);
    if (got.cacheState === "loaded" || got.cacheState === "missing" || i >= waits.length || o.signal.aborted) return got;
    await new Promise((r) => setTimeout(r, waits[i]));
    if (o.signal.aborted) return got;
  }
}

/** Load the published market-conditions cache. `enabled === false` (e.g. Demo) skips the fetch entirely. */
export function useMarketConditionsCache(opts: { enabled?: boolean } = {}): MarketConditionsCacheHookState {
  const enabled = opts.enabled ?? true;
  const [state, setState] = useState<MarketConditionsCacheHookState>({ cacheInput: null, cacheState: "loading" });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const controller = new AbortController();
    void loadMarketConditionsCache({ signal: controller.signal }).then((next) => {
      if (!cancelled) setState(next); // unmounted → do not write state
    });
    return () => { cancelled = true; controller.abort(); };
  }, [enabled]);

  return state;
}
