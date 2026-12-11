/**
 * lstExitSuggestion — "Convert mSOL to SOL": an exit card for a liquid staking token the user HOLDS that did not pass
 * our safety review (2026-12-11).
 *
 * PRODUCT DECISIONS (the product owner):
 *   2026-12-01 — Smith AI suggests only passed products, but for a held not-passed position it may recommend EXITING;
 *                "they may want to keep or add". Convert held LSTs to SOL (not USDC): "Agree".
 *   2026-12-11 — "Convert to SOL (Recommended)": one swap of the WHOLE position to SOL; the staking card then picks up
 *                that SOL on the next read and suggests the best option. Shown from "$50 (Recommended)" held — the
 *                staking card's own floor. Keeping it is the "Dismiss menu (Recommended)": 1 day, 1 week, 1 month or
 *                Forever (until the situation changes), labelled Keep. Ranked after Trim and before Staking, so it can
 *                be the Top Pick: "exit card can be the top pick".
 *
 * Which tokens: of the app's four LSTs, the three that did NOT pass — mSOL (6.34), bSOL (6.95), JupSOL (6.77) — held
 * directly in the wallet (a token account: type "lst", detection "recognized_lst_mint", a raw amount), priced, worth at
 * least MIN_LST_EXIT_USD. JitoSOL passed (7.16) and never gets this card. One card per token.
 *
 * PURE over SuggestionEngineInputs: no fetching. Nothing here builds a transaction; the review's Convert to SOL runs the
 * ordinary swap flow (the lst_convert lane), and the user approves in their own wallet.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import type { SuggestionEngineInputs } from "./engineInputs";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import { SUGGESTION_ENGINE_VERSION, MIN_STAKING_SUGGESTION_USD } from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails } from "./suggestionReviewDetails";
import { SUPPORTED_LSTS } from "../wallet/lstUnderlyingNormalization";
import { buildDismissalSignature } from "../state/dismissedSuggestions";
import {
  LST_EXIT_CATEGORY_TITLE, lstExitTitle, lstExitDescription, lstExitImpact, LST_EXIT_HOLD_LABEL, LST_EXIT_SAFETY_LABEL,
  LST_EXIT_NOT_PASSED, lstExitScoreValue, LST_EXIT_APY_LABEL, LST_EXIT_SAFETY_TOOLTIP,
  LST_EXIT_WALLET_NOTE,
} from "../state/approvedCopy";

/** Shown from this value held (the staking card's floor — "$50 (Recommended)", 2026-12-11). */
export const MIN_LST_EXIT_USD = MIN_STAKING_SUGGESTION_USD;

/** The recorded vetting results of the LSTs that did not pass (stakingOptionChoice keeps the two that did). */
export const LST_EXIT_VETTING: Readonly<Record<"msol" | "bsol" | "jupsol", { score: number; vettedOn: string; reason: string }>> = {
  msol: {
    score: 6.34, vettedOn: "Aug 11, 2026",
    reason: "The main concerns were a confirmed delegation bug that resulted in about 37,000 SOL of missed staking rewards without a published postmortem, and weaker exit liquidity at larger sizes — our 50,000 mSOL test found no viable market route. Its documented 0% fee on staking rewards matched the on-chain configuration.",
  },
  bsol: {
    score: 6.95, vettedOn: "Aug 11, 2026",
    reason: "BlazeStake scored 6.95. The main concerns were that we could not verify the claimed multi-signature control over program upgrades, and the published fee information did not match the deployed configuration. The official docs state a 0% epoch fee, while the live configuration charges 5% of staking rewards.",
  },
  jupsol: {
    score: 6.77, vettedOn: "Aug 11, 2026",
    reason: "JupSOL scored 6.77 in our review. Its published fees matched the deployed configuration, but two areas reduced the score: JupSOL uses Sanctum’s modified version of the SPL Stake Pool program, and we could not verify an independent audit or reproducible build for those changes. In addition, all JupSOL stake is currently delegated to a single validator.",
  },
};

/** Stable suggestion id per token: "lst_exit_msol". */
export const lstExitSuggestionId = (productId: string): string => `lst_exit_${productId}`;

/** The card's icon: the logo of the protocol behind the token (Ashot, 2026-12-11: "show marinade logo"). */
export const LST_EXIT_ICON_PROTOCOL: Readonly<Record<"msol" | "bsol" | "jupsol", string>> = { msol: "marinade", bsol: "blazestake", jupsol: "jupiter" };

/** What the review's Convert to SOL swaps: the whole token balance (raw, 9 decimals) and its price. */
export interface LstExitExecution { suggestionId: string; mint: string; symbol: string; amountRaw: string; priceUsd: number }

const isHeldInWallet = (p: WalletPosition): boolean =>
  p.type === "lst" && p.detection === "recognized_lst_mint" && typeof p.amount === "string" && /^[1-9][0-9]*$/.test(p.amount) && p.decimals === 9;

/** PURE. One exit card per held not-passed LST worth at least MIN_LST_EXIT_USD. */
export function deriveLstExitSuggestions(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  const out: EngineSuggestion[] = [];
  const totalUsd = inputs.value.totalUsd;
  for (const productId of ["msol", "bsol", "jupsol"] as const) {
    const lst = SUPPORTED_LSTS[productId];
    if (!lst) continue;
    const held = inputs.positions.filter((p) => p.mint === lst.mint && isHeldInWallet(p));
    if (held.length === 0) continue;
    const amountRaw = held.reduce((sum, p) => sum + BigInt(p.amount as string), 0n);
    const priceUsd = held[0].priceUsd;
    if (typeof priceUsd !== "number" || !Number.isFinite(priceUsd) || priceUsd <= 0) continue;
    const tokens = Number(amountRaw) / 1e9;
    const valueUsd = tokens * priceUsd;
    if (valueUsd < MIN_LST_EXIT_USD) continue;
    const vetting = LST_EXIT_VETTING[productId];
    const apyPct = typeof held[0].apy === "number" && Number.isFinite(held[0].apy) ? held[0].apy : null;
    const tokensText = (Math.floor(tokens * 10_000) / 10_000).toLocaleString("en-US", { maximumFractionDigits: 4 });
    const usdText = `$${Math.round(valueUsd).toLocaleString("en-US")}`;
    const id = lstExitSuggestionId(productId);
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "min_trade_size", status: "passed" },
    ];
    const lstExit: LstExitExecution = { suggestionId: id, mint: lst.mint, symbol: lst.symbol, amountRaw: amountRaw.toString(), priceUsd };
    const reviewDetails = {
      ...buildReviewDetails({
        category: "lst_exit",
        actionKind: "review_only",
        guardrails,
        protocolSelection: notApplicableProtocolSelection(),
        title: lstExitTitle(lst.symbol),
        reason: lstExitDescription(lst.symbol, vetting.score),
        focusedLayout: true,
        safetyNotesOverride: [
          { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
          { kind: "informational", text: LST_EXIT_WALLET_NOTE },
        ],
        metrics: [
          { label: LST_EXIT_HOLD_LABEL, value: `${tokensText} ${lst.symbol}`, kind: "count", subValue: usdText },
          { label: LST_EXIT_SAFETY_LABEL, value: lstExitScoreValue(vetting.score), kind: "count", subValue: LST_EXIT_NOT_PASSED, tooltip: LST_EXIT_SAFETY_TOOLTIP[productId] },
          ...(apyPct != null ? [{ label: LST_EXIT_APY_LABEL, value: `${apyPct.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`, kind: "count" as const }] : []),
        ],
        involvedAssets: [{ symbol: lst.symbol, valueUsd, amount: tokens, role: "source_asset", mint: lst.mint, icon: `assets/icons/token/${productId}.svg` }],
        calculations: [],
      }),
      lstExit,
    };
    out.push({
      id,
      category: "lst_exit",
      reason_codes: ["lst_not_passed_vetting"],
      title_key: "suggestion.lst_exit.title",
      description_key: "suggestion.lst_exit.description",
      titleOverride: lstExitTitle(lst.symbol),
      iconProtocolId: LST_EXIT_ICON_PROTOCOL[productId],
      descriptionOverride: lstExitDescription(lst.symbol, vetting.score),
      impactTextOverride: lstExitImpact(tokensText, lst.symbol),
      is_actionable: true,
      action_kind: "review_only",
      is_top_pick: false,
      amount: { valueUsd, label: LST_EXIT_CATEGORY_TITLE },
      from: { symbol: lst.symbol, bucket: "crypto" },
      protocolSelection: notApplicableProtocolSelection(),
      reviewDetails,
      // KEEP IT (the Dismiss menu): the situation is this token, its rough share of the portfolio and its review score —
      // a holding that grows a lot, or a changed score, brings the card back.
      dismissalSignature: buildDismissalSignature("lst_exit", [{
        positionId: lst.mint,
        portfolioSharePct: typeof totalUsd === "number" && totalUsd > 0 ? (valueUsd / totalUsd) * 100 : null,
        apyPct: null,
        reasons: [`score_${vetting.score}`],
      }]),
      scores: { impact: typeof totalUsd === "number" && totalUsd > 0 ? Math.min(valueUsd / totalUsd, 1) : 0, urgency: 0.4, efficiency: 0.6 },
      guardrails,
      engine_version: SUGGESTION_ENGINE_VERSION,
      timestamp: generatedAt,
    });
  }
  return out;
}
