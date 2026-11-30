/**
 * useMarketData — the live staking figures (rate, commission, epoch length, JitoSOL's rate), from our
 * server through the shared marketDataStore. Mirrors useMarketConditionsCache: a thin hook, no
 * assessment work.
 *
 * - Only figures still inside their age window come back — checked in SERVER time on every poll, so a
 *   reading the server stopped refreshing ages out on its own.
 * - `enabled: false` (Demo, /testing, the gallery) subscribes to nothing, fetches nothing and returns no
 *   figures. Demo builds its rail from its own sample figures; it never consumes the live ones.
 */
import { useMemo, useSyncExternalStore } from "react";
import { liveMarketFigures, NO_LIVE_MARKET_FIGURES, type LiveMarketFigures } from "./marketDataContracts";
import { marketDataStore, type MarketDataStoreState } from "./marketDataStore";

const NOTHING: MarketDataStoreState = { data: null, serverNowMs: 0, version: 0 };
const subscribeToNothing = (): (() => void) => () => undefined;
const getNothing = (): MarketDataStoreState => NOTHING;

/** The shared store's state while `enabled`; nothing (and no request) otherwise. */
export function useMarketDataState(enabled: boolean): MarketDataStoreState {
  return useSyncExternalStore(
    enabled ? marketDataStore.subscribe : subscribeToNothing,
    enabled ? marketDataStore.getState : getNothing,
    getNothing,
  );
}

export function useMarketData(opts: { enabled?: boolean } = {}): LiveMarketFigures {
  const state = useMarketDataState(opts.enabled ?? true);
  return useMemo(() => (state.data ? liveMarketFigures(state.data, state.serverNowMs) : NO_LIVE_MARKET_FIGURES), [state]);
}
