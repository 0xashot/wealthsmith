/**
 * jupStakeRead — reads a wallet's staked JUP (jupStake.ts): one request for two accounts, the wallet's escrow and the
 * program's locker (how long unstaking takes, and all the JUP staked). STRICTLY READ-ONLY.
 * An empty list means NO STAKE. A failed or unreadable answer throws, so the caller can retry and log it.
 */
import { PublicKey, type Connection } from "@solana/web3.js";
import { JUP_STAKE_LOCKER, jupStakeEscrowAddress, jupStakePositions } from "./jupStake";
import type { WalletPosition } from "./walletPosition";

export async function fetchJupStakePositions(connection: Pick<Connection, "getMultipleAccountsInfo">, wallet: PublicKey): Promise<WalletPosition[]> {
  const [escrow, locker] = await connection.getMultipleAccountsInfo([jupStakeEscrowAddress(wallet), new PublicKey(JUP_STAKE_LOCKER)]);
  return jupStakePositions(wallet, escrow ?? null, locker ?? null);
}
