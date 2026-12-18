/**
 * connectionMarketDataRpc — SERVER-ONLY. The chain reads behind marketDataService, backed by a real
 * connection. The RPC URL comes from the server's environment; a caller never supplies one.
 * READ-ONLY: getEpochInfo, getRecentPerformanceSamples, getBlockTime, getVoteAccounts,
 * getInflationReward, the stake-pool account read in wallet/lstApy, and one getAccountInfo of Lido's state account
 * (its first 90 bytes: the stSOL exit's backing, 2026-12-18).
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { fetchLstApys } from "../../wallet/lstApy";
import type { KaminoUsdcSource, MarketDataRpc } from "./marketDataService";
import { fetchKaminoPublishedSupplyApyPct, readKaminoUsdcState } from "./kaminoUsdcReserveRead";
import { LIDO_STATE_ACCOUNT, LIDO_STATE_READ_BYTES, STSOL_MINT, decodeLidoExchangeRate } from "../../suggestions/stsolBackingGap";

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
    async getLidoExchangeRate() {
      const info = await connection.getAccountInfo(new PublicKey(LIDO_STATE_ACCOUNT), { commitment: "confirmed", dataSlice: { offset: 0, length: LIDO_STATE_READ_BYTES } });
      if (!info) return null;
      return decodeLidoExchangeRate({ owner: info.owner.toBase58(), data: new Uint8Array(info.data) }, new PublicKey(STSOL_MINT).toBytes());
    },
  };
}

/** The Kamino USDC reads, from SOLANA_RPC_URL and Kamino's public API. null when the environment has no RPC. */
export function createKaminoUsdcSourceFromEnv(env: (key: string) => string | undefined, fetchImpl?: typeof fetch, now: () => number = Date.now): KaminoUsdcSource | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return {
    readState: () => readKaminoUsdcState(url, now),
    // `fetch` is looked up when a request is made, not when this is built: a runtime without a global
    // fetch can still construct the source (and simply gets no published figure, so no rate).
    publishedSupplyApyPct: () => fetchKaminoPublishedSupplyApyPct(fetchImpl ?? fetch),
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no market figure is served. */
export function createMarketDataRpcFromEnv(env: (key: string) => string | undefined): MarketDataRpc | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionMarketDataRpc(new Connection(url, "confirmed"));
}
