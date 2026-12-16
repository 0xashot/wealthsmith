/**
 * orcaExitSuggestion — "Withdraw SOL/USDC from Orca": an exit card for an Orca Whirlpool position the user HOLDS
 * (2026-12-15). Orca did not pass our safety review (6.71 / 10, orcaRubricV1AutomatedAssessment). The Meteora exit
 * card's twin (meteoraExitSuggestion).
 * AMENDED 2026-12-15: the record was re-reviewed after Orca's 2026-10-15 program upgrade (still 6.71, not passed). The
 * score is read from the record as before; the Safety review tooltip is the amendment's approved one
 * (approvedCopy ORCA_EXIT_SAFETY_TOOLTIP, approved 2026-12-15).
 *
 * PRODUCT DECISIONS (the product owner):
 *   2026-12-01 — for a held not-passed position Smith AI may recommend EXITING; it never suggests adding.
 *   2026-12-15 — orcaExecutionDecision, item 7: ONE CARD PER POSITION worth at least $50; the card's button goes
 *                STRAIGHT TO THE REVIEW of withdrawing everything (the server's plan at Max: what comes back with its
 *                unclaimed fees, the position closes, the fee). Keep = the Dismiss menu (1 day / 1 week / 1 month /
 *                Forever). Ranked with the other exit cards (after Trim, before Staking), so it may be the Top Pick.
 *   2026-12-15 — AMENDED the same day (orcaExecutionDecision, item 7): the owner confirmed the card and decided it
 *                STAYS HIDDEN UNTIL THE SWITCH IS ON (ORCA_EXECUTION_ENABLED, in production). The browser cannot read
 *                the server's switch, so the gate is the record: `exitCard.enabled` is false and this rule produces
 *                NO card by default. Showing it is one line there (`enabled: true`), shipped with the switch.
 *                REVIEW AND TESTS ONLY: an explicit engine input, `orcaExitCardEnabled: true`, set by the walkthrough
 *                states and the fixtures (never by the live rail or Demo), shows the card as it will be.
 *   2026-12-16 — AMENDED (orcaExecutionDecision, item 7): the owner's real test passed and he approved shipping the
 *                card with the switch ("yes, commit and push") — `exitCard.enabled` is now TRUE, so the rule produces
 *                the card by default; `orcaExitCardEnabled: false` still hides it for a review surface.
 *
 * Which rows: an Orca row carrying its own position (`orcaPosition`, tagged "orca_whirlpool" — never `lpPosition`,
 * which is Meteora's) and two legs, priced, worth at least MIN_ORCA_EXIT_USD. NOT a locked or bundled position: the
 * app cannot withdraw those (their row keeps Manage → Orca's own site), so a card whose button could only be refused
 * is not shown. A position whose price has left its range gets the card like any other.
 *
 * This rule never suggests Add, and nothing else in the engine does.
 *
 * PURE over SuggestionEngineInputs: no fetching. Nothing here builds a transaction; the review's Withdraw All asks our
 * server for the plan, checks it in the browser, and the user approves in their own wallet.
 */
import type { OrcaPositionIdentity } from "../wallet/walletPosition";
import type { SuggestionEngineInputs } from "./engineInputs";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import { SUGGESTION_ENGINE_VERSION } from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails } from "./suggestionReviewDetails";
import { buildDismissalSignature } from "../state/dismissedSuggestions";
import { ORCA_EXECUTION_DECISION } from "./orcaExecutionDecision";
import { ORCA_ASSESSMENT_OUTCOME } from "./orcaRubricV1AutomatedAssessment";
import {
  ORCA_EXIT_CATEGORY_TITLE, orcaExitTitle, orcaExitDescription, orcaExitImpact, ORCA_EXIT_SAFETY_TOOLTIP, LST_EXIT_HOLD_LABEL, LST_EXIT_SAFETY_LABEL,
  LST_EXIT_NOT_PASSED, lstExitScoreValue, METEORA_EXIT_FEES_LABEL, METEORA_EXIT_FEES_SUB, METEORA_EXIT_WALLET_NOTE,
} from "../state/approvedCopy";

/** Shown from this value held (orcaExecutionDecision.exitCard.minUsd — Meteora's "$50"). */
export const MIN_ORCA_EXIT_USD = ORCA_EXECUTION_DECISION.exitCard.minUsd;

/** Orca's recorded safety-review score (its liquidity pools). Whatever the assessment module records — an amendment moves it here too. */
export const ORCA_EXIT_SCORE = ORCA_ASSESSMENT_OUTCOME.aggregate;

/** Stable suggestion id per position: "orca_exit_<position>". */
export const orcaExitSuggestionId = (position: string): string => `orca_exit_${position}`;

/** What the review's Withdraw All needs: the row's pair, its two tokens (the pool's order) and its identity — a snapshot of the row. */
export interface OrcaExitExecution {
  suggestionId: string;
  row: { id: string; symbol: string; legs: Array<{ mint: string; uiAmount: number }>; orcaPosition: OrcaPositionIdentity };
}

const fmt = (n: number) => (Math.floor(n * 10_000) / 10_000).toLocaleString("en-US", { maximumFractionDigits: 4 });

/** PURE. Whether the card is shown: the recorded decision, unless a review surface or a fixture says so explicitly. */
export function orcaExitCardShown(inputs: Pick<SuggestionEngineInputs, "orcaExitCardEnabled">): boolean {
  return inputs.orcaExitCardEnabled ?? ORCA_EXECUTION_DECISION.exitCard.enabled;
}

/**
 * PURE. One exit card per held Orca position the app can withdraw, worth at least MIN_ORCA_EXIT_USD — and NONE while
 * the card is hidden (orcaExecutionDecision.exitCard.enabled, false until the switch is on in production).
 */
export function deriveOrcaExitSuggestions(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  const out: EngineSuggestion[] = [];
  if (!orcaExitCardShown(inputs)) return out;
  const totalUsd = inputs.value.totalUsd;
  for (const p of inputs.positions) {
    const orca = p.orcaPosition;
    const legs = p.legs ?? [];
    if (orca == null || orca.venue !== "orca_whirlpool" || legs.length !== 2) continue;
    // Not withdrawable in the app: Manage only (orcaExecutionDecision, item 5).
    if (orca.locked || orca.bundled) continue;
    const valueUsd = p.valueUsd;
    if (typeof valueUsd !== "number" || !Number.isFinite(valueUsd) || valueUsd < MIN_ORCA_EXIT_USD) continue;
    const symbols = p.symbol.split("/");
    // Out of range a position holds ONE token: the empty side is not named ("Withdraw 610 USDC", never "0 SOL + …").
    const named = legs.map((l, i) => ({ l, symbol: symbols[i] ?? "" })).filter((x) => x.l.uiAmount > 0);
    const shown = named.length > 0 ? named : legs.map((l, i) => ({ l, symbol: symbols[i] ?? "" }));
    const tokensText = shown.map((x) => `${fmt(x.l.uiAmount)} ${x.symbol}`.trim()).join(" + ");
    const usdText = `$${Math.round(valueUsd).toLocaleString("en-US")}`;
    const feesUsd = p.feesEarned?.valueUsd ?? null;
    const id = orcaExitSuggestionId(orca.position);
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "min_trade_size", status: "passed" },
    ];
    const orcaExit: OrcaExitExecution = {
      suggestionId: id,
      row: {
        id: p.id, symbol: p.symbol, legs: legs.map((l) => ({ mint: l.mint, uiAmount: l.uiAmount })),
        orcaPosition: { ...orca, tokenA: { ...orca.tokenA }, tokenB: { ...orca.tokenB } },
      },
    };
    const reviewDetails = {
      ...buildReviewDetails({
        category: "orca_exit",
        actionKind: "review_only",
        guardrails,
        protocolSelection: notApplicableProtocolSelection(),
        title: orcaExitTitle(p.symbol),
        reason: orcaExitDescription(p.symbol),
        focusedLayout: true,
        safetyNotesOverride: [
          { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
          { kind: "informational", text: METEORA_EXIT_WALLET_NOTE },
        ],
        metrics: [
          { label: LST_EXIT_HOLD_LABEL, value: tokensText, kind: "count", subValue: usdText },
          { label: LST_EXIT_SAFETY_LABEL, value: lstExitScoreValue(ORCA_EXIT_SCORE), kind: "count", subValue: LST_EXIT_NOT_PASSED, tooltip: ORCA_EXIT_SAFETY_TOOLTIP },
          ...(typeof feesUsd === "number" && feesUsd > 0
            ? [{ label: METEORA_EXIT_FEES_LABEL, value: feesUsd < 0.01 ? "<$0.01" : `$${feesUsd.toFixed(2)}`, kind: "count" as const, subValue: METEORA_EXIT_FEES_SUB }]
            : []),
        ],
        involvedAssets: legs.map((l, i) => ({ symbol: symbols[i] ?? "", amount: l.uiAmount, role: "source_asset" as const, mint: l.mint })),
        calculations: [],
      }),
      orcaExit,
    };
    out.push({
      id,
      category: "orca_exit",
      reason_codes: ["orca_not_passed_vetting"],
      title_key: "suggestion.orca_exit.title",
      description_key: "suggestion.orca_exit.description",
      titleOverride: orcaExitTitle(p.symbol),
      iconProtocolId: "orca",
      descriptionOverride: orcaExitDescription(p.symbol),
      impactTextOverride: orcaExitImpact(tokensText),
      is_actionable: true,
      action_kind: "review_only",
      is_top_pick: false,
      amount: { valueUsd, label: ORCA_EXIT_CATEGORY_TITLE },
      from: { symbol: p.symbol, bucket: "crypto" },
      protocolSelection: notApplicableProtocolSelection(),
      reviewDetails,
      // KEEP IT (the Dismiss menu): the situation is this position, its rough share of the portfolio and the score — a
      // position that grows a lot, or a changed score, brings the card back.
      dismissalSignature: buildDismissalSignature("orca_exit", [{
        positionId: orca.position,
        portfolioSharePct: typeof totalUsd === "number" && totalUsd > 0 ? (valueUsd / totalUsd) * 100 : null,
        apyPct: null,
        reasons: [`score_${ORCA_EXIT_SCORE}`],
      }]),
      scores: { impact: typeof totalUsd === "number" && totalUsd > 0 ? Math.min(valueUsd / totalUsd, 1) : 0, urgency: 0.4, efficiency: 0.6 },
      guardrails,
      engine_version: SUGGESTION_ENGINE_VERSION,
      timestamp: generatedAt,
    });
  }
  return out;
}
