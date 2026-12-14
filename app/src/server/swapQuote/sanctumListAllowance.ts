/**
 * sanctumListAllowance — (SERVER-ONLY). Reads the facts sanctumListSwapRule decides over, for one Sanctum-list token:
 * is it on Sanctum's list and — for Add only — does its own stake pool check out this epoch, and does the wallet already
 * hold it. Convert needs the list alone, so it reads nothing else.
 *
 * READ-ONLY: the list (one CDN download, cached by sanctumLsts), one stake-pool account and the epoch (cached per token),
 * and — when building an Add plan — the taker's token accounts for that mint. Nothing is signed.
 * FAILS CLOSED: a read that fails or takes longer than SANCTUM_READ_TIMEOUT_MS answers "not allowed", never "allowed".
 * A failed pool read and a failed list download are remembered briefly, so a broken source is not asked again on every request.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { getStakePoolAccount } from "@solana/spl-stake-pool";
import { fetchSanctumLstMap, type SanctumLstInfo } from "../../wallet/sanctumLsts";
import { stakePoolUsable } from "../../wallet/lstApy";
import { sanctumListAllowanceFrom, type SanctumListAllowance } from "../../suggestions/swapQuote/sanctumListSwapRule";

/**
 * One token's allowance for one direction. `taker` null: a quote (no wallet to ask whether it holds the token).
 * Convert reads only the list; Add also reads the pool and, with a taker, the wallet's holdings.
 */
export type SanctumListResolver = (mint: string, direction: "add" | "convert", taker: string | null) => Promise<SanctumListAllowance>;

export interface SanctumListResolverDeps {
  listMap: () => Promise<ReadonlyMap<string, SanctumLstInfo>>;
  poolHealthy: (mint: string, pool: string) => Promise<boolean>;
  takerHolds: (owner: string, mint: string) => Promise<boolean>;
  /** Per-read deadline; default SANCTUM_READ_TIMEOUT_MS. */
  timeoutMs?: number;
}

/** The longest any one read may take before it counts as failed (and denies). */
export const SANCTUM_READ_TIMEOUT_MS = 4_000;

const DENY = (mint: string): SanctumListAllowance => ({ mint, convert: false, add: false });

/** A promise that rejects after `ms` — a read that does not answer in time has failed. */
function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error("sanctum_read_timeout")), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/** The resolver over injected reads. Every failure or timeout denies. */
export function createSanctumListResolver(deps: SanctumListResolverDeps): SanctumListResolver {
  const ms = deps.timeoutMs ?? SANCTUM_READ_TIMEOUT_MS;
  return async (mint, direction, taker) => {
    try {
      const info = (await withDeadline(deps.listMap(), ms)).get(mint);
      if (info == null) return DENY(mint);
      if (direction === "convert") return sanctumListAllowanceFrom(mint, info, { poolHealthy: false, takerHolds: null });
      const [poolHealthy, takerHolds] = await Promise.all([
        info.pool ? withDeadline(deps.poolHealthy(mint, info.pool), ms).catch(() => false) : Promise.resolve(false),
        taker ? withDeadline(deps.takerHolds(taker, mint), ms).catch(() => false) : Promise.resolve(null),
      ]);
      return sanctumListAllowanceFrom(mint, info, { poolHealthy, takerHolds });
    } catch {
      return DENY(mint);
    }
  };
}

/** How long a pool's health is trusted before it is read again; a failed read is retried sooner. */
export const SANCTUM_POOL_HEALTH_TTL_MS = 60_000;
export const SANCTUM_FAILED_READ_TTL_MS = 15_000;

/** The resolver on the server's own RPC (never one from a request). */
export function createSanctumListResolverFromRpc(rpcUrl: string, opts: { now?: () => number; listMap?: () => Promise<ReadonlyMap<string, SanctumLstInfo>> } = {}): SanctumListResolver {
  const now = opts.now ?? Date.now;
  let connection: Connection | null = null;
  const conn = () => (connection ??= new Connection(rpcUrl, "confirmed"));
  const health = new Map<string, { healthy: boolean; at: number; ttl: number }>();
  const loadList = opts.listMap ?? fetchSanctumLstMap;
  // An empty list is a failed download (sanctumLsts never caches one): wait a little before asking the CDN again.
  let listFailedAt: number | null = null;
  return createSanctumListResolver({
    listMap: async () => {
      if (listFailedAt != null && now() - listFailedAt < SANCTUM_FAILED_READ_TTL_MS) return new Map();
      const map = await loadList();
      listFailedAt = map.size === 0 ? now() : null;
      return map;
    },
    poolHealthy: async (mint, pool) => {
      const cached = health.get(mint);
      if (cached && now() - cached.at < cached.ttl) return cached.healthy;
      try {
        const [account, epoch] = await Promise.all([getStakePoolAccount(conn(), new PublicKey(pool)), conn().getEpochInfo("confirmed")]);
        const healthy = stakePoolUsable(
          { owner: account.account.owner.toBase58(), poolMint: account.account.data.poolMint.toBase58(), lastUpdateEpoch: account.account.data.lastUpdateEpoch },
          mint,
          epoch.epoch,
        );
        health.set(mint, { healthy, at: now(), ttl: SANCTUM_POOL_HEALTH_TTL_MS });
        return healthy;
      } catch {
        health.set(mint, { healthy: false, at: now(), ttl: SANCTUM_FAILED_READ_TTL_MS });
        return false;
      }
    },
    takerHolds: async (owner, mint) => {
      const res = await conn().getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(mint) }, "confirmed");
      return res.value.some((item) => {
        const raw = (item.account.data as { parsed?: { info?: { tokenAmount?: { amount?: unknown } } } })?.parsed?.info?.tokenAmount?.amount;
        return typeof raw === "string" && /^[0-9]+$/.test(raw) && BigInt(raw) > 0n;
      });
    },
  });
}
