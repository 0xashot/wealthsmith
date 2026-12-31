/**
 * goldPurchaseSwapRule — PURE. The monthly plan's PAXG purchase: USDC -> PAXG. Stage 5 of the RWA target (2026-12-24).
 *
 * AMENDED 2026-12-24 (owner: "yes, start building PAXG buying and selling"): the server that builds transactions
 * (server/swapExecution/executionHandler.ts) now uses this rule too. It builds ONE unsigned transaction, checked and
 * simulated, only with SWAP_EXECUTION_ENABLED and both switches below on. The user signs; nothing here signs or sends.
 *
 * SWITCHED ON 2026-12-30 (wallet/goldClass.ts, GOLD_TURN_ON_RECORD; owner: "got it. turn on for everyone. I'll test one more time on
 * real website"): GOLD_PURCHASE_BUTTON_ENABLED is true. The server's GOLD_DCA_EXECUTION_ENABLED is a setting of the deploy, not of this file.
 *
 * TWO SWITCHES (both were off when this was written, 2026-12-24; the browser's is ON since 2026-12-30, see above), on top of the gold class switch (wallet/goldClass.ts):
 *   GOLD_DCA_EXECUTION_ENABLED   the server's, read as every lane reads its own: exactly "true", anything else is off.
 *                                Off -> USDC -> PAXG is not an approved pair and is refused before any provider is asked.
 *   GOLD_PURCHASE_BUTTON_ENABLED the browser's (below). Off -> the PAXG row's button is shown, disabled, with "Skip PAXG".
 *   2026-12-30: with the browser's on and the server's off, a visit reads PAXG as with the browser's off once our quote server
 *   has refused the pair (422 pair_not_approved): suggestions/goldPurchaseRefused.ts.
 *
 * WHY A RULE AND NOT A REGISTRY ENTRY. A registry entry has no switch, no limit and no direction. This rule is one way
 * only (USDC -> the exact approved mint), category "dca" only, and never over $500 of USDC. AMENDED 2026-12-28 (owner: "yes,
 * build both now, wording ok"): that category is the monthly plan's purchase and, for a user with no contribution, the one-off
 * "Buy PAXG" card (goldTopUpSuggestion.ts). It was the plan's alone.
 *
 * OWNER DECISIONS (Ashot): "$500 per purchase" (the approved share-rule sentence: "yes, use the share rule"; the limit is
 * for purchases only — "no fixed size, cost limit decides, 1% is ok" is about a SALE, and no sale is built). A purchase
 * may pass through GLDx, and the pool rule's blind spot is recorded, not closed: both are standing decisions as passed
 * on to the preparer, not quotations.
 *
 * The pair is a MINOR pair, so a purchase gets the limits every minor pair already has: total cost at most 0.50% (APPROVED
 * 2026-12-24, "all approved") and price impact under 0.50% (PROPOSED: that figure was not in the list he was shown). His 1% was given for a sale, so it is not used here.
 */
import { APPROVED_GOLD_MINT, APPROVED_GOLD_TOKEN, isGoldClassEnabled } from "../../wallet/goldClass";

export const GOLD_DCA_EXECUTION_ENABLED_KEY = "GOLD_DCA_EXECUTION_ENABLED" as const;

/** The browser's switch for the PAXG row's button. False: the button is disabled and the user may skip the part. */
export const GOLD_PURCHASE_BUTTON_ENABLED: boolean = true;
let scopedButton: boolean | null = null;
/** For fixtures and the internal testing pages ONLY; synchronous, like wallet/goldClass.withGoldClass. */
export function withGoldPurchaseButton<T>(enabled: boolean, run: () => T): T {
  const before = scopedButton;
  scopedButton = enabled;
  try { return run(); } finally { scopedButton = before; }
}
export function isGoldPurchaseButtonEnabled(): boolean {
  return isGoldClassEnabled() && (scopedButton ?? GOLD_PURCHASE_BUTTON_ENABLED);
}

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const GOLD_PURCHASE_LANE_POLICY = {
  id: "gold_purchase_lane_v1",
  addedAt: "2026-12-24",
  inputMint: USDC_MINT,
  outputMint: APPROVED_GOLD_MINT,
  category: "dca",
  pairClass: "minor",
  /** "$500 per purchase". */
  maxPurchaseUsd: 500,
  /** GLDx, the token every recorded purchase route passed through (tools/paxg-build-prep-2026-12-22, 2026-12-22 quotes). */
  routeMayPassThrough: { symbol: "GLDx", mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re" },
  /**
   * THE BLIND SPOT, RECORDED. The $100,000 pool minimum is read from Raydium's list only. Both pools of today's route are
   * Orca pools, so neither is tested: the PAXG / GLDx pool held $45,294 on 2026-12-22, under the minimum. A purchase is
   * governed by total cost, price impact and the guaranteed minimum output instead (SWAP_AGGREGATOR_POLICY). Jupiter
   * reported a price impact of 0 at every size tried, $100 to $5,000, so that figure says little for this pair.
   */
  poolRuleBlindSpot: { unreadPool: "FVPtVD8MxN3bU9f8rFyMeyACrYNx31gagRRHKDLwQ2i9", poolUsdOn20261222: 45_294, poolMinimumUsd: 100_000 },
  /** Recorded so nobody reads more into this rule than it does. (The route's tokens are enforced since 2026-12-24: goldRouteAllowed.) */
  notEnforcedHere: [
    "A re-read of the PAXG mint (fee, hook, features, authorities) before a purchase.",
  ],
} as const;

/** The server's switch: exactly "true", anything else is off. */
export function isGoldDcaExecutionEnabled(env: (key: string) => string | undefined): boolean {
  return env(GOLD_DCA_EXECUTION_ENABLED_KEY) === "true";
}

/** What the rule allowed for ONE request. Only `goldPurchaseAllowance` makes one. */
export interface GoldPurchaseAllowance { inputMint: string; outputMint: string }

/**
 * PURE. Whether this request is a PAXG purchase the plan may quote: both switches on, USDC -> the exact approved mint,
 * category "dca", and at most $500 of USDC (6 decimals, counted at $1 each, as the plan counts its USDC). Else null.
 */
export function goldPurchaseAllowance(req: { inputMint: string; outputMint: string; inputDecimals: number; outputDecimals: number; inputAmountRaw: string; category: string }, env: (key: string) => string | undefined): GoldPurchaseAllowance | null {
  const p = GOLD_PURCHASE_LANE_POLICY;
  if (!isGoldClassEnabled() || !isGoldDcaExecutionEnabled(env)) return null;
  if (req.inputMint !== p.inputMint || req.outputMint !== p.outputMint || req.category !== p.category) return null;
  if (req.inputDecimals !== 6 || req.outputDecimals !== APPROVED_GOLD_TOKEN.decimals) return null;
  if (!/^[1-9][0-9]{0,29}$/.test(req.inputAmountRaw) || BigInt(req.inputAmountRaw) > BigInt(p.maxPurchaseUsd) * 1_000_000n) return null;
  return { inputMint: p.inputMint, outputMint: p.outputMint };
}

/** PURE. The allowance covers exactly this pair, in this direction. */
export function goldPurchaseApproves(inputMint: string, outputMint: string, allowance: GoldPurchaseAllowance | null | undefined): boolean {
  return allowance != null && inputMint === allowance.inputMint && outputMint === allowance.outputMint;
}

/** One step of a provider's route, as far as it says which tokens it swaps. */
export interface GoldRouteStep { inputMint?: string | null; outputMint?: string | null }

/**
 * PURE. THE ROUTE'S TOKENS, for a purchase and for the suggested sale: from the token given to the token received, directly
 * or through GLDx, and through nothing else. A step that does not name its tokens is refused: unknown is not "GLDx".
 * For the SALE too: APPROVED 2026-12-24 ("all approved").
 */
export function goldRouteAllowed(inputMint: string, outputMint: string, steps: readonly GoldRouteStep[] | null | undefined): boolean {
  if (!steps || steps.length === 0) return false;
  const allowed = [inputMint, outputMint, GOLD_PURCHASE_LANE_POLICY.routeMayPassThrough.mint];
  return steps.every((s) => typeof s.inputMint === "string" && typeof s.outputMint === "string" && allowed.includes(s.inputMint) && allowed.includes(s.outputMint));
}
