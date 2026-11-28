/**
 * lendReviewModels — what the deposit and withdraw reviews say. Deposit copy is the APPROVED card
 * copy (directUsdcLendingSuggestionCard), reused word for word: the review may not say more about the
 * product than the card was approved to say. The risk disclosure is on the review itself.
 */
import { DIRECT_USDC_LENDING_CARD_COPY } from "../directUsdcLendingSuggestionCard";
import type { LendActionKind } from "./kaminoLendVerification";

export interface LendReviewModelData {
  id: string;
  kind: LendActionKind;
  title: string;
  description: string;
  amountRaw: string;
  apyText: string | null;
  keyFacts: readonly string[];
  riskTitle: string;
  riskDisclosure: string;
}

export const LEND_REVIEW_RISK_TITLE = "What to know" as const;

/** "~6.42%" — the approved fresh measured APY, prefixed "~". The row's label says it is variable. */
export function lendApyText(measuredApyPct: number | null): string | null {
  return typeof measuredApyPct === "number" && Number.isFinite(measuredApyPct) && measuredApyPct > 0
    ? `${DIRECT_USDC_LENDING_CARD_COPY.apyPrefix}${measuredApyPct.toFixed(2)}%`
    : null;
}

export function buildLendDepositReview(opts: { id: string; amountRaw: string; measuredApyPct: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    kind: "deposit",
    title: DIRECT_USDC_LENDING_CARD_COPY.title,
    description: DIRECT_USDC_LENDING_CARD_COPY.description,
    amountRaw: opts.amountRaw,
    apyText: lendApyText(opts.measuredApyPct),
    keyFacts: DIRECT_USDC_LENDING_CARD_COPY.keyFacts,
    riskTitle: LEND_REVIEW_RISK_TITLE,
    riskDisclosure: DIRECT_USDC_LENDING_CARD_COPY.riskDisclosure,
  };
}

export const LEND_WITHDRAW_REVIEW_COPY = {
  title: "Withdraw USDC from Kamino",
  description: "Withdraw USDC from your Kamino lending position back to your wallet.",
  keyFacts: ["No withdrawal fee", "Withdrawals depend on available market liquidity"],
  note: "USDC you leave in Kamino keeps earning the variable rate.",
} as const;

export function buildLendWithdrawReview(opts: { id: string; amountRaw: string }): LendReviewModelData {
  return {
    id: opts.id,
    kind: "withdraw",
    title: LEND_WITHDRAW_REVIEW_COPY.title,
    description: LEND_WITHDRAW_REVIEW_COPY.description,
    amountRaw: opts.amountRaw,
    apyText: null,
    keyFacts: LEND_WITHDRAW_REVIEW_COPY.keyFacts,
    riskTitle: LEND_REVIEW_RISK_TITLE,
    riskDisclosure: LEND_WITHDRAW_REVIEW_COPY.note,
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
