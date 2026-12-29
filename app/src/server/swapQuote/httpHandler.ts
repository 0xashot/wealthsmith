/**
 * httpHandler — Step 23B (SERVER-ONLY). A framework-agnostic request handler for the request-time swap-quote
 * endpoint. It strictly validates a small, safe request (approved category, mint format, integer positive raw
 * amount, approved slippage, no arbitrary provider/RPC URL, no wallet-private field), builds the immutable
 * `SwapActionContext`, runs the orchestrator, and returns ONLY a sanitized `SwapQuoteComparisonAssessment`. It
 * never returns a raw provider response, header, credential, transaction, instruction, or internal stack trace.
 */
import type { SwapActionContext, SwapQuoteComparisonAssessment, SuggestionSwapCategory } from "../../suggestions/swapQuote/swapQuoteContracts";
import { classifySwapPair } from "../../suggestions/swapQuote/swapPairRegistry";
import { sanctumListCandidate, type SanctumListAllowance } from "../../suggestions/swapQuote/sanctumListSwapRule";
import type { SanctumListResolver } from "./sanctumListAllowance";
import { nodeEnvReader } from "./providerConfig";
import { goldPurchaseAllowance, type GoldPurchaseAllowance } from "../../suggestions/swapQuote/goldPurchaseSwapRule";
import { goldRulesHoldForSaleOf, goldSaleAllowance, type GoldSaleAllowance } from "../../suggestions/swapQuote/goldSaleSwapRule";
import { isRawIntegerString } from "../../suggestions/swapQuote/swapAmountMath";
import { collectSwapQuoteSnapshot, type SwapQuoteOrchestratorOptions } from "./swapQuoteOrchestrator";
import { scanForForbiddenServerFields } from "./responseSanitizer";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_RAW_LEN = 40;
const APPROVED_CATEGORIES: readonly SuggestionSwapCategory[] = ["rebalance", "trim", "dca", "lst_add", "lst_convert"];
const MIN_SLIPPAGE_BPS = 1;
const MAX_SLIPPAGE_BPS = 300;

export interface SwapQuoteHttpRequest {
  method?: string;
  category: string;
  suggestionId: string;
  inputMint: string;
  outputMint: string;
  inputSymbol?: string;
  outputSymbol?: string;
  inputDecimals: number;
  outputDecimals: number;
  inputAmountRaw: string;
  slippageBps: number;
}

export type SwapQuoteHttpResponse =
  | { status: 200; body: SwapQuoteComparisonAssessment }
  | { status: 400 | 405 | 422 | 500; body: { error: string } };

function validate(req: SwapQuoteHttpRequest, goldPurchase: GoldPurchaseAllowance | null, goldSale: GoldSaleAllowance | null): string | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  // Reject any wallet-private / arbitrary-URL / credential field smuggled into the request.
  const scan = scanForForbiddenServerFields(req);
  if (!scan.clean) return "forbidden_request_field";
  if (typeof (req as unknown as Record<string, unknown>).rpcUrl === "string" || typeof (req as unknown as Record<string, unknown>).providerUrl === "string") return "arbitrary_url_not_allowed";
  // "gold_sale" is a category only while its own switch allows this very request (goldSaleSwapRule); else it is unknown, as before.
  if (goldSale == null && !APPROVED_CATEGORIES.includes(req.category as SuggestionSwapCategory)) return "invalid_category";
  if (!MINT_RE.test(req.inputMint) || !MINT_RE.test(req.outputMint)) return "invalid_mint";
  if (req.inputMint === req.outputMint) return "same_mint";
  if (!isRawIntegerString(req.inputAmountRaw) || req.inputAmountRaw.length > MAX_RAW_LEN) return "invalid_amount";
  if (BigInt(req.inputAmountRaw) <= 0n) return "non_positive_amount";
  if (!Number.isInteger(req.inputDecimals) || req.inputDecimals < 0 || req.inputDecimals > 18) return "invalid_input_decimals";
  if (!Number.isInteger(req.outputDecimals) || req.outputDecimals < 0 || req.outputDecimals > 18) return "invalid_output_decimals";
  if (!Number.isInteger(req.slippageBps) || req.slippageBps < MIN_SLIPPAGE_BPS || req.slippageBps > MAX_SLIPPAGE_BPS) return "invalid_slippage";
  // The monthly plan's USDC -> PAXG purchase, allowed below (its own switch, off): every check above still applied.
  if (goldPurchase) return null;
  // A SOL ↔ Sanctum-list token pair is decided after this, by the list rule (needs a read) — anything else unresolved stops here.
  if (classifySwapPair(req.inputMint, req.outputMint) === "unresolved" && sanctumListCandidate(req.inputMint, req.outputMint) == null) return "pair_not_approved";
  return null;
}

/** Create the request-time handler bound to server-side orchestrator deps (price/liquidity sources, cache, etc.). */
export function createSwapQuoteHandler(deps: Omit<SwapQuoteOrchestratorOptions, "slippageBps" | "sanctumList" | "goldPurchase" | "goldSale" | "goldSaleRulesHold"> & { now?: () => number; sanctumListResolver?: SanctumListResolver }) {
  return async function handleSwapQuoteRequest(req: SwapQuoteHttpRequest): Promise<SwapQuoteHttpResponse> {
    // PAXG PURCHASE (goldPurchaseSwapRule, 2026-12-24): allowed only with the gold class on AND GOLD_DCA_EXECUTION_ENABLED
    // exactly "true"; null otherwise, and the pair is then refused as it always was. Quotes only: the execute route
    // asks the same rule again for the transaction (amended 2026-12-24).
    const goldPurchase = goldPurchaseAllowance(req, deps.env ?? nodeEnvReader);
    // THE SUGGESTED PAXG SALE (goldSaleSwapRule, 2026-12-24): the gold class on AND GOLD_SALE_EXECUTION_ENABLED exactly "true".
    // Quotes only: the execute route asks the same rule again for the transaction (amended 2026-12-24).
    const goldSale = goldSaleAllowance(req, deps.env ?? nodeEnvReader);
    // Whether a PAXG SALE is held to the gold route rule (through GLDx or directly): only while the gold class is on. Off: it
    // is quoted as in production, like any token sold for USDC (owner, 2026-12-29: "yes, let PAXG sell as today until gold is released").
    const goldSaleRulesHold = goldRulesHoldForSaleOf(req.inputMint);
    const err = validate(req, goldPurchase, goldSale);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: err === "pair_not_approved" ? 422 : 400, body: { error: err } };

    // SANCTUM-LIST TOKEN (sanctumListSwapRule): the server's own reading of the token decides. NO SWITCH HERE, like every
    // swap: a quote is read-only, so the route comparison shows whether or not execution is on; the switch
    // (SANCTUM_LST_EXECUTION_ENABLED) is checked where a transaction is built, and an off switch ends the same way as the
    // main swap switch — the swap screen's "couldn't prepare" ending (Ashot, 2026-12-14: consistent with other cases).
    let sanctumList: SanctumListAllowance | null = null;
    if (goldPurchase == null && classifySwapPair(req.inputMint, req.outputMint) === "unresolved") {
      const candidate = sanctumListCandidate(req.inputMint, req.outputMint);
      if (candidate == null || deps.sanctumListResolver == null) return { status: 422, body: { error: "pair_not_approved" } };
      sanctumList = await deps.sanctumListResolver(candidate.mint, candidate.direction, null);
      if (classifySwapPair(req.inputMint, req.outputMint, sanctumList) === "unresolved") return { status: 422, body: { error: "pair_not_approved" } };
    }

    const now = deps.now ?? (() => Date.now());
    const action: SwapActionContext = {
      actionId: `${req.category}:${req.suggestionId}`,
      suggestionId: req.suggestionId,
      suggestionCategory: req.category as SuggestionSwapCategory,
      legId: `${req.category}:${req.suggestionId}:0`,
      legIndex: 0,
      totalLegs: 1,
      inputAsset: { symbol: req.inputSymbol ?? "IN", mint: req.inputMint, decimals: req.inputDecimals },
      outputAsset: { symbol: req.outputSymbol ?? "OUT", mint: req.outputMint, decimals: req.outputDecimals },
      inputAmountRaw: req.inputAmountRaw,
      inputAmountTokens: "0",
      inputAmountUsd: null,
      sourceAvailability: "wallet_transferable",
      generatedAt: new Date(now()).toISOString(),
    };
    try {
      const assessment = await collectSwapQuoteSnapshot(action, { ...deps, slippageBps: req.slippageBps, sanctumList, goldPurchase, goldSale, goldSaleRulesHold });
      return { status: 200, body: assessment };
    } catch {
      // Never expose an internal stack trace / raw error.
      return { status: 500, body: { error: "comparison_failed" } };
    }
  };
}
