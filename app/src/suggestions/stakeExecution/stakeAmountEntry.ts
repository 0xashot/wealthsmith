/**
 * stakeAmountEntry — PURE. The amount a user types for Stake More on the Portfolio's native-stake row
 * (Ashot, 2026-12-05: "the same as Kamino" — ⋮ menu, typed amount, Max, straight to the wallet).
 *
 * This REVERSES the 2026-11-30 "nothing is typed" rule for Stake More only. Unstake keeps its picker of whole stakes
 * (Ashot, 2026-12-05: "keep my picker"); a stake started from a suggestion still takes the suggestion's amount.
 *
 * THE RULES (Ashot, 2026-12-05), all in lamports and integer math:
 *   - The field takes a plain decimal of SOL: digits and one point, at most 9 decimals.
 *   - At least 1 SOL — Solana's minimum delegation (NATIVE_STAKE_MIN_DELEGATION_LAMPORTS).
 *   - Max = the wallet's SOL less the 0.1 SOL reserve the app always keeps for fees (SOL_FEE_RESERVE) and the new
 *     stake account's deposit (its rent, returned when it is withdrawn), rounded DOWN to 0.0001 SOL. More than that:
 *     "Not Enough SOL" — the reserve is never staked.
 *   - When Max is under 1 SOL, Stake More is shown disabled, and hovering it says why (stakeMoreUnavailable).
 */
import { NATIVE_STAKE_MIN_DELEGATION_LAMPORTS } from "./nativeStakeVerification";
import type { WalletPosition } from "../../wallet/walletPosition";

export const LAMPORTS_PER_SOL = 1_000_000_000n;
/** The SOL the app always leaves in the wallet for fees (engineThresholds SOL_FEE_RESERVE = 0.1). */
export const STAKE_ENTRY_FEE_RESERVE_LAMPORTS = 100_000_000n;
/**
 * A new stake account's rent as last measured on mainnet (2026-12-05, 200 bytes: 1,666,240 lamports) — used only
 * to say what Max can be before anything is prepared. The server re-reads the real figure for every plan.
 */
export const STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS = 1_666_240n;
/* ------------------------------------------------------------------ *
 * The field
 * ------------------------------------------------------------------ */

/** What the field keeps of a keystroke or a paste: digits and ONE decimal point, at most 9 decimals. */
export function sanitizeSolInput(text: string): string {
  const kept = text.replace(/[^0-9.]/g, "");
  const dot = kept.indexOf(".");
  if (dot < 0) return kept;
  return kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, "").slice(0, 9);
}

/** "1.5" → 1500000000n. null for an empty field (or a lone point); -1n for something that is not a SOL amount. */
export function parseSolInput(text: string): bigint | null {
  const t = text.replace(/,/g, "").trim();
  if (t === "" || t === ".") return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return -1n;
  const [whole, fraction = ""] = t.split(".");
  if (fraction.length > 9) return -1n;
  return BigInt(whole === "" ? "0" : whole) * LAMPORTS_PER_SOL + BigInt((fraction + "000000000").slice(0, 9));
}

/** 1500000000n → "1.5" — what Max writes into the field (no commas, no trailing zeros). */
export function lamportsToSolInput(lamports: bigint): string {
  const whole = lamports / LAMPORTS_PER_SOL;
  const fraction = (lamports % LAMPORTS_PER_SOL).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

/** Rounded DOWN to 0.0001 SOL — Max never writes nine decimals into the field, and never more than is there. */
export const floorToTenThousandthSol = (lamports: bigint): bigint => (lamports / 100_000n) * 100_000n;

/* ------------------------------------------------------------------ *
 * The amount screen
 * ------------------------------------------------------------------ */

/** What the amount screen is given about the wallet. */
export interface StakeAmountEntry {
  /** The wallet's SOL, in lamports. */
  walletLamports: string;
  /** The validator's live APY (percent) — the estimated earnings. null when not known. */
  apyPct?: number | null;
  /** SOL's live price, for the dollar line under the field. null → no dollar line. */
  priceUsd?: number | null;
  /** REVIEW SURFACES ONLY: what the field holds when the screen opens. */
  initialText?: string;
}

export type StakeAmountState = "empty" | "invalid" | "below_min" | "too_much" | "ok";

export interface StakeAmountAssessment {
  state: StakeAmountState;
  /** What the request asks for, in lamports. null unless `ok`. */
  amountLamports: string | null;
  /** The typed amount in lamports, when it parses — for the dollar line. */
  typedLamports: bigint | null;
  /** What stays in the wallet afterwards, the reserve included (lamports). */
  staysInWalletLamports?: string;
  /** Estimated yearly earnings in USD at the live APY and price — null without either. */
  estYearlyUsd: number | null;
}

const isLamports = (s: string | null | undefined): s is string => typeof s === "string" && /^(0|[1-9][0-9]*)$/.test(s);

/** The most that can be staked (Max): the wallet's SOL less the fee reserve and the new account's deposit. */
export function stakeEntryAvailableLamports(entry: Pick<StakeAmountEntry, "walletLamports">): bigint {
  const wallet = isLamports(entry.walletLamports) ? BigInt(entry.walletLamports) : 0n;
  const spare = wallet - STAKE_ENTRY_FEE_RESERVE_LAMPORTS - STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS;
  return spare > 0n ? floorToTenThousandthSol(spare) : 0n;
}

/**
 * Why Stake More cannot be used, or null when it can. Ashot, 2026-12-05: a disabled Stake More says why on hover.
 * `walletLamports`: the wallet's SOL; `neededLamports`: what the wallet must hold for Max to reach 1 SOL (the
 * minimum, the 0.1 SOL reserve and the new account's deposit).
 */
export function stakeMoreUnavailable(walletLamports: bigint): { walletLamports: bigint; neededLamports: bigint } | null {
  if (stakeEntryAvailableLamports({ walletLamports: walletLamports.toString() }) >= NATIVE_STAKE_MIN_DELEGATION_LAMPORTS) return null;
  return { walletLamports, neededLamports: NATIVE_STAKE_MIN_DELEGATION_LAMPORTS + STAKE_ENTRY_FEE_RESERVE_LAMPORTS + STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS };
}

/**
 * PURE. What the typed text (or Max) asks for, and everything the screen says about it.
 * `maxPicked`: the user pressed Max and has not edited the field since.
 */
export function assessStakeAmount(entry: StakeAmountEntry, text: string, maxPicked: boolean): StakeAmountAssessment {
  const available = stakeEntryAvailableLamports(entry);
  const typed = maxPicked ? available : parseSolInput(text);
  const base: StakeAmountAssessment = { state: "empty", amountLamports: null, typedLamports: typed != null && typed >= 0n ? typed : null, estYearlyUsd: null };
  if (typed == null) return base;
  if (typed < 0n) return { ...base, state: "invalid" };
  if (typed === 0n) return base;
  if (typed > available) return { ...base, state: "too_much" };
  if (typed < NATIVE_STAKE_MIN_DELEGATION_LAMPORTS) return { ...base, state: "below_min" };
  const wallet = isLamports(entry.walletLamports) ? BigInt(entry.walletLamports) : 0n;
  const apy = typeof entry.apyPct === "number" && Number.isFinite(entry.apyPct) && entry.apyPct > 0 ? entry.apyPct : null;
  const price = typeof entry.priceUsd === "number" && Number.isFinite(entry.priceUsd) && entry.priceUsd > 0 ? entry.priceUsd : null;
  return {
    ...base,
    state: "ok",
    amountLamports: typed.toString(),
    staysInWalletLamports: (wallet - typed - STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS).toString(),
    estYearlyUsd: apy != null && price != null ? (Number(typed) / 1e9) * price * (apy / 100) : null,
  };
}

/** The wallet's own SOL: the native balance row of the wallet read, in lamports (0 when there is none). */
export function walletSolLamportsOf(positions: readonly WalletPosition[]): { lamports: bigint; priceUsd: number | null } {
  for (const p of positions) {
    if (p.type !== "native") continue;
    try { return { lamports: BigInt(p.amount), priceUsd: typeof p.priceUsd === "number" && p.priceUsd > 0 ? p.priceUsd : null }; } catch { /* malformed → none */ }
  }
  return { lamports: 0n, priceUsd: null };
}
