/**
 * connectionTokenCleanupRpc — SERVER-ONLY. The chain reads behind burn / close (build + simulate), backed by a real
 * connection. The RPC URL comes from the server's environment (SOLANA_RPC_URL); a caller never supplies one.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import type { TokenCleanupBuildRpc, TokenCleanupChainAccount } from "../../suggestions/tokenCleanup/tokenCleanupBuilder";
import type { TokenCleanupSimulationRpc } from "./tokenCleanupHandler";

interface ParsedTokenAccountInfo {
  mint?: string;
  owner?: string;
  state?: string;
  tokenAmount?: { amount?: string; decimals?: number };
}

export function createConnectionTokenCleanupRpc(connection: Connection): TokenCleanupBuildRpc & TokenCleanupSimulationRpc {
  return {
    async getLatestBlockhash() {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      return { blockhash, lastValidBlockHeight };
    },
    async getTokenAccounts(walletPublicKey, mint) {
      const owner = new PublicKey(walletPublicKey);
      const res = await connection.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(mint) }, "confirmed");
      return res.value.map((a): TokenCleanupChainAccount => {
        const parsed = (a.account.data as { parsed?: { info?: ParsedTokenAccountInfo } }).parsed?.info ?? {};
        // Only an account this wallet owns, for this mint. Anything else is unreadable, not "absent".
        if (parsed.owner !== walletPublicKey || parsed.mint !== mint) throw new Error("account_mismatch");
        return {
          address: a.pubkey.toBase58(),
          programId: a.account.owner.toBase58(),
          amountRaw: String(parsed.tokenAmount?.amount ?? ""),
          decimals: Number(parsed.tokenAmount?.decimals ?? -1),
          lamports: BigInt(a.account.lamports),
          frozen: parsed.state === "frozen",
        };
      });
    },
    async getLamports(address) {
      return BigInt(await connection.getBalance(new PublicKey(address), "confirmed"));
    },
    async simulate({ transaction, addresses }) {
      const sim = await connection.simulateTransaction(transaction, {
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: "confirmed",
        accounts: { encoding: "base64", addresses },
      });
      if (sim.value.err != null) return { err: sim.value.err, lamports: null };
      return { err: null, lamports: (sim.value.accounts ?? []).map((a) => (a == null ? null : BigInt(a.lamports))) };
    },
  };
}

/** Built from SOLANA_RPC_URL. null when the environment has no RPC — then no plan is offered at all. */
export function createTokenCleanupRpcFromEnv(env: (key: string) => string | undefined): (TokenCleanupBuildRpc & TokenCleanupSimulationRpc) | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionTokenCleanupRpc(new Connection(url, "confirmed"));
}
