/**
 * saleUsdc.fixtures — THE USDC A PAXG SALE BROUGHT IS NOT NEW MONEY (2026-12-30). Every plan check runs the real rail
 * (deriveRailSuggestions) on a sample wallet, with the record moved exactly as the hook moves it (SU-5 pins that).
 *   SU-1  when a wallet read shows the sale's USDC, and how much of the rise is the sale's;
 *   SU-2  a monthly plan: that USDC is not the contribution's USDC arriving, and the month's amounts are not fixed by it;
 *   SU-3  an occasional plan with no amount in the goal: it opens no contribution; USDC added afterwards still does;
 *   SU-4  an open contribution, and a SOL purchase on its way, are measured from the balance with the sale's USDC in it;
 *   SU-5  what is remembered, once per sale, and the wiring;
 *   SU-7  a plan SOL purchase that lands after the sale's USDC was set apart is measured from the record's own balance, review open or closed;
 *   SU-8  the owner's record of the rule: what he was told and said, what was built, and what he has not been asked;
 *   SU-6  a read that shows the PAXG gone and the USDC not yet up (the two are read apart) does not end it: the next read's rise is the sale's.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { SOL_SWAP_CONFIRM_WINDOW_MS, detectLegCompletions, markSolSwapSent, pendingSwapSpendUsd, periodAmountsFixed, solSwapAwaitingConfirmation, withUsdcNotContributed, type ContributionPeriodRecord } from "../contributionSchedule";
import { getContributionPeriodRecord, recordSolBoughtInApp, resetContributionPeriodRecords, saveContributionPeriodRecord } from "../contributionPeriodStore";
import { endSolPurchase, forgetSolPurchasesSent, getSolPurchasesSent, noteSolPurchaseSent, recordSolPurchaseLanded } from "../solPurchaseSent";
import { occasionalWatching } from "../occasionalContribution";
import { getSaleUsdc, markSaleUsdcCounted, noteSaleUsdc, saleUsdcFrom, saleUsdcSeen, type SaleUsdc } from "../saleUsdc";
import { SALE_USDC_NOT_CONTRIBUTED_RECORD } from "../../wallet/goldClass";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;

/** Monday 2026-12-07. The Safety Buffer target is $3,000 (DEMO_GOAL). */
const NOW = Date.parse("2026-12-07T10:00:00Z");
/** Occasional, with no amount in the goal: USDC that arrives opens a contribution. */
const NO_AMOUNT: SavedGoal = { ...DEMO_GOAL, contribution_frequency: "occasional", monthly_saving_goal: null };
const raw = (usd: number) => String(Math.round(usd * 1e6));
const code = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

type Rail = ReturnType<typeof deriveRailSuggestions>;
function rail(usdcUsd: number, record: ContributionPeriodRecord | null, o: { goal?: SavedGoal; t?: number; solUsd?: number } = {}): Rail {
  const nowMs = NOW + (o.t ?? 0);
  return deriveRailSuggestions({
    positions: [sol(o.solUsd ?? 5400), usdc(usdcUsd)], pricedAsOf: nowMs, goal: o.goal ?? DEMO_GOAL, dataMode: "demo_fixture", externalMeasurementPositions: [],
    marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    contributionSchedule: { nowMs, record },
  });
}
const rec = (r: Rail) => r.contributionPeriod?.record ?? null;
const leg = (r: ContributionPeriodRecord | null | undefined, id: string) => r?.legs.find((l) => l.targetId === id);
const legs = (r: ContributionPeriodRecord | null) => (r?.legs ?? []).map((l) => `${l.targetId}:${l.usd}`).join(",");

/** A sale of 0.1 PAXG, expected to bring $450, sent from a read that showed `usdcUsd` of USDC and 0.2 PAXG. */
const PAXG_BEFORE = "200000000", PAXG_SOLD = "100000000", PAXG_AFTER = "100000000";
const saleFrom = (usdcUsd: number, readAtMs: number): SaleUsdc | null =>
  saleUsdcFrom({ sentAtMs: readAtMs + 20_000, read: { usdcRaw: raw(usdcUsd), readAtMs }, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: 450 });
/** The hook's own step (useRailSuggestions): the record as it goes into the rail on a read that shows `usdcUsd`. */
function asTheHook(record: ContributionPeriodRecord | null, sale: SaleUsdc | null, usdcUsd: number, readAtMs: number, nowMs = readAtMs): ContributionPeriodRecord | null {
  const seen = sale ? saleUsdcSeen(sale, { usdcRaw: raw(usdcUsd), paxgRaw: PAXG_AFTER, readAtMs }, false, nowMs) : null;
  return record && seen != null ? withUsdcNotContributed(record, seen) : record;
}

export function runSaleUsdcFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, run: () => true | string) => {
    let got: true | string;
    try { got = run(); } catch (e) { got = String(e); }
    checks.push({ name, pass: got === true, detail: got === true ? "ok" : got });
  };

  add("SU-1: WHEN A WALLET READ SHOWS THE SALE'S USDC — only a read newer than the one known at the sending; the rise itself when it is about what the sale was to bring (within 2%); what it was to bring when more arrived with it; nothing yet while the PAXG is gone and the USDC is not up (SU-6); nothing when the sale did not land, or six minutes on", () => {
    const R0 = NOW, sale = saleFrom(3500, R0);
    if (!sale || sale.usdcRawBefore !== raw(3500) || sale.expectedUsdcRaw !== raw(450) || sale.readAtMs !== R0 || sale.sentAtMs !== R0 + 20_000) return JSON.stringify(sale);
    const at = (usdcUsd: number, o: { paxg?: string | null; readAtMs?: number; onItsWay?: boolean; nowMs?: number; sale?: SaleUsdc } = {}) =>
      saleUsdcSeen(o.sale ?? sale, { usdcRaw: raw(usdcUsd), ...(o.paxg === null ? {} : { paxgRaw: o.paxg ?? PAXG_AFTER }), readAtMs: o.readAtMs ?? R0 + 40_000 }, o.onItsWay ?? false, o.nowMs ?? R0 + 60_000);
    const got = [
      at(3949.1), at(3949.1, { readAtMs: R0 }), at(3500 + 441), at(3500 + 440.99), at(3500 + 459), at(3500 + 459.01), at(3500 + 450 + 300),
      // The PAXG gone and the USDC not (yet) up by that much: look again (SU-6); the PAXG still there (a read a moment early, then one when the sale has failed); a part of the read missing.
      at(3600), at(3500, { paxg: PAXG_BEFORE, onItsWay: true }), at(3949.1, { paxg: PAXG_BEFORE, onItsWay: true }), at(3949.1, { paxg: PAXG_BEFORE }), at(3949.1, { paxg: null, onItsWay: true }), at(3949.1, { paxg: null }),
      at(3949.1, { nowMs: sale.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS - 1 }), at(3949.1, { nowMs: sale.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS }), at(3949.1, { sale: { ...sale, counted: true } }),
    ].map((v) => (v == null ? "-" : v)).join();
    const want = [raw(449.1), "-", raw(441), "-", raw(459), raw(450), raw(450), "-", "-", raw(449.1), "-", raw(449.1), "-", raw(449.1), "0", "-"].join();
    if (got !== want) return `${got}\n      want ${want}`;
    // Nothing is kept apart when a balance, the amount or the value is not known.
    const none = [saleUsdcFrom({ sentAtMs: R0, read: null, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: 450 }), saleUsdcFrom({ sentAtMs: R0, read: { readAtMs: R0 }, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: 450 }),
      saleUsdcFrom({ sentAtMs: R0, read: { usdcRaw: "1", readAtMs: R0 }, paxgRawBefore: undefined, paxgAmountRaw: PAXG_SOLD, expectedUsd: 450 }), saleUsdcFrom({ sentAtMs: R0, read: { usdcRaw: "1", readAtMs: R0 }, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: null }),
      saleUsdcFrom({ sentAtMs: R0, read: { usdcRaw: "1", readAtMs: R0 }, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: 0 })];
    return none.every((n) => n === null) || "kept without knowing";
  });

  add("SU-2: A MONTHLY PLAN — $3,100 of USDC, short for this month's plan; a PAXG sale brings just over the plan's USDC part: that is not the contribution arriving (before: \"usdc_arrived\", the month partly done and its amounts fixed); USDC added afterwards is", () => {
    const opened = rec(rail(3100, null));
    const usdcPart = leg(opened, "usdc")?.usd ?? 0;
    if (!opened || !(usdcPart > 0) || leg(opened, "sol") == null) return `the plan: ${legs(opened)}`;
    const brought = usdcPart + 5, after = 3100 + brought, sale = saleUsdcFrom({ sentAtMs: NOW + 20_000, read: { usdcRaw: raw(3100), readAtMs: NOW }, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: brought + 1 });
    // The fault, as it was: the record goes in as it is kept.
    const before = rec(rail(after, opened, { t: 40_000 }));
    if (leg(before, "usdc")?.completedBy !== "usdc_arrived" || before?.status !== "partially_completed" || !periodAmountsFixed(opened, raw(after))) return `the fault is not there any more: ${JSON.stringify(before?.legs)}`;
    // With the sale's USDC kept apart.
    const moved = asTheHook(opened, sale, after, NOW + 40_000);
    if (moved?.baseline.walletUsdcRaw !== raw(after) || periodAmountsFixed(moved, raw(after))) return `the level: ${moved?.baseline.walletUsdcRaw}`;
    const now = rec(rail(after, moved, { t: 40_000 }));
    if (now == null || now.status !== "pending" || now.legs.some((l) => l.completedBy === "usdc_arrived")) return `still arrived: ${JSON.stringify(now?.legs)}`;
    // The month still follows the plan (its amounts are not fixed): with more USDC held it is split again, and opens on this balance.
    if (now.baseline.walletUsdcRaw !== raw(after)) return `the month: ${now.baseline.walletUsdcRaw}`;
    // USDC the user then adds for the plan's USDC part arrives, as it always did.
    const part = leg(now, "usdc")?.usd ?? 0;
    const added = part > 0 ? detectLegCompletions(now, { walletUsdcRaw: raw(after + part), manualBtc: null, manualEth: null }, NOW + 90_000, { readAtMs: NOW + 90_000 }) : null;
    return part === 0 || leg(added, "usdc")?.completedBy === "usdc_arrived" || `added: ${JSON.stringify(added?.legs)}`;
  });

  add("SU-3: AN OCCASIONAL PLAN, no amount in the goal — $3,500 at rest; a sale brings $449.10: no contribution opens (before: \"Your $449.10 Investment\"); $200 added afterwards opens one of exactly $200", () => {
    const watch = rec(rail(3500, null, { goal: NO_AMOUNT }));
    if (!watch || !occasionalWatching(watch) || watch.occasional?.watermarkUsdcRaw !== raw(3500)) return `watching: ${JSON.stringify(watch?.occasional)}`;
    const sale = saleFrom(3500, NOW);
    // The fault, as it was.
    const before = rec(rail(3949.1, watch, { goal: NO_AMOUNT, t: 40_000 }));
    if (before?.occasional?.source !== "new_usdc" || before.contributionUsd !== 449.1) return `the fault is not there any more: ${JSON.stringify(before?.occasional)} ${before?.contributionUsd}`;
    const moved = asTheHook(watch, sale, 3949.1, NOW + 40_000);
    const kept = rail(3949.1, moved, { goal: NO_AMOUNT, t: 40_000 });
    if (!rec(kept) || !occasionalWatching(rec(kept) as ContributionPeriodRecord) || rec(kept)?.occasional?.watermarkUsdcRaw !== raw(3949.1)) return `opened: ${JSON.stringify(rec(kept)?.occasional)} ${legs(rec(kept))}`;
    const later = rec(rail(4149.1, rec(kept), { goal: NO_AMOUNT, t: 90_000 }));
    if (later?.occasional?.source !== "new_usdc" || later.contributionUsd !== 200) return `the next $200: ${later?.contributionUsd}`;
    // The read the sale was sent from says nothing; nor does a sale given up on: the record goes in as it is.
    return (asTheHook(watch, sale, 3949.1, NOW) === watch && asTheHook(watch, sale, 3600, NOW + 40_000) === watch && asTheHook(watch, sale ? { ...sale, counted: true } : null, 3949.1, NOW + 40_000) === watch) || "moved without the USDC";
  });

  add("SU-4: AN OPEN CONTRIBUTION AND A PURCHASE ON ITS WAY — $600 arrived and its contribution is open: the sale's USDC does not withdraw it to open a larger one; and a SOL purchase sent before the sale is still seen to land", () => {
    const watch = rec(rail(3500, null, { goal: NO_AMOUNT }));
    const open = rec(rail(4100, watch, { goal: NO_AMOUNT, t: 10_000 }));
    if (open?.occasional?.source !== "new_usdc" || open.contributionUsd !== 600) return `the contribution: ${open?.contributionUsd}`;
    const sale = saleFrom(4100, NOW + 10_000);
    // The fault, as it was: the untouched contribution "follows the money", and the next look opens one for all of it.
    const before = rec(rail(4549.1, rec(rail(4549.1, open, { goal: NO_AMOUNT, t: 50_000 })), { goal: NO_AMOUNT, t: 51_000 }));
    if (before?.contributionUsd !== 1049.1) return `the fault is not there any more: ${before?.contributionUsd}`;
    const moved = asTheHook(open, sale, 4549.1, NOW + 50_000);
    const kept = rec(rail(4549.1, moved, { goal: NO_AMOUNT, t: 50_000 }));
    if (kept?.periodId !== open.periodId || kept.contributionUsd !== 600) return `withdrawn: ${kept?.periodId} ${kept?.contributionUsd}`;
    // A SOL purchase of its SOL part left the wallet before the sale's USDC came in; then both show in one read.
    const solUsd = leg(open, "sol")?.usd ?? 0;
    if (!(solUsd > 0)) return `no SOL part: ${legs(open)}`;
    const sent = markSolSwapSent(open, { walletUsdcRawBefore: raw(4100), nowMs: NOW + 15_000, usd: solUsd });
    const both = { walletUsdcRaw: raw(4549.1 - solUsd), manualBtc: null, manualEth: null };
    const unseen = detectLegCompletions(sent, both, NOW + 50_000, { readAtMs: NOW + 50_000 });
    const seen = detectLegCompletions(withUsdcNotContributed(sent, raw(449.1)), both, NOW + 50_000, { readAtMs: NOW + 50_000 });
    if (!solSwapAwaitingConfirmation(unseen)) return "the fault is not there any more: the purchase was seen to land without it";
    if (leg(seen, "sol")?.completedBy !== "in_app_swap" || seen.baseline.walletUsdcRaw !== raw(4549.1 - solUsd)) return `not seen to land: ${JSON.stringify(seen.legs)} ${seen.baseline.walletUsdcRaw}`;
    // Every level moves by the same amount, and nothing else changes; nothing to move is the very same record.
    const up = withUsdcNotContributed({ ...sent, pendingSwapSpend: { usd: 5, walletUsdcRawBefore: raw(10) }, goldSwapAttempt: { usd: 5, walletUsdcRawBefore: raw(20), walletPaxgRawBefore: "0", sentAtMs: NOW } }, raw(1));
    return (up.baseline.walletUsdcRaw === raw(4101) && up.solSwapAttempt?.walletUsdcRawBefore === raw(4101) && up.solSwapAttempt.sentAtMs === sent.solSwapAttempt?.sentAtMs && up.pendingSwapSpend?.walletUsdcRawBefore === raw(11) && up.goldSwapAttempt?.walletUsdcRawBefore === raw(21)
      && JSON.stringify(up.legs) === JSON.stringify(sent.legs) && withUsdcNotContributed(sent, "0") === sent && withUsdcNotContributed(sent, "x") === sent) || JSON.stringify(up);
  });

  add("SU-5: REMEMBERED PER WALLET, COUNTED ONCE — the newest sale is the one kept; counting it is told once and only for that sale; an unreadable record is none; and the wiring: remembered when the wallet sends the sale, moved before the rail works the plan out, written once", () => {
    const one = saleFrom(3500, NOW), two = saleFrom(3600, NOW + 60_000);
    if (!one || !two) return "no sale";
    noteSaleUsdc("SU5", one);
    markSaleUsdcCounted("SU5", two.sentAtMs);
    const untouched = getSaleUsdc("SU5")?.counted === undefined;
    markSaleUsdcCounted("SU5", one.sentAtMs);
    const counted = getSaleUsdc("SU5")?.counted === true && saleUsdcSeen(getSaleUsdc("SU5") as SaleUsdc, { usdcRaw: raw(3950), paxgRaw: PAXG_AFTER, readAtMs: NOW + 40_000 }, false, NOW + 40_000) === null;
    noteSaleUsdc("SU5", two);
    const next = getSaleUsdc("SU5")?.sentAtMs === two.sentAtMs && getSaleUsdc("SU5")?.counted === undefined && getSaleUsdc("SU5b") === null && getSaleUsdc(null) === null;
    noteSaleUsdc("SU5", null);
    noteSaleUsdc("SU5c", { ...one, usdcRawBefore: "x" });
    const gone = getSaleUsdc("SU5") === null && getSaleUsdc("SU5c") === null;
    noteSaleUsdc("SU5c", null);
    if (!(untouched && counted && next && gone)) return [untouched, counted, next, gone].join();
    const hook = code("src/suggestions/useRailSuggestions.ts"), host = code("src/components/RealWalletSuggestionsRail.tsx");
    const ok = [
      // The host: right after the sale itself is remembered, from the newest wallet read known.
      /if \(amountRaw\) markGoldSaleSent\(saleScope, [^\n]*\n\s*\/\/[^\n]*\n\s*noteSaleUsdc\(saleScope, saleUsdcFrom\(\{ sentAtMs: saleSentAtRef\.current, read: lastWalletRead\(\), paxgRawBefore: saleRead\(\)\?\.paxgRaw \?\? from\.paxgRaw, paxgAmountRaw: amountRaw, expectedUsd: sale\.swapAction\?\.status === "ready" \? sale\.swapAction\.legs\[0\]\?\.inputAmountUsd : null \}\)\);/.test(host),
      // The hook: only with the sale's switch on, only on a finished read that has the USDC, and never for a sale already counted.
      /const saleUsdcScope = isGoldSaleSuggestionEnabled\(\) \? contributionScope : null;/.test(hook),
      /const usdcFromSale = scheduleOn && pricedAsOf != null && saleUsdc != null && !saleUsdc\.counted && !walletUsdcMissing\n/.test(hook),
      /return saleUsdcSeen\(saleUsdc, \{ usdcRaw: rebalanceWalletRead\(positions, pricedAsOf\)\.usdcRaw \?\? "", \.\.\.\(paxgRaw != null \? \{ paxgRaw \} : \{\}\), readAtMs: pricedAsOf \}, onItsWay, nowMs\);/.test(hook),
      // The rail works the plan out from the moved record…
      /const periodRecordNow = periodRecord && usdcFromSale != null \? withUsdcNotContributed\(periodRecord, usdcFromSale\) : periodRecord;/.test(hook),
      /\? \{ nowMs: Date\.now\(\), record: periodRecordNow, occasionalRequest, /.test(hook) && !/record: periodRecord, occasionalRequest/.test(hook),
      // …and it is written once: the record first, then the sale as counted, and not when another rail or tab has done it.
      /if \(kept == null \|\| kept\.counted \|\| String\(kept\.sentAtMs\) !== sentAt\) return;\n\s*const stored = getContributionPeriodRecord\(saleUsdcScope\);\n\s*\/\/[^\n]*\n\s*if \(stored\) saveContributionPeriodRecord\(saleUsdcScope, withUsdcNotContributed\(stored, raw\)\);\n\s*markSaleUsdcCounted\(saleUsdcScope, kept\.sentAtMs\);\n\s*\}, \[usdcFromSaleKey, saleUsdcScope\]\);/.test(hook),
      // That effect stands before the one that saves what the rail derived.
      hook.indexOf("markSaleUsdcCounted(saleUsdcScope, kept.sentAtMs);") > 0 && hook.indexOf("markSaleUsdcCounted(saleUsdcScope, kept.sentAtMs);") < hook.indexOf("saveDerivedContributionPeriodRecord(contributionScope, JSON.parse(periodRecordJson), derivedFrom);"),
    ];
    return ok.every(Boolean) || ok.join();
  });

  add("SU-6: THE PAXG GONE, THE USDC NOT YET UP (review, 2026-12-30) — the server reads PAXG (Token-2022) and USDC in two separate calls: read 1 after the sale shows the PAXG gone and the USDC as before, read 2 shows the USDC. Read 1 does not end it (before: \"spent meanwhile\", the sale done with, and read 2's rise was the contribution's USDC arriving); the rise of read 2 is the sale's, once; six minutes on it is still given up", () => {
    const opened = rec(rail(3100, null));
    const usdcPart = leg(opened, "usdc")?.usd ?? 0;
    if (!opened || !(usdcPart > 0)) return `the plan: ${legs(opened)}`;
    const brought = usdcPart + 5, after = 3100 + brought;
    const sale = saleUsdcFrom({ sentAtMs: NOW + 20_000, read: { usdcRaw: raw(3100), readAtMs: NOW }, paxgRawBefore: PAXG_BEFORE, paxgAmountRaw: PAXG_SOLD, expectedUsd: brought });
    if (!sale) return "no sale";
    noteSaleUsdc("SU6", sale);
    // The hook's own two steps on one finished read (SU-5 pins them): the record as it goes into the rail, and the sale counted once.
    const onRead = (record: ContributionPeriodRecord, usdcUsd: number, readAtMs: number, nowMs = readAtMs): { record: ContributionPeriodRecord; seen: string | null } => {
      const kept = getSaleUsdc("SU6");
      const seen = kept && !kept.counted ? saleUsdcSeen(kept, { usdcRaw: raw(usdcUsd), paxgRaw: PAXG_AFTER, readAtMs }, false, nowMs) : null;
      if (kept && seen != null) markSaleUsdcCounted("SU6", kept.sentAtMs);
      return { record: seen != null ? withUsdcNotContributed(record, seen) : record, seen };
    };
    try {
      // Read 1, 20 s after the sending: the PAXG is gone, the USDC is what it was.
      const one = onRead(opened, 3100, NOW + 40_000);
      if (one.seen !== null || one.record !== opened || getSaleUsdc("SU6")?.counted) return `read 1 ended it: ${one.seen} ${JSON.stringify(getSaleUsdc("SU6"))}`;
      const first = rec(rail(3100, one.record, { t: 40_000 }));
      if (first == null || first.status !== "pending" || first.legs.some((l) => l.completedBy === "usdc_arrived")) return `read 1: ${JSON.stringify(first?.legs)}`;
      // Read 2, a few seconds later: the USDC is there. The rise is the sale's, to the unit, and the plan does not take it for its USDC part.
      const two = onRead(first, after, NOW + 45_000);
      if (two.seen !== raw(brought) || two.record.baseline.walletUsdcRaw !== raw(after) || getSaleUsdc("SU6")?.counted !== true) return `read 2: ${two.seen} ${two.record.baseline.walletUsdcRaw}`;
      const now = rec(rail(after, two.record, { t: 45_000 }));
      if (now == null || now.status !== "pending" || now.legs.some((l) => l.completedBy === "usdc_arrived")) return `still arrived: ${JSON.stringify(now?.legs)}`;
      // Once: a third read moves nothing more.
      if (onRead(now, after, NOW + 50_000).seen !== null) return "counted twice";
      // The USDC never shows (it really was spent meanwhile): looked for on every read, and given up six minutes after the sending.
      noteSaleUsdc("SU6", sale);
      const end = sale.sentAtMs + 2 * SOL_SWAP_CONFIRM_WINDOW_MS;
      const waits = [onRead(opened, 3100, NOW + 40_000).seen, onRead(opened, 3150, NOW + 90_000).seen, onRead(opened, 3100, end - 2_000, end - 1).seen].map((v) => v ?? "-").join();
      const over = onRead(opened, 3100, end + 1_000, end);
      return (waits === "-,-,-" && over.seen === "0" && over.record === opened && getSaleUsdc("SU6")?.counted === true) || `the six minutes: ${waits} ${over.seen}`;
    } finally { noteSaleUsdc("SU6", null); }
  });

  add("SU-7: A PLAN SOL PURCHASE THAT LANDS AFTER THE SALE'S USDC WAS SET APART (review, 2026-12-30) — $3,100 of USDC, a $100 SOL purchase sent, then a PAXG sale's $449.10 counted ($3,549.10), then SOL lands ($3,449.10): its spend is measured from the record's own balance for that purchase, $3,549.10, not from the $3,100 kept at the sending (before: the spend was never seen, the month opened $100 too high and $100 stayed spoken for); so with its review closed and with it open; the copy stands in when the record no longer holds the purchase", () => {
    const opened = rec(rail(3100, null));
    if (!opened || leg(opened, "sol") == null) return `the plan: ${legs(opened)}`;
    const tx = { signature: "su7", lastValidBlockHeight: 1 };
    /** The purchase sent from $3,100, then the hook's own write when the sale's USDC shows (SU-5 pins it). */
    const start = (scope: string, sale = true) => {
      resetContributionPeriodRecords(null); forgetSolPurchasesSent(scope);
      saveContributionPeriodRecord(scope, opened);
      noteSolPurchaseSent(scope, tx, { walletUsdcRawBefore: raw(3100), usd: 100 }, NOW + 5_000);
      const stored = getContributionPeriodRecord(scope);
      if (sale && stored) saveContributionPeriodRecord(scope, withUsdcNotContributed(stored, raw(449.1)));
      return getContributionPeriodRecord(scope);
    };
    /** After the wallet read that shows all of it: $3,100 + $449.10 - $100. */
    const end = (scope: string) => {
      const landed = getContributionPeriodRecord(scope);
      const read = landed ? detectLegCompletions(landed, { walletUsdcRaw: raw(3449.1), manualBtc: null, manualEth: null }, NOW + 60_000, { readAtMs: NOW + 60_000 }) : null;
      return [leg(landed, "sol")?.completedBy, leg(landed, "sol")?.executedUsd, landed?.pendingSwapSpend?.walletUsdcRawBefore, read?.baseline.walletUsdcRaw, pendingSwapSpendUsd(read), getSolPurchasesSent(scope).length].join();
    };
    const want = ["in_app_swap", 100, raw(3549.1), raw(3449.1), 0, 0].join();
    try {
      const raised = start("SU7a");
      if (raised?.baseline.walletUsdcRaw !== raw(3549.1) || raised.solSwapAttempt?.walletUsdcRawBefore !== raw(3549.1) || getSolPurchasesSent("SU7a")[0]?.walletUsdcRawBefore !== raw(3100)) return `set apart: ${raised?.baseline.walletUsdcRaw} ${raised?.solSwapAttempt?.walletUsdcRawBefore}`;
      // Its review closed: the chain's answer, heard by the watch.
      endSolPurchase("SU7a", "su7", "landed");
      const closed = end("SU7a");
      // Its review open: the host's own three steps when it hears "landed" (pinned below).
      start("SU7b");
      recordSolPurchaseLanded("SU7b", "su7"); recordSolBoughtInApp("SU7b", raw(3100), 100); endSolPurchase("SU7b", "su7", "landed");
      const open = end("SU7b");
      if (closed !== want || open !== want) return `closed ${closed}\n      open   ${open}\n      want   ${want}`;
      // No sale in between: from the balance at the sending, as before. A signature that is not followed: nothing.
      start("SU7c", false); recordSolPurchaseLanded("SU7c", "other");
      const untouched = leg(getContributionPeriodRecord("SU7c"), "sol")?.completedBy == null;
      endSolPurchase("SU7c", "su7", "landed");
      const plain = getContributionPeriodRecord("SU7c")?.pendingSwapSpend?.walletUsdcRawBefore === raw(3100);
      // The record no longer holds the purchase (the balance rule let it go): the copy kept at the sending stands in.
      const held = start("SU7d");
      if (held) saveContributionPeriodRecord("SU7d", detectLegCompletions(held, { walletUsdcRaw: raw(9000), manualBtc: null, manualEth: null }, NOW + 900_000, { readAtMs: NOW + 900_000 }));
      const letGo = getContributionPeriodRecord("SU7d")?.solSwapAttempt == null;
      endSolPurchase("SU7d", "su7", "landed");
      const copy = getContributionPeriodRecord("SU7d")?.pendingSwapSpend?.walletUsdcRawBefore === raw(3100) && leg(getContributionPeriodRecord("SU7d"), "sol")?.completedBy === "in_app_swap";
      if (!(untouched && plain && letGo && copy)) return [untouched, plain, letGo, copy].join();
    } finally { ["SU7a", "SU7b", "SU7c", "SU7d"].forEach(forgetSolPurchasesSent); resetContributionPeriodRecords(null); }
    const host = code("src/components/RealWalletSuggestionsRail.tsx"), sent = code("src/suggestions/solPurchaseSent.ts");
    // The host: from the record first, then its own record of it (which stands for a purchase that is not followed), then no longer followed.
    return (/if \(progress === "landed" && solSentRef\.current\?\.step === dcaStep\) solSentRef\.current\.signatures\.forEach\(\(s\) => recordSolPurchaseLanded\(dcaStep\.periodScope, s\)\);\n\s*if \(progress === "landed"\) \{\n\s*recordSolBoughtInApp\(dcaStep\.periodScope, dcaStep\.walletUsdcRaw, spentUsd\);/.test(host)
      && /if \(end === "landed"\) landed\(scope, mine\);/.test(sent)
      && /recordSolBoughtInApp\(scope, usdcBeforeOf\(scope, mine\), mine\.usd\);/.test(sent) && !/recordSolBoughtInApp\(scope, mine\.walletUsdcRawBefore/.test(sent)) || "the wiring";
  });

  add("SU-8: THE OWNER'S RECORD OF THIS RULE (2026-12-30) — what he was told, word for word, and what he answered; what was built; the three rules the builder chose are listed as not yet approved, and they are the rules the code follows; what is not covered is said", () => {
    const r = SALE_USDC_NOT_CONTRIBUTED_RECORD;
    if (r.id !== "sale_usdc_not_contributed_v1" || r.decidedAt !== "2026-12-30" || r.decidedByRole !== "ws_product_owner") return "the entry";
    if (r.toldToOwner !== "USDC from a PAXG sale can count as that month's contribution. The plan may think you added money when you only sold gold." || r.ownerWords !== "let's fix everything then commit and push") return "his words";
    if (!/saleUsdc\.ts/.test(r.built) || !/withUsdcNotContributed/.test(r.built) || !/its OWN PAXG sale/.test(r.built)) return "what was built";
    const [more, minutes, tolerance] = r.proposedNeedsOwnerApproval;
    if (r.proposedNeedsOwnerApproval.length !== 3 || !/only the expected amount is the sale's/.test(more) || !/six minutes/.test(minutes) || !/2 × the 3-minute/.test(minutes) || !/2% of the app's own price for the PAXG sold/.test(tolerance)) return "the three rules";
    if (r.notCovered.length !== 2 || !/Rebalance's own sale of SOL for USDC/.test(r.notCovered[0]) || !/withdrawal from Kamino/.test(r.notCovered[0]) || !/Another device does not hear of the sale/.test(r.notCovered[1])) return "what is not covered";
    // The three rules, as the code has them.
    const sale = saleFrom(3500, NOW);
    if (!sale || SOL_SWAP_CONFIRM_WINDOW_MS !== 180_000) return "the window";
    const seen = (usdcUsd: number, nowMs: number) => saleUsdcSeen(sale, { usdcRaw: raw(usdcUsd), paxgRaw: PAXG_AFTER, readAtMs: NOW + 40_000 }, false, nowMs);
    const got = [seen(3500 + 450 + 300, NOW + 60_000), seen(3949.1, sale.sentAtMs + 360_000 - 1), seen(3949.1, sale.sentAtMs + 360_000), seen(3500 + 441, NOW + 60_000), seen(3500 + 440.99, NOW + 60_000), seen(3500 + 459, NOW + 60_000), seen(3500 + 459.01, NOW + 60_000)].map((v) => v ?? "-").join();
    const want = [raw(450), raw(449.1), "0", raw(441), "-", raw(459), raw(450)].join();
    return got === want || `${got}\n      want ${want}`;
  });
  return checks;
}
