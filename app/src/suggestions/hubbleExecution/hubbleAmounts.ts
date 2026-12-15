/**
 * hubbleAmounts — PURE amount rules of the Hubble exit lane (2026-12-15). Shared by the server's builder, the row's
 * Repay / Withdraw and the exit card, so what a screen offers is what the server builds.
 *
 *   - REPAY MAX = the debt plus a small buffer (0.1%, at least 0.01 USDH): the debt grows every hour (the stability
 *     fee) between reading and landing, and the program takes at most the actual debt, so a little extra never costs
 *     anything — the unused USDH stays in the wallet. A repay is never more than this.
 *   - FUNDING: USDH the wallet holds first; any shortfall is converted from its USDC through Hubble's PSM, 1:1 less the
 *     PSM's mint fee (read live; 0 when measured 2026-12-15), in the same transaction. Not enough USDH + USDC → no plan
 *     (the screen keeps Repay visible and greys its Approve with the reason). A PSM switched off, or without the room
 *     to take the USDC, → no conversion.
 *   - WITHDRAW (v1) takes everything, and only when nothing is owed — everything but IGNORABLE DUST (below): the
 *     few thousandths of FTT / SRM / Sollet BTC that old liquidations spread into many loans stay in Hubble, as the
 *     row already leaves them out of its value (wallet/hubble.ts HUBBLE_IGNORABLE_DUST). Harmless, and it keeps one
 *     unpriceable crumb from failing a whole withdrawal (review finding 2, 2026-12-15).
 *   - THE PSM FEE IS BOUNDED HERE, not taken from the server: a conversion never carries more USDC than the repay at
 *     HUBBLE_MAX_PSM_FEE_BPS would (review finding 1, 2026-12-15). A PSM charging more → no conversion.
 */
import type { HubbleLoanIdentity } from "../../wallet/walletPosition";

/** The repay buffer: 0.1% of the debt… */
export const HUBBLE_REPAY_BUFFER_BPS = 10n;
/** …but at least 0.01 USDH (base units, 6 decimals). */
export const HUBBLE_REPAY_BUFFER_MIN_RAW = 10_000n;

/**
 * The highest PSM mint fee a plan may pay (basis points): 1%. Measured 0 on 2026-12-15. The rules bound every
 * conversion by it (hubbleVerification), independently of the fee the server reports.
 */
export const HUBBLE_MAX_PSM_FEE_BPS = 100;

/**
 * Ignorable dust, in base units, per collateral mint — HUBBLE_IGNORABLE_DUST (wallet/hubble.ts, whole tokens) at these
 * tokens' 6 decimals. Kept here so the server never loads the reader (it imports Hubble's SDK); the fixtures hold the
 * two equal (HBX-3). Below these amounts a token stays in the loan on Withdraw / Close.
 */
export const HUBBLE_WITHDRAW_DUST_RAW: Readonly<Record<string, bigint>> = {
  AGFEad2et2ZJif9jaGpdMixQqvW5i81aBdvKe7PHNfz3: 50_000n, // FTT (Sollet), 6 decimals: 0.05
  SRMuApVNdxXokk5GT7XD5cUUgXMBCoAz2LHeuAoKWRt: 50_000n, // SRM, 6 decimals: 0.05
  "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E": 10n, // BTC (Sollet), 6 decimals: 0.00001
};

/** PURE. A collateral amount Withdraw / Close leaves in the loan: nothing, or ignorable dust of a known dust token. */
export function hubbleIsCollateralDust(mint: string | null, raw: bigint): boolean {
  if (raw <= 0n) return true;
  const dust = mint == null ? undefined : HUBBLE_WITHDRAW_DUST_RAW[mint];
  return dust != null && raw < dust;
}

/** PURE. The collateral a Withdraw / Close takes: every token with something in it, ignorable dust left out. */
export function hubbleWithdrawableCollateral<T extends { mint: string | null; raw: string }>(collateral: readonly T[]): T[] {
  return collateral.filter((c) => /^[0-9]+$/.test(c.raw) && !hubbleIsCollateralDust(c.mint, BigInt(c.raw)));
}

/** PURE. The most a repay asks for: the debt plus the buffer. 0 when nothing is owed. */
export function hubbleRepayMaxRaw(debtRaw: bigint): bigint {
  if (debtRaw <= 0n) return 0n;
  const pct = (debtRaw * HUBBLE_REPAY_BUFFER_BPS + 9_999n) / 10_000n;
  return debtRaw + (pct > HUBBLE_REPAY_BUFFER_MIN_RAW ? pct : HUBBLE_REPAY_BUFFER_MIN_RAW);
}

/**
 * PURE. The USDC a PSM conversion takes to give `usdhRaw` USDH, at `mintFeeBps`: rounded up, plus one base unit when
 * there is a fee (so rounding on the program's side can never leave the repay a unit short). Null when the fee is
 * not a sane number (≥ 100%).
 */
export function hubblePsmUsdcInRaw(usdhRaw: bigint, mintFeeBps: number): { usdcInRaw: bigint; feeRaw: bigint } | null {
  if (!Number.isInteger(mintFeeBps) || mintFeeBps < 0 || mintFeeBps >= 10_000) return null;
  if (usdhRaw <= 0n) return { usdcInRaw: 0n, feeRaw: 0n };
  const bps = BigInt(mintFeeBps);
  const usdcInRaw = bps === 0n ? usdhRaw : (usdhRaw * 10_000n + (10_000n - bps) - 1n) / (10_000n - bps) + 1n;
  return { usdcInRaw, feeRaw: usdcInRaw - usdhRaw };
}

/** What the PSM allows right now, as read from the chain — or "unknown" on a screen that has not asked the server. */
export type HubblePsmState = { mintFeeBps: number; capacityLeftRaw: bigint; blocked: boolean } | "unknown";

export type HubbleRepayFundingFailure =
  /** Nothing is owed: there is nothing to repay. */
  | "nothing_owed"
  /** The amount is not a positive number of base units. */
  | "invalid_amount"
  /** USDH + USDC together do not cover it. */
  | "not_enough_funds"
  /** The wallet's USDH falls short and the PSM is switched off (or its fee could not be read). */
  | "conversion_unavailable"
  /** The PSM has no room for this much USDC. */
  | "conversion_capacity";

export type HubbleRepayFunding =
  | {
      ok: true;
      /** What the repay instruction carries: min(asked, debt + buffer). */
      repayRaw: bigint;
      /** Of it, the USDH the wallet already holds… */
      fromUsdhRaw: bigint;
      /** …and the USDH converted from USDC (0 when none). */
      convertRaw: bigint;
      /** The USDC the conversion takes (its fee included) and the fee alone. */
      usdcInRaw: bigint;
      psmFeeRaw: bigint;
    }
  | { ok: false; reason: HubbleRepayFundingFailure };

/** PURE. How a repay of `amountRaw` is paid for. `psm: "unknown"` (a screen before the server answers) assumes no fee and room. */
export function planHubbleRepay(input: { debtRaw: bigint; amountRaw: bigint; usdhHeldRaw: bigint; usdcHeldRaw: bigint; psm: HubblePsmState }): HubbleRepayFunding {
  const { debtRaw, amountRaw, usdhHeldRaw, usdcHeldRaw, psm } = input;
  if (debtRaw <= 0n) return { ok: false, reason: "nothing_owed" };
  if (amountRaw <= 0n) return { ok: false, reason: "invalid_amount" };
  const max = hubbleRepayMaxRaw(debtRaw);
  const repayRaw = amountRaw < max ? amountRaw : max;
  const usdh = usdhHeldRaw > 0n ? usdhHeldRaw : 0n;
  const usdc = usdcHeldRaw > 0n ? usdcHeldRaw : 0n;
  if (usdh >= repayRaw) return { ok: true, repayRaw, fromUsdhRaw: repayRaw, convertRaw: 0n, usdcInRaw: 0n, psmFeeRaw: 0n };
  const convertRaw = repayRaw - usdh;
  if (usdh + usdc < repayRaw) return { ok: false, reason: "not_enough_funds" };
  const known = psm === "unknown" ? { mintFeeBps: 0, capacityLeftRaw: convertRaw * 2n, blocked: false } : psm;
  if (known.blocked || known.mintFeeBps > HUBBLE_MAX_PSM_FEE_BPS) return { ok: false, reason: "conversion_unavailable" };
  const conversion = hubblePsmUsdcInRaw(convertRaw, known.mintFeeBps);
  if (conversion == null) return { ok: false, reason: "conversion_unavailable" };
  if (conversion.usdcInRaw > usdc) return { ok: false, reason: "not_enough_funds" };
  if (conversion.usdcInRaw > known.capacityLeftRaw) return { ok: false, reason: "conversion_capacity" };
  return { ok: true, repayRaw, fromUsdhRaw: usdh, convertRaw, usdcInRaw: conversion.usdcInRaw, psmFeeRaw: conversion.feeRaw };
}

export type HubbleWithdrawState =
  | { allowed: true }
  /** "has_debt": repay first (the item stays visible, greyed, with the reason); "no_collateral": nothing to take. */
  | { allowed: false; reason: "has_debt" | "no_collateral" };

/** PURE. Whether v1's Withdraw (everything) is allowed on this loan: only when nothing is owed and something (not dust) is held. */
export function hubbleWithdrawState(loan: Pick<HubbleLoanIdentity, "debtRaw" | "collateral">): HubbleWithdrawState {
  if (!/^[0-9]+$/.test(loan.debtRaw) || BigInt(loan.debtRaw) > 0n) return { allowed: false, reason: "has_debt" };
  if (hubbleWithdrawableCollateral(loan.collateral).length === 0) return { allowed: false, reason: "no_collateral" };
  return { allowed: true };
}
