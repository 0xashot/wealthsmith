/**
 * stakeExecutionHandler — SERVER-ONLY. `POST /api/stake-execute`.
 *
 * Returns an UNSIGNED native SOL stake, unstake or withdraw transaction and the terms it was checked
 * against. It never signs, never submits, never sees a private key, and never takes a URL from the caller.
 *
 * THE CALLER DOES NOT CHOOSE THE VALIDATOR, AND CANNOT NAME AN AUTHORITY. The body names an action, a
 * wallet, and either an amount (stake) or the stake accounts to act on (unstake / withdraw). A body
 * that names a validator, a vote account, a staker, a withdrawer, a custodian or a lockup is refused:
 * there is one approved validator, and both authorities of anything we build are the wallet itself.
 *
 * KILL SWITCH. `STAKE_EXECUTION_ENABLED` must be explicitly "true"; anything else answers 503. It is
 * separate from the swap and lend switches on purpose: staking can be turned off without touching
 * them, by an env change and a restart. Default OFF.
 */
import { VersionedTransaction } from "@solana/web3.js";
import {
  NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION,
  NATIVE_STAKE_VALIDATOR_NAME,
  NATIVE_STAKE_VERIFICATION_VERSION,
  NATIVE_STAKE_VOTE_ACCOUNT,
  decodeNativeStakeTransaction,
  nativeStakeNetworkFeeLamports,
  type StakeActionKind,
} from "../../suggestions/stakeExecution/nativeStakeVerification";
import type { StakeExecutionPlan } from "../../suggestions/stakeExecution/stakeExecutionContracts";
import { buildNativeStakeTransaction, type NativeStakeBuildRequest, type NativeStakeBuildRpc, type NativeStakeRefusal } from "./nativeStakeBuilder";
import { STAKE_PLAN_VERIFICATION_VERSION, simulateAndVerifyStake, type StakeSimulationRpc } from "./stakePlanVerification";
import type { EnvReader } from "../swapQuote/providerConfig";

export const STAKE_EXECUTION_ENABLED_KEY = "STAKE_EXECUTION_ENABLED" as const;
/**
 * How long a plan may be approved for. There is no quote to go stale here — only the blockhash, which
 * lasts about a minute — so this is longer than a swap's 25 seconds and still well inside it.
 */
export const STAKE_PLAN_TTL_MS = 40_000;
/** 1,000,000 SOL — a sanity ceiling on input, not a product limit. */
export const STAKE_MAX_AMOUNT_LAMPORTS = 1_000_000_000_000_000n;

export interface StakeExecuteHttpRequest {
  method?: string;
  body?: unknown;
}

export type StakeExecuteError =
  | "execution_disabled" | "method_not_allowed" | "arbitrary_url_not_allowed" | "credential_in_request"
  | "destination_not_selectable" | "invalid_action" | "invalid_kind" | "invalid_amount" | "invalid_accounts" | "invalid_wallet"
  | "insufficient_sol" | NativeStakeRefusal | "unavailable";

export type StakeExecuteHttpResponse =
  | { status: 200; body: StakeExecutionPlan }
  | {
      status: 400 | 405 | 422 | 503;
      /** `availableRaw` only with insufficient_sol: the wallet's SOL (lamports) the refusal was made on. */
      body: { error: StakeExecuteError; availableRaw?: string };
    };

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isKind = (v: unknown): v is StakeActionKind => v === "stake" || v === "unstake" || v === "withdraw";
/** Fields that would let a caller say where the stake goes or who controls it. Never accepted. */
const DESTINATION_FIELDS = ["validator", "voteAccount", "votePubkey", "vote", "staker", "withdrawer", "authority", "authorized", "custodian", "lockup", "seed", "stakeAccount"] as const;

function validate(req: StakeExecuteHttpRequest): StakeExecuteError | null {
  if (req.method && req.method.toUpperCase() !== "POST") return "method_not_allowed";
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.rpcUrl === "string" || typeof b.providerUrl === "string" || typeof b.apiBase === "string") return "arbitrary_url_not_allowed";
  if ("signer" in b || "secretKey" in b || "privateKey" in b || "keypair" in b) return "credential_in_request";
  // Where the stake goes, and who controls it, is not the caller's to say.
  if (DESTINATION_FIELDS.some((f) => f in b)) return "destination_not_selectable";
  if (typeof b.actionId !== "string" || b.actionId.length === 0 || b.actionId.length > 200) return "invalid_action";
  if (!isKind(b.kind)) return "invalid_kind";
  if (typeof b.walletPublicKey !== "string" || !PUBKEY_RE.test(b.walletPublicKey)) return "invalid_wallet";
  if (b.kind === "stake") {
    if ("stakeAccounts" in b) return "invalid_accounts";
    if (typeof b.amountLamports !== "string" || !/^[1-9][0-9]{0,18}$/.test(b.amountLamports) || BigInt(b.amountLamports) > STAKE_MAX_AMOUNT_LAMPORTS) return "invalid_amount";
  } else {
    if ("amountLamports" in b) return "invalid_amount";
    const accounts = b.stakeAccounts;
    if (!Array.isArray(accounts) || accounts.length === 0 || accounts.length > NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION) return "invalid_accounts";
    if (!accounts.every((a) => typeof a === "string" && PUBKEY_RE.test(a)) || new Set(accounts).size !== accounts.length || accounts.includes(b.walletPublicKey)) return "invalid_accounts";
  }
  return null;
}

export function isStakeExecutionEnabled(env: EnvReader): boolean {
  return env(STAKE_EXECUTION_ENABLED_KEY) === "true";
}

export function createStakeExecuteHandler(deps: {
  env: EnvReader;
  /** Build + simulate against the chain. Absent → no plan is offered (503), as with no RPC for swaps. */
  rpc?: (NativeStakeBuildRpc & StakeSimulationRpc) | null;
  now?: () => number;
  planId?: () => string;
  /** SOL's USD price for the dollar figures. Best-effort and display-only: it never blocks a plan. */
  solUsdPrice?: () => Promise<number | null>;
}) {
  return async function handleStakeExecuteRequest(req: StakeExecuteHttpRequest): Promise<StakeExecuteHttpResponse> {
    // Kill switch first — a disabled environment does no work and reveals nothing.
    if (!isStakeExecutionEnabled(deps.env)) return { status: 503, body: { error: "execution_disabled" } };

    const err = validate(req);
    if (err === "method_not_allowed") return { status: 405, body: { error: err } };
    if (err) return { status: 400, body: { error: err } };
    if (deps.rpc == null) return { status: 503, body: { error: "unavailable" } };

    const b = req.body as { actionId: string; kind: StakeActionKind; walletPublicKey: string; amountLamports?: string; stakeAccounts?: string[] };
    const now = deps.now ?? Date.now;
    const request: NativeStakeBuildRequest = b.kind === "stake"
      ? { kind: "stake", walletPublicKey: b.walletPublicKey, amountLamports: b.amountLamports as string }
      : { kind: b.kind, walletPublicKey: b.walletPublicKey, stakeAccounts: b.stakeAccounts as string[] };

    const built = await buildNativeStakeTransaction(request, { rpc: deps.rpc, now });
    // A refusal the user can act on is named. The reason for "unavailable" is for operators' logs, not the caller.
    if (built.kind === "refused") return { status: 422, body: { error: built.reason } };
    if (built.kind === "unavailable") return { status: 503, body: { error: "unavailable" } };

    // The fee is read from the transaction itself; one we cannot read is a plan we do not understand.
    const decoded = decodeNativeStakeTransaction(built.unsignedTransaction);
    const networkFee = decoded.ok ? nativeStakeNetworkFeeLamports(decoded.instructions) : null;
    if (networkFee == null) return { status: 503, body: { error: "unavailable" } };

    // VERIFY BEFORE OFFERING: the simulation must show the stated effect, to the lamport.
    let transaction: VersionedTransaction;
    try {
      transaction = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(built.unsignedTransaction, "base64")));
    } catch {
      return { status: 503, body: { error: "unavailable" } };
    }
    const value = await simulateAndVerifyStake(
      { kind: built.action, transaction, walletPublicKey: b.walletPublicKey, amountLamports: built.amountLamports, rentLamports: built.rentLamports, networkFeeLamports: networkFee, stakeAccounts: built.stakeAccounts, epoch: built.epoch },
      deps.rpc,
    );
    if (!value.ok) {
      // Not enough SOL is the user's to fix, so it is named — with what the wallet does hold.
      if (value.reason === "insufficient_sol") {
        return { status: 422, body: value.detail != null && /^[0-9]{1,20}$/.test(value.detail) ? { error: "insufficient_sol", availableRaw: value.detail } : { error: "insufficient_sol" } };
      }
      return { status: 503, body: { error: "unavailable" } };
    }

    let solPriceUsd: number | null = null;
    try {
      const price = deps.solUsdPrice ? await deps.solUsdPrice() : null;
      if (typeof price === "number" && Number.isFinite(price) && price > 0) solPriceUsd = price;
    } catch {
      solPriceUsd = null;
    }

    const plan: StakeExecutionPlan = {
      planId: (deps.planId ?? (() => `stake_${now()}`))(),
      actionId: b.actionId,
      unsignedTransaction: built.unsignedTransaction,
      terms: {
        kind: built.action,
        validatorName: NATIVE_STAKE_VALIDATOR_NAME,
        voteAccount: NATIVE_STAKE_VOTE_ACCOUNT,
        amountLamports: built.amountLamports.toString(),
        rentLamports: built.rentLamports.toString(),
        stakeAccounts: built.stakeAccounts.map((a) => ({ address: a.address, lamports: a.lamports.toString() })),
        networkFeeLamports: networkFee.toString(),
        epoch: built.epoch,
        epochEndsInSeconds: built.epochEndsInSeconds,
        solPriceUsd,
      },
      verification: {
        simulatedWalletDeltaLamports: value.walletDeltaLamports.toString(),
        checkedAt: new Date(now()).toISOString(),
        methodologyVersion: `${NATIVE_STAKE_VERIFICATION_VERSION}+${STAKE_PLAN_VERIFICATION_VERSION}`,
      },
      lastValidBlockHeight: built.lastValidBlockHeight,
      builtAt: built.builtAt,
      expiresAt: new Date(now() + STAKE_PLAN_TTL_MS).toISOString(),
    };
    return { status: 200, body: plan };
  };
}
