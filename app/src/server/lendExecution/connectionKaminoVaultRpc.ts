/**
 * connectionKaminoVaultRpc — SERVER-ONLY. The RPC seams of the Kamino Vault lane (build + simulate), backed by a
 * real connection. The RPC URL comes from the server's environment; a caller never supplies one.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { KAMINO_FARMS_PROGRAM_ID, KAMINO_FARM_STAKE_SCALE, KAMINO_FARM_USER_STATE } from "../../suggestions/lendExecution/kaminoVaultVerification";
import type { KaminoVaultBuildRpc } from "./kaminoVaultClient";
import type { KaminoVaultSimulationRpc } from "./kaminoVaultPlanVerification";

const SPL_TOKEN_AMOUNT_OFFSET = 64;

function tokenAmount(data: Buffer | Uint8Array): bigint | null {
  const buffer = Buffer.from(data);
  if (buffer.length < SPL_TOKEN_AMOUNT_OFFSET + 8) return null;
  return buffer.readBigUInt64LE(SPL_TOKEN_AMOUNT_OFFSET);
}

/**
 * PURE. Whole shares staked, from the wallet's account with the vault's farm `farmState`. null = the bytes are not
 * that account (wrong program, wrong farm, wrong owner, too short) — unreadable, never zero.
 */
export function stakedVaultShares(account: { owner: string; data: Uint8Array } | null, walletPublicKey: string, farmState: string): bigint | null {
  if (account == null) return 0n; // no farm account: nothing staked
  const L = KAMINO_FARM_USER_STATE;
  const data = Buffer.from(account.data);
  if (account.owner !== KAMINO_FARMS_PROGRAM_ID || data.length < L.activeStakeScaledOffset + 16) return null;
  try {
    if (new PublicKey(data.subarray(L.farmStateOffset, L.farmStateOffset + 32)).toBase58() !== farmState) return null;
    if (new PublicKey(data.subarray(L.ownerOffset, L.ownerOffset + 32)).toBase58() !== walletPublicKey) return null;
  } catch {
    return null;
  }
  const scaled = (data.readBigUInt64LE(L.activeStakeScaledOffset + 8) << 64n) | data.readBigUInt64LE(L.activeStakeScaledOffset);
  return scaled / KAMINO_FARM_STAKE_SCALE;
}

export function createConnectionKaminoVaultRpc(connection: Connection): KaminoVaultBuildRpc & KaminoVaultSimulationRpc {
  return {
    async getVaultAccount(vaultAddress) {
      const info = await connection.getAccountInfo(new PublicKey(vaultAddress), "confirmed");
      return info == null ? null : { owner: info.owner.toBase58(), data: Uint8Array.from(info.data) };
    },
    async getLatestBlockhash() {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      return { blockhash, lastValidBlockHeight };
    },
    async getLookupTable(address) {
      const result = await connection.getAddressLookupTable(new PublicKey(address));
      return result.value ? { addresses: result.value.state.addresses.map((a) => a.toBase58()) } : null;
    },
    async measureCompute(transaction) {
      const sim = await connection.simulateTransaction(transaction, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
      if (sim.value.err != null || typeof sim.value.unitsConsumed !== "number") return null;
      const loaded = (sim.value as { loadedAccountsDataSize?: unknown }).loadedAccountsDataSize;
      return { unitsConsumed: sim.value.unitsConsumed, loadedAccountsDataSize: typeof loaded === "number" ? loaded : null };
    },
    async getBalances({ walletPublicKey, usdcAccount, shareAccount, farmUserState, farmState }) {
      const keys = [walletPublicKey, usdcAccount, shareAccount, ...(farmUserState ? [farmUserState] : [])].map((k) => new PublicKey(k));
      const [wallet, usdc, share, farm] = await connection.getMultipleAccountsInfo(keys, "confirmed");
      const usdcRaw = usdc == null ? 0n : tokenAmount(usdc.data);
      const walletSharesRaw = share == null ? 0n : tokenAmount(share.data);
      // A vault with no farm: nothing can be staked.
      const stakedSharesRaw = farmUserState == null || farmState == null ? 0n
        : stakedVaultShares(farm == null ? null : { owner: farm.owner.toBase58(), data: farm.data }, walletPublicKey, farmState);
      if (usdcRaw == null || walletSharesRaw == null || stakedSharesRaw == null) return null;
      return { lamports: BigInt(wallet?.lamports ?? 0), usdcRaw, walletSharesRaw, stakedSharesRaw };
    },
    async simulate({ transaction, walletPublicKey, usdcAccount, shareAccount, farmUserState, farmState }) {
      const sim = await connection.simulateTransaction(transaction, {
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: "confirmed",
        accounts: { encoding: "base64", addresses: [walletPublicKey, usdcAccount, shareAccount, ...(farmUserState ? [farmUserState] : [])] },
      });
      const none = { lamports: null, usdcRaw: null, walletSharesRaw: null, stakedSharesRaw: null };
      if (sim.value.err != null) return { err: sim.value.err, ...none };
      const [wallet, usdc, share, farm] = sim.value.accounts ?? [];
      if (wallet == null) return { err: null, ...none };
      const bytes = (account: { data: unknown } | null | undefined): Buffer | null => {
        if (account == null) return null;
        const raw = Array.isArray(account.data) ? account.data[0] : account.data;
        return typeof raw === "string" ? Buffer.from(raw, "base64") : null;
      };
      const token = (account: { data: unknown; lamports?: number } | null | undefined): bigint | null => {
        // Missing, or closed by the transaction (no lamports, no data): nothing is held there.
        if (account == null || account.lamports === 0) return 0n;
        const data = bytes(account);
        return data == null ? null : data.length === 0 ? 0n : tokenAmount(data);
      };
      const farmData = bytes(farm);
      const staked = farmUserState == null || farmState == null || farm == null || farm.lamports === 0 ? 0n
        : farmData == null ? null : stakedVaultShares({ owner: String((farm as { owner?: unknown }).owner ?? ""), data: farmData }, walletPublicKey, farmState);
      return { err: null, lamports: BigInt(wallet.lamports), usdcRaw: token(usdc), walletSharesRaw: token(share), stakedSharesRaw: staked };
    },
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no plan is offered at all. */
export function createKaminoVaultRpcFromEnv(env: (key: string) => string | undefined): (KaminoVaultBuildRpc & KaminoVaultSimulationRpc) | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionKaminoVaultRpc(new Connection(url, "confirmed"));
}
