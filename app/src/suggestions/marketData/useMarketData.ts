/**
 * useMarketData — loads the live market figures from our server and hands the rail only the ones that
 * may be shown now. Mirrors useMarketConditionsCache: a thin hook, no assessment work, fetch aborted on
 * unmount, late results dropped.
 *
 * - Loads on mount and again every few minutes while the page is open.
 * - A load that fails keeps the previous document, but the clock still moves: each figure is re-checked
 *   against its age window on every tick, so an old reading ages out on its own.
 * - `enabled: false` (Demo, /testing, the gallery) fetches nothing and returns no figures. Demo builds
 *   its rail from its own sample figures; it never consumes the live ones.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchMarketData } from "./marketDataClient";
import { liveMarketFigures, NO_LIVE_MARKET_FIGURES, type LiveMarketFigures, type MarketData } from "./marketDataContracts";

/** How often the page asks again. The server re-reads the chain at most this often too. */
export const MARKET_DATA_RELOAD_MS = 5 * 60 * 1000;

export function useMarketData(opts: { enabled?: boolean } = {}): LiveMarketFigures {
  const enabled = opts.enabled ?? true;
  const [state, setState] = useState<{ data: MarketData | null; checkedAt: number }>({ data: null, checkedAt: 0 });

  useEffect(() => {
    if (!enabled) { setState({ data: null, checkedAt: 0 }); return undefined; }
    let cancelled = false;
    let controller: AbortController | null = null;
    const load = () => {
      controller?.abort();
      controller = new AbortController();
      void fetchMarketData({ signal: controller.signal }).then((next) => {
        if (cancelled) return;
        // A failed load keeps what we had; `checkedAt` still advances, so it ages out rather than lingering.
        setState((prev) => ({ data: next ?? prev.data, checkedAt: Date.now() }));
      });
    };
    load();
    const timer = setInterval(load, MARKET_DATA_RELOAD_MS);
    return () => { cancelled = true; clearInterval(timer); controller?.abort(); };
  }, [enabled]);

  return useMemo(
    () => (enabled && state.data ? liveMarketFigures(state.data, state.checkedAt) : NO_LIVE_MARKET_FIGURES),
    [enabled, state],
  );
}
