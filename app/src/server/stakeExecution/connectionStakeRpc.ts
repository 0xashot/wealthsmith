/**
 * connectionStakeRpc — SERVER-ONLY. The RPC seams of the native-staking lane (build + simulate), backed
 * by a real connection. The RPC URL comes from the server's environment; a caller never supplies one.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import type { NativeStakeBuildRpc, StakeChainAccount } from "./nativeStakeBuilder";
import type { StakeSimulationRpc } from "./stakePlanVerification";
import { measureEpochTiming } from "../../wallet/epochTiming";

export function createConnectionStakeRpc(connection: Connection): NativeStakeBuildRpc & StakeSimulationRpc {
  return {
    async getLatestBlockhash() {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      return { blockhash, lastValidBlockHeight };
    },
    async getAccounts(addresses) {
      if (addresses.length === 0) return [];
      const infos = await connection.getMultipleAccountsInfo(addresses.map((a) => new PublicKey(a)), "confirmed");
      return infos.map((info): StakeChainAccount | null => (info == null ? null : { lamports: BigInt(info.lamports), owner: info.owner.toBase58(), data: Uint8Array.from(info.data) }));
    },
    async getRentExemptLamports(space) {
      return BigInt(await connection.getMinimumBalanceForRentExemption(space, "confirmed"));
    },
    async getMinimumDelegationLamports() {
      return BigInt((await connection.getStakeMinimumDelegation({ commitment: "confirmed" })).value);
    },
    async getEpoch() {
      const info = await connection.getEpochInfo("confirmed");
      // How long the epoch has left comes from the MEASURED slot length. If it cannot be measured the
      // plan still goes out — only the "in about N hours" line is left off. A failed measurement never
      // blocks a transaction and is never replaced by an assumed slot length.
      let epochEndsInSeconds: number | null = null;
      try {
        const timing = await measureEpochTiming({
          getEpochInfo: async () => info,
          getRecentPerformanceSamples: (limit) => connection.getRecentPerformanceSamples(limit),
          getBlockTime: (slot) => connection.getBlockTime(slot),
        });
        epochEndsInSeconds = timing?.epochEndsInSeconds ?? null;
      } catch { epochEndsInSeconds = null; }
      return { epoch: info.epoch, slotIndex: info.slotIndex, slotsInEpoch: info.slotsInEpoch, epochEndsInSeconds };
    },
    async simulate({ transaction, addresses }) {
      const sim = await connection.simulateTransaction(transaction, {
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: "confirmed",
        accounts: { encoding: "base64", addresses },
      });
      if (sim.value.err != null) return { err: sim.value.err, accounts: null };
      const accounts = (sim.value.accounts ?? []).map((a): StakeChainAccount | null => {
        if (a == null) return null;
        const raw = Array.isArray(a.data) ? a.data[0] : a.data;
        return { lamports: BigInt(a.lamports), owner: a.owner, data: typeof raw === "string" ? Uint8Array.from(Buffer.from(raw, "base64")) : new Uint8Array() };
      });
      return { err: null, accounts };
    },
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no plan is offered at all. */
export function createStakeRpcFromEnv(env: (key: string) => string | undefined): (NativeStakeBuildRpc & StakeSimulationRpc) | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionStakeRpc(new Connection(url, "confirmed"));
}
