/**
 * connectionLendRpc — SERVER-ONLY. The two RPC seams of the lend lane (build + simulate), backed by a
 * real connection. The RPC URL comes from the server's environment; a caller never supplies one.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import type { KaminoLendBuildRpc, KaminoScopeRefresh } from "./kaminoLendClient";
import { KAMINO_USDC_SCOPE_PRICES, SCOPE_PROGRAM_ID } from "../../suggestions/lendExecution/kaminoLendVerification";
import { POSITION_IDENTITY } from "../../suggestions/klendDirectLendingPosition";
import type { LendSimulationRpc } from "./lendPlanVerification";
import type { LendSubmitRpc } from "./lendSubmitHandler";

const SPL_TOKEN_AMOUNT_OFFSET = 64;
/** A Scope chain slot with no token. */
const SCOPE_NO_TOKEN = 65_535;

/**
 * Kamino's price refresh for the approved USDC reserve, built the way Kamino's own app builds it (2026-12-07): the
 * reserve's own Scope price and TWAP chains, refreshed by Scope's SDK. null when the reserve's price account is not the
 * one our rule set pins, or anything is missing — the transaction is then built without it.
 */
async function buildScopeRefresh(rpcUrl: string): Promise<KaminoScopeRefresh | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [klend, scopeSdk, kit]: [any, any, any] = await Promise.all([import("@kamino-finance/klend-sdk"), import("@kamino-finance/scope-sdk"), import("@solana/kit")]);
  const rpc = kit.createSolanaRpc(rpcUrl);
  const reserve = await klend.Reserve.fetch(rpc, kit.address(POSITION_IDENTITY.reserveAddress));
  const sc = reserve?.config?.tokenInfo?.scopeConfiguration;
  if (sc == null || String(sc.priceFeed) !== KAMINO_USDC_SCOPE_PRICES) return null;
  const tokens = [...sc.priceChain, ...sc.twapChain].map(Number).filter((t) => Number.isInteger(t) && t !== SCOPE_NO_TOKEN);
  if (tokens.length === 0) return null;
  const scope = new scopeSdk.Scope("mainnet-beta", rpc);
  const ix = await scope.refreshPriceListIx({ prices: kit.address(KAMINO_USDC_SCOPE_PRICES) }, [...new Set(tokens)]);
  if (ix == null || String(ix.programAddress) !== SCOPE_PROGRAM_ID) return null;
  // Kit account roles: 0 readonly, 1 writable, 2 readonly signer, 3 writable signer. A signer is never accepted.
  const accounts = (ix.accounts ?? []).map((a: { address: unknown; role: number }) => ({ address: String(a.address), role: a.role }));
  if (accounts.some((a: { role: number }) => a.role >= 2)) return null;
  return { programId: SCOPE_PROGRAM_ID, data: Uint8Array.from(ix.data ?? []), accounts: accounts.map((a: { address: string; role: number }) => ({ address: a.address, writable: a.role === 1 })) };
}

function tokenAmount(data: Buffer | Uint8Array): bigint | null {
  const buffer = Buffer.from(data);
  if (buffer.length < SPL_TOKEN_AMOUNT_OFFSET + 8) return null;
  return buffer.readBigUInt64LE(SPL_TOKEN_AMOUNT_OFFSET);
}

/** Re-send interval and the longest a transaction can stay valid (~150 blocks ≈ 60-90 s); stops early once settled. */
const REBROADCAST_EVERY_MS = 2_000;
const REBROADCAST_FOR_MS = 90_000;

async function rebroadcastUntilSettled(connection: Connection, bytes: Uint8Array, signature: string): Promise<void> {
  const until = Date.now() + REBROADCAST_FOR_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, REBROADCAST_EVERY_MS));
    try {
      const { value } = await connection.getSignatureStatuses([signature]);
      const status = value[0];
      if (status && (status.err != null || status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) return;
      // Already past its last valid block: it can no longer land, and re-sending would only be refused.
      await connection.sendRawTransaction(bytes, { skipPreflight: true, maxRetries: 0 });
    } catch (error) {
      if (/blockhash not found|block height exceeded/i.test((error as { message?: string })?.message ?? "")) return;
      // Any other hiccup: try again on the next tick.
    }
  }
}

export function createConnectionLendRpc(connection: Connection): KaminoLendBuildRpc & LendSimulationRpc & LendSubmitRpc {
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
    async scopeRefresh() {
      return buildScopeRefresh(connection.rpcEndpoint);
    },
    // One simulation of the transaction as built: what it really uses, so the server can state right-sized limits.
    async measureCompute(transaction) {
      const sim = await connection.simulateTransaction(transaction, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
      if (sim.value.err != null || typeof sim.value.unitsConsumed !== "number") return null;
      const loaded = (sim.value as { loadedAccountsDataSize?: unknown }).loadedAccountsDataSize;
      return { unitsConsumed: sim.value.unitsConsumed, loadedAccountsDataSize: typeof loaded === "number" ? loaded : null };
    },
    // SIGNED bytes, sent as they are, preflight ON (Phantom's guidance: sign in the wallet, submit through your RPC).
    // Then RE-SENT every 2 s until it is confirmed or can no longer land — what a wallet does when it sends. One send
    // alone sat ~30 s unconfirmed in the first real test (4 Dec). Re-sending is safe: a transaction lands at most once.
    async sendSigned(bytes) {
      try {
        const signature = await connection.sendRawTransaction(bytes, { skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 0 });
        void rebroadcastUntilSettled(connection, bytes, signature);
        return { ok: true, signature };
      } catch (error) {
        const e = error as { name?: string; message?: string };
        const message = typeof e?.message === "string" ? e.message : "";
        if (/blockhash not found|block height exceeded/i.test(message)) return { ok: false, reason: "expired" };
        if (e?.name === "SendTransactionError" || /simulation failed|signature verification|preflight/i.test(message)) return { ok: false, reason: "rejected" };
        return { ok: false, reason: "unavailable" };
      }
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
export function createLendRpcFromEnv(env: (key: string) => string | undefined): (KaminoLendBuildRpc & LendSimulationRpc & LendSubmitRpc) | null {
  const url = env("SOLANA_RPC_URL");
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return createConnectionLendRpc(new Connection(url, "confirmed"));
}
