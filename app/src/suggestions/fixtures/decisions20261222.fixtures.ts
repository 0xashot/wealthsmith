/**
 * decisions20261222.fixtures — the owner decision of 2026-12-22 (safetyBufferAssetsAmendment).
 *   Asked "USDT and USDH in the buffer: keep until each is reviewed, remove now, or keep regardless. Proposed: keep until reviewed, then you rule by name.", the owner answered
 *   "Remove now".
 *   D22-1 THE RECORD: valid, his words verbatim, attributed to him, the reason marked as the rubric's proposal; the
 *         texts it amends are still where they were (quoted, not rewritten).
 *   D22-2 NOT COUNTED: wallet USDT alone, wallet USDH alone, or both, cover nothing of the Safety Buffer — a definite
 *         shortfall, never "unresolved".
 *   D22-3 USDC UNCHANGED: wallet USDC counts in full; beside USDT/USDH only the USDC is counted.
 *   D22-4 KAMINO SOL/BTC UNCHANGED: USDC lent there still completes the buffer (owner decision 2026-12-16), with USDH held.
 *   D22-5 STILL STABLES: USDT and USDH stay on the stables side of the totals, and stay Trim "core" assets.
 *   D22-6 THE RAIL: a wallet whose only stablecoins are USDT/USDH gets the existing buffer top-up card and nothing else;
 *         no card names USDT or USDH, and none suggests selling, swapping or converting.
 *   D22-7 OTHER STATES OF A REMOVED TOKEN: frozen, unresolved or unpriced USDT is still simply not a buffer asset — it
 *         never makes the buffer "unresolved" or lists as an excluded buffer holding.
 *
 * FOLLOW-UPS, 2026-12-23 (record 1.1.0 — the owner answered "Agree" and "Count USDC only"):
 *   D22-8  THE RECORD, EXTENDED: both answers in his words, dated 2026-12-23; the 2026-12-22 entry is as it was.
 *   D22-9  USDT / USDH IN A PROTOCOL: lent or supplied, it is "not a Safety Buffer asset" — a definite shortfall and the
 *          existing top-up card, never "Verify Your Safety Buffer". A position with USDC or any other token in it is
 *          read exactly as before.
 *   D22-10 "PUT STABLECOINS TO WORK" counts wallet USDC only; a wallet with no USDC to review gets no card.
 *   D22-11 USDC EQUAL TO THE BUFFER, PLUS USDT: the buffer is complete on the USDC alone and all of it is buffer money —
 *          the USDT neither funds the plan nor is offered for a swap.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import type { WalletPosition } from "../../wallet/walletPosition";
import { TOKEN_REGISTRY } from "../../wallet/walletPosition";
import { classifyPositionCoverage, computeSafetyBufferCoverage } from "../../wallet/safetyBufferCoverage";
import { STABLE_SYMBOLS, deriveSafetyBuffer, deriveStableValue, isStablecoin } from "../../wallet/walletSummary";
import {
  SAFETY_BUFFER_ASSETS_AMENDMENT_RECORD, SAFETY_BUFFER_ASSETS_AMENDMENT_VALIDATION, isRemovedFromSafetyBuffer, validateSafetyBufferAssetsAmendment,
} from "../safetyBufferAssetsAmendment";
import { BUFFER_FULL_AMENDMENT_VALIDATION } from "../directUsdcLendingBufferFullAmendment";
import { trimCoreAssetFor } from "../trimAssessment";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { isProtocolPositionRemovedFromSafetyBuffer } from "../safetyBufferAssetsAmendment";
import { freshSnapshotOrNull, klendMarketHookStateFrom } from "../useKlendDirectUsdcMarketSnapshot";
import { DEMO_LIVE_MARKET_FIGURES } from "../marketData/demoMarketFigures";
import { WALKTHROUGH_KAMINO_MARKET_READ, WALKTHROUGH_KAMINO_MARKET_READ_SLOT } from "../../pages/kaminoWalkthroughMarketRead";
import { STABLE_YIELD_SUGGESTION_ID } from "../stableYieldSuggestion";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const USDH = "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX";
/** Monday 2026-12-07 — the DCA tests' clock. The sample goal's Safety Buffer target is $3,000. */
const NOW = Date.parse("2026-12-07T10:00:00Z");
const TARGET = 3000;

const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
/** A wallet token row as the wallet read builds it: name, type, protocol and SOURCE from the token registry. */
const held = (mint: string, usd: number, extra: Partial<WalletPosition> = {}) => {
  const known = TOKEN_REGISTRY[mint];
  return { id: known.symbol.toLowerCase(), source: known.source, type: known.type, symbol: known.symbol, name: known.name, mint, ...(known.protocol ? { protocol: known.protocol } : {}), amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance", ...extra } as unknown as WalletPosition;
};
const usdc = (usd: number) => held(USDC, usd);
const usdt = (usd: number, extra: Partial<WalletPosition> = {}) => held(USDT, usd, extra);
const usdh = (usd: number) => held(USDH, usd);
/** USDC lent in Kamino SOL/BTC (the vetted Direct position) as the portfolio holds it: a protocol row, verified withdrawable. */
const kaminoUsdc = (usd: number) => ({ id: "kamino-usdc", source: "kamino", type: "protocol", symbol: "USDC", name: "Kamino Direct USDC", mint: USDC, protocol: "Kamino", amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, recognizedValueUsd: usd, liquidValueUsd: usd, detection: "protocol_api", side: "supplied", candidateId: "kamino_usdc_lending", existingPositionOnly: true, withdrawalState: "fully_withdrawable" }) as unknown as WalletPosition;

const SOL_MINT = "So11111111111111111111111111111111111111112";
/** A balance supplied to a lending market, as protocolPositions builds the row: the token's own mint and one held leg. */
const lent = (mint: string, usd: number) => {
  const known = TOKEN_REGISTRY[mint];
  return { id: `kamino:lent:${known.symbol}`, source: "kamino", type: "protocol", symbol: known.symbol, name: known.name, mint, protocol: "Kamino", amount: String(usd), uiAmount: usd, side: "supplied", detection: "protocol_api", legs: [{ mint, uiAmount: usd, side: "long" }], valueUsd: usd } as unknown as WalletPosition;
};
/** A position with several tokens in it (a pool, or a loan when a leg is debt). */
const multi = (id: string, symbol: string, legs: NonNullable<WalletPosition["legs"]>, usd: number) =>
  ({ id, source: "orca", type: "protocol", symbol, name: `${symbol} position`, protocol: "Orca", amount: "1", uiAmount: 1, detection: "protocol_api", legs, valueUsd: usd }) as unknown as WalletPosition;

/**
 * The rail while the Kamino reserve is in emergency mode — the one state where the Kamino deposit card cannot show and
 * the older "Put Stablecoins to Work" card does (KLR-9). Built like the Kamino card gallery builds it, for any wallet.
 */
const railWithoutKaminoCard = (positions: WalletPosition[]) => {
  const kaminoUsdcLending = {
    ...WALKTHROUGH_KAMINO_MARKET_READ, availability: { ...WALKTHROUGH_KAMINO_MARKET_READ.availability, reserveEmergencyMode: 1 }, observedAt: new Date(NOW - 20_000).toISOString(),
    realizedRate: { supplyApyPct: 4.17, publishedSupplyApyPct: 4.17, windowSeconds: 240, fromSlot: WALKTHROUGH_KAMINO_MARKET_READ_SLOT - 1100, toSlot: WALKTHROUGH_KAMINO_MARKET_READ_SLOT },
  };
  const snapshot = freshSnapshotOrNull(klendMarketHookStateFrom(
    { data: { schemaVersion: 1, generatedAt: new Date(NOW).toISOString(), network: null, nativeStaking: null, liquidStaking: { jitosol: null }, kaminoUsdcLending }, serverNowMs: NOW, version: 1 }, true));
  return deriveRailSuggestions({ positions, pricedAsOf: NOW, goal: DEMO_GOAL, dataMode: "real_wallet", ...(snapshot ? { klendMarketSnapshot: snapshot } : {}), liveMarket: DEMO_LIVE_MARKET_FIGURES });
};

const rail = (positions: WalletPosition[]) => deriveRailSuggestions({
  positions, pricedAsOf: NOW, goal: DEMO_GOAL, dataMode: "real_wallet",
  marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW,
  contributionSchedule: { nowMs: NOW, record: null },
});

export function runDecisions20261222FixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const src = (rel: string) => readFileSync(join(root, rel), "utf8");
  const cover = (positions: WalletPosition[]) => computeSafetyBufferCoverage(positions, TARGET);

  /* ---- D22-1 THE RECORD ---- */
  const r = SAFETY_BUFFER_ASSETS_AMENDMENT_RECORD;
  const again = validateSafetyBufferAssetsAmendment();
  add("D22-1: the 2026-12-22 record is valid — the question as it was put, \"Remove now\" verbatim, attributed to the product owner, never an automated conclusion",
    SAFETY_BUFFER_ASSETS_AMENDMENT_VALIDATION.valid && again.valid && again.errors.length === 0 &&
    r.productOwnerWords.length === 1 && r.productOwnerWords[0].question === "USDT and USDH in the buffer: keep until each is reviewed, remove now, or keep regardless. Proposed: keep until reviewed, then you rule by name." &&
    r.productOwnerWords[0].answer === "Remove now" && r.optionChosen === "Remove now" && r.amendedAt.startsWith("2026-12-22") &&
    r.approverId === "ws_product_owner" && r.approverActorKind === "human" && r.approverAuthorized === true && r.authoredByAutomatedAgent === false && r.isAutomatedConclusion === false,
    again.errors.join("; ") || "valid");
  add("D22-1: the reason is recorded as the token rubric's proposal, not a finished review; the record claims neither token is unsafe; exactly USDT and USDH, by the registry's mints",
    r.reasonStatus === "token_rubric_proposal_not_a_finished_review" && /not all cash and short government debt/.test(r.rubricReasoning) && /no written right to \$1/.test(r.rubricReasoning) &&
    /That either token is unsafe/.test(r.doesNotClaim) &&
    r.removed.map((t) => `${t.symbol}:${t.mint}`).join(",") === `USDT:${USDT},USDH:${USDH}` && r.removed.every((t) => TOKEN_REGISTRY[t.mint]?.symbol === t.symbol) &&
    isRemovedFromSafetyBuffer({ mint: USDT, symbol: "USDT" }) && isRemovedFromSafetyBuffer({ mint: USDH, symbol: "USDH" }) &&
    // By ticker too when the mint is missing (fail closed); USDC and anything else is untouched.
    isRemovedFromSafetyBuffer({ symbol: "USDT" }) && isRemovedFromSafetyBuffer({ symbol: "USDH" }) &&
    !isRemovedFromSafetyBuffer({ mint: USDC, symbol: "USDC" }) && !isRemovedFromSafetyBuffer({ symbol: "DAI" }) && !isRemovedFromSafetyBuffer({}),
    r.reasonStatus);
  const layoutDoc = (() => { try { return readFileSync(join(process.cwd(), "..", "patterns", "dashboard-layout.md"), "utf8"); } catch { return null; } })();
  const summarySrc = src("wallet/walletSummary.ts");
  const coverageSrc = src("wallet/safetyBufferCoverage.ts");
  add("D22-1: the amended texts are quoted, not rewritten — the stables list, its comment and the coverage rule's sentence are still there, each with a dated note; the coverage rule reads the record through its accessors and names neither token itself",
    summarySrc.includes('export const STABLE_SYMBOLS = new Set(["USDC", "USDT", "USDH", "DAI"]);') && summarySrc.includes(" * Stablecoin symbols eligible for the Safety Buffer / stables category.") &&
    coverageSrc.includes("Direct wallet stablecoins (registry-recognized, priced) are verified") &&
    // A dated note beside each quoted text. (Was: exactly two "AMENDED 2026-12-22" strings per file — any later dated
    // comment broke it. Now: the note is there; how many other notes the file carries is not this check's business.)
    summarySrc.includes("AMENDED 2026-12-22") && coverageSrc.includes("AMENDED 2026-12-22 (owner decision, safetyBufferAssetsAmendment)") &&
    // The coverage rule names neither token in code: it asks the record, through the record's accessors only.
    /import \{[^}]*\bisRemovedFromSafetyBuffer\b[^}]*\} from "\.\.\/suggestions\/safetyBufferAssetsAmendment";/.test(coverageSrc) &&
    /isStablecoin\(p\) && isRemovedFromSafetyBuffer\(p\)/.test(coverageSrc) &&
    !/(symbol|mint)\s*===\s*"(USDT|USDH|Es9vMFrz|USDH1SM1)/.test(coverageSrc) &&
    // The design system's own document (not shipped with a server copy): the old bullet stays, the note follows it.
    (layoutDoc === null || (layoutDoc.includes("- **Safety Buffer** counts ONLY recognized stablecoins (wallet USDC/USDT/USDH/DAI") && layoutDoc.includes("Amended 2026-12-22"))) &&
    [...STABLE_SYMBOLS].join(",") === "USDC,USDT,USDH,DAI",
    layoutDoc === null ? "source (document not present)" : "source + document");

  /* ---- D22-2 NOT COUNTED ---- */
  const onlyUsdt = cover([usdt(3100)]);
  const onlyUsdh = cover([usdh(3100)]);
  const both = cover([usdt(9000), usdh(500)]);
  const notCounted = (c: ReturnType<typeof cover>) => c.verifiedLiquidStableValueUsd === 0 && c.coverageState === "incomplete" && c.fullyFunded === false && c.shortfallUsd === TARGET &&
    c.unresolvedStableValueUsd === 0 && c.hasUnknownUnresolvedMagnitude === false && c.recognizedStableValueUsd === 0 &&
    c.sources.every((s) => s.inclusionState === "excluded_unsupported" && s.exclusionReason === "not a Safety Buffer asset (owner decision 2026-12-22)");
  add("D22-2: a wallet whose only stablecoin is USDT has no Safety Buffer coverage from it — $0 of $3,000, a definite shortfall (was: counted in full)",
    notCounted(onlyUsdt) && deriveSafetyBuffer([usdt(3100)], 1000, 3)?.stableUsd === 0 && deriveSafetyBuffer([usdt(3100)], 1000, 3)?.fullyFunded === false,
    `${onlyUsdt.verifiedLiquidStableValueUsd} ${onlyUsdt.coverageState}`);
  add("D22-2: a wallet whose only stablecoin is USDH has none either — now by this decision (since 2026-12-14 only as a side effect of the Hubble collateral line); both together, at three times the target, still none",
    usdh(1).source === "hubble" && notCounted(onlyUsdh) && notCounted(both) && deriveSafetyBuffer([usdt(9000), usdh(500)], 1000, 3)?.fullyFunded === false,
    `${onlyUsdh.sources[0]?.exclusionReason} | ${both.coverageState}`);

  /* ---- D22-3 USDC UNCHANGED ---- */
  const usdcOnly = cover([usdc(3000)]);
  const mixed = cover([usdc(2600), usdt(900), usdh(700)]);
  const usdcSource = classifyPositionCoverage(usdc(3000));
  add("D22-3: wallet USDC counts in full, as before; beside USDT and USDH only the USDC is counted ($2,600 of $3,000 → $400 short)",
    usdcOnly.coverageState === "complete" && usdcOnly.verifiedLiquidStableValueUsd === 3000 && usdcSource.inclusionState === "included_liquid" && usdcSource.positionClass === "wallet_stable" &&
    mixed.verifiedLiquidStableValueUsd === 2600 && mixed.shortfallUsd === 400 && mixed.coverageState === "incomplete" && mixed.recognizedStableValueUsd === 2600 &&
    cover([usdc(4200), usdt(500)]).coverageState === "complete",
    `${usdcOnly.coverageState} ${mixed.verifiedLiquidStableValueUsd}/${mixed.shortfallUsd}`);

  /* ---- D22-4 KAMINO SOL/BTC UNCHANGED ---- */
  const ownerShape = cover([kaminoUsdc(3000), usdh(200)]);
  add("D22-4: USDC lent in Kamino SOL/BTC still completes the Safety Buffer (owner decision 2026-12-16, record unchanged) — with USDH held beside it, which adds nothing",
    BUFFER_FULL_AMENDMENT_VALIDATION.valid && ownerShape.coverageState === "complete" && ownerShape.verifiedLiquidStableValueUsd === 3000 &&
    classifyPositionCoverage(kaminoUsdc(3000)).positionClass === "kamino_direct" && cover([kaminoUsdc(2000), usdc(1000), usdt(5000)]).verifiedLiquidStableValueUsd === 3000,
    `${ownerShape.coverageState} ${ownerShape.verifiedLiquidStableValueUsd}`);

  /* ---- D22-5 STILL STABLES ---- */
  const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  add("D22-5: USDT and USDH stay stablecoins everywhere else — on the stables side of the totals in full, and Trim \"core\" assets that are never trimmed",
    isStablecoin(usdt(1)) && isStablecoin(usdh(1)) && isStablecoin(usdc(1)) &&
    deriveStableValue([sol(5400), usdt(3100)]) === 3100 && deriveStableValue([sol(5400), usdh(3100)]) === 3100 && deriveStableValue([usdc(2600), usdt(900), usdh(700)]) === 4200 &&
    trimCoreAssetFor(USDT, TOKEN_PROGRAM)?.assetClass === "canonical_stablecoin" && trimCoreAssetFor(USDH, TOKEN_PROGRAM)?.assetClass === "canonical_stablecoin" &&
    trimCoreAssetFor(USDT, undefined)?.assetClass === "canonical_stablecoin" && trimCoreAssetFor(USDH, undefined)?.assetClass === "canonical_stablecoin",
    String(deriveStableValue([usdc(2600), usdt(900), usdh(700)])));

  /* ---- D22-6 THE RAIL ---- */
  const wallets: Record<string, WalletPosition[]> = {
    usdt: [sol(5400), usdt(3100)],
    usdh: [sol(5400), usdh(3100)],
    both: [sol(5400), usdt(9000), usdh(500)],
    part: [sol(5400), usdc(2600), usdt(900)],
    usdcAndUsdt: [sol(5400), usdc(5000), usdt(2000)],
    kaminoAndUsdh: [sol(5400), kaminoUsdc(3000), usdh(200)],
  };
  const rails = Object.fromEntries(Object.entries(wallets).map(([k, p]) => [k, rail(p)]));
  const idsOf = (k: string) => rails[k].cards.map((c) => c.id).join(",");
  const topUp = (k: string) => rails[k].cards.find((c) => c.id === "top_up_buffer");
  add("D22-6: a wallet whose only stablecoins are USDT and/or USDH gets the existing Safety Buffer top-up card for the whole $3,000 — and nothing else (buffer first, as for any wallet with no buffer)",
    ["usdt", "usdh", "both"].every((k) => idsOf(k) === "top_up_buffer" && topUp(k)?.title === "Top Up Your Safety Buffer" && /\$3,000 below target/.test(topUp(k)?.description ?? "")) &&
    idsOf("part") === "top_up_buffer" && topUp("part")?.title === "Complete Your Safety Buffer" && /\$400 below target/.test(topUp("part")?.description ?? ""),
    Object.keys(rails).map((k) => `${k}=${idsOf(k)}`).join(" "));
  add("D22-6: a complete buffer is untouched by USDT/USDH held beside it — USDC $5,000 + USDT $2,000, and Kamino SOL/BTC $3,000 + USDH $200 (the owner's shape), get no buffer card",
    !idsOf("usdcAndUsdt").includes("top_up_buffer") && !idsOf("kaminoAndUsdh").includes("top_up_buffer") && rails.usdcAndUsdt.cards.length > 0 && rails.kaminoAndUsdh.cards.length > 0,
    `${idsOf("usdcAndUsdt")} | ${idsOf("kaminoAndUsdh")}`);
  // Everything a card or its review can say, for every wallet above.
  const said = (k: string) => JSON.stringify([rails[k].cards, rails[k].contributionReviewById ?? null, rails[k].dcaReviewById ?? null, rails[k].lendReviewById ?? null, rails[k].swapActionById ?? null]);
  const sellsStable = (text: string) => /(sell|swap|convert|trim|burn)[^."]{0,80}\b(USDT|USDH)\b/i.test(text) || /\b(USDT|USDH)\b[^."]{0,80}\b(to|into|for) (USDC|SOL)\b/i.test(text);
  add("D22-6: no card or review names USDT or USDH at all, so none tells the user to sell, swap or convert them — in any of the six wallets",
    Object.keys(rails).every((k) => !/\bUSDT\b|\bUSDH\b/.test(said(k)) && !sellsStable(said(k))) &&
    ["usdt", "usdh", "both", "part"].every((k) => !rails[k].cards.some((c) => c.type === "rebalance_to_plan" || c.type.startsWith("trim"))),
    Object.keys(rails).filter((k) => /\bUSDT\b|\bUSDH\b/.test(said(k))).join(",") || "none named");

  /* ---- D22-7 OTHER STATES OF A REMOVED TOKEN ---- */
  const states: Partial<WalletPosition>[] = [
    { withdrawalState: "currently_unavailable" }, { withdrawalState: "unresolved" }, { withdrawalState: "stale" },
    { withdrawalState: "partially_withdrawable", liquidValueUsd: 1000 }, { withdrawalState: "fully_withdrawable" },
    { valueUsd: undefined, priceUsd: undefined },
  ];
  const odd = states.map((s) => cover([usdc(1000), usdt(2500, s)]));
  add("D22-7: frozen, unresolved, partly transferable or unpriced USDT is still just \"not a Safety Buffer asset\" — it never makes the buffer \"unresolved\", and is never listed as an unavailable buffer holding",
    odd.every((c) => c.coverageState === "incomplete" && c.verifiedLiquidStableValueUsd === 1000 && c.shortfallUsd === 2000 && c.unresolvedStableValueUsd === 0 && c.unavailableStableValueUsd === 0 &&
      c.delayedStableValueUsd === 0 && c.hasUnknownUnresolvedMagnitude === false && c.unresolvedReasons.length === 0 &&
      c.sources.filter((s) => s.assetMint === USDT).every((s) => s.inclusionState === "excluded_unsupported" && s.recognizedValueUsd === null)) &&
    // The same states on USDC keep their own rules (unchanged): a frozen USDC is listed as unavailable, an unresolved one leaves the buffer unresolved.
    cover([usdc(1000), held(USDC, 2500, { id: "usdc2", withdrawalState: "currently_unavailable" })]).unavailableStableValueUsd === 2500 &&
    cover([usdc(1000), held(USDC, 2500, { id: "usdc2", withdrawalState: "unresolved" })]).coverageState === "unresolved",
    odd.map((c) => c.coverageState).join(","));

  /* ================= FOLLOW-UPS, 2026-12-23 ================= */

  /* ---- D22-8 THE RECORD, EXTENDED ---- */
  add("D22-8: the record carries the two 2026-12-23 answers in his words — \"Agree\" and \"Count USDC only\" — as version 1.1.0, and the 2026-12-22 entry is as it was",
    again.valid && r.recordVersion === "1.1.0" && r.extendedAt.startsWith("2026-12-23") && r.followUps.length === 2 &&
    r.followUps[0].answer === "Agree" && /lent in a protocol/.test(r.followUps[0].question) && /Verify Your Safety Buffer/.test(r.followUps[0].question) &&
    r.followUps[1].answer === "Count USDC only" && /Put Stablecoins to Work/.test(r.followUps[1].question) && r.followUps.every((f) => f.askedOn === "2026-12-23") &&
    // Untouched: the first decision, its date, its one question and answer, the two tokens.
    r.amendedAt === "2026-12-22T12:00:00.000Z" && r.decision === "usdt_usdh_removed_from_safety_buffer" && r.productOwnerWords.length === 1 && r.optionChosen === "Remove now" && r.removed.length === 2,
    `${r.recordVersion} ${r.followUps.map((f) => f.answer).join(" | ")}`);

  /* ---- D22-9 USDT / USDH IN A PROTOCOL ---- */
  const lentUsdt = cover([usdc(1000), lent(USDT, 2500)]);
  const lentUsdh = cover([usdc(1000), lent(USDH, 2500)]);
  const lentRail = rail([sol(5400), usdc(1000), lent(USDT, 2500)]);
  const lentCard = lentRail.cards.find((c) => c.id === "top_up_buffer");
  const definite = (c: ReturnType<typeof cover>) => c.coverageState === "incomplete" && c.verifiedLiquidStableValueUsd === 1000 && c.shortfallUsd === 2000 && c.unresolvedStableValueUsd === 0 &&
    c.hasUnknownUnresolvedMagnitude === false && c.unresolvedReasons.length === 0 &&
    c.sources.filter((s) => s.positionClass === "protocol").every((s) => s.inclusionState === "excluded_unsupported" && s.exclusionReason === "not a Safety Buffer asset (owner decision 2026-12-22)" && s.recognizedValueUsd === null);
  add("D22-9: USDT or USDH lent in a protocol is not a Safety Buffer asset — USDC $1,000 + $2,500 lent is a definite $2,000 shortfall, never \"unresolved\" (was: unresolved, \"Verify Your Safety Buffer\")",
    definite(lentUsdt) && definite(lentUsdh) &&
    // Also without legs (an adapter-style row that carries the mint only), unpriced, or with a withdrawal state: the same answer.
    definite(cover([usdc(1000), { ...lent(USDT, 2500), legs: undefined }])) && definite(cover([usdc(1000), { ...lent(USDT, 2500), valueUsd: null }])) &&
    definite(cover([usdc(1000), { ...lent(USDT, 2500), existingPositionOnly: true, withdrawalState: "fully_withdrawable", recognizedValueUsd: 2500, liquidValueUsd: 2500 } as WalletPosition])) &&
    // Still a stablecoin on the stables side of the totals.
    deriveStableValue([usdc(1000), lent(USDT, 2500)]) === 3500,
    `${lentUsdt.coverageState} ${lentUsdt.shortfallUsd} | ${lentUsdh.coverageState}`);
  add("D22-9: that wallet gets the existing Safety Buffer top-up card for the $2,000, and nothing else — not \"Verify Your Safety Buffer\"; no card names USDT or suggests selling it",
    lentRail.cards.map((c) => c.id).join(",") === "top_up_buffer" && lentCard?.title === "Top Up Your Safety Buffer" && /\$2,000 below target/.test(lentCard?.description ?? "") &&
    !/Verify Your Safety Buffer|not yet been verified/.test(JSON.stringify(lentRail.cards)) && !/\bUSDT\b|\bUSDH\b/.test(JSON.stringify(lentRail.cards)),
    `${lentCard?.title}: ${lentCard?.description}`);
  const asBefore = (p: WalletPosition) => { const c = cover([usdc(1000), p]); const s = c.sources[1]; return c.coverageState === "unresolved" && c.unresolvedStableValueUsd === 2500 && s.inclusionState === "excluded_unresolved" && s.exclusionReason === "no mounted immediate-withdrawal methodology for this protocol position"; };
  const usdtUsdcPool = multi("pool-1", "USDT-USDC", [{ mint: USDT, uiAmount: 1250, side: "long" }, { mint: USDC, uiAmount: 1250, side: "long" }], 2500);
  const solUsdtPool = multi("pool-2", "SOL-USDT", [{ mint: SOL_MINT, uiAmount: 8, side: "long" }, { mint: USDT, uiAmount: 1250, side: "long" }], 2500);
  const usdcLoanOwingUsdt = multi("loan-1", "USDC", [{ mint: USDC, uiAmount: 3500, side: "long" }, { mint: USDT, uiAmount: 1000, side: "debt" }], 2500);
  const usdtUsdhPool = multi("pool-3", "USDT-USDH", [{ mint: USDT, uiAmount: 1250, side: "long" }, { mint: USDH, uiAmount: 1250, side: "long" }], 2500);
  const usdtLoanOwingSol = multi("loan-2", "USDT", [{ mint: USDT, uiAmount: 3500, side: "long" }, { mint: SOL_MINT, uiAmount: 6, side: "debt" }], 2500);
  add("D22-9: only a position held in nothing but USDT / USDH changes — USDC lent, a USDT/USDC pool, a SOL/USDT pool and a USDC loan that owes USDT are read exactly as before; Kamino SOL/BTC still counts",
    asBefore(lent(USDC, 2500)) && asBefore(usdtUsdcPool) && asBefore(solUsdtPool) && asBefore(usdcLoanOwingUsdt) &&
    !isProtocolPositionRemovedFromSafetyBuffer(lent(USDC, 2500)) && !isProtocolPositionRemovedFromSafetyBuffer(usdtUsdcPool) && !isProtocolPositionRemovedFromSafetyBuffer(solUsdtPool) && !isProtocolPositionRemovedFromSafetyBuffer(usdcLoanOwingUsdt) &&
    // Nothing but the two tokens on the held side: a USDT/USDH pool, and a loan on USDT collateral (its debt leg is not a holding).
    definite(cover([usdc(1000), usdtUsdhPool])) && definite(cover([usdc(1000), usdtLoanOwingSol])) &&
    cover([kaminoUsdc(3000), lent(USDT, 5000)]).coverageState === "complete" && cover([kaminoUsdc(3000), lent(USDT, 5000)]).verifiedLiquidStableValueUsd === 3000 &&
    // A borrowed USDT balance was never coverage and is still refused as debt, not by this rule.
    classifyPositionCoverage({ ...lent(USDT, 2500), side: "borrowed" } as WalletPosition).exclusionReason === "debt does not add buffer coverage",
    [lent(USDC, 2500), usdtUsdcPool, solUsdtPool, usdcLoanOwingUsdt].map((p) => cover([usdc(1000), p]).coverageState).join(","));

  /* ---- D22-10 "PUT STABLECOINS TO WORK" ---- */
  const cardRail = railWithoutKaminoCard([sol(9000), usdc(3000), usdt(4000)]);
  const card = cardRail.cards.find((c) => c.id === STABLE_YIELD_SUGGESTION_ID);
  const review = cardRail.reviewDetailsById?.[STABLE_YIELD_SUGGESTION_ID];
  const metricOf = (label: string) => review?.metrics.find((m) => m.label === label)?.value;
  add("D22-10: \"Put Stablecoins to Work\" counts wallet USDC only — USDC $3,000 + USDT $4,000 reviews $3,000 of one stablecoin, USDC (was: $7,000 of two), and the reserve it shows is the same $3,000",
    card?.title === "Put Stablecoins to Work" && card?.impact_text === "Eligible stablecoins to review: $3,000" &&
    card?.description === "You have liquid stablecoins that may be eligible for conservative yield options while still supporting your Safety Buffer." &&
    metricOf("Liquid stablecoins to review") === 3000 && metricOf("Stablecoin count") === 1 && metricOf("Safety Buffer reserve") === 3000 &&
    (review?.involvedAssets ?? []).map((a) => a.symbol).join(",") === "USDC" && !/\bUSDT\b/.test(JSON.stringify([cardRail.cards, review])),
    `${card?.impact_text} | ${(review?.involvedAssets ?? []).map((a) => a.symbol).join(",")}`);
  const noUsdc = railWithoutKaminoCard([sol(9000), kaminoUsdc(3000), usdt(4000)]);
  const littleUsdc = railWithoutKaminoCard([sol(9000), kaminoUsdc(3000), usdc(50), usdt(4000)]);
  const usdtOnly = railWithoutKaminoCard([sol(9000), usdt(7000)]);
  add("D22-10: a wallet with no USDC to review gets no such card rather than one for $0 — USDT alone (buffer short), USDT beside a buffer lent in Kamino SOL/BTC, or with only $50 of USDC (under the $100 minimum)",
    [noUsdc, littleUsdc, usdtOnly].every((x) => !x.cards.some((c) => c.id === STABLE_YIELD_SUGGESTION_ID) && !/\bUSDT\b/.test(JSON.stringify(x.cards))) &&
    usdtOnly.cards.map((c) => c.id).join(",") === "top_up_buffer" && noUsdc.cards.length > 0 &&
    // USDC alone is as before.
    railWithoutKaminoCard([sol(9000), usdc(3000)]).cards.find((c) => c.id === STABLE_YIELD_SUGGESTION_ID)?.impact_text === "Eligible stablecoins to review: $3,000",
    [noUsdc, littleUsdc, usdtOnly].map((x) => x.cards.map((c) => c.id).join(",")).join(" | "));

  /* ---- D22-11 USDC EQUAL TO THE BUFFER, PLUS USDT ---- */
  const exact = rail([sol(5400), usdc(3000), usdt(20000)]);
  const above = rail([sol(5400), usdc(3500), usdt(20000)]);
  const exactCover = cover([usdc(3000), usdt(20000)]);
  const getUsdc = exact.cards.find((c) => c.id === "contribution_get_usdc");
  const rebalance = above.cards.find((c) => c.type === "rebalance_to_plan");
  add("D22-11: USDC $3,000 + USDT $20,000 against a $3,000 buffer — complete on the USDC alone, and all of it is buffer money: the plan asks for USDC (\"Add USDC for Your Plan\"), no investment is drawn from the buffer, no Rebalance, no buffer card",
    exactCover.coverageState === "complete" && exactCover.verifiedLiquidStableValueUsd === 3000 && exactCover.shortfallUsd === 0 &&
    getUsdc?.title === "Add USDC for Your Plan" && !exact.cards.some((c) => c.id === "contribution_dca" || c.id === "top_up_buffer" || c.type === "rebalance_to_plan") &&
    !/\bUSDT\b/.test(JSON.stringify(exact.cards)),
    exact.cards.map((c) => c.id).join(","));
  add("D22-11: with $500 of USDC above the buffer (USDC $3,500 + USDT $20,000), Rebalance offers that $500 of USDC only — never the USDT",
    /\$500 of USDC above your Safety Buffer/.test(JSON.stringify(rebalance ?? null)) && !/\bUSDT\b/.test(JSON.stringify(above.cards)) &&
    !above.cards.some((c) => c.id === "contribution_dca" || c.id === "top_up_buffer"),
    `${rebalance?.title}: ${rebalance?.description}`);

  return checks;
}
