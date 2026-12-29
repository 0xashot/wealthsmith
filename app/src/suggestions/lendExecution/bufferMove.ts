/**
 * bufferMove — PURE. The in-app Safety Buffer "Move" (product decision 2026-12-16, directUsdcLendingBufferFullAmendment):
 * for a Medium, High or (since 2026-12-25) Very High profile whose buffer is short and whose USDC sits in a Kamino vault that has not passed WealthSmith's
 * vetting, the Safety Buffer card offers two steps, each approved in the wallet:
 *
 *   Step 1 — withdraw EVERYTHING from that vault (the existing Kamino Vault lane, amount "all").
 *   Step 2 — deposit into Kamino SOL/BTC lending (the existing Kamino lend lane) exactly the buffer GAP measured when the
 *            card was built (target − verified liquid coverage), capped at what step 1 actually returned to the wallet.
 *            Nothing else is deposited: the rest stays in the wallet as USDC above the buffer (Rebalance / plan cards).
 *
 * Fail-closed: anything missing → null, and the card stays the review-only card it was before. BigInt only; no Buffer.
 */
import type { WalletPosition } from "../../wallet/walletPosition";
import type { BufferPositionReview } from "../bufferPositionVetting";
import { capacityCoversAmount, toRuntimeMarketInput, type KlendDirectUsdcMarketSnapshot } from "../klendDirectUsdcMarketData";
import { mayLendingFillBufferGap } from "../directUsdcLendingBufferFullAmendment";
import { kaminoVaultRow, lendApyText, type BufferWithdrawSheet, type KaminoVaultRef, type RailLendReview } from "./lendReviewModels";
import { BUFFER_MOVE_CONTINUE_LABEL, BUFFER_MOVE_MODAL_TITLE, bufferCoverageOfTarget, bufferCoverageReached, kaminoVaultWithdrawDescription, kaminoVaultWithdrawTitle } from "../../state/approvedCopy";

/** What the card, its review and the two steps need. All amounts raw USDC (6 decimals). */
export interface BufferMoveAction {
  vault: KaminoVaultRef;
  /** The vault position's value as last read (kaminoVaultRow(...).withdrawableRaw) — what step 1 is expected to return. */
  vaultApproxRaw: string;
  /** The buffer gap measured when the card was built, rounded UP to the cent. At least 1 USDC. */
  gapRaw: string;
  /** What step 2 is expected to deposit: min(gap, vault), rounded down to the cent. Shown on the card and review. */
  plannedDepositRaw: string;
  /** vault − planned deposit: what is expected to stay in the wallet (≥ 0). */
  staysInWalletRaw: string;
  /** The trusted measured Kamino SOL/BTC rate (no in-app deposit without one — owner rule 2026-12-01). */
  measuredApyPct: number;
  /** The wallet read this was built from (ISO) — the rail's action stamp. */
  generatedAt: string;
}

/** LEND_WITHDRAW_ALL ("all"), written here so this engine module does not pull in the transaction decoder (BM-9 pins it). */
const WITHDRAW_ALL = "all";
const CENT = 10_000n;
const MIN_RAW = 1_000_000n;
const RAW = /^[1-9][0-9]*$/;

/** The gap in raw USDC, rounded UP to the cent (a cent short would leave the buffer a cent short). null below 1 USDC. */
export function bufferGapRaw(gapUsd: number | null | undefined): string | null {
  if (typeof gapUsd !== "number" || !Number.isFinite(gapUsd) || gapUsd <= 0) return null;
  const cents = BigInt(Math.ceil(Math.round(gapUsd * 1e6) / 1e4));
  const raw = cents * CENT;
  return raw >= MIN_RAW ? raw.toString() : null;
}

/**
 * THE CAP AFTER STEP 1. Step 2 deposits the gap, but never more than step 1 actually returned: min(gap, arrived), rounded
 * DOWN to the cent. Whatever arrived beyond the gap is never in the request — it stays in the wallet. null below 1 USDC
 * (nothing worth a transaction: the step-2 ending says the USDC is in the wallet).
 */
export function bufferMoveDepositRaw(a: { gapRaw: string; arrivedRaw: string | null | undefined }): string | null {
  if (!RAW.test(a.gapRaw) || a.arrivedRaw == null || !RAW.test(a.arrivedRaw)) return null;
  const gap = BigInt(a.gapRaw), arrived = BigInt(a.arrivedRaw);
  const raw = ((gap < arrived ? gap : arrived) / CENT) * CENT;
  return raw >= MIN_RAW ? raw.toString() : null;
}

/**
 * The move this Safety Buffer card can run in-app, or null (→ the review-only card). Every gate must hold:
 * a real wallet; a Medium, High or Very High profile under the 2026-12-16 and 2026-12-25 amendments; the review's position is a Kamino USDC vault row
 * with a value an in-app withdrawal can be asked for; a gap of at least 1 USDC; and a FRESH Kamino SOL/BTC read with
 * deposits on, no emergency, a trusted measured rate and capacity for the planned deposit.
 */
export function deriveBufferMoveAction(i: {
  dataMode: string;
  review: BufferPositionReview | null | undefined;
  positions: readonly WalletPosition[];
  gapUsd: number | null | undefined;
  userRiskProfileId: string | null | undefined;
  market: KlendDirectUsdcMarketSnapshot | null | undefined;
  generatedAt: string;
}): BufferMoveAction | null {
  if (i.dataMode !== "real_wallet" || !mayLendingFillBufferGap(i.userRiskProfileId) || i.review == null) return null;
  const position = i.positions.find((p) => p.id === i.review?.positionId);
  const row = position ? kaminoVaultRow(position) : null;
  if (row == null || row.withdrawableRaw == null || !RAW.test(row.withdrawableRaw)) return null;
  const gapRaw = bufferGapRaw(i.gapUsd);
  if (gapRaw == null) return null;
  const planned = bufferMoveDepositRaw({ gapRaw, arrivedRaw: row.withdrawableRaw });
  if (planned == null) return null;
  if (i.market == null) return null;
  const m = toRuntimeMarketInput(i.market);
  const rateTrusted = m.capacity.fresh && m.apy.reserveIdentityMatches && m.apy.measuredApyPct != null &&
    m.apy.fresh && m.apy.slotDurationFresh && m.apy.rateKind === "estimated_variable_apy";
  if (!rateTrusted || !m.availability.depositsAvailable || m.availability.emergencyModeActive) return null;
  if (!capacityCoversAmount(i.market, Number(BigInt(planned)) / 1e6)) return null;
  return {
    vault: row.vault,
    vaultApproxRaw: row.withdrawableRaw,
    gapRaw,
    plannedDepositRaw: planned,
    staysInWalletRaw: (BigInt(row.withdrawableRaw) - BigInt(planned)).toString(),
    measuredApyPct: m.apy.measuredApyPct as number,
    generatedAt: i.generatedAt,
  };
}

/**
 * WITHDRAW ONLY (owner decision 2026-12-17): a profile that may not lend (Low, Very Low, Very High, or none recognized)
 * takes everything out of the unvetted vault to the wallet, where it counts toward the buffer. One approval, no deposit.
 */
export interface BufferWithdrawAction {
  vault: KaminoVaultRef;
  /** What the confirm step shows (the review's cards). */
  sheet: BufferWithdrawSheet;
  /** The vault position's value as last read, raw USDC. */
  vaultApproxRaw: string;
  generatedAt: string;
}

/** The in-app withdrawal, or null: Demo, or no Kamino vault row with a value. The rail prefers the move when there is one. */
export function deriveBufferWithdrawAction(i: {
  dataMode: string;
  review: BufferPositionReview | null | undefined;
  positions: readonly WalletPosition[];
  userRiskProfileId: string | null | undefined;
  /** The buffer as this read measured it: verified value, target and months (null where unknown). */
  buffer?: { nowUsd: number | null; targetUsd: number | null; targetMonths: number | null };
  generatedAt: string;
}): BufferWithdrawAction | null {
  // Any profile (2026-12-17): Medium, High and Very High get it whenever the two-step move cannot run (no trusted rate, deposits off…).
  if (i.dataMode !== "real_wallet" || i.review == null) return null;
  const position = i.positions.find((p) => p.id === i.review?.positionId);
  const row = position ? kaminoVaultRow(position) : null;
  if (row == null || row.withdrawableRaw == null || !RAW.test(row.withdrawableRaw)) return null;
  const sheet: BufferWithdrawSheet = {
    approxRaw: row.withdrawableRaw,
    nowUsd: i.buffer?.nowUsd ?? null, targetUsd: i.buffer?.targetUsd ?? null, targetMonths: i.buffer?.targetMonths ?? null,
  };
  return { vault: row.vault, sheet, vaultApproxRaw: row.withdrawableRaw, generatedAt: i.generatedAt };
}

/** What the withdraw-only review's footer runs: the vault, everything. Nothing follows it. */
export function buildBufferWithdrawLendReview(id: string, w: BufferWithdrawAction): RailLendReview {
  return {
    id,
    venue: "kamino_vault",
    vault: w.vault,
    kind: "withdraw",
    title: kaminoVaultWithdrawTitle(w.vault.name),
    description: kaminoVaultWithdrawDescription(w.vault.name),
    amountRaw: WITHDRAW_ALL,
    approxAllRaw: w.vaultApproxRaw,
    apyText: null,
    keyFacts: [],
    bufferSheet: w.sheet,
    generatedAt: w.generatedAt,
  };
}

/** "1.5" from 1.5, "1" from 1.0, "0.4" from 0.4 — up to two decimals, none trailing. */
const months2 = (n: number): string => String(Number(n.toFixed(2)));

/**
 * "0.4/6 months" for a buffer of `bufferUsd` against its target — the owner's format (2026-12-17). null: no target.
 * AMENDED 2026-12-17 (owner, option A): at or above the target it reads "Target reached · 6 months" — "6/3 months" read
 * like a mistake.
 */
export function bufferCoverageText(bufferUsd: number, targetUsd: number | null, targetMonths: number | null): string | null {
  if (targetMonths == null || targetUsd == null || !(targetUsd > 0) || !Number.isFinite(bufferUsd)) return null;
  const months = (bufferUsd * targetMonths) / targetUsd;
  // Reached: the months it really covers, rounded DOWN (never more than it holds) and never under the target's own.
  if (bufferUsd >= targetUsd) return bufferCoverageReached(months2(Math.max(Math.floor(months * 100) / 100, targetMonths)));
  // A buffer still short of its target never reads as funded: rounded DOWN, so $59,950 of $60,000 is "5.99/6", not "6/6".
  const shown = Math.min(Math.floor(months * 100) / 100, targetMonths - 0.01);
  return bufferCoverageOfTarget(months2(shown), months2(targetMonths));
}

/** USD figures for the card (display only). */
export function bufferMoveUsd(m: BufferMoveAction): { vaultUsd: number; depositUsd: number; staysUsd: number } {
  const usd = (raw: string) => Number(BigInt(raw)) / 1e6;
  return { vaultUsd: usd(m.vaultApproxRaw), depositUsd: usd(m.plannedDepositRaw), staysUsd: usd(m.staysInWalletRaw) };
}

/** What the review's footer runs: step 1 (vault "all"), then — only after it landed — step 2 (`thenDeposit`). */
export function buildBufferMoveLendReview(id: string, m: BufferMoveAction): RailLendReview {
  return {
    id,
    venue: "kamino_vault",
    vault: m.vault,
    kind: "withdraw",
    title: BUFFER_MOVE_MODAL_TITLE,
    description: kaminoVaultWithdrawDescription(m.vault.name),
    amountRaw: WITHDRAW_ALL,
    approxAllRaw: m.vaultApproxRaw,
    apyText: null,
    keyFacts: [],
    continueLabel: BUFFER_MOVE_CONTINUE_LABEL,
    thenDeposit: { gapRaw: m.gapRaw, apyText: lendApyText(m.measuredApyPct) },
    generatedAt: m.generatedAt,
  };
}
