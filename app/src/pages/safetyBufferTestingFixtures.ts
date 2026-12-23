/**
 * safetyBufferTestingFixtures — Step 21C. Deterministic, RPC-independent Safety Buffer states for the /testing
 * gallery. Each fixture runs the PRODUCTION canonical coverage (`computeSafetyBufferCoverage`) and/or a canonical
 * coverage literal, the PRODUCTION assessment (`deriveSafetyBufferAssessment`), and the PRODUCTION card mapper
 * (`buildSafetyBufferCardFromAssessment`). The gallery renders the production SuggestionCard + SuggestionReviewModal.
 * No hand-built card, no testing-only financial logic.
 *
 * Honest by construction: a definite card amount is the CONFIRMED minimum shortfall (never the worst case, never a
 * plan amount); unresolved coverage shows NO definite amount; below-$50 is informational; target/coverage-unavailable
 * are informational. Coverage identity + verified-liquidity classification is unchanged (the real 17B methodology).
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { computeSafetyBufferCoverage, type SafetyBufferCoverage } from "../wallet/safetyBufferCoverage";
import {
  deriveSafetyBufferAssessment,
  type SafetyBufferAssessment,
  type SafetyBufferContributionPlanInput,
} from "../suggestions/safetyBufferAssessment";
import { buildSafetyBufferCardFromAssessment } from "../suggestions/bufferSuggestion";
import { deriveBufferPositionReview } from "../suggestions/bufferPositionVetting";
import type { EngineSuggestion } from "../suggestions/engineTypes";
import { buildBufferMoveLendReview, buildBufferWithdrawLendReview, bufferMoveUsd, deriveBufferMoveAction, deriveBufferWithdrawAction } from "../suggestions/lendExecution/bufferMove";
import type { RailLendReview } from "../suggestions/lendExecution/lendReviewModels";
import { bufferMoveMarketSnapshot, bufferMoveVaultRow } from "./bufferMoveWalkthroughFixtures";

const GEN = 1_700_000_000_000;
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

const w = (o: Partial<WalletPosition>): WalletPosition => ({ id: "x", source: "wallet", type: "token", symbol: "X", name: "X", amount: "1", detection: "direct_wallet_balance", valueUsd: 100, ...o });
const usdc = (v: number, id = "usdc") => w({ id, symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(v * 1e6)), uiAmount: v, decimals: 6, priceUsd: 1, valueUsd: v });
const usdt = (v: number, id = "usdt") => w({ id, symbol: "USDT", name: "Tether USD", mint: USDT, amount: String(Math.round(v * 1e6)), uiAmount: v, decimals: 6, priceUsd: 1, valueUsd: v });
const frozenT22 = (v: number) => w({ id: "t22", symbol: "USDC", name: "USDC (Token-2022)", mint: "Usdc2022Mint1111", amount: String(v), uiAmount: v, priceUsd: 1, valueUsd: v, withdrawalState: "currently_unavailable" });
const hookUnresolvedT22 = (v: number) => w({ id: "hook", symbol: "USDC", name: "USDC (hook)", mint: "UsdcHookMint1111", amount: String(v), uiAmount: v, priceUsd: 1, valueUsd: v, withdrawalState: "unresolved" });
const kaminoLiquid = (v: number) => w({ id: "kd", type: "protocol", symbol: "USDC", name: "USDC on Kamino", protocol: "Kamino", candidateId: "kamino_usdc_lending", existingPositionOnly: true, withdrawalState: "fully_withdrawable", recognizedValueUsd: v, liquidValueUsd: v, valueUsd: v, mint: USDC });
/**
 * A detected Kamino curated-vault USDC position (any curator), identified by canonical vault address. The buffer
 * vetting resolves product/curator/address dynamically from `curatedLending` — NO curator is special-cased.
 */
const curatedVault = (opts: { product: string; curator: string; vault: string; amount?: number | null }): WalletPosition =>
  w({
    id: "cv", type: "protocol", symbol: "USDC", name: `${opts.product} USDC`, protocol: "Kamino", existingPositionOnly: true, withdrawalState: "unresolved",
    recognizedValueUsd: opts.amount ?? null, uiAmount: opts.amount ?? undefined, valueUsd: opts.amount ?? null, mint: USDC,
    curatedLending: { protocol: "Kamino", productName: opts.product, curator: opts.curator, vaultAddress: opts.vault, detectionConfidence: "high" },
  });
const sentoraUnresolved = (v: number) => curatedVault({ product: "Sentora USDC", curator: "Sentora", vault: "Sentora1Vau1t111111111111111111111111111111", amount: v });
// Same curated-vault identity but the USDC amount cannot be attributed (no recognized value / uiAmount) → amount unknown.
const steakhouseNoAmount = () => curatedVault({ product: "Steakhouse USDC Vault", curator: "Steakhouse Financial", vault: "HDsayqAsDWy3QvANGqh2yNraqcD8Fnjgh73Mhb3WRS5E", amount: null });
// An existing-position stable that could NOT be resolved to a canonical identity (no curatedLending) → generic fallback.
const unmappedVaultUnresolved = (v: number) => w({ id: "uv", type: "protocol", symbol: "USDC", name: "Unknown vault USDC", protocol: "Kamino", existingPositionOnly: true, withdrawalState: "unresolved", recognizedValueUsd: v, uiAmount: v, valueUsd: v, mint: USDC });
const borrowed = (v: number) => w({ id: "hb", type: "protocol", symbol: "USDH", name: "USDH loan", side: "borrowed", valueUsd: v, uiAmount: 1, amount: "1" });

/** A canonical coverage literal for a precise interval state (no position reclassification). */
const cov = (o: { target: number; verified: number; unresolved?: number; unknownMag?: boolean; state: SafetyBufferCoverage["coverageState"] }): SafetyBufferCoverage => {
  const unresolved = o.unresolved ?? 0;
  return { requiredBufferUsd: o.target, recognizedStableValueUsd: o.verified + unresolved, verifiedLiquidStableValueUsd: o.verified, delayedStableValueUsd: 0, unavailableStableValueUsd: 0, unresolvedStableValueUsd: unresolved, hasUnknownUnresolvedMagnitude: o.unknownMag ?? false, shortfallUsd: Math.max(o.target - o.verified, 0), coverageRatio: o.target > 0 ? o.verified / o.target : 1, fullyFunded: o.state === "complete", coverageState: o.state, unresolvedReasons: [], sources: [] };
};

export interface SafetyBufferTestingFixture {
  id: string;
  label: string;
  assessment: SafetyBufferAssessment;
  card: EngineSuggestion | null;
  /** THE IN-APP MOVE (2026-12-17): the two steps its review's footer runs, when the card is the executable variant. */
  lendReview?: RailLendReview;
  /** TRY AGAIN (2026-12-17): open the review as it is after a Try Again that still could not read the amount. */
  readRetryPreset?: "failed";
}

function fx(id: string, label: string, coverage: SafetyBufferCoverage | null, expenses: number | null, months: number | null, plan?: SafetyBufferContributionPlanInput | null): SafetyBufferTestingFixture {
  const assessment = deriveSafetyBufferAssessment({ coverage, monthlyExpensesUsd: expenses, targetMonths: months, contributionPlan: plan ?? null, generatedAt: GEN });
  return { id, label, assessment, card: buildSafetyBufferCardFromAssessment(assessment, GEN) };
}
/** Coverage-class fixtures: run the REAL production coverage over positions, then the assessment + mapper. */
function fxReal(id: string, label: string, positions: WalletPosition[], expenses: number, months: number): SafetyBufferTestingFixture {
  const coverage = computeSafetyBufferCoverage(positions, expenses * months);
  const assessment = deriveSafetyBufferAssessment({ coverage, monthlyExpensesUsd: expenses, targetMonths: months, bufferPositionReview: deriveBufferPositionReview(coverage, positions), generatedAt: GEN });
  return { id, label, assessment, card: buildSafetyBufferCardFromAssessment(assessment, GEN) };
}

/**
 * THE SAFETY BUFFER MOVE (product decision 2026-12-16): the production chain — coverage → review → assessment → the
 * move (deriveBufferMoveAction, on the Kamino SOL/BTC read the tests captured) → the card. A REAL vault row
 * ("kamino-vault-<address>", source kamino) — the older "cv" rows above are not vault rows, so they stay review-only.
 */
function fxMove(id: string, label: string, positions: WalletPosition[], expenses: number, months: number, profile: string, market: "fresh" | "stale" = "fresh"): SafetyBufferTestingFixture {
  const coverage = computeSafetyBufferCoverage(positions, expenses * months);
  const review = deriveBufferPositionReview(coverage, positions);
  const assessment = deriveSafetyBufferAssessment({ coverage, monthlyExpensesUsd: expenses, targetMonths: months, bufferPositionReview: review, generatedAt: GEN });
  const move = deriveBufferMoveAction({
    dataMode: "real_wallet", review: assessment.bufferPositionReview, positions, gapUsd: assessment.verifiedOnlyShortfallUsd,
    userRiskProfileId: profile, market: bufferMoveMarketSnapshot(GEN, market), generatedAt: new Date(GEN).toISOString(),
  });
  const withdraw = deriveBufferWithdrawAction({ dataMode: "real_wallet", review: assessment.bufferPositionReview, positions, userRiskProfileId: profile, generatedAt: new Date(GEN).toISOString(), buffer: { nowUsd: coverage.verifiedLiquidStableValueUsd, targetUsd: assessment.targetUsd, targetMonths: assessment.targetMonths } });
  const card = buildSafetyBufferCardFromAssessment(assessment, GEN, {
    move: move ? bufferMoveUsd(move) : null, withdrawOnly: move ? null : { inApp: withdraw != null, nowUsd: coverage.verifiedLiquidStableValueUsd },
  });
  const lendReview = card == null ? null : move ? buildBufferMoveLendReview(card.id, move) : withdraw ? buildBufferWithdrawLendReview(card.id, withdraw) : null;
  return { id, label, assessment, card, ...(lendReview ? { lendReview } : {}) };
}
/** An Allez vault row as the wallet read makes one, with a sourced value — or none (`valueUsd` null, amount still known). */
const allezVault = (v: number) => bufferMoveVaultRow(v);
const steakhouseVault = (v: number) => bufferMoveVaultRow(v, "HDsayqAsDWy3QvANGqh2yNraqcD8Fnjgh73Mhb3WRS5E", "Steakhouse USDC Vault", "Steakhouse Financial");
const genericVaultNullValue = (v: number) => ({ ...bufferMoveVaultRow(v, "GenericVau1tNoVa1ue111111111111111111111111", "Kamino Private Credit USDC", "Kamino"), valueUsd: null, recognizedValueUsd: null } as unknown as WalletPosition);

export function getSafetyBufferTestingFixtures(): SafetyBufferTestingFixture[] {
  return [
    // ---- Target availability ----
    fx("target_missing", "1. Missing target inputs (no risk/months) → informational setup state", cov({ target: 3000, verified: 100, state: "incomplete" }), 1000, null),
    fx("target_missing_expenses", "2. Missing monthly expenses → informational setup state", cov({ target: 3000, verified: 100, state: "incomplete" }), null, 3),
    fx("target_zero_expenses", "3. Zero expenses → informational setup state", null, 0, 3),
    fx("target_low", "4. Valid low-risk 6-month target ($6,000)", cov({ target: 6000, verified: 4000, state: "incomplete" }), 1000, 6),
    fx("target_medium", "5. Valid medium-risk 3-month target ($3,000)", cov({ target: 3000, verified: 2000, state: "incomplete" }), 1000, 3),
    fx("target_high", "6. Valid high-risk 1-month target ($1,000)", cov({ target: 1000, verified: 400, state: "incomplete" }), 1000, 1),

    // ---- Complete ----
    fx("complete_exact", "7. Verified coverage exactly at target → no card", cov({ target: 3000, verified: 3000, state: "complete" }), 1000, 3),
    fx("complete_above", "8. Verified coverage above target → no card", cov({ target: 3000, verified: 4200, state: "complete" }), 1000, 3),

    // ---- Definite incomplete ----
    fx("definite_no_unresolved", "9. No unresolved value → confirmed gap = worst-case ($1,000)", cov({ target: 3000, verified: 2000, state: "incomplete" }), 1000, 3),
    fx("definite_range", "10. Known unresolved still insufficient → confirmed $500 vs worst-case $1,000 (range)", cov({ target: 3000, verified: 2000, unresolved: 500, state: "incomplete" }), 1000, 3),
    fx("definite_exact_50", "11. Confirmed gap exactly $50 → review-only actionable", cov({ target: 3000, verified: 2950, state: "incomplete" }), 1000, 3),
    fx("definite_below_50", "12. Confirmed gap $49.99 → informational 'nearly funded'", cov({ target: 3000, verified: 2950.01, state: "incomplete" }), 1000, 3),
    fx("definite_large", "13. Large confirmed gap ($2,200)", cov({ target: 3000, verified: 800, state: "incomplete" }), 1000, 3),
    fx("definite_cents", "14. Cents preserved (verified $2,900.50, target $3,000.25 → $99.75)", cov({ target: 3000.25, verified: 2900.50, state: "incomplete" }), 1000.0833333, 3),

    // ---- Plan-backed ----
    fx("plan_full", "15. Plan-backed: next contribution fully covers the confirmed gap", cov({ target: 3000, verified: 2000, state: "incomplete" }), 1000, 3, { planIsReady: true, planIsRange: false, plannedContributionUsd: 1000 }),
    fx("plan_partial", "16. Plan-backed partial: the review asks for this contribution ($400), says what is still needed ($600)", cov({ target: 3000, verified: 2000, state: "incomplete" }), 1000, 3, { planIsReady: true, planIsRange: false, plannedContributionUsd: 400 }),
    fx("plan_range", "17. Plan-backed contribution range: the review asks for its top ($600), capped at the gap", cov({ target: 3000, verified: 2000, state: "incomplete" }), 1000, 3, { planIsReady: true, planIsRange: true, plannedContributionMinUsd: 200, plannedContributionMaxUsd: 600 }),

    // ---- Unresolved ----
    fx("unresolved_closes", "18. Known unresolved value could exactly close target → no definite amount", cov({ target: 3000, verified: 2000, unresolved: 1000, state: "unresolved" }), 1000, 3),
    fx("unresolved_exceeds", "19. Known unresolved value could exceed target → no definite amount", cov({ target: 3000, verified: 2000, unresolved: 1500, state: "unresolved" }), 1000, 3),
    fx("unresolved_unknown", "20. Unknown unresolved magnitude → exact gap could not be determined", cov({ target: 3000, verified: 2000, unknownMag: true, state: "unresolved" }), 1000, 3),
    fx("unresolved_plan", "21. Unresolved + plan metadata → plan never presented as required", cov({ target: 3000, verified: 2000, unresolved: 1000, state: "unresolved" }), 1000, 3, { planIsReady: true, planIsRange: false, plannedContributionUsd: 1000 }),

    // ---- Coverage classes (REAL production coverage) ----
    fxReal("class_usdc", "22. Direct-wallet canonical USDC counts in full", [usdc(2000)], 1000, 3),
    // AMENDED 2026-12-22: was "23. Direct-wallet canonical USDT counts in full" — owner decision 2026-12-22 ("Remove now",
    // safetyBufferAssetsAmendment): wallet USDT is no longer a Safety Buffer asset.
    fxReal("class_usdt", "23. Direct-wallet USDT does not count (owner decision 2026-12-22) → the whole target is the gap", [usdt(2000)], 1000, 3),
    fxReal("class_frozen_t22", "24. Frozen Token-2022 stable → 0 verified (excluded), definite gap", [usdc(1000), frozenT22(2000)], 1000, 3),
    fxReal("class_hook_unresolved", "25. Transfer-hook unresolved stable → coverage unresolved (no definite gap)", [usdc(1000), hookUnresolvedT22(2500)], 1000, 3),
    fxReal("class_kamino_liquid", "26. Kamino verified-withdrawable principal counts", [usdc(1000), kaminoLiquid(2500)], 1000, 3),
    fxReal("class_unmapped_unresolved", "27. Unmapped existing-position stable unresolved → coverage unresolved (generic)", [usdc(1000), unmappedVaultUnresolved(2500)], 1000, 3),
    fxReal("class_borrowed", "28. Borrowed stablecoin never counts (excluded)", [usdc(2000), borrowed(5000)], 1000, 3),
    fxReal("class_complete_usdc", "29. Enough direct USDC → complete, no card", [usdc(3200)], 1000, 3),

    // ---- Unvetted Kamino lending / curated-vault USDC (ANY curator) → specific "Review Your Safety Buffer USDC" ----
    // The detected USDC is already EXCLUDED from coverage; product/curator/address resolve dynamically (no curator is
    // special-cased — Allez/Sentora/Steakhouse all flow through the same path).
    // AMENDED 2026-12-17 (owner): 30, 32 and 36 use real vault rows on a Low profile, so they show the in-app withdrawal a real wallet gets.
    fxMove("position_allez", "30. Unvetted Allez USDC (Allez Labs) → withdraw in the app (Low profile, one approval)", [usdc(1000), allezVault(2000)], 1000, 3, "low"),
    fxReal("position_sentora", "31. Unvetted Sentora USDC (Sentora) → specific card, curator resolved dynamically", [usdc(1000), sentoraUnresolved(2000)], 1000, 3),
    fxMove("position_steakhouse", "32. Unvetted Steakhouse USDC Vault (Steakhouse Financial) → withdraw in the app (Low profile; not special-cased)", [usdc(1000), steakhouseVault(2000)], 1000, 3, "low"),
    fxReal("position_no_amount", "33. Vault amount couldn't be read → Try Again (reads the wallet again; here it fails after a moment)", [usdc(1000), steakhouseNoAmount()], 1000, 3),
    { ...fxReal("position_no_amount_retry_failed", "33b. Vault amount still couldn't be read after Try Again → same text, Open Kamino beside Try Again", [usdc(1000), steakhouseNoAmount()], 1000, 3), readRetryPreset: "failed" },
    fxReal("position_low_confidence", "34. Unresolvable position (no canonical identity) → generic 'Verify Your Safety Buffer' fallback", [usdc(1000), unmappedVaultUnresolved(2000)], 1000, 3),
    fxReal("position_approved_kamino", "35. Approved Kamino SOL/BTC Market position → normal rules (no review/move), definite shortfall", [usdc(500), kaminoLiquid(2000)], 1000, 3),
    fxMove("position_plus_shortfall", "36. Unvetted position PLUS an additional shortfall → withdraw in the app; still short after (Low profile)", [usdc(1000), allezVault(2000)], 2000, 3, "low"),
    // ---- The in-app Safety Buffer move (product decision 2026-12-16) — NEW WORDING for review (2026-12-17) ----
    fxMove("position_move_medium", "37. Move (Medium) — the owner's example: $1,000 wallet, $5,000 Allez, $3,000 target → withdraw all, deposit the $2,000 gap into Kamino SOL/BTC, $3,000 stays", [usdc(1000), allezVault(5000)], 1000, 3, "medium"),
    fxMove("position_move_high", "38. Move (High) — the same move for a High profile ($6,000 target: deposit $5,000, nothing stays)", [usdc(1000), allezVault(5000)], 1000, 6, "high"),
    fxMove("position_move_vault_smaller", "39. Move — vault smaller than the gap ($1,500 vs $2,000): step 2 deposits all of it, nothing stays", [usdc(1000), allezVault(1500)], 1000, 3, "medium"),
    fxMove("position_move_low", "40. Low profile — withdraw only (no Kamino lending for Low): everything to the wallet, in the app, one approval", [usdc(1000), allezVault(5000)], 1000, 3, "low"),
    fxMove("position_move_no_rate", "41. Medium, no trusted Kamino SOL/BTC rate (read too old) — no move, so withdraw only (in the app, one approval)", [usdc(1000), allezVault(5000)], 1000, 3, "medium", "stale"),
    fxMove("position_move_generic_null_value", "42. Move — a vault row with no USD value but a known USDC amount: figures from the amount", [usdc(1000), genericVaultNullValue(5000)], 1000, 3, "medium"),
  ];
}
