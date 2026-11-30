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
 * (SUPPORTED_LSTS.expectedPool), so the pool is read directly and accepted only
 * if its on-chain poolMint matches the mint. The getProgramAccounts scan remains
 * as a fallback — it is an expensive indexed method that public RPCs commonly
 * reject, which previously left every stake-pool LST with no APY at all.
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

/** Compute APY from a decoded StakePool account's last-epoch exchange-rate growth. */
function apyFromStakePool(d: { totalLamports: unknown; poolTokenSupply: unknown; lastEpochTotalLamports: unknown; lastEpochPoolTokenSupply: unknown }, epochsPerYear: number): number | undefined {
  const rate = Number(d.totalLamports) / Number(d.poolTokenSupply);
  const lastRate = Number(d.lastEpochTotalLamports) / Number(d.lastEpochPoolTokenSupply);
  if (!(rate > 0) || !(lastRate > 0)) return undefined;
  const apy = (Math.pow(1 + (rate / lastRate - 1), epochsPerYear) - 1) * 100;
  return Number.isFinite(apy) && apy >= 0 ? apy : undefined;
}

/** APY (percent) per stake-pool LST mint, via last-epoch exchange-rate growth.
 *
 * Resolution order per mint:
 *   1. the KNOWN pool account for that LST (SUPPORTED_LSTS.expectedPool) — a single
 *      cheap getAccountInfo, and the pool is ACCEPTED ONLY IF its on-chain
 *      `poolMint` equals the mint we asked for, so a stale constant can never
 *      mis-attribute an APY;
 *   2. otherwise a getProgramAccounts scan to discover the pool.
 *
 * Why the known pool comes first: `getProgramAccounts` is an expensive indexed
 * method that the default public RPC (and most free tiers) reject or time out on —
 * which silently left every stake-pool LST (JupSOL / JitoSOL / bSOL) with no APY.
 * The scan is now only a fallback for an LST we have no pool constant for.
 */
async function fetchStakePoolApys(
  connection: Connection,
  mints: string[]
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
      const known = lstIdentityByMint(mint)?.expectedPool;
      if (known) {
        try {
          const pool = await getStakePoolAccount(connection, new PublicKey(known));
          if (pool.account.data.poolMint.toBase58() === mint) {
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
 */
export async function fetchLstApys(
  connection: Connection,
  mints: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (mints.length === 0) return out;

  // mSOL (Marinade API) and DefiLlama-sourced tokens (INF, USDY) have their own
  // sources; everything else uses the SPL/Sanctum stake-pool math.
  const defiLlamaMints = mints.filter((m) => m in DEFILLAMA_POOL);
  const poolMints = mints.filter((m) => m !== MSOL_MINT && !(m in DEFILLAMA_POOL));

  const [poolApys, msolApy, ...defiLlamaApys] = await Promise.all([
    fetchStakePoolApys(connection, poolMints),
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
