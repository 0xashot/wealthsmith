/**
 * hubbleExitSuggestion — "Close your Hubble loan" / "Withdraw your SOL from Hubble": an exit card for a Hubble loan the
 * user HOLDS (2026-12-15).
 *
 * PRODUCT DECISIONS (the product owner):
 *   2026-12-01 — Smith AI suggests only passed products, but for a held position in one that did not pass (or was never
 *                assessed) it may recommend EXITING; it never suggests adding.
 *   2026-12-14 — hubbleDecision: Hubble is NOT ASSESSED (no rubric, no score). Reading fixes only, no card.
 *   2026-12-15 — hubbleDecision AMENDED (Ashot, in chat: "start building repay, withdraw and exit card"): AN EXIT CARD on
 *                the Smith AI rail, ONE PER LOAN. With debt, "close the loan": convert any USDH shortfall from USDC +
 *                repay all + withdraw all the collateral, in one transaction. Collateral only (debt 0), withdraw all.
 *                The card says why (the loan's live borrow rate, when it could be read) and what comes back; its
 *                Safety review fact was "Not reviewed" (AMENDED below). Built like the Meteora exit card: Keep (the Dismiss menu)
 *                beside the action, which goes STRAIGHT TO THE REVIEW of that one transaction; ranked with the other
 *                exit cards (after Trim, before Staking).
 *   2026-12-15 — AMENDED (Ashot, in chat: "show 4.05, wording approved"; hubbleRubricV1Assessment): Hubble's USDH
 *                borrowing is now reviewed: 4.05 / 10, not passed. The Safety review fact shows "4.05 / 10" · "Not
 *                passed" with the approved tooltip, as the LST and Meteora exit cards do — no longer "Not reviewed".
 *
 * Which rows: a Hubble row (source "hubble") carrying its loan (hubbleLoan) with collateral to take back. Pure dust is
 * skipped: when the collateral's dollar value is known and below MIN_HUBBLE_EXIT_USD and the debt is below it too, there
 * is no card. A collateral value that cannot be known (an unpriced token) does not hide the card — the reader already
 * drops lamport-level leftovers, and the amounts are shown in tokens.
 * MIN_HUBBLE_EXIT_USD ($1) is the card agent's choice, not a recorded decision — for Ashot's review (2026-12-15).
 *
 * Nothing else suggests anything about a Hubble row (checked 2026-12-15): Position Optimization skips Hubble collateral
 * and books a loan as an excluded liability; Rebalance never uses a Hubble row as a source; Trim, the LST and Meteora
 * exit cards look at other rows. So this card does not double up.
 *
 * PURE over SuggestionEngineInputs: no fetching. Nothing here builds a transaction; the review's action asks our server
 * for the plan, checks it in the browser, and the user approves in their own wallet.
 */
import type { HubbleLoanIdentity, WalletPosition } from "../wallet/walletPosition";
import { lookupMint } from "../wallet/walletPosition";
import type { SuggestionEngineInputs } from "./engineInputs";
import type { EngineSuggestion, ReviewMetric, SuggestionGuardrail, SuggestionReviewDetails } from "./engineTypes";
import { SUGGESTION_ENGINE_VERSION } from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails } from "./suggestionReviewDetails";
import { buildDismissalSignature } from "../state/dismissedSuggestions";
import { HUBBLE_DECISION } from "./hubbleDecision";
import { HUBBLE_ASSESSMENT_OUTCOME } from "./hubbleRubricV1Assessment";
import { USDC_MINT, USDH_MINT, WSOL_MINT } from "./hubbleExecution/hubbleContracts";
import { hubbleRepayMaxRaw, hubbleWithdrawableCollateral, planHubbleRepay } from "./hubbleExecution/hubbleAmounts";
import {
  HUBBLE_EXIT_CATEGORY_TITLE, HUBBLE_EXIT_CLOSE_TITLE, hubbleExitWithdrawTitle, hubbleExitCloseDescription, hubbleExitWithdrawDescription,
  hubbleExitCloseImpact, hubbleExitWithdrawImpact, hubbleExitRateText, HUBBLE_EXIT_SAFETY_TOOLTIP, HUBBLE_EXIT_WALLET_NOTE,
  HUBBLE_DEBT_LABEL, HUBBLE_HOLDS_LABEL, LST_EXIT_SAFETY_LABEL, LST_EXIT_NOT_PASSED, lstExitScoreValue, HUBBLE_NOT_ENOUGH_FUNDS,
} from "../state/approvedCopy";

/** Hubble's recorded safety-review score (USDH borrowing, Dec 15, 2026; not passed). */
export const HUBBLE_EXIT_SCORE = HUBBLE_ASSESSMENT_OUTCOME.aggregate;

/** No card when both the collateral's known dollar value and the debt are below this (pure dust). */
export const MIN_HUBBLE_EXIT_USD = 1;

/** Stable suggestion id per loan: "hubble_exit_<loan account>". */
export const hubbleExitSuggestionId = (metadata: string): string => `hubble_exit_${metadata}`;

const raw = (s: string): bigint => (/^[0-9]+$/.test(s) ? BigInt(s) : 0n);

/** USDH base units → text, to the cent and rounded UP (what is owed is never understated): 190500000 → "190.50". */
function owedText(r: bigint): string {
  const cents = (r + 9_999n) / 10_000n;
  return (Number(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const symbolOf = (c: HubbleLoanIdentity["collateral"][number]): string =>
  c.symbol ?? (c.mint === WSOL_MINT ? "SOL" : (c.mint ? lookupMint(c.mint)?.symbol : undefined) ?? "unknown token");

/**
 * What comes back, as text: "3 SOL + 1 mSOL". A token whose decimals are unknown is named without an amount. Ignorable
 * dust stays in the loan (hubbleWithdrawableCollateral), so it is not named.
 */
function collateralText(loan: HubbleLoanIdentity): string {
  return hubbleWithdrawableCollateral(loan.collateral)
    .map((c) => {
      const symbol = symbolOf(c);
      return c.decimals == null ? symbol : `${(Number(raw(c.raw)) / 10 ** c.decimals).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${symbol}`;
    })
    .join(" + ");
}

const usdText = (v: number) => (v >= 100 ? `$${Math.round(v).toLocaleString("en-US")}` : `$${v.toFixed(2)}`);

/**
 * The wallet's own USDH and USDC (base units): direct balances of the exact mints only — what a close is paid with.
 * Like hubbleWalletStablesRaw, this sums every token account of the mint, while the server can spend only the
 * associated ones (review finding 4, 2026-12-15): the card can be optimistic in that rare case, never the plan.
 */
export function hubbleExitWalletStables(positions: readonly WalletPosition[]): { usdhRaw: string; usdcRaw: string } {
  let usdh = 0n, usdc = 0n;
  for (const p of positions) {
    if (p.type !== "token" || p.detection !== "direct_wallet_balance") continue;
    if (p.mint !== USDH_MINT && p.mint !== USDC_MINT) continue;
    const r = /^[0-9]+$/.test(p.amount) ? BigInt(p.amount) : 0n;
    if (p.mint === USDH_MINT) usdh += r; else usdc += r;
  }
  return { usdhRaw: usdh.toString(), usdcRaw: usdc.toString() };
}

/**
 * PURE. Why the card's action is greyed (disable, don't hide), or null: a close needs the wallet's USDH + USDC to cover the
 * whole debt plus the small buffer (hubbleAmounts). The card does not know the converter's live state (assumed open, no
 * fee): the server checks it again.
 */
export function hubbleExitBlockedReason(exit: NonNullable<SuggestionReviewDetails["hubbleExit"]>): string | null {
  if (exit.action !== "close") return null;
  const debtRaw = raw(exit.row.hubbleLoan.debtRaw);
  const funding = planHubbleRepay({
    debtRaw, amountRaw: hubbleRepayMaxRaw(debtRaw), usdhHeldRaw: raw(exit.walletStables.usdhRaw), usdcHeldRaw: raw(exit.walletStables.usdcRaw), psm: "unknown",
  });
  return funding.ok ? null : HUBBLE_NOT_ENOUGH_FUNDS;
}

/**
 * The collateral's dollar value, when it can be known: a repaid loan's row value is its collateral; a loan's row value is
 * collateral minus debt (the price pass sums the legs), so the debt (USDH, at $1) is added back. Null when unpriced.
 */
function collateralUsdOf(p: WalletPosition, debtUsdh: number): number | null {
  const v = p.valueUsd;
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const c = debtUsdh > 0 ? v + debtUsdh : v;
  return c >= 0 ? c : null;
}

/** PURE. One exit card per Hubble loan that holds collateral (dust skipped). */
export function deriveHubbleExitSuggestions(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  if (!HUBBLE_DECISION.exitCard.enabled) return [];
  const out: EngineSuggestion[] = [];
  const totalUsd = inputs.value.totalUsd;
  const walletStables = hubbleExitWalletStables(inputs.positions);
  const seen = new Set<string>();
  for (const p of inputs.positions) {
    const loan = p.hubbleLoan;
    if (p.source !== "hubble" || loan == null || seen.has(loan.metadata)) continue;
    if (hubbleWithdrawableCollateral(loan.collateral).length === 0) continue; // nothing (but dust) to take back: neither action applies
    const debtRaw = raw(loan.debtRaw);
    const debtUsdh = Number(debtRaw) / 1e6;
    const collateralUsd = collateralUsdOf(p, debtUsdh);
    if (collateralUsd != null && collateralUsd < MIN_HUBBLE_EXIT_USD && debtUsdh < MIN_HUBBLE_EXIT_USD) continue; // pure dust
    seen.add(loan.metadata);

    const action: "close" | "withdraw" = debtRaw > 0n ? "close" : "withdraw";
    const collateral = collateralText(loan);
    const owed = owedText(debtRaw);
    const rate = action === "close" && typeof p.borrowRatePct === "number" && Number.isFinite(p.borrowRatePct) && p.borrowRatePct >= 0 ? p.borrowRatePct : null;
    const title = action === "close" ? HUBBLE_EXIT_CLOSE_TITLE : hubbleExitWithdrawTitle(p.symbol);
    const description = action === "close" ? hubbleExitCloseDescription(owed, collateral, rate) : hubbleExitWithdrawDescription(collateral);
    const impact = action === "close" ? hubbleExitCloseImpact(owed, collateral) : hubbleExitWithdrawImpact(collateral);
    const id = hubbleExitSuggestionId(loan.metadata);
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: collateralUsd != null ? "passed" : "unresolved" },
      { code: "min_trade_size", status: "passed" },
    ];
    const metrics: ReviewMetric[] = [
      ...(action === "close"
        ? [{ label: HUBBLE_DEBT_LABEL, value: `${owed} USDH`, kind: "count" as const, ...(rate != null ? { subValue: hubbleExitRateText(rate) } : {}) }]
        : []),
      { label: HUBBLE_HOLDS_LABEL, value: collateral || "—", kind: "count", ...(collateralUsd != null ? { subValue: usdText(collateralUsd) } : {}) },
      // AMENDED 2026-12-15: was value LST_EXIT_NOT_REVIEWED ("Not reviewed"); Hubble is now reviewed, 4.05, not passed.
      { label: LST_EXIT_SAFETY_LABEL, value: lstExitScoreValue(HUBBLE_EXIT_SCORE), kind: "count", subValue: LST_EXIT_NOT_PASSED, tooltip: HUBBLE_EXIT_SAFETY_TOOLTIP },
    ];
    const reviewDetails = {
      ...buildReviewDetails({
        category: "hubble_exit",
        actionKind: "review_only",
        guardrails,
        protocolSelection: notApplicableProtocolSelection(),
        title,
        reason: description,
        focusedLayout: true,
        safetyNotesOverride: [
          { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
          { kind: "informational", text: HUBBLE_EXIT_WALLET_NOTE },
        ],
        metrics,
        involvedAssets: hubbleWithdrawableCollateral(loan.collateral)
          .filter((c) => c.decimals != null)
          .map((c) => ({ symbol: symbolOf(c), amount: Number(raw(c.raw)) / 10 ** (c.decimals as number), role: "source_asset" as const, ...(c.mint ? { mint: c.mint } : {}) })),
        calculations: [],
      }),
      hubbleExit: {
        suggestionId: id,
        action,
        row: { id: p.id, symbol: p.symbol, hubbleLoan: { ...loan, collateral: loan.collateral.map((c) => ({ ...c })) } },
        walletStables,
      },
    };
    const share = typeof totalUsd === "number" && totalUsd > 0 && collateralUsd != null ? collateralUsd / totalUsd : null;
    out.push({
      id,
      category: "hubble_exit",
      reason_codes: ["hubble_not_passed_vetting"], // AMENDED 2026-12-15: was "hubble_not_reviewed"
      title_key: "suggestion.hubble_exit.title",
      description_key: "suggestion.hubble_exit.description",
      titleOverride: title,
      iconProtocolId: "hubble",
      descriptionOverride: description,
      impactTextOverride: impact,
      is_actionable: true,
      action_kind: "review_only",
      is_top_pick: false,
      ...(collateralUsd != null ? { amount: { valueUsd: collateralUsd, label: HUBBLE_EXIT_CATEGORY_TITLE } } : {}),
      from: { symbol: p.symbol, bucket: "crypto" },
      protocolSelection: notApplicableProtocolSelection(),
      reviewDetails,
      // KEEP IT (the Dismiss menu): the situation is this loan, whether it still owes (close vs withdraw), its rough share
      // of the portfolio and its rate — repaying, a big change in size or a new rate brings the card back.
      dismissalSignature: buildDismissalSignature("hubble_exit", [{
        positionId: loan.metadata,
        portfolioSharePct: share != null ? share * 100 : null,
        apyPct: rate,
        reasons: [action],
      }]),
      // A loan with debt costs money every hour: a little more urgent than a repaid loan's idle collateral.
      scores: { impact: share != null ? Math.min(share, 1) : 0, urgency: action === "close" ? 0.5 : 0.4, efficiency: 0.6 },
      guardrails,
      engine_version: SUGGESTION_ENGINE_VERSION,
      timestamp: generatedAt,
    });
  }
  return out;
}
