/**
 * connectionMarketDataRpc — SERVER-ONLY. The chain reads behind marketDataService, backed by a real
 * connection. The RPC URL comes from the server's environment; a caller never supplies one.
 * READ-ONLY: getEpochInfo, getRecentPerformanceSamples, getBlockTime, getVoteAccounts,
 * getInflationReward, and the stake-pool account read in wallet/lstApy.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { fetchLstApys } from "../../wallet/lstApy";
import type { MarketDataRpc } from "./marketDataService";

export function createConnectionMarketDataRpc(connection: Connection): MarketDataRpc {
  return {
    getEpochInfo: () => connection.getEpochInfo("confirmed"),
    getRecentPerformanceSamples: (limit) => connection.getRecentPerformanceSamples(limit),
    getBlockTime: (slot) => connection.getBlockTime(slot),
    async getValidator(voteAccount) {
      const all = await connection.getVoteAccounts("confirmed");
      const current = all.current.find((v) => v.votePubkey === voteAccount);
      const delinquent = current ? undefined : all.delinquent.find((v) => v.votePubkey === voteAccount);
      const v = current ?? delinquent;
      if (!v) return null;
      return { commissionPct: v.commission, activatedStakeLamports: v.activatedStake, delinquent: !current };
    },
    async getVoteAccountReward(voteAccount, epoch) {
      const [reward] = await connection.getInflationReward([new PublicKey(voteAccount)], epoch);
      return reward && typeof reward.amount === "number" ? reward.amount : null;
    },
    async getStakePoolApyPct(mint) {
      const apys = await fetchLstApys(connection, [mint]);
      const apy = apys.get(mint);
      return typeof apy === "number" ? apy : null;
    },
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no market figure is served. */
export function createMarketDataRpcFromEnv(env: (key: string) => string | undefined): MarketDataRpc | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionMarketDataRpc(new Connection(url, "confirmed"));
}
