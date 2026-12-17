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
  kaminoVaultRowDepositDescription, kaminoVaultRowDepositTitle, kaminoVaultWithdrawDescription, kaminoVaultWithdrawTitle,
  LEND_NO_RATE_DESCRIPTION, LEND_ROW_DEPOSIT_DESCRIPTION, LEND_ROW_DEPOSIT_TITLE, lendExternalCtaLabel,
} from "../../state/approvedCopy";
import type { LendAmountEntry } from "./lendAmountEntry";

/** Kamino's own app — the approved protocol page (components/deployTable PROTOCOL_MANAGE_URLS.Kamino). */
export const KAMINO_APP_URL = "https://app.kamino.finance";

export interface LendReviewModelData {
  id: string;
  /** Where it goes. Absent = Kamino. */
  venue?: LendVenueId;
  /** KAMINO VAULT ONLY: which vault, and its own name for the screens (null = it has none). */
  vault?: KaminoVaultRef;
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
  /** The review's primary button, when it is not the plain Deposit / Withdraw (the Safety Buffer move: "Start Step 1"). */
  continueLabel?: string;
  /**
   * THE SAFETY BUFFER MOVE (2026-12-16): after this withdrawal has LANDED, a second step deposits into Kamino SOL/BTC
   * lending the buffer gap measured when the card was built (`gapRaw`), capped at what the withdrawal returned.
   */
  thenDeposit?: { gapRaw: string; apyText: string | null };
  /** THE SAFETY BUFFER WITHDRAWAL (owner, 2026-12-17): its confirm step shows the review's own cards. */
  bufferSheet?: BufferWithdrawSheet;
}

/**
 * The Safety Buffer withdrawal's confirm step, made to look like its review (owner, 2026-12-17): You Withdraw, From (the
 * step's own card, with Kamino's logo), Current Buffer and After Withdrawal (each with its coverage), then the network
 * fee and any rent. The buffer figures are null when the read has none: those cards are then left out.
 */
export interface BufferWithdrawSheet {
  /** The position's value as last read, raw USDC — the After card's figure until the plan states the exact one. */
  approxRaw: string;
  nowUsd: number | null;
  targetUsd: number | null;
  targetMonths: number | null;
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
    // No key-fact bullets on the card's deposit review either, with or without a live rate (Ashot, 2026-12-11 —
    // as on the row's deposit since 2026-12-04).
    keyFacts: [],
    // Both lines or neither: what stays in the wallet is only worth saying when buffer money is going in.
    ...(fromBuffer && typeof opts.staysInWalletRaw === "string" && /^(0|[1-9][0-9]*)$/.test(opts.staysInWalletRaw)
      ? { fromBufferRaw: opts.fromBufferRaw as string, staysInWalletRaw: opts.staysInWalletRaw }
      : {}),
  };
}

export const LEND_WITHDRAW_REVIEW_COPY = {
  title: "Withdraw USDC from Kamino",
  description: "Withdraw USDC from your Kamino lending position back to your wallet.",
  // No key-fact bullets on the withdrawal either (Ashot, 2026-12-11).
  keyFacts: [] as readonly string[],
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

/** A Kamino vault, as the screens and the request need it. */
export interface KaminoVaultRef {
  address: string;
  name: string | null;
}

/**
 * KAMINO VAULTS, FROM THEIR PORTFOLIO ROWS (2026-12-10) — any Kamino USDC vault the wallet already holds. The same
 * screen as the other rows': one amount field with Max. The rate is the row's own figure (Kamino's published rate,
 * shown only when the chain agrees with it); without one the screen says "Not available".
 */
export function buildKaminoVaultRowDepositReview(opts: { id: string; vault: KaminoVaultRef; walletUsdcRaw: string; aboveBufferRaw: string | null; apyPct: number | null; priceUsd: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    venue: "kamino_vault",
    vault: opts.vault,
    kind: "deposit",
    title: kaminoVaultRowDepositTitle(opts.vault.name),
    description: kaminoVaultRowDepositDescription(opts.vault.name),
    amountRaw: "0",
    apyText: lendApyText(opts.apyPct),
    keyFacts: [],
    amountEntry: { venue: "kamino_vault", kind: "deposit", availableRaw: opts.walletUsdcRaw, aboveBufferRaw: opts.aboveBufferRaw, apyPct: opts.apyPct, priceUsd: opts.priceUsd },
  };
}

/** `positionRaw`: the position's value in raw USDC (kaminoVaultRow(...).withdrawableRaw). */
export function buildKaminoVaultRowWithdrawReview(opts: { id: string; vault: KaminoVaultRef; positionRaw: string; priceUsd: number | null }): LendReviewModelData {
  return {
    id: opts.id,
    venue: "kamino_vault",
    vault: opts.vault,
    kind: "withdraw",
    title: kaminoVaultWithdrawTitle(opts.vault.name),
    description: kaminoVaultWithdrawDescription(opts.vault.name),
    amountRaw: "0",
    apyText: null,
    keyFacts: [],
    amountEntry: { venue: "kamino_vault", kind: "withdraw", availableRaw: opts.positionRaw, apyPct: null, priceUsd: opts.priceUsd },
  };
}

const VAULT_ROW_ID_PREFIX = "kamino-vault-";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const STEAKHOUSE_ROW_CANDIDATE_ID = "kamino_steakhouse_usdc";

/**
 * PURE. Whether a Portfolio row is a Kamino USDC vault position, and if so which vault and what an in-app withdrawal
 * can be asked for. Every vault row the wallet read makes carries the vault's address in its id ("kamino-vault-…")
 * and the vault's token as its mint; only USDC vaults qualify. Whether the address really is a Kamino USDC vault is
 * the SERVER's question (it reads the vault from the chain) — a row can only ask.
 *   withdrawableRaw — the position's USDC value, raw: the Steakhouse row's exact recognized amount, any other
 *   vault's from its USDC amount (rounded down). null when the row could not be valued or is empty: Withdraw greyed.
 */
export function kaminoVaultRow(p: { id: string; source?: string; type?: string; mint?: string | null; name?: string | null; amount: string; uiAmount?: number | null; candidateId?: string | null; curatedLending?: { productName?: string | null } | null }):
  | { vault: KaminoVaultRef; withdrawableRaw: string | null }
  | null {
  if (!p.id.startsWith(VAULT_ROW_ID_PREFIX) || p.source !== "kamino" || p.type !== "protocol" || p.mint !== USDC_MINT) return null;
  const address = p.id.slice(VAULT_ROW_ID_PREFIX.length);
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return null;
  const name = (p.curatedLending?.productName ?? p.name ?? "").trim() || null;
  let withdrawableRaw: string | null = null;
  if (typeof p.uiAmount === "number" && Number.isFinite(p.uiAmount) && p.uiAmount > 0) {
    withdrawableRaw = p.candidateId === STEAKHOUSE_ROW_CANDIDATE_ID && /^[1-9][0-9]*$/.test(p.amount)
      ? p.amount
      : String(Math.floor(p.uiAmount * 1_000_000));
    if (!/^[1-9][0-9]*$/.test(withdrawableRaw)) withdrawableRaw = null;
  }
  return { vault: { address, name }, withdrawableRaw };
}
