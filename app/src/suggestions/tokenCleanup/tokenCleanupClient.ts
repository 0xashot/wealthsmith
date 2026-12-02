/**
 * tokenCleanupClient — the browser's request for a burn / close plan, and the app's OWN check of what comes back.
 *
 * It sends an action, the wallet's public address and the tokens. Nothing else: no account, no amount, no URL. A plan
 * is shown as approvable only after `resolveTokenCleanupPlan` passes on the transaction's own bytes — the server's
 * word is not enough.
 */
import { scanForForbiddenExecutionFields } from "../swapExecution/executionGuard";
import { resolveStakeApiBase } from "../stakeExecution/stakeExecutionClient";
import { expectedCleanupWalletDelta, type TokenCleanupKind, type TokenCleanupPlan, type TokenCleanupRequest } from "./tokenCleanupContracts";
import { decodeTokenCleanupTransaction, tokenCleanupNetworkFeeLamports, verifyTokenCleanupTransaction } from "./tokenCleanupVerification";

export type TokenCleanupClientError =
  | "disabled" | "unavailable"
  /** The user's to act on, so each is named. */
  | "protected_token" | "not_fungible" | "frozen" | "not_empty" | "not_found"
  | "rejected_request" | "invalid_plan" | "forbidden_field_in_plan" | "aborted" | "http_error";

const NAMED_REFUSALS = ["protected_token", "not_fungible", "frozen", "not_empty", "not_found"] as const;

export type TokenCleanupClientResult = { ok: true; plan: TokenCleanupPlan } | { ok: false; error: TokenCleanupClientError };

const isString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isDigits = (v: unknown): v is string => typeof v === "string" && /^[0-9]+$/.test(v);

/** Shape only. Every field the app reads must be present and of the right kind. */
export function validateTokenCleanupPlanShape(body: unknown): TokenCleanupClientError | null {
  if (body == null || typeof body !== "object") return "invalid_plan";
  if (!scanForForbiddenExecutionFields(body).clean) return "forbidden_field_in_plan";
  const p = body as Partial<TokenCleanupPlan>;
  const t = p.terms as Partial<TokenCleanupPlan["terms"]> | undefined;
  const v = p.verification as Partial<TokenCleanupPlan["verification"]> | undefined;
  if (!isString(p.planId) || !isString(p.actionId) || !isString(p.unsignedTransaction)) return "invalid_plan";
  if (typeof p.lastValidBlockHeight !== "number" || !Number.isFinite(Date.parse(String(p.expiresAt)))) return "invalid_plan";
  if (t == null || (t.kind !== "burn" && t.kind !== "close") || !isDigits(t.reclaimLamports) || !isDigits(t.networkFeeLamports)) return "invalid_plan";
  if (!Array.isArray(t.accounts) || t.accounts.length === 0) return "invalid_plan";
  if (!t.accounts.every((a) => a != null && isString(a.address) && isString(a.mint) && isString(a.programId) && isDigits(a.amountRaw) && isDigits(a.lamports) && Number.isInteger(a.decimals))) return "invalid_plan";
  if (v == null || typeof v.simulatedWalletDeltaLamports !== "string" || !/^-?[0-9]+$/.test(v.simulatedWalletDeltaLamports)) return "invalid_plan";
  if (t.solPriceUsd != null && !(typeof t.solPriceUsd === "number" && Number.isFinite(t.solPriceUsd) && t.solPriceUsd > 0)) return "invalid_plan";
  return null;
}

export async function fetchTokenCleanupPlan(
  request: TokenCleanupRequest,
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string } = {},
): Promise<TokenCleanupClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveStakeApiBase();
  // Exactly these fields — never an account, an amount or a destination.
  const body = { actionId: request.actionId, kind: request.kind, walletPublicKey: request.walletPublicKey, mints: request.mints };
  let res: Response;
  try {
    res = await fetchImpl(`${base}/api/burn-execute`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: opts.signal });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return { ok: false, error: "aborted" };
    return { ok: false, error: "unavailable" };
  }
  if (res.status === 503 || res.status === 422) {
    let reason: unknown = null;
    try { reason = ((await res.json()) as { error?: unknown })?.error; } catch { reason = null; }
    if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : "unavailable" };
    return { ok: false, error: NAMED_REFUSALS.find((r) => r === reason) ?? "unavailable" };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "http_error" };
  let json: unknown;
  try { json = await res.json(); } catch { return { ok: false, error: "invalid_plan" }; }
  const failure = validateTokenCleanupPlanShape(json);
  if (failure) return { ok: false, error: failure };
  return { ok: true, plan: json as TokenCleanupPlan };
}

export type TokenCleanupFailureKey =
  | "disabled" | "unavailable" | "protected_token" | "not_fungible" | "frozen" | "not_empty" | "not_found"
  | "verification_failed" | "expired" | "declined" | "submit_failed" | "reverted" | "confirm_timeout" | "not_landed";

export type TokenCleanupPlanResolution = { ok: true; plan: TokenCleanupPlan } | { ok: false; failure: TokenCleanupFailureKey };

/** What was asked for — the plan must be for exactly this. */
export interface TokenCleanupPlanContext { kind: TokenCleanupKind; mints: readonly string[]; walletPublicKey: string; nowMs: number }

/**
 * THE APP'S OWN CHECK. A plan is accepted only if it is for what was asked (this kind, these tokens and no other, every
 * one of them), its transaction passes the rule set on its own bytes, and its figures agree to the lamport.
 */
export function resolveTokenCleanupPlan(result: TokenCleanupClientResult, ctx: TokenCleanupPlanContext): TokenCleanupPlanResolution {
  if (!result.ok) {
    const e = result.error;
    if (e === "disabled" || e === "protected_token" || e === "not_fungible" || e === "frozen" || e === "not_empty" || e === "not_found") return { ok: false, failure: e };
    if (e === "invalid_plan" || e === "forbidden_field_in_plan") return { ok: false, failure: "verification_failed" };
    return { ok: false, failure: "unavailable" };
  }
  const bad: TokenCleanupPlanResolution = { ok: false, failure: "verification_failed" };
  const plan = result.plan;
  const t = plan.terms;
  if (t.kind !== ctx.kind) return bad;
  if (!(Date.parse(plan.expiresAt) > ctx.nowMs)) return { ok: false, failure: "expired" };
  // These tokens and no other — and every one of them.
  const planMints = new Set(t.accounts.map((a) => a.mint));
  if (planMints.size !== ctx.mints.length || !ctx.mints.every((m) => planMints.has(m))) return bad;
  if (new Set(t.accounts.map((a) => a.address)).size !== t.accounts.length) return bad;
  if (ctx.kind === "close" && t.accounts.some((a) => a.amountRaw !== "0")) return bad;
  if (ctx.kind === "burn" && t.accounts.some((a) => a.decimals === 0)) return bad;
  const structure = verifyTokenCleanupTransaction(plan.unsignedTransaction, { kind: ctx.kind, walletPublicKey: ctx.walletPublicKey, accounts: t.accounts });
  if (!structure.ok) return bad;
  let reclaim: bigint;
  try { reclaim = t.accounts.reduce((s, a) => s + BigInt(a.lamports), 0n); } catch { return bad; }
  if (reclaim.toString() !== t.reclaimLamports) return bad;
  const decoded = decodeTokenCleanupTransaction(plan.unsignedTransaction);
  const fee = decoded.ok ? tokenCleanupNetworkFeeLamports(decoded.instructions) : null;
  if (fee == null || fee.toString() !== t.networkFeeLamports) return bad;
  const expected = expectedCleanupWalletDelta(t);
  if (expected == null || plan.verification.simulatedWalletDeltaLamports !== expected.toString()) return bad;
  return { ok: true, plan };
}

/** Does a freshly prepared plan state exactly what was shown? Then it may be signed in its place. */
export function sameCleanupTerms(a: TokenCleanupPlan["terms"], b: TokenCleanupPlan["terms"]): boolean {
  return a.kind === b.kind && a.reclaimLamports === b.reclaimLamports && a.networkFeeLamports === b.networkFeeLamports &&
    a.accounts.length === b.accounts.length &&
    a.accounts.every((x, i) => x.address === b.accounts[i].address && x.amountRaw === b.accounts[i].amountRaw && x.lamports === b.accounts[i].lamports);
}
