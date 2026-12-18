/**
 * stsolBackingGap — PURE. How far below Lido's own backing an stSOL sale lands (the stSOL exit, 2026-12-18).
 *
 * OWNER DECISION (Ashot, 2026-12-18, in chat: "yes" to items 1–3 and the operator alert):
 *   1. SHOW THE GAP — on the exit card (its text and a "Below Lido's backing" figure) and as one row of the swap review,
 *      stSOL only, worded as a fact about the market, not a second cost. Both live; the backing is read on the SERVER
 *      (production browsers have no RPC). A failed read hides the figure and the row — never an old number — and the card
 *      text drops its percentage.
 *   2. Keep stays an offered choice through the wording only: the card's rank is unchanged (2026-12-11 "exit card can be
 *      the top pick").
 *   3. A too-large Convert of stSOL is refused with its own sentence, never "try again later" (approvedCopy,
 *      stsolTooCostlyBody; AMENDED 2026-12-18: the endings "Try a smaller amount." / "Convert part of it…" were removed).
 *   Never promise SOL back from Lido, never say "wait for Lido": withdrawals fail today (the 1 SOL split minimum against
 *   0.951 SOL withdrawable, read 2026-12-18), so the backing is only what the market sells below.
 *
 * THE FIGURES.
 *   backing  Lido's state account's exchange rate, sol_balance / st_sol_supply (1.29628 on 2026-12-18, computed in epoch
 *            1109), decoded here from the first 90 bytes; read by the server's market-data service.
 *   card     the market's SOL per stSOL from the wallet read's own prices (stSOL ÷ SOL — the prices the Portfolio values
 *            them at), against the backing. The engine fetches nothing, so it has no quote of the holding.
 *   review   the swap's own quote: the SOL it expects to deliver against the backing of what is sold.
 *   The gap is shown as a whole percent ("about 14%"), and only from 1%: under that there is nothing to tell — and the
 *   card then drops its comparison too (stsolCardGap's `pct: null`), since "for less SOL than backs your stSOL" would not
 *   hold if the market ever reached the backing (review 2026-12-18).
 */
import { LIDO_BACKING_SANITY_RANGE, type LidoBackingFigure } from "./marketData/marketDataContracts";

export const STSOL_MINT = "7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj";
export const STSOL_SOL_MINT = "So11111111111111111111111111111111111111112";
/** Lido on Solana (Solido): the program and its one instance (state) account. */
export const LIDO_SOLIDO_PROGRAM_ID = "CrX7kMhLC3cSsXJdT7JDgqrRVWGnUpX3gfEfxxU2NVLi";
export const LIDO_STATE_ACCOUNT = "49Yi1TKkNyYjPAFdR9LBvoHcUjuPX4Df5T5yv39w2XTn";
/**
 * The state account's layout, as deployed (read 2026-12-18): account_type u8 (1), lido_version u8 (1), manager (32),
 * st_sol_mint (32) at 34, exchange_rate at 66 = computed_in_epoch u64, st_sol_supply u64, sol_balance u64 (little-endian).
 */
export const LIDO_STATE_READ_BYTES = 90;
const MINT_OFFSET = 34;
const RATE_OFFSET = 66;

export interface LidoExchangeRate { computedInEpoch: number; stSolSupplyLamports: bigint; solBalanceLamports: bigint; solPerStSol: number }

/**
 * PURE. Lido's exchange rate from its state account, or null when the account is not the one we expect: another owner,
 * too short, not a Lido instance, a different stSOL mint, an empty supply, or a rate outside the sanity range.
 * `stSolMintBytes`: STSOL_MINT's 32 bytes (the caller decodes it; this module stays free of web3).
 */
export function decodeLidoExchangeRate(account: { owner: string; data: Uint8Array }, stSolMintBytes: Uint8Array): LidoExchangeRate | null {
  const { owner, data } = account;
  if (owner !== LIDO_SOLIDO_PROGRAM_ID || data.length < LIDO_STATE_READ_BYTES || stSolMintBytes.length !== 32) return null;
  if (data[0] !== 1 || data[1] !== 1) return null;
  for (let i = 0; i < 32; i++) if (data[MINT_OFFSET + i] !== stSolMintBytes[i]) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const epoch = view.getBigUint64(RATE_OFFSET, true);
  const supply = view.getBigUint64(RATE_OFFSET + 8, true);
  const sol = view.getBigUint64(RATE_OFFSET + 16, true);
  if (supply <= 0n || sol <= 0n || epoch > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const solPerStSol = Number(sol) / Number(supply);
  if (!Number.isFinite(solPerStSol) || solPerStSol < LIDO_BACKING_SANITY_RANGE.min || solPerStSol > LIDO_BACKING_SANITY_RANGE.max) return null;
  return { computedInEpoch: Number(epoch), stSolSupplyLamports: supply, solBalanceLamports: sol, solPerStSol };
}

const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** PURE. The gap as a whole percent, or null under 1% (or without both figures). */
export function backingGapPct(marketSolPerStSol: number | null | undefined, backing: LidoBackingFigure | null | undefined): number | null {
  if (!positive(marketSolPerStSol) || !backing || !positive(backing.solPerStSol)) return null;
  const pct = Math.round((1 - marketSolPerStSol / backing.solPerStSol) * 100);
  return pct >= 1 ? pct : null;
}

/**
 * The card's measurement. `pct` null: both figures were read, but the market is under 1% below the backing — or at or
 * above it — so there is no gap to tell, and the card must not say a sale gets less SOL than backs it (review 2026-12-18).
 */
export interface StsolCardGap { pct: number | null; marketSolPerStSol: number; backingSolPerStSol: number }

/**
 * PURE. The card's gap: the wallet read's stSOL and SOL prices against the backing. null → not measured (no backing, or a
 * price missing): no figure, no percentage. A measurement with `pct: null` → no figure and no comparison at all.
 */
export function stsolCardGap(stSolPriceUsd: number | null | undefined, solPriceUsd: number | null | undefined, backing: LidoBackingFigure | null | undefined): StsolCardGap | null {
  if (!positive(stSolPriceUsd) || !positive(solPriceUsd) || !backing || !positive(backing.solPerStSol)) return null;
  const market = stSolPriceUsd / solPriceUsd;
  return { pct: backingGapPct(market, backing), marketSolPerStSol: market, backingSolPerStSol: backing.solPerStSol };
}

export interface StsolReviewGap { pct: number; solLost: number }

/**
 * PURE. The swap review's row: only for stSOL → SOL, from the swap's own terms (what is sold and the SOL it expects to
 * deliver) against the backing of what is sold. null → no row.
 */
export function stsolReviewGap(
  terms: { inputMint: string; outputMint: string; inputAmountTokens: string; expectedOutputTokens: string } | null | undefined,
  backing: LidoBackingFigure | null | undefined,
): StsolReviewGap | null {
  if (!terms || !backing || terms.inputMint !== STSOL_MINT || terms.outputMint !== STSOL_SOL_MINT) return null;
  const sold = Number(terms.inputAmountTokens);
  const received = Number(terms.expectedOutputTokens);
  if (!positive(sold) || !positive(received)) return null;
  const pct = backingGapPct(received / sold, backing);
  if (pct == null) return null;
  return { pct, solLost: sold * backing.solPerStSol - received };
}

/** "0.18", "94", "134" — the SOL the review row names, to three significant figures. */
export const formatSolLost = (sol: number): string => sol.toLocaleString("en-US", { maximumSignificantDigits: 3 });
/** "1.2963" — the backing, to four decimals; "1.116" — the market, to three. */
export const formatBacking = (solPerStSol: number): string => solPerStSol.toFixed(4);
export const formatMarket = (solPerStSol: number): string => solPerStSol.toFixed(3);
