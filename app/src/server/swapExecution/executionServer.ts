/**
 * executionServer — Phase 4 (SERVER-ONLY). The node:http binding for `POST /api/swap-execute`.
 *
 * Phase 2 built the handler; nothing ever served it. A handler with no transport is a handler
 * nobody has run end to end, so this is the smallest thing that makes the execution lane
 * reachable — locally for verification now, and as the same shape the backend will mount later.
 *
 * A SEPARATE LISTENER from `swapQuote/httpServer.ts`, deliberately. That file documents the quote
 * service as something that "constructs / simulates / signs / submits NOTHING", and its fixtures
 * hold it to that. Adding an execute route to it would make the claim false for the process even
 * though it stayed true for the handler, and a guarantee with an asterisk is not one. Two
 * listeners, two routes, two claims that each remain exactly true.
 *
 * What this process still never does: sign, submit, or hold a key. It returns an UNSIGNED
 * transaction. The signature happens in the user's wallet, once, per transaction.
 *
 * OFF BY DEFAULT. The handler's kill switch (`SWAP_EXECUTION_ENABLED` must be exactly "true")
 * is checked inside every request, before validation. This file adds a second, louder check at
 * STARTUP: a disabled environment logs that it is disabled and serves 503s, so an operator can
 * tell the difference between "execution is off" and "the deploy is broken" without reading code.
 */
import http from "node:http";
import { createSwapExecuteHandler, isExecutionEnabled } from "./executionHandler";
import { createSanctumListResolverFromRpc } from "../swapQuote/sanctumListAllowance";
import { createLendExecuteHandler } from "../lendExecution/lendExecutionHandler";
import { createJupiterLendExecuteHandler } from "../lendExecution/jupiterLendExecutionHandler";
import { createJupiterLendRpcFromEnv } from "../lendExecution/connectionJupiterLendRpc";
import { createKaminoVaultExecuteHandler } from "../lendExecution/kaminoVaultExecutionHandler";
import { createMeteoraRemoveHandlerFromEnv } from "../meteoraExecution/meteoraRemoveFromEnv";
import { createMeteoraAddHandlerFromEnv } from "../meteoraExecution/meteoraAddFromEnv";
import { createHubbleHandlerFromEnv } from "../hubbleExecution/hubbleFromEnv";
import { createOrcaHandlerFromEnv } from "../orcaExecution/orcaFromEnv";
import { createJupStakeHandlerFromEnv } from "../jupStakeExecution/jupStakeFromEnv";
import { createKaminoVaultRpcFromEnv } from "../lendExecution/connectionKaminoVaultRpc";
import { createLendRpcFromEnv } from "../lendExecution/connectionLendRpc";
import { createLendSubmitHandler } from "../lendExecution/lendSubmitHandler";
import { createStakeExecuteHandler } from "../stakeExecution/stakeExecutionHandler";
import { createMarketDataHandler, createMarketDataService } from "../marketData/marketDataService";
import { createKaminoUsdcSourceFromEnv, createMarketDataRpcFromEnv } from "../marketData/connectionMarketDataRpc";
import { createStakeRpcFromEnv } from "../stakeExecution/connectionStakeRpc";
import { createTokenCleanupHandler } from "../tokenCleanup/tokenCleanupHandler";
import { createTokenCleanupRpcFromEnv } from "../tokenCleanup/connectionTokenCleanupRpc";
import { createConfirmationChecker } from "./confirmationStatus";
// TOKEN CHECK (hackathon feature, removable): its own service and switch.
import { createTokenCheckHandler, createTokenCheckService } from "../tokenCheck/tokenCheckService";
import { createJupiterPriceSource } from "../swapQuote/jupiterPriceSource";
import { createResilientPriceSource } from "../swapQuote/resilientPriceSource";
import { readJupiterApiKey, withJupiterApiKey } from "../../wallet/jupiterApi";
import { createInputTokenAccountFinder } from "./tokenAccountLookup";
import { EXECUTION_RPC_ENV_KEY } from "./planVerification";
import { SwapRateLimiter, SWAP_RATE_LIMIT_CONFIG } from "../swapQuote/rateLimit";
import { nodeEnvReader, detectLeakedSwapEnv, SWAP_PROVIDER_ENDPOINTS, type EnvReader } from "../swapQuote/providerConfig";

/** Default port. Distinct from the quote service's 8787 so both can run side by side in dev. */
export const DEFAULT_EXECUTION_PORT = 8788;

/** Network fees are paid in SOL. Wrapped SOL is how the price source names it. */
const SOL_MINT_FOR_FEES = "So11111111111111111111111111111111111111112";

export interface ExecutionServerOptions {
  port?: number;
  env?: EnvReader;
  fetchImpl?: typeof fetch;
  now?: () => number;
  allowedOrigin?: string | null;
}

function corsHeaders(origin: string | undefined, allowed: string | null): Record<string, string> {
  // Echo the Origin only when it matches the single approved one. Deny by default, same as the
  // quote service — an execution route is the last place to be relaxed about who may call it.
  if (allowed && origin && origin === allowed) {
    return {
      "access-control-allow-origin": allowed,
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      vary: "Origin",
    };
  }
  return {};
}

/**
 * Build the request listener.
 *
 * The `quoteEndpoint` comes from server config or a server-only env override — never from the
 * request. A caller who could choose the quote host could choose the terms.
 */
export function createExecutionRequestListener(opts: ExecutionServerOptions = {}): http.RequestListener {
  const env = opts.env ?? nodeEnvReader;

  // Fail fast on a leaked VITE_ swap secret, exactly as the quote entry does. A build that would
  // ship a provider credential to the browser must not start a server that uses one.
  const leaked = detectLeakedSwapEnv(env);
  if (leaked.length > 0) throw new Error(`swap_execution_env_leak: ${leaked.join(",")}`);

  const allowedOrigin = opts.allowedOrigin ?? env("SWAP_ALLOWED_ORIGIN") ?? null;
  const quoteEndpoint = env("JUPITER_QUOTE_URL") ?? SWAP_PROVIDER_ENDPOINTS.jupiter.quoteEndpoint;

  // ONE price source for this process: the terms' USD values and the fee's USD value share its
  // lookups and its short cache, instead of each making calls of their own against an API that
  // refuses after about five in ten seconds. The same public source the quote lane uses, so the
  // USD under an amount here and in the route comparison are the same number from the same place.
  // Requests to api.jup.ag — the plan's quote, the swap build and the prices — carry the Jupiter
  // API key when one is configured (wallet/jupiterApi.ts). Nothing else does.
  const jupiterFetch = withJupiterApiKey(opts.fetchImpl ?? fetch, () => readJupiterApiKey(env));
  const prices = createResilientPriceSource(createJupiterPriceSource(jupiterFetch));
  // Raydium can be built for only where the taker's token account can be read from the chain —
  // the same server-only RPC the simulation uses. No RPC → no Raydium plans (and no plans at all).
  const rpcUrl = env(EXECUTION_RPC_ENV_KEY);
  const raydium = rpcUrl
    ? {
        quoteEndpoint: env("RAYDIUM_QUOTE_URL") ?? (SWAP_PROVIDER_ENDPOINTS.raydium.quoteEndpoint as string),
        findInputTokenAccount: createInputTokenAccountFinder(rpcUrl),
      }
    : undefined;
  const handler = createSwapExecuteHandler({
    quoteEndpoint,
    env,
    raydium,
    fetchImpl: jupiterFetch,
    now: opts.now,
    priceSource: prices,
    // Sanctum-list tokens are read on the same server-only RPC; no RPC → none are allowed.
    sanctumList: rpcUrl ? createSanctumListResolverFromRpc(rpcUrl) : undefined,
  });
  // LENDING (Kamino deposit / withdraw) shares this listener — same origin rule, same rate limiter —
  // but nothing else: its own handler, its own kill switch (LEND_EXECUTION_ENABLED, default off), and
  // a plain fetch (the Jupiter key wrapper has no business on a request to another provider).
  // SOL's price, bounded so a slow price never holds anything up. ONE lookup shared by the fee on a
  // reverted swap (reported as a charge that already happened, so it is priced from the SAME public
  // source the terms above it were priced with) and by the dollar figures of a deposit / withdraw
  // plan. A failed price simply drops the dollar figure.
  const feePriceSource = prices;
  const solUsdPrice = async (): Promise<number | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2_500);
    try {
      return (await feePriceSource.getUsdPrice(SOL_MINT_FOR_FEES, controller.signal))?.usd ?? null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const lendRpc = createLendRpcFromEnv(env);
  const lendHandler = createLendExecuteHandler({ env, rpc: lendRpc, fetchImpl: opts.fetchImpl, now: opts.now, solUsdPrice });
  // JUPITER LEND (USDC deposit / withdraw on a position the wallet already holds) shares the listener the same way:
  // its own handler and its own kill switch (JUPITER_LEND_EXECUTION_ENABLED, default off). It calls no provider.
  const jupiterLendHandler = createJupiterLendExecuteHandler({ env, rpc: createJupiterLendRpcFromEnv(env), now: opts.now, solUsdPrice });
  const kaminoVaultHandler = createKaminoVaultExecuteHandler({ env, rpc: createKaminoVaultRpcFromEnv(env), now: opts.now, solUsdPrice });
  // METEORA REMOVE (DLMM / DAMM v2, a position the wallet already holds): its own handler and kill switch
  // (METEORA_EXECUTION_ENABLED, default off), on the same listener.
  const meteoraRemoveHandler = createMeteoraRemoveHandlerFromEnv(env, {
    now: opts.now,
    // The same shared, keyed price source the other lanes use — for the dollar figures only.
    tokenUsdPrice: async (mint) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2_000);
      try { return (await prices.getUsdPrice(mint, controller.signal))?.usd ?? null; } catch { return null; } finally { clearTimeout(timer); }
    },
  });
  // METEORA ADD (2026-12-12): same switch as Remove (one per venue), same price source.
  const meteoraAddHandler = createMeteoraAddHandlerFromEnv(env, {
    now: opts.now,
    tokenUsdPrice: async (mint) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2_000);
      try { return (await prices.getUsdPrice(mint, controller.signal))?.usd ?? null; } catch { return null; } finally { clearTimeout(timer); }
    },
  });
  // HUBBLE (2026-12-15): Repay / Withdraw all / Close on a loan the wallet already holds — its own handler and kill
  // switch (HUBBLE_EXECUTION_ENABLED, default off), on the same listener, the same price source for the dollar figures.
  const hubbleHandler = createHubbleHandlerFromEnv(env, {
    now: opts.now,
    tokenUsdPrice: async (mint) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2_000);
      try { return (await prices.getUsdPrice(mint, controller.signal))?.usd ?? null; } catch { return null; } finally { clearTimeout(timer); }
    },
  });
  // ORCA (2026-12-15): Withdraw / Add on a Whirlpool position the wallet already holds — its own handler and kill
  // switch (ORCA_EXECUTION_ENABLED, default off; one switch for both), on the same listener, the same price source.
  const orcaHandler = createOrcaHandlerFromEnv(env, {
    now: opts.now,
    tokenUsdPrice: async (mint) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2_000);
      try { return (await prices.getUsdPrice(mint, controller.signal))?.usd ?? null; } catch { return null; } finally { clearTimeout(timer); }
    },
  });
  // STAKED JUP (2026-12-17): Add / Unstake all / Cancel Unstaking / Withdraw on JUP the wallet already has staked — its own
  // handler and kill switch (JUP_STAKE_EXECUTION_ENABLED, default off), on the same listener. It calls no provider.
  const jupStakeHandler = createJupStakeHandlerFromEnv(env, { now: opts.now, solUsdPrice });
  // The SIGNED transaction, sent through our RPC (Phantom's guidance for its simulation warning, 2026-12-04).
  const lendSubmitHandler = createLendSubmitHandler({ env, rpc: lendRpc });
  // NATIVE STAKING (stake / unstake / withdraw through the approved validator) shares the listener the same
  // way: its own handler and its own kill switch (STAKE_EXECUTION_ENABLED, default off). It calls no provider.
  const stakeHandler = createStakeExecuteHandler({ env, rpc: createStakeRpcFromEnv(env), now: opts.now, solUsdPrice });
  // BURN / CLOSE of tokens we do not count: its own handler and its own kill switch (BURN_EXECUTION_ENABLED, default
  // off). It calls no provider.
  const cleanupHandler = createTokenCleanupHandler({ env, rpc: createTokenCleanupRpcFromEnv(env), now: opts.now, solUsdPrice });
  // LIVE MARKET FIGURES (staking rates, commission, epoch length). A read of public data: no wallet, no
  // transaction and so no kill switch. Read at most every few minutes and answered from memory.
  const marketData = createMarketDataService({ rpc: createMarketDataRpcFromEnv(env), kamino: createKaminoUsdcSourceFromEnv(env, opts.fetchImpl, opts.now), now: opts.now });
  const marketDataHandler = createMarketDataHandler(marketData);
  // Keep sampling between requests, so the Kamino rate (two reads three minutes apart) is ready for the
  // first visitor. Skipped under a supplied clock — that is a test driving time by hand.
  if (!opts.now) marketData.startBackground();
  const checkConfirmation = createConfirmationChecker({ env, solUsdPrice });
  // TOKEN CHECK: public facts per token from Jupiter, DexScreener and our RPC. Off unless TOKEN_CHECK_ENABLED="true".
  const tokenCheckHandler = createTokenCheckHandler({ env, service: createTokenCheckService({ env, fetchImpl: opts.fetchImpl, now: opts.now }) });
  const limiter = new SwapRateLimiter();

  return (req, res) => {
    const cors = corsHeaders(req.headers.origin, allowedOrigin);
    const send = (status: number, body: unknown, extra: Record<string, string> = {}) => {
      // A plan is never cacheable: it is bound to one blockhash, one wallet and one 25s window.
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...cors, ...extra });
      res.end(JSON.stringify(body));
    };

    if (req.method === "OPTIONS") { send(204, {}); return; }

    if (req.method === "GET" && req.url?.startsWith("/health")) {
      // Reports only whether execution is switched on — never the provider endpoint or any env value.
      const enabled = isExecutionEnabled(env);
      send(enabled ? 200 : 503, { state: enabled ? "enabled" : "disabled", lane: "swap_execution" });
      return;
    }

    // Confirmation status: a READ, so GET, and deliberately before the POST-only gate below.
    // It returns one of three words and nothing about the transaction's contents.
    if (req.method === "GET" && req.url?.startsWith("/api/swap-execute/status")) {
      const params = new URL(req.url, "http://localhost").searchParams;
      const signature = params.get("signature") ?? "";
      // Where to read the delivered amount. Both or neither — a balance delta needs an account
      // and a mint — and both are public values already on the caller's screen.
      const owner = params.get("owner");
      const mint = params.get("mint");
      const delivery = owner && mint ? { owner, mint } : null;
      // The last block the transaction may land in — public, from the caller's own plan. Digits only.
      const lastValidRaw = params.get("lastValidBlockHeight") ?? "";
      const lastValidBlockHeight = /^[1-9][0-9]{0,14}$/.test(lastValidRaw) ? Number(lastValidRaw) : null;
      void (async () => {
        const result = await checkConfirmation(signature, delivery, { lastValidBlockHeight });
        if (result == null) { send(400, { error: "invalid_signature" }); return; }
        send(200, result);
      })();
      return;
    }

    // Market figures: a READ, so GET, before the POST-only gate. Answered from memory; the app judges
    // each figure's age itself, against the server time the document carries.
    if (req.method === "GET" && req.url?.startsWith("/api/market-data")) {
      void (async () => {
        const result = await marketDataHandler();
        // Never cached: the document carries the server's clock, and the app dates every figure against it.
        send(result.status, result.body);
      })();
      return;
    }

    // TOKEN CHECK: a READ, so GET, before the POST-only gate.
    if (req.method === "GET" && req.url?.startsWith("/api/token-check")) {
      void (async () => {
        const result = await tokenCheckHandler(new URL(req.url ?? "", "http://localhost").searchParams);
        send(result.status, result.body);
      })();
      return;
    }

    const isLendSubmit = req.method === "POST" && req.url?.startsWith("/api/lend-execute/submit") === true;
    const isLend = !isLendSubmit && req.method === "POST" && req.url?.startsWith("/api/lend-execute") === true;
    const isJupiterLend = req.method === "POST" && req.url?.startsWith("/api/jupiter-lend-execute") === true;
    const isKaminoVault = req.method === "POST" && req.url?.startsWith("/api/kamino-vault-execute") === true;
    const isMeteoraRemove = req.method === "POST" && req.url?.startsWith("/api/meteora-remove") === true;
    const isMeteoraAdd = req.method === "POST" && req.url?.startsWith("/api/meteora-add") === true;
    const isHubble = req.method === "POST" && req.url?.startsWith("/api/hubble-execute") === true;
    const isOrca = req.method === "POST" && req.url?.startsWith("/api/orca-execute") === true;
    const isJupStake = req.method === "POST" && req.url?.startsWith("/api/jup-stake-execute") === true;
    const isStake = req.method === "POST" && req.url?.startsWith("/api/stake-execute") === true;
    const isCleanup = req.method === "POST" && req.url?.startsWith("/api/burn-execute") === true;
    if (!isLend && !isLendSubmit && !isJupiterLend && !isKaminoVault && !isMeteoraRemove && !isMeteoraAdd && !isHubble && !isOrca && !isJupStake && !isStake && !isCleanup && (req.method !== "POST" || !req.url?.startsWith("/api/swap-execute"))) {
      send(404, { error: "not_found" });
      return;
    }

    const callerId =
      req.headers["x-forwarded-for"]?.toString().split(",")[0].trim() || req.socket.remoteAddress || "anon";
    const decision = limiter.acquire(callerId);
    if (!decision.allowed) {
      send(429, { error: "rate_limited", reason: decision.reason }, { "retry-after": String(Math.ceil(decision.retryAfterMs / 1000)) });
      return;
    }

    let raw = "";
    let aborted = false;
    req.on("data", (c) => {
      raw += c;
      if (raw.length > SWAP_RATE_LIMIT_CONFIG.maxBodyBytes) { aborted = true; req.destroy(); }
    });
    req.on("end", async () => {
      if (aborted) { limiter.release(); return; }
      let body: unknown;
      try { body = JSON.parse(raw); } catch { limiter.release(); send(400, { error: "invalid_json" }); return; }
      try {
        const result = isJupStake ? await jupStakeHandler({ method: "POST", body }) : isOrca ? await orcaHandler({ method: "POST", body }) : isHubble ? await hubbleHandler({ method: "POST", body }) : isMeteoraAdd ? await meteoraAddHandler({ method: "POST", body }) : isMeteoraRemove ? await meteoraRemoveHandler({ method: "POST", body }) : isKaminoVault ? await kaminoVaultHandler({ method: "POST", body }) : isJupiterLend ? await jupiterLendHandler({ method: "POST", body }) : isCleanup ? await cleanupHandler({ method: "POST", body }) : isStake ? await stakeHandler({ method: "POST", body }) : isLendSubmit ? await lendSubmitHandler({ method: "POST", body }) : isLend ? await lendHandler({ method: "POST", body }) : await handler({ method: "POST", body });
        send(result.status, result.body);
      } catch {
        // Never a stack trace, never a provider error. The client has one correct response to all
        // of these — fall back to the handoff — and `unavailable` is what says so.
        send(503, { error: "unavailable" });
      } finally {
        limiter.release();
      }
    });
    req.on("error", () => { limiter.release(); });
  };
}

/** Start the execution server. Logs whether the kill switch is on, so "off" is never mistaken for "broken". */
export function startSwapExecuteServer(opts: ExecutionServerOptions = {}): http.Server {
  const env = opts.env ?? nodeEnvReader;
  const port = opts.port ?? Number(env("EXECUTION_PORT") ?? DEFAULT_EXECUTION_PORT);
  const server = http.createServer(createExecutionRequestListener({ ...opts, env }));
  server.listen(port, () => {
    const state = isExecutionEnabled(env) ? "ENABLED" : "DISABLED (SWAP_EXECUTION_ENABLED is not \"true\" — every request returns 503)";
    // eslint-disable-next-line no-console
    console.log(`swap-execute server listening on :${port} — POST /api/swap-execute, GET /health — execution ${state}`);
  });
  return server;
}
