/**
 * meteoraAddFromEnv — SERVER-ONLY. The Meteora Add handler, wired to a real chain connection (2026-12-12). The RPC URL
 * comes from the server's environment (SOLANA_RPC_URL, https only); a caller never supplies one. No RPC → 503. The kill
 * switch is Withdraw's (METEORA_EXECUTION_ENABLED): one switch per venue, both directions.
 */
import { Connection } from "@solana/web3.js";
import { createMeteoraAddHandler } from "./meteoraAddHandler";
import { buildMeteoraAdd, quoteMeteoraAdd, simulateMeteoraAdd } from "./meteoraAddClient";
import type { EnvReader } from "../swapQuote/providerConfig";

export function createMeteoraAddHandlerFromEnv(env: EnvReader, opts: { now?: () => number; tokenUsdPrice?: (mint: string) => Promise<number | null> } = {}) {
  const url = env("SOLANA_RPC_URL");
  const connection = typeof url === "string" && /^https:\/\//.test(url) ? new Connection(url, "confirmed") : null;
  return createMeteoraAddHandler({
    env,
    quote: connection ? (req) => quoteMeteoraAdd(connection, req) : null,
    build: connection ? (req) => buildMeteoraAdd(connection, req) : null,
    // The wallet's SOL, its two token accounts and the pool's two reserves, before and after.
    simulate: connection ? (tx, wallet, tokens, reserves) => simulateMeteoraAdd(connection, tx, wallet, tokens, reserves) : null,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.tokenUsdPrice ? { tokenUsdPrice: opts.tokenUsdPrice } : {}),
  });
}
