/**
 * epochTiming — how long a slot and an epoch last NOW, measured from the chain. Never assumed.
 *
 * WHY THIS EXISTS. Every staking yield is "what one epoch paid, times how many epochs fit in a year",
 * and every "ready in about N hours" is "slots left, times how long a slot takes". Both used to rest on
 * a written-in 0.4 seconds per slot. Measured on mainnet on 2026-11-30 a slot took 214 ms and an epoch
 * 25.7 hours — so there were about 341 epochs in a year, not 183. The written-in figure made every
 * staking APY on the Portfolio read a little over half its real value (a stake earning 4.8% showed
 * 2.53%) and made every "ends in" estimate nearly twice too long. A network parameter is market data
 * like any other: it is read, and when it cannot be read the figure that depends on it is left out.
 *
 * METHOD. Primary: the node's own recent performance samples — slots advanced per sampled period
 * (skipped slots included, which is right: an epoch is a fixed number of slot NUMBERS). Fallback: the
 * wall-clock time between two blocks a known number of slots apart. Out of the sanity range → null;
 * a measurement is never clamped into range and no constant is ever substituted.
 *
 * READ-ONLY: getEpochInfo, getRecentPerformanceSamples, getBlockTime.
 */

/** The reads this needs. A web3.js Connection satisfies it. */
export interface EpochTimingRpc {
  getEpochInfo(): Promise<{ epoch: number; slotIndex: number; slotsInEpoch: number; absoluteSlot: number }>;
  getRecentPerformanceSamples(limit?: number): Promise<Array<{ numSlots: number; samplePeriodSecs: number }>>;
  getBlockTime(slot: number): Promise<number | null>;
}

export interface EpochTiming {
  /** Measured wall-clock milliseconds per slot number. */
  slotMs: number;
  epoch: number;
  slotsInEpoch: number;
  /** How long one whole epoch lasts at the measured pace. */
  epochSeconds: number;
  /** How many epochs fit in a year at the measured pace. */
  epochsPerYear: number;
  /** How long until the current epoch ends at the measured pace. */
  epochEndsInSeconds: number;
  method: "performance_samples" | "block_times";
  observedAt: string;
}

/**
 * A slot outside this range is a measurement fault (clock skew, a stalled node, the wrong cluster), not
 * the network: the target has been 400 ms and, by late 2026, about 200 ms. Wide on purpose — the bound
 * exists to catch nonsense, not to encode today's target, which is exactly the mistake being removed.
 */
export const SLOT_MS_SANITY_RANGE = { minMs: 50, maxMs: 2_000 } as const;
/** About an hour of one-minute samples. */
export const PERFORMANCE_SAMPLE_COUNT = 60;
/** Fewer slots than this is too short a window to trust. */
export const MIN_MEASURED_SLOTS = 1_000;
/** The block-time fallback spans this many slots (several hours). */
export const BLOCK_TIME_WINDOW_SLOTS = 50_000;
const YEAR_SECONDS = 365.25 * 86_400;

const sane = (ms: number): boolean => Number.isFinite(ms) && ms >= SLOT_MS_SANITY_RANGE.minMs && ms <= SLOT_MS_SANITY_RANGE.maxMs;

/** Milliseconds per slot from the node's performance samples, or null when they cannot be trusted. */
export function slotMsFromPerformanceSamples(samples: ReadonlyArray<{ numSlots: number; samplePeriodSecs: number }> | null | undefined): number | null {
  if (!Array.isArray(samples)) return null;
  let slots = 0;
  let seconds = 0;
  for (const s of samples) {
    if (!s || !Number.isFinite(s.numSlots) || !Number.isFinite(s.samplePeriodSecs) || s.numSlots <= 0 || s.samplePeriodSecs <= 0) continue;
    slots += s.numSlots;
    seconds += s.samplePeriodSecs;
  }
  if (slots < MIN_MEASURED_SLOTS) return null;
  const ms = (seconds * 1000) / slots;
  return sane(ms) ? ms : null;
}

/** Milliseconds per slot from two block times a known number of slots apart, or null. */
export function slotMsFromBlockTimes(later: { slot: number; unixSeconds: number } | null, earlier: { slot: number; unixSeconds: number } | null): number | null {
  if (!later || !earlier) return null;
  const slots = later.slot - earlier.slot;
  const seconds = later.unixSeconds - earlier.unixSeconds;
  if (!(slots >= MIN_MEASURED_SLOTS) || !(seconds > 0)) return null;
  const ms = (seconds * 1000) / slots;
  return sane(ms) ? ms : null;
}

/** Everything derived from one measured slot length. Pure. */
export function epochTimingFromSlotMs(
  epochInfo: { epoch: number; slotIndex: number; slotsInEpoch: number },
  slotMs: number | null,
  method: EpochTiming["method"],
  nowMs: number,
): EpochTiming | null {
  if (slotMs == null || !sane(slotMs)) return null;
  if (!(epochInfo.slotsInEpoch > 0) || !(epochInfo.slotIndex >= 0) || !Number.isFinite(epochInfo.epoch)) return null;
  const epochSeconds = (epochInfo.slotsInEpoch * slotMs) / 1000;
  return {
    slotMs,
    epoch: epochInfo.epoch,
    slotsInEpoch: epochInfo.slotsInEpoch,
    epochSeconds,
    epochsPerYear: YEAR_SECONDS / epochSeconds,
    epochEndsInSeconds: Math.max(0, Math.round(((epochInfo.slotsInEpoch - epochInfo.slotIndex) * slotMs) / 1000)),
    method,
    observedAt: new Date(nowMs).toISOString(),
  };
}

/** What one epoch paid, as a yearly rate with the rewards left to compound (they are added to the stake). */
export function compoundedApyPct(perEpochRate: number, epochsPerYear: number): number | undefined {
  if (!Number.isFinite(perEpochRate) || !Number.isFinite(epochsPerYear) || perEpochRate < 0 || epochsPerYear <= 0) return undefined;
  const apy = (Math.pow(1 + perEpochRate, epochsPerYear) - 1) * 100;
  return Number.isFinite(apy) && apy >= 0 ? apy : undefined;
}

/** The first block time at or just after a slot (a slot can be skipped and have none). */
async function blockTimeNear(rpc: EpochTimingRpc, slot: number): Promise<{ slot: number; unixSeconds: number } | null> {
  for (let s = slot; s < slot + 12; s++) {
    try {
      const t = await rpc.getBlockTime(s);
      if (typeof t === "number" && t > 0) return { slot: s, unixSeconds: t };
    } catch { /* skipped or pruned slot — try the next */ }
  }
  return null;
}

/**
 * Measure now. Returns null when the chain cannot be read or the measurement is not credible — the
 * caller then leaves out whatever depended on it. There is no default.
 */
export async function measureEpochTiming(rpc: EpochTimingRpc, now: () => number = Date.now): Promise<EpochTiming | null> {
  let epochInfo: { epoch: number; slotIndex: number; slotsInEpoch: number; absoluteSlot: number };
  try { epochInfo = await rpc.getEpochInfo(); } catch { return null; }

  try {
    const fromSamples = slotMsFromPerformanceSamples(await rpc.getRecentPerformanceSamples(PERFORMANCE_SAMPLE_COUNT));
    const timing = epochTimingFromSlotMs(epochInfo, fromSamples, "performance_samples", now());
    if (timing) return timing;
  } catch { /* fall through to block times */ }

  try {
    const [later, earlier] = await Promise.all([
      blockTimeNear(rpc, epochInfo.absoluteSlot - 12),
      blockTimeNear(rpc, epochInfo.absoluteSlot - BLOCK_TIME_WINDOW_SLOTS),
    ]);
    return epochTimingFromSlotMs(epochInfo, slotMsFromBlockTimes(later, earlier), "block_times", now());
  } catch {
    return null;
  }
}
