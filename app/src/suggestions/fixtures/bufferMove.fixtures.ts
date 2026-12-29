/**
 * bufferMove — the Safety Buffer may be up to 100% in Kamino SOL/BTC for Medium/High (and Very High since 2026-12-25), and the Safety Buffer card that
 * finds USDC in an unvetted Kamino vault becomes an in-app two-step move (product decision 2026-12-16,
 * directUsdcLendingBufferFullAmendment). Checks:
 *   BM-1   the amendment record: validation, ids, attribution, the four quotes verbatim, option, worked example, scope
 *   BM-2   S.1, the Dec 1 record and the 5.93 assessment are untouched
 *   BM-3   the ONE accessor: 100% for Medium, High and Very High, 0 for every other profile
 *   BM-4   the Earn card's sizing reads the one accessor, never the Dec 1 function
 *   BM-5   the Earn Yield deposit at 100% (and the complete-first gate, the Kamino-held subtraction, Low unchanged)
 *   BM-6   the gap and the planned deposit (the owner's example; vault smaller than the gap; under $1)
 *   BM-7   the cap after step 1: min(gap, arrived), cents down; the remainder is never in the request
 *   BM-8   executable vs review-only (profiles, rows, rate, deposits, emergency, capacity, demo)
 *   BM-9   what the review's footer runs (vault "all", then the gap)
 *   BM-10  wording: approved markers (Ashot approved it 2026-12-17), title case, what the copy says
 *   BM-11  wiring (source): contexts only when given, the review modal's lend footer, step 2 only after step 1 landed
 *   BM-13  withdraw only: a profile that may not lend never sees Kamino SOL/BTC (owner decision 2026-12-17)
 *   BM-14  the Earn Yield deposit leaves out the wallet USDC Rebalance swaps (owner decision 2026-12-17)
 *   BM-12  the gallery and walkthrough states exist and use the production builders
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import type { SuggestionReviewDetails } from "../engineTypes";
import type { WalletPosition } from "../../wallet/walletPosition";
import { computeSafetyBufferCoverage } from "../../wallet/safetyBufferCoverage";
import { deriveSafetyBufferAssessment } from "../safetyBufferAssessment";
import { deriveBufferPositionReview } from "../bufferPositionVetting";
import { buildSafetyBufferCardFromAssessment, BUFFER_SUGGESTION_ID } from "../bufferSuggestion";
import { toSuggestionCard } from "../toSuggestionCard";
import {
  BUFFER_FULL_AMENDMENT_RECORD, BUFFER_FULL_AMENDMENT_VALIDATION, DIRECT_USDC_LENDING_BUFFER_FULL_AMENDMENT_ID, getEffectiveKaminoDirectBufferSharePct,
  isBufferFullProfile, mayLendingFillBufferGap,
} from "../directUsdcLendingBufferFullAmendment";
import {
  BUFFER_SHARE_AMENDMENT_RECORD, BUFFER_SHARE_AMENDMENT_VALIDATION, DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID, getEffectiveBufferSharePct,
} from "../directUsdcLendingBufferShareAmendment";
import { DIRECT_USDC_LENDING_PRODUCT_DECISION, DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH } from "../directUsdcLendingProductDecision";
import { DIRECT_USDC_LENDING_REQUIREMENTS } from "../directUsdcLendingEligibilityPolicy";
import { DIRECT_ASSESSMENT_OUTCOME } from "../klendDirectUsdcAutomatedAssessment";
import { getYieldStrategyBufferAllocation } from "../yieldStrategyCapitalPolicy";
import { deriveDirectLendingDepositCapital } from "../directUsdcLendingRailInputs";
import { KLEND_DIRECT_USDC_IDENTITY, type KlendDirectUsdcMarketSnapshot } from "../klendDirectUsdcMarketData";
import { bufferCoverageText, buildBufferMoveLendReview, deriveBufferWithdrawAction, bufferGapRaw, bufferMoveDepositRaw, bufferMoveUsd, deriveBufferMoveAction } from "../lendExecution/bufferMove";
import { LEND_WITHDRAW_ALL } from "../lendExecution/kaminoLendVerification";
import { KAMINO_APP_URL } from "../lendExecution/lendReviewModels";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { DEMO_GOAL } from "../demoContributionScenario";
import * as copy from "../../state/approvedCopy";
import { getSafetyBufferTestingFixtures } from "../../pages/safetyBufferTestingFixtures";
import { BUFFER_MOVE_STATES, buildBufferMoveRail, bufferMoveMarketSnapshot, bufferMoveVaultRow, bufferMoveWalletUsdc } from "../../pages/bufferMoveWalkthroughFixtures";

export function runBufferMoveFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail = "") => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const src = (p: string) => readFileSync(join(root, p), "utf8");
  const GEN = 1_700_000_000_000;
  const GEN_ISO = new Date(GEN).toISOString();

  /* ---------------- BM-1 / BM-2 / BM-3: the record ---------------- */
  const r = BUFFER_FULL_AMENDMENT_RECORD;
  add("BM-1: the 2026-12-16 amendment validates, is a new record bound to S.1 and to the Dec 1 record, and is the owner's (human, not automated)",
    BUFFER_FULL_AMENDMENT_VALIDATION.valid && BUFFER_FULL_AMENDMENT_VALIDATION.errors.length === 0 &&
    r.recordId === DIRECT_USDC_LENDING_BUFFER_FULL_AMENDMENT_ID && (DIRECT_USDC_LENDING_BUFFER_FULL_AMENDMENT_ID as string) !== DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID &&
    r.amendsDecisionManifest === DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH && r.amendsAmendmentId === DIRECT_USDC_LENDING_BUFFER_SHARE_AMENDMENT_ID &&
    r.approverId === "ws_product_owner" && r.approverActorKind === "human" && r.approverAuthorized === true && r.authoredByAutomatedAgent === false && r.isAutomatedConclusion === false &&
    r.amendedAt.startsWith("2026-12-16"), BUFFER_FULL_AMENDMENT_VALIDATION.errors.join("; ") || "valid");
  add("BM-1: the owner's four answers are recorded word for word, with the option he chose",
    r.productOwnerWords.length === 4 &&
    r.productOwnerWords[0].answer === "I think 100% of safety buffer can be on Kamino SOL/BTC" &&
    r.productOwnerWords[1].answer === "Medium and High only" &&
    r.productOwnerWords[2].answer === "I think B is closer to us. I'm just thinking if there is more of USDC. We don't want them all to go to Kamino SOL/BTC. We want some of them to be swapped for SOL for instance." &&
    r.productOwnerWords[3].answer === "Yes, exactly that" &&
    r.optionChosen === "Lending may fill a buffer gap, up to 100% of the buffer, Medium/High only. The card deposits just the gap; the rest is left for Rebalance. 2 approvals. Recorded as a new amendment to the Dec 1 rule." &&
    r.relatedConfirmation.statement.includes("K-Lend 5.93") && r.relatedConfirmation.statement.includes("passed"), "quotes");
  add("BM-1: the worked example, the profiles, the share, and the shortfall scope (the Move card only)",
    r.workedExample.text.startsWith("Example: buffer target $3,000, wallet $1,000, Allez vault $5,000 (Medium profile).") &&
    r.workedExample.targetUsd === 3000 && r.workedExample.walletUsd === 1000 && r.workedExample.vaultUsd === 5000 && r.workedExample.depositUsd === 2000 && r.workedExample.staysInWalletUsd === 3000 &&
    r.profiles.length === 2 && r.profiles.includes("medium") && r.profiles.includes("high") && r.maxBufferSharePct === 1 &&
    r.lendingMayFillABufferShortfall === true && r.shortfallFillScope === "move_from_unvetted_kamino_vault_only" && r.reserve === KLEND_DIRECT_USDC_IDENTITY.reserveAddress &&
    r.otherProfiles === "unchanged — no Kamino lending", "example");
  add("BM-2: S.1, the Dec 1 record and the automated assessment are untouched (quoted, never rewritten)",
    DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion === "Direct USDC lending is NOT eligible to fund the Safety Buffer." &&
    r.amendedClauses.safetyBufferExclusion === DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion &&
    BUFFER_SHARE_AMENDMENT_VALIDATION.valid && BUFFER_SHARE_AMENDMENT_RECORD.bufferMustBeCompleteFirst === true && BUFFER_SHARE_AMENDMENT_RECORD.lendingMayFillABufferShortfall === false &&
    BUFFER_SHARE_AMENDMENT_RECORD.optionChosen === "Part of the buffer" &&
    getEffectiveBufferSharePct("medium") === 0.7 && getEffectiveBufferSharePct("high") === 0.5 &&
    getYieldStrategyBufferAllocation("medium")?.vaultAllocationPct === 0.7 && getYieldStrategyBufferAllocation("high")?.vaultAllocationPct === 0.5 &&
    DIRECT_USDC_LENDING_REQUIREMENTS.safetyBufferFundingEligible === false && DIRECT_ASSESSMENT_OUTCOME.unroundedAggregate === 5.93, "untouched");
  // AMENDED 2026-12-25: Very High was 0 — the owner gave it the same rules as High (directUsdcLendingVeryHighAmendment).
  add("BM-3: the one accessor — 100% for Medium, High and Very High, 0 for Very Low, Low, unknown and none",
    getEffectiveKaminoDirectBufferSharePct("very_high") === 1 && mayLendingFillBufferGap("very_high") && isBufferFullProfile("very_high") &&
    getEffectiveKaminoDirectBufferSharePct("medium") === 1 && getEffectiveKaminoDirectBufferSharePct("high") === 1 &&
    (["very_low", "low", "unknown", "", null, undefined] as const).every((id) => getEffectiveKaminoDirectBufferSharePct(id) === 0 && !mayLendingFillBufferGap(id) && !isBufferFullProfile(id)) &&
    mayLendingFillBufferGap("medium") && mayLendingFillBufferGap("high"), "shares");
  add("BM-4: the deposit sizing reads the one accessor (and the full-buffer profile test), never the Dec 1 function directly",
    /import \{ getEffectiveKaminoDirectBufferSharePct, isBufferFullProfile \} from "\.\/directUsdcLendingBufferFullAmendment";/.test(src("suggestions/directUsdcLendingRailInputs.ts")) &&
    !/getEffectiveBufferSharePct/.test(src("suggestions/directUsdcLendingRailInputs.ts")) &&
    /userRiskProfileId: derivedSuitability\.userRiskProfileId, kaminoDirectBufferUsd \}\);/.test(src("suggestions/useRailSuggestions.ts")) && /positionClass === "kamino_direct"/.test(src("suggestions/useRailSuggestions.ts")), "one accessor");

  /* ---------------- BM-5: the Earn Yield on USDC deposit at 100% ---------------- */
  const cap = (usdc: number, counted: number, fullyFunded: boolean, profile: string | null, kaminoHeld?: number) => deriveDirectLendingDepositCapital({
    buffer: { targetUsd: 3000, stableUsd: counted, fullyFunded } as Parameters<typeof deriveDirectLendingDepositCapital>[0]["buffer"],
    canonicalUsdcUsd: usdc, bufferCountedUsdcUsd: counted, pricesFresh: true, checkedAt: GEN_ISO, userRiskProfileId: profile,
    ...(kaminoHeld != null ? { kaminoDirectBufferUsd: kaminoHeld } : {}),
  });
  const same = (a: ReturnType<typeof cap>, t: number, above: number, buf: number) => a != null && a.totalUsd === t && a.aboveBufferUsd === above && a.fromBufferUsd === buf;
  add("BM-5: Earn Yield on USDC may take the whole buffer for Medium/High/Very High — never more than the wallet's USDC; an incomplete buffer is still never lent; Low is unchanged",
    same(cap(3500, 3500, true, "medium"), 3500, 500, 3000) && same(cap(3500, 3500, true, "high"), 3500, 500, 3000) && same(cap(3500, 3500, true, "very_high"), 3500, 500, 3000) &&
    same(cap(3000, 3000, true, "medium"), 3000, 0, 3000) && same(cap(2000, 4000, true, "medium"), 2000, 1000, 1000) &&
    cap(2500, 2500, false, "medium") === null && cap(3500, 3500, false, "high") === null && cap(3500, 3500, true, null) === null &&
    same(cap(3500, 3500, true, "low"), 500, 500, 0),
    JSON.stringify(cap(3500, 3500, true, "medium")));
  const held = cap(3500, 5500, true, "medium", 2000);
  add("BM-5: buffer money already in Kamino SOL/BTC is counted once — a new deposit's buffer part is at most target − what is already there",
    held != null && held.fromBufferUsd <= 1000 && held.fromBufferUsd === 1000, JSON.stringify(held));

  /* ---------------- BM-6 / BM-7: amounts ---------------- */
  const now = Date.parse("2026-12-17T09:00:00.000Z");
  const market = bufferMoveMarketSnapshot(now) ?? undefined;
  const move = (o: { walletUsd: number; vaultRow: WalletPosition; profile?: string | null; market?: KlendDirectUsdcMarketSnapshot | null; dataMode?: string }) => {
    const positions = [bufferMoveWalletUsdc(o.walletUsd), o.vaultRow];
    const coverage = computeSafetyBufferCoverage(positions, 3000);
    const a = deriveSafetyBufferAssessment({ coverage, monthlyExpensesUsd: 1000, targetMonths: 3, bufferPositionReview: deriveBufferPositionReview(coverage, positions), generatedAt: now });
    const m = deriveBufferMoveAction({
      dataMode: o.dataMode ?? "real_wallet", review: a.bufferPositionReview, positions, gapUsd: a.verifiedOnlyShortfallUsd,
      userRiskProfileId: o.profile === undefined ? "medium" : o.profile, market: o.market === undefined ? market : o.market, generatedAt: new Date(now).toISOString(),
    });
    return { a, m, card: buildSafetyBufferCardFromAssessment(a, now, { move: m ? bufferMoveUsd(m) : null }) };
  };
  const ex = move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000) });
  add("BM-6: the owner's example — target $3,000, wallet $1,000, Allez $5,000: gap $2,000, deposit $2,000, $3,000 stays in the wallet",
    market != null && ex.m != null && ex.m.gapRaw === "2000000000" && ex.m.plannedDepositRaw === "2000000000" && ex.m.staysInWalletRaw === "3000000000" &&
    ex.m.vaultApproxRaw === "5000000000" && ex.m.vault.address === "A11ezVau1t1111111111111111111111111111111111" && ex.m.vault.name === "Allez USDC" &&
    ex.a.verifiedOnlyShortfallUsd === 2000, JSON.stringify(ex.m));
  const small = move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(1500) });
  add("BM-6: a vault smaller than the gap — all of it is deposited, nothing stays; a gap under $1 has no move",
    small.m != null && small.m.gapRaw === "2000000000" && small.m.plannedDepositRaw === "1500000000" && small.m.staysInWalletRaw === "0" &&
    bufferGapRaw(0.5) === null && bufferGapRaw(0) === null && bufferGapRaw(null) === null && bufferGapRaw(2000.001) === "2000010000" && bufferGapRaw(1) === "1000000",
    JSON.stringify(small.m));
  add("BM-7: the cap after step 1 — min(gap, what arrived), cents down; what arrived beyond the gap is never asked for; under 1 USDC → nothing",
    bufferMoveDepositRaw({ gapRaw: "2000000000", arrivedRaw: "5000012345" }) === "2000000000" &&
    bufferMoveDepositRaw({ gapRaw: "2000000000", arrivedRaw: "1500123456" }) === "1500120000" &&
    bufferMoveDepositRaw({ gapRaw: "2000000000", arrivedRaw: "999999" }) === null &&
    bufferMoveDepositRaw({ gapRaw: "2000000000", arrivedRaw: null }) === null && bufferMoveDepositRaw({ gapRaw: "x", arrivedRaw: "5000000000" }) === null,
    "cap");

  /* ---------------- BM-8: executable vs review-only ---------------- */
  const exCard = ex.card ? toSuggestionCard(ex.card) : null;
  const stale = bufferMoveMarketSnapshot(now, "stale");
  const marketWith = (patch: (s: KlendDirectUsdcMarketSnapshot) => KlendDirectUsdcMarketSnapshot) => (market ? patch(market) : null);
  const cvRow = { ...bufferMoveVaultRow(5000), id: "cv", source: "wallet" } as unknown as WalletPosition;
  const unvaluedRow = { ...bufferMoveVaultRow(5000), uiAmount: undefined } as unknown as WalletPosition;
  add("BM-8: Medium/High/Very High with a vault row and a trusted rate → the Move card: its own title and a title-case 'Review Move' button — and it still executes nothing itself",
    exCard != null && exCard.title === copy.BUFFER_MOVE_CARD_TITLE && exCard.cta.label === "Review Move" &&
    exCard.cta.executes_transaction === false && exCard.cta.requires_wallet_signature === false && exCard.cta.action === null &&
    ex.card?.action_kind === "review_only" && move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), profile: "high" }).m != null &&
    move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), profile: "very_high" }).m != null, exCard?.cta.label ?? "no card");
  add("BM-8: no move (review-only) — Low, Very Low, no profile; not a vault row; no value; no trusted rate; deposits off; emergency; capacity short; Demo",
    (["low", "very_low", null] as const).every((p) => move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), profile: p }).m === null) &&
    move({ walletUsd: 1000, vaultRow: cvRow }).m === null && move({ walletUsd: 1000, vaultRow: unvaluedRow }).m === null &&
    move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), market: stale }).m === null && move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), market: null }).m === null &&
    move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), market: marketWith((s) => ({ ...s, availability: { ...s.availability, depositsMechanicallyAllowed: false } })) }).m === null &&
    move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), market: marketWith((s) => ({ ...s, availability: { ...s.availability, reserveEmergencyState: "active" } })) }).m === null &&
    move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), market: marketWith((s) => ({ ...s, capacity: { ...s.capacity, remainingCapacityTokenAmount: 100 } })) }).m === null &&
    move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), dataMode: "demo_fixture" }).m === null, "gates");
  const low = move({ walletUsd: 1000, vaultRow: bufferMoveVaultRow(5000), profile: "low" });
  const lowCard = low.card ? toSuggestionCard(low.card) : null;
  // AMENDED 2026-12-17: Low kept a "Move to SOL/BTC Market" link. Owner decision: such a profile withdraws to the wallet only.
  // AMENDED 2026-12-17 (aligned reviews): it kept a "Move to SOL/BTC Market" link. Any review that cannot move is a withdrawal.
  add("BM-8: a card with no in-app action reads as the withdrawal — its button opens Kamino; no SOL/BTC, no approval claim",
    lowCard != null && lowCard.title === "Review Your Safety Buffer USDC" && lowCard.cta.label === "Review" &&
    low.card?.reviewDetails?.externalLink?.ctaLabel === "Open Kamino" && low.card.reviewDetails.summary.title === "Withdraw 5,000 USDC" &&
    !/SOL\/BTC|approved for your Safety Buffer/.test(JSON.stringify(low.card.reviewDetails)),
    low.card?.reviewDetails?.summary.reason ?? "");

  /* ---------------- BM-9: what the footer runs ---------------- */
  const lr = ex.m ? buildBufferMoveLendReview(BUFFER_SUGGESTION_ID, ex.m) : null;
  add("BM-9: the footer withdraws EVERYTHING from that vault, then deposits the gap — stamped with the wallet read",
    lr != null && lr.venue === "kamino_vault" && lr.kind === "withdraw" && lr.amountRaw === LEND_WITHDRAW_ALL && lr.approxAllRaw === "5000000000" &&
    lr.vault?.address === ex.m?.vault.address && lr.thenDeposit?.gapRaw === "2000000000" && lr.thenDeposit.apyText != null && /^~\d+\.\d\d%$/.test(lr.thenDeposit.apyText) &&
    lr.continueLabel === "Start Step 1" && lr.generatedAt === new Date(now).toISOString() && lr.id === BUFFER_SUGGESTION_ID, JSON.stringify(lr));
  const rail = buildBufferMoveRail({ walletUsd: 1000, vaultUsd: 5000 }, now);
  const railLow = buildBufferMoveRail({ walletUsd: 1000, vaultUsd: 5000, profile: "low" }, now);
  add("BM-9: through the real rail — the Move card carries its two steps; a Low wallet's card has no deposit step; no contribution review shadows it",
    rail.cards.some((c) => c.id === BUFFER_SUGGESTION_ID && c.cta.label === "Review Move") && rail.lendReviewById?.[BUFFER_SUGGESTION_ID]?.thenDeposit?.gapRaw === "2000000000" &&
    rail.contributionReviewById[BUFFER_SUGGESTION_ID] === undefined && rail.reviewDetailsById[BUFFER_SUGGESTION_ID] != null &&
    railLow.lendReviewById?.[BUFFER_SUGGESTION_ID]?.thenDeposit === undefined,
    rail.cards.map((c) => `${c.id}:${c.cta.label}`).join(", "));

  /* ---------------- BM-10: wording ---------------- */
  const copySrc = src("state/approvedCopy.ts");
  const block = copySrc.slice(copySrc.indexOf("SAFETY BUFFER MOVE (product decision 2026-12-16"));
  const names = ["BUFFER_MOVE_CARD_TITLE", "BUFFER_MOVE_CARD_CTA", "BUFFER_MOVE_CONTINUE_LABEL", "BUFFER_MOVE_STEP2_CTA", "bufferMoveStepPrefix", "bufferMoveCardDescription",
    "bufferMoveModalIntro", "BUFFER_WITHDRAW_CARD_CTA", "bufferWithdrawOpenLabel", "bufferMoveStep2Note", "BUFFER_MOVE_STEP2_ENDING_NOTE",
    "bufferAddTitle", "BUFFER_ADD_AMOUNT_LABEL", "BUFFER_AFTER_ADDING_LABEL", "BUFFER_MOONPAY_VALUE", "BUFFER_ADD_COUNTS_SENTENCE", "bufferAddPlanPartialIntro", "bufferBeingVerifiedNote", "bufferAddIntro", "bufferMoveTitle"];
  const marked = names.every((n) => {
    const at = block.indexOf(`export const ${n}`);
    const before = block.slice(Math.max(0, block.lastIndexOf("/**", at)), at);
    return at > 0 && /APPROVED by Ashot \(2026-12-17\)/.test(before);
  });
  // Title case as the app writes it: every word capitalized except short connecting words ("Continue to Step 2").
  const titleCase = (t: string) => t.split(" ").every((w, i) => /^[A-Z0-9]/.test(w) || (i > 0 && ["to", "in", "into", "of", "on", "and", "the", "a"].includes(w)));
  const ec = { detected: "5,000 USDC", product: "Allez USDC", protocol: "Kamino", deposit: "$2,000", stays: "$3,000" };
  const desc = copy.bufferMoveCardDescription(ec), intro = copy.bufferMoveModalIntro("3,000 USDC");
  add("BM-10: every new string sits in approvedCopy marked APPROVED by Ashot (2026-12-17); buttons are title case; the replaced approved body is quoted",
    marked && /AMENDED 2026-12-17: was the owner's\s+\* approved "Your \{detected\} in \{product\} on \{protocol\} hasn't passed our vetting/.test(block) &&
    titleCase(copy.BUFFER_MOVE_CARD_CTA) && titleCase(copy.BUFFER_MOVE_CONTINUE_LABEL) && titleCase(copy.BUFFER_MOVE_STEP2_CTA) && titleCase(copy.BUFFER_MOVE_CARD_TITLE),
    "markers"); // AMENDED 2026-12-17 (owner): BUFFER_MOVE_SKIPPED_TITLE is gone with its ending.
  add("BM-10: the move — the card says it; the review reads like the approved withdrawal: \"Move 5,000 USDC\", two steps, what stays; six cards; never 'unsafe'",
    /has not yet passed WealthSmith's vetting/.test(desc) && /Kamino SOL\/BTC lending/.test(desc) && /counts toward your Safety Buffer/.test(desc) && /\$3,000 in your wallet/.test(desc) &&
    intro === "This position is excluded from your Safety Buffer. Move it in two steps, each approved in your wallet. The other 3,000 USDC stays in your wallet." &&
    copy.bufferMoveModalIntro(null) === "This position is excluded from your Safety Buffer. Move it in two steps, each approved in your wallet." &&
    !/unsafe|insecure|approved for your Safety Buffer/i.test(desc + intro + copy.BUFFER_MOVE_STEP2_ENDING_NOTE) &&
    /Earn Yield on USDC/.test(copy.BUFFER_MOVE_STEP2_ENDING_NOTE) && /counts toward your Safety Buffer/.test(copy.BUFFER_MOVE_STEP2_ENDING_NOTE) &&
    ex.card?.reviewDetails?.summary.title === "Move 5,000 USDC" && ex.card.reviewDetails.summary.reason === intro && exCard?.description === desc &&
    ex.card.reviewDetails.excludedAssets === undefined && ex.card.reviewDetails.metrics.every((m) => m.emphasis === undefined) &&
    (ex.card.reviewDetails.metrics ?? []).map((m) => `${m.label}=${m.value}${m.subValue ? ` (${m.subValue})` : ""}`).join("|") ===
      "You Withdraw=5,000 USDC|From=Allez USDC (Kamino vault)|You Deposit=2,000 USDC|Into=Kamino SOL/BTC lending|Current Buffer=1000 (1/3 months)|After Move=6000 (Target reached · 6 months)", // AMENDED 2026-12-17 (owner, option A): was "6/3 months"
    JSON.stringify(ex.card?.reviewDetails?.metrics));

  /* ---------------- BM-11: wiring ---------------- */
  const section = src("components/lend/LendExecutionSection.tsx");
  const steps = src("components/lend/BufferMoveSteps.tsx");
  const modal = src("components/SuggestionReviewModal.tsx");
  const flow = src("components/lend/LendFlowSection.tsx");
  const sheet = src("components/lend/LendConfirmSheet.tsx");
  add("BM-11: the section wraps the step in the venue/vault contexts ONLY when given one; otherwise the host's own apply, exactly as before",
    /return venue == null \? flow : \(/.test(section) && /<LendVenueContext\.Provider value=\{venue\}>/.test(section) && /<LendVaultContext\.Provider value=\{vault \?\? null\}>/.test(section) &&
    /const label = continueLabel \?\? lendContinueLabel\(kind\);/.test(section) && /if \(stepOpen && thenDeposit && vault && approxAllRaw\) \{/.test(section), "contexts");
  add("BM-11: the review modal's lend footer is unchanged up to amountRaw; the new fields follow it; no second footer",
    /\{lendAction && !swapLeg && \(\s*<LendExecutionSection\s*kind=\{lendAction\.kind\}\s*actionId=\{lendAction\.id\}\s*amountRaw=\{lendAction\.amountRaw\}\s*venue=\{lendAction\.venue\}\s*vault=\{lendAction\.vault\}\s*continueLabel=\{lendAction\.continueLabel\}\s*thenDeposit=\{lendAction\.thenDeposit\}/.test(modal) &&
    (modal.match(/<LendExecutionSection/g) ?? []).length === 1, "modal footer");
  add("BM-11: step 2 mounts only at stage \"step2\", which only step 1's landed follow-up sets; it deposits bufferMoveDepositRaw; its endings carry the honest line; it never goes back to step 1",
    /if \(stage === "step2" && depositRaw != null\)/.test(steps) && (steps.match(/setStage\("step2"\)/g) ?? []).length === 1 &&
    /followUp=\{depositRaw != null\s*\? \{ label: BUFFER_MOVE_STEP2_CTA,[^}]*onClick: \(\) => setStage\("step2"\) \}/.test(steps) &&
    /if \(r\.phase === "confirmed" && r\.plan\) setArrivedRaw\(lendSettledDisplayRaw\(r\.plan\)\)/.test(steps) &&
    /const depositRaw = arrivedRaw != null \? bufferMoveDepositRaw\(\{ gapRaw: thenDeposit\.gapRaw, arrivedRaw \}\) : null;/.test(steps) &&
    /amountRaw=\{depositRaw\}/.test(steps) && /endingNote=\{BUFFER_MOVE_STEP2_ENDING_NOTE\}/.test(steps) &&
    // AMENDED 2026-12-17 (owner): leaving step 2 before sending just closes the review; its back control is disabled.
    /\/\/ Cancel before anything is sent just closes the review[^\n]*\n\s*onBack=\{onClose\}/.test(steps) && !/skipped/.test(steps.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")) &&
    /step === 2 && h\.back === "available" \? \{ back: "disabled" as const \} : \{\}/.test(steps) && !("BUFFER_MOVE_SKIPPED_TITLE" in copy) &&
    /retryShortfallOnceAfterMs=\{2000\}/.test(steps) && /amountRaw="all"/.test(steps), "chain");
  add("BM-11: the sheet offers the follow-up only on a completed step and the extra line only under an ending; the flow reports its endings and asks once more only for a shortfall",
    /followUp \? \(/.test(sheet) && /\{endingNote && failure !== "confirm_timeout" && <p className="modal__intro">\{endingNote\}<\/p>\}/.test(sheet) &&
    /if \(state\.phase === "confirmed"\) onSettled\(\{ phase: "confirmed", plan: state\.plan, failure: null \}\);/.test(flow) &&
    /resolution\.failure === "insufficient_balance" && retryShortfallOnceAfterMs != null && !shortfallRetriedRef\.current/.test(flow), "sheet + flow");
  const bufferUse = (s: string) => /\bBuffer\.(from|alloc|concat|isBuffer)\b/.test(s);
  add("BM-11: the new browser modules use no Buffer (BRN-13 holds without an import)",
    [steps, src("suggestions/lendExecution/bufferMove.ts"), src("suggestions/directUsdcLendingBufferFullAmendment.ts")].every((s) => !bufferUse(s)) &&
    !/kaminoLendVerification/.test(src("suggestions/lendExecution/bufferMove.ts")), "no Buffer");

  /* ---------------- BM-12: review surfaces ---------------- */
  const gallery = getSafetyBufferTestingFixtures();
  const g = (id: string) => gallery.find((f) => f.id === id);
  add("BM-12: the /testing Safety Buffer gallery has the move states, built by the production chain — executable where the decision allows, review-only where not",
    ["position_move_medium", "position_move_high", "position_move_vault_smaller", "position_move_generic_null_value"].every((id) => g(id)?.lendReview?.thenDeposit != null && g(id)?.card?.ctaLabelOverride === "Review Move") &&
    // No move possible (Low; Medium with no trusted rate — aligned reviews, 2026-12-17): the in-app withdrawal, one approval.
    ["position_move_low", "position_move_no_rate"].every((id) => g(id)?.lendReview?.amountRaw === LEND_WITHDRAW_ALL && g(id)?.lendReview?.thenDeposit === undefined && g(id)?.card?.ctaLabelOverride === copy.BUFFER_WITHDRAW_CARD_CTA) &&
    g("position_move_medium")?.lendReview?.thenDeposit?.gapRaw === "2000000000" &&
    // AMENDED 2026-12-17 (owner): 30, 32, 36 are real vault rows on Low → the in-app withdrawal; 31 (not a vault row) stays review-only.
    ["position_allez", "position_steakhouse", "position_plus_shortfall"].every((id) => g(id)?.lendReview?.amountRaw === LEND_WITHDRAW_ALL && g(id)?.lendReview?.thenDeposit === undefined && g(id)?.lendReview?.bufferSheet != null) &&
    g("position_sentora")?.lendReview === undefined &&
    gallery.every((f) => f.card == null || toSuggestionCard(f.card).cta.executes_transaction === false), gallery.length.toString());
  const keys = BUFFER_MOVE_STATES.map((s) => s.key);
  add("BM-12: /swap-walkthrough?bufferMove=… has the card, the review and every step screen",
    ["bm-card", "bm-review", "bm-step1-ready", "bm-step1-wallet", "bm-step1-confirming", "bm-step1-done", "bm-step1-unavailable", "bm-step2-ready", "bm-step2-ready-first",
      "bm-step2-wallet", "bm-step2-confirming", "bm-step2-done", "bm-step2-declined", "bm-step2-expired", "bm-step2-not-enough", "bm-vault-smaller", "bm-low",
      "bm-step1-timeout", "bm-step2-timeout"].every((k) => keys.includes(k)) &&
    // The "may still complete" screens carry the signature (Solscan link), never the "in your wallet" line.
    ["bm-step1-timeout", "bm-step2-timeout"].every((k) => {
      const st = BUFFER_MOVE_STATES.find((s) => s.key === k)?.preset?.(now);
      const p = st?.stage === "step1" ? st.step1 : st?.step2;
      return p?.phase === "failed" && p.failure === "confirm_timeout" && p.signature != null;
    }) &&
    new Set(keys).size === keys.length && /get\("bufferMove"\)/.test(src("pages/SwapWalkthroughPage.tsx")) &&
    buildBufferMoveRail({ walletUsd: 400, vaultUsd: 5000 }, now).lendReviewById?.[BUFFER_SUGGESTION_ID]?.thenDeposit?.gapRaw === "2600000000", keys.length.toString());

  /* ---------------- BM-13: withdraw only ---------------- */
  // AMENDED 2026-12-25: Very High may lend now, so it is here only while the Kamino rate is too old for the move.
  const blocked = (["low", "very_low", "very_high"] as const).map((p) => buildBufferMoveRail({ walletUsd: 400, vaultUsd: 5000, profile: p, ...(p === "very_high" ? { market: "stale" as const } : {}) }, now)); // $400: short of every profile's target (Very High: one month, $1,000)
  const veryHighMove = buildBufferMoveRail({ walletUsd: 400, vaultUsd: 5000, profile: "very_high" }, now);
  add("BM-13: Very High with a trusted rate gets the Move card, for its own one-month buffer: a $600 gap of $1,000",
    veryHighMove.cards.find((c) => c.id === BUFFER_SUGGESTION_ID)?.title === copy.BUFFER_MOVE_CARD_TITLE && veryHighMove.lendReviewById?.[BUFFER_SUGGESTION_ID]?.thenDeposit?.gapRaw === "600000000",
    String(veryHighMove.lendReviewById?.[BUFFER_SUGGESTION_ID]?.thenDeposit?.gapRaw));
  const cardsOf = (d: SuggestionReviewDetails | null | undefined) => (d?.metrics ?? []).map((m) => `${m.label}=${m.value}${m.subValue ? ` (${m.subValue})` : ""}`).join("|");
  const veryHigh = blocked[2].cards.find((c) => c.id === BUFFER_SUGGESTION_ID);
  add("BM-13: Low, Very Low, and Very High without a trusted rate — everything out of the vault to the wallet, in the app, one approval; nothing on the card or its review points to SOL/BTC",
    blocked.every((r) => {
      const card = r.cards.find((c) => c.id === BUFFER_SUGGESTION_ID), lend = r.lendReviewById?.[BUFFER_SUGGESTION_ID], d = r.reviewDetailsById[BUFFER_SUGGESTION_ID];
      return card?.cta.label === "Review Withdrawal" && card.cta.executes_transaction === false && lend?.kind === "withdraw" && lend.venue === "kamino_vault" && lend.amountRaw === LEND_WITHDRAW_ALL &&
        lend.approxAllRaw === "5000000000" && lend.vault?.address === ex.m?.vault.address && lend.thenDeposit === undefined && lend.continueLabel === undefined &&
        // Heading, body, card labels and coverage format: the owner's own words (2026-12-17). No "Excluded" table.
        d?.summary.title === "Withdraw 5,000 USDC" &&
        d.summary.reason === "This position is excluded from your Safety Buffer. Once the USDC is in your wallet, it will count toward your buffer." &&
        lend.bufferSheet?.nowUsd === 400 && lend.bufferSheet.approxRaw === "5000000000" && lend.bufferSheet.targetMonths === (card === veryHigh ? 1 : 6) &&
        d.metrics.find((m) => m.label === "From")?.protocolIcon === "kamino.svg" &&
        d.excludedAssets === undefined && d.metrics.every((m) => m.emphasis === undefined) /* default colour — owner, 2026-12-17 */ && cardsOf(d) === (card === veryHigh
          ? "You Withdraw=5,000 USDC|From=Allez USDC (Kamino vault)|Current Buffer=400 (0.4/1 month)|After Withdrawal=5400 (Target reached · 5.4 months)"
          : "You Withdraw=5,000 USDC|From=Allez USDC (Kamino vault)|Current Buffer=400 (0.4/6 months)|After Withdrawal=5400 (5.4/6 months)") && !/SOL\/BTC/.test(JSON.stringify([card, d, lend]));
    }), "withdraw only");
  const wo = (profile: string | null, row: WalletPosition, dataMode = "real_wallet") => {
    const positions = [bufferMoveWalletUsdc(1000), row];
    return deriveBufferWithdrawAction({ dataMode, review: deriveBufferPositionReview(computeSafetyBufferCoverage(positions, 3000), positions), positions, userRiskProfileId: profile, generatedAt: GEN_ISO });
  };
  const away = buildSafetyBufferCardFromAssessment(ex.a, now, { withdrawOnly: { inApp: false } });
  // AMENDED 2026-12-17 (aligned reviews): Medium/High got none. Now any profile does; the rail prefers the move when there is one.
  add("BM-13: every profile can withdraw (the rail prefers the move); where the app can't reach the position the review opens Kamino, still not SOL/BTC",
    wo("medium", bufferMoveVaultRow(5000)) != null && wo("high", bufferMoveVaultRow(5000)) != null && wo(null, bufferMoveVaultRow(5000)) != null &&
    /lendReviewById\[BUFFER_SUGGESTION_ID\] = buildBufferMoveLendReview\(BUFFER_SUGGESTION_ID, bufferMove\);\s*\} else if \(bufferWithdraw != null/.test(src("suggestions/useRailSuggestions.ts")) &&
    wo("low", cvRow) === null && wo("low", unvaluedRow) === null && wo("low", bufferMoveVaultRow(5000), "demo_fixture") === null &&
    away?.ctaLabelOverride === undefined && away?.reviewDetails?.externalLink?.ctaLabel === "Open Kamino" && away.reviewDetails.externalLink.url === KAMINO_APP_URL && !/SOL\/BTC/.test(JSON.stringify(away)), "reach");

  const changeOf = (a: typeof ex.a) => buildSafetyBufferCardFromAssessment(a, now, { withdrawOnly: { inApp: true } })?.reviewDetails;
  const withReview = (patch: Partial<NonNullable<typeof ex.a.bufferPositionReview>>) => changeOf({ ...ex.a, bufferPositionReview: ex.a.bufferPositionReview ? { ...ex.a.bufferPositionReview, ...patch } : null });
  const noAmount = withReview({ valueUsd: null, uiAmount: null, amountDisplay: null });
  const sheetSrc = src("components/lend/LendConfirmSheet.tsx");
  add("BM-13: the withdrawal goes straight from the review to the wallet (\"Preparing Transaction\"); any sheet it ends on keeps the review's cards — You Withdraw, From with Kamino's logo, Current Buffer, After Withdrawal with coverage — only for the Safety Buffer withdrawal",
    /const buffer = kind === "withdraw" \? bufferSheet \?\? null : null;/.test(sheetSrc) && /buffer \? BUFFER_WITHDRAW_AMOUNT_LABEL : lendAmountLabel\(kind\)/.test(sheetSrc) &&
    /label: BUFFER_WITHDRAW_CURRENT_LABEL/.test(sheetSrc) && /label: BUFFER_WITHDRAW_AFTER_LABEL, usd: buffer\.nowUsd \+ withdrawnUsd/.test(sheetSrc) &&
    /bufferCoverageText\(c\.usd, buffer\.targetUsd, buffer\.targetMonths\)/.test(sheetSrc) && bufferCoverageText(5400, 6000, 6) === "5.4/6 months" && bufferCoverageText(1000, 1000, 1) === "Target reached · 1 month" && bufferCoverageText(6000, 3000, 3) === "Target reached · 6 months" &&
    // One step, no Review Withdrawal (owner, 2026-12-17): the review's button prepares in place and goes to the wallet.
    /direct=\{lendAction\.bufferSheet != null\}/.test(src("components/SuggestionReviewModal.tsx")) &&
    /bufferSheet \? LEND_PREPARING : lendPreparingLabel\(kind\)/.test(src("components/lend/LendFlowSection.tsx")) && copy.LEND_PREPARING === "Preparing Transaction", "sheet");
  add("BM-13: the four cards — USDC with no price counts its amount; an unknown amount has no card and is never invented; no months → no coverage; the Move review has six",
    /After Withdrawal=6000/.test(cardsOf(withReview({ valueUsd: null }))) &&
    noAmount?.summary.title === "Withdraw USDC" && cardsOf(noAmount) === "From=Allez USDC (Kamino vault)|Current Buffer=1000 (1/3 months)" &&
    cardsOf(changeOf({ ...ex.a, targetMonths: null })) === "You Withdraw=5,000 USDC|From=Allez USDC (Kamino vault)|Current Buffer=1000|After Withdrawal=6000" &&
    ex.card?.reviewDetails != null && ex.card.reviewDetails.excludedAssets === undefined && ex.card.reviewDetails.metrics.length === 6, cardsOf(noAmount));

  const railOf = (rows: WalletPosition[], goal: Partial<typeof DEMO_GOAL>) => deriveRailSuggestions({
    positions: [bufferMoveWalletUsdc(400), ...rows], pricedAsOf: now, dataMode: "real_wallet", goal: { ...DEMO_GOAL, ...goal }, ...(market ? { klendMarketSnapshot: market } : {}),
  });
  const noProfile = railOf([bufferMoveVaultRow(5000)], { risk_tolerance: "" }).reviewDetailsById[BUFFER_SUGGESTION_ID];
  const tiny = bufferMoveVaultRow(0.5, "TinyVau1t11111111111111111111111111111111111", "Tiny USDC", "Tiny");
  const two = railOf([tiny, bufferMoveVaultRow(5000)], { risk_tolerance: "low" });
  const dust = railOf([tiny], { risk_tolerance: "low" });
  add("BM-13: no risk profile still shows the buffer dollars now and after, without coverage; with several vaults the largest is named and withdrawn; under 1 USDC there is no withdrawal to ask for",
    cardsOf(noProfile) === "You Withdraw=5,000 USDC|From=Allez USDC (Kamino vault)|Current Buffer=400|After Withdrawal=5400" &&
    two.reviewDetailsById[BUFFER_SUGGESTION_ID]?.summary.title === "Withdraw 5,000 USDC" && two.lendReviewById?.[BUFFER_SUGGESTION_ID]?.vault?.address === ex.m?.vault.address &&
    dust.lendReviewById?.[BUFFER_SUGGESTION_ID] === undefined && !/Withdraw 0/.test(JSON.stringify(dust.reviewDetailsById)), JSON.stringify([cardsOf(noProfile), dust.cards.map((c) => c.title)]));

  // Found in review (2026-12-17): figures that disagreed or read as funded while short.
  const topUp = (verifiedUsd: number, targetUsd: number, months: number, plan?: { max: number; range: boolean }) => {
    const positions = [bufferMoveWalletUsdc(verifiedUsd)];
    const a = deriveSafetyBufferAssessment({
      coverage: computeSafetyBufferCoverage(positions, targetUsd), monthlyExpensesUsd: targetUsd / months, targetMonths: months, generatedAt: now,
      ...(plan ? { contributionPlan: { planIsReady: true, planIsRange: plan.range, plannedContributionUsd: plan.max, ...(plan.range ? { plannedContributionMinUsd: plan.max / 3, plannedContributionMaxUsd: plan.max } : {}) } } : {}),
    });
    const c = buildSafetyBufferCardFromAssessment(a, now);
    return { title: c?.reviewDetails?.summary.title, cards: cardsOf(c?.reviewDetails), cta: c?.reviewDetails?.externalLink?.ctaLabel, line: c ? toSuggestionCard(c).impact_text : null };
  };
  const nearly = topUp(59950, 60000, 6), cents = topUp(2900.25, 3000, 3), forty = topUp(1999.6, 3000, 3), ranged = topUp(2000, 3000, 3, { max: 600, range: true });
  add("BM-15: a buffer short of its target never reads as funded; the heading, You Add, the button and the rail's line name the same whole dollars, never less than the gap; a plan range asks for its top",
    bufferCoverageText(59950, 60000, 6) === "5.99/6 months" && bufferCoverageText(2999.5, 3000, 3) === "2.99/3 months" && bufferCoverageText(3000, 3000, 3) === "Target reached · 3 months" && bufferCoverageText(3000.6, 3000, 3) === "Target reached · 3 months" &&
    /Current Buffer=59950 \(5\.99\/6 months\)/.test(nearly.cards) &&
    cents.title === "Add 100 USDC" && /You Add=100 USDC/.test(cents.cards) && cents.cta === "Buy $100 in USDC" && cents.line === "Add $100 to your Safety Buffer." &&
    forty.title === "Add 1,001 USDC" && forty.cta === "Buy $1,001 in USDC" &&
    // AMENDED 2026-12-17 (owner, option 1): a plan-backed review asks for THIS contribution — a range: its top ($600), capped at the gap.
    ranged.title === "Add 600 USDC" && ranged.cards === "You Add=600 USDC|From=MoonPay|Current Buffer=2000 (2/3 months)|After Adding=2600 (2.6/3 months)" &&
    ranged.cta === "Buy $600 in USDC" && ranged.line === "Add $600 to your Safety Buffer.",
    JSON.stringify({ nearly, cents, forty, ranged }));

  /* ---------------- BM-14: Earn leaves out what Rebalance swaps ---------------- */
  const solRow = (n: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(n * 1e9), uiAmount: n, decimals: 9, priceUsd: 150, valueUsd: n * 150, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
  const earn = (solCount: number, scheduled = false) => {
    const r = deriveRailSuggestions({
      positions: [solRow(solCount), bufferMoveWalletUsdc(6000)], pricedAsOf: now, dataMode: "real_wallet",
      goal: { ...DEMO_GOAL, risk_tolerance: "medium", ...(scheduled ? {} : { monthly_saving_goal: 0 }) },
      ...(market ? { klendMarketSnapshot: market } : {}),
      marketConditionsCacheInput: buildDemoMarketCacheInput(now), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: now,
      ...(scheduled ? { contributionSchedule: { nowMs: now, record: null } } : {}),
    });
    const swap = /Swap \$([0-9,]+) of USDC/.exec(r.cards.find((c) => c.type === "rebalance_to_plan")?.description ?? "");
    const l = Object.values(r.lendReviewById ?? {}).find((x) => x.kind === "deposit");
    return { swapUsd: swap ? Number(swap[1].replace(/,/g, "")) : 0, depositUsd: l ? Number(l.amountRaw) / 1e6 : 0, fromBufferUsd: Number(l?.fromBufferRaw ?? 0) / 1e6, staysUsd: Number(l?.staysInWalletRaw ?? 0) / 1e6, reservedUsd: r.dcaUsdcFunding?.reservedForDcaUsd ?? 0 };
  };
  const all = earn(10), part = earn(26), none = earn(60), dcaToo = earn(10, true);
  add("BM-14: $6,000 in the wallet, $3,000 buffer — the deposit and the swap never claim the same USDC; the buffer part is untouched; on target, all of it is offered as before",
    all.swapUsd === 3000 && all.depositUsd === 3000 && all.fromBufferUsd === 3000 && all.staysUsd === 3000 &&
    part.swapUsd > 0 && part.swapUsd < 3000 && Math.abs(part.depositUsd + part.swapUsd - 6000) <= 1 && part.fromBufferUsd === 3000 &&
    none.swapUsd === 0 && none.depositUsd === 6000 &&
    dcaToo.reservedUsd === 1000 && dcaToo.swapUsd === 2000 && dcaToo.depositUsd === 3000, JSON.stringify({ all, part, none, dcaToo }));
  // Under $250 above the buffer (USDT covers part of it): the DCA's $200 is not offered to Kamino as "buffer money".
  /* AMENDED 2026-12-22: was a wallet of 400 USDC + 2,800 USDT (deposit $200, $200 stays) — owner decision 2026-12-22
     ("Remove now", safetyBufferAssetsAmendment): wallet USDT no longer counts toward the Safety Buffer, so that wallet's
     buffer is short and it gets no deposit card at all. The wallet is now 3,400 USDC alone: $400 above the $3,000 buffer,
     of which the DCA has reserved $200. The $200 left is under the $250 minimum, so the deposit is the buffer's $3,000 and
     all $400 stays in the wallet. Were the reservation ignored, $400 would be above the buffer and all $3,400 would go. */
  const thin = deriveRailSuggestions({
    positions: [solRow(20), bufferMoveWalletUsdc(3400)], pricedAsOf: now, dataMode: "real_wallet", goal: { ...DEMO_GOAL, risk_tolerance: "medium", monthly_saving_goal: 200 },
    ...(market ? { klendMarketSnapshot: market } : {}),
    marketConditionsCacheInput: buildDemoMarketCacheInput(now), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: now, contributionSchedule: { nowMs: now, record: null },
  });
  const thinDeposit = Object.values(thin.lendReviewById ?? {}).find((x) => x.kind === "deposit");
  add("BM-14: less than $250 above the buffer — what the DCA has reserved still stays out of the deposit",
    thin.dcaUsdcFunding?.reservedForDcaUsd === 200 && thinDeposit?.amountRaw === "3000000000" && thinDeposit.fromBufferRaw === "3000000000" && thinDeposit.staysInWalletRaw === "400000000", JSON.stringify(thinDeposit ?? null));

  /* ---------------- BM-16: the amount could not be read → Try Again (owner, 2026-12-17) ---------------- */
  const unread = g("position_no_amount")?.card?.reviewDetails;
  const readable = g("position_allez")?.card?.reviewDetails;
  add("BM-16: a vault whose amount could not be read — \"Withdraw USDC\", says so, offers Try Again; Kamino kept for after a second failed read; a readable vault never gets it",
    unread?.summary.title === copy.bufferWithdrawModalTitle("USDC") && unread.summary.reason === copy.bufferWithdrawUnreadIntro("USDC") &&
    unread.amountUnreadable === true && !("bufferWithdrawUnreadAgainIntro" in copy) && // AMENDED 2026-12-17 (owner): the same text after Try Again
    unread.externalLink?.ctaLabel === copy.bufferWithdrawOpenLabel("Kamino") &&
    !unread.metrics.some((m) => m.label === copy.BUFFER_WITHDRAW_AMOUNT_LABEL || m.label === copy.BUFFER_WITHDRAW_AFTER_LABEL) &&
    readable != null && readable.amountUnreadable === undefined && g("position_no_amount_retry_failed")?.readRetryPreset === "failed" &&
    ["position_move_medium", "position_move_low", "position_move_no_rate"].every((id) => g(id)?.card?.reviewDetails?.amountUnreadable === undefined),
    unread?.summary.reason ?? "none");
  const modal16 = src("components/SuggestionReviewModal.tsx");
  const rail2 = src("components/RealWalletSuggestionsRail.tsx");
  add("BM-16: Try Again reads the wallet again and reopens the review from the REBUILT rail (seen loading, then finished) — never from the read's own end, which the page lifts a render later; it always ends",
    /requestWalletPortfolioRefresh\(\);\n\s*\};/.test(rail2) && /if \(rail\.loading\) \{ if \(readRetry\.phase === "checking"\) setReadRetry\(\{ id: readRetry\.id, phase: "reading" \}\); return; \}/.test(rail2) &&
    /if \(readRetry\.phase === "checking"\) return;/.test(rail2) && /if \(!rail\.available\) \{ setReadRetry\(\{ id: readRetry\.id, phase: "failed" \}\); return; \}/.test(rail2) &&
    /onReviewSuggestion\(card\);\n\s*\/\/ eslint-disable-next-line react-hooks\/exhaustive-deps\n\s*\}, \[readRetry, rail\]\);/.test(rail2) &&
    /const READ_RETRY_GIVE_UP_MS = 60_000;/.test(rail2) && /\{\.\.\.\(demo \? \{\} : \{ onRetryRead,/.test(rail2) && /setReadRetry\(null\);\n\s*stopReadRetryTimer\(\);/.test(rail2) &&
    !/refreshWalletAndWait|notifyReadSettled/.test(src("wallet/useWalletPortfolio.ts")) &&
    // The modal: Try Again only with a host that can read; Kamino only after a failed read; the body never changes.
    /const \{ summary, metrics, involvedAssets, involvedPositions, calculations, guardrailSummary \} = details;/.test(modal16) && !/retryFailedReason/.test(modal16) &&
    /label: BUFFER_READ_RETRY_LABEL,/.test(modal16) && /busy: readRetry === "checking",/.test(modal16) && /readRetry === "failed" && details\.externalLink \?/.test(modal16) &&
    /\{details\.externalLink && !swapLeg && !lendAction && !stakeAction && \(retryRead && onRetryRead \? \(/.test(modal16), "wiring");

  return checks;
}
