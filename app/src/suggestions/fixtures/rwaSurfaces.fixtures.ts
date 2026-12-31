/**
 * The RWA target, stage 4 — the SURFACES, for a user WITH an RWA target only: the Dashboard card "Current vs Recommended
 * Allocation" (suggestions/rwaAllocationCard.ts, drawn by components/DashboardBody.tsx), the Rebalance / Trim sentences
 * and review rows, and the internal /testing gallery tab "RWA Target".
 *
 * WHO THESE CHECKS ARE ABOUT. The gold class was OFF in the product until 2026-12-30 (GOLD_TURN_ON_RECORD); it is on here only inside `withGoldClass(true, …)`.
 * A user with an RWA target: he switched gold on himself and his table cell is above 0. Everyone else keeps the card as
 * it was — RS-1, and the unedited GC-20 / GC-29 / RT-9.
 *
 * OWNER DECISIONS, 2026-12-23, quoted in the check names. Decision 2 (the cost and size of a suggested gold sale) was
 * answered later that day ("no fixed size, cost limit decides, 1% is ok") and is RECORDED ONLY — no sale is built — so
 * RS-12 still checks that no surface shows a gold sale while the sale's own switches are off (stage 6; its states are SL-*). His answers to the review ("Ok", "Agree"…) are in RS-18 to RS-20.
 *
 * The gallery's own wallets (pages/rwaTargetTestingScenarios.ts) are measured here, so what the owner looks at and what
 * is checked are the same. Round fixture figures (PAXG $3,600, SOL $150), not quotes. No real wallet address.
 */
import { existsSync, readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { GOLD_FIXTURE_ROWS } from "./goldClass.fixtures";
import { GOLD_CLASS_ENABLED, turnOnAccountsFor, GOLD_RWA_REVIEW_RECORD, GOLD_RWA_REVIEW_RECORD_VALIDATION, GOLD_RWA_SURFACES_RECORD, GOLD_RWA_TARGET_RECORD, GOLD_RWA_TARGET_RECORD_VALIDATION, deriveGoldValue, isUnpricedGold, validateGoldRwaReviewRecord, validateGoldRwaSurfacesRecord, withGoldClass } from "../../wallet/goldClass";
import type { WalletPosition } from "../../wallet/walletPosition";
import { splitCountedPositions } from "../../wallet/verifiedTokenIdentity";
import { deriveSafetyBuffer, deriveStableValue, deriveValueBreakdown } from "../../wallet/walletSummary";
import { getSafetyBufferTargetMonths } from "../../wallet/safetyBufferTarget";
import type { SavedGoal } from "../../types/goal";
import { deriveRwaAllocationCard, pctText1, pointDifference, rwaAllocationSummary, rwaPctText, type RwaAllocationCard } from "../rwaAllocationCard";
import { RWA_SALE_LINE_PCT, rwaShareShownPct } from "../rwaTargetSharePolicy";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { RWA_GALLERY_SCENARIOS, runRwaGalleryRail, type RwaGalleryScenario, type RwaGalleryStateKey } from "../../pages/rwaTargetTestingScenarios";
import { ALLOCATION_RWA_ABOVE_TARGET_NOTE, ALLOCATION_RWA_NO_AMOUNT, ALLOCATION_RWA_PRICE_UNAVAILABLE, ALLOCATION_RWA_UNPRICED, REVIEW_LABEL_CURRENT_RWA_ALLOCATION } from "../../state/approvedCopy";

const { NOW, sol, usdc, bonk, paxg } = GOLD_FIXTURE_ROWS;
const OPTED_IN: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
const TITLE = "Current vs Recommended Allocation";
/** Medium, 5 Years: the rail's three shares of the whole portfolio (63.5 / 36.5 with 4% off the top). */
const SHARES_4 = { targetRwaPct: 4, portfolioCryptoPct: 60.96, portfolioStablePct: 35.04 };

const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };
const near = (a: number | null | undefined, b: number, eps = 1e-6) => typeof a === "number" && Math.abs(a - b) < eps;
const rail = (goal: SavedGoal, ps: WalletPosition[]) => withGoldClass(true, () =>
  deriveRailSuggestions({ positions: splitCountedPositions(ps).counted, pricedAsOf: NOW, goal, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW }));

/** The Dashboard card of one gallery wallet, worked out the way DashboardBody does (same readers, same order). */
function galleryCard(key: RwaGalleryStateKey): { sc: RwaGalleryScenario; rail: ReturnType<typeof runRwaGalleryRail>; card: RwaAllocationCard | null; goldUsd: number; wholeUsd: number } {
  const sc = RWA_GALLERY_SCENARIOS.find((s) => s.key === key) as RwaGalleryScenario;
  const r = runRwaGalleryRail(sc);
  return withGoldClass(true, () => {
    const wholeUsd = deriveValueBreakdown(sc.positions).totalUsd ?? 0;
    const goldUsd = deriveGoldValue(sc.positions);
    const buffer = deriveSafetyBuffer(sc.positions, sc.goal.expenses_monthly, getSafetyBufferTargetMonths(sc.goal.risk_tolerance));
    const card = deriveRwaAllocationCard({ rwaTarget: r.targetSummary?.rwa, wholeTotalUsd: wholeUsd, stableUsd: deriveStableValue(sc.positions), goldUsd, goldUnpriced: sc.positions.some(isUnpricedGold), bufferTargetUsd: buffer?.targetUsd ?? null });
    return { sc, rail: r, card, goldUsd, wholeUsd };
  });
}

export function runRwaSurfacesFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, fn: () => boolean | string) => {
    try { const r = fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  add("RS-1: NO RWA TARGET → THE CARD AS IT WAS: with no three shares there is no RWA card model (no gold; PAXG held but gold never switched on; the build switch off), and DashboardBody draws the new rows only from that model — its old rows are still in the file, unedited", () => {
    const noGold = galleryCard("no_gold"), heldNoTarget = galleryCard("gold_no_target");
    const switchOff = withGoldClass(false, () => deriveRailSuggestions({ positions: [sol(16470), usdc(9450), paxg(false, 0.3)], pricedAsOf: NOW, goal: OPTED_IN, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW }).targetSummary);
    const dash = src("components/DashboardBody.tsx");
    return (noGold.card === null && noGold.rail.targetSummary?.rwa === undefined && noGold.goldUsd === 0
      && heldNoTarget.card === null && heldNoTarget.rail.targetSummary?.rwa === undefined && heldNoTarget.goldUsd === 1080
      && switchOff !== undefined && switchOff.rwa === undefined
      && deriveRwaAllocationCard({ rwaTarget: undefined, wholeTotalUsd: 27000, stableUsd: 9450, goldUsd: 1080, goldUnpriced: false, bufferTargetUsd: 3000 }) === null
      && deriveRwaAllocationCard({ rwaTarget: null, wholeTotalUsd: 27000, stableUsd: 9450, goldUsd: 1080, goldUnpriced: false, bufferTargetUsd: 3000 }) === null
      && (!dash || (/const rwaCard = targetUsable\n\s*\? deriveRwaAllocationCard\(\{ rwaTarget: targetSummary\?\.rwa, wholeTotalUsd: wholeTotal, stableUsd, goldUsd, goldUnpriced: totalValuePositions\.some\(isUnpricedGold\), bufferTargetUsd: buffer\?\.targetUsd \?\? null \}\)\n\s*: null;/.test(dash)
        && /\{rwaCard && rwaPops \? \(/.test(dash)
        // The rows every other user gets, exactly as they were written before this stage.
        && /<div className="allocation__groups" role="img" aria-label=\{allocationSummary\}>/.test(dash)
        && /\{goldUsd > 0 && allocationRow\(ALLOCATION_LABEL_GOLD, goldPct, goldUsd, "gold", pops\?\.currentRwa\)\}/.test(dash)
        && /\{allocationRow\(ALLOCATION_LABEL_CRYPTO, targetUsable \? \(targetCryptoPct as number\) : null, targetUsable \? \(targetCryptoUsd as number\) : 0, "current", pops\?\.recCrypto\)\}/.test(dash)
        && /\{allocationRow\(ALLOCATION_LABEL_STABLES, targetUsable \? \(targetStablePct as number\) : null, targetUsable \? \(targetStableUsd as number\) : 0, "recommended", pops\?\.recStables\)\}/.test(dash)))) || JSON.stringify({ a: noGold.card, b: heldNoTarget.card, c: switchOff });
  });

  add("RS-2: OPTION \"B\" — the THIRD RECOMMENDED ROW: at target (SOL $16,470 + USDC $9,450 + 0.3 PAXG = $27,000) Recommended reads Crypto $16,459.20 / Stables $9,460.80 / RWA $1,080, 60.96 + 35.04 + 4 = 100, and DashboardBody draws that RWA row", () => {
    const { card } = galleryCard("target_met");
    const dash = src("components/DashboardBody.tsx");
    if (!card) return "no card for a user with an RWA target";
    const r = card.recommended;
    return (near(r.cryptoUsd, 16459.2) && near(r.stableUsd, 9460.8) && near(r.rwaUsd, 1080) && near(r.cryptoPct, 60.96) && near(r.stablePct, 35.04) && near(r.rwaPct, 4)
      && near(r.cryptoPct + r.stablePct + r.rwaPct, 100) && near(r.cryptoUsd + r.stableUsd + r.rwaUsd, 27000) && r.bufferFloorApplied === false
      && (!dash || /\{allocationRow\(ALLOCATION_LABEL_GOLD, rwaCard\.recommended\.rwaPct, rwaCard\.recommended\.rwaUsd, "gold", rwaPops\.recRwa\)\}/.test(dash))) || JSON.stringify(r);
  });

  add("RS-3: DECISION 5 (\"A\") — every Current row is a share of the WHOLE portfolio: SOL $16,470 + USDC $9,450 + 1 PAXG = $29,520 reads 55.79 / 32.01 / 12.20 (adds up to 100), the same figures the Rebalance measurement holds", () => {
    const { card, rail: r } = galleryCard("sale_line");
    if (!card) return "no card";
    const c = card.current, m = r.rwaMeasurement;
    return (near(c.cryptoPct, (16470 / 29520) * 100) && near(c.stablePct, (9450 / 29520) * 100) && near(c.rwaPct, (3600 / 29520) * 100) && c.cryptoUsd === 16470 && c.stableUsd === 9450 && c.rwaUsd === 3600
      && near((c.cryptoPct as number) + (c.stablePct as number) + (c.rwaPct as number), 100)
      // Card and engine agree: the measurement's base is the same $29,520 and its RWA share the same 12.2 (2 dp).
      && m?.base === "whole_portfolio" && m.basePortfolioValueUsd === 29520 && m.currentRwaPct === Math.round((c.rwaPct as number) * 100) / 100) || JSON.stringify({ c, m });
  });

  add("RS-4: DECISION 5 (\"A\") and \"Agree\" (one decimal on all three rows) — the hover Difference of every row, one decimal: RWA 12.2% against 4% reads +8.2% on Current and -8.2% on Recommended (crypto -5.2% / +5.2%, stables -3.0% / +3.0%), all on the whole portfolio; at target all six read 0.0%; with no gold held the Current RWA row is $0, 0% and -4.0%; the two sides of a row always show the same size", () => {
    const over = galleryCard("sale_line").card, met = galleryCard("target_met").card;
    const noneHeld = deriveRwaAllocationCard({ rwaTarget: SHARES_4, wholeTotalUsd: 27000, stableUsd: 10530, goldUsd: 0, goldUnpriced: false, bufferTargetUsd: 3000 });
    // A gap of exactly 2.25 points (crypto 62.25% against 60%, RWA at its 4%): the two sides of the row show the same size, +2.3% and -2.3%.
    const half = deriveRwaAllocationCard({ rwaTarget: { targetRwaPct: 4, portfolioCryptoPct: 60, portfolioStablePct: 36 }, wholeTotalUsd: 800, stableUsd: 270, goldUsd: 32, goldUnpriced: false, bufferTargetUsd: null });
    const dash = src("components/DashboardBody.tsx");
    if (!over || !met || !noneHeld || !half) return "no card";
    return (near(half.current.cryptoPct, 62.25) && near(half.recommended.cryptoPct, 60) && half.currentDifference.crypto === "+2.3%" && half.recommendedDifference.crypto === "-2.3%"
      && JSON.stringify(over.currentDifference) === JSON.stringify({ crypto: "-5.2%", stables: "-3.0%", rwa: "+8.2%" })
      && JSON.stringify(over.recommendedDifference) === JSON.stringify({ crypto: "+5.2%", stables: "+3.0%", rwa: "-8.2%" })
      && JSON.stringify(met.currentDifference) === JSON.stringify({ crypto: "0.0%", stables: "0.0%", rwa: "0.0%" }) && JSON.stringify(met.recommendedDifference) === JSON.stringify(met.currentDifference)
      && noneHeld.current.rwaUsd === 0 && noneHeld.current.rwaPct === 0 && noneHeld.currentDifference.rwa === "-4.0%" && noneHeld.recommendedDifference.rwa === "+4.0%"
      // Each hover takes its Difference from the card model.
      && (!dash || (/currentRwa: cur\.rwaUsd !== null && rwaCard\.currentDifference\.rwa !== null \? whyNoSale\(mkPopText\(C, ALLOCATION_LABEL_GOLD, C, cur\.rwaUsd, R, rec\.rwaUsd, rwaCard\.currentDifference\.rwa\)\) : noPricePop\("current", rec\.rwaUsd\),/.test(dash)
        && /currentCrypto: mkPopText\(C, ALLOCATION_LABEL_CRYPTO, C, cur\.cryptoUsd, R, rec\.cryptoUsd, rwaCard\.currentDifference\.crypto\),/.test(dash)
        && /recStables: mkPopText\(R, ALLOCATION_LABEL_STABLES, R, rec\.stableUsd, C, cur\.stableUsd, rwaCard\.recommendedDifference\.stables\),/.test(dash)))) || JSON.stringify({ over: over.currentDifference, met: met.currentDifference, none: noneHeld.currentDifference, half: half.currentDifference });
  });

  add("RS-5: DECISION 6 — \"buffer first, then RWA and crypto share what is left in proportion\", ON THE CARD: $5,000 with a $4,000 Safety Buffer → Recommended Stables $4,000, RWA $61.58, Crypto $938.42 (adds up to $5,000 and to 100%), and each Difference is taken from those amounts", () => {
    // SOL $3,000 + USDC $1,820 + 0.05 PAXG ($180). Left after the buffer: $1,000, shared 4 : 60.96.
    const card = deriveRwaAllocationCard({ rwaTarget: SHARES_4, wholeTotalUsd: 5000, stableUsd: 1820, goldUsd: 180, goldUnpriced: false, bufferTargetUsd: 4000 });
    if (!card) return "no card";
    const r = card.recommended;
    return (r.stableUsd === 4000 && near(r.rwaUsd, 1000 * (4 / 64.96)) && near(r.cryptoUsd, 1000 * (60.96 / 64.96)) && near(r.rwaUsd, 61.576354679) && r.bufferFloorApplied === true
      && near(r.stableUsd + r.rwaUsd + r.cryptoUsd, 5000) && near(r.stablePct + r.rwaPct + r.cryptoPct, 100) && near(r.stablePct, 80)
      // The RWA row: 3.6% of the whole against the card's 1.23%.
      && card.currentDifference.rwa === "+2.4%" && card.recommendedDifference.rwa === "-2.4%"
      // 3.6% is over the card's own figure, so RWA counts as at target ("all recommended", 2026-12-24; before it the plain
      // 4% was the test and it counted as under): Crypto and Stables are compared over the whole, on the bars' own shares.
      && card.currentDifference.crypto === "+41.2%" && card.currentDifference.stables === "-43.6%") || JSON.stringify(card);
  });

  add("RS-6: the SPOKEN SUMMARY names RWA on both sides for a user with an RWA target (PROPOSED wording) with ONE DECIMAL on all three figures of each side (\"Agree\"), and DashboardBody reads it out for these users only", () => {
    const below = galleryCard("target_below").card, over = galleryCard("sale_line").card;
    const dash = src("components/DashboardBody.tsx");
    if (!below || !over) return "no card";
    const a = rwaAllocationSummary(below, { title: TITLE, marketExcluded: false }), b = rwaAllocationSummary(over, { title: TITLE, marketExcluded: true });
    return (a === "Current vs Recommended Allocation. Current mix by value: Crypto $16,470 (61.0%), Stables $9,990 (37.0%), RWA $540 (2.0%). Recommended target: Crypto $16,459 (61.0%), Stables $9,461 (35.0%), RWA $1,080 (4.0%). All target-allocation inputs are current."
      && b === "Current vs Recommended Allocation. Current mix by value: Crypto $16,470 (55.8%), Stables $9,450 (32.0%), RWA $3,600 (12.2%). Recommended target: Crypto $17,995 (61.0%), Stables $10,344 (35.0%), RWA $1,181 (4.0%). Market data was excluded from this calculation."
      && (!dash || /aria-label=\{rwaAllocationSummary\(rwaCard, \{ title: s\.allocation\.title, marketExcluded: targetMarketExcluded \}\)\}/.test(dash))) || `${a} | ${b}`;
  });

  add("RS-7: DECISION 7 (\"agree on both\") — PAXG with NO PRICE on the card: the Current RWA row has no percentage and no amount (\"—\", never $0), neither RWA row has a hover, Crypto and Stables read exactly as for the same wallet without the gold, and the engine indicates no gold sale and no gold purchase", () => {
    const { card, rail: r, wholeUsd } = galleryCard("unpriced");
    const without = deriveRwaAllocationCard({ rwaTarget: SHARES_4, wholeTotalUsd: 25920, stableUsd: 9450, goldUsd: 0, goldUnpriced: false, bufferTargetUsd: 3000 });
    const dash = src("components/DashboardBody.tsx");
    if (!card || !without) return "no card";
    const c = card.current, m = r.rwaMeasurement;
    const spoken = rwaAllocationSummary(card, { title: TITLE, marketExcluded: false });
    return (card.rwaPriced === false && c.rwaPct === null && c.rwaUsd === null && card.currentDifference.rwa === null && card.recommendedDifference.rwa === null && wholeUsd === 25920
      // As if the gold were not held: the same crypto / stables figures, the same Recommended amounts, the same two differences.
      && c.cryptoPct === without.current.cryptoPct && c.stablePct === without.current.stablePct && near(c.cryptoPct + c.stablePct, 100)
      && JSON.stringify(card.recommended) === JSON.stringify(without.recommended) && card.currentDifference.crypto === without.currentDifference.crypto && card.currentDifference.stables === without.currentDifference.stables
      && m?.currentRwaPct === null && m.goldSaleIndicated === false && m.monthlyPlanMayBuyGold === false
      && spoken.includes(`Stables $9,450 (36.5%). ${ALLOCATION_RWA_UNPRICED} Recommended target:`)
      // "Ok" (unpriced PAXG keeps the Recommended RWA row): it is still drawn, 4% of what is priced.
      && near(card.recommended.rwaUsd, 1036.8) && spoken.includes(", RWA $1,037 (4.0%).") && !/Current mix by value:[^.]*RWA/.test(spoken)
      && (!dash || (/allocationRow\(ALLOCATION_LABEL_GOLD, rwaCard\.current\.rwaPct, rwaCard\.current\.rwaUsd \?\? 0, "gold", rwaPops\.currentRwa, rwaCard\.current\.rwaUsd === null \? ALLOCATION_RWA_NO_AMOUNT : undefined\)/.test(dash) && ALLOCATION_RWA_NO_AMOUNT === "\u2014"
        && !/<p[^>]*>\{ALLOCATION_RWA_UNPRICED\}/.test(dash) && dash.includes("note = ALLOCATION_RWA_UNPRICED;") && (dash.match(/diff: null, note, aria: /g) ?? []).length === 2 // in both hovers, not under the bars (owner, 2026-12-28)
        
        // Both RWA bars' hovers say the price is unavailable, with no Difference (owner: Recommended 2026-12-25, Current 2026-12-28).
        && ALLOCATION_RWA_PRICE_UNAVAILABLE === "Price unavailable" && dash.includes(": noPricePop(\"recommended\", rec.rwaUsd),") && dash.includes(": noPricePop(\"current\", rec.rwaUsd),") && dash.includes("{pop.primaryUsd === null ? ALLOCATION_RWA_PRICE_UNAVAILABLE : usd0(pop.primaryUsd)}") && dash.includes("secondaryUsd: null, diff: null,")
        && dash.includes("{pop.secondaryUsd === null ? ALLOCATION_RWA_PRICE_UNAVAILABLE : usd0(pop.secondaryUsd)}") && dash.includes("{pop.diff !== null && (")
        && /<span className="allocation__value">\{valueText \?\? usd0\(usd\)\}<\/span>/.test(dash)))) || JSON.stringify({ card, m, spoken });
  });

  add("RS-8: \"Agree\" — ONE DECIMAL ON ALL THREE ROWS for a user with a target: the half shares read 1.5% and 2.5% (never 2% and 3%), whole figures read 4.0% and 0.0%, and a side adds up on one footing (Current 44.4 + 54.4 + 1.2 = 100.0; Recommended 50.7 + 47.8 + 1.5 = 100.0, the three shares of the whole — AMENDED 2026-12-28, GOLD_THREE_PART_RECORD); a 1.2% holding against a 1.5% target reads a Difference of 0.3%", () => {
    const { card, rail: r } = galleryCard("half_share");
    if (!card) return "no card";
    const spoken = rwaAllocationSummary(card, { title: TITLE, marketExcluded: false });
    return (rwaPctText(1.5) === "1.5" && rwaPctText(2.5) === "2.5" && rwaPctText(1) === "1.0" && rwaPctText(4) === "4.0" && rwaPctText(5) === "5.0" && rwaPctText(0) === "0.0"
      && rwaPctText(12.195121951219512) === "12.2" && rwaPctText(3.9999999999999987) === "4.0" && rwaPctText(1.4999999999999998) === "1.5" && rwaPctText(52.94117647) === "52.9"
      && pctText1(60.96) === "61.0" && pctText1(35.04) === "35.0" && pctText1(63.5) === "63.5" && pctText1(0) === "0.0" && pctText1(100) === "100.0"
      && r.targetSummary?.rwa?.targetRwaPct === 1.5 && near(card.recommended.rwaPct, 1.5) && near(card.recommended.rwaUsd, 405) && near(card.current.rwaPct, 1.2)
      && card.currentDifference.rwa === "-0.3%" && card.recommendedDifference.rwa === "+0.3%"
      && spoken.includes("Crypto $12,000 (44.4%), Stables $14,676 (54.4%), RWA $324 (1.2%). Recommended target: Crypto $13,696 (50.7%), Stables $12,899 (47.8%), RWA $405 (1.5%).")
      && Math.round((50.7 + 47.8 + 1.5) * 10) / 10 === 100 && Math.round((44.4 + 54.4 + 1.2) * 10) / 10 === 100) || `${JSON.stringify(card.currentDifference)} | ${spoken}`;
  });

  add("RS-9: REBALANCE, user with an RWA target — the existing sentence is TRUE UNCHANGED (\"Crypto makes up 40% of your portfolio, below your 61% target\" = the Dashboard's own 40% and 60.96%), and the review rows add up to the whole: crypto 40 + stablecoin 52 + the new row Current RWA allocation 8 (PROPOSED); nobody else gets that row", () => {
    const { card, rail: r } = galleryCard("rebalance"); // SOL $18,000 + USDC $23,400 + 1 PAXG = $45,000
    const reb = r.cards.find((c) => c.id === "rebalance_to_plan");
    const rows = (x: ReturnType<typeof rail>) => (x.reviewDetailsById?.rebalance_to_plan?.metrics ?? []).map((m) => `${m.label}=${m.value}`);
    const mine = rows(r);
    const ps = [sol(18000), usdc(23400), paxg(true, 1)];
    const noTarget = rows(rail(DEMO_GOAL, ps)), unpriced = rows(rail(OPTED_IN, [sol(12000), usdc(23400), paxg(true, 1, false)])), noGold = rows(rail(OPTED_IN, [sol(12000), usdc(23400)]));
    // The other direction (crypto over target): SOL $30,000 + USDC $6,000 + 1 PAXG = $39,600.
    const sell = rail(OPTED_IN, [sol(30000), usdc(6000), paxg(true, 1)]);
    if (!card) return "no card";
    return (reb?.description === "Crypto makes up 40% of your portfolio, below your 61% target. Swap $7,632 of USDC above your Safety Buffer into SOL to move closer to your target."
      && near(card.current.cryptoPct, 40) && near(card.recommended.cryptoPct, 60.96) && near(card.current.stablePct, 52) && near(card.current.rwaPct, 8)
      && mine.includes("Current crypto allocation=40") && mine.includes("Current stablecoin allocation=52") && mine[mine.length - 1] === `${REVIEW_LABEL_CURRENT_RWA_ALLOCATION}=8`
      && rows(sell).includes("Current crypto allocation=75.76") && rows(sell).includes("Current stablecoin allocation=15.15") && rows(sell).includes("Current RWA allocation=9.1")
      // No RWA target, PAXG with no price, no PAXG held: a Rebalance review with no RWA row.
      && noTarget.length > 0 && unpriced.length > 0 && noGold.length > 0 && ![...noTarget, ...unpriced, ...noGold].some((l) => /RWA/.test(l))) || JSON.stringify({ d: reb?.description, mine, noTarget, unpriced, noGold });
  });

  add("RS-10: TRIM — the existing sentence is TRUE UNCHANGED: BONK $1,500 beside SOL $5,000 + USDC $4,000 + 3 PAXG reads \"BONK represents 7% of your portfolio\" (7.04% of the whole $21,300) with or without an RWA target (AMENDED 2026-12-28, GOLD_COUNT_RECORD)", () => {
    const ps = [sol(5000), usdc(4000), bonk(1500), paxg(true, 3)];
    const line = (goal: SavedGoal) => rail(goal, ps).cards.find((c) => c.id === "trim_long_tail_assets")?.description ?? "";
    return (line(OPTED_IN) === "BONK represents 7% of your portfolio. Swap $1,500 to USDC to reduce non-core exposure." && Math.round((1500 / 21300) * 1000) / 10 === 7
      && line(DEMO_GOAL) === line(OPTED_IN)) || `${line(OPTED_IN)} | ${line(DEMO_GOAL)}`;
  });

  add("RS-11: THE GALLERY (/testing?tab=rwa_target) shows the states asked for, each from the real rail with the gold class on for the preview only: no gold; PAXG held, no target; below target; target met; 10% or more (sale indicated, no card); PAXG with no price", () => {
    const g = (k: RwaGalleryStateKey) => galleryCard(k);
    const below = g("target_below"), met = g("target_met"), sale = g("sale_line"), unpriced = g("unpriced"), noGold = g("no_gold"), held = g("gold_no_target");
    const page = src("pages/TestingPage.tsx"), gallery = src("pages/rwaTargetTestingFixtures.tsx");
    return (RWA_GALLERY_SCENARIOS.map((s) => s.key).join(",") === "no_gold,gold_no_target,target_below,target_met,sale_line,unpriced,half_share,rebalance,on_no_gold_over,on_no_gold_short,under_with_rebalance,small_portfolio,just_under_sale_line"
      && new Set(RWA_GALLERY_SCENARIOS.map((s) => s.label.split(" ")[0])).size === 13
      && noGold.card === null && noGold.goldUsd === 0 && held.card === null && held.goldUsd > 0
      && near(below.card?.current.rwaPct, 2) && below.rail.rwaMeasurement?.goldSaleIndicated === false && below.rail.rwaMeasurement.monthlyPlanMayBuyGold === true
      && near(met.card?.current.rwaPct, 4) && met.rail.rwaMeasurement?.goldSaleIndicated === false && met.rail.rwaMeasurement.monthlyPlanMayBuyGold === false
      && (sale.card?.current.rwaPct ?? 0) >= 10 && sale.rail.rwaMeasurement?.goldSaleIndicated === true && !/PAXG|RWA|gold/i.test(JSON.stringify(sale.rail.cards)) && !sale.rail.cards.some((c) => /^on_track/.test(c.id))
      && unpriced.card?.rwaPriced === false
      // The product's switch is on since 2026-12-30 (it was off); the gallery still only uses the scopes provided for testing pages,
      // and forces the sale's and the purchase's switches off, so "sale indicated, no card" is still what the case shows.
      && GOLD_CLASS_ENABLED === true && (!src("pages/rwaTargetTestingScenarios.ts") || src("pages/rwaTargetTestingScenarios.ts").includes("withGoldClass(true, () => withGoldSaleSuggestion(false, () => withGoldPurchaseButton(false, () =>\n    deriveRailSuggestions({"))
      && (!page || (/\{ id: "rwa_target", label: "RWA Target" \}/.test(page) && /active === "rwa_target" \? RWA_TARGET_GALLERY_CASES/.test(page)))
      && (!gallery || (/withGoldClass\(true, \(\) => withGoldSaleSuggestion\(false, \(\) =>\n\s*DashboardBody\(\{/.test(gallery) && !/GOLD_CLASS_ENABLED\s*=/.test(gallery)
        // Review 2026-12-23: never with a wallet connected — the body's live hooks would read it with the gold class forced on.
        && /const \{ sessionPublicKey \} = useLendWallet\(useContext\(LendExecutionSeamContext\)\);\n\s*if \(sessionPublicKey\) return <p className="testing-page__cell-label">\{WALLET_CONNECTED_NOTE\}<\/p>;\n\s*return <RwaDashboardPreview scenario=\{scenario\} \/>;/.test(gallery)
        && (gallery.match(/DashboardBody\(\{/g) ?? []).length === 1 && /function RwaDashboardPreview\(/.test(gallery)))) || JSON.stringify({ below: below.card?.current, met: met.card?.current, sale: sale.rail.rwaMeasurement });
  });

  add("RS-12: NO SURFACE SHOWS A GOLD SALE while the sale's own switches are off (as built; AMENDED 2026-12-24, stage 6) — at RWA 12.2% the card model carries no sale field, no card or review names PAXG, and no sale sentence exists as a string outside the stage 6 block (the \"monthly plan adds PAXG\" line exists since stage 5: RP-21)", () => {
    const { card, rail: r } = galleryCard("sale_line");
    const copy = src("state/approvedCopy.ts"), dash = src("components/DashboardBody.tsx"), model = src("suggestions/rwaAllocationCard.ts");
    const strings = (text: string) => (text.replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "").match(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? []).join("\n");
    if (!card) return "no card";
    return (Object.keys(card).sort().join(",") === "current,currentDifference,empty,recommended,recommendedDifference,rwaAboveTargetHeld,rwaPriced" && card.rwaAboveTargetHeld === false
      && !/sale|sell|swap/i.test(JSON.stringify(card)) && !/PAXG|RWA|gold/i.test(JSON.stringify({ c: r.cards, d: r.reviewDetailsById, s: r.swapActionById }))
      && (!copy || (!/of PAXG to USDC|PAXG to USDC|sell(ing)? (part of )?(your )?(PAXG|gold|RWA)|This swap may cost up to/i.test(strings(copy.replace(/\/\*\n \* RWA TARGET, STAGE 6 [^]*?export const GOLD_SALE_AFTER_LABEL = .*\n/, "")))))
      && (!dash || !/sale|sell/i.test(strings(dash.replace(/^import .*$/gm, "")))) && (!model || !/sale|sell/i.test(strings(model)))) || JSON.stringify(Object.keys(card));
  });

  add("RS-13: the two new sentences and the dash live in approvedCopy — the sentences OWNER-APPROVED 2026-12-23 (\"wording looks good\") and no longer marked proposed, the dash still marked PROPOSED, NEEDS OWNER APPROVAL — and no component spells them or the class label out itself", () => {
    const copy = src("state/approvedCopy.ts"), dash = src("components/DashboardBody.tsx"), reb = src("suggestions/rebalanceSuggestion.ts"), model = src("suggestions/rwaAllocationCard.ts");
    return (ALLOCATION_RWA_UNPRICED === "We couldn\u2019t price your PAXG, so your RWA share isn\u2019t shown." && REVIEW_LABEL_CURRENT_RWA_ALLOCATION === "Current RWA allocation"
      && (!copy || (/OWNER-APPROVED WORDING, 2026-12-23 \(Ashot: "wording looks good"(?:(?!export const)[^])*\*\/\nexport const ALLOCATION_RWA_UNPRICED =/.test(copy) && /OWNER-APPROVED WORDING, 2026-12-23 \(Ashot: "wording looks good"(?:(?!export const)[^])*\*\/\nexport const REVIEW_LABEL_CURRENT_RWA_ALLOCATION =/.test(copy)
        && !/PROPOSED, NEEDS OWNER APPROVAL(?:(?!export const)[^])*\*\/\nexport const (ALLOCATION_RWA_UNPRICED|REVIEW_LABEL_CURRENT_RWA_ALLOCATION) =/.test(copy)
        && /PROPOSED, NEEDS OWNER APPROVAL(?:(?!export const)[^])*\*\/\nexport const ALLOCATION_RWA_NO_AMOUNT =/.test(copy)))
      && (!dash || !/"RWA"|"Gold"|couldn|"\\u2014"/.test(dash)) && (!reb || (!/"Current RWA allocation"/.test(reb) && /pctMetric\(REVIEW_LABEL_CURRENT_RWA_ALLOCATION, rwaShareShownPct\(rwa\.rawRwaDeltaPct \+ rwa\.targetRwaPct\)\)/.test(reb)))
      && (!model || (!/"RWA"|"Gold"/.test(model.replace(/\/\*[^]*?\*\/|\/\/.*$/gm, "")) && /PROPOSED, NEEDS OWNER APPROVAL/.test(model)))) || "a proposed string is unmarked or spelled out in a component";
  });

  add("RS-14: stage 4 is a NEW dated entry under the RWA-target record, which is unchanged: it records NO new owner decision, quotes only replies already on record, lists what was built beyond his words as PROPOSED, and keeps the gold sale first among what is not built", () => {
    const r = GOLD_RWA_SURFACES_RECORD, v = validateGoldRwaSurfacesRecord();
    const onRecord: readonly string[] = GOLD_RWA_TARGET_RECORD.ownerWords.map((w) => w.answer);
    return (v.valid && r.addedAt === "2026-12-23" && r.newOwnerWords.length === 0 && r.authoredByAutomatedAgent === true
      && r.builtFromHisWords.length === 5 && r.builtFromHisWords.every((b) => onRecord.includes(b.words))
      && r.proposedNeedsOwnerApproval.length === 7 && r.notBuilt.length === 4 && r.notBuilt[0].includes("decision 2 is not decided")
      // The record above it still validates and still has its 12 undecided lines, decision 2 first.
      && GOLD_RWA_TARGET_RECORD_VALIDATION.valid && GOLD_RWA_TARGET_RECORD.stillNotDecided.length === 12 && GOLD_RWA_TARGET_RECORD.stillNotDecided[0].includes("Why we need to sell $500 at a time?")) || v.errors.join("; ");
  });

  // ---------------- Review of 2026-12-23 ----------------
  add("RS-15: NO RWA TARGET, NO GOLD → NO \"RWA\" ANYWHERE ON THE CARD: the legend's RWA dot is drawn only when gold is held or the user has an RWA target, the old card's gold row only when gold is held, and the caption only then — every use of the RWA label in DashboardBody sits behind one of those", () => {
    const dash = src("components/DashboardBody.tsx");
    if (!dash) return true; // source not present in this runner (RS-16 fails in the design-system run if it is missing there)
    const code = dash.replace(/\{\/\*[^]*?\*\/\}|\/\*[^]*?\*\/|\/\/.*$/gm, "");
    // Every line that uses the label, outside the import list.
    const uses = code.split("\n").filter((l) => /ALLOCATION_LABEL_GOLD/.test(l) && !/^\s*ALLOCATION_LABEL_GOLD,\s*$/.test(l)).map((l) => l.trim());
    const guarded = (l: string) =>
      /^\(goldUsd > 0 \? `\$\{ALLOCATION_LABEL_GOLD\} /.test(l) // spoken summary, old card: only with gold held
      || /^\{goldUsd > 0 && allocationRow\(ALLOCATION_LABEL_GOLD, goldPct, goldUsd, "gold", pops\?\.currentRwa\)\}$/.test(l) // old card's third Current row
      || l === '{goldUsd > 0 && allocationRow(ALLOCATION_LABEL_GOLD, targetUsable ? 0 : null, 0, "gold", pops?.recRwa)}' // and its Recommended row, at $0 (owner, 2026-12-25)
      || l === '(goldUsd > 0 ? `, ${ALLOCATION_LABEL_GOLD} ${usd0(0)} (0%).` : ".") +' // the same, spoken
      || /^(currentRwa|recRwa): goldUsd > 0 \? mkPop\(/.test(l) // the old card's RWA hovers (owner, 2026-12-28): only with gold held
      || /^(currentRwa|recRwa): cur\.rwaUsd !== null && /.test(l) // hovers: built only inside `rwaCard ? … : null`
      || /^const C = .*title = `\$\{side === "current" \? C : R\} \$\{ALLOCATION_LABEL_GOLD\}`;$/.test(l) // the no-price hover: called only inside rwaPops (four calls, below)
      || /^\? \{ currentCrypto: zeroPop\(.*rwaCard\.rwaPriced \? zeroPop\("current", ALLOCATION_LABEL_GOLD\) : noPricePop\("current", 0\)/.test(l) // the $0 hovers of an empty wallet with RWA on (owner, 2026-12-28)
      || /^\{allocationRow\(ALLOCATION_LABEL_GOLD, rwaCard\./.test(l) // the RWA-target block's two rows
      || l === "{ALLOCATION_LABEL_GOLD}"; // the legend item, guarded just below
    const popsBlock = code.slice(code.indexOf("const rwaPops ="), code.indexOf("return (\n    <>"));
    return (uses.length === 13 && uses.every(guarded)
      && (code.match(/noPricePop\(/g) ?? []).length === 4 && (popsBlock.match(/noPricePop\(/g) ?? []).length === 4
      && /\{\(goldUsd > 0 \|\| rwaCard\) && \(\n\s*<span className="chart-legend__item">\n\s*<LegendMarker variant="dot" colorToken=\{GOLD_COLOR\} \/>\n\s*\{ALLOCATION_LABEL_GOLD\}\n\s*<\/span>\n\s*\)\}/.test(dash)
      && /const totalCaption = \(goldUsd > 0 \? FS_TOTAL_VALUE_CAPTION_WITH_RWA : FS_TOTAL_VALUE_CAPTION\)/.test(dash)
      && /const rwaPops = rwaCard\?\.empty\n\s*\? \{ currentCrypto: zeroPop[^\n]*\}\n\s*: rwaCard\n\s*\? \(\(\) => \{/.test(code.replace(/^\s*\n/gm, ""))) || `unguarded or unexpected use of the RWA label: ${JSON.stringify(uses.filter((l) => !guarded(l)))} (${uses.length} uses)`;
  });

  add("RS-18: AN EMPTY WALLET WITH RWA ON has its RWA rows (owner, 2026-12-25): $0 everywhere, the Recommended bars at the three shares of the whole (AMENDED 2026-12-28, GOLD_THREE_PART_RECORD); PAXG held with no price: no Current RWA amount", () => {
    const of = (goldUnpriced: boolean) => deriveRwaAllocationCard({ rwaTarget: { targetRwaPct: 4, portfolioCryptoPct: 60.96, portfolioStablePct: 35.04 }, wholeTotalUsd: 0, stableUsd: 0, goldUsd: 0, goldUnpriced, bufferTargetUsd: 3000 });
    const a = of(false), b = of(true);
    return (a !== null && a.empty && a.current.rwaUsd === 0 && a.current.rwaPct === 0 && a.recommended.cryptoPct === 60.96 && a.recommended.stablePct === 35.04 && a.recommended.rwaPct === 4 && a.recommended.cryptoUsd + a.recommended.stableUsd + a.recommended.rwaUsd === 0
      && b !== null && b.empty && b.current.rwaUsd === null && !b.rwaPriced && deriveRwaAllocationCard({ rwaTarget: null, wholeTotalUsd: 0, stableUsd: 0, goldUsd: 0, goldUnpriced: false, bufferTargetUsd: 3000 }) === null) || JSON.stringify({ a, b });
  });

  add("RS-16: IN THE DESIGN-SYSTEM RUN every source file the gold and RWA checks read IS there (they pass without looking when a file cannot be read — right for a copy of the engine elsewhere, wrong here)", () => {
    // The design system's own layout: this suite's entry and the components folder side by side under src/.
    if (!existsSync("src/suggestions/suggestionEngine.fixtures.ts") || !existsSync("src/components")) return true;
    const files = ["components/DashboardBody.tsx", "components/PortfolioAllocationDonuts.tsx", "components/GoalSettings.tsx", "pages/TestingPage.tsx", "pages/rwaTargetTestingFixtures.tsx", "state/approvedCopy.ts", "state/goalState.ts", "wallet/goldClass.ts",
      "suggestions/rwaAllocationCard.ts", "suggestions/rwaTargetSharePolicy.ts", "suggestions/rebalanceSuggestion.ts", "suggestions/rebalanceAssessment.ts", "suggestions/trimAssessment.ts", "suggestions/canonicalTargetAllocation.ts", "suggestions/railTargetContext.ts",
      "suggestions/recommendedAllocationDisplay.ts", "suggestions/onTrackAssessment.ts", "suggestions/onTrackSuggestion.ts", "suggestions/useRailSuggestions.ts"];
    const missing = files.filter((f) => src(f).length === 0);
    return missing.length === 0 || `cannot be read: ${missing.join(", ")}`;
  });

  add("RS-17: the review of stages 1 to 4 is a NEW dated entry under the two records above it, which are unchanged: it records NO new owner decision, lists what was built beyond his words (the three-way targets below target first), and names what must be settled before the switch is on — the undecided gold sale among it", () => {
    const r = GOLD_RWA_REVIEW_RECORD, v = validateGoldRwaReviewRecord();
    return (v.valid && GOLD_RWA_REVIEW_RECORD_VALIDATION.valid && r.addedAt === "2026-12-23" && r.newOwnerWords.length === 0 && r.authoredByAutomatedAgent === true
      && r.builtBeyondHisWords.length === 7 && r.mustBeSettledBeforeTheSwitchIsOn.length === 3
      && r.mustBeSettledBeforeTheSwitchIsOn[0].includes("63.5% crypto / 36.5% stablecoin") && r.mustBeSettledBeforeTheSwitchIsOn[1].includes("decision 2 is not decided")
      // It quotes no new reply of his: the only reply on record for decision 2 is still his question.
      && GOLD_RWA_TARGET_RECORD.ownerWords.find((w) => w.n === 2)?.answer === "Why we need to sell $500 at a time?"
      && validateGoldRwaSurfacesRecord().valid && GOLD_RWA_TARGET_RECORD_VALIDATION.valid&& GOLD_RWA_TARGET_RECORD.stillNotDecided.length === 12
      // 2026-12-30: the switch is on (it was off here), and this record's check passes only because GOLD_TURN_ON_RECORD goes through its three lines.
      && GOLD_CLASS_ENABLED === true && turnOnAccountsFor(r.id, r.mustBeSettledBeforeTheSwitchIsOn) && !turnOnAccountsFor(r.id, r.mustBeSettledBeforeTheSwitchIsOn.slice(0, 2))) || v.errors.join("; ");
  });

  // ---------------- The owner's answers to the review, 2026-12-23 ----------------
  add("RS-18: THE THREE-PART CARD (owner, 2026-12-28: \"yes, build the three-part Rebalance now, wording ok\" — GOLD_THREE_PART_RECORD; before it Crypto and Stables showed the two-way 63.5 / 36.5 until RWA reached its target) — RWA on, no PAXG yet. SOL $36,000 + USDC $14,000: Current 72.0 / 28.0 / 0.0, Recommended 61.0 / 35.0 / 4.0 ($30,480 / $17,520 / $2,000, adding up to the portfolio), Crypto hover +11.0%, and still NO Rebalance card (told to him: switching RWA on never adds or removes one). SOL $26,000 + USDC $24,000: the card says 52% against 61% and swaps $4,480, not $5,750. With 0.3 PAXG: 50.9% against 61%, $5,138, with no \"Not counting RWA\"", () => {
    const g = (k: RwaGalleryStateKey) => galleryCard(k);
    const a = g("on_no_gold_over"), b = g("on_no_gold_short"), c = g("under_with_rebalance");
    const dash = src("components/DashboardBody.tsx");
    if (!a.card || !b.card || !c.card) return "no card";
    const reb = (x: typeof a) => x.rail.cards.find((card) => card.id === "rebalance_to_plan")?.description ?? "";
    const r = a.card.recommended;
    return (near(a.card.current.cryptoPct, 72) && near(a.card.current.stablePct, 28) && a.card.current.rwaPct === 0
      && near(r.cryptoPct, 60.96) && near(r.stablePct, 35.04) && near(r.rwaPct, 4) && near(r.cryptoUsd, 30480) && near(r.stableUsd, 17520) && near(r.rwaUsd, 2000) && near(r.cryptoUsd + r.stableUsd + r.rwaUsd, 50000)
      && JSON.stringify(a.card.currentDifference) === JSON.stringify({ crypto: "+11.0%", stables: "-7.0%", rwa: "-4.0%" }) && JSON.stringify(a.card.recommendedDifference) === JSON.stringify({ crypto: "-11.0%", stables: "+7.0%", rwa: "+4.0%" })
      && reb(a) === "" && a.rail.rwaMeasurement?.base === "whole_portfolio" && a.rail.rwaMeasurement.reached === false
      && JSON.stringify(b.card.currentDifference) === JSON.stringify({ crypto: "-9.0%", stables: "+13.0%", rwa: "-4.0%" })
      && reb(b) === "Crypto makes up 52% of your portfolio, below your 61% target. Swap $4,480 of USDC above your Safety Buffer into SOL to reach your target."
      // PAXG held, under target: every figure is a share of the whole $51,080.
      && JSON.stringify(c.card.currentDifference) === JSON.stringify({ crypto: "-10.1%", stables: "+11.9%", rwa: "-1.9%" })
      && reb(c) === "Crypto makes up 50.9% of your portfolio, below your 61% target. Swap $5,138 of USDC above your Safety Buffer into SOL to reach your target."
      && near(c.card.current.cryptoPct, (26000 / 51080) * 100) && near((c.card.current.cryptoPct as number) + (c.card.current.stablePct as number) + (c.card.current.rwaPct as number), 100)
      && (!dash || /bufferTargetUsd: buffer\?\.targetUsd \?\? null \}\)/.test(dash))) || JSON.stringify({ a: a.card.currentDifference, b: b.card.currentDifference, c: c.card.currentDifference, ra: reb(a), rb: reb(b), rc: reb(c) });
  });

  add("RS-21: ABOVE THE TARGET, UNDER 10% — \"keep 10%, but explain it on hover\" (2026-12-25): both RWA hovers say why nothing is sold, only there: not under or at the target, not at a gap that reads 0.0%, not from 10% on, not with PAXG unpriced or an empty wallet, and only where the sale is suggested at all", () => {
    const at = (goldUsd: number, rest = 25920, unpriced = false) => deriveRwaAllocationCard({ rwaTarget: SHARES_4, wholeTotalUsd: rest + (unpriced ? 0 : goldUsd), stableUsd: rest === 0 ? 0 : 9450, goldUsd: unpriced ? 0 : goldUsd, goldUnpriced: unpriced, bufferTargetUsd: 3000 })?.rwaAboveTargetHeld;
    const got = [at(0), at(540), at(1080), at(1085), at(2160), at(2879), at(2880), at(3600), at(3600, 25920, true), at(0, 0)].map((v) => (v === undefined ? "?" : v ? "Y" : "n")).join("");
    const dash = src("components/DashboardBody.tsx");
    return (got === "nnnnYYnnnn" && ALLOCATION_RWA_ABOVE_TARGET_NOTE === "We suggest selling only when it reaches 10% of your portfolio." && RWA_SALE_LINE_PCT === 10
      && (!dash || (dash.includes("rwaCard.rwaAboveTargetHeld && isGoldSaleSuggestionEnabled()") && (dash.match(/whyNoSale\(mkPopText\(/g) ?? []).length === 2))) || got;
  });

  add("RS-22: \"change the hover boxes to one decimal\" (2026-12-25): with RWA off the Difference has one decimal too, and both bars of a row show one number with opposite signs", () => {
    const got = [[61, 63.5], [63.5, 61], [39, 36.5], [61, 61], [61.02, 61]].map(([a, b]) => pointDifference(a, b)).join(" ");
    const dash = src("components/DashboardBody.tsx");
    return (got === "-2.5% +2.5% +2.5% 0.0% 0.0%" && (!dash || (/secondaryUsd, pointDifference\(diffA, diffB\)\)/.test(dash) && !/Math\.round\(a - b\)/.test(dash)))) || got;
  });

  add("RS-19: HIS \"Agree\" — THE 10% LINE IS TESTED ON THE EXACT SHARE AND THE SHARE IS SHOWN WITH ONE DECIMAL (9.9%): RWA $3,600 of $36,036 is 9.99% → no sale indicated, and the card says \"9.9%\", never \"10%\"; at exactly 10% ($36,000) it says \"10.0%\" and the sale is indicated", () => {
    const under = galleryCard("just_under_sale_line");
    const atLine = deriveRwaAllocationCard({ rwaTarget: SHARES_4, wholeTotalUsd: 36000, stableUsd: 14400, goldUsd: 3600, goldUnpriced: false, bufferTargetUsd: 3000 });
    const atRail = rail(OPTED_IN, [sol(18000), usdc(14400), paxg(true, 1)]);
    if (!under.card || !atLine) return "no card";
    const spoken = rwaAllocationSummary(under.card, { title: TITLE, marketExcluded: false }), spokenAt = rwaAllocationSummary(atLine, { title: TITLE, marketExcluded: false });
    return (near(under.card.current.rwaPct, (3600 / 36036) * 100) && (under.card.current.rwaPct as number) < 10 && Math.round((under.card.current.rwaPct as number) * 10) / 10 === 10
      && under.rail.rwaMeasurement?.goldSaleIndicated === false && spoken.includes("RWA $3,600 (9.9%).") && !/RWA \$3,600 \(10/.test(spoken)
      && rwaPctText(9.99) === "9.9" && rwaPctText(9.95) === "9.9" && rwaPctText(9.94) === "9.9" && rwaPctText(9.9) === "9.9" && rwaPctText(10) === "10.0" && rwaPctText(10.04) === "10.0" && rwaPctText(10.06) === "10.1"
      && atLine.current.rwaPct === 10 && spokenAt.includes("RWA $3,600 (10.0%).") && atRail.rwaMeasurement?.goldSaleIndicated === true
      // The Rebalance review row of the same 9.99% wallet says 9.9 too (it read 10 before his answer), and 10 at the line.
      && (under.rail.reviewDetailsById?.rebalance_to_plan?.metrics ?? []).some((m) => m.label === REVIEW_LABEL_CURRENT_RWA_ALLOCATION && m.value === 9.9)
      && rwaShareShownPct(9.99) === 9.9 && rwaShareShownPct(9.999999) === 9.9 && rwaShareShownPct(10) === 10 && rwaShareShownPct(12.195) === 12.2 && rwaShareShownPct(3.9999999999999996) === 4) || `${spoken} | ${spokenAt} | ${JSON.stringify(under.rail.reviewDetailsById?.rebalance_to_plan?.metrics)}`;
  });

  add("RS-20: HIS \"Yes\" and \"Ok\" IN THE GALLERY — the small portfolio ($5,000, Safety Buffer $3,000): the card recommends RWA $123.15, $144 is held, and the engine says the plan may not buy; and the caption of a user with an RWA target who holds no priced PAXG is still \"Crypto + Stablecoins\" (DashboardBody names RWA only while gold is held)", () => {
    const small = galleryCard("small_portfolio");
    const dash = src("components/DashboardBody.tsx");
    if (!small.card) return "no card";
    const m = small.rail.rwaMeasurement;
    return (small.card.recommended.bufferFloorApplied === true && Math.round(small.card.recommended.rwaUsd * 100) / 100 === 123.15 && small.goldUsd === 144
      && m?.monthlyPlanMayBuyGold === false && near(m.recommendedRwaUsd, small.card.recommended.rwaUsd) && m.currentRwaPct === 2.88 && m.targetRwaPct === 4
      // The same wallet with $108 of PAXG (0.03): under the card's figure, the plan may buy.
      && rail(OPTED_IN, [sol(1892), usdc(3000), paxg(true, 0.03)]).rwaMeasurement?.monthlyPlanMayBuyGold === true
      && (!dash || /const totalCaption = \(goldUsd > 0 \? FS_TOTAL_VALUE_CAPTION_WITH_RWA : FS_TOTAL_VALUE_CAPTION\)/.test(dash))) || JSON.stringify({ rec: small.card.recommended, m });
  });

  add("RS-24: THE BARS AND THE CARDS SHOW ONE TARGET (AMENDED 2026-12-28, GOLD_THREE_PART_RECORD: the three shares of the whole, under the RWA target too). In every gallery state with an RWA target the Recommended Crypto bar is the target the Rebalance measurement uses on that read (or, where the Safety Buffer sets the stables, the buffer-first split of the same whole), the RWA and Stables rows are the measurement's own buffer-first figures, and the three add up to 100", () => {
    const bad: string[] = [];
    let under = 0, reached = 0;
    for (const sc of RWA_GALLERY_SCENARIOS) {
      const { card, rail: r } = galleryCard(sc.key as RwaGalleryStateKey);
      const m = r.rwaMeasurement;
      if (!card || !m) continue;
      if (m.reached) reached += 1; else under += 1;
      const target = r.targetSummary as NonNullable<typeof r.targetSummary>;
      const total = card.recommended.cryptoPct + card.recommended.stablePct + card.recommended.rwaPct;
      if (m.base !== "whole_portfolio" || !near(total, 100) || !near(m.recommendedRwaUsd, card.recommended.rwaUsd, 0.01) || !near(m.recommendedStableUsd, card.recommended.stableUsd, 0.01)
        || (!card.recommended.bufferFloorApplied && !near(card.recommended.cryptoPct, target.rwa?.portfolioCryptoPct as number))) bad.push(`${sc.key}: ${JSON.stringify(card.recommended)} base ${m.base}`);
    }
    return (bad.length === 0 && under > 3 && reached > 1) || `${under}/${reached} ${bad.join(" ; ")}`;
  });

  return checks;
}
