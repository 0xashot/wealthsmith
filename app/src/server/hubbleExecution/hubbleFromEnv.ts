/**
 * hubbleFromEnv — SERVER-ONLY. The Hubble exit handler, wired to a real chain connection. The RPC URL comes from the
 * server's environment (SOLANA_RPC_URL, https only); a caller never supplies one. No RPC → the handler answers 503
 * unavailable. The kill switch is the handler's own (HUBBLE_EXECUTION_ENABLED, default off).
 */
import { Connection } from "@solana/web3.js";
import { createHubbleHandler } from "./hubbleHandler";
import { buildHubble, simulateHubble } from "./hubbleClient";
import type { EnvReader } from "../swapQuote/providerConfig";

export function createHubbleHandlerFromEnv(env: EnvReader, opts: { now?: () => number; tokenUsdPrice?: (mint: string) => Promise<number | null> } = {}) {
  const url = env("SOLANA_RPC_URL");
  const connection = typeof url === "string" && /^https:\/\//.test(url) ? new Connection(url, "confirmed") : null;
  return createHubbleHandler({
    env,
    build: connection ? (req) => buildHubble(connection, req) : null,
    simulate: connection ? (tx, wallet, metadata, mints) => simulateHubble(connection, tx, wallet, metadata, mints) : null,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.tokenUsdPrice ? { tokenUsdPrice: opts.tokenUsdPrice } : {}),
  });
}
