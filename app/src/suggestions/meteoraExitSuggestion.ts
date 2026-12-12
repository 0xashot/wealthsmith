/**
 * meteoraExitSuggestion — "Withdraw SOL/USDC from Meteora": an exit card for a Meteora liquidity position the user HOLDS
 * (2026-12-12). Meteora did not pass our safety review (5.83 / 10, meteoraRubricV1AutomatedAssessment).
 *
 * PRODUCT DECISIONS (the product owner):
 *   2026-12-01 — for a held not-passed position Smith AI may recommend EXITING; it never suggests adding.
 *   2026-12-11 — the Meteora plan (meteoraExecutionDecision): an exit card like the LST one, "Withdraw from Meteora", for a
 *                held position worth at least $50, ending in withdrawing all of it.
 *   2026-12-12 — "agree with recommendations": ONE CARD PER POSITION; all three pool types (DLMM, DAMM v2, DAMM v1 — the
 *                review scored DLMM and DAMM v1, and the same operator and concerns apply to DAMM v2); the card's button
 *                goes STRAIGHT TO THE REVIEW of withdrawing everything (the server's plan at 100%: what comes back, the
 *                position closes, the fee). Keep = the Dismiss menu (1 day / 1 week / 1 month / Forever), as on the LST
 *                card. Ranked with the LST exit cards (after Trim, before Staking), so it may be the Top Pick.
 *
 * Which rows: a Meteora row with its own position (lpPosition) and two legs, priced, worth at least MIN_METEORA_EXIT_USD.
 *
 * PURE over SuggestionEngineInputs: no fetching. Nothing here builds a transaction; the review's Withdraw All asks our
 * server for the plan, checks it in the browser, and the user approves in their own wallet.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import type { SuggestionEngineInputs } from "./engineInputs";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import { SUGGESTION_ENGINE_VERSION } from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails } from "./suggestionReviewDetails";
import { buildDismissalSignature } from "../state/dismissedSuggestions";
import { METEORA_EXECUTION_DECISION } from "./meteoraExecutionDecision";
import { METEORA_ASSESSMENT_OUTCOME } from "./meteoraRubricV1AutomatedAssessment";
import {
  METEORA_EXIT_CATEGORY_TITLE, meteoraExitTitle, meteoraExitDescription, meteoraExitImpact, LST_EXIT_HOLD_LABEL, LST_EXIT_SAFETY_LABEL,
  LST_EXIT_NOT_PASSED, lstExitScoreValue, METEORA_EXIT_SAFETY_TOOLTIP, METEORA_EXIT_FEES_LABEL, METEORA_EXIT_FEES_SUB, METEORA_EXIT_WALLET_NOTE,
} from "../state/approvedCopy";

/** Shown from this value held (the plan's "$50", 2026-12-11). */
export const MIN_METEORA_EXIT_USD = METEORA_EXECUTION_DECISION.exitCard.minUsd;

/** Meteora's recorded safety-review score (its liquidity pools, Aug 11, 2026). */
export const METEORA_EXIT_SCORE = METEORA_ASSESSMENT_OUTCOME.aggregate;

/** Stable suggestion id per position: "meteora_exit_<position>". */
export const meteoraExitSuggestionId = (position: string): string => `meteora_exit_${position}`;

/** What the review's Withdraw All needs: the row's pair, its two tokens and its identity — a snapshot of the row. */
export interface MeteoraExitExecution {
  suggestionId: string;
  row: { id: string; symbol: string; legs: Array<{ mint: string; uiAmount: number }>; lpPosition: NonNullable<WalletPosition["lpPosition"]> };
}

const fmt = (n: number) => (Math.floor(n * 10_000) / 10_000).toLocaleString("en-US", { maximumFractionDigits: 4 });

/** PURE. One exit card per held Meteora position worth at least MIN_METEORA_EXIT_USD. */
export function deriveMeteoraExitSuggestions(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  const out: EngineSuggestion[] = [];
  const totalUsd = inputs.value.totalUsd;
  for (const p of inputs.positions) {
    const lp = p.lpPosition;
    const legs = p.legs ?? [];
    if (lp == null || legs.length !== 2) continue;
    const valueUsd = p.valueUsd;
    if (typeof valueUsd !== "number" || !Number.isFinite(valueUsd) || valueUsd < MIN_METEORA_EXIT_USD) continue;
    const symbols = p.symbol.split("/");
    const tokensText = legs.map((l, i) => `${fmt(l.uiAmount)} ${symbols[i] ?? ""}`.trim()).join(" + ");
    const usdText = `$${Math.round(valueUsd).toLocaleString("en-US")}`;
    const feesUsd = p.feesEarned?.valueUsd ?? null;
    const id = meteoraExitSuggestionId(lp.position);
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "min_trade_size", status: "passed" },
    ];
    const meteoraExit: MeteoraExitExecution = {
      suggestionId: id,
      row: { id: p.id, symbol: p.symbol, legs: legs.map((l) => ({ mint: l.mint, uiAmount: l.uiAmount })), lpPosition: { ...lp } },
    };
    const reviewDetails = {
      ...buildReviewDetails({
        category: "meteora_exit",
        actionKind: "review_only",
        guardrails,
        protocolSelection: notApplicableProtocolSelection(),
        title: meteoraExitTitle(p.symbol),
        reason: meteoraExitDescription(p.symbol, METEORA_EXIT_SCORE),
        focusedLayout: true,
        safetyNotesOverride: [
          { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
          { kind: "informational", text: METEORA_EXIT_WALLET_NOTE },
        ],
        metrics: [
          { label: LST_EXIT_HOLD_LABEL, value: tokensText, kind: "count", subValue: usdText },
          { label: LST_EXIT_SAFETY_LABEL, value: lstExitScoreValue(METEORA_EXIT_SCORE), kind: "count", subValue: LST_EXIT_NOT_PASSED, tooltip: METEORA_EXIT_SAFETY_TOOLTIP },
          ...(typeof feesUsd === "number" && feesUsd > 0
            ? [{ label: METEORA_EXIT_FEES_LABEL, value: feesUsd < 0.01 ? "<$0.01" : `$${feesUsd.toFixed(2)}`, kind: "count" as const, subValue: METEORA_EXIT_FEES_SUB }]
            : []),
        ],
        involvedAssets: legs.map((l, i) => ({ symbol: symbols[i] ?? "", amount: l.uiAmount, role: "source_asset" as const, mint: l.mint })),
        calculations: [],
      }),
      meteoraExit,
    };
    out.push({
      id,
      category: "meteora_exit",
      reason_codes: ["meteora_not_passed_vetting"],
      title_key: "suggestion.meteora_exit.title",
      description_key: "suggestion.meteora_exit.description",
      titleOverride: meteoraExitTitle(p.symbol),
      iconProtocolId: "meteora",
      descriptionOverride: meteoraExitDescription(p.symbol, METEORA_EXIT_SCORE),
      impactTextOverride: meteoraExitImpact(tokensText),
      is_actionable: true,
      action_kind: "review_only",
      is_top_pick: false,
      amount: { valueUsd, label: METEORA_EXIT_CATEGORY_TITLE },
      from: { symbol: p.symbol, bucket: "crypto" },
      protocolSelection: notApplicableProtocolSelection(),
      reviewDetails,
      // KEEP IT (the Dismiss menu): the situation is this position, its rough share of the portfolio and the score — a
      // position that grows a lot, or a changed score, brings the card back.
      dismissalSignature: buildDismissalSignature("meteora_exit", [{
        positionId: lp.position,
        portfolioSharePct: typeof totalUsd === "number" && totalUsd > 0 ? (valueUsd / totalUsd) * 100 : null,
        apyPct: null,
        reasons: [`score_${METEORA_EXIT_SCORE}`],
      }]),
      scores: { impact: typeof totalUsd === "number" && totalUsd > 0 ? Math.min(valueUsd / totalUsd, 1) : 0, urgency: 0.4, efficiency: 0.6 },
      guardrails,
      engine_version: SUGGESTION_ENGINE_VERSION,
      timestamp: generatedAt,
    });
  }
  return out;
}
