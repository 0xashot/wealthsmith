/**
 * goldPurchaseRefused — THE BROWSER ONLY. Has our own quote server refused the PAXG purchase on this visit?
 *
 * 2026-12-30 (pre-release audit; no new wording). The purchase has two switches (swapQuote/goldPurchaseSwapRule.ts): the
 * browser's constant and the server's GOLD_DCA_EXECUTION_ENABLED. With the server's off the quote for USDC -> PAXG answers
 * HTTP 422 `pair_not_approved`, and the browser, which reads only its own constant, went on showing the plan's PAXG row
 * with a live "Swap USDC for PAXG" button and no Skip, and a "Buy PAXG" card, for ever. Now that explicit refusal is
 * remembered for the visit, and the rail treats PAXG exactly as it does with the purchase button switched off: the row
 * disabled with the approved DCA_GOLD_UNAVAILABLE_REASON, Skip offered, no "Buy PAXG" card (useRailSuggestions.ts,
 * `goldPurchaseRefused`).
 *
 * ONLY THAT REFUSAL. Not a failed call, not 429, not 5xx, not "no route" or a route that costs too much: those say nothing
 * about the switch. And only for a request the purchase rule itself allows (USDC -> the approved mint, category "dca", at
 * most $500): a refusal of anything else is about that request, not about the switch.
 *
 * MEMORY ONLY: one module variable, gone with the page. Nothing is stored, so a reload asks again — which is how a server
 * switched back on is noticed. The server's copy of the rail asks no quotes and never sets `goldPurchaseRefused`; this file
 * is read by the React hook and the browser's quote lifecycle only, so it is not part of the server's engine copy.
 */
import { useSyncExternalStore } from "react";
import type { SwapActionContext } from "./swapQuote/swapQuoteContracts";
import type { SwapQuoteClientResult } from "./swapQuote/swapQuoteClient";
import { goldPurchaseAllowance } from "./swapQuote/goldPurchaseSwapRule";

let refused = false;
const listeners = new Set<() => void>();

/** PURE. Is this answer our server's explicit refusal of a PAXG purchase the rule allows but for the server's own switch? */
export function isGoldPurchaseRefusal(action: SwapActionContext, result: SwapQuoteClientResult): boolean {
  if (result.ok || result.serverRefused !== "pair_not_approved") return false;
  return goldPurchaseAllowance(
    { inputMint: action.inputAsset.mint, outputMint: action.outputAsset.mint, inputDecimals: action.inputAsset.decimals, outputDecimals: action.outputAsset.decimals, inputAmountRaw: action.inputAmountRaw, category: action.suggestionCategory },
    () => "true",
  ) != null;
}

/** Every quote answer the browser's quote lifecycle receives passes here (components/swapQuote/useSwapQuoteComparison.ts). */
export function noteGoldPurchaseQuote(action: SwapActionContext, result: SwapQuoteClientResult): void {
  if (refused || !isGoldPurchaseRefusal(action, result)) return;
  refused = true;
  for (const l of [...listeners]) l();
}

export function isGoldPurchaseRefused(): boolean {
  return refused;
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Re-renders its caller when the refusal is first seen. */
export function useGoldPurchaseRefused(): boolean {
  return useSyncExternalStore(subscribe, isGoldPurchaseRefused, () => false);
}

/** Fixtures only. */
export function resetGoldPurchaseRefused(): void {
  refused = false;
}
