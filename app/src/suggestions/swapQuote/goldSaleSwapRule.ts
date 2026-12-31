/**
 * goldSaleSwapRule — PURE. The suggested gold sale: PAXG -> USDC, for a user WITH an RWA target. Stage 6 (2026-12-24).
 *
 * AMENDED 2026-12-24 (owner: "yes, start building PAXG buying and selling"): the server that builds transactions
 * (server/swapExecution/executionHandler.ts) now uses this rule too. It builds ONE unsigned transaction, checked and
 * simulated, only with SWAP_EXECUTION_ENABLED and both switches below on. While GOLD_SALE_EXECUTION_ENABLED is off it
 * refuses EVERY sale of PAXG, whatever the request calls itself (his "all recommended"). The user signs.
 *
 * SWITCHED ON 2026-12-30 (wallet/goldClass.ts, GOLD_TURN_ON_RECORD; owner: "got it. turn on for everyone. I'll test one more time on
 * real website"): GOLD_SALE_SUGGESTION_ENABLED is true. The server's GOLD_SALE_EXECUTION_ENABLED is a setting of the deploy, not of this file.
 *
 * TWO SWITCHES (both were off when this was written, 2026-12-24; the browser's is ON since 2026-12-30, see above), on top of the gold class switch (wallet/goldClass.ts):
 *   GOLD_SALE_EXECUTION_ENABLED   the server's: exactly "true", anything else is off. Off -> the category "gold_sale" does
 *                                 not exist for the quote route (400 invalid_category, as before this file).
 *   GOLD_SALE_SUGGESTION_ENABLED  the browser's (below). Off -> no quote is asked, no card, nothing held back.
 *
 * THE 1% LIMIT (SWAP_GOLD_SALE_COST_POLICY, swapQuotePolicy.ts) is reached ONLY through the allowance made here, never by
 * a label: PAXG -> USDC under any other category is the ordinary "any token -> USDC" pair with its 0.50% limits, as before.
 *
 * OWNER DECISION (Ashot, 2026-12-23): "no fixed size, cost limit decides, 1% is ok". So there is NO dollar limit here; the
 * $500 limit is for purchases only.
 *
 * AMENDED 2026-12-29 (owner: "yes, let PAXG sell as today until gold is released"; PAXG_SALE_AS_TODAY_RECORD in
 * wallet/goldClass.ts). Everything above about "EVERY sale of PAXG" holds only WHILE THE GOLD CLASS IS ON
 * (`goldRulesHoldForSaleOf`). While it is off, PAXG sold for USDC is the ordinary "any token -> USDC" swap it is in
 * production today: no switch of this file is asked, any route and any provider, the ordinary 0.50% limits. The category
 * "gold_sale" stays what it was with the class off: unknown to the quote route, refused by the transaction server.
 */
import { APPROVED_GOLD_MINT, APPROVED_GOLD_TOKEN, isGoldClassEnabled } from "../../wallet/goldClass";
import { SWAP_GOLD_SALE_COST_POLICY } from "./swapQuotePolicy";

export const GOLD_SALE_EXECUTION_ENABLED_KEY = "GOLD_SALE_EXECUTION_ENABLED" as const;

/** The browser's switch for the suggested sale. False: the rail is exactly what it was before stage 6. */
export const GOLD_SALE_SUGGESTION_ENABLED: boolean = true;
let scopedSuggestion: boolean | null = null;
/** For fixtures and the internal testing pages ONLY; synchronous, like wallet/goldClass.withGoldClass. */
export function withGoldSaleSuggestion<T>(enabled: boolean, run: () => T): T {
  const before = scopedSuggestion;
  scopedSuggestion = enabled;
  try { return run(); } finally { scopedSuggestion = before; }
}
export function isGoldSaleSuggestionEnabled(): boolean {
  return isGoldClassEnabled() && (scopedSuggestion ?? GOLD_SALE_SUGGESTION_ENABLED);
}

export const GOLD_SALE_LANE_POLICY = {
  id: "gold_sale_lane_v1",
  addedAt: "2026-12-24",
  inputMint: APPROVED_GOLD_MINT,
  outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  category: SWAP_GOLD_SALE_COST_POLICY.category,
  /**
   * PROPOSED, NEEDS OWNER APPROVAL — the blind spot, recorded for SALES in the words used for purchases. The $100,000 pool
   * minimum is read from Raydium's list only. The PAXG / GLDx pool every recorded sale went through is an Orca pool, so it
   * is not tested: it held $45,294 on 2026-12-22, under the minimum. A sale is governed by its total cost, its price impact
   * and the guaranteed minimum output instead. The minimum is NOT waived: a pool that can be read is still held to it.
   */
  poolRuleBlindSpot: { unreadPool: "FVPtVD8MxN3bU9f8rFyMeyACrYNx31gagRRHKDLwQ2i9", poolUsdOn20261222: 45_294, poolMinimumUsd: 100_000 },
} as const;

/** The server's switch: exactly "true", anything else is off. */
export function isGoldSaleExecutionEnabled(env: (key: string) => string | undefined): boolean {
  return env(GOLD_SALE_EXECUTION_ENABLED_KEY) === "true";
}

/**
 * PURE. Do the gold rules hold for a swap that SELLS this token — the sale's own switch, the route's tokens (through GLDx
 * or directly), Jupiter only, the total cost on the plan's own quote? Only for the exact mint AND only while the gold class
 * is on (owner, 2026-12-29: "yes, let PAXG sell as today until gold is released"). The one place both servers ask.
 */
export function goldRulesHoldForSaleOf(inputMint: unknown): boolean {
  return isGoldClassEnabled() && inputMint === GOLD_SALE_LANE_POLICY.inputMint;
}

/** What the rule allowed for ONE request. Only `goldSaleAllowance` makes one. */
export interface GoldSaleAllowance { inputMint: string; outputMint: string }

/** PURE. Whether this request is a gold sale the app may quote: both switches on, the exact mint -> USDC, category "gold_sale". */
export function goldSaleAllowance(req: { inputMint: string; outputMint: string; inputDecimals: number; outputDecimals: number; category: string }, env: (key: string) => string | undefined): GoldSaleAllowance | null {
  const p = GOLD_SALE_LANE_POLICY;
  if (!isGoldClassEnabled() || !isGoldSaleExecutionEnabled(env)) return null;
  if (req.category !== p.category || req.inputMint !== p.inputMint || req.outputMint !== p.outputMint) return null;
  if (req.inputDecimals !== APPROVED_GOLD_TOKEN.decimals || req.outputDecimals !== 6) return null;
  return { inputMint: p.inputMint, outputMint: p.outputMint };
}

/** PURE. The allowance covers exactly this pair, in this direction. */
export function goldSaleApproves(inputMint: string, outputMint: string, allowance: GoldSaleAllowance | null | undefined): boolean {
  return allowance != null && inputMint === allowance.inputMint && outputMint === allowance.outputMint;
}
