/**
 * tokenPrices — READ-ONLY USD spot prices for detected mints, from AUTHORITATIVE
 * public feeds only (never invented).
 *
 *  - Primary: DefiLlama `coins.llama.fi` (batched, keyless, CORS-open). It returns
 *    a `confidence` score + `timestamp` per coin; we accept a price only when the
 *    confidence clears a floor, so unreliable prices are dropped rather than shown.
 *  - Fallback: Jupiter `lite-api.jup.ag/price/v3` for mints DefiLlama didn't
 *    confidently price (broad long-tail SPL coverage, keyless, CORS-open).
 *
 * Jupiter's response also carries `priceChange24h` (24h price change, percent), so
 * BOTH feeds are queried in parallel for every mint: DefiLlama wins on spot price
 * (Jupiter fills gaps), and Jupiter is the single source for the 24h change.
 * Change with no sourced value stays absent → the UI shows "—".
 *
 * A mint with no confident price is simply ABSENT from the result → the UI shows
 * "—" (never zero, never a guess). Best-effort: a failed feed degrades to fewer
 * prices, never an error. Lazy-imported so it stays off the main bundle.
 *
 * ABSENT IS NOT "HAS NO PRICE" (2026-12-30). A mint is absent both when no feed has a price for it and when a
 * feed could not be reached. Only the first is a fact about the token, so the read also says which mints it is
 * true of: `confirmedNoPrice` — BOTH feeds answered, and neither had any entry for the mint. One failed feed, or
 * an entry we refused (DefiLlama below the confidence floor), and the mint is in neither list: not known.
 *
 * AN ANSWER IS AN ANSWER ABOUT THIS REQUEST (2026-12-30, later; the builder's proposal after review, as the rest of the
 * narrowing: wallet/verifiedTokenIdentity.ts, UNPRICED_ASSET_RECORD.narrowedAfterReview). An HTTP 200 body that is empty
 * ({}), error-shaped ({"error": …}) or carries none of the mints asked says nothing about any of them: a feed counts as
 * having answered only when its body carries a usable price for AT LEAST ONE of the mints of this request. And the mint
 * itself must be absent from both bodies: an entry that is there but unusable (null, no figure) is not "no price".
 */
import { jupiterUrl, readJupiterApiKey, withJupiterApiKey } from "./jupiterApi";

/** Canonical wrapped-SOL mint — used to price native SOL and native stake. */
export const SOL_MINT = "So11111111111111111111111111111111111111112";

export interface PriceInfo {
  /** USD price per whole token, from an authoritative feed. */
  priceUsd: number;
  source: "defillama" | "jupiter";
  /** DefiLlama confidence (0–1) when available. */
  confidence?: number;
  /** 24h price change in PERCENT (e.g. 2.1 = +2.1%), sourced from Jupiter. */
  change24hPct?: number;
}

const LLAMA = "https://coins.llama.fi/prices/current/";
/** Jupiter Price v3 — api.jup.ag with our key when one is configured, else the keyless host (jupiterApi.ts). */
const JUP_PRICE_PATH = "/price/v3?ids=";
/** Drop DefiLlama prices below this confidence (fall back to Jupiter or "—"). */
const MIN_CONFIDENCE = 0.8;

interface LlamaCoins {
  coins?: Record<string, { price?: number; confidence?: number }>;
}
interface JupPrices {
  [mint: string]: { usdPrice?: number; priceChange24h?: number } | undefined;
}

/** One read of the price feeds. */
export interface TokenPricesRead {
  /** Only the mints that got a confident price from an approved source. */
  prices: Map<string, PriceInfo>;
  /**
   * The mints that HAVE NO PRICE as far as every feed knows: both feeds answered this read (each with a usable price for
   * at least one of the mints asked), and neither carried an entry for the mint. Empty whenever a feed failed, answered
   * with an error, an empty or error-shaped body, or sent something we could not read.
   */
  confirmedNoPrice: Set<string>;
}

/** A feed's answer we can read: a JSON object (never an array, never nothing). */
const isAnswer = (v: unknown): boolean => typeof v === "object" && v !== null && !Array.isArray(v);
/** A price figure a feed gave: a finite number above zero. */
const isFigure = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && v > 0;
/** The body has an entry under this key — whatever the entry is (null and unusable entries included). */
const hasEntry = (body: object, key: string): boolean => Object.prototype.hasOwnProperty.call(body, key);

/**
 * Fetch USD prices for the given mints. `prices` is a mint → PriceInfo map containing
 * only mints that got a confident price from an approved source. Both feeds are
 * fetched in parallel: DefiLlama is the spot-price source of record (Jupiter fills
 * its gaps), and Jupiter's `priceChange24h` supplies the 24h change for every
 * priced mint it covers.
 */
export async function fetchTokenPrices(mints: string[]): Promise<TokenPricesRead> {
  const out = new Map<string, PriceInfo>();
  const confirmedNoPrice = new Set<string>();
  const unique = [...new Set(mints)].filter((m) => typeof m === "string" && m.length > 0);
  if (unique.length === 0) return { prices: out, confirmedNoPrice };

  const jupiterKey = readJupiterApiKey();
  // Both feeds in parallel — each is independently best-effort.
  const [llamaRes, jupRes] = await Promise.allSettled([
    fetch(LLAMA + unique.map((m) => "solana:" + m).join(",")).then(async (r) =>
      r.ok ? ((await r.json()) as LlamaCoins) : undefined
    ),
    withJupiterApiKey(fetch, () => jupiterKey)(jupiterUrl(JUP_PRICE_PATH, jupiterKey) + unique.join(",")).then(async (r) =>
      r.ok ? ((await r.json()) as JupPrices) : undefined
    ),
  ]);
  const llamaAnswer = llamaRes.status === "fulfilled" ? llamaRes.value : undefined;
  const jupAnswer = jupRes.status === "fulfilled" ? jupRes.value : undefined;
  // What each feed sent, when it is a body we can read. A failed call, an error status or an unreadable body is none.
  const coins = (isAnswer(llamaAnswer) && isAnswer(llamaAnswer?.coins) ? llamaAnswer?.coins : undefined) ?? {};
  const jup = (isAnswer(jupAnswer) ? jupAnswer : undefined) ?? {};
  // Did each feed ANSWER THIS REQUEST? Only with a usable price for at least one of the mints asked: an empty body, an
  // error-shaped one, or one about other mints says nothing about ours.
  const llamaAnswered = unique.some((m) => isFigure(coins["solana:" + m]?.price));
  const jupAnswered = unique.some((m) => isFigure(jup[m]?.usdPrice));
  const bothAnswered = llamaAnswered && jupAnswered;

  for (const m of unique) {
    // Spot price — DefiLlama when confident, else Jupiter.
    const c = coins["solana:" + m];
    const j = jup[m];
    let priced: PriceInfo | undefined;
    if (
      c &&
      typeof c.price === "number" &&
      c.price > 0 &&
      (c.confidence == null || c.confidence >= MIN_CONFIDENCE)
    ) {
      priced = { priceUsd: c.price, source: "defillama", confidence: c.confidence };
    } else if (j && typeof j.usdPrice === "number" && j.usdPrice > 0) {
      priced = { priceUsd: j.usdPrice, source: "jupiter" };
    }
    if (!priced) {
      // No price — and a fact about the token only when both feeds answered and neither had an entry for it (an entry
      // that is there but null or unusable is not "no entry").
      if (bothAnswered && !hasEntry(coins, "solana:" + m) && !hasEntry(jup, m)) confirmedNoPrice.add(m);
      continue;
    }

    // 24h change — sourced from Jupiter only; absent when Jupiter has no figure.
    if (j && typeof j.priceChange24h === "number" && Number.isFinite(j.priceChange24h)) {
      priced.change24hPct = j.priceChange24h;
    }
    out.set(m, priced);
  }

  return { prices: out, confirmedNoPrice };
}
