/**
 * meteoraDlmm — READ-ONLY detection of Meteora DLMM (Dynamic Liquidity Market
 * Maker) LP positions.
 *
 * DLMM is a bin-based concentrated-liquidity AMM; a user's position is a program
 * account owned by their wallet (not an NFT). Valuing it requires bin math, so we
 * use Meteora's official SDK (`@meteora-ag/dlmm`, web3.js v1) — its
 * `getAllLbPairPositionsByUser` finds the user's positions and computes each pair's
 * `totalXAmount` / `totalYAmount`. We aggregate per pair into one row.
 *
 * Lazy-imported so the SDK stays off the main bundle. READ-ONLY: the SDK only reads
 * accounts (getProgramAccounts / getMultipleAccounts); no signing.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import DLMM from "@meteora-ag/dlmm";
import { lookupMint, shortMint, type WalletPosition } from "./walletPosition";
import { feeLegs } from "./lpFeesEarned";

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 });
const symOf = (mint: string) => lookupMint(mint)?.symbol ?? shortMint(mint);

export async function fetchMeteoraDlmmPositions(
  connection: Connection,
  ownerBase58: string
): Promise<WalletPosition[]> {
  const byPair = await DLMM.getAllLbPairPositionsByUser(connection, new PublicKey(ownerBase58));

  const positions: WalletPosition[] = [];
  for (const [lbPair, v] of byPair) {
    const mintX = v.tokenX.publicKey.toBase58();
    const mintY = v.tokenY.publicKey.toBase58();
    const decX = v.tokenX.mint.decimals;
    const decY = v.tokenY.mint.decimals;

    const symX = symOf(mintX);
    const symY = symOf(mintY);
    // ONE ROW PER POSITION (2026-12-11): a Withdraw acts on one position, as on Meteora's own app and DAMM v2's rows.
    for (const pos of v.lbPairPositionsData) {
      const rawX = Number(pos.positionData.totalXAmount);
      const rawY = Number(pos.positionData.totalYAmount);
      // Fees earned and not yet claimed (shown instead of an APY).
      const feeX = Number(pos.positionData.feeX?.toString() ?? 0);
      const feeY = Number(pos.positionData.feeY?.toString() ?? 0);
      const xUi = rawX / 10 ** decX;
      const yUi = rawY / 10 ** decY;
      // A withdrawn position with fees still unclaimed keeps its row, so they can be collected; one with neither goes.
      if (!(xUi > 0) && !(yUi > 0) && !(feeX > 0) && !(feeY > 0)) continue;
      const position = pos.publicKey.toBase58();

      positions.push({
        id: `meteora-dlmm-${position}`,
        source: "meteora",
        type: "protocol",
        symbol: `${symX}/${symY}`,
        name: "Meteora DLMM",
        protocol: "Meteora",
        amount: `${fmt(xUi)} ${symX} + ${fmt(yUi)} ${symY}`,
        legs: [
          { mint: mintX, uiAmount: xUi, side: "long" },
          { mint: mintY, uiAmount: yUi, side: "long" },
        ],
        detection: "protocol_api",
        valueUsd: null,
        apy: null, // An LP position has no steady APY: its row shows fees earned instead (decision 2026-12-11)
        feesEarned: feeLegs({ mint: mintX, raw: feeX, decimals: decX }, { mint: mintY, raw: feeY, decimals: decY }),
        lpPosition: { poolType: "dlmm", position, pool: lbPair },
      });
    }
  }
  return positions;
}
