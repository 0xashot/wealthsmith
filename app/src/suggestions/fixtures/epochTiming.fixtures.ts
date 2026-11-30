/**
 * epochTiming.fixtures — the slot length and the epoch length are MEASURED, never written in.
 *
 * The figures below are the mainnet readings of 2026-11-30 (epoch 1101): about 279 slots per sampled
 * minute (214–215 ms each), a 432,000-slot epoch lasting 25.7 hours, and the Jupiter validator paying
 * its stakers 0.01381% in the last full epoch. With the old written-in 0.4 s slot the same reward read
 * as 2.53% a year; measured, it is 4.8% — which is what Stakewiz reported for the validator that day.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BLOCK_TIME_WINDOW_SLOTS, MIN_MEASURED_SLOTS, SLOT_MS_SANITY_RANGE,
  compoundedApyPct, epochTimingFromSlotMs, measureEpochTiming, slotMsFromBlockTimes, slotMsFromPerformanceSamples,
  type EpochTimingRpc,
} from "../../wallet/epochTiming";
import type { FixtureCheck } from "./fixtureCheck";

const near = (a: number | null | undefined, b: number, tolerance: number): boolean => typeof a === "number" && Math.abs(a - b) <= tolerance;
const minute = (numSlots: number) => ({ numSlots, samplePeriodSecs: 60 });
const EPOCH = { epoch: 1101, slotIndex: 205_849, slotsInEpoch: 432_000, absoluteSlot: 475_837_849 };
const NOW = Date.parse("2026-11-30T17:00:00.000Z");

export async function runEpochTimingFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const src = (p: string) => readFileSync(join(root, p), "utf8");

  add("ET-1: the slot length comes from the node's own samples — and an untrustworthy reading is refused, never rounded into range", (() => {
    const hour = Array.from({ length: 60 }, () => minute(279));
    const garbage = [{ numSlots: NaN, samplePeriodSecs: 60 }, { numSlots: -5, samplePeriodSecs: 60 }, { numSlots: 100, samplePeriodSecs: 0 }];
    return near(slotMsFromPerformanceSamples(hour), 215.05, 0.01) &&
      // The 400 ms era measures as 400 ms: nothing here knows or prefers today's figure.
      near(slotMsFromPerformanceSamples(Array.from({ length: 60 }, () => minute(150))), 400, 0.001) &&
      // Too short a window, nothing usable, or nothing at all.
      slotMsFromPerformanceSamples([minute(279), minute(279)]) === null && MIN_MEASURED_SLOTS === 1_000 &&
      slotMsFromPerformanceSamples(garbage) === null && slotMsFromPerformanceSamples([]) === null && slotMsFromPerformanceSamples(null) === null &&
      // Bad rows are skipped, good rows still count.
      near(slotMsFromPerformanceSamples([...garbage, ...hour]), 215.05, 0.01) &&
      // Outside the sanity range is a fault, not a network condition: null, not the nearest bound.
      slotMsFromPerformanceSamples(Array.from({ length: 60 }, () => minute(3_000))) === null &&
      slotMsFromPerformanceSamples(Array.from({ length: 60 }, () => minute(25))) === null &&
      SLOT_MS_SANITY_RANGE.minMs === 50 && SLOT_MS_SANITY_RANGE.maxMs === 2_000;
  })(), "performance samples");

  add("ET-2: the fallback reads the slot length from two block times a known number of slots apart", (() => {
    const later = { slot: 475_837_800, unixSeconds: 1_796_058_000 };
    const earlier = { slot: later.slot - 50_000, unixSeconds: later.unixSeconds - 10_715 };
    return near(slotMsFromBlockTimes(later, earlier), 214.3, 0.01) &&
      slotMsFromBlockTimes(later, null) === null && slotMsFromBlockTimes(null, earlier) === null &&
      // Too few slots, time running backwards, or an absurd pace.
      slotMsFromBlockTimes(later, { slot: later.slot - 500, unixSeconds: later.unixSeconds - 107 }) === null &&
      slotMsFromBlockTimes(later, { slot: earlier.slot, unixSeconds: later.unixSeconds + 5 }) === null &&
      slotMsFromBlockTimes(later, { slot: earlier.slot, unixSeconds: later.unixSeconds - 1 }) === null;
  })(), "block times");

  add("ET-3: epoch length, epochs per year and time left all follow from the one measured slot length", (() => {
    const t = epochTimingFromSlotMs(EPOCH, 214.3, "performance_samples", NOW);
    const old = epochTimingFromSlotMs(EPOCH, 400, "performance_samples", NOW);
    return t !== null && old !== null &&
      near(t.epochSeconds / 3600, 25.7, 0.05) && near(t.epochsPerYear, 340.9, 0.1) &&
      // 226,151 slots left at 214.3 ms: about 13.5 hours — the written-in 0.4 s said 25.
      t.epochEndsInSeconds === Math.round((226_151 * 214.3) / 1000) && near(t.epochEndsInSeconds / 3600, 13.46, 0.01) &&
      near(old.epochEndsInSeconds / 3600, 25.13, 0.01) && near(old.epochsPerYear, 182.6, 0.1) &&
      t.epoch === 1101 && t.slotsInEpoch === 432_000 && t.observedAt === "2026-11-30T17:00:00.000Z" && t.method === "performance_samples" &&
      // Nothing measured, or an impossible epoch: nothing derived.
      epochTimingFromSlotMs(EPOCH, null, "performance_samples", NOW) === null &&
      epochTimingFromSlotMs(EPOCH, 10, "performance_samples", NOW) === null &&
      epochTimingFromSlotMs({ ...EPOCH, slotsInEpoch: 0 }, 214.3, "performance_samples", NOW) === null &&
      // An epoch already at its last slot has zero left, never a negative figure.
      epochTimingFromSlotMs({ ...EPOCH, slotIndex: 432_500 }, 214.3, "performance_samples", NOW)?.epochEndsInSeconds === 0;
  })(), "derived timing");

  add("ET-4: a staking reward is annualized over the MEASURED number of epochs, compounded", (() => {
    // The Jupiter validator's stakers earned 0.01381% in epoch 1100.
    const perEpoch = 0.0001381;
    const measured = compoundedApyPct(perEpoch, 340.9);
    const assumed = perEpoch * 182.6 * 100; // what the Portfolio showed before: simple, on a 0.4 s slot
    return near(measured, 4.82, 0.01) && near(assumed, 2.52, 0.01) &&
      compoundedApyPct(0, 340.9) === 0 &&
      compoundedApyPct(-0.001, 340.9) === undefined && compoundedApyPct(perEpoch, 0) === undefined &&
      compoundedApyPct(NaN, 340.9) === undefined && compoundedApyPct(perEpoch, NaN) === undefined;
  })(), "annualizing");

  {
    const hour = Array.from({ length: 60 }, () => minute(279));
    const blockTime = async (slot: number): Promise<number | null> => 1_796_000_000 + Math.round(((slot - 475_000_000) * 214.3) / 1000);
    const rpc = (over: Partial<EpochTimingRpc> = {}): EpochTimingRpc & { asked: number[] } => {
      const asked: number[] = [];
      return {
        asked,
        getEpochInfo: async () => EPOCH,
        getRecentPerformanceSamples: async (limit) => { asked.push(limit ?? -1); return hour; },
        getBlockTime: blockTime,
        ...over,
      };
    };
    const primaryRpc = rpc();
    const primary = await measureEpochTiming(primaryRpc, () => NOW);
    const fallback = await measureEpochTiming(rpc({ getRecentPerformanceSamples: async () => { throw new Error("method not supported"); } }), () => NOW);
    const thinSamples = await measureEpochTiming(rpc({ getRecentPerformanceSamples: async () => [minute(279)] }), () => NOW);
    // A skipped slot has no block time: the next one that has is used.
    const skipped = await measureEpochTiming(rpc({
      getRecentPerformanceSamples: async () => [],
      getBlockTime: async (slot) => (slot % 3 === 0 ? blockTime(slot) : null),
    }), () => NOW);
    const nothing = await measureEpochTiming(rpc({ getRecentPerformanceSamples: async () => [], getBlockTime: async () => null }), () => NOW);
    const broken = await measureEpochTiming(rpc({ getRecentPerformanceSamples: async () => { throw new Error("x"); }, getBlockTime: async () => { throw new Error("y"); } }), () => NOW);
    const noEpoch = await measureEpochTiming(rpc({ getEpochInfo: async () => { throw new Error("rpc down"); } }), () => NOW);
    add("ET-5: measuring uses the node's samples, falls back to block times, and returns nothing — never a default — when neither can be read", (
      primary !== null && primary.method === "performance_samples" && near(primary.slotMs, 215.05, 0.01) && primaryRpc.asked.join() === "60" &&
      fallback !== null && fallback.method === "block_times" && near(fallback.slotMs, 214.3, 0.05) &&
      thinSamples !== null && thinSamples.method === "block_times" &&
      skipped !== null && skipped.method === "block_times" && near(skipped.slotMs, 214.3, 0.05) &&
      nothing === null && broken === null && noEpoch === null && BLOCK_TIME_WINDOW_SLOTS === 50_000
    ), "measureEpochTiming");
  }

  add("ET-6: no reader that turns an epoch into a yearly rate or a wait time holds a slot length of its own", (() => {
    const WRITTEN_IN = /\*\s*0\.4\b|=\s*182\b|:\s*182\b|SLOT_SECONDS_ESTIMATE|\b0\.4\s*\)\s*\/\s*86400/;
    const readers = ["wallet/protocolPositions.ts", "wallet/lstApy.ts", "server/stakeExecution/nativeStakeBuilder.ts", "server/stakeExecution/connectionStakeRpc.ts", "server/stakeExecution/stakeExecutionHandler.ts"];
    const stakeApy = src("wallet/protocolPositions.ts"), lstApy = src("wallet/lstApy.ts"), lane = src("server/stakeExecution/connectionStakeRpc.ts");
    return readers.every((f) => !WRITTEN_IN.test(src(f))) &&
      // Each one measures, and stops (no APY / no estimate) when measuring fails.
      /const timing = await measureEpochTiming\(connection as unknown as EpochTimingRpc\);\n\s*if \(!timing\) return apyByPubkey;/.test(stakeApy) &&
      /compoundedApyPct\(reward\.amount \/ entry\.stakeLamports, epochsPerYear\)/.test(stakeApy) &&
      /const timing = await measureEpochTiming\(connection as unknown as EpochTimingRpc\);\n\s*if \(!timing\) return out;/.test(lstApy) &&
      /epochEndsInSeconds = timing\?\.epochEndsInSeconds \?\? null;/.test(lane) &&
      // The measuring module itself substitutes nothing.
      !/\b400\b|\b0\.4\b/.test(src("wallet/epochTiming.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));
  })(), "no written-in slot length");

  return checks;
}
