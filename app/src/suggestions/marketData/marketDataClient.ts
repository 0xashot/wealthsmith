/**
 * marketDataClient — the app's one request for live market figures: GET /api/market-data on our own
 * server (the same server as the swap, lend and stake routes). The browser never asks a protocol, an
 * analytics provider or the chain for a rate.
 *
 * Returns the parsed document or null. null means "no figures": every caller then shows nothing that
 * needed one. There is no fallback document and no cached-on-disk copy.
 */
import { resolveStakeApiBase } from "../stakeExecution/stakeExecutionClient";
import { MARKET_DATA_PATH, parseMarketData, type MarketData } from "./marketDataContracts";

export interface FetchMarketDataOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  apiBase?: string;
}

export async function fetchMarketData(opts: FetchMarketDataOptions = {}): Promise<MarketData | null> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveStakeApiBase();
  try {
    const res = await fetchImpl(`${base}${MARKET_DATA_PATH}`, { method: "GET", signal: opts.signal });
    if (!res.ok) return null;
    return parseMarketData(await res.json());
  } catch {
    return null;
  }
}
