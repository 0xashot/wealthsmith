/**
 * stakeExecutionClient — the browser's request for a native-staking plan (stake / unstake / withdraw).
 *
 * It sends an action, the wallet's public address, and either an amount (stake) or the stake accounts
 * to act on (unstake / withdraw). Nothing else: no validator, no authority, no URL — the server holds
 * the one approved validator. What comes back is checked for shape here and for SUBSTANCE in
 * `resolveStakePlan` before anything is shown as approvable.
 */
import { scanForForbiddenExecutionFields } from "../swapExecution/executionGuard";
import type { StakeExecutionPlan, StakeExecutionRequest } from "./stakeExecutionContracts";

export type StakeExecutionClientError =
  | "disabled" | "unavailable"
  /** The user's to act on, so each is named. */
  | "insufficient_sol" | "below_minimum" | "already_unstaking" | "cooling_down" | "locked" | "not_your_stake_account"
  | "rejected_request" | "invalid_plan" | "forbidden_field_in_plan" | "aborted" | "http_error";

const NAMED_REFUSALS = ["insufficient_sol", "below_minimum", "already_unstaking", "cooling_down", "locked", "not_your_stake_account"] as const;

export type StakeExecutionClientResult =
  | { ok: true; plan: StakeExecutionPlan }
  | {
      ok: false;
      error: StakeExecutionClientError;
      /** With insufficient_sol, when the server said so: the wallet's SOL in lamports. */
      availableRaw?: string;
    };

export interface FetchStakeExecutionPlanOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  apiBase?: string;
}

/** Same base as the swap execution route — they live on one server. Empty = same origin. */
export function resolveStakeApiBase(): string {
  try {
    const base = import.meta.env.VITE_SWAP_EXECUTE_API_BASE as string | undefined;
    return typeof base === "string" ? base.replace(/\/$/, "") : "";
  } catch {
    return "";
  }
}

const isString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isDigits = (v: unknown): v is string => typeof v === "string" && /^[0-9]+$/.test(v);
const isSigned = (v: unknown): v is string => typeof v === "string" && /^-?[0-9]+$/.test(v);

/** Shape only. Every field the app reads must be present and of the right kind. */
export function validateStakePlanShape(body: unknown): StakeExecutionClientError | null {
  if (body == null || typeof body !== "object") return "invalid_plan";
  if (!scanForForbiddenExecutionFields(body).clean) return "forbidden_field_in_plan";
  const p = body as Partial<StakeExecutionPlan>;
  const t = p.terms as Partial<StakeExecutionPlan["terms"]> | undefined;
  const v = p.verification as Partial<StakeExecutionPlan["verification"]> | undefined;
  if (!isString(p.planId) || !isString(p.actionId) || !isString(p.unsignedTransaction)) return "invalid_plan";
  if (typeof p.lastValidBlockHeight !== "number" || !Number.isFinite(Date.parse(String(p.expiresAt)))) return "invalid_plan";
  if (t == null || (t.kind !== "stake" && t.kind !== "unstake" && t.kind !== "withdraw") || !isString(t.validatorName) || !isString(t.voteAccount)) return "invalid_plan";
  if (!isDigits(t.amountLamports) || !isDigits(t.rentLamports) || !isDigits(t.networkFeeLamports)) return "invalid_plan";
  if (!Array.isArray(t.stakeAccounts) || t.stakeAccounts.length === 0 || !t.stakeAccounts.every((a) => a != null && isString(a.address) && isDigits(a.lamports))) return "invalid_plan";
  if (typeof t.epoch !== "number" || !Number.isInteger(t.epoch) || t.epoch < 0) return "invalid_plan";
  if (t.epochEndsInSeconds != null && !(typeof t.epochEndsInSeconds === "number" && Number.isFinite(t.epochEndsInSeconds) && t.epochEndsInSeconds >= 0)) return "invalid_plan";
  if (v == null || !isSigned(v.simulatedWalletDeltaLamports)) return "invalid_plan";
  // Display-only, optional — but if stated it is a real price, never a negative, a string or NaN.
  if (t.solPriceUsd != null && !(typeof t.solPriceUsd === "number" && Number.isFinite(t.solPriceUsd) && t.solPriceUsd > 0)) return "invalid_plan";
  return null;
}

export async function fetchStakeExecutionPlan(request: StakeExecutionRequest, opts: FetchStakeExecutionPlanOptions = {}): Promise<StakeExecutionClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveStakeApiBase();
  // Exactly the fields the action needs — never a validator, never an authority.
  const body = request.kind === "stake"
    ? { actionId: request.actionId, kind: request.kind, amountLamports: request.amountLamports, walletPublicKey: request.walletPublicKey }
    : { actionId: request.actionId, kind: request.kind, stakeAccounts: request.stakeAccounts, walletPublicKey: request.walletPublicKey };
  let res: Response;
  try {
    res = await fetchImpl(`${base}/api/stake-execute`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: opts.signal });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return { ok: false, error: "aborted" };
    return { ok: false, error: "unavailable" };
  }
  if (res.status === 503 || res.status === 422) {
    let reason: unknown = null;
    let availableRaw: unknown = null;
    try { const json = (await res.json()) as { error?: unknown; availableRaw?: unknown }; reason = json?.error; availableRaw = json?.availableRaw; } catch { reason = null; }
    if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : "unavailable" };
    if (reason === "insufficient_sol") {
      // Only plain digits are kept — it is shown to the user, never used for anything else.
      return typeof availableRaw === "string" && /^[0-9]{1,20}$/.test(availableRaw) ? { ok: false, error: reason, availableRaw } : { ok: false, error: reason };
    }
    const named = NAMED_REFUSALS.find((r) => r === reason);
    return { ok: false, error: named ?? "unavailable" };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "http_error" };
  let json: unknown;
  try { json = await res.json(); } catch { return { ok: false, error: "invalid_plan" }; }
  const failure = validateStakePlanShape(json);
  if (failure) return { ok: false, error: failure };
  return { ok: true, plan: json as StakeExecutionPlan };
}
