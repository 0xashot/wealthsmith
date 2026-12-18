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
 * AMENDED 2026-12-14 (stakingVettingReview20261214): JupSOL now passes (7.07 — "only top 2 passes": JitoSOL and JupSOL),
 * so it no longer gets this card; bSOL's re-review is 6.86, still not passed.
 * Which tokens: of the app's four LSTs, the two that did NOT pass — mSOL (6.34) and bSOL (6.86) — held
 * directly in the wallet (a token account: type "lst", detection "recognized_lst_mint", a raw amount), priced, worth at
 * least MIN_LST_EXIT_USD. JitoSOL (7.08) and JupSOL (7.07) passed and never get this card. One card per token.
 *
 * SANCTUM PART 2 (Ashot, 2026-12-14): every held Sanctum-list token gets the same card ("One card per token", largest
 * first). A list token has no review of its own; it is shown under its program's group review (the Vetting page's group
 * rows, stakingVettingReview20261214): SanctumSpl → Validator LSTs, SanctumSplMulti → Multi-validator LSTs, Spl →
 * Independent stake-pool LSTs. INF (SPool) uses its own row (6.02). stSOL (Lido) has no review and earns nothing. Ids are by MINT
 * (`lst_exit_<mint>`) — list symbols are not unique. The four app LSTs never come through here (they are not "sanctum"
 * rows), so mSOL and bSOL keep their cards and ids.
 *
 * stSOL EXIT (owner decision, Ashot 2026-12-18, "yes"): Lido's withdrawals fail, so selling is the only way out, below
 * Lido's backing. The card says so and shows the gap ("Below Lido's backing: about 14%") from the live backing
 * (liveMarket.lidoBacking, read on our server) and the wallet read's own stSOL and SOL prices (stsolBackingGap). Without
 * a backing — or a SOL price — the figure is hidden and the text drops its percentage; never an old number. With both
 * read but the market under 1% below the backing (or at or above it), the figure is hidden and the text drops the
 * comparison as well (review 2026-12-18). Keep stays
 * an offered choice through the wording only: the rank, scores and Keep signature are unchanged.
 *
 * PURE over SuggestionEngineInputs: no fetching. Nothing here builds a transaction; the review's Convert to SOL runs the
 * ordinary swap flow (the lst_convert lane), and the user approves in their own wallet.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { cleanIconUrl } from "../wallet/tokenListings";
import type { SuggestionEngineInputs } from "./engineInputs";
import type { EngineSuggestion, SuggestionGuardrail } from "./engineTypes";
import { SUGGESTION_ENGINE_VERSION, MIN_STAKING_SUGGESTION_USD } from "./engineThresholds";
import { notApplicableProtocolSelection } from "./protocolSelection";
import { buildReviewDetails } from "./suggestionReviewDetails";
import { SUPPORTED_LSTS } from "../wallet/lstUnderlyingNormalization";
import { buildDismissalSignature } from "../state/dismissedSuggestions";
import { STAKING_REVIEW_ROWS, STAKING_VETTING_DECISION } from "./stakingVettingReview20261214";
import {
  LST_EXIT_CATEGORY_TITLE, lstExitTitle, lstExitDescription, lstExitImpact, LST_EXIT_HOLD_LABEL, LST_EXIT_SAFETY_LABEL,
  LST_EXIT_NOT_PASSED, lstExitScoreValue, LST_EXIT_APY_LABEL, LST_EXIT_SAFETY_TOOLTIP,
  LST_EXIT_WALLET_NOTE, lstExitGroupDescription, LST_EXIT_GROUP_NAME, LST_EXIT_GROUP_SAFETY_TOOLTIP,
  STSOL_BACKING_GAP_LABEL, stsolBackingGapTooltip, stsolBackingGapValue, stsolExitDescription,
} from "../state/approvedCopy";
import { formatBacking, formatMarket, stsolCardGap } from "./stsolBackingGap";
import type { LidoBackingFigure } from "./marketData/marketDataContracts";

/** Shown from this value held (the staking card's floor — "$50 (Recommended)", 2026-12-11). */
export const MIN_LST_EXIT_USD = MIN_STAKING_SUGGESTION_USD;

/** The recorded vetting results of the LSTs that did not pass (stakingOptionChoice keeps the two that did). */
export const LST_EXIT_VETTING: Readonly<Record<"msol" | "bsol", { score: number; vettedOn: string; reason: string }>> = {
  msol: {
    score: 6.34, vettedOn: "Aug 11, 2026",
    reason: "The main concerns were a confirmed delegation bug that resulted in about 37,000 SOL of missed staking rewards without a published postmortem, and weaker exit liquidity at larger sizes — our 50,000 mSOL test found no viable market route. Its documented 0% fee on staking rewards matched the on-chain configuration.",
  },
  // Re-reviewed 2026-12-14 (stakingVettingReview20261214) — the Vetting page's own reason, word for word.
  bsol: {
    score: STAKING_REVIEW_ROWS.bsol.aggregate, vettedOn: STAKING_VETTING_DECISION.vettedOn,
    reason: "BlazeStake falls short of our vetting standard because a single key can raise the pool’s fee to 100% of staking rewards and change deposit fees immediately. The pool takes 5% of staking rewards, while its fee page lists 0%. Software upgrades require approval from 6 of 10 signers and can take effect as soon as they’re approved.",
  },
};

/** Stable suggestion id per token: "lst_exit_msol". */
export const lstExitSuggestionId = (productId: string): string => `lst_exit_${productId}`;

/** The card's icon: the logo of the protocol behind the token (Ashot, 2026-12-11: "show marinade logo"). */
export const LST_EXIT_ICON_PROTOCOL: Readonly<Record<"msol" | "bsol", string>> = { msol: "marinade", bsol: "blazestake" };

/**
 * A Sanctum-list token's review, by its list program. A group row's score and date come from the December record;
 * INF's own row is the August review (Vetting page: "INF multi-LST pool", 6.02). "Lido" (stSOL): no review.
 */
export type LstExitListReview =
  | { kind: "group"; group: "sanctumValidatorGroup" | "sanctumMultiGroup" | "stakePoolGroup"; score: number; vettedOn: string }
  | { kind: "own"; product: "inf"; score: number; vettedOn: string }
  | { kind: "none"; product: "stsol" };

const GROUP_BY_PROGRAM: Readonly<Record<string, "sanctumValidatorGroup" | "sanctumMultiGroup" | "stakePoolGroup">> = {
  SanctumSpl: "sanctumValidatorGroup",
  SanctumSplMulti: "sanctumMultiGroup",
  Spl: "stakePoolGroup",
};

/** PURE. The review a list token is shown under, or null for a program with none (SOL itself, mSOL — never here). */
export function lstExitListReview(program: string | undefined): LstExitListReview | null {
  const group = program ? GROUP_BY_PROGRAM[program] : undefined;
  if (group) return { kind: "group", group, score: STAKING_REVIEW_ROWS[group].aggregate, vettedOn: STAKING_VETTING_DECISION.vettedOn };
  if (program === "SPool") return { kind: "own", product: "inf", score: 6.02, vettedOn: "Aug 11, 2026" };
  if (program === "Lido") return { kind: "none", product: "stsol" };
  return null;
}

/** What the review's Convert to SOL swaps: the whole token balance (raw, 9 decimals) and its price. */
export interface LstExitExecution {
  suggestionId: string; mint: string; symbol: string; amountRaw: string; priceUsd: number;
  /** stSOL only (2026-12-18): the backing its gap was measured against — for the review in Demo Mode only (engineTypes). */
  cardLidoBacking?: LidoBackingFigure | null;
}

/** The wallet's own SOL price (a priced, liquid wallet SOL row), for the stSOL card's market figure. */
const walletSolPriceUsd = (positions: WalletPosition[]): number | null => {
  const sol = positions.find((p) => (p.symbol === "SOL" || p.symbol === "WSOL") && (p.type === "native" || p.type === "token") && p.source === "wallet"
    && typeof p.priceUsd === "number" && Number.isFinite(p.priceUsd) && p.priceUsd > 0);
  return sol ? (sol.priceUsd as number) : null;
};

const isHeldInWallet = (p: WalletPosition): boolean =>
  p.type === "lst" && p.detection === "recognized_lst_mint" && typeof p.amount === "string" && /^[1-9][0-9]*$/.test(p.amount) && p.decimals === 9;

/** PURE. One exit card per held not-passed LST worth at least MIN_LST_EXIT_USD, largest first. */
export function deriveLstExitSuggestions(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  const cards = [...deriveAppLstExits(inputs, generatedAt), ...deriveListLstExits(inputs, generatedAt)];
  // Largest first (Ashot, 2026-12-14). Ties keep the order above: mSOL, bSOL, then list tokens.
  return cards
    .map((card, i) => ({ card, i }))
    .sort((a, b) => (b.card.amount?.valueUsd ?? 0) - (a.card.amount?.valueUsd ?? 0) || a.i - b.i)
    .map((x) => x.card);
}

/** mSOL and bSOL — the app's two not-passed LSTs. */
function deriveAppLstExits(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  const out: EngineSuggestion[] = [];
  const totalUsd = inputs.value.totalUsd;
  for (const productId of ["msol", "bsol"] as const) {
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
        reason: lstExitDescription(lst.symbol),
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
      descriptionOverride: lstExitDescription(lst.symbol),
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

/** Held Sanctum-list tokens (source "sanctum"), one card per mint, under their group review (Sanctum Part 2). */
function deriveListLstExits(inputs: SuggestionEngineInputs, generatedAt: number): EngineSuggestion[] {
  const out: EngineSuggestion[] = [];
  const totalUsd = inputs.value.totalUsd;
  const byMint = new Map<string, WalletPosition[]>();
  for (const p of inputs.positions) {
    if (p.source !== "sanctum" || !isHeldInWallet(p) || typeof p.mint !== "string") continue;
    byMint.set(p.mint, [...(byMint.get(p.mint) ?? []), p]);
  }
  for (const [mint, held] of byMint) {
    const review = lstExitListReview(held[0].lstProgram);
    if (review == null) continue;
    const symbol = held[0].symbol;
    const amountRaw = held.reduce((sum, p) => sum + BigInt(p.amount as string), 0n);
    const priceUsd = held[0].priceUsd;
    if (typeof priceUsd !== "number" || !Number.isFinite(priceUsd) || priceUsd <= 0) continue;
    const tokens = Number(amountRaw) / 1e9;
    const valueUsd = tokens * priceUsd;
    if (valueUsd < MIN_LST_EXIT_USD) continue;
    const apyPct = typeof held[0].apy === "number" && Number.isFinite(held[0].apy) ? held[0].apy : null;
    const tokensText = (Math.floor(tokens * 10_000) / 10_000).toLocaleString("en-US", { maximumFractionDigits: 4 });
    const usdText = `$${Math.round(valueUsd).toLocaleString("en-US")}`;
    const id = lstExitSuggestionId(mint);
    // stSOL only: the gap to Lido's backing, when the backing and both prices are live (2026-12-18).
    const gap = review.kind === "none" ? stsolCardGap(priceUsd, walletSolPriceUsd(inputs.positions), inputs.liveMarket?.lidoBacking ?? null) : null;
    const description = review.kind === "group"
      ? lstExitGroupDescription(symbol, LST_EXIT_GROUP_NAME[review.group])
      : review.kind === "own" ? lstExitDescription(symbol) : stsolExitDescription(gap == null ? "not_measured" : gap.pct == null ? "no_gap" : String(gap.pct));
    const gapFact = gap?.pct != null
      ? [{ label: STSOL_BACKING_GAP_LABEL, value: stsolBackingGapValue(String(gap.pct)), kind: "count" as const, tooltip: stsolBackingGapTooltip(formatBacking(gap.backingSolPerStSol), formatMarket(gap.marketSolPerStSol)) }]
      : [];
    // stSOL has no Safety review row (Ashot, 2026-12-18: "we can remove safety review from this case"; it said "Not
    // reviewed"). The Keep signature still records "not_reviewed" below, so a card already kept stays kept.
    const safetyFact = review.kind === "none"
      ? null
      : {
          label: LST_EXIT_SAFETY_LABEL, value: lstExitScoreValue(review.score), kind: "count" as const, subValue: LST_EXIT_NOT_PASSED,
          tooltip: LST_EXIT_GROUP_SAFETY_TOOLTIP[review.kind === "group" ? review.group : review.product],
        };
    const guardrails: SuggestionGuardrail[] = [
      { code: "pricing_available", status: "passed" },
      { code: "min_trade_size", status: "passed" },
    ];
    const lstExit: LstExitExecution = { suggestionId: id, mint, symbol, amountRaw: amountRaw.toString(), priceUsd, ...(gap?.pct != null ? { cardLidoBacking: inputs.liveMarket?.lidoBacking ?? null } : {}) };
    const reviewDetails = {
      ...buildReviewDetails({
        category: "lst_exit",
        actionKind: "review_only",
        guardrails,
        protocolSelection: notApplicableProtocolSelection(),
        title: lstExitTitle(symbol),
        reason: description,
        focusedLayout: true,
        safetyNotesOverride: [
          { kind: "no_auto_move", text: "WealthSmith does not move funds for you." },
          { kind: "informational", text: LST_EXIT_WALLET_NOTE },
        ],
        metrics: [
          { label: LST_EXIT_HOLD_LABEL, value: `${tokensText} ${symbol}`, kind: "count", subValue: usdText },
          ...gapFact,
          ...(safetyFact ? [safetyFact] : []),
          ...(apyPct != null ? [{ label: LST_EXIT_APY_LABEL, value: `${apyPct.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`, kind: "count" as const }] : []),
        ],
        involvedAssets: [{ symbol, valueUsd, amount: tokens, role: "source_asset", mint }],
        calculations: [],
      }),
      lstExit,
    };
    const scoreReason = review.kind === "none" ? "not_reviewed" : `score_${review.score}`;
    out.push({
      id,
      category: "lst_exit",
      reason_codes: ["lst_not_passed_vetting"],
      title_key: "suggestion.lst_exit.title",
      description_key: "suggestion.lst_exit.description",
      titleOverride: lstExitTitle(symbol),
      // The token's own list logo first (hSOL, BNSOL, stSOL, INF), re-checked against the allow-listed hosts (Ashot,
      // 2026-12-15: "we don't have logo for hSOL"); without one, Sanctum's logo for a token on Sanctum's own programs
      // (definSOL), else the generic icon.
      ...(held[0].logoUrl && cleanIconUrl(held[0].logoUrl) ? { iconUrl: cleanIconUrl(held[0].logoUrl)! } : held[0].protocol === "Sanctum" ? { iconProtocolId: "sanctum" } : {}),
      descriptionOverride: description,
      impactTextOverride: lstExitImpact(tokensText, symbol),
      is_actionable: true,
      action_kind: "review_only",
      is_top_pick: false,
      amount: { valueUsd, label: LST_EXIT_CATEGORY_TITLE },
      from: { symbol, bucket: "crypto" },
      protocolSelection: notApplicableProtocolSelection(),
      reviewDetails,
      dismissalSignature: buildDismissalSignature("lst_exit", [{
        positionId: mint,
        portfolioSharePct: typeof totalUsd === "number" && totalUsd > 0 ? (valueUsd / totalUsd) * 100 : null,
        apyPct: null,
        reasons: [scoreReason],
      }]),
      scores: { impact: typeof totalUsd === "number" && totalUsd > 0 ? Math.min(valueUsd / totalUsd, 1) : 0, urgency: 0.4, efficiency: 0.6 },
      guardrails,
      engine_version: SUGGESTION_ENGINE_VERSION,
      timestamp: generatedAt,
    });
  }
  return out;
}
