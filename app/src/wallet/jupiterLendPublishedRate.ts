/**
 * jupiterLendPublishedRate — the yearly rate Jupiter itself publishes for its USDC lending market, live.
 *
 * The same kind of figure the Kamino row shows (Kamino's own published supply rate): the protocol's own number,
 * read when the wallet is read — never recorded, never written in. It is shown on an EXISTING Jupiter Lend
 * position only; it recommends nothing and makes Jupiter Lend eligible for nothing.
 *
 * Source: Jupiter's Lend API, the token list of its Earn markets. The USDC market is found by BOTH mints (the
 * receipt token and the underlying), never by a name or a symbol. Rates are "in 1e4 decimals" per Jupiter's API
 * reference: 342 = 3.42%. The total is the lending rate plus the rewards rate, and must add up.
 *
 * FAIL CLOSED: no answer, a different shape, figures that do not add up or are not plausible → null, and the
 * row shows no rate. Nothing is kept from an earlier read.
 */
import { withJupiterApiKey } from "./jupiterApi";

export const JUPITER_LEND_TOKENS_URL = "https://api.jup.ag/lend/v1/earn/tokens" as const;
export const JUPITER_LEND_RATE_TIMEOUT_MS = 6_000;
/** A published yearly rate above this is treated as a mistake, not a rate (50%). */
export const JUPITER_LEND_MAX_PUBLISHED_RATE_BPS = 5_000;
const JL_USDC_MINT = "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export interface JupiterLendPublishedRate {
  /** Lending rate + rewards rate, percent a year — the figure the row shows. */
  totalApyPct: number;
  supplyApyPct: number;
  rewardsApyPct: number;
}

const bps = (v: unknown): number | null => (typeof v === "string" && /^[0-9]{1,6}$/.test(v) ? Number(v) : null);

/** PURE. Jupiter's token list → the USDC market's published rate, or null. */
export function parseJupiterLendUsdcRate(body: unknown): JupiterLendPublishedRate | null {
  if (!Array.isArray(body)) return null;
  const matches = body.filter((t): t is { address: string; assetAddress: string; supplyRate?: unknown; rewardsRate?: unknown; totalRate?: unknown } =>
    t != null && typeof t === "object" && (t as { address?: unknown }).address === JL_USDC_MINT && (t as { assetAddress?: unknown }).assetAddress === USDC_MINT);
  if (matches.length !== 1) return null;
  const supply = bps(matches[0].supplyRate), rewards = bps(matches[0].rewardsRate), total = bps(matches[0].totalRate);
  if (supply == null || rewards == null || total == null) return null;
  if (supply + rewards !== total || total <= 0 || total > JUPITER_LEND_MAX_PUBLISHED_RATE_BPS) return null;
  return { totalApyPct: total / 100, supplyApyPct: supply / 100, rewardsApyPct: rewards / 100 };
}

/** READ-ONLY. Never throws: no rate is `null`. The Jupiter key (server only) is attached by the one wrapper that may. */
export async function fetchJupiterLendUsdcRate(fetchImpl: typeof fetch = withJupiterApiKey(fetch), timeoutMs: number = JUPITER_LEND_RATE_TIMEOUT_MS): Promise<JupiterLendPublishedRate | null> {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(JUPITER_LEND_TOKENS_URL, { signal: controller?.signal });
    if (res.status !== 200) return null;
    return parseJupiterLendUsdcRate(await res.json());
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
