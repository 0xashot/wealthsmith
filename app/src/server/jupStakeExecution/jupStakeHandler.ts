/**
 * jupStakeHandler — SERVER-ONLY. `POST /api/jup-stake-execute` (2026-12-17).
 *
 * Returns the UNSIGNED transaction of an Add, Unstake (everything), Cancel Unstaking or Withdraw on JUP the wallet already
 * has staked. It never signs, never submits, never sees a private key, and never takes a URL from the caller.
 *
 * THE CALLER SENDS FOUR FIELDS: actionId, walletPublicKey, action, and amountRaw (add only). Anything else — a stake
 * account, a destination, a token account, a wait, a program — is refused unread (400 field_not_accepted); all of it is
 * derived from the wallet.
 *
 * A wallet with nothing staked gets 422 no_position: this route cannot open a first stake. The other 422 reasons are
 * listed with JupStakeRefusal (jupStakeContracts).
 *
 * EVERY PLAN IS CHECKED TWICE BEFORE IT IS OFFERED: its bytes against the rule set (jupStakeVerification — the same the
 * browser runs), then SIMULATED, where it must do EXACTLY this and nothing else:
 *   add             wallet JUP −amount, the stake +amount, separate unstakes unchanged, still staked; SOL −fee
 *   unstake         no JUP moves; unstaking, and it starts now and ends one full wait later; SOL −fee
 *   cancel_unstake  no JUP moves; staked again; SOL −fee (the program leaves the old end date, so it isn't checked)
 *   withdraw        wallet JUP +the whole stake; the stake account gone; SOL +its deposit −fee −a new JUP account's deposit
 * Anything else is not offered: 503 plan_check_failed — NOT "unavailable". "unavailable" means we couldn't ask (the RPC is
 * down), and the browser may then send a plan it already showed; a plan of ours that failed its own check must stop it
 * (funds review, 2026-12-17).
 *
 * KILL SWITCH. `JUP_STAKE_EXECUTION_ENABLED` must be exactly "true"; anything else answers 503 before anything else is
 * looked at. Its own switch, default OFF.
 */
import { Buffer } from "buffer";
import { PublicKey, type VersionedTransaction } from "@solana/web3.js";
import {
  JUP_STAKE_ACCOUNT_DEPOSIT_MAX_LAMPORTS, JUP_STAKE_ACTIONS, JUP_STAKE_EXECUTION_ENABLED_KEY, JUP_STAKE_PLAN_TTL_MS,
  type JupStakeAction, type JupStakePlan, type JupStakeRefusal, type JupStakeRequest,
} from "../../suggestions/jupStakeExecution/jupStakeContracts";
import { JUP_STAKE_VERIFICATION_VERSION, isJupStakeAmountRaw, verifyJupStakePlan } from "../../suggestions/jupStakeExecution/jupStakeVerification";
import { JUP_STAKE_MIN_ADD_RAW } from "../../suggestions/jupStakeExecution/jupStakeAmounts";
import type { JupStakeBuildResult, JupStakeFacts, JupStakeSimulationEffect, JupStakeSimulationFailure } from "./jupStakeClient";
import type { EnvReader } from "../swapQuote/providerConfig";

const PRICE_TIMEOUT_MS = 2_000;
/** The read and the simulation are two requests, and may be answered by machines a little apart in time. */
const CHAIN_CLOCK_SLACK_SECONDS = 60;

export interface JupStakeHttpRequest {
  method?: string;
  body?: unknown;
}

export type JupStakeError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request" | "field_not_accepted"
  | "invalid_action" | "invalid_kind" | "invalid_amount" | "invalid_wallet" | JupStakeRefusal | "unavailable" | "plan_check_failed";

export type JupStakeHttpResponse =
  | { status: 200; body: JupStakePlan }
  | { status: 400 | 405 | 422 | 503; body: { error: JupStakeError } };

export interface JupStakeDeps {
  env: EnvReader;
  /** Read, decide, build (jupStakeClient.buildJupStake). Absent → no plan is offered (503). */
  build?: ((req: JupStakeRequest) => Promise<JupStakeBuildResult>) | null;
  /** Simulate (jupStakeClient.simulateJupStake). */
  simulate?: ((tx: VersionedTransaction, req: JupStakeRequest) => Promise<JupStakeSimulationEffect | JupStakeSimulationFailure>) | null;
  now?: () => number;
  planId?: () => string;
  /** SOL in USD, for the fee's dollar figure. Best-effort and display-only: it never blocks a plan. */
  solUsdPrice?: (() => Promise<number | null>) | null;
}

const FIELDS: readonly string[] = ["actionId", "walletPublicKey", "action", "amountRaw"];

const isWallet = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return false;
  try { return new PublicKey(v).toBase58() === v; } catch { return false; }
};

function validate(req: JupStakeHttpRequest): JupStakeError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b !== "object" || Array.isArray(b)) return "invalid_action";
  if (["rpcUrl", "providerUrl", "apiBase", "url"].some((k) => k in b)) return "arbitrary_url_not_allowed";
  if (["signer", "secretKey", "privateKey", "keypair", "signature"].some((k) => k in b)) return "credential_in_request";
  // Where anything comes from or goes, and for how long, is never the caller's to say: four fields, nothing else.
  if (Object.keys(b).some((k) => !FIELDS.includes(k))) return "field_not_accepted";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (!JUP_STAKE_ACTIONS.includes(b.action as JupStakeAction)) return "invalid_kind";
  if (b.action === "add") {
    if (!isJupStakeAmountRaw(b.amountRaw) || BigInt(b.amountRaw) < JUP_STAKE_MIN_ADD_RAW) return "invalid_amount";
  } else if ("amountRaw" in b) {
    // The other three are for the whole stake: an amount is not theirs to name.
    return "invalid_amount";
  }
  return isWallet(b.walletPublicKey) ? null : "invalid_wallet";
}

export function isJupStakeExecutionEnabled(env: EnvReader): boolean {
  return env(JUP_STAKE_EXECUTION_ENABLED_KEY) === "true";
}

/** PURE. The simulation did exactly what the action is, to the unit and the lamport. */
export function jupStakeEffectMatches(req: JupStakeRequest, { stake, waitSeconds, chainNow }: JupStakeFacts, sim: JupStakeSimulationEffect, feeLamports: bigint): boolean {
  const staked = BigInt(stake.amountRaw);
  const after = sim.stakeAfter;
  if (req.action === "withdraw") {
    const deposit = sim.walletJupLamportsDelta;
    return after === "closed" && sim.walletJupDelta === staked && sim.escrowJupDelta === -staked
      && deposit >= 0n && deposit <= JUP_STAKE_ACCOUNT_DEPOSIT_MAX_LAMPORTS
      && sim.walletLamportsDelta === sim.escrowLamportsBefore - feeLamports - deposit;
  }
  if (after == null || after === "closed") return false;
  const added = req.action === "add" ? BigInt(req.amountRaw ?? "0") : 0n;
  if (sim.walletJupDelta !== -added || sim.escrowJupDelta !== added || sim.walletJupLamportsDelta !== 0n || sim.walletLamportsDelta !== -feeLamports) return false;
  if (BigInt(after.amountRaw) !== staked + added || after.partialRaw !== stake.partialRaw) return false;
  if (req.action !== "unstake") return after.maxLock;
  return !after.maxLock && after.endsAt - after.startsAt === waitSeconds && Math.abs(after.startsAt - chainNow) <= CHAIN_CLOCK_SLACK_SECONDS;
}

export function createJupStakeHandler(deps: JupStakeDeps) {
  return async function handleJupStakeRequest(req: JupStakeHttpRequest): Promise<JupStakeHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isJupStakeExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };
    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    const down: JupStakeHttpResponse = { status: 503, body: { error: "unavailable" } };
    // Our own plan failed our own check: never "try again with the old one" (see the header).
    const checkFailed: JupStakeHttpResponse = { status: 503, body: { error: "plan_check_failed" } };
    if (deps.build == null || deps.simulate == null) return down;
    const refused = (error: JupStakeRefusal | "unavailable"): JupStakeHttpResponse => (error === "unavailable" ? down : { status: 422, body: { error } });
    const b = req.body as JupStakeRequest;
    const request: JupStakeRequest = { actionId: b.actionId, walletPublicKey: b.walletPublicKey, action: b.action, ...(b.action === "add" ? { amountRaw: b.amountRaw } : {}) };

    let built: JupStakeBuildResult;
    let encoded: string;
    try {
      built = await deps.build(request);
      if (!built.ok) return refused(built.error);
      encoded = Buffer.from(built.transaction.serialize()).toString("base64");
    } catch {
      return down;
    }
    // The bytes, against what was ASKED — not against anything the builder says about them.
    const verdict = verifyJupStakePlan([encoded], request);
    if (!verdict.ok) return checkFailed;

    let sim: JupStakeSimulationEffect | JupStakeSimulationFailure;
    try {
      sim = await deps.simulate(built.transaction, request);
    } catch {
      return down;
    }
    if (!sim.ok) return refused(sim.error);
    const { facts } = built;
    if (!jupStakeEffectMatches(request, facts, sim, verdict.networkFeeLamports)) return checkFailed;

    let solPriceUsd: number | null = null;
    if (deps.solUsdPrice) {
      try {
        const price = await Promise.race([deps.solUsdPrice(), new Promise<null>((r) => setTimeout(() => r(null), PRICE_TIMEOUT_MS))]);
        if (typeof price === "number" && Number.isFinite(price) && price > 0) solPriceUsd = price;
      } catch { /* no dollar figure */ }
    }
    const now = deps.now ?? Date.now;
    const after = sim.stakeAfter;
    const plan: JupStakePlan = {
      planId: deps.planId ? deps.planId() : `jup-stake-${request.action}-${now()}`,
      actionId: request.actionId,
      action: request.action,
      walletPublicKey: request.walletPublicKey,
      transactions: [encoded],
      lastValidBlockHeight: built.lastValidBlockHeight,
      amountRaw: request.amountRaw ?? facts.stake.amountRaw,
      stakedRaw: facts.stake.amountRaw,
      partialRaw: facts.stake.partialRaw,
      waitSeconds: facts.waitSeconds,
      unlockAt: request.action === "add" ? null : request.action === "unstake" && after != null && after !== "closed" ? after.endsAt : facts.stake.endsAt,
      networkFeeLamports: verdict.networkFeeLamports.toString(),
      solDeltaLamports: sim.walletLamportsDelta.toString(),
      solPriceUsd,
      expiresAt: new Date(now() + JUP_STAKE_PLAN_TTL_MS).toISOString(),
      verificationVersion: JUP_STAKE_VERIFICATION_VERSION,
    };
    return { status: 200, body: plan };
  };
}
