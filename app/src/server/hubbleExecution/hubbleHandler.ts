/**
 * hubbleHandler — SERVER-ONLY. `POST /api/hubble-execute` (2026-12-15, hubbleDecision AMENDED 2026-12-15).
 *
 * Returns the UNSIGNED transaction of a Hubble Repay, Withdraw (all collateral) or Close (repay all + withdraw all) for
 * a loan the wallet already holds, and what it moves. It never signs, never submits, never sees a private key, and
 * never takes a URL from the caller.
 *
 * THE CALLER NAMES THE LOAN, AND ONLY THE LOAN: its UserMetadata account, the action, the wallet, and — repay only —
 * how much USDH. The market, the vaults, the collateral, the PSM and every destination account are read from the
 * chain by the builder (hubbleClient); a caller naming any of them is refused (400 destination_not_selectable).
 *
 * A LOAN THE WALLET DOES NOT HOLD is refused (422 no_position). Withdraw while anything is owed → 422 has_debt
 * (v1: repay first). Not enough USDH + USDC → 422 not_enough_funds; the PSM off or full → 422
 * conversion_unavailable / conversion_capacity; Hubble paused → 422 paused; the program refusing it in simulation →
 * 422 simulation_failed (the user is pointed to Hubble's own site).
 *
 * EVERY PLAN IS CHECKED TWICE BEFORE IT IS OFFERED: its bytes against the rule set (hubbleVerification — the same the
 * browser runs), then SIMULATED: it must succeed; USDH may leave the wallet only up to the repay amount and USDC only
 * up to the conversion; every collateral token must arrive whole and nothing else may leave; the wallet's SOL may drop
 * by no more than the fee and new token accounts' deposits (and SOL collateral must arrive); a close must leave no
 * debt.
 *
 * KILL SWITCH. `HUBBLE_EXECUTION_ENABLED` must be exactly "true"; anything else answers 503 before anything else is
 * looked at. Its own switch, default OFF.
 */
import { Buffer } from "buffer";
import type { VersionedTransaction } from "@solana/web3.js";
import {
  HUBBLE_EXECUTION_ENABLED_KEY, HUBBLE_PLAN_TTL_MS, USDC_MINT, USDH_MINT, WSOL_MINT,
  type HubbleAction, type HubbleExpectation, type HubblePlan, type HubbleRequest,
} from "../../suggestions/hubbleExecution/hubbleContracts";
import { HUBBLE_VERIFICATION_VERSION, verifyHubblePlan } from "../../suggestions/hubbleExecution/hubbleVerification";
import { hubbleRepayMaxRaw } from "../../suggestions/hubbleExecution/hubbleAmounts";
import type { HubbleBuildResult, HubbleSimulationEffect } from "./hubbleClient";
import type { EnvReader } from "../swapQuote/providerConfig";

/** A new token account's deposit (rent), at most — an upper bound for the SOL a plan may take beyond its fee. */
const TOKEN_ACCOUNT_RENT_MAX_LAMPORTS = 2_100_000n;
const PRICE_TIMEOUT_MS = 2_000;
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const U64_MAX = 18_446_744_073_709_551_615n;

export interface HubbleHttpRequest {
  method?: string;
  body?: unknown;
}

export type HubbleError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_position" | "invalid_amount" | "invalid_wallet"
  | "no_position" | "has_debt" | "no_debt" | "no_collateral" | "not_enough_funds" | "conversion_unavailable"
  | "conversion_capacity" | "paused" | "too_many_tokens" | "simulation_failed" | "unavailable";

export type HubbleHttpResponse =
  | { status: 200; body: HubblePlan }
  | { status: 400 | 405 | 422 | 503; body: { error: HubbleError } };

export interface HubbleDeps {
  env: EnvReader;
  /** Build from the chain (hubbleClient.buildHubble). Absent → no plan is offered (503). */
  build?: ((req: HubbleRequest) => Promise<HubbleBuildResult>) | null;
  /** Simulate (hubbleClient.simulateHubble) — the wallet's SOL, its token balances for `mints`, the loan's debt after. */
  simulate?: ((tx: VersionedTransaction, wallet: string, metadata: string, mints: string[]) => Promise<HubbleSimulationEffect>) | null;
  now?: () => number;
  planId?: () => string;
  /** USD per token, for the dollar figures. Best-effort and display-only: it never blocks a plan. */
  tokenUsdPrice?: ((mint: string) => Promise<number | null>) | null;
}

const ACTIONS: readonly HubbleAction[] = ["repay", "withdraw", "close"];

function validate(req: HubbleHttpRequest): HubbleError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b !== "object" || b == null || Array.isArray(b)) return "invalid_action";
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string" || typeof b.url === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b || "signature" in b) return "credential_in_request";
  // The loan is named; where anything comes from or goes is never the caller's to say.
  for (const k of [
    "market", "globalConfig", "borrowingVaults", "vault", "collateral", "collateralFrom", "collateralTo", "collateralIndex", "mint",
    "scopePrices", "psm", "psmReserve", "psmVault", "destination", "receiver", "tokenAccount", "usdhAccount", "usdcAccount", "owner", "feePayer",
  ]) {
    if (k in b) return "destination_not_selectable";
  }
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (typeof b.action !== "string" || !ACTIONS.includes(b.action as HubbleAction)) return "invalid_kind";
  if (typeof b.metadata !== "string" || !PUBKEY_RE.test(b.metadata)) return "invalid_position";
  if (b.action === "repay") {
    if (typeof b.amountRaw !== "string" || !/^[0-9]{1,20}$/.test(b.amountRaw) || BigInt(b.amountRaw) <= 0n || BigInt(b.amountRaw) > U64_MAX) return "invalid_amount";
  } else if ("amountRaw" in b) {
    // Withdraw and close take everything: an amount is not theirs to name.
    return "invalid_amount";
  }
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  return null;
}

export function isHubbleExecutionEnabled(env: EnvReader): boolean {
  return env(HUBBLE_EXECUTION_ENABLED_KEY) === "true";
}

/** The builder answers for exactly what was asked (the wallet, the loan, the action, at most the amount). */
function echoes(e: HubbleExpectation, req: HubbleRequest, debtRaw: bigint): boolean {
  if (e.walletPublicKey !== req.walletPublicKey || e.metadata !== req.metadata || e.action !== req.action) return false;
  if (e.repayRaw != null) {
    const repay = BigInt(e.repayRaw);
    if (repay > hubbleRepayMaxRaw(debtRaw)) return false;
    if (req.action === "repay" && repay > BigInt(req.amountRaw ?? "0")) return false;
  }
  return true;
}

export function createHubbleHandler(deps: HubbleDeps) {
  return async function handleHubbleRequest(req: HubbleHttpRequest): Promise<HubbleHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isHubbleExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.build == null || deps.simulate == null) return { status: 503, body: { error: "unavailable" } };
    const down: HubbleHttpResponse = { status: 503, body: { error: "unavailable" } };
    const b = req.body as HubbleRequest;
    const request: HubbleRequest = {
      actionId: b.actionId, walletPublicKey: b.walletPublicKey, metadata: b.metadata, action: b.action,
      ...(b.action === "repay" ? { amountRaw: b.amountRaw } : {}),
    };

    let built: HubbleBuildResult;
    try {
      built = await deps.build(request);
    } catch {
      return down;
    }
    if (!built.ok) {
      if (built.error === "invalid_position") return { status: 400, body: { error: "invalid_position" } };
      if (built.error === "unavailable") return down;
      return { status: 422, body: { error: built.error } };
    }
    const e = built.expectation;
    if (!echoes(e, request, built.debtRaw)) return down;

    let encoded: string;
    try {
      encoded = Buffer.from(built.transaction.serialize()).toString("base64");
    } catch {
      return down;
    }
    const verdict = verifyHubblePlan([encoded], e);
    if (!verdict.ok) return down;

    // Simulate: it succeeds, and the wallet's balances move only as the plan says.
    const solOut = e.collateral.find((c) => c.mint === WSOL_MINT);
    const tokenCollateral = e.collateral.filter((c) => c.mint !== WSOL_MINT);
    const mints = [USDH_MINT, USDC_MINT, ...tokenCollateral.map((c) => c.mint)];
    let sim: HubbleSimulationEffect;
    try {
      sim = await deps.simulate(built.transaction, request.walletPublicKey, request.metadata, mints);
    } catch {
      return down;
    }
    // The program refused it in simulation (e.g. a collateral token Hubble can no longer price): a specific refusal, so
    // the user is pointed to Hubble's own site. An RPC that could not simulate stays "unavailable".
    if (!sim.ok) return sim.programError ? { status: 422, body: { error: "simulation_failed" } } : down;
    const delta = (mint: string) => sim.tokenDelta.get(mint) ?? 0n;
    const repayRaw = e.repayRaw == null ? 0n : BigInt(e.repayRaw);
    const usdcInRaw = e.psm == null ? 0n : BigInt(e.psm.amountRaw);
    // USDH leaves only to repay (a conversion's USDH comes in first), USDC only for the conversion.
    if (-delta(USDH_MINT) > repayRaw || -delta(USDC_MINT) > usdcInRaw) return down;
    if (e.repayRaw == null && delta(USDH_MINT) < 0n) return down;
    // Every collateral token arrives whole.
    for (const c of tokenCollateral) if (delta(c.mint) !== BigInt(c.raw)) return down;
    // SOL: at most the fee and the new token accounts' deposits out; SOL collateral (unwrapped) in.
    const creates = BigInt(e.collateral.length + (e.psm ? 1 : 0));
    const maxSolOut = verdict.networkFeeLamports + TOKEN_ACCOUNT_RENT_MAX_LAMPORTS * creates;
    const solIn = solOut ? BigInt(solOut.raw) : 0n;
    if (sim.lamportsDelta + maxSolOut < solIn) return down;
    // A close leaves nothing owed.
    if (e.action === "close" && sim.debtAfterRaw !== 0n) return down;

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
    const priceMints = e.collateral.map((c) => c.mint);
    const [solPriceUsd, ...prices] = await Promise.all([priceOf(WSOL_MINT), ...priceMints.map(priceOf)]);
    const plan: HubblePlan = {
      planId: deps.planId ? deps.planId() : `hubble-${request.action}-${now()}`,
      actionId: request.actionId,
      action: request.action,
      metadata: request.metadata,
      market: e.market,
      transactions: [encoded],
      repay: e.repayRaw == null ? null : {
        amountRaw: e.repayRaw,
        debtRaw: built.debtRaw.toString(),
        debtAfterRaw: sim.debtAfterRaw == null ? null : sim.debtAfterRaw.toString(),
        usdhSpentRaw: (delta(USDH_MINT) < 0n ? -delta(USDH_MINT) : 0n).toString(),
        usdcSpentRaw: (delta(USDC_MINT) < 0n ? -delta(USDC_MINT) : 0n).toString(),
        psmFeeRaw: e.psm?.feeRaw ?? "0",
      },
      receive: e.collateral.map((c, i) => ({ index: c.index, mint: c.mint, raw: c.raw, decimals: c.decimals, priceUsd: prices[i] ?? null })),
      solPriceUsd,
      networkFeeLamports: verdict.networkFeeLamports.toString(),
      solDeltaLamports: sim.lamportsDelta.toString(),
      expectation: e,
      expiresAt: new Date(now() + HUBBLE_PLAN_TTL_MS).toISOString(),
      verificationVersion: HUBBLE_VERIFICATION_VERSION,
    };
    return { status: 200, body: plan };
  };
}
