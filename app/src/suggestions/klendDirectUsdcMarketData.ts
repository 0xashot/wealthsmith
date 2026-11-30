/**
 * klendDirectUsdcMarketData — Step 16H-S.4. The single canonical, read-only live-market snapshot for
 * the exact Kamino Direct USDC reserve. It takes ONE raw reserve+market read (deduplicated — every
 * output derives from the same read) and delegates to the existing exact calculation modules
 * (klendReserveApyDerivation, klendReserveCapacity, klendReserveAvailability). It reimplements none of
 * their business logic and it performs no network I/O itself — a thin hook fetches, this pure builder
 * calculates, the runtime adapter evaluates.
 *
 * SOURCE AUTHORITY. Values come from on-chain reserve/market accounts only. The Kamino API is never a
 * production authority for APY, capacity, availability, or accounting. There is no hardcoded slot
 * duration, no cached fixture APY, no app-display APY, no DefiLlama rate, and no default availability.
 *
 * RATE AUTHORITY SINCE 2026-11-30 (Ashot's decision). When the read carries a `realizedRate`, the APY
 * is what the reserve ACTUALLY PAID suppliers — measured on chain as the growth of its supplier exchange
 * rate between two reads a few minutes apart — and it is used only when it agrees with the figure Kamino
 * publishes for the same reserve. The published figure is the CHECK; the number shown is the measured
 * one, so the sentence above still holds. This replaced "the SDK computes the rate from a measured slot
 * duration": once slots shortened to about 215 ms the installed SDK's 500/slotMs scaling made it report
 * 10.00% for a reserve that published, and really paid, 4.17%. A read with no `realizedRate` field at
 * all (older fixtures) still takes the SDK path below; a read that carries `realizedRate: null` — the
 * server could not establish one — has no rate.
 *
 * FAIL-CLOSED. Any identity mismatch, missing source slot, stale read, skew beyond the approved bound,
 * or unresolved calculation makes the corresponding output unresolved/stale — which the runtime adapter
 * turns into an exact suppression reason. Stale and fresh values are never merged into an eligible result.
 */
import { deriveKlendReserveApy, type ApyDerivationInputs } from "./klendReserveApyDerivation";
import { deriveKlendReserveCapacity, type CapacityInputs, CAPACITY_TTL_MS, MAX_CAPACITY_SLOT_AGE } from "./klendReserveCapacity";
import { evaluateDepositAvailability, type DepositAvailabilityInputs, AVAILABILITY_TTL_MS, MAX_AVAILABILITY_SLOT_SKEW } from "./klendReserveAvailability";
import { MEASUREMENT_TTL_MS, MAX_RESERVE_MEASUREMENT_SLOT_SKEW } from "./solanaSlotDurationEstimator";
import type { DirectLendingRuntimeInput } from "./directUsdcLendingRuntimeAdapter";

/* ------------------------------------------------------------------ *
 * Exact product identity — every read must match, or the snapshot is invalid.
 * ------------------------------------------------------------------ */
export const KLEND_DIRECT_USDC_IDENTITY = {
  candidateId: "kamino_usdc_lending",
  marketAddress: "7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF",
  reserveAddress: "D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59",
  liquidityMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  cTokenMint: "B8V6WVjPxW1UGwVDfxH2d2r8SyT4cqn7dQRK6XneVa7D",
  klendProgramId: "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD",
  cluster: "mainnet-beta",
} as const;

/* ------------------------------------------------------------------ *
 * One raw read — the exact fields a single reserve+market fetch provides. The hook fills these from
 * on-chain accounts (SDK-native ratios for APY; raw u64/sf for capacity; deployed gate fields for
 * availability) plus a deterministic measured slot duration. No field is optional-favourable: a
 * missing required field fails closed.
 * ------------------------------------------------------------------ */
export interface KlendDirectUsdcRawRead {
  identity: { marketAddress: string; reserveAddress: string; liquidityMint: string; cTokenMint: string; klendProgramId: string; cluster: string };

  /** APY: SDK-native decimal ratios read from the reserve (already the module's expected inputs). */
  apy: {
    utilizationRatio: number; supplyAprRatio: number; supplyApyRatio: number; borrowAprRatio: number; borrowApyRatio: number;
    protocolTakeRatePct: number; referralFeeBps: number; rateCurveWellFormed: boolean;
    supplierFarmBound: boolean; rewardStreamsResolved: boolean; rewardApyPct: number; // 0 while exhausted
  };
  /** Deterministic measured slot duration + its observation (never a hardcoded constant). */
  slotDuration: { measuredMs: number | null; observationSlot: number | null; windowsAgree: boolean };

  /** Capacity: raw u64 / scaled-fraction (2^60) — the exact on-chain-matching path. */
  capacity: { depositLimitRaw: string | undefined; totalSupplySf: string | undefined; totalAvailableAmountRaw?: string; borrowedAmountSf?: string };

  /** Availability: deployed gate fields. */
  availability: {
    reserveStatus: number; reserveVersion: number; reserveEmergencyMode: number; blockCtokenUsage: number;
    marketEmergencyMode: number; marketPermissioningAuthority: string; marketPermissionedOps: number;
  };

  /** Provenance for freshness/skew. */
  reserveSourceSlot: number | undefined;
  marketSourceSlot: number | undefined;
  observedAt: string | null;
  assetDecimals: number;

  /**
   * THE RATE AUTHORITY when present (see the header). `null` = the server could not establish a
   * measurement, so there is no rate. Absent = a read from before this method (SDK path).
   */
  realizedRate?: KlendRealizedRate | null;
}

/** What the reserve paid suppliers over a short window, and the published figure it is checked against. */
export interface KlendRealizedRate {
  /** Measured: growth of the supplier exchange rate between two reads, annualized and compounded. Percent. */
  supplyApyPct: number;
  /** Kamino's own published supply APY for the reserve, read at the same time. Percent. The check, never the rate shown. */
  publishedSupplyApyPct: number;
  /** Wall-clock time between the two reads' last-update slots. */
  windowSeconds: number;
  fromSlot: number;
  toSlot: number;
}

/** The two reads must be at least this far apart: block times are whole seconds, so 3 minutes bounds the timing error near 0.6%. */
export const REALIZED_RATE_MIN_WINDOW_SECONDS = 180;
/** …and no further apart: beyond 15 minutes the measurement describes a past rate. */
export const REALIZED_RATE_MAX_WINDOW_SECONDS = 900;
/**
 * Measured and published must agree within 10% of the published figure (4.17% ± 0.42 points). The
 * measurement averages a few minutes and the published figure is the rate right now, so they differ a
 * little whenever utilization moves; a model or a feed that has gone wrong differs by far more (the
 * SDK was off by 140%). Outside the tolerance there is NO rate — neither number is preferred.
 */
export const REALIZED_RATE_AGREEMENT_TOLERANCE = 0.10;
/** A lending rate outside this is a fault in the reading. Never clamped. */
export const REALIZED_RATE_SANITY_RANGE_PCT = { min: 0.01, max: 50 } as const;
/** The measurement's newer read must be this close to the reserve read it travels with (the capacity bound). */
export const REALIZED_RATE_MAX_SLOT_AGE = MAX_CAPACITY_SLOT_AGE;
export const KLEND_REALIZED_RATE_CALCULATION_VERSION = "realized-1.0.0" as const;

export type RealizedRateFailure = "realized_rate_unavailable" | "realized_rate_malformed" | "realized_rate_window_out_of_bounds" | "realized_rate_out_of_range" | "realized_rate_disagrees_with_published" | "realized_rate_not_current";

/** Is the measurement usable — and if so, what is the rate? Pure. The app applies this itself; nothing the server asserts is trusted. */
export function assessRealizedRate(r: KlendRealizedRate | null | undefined, reserveSourceSlot: number | undefined): { ok: true; supplyApyPct: number } | { ok: false; failure: RealizedRateFailure } {
  if (r == null) return { ok: false, failure: "realized_rate_unavailable" };
  const nums = [r.supplyApyPct, r.publishedSupplyApyPct, r.windowSeconds, r.fromSlot, r.toSlot];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return { ok: false, failure: "realized_rate_malformed" };
  if (!(r.toSlot > r.fromSlot)) return { ok: false, failure: "realized_rate_malformed" };
  if (r.windowSeconds < REALIZED_RATE_MIN_WINDOW_SECONDS || r.windowSeconds > REALIZED_RATE_MAX_WINDOW_SECONDS) return { ok: false, failure: "realized_rate_window_out_of_bounds" };
  const { min, max } = REALIZED_RATE_SANITY_RANGE_PCT;
  if (r.supplyApyPct < min || r.supplyApyPct > max || r.publishedSupplyApyPct < min || r.publishedSupplyApyPct > max) return { ok: false, failure: "realized_rate_out_of_range" };
  if (Math.abs(r.supplyApyPct - r.publishedSupplyApyPct) > r.publishedSupplyApyPct * REALIZED_RATE_AGREEMENT_TOLERANCE) return { ok: false, failure: "realized_rate_disagrees_with_published" };
  if (reserveSourceSlot == null || r.toSlot > reserveSourceSlot || reserveSourceSlot - r.toSlot > REALIZED_RATE_MAX_SLOT_AGE) return { ok: false, failure: "realized_rate_not_current" };
  return { ok: true, supplyApyPct: r.supplyApyPct };
}

export type MarketFreshness = "fresh" | "stale" | "unresolved";

export interface KlendDirectUsdcMarketSnapshot {
  identityValid: boolean;
  invalidationReason: string | null;
  apy: {
    baseSupplyApyPct: number | null; rewardApyPct: number; totalApyPct: number | null;
    rateKind: "estimated_variable_apy"; measuredSlotDurationMs: number | null; calculationVersion: string | null;
    sourceSlot: number | null; observedAt: string | null; freshness: MarketFreshness; invalidationReason: string | null;
    /** Which method produced the rate. Absent on snapshots built before the realized method existed. */
    rateAuthority?: "sdk_measured_slot" | "realized_onchain_checked_against_published";
  };
  capacity: {
    remainingCapacityRaw: string | null; remainingCapacityTokenAmount: number | null; capacityKind: string;
    sourceSlot: number | null; freshness: MarketFreshness; invalidationReason: string | null;
  };
  availability: {
    depositsMechanicallyAllowed: boolean; availabilityState: string; blockingReasons: string[];
    marketEmergencyState: string | null; reserveEmergencyState: string | null;
    sourceSlot: number | null; freshness: MarketFreshness;
  };
  overallFreshness: MarketFreshness;
}

function skewOk(reserveSlot: number | undefined, marketSlot: number | undefined, maxSkew: number): boolean {
  if (reserveSlot == null || marketSlot == null) return false;
  return Math.abs(reserveSlot - marketSlot) <= maxSkew;
}

function ageFreshness(observedAt: string | null, nowMs: number, ttlMs: number): MarketFreshness {
  if (!observedAt) return "unresolved";
  const t = Date.parse(observedAt);
  if (Number.isNaN(t)) return "unresolved";
  return nowMs - t <= ttlMs ? "fresh" : "stale";
}

/** Build the canonical snapshot from ONE raw read. Pure; delegates to the exact calc modules. */
export function buildKlendDirectUsdcMarketSnapshot(raw: KlendDirectUsdcRawRead, nowMs: number): KlendDirectUsdcMarketSnapshot {
  // Exact identity + owner check (the caller must have read the exact accounts).
  const id = raw.identity;
  const identityValid =
    id.marketAddress === KLEND_DIRECT_USDC_IDENTITY.marketAddress &&
    id.reserveAddress === KLEND_DIRECT_USDC_IDENTITY.reserveAddress &&
    id.liquidityMint === KLEND_DIRECT_USDC_IDENTITY.liquidityMint &&
    id.cTokenMint === KLEND_DIRECT_USDC_IDENTITY.cTokenMint &&
    id.klendProgramId === KLEND_DIRECT_USDC_IDENTITY.klendProgramId &&
    id.cluster === KLEND_DIRECT_USDC_IDENTITY.cluster;

  if (!identityValid) {
    const unresolved: MarketFreshness = "unresolved";
    return {
      identityValid: false,
      invalidationReason: "identity_mismatch",
      apy: { baseSupplyApyPct: null, rewardApyPct: 0, totalApyPct: null, rateKind: "estimated_variable_apy", measuredSlotDurationMs: null, calculationVersion: null, sourceSlot: null, observedAt: null, freshness: unresolved, invalidationReason: "identity_mismatch" },
      capacity: { remainingCapacityRaw: null, remainingCapacityTokenAmount: null, capacityKind: "unresolved", sourceSlot: null, freshness: unresolved, invalidationReason: "identity_mismatch" },
      availability: { depositsMechanicallyAllowed: false, availabilityState: "unresolved", blockingReasons: ["identity_mismatch"], marketEmergencyState: null, reserveEmergencyState: null, sourceSlot: null, freshness: unresolved },
      overallFreshness: unresolved,
    };
  }

  // ---- Capacity (delegated) ----
  const capacityInputs: CapacityInputs = {
    identity: { candidateId: KLEND_DIRECT_USDC_IDENTITY.candidateId, marketAddress: id.marketAddress, reserveAddress: id.reserveAddress, liquidityMint: id.liquidityMint, cTokenMint: id.cTokenMint, klendProgram: id.klendProgramId, cluster: id.cluster, assetDecimals: raw.assetDecimals },
    depositLimitRaw: raw.capacity.depositLimitRaw,
    totalSupplySf: raw.capacity.totalSupplySf,
    totalAvailableAmountRaw: raw.capacity.totalAvailableAmountRaw,
    borrowedAmountSf: raw.capacity.borrowedAmountSf,
    reserveSourceSlot: raw.reserveSourceSlot,
    currentSlot: raw.marketSourceSlot ?? raw.reserveSourceSlot ?? 0,
    observedAt: raw.observedAt ?? "",
    nowMs,
  };
  const cap = deriveKlendReserveCapacity(capacityInputs);
  const capAgeFresh = ageFreshness(raw.observedAt, nowMs, CAPACITY_TTL_MS);
  const capSlotFresh = raw.reserveSourceSlot != null && (raw.marketSourceSlot == null || Math.abs((raw.marketSourceSlot ?? raw.reserveSourceSlot) - raw.reserveSourceSlot) <= MAX_CAPACITY_SLOT_AGE);
  const capacityFreshness: MarketFreshness = !cap.ok ? "unresolved" : capAgeFresh === "fresh" && capSlotFresh ? "fresh" : "stale";

  // ---- Availability (delegated) — never inferred from capacity alone ----
  const availInputs: DepositAvailabilityInputs = {
    identity: { candidateId: KLEND_DIRECT_USDC_IDENTITY.candidateId, marketAddress: id.marketAddress, reserveAddress: id.reserveAddress, liquidityMint: id.liquidityMint, cTokenMint: id.cTokenMint, klendProgram: id.klendProgramId, cluster: id.cluster, assetDecimals: raw.assetDecimals, tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
    reserveStatus: raw.availability.reserveStatus,
    reserveVersion: raw.availability.reserveVersion,
    reserveEmergencyMode: raw.availability.reserveEmergencyMode,
    blockCtokenUsage: raw.availability.blockCtokenUsage,
    marketEmergencyMode: raw.availability.marketEmergencyMode,
    marketPermissioningAuthority: raw.availability.marketPermissioningAuthority,
    marketPermissionedOps: raw.availability.marketPermissionedOps,
    remainingCapacityRaw: cap.remainingCapacityRaw,
    remainingCapacityTokenAmount: cap.remainingCapacityTokenAmount,
    capacityIsFresh: capacityFreshness === "fresh",
    isOverConfiguredLimit: cap.remainingCapacityTokenAmount != null && cap.remainingCapacityTokenAmount <= 0,
    reserveSourceSlot: raw.reserveSourceSlot,
    marketSourceSlot: raw.marketSourceSlot,
    observedAt: raw.observedAt ?? "",
    nowMs,
  };
  const avail = evaluateDepositAvailability(availInputs);
  const availAgeFresh = ageFreshness(raw.observedAt, nowMs, AVAILABILITY_TTL_MS);
  const availSkewOk = skewOk(raw.reserveSourceSlot, raw.marketSourceSlot, MAX_AVAILABILITY_SLOT_SKEW);
  const availabilityFreshness: MarketFreshness = availAgeFresh === "unresolved" || !availSkewOk ? (availAgeFresh === "unresolved" ? "unresolved" : "stale") : availAgeFresh;

  const rewardsResolvedZero = raw.apy.rewardStreamsResolved && raw.apy.rewardApyPct === 0;

  // ---- APY, realized authority — what the reserve actually paid, checked against the published figure ----
  if (raw.realizedRate !== undefined) {
    const realized = assessRealizedRate(raw.realizedRate, raw.reserveSourceSlot);
    // "Base only" is the total ONLY while the supplier farm's streams are positively exhausted.
    const totalApyPct = realized.ok && rewardsResolvedZero ? realized.supplyApyPct : null;
    const apyFreshness: MarketFreshness = totalApyPct == null ? "unresolved" : availAgeFresh === "fresh" ? "fresh" : "stale";
    const overallRealized: MarketFreshness =
      [apyFreshness, capacityFreshness, availabilityFreshness].includes("unresolved") ? "unresolved" :
      [apyFreshness, capacityFreshness, availabilityFreshness].includes("stale") ? "stale" : "fresh";
    return {
      identityValid: true,
      invalidationReason: null,
      apy: {
        baseSupplyApyPct: realized.ok ? realized.supplyApyPct : null,
        rewardApyPct: raw.apy.rewardApyPct,
        totalApyPct,
        rateKind: "estimated_variable_apy",
        measuredSlotDurationMs: null,
        calculationVersion: KLEND_REALIZED_RATE_CALCULATION_VERSION,
        sourceSlot: raw.realizedRate?.toSlot ?? null,
        observedAt: raw.observedAt,
        freshness: apyFreshness,
        invalidationReason: !realized.ok ? realized.failure : rewardsResolvedZero ? null : "reward_streams_unresolved",
        rateAuthority: "realized_onchain_checked_against_published",
      },
      capacity: {
        remainingCapacityRaw: cap.remainingCapacityRaw ?? null,
        remainingCapacityTokenAmount: cap.remainingCapacityTokenAmount ?? null,
        capacityKind: cap.capacityKind,
        sourceSlot: raw.reserveSourceSlot ?? null,
        freshness: capacityFreshness,
        invalidationReason: cap.ok ? null : (cap.failure ?? "capacity_unresolved"),
      },
      availability: {
        depositsMechanicallyAllowed: avail.depositsMechanicallyAllowed,
        availabilityState: avail.depositAvailabilityState,
        blockingReasons: avail.blockingReasons,
        marketEmergencyState: avail.marketEmergencyState ?? null,
        reserveEmergencyState: avail.reserveEmergencyState ?? null,
        sourceSlot: raw.reserveSourceSlot ?? null,
        freshness: availabilityFreshness,
      },
      overallFreshness: overallRealized,
    };
  }

  // ---- APY, SDK authority (reads with no measurement) — measured slot duration required, rewards excluded while exhausted ----
  const slotFresh =
    raw.slotDuration.measuredMs != null && raw.slotDuration.observationSlot != null && raw.slotDuration.windowsAgree &&
    ageFreshness(raw.observedAt, nowMs, MEASUREMENT_TTL_MS) === "fresh" &&
    skewOk(raw.slotDuration.observationSlot, raw.reserveSourceSlot, MAX_RESERVE_MEASUREMENT_SLOT_SKEW);
  const apyInputs: ApyDerivationInputs = {
    candidateId: KLEND_DIRECT_USDC_IDENTITY.candidateId, marketAddress: id.marketAddress, reserveAddress: id.reserveAddress,
    liquidityMint: id.liquidityMint, klendProgramId: id.klendProgramId, cluster: id.cluster,
    utilizationRatio: raw.apy.utilizationRatio, supplyAprRatio: raw.apy.supplyAprRatio, supplyApyRatio: raw.apy.supplyApyRatio,
    borrowAprRatio: raw.apy.borrowAprRatio, borrowApyRatio: raw.apy.borrowApyRatio,
    protocolTakeRatePct: raw.apy.protocolTakeRatePct, referralFeeBps: raw.apy.referralFeeBps,
    sourceSlot: raw.reserveSourceSlot != null ? String(raw.reserveSourceSlot) : null, observedAt: raw.observedAt,
    rateCurveWellFormed: raw.apy.rateCurveWellFormed,
  } as ApyDerivationInputs;
  const apy = deriveKlendReserveApy(apyInputs);
  const totalApyPct = apy.ok && rewardsResolvedZero ? (apy.baseSupplyApyPct ?? null) : (apy.ok ? (apy.totalSupplyApyPct ?? null) : null);
  const apyFreshness: MarketFreshness = !apy.ok || totalApyPct == null ? "unresolved" : slotFresh && availAgeFresh === "fresh" ? "fresh" : "stale";

  const overall: MarketFreshness =
    [apyFreshness, capacityFreshness, availabilityFreshness].includes("unresolved") ? "unresolved" :
    [apyFreshness, capacityFreshness, availabilityFreshness].includes("stale") ? "stale" : "fresh";

  return {
    identityValid: true,
    invalidationReason: null,
    apy: {
      baseSupplyApyPct: apy.baseSupplyApyPct ?? null,
      rewardApyPct: raw.apy.rewardApyPct,
      totalApyPct,
      rateKind: "estimated_variable_apy",
      measuredSlotDurationMs: raw.slotDuration.measuredMs,
      calculationVersion: apy.calculationVersion ?? null,
      sourceSlot: raw.reserveSourceSlot ?? null,
      observedAt: raw.observedAt,
      freshness: apyFreshness,
      invalidationReason: apy.ok ? null : (apy.failure ?? "apy_unresolved"),
    },
    capacity: {
      remainingCapacityRaw: cap.remainingCapacityRaw ?? null,
      remainingCapacityTokenAmount: cap.remainingCapacityTokenAmount ?? null,
      capacityKind: cap.capacityKind,
      sourceSlot: raw.reserveSourceSlot ?? null,
      freshness: capacityFreshness,
      invalidationReason: cap.ok ? null : (cap.failure ?? "capacity_unresolved"),
    },
    availability: {
      depositsMechanicallyAllowed: avail.depositsMechanicallyAllowed,
      availabilityState: avail.depositAvailabilityState,
      blockingReasons: avail.blockingReasons,
      marketEmergencyState: avail.marketEmergencyState ?? null,
      reserveEmergencyState: avail.reserveEmergencyState ?? null,
      sourceSlot: raw.reserveSourceSlot ?? null,
      freshness: availabilityFreshness,
    },
    overallFreshness: overall,
  };
}

/* ------------------------------------------------------------------ *
 * Map the snapshot to the runtime adapter's `klendMarket` input (fail-closed).
 * ------------------------------------------------------------------ */
export function toRuntimeMarketInput(snapshot: KlendDirectUsdcMarketSnapshot): {
  apy: DirectLendingRuntimeInput["apy"];
  availability: DirectLendingRuntimeInput["availability"];
  capacity: DirectLendingRuntimeInput["capacity"];
} {
  return {
    apy: {
      // Resolved-but-stale keeps its value with fresh=false (→ adapter suppresses apy_stale);
      // only truly unresolved APY is null (→ adapter suppresses apy_unresolved). Never merged into eligible.
      measuredApyPct: snapshot.apy.freshness === "unresolved" ? null : snapshot.apy.totalApyPct,
      rateKind: snapshot.apy.rateKind,
      fresh: snapshot.apy.freshness === "fresh",
      reserveIdentityMatches: snapshot.identityValid,
      // The realized method involves no slot duration; for it this gate is simply "the rate is fresh".
      slotDurationFresh: (snapshot.apy.rateAuthority === "realized_onchain_checked_against_published" || snapshot.apy.measuredSlotDurationMs != null) && snapshot.apy.freshness === "fresh",
      rewardApyPct: snapshot.apy.rewardApyPct,
    },
    availability: {
      depositsAvailable: snapshot.availability.freshness === "fresh" && snapshot.availability.depositsMechanicallyAllowed,
      emergencyModeActive: snapshot.availability.marketEmergencyState === "active" || snapshot.availability.reserveEmergencyState === "active",
    },
    capacity: {
      fresh: snapshot.capacity.freshness === "fresh",
      // sufficiency vs the suggested amount is applied by the caller against remainingCapacityTokenAmount.
      sufficientForAmount: snapshot.capacity.freshness === "fresh" && (snapshot.capacity.remainingCapacityTokenAmount ?? 0) > 0,
    },
  };
}

/** Capacity sufficiency for a specific USD amount (token≈USD for USDC): remaining must cover it. */
export function capacityCoversAmount(snapshot: KlendDirectUsdcMarketSnapshot, amountUsd: number): boolean {
  const remaining = snapshot.capacity.remainingCapacityTokenAmount;
  return snapshot.capacity.freshness === "fresh" && remaining != null && remaining >= amountUsd;
}
