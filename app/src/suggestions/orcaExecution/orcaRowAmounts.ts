/**
 * orcaRowAmounts — what the BROWSER needs from an Orca row before a plan exists, PURE (2026-12-15).
 *
 *   orcaWithdrawEstimate    what a share returns by the ROW's own figures (tokens + unclaimed fees, dollars when priced).
 *   orcaWithdrawUsdRange / orcaWithdrawUsdToBps  the Withdraw field in dollars: its range, and the share a typed amount asks for.
 *   orcaRowWithdrawQuote    the same in base units from the row's `orcaPosition` (liquidity, range, price as last read).
 *   orcaRowAddQuote         an Add from ONE typed amount or Max, from the row's `orcaPosition` — the dialog's instant
 *                           figure, including the one-sided case outside the range. The plan says exactly.
 *   orcaAddLimits           SPARE FUNDS ONLY — Meteora Add's rule, reused unchanged.
 *   orcaActionBlockedReason why a row's Withdraw / Add are greyed: locked or bundled.
 */
import type { WalletPosition } from "../../wallet/walletPosition";
import { meteoraAddLimits } from "../meteoraExecution/meteoraAddApi";
import { ORCA_WITHDRAW_ALL_BPS } from "./orcaContracts";
import { orcaAddQuote, orcaWithdrawQuote, type OrcaAddQuoteResult, type OrcaWithdrawQuote } from "./orcaAmounts";

/**
 * PURE. What the row's own figures say `bps` of the position returns, per token, and in dollars when every token is
 * priced. The unclaimed fees come along at EVERY share (an Orca withdrawal always collects them — unlike Meteora,
 * where only 100% does). An estimate: the review shows what the plan pays exactly.
 */
export function orcaWithdrawEstimate(row: Pick<WalletPosition, "legs" | "feesEarned" | "valueUsd">, bps: number): { legs: Array<{ mint: string; uiAmount: number; feeUiAmount: number }>; valueUsd: number | null } {
  const share = Math.min(Math.max(bps, 0), ORCA_WITHDRAW_ALL_BPS) / ORCA_WITHDRAW_ALL_BPS;
  const legs = (row.legs ?? []).map((l) => {
    const fee = row.feesEarned?.legs.find((f) => f.mint === l.mint)?.uiAmount ?? 0;
    return { mint: l.mint, uiAmount: l.uiAmount * share + fee, feeUiAmount: fee };
  });
  const base = typeof row.valueUsd === "number" ? row.valueUsd * share : null;
  const fees = row.feesEarned ? row.feesEarned.valueUsd : 0;
  return { legs, valueUsd: base != null && fees != null ? base + fees : null };
}

/**
 * PURE (2026-12-15, the owner: the Withdraw field is in DOLLARS — Max shows the whole value, not "100%"). The dollar
 * range of a withdrawal by the row's own figures, and the share a typed dollar amount asks for. The unclaimed fees
 * come with EVERY withdrawal, so the smallest withdrawal is the fees plus one basis point of the position, and the
 * largest — Max, which closes it — is the position plus the fees. Null when the row has no dollar value (the dialog
 * falls back to the percentage).
 */
export function orcaWithdrawUsdRange(row: Pick<WalletPosition, "feesEarned" | "valueUsd">): { minUsd: number; maxUsd: number; positionUsd: number; feesUsd: number } | null {
  const positionUsd = row.valueUsd;
  const feesUsd = row.feesEarned ? row.feesEarned.valueUsd : 0;
  if (typeof positionUsd !== "number" || !Number.isFinite(positionUsd) || positionUsd <= 0 || feesUsd == null || !Number.isFinite(feesUsd) || feesUsd < 0) return null;
  const cents = (n: number) => Math.round(n * 100) / 100;
  return { minUsd: Math.ceil((feesUsd + positionUsd / ORCA_WITHDRAW_ALL_BPS) * 100) / 100, maxUsd: cents(positionUsd + feesUsd), positionUsd, feesUsd };
}

/**
 * PURE. The share (basis points) a typed dollar amount asks for: the whole value, to the cent, is Max (10,000 — it
 * closes the position); anything else is the part of the position that, with the fees, makes that amount, rounded to
 * the nearest basis point and kept below Max. Null outside the range above (the dialog says the range).
 */
export function orcaWithdrawUsdToBps(usd: number, range: NonNullable<ReturnType<typeof orcaWithdrawUsdRange>>): number | null {
  if (!Number.isFinite(usd) || usd < range.minUsd || usd > range.maxUsd) return null;
  if (Math.round(usd * 100) === Math.round(range.maxUsd * 100)) return ORCA_WITHDRAW_ALL_BPS;
  const bps = Math.round(((usd - range.feesUsd) / range.positionUsd) * ORCA_WITHDRAW_ALL_BPS);
  return Math.min(Math.max(bps, 1), ORCA_WITHDRAW_ALL_BPS - 1);
}

type OrcaIdentity = NonNullable<WalletPosition["orcaPosition"]>;

const rawOrNull = (s: string): bigint | null => (/^[0-9]{1,40}$/.test(s) ? BigInt(s) : null);

/**
 * PURE. An Add's amounts from a row's own `orcaPosition` (the pool price as last read) — what the dialog shows while
 * a field is typed in. The server quotes again from the chain; the plan's figures are the ones that count.
 */
export function orcaRowAddQuote(identity: OrcaIdentity, input: { side: "a" | "b"; raw: string } | { max: true }, limits: { a: string; b: string }): OrcaAddQuoteResult {
  const sqrtPrice = rawOrNull(identity.sqrtPrice);
  const a = rawOrNull(limits.a);
  const b = rawOrNull(limits.b);
  const typed = "max" in input ? null : rawOrNull(input.raw);
  if (sqrtPrice == null || a == null || b == null || (!("max" in input) && typed == null)) return { ok: false, error: "invalid_position" };
  return orcaAddQuote({
    sqrtPrice, tickLower: identity.tickLower, tickUpper: identity.tickUpper,
    input: "max" in input ? { max: true } : { side: input.side, raw: typed as bigint },
    limits: { a, b },
  });
}

/** PURE. What `bps` of a row's position pays per token (base units) at the price last read, fees not included. */
export function orcaRowWithdrawQuote(identity: OrcaIdentity, bps: number): OrcaWithdrawQuote | null {
  const sqrtPrice = rawOrNull(identity.sqrtPrice);
  const liquidity = rawOrNull(identity.liquidity);
  if (sqrtPrice == null || liquidity == null) return null;
  return orcaWithdrawQuote({ liquidity, sqrtPrice, tickLower: identity.tickLower, tickUpper: identity.tickUpper }, bps);
}

/**
 * PURE. The most each side may put in — SPARE FUNDS ONLY, exactly Meteora Add's rule (meteoraAddLimits): USDC above
 * the Safety Buffer (none when the buffer can't be sized), SOL less the 0.1 SOL fee reserve, any other token its
 * wallet balance. `mints` are the row's two tokens in the pool's order (A, B).
 */
export function orcaAddLimits(mints: readonly [string, string], positions: readonly WalletPosition[], aboveBufferRaw: string | null): { a: string; b: string } {
  return meteoraAddLimits(mints, positions, aboveBufferRaw);
}

export type OrcaBlockedReason = "locked" | "bundled";

/**
 * PURE. Why a row's Withdraw and Add are greyed (Manage stays): a LOCKED position cannot be withdrawn from and a
 * BUNDLED one is held and closed differently — both are done on Orca's own site. Null: the actions are offered.
 */
export function orcaActionBlockedReason(identity: Pick<OrcaIdentity, "locked" | "bundled"> | null | undefined): OrcaBlockedReason | null {
  if (identity == null) return null;
  if (identity.bundled) return "bundled";
  if (identity.locked) return "locked";
  return null;
}
