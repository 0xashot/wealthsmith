/**
 * lendReviewModels — what the deposit and withdraw reviews say. Deposit copy is the APPROVED card
 * copy (directUsdcLendingSuggestionCard), reused word for word: the review may not say more about the
 * product than the card was approved to say. The risk disclosure is on the review itself.
 */
import { DIRECT_USDC_LENDING_CARD_COPY } from "../directUsdcLendingSuggestionCard";
import type { LendActionKind } from "./kaminoLendVerification";
import { LEND_WITHDRAW_MIN_RAW, type LendVenueId } from "./lendExecutionContracts";
import {
  JUPITER_LEND_ROW_DEPOSIT_DESCRIPTION, JUPITER_LEND_ROW_DEPOSIT_TITLE, JUPITER_LEND_WITHDRAW_DESCRIPTION, JUPITER_LEND_WITHDRAW_TITLE,
  LEND_NO_RATE_DESCRIPTION, LEND_ROW_DEPOSIT_DESCRIPTION, LEND_ROW_DEPOSIT_TITLE, lendExternalCtaLabel,
} from "../../state/approvedCopy";
import type { LendAmountEntry } from "./lendAmountEntry";

/** Kamino's own app — the approved protocol page (components/deployTable PROTOCOL_MANAGE_URLS.Kamino). */
export const KAMINO_APP_URL = "https://app.kamino.finance";

export interface LendReviewModelData {
  id: string;
  /** Where it goes. Absent = Kamino. */
  venue?: LendVenueId;
  kind: LendActionKind;
  title: string;
  description: string;
  /** USDC raw — or "all" for a withdrawal of the whole position. Always given; never typed. */
  amountRaw: string;
  /** With `amountRaw: "all"`: the position's value in raw USDC, shown as an approximation. */
  approxAllRaw?: string;
  apyText: string | null;
  keyFacts: readonly string[];
  /**
   * DEPOSIT, when part of it is Safety Buffer money (product decision of 2026-12-01): how much of the
   * deposit comes from the buffer, and how much USDC is left in the wallet afterwards — both raw USDC.
   * Absent when the deposit is only USDC above the buffer; the review then shows neither line.
   */
  fromBufferRaw?: string;
  staysInWalletRaw?: string;
  /**
   * NO TRUSTED RATE (2026-12-01): the review states the rate is not available and its button opens Kamino's own app
   * in a new tab instead of preparing a transaction. Absent: the in-app deposit, as before.
   */
  handoff?: { url: string; ctaLabel: string };
  /**
   * STARTED FROM THE PORTFOLIO ROW (Ashot, 2026-12-04): the user types the amount. `amountRaw` is then only a
   * placeholder — the request carries what the field says (lendAmountEntry.assessLendAmount).
   */
  amountEntry?: LendAmountEntry;
}

/** "~6.42%" — the approved fresh measured APY, prefixed "~". The row's label says it is variable. */
export function lendApyText(measuredApyPct: number | null): string | null {
  return typeof measuredApyPct === "number" && Number.isFinite(measuredApyPct) && measuredApyPct > 0
    ? `${DIRECT_USDC_LENDING_CARD_COPY.apyPrefix}${measuredApyPct.toFixed(2)}%`
    : null;
}

export function buildLendDepositReview(opts: { id: string; amountRaw: string; measuredApyPct: number | null; fromBufferRaw?: string | null; staysInWalletRaw?: string | null; rateUnavailable?: boolean }): LendReviewModelData {
  const fromBuffer = typeof opts.fromBufferRaw === "string" && /^[1-9][0-9]*$/.test(opts.fromBufferRaw);
  const handoff = opts.rateUnavailable === true;
  return {
    id: opts.id,
    kind: "deposit",
    title: DIRECT_USDC_LENDING_CARD_COPY.title,
    description: handoff ? LEND_NO_RATE_DESCRIPTION : DIRECT_USDC_LENDING_CARD_COPY.description,
    amountRaw: opts.amountRaw,
    // No trusted rate: no figure at all — never a stale or published-only one.
    apyText: handoff ? null : lendApyText(opts.measuredApyPct),
    ...(handoff ? { handoff: { url: KAMINO_APP_URL, ctaLabel: lendExternalCtaLabel("Kamino") } } : {}),
    keyFacts: DIRECT_USDC_LENDING_CARD_COPY.keyFacts,
    // Both lines or neither: what stays in the wallet is only worth saying when buffer money is going in.
    ...(fromBuffer && typeof opts.staysInWalletRaw === "string" && /^(0|[1-9][0-9]*)$/.test(opts.staysInWalletRaw)
      ? { fromBufferRaw: opts.fromBufferRaw as string, staysInWalletRaw: opts.staysInWalletRaw }
      : {}),
  };
}

export const LEND_WITHDRAW_REVIEW_COPY = {
  title: "Withdraw USDC from Kamino",
  description: "Withdraw USDC from your Kamino lending position back to your wallet.",
  keyFacts: ["No withdrawal fee", "Withdrawals depend on available market liquidity"],
} as const;

export function buildLendWithdrawReview(opts: { id: string; amountRaw: string; approxAllRaw?: string }): LendReviewModelData {
  return {
    id: opts.id,
    kind: "withdraw",
    title: LEND_WITHDRAW_REVIEW_COPY.title,
    description: LEND_WITHDRAW_REVIEW_COPY.description,
    amountRaw: opts.amountRaw,
    ...(opts.approxAllRaw != null ? { approxAllRaw: opts.approxAllRaw } : {}),
    apyText: null,
    keyFacts: LEND_WITHDRAW_REVIEW_COPY.keyFacts,
  };
}

/** What the rail carries for a card that can open the deposit review: the model, and the wallet read it came from. */
export type RailLendReview = LendReviewModelData & { generatedAt: string };

/**
 * The deposit amount in raw USDC, from the engine's deterministic excess (USD) and the wallet's
 * canonical USDC. Integer math; rounded DOWN to whole cents, so it is never more than the excess
 * and never more than the wallet holds. null when there is no amount worth a transaction (< 1 USDC).
 */
export function depositAmountRawFromExcess(a: { excessUsd: number | null; walletUsdcRaw: bigint | null; walletUsdcUsd: number }): string | null {
  if (a.excessUsd == null || !(a.excessUsd > 0) || a.walletUsdcRaw == null || a.walletUsdcRaw <= 0n || !(a.walletUsdcUsd > 0)) return null;
  const SCALE = 1_000_000;
  const numerator = BigInt(Math.floor(Math.min(a.excessUsd, a.walletUsdcUsd) * SCALE));
  const denominator = BigInt(Math.round(a.walletUsdcUsd * SCALE));
  if (denominator <= 0n) return null;
  const CENT = 10_000n;
  let raw = ((a.walletUsdcRaw * numerator) / denominator / CENT) * CENT;
  if (raw > a.walletUsdcRaw) raw = (a.walletUsdcRaw / CENT) * CENT;
  return raw >= 1_000_000n ? raw.toString() : null;
}

/**
 * The withdrawal a suggestion asks for, as a request: EXACTLY the whole-dollar figure the suggestion
 * shows ("Withdraw $6,820 from Kamino" → 6,820 USDC). The user is never asked to type it.
 *
 * `positionRaw` is what an in-app withdrawal can take from the position (kaminoWithdrawableRaw); null
 * when it cannot reach it — then there is no in-app withdrawal and the suggestion keeps its hand-off.
 * When taking the amount would leave less than the 1 USDC minimum behind (or the figure rounds up past
 * the position), the request is the whole position ("all"): asking for an exact balance as a number
 * would miss by the interest that accrues before the transaction runs, and strand the remainder.
 */
export function withdrawAmountRawFromSuggestion(a: { suggestedUsd: number | null; positionRaw: string | null }): { amountRaw: string; approxAllRaw?: string } | null {
  if (a.suggestedUsd == null || !Number.isFinite(a.suggestedUsd) || a.positionRaw == null || !/^[1-9][0-9]*$/.test(a.positionRaw)) return null;
  const wholeUsdc = Math.round(a.suggestedUsd);
  if (!(wholeUsdc >= 1)) return null;
  const raw = BigInt(wholeUsdc) * 1_000_000n;
  const position = BigInt(a.positionRaw);
  if (position - raw < LEND_WITHDRAW_MIN_RAW) return { amountRaw: "all", approxAllRaw: a.positionRaw };
  return { amountRaw: raw.toString() };
}

/**
 * DEPOSIT FROM THE PORTFOLIO ROW (Ashot, 2026-12-04). The user types the amount; Max is all the wallet's USDC.
 * The card's description without "Your deposit stays in USDC.", and no key-fact bullets (Ashot, 2026-12-04). The APY is the position's
 * own live figure, the one its Portfolio row shows; without one the screen says "Not available" and the
 * deposit is still offered — the user chose to deposit, so a missing rate is stated, not a reason to refuse.
 */
export function buildLendRowDepositReview(opts: { id: string; walletUsdcRaw: string; aboveBufferRaw: string | null; apyPct: number | null; priceUsd: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    kind: "deposit",
    title: LEND_ROW_DEPOSIT_TITLE,
    description: LEND_ROW_DEPOSIT_DESCRIPTION,
    amountRaw: "0",
    apyText: lendApyText(opts.apyPct),
    // No key-fact bullets on the row's deposit (Ashot, 2026-12-04).
    keyFacts: [],
    amountEntry: { kind: "deposit", availableRaw: opts.walletUsdcRaw, aboveBufferRaw: opts.aboveBufferRaw, apyPct: opts.apyPct, priceUsd: opts.priceUsd },
  };
}

/** WITHDRAW FROM THE PORTFOLIO ROW (Ashot, 2026-12-04). `positionRaw` is kaminoWithdrawableRaw of the row. */
export function buildLendRowWithdrawReview(opts: { id: string; positionRaw: string; apyPct: number | null; priceUsd: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    kind: "withdraw",
    title: LEND_WITHDRAW_REVIEW_COPY.title,
    description: LEND_WITHDRAW_REVIEW_COPY.description,
    amountRaw: "0",
    apyText: null,
    // No key-fact bullets on the row's withdrawal either (Ashot, 2026-12-04).
    keyFacts: [],
    amountEntry: { kind: "withdraw", availableRaw: opts.positionRaw, apyPct: opts.apyPct, priceUsd: opts.priceUsd },
  };
}

/**
 * JUPITER LEND, FROM ITS PORTFOLIO ROW (2026-12-09) — only for a wallet that already holds the position. The same
 * screen as the Kamino row's: one amount field with Max. The rate is the position's own live figure — the one its
 * Portfolio row shows (Jupiter's published rate); without one the screen says "Not available".
 */
export function buildJupiterLendRowDepositReview(opts: { id: string; walletUsdcRaw: string; aboveBufferRaw: string | null; apyPct: number | null; priceUsd: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    venue: "jupiter_lend",
    kind: "deposit",
    title: JUPITER_LEND_ROW_DEPOSIT_TITLE,
    description: JUPITER_LEND_ROW_DEPOSIT_DESCRIPTION,
    amountRaw: "0",
    apyText: lendApyText(opts.apyPct),
    keyFacts: [],
    amountEntry: { venue: "jupiter_lend", kind: "deposit", availableRaw: opts.walletUsdcRaw, aboveBufferRaw: opts.aboveBufferRaw, apyPct: opts.apyPct, priceUsd: opts.priceUsd },
  };
}

/** `positionRaw`: the position's value in raw USDC — what a withdrawal of everything would bring right now. */
export function buildJupiterLendRowWithdrawReview(opts: { id: string; positionRaw: string; priceUsd: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    venue: "jupiter_lend",
    kind: "withdraw",
    title: JUPITER_LEND_WITHDRAW_TITLE,
    description: JUPITER_LEND_WITHDRAW_DESCRIPTION,
    amountRaw: "0",
    apyText: null,
    keyFacts: [],
    amountEntry: { venue: "jupiter_lend", kind: "withdraw", availableRaw: opts.positionRaw, apyPct: null, priceUsd: opts.priceUsd },
  };
}
