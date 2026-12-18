/**
 * marketDataContracts — the ONE shape live market figures travel in, from our server to the app.
 *
 * THE RULE (Ashot, 2026-11-30): every market figure the app shows is live. No rate is written into the
 * code and none is read from a file somebody refreshes by hand. A figure is READ by the server, carries
 * when it was read, and is LEFT OUT when it cannot be read or has grown too old. There is no fallback
 * number: an absent figure is `null`, and whatever needed it is not shown.
 *
 * WHO DECIDES FRESHNESS. The app does — from `observedAt` and the windows below, against its own clock.
 * The server never sends a "fresh" flag the app would have to trust, and a server that stopped
 * refreshing cannot keep an old number alive: it ages out here.
 *
 * WHAT IS IN IT TODAY:
 *   network           how long a slot and an epoch last now (measured; wallet/epochTiming)
 *   nativeStaking     the approved validator's realized staking rate and its commission
 *   liquidStaking     JitoSOL's and JupSOL's realized rates (the two liquid staking tokens that passed vetting —
 *                     the top two, 2026-12-14 — weighed against native staking)
 *   kaminoUsdcLending the Kamino USDC reserve: its state, the rate it actually paid (measured on chain)
 *                     and Kamino's published figure it is checked against — as the raw read the app's
 *                     own capacity / availability / rate modules consume. It is dated by those modules
 *                     (2 to 5 minute windows), not by the windows below.
 *   lidoBacking       Lido's own SOL backing per stSOL, read from its state account (the stSOL exit, owner decision
 *                     2026-12-18). It has NO last-known-good on the server, and a short window here: a backing that
 *                     could not be read is hidden, never shown from an old reading.
 * Later stages add the staking comparison and the vault rate — each as one more nullable section, so an
 * old app and a new server (or the reverse) keep working.
 *
 * WHOSE CLOCK. `generatedAt` is the SERVER's time when the document was sent. The app dates every figure
 * against that (plus the time since it arrived), never against the user's own clock — see
 * marketDataStore. A wrong clock on the user's machine can therefore neither keep an old figure alive
 * nor hide a fresh one.
 *
 * Pure: no fetch, no clock of its own, no RPC.
 */
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import type { KlendDirectUsdcRawRead, KlendRealizedRate } from "../klendDirectUsdcMarketData";

export const MARKET_DATA_SCHEMA_VERSION = 1 as const;
export const MARKET_DATA_PATH = "/api/market-data";
export const JITOSOL_MINT = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn";
export const JUPSOL_MINT = "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v";

/** How long one epoch and one slot last, measured from the chain. */
export interface NetworkTimingFigure {
  slotMs: number;
  epoch: number;
  /** How long one whole epoch lasts at the measured pace. */
  epochSeconds: number;
  observedAt: string;
  /** When the CURRENT epoch ends, at the measured pace. Absent from a server that does not send it yet. */
  epochEndsAt?: string;
}

/** The approved validator: what its stakers earned, as a yearly rate, and what it keeps. */
export interface NativeStakingFigure {
  voteAccount: string;
  /** Realized: the last completed epoch's reward to stakers, compounded over a year at the measured pace. */
  apyPct: number;
  commissionPct: number;
  /** The completed epoch the reward was read from. */
  rewardEpoch: number;
  observedAt: string;
}

/** A liquid staking token's realized rate, read from its stake pool. */
export interface LiquidStakingFigure {
  mint: string;
  apyPct: number;
  observedAt: string;
}

/**
 * Lido's backing per stSOL (2026-12-18): the SOL Lido's records hold for each stSOL — its state account's exchange rate,
 * `sol_balance / st_sol_supply`, as Lido last computed it (`computedInEpoch`). Read on the SERVER only (stsolBackingGap).
 * A figure Lido's program CANNOT pay out today (withdrawals fail): shown only as what the market sells below.
 */
export interface LidoBackingFigure {
  solPerStSol: number;
  computedInEpoch: number;
  observedAt: string;
}

export interface MarketData {
  schemaVersion: typeof MARKET_DATA_SCHEMA_VERSION;
  generatedAt: string;
  network: NetworkTimingFigure | null;
  nativeStaking: NativeStakingFigure | null;
  /** `jupsol` is absent from a server that predates it (2026-12-14): then JupSOL has no live rate. */
  liquidStaking: { jitosol: LiquidStakingFigure | null; jupsol?: LiquidStakingFigure | null };
  /** One raw read of the Kamino USDC reserve, or null. Judged by klendDirectUsdcMarketData, not here. */
  kaminoUsdcLending: KlendDirectUsdcRawRead | null;
  /** Lido's backing per stSOL (2026-12-18). Absent from a server that predates it: then no gap is shown. */
  lidoBacking?: LidoBackingFigure | null;
}

/**
 * How old a figure may be and still be shown.
 *
 * - A staking rate is one reading per epoch (about a day), so it cannot change faster than that; 36 hours
 *   lets one refresh cycle fail without the card vanishing, and no more.
 * - The slot length moves slowly (windows from 10,000 to 2,000,000 slots agreed within 0.5% on
 *   2026-11-30) and only feeds "about N" wording, so 6 hours.
 */
export const MARKET_DATA_MAX_AGE_MS = {
  network: 6 * 60 * 60 * 1000,
  nativeStaking: 36 * 60 * 60 * 1000,
  liquidStaking: 36 * 60 * 60 * 1000,
  // The server re-reads it every 5 minutes and keeps no old reading; 20 minutes lets a poll or two be missed and no
  // more — the decision is "never an old number" (2026-12-18).
  lidoBacking: 20 * 60 * 1000,
} as const;
/** A reading stamped further in the future than this is a broken clock, not a fresh figure. */
export const MARKET_DATA_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/** A staking rate outside this is a fault in the reading, never a real rate: left out, not clamped. */
export const STAKING_APY_SANITY_RANGE_PCT = { min: 0.5, max: 20 } as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isoTime = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
/** Lido's backing per stSOL outside this is a fault in the reading (it was 1.2963 on 2026-12-18). */
export const LIDO_BACKING_SANITY_RANGE = { min: 1, max: 2 } as const;
const saneApy = (v: unknown): v is number => finite(v) && v >= STAKING_APY_SANITY_RANGE_PCT.min && v <= STAKING_APY_SANITY_RANGE_PCT.max;

function readNetwork(v: unknown): NetworkTimingFigure | null {
  if (!isObject(v)) return null;
  const { slotMs, epoch, epochSeconds, observedAt, epochEndsAt } = v;
  if (!finite(slotMs) || slotMs < 50 || slotMs > 2_000) return null;
  if (!finite(epoch) || epoch < 0 || !Number.isInteger(epoch)) return null;
  // An epoch between an hour and a week: anything else is a fault in the reading.
  if (!finite(epochSeconds) || epochSeconds < 3_600 || epochSeconds > 7 * 86_400) return null;
  if (!isoTime(observedAt)) return null;
  // The epoch's end is optional, and kept only when it lies within one epoch after the reading — anything
  // else is a fault in it, and the figure is simply not carried (the rest of the reading stands).
  const endsAfterMs = isoTime(epochEndsAt) ? Date.parse(epochEndsAt) - Date.parse(observedAt) : Number.NaN;
  const ends = Number.isFinite(endsAfterMs) && endsAfterMs >= 0 && endsAfterMs <= epochSeconds * 1000 * 1.05;
  return { slotMs, epoch, epochSeconds, observedAt, ...(ends ? { epochEndsAt: epochEndsAt as string } : {}) };
}

function readNativeStaking(v: unknown): NativeStakingFigure | null {
  if (!isObject(v)) return null;
  const { voteAccount, apyPct, commissionPct, rewardEpoch, observedAt } = v;
  // The figure is for the ONE approved validator. A rate for any other is not this card's rate.
  if (voteAccount !== NATIVE_STAKE_VOTE_ACCOUNT) return null;
  if (!saneApy(apyPct)) return null;
  if (!finite(commissionPct) || commissionPct < 0 || commissionPct > 100) return null;
  if (!finite(rewardEpoch) || rewardEpoch < 0 || !Number.isInteger(rewardEpoch)) return null;
  if (!isoTime(observedAt)) return null;
  return { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct, commissionPct, rewardEpoch, observedAt };
}

function readLiquidStaking(v: unknown, mint: string): LiquidStakingFigure | null {
  if (!isObject(v)) return null;
  if (v.mint !== mint || !saneApy(v.apyPct) || !isoTime(v.observedAt)) return null;
  return { mint, apyPct: v.apyPct, observedAt: v.observedAt };
}

function readLidoBacking(v: unknown): LidoBackingFigure | null {
  if (!isObject(v)) return null;
  const { solPerStSol, computedInEpoch, observedAt } = v;
  if (!finite(solPerStSol) || solPerStSol < LIDO_BACKING_SANITY_RANGE.min || solPerStSol > LIDO_BACKING_SANITY_RANGE.max) return null;
  if (!finite(computedInEpoch) || computedInEpoch < 0 || !Number.isInteger(computedInEpoch)) return null;
  if (!isoTime(observedAt)) return null;
  return { solPerStSol, computedInEpoch, observedAt };
}

const str = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 80;
const digits = (v: unknown): v is string => typeof v === "string" && /^[0-9]{1,60}$/.test(v);
const optDigits = (v: unknown): v is string | undefined => v === undefined || digits(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
const numOrNull = (v: unknown): v is number | null => v === null || finite(v);

function readRealizedRate(v: unknown): KlendRealizedRate | null | undefined {
  if (v === null) return null;
  if (!isObject(v)) return undefined;
  const { supplyApyPct, publishedSupplyApyPct, windowSeconds, fromSlot, toSlot } = v;
  if (![supplyApyPct, publishedSupplyApyPct, windowSeconds, fromSlot, toSlot].every(finite)) return undefined;
  return { supplyApyPct: supplyApyPct as number, publishedSupplyApyPct: publishedSupplyApyPct as number, windowSeconds: windowSeconds as number, fromSlot: fromSlot as number, toSlot: toSlot as number };
}

/**
 * The Kamino USDC raw read, checked FIELD BY FIELD and rebuilt from only the fields the app's modules
 * read — nothing extra is carried through. Whether the read is the right reserve, fresh, and whether its
 * measured rate agrees with the published one is decided by klendDirectUsdcMarketData; this only refuses
 * a document that is not shaped like a read at all. A read whose rate part is malformed is refused whole
 * rather than passed on as "a read with no rate field" — that would send it down the retired SDK path.
 */
export function readKaminoUsdcRawRead(v: unknown): KlendDirectUsdcRawRead | null {
  if (!isObject(v)) return null;
  const { identity: id, apy, slotDuration: sd, capacity: cap, availability: av } = v;
  if (!isObject(id) || !isObject(apy) || !isObject(sd) || !isObject(cap) || !isObject(av)) return null;
  if (![id.marketAddress, id.reserveAddress, id.liquidityMint, id.cTokenMint, id.klendProgramId, id.cluster].every(str)) return null;
  const ratios = [apy.utilizationRatio, apy.supplyAprRatio, apy.supplyApyRatio, apy.borrowAprRatio, apy.borrowApyRatio, apy.protocolTakeRatePct, apy.referralFeeBps, apy.rewardApyPct];
  if (!ratios.every(finite) || ![apy.rateCurveWellFormed, apy.supplierFarmBound, apy.rewardStreamsResolved].every(bool)) return null;
  if (!numOrNull(sd.measuredMs) || !numOrNull(sd.observationSlot) || !bool(sd.windowsAgree)) return null;
  if (!optDigits(cap.depositLimitRaw) || !optDigits(cap.totalSupplySf) || !optDigits(cap.totalAvailableAmountRaw) || !optDigits(cap.borrowedAmountSf)) return null;
  const gates = [av.reserveStatus, av.reserveVersion, av.reserveEmergencyMode, av.blockCtokenUsage, av.marketEmergencyMode, av.marketPermissionedOps];
  if (!gates.every(finite) || !str(av.marketPermissioningAuthority)) return null;
  if (!(v.reserveSourceSlot === undefined || finite(v.reserveSourceSlot)) || !(v.marketSourceSlot === undefined || finite(v.marketSourceSlot))) return null;
  if (!(v.observedAt === null || isoTime(v.observedAt)) || !finite(v.assetDecimals)) return null;
  const realizedRate = readRealizedRate(v.realizedRate);
  if (realizedRate === undefined) return null;
  return {
    identity: { marketAddress: id.marketAddress as string, reserveAddress: id.reserveAddress as string, liquidityMint: id.liquidityMint as string, cTokenMint: id.cTokenMint as string, klendProgramId: id.klendProgramId as string, cluster: id.cluster as string },
    apy: {
      utilizationRatio: apy.utilizationRatio as number, supplyAprRatio: apy.supplyAprRatio as number, supplyApyRatio: apy.supplyApyRatio as number,
      borrowAprRatio: apy.borrowAprRatio as number, borrowApyRatio: apy.borrowApyRatio as number,
      protocolTakeRatePct: apy.protocolTakeRatePct as number, referralFeeBps: apy.referralFeeBps as number, rateCurveWellFormed: apy.rateCurveWellFormed as boolean,
      supplierFarmBound: apy.supplierFarmBound as boolean, rewardStreamsResolved: apy.rewardStreamsResolved as boolean, rewardApyPct: apy.rewardApyPct as number,
    },
    slotDuration: { measuredMs: sd.measuredMs as number | null, observationSlot: sd.observationSlot as number | null, windowsAgree: sd.windowsAgree as boolean },
    capacity: {
      depositLimitRaw: cap.depositLimitRaw as string | undefined, totalSupplySf: cap.totalSupplySf as string | undefined,
      ...(cap.totalAvailableAmountRaw !== undefined ? { totalAvailableAmountRaw: cap.totalAvailableAmountRaw as string } : {}),
      ...(cap.borrowedAmountSf !== undefined ? { borrowedAmountSf: cap.borrowedAmountSf as string } : {}),
    },
    availability: {
      reserveStatus: av.reserveStatus as number, reserveVersion: av.reserveVersion as number, reserveEmergencyMode: av.reserveEmergencyMode as number, blockCtokenUsage: av.blockCtokenUsage as number,
      marketEmergencyMode: av.marketEmergencyMode as number, marketPermissioningAuthority: av.marketPermissioningAuthority as string, marketPermissionedOps: av.marketPermissionedOps as number,
    },
    reserveSourceSlot: v.reserveSourceSlot as number | undefined,
    marketSourceSlot: v.marketSourceSlot as number | undefined,
    observedAt: v.observedAt as string | null,
    assetDecimals: v.assetDecimals as number,
    // ALWAYS present on a read that came from the server: the realized method, or no rate.
    realizedRate,
  };
}

/**
 * Read what the server sent. Each section stands alone: a missing or malformed one becomes `null` and
 * the others are kept. Only a response that is not this document at all returns `null` overall.
 */
export function parseMarketData(raw: unknown): MarketData | null {
  if (!isObject(raw)) return null;
  if (raw.schemaVersion !== MARKET_DATA_SCHEMA_VERSION) return null;
  if (!isoTime(raw.generatedAt)) return null;
  const liquid = isObject(raw.liquidStaking) ? raw.liquidStaking : {};
  return {
    schemaVersion: MARKET_DATA_SCHEMA_VERSION,
    generatedAt: raw.generatedAt,
    network: readNetwork(raw.network),
    nativeStaking: readNativeStaking(raw.nativeStaking),
    liquidStaking: { jitosol: readLiquidStaking(liquid.jitosol, JITOSOL_MINT), jupsol: readLiquidStaking(liquid.jupsol, JUPSOL_MINT) },
    kaminoUsdcLending: readKaminoUsdcRawRead(raw.kaminoUsdcLending),
    lidoBacking: readLidoBacking(raw.lidoBacking),
  };
}

/** Is a reading stamped `observedAt` still inside its window at `nowMs`? */
export function withinMarketDataWindow(observedAt: string, maxAgeMs: number, nowMs: number): boolean {
  const at = Date.parse(observedAt);
  if (!Number.isFinite(at) || !Number.isFinite(nowMs)) return false;
  const age = nowMs - at;
  return age <= maxAgeMs && age >= -MARKET_DATA_MAX_CLOCK_SKEW_MS;
}

/** The figure if it may still be shown at `nowMs`, otherwise null. These are the only doors to a figure. */
export function liveNetworkTiming(data: MarketData | null | undefined, nowMs: number): NetworkTimingFigure | null {
  const f = data?.network ?? null;
  return f && withinMarketDataWindow(f.observedAt, MARKET_DATA_MAX_AGE_MS.network, nowMs) ? f : null;
}
export function liveNativeStaking(data: MarketData | null | undefined, nowMs: number): NativeStakingFigure | null {
  const f = data?.nativeStaking ?? null;
  return f && withinMarketDataWindow(f.observedAt, MARKET_DATA_MAX_AGE_MS.nativeStaking, nowMs) ? f : null;
}
export function liveJitoSolStaking(data: MarketData | null | undefined, nowMs: number): LiquidStakingFigure | null {
  const f = data?.liquidStaking.jitosol ?? null;
  return f && withinMarketDataWindow(f.observedAt, MARKET_DATA_MAX_AGE_MS.liquidStaking, nowMs) ? f : null;
}
export function liveJupSolStaking(data: MarketData | null | undefined, nowMs: number): LiquidStakingFigure | null {
  const f = data?.liquidStaking.jupsol ?? null;
  return f && withinMarketDataWindow(f.observedAt, MARKET_DATA_MAX_AGE_MS.liquidStaking, nowMs) ? f : null;
}
export function liveLidoBacking(data: MarketData | null | undefined, nowMs: number): LidoBackingFigure | null {
  const f = data?.lidoBacking ?? null;
  return f && withinMarketDataWindow(f.observedAt, MARKET_DATA_MAX_AGE_MS.lidoBacking, nowMs) ? f : null;
}

/**
 * The figures that may be shown RIGHT NOW — each already checked against its age window at `checkedAt`.
 * This is what the suggestion engine receives: it never sees a figure it would have to date itself, and
 * it has no clock of its own (its `generatedAt` is the time prices were applied, not the time now).
 */
export interface LiveMarketFigures {
  network: NetworkTimingFigure | null;
  nativeStaking: NativeStakingFigure | null;
  jitoSol: LiquidStakingFigure | null;
  /** JupSOL's live rate (2026-12-14). Absent or null → JupSOL is not weighed. */
  jupSol?: LiquidStakingFigure | null;
  /** Seconds until the current epoch ends, at `checkedAt` — null/absent when unknown or already past. */
  epochEndsInSeconds?: number | null;
  /** Lido's backing per stSOL (2026-12-18). Absent or null → no gap is shown, on the card or in the review. */
  lidoBacking?: LidoBackingFigure | null;
}

export const NO_LIVE_MARKET_FIGURES: LiveMarketFigures = { network: null, nativeStaking: null, jitoSol: null, jupSol: null, lidoBacking: null };

export function liveMarketFigures(data: MarketData | null | undefined, checkedAtMs: number): LiveMarketFigures {
  const network = liveNetworkTiming(data, checkedAtMs);
  const endsInMs = network?.epochEndsAt ? Date.parse(network.epochEndsAt) - checkedAtMs : Number.NaN;
  return {
    network,
    nativeStaking: liveNativeStaking(data, checkedAtMs),
    jitoSol: liveJitoSolStaking(data, checkedAtMs),
    jupSol: liveJupSolStaking(data, checkedAtMs),
    lidoBacking: liveLidoBacking(data, checkedAtMs),
    // Past its end (an older reading): the epoch has turned, and how long the new one has left is not known.
    ...(Number.isFinite(endsInMs) && endsInMs > 0 ? { epochEndsInSeconds: Math.round(endsInMs / 1000) } : {}),
  };
}

/**
 * "about 1 day", "about 14 hours", "about 1.5 days" — how long an epoch lasts, in words a person plans
 * by. Always "about": it is a measurement of a pace that drifts. null when unknown.
 */
export function epochLengthText(epochSeconds: number | null | undefined): string | null {
  if (!finite(epochSeconds) || epochSeconds <= 0) return null;
  const hours = epochSeconds / 3600;
  if (hours < 20) { const h = Math.max(1, Math.round(hours)); return `about ${h} ${h === 1 ? "hour" : "hours"}`; }
  const days = Math.round((hours / 24) * 2) / 2;
  return `about ${days} ${days === 1 ? "day" : "days"}`;
}
