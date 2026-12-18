/**
 * marketDataService — SERVER-ONLY. Reads the live market figures the app shows and keeps the last good
 * reading of each, with the time it was read. See suggestions/marketData/marketDataContracts for the
 * rule this serves: every market figure is live, and a figure that cannot be read is left out.
 *
 * READ-ONLY and public: it reads the chain through the server's own RPC and returns figures anyone could
 * read. It takes no wallet, builds no transaction and has no kill switch — there is nothing to switch
 * off. The browser never reads the chain for these (it has no RPC in production).
 *
 * HOW A FIGURE IS READ.
 *   network        wallet/epochTiming — slot and epoch length measured from the node.
 *   nativeStaking  What the validator's STAKERS earned in the last completed epoch, compounded over a
 *                  year at the measured pace. Read from the validator's own vote account: the chain pays
 *                  the vote account its commission share of the epoch's rewards, so
 *                      staker rewards = vote reward × (1 − commission) ÷ commission
 *                  and the per-epoch rate is that over the stake delegated to it. Two cheap reads; no
 *                  scan of its stake accounts, no third party. On 2026-11-30 this read 4.81% where the
 *                  realized reward of seven real stake accounts read 4.82% and Stakewiz reported 4.82%.
 *                  It is the same method, and so the same number, as the Portfolio's staked-SOL row.
 *   liquidStaking  wallet/lstApy — the stake pool's last-epoch exchange-rate growth, the Portfolio's
 *                  own reader, so a card and a held position can never disagree.
 *
 *   kaminoUsdcLending  kaminoUsdcReserveRead — the reserve's state plus the rate it ACTUALLY paid,
 *                  measured between two reads a few minutes apart, with Kamino's published figure
 *                  beside it as the check. Sampled every minute. It has NO last-known-good: the app's
 *                  windows for it are 2 to 5 minutes, so a read that fails simply leaves the section
 *                  empty until the next one succeeds. After a start there is no rate for the first
 *                  three minutes (one sample is not a measurement); `startBackground` keeps it warm.
 *
 *   lidoBacking    Lido's backing per stSOL (the stSOL exit, owner decision 2026-12-18): ONE account read of
 *                  Lido's state account (no program scan), decoded by suggestions/stsolBackingGap. Like the
 *                  Kamino section it has NO last-known-good: a read that fails leaves it null, so the app hides
 *                  the gap rather than show an old number.
 *
 * WHAT IS NEVER DONE. No figure is invented, defaulted or carried from a constant. A failed read keeps
 * the previous reading WITH ITS ORIGINAL TIME, so it ages out in the app instead of looking new.
 *
 * THE DOCUMENT'S CLOCK. `generatedAt` is the server's time at the moment the document is sent. The app
 * dates every figure against it, so a user's wrong clock cannot make an old figure look fresh — or a
 * fresh one look old, which with 2-minute windows would hide the card.
 */
import { compoundedApyPct, measureEpochTiming, type EpochTiming, type EpochTimingRpc } from "../../wallet/epochTiming";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../../suggestions/stakeExecution/nativeStakeVerification";
import {
  JITOSOL_MINT, JUPSOL_MINT, MARKET_DATA_SCHEMA_VERSION, STAKING_APY_SANITY_RANGE_PCT,
  type LiquidStakingFigure, type MarketData, type NativeStakingFigure, type NetworkTimingFigure,
} from "../../suggestions/marketData/marketDataContracts";
import type { KlendDirectUsdcRawRead } from "../../suggestions/klendDirectUsdcMarketData";
import {
  KAMINO_SAMPLE_INTERVAL_MS, keepSamples, pickBaselineSample, realizedRatesBetween, withRealizedRate,
  type KaminoReserveSample, type KaminoUsdcStateRead,
} from "./kaminoUsdcReserveRead";
import type { LidoBackingFigure } from "../../suggestions/marketData/marketDataContracts";
import type { LidoExchangeRate } from "../../suggestions/stsolBackingGap";

/** The two reads behind the Kamino USDC section. Backed by the real chain and Kamino's API in connectionMarketDataRpc. */
export interface KaminoUsdcSource {
  /** One read of the reserve, its market and its supplier farm; null when it cannot be read. */
  readState(): Promise<KaminoUsdcStateRead | null>;
  /** Kamino's own published supply APY for the reserve, in percent; null when unavailable. */
  publishedSupplyApyPct(): Promise<number | null>;
}

/** The chain reads this needs. Backed by a real connection in connectionMarketDataRpc. */
export interface MarketDataRpc extends EpochTimingRpc {
  /** The validator as the cluster sees it now, or null when it is not in the validator set. */
  getValidator(voteAccount: string): Promise<{ commissionPct: number; activatedStakeLamports: number; delinquent: boolean } | null>;
  /** Lamports the chain paid the vote account for a completed epoch (its commission share); null when none is recorded. */
  getVoteAccountReward(voteAccount: string, epoch: number): Promise<number | null>;
  /** A stake-pool token's realized APY in percent, or null. */
  getStakePoolApyPct(mint: string): Promise<number | null>;
  /** Lido's exchange rate, decoded from its state account; null when it cannot be read or is not the expected account. Optional: a source without it serves no backing. */
  getLidoExchangeRate?(): Promise<LidoExchangeRate | null>;
}

/** Figures are re-read at most this often. A request never waits for a re-read once a reading exists. */
export const MARKET_DATA_REFRESH_MS = 5 * 60 * 1000;
/** One slow read (a reward lookup can hang for a minute on some nodes) never holds the others up. */
export const MARKET_DATA_READ_TIMEOUT_MS = 8_000;
/** How many completed epochs back to look for the validator's most recent reward. */
export const NATIVE_STAKING_REWARD_LOOKBACK_EPOCHS = 3;

const timeBoxed = <T>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("market_data_read_timeout")), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });

/**
 * The stakers' yearly rate from one epoch's vote-account reward. Pure. null when it cannot be derived:
 * a commission of 0% or 100% leaves nothing to scale from, and an out-of-range result is a fault.
 */
export function nativeStakingApyFromVoteReward(args: { voteRewardLamports: number; commissionPct: number; activatedStakeLamports: number; epochsPerYear: number }): number | null {
  const { voteRewardLamports, commissionPct, activatedStakeLamports, epochsPerYear } = args;
  if (![voteRewardLamports, commissionPct, activatedStakeLamports, epochsPerYear].every((n) => Number.isFinite(n))) return null;
  const c = commissionPct / 100;
  if (!(c > 0) || !(c < 1) || !(voteRewardLamports > 0) || !(activatedStakeLamports > 0)) return null;
  const stakerRewards = (voteRewardLamports * (1 - c)) / c;
  const apy = compoundedApyPct(stakerRewards / activatedStakeLamports, epochsPerYear);
  if (apy === undefined || apy < STAKING_APY_SANITY_RANGE_PCT.min || apy > STAKING_APY_SANITY_RANGE_PCT.max) return null;
  return apy;
}

/**
 * What the service remembers about the validator's commission between reads. The derivation above scales
 * a past epoch's reward by the commission; if the commission has just changed, that epoch was paid at the
 * OLD one and the result would be wrong. So after a change, no new figure is derived until an epoch that
 * began under the new commission has completed.
 */
export interface CommissionMemo { commissionPct: number | null; changedInEpoch: number | null }

export async function readNativeStaking(rpc: MarketDataRpc, timing: EpochTiming, memo: CommissionMemo, nowMs: number): Promise<NativeStakingFigure | null> {
  const validator = await rpc.getValidator(NATIVE_STAKE_VOTE_ACCOUNT);
  // Not in the validator set, or not voting: no rate is advertised for it.
  if (!validator || validator.delinquent) return null;
  if (memo.commissionPct !== null && memo.commissionPct !== validator.commissionPct) memo.changedInEpoch = timing.epoch;
  memo.commissionPct = validator.commissionPct;

  for (let back = 1; back <= NATIVE_STAKING_REWARD_LOOKBACK_EPOCHS; back++) {
    const rewardEpoch = timing.epoch - back;
    if (rewardEpoch < 0) break;
    // Epochs up to and including the one the commission changed in were paid at the old commission.
    if (memo.changedInEpoch !== null && rewardEpoch <= memo.changedInEpoch) return null;
    let reward: number | null;
    try { reward = await rpc.getVoteAccountReward(NATIVE_STAKE_VOTE_ACCOUNT, rewardEpoch); } catch { reward = null; }
    if (reward == null || !(reward > 0)) continue; // pruned on this node, or nothing paid — try the epoch before
    const apyPct = nativeStakingApyFromVoteReward({
      voteRewardLamports: reward, commissionPct: validator.commissionPct,
      activatedStakeLamports: validator.activatedStakeLamports, epochsPerYear: timing.epochsPerYear,
    });
    if (apyPct === null) return null;
    return { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct, commissionPct: validator.commissionPct, rewardEpoch, observedAt: new Date(nowMs).toISOString() };
  }
  return null;
}

/** A liquid staking token's realized rate from its stake pool (lstApy), inside the staking sanity range — else null. */
export async function readLiquidStakingRate(rpc: MarketDataRpc, mint: string, nowMs: number): Promise<LiquidStakingFigure | null> {
  const apyPct = await rpc.getStakePoolApyPct(mint);
  if (apyPct == null || !Number.isFinite(apyPct) || apyPct < STAKING_APY_SANITY_RANGE_PCT.min || apyPct > STAKING_APY_SANITY_RANGE_PCT.max) return null;
  return { mint, apyPct, observedAt: new Date(nowMs).toISOString() };
}

/** Lido's backing per stSOL, from one read of its state account (2026-12-18) — else null. */
export async function readLidoBacking(rpc: MarketDataRpc, nowMs: number): Promise<LidoBackingFigure | null> {
  if (!rpc.getLidoExchangeRate) return null;
  const rate = await rpc.getLidoExchangeRate();
  if (!rate) return null;
  return { solPerStSol: rate.solPerStSol, computedInEpoch: rate.computedInEpoch, observedAt: new Date(nowMs).toISOString() };
}

export async function readJitoSolStaking(rpc: MarketDataRpc, nowMs: number): Promise<LiquidStakingFigure | null> {
  return readLiquidStakingRate(rpc, JITOSOL_MINT, nowMs);
}

export interface MarketDataService {
  /** The current readings. null only when nothing could be read yet (or there is no RPC). */
  get(): Promise<MarketData | null>;
  /**
   * Keep sampling on a timer whether or not anyone is asking, so the Kamino rate (which needs two reads
   * three minutes apart) is ready when the first person opens the app. Returns the function that stops it.
   */
  startBackground(): () => void;
}

export function createMarketDataService(deps: { rpc: MarketDataRpc | null; kamino?: KaminoUsdcSource | null; now?: () => number; refreshMs?: number; readTimeoutMs?: number; kaminoIntervalMs?: number }): MarketDataService {
  const now = deps.now ?? Date.now;
  const refreshMs = deps.refreshMs ?? MARKET_DATA_REFRESH_MS;
  const readTimeoutMs = deps.readTimeoutMs ?? MARKET_DATA_READ_TIMEOUT_MS;
  const rpc = deps.rpc;
  const memo: CommissionMemo = { commissionPct: null, changedInEpoch: null };
  type StakingReadings = Pick<MarketData, "network" | "nativeStaking" | "liquidStaking" | "lidoBacking">;
  let snapshot: StakingReadings | null = null;
  let lastAttemptAt = Number.NEGATIVE_INFINITY;
  let inFlight: Promise<void> | null = null;

  // Kamino USDC: its own, faster cadence, and no last-known-good.
  const kamino = deps.kamino ?? null;
  const kaminoIntervalMs = deps.kaminoIntervalMs ?? KAMINO_SAMPLE_INTERVAL_MS;
  let kaminoSamples: KaminoReserveSample[] = [];
  let kaminoRaw: KlendDirectUsdcRawRead | null = null;
  let kaminoAttemptAt = Number.NEGATIVE_INFINITY;
  let kaminoInFlight: Promise<void> | null = null;

  const safely = async <T>(work: () => Promise<T | null>): Promise<T | null> => {
    try { return await timeBoxed(work(), readTimeoutMs); } catch { return null; }
  };

  const refresh = async (activeRpc: MarketDataRpc): Promise<void> => {
    const previous = snapshot;
    const timing = await safely(() => measureEpochTiming(activeRpc, now));
    const network: NetworkTimingFigure | null = timing
      ? {
          slotMs: timing.slotMs, epoch: timing.epoch, epochSeconds: timing.epochSeconds, observedAt: timing.observedAt,
          // When the current epoch ends, as a TIME (not "seconds left"): it stays true while the reading ages.
          epochEndsAt: new Date(Date.parse(timing.observedAt) + Math.round(timing.epochEndsInSeconds * 1000)).toISOString(),
        }
      : null;
    // A staking rate needs the measured pace. Without it nothing new is derived this round.
    const [nativeStaking, jitosol, jupsol, lidoBacking] = await Promise.all([
      timing ? safely(() => readNativeStaking(activeRpc, timing, memo, now())) : Promise.resolve(null),
      safely(() => readJitoSolStaking(activeRpc, now())),
      // JupSOL passed vetting with JitoSOL (the top two liquid staking tokens, 2026-12-14): its rate is weighed too.
      safely(() => readLiquidStakingRate(activeRpc, JUPSOL_MINT, now())),
      safely(() => readLidoBacking(activeRpc, now())),
    ]);
    // A read that failed keeps the previous reading — with the time IT was read, never restamped.
    snapshot = {
      network: network ?? previous?.network ?? null,
      nativeStaking: nativeStaking ?? previous?.nativeStaking ?? null,
      liquidStaking: {
        jitosol: jitosol ?? previous?.liquidStaking.jitosol ?? null,
        jupsol: jupsol ?? previous?.liquidStaking.jupsol ?? null,
      },
      // NOT carried: a backing that could not be read this round is hidden, never shown from an old reading (2026-12-18).
      lidoBacking,
    };
  };

  const sampleKamino = async (source: KaminoUsdcSource): Promise<void> => {
    const read = await safely(() => source.readState());
    // A failed read leaves NOTHING: this section is only ever a fresh read. The samples are kept, so one
    // missed minute does not restart the three-minute wait.
    if (!read) { kaminoRaw = null; return; }
    const baseline = pickBaselineSample(kaminoSamples, read.sample);
    const measured = baseline ? realizedRatesBetween(baseline, read.sample) : null;
    // The published figure is asked for only when there is a measurement to check against it.
    const published = measured ? await safely(() => source.publishedSupplyApyPct()) : null;
    kaminoRaw = withRealizedRate(read.raw, measured, published);
    kaminoSamples = keepSamples(kaminoSamples, read.sample);
  };

  const get = async (): Promise<MarketData | null> => {
    if (!rpc) return null;
    if (now() - lastAttemptAt >= refreshMs && !inFlight) {
      lastAttemptAt = now();
      inFlight = refresh(rpc).catch(() => undefined).finally(() => { inFlight = null; });
    }
    if (kamino && now() - kaminoAttemptAt >= kaminoIntervalMs && !kaminoInFlight) {
      kaminoAttemptAt = now();
      kaminoInFlight = sampleKamino(kamino).catch(() => { kaminoRaw = null; }).finally(() => { kaminoInFlight = null; });
    }
    // The first request waits for the first reading; every later one is answered from memory. Nobody
    // waits for the Kamino sample: it has no rate until its second read anyway.
    if (!snapshot && inFlight) await inFlight;
    if (!snapshot) return null;
    return {
      schemaVersion: MARKET_DATA_SCHEMA_VERSION,
      // The server's clock NOW — what the app dates every figure against.
      generatedAt: new Date(now()).toISOString(),
      ...snapshot,
      kaminoUsdcLending: kaminoRaw,
    };
  };

  return {
    get,
    startBackground() {
      // Ticks several times per interval: a tick only starts a read that is DUE, so this costs nothing,
      // and a timer that fires a few milliseconds early cannot make a sample wait a whole extra interval.
      const timer = setInterval(() => { void get().catch(() => undefined); }, Math.max(1_000, Math.floor(Math.min(refreshMs, kaminoIntervalMs) / 6)));
      (timer as { unref?: () => void }).unref?.();
      void get().catch(() => undefined);
      return () => clearInterval(timer);
    },
  };
}

/** GET /api/market-data. 200 with the readings, or 503 when there is nothing to give yet. */
export function createMarketDataHandler(service: Pick<MarketDataService, "get">): () => Promise<{ status: 200; body: MarketData } | { status: 503; body: { error: "unavailable" } }> {
  return async () => {
    let data: MarketData | null = null;
    try { data = await service.get(); } catch { data = null; }
    return data ? { status: 200, body: data } : { status: 503, body: { error: "unavailable" } };
  };
}
