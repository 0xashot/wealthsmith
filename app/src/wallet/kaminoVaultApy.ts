/**
 * kaminoVaultApy — which APY a Kamino vault row may show: the figure Kamino PUBLISHES for the vault,
 * and only when it agrees with what the SDK computes from the vault's on-chain state. See the header
 * of kaminoVaults.ts for why. Kept apart from that reader so this rule carries no SDK and can be
 * exercised anywhere.
 */
export const KAMINO_VAULT_METRICS_BASE = "https://api.kamino.finance/kvaults" as const;
export const KAMINO_VAULT_METRICS_TIMEOUT_MS = 6_000;
/** Published and SDK figures must agree within 10% of the published one. Outside it there is no APY. */
export const KAMINO_VAULT_APY_AGREEMENT_TOLERANCE = 0.10;
/** A vault APY outside this is a fault in the reading. Never clamped. */
export const KAMINO_VAULT_APY_SANITY_RANGE_PCT = { min: 0.01, max: 50 } as const;

/** Kamino's own published APY for a vault (its "actual" net figure), in percent, or null. */
export async function fetchKaminoVaultPublishedApyPct(vaultAddress: string, fetchImpl?: typeof fetch): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KAMINO_VAULT_METRICS_TIMEOUT_MS);
  try {
    const res = await (fetchImpl ?? fetch)(`${KAMINO_VAULT_METRICS_BASE}/${vaultAddress}/metrics`, { method: "GET", signal: controller.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { apyActual?: unknown } | null;
    const ratio = Number(body?.apyActual);
    if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) return null;
    return ratio * 100;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The APY to show: the PUBLISHED figure, only when the SDK's figure agrees with it. Pure.
 * undefined (the row shows "—") when either is missing, non-finite, out of range, or they disagree.
 */
export function agreedKaminoVaultApyPct(publishedPct: number | null | undefined, sdkNetApyPct: number | null | undefined): number | undefined {
  const { min, max } = KAMINO_VAULT_APY_SANITY_RANGE_PCT;
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
  if (!ok(publishedPct) || !ok(sdkNetApyPct)) return undefined;
  if (Math.abs(publishedPct - sdkNetApyPct) > publishedPct * KAMINO_VAULT_APY_AGREEMENT_TOLERANCE) return undefined;
  return publishedPct;
}
