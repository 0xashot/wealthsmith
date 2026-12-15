/**
 * orcaWhirlpools — READ-ONLY detection of Orca Whirlpool (concentrated-liquidity) LP positions.
 *
 * An Orca position is held as a position NFT in the wallet; the Position account is the Whirlpool program's PDA
 * `["position", positionMint]` (or, inside a position bundle, `["bundled_position", bundleMint, index]`). For each
 * held NFT we read the Position, its Whirlpool, the pool's two token mints and the two tick arrays at the position's
 * bounds — ALL FROM THE CHAIN — and work out, with Orca's own formulas (orcaMath, held equal to
 * @orca-so/whirlpools-core 2.0.0):
 *   - the two token amounts the position stands for at the pool's price;
 *   - the FEES IT COULD COLLECT NOW (`feesEarned`): what the account records as owed plus what has grown inside its
 *     range since — not just the stale checkpoint. Shown on the row in place of an APY, as Meteora's "Fees earned"
 *     (orcaExecutionDecision, 2026-12-15). Tick data that cannot be read (a dynamic tick array) → no figure;
 *   - whether the pool's price is inside the position's range (the row's "Out of range" chip);
 *   - whether the position is locked or bundled (its in-app actions are then greyed).
 *
 * REWRITTEN 2026-12-15 (orcaExecutionDecision). Before: symbols, decimals and the APY came from Orca's v1 pool list
 * (api.mainnet.orca.so/v1/whirlpool/list), which is FROZEN since 2025-03-31 — an 18 MB download whose APYs were 20
 * months old, and any pool missing from it made the position VANISH from the portfolio. Now:
 *   - a position never depends on an HTTP answer: mints, decimals and token programs are read from the chain; a
 *     symbol the app does not know is shown as a shortened mint;
 *   - Orca's live API (api.orca.so/v2/solana/pools?addresses=…, no key, only the pools held) adds symbols and the
 *     pool's 7-day yield, best-effort; without it the row still shows, APY "—";
 *   - a position with no liquidity left but unclaimed fees is still shown (it was dropped).
 *
 * The row carries `orcaPosition` — its execution identity, TAGGED BY VENUE — and never `lpPosition` (Meteora's), so
 * nothing Meteora can pick up an Orca row. READ-ONLY: getMultipleAccounts and one HTTP GET; no signing.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { Connection, PublicKey } from "@solana/web3.js";
import { lookupMint, shortMint, type OrcaPositionIdentity, type WalletPosition } from "./walletPosition";
import { feeLegs } from "./lpFeesEarned";
import { orcaCollectFeesQuote, orcaDecreaseLiquidityQuote, orcaPositionRange, orcaTickArrayStartIndex, type OrcaRange } from "./orcaMath";
import {
  ORCA_ACCOUNT, ORCA_WHIRLPOOL_PROGRAM_ID, decodeOrcaBundleSlots, decodeOrcaMint, decodeOrcaPosition, decodeOrcaTick, decodeOrcaWhirlpool,
  type OrcaMintAccount, type OrcaPositionAccount, type OrcaTick, type OrcaWhirlpoolAccount,
} from "./orcaAccounts";

/** Orca's own portfolio page — the row's "Manage" (bundled and locked positions have nothing else). */
export const ORCA_MANAGE_URL = "https://www.orca.so/portfolio";
/** Orca's live pool API: only the pools asked for, no key. Display data only (symbols, the pool's recent yield). */
export const ORCA_POOLS_URL = "https://api.orca.so/v2/solana/pools";
const POOL_INFO_TTL_MS = 10 * 60_000;
/** Short on purpose: the whole Orca read shares the portfolio's 12-second protocol timeout, and the rows do not need this answer. */
const POOL_INFO_TIMEOUT_MS = 4_000;
const POOLS_PER_REQUEST = 25;
/**
 * After a call to Orca's API fails or times out, the pools it asked for are not asked for again for this long
 * (AMENDED 2026-12-15, review finding 8). Without it, while the API hangs EVERY portfolio refresh of a wallet with an
 * Orca position waited the full timeout again, holding up the rows read beside it. The rows never depend on it.
 */
export const ORCA_POOL_INFO_RETRY_AFTER_MS = 90_000;

/** What Orca's API adds to a pool read from the chain. Every field optional: the row never needs it. */
export interface OrcaPoolInfo {
  aSymbol?: string;
  bSymbol?: string;
  /** The pool's fee (and reward) yield over the last 7 days as a yearly PERCENT, not compounded. */
  aprPct?: number;
}

/**
 * PURE. Orca's v2 pools answer → what the reader uses, by pool address. Tolerant of anything missing or malformed:
 * an entry it cannot read is simply absent (the row then falls back to chain data).
 */
export function parseOrcaPoolsResponse(json: unknown): Map<string, OrcaPoolInfo> {
  const out = new Map<string, OrcaPoolInfo>();
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return out;
  for (const raw of data) {
    const p = raw as { address?: unknown; tokenA?: { symbol?: unknown }; tokenB?: { symbol?: unknown }; stats?: Record<string, { yieldOverTvl?: unknown }> } | null;
    if (p == null || typeof p.address !== "string") continue;
    const info: OrcaPoolInfo = {};
    if (typeof p.tokenA?.symbol === "string" && p.tokenA.symbol.length > 0 && p.tokenA.symbol.length <= 16) info.aSymbol = p.tokenA.symbol;
    if (typeof p.tokenB?.symbol === "string" && p.tokenB.symbol.length > 0 && p.tokenB.symbol.length <= 16) info.bSymbol = p.tokenB.symbol;
    const week = Number(p.stats?.["7d"]?.yieldOverTvl);
    // 7 days of yield over the pool's value, as a plain yearly rate (never compounded). An absurd figure is dropped.
    if (p.stats?.["7d"]?.yieldOverTvl != null && Number.isFinite(week) && week >= 0) {
      const apr = (week / 7) * 365 * 100;
      if (apr <= 100_000) info.aprPct = apr;
    }
    out.set(p.address, info);
  }
  return out;
}

const poolInfoCache = new Map<string, { at: number; info: OrcaPoolInfo }>();
/** Pool → when a call for it last failed (an error, a bad answer, a timeout). Cleared by the next answer for it. */
const poolInfoFailedAt = new Map<string, number>();

/** Best-effort: Orca's live figures for these pools. Never throws; a pool it could not get is just missing. */
async function fetchPoolInfo(pools: string[], fetchImpl: typeof fetch, now: number): Promise<Map<string, OrcaPoolInfo>> {
  const out = new Map<string, OrcaPoolInfo>();
  const missing: string[] = [];
  for (const p of pools) {
    const hit = poolInfoCache.get(p);
    if (hit && now - hit.at < POOL_INFO_TTL_MS) { out.set(p, hit.info); continue; }
    // A call for this pool failed a moment ago: do not wait on the API again yet (the row shows without it).
    const failedAt = poolInfoFailedAt.get(p);
    if (failedAt != null && now - failedAt >= 0 && now - failedAt < ORCA_POOL_INFO_RETRY_AFTER_MS) continue;
    missing.push(p);
  }
  for (let i = 0; i < missing.length; i += POOLS_PER_REQUEST) {
    const chunk = missing.slice(i, i + POOLS_PER_REQUEST);
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), POOL_INFO_TIMEOUT_MS) : null;
    try {
      const res = await fetchImpl(`${ORCA_POOLS_URL}?addresses=${chunk.join(",")}`, controller ? { signal: controller.signal } : undefined);
      if (!res.ok) {
        for (const p of chunk) poolInfoFailedAt.set(p, now);
        continue;
      }
      const parsed = parseOrcaPoolsResponse(await res.json());
      for (const p of chunk) {
        poolInfoFailedAt.delete(p);
        const info = parsed.get(p);
        if (!info) continue;
        poolInfoCache.set(p, { at: now, info });
        out.set(p, info);
      }
    } catch {
      // best-effort: the rows are built from the chain either way. Unreachable, timed out or not JSON: not again yet.
      for (const p of chunk) poolInfoFailedAt.set(p, now);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return out;
}

/** Everything one position's row is made from — all of it read from the chain, plus Orca's optional pool info. */
export interface OrcaPositionRead {
  /** The position account. */
  address: string;
  /** The wallet NFT this came from — the position's own mint, or the bundle's mint. */
  nftMint: string;
  bundled: boolean;
  locked: boolean;
  /** The token program that owns the NFT's mint, when read. */
  nftMintProgram: string | null;
  position: OrcaPositionAccount;
  pool: OrcaWhirlpoolAccount;
  mintA: OrcaMintAccount;
  mintB: OrcaMintAccount;
  /** The ticks at the position's bounds; null when their tick array could not be decoded (a dynamic array). */
  tickLower: OrcaTick | null;
  tickUpper: OrcaTick | null;
  info?: OrcaPoolInfo;
}

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * PURE. The fees a position could collect now, in base units, or null when they cannot be known: with liquidity, the
 * two bound ticks are needed (their fee growth); with none left, what the account records IS the whole amount.
 */
export function orcaUnclaimedFees(r: Pick<OrcaPositionRead, "position" | "pool" | "tickLower" | "tickUpper">): { a: bigint; b: bigint } | null {
  const p = r.position;
  if (p.liquidity === 0n) return { a: p.feeOwedA, b: p.feeOwedB };
  if (r.tickLower == null || r.tickUpper == null) return null;
  try {
    const q = orcaCollectFeesQuote({
      tickCurrentIndex: r.pool.tickCurrentIndex,
      feeGrowthGlobalA: r.pool.feeGrowthGlobalA,
      feeGrowthGlobalB: r.pool.feeGrowthGlobalB,
      position: { liquidity: p.liquidity, tickLowerIndex: p.tickLower, tickUpperIndex: p.tickUpper, feeGrowthCheckpointA: p.feeGrowthCheckpointA, feeOwedA: p.feeOwedA, feeGrowthCheckpointB: p.feeGrowthCheckpointB, feeOwedB: p.feeOwedB },
      tickLower: r.tickLower,
      tickUpper: r.tickUpper,
    });
    return { a: q.feeOwedA, b: q.feeOwedB };
  } catch {
    return null;
  }
}

/**
 * PURE. One position → its portfolio row, or null when there is nothing to show (no liquidity and no fees to
 * collect) or its range is unusable. The walkthrough and the fixtures build rows through this too, so every Orca row
 * is made the reader's way.
 */
export function orcaPositionToRow(r: OrcaPositionRead): WalletPosition | null {
  const p = r.position;
  const range: OrcaRange | null = orcaPositionRange(r.pool.sqrtPrice, p.tickLower, p.tickUpper);
  if (range == null) return null;
  const fees = orcaUnclaimedFees(r);
  // Nothing left in it and nothing to collect: not a holding. (Liquidity 0 WITH fees is shown — it was dropped before.)
  if (p.liquidity === 0n && (fees == null || (fees.a === 0n && fees.b === 0n))) return null;
  let estA: bigint, estB: bigint;
  try {
    const q = orcaDecreaseLiquidityQuote(p.liquidity, 0, r.pool.sqrtPrice, p.tickLower, p.tickUpper);
    estA = q.tokenEstA;
    estB = q.tokenEstB;
  } catch {
    return null;
  }
  const aMint = r.pool.tokenMintA;
  const bMint = r.pool.tokenMintB;
  const aSymbol = lookupMint(aMint)?.symbol ?? r.info?.aSymbol ?? shortMint(aMint);
  const bSymbol = lookupMint(bMint)?.symbol ?? r.info?.bSymbol ?? shortMint(bMint);
  const amtA = Number(estA) / 10 ** r.mintA.decimals;
  const amtB = Number(estB) / 10 ** r.mintB.decimals;
  const orcaPosition: OrcaPositionIdentity = {
    venue: "orca_whirlpool",
    position: r.address,
    positionMint: r.nftMint,
    positionMintProgram: r.nftMintProgram,
    whirlpool: p.whirlpool,
    tickLower: p.tickLower,
    tickUpper: p.tickUpper,
    tickSpacing: r.pool.tickSpacing,
    liquidity: p.liquidity.toString(),
    sqrtPrice: r.pool.sqrtPrice.toString(),
    tokenA: { mint: aMint, program: r.mintA.program, decimals: r.mintA.decimals },
    tokenB: { mint: bMint, program: r.mintB.program, decimals: r.mintB.decimals },
    range,
    bundled: r.bundled,
    locked: r.locked,
  };
  return {
    id: `orca-${r.address}`,
    source: "orca",
    type: "protocol",
    symbol: `${aSymbol}/${bSymbol}`,
    name: "Orca Whirlpool",
    mint: r.nftMint,
    protocol: "Orca",
    amount: `${fmt(amtA)} ${aSymbol} + ${fmt(amtB)} ${bSymbol}`,
    legs: [
      { mint: aMint, uiAmount: amtA, side: "long" },
      { mint: bMint, uiAmount: amtB, side: "long" },
    ],
    ...(fees ? { feesEarned: feeLegs({ mint: aMint, raw: Number(fees.a), decimals: r.mintA.decimals }, { mint: bMint, raw: Number(fees.b), decimals: r.mintB.decimals }) } : {}),
    orcaPosition,
    manageUrl: ORCA_MANAGE_URL,
    detection: "protocol_api",
    valueUsd: null,
    // AMENDED 2026-12-15 (the owner: "keep it empty"): no rate on an Orca row, so no Est. Earnings. The pool's 7-day
    // fee yield (still read, aprPct) is the whole pool's, not this position's — a concentrated range earns more or
    // less than the pool — it ignores the loss when the two tokens' prices drift apart, and one busy week scaled to
    // a year swings wildly (65.6% on SOL/USDC when this was decided). The row shows its unclaimed fees instead.
    apy: null,
  };
}

async function getMultipleInChunks(
  connection: Connection,
  keys: PublicKey[]
): Promise<Array<import("@solana/web3.js").AccountInfo<Buffer> | null>> {
  const out: Array<import("@solana/web3.js").AccountInfo<Buffer> | null> = [];
  for (let i = 0; i < keys.length; i += 100) {
    out.push(...(await connection.getMultipleAccountsInfo(keys.slice(i, i + 100))));
  }
  return out;
}

const pda = (seeds: Array<Buffer | Uint8Array>) => PublicKey.findProgramAddressSync(seeds, new PublicKey(ORCA_WHIRLPOOL_PROGRAM_ID))[0];
const isOrcaOwned = (acc: { owner: PublicKey } | null): boolean => acc != null && acc.owner.toBase58() === ORCA_WHIRLPOOL_PROGRAM_ID;

/**
 * Detect Orca Whirlpool LP positions among the wallet's candidate NFT mints (tokens with 0 decimals, held). Returns
 * one WalletPosition per open position, with `mint` set to the NFT mint so the caller can drop the matching
 * "unknown token" row. `opts` is for tests (a pretend fetch, a fixed clock); production passes nothing.
 */
export async function fetchOrcaPositions(
  connection: Connection,
  candidateNftMints: string[],
  opts: { fetchImpl?: typeof fetch; now?: number } = {}
): Promise<WalletPosition[]> {
  if (candidateNftMints.length === 0) return [];

  // 1. Each candidate NFT could be a plain position (PDA ["position", mint]) or a position bundle
  //    (PDA ["position_bundle", mint]). Derive both and probe.
  const firstBatch: PublicKey[] = [];
  const mintOf = new Map<string, string>(); // pda base58 → source NFT mint
  const isBundlePda = new Set<string>();
  for (const mint of candidateNftMints) {
    try {
      const mp = new PublicKey(mint);
      const pos = pda([Buffer.from("position"), mp.toBuffer()]);
      const bun = pda([Buffer.from("position_bundle"), mp.toBuffer()]);
      mintOf.set(pos.toBase58(), mint);
      mintOf.set(bun.toBase58(), mint);
      isBundlePda.add(bun.toBase58());
      firstBatch.push(pos, bun);
    } catch {
      // invalid mint — skip
    }
  }
  if (firstBatch.length === 0) return [];

  const infos = await getMultipleInChunks(connection, firstBatch);
  const found: Array<{ address: string; nftMint: string; bundled: boolean; position: OrcaPositionAccount }> = [];
  const bundledToFetch: Array<{ pda: PublicKey; nftMint: string }> = [];
  infos.forEach((acc, i) => {
    if (!acc || !isOrcaOwned(acc)) return;
    const addr = firstBatch[i].toBase58();
    const nftMint = mintOf.get(addr)!;
    if (isBundlePda.has(addr)) {
      // Expand the bundle: its bitmap names the occupied bundled-position PDAs.
      const slots = decodeOrcaBundleSlots(acc.data);
      if (slots == null) return;
      const bundleMint = new PublicKey(nftMint);
      for (const idx of slots) bundledToFetch.push({ pda: pda([Buffer.from("bundled_position"), bundleMint.toBuffer(), Buffer.from(idx.toString())]), nftMint });
      return;
    }
    const position = decodeOrcaPosition(acc.data);
    if (position) found.push({ address: addr, nftMint, bundled: false, position });
  });

  // Bundled positions are plain Position accounts.
  if (bundledToFetch.length > 0) {
    const bInfos = await getMultipleInChunks(connection, bundledToFetch.map((b) => b.pda));
    bInfos.forEach((acc, i) => {
      if (!acc || !isOrcaOwned(acc)) return;
      const position = decodeOrcaPosition(acc.data);
      if (position) found.push({ address: bundledToFetch[i].pda.toBase58(), nftMint: bundledToFetch[i].nftMint, bundled: true, position });
    });
  }
  if (found.length === 0) return [];

  // 2. Each pool; each NFT mint (which token program owns it); each plain position's lock record (it exists only
  //    for a locked position).
  const pools = [...new Set(found.map((f) => f.position.whirlpool))];
  const nftMints = [...new Set(found.map((f) => f.nftMint))];
  const lockable = found.filter((f) => !f.bundled);
  const second = await getMultipleInChunks(connection, [
    ...pools.map((a) => new PublicKey(a)),
    ...nftMints.map((a) => new PublicKey(a)),
    ...lockable.map((f) => pda([Buffer.from("lock_config"), new PublicKey(f.address).toBuffer()])),
  ]);
  const poolByAddress = new Map<string, OrcaWhirlpoolAccount>();
  pools.forEach((a, i) => {
    const acc = second[i];
    const pool = acc && isOrcaOwned(acc) ? decodeOrcaWhirlpool(acc.data) : null;
    if (pool) poolByAddress.set(a, pool);
  });
  const nftProgram = new Map<string, string>();
  nftMints.forEach((a, i) => {
    const acc = second[pools.length + i];
    if (acc) nftProgram.set(a, acc.owner.toBase58());
  });
  const locked = new Set<string>();
  lockable.forEach((f, i) => {
    const acc = second[pools.length + nftMints.length + i];
    if (acc && isOrcaOwned(acc) && acc.data.length >= 8 && Buffer.from(acc.data.subarray(0, 8)).toString("hex") === ORCA_ACCOUNT.lockConfig) locked.add(f.address);
  });

  // 3. Each pool's two token mints (decimals, token program), and the tick arrays at each position's bounds (fees).
  const tokenMints = new Set<string>();
  const tickArrays = new Map<string, PublicKey>(); // "pool:start" → address
  const arrayKey = (pool: string, tick: number, spacing: number) => `${pool}:${orcaTickArrayStartIndex(tick, spacing)}`;
  for (const f of found) {
    const pool = poolByAddress.get(f.position.whirlpool);
    if (!pool) continue;
    tokenMints.add(pool.tokenMintA);
    tokenMints.add(pool.tokenMintB);
    if (f.position.liquidity === 0n || pool.tickSpacing <= 0) continue; // no liquidity: the recorded fees are exact
    for (const tick of [f.position.tickLower, f.position.tickUpper]) {
      const k = arrayKey(f.position.whirlpool, tick, pool.tickSpacing);
      if (!tickArrays.has(k)) {
        tickArrays.set(k, pda([Buffer.from("tick_array"), new PublicKey(f.position.whirlpool).toBuffer(), Buffer.from(String(orcaTickArrayStartIndex(tick, pool.tickSpacing)))]));
      }
    }
  }
  const mintList = [...tokenMints];
  const arrayList = [...tickArrays];
  // Orca's live pool figures — symbols and the recent yield — are asked for alongside the third chain read. Optional:
  // a row is never dropped, or held up for long, for lack of them.
  const [third, info] = await Promise.all([
    getMultipleInChunks(connection, [...mintList.map((a) => new PublicKey(a)), ...arrayList.map(([, a]) => a)]),
    fetchPoolInfo([...poolByAddress.keys()], opts.fetchImpl ?? fetch, opts.now ?? Date.now()),
  ]);
  const mintByAddress = new Map<string, OrcaMintAccount>();
  mintList.forEach((a, i) => {
    const acc = third[i];
    const m = acc ? decodeOrcaMint(acc.owner.toBase58(), acc.data) : null;
    if (m) mintByAddress.set(a, m);
  });
  const arrayData = new Map<string, Uint8Array>();
  arrayList.forEach(([k], i) => {
    const acc = third[mintList.length + i];
    if (acc && isOrcaOwned(acc)) arrayData.set(k, acc.data);
  });

  const rows: WalletPosition[] = [];
  for (const f of found) {
    const pool = poolByAddress.get(f.position.whirlpool);
    if (!pool) continue; // the pool account itself could not be read: nothing can be valued (a failed read, not a missing listing)
    const mintA = mintByAddress.get(pool.tokenMintA);
    const mintB = mintByAddress.get(pool.tokenMintB);
    if (!mintA || !mintB) continue;
    const tickOf = (tick: number): OrcaTick | null => decodeOrcaTick(arrayData.get(arrayKey(f.position.whirlpool, tick, pool.tickSpacing)), f.position.whirlpool, tick, pool.tickSpacing);
    const row = orcaPositionToRow({
      address: f.address,
      nftMint: f.nftMint,
      bundled: f.bundled,
      locked: locked.has(f.address),
      nftMintProgram: nftProgram.get(f.nftMint) ?? null,
      position: f.position,
      pool,
      mintA,
      mintB,
      tickLower: f.position.liquidity === 0n ? null : tickOf(f.position.tickLower),
      tickUpper: f.position.liquidity === 0n ? null : tickOf(f.position.tickUpper),
      info: info.get(f.position.whirlpool),
    });
    if (row) rows.push(row);
  }
  return rows;
}

/** Whether a parsed token account looks like a position NFT (0 decimals, held). */
export function isNftCandidate(decimals: number | undefined, amount: string | undefined): boolean {
  return decimals === 0 && typeof amount === "string" && amount !== "0";
}
