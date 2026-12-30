/**
 * dcaAcceptance.fixtures — DCA in the suggestion priority system, and the acceptance scenarios (Ashot, 2026-12-07).
 * Every check runs the real rail (deriveRailSuggestions) on a sample wallet; nothing here is hand-built.
 *
 * THE PRIORITY TABLE
 *   DPR-1  Safety Buffer insufficient        → Safety Buffer funding first; no actionable DCA
 *   DPR-2  contribution not due              → no actionable DCA
 *   DPR-3  due, insufficient USDC            → Get USDC before the DCA
 *   DPR-4  due, sufficient USDC              → the actionable DCA
 *   DPR-5  partially completed               → the DCA stays actionable
 *   DPR-6  completed                         → the DCA moves to the bottom of the feed
 *   DPR-7  next contribution due             → the next actionable DCA
 *   DPR-8  unrelated suggestions keep their order and their Top Pick; the DCA sits at its own place in the order
 *   DPR-9  the Top Pick is always the first card in the feed
 *   DPR-10 while Get USDC shows, the DCA card is left out when nothing in it can be done without more USDC
 *   DPR-11 a Rebalance card no longer holds the DCA back: both show, the DCA below Rebalance (2026-12-08)
 *   DPR-12 one measurement for Rebalance and the DCA; an untouched period follows the plan as it is now
 *   DPR-13 DCA first: wallet USDC the contribution has spoken for is not offered by Rebalance as well (2026-12-08)
 *
 * THE ACCEPTANCE SCENARIOS — DAC-1 … DAC-21, in the order they were given.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import {
  contributionPeriodAt, contributionPeriodProgress, detectLegCompletions, goldSwapAwaitingConfirmation, markGoldSwapSent, markLegCompleted, markSolBoughtInApp, markSolSwapFailed, markSolSwapSent, openContributionPeriod, solLastFailed, solSwapAwaitingConfirmation,
  SOL_SWAP_CONFIRM_WINDOW_MS, type ContributionPeriodRecord,
} from "../contributionSchedule";
import { dcaCountdownText, CONTRIBUTION_DCA_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_ID } from "../contributionSplitSuggestion";
import { DCA_PAUSED_BUFFER, DCA_SOL_ACTION_ID, DCA_SOL_CONFIRMING_NOTE } from "../dcaReview";
import { dcaCanUseWalletUsdc, dcaCommittedUsd, GET_USDC_CARD_ID } from "../dcaUsdcFunding";
import { getContributionPeriodRecord, noteWalletReadAt, recordGoldSwapSent, recordSolBoughtInApp, recordSolSwapSent, resetContributionPeriodRecords, saveContributionPeriodRecord, solAlreadyBought, solFollowUpDelays, type ContributionPeriodStorage } from "../contributionPeriodStore";
import { CATEGORY_PRIORITY } from "../topPick";
import { selectRebalanceUsdcSource } from "../rebalanceAssessment";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
/** USDC lent on Kamino (the vetted Direct position): counts toward the Safety Buffer first, and can fund a Rebalance after a withdrawal. */
const kaminoUsdc = (usd: number) => ({ id: "kamino-usdc", source: "wallet", type: "token", symbol: "USDC", name: "Kamino USDC", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, liquidValueUsd: usd, detection: "protocol_position", candidateId: "kamino_usdc_lending", existingPositionOnly: true, withdrawalState: "fully_withdrawable" }) as unknown as WalletPosition;
/** The same position as the portfolio holds it (a protocol row, as lendWalkthroughFixtures' WALKTHROUGH_KAMINO_ROW) — added 2026-12-22 for DAC-9. */
const kaminoLent = (usd: number) => ({ id: "kamino-usdc", source: "kamino", type: "protocol", symbol: "USDC", name: "Kamino Direct USDC", mint: USDC, protocol: "Kamino", amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, recognizedValueUsd: usd, liquidValueUsd: usd, detection: "protocol_api", side: "supplied", candidateId: "kamino_usdc_lending", existingPositionOnly: true, withdrawalState: "fully_withdrawable" }) as unknown as WalletPosition;
const usdt = (usd: number) => ({ id: "usdt", source: "wallet", type: "token", symbol: "USDT", name: "Tether USD", mint: USDT, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const manual = (sym: string, amount: number, price: number) => ({ id: `manual-${sym}`, source: "wallet", type: "token", symbol: sym, name: sym, amount: String(amount), uiAmount: amount, decimals: 8, priceUsd: price, valueUsd: amount * price, detection: "manual_entry" }) as unknown as WalletPosition;

/** Monday 2026-12-07 — a week into December's contribution period. The Safety Buffer target is $3,000. */
const NOW = Date.parse("2026-12-07T10:00:00Z");
const BTC0 = 300 / 90000;
const ETH0 = 300 / 3000;
const btc = (amount = BTC0, price = 90000) => manual("BTC", amount, price);
const eth = (amount = ETH0, price = 3000) => manual("ETH", amount, price);
/** $5,400 of SOL keeps the wallet on its target, so no rebalance takes the DCA's place. */
const wallet = (usdcUsd: number, solUsd = 5400) => [sol(solUsd), usdc(usdcUsd)];

type Rail = ReturnType<typeof deriveRailSuggestions>;
function rail(opts: { positions: WalletPosition[]; external?: WalletPosition[]; record?: ContributionPeriodRecord | null; nowMs?: number; readAtMs?: number; goal?: SavedGoal; solFollowedAtMs?: number[] }): Rail {
  const nowMs = opts.nowMs ?? NOW;
  const readAtMs = opts.readAtMs ?? nowMs;
  return deriveRailSuggestions({
    positions: opts.positions, pricedAsOf: readAtMs, goal: opts.goal ?? DEMO_GOAL, dataMode: "demo_fixture", externalMeasurementPositions: opts.external ?? [],
    marketConditionsCacheInput: buildDemoMarketCacheInput(readAtMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: readAtMs,
    contributionSchedule: { nowMs, record: opts.record ?? null, ...(opts.solFollowedAtMs ? { solFollowedAtMs: opts.solFollowedAtMs } : {}) },
  });
}
/** The same wallet with no contribution planned — what Rebalance does on its own. */
const noDcaOn = (positions: WalletPosition[]): Rail => rail({ positions, goal: { ...DEMO_GOAL, monthly_saving_goal: 0 } });
const ids = (r: Rail) => r.cards.map((c) => c.id);
const dca = (r: Rail) => r.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID);
const completedCard = (r: Rail) => r.cards.find((c) => c.id === CONTRIBUTION_DCA_COMPLETED_CARD_ID);
const getUsdc = (r: Rail) => r.cards.find((c) => c.id === GET_USDC_CARD_ID);
const rec = (r: Rail) => r.contributionPeriod?.record ?? null;
const leg = (r: ContributionPeriodRecord | null | undefined, id: string) => r?.legs.find((l) => l.targetId === id);
const review = (r: Rail) => r.dcaReviewById?.[CONTRIBUTION_DCA_CARD_ID];
const row = (r: Rail, id: string) => review(r)?.legs.find((l) => l.targetId === id);
const symbols = (r: Rail) => (dca(r)?.allocationRows ?? []).map((x) => x.symbol).join(",");
const sum = (r: ContributionPeriodRecord | null | undefined) => (r?.legs ?? []).reduce((t, l) => t + l.usd, 0);
const usdcRaw = (usd: number) => String(Math.round(usd * 1e6));
const code = (path: string) => readFileSync(join(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

function fakeStorage(): ContributionPeriodStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => (data.has(k) ? (data.get(k) as string) : null), setItem: (k, v) => { data.set(k, v); } };
}

export function runDcaAcceptanceFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  /* ---------------- shared runs ---------------- */
  // $100 above the buffer: short. BTC and ETH added by hand.
  const short = rail({ positions: wallet(3100), external: [btc(), eth()] });
  const r0 = rec(short);
  const need = short.dcaUsdcFunding;
  // $1,200 above the buffer, BTC added by hand: SOL can be bought. Then the period through its states.
  const funded = rail({ positions: wallet(4200), external: [btc()] });
  const f0 = rec(funded);
  const partial = rail({ positions: wallet(4200), external: [btc(BTC0 + 0.002)], record: f0 });
  const f1 = rec(partial);
  const solUsd = leg(f1, "sol")?.usd ?? 0;
  const bought = f1 ? markSolBoughtInApp(f1, { walletUsdcRawBefore: usdcRaw(4200), nowMs: NOW, executedUsd: solUsd }) : null;
  const done = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002)], record: bought });
  const f2 = rec(done);
  const noDca = (usdcUsd: number) => rail({ positions: wallet(usdcUsd), external: [btc()], goal: { ...DEMO_GOAL, monthly_saving_goal: 0 } });

  /* ---------------- the priority table ---------------- */
  const bufferShort = rail({ positions: wallet(2500), external: [btc()] });
  add("DPR-1: Safety Buffer insufficient → Safety Buffer funding is the suggestion (Top Pick); no actionable DCA, no Get USDC", (() => {
    return ids(bufferShort).join(",") === "top_up_buffer" && bufferShort.cards[0].is_top_pick === true &&
      dca(bufferShort) === undefined && getUsdc(bufferShort) === undefined && bufferShort.swapActionById?.[DCA_SOL_ACTION_ID] === undefined &&
      bufferShort.contributionPeriod?.blockers.includes("safety_buffer_not_fully_funded") === true &&
      // No period is opened behind the user's back while the buffer is short.
      rec(bufferShort) === null;
  })(), "buffer first");

  add("DPR-2: contribution not due → no actionable DCA (this period already completed; or no schedule at all)", (() => {
    if (!f2) return false;
    const waiting = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002)], record: f2, nowMs: Date.parse("2026-12-20T10:00:00Z") });
    const occasional = rail({ positions: wallet(4200), external: [btc()], goal: { ...DEMO_GOAL, contribution_frequency: "occasional" } });
    return dca(waiting) === undefined && getUsdc(waiting) === undefined && waiting.contributionPeriod?.blockers.includes("period_already_completed") === true &&
      // AMENDED 2026-12-08: an occasional plan has no schedule to be "not due" on — its contribution of the goal's
      // amount is simply there (OCC-1), and it never gets the Add USDC card (OCC-2).
      dca(occasional) !== undefined && occasional.contributionPeriod?.record?.frequency === "occasional" && occasional.contributionPeriod.record.contributionUsd === 1000 &&
      !occasional.cards.some((c) => c.type === "get_usdc");
  })(), "not due");

  add("DPR-3: due, insufficient USDC → Get USDC before the DCA — first in the feed, as the Top Pick", (() => {
    const at = ids(short).indexOf(GET_USDC_CARD_ID);
    return at === 0 && ids(short).indexOf(CONTRIBUTION_DCA_CARD_ID) > at && getUsdc(short)?.is_top_pick === true &&
      short.cards.filter((c) => c.is_top_pick).length === 1 && dca(short)?.cta.label === "Review";
  })(), "Get USDC first");

  add("DPR-4: due, sufficient USDC → the actionable DCA, with no Get USDC", (() => {
    return dca(funded)?.cta.label === "Review" && dca(funded)?.actionability === "actionable" && getUsdc(funded) === undefined &&
      funded.dcaUsdcFunding?.shortfallUsd === 0 && funded.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready";
  })(), "actionable");

  add("DPR-5: partially completed → the DCA stays actionable, in the same place", (() => {
    return dca(partial)?.cta.label === "Review" && dca(partial)?.actionability === "actionable" &&
      ids(partial).indexOf(CONTRIBUTION_DCA_CARD_ID) === ids(funded).indexOf(CONTRIBUTION_DCA_CARD_ID) &&
      partial.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready";
  })(), "still actionable");

  add("DPR-6: completed → the DCA moves to the bottom of the feed, as one informational card", (() => {
    const last = done.cards[done.cards.length - 1];
    return dca(done) === undefined && last.id === CONTRIBUTION_DCA_COMPLETED_CARD_ID && last.cta.label === "" && last.is_top_pick === false &&
      // Everything else is where it was.
      ids(done).filter((id) => id !== CONTRIBUTION_DCA_COMPLETED_CARD_ID).join(",") === ids(funded).filter((id) => id !== CONTRIBUTION_DCA_CARD_ID).join(",");
  })(), "to the bottom");

  const january = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002)], record: f2, nowMs: Date.parse("2027-01-01T00:00:01Z") });
  add("DPR-7: next contribution due → the next actionable DCA takes the completed card's place", (() => {
    return completedCard(january) === undefined && dca(january)?.cta.label === "Review" && rec(january)?.periodId === "monthly:2027-01-01" && rec(january)?.status === "pending";
  })(), "next DCA");

  add("DPR-8: unrelated suggestions keep their order and their Top Pick; the DCA sits at its own place in the priority order", (() => {
    const dcaIds = [CONTRIBUTION_DCA_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_ID, GET_USDC_CARD_ID];
    const others = (r: Rail) => ids(r).filter((id) => !dcaIds.includes(id)).join(",");
    const top = (r: Rail) => r.cards.find((c) => c.is_top_pick)?.id;
    const without = noDca(4200);
    const placedBefore = (r: Rail) => {
      const at = ids(r).indexOf(CONTRIBUTION_DCA_CARD_ID);
      const later = r.cards.findIndex((c) => c.type === "review_yield_strategy" || c.type === "review_idle_assets" || c.type.startsWith("on_track"));
      return at >= 0 && (later < 0 || at < later);
    };
    return others(funded) === others(without) && others(partial) === others(without) && others(done) === others(without) && others(short) === others(noDca(3100)) &&
      // With enough USDC the Top Pick is whatever it was without the DCA; only Get USDC ever takes it.
      top(funded) === top(without) && top(partial) === top(without) && top(done) === top(without) && top(short) === GET_USDC_CARD_ID &&
      // DCA is 7th in the engine's own order: below staking and stable yield, above the reviews and On Track.
      CATEGORY_PRIORITY.dca === 7 && CATEGORY_PRIORITY.dca > CATEGORY_PRIORITY.staking && CATEGORY_PRIORITY.dca < CATEGORY_PRIORITY.position_optimization && CATEGORY_PRIORITY.dca < CATEGORY_PRIORITY.on_track &&
      [short, funded, partial].every(placedBefore) && ids(funded).indexOf("staking_idle_sol") < ids(funded).indexOf(CONTRIBUTION_DCA_CARD_ID) &&
      /c\.type === "review_yield_strategy" \|\| c\.type === "review_idle_assets" \|\| c\.type\.startsWith\("on_track"\)/.test(code("src/suggestions/useRailSuggestions.ts"));
  })(), "others untouched");

  add("DPR-9: the Top Pick is always the first card in the feed — whichever card holds it; no other card changes place for it", (() => {
    const all = [short, funded, partial, done, january, bufferShort, noDca(4200), noDca(3100), rail({ positions: wallet(3000), external: [btc()] }), rail({ positions: [sol(5400), usdt(3100)], external: [btc()] }), rail({ positions: [sol(5400), kaminoLent(3000)], external: [btc()] })];
    const firstIsTop = (r: Rail) => r.cards.filter((c) => c.is_top_pick).length <= 1 && (!r.cards.some((c) => c.is_top_pick) || r.cards[0].is_top_pick === true);
    // Get USDC took the Top Pick from the staking card: it is first, and the staking card is next — where it was among the rest.
    const rest = (r: Rail) => ids(r).filter((id) => id !== GET_USDC_CARD_ID).join(",");
    return all.every(firstIsTop) && ids(short)[0] === GET_USDC_CARD_ID && ids(short)[1] === ids(funded)[0] &&
      rest(short).split(",").filter((id) => id !== CONTRIBUTION_DCA_CARD_ID).join(",") === ids(rail({ positions: wallet(3100), external: [btc(), eth()], goal: { ...DEMO_GOAL, monthly_saving_goal: 0 } })).join(",") &&
      ids(funded)[0] === funded.cards.find((c) => c.is_top_pick)?.id && ids(bufferShort)[0] === "top_up_buffer" &&
      // One rule, in the rail's last pass over the engine's cards.
      /const topPickAt = cards\.findIndex\(\(c\) => c\.is_top_pick\);\s*if \(topPickAt > 0\) cards\.unshift\(\.\.\.cards\.splice\(topPickAt, 1\)\);/.test(code("src/suggestions/useRailSuggestions.ts"));
  })(), "top pick first");

  add("DPR-10: while Get USDC shows, the DCA card is left out when nothing in it can be done without more USDC — and kept when something can", (() => {
    // SOL + USDC only, not enough for SOL: Get USDC alone.
    const onlyGet = rail({ positions: wallet(3100) });
    const need = onlyGet.dcaUsdcFunding;
    // …a wallet with enough USDC above the buffer for SOL, not for the USDC part: SOL can be bought, so the card stays.
    const solFundable = need ? rail({ positions: wallet(3700, 7000) }) : null;
    // …a SOL purchase already being confirmed, USDC part still short: nothing to do in the card.
    const sent = rec(onlyGet) && need ? markSolSwapSent(rec(onlyGet) as ContributionPeriodRecord, { walletUsdcRawBefore: usdcRaw(3100), nowMs: NOW, usd: need.solUsd }) : null;
    const confirming = rail({ positions: wallet(3100), record: sent, nowMs: NOW + 10_000, readAtMs: NOW + 10_000 });
    // …and the USDC arrives: Get USDC goes, the card is back.
    const arrived = need ? rail({ positions: wallet(3100 + need.shortfallUsd), record: rec(onlyGet) }) : null;
    return !!need && !!solFundable && !!arrived &&
      getUsdc(onlyGet) !== undefined && dca(onlyGet) === undefined && onlyGet.cards[0].id === GET_USDC_CARD_ID &&
      // The period and the review are still there behind it — nothing about the contribution is lost.
      rec(onlyGet) != null && review(onlyGet) != null && onlyGet.contributionReviewById[GET_USDC_CARD_ID] != null &&
      getUsdc(solFundable) !== undefined && dca(solFundable) !== undefined && solFundable.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" &&
      getUsdc(confirming) !== undefined && dca(confirming) === undefined &&
      getUsdc(arrived) === undefined && dca(arrived) !== undefined &&
      // BTC or ETH still to update: the card stays below Get USDC — short USDC never blocks them.
      getUsdc(short) !== undefined && dca(short) !== undefined &&
      ids(short).indexOf(GET_USDC_CARD_ID) < ids(short).indexOf(CONTRIBUTION_DCA_CARD_ID);
  })(), "Get USDC alone");

  add("DPR-11: a Rebalance card no longer holds the DCA back — both show, the DCA (and Add USDC) below Rebalance, which keeps the Top Pick", (() => {
    // Crypto far under target, with USDC above the buffer: a Rebalance card shows. The contribution is due as well.
    const both = rail({ positions: [sol(2000), usdc(6000)] });
    const at = (r: Rail, id: string) => ids(r).indexOf(id);
    const rebalance = both.cards.find((c) => c.type === "rebalance_to_plan");
    // …and with too little USDC for the SOL part: Add USDC for Your Plan shows — below Rebalance, not as the Top Pick.
    const shortToo = rail({ positions: [sol(600), usdc(3700)] });
    const rebalanceShort = shortToo.cards.find((c) => c.type === "rebalance_to_plan");
    return !!rebalance && rebalance.is_top_pick === true && at(both, rebalance.id) === 0 &&
      !!dca(both) && at(both, CONTRIBUTION_DCA_CARD_ID) > at(both, rebalance.id) && dca(both)?.is_top_pick === false &&
      // The period is opened and split as usual — it is not skipped, so it cannot lapse unseen.
      rec(both)?.status === "pending" && sum(rec(both)) === rec(both)?.contributionUsd &&
      !!rebalanceShort && rebalanceShort.is_top_pick === true && at(shortToo, rebalanceShort.id) === 0 &&
      !!getUsdc(shortToo) && getUsdc(shortToo)?.is_top_pick === false && at(shortToo, GET_USDC_CARD_ID) > at(shortToo, rebalanceShort.id) &&
      (shortToo.cards.filter((c) => c.is_top_pick).length === 1) &&
      // Without a Rebalance card, Add USDC is still the Top Pick (DPR-3).
      getUsdc(short)?.is_top_pick === true;
  })(), "with Rebalance");

  add("DPR-13: DCA FIRST — wallet USDC the contribution has spoken for is not offered by Rebalance as well; when the plan cannot use it yet, Rebalance may, and the plan stops counting it", (() => {
    const swapUsd = (r: Rail) => { const m = /\$([0-9,]+) of USDC/.exec(r.cards.find((c) => c.type === "rebalance_to_plan")?.description ?? ""); return m ? Number(m[1].replace(/,/g, "")) : null; };
    // $3,000 of USDC above the buffer; the contribution needs $1,000 of it. Without a contribution Rebalance would take all $3,000.
    const both = rail({ positions: [sol(2000), usdc(6000)] });
    const alone = noDcaOn([sol(2000), usdc(6000)]);
    const reserved = both.dcaUsdcFunding?.reservedForDcaUsd ?? 0;
    // The contribution needs ALL the spare USDC ($1,000): Rebalance has none of it, and there is no Rebalance card.
    const all = rail({ positions: [sol(2000), usdc(4000)] });
    // …BUT when the contribution cannot use what is there ($700 in the wallet, $1,000 needed for its SOL purchase),
    // that USDC would only sit: Rebalance may swap it NOW, and the plan no longer counts it — it asks for all $1,000.
    const short700 = rail({ positions: [sol(600), usdc(3700)] });
    const f700 = short700.dcaUsdcFunding;
    // The two never add up to more than the wallet's USDC above the buffer.
    const total = (swapUsd(both) ?? 0) + reserved;
    // An occasional plan's card is always there: it has first call the same way.
    const occasional = rail({ positions: [sol(2000), usdc(6000)], goal: { ...DEMO_GOAL, contribution_frequency: "occasional" } });
    // The selector itself.
    const usdcOnly = [usdc(5000)];
    const plain = selectRebalanceUsdcSource(usdcOnly, 3000, NOW);
    const less = selectRebalanceUsdcSource(usdcOnly, 3000, NOW, 800);
    const none = selectRebalanceUsdcSource(usdcOnly, 3000, NOW, 9999);
    const junk = selectRebalanceUsdcSource(usdcOnly, 3000, NOW, Number.NaN);
    const negative = selectRebalanceUsdcSource(usdcOnly, 3000, NOW, -50);
    // With USDC lent on Kamino: the buffer counts from Kamino first, so the wallet's $5,000 is all excess; with all of
    // it spoken for, the Kamino position (above the buffer) is the source — a contribution never reserves that.
    const withKamino = selectRebalanceUsdcSource([usdc(5000), kaminoUsdc(8000)], 3000, NOW, 5000);
    return swapUsd(alone) === 3000 && reserved === 1000 && swapUsd(both) === 2000 && total === 3000 && !!dca(both) &&
      all.dcaUsdcFunding?.reservedForDcaUsd === 1000 && swapUsd(all) === null && !!dca(all) &&
      swapUsd(noDcaOn([sol(2000), usdc(4000)])) === 1000 &&
      swapUsd(short700) === 700 && swapUsd(noDcaOn([sol(600), usdc(3700)])) === 700 && short700.cards.find((c) => c.type === "rebalance_to_plan")?.is_top_pick === true &&
      !!getUsdc(short700) && getUsdc(short700)?.is_top_pick === false &&
      f700?.requiredUsd === 1000 && f700.availableEligibleUsd === 0 && f700.shortfallUsd === 1000 && f700.reservedForDcaUsd === 0 &&
      getUsdc(short700)?.description === "Your plan needs 1,000 USDC: $1,000 to buy SOL." && getUsdc(short700)?.impact_text === "Add $1,000 of USDC" &&
      review(short700)?.fundingNotice?.title === "Add 1,000 USDC to Continue" &&
      // Never the same dollars: what Rebalance swaps plus what the plan still counts is the wallet's $700.
      (swapUsd(short700) ?? 0) + (f700?.availableEligibleUsd ?? 0) === 700 &&
      // The plan's own test of "can use it now": the SOL purchase covered — or, with no SOL to buy, the USDC part.
      dcaCanUseWalletUsdc({ solUsd: 400, usdcUsd: 600, requiredUsd: 1000, availableEligibleUsd: 400, shortfallUsd: 600, reservedForDcaUsd: 400 }) === true &&
      dcaCanUseWalletUsdc({ solUsd: 400, usdcUsd: 600, requiredUsd: 1000, availableEligibleUsd: 399, shortfallUsd: 601, reservedForDcaUsd: 399 }) === false &&
      dcaCanUseWalletUsdc({ solUsd: 0, usdcUsd: 600, requiredUsd: 600, availableEligibleUsd: 500, shortfallUsd: 100, reservedForDcaUsd: 500 }) === false &&
      dcaCanUseWalletUsdc({ solUsd: 0, usdcUsd: 600, requiredUsd: 600, availableEligibleUsd: 600, shortfallUsd: 0, reservedForDcaUsd: 600 }) === true &&
      dcaCommittedUsd({ solUsd: 400, usdcUsd: 0, requiredUsd: 400, availableEligibleUsd: 300, shortfallUsd: 100, reservedForDcaUsd: 900 }) === 600 &&
      swapUsd(occasional) === 2000 && !!dca(occasional) &&
      plain.verifiedExcessValueUsd === 2000 && plain.reservedForContributionUsd === undefined && plain.selectionState === "selected" &&
      less.verifiedExcessValueUsd === 1200 && less.reservedForContributionUsd === 800 && less.reservedForSafetyBufferUsd === 3000 &&
      none.verifiedExcessValueUsd === 0 && none.reservedForContributionUsd === 2000 && none.selectionState === "no_excess" &&
      junk.verifiedExcessValueUsd === 2000 && negative.verifiedExcessValueUsd === 2000 &&
      withKamino.sourceType === "kamino_direct_usdc" && withKamino.requiresPriorWithdrawal === true && withKamino.verifiedExcessValueUsd === 5000 && withKamino.reservedForContributionUsd === undefined;
  })(), "DCA first");

  add("DPR-12: the DCA never says the opposite of the Rebalance card — one measurement for both; a period opened on a bad read is put right at the next good one", (() => {
    // A period that was opened saying "keep it all in USDC" (as an incomplete read once made it), nothing done in it…
    const period = rec(rail({ positions: [sol(2000), usdc(6000)] }));
    if (!period) return false;
    const wrong: ContributionPeriodRecord = { ...period, legs: [{ targetId: "usdc", usd: period.contributionUsd, completedAtMs: null, completedBy: null, executedUsd: null }] };
    // …while the portfolio is far UNDER its crypto target and a Rebalance card says to buy SOL.
    const healed = rail({ positions: [sol(2000), usdc(6000)], record: wrong });
    const rebalance = healed.cards.find((c) => c.type === "rebalance_to_plan");
    const hook = code("src/suggestions/useRailSuggestions.ts");
    return !!rebalance && /SOL/.test(`${rebalance.description} ${rebalance.impact_text}`) &&
      // The period is split again from the same read: SOL, not USDC — and the record is rewritten.
      (rec(healed)?.legs ?? []).map((l) => l.targetId).join() === "sol" && healed.contributionPeriod?.changed === true && symbols(healed) === "SOL" &&
      // Both read the Rebalance assessment's measurement, and only while its calculation is allowed.
      /const allocationMeasure = rebalanceAssessment\.calculationGate\.status === "allowed" && rebalanceAssessment\.allocatableAssetValueUsd > 0/.test(hook) &&
      (hook.match(/\.\.\.allocationMeasure,/g) ?? []).length === 2 && /if \(!allocationMeasure\) return null;/.test(hook);
  })(), "one measurement");

  /* ---------------- the acceptance scenarios ---------------- */
  add("DAC-1: no manually added BTC or ETH → SOL and USDC only, totalling the contribution", (() => {
    const r = rail({ positions: wallet(3100) });
    // The same period once the missing USDC has arrived: the card is back, with SOL to buy and the USDC part done.
    const enough = rail({ positions: wallet(3100 + (r.dcaUsdcFunding?.shortfallUsd ?? 0)), record: rec(r) });
    // Short on USDC with nothing else to do: the card is left out (DPR-10), and the period and its review are SOL + USDC.
    return (rec(r)?.legs ?? []).map((l) => l.targetId).sort().join(",") === "sol,usdc" && sum(rec(r)) === 1000 &&
      review(r)?.legs.map((l) => l.action?.kind).join(",") === "swap,buy_usdc" &&
      symbols(enough) === "SOL,USDC" && sum(rec(enough)) === 1000;
  })(), "SOL + USDC");

  add("DAC-2: only BTC added by hand → SOL, BTC and USDC — never ETH", (() => {
    const r = rail({ positions: wallet(3100), external: [btc()] });
    return symbols(r) === "SOL,BTC,USDC" && sum(rec(r)) === 1000 && row(r, "btc")?.action?.kind === "confirm_buy" && row(r, "eth") === undefined;
  })(), "+ BTC");

  add("DAC-3: only ETH added by hand → SOL, ETH and USDC — never BTC", (() => {
    const r = rail({ positions: wallet(3100), external: [eth()] });
    return symbols(r) === "SOL,ETH,USDC" && sum(rec(r)) === 1000 && row(r, "eth")?.action?.kind === "confirm_buy" && row(r, "btc") === undefined;
  })(), "+ ETH");

  add("DAC-4: both BTC and ETH added by hand → SOL, BTC, ETH and USDC, each with its own action", (() => {
    return symbols(short) === "SOL,BTC,ETH,USDC" && sum(r0) === 1000 &&
      review(short)?.legs.map((l) => l.action?.kind).join(",") === "swap,confirm_buy,confirm_buy,buy_usdc";
  })(), "+ both");

  add("DAC-5: Safety Buffer insufficient → only Safety Buffer funding is suggested; nothing of the DCA can be acted on", (() => {
    return ids(bufferShort).join(",") === "top_up_buffer" && review(bufferShort) === undefined && bufferShort.contributionReviewById[DCA_SOL_ACTION_ID] === undefined &&
      bufferShort.dcaUsdcFunding === undefined;
  })(), "buffer short");

  add("DAC-6: Safety Buffer becomes insufficient during an active period → the DCA is withheld, progress is kept, and it resumes when the buffer is covered", (() => {
    if (!f1) return false;
    const dropped = rail({ positions: wallet(2500), external: [btc(BTC0 + 0.002)], record: f1 });
    const back = rail({ positions: wallet(4200), external: [btc(BTC0 + 0.002)], record: rec(dropped) });
    return ids(dropped).join(",") === "top_up_buffer" && dca(dropped) === undefined && dropped.swapActionById?.[DCA_SOL_ACTION_ID] === undefined &&
      // An open review goes on hold: every remaining action is withheld, and it says why.
      review(dropped)?.paused?.title === DCA_PAUSED_BUFFER.title && row(dropped, "sol")?.action?.disabledReason === DCA_PAUSED_BUFFER.title &&
      // What was done stays done, at its recorded value.
      JSON.stringify(rec(dropped)) === JSON.stringify(f1) && dropped.contributionPeriod?.changed === false && row(dropped, "btc")?.state === "done" &&
      dca(back)?.cta.label === "Review" && JSON.stringify(back.contributionPeriod?.progress) === JSON.stringify(partial.contributionPeriod?.progress) &&
      review(back)?.paused === null;
  })(), "buffer drops mid-period");

  add("DAC-7: sufficient USDC → no Get USDC; Buy SOL opens the in-app swap for exactly the SOL amount", (() => {
    const action = funded.swapActionById?.[DCA_SOL_ACTION_ID];
    const swapLeg = action?.status === "ready" ? action.legs[0] : null;
    const solLeg = leg(f0, "sol")?.usd ?? 0;
    return getUsdc(funded) === undefined && funded.dcaUsdcFunding?.shortfallUsd === 0 && row(funded, "sol")?.state === "open" &&
      swapLeg?.inputAsset.mint === USDC && swapLeg.inputAmountRaw === usdcRaw(solLeg) && swapLeg.inputAmountUsd === solLeg && review(funded)?.fundingNotice === null;
  })(), "enough USDC");

  add("DAC-8: partially sufficient USDC → SOL can be bought; Get USDC asks only for what is still missing", (() => {
    if (!r0 || !need) return false;
    // Exactly the SOL amount, and $50 more, above the buffer.
    const some = rail({ positions: wallet(3000 + need.solUsd + 50), external: [btc(), eth()], record: r0 });
    const f = some.dcaUsdcFunding;
    return !!f && f.availableEligibleUsd === need.solUsd + 50 && f.shortfallUsd === need.usdcUsd - 50 && f.shortfallUsd > 0 &&
      getUsdc(some)?.impact_text === `Add $${f.shortfallUsd} of USDC` && row(some, "sol")?.state === "open" && some.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" &&
      row(some, "usdc")?.state === "needs_usdc" && row(some, "usdc")?.action?.kind === "buy_usdc";
  })(), "some USDC");

  /* AMENDED 2026-12-22: was "(the wallet holds none; the buffer is another stablecoin)" with a wallet of SOL + 3,100 USDT —
     owner decision 2026-12-22 ("Remove now", safetyBufferAssetsAmendment): wallet USDT no longer counts toward the Safety
     Buffer. The buffer is now USDC lent in Kamino SOL/BTC, which still counts and is not USDC in the wallet. What the
     USDT wallet gets now is asserted in D22-6 (decisions20261222.fixtures). */
  add("DAC-9: no available USDC (the wallet holds none; the buffer is USDC lent in Kamino SOL/BTC) → Get USDC for the whole Solana part; BTC still usable", (() => {
    const none = rail({ positions: [sol(5400), kaminoLent(3000)], external: [btc()] });
    const f = none.dcaUsdcFunding;
    return !!f && f.availableEligibleUsd === 0 && f.shortfallUsd === f.requiredUsd && f.requiredUsd === f.solUsd + f.usdcUsd && getUsdc(none)?.is_top_pick === true &&
      row(none, "sol")?.action?.disabledReason === `Add $${f.solUsd} of USDC to your wallet to buy SOL.` && none.swapActionById?.[DCA_SOL_ACTION_ID] === undefined &&
      row(none, "btc")?.action?.disabledReason === undefined &&
      // Nothing suggests selling what is held to fund it.
      !/swap|sell|convert/i.test(`${getUsdc(none)?.description} ${none.contributionReviewById[GET_USDC_CARD_ID]?.whySection.body}`);
  })(), "no USDC");

  add("DAC-10: USDC entirely allocated to the Safety Buffer → none of it is counted; the buffer stays whole", (() => {
    const allBuffer = rail({ positions: wallet(3000), external: [btc()] });
    const f = allBuffer.dcaUsdcFunding;
    return !!f && f.availableEligibleUsd === 0 && f.reservedForDcaUsd === 0 && f.shortfallUsd === f.requiredUsd && getUsdc(allBuffer) !== undefined &&
      !ids(allBuffer).includes("top_up_buffer") && allBuffer.swapActionById?.[DCA_SOL_ACTION_ID] === undefined &&
      /and have 0 available, excluding your Safety Buffer\.$/.test(review(allBuffer)?.fundingNotice?.description ?? "");
  })(), "all buffer");

  add("DAC-11: user receives additional USDC → Get USDC shrinks, then clears by itself; the USDC part is done and SOL can be bought", (() => {
    if (!r0 || !need) return false;
    const part = rail({ positions: wallet(3100 + 200), external: [btc(), eth()], record: r0 });
    const all = rail({ positions: wallet(3100 + need.shortfallUsd), external: [btc(), eth()], record: r0 });
    return part.dcaUsdcFunding?.shortfallUsd === need.shortfallUsd - 200 && getUsdc(part) !== undefined &&
      getUsdc(all) === undefined && all.dcaUsdcFunding?.shortfallUsd === 0 &&
      leg(rec(all), "usdc")?.completedBy === "usdc_arrived" && leg(rec(all), "usdc")?.executedUsd === need.usdcUsd &&
      row(all, "usdc")?.state === "done" && row(all, "sol")?.state === "open" && all.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" &&
      // Sending USDC in is an investment action: the period is partially completed, and the Top Pick goes back to the engine's choice.
      rec(all)?.status === "partially_completed" && dca(all)?.cta.label === "Review" && all.cards.find((c) => c.is_top_pick)?.id === noDca(4200).cards.find((c) => c.is_top_pick)?.id;
  })(), "USDC arrives");

  add("DAC-12: BTC or ETH completed before SOL is funded → they are done; SOL and USDC still wait for USDC", (() => {
    if (!r0 || !need) return false;
    const btcFirst = rail({ positions: wallet(3100), external: [btc(BTC0 + 0.002), eth()], record: r0 });
    const both = rail({ positions: wallet(3100), external: [btc(BTC0 + 0.002), eth(ETH0 + 0.05)], record: rec(btcFirst) });
    const thenFunded = rail({ positions: wallet(3100 + need.shortfallUsd), external: [btc(BTC0 + 0.002), eth(ETH0 + 0.05)], record: rec(both) });
    return row(btcFirst, "btc")?.state === "done" && row(btcFirst, "eth")?.state === "open" && row(btcFirst, "sol")?.state === "needs_usdc" &&
      getUsdc(btcFirst) !== undefined && btcFirst.dcaUsdcFunding?.shortfallUsd === need.shortfallUsd && dca(btcFirst)?.cta.label === "Review" &&
      row(both, "eth")?.state === "done" && leg(rec(both), "eth")?.executedUsd === 150 && leg(rec(both), "btc")?.executedUsd === 180 &&
      row(both, "sol")?.state === "needs_usdc" && rec(both)?.status === "partially_completed" &&
      row(thenFunded, "sol")?.state === "open" && thenFunded.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" && getUsdc(thenFunded) === undefined;
  })(), "BTC / ETH first");

  add("DAC-13b: SOL IS NOT BOUGHT TWICE — sent or landed says \"already bought\", an open one does not; a sent one nobody follows makes the wallet be read again after 15 s, 45 s and just over three minutes, until it is settled", (() => {
    if (!f0) return false;
    const sent = markSolSwapSent(f0, { walletUsdcRawBefore: usdcRaw(4200), nowMs: NOW, usd: 10 }), landed = markSolBoughtInApp(sent, { walletUsdcRawBefore: usdcRaw(4200), nowMs: NOW + 1, executedUsd: 10 });
    const says = [f0, sent, landed].map((r) => { resetContributionPeriodRecords(null); saveContributionPeriodRecord("w", r); return solAlreadyBought("w"); });
    resetContributionPeriodRecords(null);
    const reads = [solFollowUpDelays(f0, NOW), solFollowUpDelays(sent, NOW), solFollowUpDelays(sent, NOW + 20_000), solFollowUpDelays(sent, NOW + 200_000), solFollowUpDelays(landed, NOW)];
    return JSON.stringify(says) === "[false,true,true]" && !solAlreadyBought("w") &&
      JSON.stringify(reads) === JSON.stringify([[], [15_000, 45_000, SOL_SWAP_CONFIRM_WINDOW_MS + 5_000], [25_000, SOL_SWAP_CONFIRM_WINDOW_MS - 15_000], [], []]);
  })(), "one purchase");

  add("DAC-13: SOL swap fails or remains pending → nothing is counted; it cannot be sent twice; the wallet's balance settles it", (() => {
    if (!f0) return false;
    const solLeg = leg(f0, "sol")?.usd ?? 0;
    const before = usdcRaw(4200);
    // FAILED BEFORE LEAVING THE WALLET (declined, expired, simulation refused): nothing is reported, nothing recorded.
    const untouched = rail({ positions: wallet(4200), external: [btc()], record: f0 });
    // SENT, NOT CONFIRMED.
    const sent = markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: NOW, usd: solLeg });
    const pending = rail({ positions: wallet(4200), external: [btc()], record: sent, nowMs: NOW + 20_000, readAtMs: NOW + 20_000 });
    // …and a read after the confirmation window still shows the USDC: it did not land.
    const late = NOW + SOL_SWAP_CONFIRM_WINDOW_MS + 1000;
    const failed = rail({ positions: wallet(4200), external: [btc()], record: rec(pending), nowMs: late, readAtMs: late });
    // …or the next read shows the USDC gone: it landed after all.
    const landed = rail({ positions: wallet(4200 - solLeg, 5400 + solLeg), external: [btc()], record: rec(pending), nowMs: NOW + 40_000, readAtMs: NOW + 40_000 });
    const rail_ = code("src/components/RealWalletSuggestionsRail.tsx");
    return rec(untouched)?.status === "pending" && untouched.contributionPeriod?.changed === false && untouched.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" &&
      // While it is being confirmed: not done, not counted, no second swap, and its USDC is not offered again.
      solSwapAwaitingConfirmation(rec(pending)) && rec(pending)?.status === "pending" && contributionPeriodProgress(rec(pending) as ContributionPeriodRecord).completedUsd === 0 &&
      row(pending, "sol")?.state === "confirming" && row(pending, "sol")?.action?.disabledReason === DCA_SOL_CONFIRMING_NOTE && row(pending, "sol")?.note === "" &&
      pending.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && pending.contributionReviewById[DCA_SOL_ACTION_ID] === undefined &&
      getUsdc(pending) === undefined && pending.dcaUsdcFunding?.reservedForDcaUsd === solLeg && dca(pending)?.cta.label === "Review" &&
      markSolSwapSent(sent, { walletUsdcRawBefore: "1", nowMs: NOW + 5 }) === sent &&
      // BTC is not held up by it.
      row(pending, "btc")?.action?.disabledReason === undefined &&
      // Did not land: SOL is simply available again, and still nothing was counted.
      !solSwapAwaitingConfirmation(rec(failed)) && leg(rec(failed), "sol")?.completedAtMs === null && row(failed, "sol")?.state === "open" &&
      failed.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" && rec(failed)?.status === "pending" &&
      // Landed: done once, at what the swap spent.
      leg(rec(landed), "sol")?.completedBy === "in_app_swap" && leg(rec(landed), "sol")?.executedUsd === solLeg && !solSwapAwaitingConfirmation(rec(landed)) &&
      row(landed, "sol")?.state === "done" && landed.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && rec(landed)?.status === "partially_completed" &&
      // "Sent" and "landed" are recorded as they are reported, not when the review closes. AMENDED 2026-12-29: so is a failure the chain reports.
      /if \(progress === "sent"\) recordSolSwapSent\(/.test(rail_) && /if \(progress === "failed" && solSentRef\.current\?\.step === dcaStep\) solSentRef\.current\.signatures\.forEach\(\(s\) => endSolPurchase\(dcaStep\.periodScope, s, "over"\)\);/.test(rail_) && /if \(progress === "landed"\) \{\s*recordSolBoughtInApp\(/.test(rail_) && /onSwapProgress=\{onDcaSwapProgress\}/.test(rail_);
  })(), "failed / pending swap");

  add("DAC-13c: A REBALANCE FROM USDC TO SOL IS NOT THE PLAN'S SOL PURCHASE (2026-12-30) — while the purchase is followed by its signature the wallet's balance does not settle it, landed or not; its own transaction does; one nobody follows here is settled by the balance as before", (() => {
    if (!f0) return false;
    const solLeg = leg(f0, "sol")?.usd ?? 0, before = usdcRaw(4200);
    const sent = markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: NOW, usd: solLeg });
    const name = sent.solSwapAttempt?.sentAtMs ?? 0;
    // 30 s later a Rebalance swap from USDC to SOL has landed: the wallet's USDC is down by MORE than the plan's purchase. The
    // plan's own transaction is still on its way (it will expire).
    const down = { positions: wallet(4200 - solLeg - 100, 5400 + solLeg + 100), external: [btc()], record: sent, nowMs: NOW + 30_000, readAtMs: NOW + 30_000 };
    const followed = rail({ ...down, solFollowedAtMs: [name] }), elsewhere = rail(down);
    // …then the chain says that the plan's purchase moved nothing: SOL is to buy again, and nothing was counted.
    const over = markSolSwapFailed(rec(followed) ?? sent, name);
    // Followed, and the window passes with the USDC untouched: still its transaction's to say (before, the balance called it failed).
    const lateAt = NOW + SOL_SWAP_CONFIRM_WINDOW_MS + 1000;
    const late = rail({ positions: wallet(4200), external: [btc()], record: sent, nowMs: lateAt, readAtMs: lateAt, solFollowedAtMs: [name] });
    // Two purchases, one followed here and an older one from another device: the balance settles only the other one.
    const two = markSolSwapSent(markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: NOW - 60_000, usd: solLeg }), { walletUsdcRawBefore: before, nowMs: NOW, usd: solLeg, beside: true });
    const oneLeft = detectLegCompletions(two, { walletUsdcRaw: before, manualBtc: String(BTC0), manualEth: null }, NOW - 60_000 + SOL_SWAP_CONFIRM_WINDOW_MS, { readAtMs: NOW - 60_000 + SOL_SWAP_CONFIRM_WINDOW_MS, solFollowedAtMs: [NOW] });
    const hook = code("src/suggestions/useRailSuggestions.ts");
    return name === NOW && solLeg > 0 &&
      solSwapAwaitingConfirmation(rec(followed)) && leg(rec(followed), "sol")?.completedAtMs === null && row(followed, "sol")?.state === "confirming" &&
      contributionPeriodProgress(rec(followed) as ContributionPeriodRecord).completedUsd === 0 &&
      !solSwapAwaitingConfirmation(over) && solLastFailed(over) && leg(over, "sol")?.completedAtMs === null &&
      leg(rec(elsewhere), "sol")?.completedBy === "in_app_swap" &&
      solSwapAwaitingConfirmation(rec(late)) && rec(late)?.failedSolAttemptsAtMs === undefined &&
      oneLeft.solSwapAttempt?.sentAtMs === NOW && oneLeft.otherSolSwapAttempts === undefined && oneLeft.failedSolAttemptsAtMs?.join() === String(NOW - 60_000) &&
      // Every place the rail settles the plan against a wallet read is told which purchases are followed.
      (hook.match(/readAtMs: pricedAsOf \?\? null, walletPaxgRaw, solFollowedAtMs \}/g) ?? []).length === 4 && !/readAtMs: pricedAsOf \?\? null, walletPaxgRaw \}/.test(hook) &&
      /const solFollowed = useSolPurchasesFollowed\(contributionScope\), solFollowedKey = solFollowed\.join\(\);/.test(hook) && /occasionalRequest, \.\.\.\(solFollowedKey !== "" \? \{ solFollowedAtMs: solFollowed \} : \{\}\) \}/.test(hook);
  })(), "a Rebalance is not the plan's purchase");

  add("DAC-13d: A COMPUTER CLOCK THAT RUNS BEHIND DOES NOT FREE SOL EARLY (2026-12-30) — a sent purchase is never dated before the newest wallet read known, and its window must be over by this computer's own count as well as by the read's stamp", (() => {
    if (!f0) return false;
    const SLOW = 240_000, solLeg = leg(f0, "sol")?.usd ?? 0, before = usdcRaw(4200), W = SOL_SWAP_CONFIRM_WINDOW_MS;
    // The server says NOW; this computer says four minutes earlier. The newest wallet read known is 5 s old.
    const sent = markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: NOW - SLOW, usd: solLeg, readAtMs: NOW - 5_000 });
    const at = (record: ContributionPeriodRecord, localMs: number, readAtMs: number) => rail({ positions: wallet(4200), external: [btc()], record, nowMs: localMs, readAtMs });
    // Ten seconds on, a read stamped by the server still shows the USDC: the purchase can still land.
    const soon = at(sent, NOW - SLOW + 10_000, NOW + 10_000);
    // No fresh read was known when it left: this computer's own count of the window still holds it.
    const undated = markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: NOW - SLOW, usd: solLeg, readAtMs: NOW - 900_000 });
    const held = at(undated, NOW - SLOW + 10_000, NOW + 10_000);
    // Over by both: it did not land, as before.
    const over = at(sent, NOW - 5_000 + W, NOW + SLOW + W), overUndated = at(undated, NOW - SLOW + W, NOW + W);
    // A clock that is right: exactly as before.
    const right = markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: NOW, usd: solLeg, readAtMs: NOW - 5_000 });
    // The store dates it by the newest read the rail told it of (never an older one), for both ways a purchase is recorded.
    resetContributionPeriodRecords(null);
    saveContributionPeriodRecord("w7", f0);
    noteWalletReadAt("w7", NOW - 5_000); noteWalletReadAt("w7", NOW - 50_000); noteWalletReadAt("other", NOW + 999_000); noteWalletReadAt("w7", null);
    recordSolSwapSent("w7", before, solLeg, NOW - SLOW);
    const stored = getContributionPeriodRecord("w7")?.solSwapAttempt?.sentAtMs;
    // …and the wallet is read again 15 s, 45 s and just over three minutes from NOW ON THIS CLOCK, not from the read's stamp.
    const reads = solFollowUpDelays(getContributionPeriodRecord("w7"), NOW - SLOW);
    resetContributionPeriodRecords(null);
    const hook = code("src/suggestions/useRailSuggestions.ts"), store = code("src/suggestions/contributionPeriodStore.ts");
    return sent.solSwapAttempt?.sentAtMs === NOW - 5_000 && undated.solSwapAttempt?.sentAtMs === NOW - SLOW && right.solSwapAttempt?.sentAtMs === NOW &&
      solSwapAwaitingConfirmation(rec(soon)) && row(soon, "sol")?.state === "confirming" && rec(soon)?.failedSolAttemptsAtMs === undefined &&
      solSwapAwaitingConfirmation(rec(held)) && rec(held)?.failedSolAttemptsAtMs === undefined &&
      !solSwapAwaitingConfirmation(rec(over)) && row(over, "sol")?.state === "open" && !solSwapAwaitingConfirmation(rec(overUndated)) &&
      stored === NOW - 5_000 && JSON.stringify(reads) === JSON.stringify([15_000, 45_000, W + 5_000]) &&
      /useEffect\(\(\) => \{ if \(!loading\) noteWalletReadAt\(contributionScope, pricedAsOf\); \}, \[contributionScope, loading, pricedAsOf\]\);/.test(hook) &&
      (store.match(/markSolSwapSent\(record, \{ walletUsdcRawBefore, nowMs, (?:beside, )?\.\.\.readKnown\(scope, nowMs\), /g) ?? []).length === 2;
  })(), "a slow clock");

  add("DAC-13f: …NOR WHEN THE NEWEST READ KNOWN IS OLD (review, 2026-12-30) — this computer's clock five minutes behind, the newest wallet read four minutes old when SOL (or the plan's PAXG) is sent: the purchase is dated by that read's stamp plus the time counted here since it came in, so a read stamped two minutes after the sending does not end it, however late it is looked at (dated by the read's stamp alone it did); over by both clocks it did not land, as before; with no read known, or this clock set back since, it is dated as before", (() => {
    if (!f0) return false;
    const MIN = 60_000, LAG = 5 * MIN, AGE = 4 * MIN, W = SOL_SWAP_CONFIRM_WINDOW_MS, solLeg = leg(f0, "sol")?.usd ?? 0, before = usdcRaw(4200);
    // Server time: the read is stamped NOW - 4 min and comes in a second later; the purchase leaves at NOW. This computer says five minutes less.
    const R = NOW - AGE, local = (serverMs: number) => serverMs - LAG;
    const sendSol = (scope: string, note: () => void) => { resetContributionPeriodRecords(null); saveContributionPeriodRecord(scope, f0); note(); recordSolSwapSent(scope, before, solLeg, local(NOW)); return getContributionPeriodRecord(scope); };
    const dated = sendSol("w9", () => noteWalletReadAt("w9", R, local(R + 1_000)));
    // As it was dated before: by the read's stamp alone.
    const byStamp = markSolSwapSent(f0, { walletUsdcRawBefore: before, nowMs: local(NOW), usd: solLeg, readAtMs: R });
    const none = sendSol("w9", () => {}), setBack = sendSol("w9", () => noteWalletReadAt("w9", R, local(NOW) + 1));
    // The plan's PAXG purchase, dated the same way.
    const period = contributionPeriodAt("monthly", NOW);
    const open = period ? openContributionPeriod({ period, contributionUsd: 1000, legs: [{ targetId: "sol", usd: 960 }, { targetId: "paxg", usd: 40 }], baseline: { walletUsdcRaw: before, manualBtc: null, manualEth: null }, nowMs: local(NOW) }) : null;
    resetContributionPeriodRecords(null);
    if (open) { saveContributionPeriodRecord("w9", open); noteWalletReadAt("w9", R, local(R + 1_000)); recordGoldSwapSent("w9", null, { walletUsdcRaw: before, walletPaxgRaw: "0" }, 40, local(NOW)); }
    const gold = getContributionPeriodRecord("w9");
    resetContributionPeriodRecords(null);
    if (!dated || !none || !setBack || !gold) return false;
    // A read stamped two minutes after the sending, the USDC still there, looked at ten minutes after it.
    const read = (r: ContributionPeriodRecord, readAtMs: number, serverNowMs: number) => detectLegCompletions(r, { walletUsdcRaw: before, manualBtc: "0.05", manualEth: null }, local(serverNowMs), { readAtMs, walletPaxgRaw: "0" });
    return dated.solSwapAttempt?.sentAtMs === NOW - 1_000 && byStamp.solSwapAttempt?.sentAtMs === R && none.solSwapAttempt?.sentAtMs === local(NOW) && setBack.solSwapAttempt?.sentAtMs === R &&
      gold.goldSwapAttempt?.sentAtMs === NOW - 1_000 &&
      solSwapAwaitingConfirmation(read(dated, NOW + 2 * MIN, NOW + 10 * MIN)) && !solSwapAwaitingConfirmation(read(byStamp, NOW + 2 * MIN, NOW + 10 * MIN)) &&
      goldSwapAwaitingConfirmation(read(gold, NOW + 2 * MIN, NOW + 10 * MIN)) &&
      !solSwapAwaitingConfirmation(read(dated, NOW + W, NOW + LAG + W)) && !goldSwapAwaitingConfirmation(read(gold, NOW + W, NOW + LAG + W));
  })(), "an old read and a slow clock");

  add("DAC-13e: THE SAME FOR THE PLAN'S PAXG PURCHASE (2026-12-30) — with this computer's clock four minutes behind, a read ten seconds on that shows no more PAXG and the USDC still there does not end it; over by both clocks, it did not land, as before", (() => {
    const period = contributionPeriodAt("monthly", NOW);
    if (!period) return false;
    const SLOW = 240_000, W = SOL_SWAP_CONFIRM_WINDOW_MS, before = usdcRaw(4200);
    const open = openContributionPeriod({ period, contributionUsd: 1000, legs: [{ targetId: "sol", usd: 960 }, { targetId: "paxg", usd: 40 }], baseline: { walletUsdcRaw: before, manualBtc: null, manualEth: null }, nowMs: NOW - SLOW });
    const send = (readAtMs?: number) => markGoldSwapSent(open, { walletUsdcRawBefore: before, walletPaxgRawBefore: "0", nowMs: NOW - SLOW, usd: 40, ...(readAtMs != null ? { readAtMs } : {}) });
    const read = (r: ContributionPeriodRecord, localMs: number, readAtMs: number) => detectLegCompletions(r, { walletUsdcRaw: before, manualBtc: null, manualEth: null }, localMs, { readAtMs, walletPaxgRaw: "0" });
    const dated = send(NOW - 5_000), undated = send();
    resetContributionPeriodRecords(null);
    saveContributionPeriodRecord("w8", open);
    noteWalletReadAt("w8", NOW - 5_000);
    recordGoldSwapSent("w8", null, { walletUsdcRaw: before, walletPaxgRaw: "0" }, 40, NOW - SLOW);
    const stored = getContributionPeriodRecord("w8")?.goldSwapAttempt?.sentAtMs;
    resetContributionPeriodRecords(null);
    return dated.goldSwapAttempt?.sentAtMs === NOW - 5_000 && undated.goldSwapAttempt?.sentAtMs === NOW - SLOW && stored === NOW - 5_000 &&
      goldSwapAwaitingConfirmation(read(dated, NOW - SLOW + 10_000, NOW + 10_000)) && goldSwapAwaitingConfirmation(read(undated, NOW - SLOW + 10_000, NOW + 10_000)) &&
      read(undated, NOW - SLOW + 10_000, NOW + 10_000).settledGoldAttemptAtMs === undefined &&
      !goldSwapAwaitingConfirmation(read(dated, NOW - 5_000 + W, NOW + SLOW + W)) && read(undated, NOW - SLOW + W, NOW + W).settledGoldAttemptAtMs === NOW - SLOW;
  })(), "a slow clock, PAXG");

  add("DAC-14: user partially completes the contribution → invested, remaining, progress and Review", (() => {
    const p = partial.contributionPeriod?.progress;
    const card = dca(partial);
    return !!p && !!card && p.status === "partially_completed" && p.completedUsd === 180 && p.remainingUsd === solUsd && p.percent > 0 && p.percent < 100 &&
      card.progress?.completedText === "$180 invested" && card.progress.remainingText === `$${solUsd} remaining` && card.cta.label === "Review" &&
      card.allocationRows?.find((x) => x.symbol === "BTC")?.done === true && card.allocationRows?.find((x) => x.symbol === "SOL")?.done !== true;
  })(), "partial");

  add("DAC-15: user refreshes the application during execution → the sent swap and every completed part are still there afterwards", (() => {
    if (!f1) return false;
    const store = fakeStorage();
    resetContributionPeriodRecords(store);
    saveContributionPeriodRecord("wallet-x", f1);
    // The swap leaves the wallet… and the page is reloaded before it is confirmed.
    recordSolSwapSent("wallet-x", usdcRaw(4200), solUsd, NOW);
    resetContributionPeriodRecords(store);
    const afterReload = getContributionPeriodRecord("wallet-x");
    const resumed = rail({ positions: wallet(4200), external: [btc(BTC0 + 0.002)], record: afterReload, nowMs: NOW + 15_000, readAtMs: NOW + 15_000 });
    // It lands; the page is reloaded again.
    recordSolBoughtInApp("wallet-x", usdcRaw(4200), solUsd, NOW + 30_000);
    resetContributionPeriodRecords(store);
    const afterLanding = getContributionPeriodRecord("wallet-x");
    const finished = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002)], record: afterLanding, nowMs: NOW + 60_000, readAtMs: NOW + 60_000 });
    resetContributionPeriodRecords(null);
    return solSwapAwaitingConfirmation(afterReload) && leg(afterReload, "btc")?.executedUsd === 180 && afterReload?.status === "partially_completed" &&
      row(resumed, "sol")?.state === "confirming" && resumed.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && row(resumed, "btc")?.state === "done" &&
      dca(resumed)?.cta.label === "Review" && dca(resumed)?.progress?.completedText === "$180 invested" &&
      leg(afterLanding, "sol")?.completedBy === "in_app_swap" && !solSwapAwaitingConfirmation(afterLanding) && afterLanding?.status === "completed" &&
      completedCard(finished) !== undefined && dca(finished) === undefined && finished.swapActionById?.[DCA_SOL_ACTION_ID] === undefined;
  })(), "refresh mid-swap");

  add("DAC-16: user completes all investment actions → the period is completed, and nothing is left to act on", (() => {
    return f2?.status === "completed" && f2.legs.every((l) => l.completedAtMs != null && l.executedUsd != null) &&
      done.contributionPeriod?.progress?.percent === 100 && done.contributionPeriod.progress.remainingUsd === 0 &&
      dca(done) === undefined && getUsdc(done) === undefined && done.swapActionById?.[DCA_SOL_ACTION_ID] === undefined &&
      review(done)?.completed === true && review(done)?.legs.every((l) => l.action === null) === true;
  })(), "all done");

  add("DAC-17: the completed DCA moves to the bottom of the suggestions feed — compact, with no button", (() => {
    const card = completedCard(done);
    return !!card && done.cards[done.cards.length - 1].id === card.id && done.cards.length >= 2 &&
      card.title === "Monthly Investment Complete" && card.description === `You’ve invested $${180 + solUsd} according to your financial plan.` &&
      card.cta.label === "" && card.allocationRows === undefined && card.progress === undefined && card.is_top_pick === false;
  })(), "bottom");

  add("DAC-18: the countdown updates correctly — it is worked out from the clock each time, down to the minute", (() => {
    const due = completedCard(done)?.nextDcaAtMs ?? 0;
    const texts = [NOW, NOW + 86_400_000, due - 36 * 3_600_000, due - 5 * 3_600_000, due - 90_000, due - 30_000, due].map((t) => dcaCountdownText(due, t));
    return due === Date.UTC(2027, 0, 1) &&
      texts.join(" | ") === "Next DCA in 25 days | Next DCA in 24 days | Next DCA in 2 days | Next DCA in 5 hours | Next DCA in 2 minutes | Next DCA in less than a minute | Next DCA is due" &&
      // The card carries the date; the component reads the clock itself, every half minute while it is on screen.
      /const REFRESH_MS = 30_000;/.test(code("src/components/DcaCountdown.tsx")) && /setInterval\(\(\) => setNowMs\(Date\.now\(\)\), REFRESH_MS\)/.test(code("src/components/DcaCountdown.tsx"));
  })(), "countdown");

  add("DAC-19: the next contribution date arrives → a new period, split afresh from the wallet, plan and eligible assets as they are then", (() => {
    const before = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002)], record: f2, nowMs: Date.parse("2026-12-31T23:59:00Z") });
    const withEth = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002), eth()], record: f2, nowMs: Date.parse("2027-01-01T00:00:01Z"), goal: { ...DEMO_GOAL, monthly_saving_goal: 1500 } });
    const nr = rec(withEth);
    return completedCard(before) !== undefined && dca(before) === undefined &&
      completedCard(withEth) === undefined && dca(withEth)?.cta.label === "Review" &&
      nr?.periodId === "monthly:2027-01-01" && nr.contributionUsd === 1500 && sum(nr) === 1500 && nr.legs.some((l) => l.targetId === "eth") &&
      // December's records are not carried over: nothing is done in January that the user has not done.
      nr.legs.every((l) => l.completedBy === null || l.completedBy === "usdc_held") && nr.status === "pending" &&
      nr.dueAtMs === Date.UTC(2027, 0, 1) && nr.nextDueAtMs === Date.UTC(2027, 1, 1) &&
      // The rail derives again by itself at that moment.
      /useContributionDueTick\(contributionSchedule \? contributionPeriod\?\.period\?\.nextDueAtMs : null\);/.test(code("src/suggestions/useRailSuggestions.ts"));
  })(), "next date");

  add("DAC-20: a completed investment action cannot be counted twice", (() => {
    if (!bought || !f2) return false;
    const before = contributionPeriodProgress(f2);
    // Reported again, detected again, saved again from a stale copy — the totals do not move.
    const again = markSolBoughtInApp(markLegCompleted(bought, "btc", "manual_entry", NOW + 1, 9999), { walletUsdcRawBefore: "1", nowMs: NOW + 1, executedUsd: 9999 });
    const redetected = detectLegCompletions(f2, { walletUsdcRaw: usdcRaw(4200 - solUsd), manualBtc: String(BTC0 + 0.5), manualEth: null }, NOW + 1, { btc: 200000 });
    const store = fakeStorage();
    resetContributionPeriodRecords(store);
    saveContributionPeriodRecord("wallet-y", f2);
    recordSolBoughtInApp("wallet-y", usdcRaw(4200), 9999, NOW + 1);
    recordSolSwapSent("wallet-y", usdcRaw(4200), 9999, NOW + 1);
    if (f1) saveContributionPeriodRecord("wallet-y", f1);
    const stored = getContributionPeriodRecord("wallet-y");
    resetContributionPeriodRecords(null);
    const rerun = rail({ positions: wallet(4200 - solUsd, 5400 + solUsd), external: [btc(BTC0 + 0.002)], record: f2, nowMs: NOW + 3_600_000 });
    return again === bought && JSON.stringify(contributionPeriodProgress(redetected)) === JSON.stringify(before) &&
      !!stored && JSON.stringify(contributionPeriodProgress(stored)) === JSON.stringify(before) && !solSwapAwaitingConfirmation(stored) &&
      JSON.stringify(rerun.contributionPeriod?.progress) === JSON.stringify(before) && before.completedUsd === 180 + solUsd;
  })(), "never twice");

  add("DAC-21: market price changes do not alter historical investment progress", (() => {
    if (!f1 || !f2) return false;
    // A month's worth of moves: BTC to $140,000 or $45,000, SOL doubled or halved.
    const up = rail({ positions: wallet(4200), external: [btc(BTC0 + 0.002, 140000)], record: f1, nowMs: NOW + 10 * 86_400_000 });
    const down = rail({ positions: wallet(4200), external: [btc(BTC0 + 0.002, 45000)], record: f1, nowMs: NOW + 10 * 86_400_000 });
    const doneUp = rail({ positions: [sol((5400 + solUsd) * 2), usdc(4200 - solUsd)], external: [btc(BTC0 + 0.002, 140000)], record: f2, nowMs: NOW + 10 * 86_400_000 });
    const same = (a: Rail, b: Rail) => JSON.stringify(a.contributionPeriod?.progress) === JSON.stringify(b.contributionPeriod?.progress);
    return same(up, partial) && same(down, partial) && up.contributionPeriod?.changed === false && down.contributionPeriod?.changed === false &&
      leg(rec(up), "btc")?.executedUsd === 180 && leg(rec(down), "btc")?.executedUsd === 180 &&
      dca(up)?.progress?.completedText === "$180 invested" && dca(down)?.progress?.completedText === "$180 invested" &&
      completedCard(doneUp)?.description === completedCard(done)?.description && doneUp.contributionPeriod?.progress?.completedUsd === 180 + solUsd;
  })(), "prices");

  return checks;
}
