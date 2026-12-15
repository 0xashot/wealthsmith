/**
 * orcaFromEnv — SERVER-ONLY. The Orca Withdraw / Add handler, wired to a real chain connection. The RPC URL comes from
 * the server's environment (SOLANA_RPC_URL, https only); a caller never supplies one. No RPC → the handler answers 503
 * unavailable. The kill switch is the handler's own (ORCA_EXECUTION_ENABLED, default off).
 */
import { Connection } from "@solana/web3.js";
import { createOrcaHandler } from "./orcaHandler";
import { buildOrca, simulateOrca } from "./orcaClient";
import type { EnvReader } from "../swapQuote/providerConfig";

export function createOrcaHandlerFromEnv(env: EnvReader, opts: { now?: () => number; tokenUsdPrice?: (mint: string) => Promise<number | null> } = {}) {
  const url = env("SOLANA_RPC_URL");
  const connection = typeof url === "string" && /^https:\/\//.test(url) ? new Connection(url, "confirmed") : null;
  return createOrcaHandler({
    env,
    build: connection ? (req) => buildOrca(connection, req) : null,
    simulate: connection ? (tx, e) => simulateOrca(connection, tx, e) : null,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.tokenUsdPrice ? { tokenUsdPrice: opts.tokenUsdPrice } : {}),
  });
}
