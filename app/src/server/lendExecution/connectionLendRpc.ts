/**
 * connectionLendRpc — SERVER-ONLY. The two RPC seams of the lend lane (build + simulate), backed by a
 * real connection. The RPC URL comes from the server's environment; a caller never supplies one.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import type { KaminoLendBuildRpc } from "./kaminoLendClient";
import type { LendSimulationRpc } from "./lendPlanVerification";

const SPL_TOKEN_AMOUNT_OFFSET = 64;

function tokenAmount(data: Buffer | Uint8Array): bigint | null {
  const buffer = Buffer.from(data);
  if (buffer.length < SPL_TOKEN_AMOUNT_OFFSET + 8) return null;
  return buffer.readBigUInt64LE(SPL_TOKEN_AMOUNT_OFFSET);
}

export function createConnectionLendRpc(connection: Connection): KaminoLendBuildRpc & LendSimulationRpc {
  return {
    async getLatestBlockhash() {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      return { blockhash, lastValidBlockHeight };
    },
    async getLookupTable(address) {
      const res = await connection.getAddressLookupTable(new PublicKey(address));
      if (res.value == null) return null;
      return { addresses: res.value.state.addresses.map((a) => a.toBase58()) };
    },
    async getBalances({ walletPublicKey, tokenAccount }) {
      const [wallet, token] = await connection.getMultipleAccountsInfo([new PublicKey(walletPublicKey), new PublicKey(tokenAccount)], "confirmed");
      const tokenRaw = token == null ? 0n : tokenAmount(token.data);
      if (tokenRaw == null) return null;
      return { lamports: BigInt(wallet?.lamports ?? 0), tokenRaw };
    },
    // One simulation of the transaction as built: what it really uses, so the server can state right-sized limits.
    async measureCompute(transaction) {
      const sim = await connection.simulateTransaction(transaction, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
      if (sim.value.err != null || typeof sim.value.unitsConsumed !== "number") return null;
      const loaded = (sim.value as { loadedAccountsDataSize?: unknown }).loadedAccountsDataSize;
      return { unitsConsumed: sim.value.unitsConsumed, loadedAccountsDataSize: typeof loaded === "number" ? loaded : null };
    },
    async simulate({ transaction, walletPublicKey, tokenAccount }) {
      const sim = await connection.simulateTransaction(transaction, {
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: "confirmed",
        accounts: { encoding: "base64", addresses: [walletPublicKey, tokenAccount] },
      });
      if (sim.value.err != null) return { err: sim.value.err, lamports: null, tokenRaw: null };
      const [wallet, token] = sim.value.accounts ?? [];
      if (wallet == null) return { err: null, lamports: null, tokenRaw: null };
      let tokenRaw: bigint | null = 0n;
      if (token != null) {
        const raw = Array.isArray(token.data) ? token.data[0] : token.data;
        tokenRaw = typeof raw === "string" ? tokenAmount(Buffer.from(raw, "base64")) : null;
      }
      return { err: null, lamports: BigInt(wallet.lamports), tokenRaw };
    },
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no plan is offered at all. */
export function createLendRpcFromEnv(env: (key: string) => string | undefined): (KaminoLendBuildRpc & LendSimulationRpc) | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionLendRpc(new Connection(url, "confirmed"));
}
