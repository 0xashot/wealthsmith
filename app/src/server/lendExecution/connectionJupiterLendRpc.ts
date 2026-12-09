/**
 * connectionJupiterLendRpc — SERVER-ONLY. The RPC seams of the Jupiter Lend lane (build + simulate), backed by
 * a real connection. The RPC URL comes from the server's environment; a caller never supplies one.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import type { JupiterLendBuildRpc } from "./jupiterLendClient";
import type { JupiterLendSimulationRpc } from "./jupiterLendPlanVerification";

const SPL_TOKEN_AMOUNT_OFFSET = 64;

function tokenAmount(data: Buffer | Uint8Array): bigint | null {
  const buffer = Buffer.from(data);
  if (buffer.length < SPL_TOKEN_AMOUNT_OFFSET + 8) return null;
  return buffer.readBigUInt64LE(SPL_TOKEN_AMOUNT_OFFSET);
}

export function createConnectionJupiterLendRpc(connection: Connection): JupiterLendBuildRpc & JupiterLendSimulationRpc {
  return {
    async getLatestBlockhash() {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      return { blockhash, lastValidBlockHeight };
    },
    async measureCompute(transaction) {
      const sim = await connection.simulateTransaction(transaction, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
      if (sim.value.err != null || typeof sim.value.unitsConsumed !== "number") return null;
      const loaded = (sim.value as { loadedAccountsDataSize?: unknown }).loadedAccountsDataSize;
      return { unitsConsumed: sim.value.unitsConsumed, loadedAccountsDataSize: typeof loaded === "number" ? loaded : null };
    },
    async getBalances({ walletPublicKey, usdcAccount, shareAccount }) {
      const [wallet, usdc, share] = await connection.getMultipleAccountsInfo([new PublicKey(walletPublicKey), new PublicKey(usdcAccount), new PublicKey(shareAccount)], "confirmed");
      const usdcRaw = usdc == null ? 0n : tokenAmount(usdc.data);
      const shareRaw = share == null ? 0n : tokenAmount(share.data);
      if (usdcRaw == null || shareRaw == null) return null;
      return { lamports: BigInt(wallet?.lamports ?? 0), usdcRaw, shareRaw, usdcAccountExists: usdc != null, shareAccountExists: share != null };
    },
    async simulate({ transaction, walletPublicKey, usdcAccount, shareAccount }) {
      const sim = await connection.simulateTransaction(transaction, {
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: "confirmed",
        accounts: { encoding: "base64", addresses: [walletPublicKey, usdcAccount, shareAccount] },
      });
      if (sim.value.err != null) return { err: sim.value.err, lamports: null, usdcRaw: null, shareRaw: null };
      const [wallet, usdc, share] = sim.value.accounts ?? [];
      if (wallet == null) return { err: null, lamports: null, usdcRaw: null, shareRaw: null };
      const read = (account: { data: unknown } | null | undefined): bigint | null => {
        if (account == null) return 0n;
        const raw = Array.isArray(account.data) ? account.data[0] : account.data;
        return typeof raw === "string" ? tokenAmount(Buffer.from(raw, "base64")) : null;
      };
      return { err: null, lamports: BigInt(wallet.lamports), usdcRaw: read(usdc), shareRaw: read(share) };
    },
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no plan is offered at all. */
export function createJupiterLendRpcFromEnv(env: (key: string) => string | undefined): (JupiterLendBuildRpc & JupiterLendSimulationRpc) | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionJupiterLendRpc(new Connection(url, "confirmed"));
}
