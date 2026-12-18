/**
 * jupStakeFromEnv — SERVER-ONLY. The staked-JUP handler, wired to a real chain connection. The RPC URL comes from the
 * server's environment (SOLANA_RPC_URL, https only); a caller never supplies one. No RPC → the handler answers 503
 * unavailable. The kill switch is the handler's own (JUP_STAKE_EXECUTION_ENABLED, default off).
 */
import { Connection } from "@solana/web3.js";
import { createJupStakeHandler } from "./jupStakeHandler";
import { buildJupStake, simulateJupStake } from "./jupStakeClient";
import type { EnvReader } from "../swapQuote/providerConfig";

export function createJupStakeHandlerFromEnv(env: EnvReader, opts: { now?: () => number; solUsdPrice?: () => Promise<number | null> } = {}) {
  const url = env("SOLANA_RPC_URL");
  const connection = typeof url === "string" && /^https:\/\//.test(url) ? new Connection(url, "confirmed") : null;
  return createJupStakeHandler({
    env,
    build: connection ? (req) => buildJupStake(connection, req) : null,
    simulate: connection ? (tx, req) => simulateJupStake(connection, tx, req) : null,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.solUsdPrice ? { solUsdPrice: opts.solUsdPrice } : {}),
  });
}
