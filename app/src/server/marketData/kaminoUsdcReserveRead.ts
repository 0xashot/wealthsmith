/**
 * kaminoUsdcReserveRead — SERVER-ONLY. Reads the approved Kamino USDC reserve and produces the ONE raw
 * read the app's existing capacity / availability modules consume (`KlendDirectUsdcRawRead`), plus the
 * rate under the method Ashot approved on 2026-11-30.
 *
 * THE RATE METHOD (and why the old one was dropped). The earlier authority was "the official SDK
 * computes the rate, parameterized by a measured slot duration". The installed SDK scales every rate
 * by 500 / slotDurationMs; once slots shortened to about 215 ms that made it report 10.00% for a
 * reserve Kamino publishes at 4.17%. So the rate is no longer computed from a model at all:
 *
 *   MEASURED   what the reserve actually paid suppliers — the growth of its supplier exchange rate
 *              (total supply ÷ receipt-token supply) between two reads of the reserve a few minutes
 *              apart, annualized by the wall-clock time between the two states' last-update slots.
 *              No SDK rate math, no slot-duration assumption, no third party.
 *   CHECKED    against the figure Kamino publishes for the same reserve at the same time.
 *
 * Both numbers travel to the app, which shows the MEASURED one only when the two agree (the rule and
 * its tolerance live in klendDirectUsdcMarketData, where the app applies them itself). On 2026-11-30
 * a four-minute window measured 4.166% against a published 4.166%.
 *
 * EVERYTHING ELSE is plain account state, read with the SDK's account decoders (no rate math):
 * identity, raw capacity fields, the reserve's and the market's gate fields, and the supplier farm's
 * reward streams (the rate is "base only" solely while every stream is positively exhausted).
 *
 * FAIL CLOSED. Any missing account, wrong identity or decode error returns null and nothing is kept in
 * its place — this figure is only ever a fresh read. READ-ONLY: no wallet, no transaction, no signing.
 */
import {
  KLEND_DIRECT_USDC_IDENTITY, REALIZED_RATE_MAX_WINDOW_SECONDS, REALIZED_RATE_MIN_WINDOW_SECONDS,
  type KlendDirectUsdcRawRead, type KlendRealizedRate,
} from "../../suggestions/klendDirectUsdcMarketData";

const DEFAULT_PUBKEY = "11111111111111111111111111111111";
const SF_ONE = 1n << 60n;
const YEAR_SECONDS = 365 * 86_400;

/** One observation of the reserve's supplier accounting, at the slot the reserve was last updated. */
export interface KaminoReserveSample {
  /** The reserve's own last-update slot. */
  slot: number;
  /** That slot's block time, whole seconds. */
  unixSeconds: number;
  /** Total supply in scaled-fraction (2^60) units, as a decimal string. */
  totalSupplySf: string;
  /** Receipt-token (cToken) supply, raw units, as a decimal string. */
  cTokenSupply: string;
  /** The reserve's cumulative borrow rate (big scaled fraction), as a decimal string. */
  cumulativeBorrowRate: string;
}

/** The reserve is sampled this often; samples older than the longest usable window are dropped. */
export const KAMINO_SAMPLE_INTERVAL_MS = 30_000;

const big = (v: unknown): bigint => BigInt(String(v));
const growth = (newer: bigint, older: bigint): number => Number(((newer * 10n ** 18n) / older) - 10n ** 18n) / 1e18;
const apyPctFromApr = (apr: number): number => (Math.exp(apr) - 1) * 100;

/**
 * What the reserve paid between two samples, as yearly rates. Pure.
 * null when the two cannot be compared: the same or reversed slot, a window outside the bounds, a
 * shrinking exchange rate, or anything non-finite. Nothing is extrapolated from a too-short window.
 */
export function realizedRatesBetween(older: KaminoReserveSample, newer: KaminoReserveSample): { supplyApyPct: number; borrowApyPct: number; windowSeconds: number; fromSlot: number; toSlot: number } | null {
  try {
    const seconds = newer.unixSeconds - older.unixSeconds;
    if (!(newer.slot > older.slot) || !(seconds >= REALIZED_RATE_MIN_WINDOW_SECONDS) || !(seconds <= REALIZED_RATE_MAX_WINDOW_SECONDS)) return null;
    const [aSupply, bSupply, aC, bC] = [big(older.totalSupplySf), big(newer.totalSupplySf), big(older.cTokenSupply), big(newer.cTokenSupply)];
    const [aBorrow, bBorrow] = [big(older.cumulativeBorrowRate), big(newer.cumulativeBorrowRate)];
    if (aSupply <= 0n || bSupply <= 0n || aC <= 0n || bC <= 0n || aBorrow <= 0n || bBorrow <= 0n) return null;
    // exchange rate = totalSupply / cTokenSupply; its growth is (b.supply × a.c) / (a.supply × b.c) − 1
    const supplyGrowth = growth(bSupply * aC, aSupply * bC);
    const borrowGrowth = growth(bBorrow, aBorrow);
    if (!Number.isFinite(supplyGrowth) || !Number.isFinite(borrowGrowth) || supplyGrowth < 0 || borrowGrowth < 0) return null;
    const supplyApyPct = apyPctFromApr(supplyGrowth * (YEAR_SECONDS / seconds));
    const borrowApyPct = apyPctFromApr(borrowGrowth * (YEAR_SECONDS / seconds));
    if (!Number.isFinite(supplyApyPct) || !Number.isFinite(borrowApyPct)) return null;
    return { supplyApyPct, borrowApyPct, windowSeconds: seconds, fromSlot: older.slot, toSlot: newer.slot };
  } catch {
    return null;
  }
}

/** The oldest kept sample that makes a usable window with `newer`, or null. Pure. */
export function pickBaselineSample(samples: ReadonlyArray<KaminoReserveSample>, newer: KaminoReserveSample): KaminoReserveSample | null {
  for (const s of samples) {
    const seconds = newer.unixSeconds - s.unixSeconds;
    if (newer.slot > s.slot && seconds >= REALIZED_RATE_MIN_WINDOW_SECONDS && seconds <= REALIZED_RATE_MAX_WINDOW_SECONDS) return s;
  }
  return null;
}

/** Keep the new sample, drop ones too old to ever be a baseline again, and never keep two for one slot. Pure. */
export function keepSamples(samples: ReadonlyArray<KaminoReserveSample>, newer: KaminoReserveSample): KaminoReserveSample[] {
  const kept = samples.filter((s) => s.slot < newer.slot && newer.unixSeconds - s.unixSeconds <= REALIZED_RATE_MAX_WINDOW_SECONDS);
  return [...kept, newer];
}

interface FarmRewardInfo {
  token?: { mint?: unknown };
  rewardsAvailable?: unknown;
  rewardScheduleCurve?: { points?: Array<{ rewardPerTimeUnit?: unknown }> };
}
const isZero = (v: unknown): boolean => { try { return v != null && BigInt(String(v)) === 0n; } catch { return false; } };

/**
 * Are the supplier farm's reward streams all positively exhausted? Pure.
 *   true  — every configured stream has nothing available AND no emission at any point of its schedule
 *           (or no stream is configured at all);
 *   false — anything else, including a stream that cannot be read. "Cannot tell" is never "zero".
 */
export function rewardStreamsExhausted(rewardInfos: ReadonlyArray<FarmRewardInfo> | null | undefined): boolean {
  if (!Array.isArray(rewardInfos)) return false;
  for (const info of rewardInfos) {
    const mint = info?.token?.mint != null ? String(info.token.mint) : DEFAULT_PUBKEY;
    if (mint === DEFAULT_PUBKEY) continue; // an unused slot
    const points = info.rewardScheduleCurve?.points;
    if (!Array.isArray(points) || points.length === 0) return false;
    if (!isZero(info.rewardsAvailable)) return false;
    if (!points.every((p) => isZero(p?.rewardPerTimeUnit))) return false;
  }
  return true;
}

/** A borrow-rate curve is well formed when it starts at 0% utilization, ends at 100%, and never steps backwards. Pure. */
export function borrowRateCurveWellFormed(points: ReadonlyArray<{ utilizationRateBps?: unknown; borrowRateBps?: unknown }> | null | undefined): boolean {
  if (!Array.isArray(points) || points.length < 2) return false;
  let prevU = -1;
  let prevR = -1;
  for (const p of points) {
    const u = Number(p?.utilizationRateBps);
    const r = Number(p?.borrowRateBps);
    if (!Number.isFinite(u) || !Number.isFinite(r) || u < 0 || u > 10_000 || r < 0) return false;
    if (u < prevU || r < prevR) return false;
    prevU = u; prevR = r;
  }
  return Number(points[0]?.utilizationRateBps) === 0 && prevU === 10_000;
}

/** Everything one read of the chain gives: the sample for the rate, and the raw read without a rate yet. */
export interface KaminoUsdcStateRead {
  sample: KaminoReserveSample;
  /** The raw read with `realizedRate: null` — the service fills the rate in once it has a window. */
  raw: KlendDirectUsdcRawRead;
}

/** A big scaled fraction as the SDK decodes it: { value: [u64, u64, u64, u64] }, least significant first. */
function bigFractionToString(bsf: unknown): string {
  const limbs = (bsf as { value?: unknown[] } | null)?.value;
  if (!Array.isArray(limbs) || limbs.length === 0) throw new Error("bad_big_fraction");
  return limbs.reduce<bigint>((acc, limb, i) => acc + (big(limb) << BigInt(64 * i)), 0n).toString();
}

/**
 * Read the reserve, its market and its supplier farm once. `rpcUrl` is the server's own RPC; a caller
 * never supplies one. The SDKs are imported lazily so nothing loads them unless this figure is asked for.
 */
export async function readKaminoUsdcState(rpcUrl: string, now: () => number = Date.now): Promise<KaminoUsdcStateRead | null> {
  try {
    const [klendModule, farmsModule, kit]: [any, any, any] = await Promise.all([import("@kamino-finance/klend-sdk"), import("@kamino-finance/farms-sdk"), import("@solana/kit")]);
    // Both SDKs are CommonJS. Loaded from an ES module their exports can sit on the namespace or under
    // `default`, depending on the runtime — take whichever actually carries the decoder.
    const klend = klendModule?.Reserve ? klendModule : klendModule?.default;
    const farms = farmsModule?.FarmState ? farmsModule : farmsModule?.default;
    if (!klend?.Reserve || !klend?.LendingMarket || !farms?.FarmState) throw new Error("kamino_sdk_not_loaded");
    const rpc = kit.createSolanaRpc(rpcUrl);
    const programId = kit.address(KLEND_DIRECT_USDC_IDENTITY.klendProgramId);

    const [reserve, market, currentSlot] = await Promise.all([
      klend.Reserve.fetch(rpc, kit.address(KLEND_DIRECT_USDC_IDENTITY.reserveAddress), programId),
      klend.LendingMarket.fetch(rpc, kit.address(KLEND_DIRECT_USDC_IDENTITY.marketAddress), programId),
      rpc.getSlot({ commitment: "confirmed" }).send(),
    ]);
    if (!reserve || !market) return null;

    // Identity — by key, never by symbol. The app's snapshot builder checks these again.
    const liquidityMint = String(reserve.liquidity.mintPubkey);
    const cTokenMint = String(reserve.collateral.mintPubkey);
    if (liquidityMint !== KLEND_DIRECT_USDC_IDENTITY.liquidityMint || cTokenMint !== KLEND_DIRECT_USDC_IDENTITY.cTokenMint) return null;
    if (String(reserve.lendingMarket) !== KLEND_DIRECT_USDC_IDENTITY.marketAddress) return null;

    // Supplier accounting, exactly as the program keeps it:
    // total supply = available + borrowed − protocol fees − referrer fees (all but `available` in scaled fractions).
    const L = reserve.liquidity;
    const totalSupplySf = big(L.totalAvailableAmount) * SF_ONE + big(L.borrowedAmountSf) - big(L.accumulatedProtocolFeesSf) - big(L.accumulatedReferrerFeesSf) - big(L.pendingReferrerFeesSf);
    if (totalSupplySf <= 0n) return null;
    const lastUpdateSlot = Number(reserve.lastUpdate.slot);
    const blockTime = await blockTimeAtOrAfter(rpc, lastUpdateSlot);
    if (blockTime == null) return null;
    const sample: KaminoReserveSample = {
      slot: lastUpdateSlot,
      unixSeconds: blockTime,
      totalSupplySf: totalSupplySf.toString(),
      cTokenSupply: big(reserve.collateral.mintTotalSupply).toString(),
      cumulativeBorrowRate: bigFractionToString(L.cumulativeBorrowRateBsf),
    };

    // Rewards — the supplier farm's streams, read now. Unreadable is unresolved, never zero.
    const farmAddress = String(reserve.farmCollateral ?? DEFAULT_PUBKEY);
    const supplierFarmBound = farmAddress !== DEFAULT_PUBKEY;
    let rewardStreamsResolved = !supplierFarmBound;
    if (supplierFarmBound) {
      try {
        const farm = await farms.FarmState.fetch(rpc, kit.address(farmAddress));
        rewardStreamsResolved = farm != null && rewardStreamsExhausted(farm.rewardInfos);
      } catch {
        rewardStreamsResolved = false;
      }
    }

    const utilizationRatio = Number((big(L.borrowedAmountSf) * 1_000_000n) / totalSupplySf) / 1_000_000;
    const sourceSlot = Number(currentSlot);
    const raw: KlendDirectUsdcRawRead = {
      identity: {
        marketAddress: KLEND_DIRECT_USDC_IDENTITY.marketAddress,
        reserveAddress: KLEND_DIRECT_USDC_IDENTITY.reserveAddress,
        liquidityMint,
        cTokenMint,
        klendProgramId: KLEND_DIRECT_USDC_IDENTITY.klendProgramId,
        cluster: KLEND_DIRECT_USDC_IDENTITY.cluster,
      },
      // The SDK-ratio fields belong to the retired rate method and are not used once `realizedRate` is
      // present. They carry the utilization (plain state) and the reserve's configuration; the rate
      // ratios are filled from the measurement by the service, or left at 0 until there is one.
      apy: {
        utilizationRatio,
        supplyAprRatio: 0, supplyApyRatio: 0, borrowAprRatio: 0, borrowApyRatio: 0,
        protocolTakeRatePct: Number(reserve.config.protocolTakeRatePct),
        referralFeeBps: Number(market.referralFeeBps),
        rateCurveWellFormed: borrowRateCurveWellFormed(reserve.config.borrowRateCurve?.points),
        supplierFarmBound, rewardStreamsResolved, rewardApyPct: 0,
      },
      // No slot duration is involved in the measured rate.
      slotDuration: { measuredMs: null, observationSlot: null, windowsAgree: false },
      capacity: {
        depositLimitRaw: reserve.config.depositLimit != null ? String(reserve.config.depositLimit) : undefined,
        totalSupplySf: totalSupplySf.toString(),
        totalAvailableAmountRaw: String(L.totalAvailableAmount),
        borrowedAmountSf: String(L.borrowedAmountSf),
      },
      availability: {
        reserveStatus: Number(reserve.config.status),
        reserveVersion: Number(reserve.version),
        reserveEmergencyMode: Number(reserve.config.emergencyMode),
        blockCtokenUsage: Number(reserve.config.blockCtokenUsage),
        marketEmergencyMode: Number(market.emergencyMode),
        marketPermissioningAuthority: String(market.permissioningAuthority),
        marketPermissionedOps: Number(market.permissionedOps),
      },
      reserveSourceSlot: sourceSlot,
      marketSourceSlot: sourceSlot,
      observedAt: new Date(now()).toISOString(),
      assetDecimals: Number(L.mintDecimals),
      realizedRate: null,
    };
    if (![raw.apy.utilizationRatio, raw.apy.protocolTakeRatePct, raw.apy.referralFeeBps, raw.assetDecimals, ...Object.values(raw.availability).filter((v) => typeof v === "number")].every((n) => Number.isFinite(n as number))) return null;
    return { sample, raw };
  } catch (error) {
    // Operators only: MARKET_DATA_DEBUG=1 names the failure. Any URL is removed — an RPC URL carries a key.
    if (typeof process !== "undefined" && process.env?.MARKET_DATA_DEBUG === "1") {
      // eslint-disable-next-line no-console
      console.error(`[market-data] kamino reserve read failed: ${String((error as Error)?.message ?? error).replace(/https?:\/\/\S+/g, "<url>").slice(0, 200)}`);
    }
    return null;
  }
}

/** A slot can be skipped and have no block: use the next one that has. Whole seconds, or null. */
async function blockTimeAtOrAfter(rpc: any, slot: number): Promise<number | null> {
  for (let s = slot; s < slot + 12; s++) {
    try {
      const t = await rpc.getBlockTime(BigInt(s) as never).send();
      if (t !== null && t !== undefined && Number(t) > 0) return Number(t);
    } catch { /* skipped slot — try the next */ }
  }
  return null;
}

/** Kamino's own published supply APY for the reserve, in percent, or null. The CHECK, never the rate shown. */
export const KAMINO_PUBLISHED_RATES_URL = `https://api.kamino.finance/kamino-market/${KLEND_DIRECT_USDC_IDENTITY.marketAddress}/reserves/metrics` as const;
export const KAMINO_PUBLISHED_RATES_TIMEOUT_MS = 6_000;

export async function fetchKaminoPublishedSupplyApyPct(fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KAMINO_PUBLISHED_RATES_TIMEOUT_MS);
  try {
    const res = await fetchImpl(KAMINO_PUBLISHED_RATES_URL, { method: "GET", signal: controller.signal });
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return null;
    const row = rows.find((r) => r != null && typeof r === "object" && (r as { reserve?: unknown }).reserve === KLEND_DIRECT_USDC_IDENTITY.reserveAddress) as { supplyApy?: unknown } | undefined;
    const ratio = Number(row?.supplyApy);
    if (!row || !Number.isFinite(ratio) || ratio <= 0 || ratio > 1) return null;
    return ratio * 100;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Put a measurement and the published figure into the raw read. Pure. */
export function withRealizedRate(raw: KlendDirectUsdcRawRead, measured: ReturnType<typeof realizedRatesBetween>, publishedSupplyApyPct: number | null): KlendDirectUsdcRawRead {
  if (!measured || publishedSupplyApyPct == null) return { ...raw, realizedRate: null };
  const realizedRate: KlendRealizedRate = {
    supplyApyPct: measured.supplyApyPct,
    publishedSupplyApyPct,
    windowSeconds: measured.windowSeconds,
    fromSlot: measured.fromSlot,
    toSlot: measured.toSlot,
  };
  const supplyApr = Math.log(1 + measured.supplyApyPct / 100);
  const borrowApr = Math.log(1 + measured.borrowApyPct / 100);
  return {
    ...raw,
    apy: { ...raw.apy, supplyAprRatio: supplyApr, supplyApyRatio: measured.supplyApyPct / 100, borrowAprRatio: borrowApr, borrowApyRatio: measured.borrowApyPct / 100 },
    realizedRate,
  };
}
