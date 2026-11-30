/**
 * marketDataStore — ONE poll of our server's market figures, shared by every hook that needs them
 * (useMarketData for the staking figures, useKlendDirectUsdcMarketSnapshot for the Kamino rate), so two
 * surfaces on one page make one request, not two.
 *
 * - Polls only while something is subscribed; the first subscriber starts it, the last one stops it and
 *   the figures are dropped (nothing lingers for the next page).
 * - Asks again every minute: the Kamino read's own windows are 2 to 5 minutes.
 * - A poll that fails keeps the previous document, and the clock still moves — so every figure keeps
 *   ageing and drops out on its own. A failed poll never makes anything look new.
 *
 * WHOSE CLOCK. Every figure is dated in SERVER time: the document says what time the server had when it
 * sent it, and this store adds the time since it arrived. The user's own clock is used only to measure
 * that elapsed time, so a machine set an hour wrong changes nothing.
 */
import { fetchMarketData } from "./marketDataClient";
import type { MarketData } from "./marketDataContracts";

export const MARKET_DATA_POLL_MS = 60_000;

export interface MarketDataStoreState {
  data: MarketData | null;
  /** The server's time as of this state. 0 until the first document arrives. */
  serverNowMs: number;
  /** Increases on every poll, successful or not. */
  version: number;
}

const EMPTY: MarketDataStoreState = { data: null, serverNowMs: 0, version: 0 };

/** The server's time now, given a document and the local time it arrived. Pure. */
export function serverTimeNow(generatedAt: string, receivedAtLocalMs: number, localNowMs: number): number {
  return Date.parse(generatedAt) + Math.max(0, localNowMs - receivedAtLocalMs);
}

export interface MarketDataStore {
  subscribe(listener: () => void): () => void;
  getState(): MarketDataStoreState;
}

/** Built with its dependencies so it can be exercised without a browser. The app uses `marketDataStore`. */
export function createMarketDataStore(deps: {
  load?: (signal: AbortSignal) => Promise<MarketData | null>;
  localNow?: () => number;
  pollMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
} = {}): MarketDataStore & { poll(): Promise<void> } {
  const load = deps.load ?? ((signal: AbortSignal) => fetchMarketData({ signal }));
  const localNow = deps.localNow ?? Date.now;
  const pollMs = deps.pollMs ?? MARKET_DATA_POLL_MS;
  const setTimer = deps.setTimer ?? ((fn, ms) => setInterval(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));

  let state: MarketDataStoreState = EMPTY;
  let received: { generatedAt: string; atLocalMs: number } | null = null;
  const listeners = new Set<() => void>();
  let timer: unknown = null;
  let controller: AbortController | null = null;
  let generation = 0;

  const poll = async (): Promise<void> => {
    const mine = generation;
    controller?.abort();
    controller = new AbortController();
    let next: MarketData | null = null;
    try { next = await load(controller.signal); } catch { next = null; }
    if (mine !== generation) return; // everyone left while this was in flight
    if (next) received = { generatedAt: next.generatedAt, atLocalMs: localNow() };
    state = {
      data: next ?? state.data,
      serverNowMs: received ? serverTimeNow(received.generatedAt, received.atLocalMs, localNow()) : 0,
      version: state.version + 1,
    };
    listeners.forEach((l) => l());
  };

  return {
    poll,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        void poll();
        timer = setTimer(() => { void poll(); }, pollMs);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          clearTimer(timer);
          timer = null;
          controller?.abort();
          controller = null;
          generation += 1;
          state = EMPTY;
          received = null;
        }
      };
    },
  };
}

/** The app's single store. */
export const marketDataStore: MarketDataStore = createMarketDataStore();
