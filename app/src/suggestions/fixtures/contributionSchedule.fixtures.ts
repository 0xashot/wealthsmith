/**
 * contributionSchedule.fixtures — DCA eligibility and scheduling (Ashot, 2026-12-07). Held here:
 *
 *   CSH-1  the schedule is the calendar's: monthly the 1st, quarterly the 1st of Jan/Apr/Jul/Oct, weekly every Monday,
 *          biweekly every second Monday; "occasional" has none;
 *   CSH-2  one contribution's amount follows the frequency (the monthly goal spread over the year's contributions);
 *   CSH-3  the five conditions, each named when it fails;
 *   CSH-4  what completes each asset: USDC arrived, BTC / ETH added by hand, SOL only by the in-app swap;
 *   CSH-5  the period is a record: recalculating (even with a changed portfolio) returns the same amounts, no new set;
 *   CSH-6  the schedule ignores WHEN a contribution was completed: Dec 1's, completed Dec 7, is followed by Jan 1's;
 *          a period never completed lapses — amounts do not stack;
 *   CSH-7  through the rail: frequency from the profile (weekly amount and wording), no card when a condition fails;
 *   CSH-8  without a schedule (Demo, review surfaces) the rail is exactly as before.
 */
import type { FixtureCheck } from "./fixtureCheck";
import {
  BIWEEKLY_ANCHOR_MS, assessDcaEligibility, contributionAmountPerPeriodUsd, contributionPeriodAt, detectLegCompletions, markLegCompleted,
  openContributionPeriod, openLegs, periodCompleted, recordForPeriod, type ContributionPeriodBaseline, type ContributionPeriodRecord,
} from "../contributionSchedule";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";

const at = (iso: string) => Date.parse(iso);
const day = (ms: number | undefined) => (ms == null ? "" : new Date(ms).toISOString().slice(0, 10));
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const manual = (sym: string, amount: number, price: number) => ({ id: `manual-${sym}`, source: "wallet", type: "token", symbol: sym, name: sym, amount: String(amount), uiAmount: amount, decimals: 8, priceUsd: price, valueUsd: amount * price, detection: "manual_entry" }) as unknown as WalletPosition;

/** The rail for a wallet, at a moment, with the host's stored record. */
function rail(opts: { positions: WalletPosition[]; external?: WalletPosition[]; goal?: SavedGoal; now?: string; record?: ContributionPeriodRecord | null; scheduled?: boolean }) {
  const nowMs = at(opts.now ?? "2026-12-07T10:00:00Z");
  return deriveRailSuggestions({
    positions: opts.positions, pricedAsOf: nowMs, goal: opts.goal ?? DEMO_GOAL, dataMode: "demo_fixture",
    ...(opts.external?.length ? { externalMeasurementPositions: opts.external } : {}),
    marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    ...(opts.scheduled === false ? {} : { contributionSchedule: { nowMs, record: opts.record ?? null } }),
  });
}
/** What the DCA card still asks for: its open asset rows, "BTC $449 | SOL $336 | USDC $215" ("" when there is no card). */
const dca = (r: ReturnType<typeof rail>) => r.cards.filter((c) => c.type === "dca_buy").flatMap((c) => (c.allocationRows ?? []).filter((row) => !row.done).map((row) => `${row.symbol} ${row.amountText}`)).sort().join(" | ");

export function runContributionScheduleFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  add("CSH-1: the schedule is the calendar's — monthly the 1st, quarterly Jan/Apr/Jul/Oct 1, weekly Mondays, biweekly every second Monday; occasional has none", (() => {
    const p = (f: string, iso: string) => { const x = contributionPeriodAt(f, at(iso)); return x ? `${x.periodId}>${day(x.nextDueAtMs)}` : "none"; };
    return p("monthly", "2026-12-07T10:00:00Z") === "monthly:2026-12-01>2027-01-01" && p("monthly", "2026-12-01T00:00:00Z") === "monthly:2026-12-01>2027-01-01" &&
      p("monthly", "2026-11-30T23:59:59Z") === "monthly:2026-11-01>2026-12-01" &&
      p("quarterly", "2026-12-07T10:00:00Z") === "quarterly:2026-10-01>2027-01-01" && p("quarterly", "2027-02-14T00:00:00Z") === "quarterly:2027-01-01>2027-04-01" &&
      // 2026-12-07 is a Monday; the Sunday before belongs to the week of Nov 30.
      p("weekly", "2026-12-07T00:00:00Z") === "weekly:2026-12-07>2026-12-14" && p("weekly", "2026-12-06T23:00:00Z") === "weekly:2026-11-30>2026-12-07" &&
      new Date(BIWEEKLY_ANCHOR_MS).getUTCDay() === 1 &&
      p("biweekly", "2026-01-05T00:00:00Z") === "biweekly:2026-01-05>2026-01-19" && p("biweekly", "2026-01-18T23:00:00Z") === "biweekly:2026-01-05>2026-01-19" &&
      p("biweekly", "2026-12-07T10:00:00Z") === "biweekly:2026-12-07>2026-12-21" && p("biweekly", "2025-12-30T00:00:00Z") === "biweekly:2025-12-22>2026-01-05" &&
      p("occasional", "2026-12-07T10:00:00Z") === "none" && p("", "2026-12-07T10:00:00Z") === "none" && p("daily", "2026-12-07T10:00:00Z") === "none" &&
      contributionPeriodAt("monthly", Number.NaN) === null;
  })(), "calendar");

  add("CSH-2: one contribution's amount — the monthly goal spread over the year's contributions (52 / 26 / 12 / 4), to the cent", (() =>
    contributionAmountPerPeriodUsd(1000, "monthly") === 1000 && contributionAmountPerPeriodUsd(1000, "quarterly") === 3000 &&
    contributionAmountPerPeriodUsd(1000, "weekly") === 230.77 && contributionAmountPerPeriodUsd(1000, "biweekly") === 461.54 &&
    contributionAmountPerPeriodUsd(1000, "occasional") === null && contributionAmountPerPeriodUsd(0, "monthly") === null &&
    contributionAmountPerPeriodUsd(null, "monthly") === null && contributionAmountPerPeriodUsd(1000, undefined) === null
  )(), "amount");

  const NOW = at("2026-12-07T10:00:00Z");
  const period = contributionPeriodAt("monthly", NOW)!;
  const baseline: ContributionPeriodBaseline = { walletUsdcRaw: "3800000000", manualBtc: "0.05", manualEth: null };
  const opened = openContributionPeriod({ period, contributionUsd: 1000, legs: [{ targetId: "btc", usd: 449 }, { targetId: "sol", usd: 336 }, { targetId: "usdc", usd: 215 }], baseline, nowMs: NOW });

  add("CSH-3: the five conditions, each on its own — every one that fails is named", (() => {
    const ok = { safetyBufferFullyFunded: true, monthlySavingGoalUsd: 1000, contributionFrequency: "monthly", nowMs: NOW, record: null as ContributionPeriodRecord | null };
    const b = (over: Partial<typeof ok>) => assessDcaEligibility({ ...ok, ...over }).blockers.join();
    const done = (["btc", "sol", "usdc"] as const).reduce((r, id) => markLegCompleted(r, id, id === "sol" ? "in_app_swap" : id === "usdc" ? "usdc_arrived" : "manual_entry", NOW), opened);
    const all = assessDcaEligibility({ safetyBufferFullyFunded: false, monthlySavingGoalUsd: null, contributionFrequency: "occasional", nowMs: NOW });
    return assessDcaEligibility(ok).actionable && assessDcaEligibility(ok).contributionUsd === 1000 && b({}) === "" &&
      b({ safetyBufferFullyFunded: false }) === "safety_buffer_not_fully_funded" && b({ monthlySavingGoalUsd: 0 }) === "no_contribution_amount" &&
      b({ contributionFrequency: "occasional" }) === "no_contribution_frequency" && b({ contributionFrequency: "" }) === "no_contribution_frequency" &&
      b({ record: done }) === "period_already_completed" &&
      // A period with something still to do is still actionable; a completed record of an EARLIER period does not count.
      b({ record: markLegCompleted(opened, "usdc", "usdc_arrived", NOW) }) === "" && b({ record: done, nowMs: at("2027-01-01T00:00:00Z") }) === "" &&
      !all.actionable && all.blockers.join() === "safety_buffer_not_fully_funded,no_contribution_amount,no_contribution_frequency";
  })(), "conditions");

  add("CSH-4: what completes each asset — USDC arrived, BTC / ETH added by hand, SOL only by the in-app swap; each once", (() => {
    const see = (now: Partial<ContributionPeriodBaseline>) => detectLegCompletions(opened, { ...baseline, ...now }, NOW + 1000);
    const done = (r: ContributionPeriodRecord) => r.legs.filter((l) => l.completedAtMs != null).map((l) => `${l.targetId}:${l.completedBy}`).join();
    const sold = markLegCompleted(opened, "sol", "in_app_swap", NOW + 5);
    return done(see({})) === "" && see({}) === opened &&
      // USDC: up by at least its $215 — one cent short is not arrived; a balance that fell is not either.
      done(see({ walletUsdcRaw: "4014990000" })) === "" && done(see({ walletUsdcRaw: "4015000000" })) === "usdc:usdc_arrived" && done(see({ walletUsdcRaw: "1000" })) === "" &&
      // BTC: the amount entered by hand went up. ETH was not part of this period.
      done(see({ manualBtc: "0.0501" })) === "btc:manual_entry" && done(see({ manualBtc: "0.05" })) === "" && done(see({ manualBtc: "0.04" })) === "" && done(see({ manualEth: "2" })) === "" &&
      // SOL: no balance completes it — only the swap does. Marking twice, or an asset not in the period, changes nothing.
      done(see({ walletUsdcRaw: "9000000000", manualBtc: "1" })) === "btc:manual_entry,usdc:usdc_arrived" &&
      done(sold) === "sol:in_app_swap" && markLegCompleted(sold, "sol", "in_app_swap", NOW + 9) === sold && markLegCompleted(opened, "eth", "manual_entry", NOW) === opened &&
      openLegs(sold).map((l) => l.targetId).join() === "btc,usdc" && !periodCompleted(sold) &&
      recordForPeriod(opened, period) === opened && recordForPeriod(opened, contributionPeriodAt("monthly", at("2027-01-02T00:00:00Z"))!) === null;
  })(), "completion");

  const wallet = [sol(3200), usdc(3800)];
  const btc = [manual("BTC", 3000 / 90000, 90000)];
  const first = rail({ positions: wallet, external: btc });
  const rec = first.contributionPeriod?.record ?? null;

  add("CSH-5: the period is a record — recalculating returns the same amounts and no new set; UNTIL THE USER ACTS it follows the plan as it is now, and from the first action (or once USDC has arrived) its amounts are fixed", (() => {
    if (!rec || first.contributionPeriod?.changed !== true) return false;
    const again = rail({ positions: wallet, external: btc, record: rec });
    const legsOf = (r: ReturnType<typeof rail>) => (r.contributionPeriod?.record?.legs ?? []).map((l) => `${l.targetId}:${l.usd}`).join();
    // A different portfolio a day later (SOL up 40%): a fresh split gives other amounts.
    const day2 = "2026-12-08T09:00:00Z";
    const unrecorded = rail({ positions: [sol(4480), usdc(3800)], external: btc, now: day2 });
    // AMENDED 2026-12-08 — nothing done yet: the period follows today's plan (it is split again), so it can never
    // say the opposite of a Rebalance card calculated on the same read. (Before: it kept the amounts it opened with.)
    const moved = rail({ positions: [sol(4480), usdc(3800)], external: btc, record: rec, now: day2 });
    // A small move (SOL up 1%) is not a new plan: the amounts stand and nothing is written.
    const ticked = rail({ positions: [sol(3232), usdc(3800)], external: btc, record: rec, now: day2 });
    // The user has acted — SOL bought in the app: the same move no longer changes the other amounts.
    const solUsd = rec.legs.find((l) => l.targetId === "sol")?.usd ?? 0;
    const acted = markLegCompleted(rec, "sol", "in_app_swap", at(day2));
    const fixed = rail({ positions: [sol(4480 + solUsd), usdc(3800 - solUsd)], external: btc, record: acted, now: day2 });
    // The contribution has started to arrive (wallet USDC up by $500): that is acting too — the split stands.
    const arrived = rail({ positions: [sol(4480), usdc(4300)], external: btc, record: rec, now: day2 });
    const usdOf = (r: ReturnType<typeof rail>, id: string) => r.contributionPeriod?.record?.legs.find((l) => l.targetId === id)?.usd;
    const recUsd = (id: string) => rec.legs.find((l) => l.targetId === id)?.usd;
    return rec.periodId === "monthly:2026-12-01" && rec.contributionUsd === 1000 && rec.legs.reduce((s, l) => s + l.usd, 0) === 1000 &&
      rec.baseline.walletUsdcRaw === "3800000000" && rec.legs.map((l) => l.targetId).sort().join() === "btc,sol,usdc" &&
      dca(first) !== "" && dca(again) === dca(first) && again.contributionPeriod?.changed === false &&
      dca(unrecorded) !== dca(first) &&
      dca(moved) === dca(unrecorded) && moved.contributionPeriod?.changed === true && legsOf(moved) === legsOf(unrecorded) &&
      dca(ticked) === dca(first) && ticked.contributionPeriod?.changed === false &&
      usdOf(fixed, "btc") === recUsd("btc") && usdOf(fixed, "usdc") === recUsd("usdc") && usdOf(fixed, "sol") === recUsd("sol") &&
      usdOf(arrived, "btc") === recUsd("btc") && usdOf(arrived, "sol") === recUsd("sol") && usdOf(arrived, "usdc") === recUsd("usdc");
  })(), "record");

  add("CSH-6: the schedule ignores when a contribution was completed — Dec 1's, completed Dec 7, is followed by Jan 1's; a missed period lapses", (() => {
    if (!rec) return false;
    // Dec 7: the USDC arrives and BTC is entered (seen by the rail); the SOL swap lands (reported by the host).
    const seen = rail({ positions: [sol(3200), usdc(3800 + 215)], external: [manual("BTC", 3000 / 90000 + 0.005, 90000)], record: rec });
    const afterWallet = seen.contributionPeriod?.record;
    if (!afterWallet) return false;
    const onlySol = dca(seen);
    const completed = markLegCompleted(afterWallet, "sol", "in_app_swap", at("2026-12-07T11:00:00Z"));
    const restOfDecember = rail({ positions: [sol(3536), usdc(3800)], external: btc, record: completed, now: "2026-12-20T10:00:00Z" });
    const january = rail({ positions: [sol(3536), usdc(3800)], external: btc, record: completed, now: "2027-01-01T00:00:01Z" });
    // Never completed in December at all: January shows ONE contribution, not two.
    const lapsed = rail({ positions: wallet, external: btc, record: rec, now: "2027-01-03T10:00:00Z" });
    const janRecord = january.contributionPeriod?.record;
    return /SOL/.test(onlySol) && !/USDC|BTC/.test(onlySol) && seen.contributionPeriod?.changed === true &&
      periodCompleted(completed) && dca(restOfDecember) === "" && restOfDecember.contributionPeriod?.blockers.join() === "period_already_completed" &&
      dca(january) !== "" && janRecord?.periodId === "monthly:2027-01-01" && day(janRecord?.dueAtMs) === "2027-01-01" && day(janRecord?.nextDueAtMs) === "2027-02-01" &&
      janRecord?.contributionUsd === 1000 && lapsed.contributionPeriod?.record?.periodId === "monthly:2027-01-01" && lapsed.contributionPeriod?.record?.contributionUsd === 1000;
  })(), "independent of completion");

  add("CSH-7: through the rail — the profile's frequency sets the amount and the words; no card when a condition fails, and the reason is named", (() => {
    const weekly = rail({ positions: wallet, external: btc, goal: { ...DEMO_GOAL, contribution_frequency: "weekly" } });
    const quarterly = rail({ positions: wallet, external: btc, goal: { ...DEMO_GOAL, contribution_frequency: "quarterly" } });
    const occasional = rail({ positions: wallet, external: btc, goal: { ...DEMO_GOAL, contribution_frequency: "occasional" } });
    const noAmount = rail({ positions: wallet, external: btc, goal: { ...DEMO_GOAL, monthly_saving_goal: null } });
    // A wallet whose Safety Buffer is not funded (expenses $1,000 → $3,000 needed; $500 held).
    const noBuffer = rail({ positions: [sol(3200), usdc(500)], external: btc });
    const wCard = weekly.cards.find((c) => c.type === "dca_buy");
    return weekly.contributionPeriod?.record?.contributionUsd === 230.77 && weekly.contributionPeriod?.record?.periodId === "weekly:2026-12-07" &&
      !!wCard && wCard.title === "Your Weekly Investment" && /^Split your \$230\.77 weekly contribution as shown below to move your portfolio toward your target allocation\.$/.test(wCard.description) &&
      Math.round((weekly.contributionPeriod?.record?.legs.reduce((s, l) => s + l.usd, 0) ?? 0) * 100) === 23077 &&
      quarterly.contributionPeriod?.record?.contributionUsd === 3000 && quarterly.contributionPeriod?.record?.periodId === "quarterly:2026-10-01" &&
      // AMENDED 2026-12-08 (occasional contributors — OCC-1): an occasional plan with an amount in the goal now gets
      // the contribution of that amount (no schedule: its id is the moment it was opened), and nothing blocks it.
      dca(occasional) !== "" && occasional.contributionPeriod?.record?.frequency === "occasional" && occasional.contributionPeriod.record.contributionUsd === 1000 && occasional.contributionPeriod.blockers.length === 0 &&
      dca(noAmount) === "" && noAmount.contributionPeriod?.blockers.join() === "no_contribution_amount" &&
      dca(noBuffer) === "" && noBuffer.contributionPeriod?.record === null && (noBuffer.contributionPeriod?.blockers ?? []).includes("safety_buffer_not_fully_funded");
  })(), "rail conditions");

  add("CSH-8: without a schedule (Demo, review surfaces) the rail is as before — the split for monthly plans only, no period in its answer", (() => {
    const legacy = rail({ positions: wallet, external: btc, scheduled: false });
    const legacyWeekly = rail({ positions: wallet, external: btc, goal: { ...DEMO_GOAL, contribution_frequency: "weekly" }, scheduled: false });
    // Same amounts as the scheduled split. (With a schedule this wallet's USDC part is already held — it has the
    // USDC above its buffer — so the scheduled rail shows no USDC card; without a record nothing can be "done".)
    const amount = (r: ReturnType<typeof rail>, symbol: string) => r.cards.find((c) => c.type === "dca_buy")?.allocationRows?.find((row) => row.symbol === symbol)?.amountText;
    return legacy.contributionPeriod === undefined && legacy.cards.filter((c) => c.type === "dca_buy").length === 1 && dca(legacy).split(" | ").length === 3 &&
      amount(legacy, "BTC") === amount(first, "BTC") && amount(legacy, "SOL") === amount(first, "SOL") && amount(legacy, "BTC") !== undefined &&
      legacyWeekly.contributionPeriod === undefined && !legacyWeekly.cards.some((c) => c.type === "dca_buy" && c.allocationRows != null);
  })(), "no schedule");
  add("CSH-9: with a schedule, the older single-asset DCA never steps in — a completed period shows NO DCA card of any kind", (() => {
    if (!rec) return false;
    const done = (["btc", "sol", "usdc"] as const).reduce((r, id) => markLegCompleted(r, id, id === "sol" ? "in_app_swap" : id === "usdc" ? "usdc_arrived" : "manual_entry", at("2026-12-07T11:00:00Z")), rec);
    const after = rail({ positions: [sol(3536), usdc(3800)], external: btc, record: done, now: "2026-12-20T10:00:00Z" });
    const occasional = rail({ positions: wallet, external: btc, goal: { ...DEMO_GOAL, contribution_frequency: "occasional" } });
    // AMENDED 2026-12-08: an occasional plan has its own contribution card now (OCC-1) — one, and never the older
    // single-asset DCA either.
    return !after.cards.some((c) => c.type === "dca_buy") && occasional.cards.filter((c) => c.type === "dca_buy").length === 1 && occasional.cards.find((c) => c.type === "dca_buy")?.allocationRows != null;
  })(), "no stand-in");

  return checks;
}
