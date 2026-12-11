/**
 * meteoraRemoveFromEnv — SERVER-ONLY. The Meteora Remove handler, wired to a real chain connection. The RPC URL
 * comes from the server's environment (SOLANA_RPC_URL, https only); a caller never supplies one. No RPC → the
 * handler answers 503 unavailable. The kill switch is the handler's own (METEORA_EXECUTION_ENABLED).
 */
import { Connection } from "@solana/web3.js";
import { createMeteoraRemoveHandler } from "./meteoraRemoveHandler";
import { buildMeteoraRemove, simulateMeteoraRemove } from "./meteoraRemoveClient";
import type { EnvReader } from "../swapQuote/providerConfig";

export function createMeteoraRemoveHandlerFromEnv(env: EnvReader, opts: { now?: () => number; tokenUsdPrice?: (mint: string) => Promise<number | null> } = {}) {
  const url = env("SOLANA_RPC_URL");
  const connection = typeof url === "string" && /^https:\/\//.test(url) ? new Connection(url, "confirmed") : null;
  return createMeteoraRemoveHandler({
    env,
    build: connection ? (req) => buildMeteoraRemove(connection, req) : null,
    simulate: connection ? (tx, wallet, tokens) => simulateMeteoraRemove(connection, tx, wallet, tokens) : null,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.tokenUsdPrice ? { tokenUsdPrice: opts.tokenUsdPrice } : {}),
  });
}
