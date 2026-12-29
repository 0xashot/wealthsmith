/**
 * kaminoLiveRate.fixtures — the Kamino USDC rate under the method Ashot approved on 2026-11-30:
 * what the reserve ACTUALLY PAID, measured on chain, shown only when it agrees with Kamino's published
 * figure. Held here:
 *
 *   KLR-1  the measurement: exchange-rate growth between two reads, and which reads may be compared;
 *   KLR-2  the agreement rule, applied by the app — neither number is trusted alone;
 *   KLR-3  the snapshot the deposit card is gated on: fresh, stale, no rate, wrong reserve;
 *   KLR-4  the server's state read: reward streams, the rate curve, and the published figure;
 *   KLR-5  the service: no rate from one read, a rate after three minutes, nothing kept after a failure;
 *   KLR-6  transport and the shared store: checked field by field, dated in SERVER time;
 *   KLR-7  nothing on this path computes a rate from the SDK, a slot duration or the browser.
 *
 * The reserve state is a real capture (realKaminoUsdcRead). The rates are the mainnet measurements of
 * 2026-11-30: 4.081% APR / 4.166% APY supply and 5.629% / 5.790% borrow over 249 seconds, against a
 * published 4.166%; the SDK's figure the same hour was 10.00%.
 */
import { LEND_NO_RATE_DESCRIPTION } from "../../state/approvedCopy";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  KLEND_DIRECT_USDC_IDENTITY, KLEND_REALIZED_RATE_CALCULATION_VERSION, REALIZED_RATE_AGREEMENT_TOLERANCE, REALIZED_RATE_MAX_SLOT_AGE,
  REALIZED_RATE_MAX_WINDOW_SECONDS, REALIZED_RATE_MIN_WINDOW_SECONDS, assessRealizedRate, buildKlendDirectUsdcMarketSnapshot, toRuntimeMarketInput,
  type KlendDirectUsdcRawRead, type KlendRealizedRate,
} from "../klendDirectUsdcMarketData";
import {
  KAMINO_PUBLISHED_RATES_URL, KAMINO_SAMPLE_INTERVAL_MS, borrowRateCurveWellFormed, fetchKaminoPublishedSupplyApyPct, keepSamples, pickBaselineSample,
  realizedRatesBetween, rewardStreamsExhausted, withRealizedRate, type KaminoReserveSample, type KaminoUsdcStateRead,
} from "../../server/marketData/kaminoUsdcReserveRead";
import { createMarketDataService, type KaminoUsdcSource, type MarketDataRpc } from "../../server/marketData/marketDataService";
import { parseMarketData, readKaminoUsdcRawRead } from "../marketData/marketDataContracts";
import { MARKET_DATA_POLL_MS, createMarketDataStore, serverTimeNow } from "../marketData/marketDataStore";
import { freshSnapshotOrNull, klendMarketHookStateFrom } from "../useKlendDirectUsdcMarketSnapshot";
import { SANITY_RANGE_MS, SLOT_ESTIMATOR_REFUSES_CURRENT_NETWORK_ON_PURPOSE } from "../solanaSlotDurationEstimator";
import { REAL_KAMINO_USDC_RAW_READ as RAW, REAL_KAMINO_USDC_SAMPLE as S } from "./realKaminoUsdcRead";
import { KAMINO_DEPOSIT_CARD_ID, buildKaminoCardWalkthroughRail } from "../../pages/lendWalkthroughFixtures";
import { WALKTHROUGH_LEND_DEPOSIT_CARD } from "../../pages/lendWalkthroughTransactions";
import { WALKTHROUGH_KAMINO_MARKET_READ, WALKTHROUGH_KAMINO_MARKET_READ_SLOT } from "../../pages/kaminoWalkthroughMarketRead";
import { deriveDirectLendingDepositCapital, deriveDirectLendingExcessUsd } from "../directUsdcLendingRailInputs";
import { BUFFER_SHARE_AMENDMENT_RECORD, BUFFER_SHARE_AMENDMENT_VALIDATION, getEffectiveBufferSharePct } from "../directUsdcLendingBufferShareAmendment";
import { BUFFER_FULL_AMENDMENT_RECORD, BUFFER_FULL_AMENDMENT_VALIDATION, getEffectiveKaminoDirectBufferSharePct } from "../directUsdcLendingBufferFullAmendment";
import { DIRECT_USDC_LENDING_PRODUCT_DECISION, DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH } from "../directUsdcLendingProductDecision";
import { DIRECT_USDC_LENDING_REQUIREMENTS } from "../directUsdcLendingEligibilityPolicy";
import { buildLendDepositReview } from "../lendExecution/lendReviewModels";
import type { FixtureCheck } from "./fixtureCheck";

const near = (a: number | null | undefined, b: number, tolerance: number): boolean => typeof a === "number" && Math.abs(a - b) <= tolerance;
const YEAR = 365 * 86_400;
const E18 = 10n ** 18n;
const scale = (v: string, growth: number): string => ((BigInt(v) * (E18 + BigInt(Math.round(growth * 1e18)))) / E18).toString();
/** The same reserve `seconds` later, having accrued at the given yearly rates. */
const later = (from: KaminoReserveSample, seconds: number, slots: number, supplyApr = 0.04081, borrowApr = 0.05629): KaminoReserveSample => ({
  slot: from.slot + slots,
  unixSeconds: from.unixSeconds + seconds,
  totalSupplySf: scale(from.totalSupplySf, (supplyApr * seconds) / YEAR),
  cTokenSupply: from.cTokenSupply,
  cumulativeBorrowRate: scale(from.cumulativeBorrowRate, (borrowApr * seconds) / YEAR),
});
const OBSERVED = Date.parse(RAW.observedAt as string);
const iso = (ms: number) => new Date(ms).toISOString();
/** A measurement ending at the captured read's own last-update slot. */
const rate = (over: Partial<KlendRealizedRate> = {}): KlendRealizedRate => ({ supplyApyPct: 4.179, publishedSupplyApyPct: 4.179, windowSeconds: 189, fromSlot: S.slot - 880, toSlot: S.slot, ...over });
const withRate = (r: KlendRealizedRate | null, over: Partial<KlendDirectUsdcRawRead> = {}): KlendDirectUsdcRawRead => ({ ...RAW, ...over, realizedRate: r });
const flush = () => new Promise((r) => setTimeout(r, 0));

export async function runKaminoLiveRateFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const code = (p: string) => readFileSync(join(root, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  add("KLR-1: the rate is what the reserve actually paid — exchange-rate growth between two reads — and only reads a sensible time apart are compared", (() => {
    const b = later(S, 249, 1160);
    const m = realizedRatesBetween(S, b);
    // Deposits and withdrawals change supply and receipt tokens together; they are not yield.
    const withDeposits = realizedRatesBetween(S, { ...b, totalSupplySf: (BigInt(b.totalSupplySf) * 3n / 2n).toString(), cTokenSupply: (BigInt(b.cTokenSupply) * 3n / 2n).toString() });
    const history = [later(S, -1000, -4600), later(S, -700, -3200), later(S, -400, -1800), later(S, -100, -460), later(S, -30, -140)];
    const kept = keepSamples(history, S);
    return m !== null && near(m.supplyApyPct, 4.166, 0.002) && near(m.borrowApyPct, 5.790, 0.002) && m.windowSeconds === 249 && m.fromSlot === S.slot && m.toSlot === S.slot + 1160 &&
      withDeposits !== null && near(withDeposits.supplyApyPct, 4.166, 0.002) &&
      // Too short to trust (whole-second block times), too long to be "now", not later, or going backwards: no figure.
      realizedRatesBetween(S, later(S, 179, 830)) === null && realizedRatesBetween(S, later(S, 180, 838)) !== null &&
      realizedRatesBetween(S, later(S, 900, 4190)) !== null && realizedRatesBetween(S, later(S, 901, 4195)) === null &&
      realizedRatesBetween(S, { ...later(S, 249, 1160), slot: S.slot }) === null && realizedRatesBetween(later(S, 249, 1160), S) === null &&
      realizedRatesBetween(S, later(S, 249, 1160, -0.02)) === null &&
      realizedRatesBetween(S, { ...b, totalSupplySf: "not a number" }) === null && realizedRatesBetween(S, { ...b, cTokenSupply: "0" }) === null &&
      REALIZED_RATE_MIN_WINDOW_SECONDS === 180 && REALIZED_RATE_MAX_WINDOW_SECONDS === 900 && KAMINO_SAMPLE_INTERVAL_MS === 30_000 &&
      // The baseline is the OLDEST read that still makes a usable window; reads too old to ever be one are dropped.
      pickBaselineSample(history, S)?.unixSeconds === S.unixSeconds - 700 &&
      pickBaselineSample([later(S, -100, -460), later(S, -30, -140)], S) === null && pickBaselineSample([], S) === null &&
      kept.length === 5 && kept[0].unixSeconds === S.unixSeconds - 700 && kept[kept.length - 1] === S &&
      // The reserve was not updated between two reads: the newer one replaces nothing and adds nothing twice.
      keepSamples([S], { ...S }).length === 1;
  })(), "measurement");

  add("KLR-2: the measured rate is used only when it agrees with Kamino's published figure — the app decides, and neither number is trusted alone", (() => {
    const slot = RAW.reserveSourceSlot;
    const why = (r: KlendRealizedRate | null | undefined, at: number | undefined = slot) => { const a = assessRealizedRate(r, at); return a.ok ? `ok:${a.supplyApyPct}` : a.failure; };
    return why(rate()) === "ok:4.179" && REALIZED_RATE_AGREEMENT_TOLERANCE === 0.10 &&
      // A few minutes' average and the rate right now differ a little when utilization moves.
      why(rate({ supplyApyPct: 4.02 })) === "ok:4.02" && why(rate({ supplyApyPct: 4.55 })) === "ok:4.55" &&
      // Beyond 10% of the published figure there is NO rate. The retired SDK method's 10.00% is refused here…
      why(rate({ supplyApyPct: 10.0, publishedSupplyApyPct: 4.17 })) === "realized_rate_disagrees_with_published" &&
      // …and so is a published feed that has gone wrong while the measurement is right.
      why(rate({ supplyApyPct: 4.17, publishedSupplyApyPct: 10.0 })) === "realized_rate_disagrees_with_published" &&
      why(rate({ supplyApyPct: 3.7 })) === "realized_rate_disagrees_with_published" && why(rate({ supplyApyPct: 4.61 })) === "realized_rate_disagrees_with_published" &&
      why(null) === "realized_rate_unavailable" && why(undefined) === "realized_rate_unavailable" &&
      why(rate({ windowSeconds: 120 })) === "realized_rate_window_out_of_bounds" && why(rate({ windowSeconds: 1200 })) === "realized_rate_window_out_of_bounds" &&
      why(rate({ supplyApyPct: 80, publishedSupplyApyPct: 80 })) === "realized_rate_out_of_range" && why(rate({ supplyApyPct: 0, publishedSupplyApyPct: 0 })) === "realized_rate_out_of_range" &&
      why(rate({ supplyApyPct: Number.NaN })) === "realized_rate_malformed" && why(rate({ fromSlot: S.slot + 5 })) === "realized_rate_malformed" &&
      // The measurement must belong to the read it travels with: not from the future, not from long before it.
      assessRealizedRate(rate(), undefined).ok === false && why(rate({ toSlot: (slot ?? 0) + 1, fromSlot: S.slot - 880 })) === "realized_rate_not_current" &&
      why(rate({ toSlot: (slot ?? 0) - REALIZED_RATE_MAX_SLOT_AGE - 1, fromSlot: (slot ?? 0) - 5000 })) === "realized_rate_not_current" && REALIZED_RATE_MAX_SLOT_AGE === 750;
  })(), "agreement");

  add("KLR-3: the deposit card's gate gets a fresh rate only from a current, agreeing measurement on the exact reserve — and loses it after two minutes", (() => {
    const fresh = buildKlendDirectUsdcMarketSnapshot(withRate(rate()), OBSERVED + 30_000);
    const input = toRuntimeMarketInput(fresh);
    const old = buildKlendDirectUsdcMarketSnapshot(withRate(rate()), OBSERVED + 3 * 60_000);
    const noRate = buildKlendDirectUsdcMarketSnapshot(withRate(null), OBSERVED + 30_000);
    const disagree = buildKlendDirectUsdcMarketSnapshot(withRate(rate({ supplyApyPct: 10.0, publishedSupplyApyPct: 4.17 })), OBSERVED + 30_000);
    // A reward stream that is live, or that could not be read: "base only" is no longer the whole rate, so there is none.
    const rewards = buildKlendDirectUsdcMarketSnapshot(withRate(rate(), { apy: { ...RAW.apy, rewardStreamsResolved: false } }), OBSERVED + 30_000);
    const otherReserve = buildKlendDirectUsdcMarketSnapshot(withRate(rate(), { identity: { ...RAW.identity, reserveAddress: "AWnKJ9dsiHcoDCThxE5E93ikDTAXkApoNwrKM2tp9KFJ" } }), OBSERVED + 30_000);
    // A read with no rate FIELD at all is the retired SDK path — and the server never sends one (KLR-6).
    const { realizedRate: _dropped, ...legacy } = withRate(rate());
    void _dropped;
    const sdkPath = buildKlendDirectUsdcMarketSnapshot(legacy, OBSERVED + 30_000);
    return fresh.identityValid && fresh.overallFreshness === "fresh" && fresh.apy.totalApyPct === 4.179 && fresh.apy.baseSupplyApyPct === 4.179 && fresh.apy.freshness === "fresh" &&
      fresh.apy.rateAuthority === "realized_onchain_checked_against_published" && fresh.apy.calculationVersion === KLEND_REALIZED_RATE_CALCULATION_VERSION &&
      fresh.apy.measuredSlotDurationMs === null && fresh.apy.sourceSlot === S.slot && fresh.apy.invalidationReason === null &&
      fresh.capacity.freshness === "fresh" && (fresh.capacity.remainingCapacityTokenAmount ?? 0) > 800_000_000 && fresh.availability.depositsMechanicallyAllowed === true &&
      // What the card's gate sees: a fresh measured rate, and "slot duration" is not a question the measured method has.
      input.apy.measuredApyPct === 4.179 && input.apy.fresh === true && input.apy.slotDurationFresh === true && input.apy.reserveIdentityMatches === true && input.apy.rewardApyPct === 0 &&
      input.availability.depositsAvailable === true && input.capacity.fresh === true &&
      freshSnapshotOrNull({ state: "fresh", snapshot: fresh, observedAt: null, sourceSlot: null, freshness: "fresh", errorCategory: null, invalidationReason: null, refetch: () => undefined }) === fresh &&
      old.overallFreshness !== "fresh" && toRuntimeMarketInput(old).apy.fresh === false && toRuntimeMarketInput(old).apy.slotDurationFresh === false &&
      noRate.apy.totalApyPct === null && noRate.apy.freshness === "unresolved" && noRate.apy.invalidationReason === "realized_rate_unavailable" && noRate.overallFreshness === "unresolved" &&
      toRuntimeMarketInput(noRate).apy.measuredApyPct === null &&
      // The rest of the read is still judged on its own: capacity and availability do not need a rate.
      noRate.capacity.freshness === "fresh" && noRate.availability.depositsMechanicallyAllowed === true &&
      disagree.apy.totalApyPct === null && disagree.apy.baseSupplyApyPct === null && disagree.apy.invalidationReason === "realized_rate_disagrees_with_published" &&
      rewards.apy.totalApyPct === null && rewards.apy.baseSupplyApyPct === 4.179 && rewards.apy.invalidationReason === "reward_streams_unresolved" && rewards.overallFreshness === "unresolved" &&
      otherReserve.identityValid === false && otherReserve.apy.totalApyPct === null &&
      sdkPath.apy.rateAuthority === undefined && sdkPath.apy.calculationVersion !== KLEND_REALIZED_RATE_CALCULATION_VERSION &&
      // …and even there, with no measured slot duration, it is never fresh: no card.
      toRuntimeMarketInput(sdkPath).apy.fresh === false && sdkPath.overallFreshness !== "fresh";
  })(), "snapshot");

  {
    const stream = (mint: string, available: string, emissions: string[]) => ({ token: { mint }, rewardsAvailable: available, rewardScheduleCurve: { points: emissions.map((e) => ({ rewardPerTimeUnit: e })) } });
    const UNUSED = "11111111111111111111111111111111", BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    const dead = stream(BONK, "0", Array.from({ length: 20 }, () => "0"));
    const rows = (supplyApy: unknown, reserve: string = KLEND_DIRECT_USDC_IDENTITY.reserveAddress) => [{ reserve: "AWnKJ9dsiHcoDCThxE5E93ikDTAXkApoNwrKM2tp9KFJ", liquidityToken: "USDC", supplyApy: "0.1087" }, { reserve, liquidityToken: "USDC", supplyApy }];
    const asked: Array<{ url: string; method: string | undefined }> = [];
    // Typed without the browser's own request / response types: this suite also runs where they are not available.
    const respond = (status: number, body: unknown): typeof fetch => (async (url: unknown, init?: { method?: string }) => { asked.push({ url: String(url), method: init?.method }); return { ok: status >= 200 && status < 300, status, json: async () => body }; }) as unknown as typeof fetch;
    const published = await fetchKaminoPublishedSupplyApyPct(respond(200, rows("0.041559244759160396")));
    const otherOnly = await fetchKaminoPublishedSupplyApyPct(respond(200, rows("0.0416", "6pazpY4icuXZ5sb2jMWAqdG4TtbUoY1SJ45237Fjht9h")));
    const percentNotRatio = await fetchKaminoPublishedSupplyApyPct(respond(200, rows("4.16")));
    const zero = await fetchKaminoPublishedSupplyApyPct(respond(200, rows("0")));
    const down = await fetchKaminoPublishedSupplyApyPct(respond(503, {}));
    const garbage = await fetchKaminoPublishedSupplyApyPct(respond(200, { hello: "world" }));
    const offline = await fetchKaminoPublishedSupplyApyPct((async () => { throw new Error("offline"); }) as typeof fetch);
    const measured = realizedRatesBetween(S, later(S, 249, 1160));
    const filled = withRealizedRate(RAW, measured, 4.166);
    add("KLR-4: the state read calls a reward stream exhausted only when that is positively so, and the published figure is read for the exact reserve", (
      rewardStreamsExhausted([dead, stream(UNUSED, "0", [])]) === true && rewardStreamsExhausted([stream(UNUSED, "0", [])]) === true && rewardStreamsExhausted([]) === true &&
      // Inventory left, an emission scheduled anywhere, an unreadable schedule, or no answer at all: NOT exhausted.
      rewardStreamsExhausted([stream(BONK, "5000", Array.from({ length: 20 }, () => "0"))]) === false &&
      rewardStreamsExhausted([stream(BONK, "0", ["0", "0", "12", "0"])]) === false &&
      rewardStreamsExhausted([stream(BONK, "0", [])]) === false && rewardStreamsExhausted([{ token: { mint: BONK } }]) === false &&
      rewardStreamsExhausted([dead, stream(BONK, "1", ["0"])]) === false && rewardStreamsExhausted(null) === false && rewardStreamsExhausted(undefined) === false &&
      borrowRateCurveWellFormed([{ utilizationRateBps: 0, borrowRateBps: 1 }, { utilizationRateBps: 8000, borrowRateBps: 500 }, { utilizationRateBps: 10000, borrowRateBps: 9000 }]) === true &&
      borrowRateCurveWellFormed([{ utilizationRateBps: 0, borrowRateBps: 1 }, { utilizationRateBps: 9000, borrowRateBps: 500 }]) === false &&
      borrowRateCurveWellFormed([{ utilizationRateBps: 0, borrowRateBps: 900 }, { utilizationRateBps: 10000, borrowRateBps: 500 }]) === false &&
      borrowRateCurveWellFormed([{ utilizationRateBps: 10, borrowRateBps: 1 }, { utilizationRateBps: 10000, borrowRateBps: 500 }]) === false &&
      borrowRateCurveWellFormed([]) === false && borrowRateCurveWellFormed(null) === false &&
      // The real capture: curve well formed, farm bound, its one stream exhausted, nothing gating deposits.
      RAW.apy.rateCurveWellFormed === true && RAW.apy.supplierFarmBound === true && RAW.apy.rewardStreamsResolved === true && RAW.realizedRate === null &&
      RAW.identity.reserveAddress === KLEND_DIRECT_USDC_IDENTITY.reserveAddress && RAW.availability.reserveStatus === 0 && RAW.availability.marketEmergencyMode === 0 &&
      near(published, 4.156, 0.001) && asked[0].url === KAMINO_PUBLISHED_RATES_URL && asked[0].method === "GET" &&
      KAMINO_PUBLISHED_RATES_URL.includes(KLEND_DIRECT_USDC_IDENTITY.marketAddress) &&
      otherOnly === null && percentNotRatio === null && zero === null && down === null && garbage === null && offline === null &&
      // Both numbers travel; with either missing there is no rate and the ratio fields stay empty.
      near(filled.realizedRate?.supplyApyPct, 4.166, 0.002) && filled.realizedRate?.publishedSupplyApyPct === 4.166 && filled.realizedRate?.windowSeconds === 249 &&
      near(filled.apy.supplyApyRatio * 100, 4.166, 0.002) && near(filled.apy.supplyAprRatio * 100, 4.081, 0.002) &&
      withRealizedRate(RAW, measured, null).realizedRate === null && withRealizedRate(RAW, null, 4.166).realizedRate === null && withRealizedRate(RAW, null, 4.166).apy.supplyApyRatio === 0
    ), "state read");
  }

  {
    const EPOCH = { epoch: 1101, slotIndex: 205_849, slotsInEpoch: 432_000, absoluteSlot: 475_837_849 };
    const rpc: MarketDataRpc = {
      getEpochInfo: async () => EPOCH,
      getRecentPerformanceSamples: async () => Array.from({ length: 60 }, () => ({ numSlots: 279, samplePeriodSecs: 60 })),
      getBlockTime: async () => null,
      getValidator: async () => ({ commissionPct: 5, activatedStakeLamports: 9_665_748 * 1e9, delinquent: false }),
      getVoteAccountReward: async () => 70.33 * 1e9,
      getStakePoolApyPct: async () => 4.93,
    };
    let clock = OBSERVED;
    let elapsed = 0; // seconds since the first read
    let failNext = false;
    let publishedValue: number | null = 4.17;
    const calls = { read: 0, published: 0 };
    const source: KaminoUsdcSource = {
      readState: async (): Promise<KaminoUsdcStateRead | null> => {
        calls.read += 1;
        if (failNext) return null;
        const sample = later(S, elapsed, Math.round(elapsed * 4.66));
        return { sample, raw: { ...RAW, reserveSourceSlot: sample.slot + 19, marketSourceSlot: sample.slot + 19, observedAt: iso(clock) } };
      },
      publishedSupplyApyPct: async () => { calls.published += 1; return publishedValue; },
    };
    const service = createMarketDataService({ rpc, kamino: source, now: () => clock });
    /** Advance, ask (which starts a sample), let it land, and ask again for the document that holds it. */
    const after = async (seconds: number) => { elapsed += seconds; clock += seconds * 1000; await service.get(); await flush(); await flush(); return service.get(); };

    const first = await service.get();
    await flush(); await flush();
    const one = await service.get();
    const readsAtStart = calls.read;
    const tooSoon = await after(10); // inside the 30-second interval: no new read
    const readsAt10 = calls.read;
    const at30 = await after(20);
    const at150 = await after(120);
    const publishedBefore180 = calls.published;
    const at180 = await after(30);
    const rateAt180 = at180?.kaminoUsdcLending?.realizedRate;
    failNext = true;
    const failed = await after(30);
    failNext = false;
    const recovered = await after(30);
    publishedValue = null;
    const noPublished = await after(30);
    publishedValue = 4.17;
    const noSource = await createMarketDataService({ rpc, now: () => clock }).get();
    const snap = at180?.kaminoUsdcLending ? buildKlendDirectUsdcMarketSnapshot(at180.kaminoUsdcLending, Date.parse(at180.generatedAt)) : null;
    add("KLR-5: one read is not a measurement — the rate appears after three minutes of samples, and a failed read leaves nothing in its place", (
      first !== null && first.nativeStaking !== null && (first.kaminoUsdcLending === null || first.kaminoUsdcLending.realizedRate === null) &&
      one?.kaminoUsdcLending != null && one.kaminoUsdcLending.realizedRate === null && readsAtStart === 1 &&
      tooSoon?.kaminoUsdcLending?.realizedRate === null && readsAt10 === 1 &&
      at30?.kaminoUsdcLending?.realizedRate === null && at150?.kaminoUsdcLending?.realizedRate === null &&
      // The published figure is not even asked for until there is a measurement to check against it.
      publishedBefore180 === 0 &&
      rateAt180 != null && near(rateAt180.supplyApyPct, 4.166, 0.002) && rateAt180.publishedSupplyApyPct === 4.17 && rateAt180.windowSeconds === 180 && rateAt180.fromSlot === S.slot &&
      // …and the app, given that document and the server's clock, shows it.
      snap?.overallFreshness === "fresh" && near(snap.apy.totalApyPct, 4.166, 0.002) &&
      at180?.generatedAt === iso(OBSERVED + 180_000) &&
      // A failed read: the section is EMPTY — no last-known-good for a figure with a two-minute window…
      failed !== null && failed.kaminoUsdcLending === null && failed.nativeStaking !== null &&
      // …but the samples are kept, so the next good read has its rate at once instead of waiting three more minutes.
      recovered?.kaminoUsdcLending?.realizedRate != null && near(recovered.kaminoUsdcLending.realizedRate.supplyApyPct, 4.166, 0.002) && recovered.kaminoUsdcLending.realizedRate.windowSeconds === 240 &&
      // No published figure to check against: no rate, though the measurement exists.
      noPublished?.kaminoUsdcLending != null && noPublished.kaminoUsdcLending.realizedRate === null &&
      noSource?.kaminoUsdcLending === null
    ), "service");
  }

  {
    const document = { schemaVersion: 1, generatedAt: iso(OBSERVED + 30_000), network: null, nativeStaking: null, liquidStaking: { jitosol: null }, kaminoUsdcLending: withRate(rate()) };
    const wire = (over: Record<string, unknown> = {}, readOver: Record<string, unknown> = {}) => JSON.parse(JSON.stringify({ ...document, ...over, kaminoUsdcLending: { ...document.kaminoUsdcLending, extraField: "ignored", ...readOver } }));
    const parsed = parseMarketData(wire());
    const read = parsed?.kaminoUsdcLending ?? null;
    const noRateField = (() => { const w = wire(); delete w.kaminoUsdcLending.realizedRate; return parseMarketData(w); })();

    // The shared store, driven by hand. The user's machine thinks it is the year 2001.
    const LOCAL0 = Date.parse("2001-01-01T00:00:00.000Z");
    let local = LOCAL0;
    let next: unknown = wire();
    let loads = 0;
    const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
    const store = createMarketDataStore({
      load: async () => { loads += 1; return next === "fail" ? null : parseMarketData(next); },
      localNow: () => local,
      setTimer: (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
      clearTimer: (h) => { (h as { cleared: boolean }).cleared = true; },
    });
    let notified = 0;
    const before = store.getState();
    const unsubscribeA = store.subscribe(() => { notified += 1; });
    const unsubscribeB = store.subscribe(() => undefined); // a second surface on the same page
    await flush(); await flush();
    const loaded = store.getState();
    const notifiedAtLoad = notified;
    const hookFresh = klendMarketHookStateFrom(loaded, true);
    // Two minutes pass and the server stops answering: the document is kept, the clock moves, the rate goes stale.
    local += 150_000;
    next = "fail";
    await store.poll();
    const afterFailure = store.getState();
    const hookStale = klendMarketHookStateFrom(afterFailure, true);
    const loadsWhileSubscribed = loads;
    unsubscribeA();
    const stillPolling = timers[0].cleared === false;
    unsubscribeB();
    const afterLeaving = store.getState();
    add("KLR-6: the read is checked field by field on arrival, and every figure is dated in SERVER time — a wrong clock on the user's machine changes nothing", (
      read !== null && JSON.stringify(read) === JSON.stringify(JSON.parse(JSON.stringify(withRate(rate())))) && !("extraField" in (read as object)) &&
      readKaminoUsdcRawRead(null) === null && readKaminoUsdcRawRead("x") === null && parseMarketData(wire({ kaminoUsdcLending: null }, {})) !== null &&
      // Not shaped like a read: refused whole.
      parseMarketData(wire({}, { identity: { ...RAW.identity, reserveAddress: 5 } }))?.kaminoUsdcLending === null &&
      parseMarketData(wire({}, { capacity: { ...RAW.capacity, depositLimitRaw: "12.5" } }))?.kaminoUsdcLending === null &&
      parseMarketData(wire({}, { availability: { ...RAW.availability, reserveStatus: "0" } }))?.kaminoUsdcLending === null &&
      parseMarketData(wire({}, { apy: { ...RAW.apy, rewardStreamsResolved: "yes" } }))?.kaminoUsdcLending === null &&
      parseMarketData(wire({}, { observedAt: "a while ago" }))?.kaminoUsdcLending === null &&
      // A malformed or MISSING rate part never falls through to "a read with no rate field" (the retired SDK path).
      parseMarketData(wire({}, { realizedRate: "4.17" }))?.kaminoUsdcLending === null &&
      parseMarketData(wire({}, { realizedRate: { supplyApyPct: "4.17" } }))?.kaminoUsdcLending === null &&
      noRateField !== null && noRateField.kaminoUsdcLending === null &&
      parseMarketData(wire({}, { realizedRate: null }))?.kaminoUsdcLending?.realizedRate === null &&
      // A broken Kamino section does not take the other sections down with it.
      parseMarketData(wire({ nativeStaking: null }, { identity: null })) !== null &&
      // Server time = the document's own clock + the time since it arrived, whatever the local clock says.
      serverTimeNow(iso(OBSERVED), LOCAL0, LOCAL0 + 45_000) === OBSERVED + 45_000 && serverTimeNow(iso(OBSERVED), LOCAL0, LOCAL0 - 5_000) === OBSERVED &&
      before.version === 0 && before.data === null &&
      loaded.version === 1 && loaded.data !== null && loaded.serverNowMs === OBSERVED + 30_000 && notifiedAtLoad === 1 && notified === 2 &&
      hookFresh.state === "fresh" && hookFresh.snapshot?.apy.totalApyPct === 4.179 && freshSnapshotOrNull(hookFresh) !== null &&
      afterFailure.version === 2 && afterFailure.data === loaded.data && afterFailure.serverNowMs === OBSERVED + 180_000 &&
      hookStale.state !== "fresh" && freshSnapshotOrNull(hookStale) === null &&
      // One poll loop for the whole page; it stops, and the figures are dropped, when the last surface leaves.
      timers.length === 1 && timers[0].ms === MARKET_DATA_POLL_MS && MARKET_DATA_POLL_MS === 60_000 && loadsWhileSubscribed === 2 && stillPolling && timers[0].cleared === true &&
      afterLeaving.version === 0 && afterLeaving.data === null &&
      // The hook's own states.
      klendMarketHookStateFrom(loaded, false).state === "idle" && klendMarketHookStateFrom(before, true).state === "loading" &&
      klendMarketHookStateFrom({ data: parseMarketData(wire({ kaminoUsdcLending: null }, {})) && { ...parseMarketData(wire())!, kaminoUsdcLending: null }, serverNowMs: OBSERVED, version: 3 }, true).state === "error" &&
      klendMarketHookStateFrom({ data: null, serverNowMs: 0, version: 4 }, true).state === "error" &&
      klendMarketHookStateFrom({ data: { ...parseMarketData(wire())!, kaminoUsdcLending: withRate(null) }, serverNowMs: OBSERVED + 30_000, version: 5 }, true).state === "unresolved"
    ), "transport and store");
  }

  add("KLR-7: nothing on this path computes a rate from the SDK, a slot duration or the browser — and the old estimator still refuses today's network on purpose", (() => {
    const serverRead = code("server/marketData/kaminoUsdcReserveRead.ts");
    const hook = code("suggestions/useKlendDirectUsdcMarketSnapshot.ts");
    const store = code("suggestions/marketData/marketDataStore.ts");
    const builder = readFileSync(join(root, "suggestions/klendDirectUsdcMarketData.ts"), "utf8");
    return !/totalSupplyAPY|calculateSupplyAPR|totalBorrowAPY|calculateBorrowAPR|KaminoMarket|KaminoReserve\b|measureSlotDurationLive|slotAdjustment/.test(serverRead) &&
      // The only outside address the server read knows is Kamino's own API, for the check.
      (serverRead.match(/https:\/\/[a-z0-9.-]+/g) ?? []).every((u) => u === "https://" + "api.kamino.finance") &&
      // The browser reads nothing from the chain and loads no SDK for this.
      !/klend-sdk|@solana\/kit|@solana\/web3|wallet-adapter|createSolanaRpc|rpcEndpoint|https?:\/\//.test(hook) && !/https?:\/\/|localStorage|sessionStorage/.test(store) &&
      /buildKlendDirectUsdcMarketSnapshot\(raw, store\.serverNowMs\)/.test(hook) &&
      // The realized branch comes first and never reaches the SDK derivation.
      builder.indexOf("if (raw.realizedRate !== undefined) {") > 0 && builder.indexOf("if (raw.realizedRate !== undefined) {") < builder.indexOf("const apy = deriveKlendReserveApy(apyInputs);") &&
      /The Kamino API is never a\s+\* production authority/.test(builder) && /The published figure is the CHECK/.test(builder) &&
      SANITY_RANGE_MS.minMs === 300 && SLOT_ESTIMATOR_REFUSES_CURRENT_NETWORK_ON_PURPOSE === true;
  })(), "no model, no browser read");

  add("KLR-8: the REAL pipeline produces the Kamino deposit card — for the amount above the Safety Buffer plus the allowed share of it, at the measured rate — and only then", (() => {
    const now = Date.parse("2026-12-01T09:00:00.000Z");
    const rail = (kind: "fresh" | "no_measurement" | "disagree" | "stale" | "emergency") => buildKaminoCardWalkthroughRail(kind, now);
    const fresh = rail("fresh");
    const card = fresh.cards.find((c) => c.id === KAMINO_DEPOSIT_CARD_ID);
    // NO TRUSTED RATE (Ashot, 2026-12-01, the same as staking): the card stays with no figure, its button is "Review", and its
    // review — the same amount and buffer lines — says "Not available" and hands off to Kamino's own app. No in-app deposit.
    const noRate = (r: ReturnType<typeof rail>) => {
      const c = r.cards.find((x) => x.id === KAMINO_DEPOSIT_CARD_ID);
      const v = r.lendReviewById?.[KAMINO_DEPOSIT_CARD_ID];
      return c != null && c.apy === undefined && c.cta.label === "Review" && c.description === LEND_NO_RATE_DESCRIPTION && c.impact_text === "$2,600.00 eligible USDC" &&
        v?.kind === "deposit" && v.apyText === null && v.amountRaw === "2600000000" && v.fromBufferRaw === "2100000000" && v.description === LEND_NO_RATE_DESCRIPTION &&
        v.handoff?.url === "https://app.kamino.finance" && v.handoff.ctaLabel === "Deposit on Kamino";
    };
    const review = fresh.lendReviewById?.[KAMINO_DEPOSIT_CARD_ID];
    const has = (r: ReturnType<typeof rail>) => r.cards.some((c) => c.id === KAMINO_DEPOSIT_CARD_ID);
    const buffer = { targetUsd: 3000, stableUsd: 3500, fullyFunded: true } as Parameters<typeof deriveDirectLendingExcessUsd>[0]["buffer"];
    const excess = (userRiskProfileId: string | null | undefined) => deriveDirectLendingExcessUsd({ buffer, canonicalUsdcUsd: 3500, bufferCountedUsdcUsd: 3500, pricesFresh: true, checkedAt: new Date(now).toISOString(), userRiskProfileId });
    return card != null && card.title === "Earn Yield on USDC" && card.apy?.display === "~4.17% variable APY" && card.cta.label === "Review Deposit" &&
      // $3,500 USDC over a $3,000 buffer, Medium risk: $500 above the buffer + 70% of the buffer ($2,100) = $2,600. The review
      // says how much of that is buffer money and that $900 stays in the wallet; the gallery's real transaction is for exactly $2,600.
      /* AMENDED 2026-12-17: was a 3,500 USDC wallet with staysInWalletRaw "900000000" — owner decision 2026-12-16 (Medium may
         keep up to 100% of the buffer in Kamino SOL/BTC). The walkthrough wallet is now 2,600 USDC + 900 USDT, so the card is
         still $2,600 ($500 above + all $2,100 of USDC that is buffer money) and no USDC stays in the wallet. */
      /* AMENDED 2026-12-22: owner decision 2026-12-22 ("Remove now", safetyBufferAssetsAmendment) — wallet USDT no longer
         counts toward the Safety Buffer. The walkthrough wallet is now 2,600 USDC alone against a $2,100 buffer; the
         three figures below are unchanged. */
      review?.kind === "deposit" && review.amountRaw === "2600000000" && review.fromBufferRaw === "2100000000" && review.staysInWalletRaw === "0" &&
      review.apyText === "~4.17%" && WALKTHROUGH_LEND_DEPOSIT_CARD.amountRaw === review.amountRaw &&
      // No measurement yet, measured and published disagree, or the read is too old: the card WITHOUT a figure.
      noRate(rail("no_measurement")) && noRate(rail("disagree")) && noRate(rail("stale")) && review.handoff === undefined &&
      // A refusal a fresh read states: no card at all.
      !has(rail("emergency")) &&
      // THE AMOUNT NEEDS THE USER'S RISK PROFILE. Until 2026-12-01 the rail never passed it, the capital policy
      // answered "user_risk_profile_missing", and this card could not be produced for any wallet.
      excess("medium") === 500 && excess(null) === null && excess(undefined) === null && excess("") === null &&
      /userRiskProfileId: derivedSuitability\.userRiskProfileId/.test(readFileSync(join(root, "suggestions/useRailSuggestions.ts"), "utf8")) &&
      // The gallery's copy of the captured read is the tests' capture, field for field.
      JSON.stringify(WALKTHROUGH_KAMINO_MARKET_READ) === JSON.stringify(RAW) && WALKTHROUGH_KAMINO_MARKET_READ_SLOT === S.slot;
  })(), "the card, from the real pipeline");

  /* AMENDED 2026-12-17: was "… never to fill a shortfall, never the whole buffer" — owner decision 2026-12-16
     (directUsdcLendingBufferFullAmendment: Medium/High may keep up to 100% of the buffer in Kamino SOL/BTC). */
  add("KLR-10: a deposit may include the allowed share of a COMPLETE Safety Buffer — by recorded product decisions, never to fill a shortfall; up to the whole buffer for Medium/High since 2026-12-16", (() => {
    const at = "2026-12-01T09:00:00.000Z";
    const cap = (usdc: number, counted: number, fullyFunded: boolean, userRiskProfileId: string | null) => deriveDirectLendingDepositCapital({
      buffer: { targetUsd: 3000, stableUsd: counted, fullyFunded } as Parameters<typeof deriveDirectLendingDepositCapital>[0]["buffer"],
      canonicalUsdcUsd: usdc, bufferCountedUsdcUsd: counted, pricesFresh: true, checkedAt: at, userRiskProfileId,
    });
    const same = (a: ReturnType<typeof cap>, total: number, above: number, fromBuffer: number) => a != null && a.totalUsd === total && a.aboveBufferUsd === above && a.fromBufferUsd === fromBuffer;
    const rec = BUFFER_SHARE_AMENDMENT_RECORD;
    const withBuffer = buildLendDepositReview({ id: "x", amountRaw: "2600000000", measuredApyPct: 4.17, fromBufferRaw: "2100000000", staysInWalletRaw: "900000000" });
    const aboveOnly = buildLendDepositReview({ id: "x", amountRaw: "500000000", measuredApyPct: 4.17, fromBufferRaw: null, staysInWalletRaw: "3000000000" });
    const modal = readFileSync(join(root, "components/lend/LendReviewModal.tsx"), "utf8");
    return BUFFER_SHARE_AMENDMENT_VALIDATION.valid && BUFFER_SHARE_AMENDMENT_VALIDATION.errors.length === 0 &&
      // Medium keeps 30% of the required buffer in the wallet, High keeps 50% — the capital policy's own shares.
      /* AMENDED 2026-12-17: the Dec 1 function still answers 0.7 / 0.5 (its record is unchanged), but the EFFECTIVE share
         is now 100% for Medium and High (was: 2600/500/2100 and 2000/500/1500 for $3,500; 2100/0/2100 for $3,000 and $3,100)
         — owner decision 2026-12-16. */
      getEffectiveBufferSharePct("medium") === 0.7 && getEffectiveBufferSharePct("high") === 0.5 &&
      getEffectiveKaminoDirectBufferSharePct("medium") === 1 && getEffectiveKaminoDirectBufferSharePct("high") === 1 && BUFFER_FULL_AMENDMENT_VALIDATION.valid &&
      same(cap(3500, 3500, true, "medium"), 3500, 500, 3000) && same(cap(3500, 3500, true, "high"), 3500, 500, 3000) &&
      // Exactly the buffer and nothing above it: the whole buffer. A sliver above it (under the $250 minimum) adds nothing.
      same(cap(3000, 3000, true, "medium"), 3000, 0, 3000) && same(cap(3100, 3100, true, "medium"), 3000, 0, 3000) &&
      // Other stablecoins cover the wallet floor: all the USDC may go, but never more than the wallet's USDC.
      // (2026-12-22: wallet USDT/USDH no longer count toward the buffer — safetyBufferAssetsAmendment. The function's rule
      //  for "more counted than wallet USDC" is unchanged and still pinned here.)
      same(cap(2000, 4000, true, "medium"), 2000, 1000, 1000) &&
      // AN INCOMPLETE BUFFER IS NEVER LENT: no amount at all, whatever the balance.
      cap(2500, 2500, false, "medium") === null && cap(3500, 3500, false, "high") === null &&
      // No recognized profile → nothing. A profile the review did not find compatible gets no buffer share.
      cap(3500, 3500, true, null) === null && same(cap(3500, 3500, true, "low"), 500, 500, 0) && getEffectiveBufferSharePct("low") === 0 &&
      // AMENDED 2026-12-25: Very High was 0 — now the same as High.
      getEffectiveBufferSharePct("very_high") === getEffectiveBufferSharePct("high") && same(cap(3500, 3500, true, "very_high"), 3500, 500, 3000) &&
      // The July decision is QUOTED by the amendment, not rewritten; lending still may not fill a buffer shortfall.
      rec.amendsDecisionManifest === DIRECT_USDC_LENDING_PRODUCT_DECISION_MANIFEST_HASH && rec.amendedClauses.safetyBufferExclusion === DIRECT_USDC_LENDING_PRODUCT_DECISION.safetyBufferExclusion &&
      rec.approverId === "ws_product_owner" && rec.approverActorKind === "human" && rec.authoredByAutomatedAgent === false && rec.optionChosen === "Part of the buffer" &&
      rec.bufferMustBeCompleteFirst === true && rec.lendingMayFillABufferShortfall === false && DIRECT_USDC_LENDING_REQUIREMENTS.safetyBufferFundingEligible === false &&
      // The 2026-12-16 record allows a shortfall to be filled ONLY by the Move card — never by this deposit (still null above).
      BUFFER_FULL_AMENDMENT_RECORD.shortfallFillScope === "move_from_unvetted_kamino_vault_only" &&
      // The review shows the two extra lines only when buffer money is in the deposit — both or neither.
      withBuffer.fromBufferRaw === "2100000000" && withBuffer.staysInWalletRaw === "900000000" && !("fromBufferRaw" in aboveOnly) && !("staysInWalletRaw" in aboveOnly) &&
      /review\.fromBufferRaw != null && review\.staysInWalletRaw != null && \(/.test(modal) && /LEND_FROM_BUFFER_LABEL/.test(modal) && /LEND_STAYS_IN_WALLET_LABEL/.test(modal);
  })(), "buffer share");

  // AMENDED 2026-12-25 (owner: "remove the old card"): it came back whenever the deposit card could not be shown.
  add("KLR-9: the Kamino deposit card is the only card for idle USDC — the older \"Put Stablecoins to Work\" card never shows, also when Kamino is refused", (() => {
    const now = Date.parse("2026-12-01T09:00:00.000Z");
    const rail = (kind: "fresh" | "no_measurement" | "disagree" | "stale" | "emergency") => buildKaminoCardWalkthroughRail(kind, now);
    const ids = (r: ReturnType<typeof rail>) => r.cards.map((c) => c.id);
    const OLD = "stable_yield_wallet_stables";
    const topPicks = (r: ReturnType<typeof rail>) => r.cards.filter((c) => c.is_top_pick).length;
    const fresh = rail("fresh");
    const engine = readFileSync(join(root, "suggestions/engine.ts"), "utf8");
    // One card for the wallet's USDC (Ashot, 2026-12-01): the in-app deposit, never both.
    return ids(fresh).includes(KAMINO_DEPOSIT_CARD_ID) && !ids(fresh).includes(OLD) &&
      // The card without a rate is still the card for this USDC: the older one stays aside (no rate yet, disputed, too old).
      (["no_measurement", "disagree", "stale"] as const).every((k) => ids(rail(k)).includes(KAMINO_DEPOSIT_CARD_ID) && !ids(rail(k)).includes(OLD)) &&
      // No Kamino card at all (a fresh read says emergency mode) → nothing about the USDC; the other cards are the same.
      !ids(rail("emergency")).includes(KAMINO_DEPOSIT_CARD_ID) && !ids(rail("emergency")).includes(OLD) && !rail("emergency").cards.some((c) => c.type === "deploy_idle_stablecoins") &&
      ids(rail("emergency")).join(",") === ids(fresh).filter((id) => id !== KAMINO_DEPOSIT_CARD_ID).join(",") && ids(rail("emergency")).length > 0 && topPicks(rail("emergency")) === 1 &&
      // Hiding it never leaves the rail without a Top Pick or puts "On Track" in its place, and the deposit card is never the Top Pick.
      topPicks(fresh) === 1 && fresh.cards.find((c) => c.id === KAMINO_DEPOSIT_CARD_ID)?.is_top_pick !== true && !fresh.cards.some((c) => /on_track/.test(c.id)) &&
      // Demo's card, when the rail lists it, is dropped BEFORE choosing the Top Pick.
      engine.indexOf("candidates.filter((c) => c.category !== \"stable_yield\")") > 0 &&
      engine.indexOf("candidates.filter((c) => c.category !== \"stable_yield\")") < engine.indexOf("const ranked = selectTopPick(suggestions);") &&
      /if \(candidates\.length > 0\) \{/.test(engine) &&
      // The rail tells the engine about both cards it lists itself, so On Track never stands beside them.
      /\{ inAppDepositShows: directLending\?\.shows === true, stableYieldListedByRail: stableYieldBelowDca \}/.test(readFileSync(join(root, "suggestions/useRailSuggestions.ts"), "utf8"));
  })(), "one card for the wallet's USDC");

  return checks;
}
