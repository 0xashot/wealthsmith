/**
 * sanctumListSwapRule — PURE. Add and Convert to SOL for the Sanctum-list tokens a wallet holds (Sanctum Part 2).
 *
 * DECIDED (Ashot, 2026-12-14), each his recommended option:
 *   - CONVERT to SOL for every list token the wallet holds ("Convert AND Add on every held list token").
 *   - ADD only into a HEALTHY pool ("Healthy pools only"): the token runs on a stake-pool program we can read
 *     (SANCTUM_ADD_PROGRAMS), the list gives its pool, the pool checks out on chain this epoch (lstApy.stakePoolUsable),
 *     and — when the plan is built — the wallet already holds the token. stSOL (Lido stopped taking deposits in 2023)
 *     and INF (no stake pool of its own) are Convert only.
 *   - Its OWN SWITCH, SANCTUM_LST_EXECUTION_ENABLED, off by default, both directions — on top of SWAP_EXECUTION_ENABLED,
 *     never instead of it. Like that switch it gates BUILDING a transaction only: quotes stay available (read-only), so
 *     the route comparison shows, and an off switch ends the swap the way every switched-off swap does (503
 *     execution_disabled → the swap screen's "couldn't prepare" ending). Ashot, 2026-12-14: "make sure swap unavailable
 *     is consistent with other cases".
 *   - The same categories as the app's four LSTs (lst_add / lst_convert) and the same Jupiter/Raydium comparison.
 *
 * WHY A RULE AND NOT REGISTRY ENTRIES. The list (sanctumLsts.ts) is about 245 tokens and changes upstream. The registry
 * warns that BUYING an arbitrary token is the risk its checks cannot see; this rule only buys a token the server has
 * just found on the list, in a pool it has just read, for a wallet that already holds it. Selling one for SOL is the
 * same kind of exit as SELL_TO_USDC_RULE. The app's own four LSTs keep their exact registry entries and never use this.
 *
 * The facts (on the list? pool healthy? held?) are read by the server (server/swapQuote/sanctumListAllowance.ts);
 * everything here is a decision over them.
 */
import { SUPPORTED_LSTS } from "../../wallet/lstUnderlyingNormalization";

export const SANCTUM_LST_EXECUTION_ENABLED_KEY = "SANCTUM_LST_EXECUTION_ENABLED" as const;

const SOL_MINT = "So11111111111111111111111111111111111111112";

/** The list programs whose tokens may be ADDED to: stake pools whose state we can read and check. */
export const SANCTUM_ADD_PROGRAMS: readonly string[] = ["SanctumSpl", "SanctumSplMulti", "Spl"];

/** What the rule allows for ONE list token, from what the server read. */
export interface SanctumListAllowance {
  mint: string;
  convert: boolean;
  add: boolean;
}

/** The switch, read the way every lane reads its own: exactly "true", anything else is off. */
export function isSanctumLstExecutionEnabled(env: (key: string) => string | undefined): boolean {
  return env(SANCTUM_LST_EXECUTION_ENABLED_KEY) === "true";
}

/**
 * PURE. The list token a SOL ↔ token request is about, and which way. Null when neither side is SOL, both are, or the
 * token is one of the app's own four LSTs (their registry entries decide those).
 */
export function sanctumListCandidate(inputMint: string, outputMint: string): { mint: string; direction: "add" | "convert" } | null {
  if (!inputMint || !outputMint || inputMint === outputMint) return null;
  const add = inputMint === SOL_MINT;
  const convert = outputMint === SOL_MINT;
  if (add === convert) return null;
  const mint = add ? outputMint : inputMint;
  if (Object.values(SUPPORTED_LSTS).some((l) => l.mint === mint)) return null;
  return { mint, direction: add ? "add" : "convert" };
}

/** PURE. Whether this request passes, given the allowance the server resolved for its token. */
export function sanctumListApproves(inputMint: string, outputMint: string, allowance: SanctumListAllowance | null | undefined): boolean {
  const c = sanctumListCandidate(inputMint, outputMint);
  if (c == null || allowance == null || allowance.mint !== c.mint) return false;
  return c.direction === "add" ? allowance.add : allowance.convert;
}

/**
 * PURE. The allowance from the server's facts. Convert: the token is on the list. Add: also a program in
 * SANCTUM_ADD_PROGRAMS with a pool that checked out, and — when known (building a plan) — the wallet holds the token.
 * `takerHolds` is null when there is no wallet to ask (a quote): the plan's own check decides then.
 */
export function sanctumListAllowanceFrom(
  mint: string,
  info: { program?: string; pool?: string } | undefined,
  facts: { poolHealthy: boolean; takerHolds: boolean | null },
): SanctumListAllowance {
  if (info == null || mint === SOL_MINT) return { mint, convert: false, add: false };
  const addable = info.pool != null && info.program != null && SANCTUM_ADD_PROGRAMS.includes(info.program);
  return { mint, convert: true, add: addable && facts.poolHealthy && facts.takerHolds !== false };
}
