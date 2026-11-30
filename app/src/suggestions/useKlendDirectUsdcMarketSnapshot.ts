/**
 * useKlendDirectUsdcMarketSnapshot — the live market snapshot for the exact Kamino Direct USDC reserve,
 * which the deposit card needs before it can appear at all.
 *
 * WHERE THE READ COMES FROM. Our own server reads the reserve (server/marketData) and sends one raw read
 * in the shared market-data document; this hook takes it from the shared marketDataStore and hands it to
 * the existing PURE builder `buildKlendDirectUsdcMarketSnapshot`. The browser reads nothing from the
 * chain and loads no Kamino SDK. (It used to try: the old hook called an SDK function that does not
 * exist, so it never produced a snapshot, and the production app carried a stand-in that stayed idle —
 * the deposit card could not appear for a real wallet anywhere.)
 *
 * It runs NO methodology of its own, calls NO selector, and builds NO card. The rate, capacity and
 * availability — and whether each is fresh — are decided by the builder, against SERVER time.
 *
 * FAIL-CLOSED. No document, no read in it, an identity mismatch, a read past its window, or a measured
 * rate that does not agree with Kamino's published figure all yield a non-fresh state → the runtime
 * adapter suppresses the card. There is no fallback rate of any kind.
 *
 * Enabled only when governance is eligible. `enabled: false` (Demo, /testing, fixtures) subscribes to
 * nothing and fetches nothing.
 */
import { useMemo } from "react";
import { PRODUCTION_ACTIVATION } from "./directUsdcLendingGovernanceRecords";
import { buildKlendDirectUsdcMarketSnapshot, type KlendDirectUsdcMarketSnapshot } from "./klendDirectUsdcMarketData";
import { useMarketDataState } from "./marketData/useMarketData";
import type { MarketDataStoreState } from "./marketData/marketDataStore";

export type KlendMarketHookStateKind = "idle" | "loading" | "fresh" | "stale" | "unresolved" | "error" | "identity_invalid";

export interface KlendMarketHookState {
  state: KlendMarketHookStateKind;
  snapshot: KlendDirectUsdcMarketSnapshot | null;
  observedAt: string | null;
  sourceSlot: number | null;
  freshness: "fresh" | "stale" | "unresolved" | null;
  errorCategory: string | null;
  invalidationReason: string | null;
  /** Kept for callers; the shared store polls on its own, so there is nothing to trigger. */
  refetch: () => void;
}

const noop = (): void => undefined;
const IDLE: KlendMarketHookState = { state: "idle", snapshot: null, observedAt: null, sourceSlot: null, freshness: null, errorCategory: null, invalidationReason: null, refetch: noop };

/** From the store's state to the hook's state. Pure — the whole decision, testable without React. */
export function klendMarketHookStateFrom(store: MarketDataStoreState, enabled: boolean): KlendMarketHookState {
  if (!enabled) return IDLE;
  // The first request has not come back yet.
  if (store.version === 0) return { ...IDLE, state: "loading" };
  const raw = store.data?.kaminoUsdcLending ?? null;
  // The server answered but has no read of the reserve — or did not answer at all: nothing to judge.
  if (!raw) return { ...IDLE, state: "error", errorCategory: "read_unavailable" };
  const snap = buildKlendDirectUsdcMarketSnapshot(raw, store.serverNowMs);
  const kind: KlendMarketHookStateKind = !snap.identityValid ? "identity_invalid" : snap.overallFreshness === "fresh" ? "fresh" : snap.overallFreshness === "stale" ? "stale" : "unresolved";
  return {
    state: kind, snapshot: snap, observedAt: snap.apy.observedAt, sourceSlot: snap.apy.sourceSlot, freshness: snap.overallFreshness,
    errorCategory: null, invalidationReason: snap.invalidationReason ?? snap.apy.invalidationReason, refetch: noop,
  };
}

export function useKlendDirectUsdcMarketSnapshot(opts?: { enabled?: boolean }): KlendMarketHookState {
  const enabled = (opts?.enabled ?? true) && PRODUCTION_ACTIVATION.productionSuggestionEligible === true;
  const store = useMarketDataState(enabled);
  return useMemo(() => klendMarketHookStateFrom(store, enabled), [store, enabled]);
}

/** The fresh snapshot for the rail, or null when not fresh/valid (fail-closed). */
export function freshSnapshotOrNull(hook: KlendMarketHookState): KlendDirectUsdcMarketSnapshot | null {
  return hook.state === "fresh" && hook.snapshot ? hook.snapshot : null;
}
