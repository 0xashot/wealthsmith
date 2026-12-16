/**
 * lstSwapEntry — PURE. Add and Convert to SOL on a liquid-staking token's Portfolio row (JitoSOL, mSOL, bSOL,
 * JupSOL): which rows qualify, what the user may type, and the swap that is then compared and confirmed.
 *
 * DECIDED (Ashot, 2026-12-10):
 *   - ROUTE: a swap through the app's own swap flow — Jupiter and Raydium compared, the cheaper wins ("Compare,
 *     cheapest wins"); never a direct pool deposit or withdrawal (lstExecutionRouteDecision).
 *   - AMOUNTS ("agree with recommendations"): the lending amount field with Max.
 *       Add     — SOL, up to the wallet's SOL less the 0.1 SOL the app always keeps for fees.
 *       Convert — the token, any amount up to what the wallet holds; Max converts all of it, to the last unit.
 *   - NO vetting line on these screens, though only JitoSOL passed vetting (consistent with Jupiter Lend / vaults).
 *   - A token the wallet does not hold gets no row, so no Add: existing positions only (roadmap rule, 2026-12-01).
 *
 * SANCTUM PART 2 (Ashot, 2026-12-14): every Sanctum-list token the wallet holds gets the same row — Convert to SOL
 * always, Add only into a healthy pool ("Healthy pools only"): a stake-pool program we can read and a pool that checked
 * out on this read (WalletPosition.lstPoolHealthy). Otherwise Add stays visible, greyed, with the reason
 * (`addBlocked`). The server checks the same again before any quote or plan (sanctumListSwapRule).
 *
 * Every figure is raw integer math (lamports / token base units). Nothing here quotes, builds or sends.
 */
import { cleanIconUrl } from "../../wallet/tokenListings";
import { SUPPORTED_LSTS } from "../../wallet/lstUnderlyingNormalization";
import { SANCTUM_ADD_PROGRAMS } from "../swapQuote/sanctumListSwapRule";
import type { WalletPosition } from "../../wallet/walletPosition";
import { SWAP_WSOL } from "../swapQuote/swapActionContext";
import type { SwapActionContext, SwapAsset, SwapQuoteComparisonAssessment } from "../swapQuote/swapQuoteContracts";
import { computeSwapCostBreakdown } from "../swapQuote/swapCostMethodology";
import { isExitLiquidityExempt, priceImpactCeilingPct, totalCostCapPct } from "../swapQuote/swapQuotePolicy";
import { STAKE_ENTRY_FEE_RESERVE_LAMPORTS, floorToTenThousandthSol, lamportsToSolInput, parseSolInput } from "../stakeExecution/stakeAmountEntry";

export type LstSwapKind = "add" | "convert";

/**
 * THE LEAST A SWAP MAY MOVE, in dollars (2026-12-11). Every swap carries a fixed network cost of about $0.01, and a
 * minor pair's total cost may not exceed 0.5% of the amount (swapQuotePolicy) — so under about $2 the comparison
 * refuses every route ("estimated_cost_high"). Seen: Add 0.01 SOL (≈ $0.57) refused; 0.05 SOL passed at 0.35%.
 * $3 leaves room for the fee to vary. Convert's Max may still try a smaller holding (it may be refused, and then says why).
 */
export const LST_SWAP_MIN_USD = 3;
/**
 * WHY AN LST SWAP WAS REFUSED FOR ITS COST (2026-12-16). The comparison refuses with `estimated_cost_high` or
 * `price_impact_high`; which words are true depends on what drove the cost.
 *
 *   "too_small"  — the fixed network fee against a small amount: a larger amount would pass. Only for a refusal on
 *                  total cost alone, where the price impact is under half the impact ceiling and the amount is at most
 *                  LST_SWAP_SMALL_AMOUNT_FACTOR × LST_SWAP_MIN_USD (or unknown). Add keeps this for every cost refusal,
 *                  as before.
 *   "too_costly" — a Convert whose cost is the market itself (price impact high, or at least half the ceiling, or a
 *                  larger amount): a larger amount would cost the same share. Carries the cheapest route's estimated
 *                  total cost % and the cap that applied, when the comparison has them.
 *   null         — not a cost refusal (or not refused).
 */
export const LST_SWAP_SMALL_AMOUNT_FACTOR = 5;
export type LstSwapRefusal = { kind: "too_small" } | { kind: "too_costly"; costPct: number | null; capPct: number | null };

/** PURE. See above. `leg` is the swap that was compared; `assessment` its comparison. */
export function lstSwapRefusal(leg: Pick<SwapActionContext, "suggestionCategory" | "inputAsset" | "outputAsset" | "inputAmountUsd">, assessment: SwapQuoteComparisonAssessment | null): LstSwapRefusal | null {
  if (assessment == null) return null;
  const costHigh = assessment.blockingReasons.includes("estimated_cost_high");
  const impactHigh = assessment.blockingReasons.includes("price_impact_high");
  if (!costHigh && !impactHigh) return null;
  if (leg.suggestionCategory !== "lst_convert") return costHigh ? { kind: "too_small" } : null;
  const isExit = isExitLiquidityExempt({ suggestionCategory: leg.suggestionCategory, inputMint: leg.inputAsset.mint, outputMint: leg.outputAsset.mint, pairClass: assessment.pairClass });
  const ceiling = priceImpactCeilingPct(isExit);
  const impacts = assessment.candidates.map((c) => c.priceImpactPct).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const impact = impacts.length > 0 ? Math.min(...impacts) : null;
  const amountUsd = leg.inputAmountUsd;
  const largeAmount = typeof amountUsd === "number" && Number.isFinite(amountUsd) && amountUsd > LST_SWAP_MIN_USD * LST_SWAP_SMALL_AMOUNT_FACTOR;
  const marketDriven = impactHigh || (impact != null && impact >= ceiling / 2) || largeAmount;
  if (!marketDriven) return { kind: "too_small" };
  const costs = assessment.candidates
    .map((c) => computeSwapCostBreakdown(c, leg.inputAmountUsd).estimatedTotalCostPct)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const costPct = costs.length > 0 ? Math.min(...costs) : null;
  const capPct = assessment.pairClass === "unresolved" ? null : totalCostCapPct(isExit, assessment.pairClass);
  // Refused on price impact while the estimated cost is within its cap: the figures that were over are the impact and
  // its ceiling — never "about 0.6%, above our 1% limit".
  if (impactHigh && impact != null && (costPct == null || capPct == null || costPct <= capPct)) return { kind: "too_costly", costPct: impact, capPct: ceiling };
  return { kind: "too_costly", costPct, capPct };
}

/** "0.89", "1.2", "1" — a percentage for the refusal's words (at most two decimals, no trailing zeros). */
export function formatRefusalPct(v: number | null): string | null {
  return v == null || !Number.isFinite(v) ? null : String(Number(v.toFixed(2)));
}

/** The minimum when no price is known: 0.05 (SOL or the token). */
export const LST_SWAP_MIN_RAW = 50_000_000n;

/** PURE. The minimum for this screen, raw: $3 at the unit's price, rounded UP to 0.0001; without a price, 0.05. */
export function lstMinRaw(entry: Pick<LstSwapEntry, "priceUsd">): bigint {
  if (entry.priceUsd == null || !(entry.priceUsd > 0)) return LST_SWAP_MIN_RAW;
  const raw = BigInt(Math.ceil((LST_SWAP_MIN_USD / entry.priceUsd) * 1e9));
  return ((raw + 99_999n) / 100_000n) * 100_000n;
}

/**
 * Why Add is greyed on a Sanctum-list row. "deposits_closed": Lido's stSOL (Lido stopped taking deposits on Solana in
 * 2023). "pool_unchecked": any other token whose pool we could not confirm on this read (no stake pool of its own, an
 * abandoned pool, or the read did not answer).
 */
export type LstAddBlock = "deposits_closed" | "pool_unchecked";

/** A Portfolio row that is one of the four LSTs, or a Sanctum-list token, held directly in the wallet. */
export interface LstRow {
  symbol: string;
  mint: string;
  decimals: 9;
  /** The wallet's balance of the token, raw. */
  balanceRaw: bigint;
  /** The token's market price, when the wallet read priced it. Display only. */
  priceUsd: number | null;
  /** Sanctum-list rows only: why Add is greyed, or null when it may be used. Absent for the app's four LSTs. */
  addBlocked?: LstAddBlock | null;
  /** Sanctum-list rows only: the token's own allow-listed logo, for the Add success screen (2026-12-15). Display only. */
  logoUrl?: string | null;
}

/**
 * PURE. The row as an LST the app can swap, or null. By MINT (the app's LST identities), read from a token account in
 * the wallet (type "lst", detection "recognized_lst_mint" — portfolioPositionDerivation) with a raw amount — never a
 * symbol match, never a token inside a protocol. A Sanctum-list row (source "sanctum") qualifies the same way, with
 * 9 decimals; its symbol is the list's.
 */
export function lstRowOf(
  p: Pick<WalletPosition, "mint" | "type" | "amount" | "detection" | "priceUsd" | "decimals"> & Partial<Pick<WalletPosition, "source" | "symbol" | "lstProgram" | "lstPoolHealthy" | "logoUrl">>,
): LstRow | null {
  if (p.type !== "lst" || p.detection !== "recognized_lst_mint") return null;
  if (p.decimals != null && p.decimals !== 9) return null;
  if (!/^[0-9]+$/.test(p.amount ?? "")) return null;
  const balanceRaw = BigInt(p.amount);
  if (balanceRaw <= 0n) return null;
  const priceUsd = typeof p.priceUsd === "number" && p.priceUsd > 0 ? p.priceUsd : null;
  const id = Object.values(SUPPORTED_LSTS).find((l) => l.mint === p.mint);
  if (id) return id.decimals === 9 ? { symbol: id.symbol, mint: id.mint, decimals: 9, balanceRaw, priceUsd } : null;
  // A Sanctum-list token (sanctumListSwapRule): needs the 9 decimals stated, a mint and a symbol from the list.
  if (p.source !== "sanctum" || p.decimals !== 9 || typeof p.mint !== "string" || !p.symbol) return null;
  return { symbol: p.symbol, mint: p.mint, decimals: 9, balanceRaw, priceUsd, addBlocked: lstListAddBlock(p), logoUrl: cleanIconUrl(p.logoUrl) };
}

/** PURE. Why Add is greyed on a Sanctum-list row, or null when it may be used (the server checks again). */
export function lstListAddBlock(p: Partial<Pick<WalletPosition, "lstProgram" | "lstPoolHealthy">>): LstAddBlock | null {
  if (p.lstProgram === "Lido") return "deposits_closed";
  if (p.lstProgram == null || !SANCTUM_ADD_PROGRAMS.includes(p.lstProgram) || p.lstPoolHealthy !== true) return "pool_unchecked";
  return null;
}

/** What the amount screen is given. */
export interface LstSwapEntry {
  kind: LstSwapKind;
  token: LstRow;
  /** Add: the SOL that may be swapped (spare SOL). Convert: the token balance. Raw (9 decimals either way). */
  availableRaw: bigint;
  /** USD per unit of what is typed (SOL for Add, the token for Convert). null → no dollar line. */
  priceUsd: number | null;
}

/** PURE. Add: the wallet's SOL less the fee reserve, rounded down to 0.0001 SOL. Never below zero. */
export function lstAddAvailableLamports(walletLamports: bigint): bigint {
  const spare = walletLamports - STAKE_ENTRY_FEE_RESERVE_LAMPORTS;
  return spare > 0n ? floorToTenThousandthSol(spare) : 0n;
}

export function lstAddEntry(token: LstRow, wallet: { lamports: bigint; priceUsd: number | null }): LstSwapEntry {
  return { kind: "add", token, availableRaw: lstAddAvailableLamports(wallet.lamports), priceUsd: wallet.priceUsd };
}

export function lstConvertEntry(token: LstRow): LstSwapEntry {
  return { kind: "convert", token, availableRaw: token.balanceRaw, priceUsd: token.priceUsd };
}

/** The SOL a wallet needs before Add can be used: the 0.1 SOL reserve plus the minimum swap. Raw (lamports). */
export const lstAddNeededLamports = (entry: Pick<LstSwapEntry, "priceUsd">): bigint => STAKE_ENTRY_FEE_RESERVE_LAMPORTS + lstMinRaw(entry);

/** Whether the row's Add can be used at all: there is spare SOL of at least the minimum. */
export const lstAddUsable = (entry: LstSwapEntry): boolean => entry.availableRaw >= lstMinRaw(entry);

export type LstAmountState = "empty" | "invalid" | "below_min" | "too_much" | "ok";

export interface LstAmountAssessment {
  state: LstAmountState;
  /** What will be swapped, raw — only when `ok`. */
  amountRaw: bigint | null;
  /** What the field reads as, raw, for the dollar line (also when not usable). */
  typedRaw: bigint | null;
  /** Dollar value of what is typed, when priced. */
  typedUsd: number | null;
}

/**
 * PURE. The typed text (or Max) against the rules. `maxPicked`: Max was pressed and the field not edited since —
 * then the amount is EXACTLY what is available (all of the token, to the last unit), even under the minimum.
 */
export function assessLstAmount(entry: LstSwapEntry, text: string, maxPicked: boolean): LstAmountAssessment {
  const typed = maxPicked ? entry.availableRaw : parseSolInput(text);
  const usd = (raw: bigint | null) => (raw != null && raw > 0n && entry.priceUsd != null ? (Number(raw) / 1e9) * entry.priceUsd : null);
  const base = { amountRaw: null, typedRaw: typed != null && typed >= 0n ? typed : null, typedUsd: usd(typed != null && typed >= 0n ? typed : null) };
  if (typed == null) return { ...base, state: "empty" };
  if (typed < 0n) return { ...base, state: "invalid" };
  if (typed === 0n) return { ...base, state: "empty" };
  if (typed > entry.availableRaw) return { ...base, state: "too_much" };
  // Max on CONVERT takes all of the token even under the minimum (a small holding must not be stranded); Max on Add
  // is held to the minimum like a typed amount.
  if (maxPicked && entry.kind === "convert") return { ...base, state: "ok", amountRaw: typed };
  if (typed < lstMinRaw(entry)) return { ...base, state: "below_min" };
  return { ...base, state: "ok", amountRaw: typed };
}

/** What Max writes into the field: the exact available amount, as a plain decimal. */
export const lstMaxInput = (entry: LstSwapEntry): string => lamportsToSolInput(entry.availableRaw);

/**
 * PURE. The swap to compare and confirm: SOL → token for Add, token → SOL for Convert, exact-in, single leg, in the
 * swap flow's own categories (`lst_add` / `lst_convert`).
 */
export function buildLstSwapLeg(args: { entry: LstSwapEntry; amountRaw: bigint; rowId: string; nowIso: string; suggestionId?: string }): SwapActionContext {
  const token: SwapAsset = { symbol: args.entry.token.symbol, mint: args.entry.token.mint, decimals: 9 };
  const add = args.entry.kind === "add";
  const input = add ? SWAP_WSOL : token;
  const output = add ? token : SWAP_WSOL;
  const actionId = `${add ? "lst-add" : "lst-convert"}:${args.rowId}:${args.amountRaw.toString()}`;
  return {
    actionId,
    suggestionId: args.suggestionId ?? actionId,
    suggestionCategory: add ? "lst_add" : "lst_convert",
    legId: `${actionId}:0`,
    legIndex: 0,
    totalLegs: 1,
    inputAsset: input,
    outputAsset: output,
    inputAmountRaw: args.amountRaw.toString(),
    inputAmountTokens: lamportsToSolInput(args.amountRaw),
    inputAmountUsd: args.entry.priceUsd != null ? (Number(args.amountRaw) / 1e9) * args.entry.priceUsd : null,
    sourceAvailability: "wallet_transferable",
    generatedAt: args.nowIso,
  };
}

/** Raw (9 decimals) as "1.2345" for the available line: rounded DOWN to 0.0001, never more than is there. */
export function formatLstAmount(raw: bigint): string {
  const tenThousandths = raw / 100_000n;
  const whole = (tenThousandths / 10_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${whole}.${(tenThousandths % 10_000n).toString().padStart(4, "0")}`;
}
