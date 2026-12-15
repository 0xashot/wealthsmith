/**
 * lpFeesEarned — "Fees earned" on a Meteora LP row, in place of an APY (2026-12-11).
 *
 * Ashot's decision (meteoraExecutionDecision): an LP position has no steady APY — Meteora's API reaches back only 24
 * hours and its "APY" compounds a single day of fees — so its row shows the fees the position has earned and not yet
 * claimed, read on chain by the reader (DLMM: each position's feeX / feeY; DAMM v2: the SDK's unclaimed LP fee). DAMM v1
 * adds its fees into the position itself, so it has none to show.
 *
 * AMENDED 2026-12-15 (orcaExecutionDecision): an Orca Whirlpool row carries the same figure — the fees the position
 * could collect now, from the pool's and its bound ticks' fee growth (orcaWhirlpools.orcaUnclaimedFees).
 *
 * PURE. The dollar value comes from the same sourced prices as the row's legs; any unpriced fee token → no value
 * (never a partial sum).
 */
import type { WalletPosition } from "./walletPosition";

/** PURE. The row with its fees' dollar value filled in, when every fee token is priced. */
export function priceFeesEarned(p: WalletPosition, prices: Map<string, { priceUsd: number }>): WalletPosition {
  const fees = p.feesEarned;
  if (!fees) return p;
  let total = 0;
  for (const leg of fees.legs) {
    if (!(leg.uiAmount > 0)) continue; // nothing earned in this token: no price needed
    const pi = prices.get(leg.mint);
    if (!pi) return { ...p, feesEarned: { ...fees, valueUsd: null } };
    total += pi.priceUsd * leg.uiAmount;
  }
  return { ...p, feesEarned: { ...fees, valueUsd: total } };
}

/** PURE. Two-sided raw fee amounts → the fee legs (decimal amounts). */
export function feeLegs(a: { mint: string; raw: number; decimals: number }, b: { mint: string; raw: number; decimals: number }): NonNullable<WalletPosition["feesEarned"]> {
  return {
    legs: [
      { mint: a.mint, uiAmount: a.raw / 10 ** a.decimals },
      { mint: b.mint, uiAmount: b.raw / 10 ** b.decimals },
    ],
    valueUsd: null,
  };
}
