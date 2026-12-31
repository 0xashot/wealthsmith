/**
 * useGoldSaleSizing — asks our own quote server the amounts `stepGoldSale` names, one after another, and hands back the
 * answer (RWA target, stage 6). With no request it does nothing: no request exists while GOLD_SALE_SUGGESTION_ENABLED or
 * the gold class is off (both are ON since 2026-12-30: wallet/goldClass.ts, GOLD_TURN_ON_RECORD, so calls are made). Quotes only:
 * nothing here builds, signs or sends anything.
 */
import { useEffect } from "react";
import { goldSaleQuoteAction, readGoldSaleQuote, stepGoldSale, type GoldSaleQuoteAnswer, type GoldSaleRequest, type GoldSaleSizing } from "./goldSaleSizing";
import { fetchSwapQuoteComparison, type SwapQuoteFetcher } from "./swapQuote/swapQuoteClient";

/** A quote server that never answers must not leave the rail waiting. (Our server's own comparison ends after 3 s.) */
const QUOTE_GIVE_UP_MS = 10_000;

/** Asks until `stepGoldSale` has its answer. Null once `signal` is aborted. */
export async function runGoldSaleSizing(request: GoldSaleRequest, fetcher: SwapQuoteFetcher, signal: AbortSignal, giveUpMs: number = QUOTE_GIVE_UP_MS): Promise<GoldSaleSizing | null> {
  const answers: GoldSaleQuoteAnswer[] = [];
  for (;;) {
    const next = stepGoldSale(request, answers);
    if (signal.aborted) return null;
    if ("done" in next) return next.done;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveUp = new Promise<GoldSaleQuoteAnswer>((resolve) => { timer = setTimeout(() => resolve({ kind: "unanswered" }), giveUpMs); });
    const asked = fetcher(goldSaleQuoteAction(next.ask, new Date().toISOString()), { signal }).then((r) => readGoldSaleQuote(r, next.ask), (): GoldSaleQuoteAnswer => ({ kind: "unanswered" }));
    answers.push(await Promise.race([asked, giveUp]));
    clearTimeout(timer);
  }
}

/** `readAtMs`: a new wallet read asks again, also when the amounts are the same; the last answer stays until then. */
export function useGoldSaleSizing(request: GoldSaleRequest | null, readAtMs: number | null, onSizing: (s: GoldSaleSizing) => void): void {
  // PAXG that cannot be moved: there is no sale to price.
  const requestJson = request && !request.cannotMove ? JSON.stringify(request) : null;
  useEffect(() => {
    if (requestJson === null) return;
    const controller = new AbortController();
    void runGoldSaleSizing(JSON.parse(requestJson) as GoldSaleRequest, fetchSwapQuoteComparison, controller.signal).then((s) => { if (s && !controller.signal.aborted) onSizing(s); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestJson, readAtMs]);
}
