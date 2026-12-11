/**
 * meteoraDammV2 — READ-ONLY detection of Meteora DAMM v2 LP positions (2026-12-11).
 *
 * DAMM v2 (program cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG) is Meteora's newer pool type — more pools than DLMM
 * today — and was not read at all before. A position is an NFT (Token-2022) held in the wallet; the position account
 * belongs to that NFT. Meteora's official SDK (`@meteora-ag/cp-amm-sdk`) finds the wallet's positions
 * (`getPositionsByUser`: its position NFTs, then their position accounts) and supplies the liquidity math.
 *
 * ONE ROW PER POSITION (as Orca's), keyed by the position NFT's mint, so the row replaces a raw entry for that NFT,
 * and so a later Remove acts on one position. Each side's amount is what the position's liquidity is worth in the
 * pool right now — unlocked, vested and permanently locked liquidity together, in both of the pool's modes
 * (concentrated and compounding). The value comes later from the two legs' prices; there is no APY (the Meteora
 * decision of 2026-12-11): the row shows the position's unclaimed fees instead (lpFeesEarned).
 *
 * Lazy-imported so the SDK stays off the main bundle. READ-ONLY: account reads only; no signing.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import {
  CpAmm, Rounding, getAmountAFromLiquidityDelta, getAmountBFromLiquidityDelta, getUnClaimLpFee, positionLiquidity,
} from "@meteora-ag/cp-amm-sdk";
import { lookupMint, shortMint, type WalletPosition } from "./walletPosition";
import { feeLegs } from "./lpFeesEarned";

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 });
const symOf = (mint: string) => lookupMint(mint)?.symbol ?? shortMint(mint);

/** The decimals of each mint (classic SPL or Token-2022), from one batched read; unreadable mints are left out. */
async function mintDecimals(connection: Connection, mints: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const unique = [...new Set(mints)];
  for (let i = 0; i < unique.length; i += 100) {
    const slice = unique.slice(i, i + 100);
    const infos = await connection.getMultipleParsedAccounts(slice.map((m) => new PublicKey(m)));
    infos.value.forEach((acc, j) => {
      // A parsed mint carries `parsed.info.decimals`; raw account bytes (an unparsable account) carry no `parsed`.
      const data = acc?.data as { parsed?: { info?: { decimals?: unknown } } } | undefined;
      const decimals = data && typeof data === "object" && "parsed" in data ? data.parsed?.info?.decimals : undefined;
      if (typeof decimals === "number") out.set(slice[j], decimals);
    });
  }
  return out;
}

export async function fetchMeteoraDammV2Positions(connection: Connection, ownerBase58: string): Promise<WalletPosition[]> {
  const amm = new CpAmm(connection);
  const owned = await amm.getPositionsByUser(new PublicKey(ownerBase58));
  if (owned.length === 0) return [];

  // Each pool once.
  const poolKeys = [...new Set(owned.map((o) => o.positionState.pool.toBase58()))];
  const pools = new Map<string, Awaited<ReturnType<CpAmm["fetchPoolState"]>>>();
  for (const key of poolKeys) {
    try { pools.set(key, await amm.fetchPoolState(new PublicKey(key))); } catch { /* per-pool best effort */ }
  }
  const decimals = await mintDecimals(connection, [...pools.values()].flatMap((p) => [p.tokenAMint.toBase58(), p.tokenBMint.toBase58()]));

  const positions: WalletPosition[] = [];
  for (const o of owned) {
    const poolKey = o.positionState.pool.toBase58();
    const pool = pools.get(poolKey);
    if (!pool) continue;
    const mintA = pool.tokenAMint.toBase58();
    const mintB = pool.tokenBMint.toBase58();
    const decA = decimals.get(mintA);
    const decB = decimals.get(mintB);
    if (decA == null || decB == null) continue;

    const liquidity = positionLiquidity(o.positionState);
    if (liquidity.isZero()) continue; // emptied position (withdrawn, not yet closed)
    const rawA = getAmountAFromLiquidityDelta(pool.sqrtPrice, pool.sqrtMaxPrice, liquidity, Rounding.Down, pool.collectFeeMode, pool.tokenAAmount, pool.liquidity);
    const rawB = getAmountBFromLiquidityDelta(pool.sqrtMinPrice, pool.sqrtPrice, liquidity, Rounding.Down, pool.collectFeeMode, pool.tokenBAmount, pool.liquidity);
    const aUi = Number(rawA.toString()) / 10 ** decA;
    const bUi = Number(rawB.toString()) / 10 ** decB;
    if (!(aUi > 0) && !(bUi > 0)) continue;

    // Fees earned and not yet claimed (shown instead of an APY).
    const unclaimed = getUnClaimLpFee(pool, o.positionState);
    const nftMint = o.positionState.nftMint.toBase58();
    const symA = symOf(mintA);
    const symB = symOf(mintB);
    positions.push({
      id: `meteora-damm-v2-${o.position.toBase58()}`,
      source: "meteora",
      type: "protocol",
      symbol: `${symA}/${symB}`,
      name: "Meteora DAMM v2",
      protocol: "Meteora",
      // The position NFT: this row replaces a raw entry for it.
      mint: nftMint,
      amount: `${fmt(aUi)} ${symA} + ${fmt(bUi)} ${symB}`,
      legs: [
        { mint: mintA, uiAmount: aUi, side: "long" },
        { mint: mintB, uiAmount: bUi, side: "long" },
      ],
      detection: "protocol_api",
      valueUsd: null,
      apy: null, // An LP position has no steady APY: its row shows fees earned instead (decision 2026-12-11)
      lpPosition: { poolType: "damm_v2", position: o.position.toBase58(), pool: poolKey },
      feesEarned: feeLegs({ mint: mintA, raw: Number(unclaimed.feeTokenA.toString()), decimals: decA }, { mint: mintB, raw: Number(unclaimed.feeTokenB.toString()), decimals: decB }),
    });
  }
  return positions;
}
