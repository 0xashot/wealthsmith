/**
 * lstApy — READ-ONLY APY for recognized liquid-staking tokens (JupSOL, bSOL,
 * JitoSOL, …) computed from the LST's on-chain stake-pool exchange-rate growth
 * over the last epoch. This is the real, on-chain staking yield — not an invented
 * estimate and not a flaky third-party quote.
 *
 * JupSOL ("Jupiter") and most SOL LSTs are SPL Stake Pools (Jupiter/Sanctum run
 * forks of the SPL stake-pool program with the same account layout). The pool
 * stores this-epoch and last-epoch totals, so APY is derivable from a single read:
 *   rate      = totalLamports / poolTokenSupply
 *   lastRate  = lastEpochTotalLamports / lastEpochPoolTokenSupply
 *   apy       = (1 + (rate/lastRate - 1)) ^ epochsPerYear - 1
 *
 * Two LSTs need a different source: Marinade's mSOL (its own program → Marinade
 * API), and Sanctum Infinity INF (a multi-LST pool with no single stake pool, and
 * Sanctum's APY endpoint returns 0 → DefiLlama's maintained yields feed).
 * Pool discovery: each supported LST already carries its canonical pool address
 * (SUPPORTED_LSTS.expectedPool), and every other token in Sanctum's list carries
 * its pool there (`listPools`, 2026-12-14) — so the pool is read directly and
 * accepted only if its on-chain poolMint matches the mint. The getProgramAccounts
 * scan remains only for a token that is in NEITHER: it is an expensive indexed
 * method that public RPCs commonly reject, and one slow scan could time out the
 * APY of every staking token in the wallet.
 * READ-ONLY: getAccountInfo + getStakePoolAccount + read-only HTTP GETs; no
 * signing.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { getStakePoolAccount } from "@solana/spl-stake-pool";
import { lstIdentityByMint } from "./lstUnderlyingNormalization";
import { measureEpochTiming, type EpochTimingRpc } from "./epochTiming";

/** Stake-pool programs that share the SPL StakePool account layout. */
const STAKE_POOL_PROGRAMS = [
  "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy", // SPL stake pool
  "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY", // Sanctum single-validator SPL
  "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn", // Sanctum multi-validator SPL (JupSOL)
];
/** Byte offset of `pool_mint` in the SPL StakePool account. */
const POOL_MINT_OFFSET = 162;

/** Marinade mSOL — sourced from Marinade's own API, not a stake pool. */
const MSOL_MINT = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So";
const MARINADE_APY_URL = "https://api.marinade.finance/msol/apy/30d";

/** mSOL APY (percent) from Marinade's public API. Undefined on any failure. */
async function fetchMarinadeMsolApy(): Promise<number | undefined> {
  try {
    const r = await fetch(MARINADE_APY_URL);
    if (!r.ok) return undefined;
    const j = (await r.json()) as { value?: number };
    const v = Number(j?.value);
    return Number.isFinite(v) && v >= 0 ? v * 100 : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Some yield tokens have no single stake pool to read and no working protocol APY
 * endpoint, so their APY comes from DefiLlama's maintained yields feed via the
 * lightweight per-pool endpoint:
 *   - Sanctum Infinity (INF): a multi-LST pool; Sanctum's APY endpoint returns 0.
 *   - Ondo USDY: a Treasury-backed RWA yield token.
 */
const INF_MINT = "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm";
const USDY_MINT = "A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6";
/** DefiLlama pool ids (project "sanctum-infinity" / "ondo-yield-assets", Solana). */
const DEFILLAMA_POOL: Record<string, string> = {
  [INF_MINT]: "3075a746-bdd1-4aac-bcd5-b035abee2622",
  [USDY_MINT]: "00b83068-9f87-4411-b5d7-5d2ff48c40c4",
};

/** APY (percent) from DefiLlama's per-pool chart (already a percent). */
async function fetchDefiLlamaApy(poolId: string): Promise<number | undefined> {
  try {
    const r = await fetch(`https://yields.llama.fi/chart/${poolId}`);
    if (!r.ok) return undefined;
    const j = (await r.json()) as { data?: Array<{ apy?: number }> };
    const pts = j?.data;
    const apy = Array.isArray(pts) && pts.length > 0 ? Number(pts[pts.length - 1]?.apy) : NaN;
    return Number.isFinite(apy) && apy >= 0 ? apy : undefined;
  } catch {
    return undefined;
  }
}

/** The parts of a decoded StakePool account the APY needs. */
interface StakePoolFigures {
  totalLamports: unknown;
  poolTokenSupply: unknown;
  lastEpochTotalLamports: unknown;
  lastEpochPoolTokenSupply: unknown;
  /** The share of each epoch's rewards the pool keeps. 100% → holders really earn nothing. */
  epochFee?: { numerator: unknown; denominator: unknown };
}

/**
 * PURE. APY from a decoded StakePool account's last-epoch exchange-rate growth.
 *
 * A pool that did not grow last epoch is NOT shown as "0.00%" (2026-12-14): one epoch with the stake in transit
 * reads as zero for a token that normally pays about 5% (BulkSOL, 31,808 SOL, on the day this was written). No
 * growth → no figure (the row shows "—"), unless the pool keeps 100% of the rewards, where zero is the truth.
 */
export function apyFromStakePool(d: StakePoolFigures, epochsPerYear: number): number | undefined {
  const rate = Number(d.totalLamports) / Number(d.poolTokenSupply);
  const lastRate = Number(d.lastEpochTotalLamports) / Number(d.lastEpochPoolTokenSupply);
  if (!(rate > 0) || !(lastRate > 0)) return undefined;
  const growth = rate / lastRate - 1;
  if (!(growth > 1e-9)) {
    const num = Number(d.epochFee?.numerator);
    const den = Number(d.epochFee?.denominator);
    const keepsEverything = den > 0 && num >= den;
    return growth > -1e-9 && keepsEverything ? 0 : undefined;
  }
  const apy = (Math.pow(1 + growth, epochsPerYear) - 1) * 100;
  return Number.isFinite(apy) && apy >= 0 ? apy : undefined;
}

/**
 * PURE. Whether a pool account may be used for a token's APY: it is this token's pool (its on-chain mint), it is
 * owned by one of the stake-pool programs (a direct read, unlike the scan, would otherwise accept any account with
 * the right bytes), and it was updated this epoch or the last — a pool nobody has updated for a hundred epochs still
 * holds that old epoch's figures, which read as today's yield (10 abandoned pools in Sanctum's list, 2026-12-14).
 */
export function stakePoolUsable(pool: { owner: string; poolMint: string; lastUpdateEpoch: unknown }, mint: string, currentEpoch: number): boolean {
  return pool.poolMint === mint && STAKE_POOL_PROGRAMS.includes(pool.owner) && Number(pool.lastUpdateEpoch) >= currentEpoch - 1;
}

/** APY (percent) per stake-pool LST mint, via last-epoch exchange-rate growth.
 *
 * Resolution order per mint:
 *   1. the KNOWN pool account for that LST (SUPPORTED_LSTS.expectedPool) — a single
 *      cheap getAccountInfo, and the pool is ACCEPTED ONLY IF its on-chain
 *      `poolMint` equals the mint we asked for, so a stale constant can never
 *      mis-attribute an APY;
 *   1b. the pool Sanctum's list gives for the token (`listPools`), read and checked the same way. A token that
 *      is IN the list is never scanned for: with no pool there (stSOL), or a pool that does not answer or does not
 *      match, it simply has no APY — the scan cannot find what the list does not know, and it is the slow part;
 *   2. otherwise (a token in neither) a getProgramAccounts scan to discover the pool.
 *
 * Why the known pool comes first: `getProgramAccounts` is an expensive indexed
 * method that the default public RPC (and most free tiers) reject or time out on —
 * which silently left every stake-pool LST (JupSOL / JitoSOL / bSOL) with no APY.
 * The scan is now only a fallback for an LST we have no pool constant for.
 */
async function fetchStakePoolApys(
  connection: Connection,
  mints: string[],
  listPools?: ReadonlyMap<string, string | undefined>,
  healthyPools?: Set<string>
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (mints.length === 0) return out;

  // Epochs per year come from the MEASURED slot length (wallet/epochTiming). No fallback figure: with
  // the pace unmeasured, a stake-pool token shows no APY rather than one built on an assumed epoch.
  const timing = await measureEpochTiming(connection as unknown as EpochTimingRpc);
  if (!timing) return out;
  const epochsPerYear = timing.epochsPerYear;

  await Promise.all(
    mints.map(async (mint) => {
      // (1) Known pool account — cheap, and identity-checked against poolMint.
      const known = lstIdentityByMint(mint)?.expectedPool ?? listPools?.get(mint);
      if (known) {
        try {
          const pool = await getStakePoolAccount(connection, new PublicKey(known));
          if (stakePoolUsable({ owner: pool.account.owner.toBase58(), poolMint: pool.account.data.poolMint.toBase58(), lastUpdateEpoch: pool.account.data.lastUpdateEpoch }, mint, timing.epoch)) {
            healthyPools?.add(mint);
            const apy = apyFromStakePool(pool.account.data, epochsPerYear);
            if (apy !== undefined) {
              out.set(mint, apy);
              return;
            }
          }
        } catch {
          // fall through to discovery
        }
      }

      // A token in Sanctum's list is never scanned for (see above).
      if (listPools?.has(mint)) return;

      // (2) Discovery fallback. Each program is tried INDEPENDENTLY: a failure on
      // one (rate limit / unsupported method) must not abort the remaining
      // programs — that previously hid JupSOL, whose program is listed last.
      for (const program of STAKE_POOL_PROGRAMS) {
        try {
          const accts = await connection.getProgramAccounts(new PublicKey(program), {
            filters: [{ memcmp: { offset: POOL_MINT_OFFSET, bytes: mint } }],
            dataSlice: { offset: 0, length: 0 },
          });
          if (accts.length === 0) continue;
          const pool = await getStakePoolAccount(connection, accts[0].pubkey);
          if (!stakePoolUsable({ owner: pool.account.owner.toBase58(), poolMint: pool.account.data.poolMint.toBase58(), lastUpdateEpoch: pool.account.data.lastUpdateEpoch }, mint, timing.epoch)) break;
          healthyPools?.add(mint);
          const apy = apyFromStakePool(pool.account.data, epochsPerYear);
          if (apy !== undefined) out.set(mint, apy);
          break;
        } catch {
          // best-effort per PROGRAM — keep trying the others
        }
      }
    })
  );
  return out;
}

/**
 * APY (percent) per LST mint, best-effort. mSOL is sourced from Marinade's API;
 * all other recognized LSTs from their SPL stake pool. Unresolved mints omitted.
 * `listPools` (optional): every token in Sanctum's list → its pool, or undefined when the list gives none
 * (sanctumLsts.sanctumListPools).
 * `healthyPools` (optional, filled in): every mint whose own stake pool was read and passed stakePoolUsable on this
 * call — Sanctum Part 2's "healthy pool" for Add (2026-12-14). A pool that checks out but did not grow still counts.
 */
export async function fetchLstApys(
  connection: Connection,
  mints: string[],
  listPools?: ReadonlyMap<string, string | undefined>,
  healthyPools?: Set<string>
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (mints.length === 0) return out;

  // mSOL (Marinade API) and DefiLlama-sourced tokens (INF, USDY) have their own
  // sources; everything else uses the SPL/Sanctum stake-pool math.
  const defiLlamaMints = mints.filter((m) => m in DEFILLAMA_POOL);
  const poolMints = mints.filter((m) => m !== MSOL_MINT && !(m in DEFILLAMA_POOL));

  const [poolApys, msolApy, ...defiLlamaApys] = await Promise.all([
    fetchStakePoolApys(connection, poolMints, listPools, healthyPools),
    mints.includes(MSOL_MINT) ? fetchMarinadeMsolApy() : Promise.resolve(undefined),
    ...defiLlamaMints.map((m) => fetchDefiLlamaApy(DEFILLAMA_POOL[m])),
  ]);

  for (const [mint, apy] of poolApys) out.set(mint, apy);
  if (msolApy != null) out.set(MSOL_MINT, msolApy);
  defiLlamaMints.forEach((mint, i) => {
    const apy = defiLlamaApys[i];
    if (apy != null) out.set(mint, apy);
  });
  return out;
}
