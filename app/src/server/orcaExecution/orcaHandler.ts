/**
 * orcaHandler — SERVER-ONLY. `POST /api/orca-execute` (2026-12-15, orcaExecutionDecision).
 *
 * Returns the UNSIGNED transaction of an Orca Withdraw (a share of a Whirlpool position, its fees; all of it also
 * collects rewards and closes the position) or Add (more of the pool's two tokens into the same position, range
 * kept) for a position the wallet already holds — or, for an Add in "quote" mode, the amounts only. It never signs,
 * never submits, never sees a private key, and never takes a URL from the caller.
 *
 * THE CALLER NAMES THE POSITION, AND ONLY THE POSITION: its account, the action, the wallet, and the share (withdraw)
 * or one amount and the limits (add). The pool, its vaults and tokens, the tick arrays, the rewards and every
 * destination account are read from the chain by the builder (orcaClient); a caller naming any of them is refused
 * (400 destination_not_selectable).
 *
 * REFUSED WITH A REASON (422; the row keeps Manage → Orca's own site): a position the wallet's own token account does
 * not hold (no_position; nft_outside_wallet_account when the wallet holds it elsewhere), a BUNDLED position, a LOCKED
 * one, a pool token with a transfer hook or transfer fee (unsupported_token), a close whose rewards do not fit one
 * transaction (rewards_do_not_fit), a share that moves nothing (nothing_to_withdraw); for Add: over_limit,
 * wrong_side, nothing_to_add. A simulation that fails is mapped to what it said (AMENDED 2026-12-15, review
 * finding 5): the wallet cannot pay (the fee, a new account's deposit, or a transfer ran short) → not_enough_funds,
 * for a withdrawal as for an add; a PROGRAM refusing it → locked, price_moved (its slippage checks), otherwise
 * simulation_failed; anything that never reached a program (an expired blockhash, an RPC that could not simulate)
 * says nothing about the plan → 503 unavailable, which the browser offers to try again.
 *
 * EVERY PLAN IS CHECKED TWICE BEFORE IT IS OFFERED: its bytes against the rule set (orcaVerification — the same the
 * browser runs), then SIMULATED. It must succeed, and — MEASURED ON THE WALLET'S SIDE ONLY (AMENDED 2026-12-15,
 * review finding 2: the pool's vaults move in almost every slot with other people's swaps, so they are not read) —
 *   withdraw  each pool token ARRIVES in the wallet by at least its floor (wrapped SOL as SOL); NO token of the plan
 *             leaves the wallet; rewards only arrive; the wallet's SOL, beyond the fee, new token accounts' deposits
 *             and the deposits of the accounts the plan closes, does not drop; a full withdrawal leaves no position,
 *             a partial one leaves exactly the rest of its liquidity.
 *   add       each pool token leaves the wallet by no more than its cap (and something does); nothing arrives; its
 *             SOL drops by no more than the SOL side's cap plus the fee and new accounts' deposits; the position's
 *             liquidity grows by exactly the planned amount.
 * The SOL a plan moved is the wallet's SOL change with the fee and new accounts' deposits added back and the closed
 * accounts' deposits taken out (orcaSolMoved) — exact, since every one of those is read from the simulation itself.
 *
 * KILL SWITCH. `ORCA_EXECUTION_ENABLED` must be exactly "true"; anything else answers 503 before anything else is
 * looked at. One switch for Withdraw and Add, default OFF.
 */
import { Buffer } from "buffer";
import type { VersionedTransaction } from "@solana/web3.js";
import {
  ORCA_EXECUTION_ENABLED_KEY, ORCA_PLAN_TTL_MS, ORCA_WITHDRAW_ALL_BPS, ORCA_WSOL_MINT,
  type OrcaAddQuote, type OrcaExpectation, type OrcaPlan, type OrcaRequest,
} from "../../suggestions/orcaExecution/orcaContracts";
import { ORCA_VERIFICATION_VERSION, verifyOrcaPlan } from "../../suggestions/orcaExecution/orcaVerification";
import { orcaPlanTokenAccounts } from "../../suggestions/orcaExecution/orcaInstructions";
import type { OrcaBuildError, OrcaBuildResult, OrcaSimulationEffect } from "./orcaClient";
import type { EnvReader } from "../swapQuote/providerConfig";

/** A new token account's deposit (rent), at most — an upper bound for the SOL a plan may take beyond its fee. */
const TOKEN_ACCOUNT_RENT_MAX_LAMPORTS = 2_500_000n;

/**
 * PURE. The SOL the plan itself moved for the wallet (lamports; positive = arrived, negative = left): the wallet's
 * SOL change, with the network fee and the deposits of new token accounts added back, and the lamports of the
 * accounts the plan closed (the position's deposit, a wrapped-SOL account the wallet already had) taken out.
 */
export function orcaSolMoved(sim: Pick<OrcaSimulationEffect, "lamportsDelta" | "createdLamports" | "closedLamports">, networkFeeLamports: bigint): bigint {
  return sim.lamportsDelta + networkFeeLamports + sim.createdLamports - sim.closedLamports;
}
const PRICE_TIMEOUT_MS = 2_000;
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const RAW_RE = /^(0|[1-9][0-9]{0,19})$/;
const U64_MAX = 18_446_744_073_709_551_615n;
/** Whirlpool program errors that mean something specific to the user. */
const ORCA_ERROR_LOCKED = 6059;
const ORCA_ERRORS_PRICE_MOVED: readonly number[] = [6017, 6018];

export interface OrcaHttpRequest {
  method?: string;
  body?: unknown;
}

export type OrcaError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_position" | "invalid_amount"
  | "invalid_mode" | "invalid_limits" | "invalid_wallet"
  | Exclude<OrcaBuildError, "unavailable" | "invalid_position">
  | "price_moved" | "not_enough_funds" | "simulation_failed" | "unavailable";

export type OrcaHttpResponse =
  | { status: 200; body: OrcaPlan | OrcaAddQuote }
  | { status: 400 | 405 | 422 | 503; body: { error: OrcaError; /** over_limit: the token that ran over. */ side?: "a" | "b" } };

export interface OrcaDeps {
  env: EnvReader;
  /** Build from the chain (orcaClient.buildOrca). Absent → nothing is offered (503). */
  build?: ((req: OrcaRequest) => Promise<OrcaBuildResult>) | null;
  /** Simulate (orcaClient.simulateOrca). */
  simulate?: ((tx: VersionedTransaction, e: OrcaExpectation) => Promise<OrcaSimulationEffect>) | null;
  now?: () => number;
  planId?: () => string;
  /** USD per token, for the dollar figures. Best-effort and display-only: it never blocks a plan. */
  tokenUsdPrice?: ((mint: string) => Promise<number | null>) | null;
}

/** Where anything comes from or goes, and how much the instruction itself carries, is never the caller's to say. */
const NOT_SELECTABLE: readonly string[] = [
  "whirlpool", "pool", "mint", "mintA", "mintB", "tokenA", "tokenB", "tokenMintA", "tokenMintB", "vault", "vaultA", "vaultB", "tokenVaultA", "tokenVaultB",
  "tickArray", "tickArrayLower", "tickArrayUpper", "tickLower", "tickUpper", "tickSpacing", "positionMint", "positionMintProgram", "positionTokenAccount",
  "tokenAccount", "tokenOwnerAccountA", "tokenOwnerAccountB", "rewardOwnerAccount", "rewards", "rewardIndex", "destination", "receiver", "owner", "feePayer",
  "authority", "positionAuthority", "liquidity", "liquidityAmount", "tokenMinA", "tokenMinB", "tokenMaxA", "tokenMaxB", "minA", "minB", "maxA", "maxB",
  "slippageBps", "remainingAccounts", "remainingAccountsInfo", "lookupTable", "addressLookupTable", "closes", "close",
];

function validate(req: OrcaHttpRequest): OrcaError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b !== "object" || b == null || Array.isArray(b)) return "invalid_action";
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string" || typeof b.url === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b || "signature" in b) return "credential_in_request";
  for (const k of NOT_SELECTABLE) if (k in b) return "destination_not_selectable";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (b.action !== "withdraw" && b.action !== "add") return "invalid_kind";
  if (typeof b.position !== "string" || !PUBKEY_RE.test(b.position)) return "invalid_position";
  if (b.action === "withdraw") {
    if (typeof b.bps !== "number" || !Number.isInteger(b.bps) || b.bps < 1 || b.bps > ORCA_WITHDRAW_ALL_BPS) return "invalid_amount";
    // A withdrawal is a share: an amount, a mode or limits are not its to name.
    if ("input" in b || "limits" in b || "mode" in b) return "invalid_amount";
  } else {
    if ("bps" in b) return "invalid_amount";
    if (b.mode !== "quote" && b.mode !== "plan") return "invalid_mode";
    const input = b.input as Record<string, unknown> | null;
    if (typeof input !== "object" || input == null || Array.isArray(input)) return "invalid_amount";
    const isMax = input.max === true && Object.keys(input).length === 1;
    const isTyped = (input.side === "a" || input.side === "b") && typeof input.raw === "string" && RAW_RE.test(input.raw) && input.raw !== "0" && BigInt(input.raw) <= U64_MAX && Object.keys(input).length === 2;
    if (!isMax && !isTyped) return "invalid_amount";
    const limits = b.limits as Record<string, unknown> | null;
    if (typeof limits !== "object" || limits == null || Array.isArray(limits)) return "invalid_limits";
    if (typeof limits.a !== "string" || typeof limits.b !== "string" || !RAW_RE.test(limits.a) || !RAW_RE.test(limits.b) || BigInt(limits.a) > U64_MAX || BigInt(limits.b) > U64_MAX) return "invalid_limits";
  }
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

export function isOrcaExecutionEnabled(env: EnvReader): boolean {
  return env(ORCA_EXECUTION_ENABLED_KEY) === "true";
}

/** An Add's quote is for what was asked: this position, within the limits, the typed amount kept, caps over nothing. */
function quoteEchoes(q: OrcaAddQuote, req: Extract<OrcaRequest, { action: "add" }>): boolean {
  if (q.position !== req.position) return false;
  if (BigInt(q.maxA) > BigInt(req.limits.a) || BigInt(q.maxB) > BigInt(req.limits.b)) return false;
  if (BigInt(q.amountA) > BigInt(q.maxA) || BigInt(q.amountB) > BigInt(q.maxB)) return false;
  if (!("max" in req.input) && (req.input.side === "a" ? q.amountA : q.amountB) !== req.input.raw) return false;
  return true;
}

/** The builder answers for exactly what was asked (the wallet, the position, the action, the share or the caps). */
function echoes(e: OrcaExpectation, quote: OrcaAddQuote | null, req: OrcaRequest): boolean {
  if (e.walletPublicKey !== req.walletPublicKey || e.position !== req.position || e.action !== req.action) return false;
  if (req.action === "withdraw") return e.withdraw != null && e.add == null && e.withdraw.bps === req.bps && e.withdraw.closes === (req.bps === ORCA_WITHDRAW_ALL_BPS);
  if (e.add == null || e.withdraw != null || quote == null) return false;
  return quoteEchoes(quote, req) && e.add.maxA === quote.maxA && e.add.maxB === quote.maxB && e.liquidity === quote.liquidity;
}

export function createOrcaHandler(deps: OrcaDeps) {
  return async function handleOrcaRequest(req: OrcaHttpRequest): Promise<OrcaHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isOrcaExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.build == null || deps.simulate == null) return { status: 503, body: { error: "unavailable" } };
    const down: OrcaHttpResponse = { status: 503, body: { error: "unavailable" } };
    const b = req.body as OrcaRequest;
    const request: OrcaRequest = b.action === "withdraw"
      ? { actionId: b.actionId, walletPublicKey: b.walletPublicKey, position: b.position, action: "withdraw", bps: b.bps }
      : {
          actionId: b.actionId, walletPublicKey: b.walletPublicKey, position: b.position, action: "add", mode: b.mode,
          input: "max" in b.input ? { max: true } : { side: b.input.side, raw: b.input.raw },
          limits: { a: b.limits.a, b: b.limits.b },
        };

    let built: OrcaBuildResult;
    try {
      built = await deps.build(request);
    } catch {
      return down;
    }
    if (!built.ok) {
      if (built.error === "invalid_position") return { status: 400, body: { error: "invalid_position" } };
      if (built.error === "unavailable") return down;
      return { status: 422, body: { error: built.error, ...(built.side ? { side: built.side } : {}) } };
    }
    const { expectation: e, quote } = built.planned;

    // Add, quote mode: the amounts only. Nothing was built; nothing is signed.
    if (request.action === "add" && request.mode === "quote") {
      if (quote == null || built.transaction != null || !quoteEchoes(quote, request)) return down;
      return { status: 200, body: quote };
    }
    if (built.transaction == null || !echoes(e, quote, request)) return down;

    let encoded: string;
    try {
      encoded = Buffer.from(built.transaction.serialize()).toString("base64");
    } catch {
      return down;
    }
    const verdict = verifyOrcaPlan([encoded], e);
    if (!verdict.ok) return down;

    // Simulate: it succeeds, and balances move only as the plan says.
    let sim: OrcaSimulationEffect;
    try {
      sim = await deps.simulate(built.transaction, e);
    } catch {
      return down;
    }
    if (!sim.ok) {
      // The wallet cannot pay for it (the fee, a new account's deposit, a transfer that ran short).
      if (sim.notEnoughFunds) return { status: 422, body: { error: "not_enough_funds" } };
      // A PROGRAM refused it: say what it said. Anything else — an RPC that could not simulate, an expired blockhash —
      // says nothing about the plan and stays "unavailable" (try again), never "Orca turned this down".
      if (!sim.programError) return down;
      const code = sim.programError.code;
      if (code === ORCA_ERROR_LOCKED) return { status: 422, body: { error: "locked" } };
      if (code != null && ORCA_ERRORS_PRICE_MOVED.includes(code)) return { status: 422, body: { error: "price_moved" } };
      return { status: 422, body: { error: "simulation_failed" } };
    }
    const liquidity = BigInt(e.liquidity);
    // A new token account costs its deposit and no more.
    if (sim.createdLamports < 0n || sim.closedLamports < 0n || sim.createdLamports > TOKEN_ACCOUNT_RENT_MAX_LAMPORTS * BigInt(sim.createdAccounts)) return down;
    // Everything below is the WALLET's side: its own token accounts, and for SOL (wrapped SOL passes through an
    // account the plan closes) the SOL the plan moved. The pool's vaults are never read — they move with every swap.
    const solMoved = orcaSolMoved(sim, verdict.networkFeeLamports);
    const arrived = (mint: string): bigint => (mint === ORCA_WSOL_MINT ? solMoved : sim.walletDelta.get(mint) ?? 0n);
    const planMints = orcaPlanTokenAccounts(e).map((t) => t.mint);
    const receive: OrcaPlan["receive"] = [];
    const spend: OrcaPlan["spend"] = [];

    if (e.withdraw) {
      // NO token of the plan leaves the wallet — and beyond the fee and deposits, no SOL either.
      if (solMoved < 0n || planMints.some((m) => arrived(m) < 0n)) return down;
      const inA = arrived(e.tokenA.mint);
      const inB = arrived(e.tokenB.mint);
      // Each pool token ARRIVES by at least its floor.
      if (inA < BigInt(e.withdraw.minA) || inB < BigInt(e.withdraw.minB)) return down;
      // A full withdrawal leaves no position; a partial one leaves exactly the rest.
      if (sim.positionAfter == null) return down;
      if (e.withdraw.closes ? !sim.positionAfter.closed : sim.positionAfter.closed || sim.positionAfter.liquidity !== built.planned.liquidityBefore - liquidity) return down;
      receive.push({ mint: e.tokenA.mint, raw: inA.toString(), decimals: e.tokenA.decimals, priceUsd: null, kind: "pool_token" });
      receive.push({ mint: e.tokenB.mint, raw: inB.toString(), decimals: e.tokenB.decimals, priceUsd: null, kind: "pool_token" });
      // Rewards: what arrived, one line per token. A reward paid in one of the pool's own tokens arrives in that
      // token's account and is part of its line above; a reward that paid nothing has no line.
      const seen = new Set<string>([e.tokenA.mint, e.tokenB.mint]);
      for (const r of e.withdraw.rewards) {
        if (seen.has(r.mint)) continue;
        seen.add(r.mint);
        const amount = arrived(r.mint);
        if (amount > 0n) receive.push({ mint: r.mint, raw: amount.toString(), decimals: r.decimals, priceUsd: null, kind: "reward" });
      }
    } else if (e.add) {
      // Nothing ARRIVES in the wallet; what leaves it is the spend.
      if (planMints.some((m) => arrived(m) > 0n)) return down;
      const usesSol = planMints.includes(ORCA_WSOL_MINT);
      // No wrapped SOL in the pool: beyond the fee and deposits, the wallet's SOL does not move.
      if (!usesSol && solMoved !== 0n) return down;
      const outA = -arrived(e.tokenA.mint);
      const outB = -arrived(e.tokenB.mint);
      // Each pool token leaves the wallet by no more than its cap, and something does.
      if (outA < 0n || outB < 0n || outA > BigInt(e.add.maxA) || outB > BigInt(e.add.maxB) || (outA === 0n && outB === 0n)) return down;
      if (sim.positionAfter == null || sim.positionAfter.closed || sim.positionAfter.liquidity !== built.planned.liquidityBefore + liquidity) return down;
      if (outA > 0n) spend.push({ mint: e.tokenA.mint, raw: outA.toString(), decimals: e.tokenA.decimals, priceUsd: null });
      if (outB > 0n) spend.push({ mint: e.tokenB.mint, raw: outB.toString(), decimals: e.tokenB.decimals, priceUsd: null });
    } else {
      return down;
    }

    const now = deps.now ?? Date.now;
    const priceOf = async (mint: string): Promise<number | null> => {
      if (!deps.tokenUsdPrice) return null;
      try {
        const price = await Promise.race([deps.tokenUsdPrice(mint), new Promise<null>((r) => setTimeout(() => r(null), PRICE_TIMEOUT_MS))]);
        return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
      } catch {
        return null;
      }
    };
    const priced = [...new Set([ORCA_WSOL_MINT, ...receive.map((r) => r.mint), ...spend.map((s) => s.mint)])];
    const prices = new Map<string, number | null>(await Promise.all(priced.map(async (m) => [m, await priceOf(m)] as const)));
    for (const r of receive) r.priceUsd = prices.get(r.mint) ?? null;
    for (const s of spend) s.priceUsd = prices.get(s.mint) ?? null;
    const plan: OrcaPlan = {
      planId: deps.planId ? deps.planId() : `orca-${request.action}-${now()}`,
      actionId: request.actionId,
      action: request.action,
      position: request.position,
      whirlpool: e.whirlpool,
      transactions: [encoded],
      bps: e.withdraw ? e.withdraw.bps : null,
      closes: verdict.closes,
      receive,
      fees: built.planned.fees ? { a: built.planned.fees.a.toString(), b: built.planned.fees.b.toString() } : null,
      quote,
      spend,
      range: built.planned.range,
      solPriceUsd: prices.get(ORCA_WSOL_MINT) ?? null,
      networkFeeLamports: verdict.networkFeeLamports.toString(),
      solDeltaLamports: sim.lamportsDelta.toString(),
      expectation: e,
      expiresAt: new Date(now() + ORCA_PLAN_TTL_MS).toISOString(),
      verificationVersion: ORCA_VERIFICATION_VERSION,
    };
    return { status: 200, body: plan };
  };
}
