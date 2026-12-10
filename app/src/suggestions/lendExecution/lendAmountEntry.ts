/**
 * lendAmountEntry — PURE. The amount a user types for a Kamino USDC deposit or withdrawal started from the
 * Portfolio row (Ashot, 2026-12-04, after a Mobbin review of Kraken, Uniswap, Glow and Base).
 *
 * This REVERSES the 2026-11-30 "nothing is typed" rule for the Portfolio row only. A withdrawal started from
 * a suggestion (Rebalance) still takes exactly the amount the suggestion names; the deposit card still takes
 * the engine's amount.
 *
 * The rules, all in raw USDC (6 decimals) and integer math:
 *   - The field takes a plain decimal: digits, at most one point, at most 6 decimals; thousands commas are
 *     ignored. Anything else is "invalid".
 *   - Both directions need at least 1 USDC (the server's own minimum, LEND_MIN_AMOUNT_RAW).
 *   - DEPOSIT Max = all the USDC in the wallet (Ashot: "All wallet USDC + note"). The part of the amount that
 *     dips into the Safety Buffer is stated, and allowed.
 *   - WITHDRAW Max = the whole position, sent as "all" (accrued interest included). A typed amount that would
 *     leave less than 1 USDC behind is also "all" — asking for an exact balance would miss by the interest
 *     that accrues before the transaction runs and strand the rest. Taking everything closes the Kamino
 *     account and returns its rent; the screen says so in one line (Ashot: "Yes, one line").
 *   - More than there is: the button says so ("Not Enough USDC") instead of an error banner.
 */
import { LEND_WITHDRAW_MIN_RAW, type LendVenueId } from "./lendExecutionContracts";
import type { LendActionKind } from "./kaminoLendVerification";
import type { WalletPosition } from "../../wallet/walletPosition";

/** 1 USDC — the least either direction moves (the server's LEND_MIN_AMOUNT_RAW). */
export const LEND_ENTRY_MIN_RAW = 1_000_000n;

/** What the amount screen is given about the wallet. */
export interface LendAmountEntry {
  /**
   * Absent = Kamino. JUPITER LEND and the KAMINO VAULT differ in two ways: taking everything closes no Kamino account
   * (no "closes your account" note), and Max is usable even when the whole position is under 1 USDC — a small
   * position must not be stranded.
   */
  venue?: LendVenueId;
  kind: LendActionKind;
  /** Deposit: the wallet's USDC. Withdraw: what an in-app withdrawal can take from the position. Raw USDC. */
  availableRaw: string;
  /**
   * DEPOSIT: the wallet USDC above the Safety Buffer, raw — the engine's own figure. Anything typed beyond it
   * is Safety Buffer money, and the screen says how much. null when the buffer is not known: no note.
   */
  aboveBufferRaw?: string | null;
  /** The position's live APY (percent), as the Portfolio row shows it — null when not known. */
  apyPct?: number | null;
  /** USDC's live price, for the dollar line under the field — null when not known: no dollar line. */
  priceUsd?: number | null;
  /** REVIEW SURFACES ONLY: what the field holds when the screen opens. */
  initialText?: string;
}

export type LendAmountState = "empty" | "invalid" | "below_min" | "too_much" | "ok";

export interface LendAmountAssessment {
  state: LendAmountState;
  /** What the request asks for: raw USDC, or "all" for a withdrawal of everything. null unless `ok`. */
  amountRaw: string | null;
  /** With `amountRaw: "all"`: the position, shown as an approximation until the transaction is prepared. */
  approxAllRaw?: string;
  /** The typed amount in raw USDC, when it parses — for the dollar line under the field. */
  typedRaw: bigint | null;
  /** DEPOSIT: how much of the amount is Safety Buffer money (raw, > 0), and the USDC left in the wallet. */
  fromBufferRaw?: string;
  staysInWalletRaw?: string;
  /** WITHDRAW: what stays in Kamino (raw) — absent when everything is taken. */
  remainingRaw?: string;
  /** WITHDRAW of everything: the Kamino account closes and its rent comes back. */
  closesAccount: boolean;
  /** DEPOSIT: yearly earnings on the amount at the live APY and USDC price, in USD — null without either. */
  estYearlyUsd: number | null;
}

/**
 * What the field keeps of a keystroke or a paste (Ashot, 2026-12-04: "not allow to enter letters"): digits and ONE
 * decimal point, at most 6 decimals. Letters, spaces, signs and commas are dropped as they are typed, so
 * "1,234.5" pasted becomes "1234.5" and "12.5.1" becomes "12.51".
 */
export function sanitizeUsdcInput(text: string): string {
  const kept = text.replace(/[^0-9.]/g, "");
  const dot = kept.indexOf(".");
  if (dot < 0) return kept;
  return kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, "").slice(0, 6);
}

/** "1,234.5" → 1234500000n. null for an empty field; -1n for something that is not a USDC amount. */
export function parseUsdcInput(text: string): bigint | null {
  const t = text.replace(/,/g, "").trim();
  // A lone point is the start of an amount ("." on the way to ".5"), not a mistake.
  if (t === "" || t === ".") return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return -1n;
  const [whole, fraction = ""] = t.split(".");
  if (fraction.length > 6) return -1n;
  return BigInt(whole === "" ? "0" : whole) * 1_000_000n + BigInt((fraction + "000000").slice(0, 6));
}

/**
 * A balance for reading, to the cent and ROUNDED DOWN, grouped: 15496523861 → "15,496.52" (Ashot, 2026-12-04:
 * "Available: 15,496.52 USDC"). Never more than is there. The field itself still takes the exact amount (Max).
 */
export function formatUsdcCents(raw: string | bigint): string {
  const r = typeof raw === "bigint" ? raw : BigInt(raw);
  const cents = r / 10_000n;
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${whole}.${(cents % 100n).toString().padStart(2, "0")}`;
}

/** 1234500000n → "1234.5" — what Max writes into the field (no thousands commas, no trailing zeros). */
export function usdcRawToInput(raw: bigint): string {
  const whole = raw / 1_000_000n;
  const fraction = (raw % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

const isRaw = (s: string | null | undefined): s is string => typeof s === "string" && /^(0|[1-9][0-9]*)$/.test(s);

/**
 * PURE. What the typed text (or Max) asks for, and everything the screen says about it.
 * `maxPicked`: the user pressed Max and has not edited the field since.
 */
export function assessLendAmount(entry: LendAmountEntry, text: string, maxPicked: boolean): LendAmountAssessment {
  const available = isRaw(entry.availableRaw) ? BigInt(entry.availableRaw) : 0n;
  const typed = maxPicked ? available : parseUsdcInput(text);
  const base: LendAmountAssessment = { state: "empty", amountRaw: null, typedRaw: typed != null && typed >= 0n ? typed : null, closesAccount: false, estYearlyUsd: null };
  if (typed == null) return base;
  if (typed < 0n) return { ...base, state: "invalid" };
  if (typed === 0n) return { ...base, state: "empty" };
  if (typed > available) return { ...base, state: "too_much" };
  // A position the wallet merely holds (Jupiter Lend, the Kamino Vault) — not the Kamino lending account.
  const jupiter = entry.venue === "jupiter_lend" || entry.venue === "kamino_vault";
  // There, Max on a position under the minimum still withdraws all of it.
  if (jupiter && entry.kind === "withdraw" && maxPicked) return { ...base, state: "ok", amountRaw: "all", approxAllRaw: available.toString(), closesAccount: false };
  if (typed < LEND_ENTRY_MIN_RAW) return { ...base, state: "below_min" };

  if (entry.kind === "deposit") {
    const apy = typeof entry.apyPct === "number" && Number.isFinite(entry.apyPct) && entry.apyPct > 0 ? entry.apyPct : null;
    const price = typeof entry.priceUsd === "number" && Number.isFinite(entry.priceUsd) && entry.priceUsd > 0 ? entry.priceUsd : null;
    const above = isRaw(entry.aboveBufferRaw ?? null) ? BigInt(entry.aboveBufferRaw as string) : null;
    const fromBuffer = above != null && typed > above ? typed - above : 0n;
    return {
      ...base,
      state: "ok",
      amountRaw: typed.toString(),
      estYearlyUsd: apy != null && price != null ? (Number(typed) / 1_000_000) * price * (apy / 100) : null,
      // Both lines or neither — what stays in the wallet is only worth saying when buffer money goes in.
      ...(fromBuffer > 0n ? { fromBufferRaw: fromBuffer.toString(), staysInWalletRaw: (available - typed).toString() } : {}),
    };
  }

  // Withdraw. Everything — by Max, or by an amount that would leave less than the minimum behind.
  const remaining = available - typed;
  if (maxPicked || remaining < LEND_WITHDRAW_MIN_RAW) {
    return { ...base, state: "ok", amountRaw: "all", approxAllRaw: available.toString(), closesAccount: !jupiter };
  }
  return { ...base, state: "ok", amountRaw: typed.toString(), remainingRaw: remaining.toString() };
}

/**
 * The wallet's USDC above the Safety Buffer, from the engine's USD figure, in raw USDC: the same integer
 * math as the deposit card (proportional to the wallet's own USDC value), rounded DOWN to whole cents and
 * never more than the wallet holds. 0 is a real answer (all of it is buffer money); null = not known.
 */
export function aboveBufferRawFromUsd(a: { aboveBufferUsd: number | null; walletUsdcRaw: bigint | null; walletUsdcUsd: number }): string | null {
  if (a.aboveBufferUsd == null || !Number.isFinite(a.aboveBufferUsd) || a.walletUsdcRaw == null) return null;
  if (a.aboveBufferUsd <= 0 || a.walletUsdcRaw <= 0n) return "0";
  if (!(a.walletUsdcUsd > 0)) return null;
  const SCALE = 1_000_000;
  const numerator = BigInt(Math.floor(Math.min(a.aboveBufferUsd, a.walletUsdcUsd) * SCALE));
  const denominator = BigInt(Math.round(a.walletUsdcUsd * SCALE));
  if (denominator <= 0n) return null;
  const CENT = 10_000n;
  let raw = ((a.walletUsdcRaw * numerator) / denominator / CENT) * CENT;
  if (raw > a.walletUsdcRaw) raw = a.walletUsdcRaw;
  return raw.toString();
}

/** The canonical USDC mint — the only USDC a Kamino USDC deposit takes. */
const WALLET_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/**
 * The wallet's own USDC, raw: direct balances of the exact mint only (never a symbol match, never receipt
 * tokens) — the same rule as the deposit card. Also its live price, when the read priced it.
 */
export function walletUsdcOf(positions: readonly WalletPosition[]): { raw: bigint; priceUsd: number | null } {
  let raw = 0n;
  let priceUsd: number | null = null;
  for (const p of positions) {
    if (p.mint !== WALLET_USDC_MINT || p.type !== "token" || p.detection !== "direct_wallet_balance") continue;
    try { raw += BigInt(p.amount); } catch { /* malformed base units → ignore */ }
    if (typeof p.priceUsd === "number" && p.priceUsd > 0) priceUsd = p.priceUsd;
  }
  return { raw, priceUsd };
}

