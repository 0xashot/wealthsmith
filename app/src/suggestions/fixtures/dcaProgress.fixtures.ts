/**
 * dcaProgress.fixtures — progress and completion states of the DCA contribution period (Ashot, 2026-12-07). Held here:
 *
 *   DPG-1   each asset has its own execution record, and the period a consolidated status kept in step with them;
 *   DPG-2   PENDING: the standard card, "Review" — USDC that was simply already there is not an action;
 *   DPG-3   PARTIALLY COMPLETED: invested, remaining, progress, done and remaining assets, "Review";
 *   DPG-4   a completed action cannot be executed, recorded or brought back a second time;
 *   DPG-5   progress persists across sessions (per wallet; Demo stays in memory; a bad stored record is ignored);
 *   DPG-6   the USD value is recorded when the action is done — later prices never change the progress;
 *   DPG-7   COMPLETED: no DCA card; one compact card, LAST in the feed, no button, the total invested, the due date;
 *   DPG-8   the countdown is worked out from the clock, and the card keeps it current;
 *   DPG-9   when the next contribution is due, a new actionable DCA replaces the completed card — never both, never two;
 *   DPG-10  the copy: plain, no urgency, no promise.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import {
  contributionPeriodAt, contributionPeriodProgress, contributionPeriodStatus, detectLegCompletions, markLegCompleted, markSolBoughtInApp,
  mergeContributionPeriodRecords, openContributionPeriod, parseContributionPeriodRecord, type ContributionPeriodRecord,
} from "../contributionSchedule";
import {
  buildDcaCompletedCard, dcaCompletedTitle, dcaCountdownText, CONTRIBUTION_DCA_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_TYPE,
  CONTRIBUTION_DCA_CONTINUE_LABEL, CONTRIBUTION_DCA_CTA_LABEL,
} from "../contributionSplitSuggestion";
import { DCA_SOL_ACTION_ID } from "../dcaReview";
import {
  DEMO_CONTRIBUTION_SCOPE, getContributionPeriodRecord, recordSolBoughtInApp, resetContributionPeriodRecords, saveContributionPeriodRecord,
  type ContributionPeriodStorage,
} from "../contributionPeriodStore";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const manual = (sym: string, amount: number, price: number) => ({ id: `manual-${sym}`, source: "wallet", type: "token", symbol: sym, name: sym, amount: String(amount), uiAmount: amount, decimals: 8, priceUsd: price, valueUsd: amount * price, detection: "manual_entry" }) as unknown as WalletPosition;
const NOW = Date.parse("2026-12-07T10:00:00Z");
/** $300 of BTC added by hand, at $90,000 — and the same holding after 0.002 BTC ($180) more. */
const BTC0 = 300 / 90000;
const btc = (amount: number, price = 90000) => manual("BTC", amount, price);
/** A wallet on its target with $1,200 of USDC above the $3,000 Safety Buffer: SOL can be bought. */
const FUNDED = [sol(5400), usdc(4200)];

function rail(opts: { positions: WalletPosition[]; external: WalletPosition[]; record: ContributionPeriodRecord | null; nowMs?: number; goal?: SavedGoal }) {
  const nowMs = opts.nowMs ?? NOW;
  return deriveRailSuggestions({
    positions: opts.positions, pricedAsOf: nowMs, goal: opts.goal ?? DEMO_GOAL, dataMode: "demo_fixture", externalMeasurementPositions: opts.external,
    marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    contributionSchedule: { nowMs, record: opts.record },
  });
}
const dcaCard = (r: ReturnType<typeof rail>) => r.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID);
const doneCard = (r: ReturnType<typeof rail>) => r.cards.find((c) => c.id === CONTRIBUTION_DCA_COMPLETED_CARD_ID);
const legOf = (r: ContributionPeriodRecord | null | undefined, id: string) => r?.legs.find((l) => l.targetId === id);
const src = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** An in-memory stand-in for the browser's storage. */
function fakeStorage(): ContributionPeriodStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => (data.has(k) ? (data.get(k) as string) : null), setItem: (k, v) => { data.set(k, v); } };
}

export function runDcaProgressFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  // The period through its states, by the real pipeline.
  const pending = rail({ positions: FUNDED, external: [btc(BTC0)], record: null });
  const r0 = pending.contributionPeriod?.record ?? null;
  // BTC raised by hand: +0.002 BTC at $90,000 = $180 at the moment it is confirmed.
  const partial = rail({ positions: FUNDED, external: [btc(BTC0 + 0.002)], record: r0 });
  const r1 = partial.contributionPeriod?.record ?? null;
  const solUsd = legOf(r1, "sol")?.usd ?? 0;
  // SOL bought in the app, and the wallet read that shows it.
  const bought = r1 ? markSolBoughtInApp(r1, { walletUsdcRawBefore: "4200000000", nowMs: NOW, executedUsd: solUsd }) : null;
  const AFTER = [sol(5400 + solUsd), usdc(4200 - solUsd)];
  const completed = rail({ positions: AFTER, external: [btc(BTC0 + 0.002)], record: bought });
  const r2 = completed.contributionPeriod?.record ?? null;

  add("DPG-1: each asset has its own execution record, and the period a consolidated status kept in step with them", (() => {
    if (!r0 || !r1 || !r2) return false;
    const period = contributionPeriodAt("monthly", NOW)!;
    const open = openContributionPeriod({ period, contributionUsd: 1000, legs: [{ targetId: "sol", usd: 200 }, { targetId: "btc", usd: 400 }, { targetId: "eth", usd: 250 }, { targetId: "usdc", usd: 150 }], baseline: { walletUsdcRaw: "0", manualBtc: "1", manualEth: "1" }, nowMs: NOW });
    const heldOnly = markLegCompleted(open, "usdc", "usdc_held", NOW);
    const arrived = markLegCompleted(open, "usdc", "usdc_arrived", NOW);
    const one = markLegCompleted(heldOnly, "sol", "in_app_swap", NOW);
    const all = (["btc", "eth"] as const).reduce((r, id) => markLegCompleted(r, id, "manual_entry", NOW), one);
    return open.status === "pending" && open.legs.every((l) => l.completedAtMs === null && l.completedBy === null && l.executedUsd === null) &&
      // USDC that was simply already in the wallet is fulfilled, but it is not an action: still pending.
      heldOnly.status === "pending" && contributionPeriodStatus(heldOnly) === "pending" && legOf(heldOnly, "usdc")?.executedUsd === 150 &&
      // USDC the user sent in IS one; so is buying SOL or updating BTC / ETH.
      arrived.status === "partially_completed" && one.status === "partially_completed" && all.status === "completed" &&
      // Each asset's record is its own: completing one touches no other.
      legOf(one, "sol")?.completedBy === "in_app_swap" && legOf(one, "sol")?.executedUsd === 200 && legOf(one, "btc")?.completedAtMs === null && legOf(one, "eth")?.executedUsd === null &&
      // Through the rail: the stored word and the records agree at every step.
      r0.status === "pending" && r1.status === "partially_completed" && r2.status === "completed" &&
      pending.contributionPeriod?.progress?.status === "pending" && partial.contributionPeriod?.progress?.status === "partially_completed" && completed.contributionPeriod?.progress?.status === "completed" &&
      [r0, r1, r2].every((r) => r.status === contributionPeriodStatus(r));
  })(), "records + status");

  add("DPG-2: PENDING — the standard DCA card with the Review button; USDC already in the wallet does not make it partial", (() => {
    const card = dcaCard(pending);
    // A wallet whose split has a USDC part that is already there: marked held on first sight.
    const held = rail({ positions: [sol(5829), usdc(3771)], external: [btc(480 / 90000)], record: null });
    const heldCard = dcaCard(held);
    const heldRecord = held.contributionPeriod?.record;
    return !!card && CONTRIBUTION_DCA_CTA_LABEL === "Review" && card.cta.label === "Review" && card.title === "Your December Investment" &&
      card.description === "Split your $1,000 monthly contribution as shown below to move your portfolio toward your target allocation." &&
      // The bar is always there, "$0 invested" included (2026-12-07).
      card.progress?.percent === 0 && card.progress.completedText === "$0 invested" && card.progress.remainingText === "$1,000 remaining" && card.nextDcaAtMs === undefined &&
      (card.allocationRows ?? []).every((row) => row.done !== true) && doneCard(pending) === undefined &&
      legOf(heldRecord, "usdc")?.completedBy === "usdc_held" && heldRecord?.status === "pending" &&
      heldCard?.cta.label === "Review" && heldCard.progress != null &&
      heldCard.allocationRows?.find((row) => row.symbol === "USDC")?.done === true;
  })(), "pending");

  add("DPG-3: PARTIALLY COMPLETED — invested and remaining amounts, a progress indicator, done and remaining assets, Review", (() => {
    const card = dcaCard(partial);
    const p = partial.contributionPeriod?.progress;
    const review = partial.dcaReviewById?.[CONTRIBUTION_DCA_CARD_ID];
    const rows = card?.allocationRows ?? [];
    return !!card && !!p && CONTRIBUTION_DCA_CONTINUE_LABEL === "Review" && card.cta.label === "Review" &&
      p.completedUsd === 180 && p.remainingUsd === solUsd && p.totalUsd === 180 + solUsd && p.percent === Math.round((180 / (180 + solUsd)) * 100) &&
      p.completedIds.join(",") === "btc" && p.remainingIds.join(",") === "sol" &&
      card.progress?.completedText === "$180 invested" && card.progress.remainingText === `$${solUsd} remaining` && card.progress.percent === p.percent &&
      // "…of your $1,000 December target. You have $X left to invest in SOL." (Ashot, 2026-12-07) — the period's month.
      new RegExp(`^You’ve invested \\$180 of your \\$[\\d,]+ (January|February|March|April|May|June|July|August|September|October|November|December) target\\. You have \\$${solUsd} left to invest in SOL\\.$`).test(card.description) &&
      // The rows say where each part stands — no % on the card.
      rows.find((row) => row.symbol === "BTC")?.statusText === "Completed" && rows.find((row) => row.symbol === "SOL")?.statusText === "Remaining" &&
      // Completed and remaining assets: the done one is marked, with its RECORDED value; the other keeps its planned amount.
      rows.find((row) => row.symbol === "BTC")?.done === true && rows.find((row) => row.symbol === "BTC")?.amountText === "$180" &&
      rows.find((row) => row.symbol === "SOL")?.done !== true && rows.find((row) => row.symbol === "SOL")?.amountText === `$${solUsd}` &&
      /^Review: /.test(card.accessibleCtaLabel ?? "") &&
      // The review it opens shows the same progress, and still offers only what is left.
      review?.progress?.completedText === "$180 invested" && review.progress.percent === p.percent &&
      review.legs.find((l) => l.targetId === "btc")?.action === null && review.legs.find((l) => l.targetId === "btc")?.amountText === "$180" &&
      review.legs.find((l) => l.targetId === "sol")?.action?.kind === "swap" &&
      // The card draws exactly these: a progressbar from the engine's figures.
      /role="progressbar"[\s\S]{0,200}aria-valuenow=\{card\.progress\.percent\}/.test(code("src/components/SuggestionCard.tsx"));
  })(), "partial");

  add("DPG-4: a completed action cannot be executed, recorded or brought back a second time", (() => {
    if (!r1 || !bought) return false;
    // Recorded once: a second report changes nothing — same object, same value, same time.
    const again = markSolBoughtInApp(bought, { walletUsdcRawBefore: "9999000000", nowMs: NOW + 5000, executedUsd: 1 });
    const twice = markLegCompleted(bought, "sol", "in_app_swap", NOW + 5000, 1);
    const btcAgain = detectLegCompletions(bought, { walletUsdcRaw: "4200000000", manualBtc: String(BTC0 + 0.01), manualEth: null }, NOW + 5000, { btc: 200000 });
    // On the read the swap was made from (the refresh has not arrived): no swap is offered for SOL any more.
    const stale = rail({ positions: FUNDED, external: [btc(BTC0 + 0.002)], record: bought });
    const row = stale.dcaReviewById?.[CONTRIBUTION_DCA_CARD_ID]?.legs.find((l) => l.targetId === "sol");
    // A stale copy of the same period (another tab) cannot bring the action back.
    const merged = mergeContributionPeriodRecords(bought, r1);
    return again === bought && twice === bought && legOf(btcAgain, "btc")?.executedUsd === 180 && legOf(btcAgain, "btc")?.completedAtMs === legOf(bought, "btc")?.completedAtMs &&
      stale.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && stale.contributionReviewById[DCA_SOL_ACTION_ID] === undefined &&
      row?.state === "done" && row.action === null &&
      legOf(merged, "sol")?.completedBy === "in_app_swap" && legOf(merged, "sol")?.executedUsd === solUsd && merged.pendingSwapSpend != null && merged.status === "completed" &&
      // A different period's record simply replaces the stored one.
      mergeContributionPeriodRecords({ ...bought, periodId: "monthly:2026-11-01" }, r1) === r1;
  })(), "no second time");

  add("DPG-5: progress persists across sessions — per wallet, in storage; Demo stays in memory; a bad stored record is ignored", (() => {
    if (!r0 || !r1) return false;
    const store = fakeStorage();
    resetContributionPeriodRecords(store);
    saveContributionPeriodRecord("wallet-a", r0);
    recordSolBoughtInApp("wallet-a", "4200000000", 429, NOW);
    saveContributionPeriodRecord(DEMO_CONTRIBUTION_SCOPE, r0);
    const written = [...store.data.keys()];
    // "Closing the app": memory is gone, storage is not.
    resetContributionPeriodRecords(store);
    const back = getContributionPeriodRecord("wallet-a");
    const demoBack = getContributionPeriodRecord(DEMO_CONTRIBUTION_SCOPE);
    const other = getContributionPeriodRecord("wallet-b");
    // The rail, fed the record that came back, does not offer SOL again.
    const resumed = rail({ positions: [sol(5400 + 429), usdc(4200 - 429)], external: [btc(BTC0)], record: back });
    // A stale save after the reload cannot undo it either (the store merges).
    saveContributionPeriodRecord("wallet-a", r0);
    const afterStale = getContributionPeriodRecord("wallet-a");
    // Something unreadable in storage: no record, no crash.
    store.data.set("wealthsmith.dcaPeriod.v1:wallet-c", "{not json");
    store.data.set("wealthsmith.dcaPeriod.v1:wallet-d", JSON.stringify({ schemaVersion: 1, periodId: "x" }));
    const bad = [getContributionPeriodRecord("wallet-c"), getContributionPeriodRecord("wallet-d")];
    resetContributionPeriodRecords(null);
    return written.length === 1 && written[0] === "wealthsmith.dcaPeriod.v1:wallet-a" &&
      legOf(back, "sol")?.completedBy === "in_app_swap" && legOf(back, "sol")?.executedUsd === 429 && back?.status === "partially_completed" &&
      demoBack === null && other === null &&
      resumed.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && dcaCard(resumed)?.cta.label === "Review" &&
      legOf(afterStale, "sol")?.completedBy === "in_app_swap" &&
      bad[0] === null && bad[1] === null && getContributionPeriodRecord("wallet-a") === null &&
      // The parser: a well-formed record comes back whole; an older one without values or status is completed from what it holds.
      JSON.stringify(parseContributionPeriodRecord(JSON.parse(JSON.stringify(r1)))) === JSON.stringify(r1) &&
      (() => {
        const older = JSON.parse(JSON.stringify(r1)) as Record<string, unknown> & { legs: Record<string, unknown>[] };
        delete older.status;
        older.legs.forEach((l) => { delete l.executedUsd; });
        const parsed = parseContributionPeriodRecord(older);
        return parsed?.status === "partially_completed" && legOf(parsed, "btc")?.executedUsd === legOf(r1, "btc")?.usd && legOf(parsed, "sol")?.executedUsd === null;
      })() &&
      // The hook keeps a wallet's record; the store is the only thing that touches storage.
      /if \(persists\(scope\)\) writeStored\(scope, next\);/.test(code("src/suggestions/contributionPeriodStore.ts")) &&
      /const persists = \(scope: string\): boolean => scope !== DEMO_CONTRIBUTION_SCOPE;/.test(code("src/suggestions/contributionPeriodStore.ts")) &&
      /window\.addEventListener\("storage"/.test(code("src/suggestions/contributionPeriodStore.ts"));
  })(), "persistence");

  add("DPG-6: the USD value is recorded when the action is done — later prices never change the progress", (() => {
    if (!r1 || !r2) return false;
    // BTC at $120,000 a week later, SOL at twice the price: the same record, the same progress.
    const later = rail({ positions: FUNDED, external: [btc(BTC0 + 0.002, 120000)], record: r1, nowMs: NOW + 7 * 86_400_000 });
    const laterDone = rail({ positions: [sol((5400 + solUsd) * 2), usdc(4200 - solUsd)], external: [btc(BTC0 + 0.002, 45000)], record: r2, nowMs: NOW + 7 * 86_400_000 });
    const period = contributionPeriodAt("monthly", NOW)!;
    const open = openContributionPeriod({ period, contributionUsd: 500, legs: [{ targetId: "btc", usd: 300 }, { targetId: "eth", usd: 200 }], baseline: { walletUsdcRaw: "0", manualBtc: "0.01", manualEth: "1" }, nowMs: NOW });
    const priced = detectLegCompletions(open, { walletUsdcRaw: "0", manualBtc: "0.0125", manualEth: "1.1" }, NOW, { btc: 100000 });
    return legOf(r1, "btc")?.executedUsd === 180 && legOf(r1, "btc")?.usd !== 180 &&
      JSON.stringify(later.contributionPeriod?.progress) === JSON.stringify(partial.contributionPeriod?.progress) &&
      later.contributionPeriod?.changed === false && dcaCard(later)?.progress?.completedText === "$180 invested" &&
      laterDone.contributionPeriod?.progress?.completedUsd === 180 + solUsd && doneCard(laterDone)?.description === doneCard(completed)?.description &&
      // Valued at the price of the moment it is confirmed; with no price to hand, the planned amount stands.
      legOf(priced, "btc")?.executedUsd === 250 && legOf(priced, "eth")?.executedUsd === 200 &&
      contributionPeriodProgress(priced).completedUsd === 450 && contributionPeriodProgress(priced).percent === 100 &&
      // SOL: what the swap spent.
      legOf(r2, "sol")?.executedUsd === solUsd &&
      /const spentUsd = dcaStep\.swapAction\.status === "ready" \? dcaStep\.swapAction\.legs\[0\]\?\.inputAmountUsd \?\? undefined : undefined;/.test(code("src/components/RealWalletSuggestionsRail.tsx")) &&
      /recordSolBoughtInApp\(dcaStep\.periodScope, dcaStep\.walletUsdcRaw, spentUsd\);/.test(code("src/components/RealWalletSuggestionsRail.tsx"));
  })(), "recorded values");

  add("DPG-7: COMPLETED — the DCA card is gone; ONE compact card stands last, with no button: the total invested and when the next is due", (() => {
    if (!r2) return false;
    const card = doneCard(completed);
    const last = completed.cards[completed.cards.length - 1];
    const cleanup = code("src/tokenCleanup/leftOutCleanupRail.ts");
    const view = code("src/components/SuggestionCard.tsx");
    return r2.status === "completed" && dcaCard(completed) === undefined && !completed.cards.some((c) => c.type === "dca_buy" || c.type === "get_usdc") &&
      !!card && last.id === card.id && completed.cards.filter((c) => c.type === CONTRIBUTION_DCA_COMPLETED_CARD_TYPE).length === 1 &&
      card.title === "Monthly Investment Complete" && card.description === `You’ve invested $${180 + solUsd} according to your financial plan.` &&
      // Compact and informational: no rows, no impact line, no progress, no button, never the Top Pick.
      card.cta.label === "" && card.allocationRows === undefined && card.progress === undefined && card.impact_text === "" && card.is_top_pick === false &&
      card.actionability === "informational" && card.cta.executes_transaction === false &&
      card.nextDcaAtMs === r2.nextDueAtMs && card.nextDcaAtMs === Date.UTC(2027, 0, 1) &&
      // Nothing opens from it, and nothing is left to execute.
      completed.contributionReviewById[card.id] === undefined && completed.swapActionById?.[DCA_SOL_ACTION_ID] === undefined &&
      // The heading follows the frequency.
      dcaCompletedTitle("weekly") === "Weekly Investment Complete" && dcaCompletedTitle("bi-weekly") === "Bi-Weekly Investment Complete" && dcaCompletedTitle("quarterly") === "Quarterly Investment Complete" &&
      buildDcaCompletedCard({ cadenceWord: "weekly", investedUsd: 230.77, nextDueAtMs: 1 }).description === "You’ve invested $230.77 according to your financial plan." &&
      // The Sell / Burn cards are added after the engine's — and still before this one.
      /cards: \[\.\.\.rail\.cards\.filter\(\(c\) => c\.type !== CONTRIBUTION_DCA_COMPLETED_CARD_TYPE\), \.\.\.added, \.\.\.rail\.cards\.filter\(\(c\) => c\.type === CONTRIBUTION_DCA_COMPLETED_CARD_TYPE\)\]/.test(cleanup) &&
      // An empty label renders no button; the countdown is the card's own line.
      /\) : card\.cta\.label \? \(/.test(view) && /\{card\.nextDcaAtMs != null && <DcaCountdown targetAtMs=\{card\.nextDcaAtMs\} \/>\}/.test(view);
  })(), "completed");

  add("DPG-8: the countdown is worked out from the clock — days, then hours, then minutes — and the card keeps it current", (() => {
    const due = Date.UTC(2027, 0, 1);
    const view = code("src/components/DcaCountdown.tsx");
    return dcaCountdownText(due, Date.UTC(2026, 11, 2)) === "Next DCA in 30 days" &&
      dcaCountdownText(due, NOW) === "Next DCA in 25 days" &&
      dcaCountdownText(due, due - 86_400_000 - 1) === "Next DCA in 2 days" &&
      dcaCountdownText(due, due - 86_400_000) === "Next DCA in 24 hours" &&
      dcaCountdownText(due, due - 5 * 3_600_000) === "Next DCA in 5 hours" && dcaCountdownText(due, due - 3_600_000) === "Next DCA in 60 minutes" &&
      dcaCountdownText(due, due - 61_000) === "Next DCA in 2 minutes" && dcaCountdownText(due, due - 60_000) === "Next DCA in less than a minute" &&
      dcaCountdownText(due, due) === "Next DCA is due" && dcaCountdownText(due, due + 10) === "Next DCA is due" && dcaCountdownText(Number.NaN, NOW) === "Next DCA is due" &&
      // The card stores the date, not the words: the component reads the clock and refreshes while it is on screen.
      /setInterval\(\(\) => setNowMs\(Date\.now\(\)\), REFRESH_MS\)/.test(view) && /clearInterval\(timer\)/.test(view) &&
      // (`offsetMs` is 0 in the app; only the DCA walkthrough moves its own clock.)
      /dcaCountdownText\(targetAtMs, nowMs \+ offsetMs\)/.test(view) && /export const DcaClockOffsetContext = createContext\(0\);/.test(view) && /role="timer"/.test(view);
  })(), "countdown");

  add("DPG-9: when the next contribution is due, a NEW actionable DCA replaces the completed card — latest assets and plan; never both, never two", (() => {
    if (!r2) return false;
    const jan = Date.parse("2027-01-02T09:00:00Z");
    // The day before: still the one completed card.
    const dec31 = rail({ positions: AFTER, external: [btc(BTC0 + 0.002)], record: r2, nowMs: Date.parse("2026-12-31T23:00:00Z") });
    // January: ETH has been added by hand since, and the plan is now $2,000 a month.
    const next = rail({ positions: AFTER, external: [btc(BTC0 + 0.002), manual("ETH", 300 / 3000, 3000)], record: r2, nowMs: jan, goal: { ...DEMO_GOAL, monthly_saving_goal: 2000 } });
    const nr = next.contributionPeriod?.record;
    const card = dcaCard(next);
    const hook = code("src/suggestions/useRailSuggestions.ts");
    const store = code("src/suggestions/contributionPeriodStore.ts");
    return doneCard(dec31) !== undefined && dcaCard(dec31) === undefined && dec31.contributionPeriod?.changed === false &&
      doneCard(next) === undefined && !!card && card.cta.label === "Review" && card.progress?.completedText === "$0 invested" &&
      nr?.periodId === "monthly:2027-01-01" && nr.status === "pending" && nr.contributionUsd === 2000 &&
      nr.legs.reduce((sum, l) => sum + l.usd, 0) === 2000 && nr.legs.some((l) => l.targetId === "eth") &&
      // The new period starts clean: nothing of December's is carried into it.
      nr.legs.every((l) => l.completedBy === null || l.completedBy === "usdc_held") && next.contributionPeriod?.changed === true &&
      // Completed cards never accumulate: at most one card of either kind, at any time.
      [pending, partial, completed, dec31, next].every((r) => r.cards.filter((c) => c.id === CONTRIBUTION_DCA_CARD_ID || c.id === CONTRIBUTION_DCA_COMPLETED_CARD_ID).length === 1) &&
      // Nobody refreshes at midnight on the 1st: the rail derives again by itself when the date arrives (in steps a timer can hold).
      /useContributionDueTick\(contributionSchedule \? contributionPeriod\?\.period\?\.nextDueAtMs : null\);/.test(hook) &&
      /const timer = setTimeout\(\(\) => setTick\(\(t\) => t \+ 1\), Math\.min\(left \+ 500, MAX_TIMEOUT_MS\)\);/.test(store) &&
      /const dueTick = useContributionDueTick\(nextDueAtMs\);/.test(code("src/suggestions/useDemoContributionRail.ts"));
  })(), "next period");

  add("DPG-10: the copy — plain, no urgency, no promise", (() => {
    const texts = [dcaCard(pending), dcaCard(partial), doneCard(completed)].flatMap((c) => (c ? [c.title, c.description, c.cta.label, c.progress?.completedText ?? "", c.progress?.remainingText ?? ""] : []));
    const all = [...texts, dcaCountdownText(Date.UTC(2027, 0, 1), NOW)].join(" ");
    return texts.length === 15 && !/guarantee|risk-free|hurry|don’t miss|act now|best price|profit|!/i.test(all) &&
      // Titles keep the cards' Title Case.
      /^Your December Investment$/.test(dcaCard(partial)?.title ?? "") && /^Monthly Investment Complete$/.test(doneCard(completed)?.title ?? "");
  })(), "copy");

  return checks;
}
