/**
 * jupStakeApi — the browser's half of Add / Unstake / Cancel Unstaking / Withdraw on staked JUP (2026-12-17). PURE,
 * apart from the one request to our server.
 *
 *   fetchJupStakePlan        POST /api/jup-stake-execute (same server as the other execution routes), shape-checked; the
 *                            server's refusals keep their own names (JupStakeRefusal).
 *   resolveJupStakePlan      a plan's answer, through the app's own check (checkJupStakePlan) against the figures on screen.
 *   resolveJupStakeApproval  what Approve does with the FRESH plan it just asked for: send it, show it first, or stop.
 *   amounts and words        Add's field, the wallet's JUP, and JUP / SOL / dates for reading.
 */
import { resolveLendApiBase } from "../lendExecution/lendExecutionClient";
import { formatUsdcCents, parseUsdcInput } from "../lendExecution/lendAmountEntry";
import { JUP_TOKEN_MINT } from "../../wallet/jupStake";
import type { JupStakeIdentity, WalletPosition } from "../../wallet/walletPosition";
import { JUP_STAKE_ACTIONS, JUP_STAKE_EXECUTE_ROUTE, type JupStakePlan, type JupStakeRefusal, type JupStakeRequest } from "./jupStakeContracts";
import { JUP_STAKE_MIN_ADD_RAW } from "./jupStakeAmounts";
import { checkJupStakePlan, type JupStakeShown } from "./jupStakePlanCheck";

/** What can come back instead of a plan — the server's 422 reasons, and our own. */
export type JupStakeClientError = JupStakeRefusal | "disabled" | "unavailable" | "rejected_request" | "invalid_plan" | "aborted";
export type JupStakeClientResult = { ok: true; plan: JupStakePlan } | { ok: false; error: JupStakeClientError };

/** Every 422 reason. A Record, so a reason added to the contract and forgotten here does not compile. */
const REFUSALS: Readonly<Record<JupStakeRefusal, true>> = {
  no_position: true, nothing_to_unstake: true, already_unstaking: true, not_unstaking: true, almost_ready: true, wait_over: true, cooling_down: true,
  partial_unstake_open: true, not_enough_jup: true, not_enough_sol: true, jup_account_unusable: true, simulation_failed: true,
};
/** An answer slower than this is no answer: the dialog can't be closed while Approve waits for its fresh plan. */
const PLAN_TIMEOUT_MS = 20_000;

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isCount = (v: unknown): v is string => typeof v === "string" && /^(0|[1-9][0-9]{0,19})$/.test(v);
const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** PURE. Every field the app reads, present and of the right kind. What the figures SAY is checkJupStakePlan's business. */
export function validateJupStakePlanShape(body: unknown): body is JupStakePlan {
  const p = body as Partial<JupStakePlan> | null;
  return p != null && typeof p === "object"
    && isStr(p.planId) && isStr(p.actionId) && isStr(p.walletPublicKey) && isStr(p.verificationVersion)
    && p.action != null && JUP_STAKE_ACTIONS.includes(p.action)
    && Array.isArray(p.transactions) && p.transactions.length > 0 && p.transactions.every(isStr)
    && isWhole(p.lastValidBlockHeight) && isWhole(p.waitSeconds) && (p.unlockAt === null || isWhole(p.unlockAt))
    && isCount(p.amountRaw) && isCount(p.stakedRaw) && isCount(p.partialRaw) && isCount(p.networkFeeLamports)
    && typeof p.solDeltaLamports === "string" && /^-?(0|[1-9][0-9]{0,19})$/.test(p.solDeltaLamports)
    && (p.solPriceUsd === null || (typeof p.solPriceUsd === "number" && Number.isFinite(p.solPriceUsd)))
    && isStr(p.expiresAt) && Number.isFinite(Date.parse(p.expiresAt));
}

export async function fetchJupStakePlan(
  request: JupStakeRequest,
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string } = {},
): Promise<JupStakeClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  let json: unknown = null;
  try {
    res = await fetchImpl(`${base}${JUP_STAKE_EXECUTE_ROUTE}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // The wallet, the action and — for an add — the amount. The server refuses any other field.
      body: JSON.stringify({
        actionId: request.actionId, walletPublicKey: request.walletPublicKey, action: request.action,
        ...(request.action === "add" ? { amountRaw: request.amountRaw } : {}),
      }),
      signal: opts.signal ?? AbortSignal.timeout?.(PLAN_TIMEOUT_MS),
    });
    try { json = await res.json(); } catch (e) { if (e instanceof Error && e.name === "TimeoutError") throw e; }
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === "AbortError" ? "aborted" : "unavailable" };
  }
  const reason = (json as { error?: unknown } | null)?.error;
  // ONLY "couldn't ask" may become "unavailable": Approve then sends the plan already on screen (resolveJupStakeApproval).
  // The server's own check failing (plan_check_failed) and a refusal we don't know by name (one added on the backend and
  // not yet here) are answers, and stop it (funds review, 2026-12-17).
  if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : reason === "plan_check_failed" ? "invalid_plan" : "unavailable" };
  if (res.status === 422) return { ok: false, error: typeof reason === "string" && Object.hasOwn(REFUSALS, reason) ? (reason as JupStakeRefusal) : "rejected_request" };
  // Too many requests is "not now", like the server being down: a plan already on screen may still be sent.
  if (res.status === 429) return { ok: false, error: "unavailable" };
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  return validateJupStakePlanShape(json) ? { ok: true, plan: json } : { ok: false, error: "invalid_plan" };
}

/** The figures a review shows, as the next check's "on screen". The state the action needs is still the row's. */
export function jupStakeShownOf(plan: JupStakePlan, row: JupStakeIdentity): JupStakeShown {
  return { escrow: row.escrow, maxLock: row.maxLock, amountRaw: plan.stakedRaw, partialRaw: plan.partialRaw, waitSeconds: plan.waitSeconds };
}

export type JupStakeResolved =
  /** `changed`: sound, but not the figures last shown. The review says so; the wallet is not asked yet. */
  | { ok: true; plan: JupStakePlan; changed: boolean }
  | { ok: false; error: JupStakeClientError | "check_failed" };

/** PURE. The server's answer, through the app's own check. `shown`: the row's figures, or the last plan's. */
export function resolveJupStakePlan(result: JupStakeClientResult, request: JupStakeRequest, shown: JupStakeShown): JupStakeResolved {
  if (!result.ok) return result;
  const check = checkJupStakePlan(result.plan, request, shown);
  return check === "refused" ? { ok: false, error: "check_failed" } : { ok: true, plan: result.plan, changed: check === "changed" };
}

/** The SOL a plan gives back (positive) or sets aside (negative) apart from the network fee, in lamports. */
export const jupStakeSolBeyondFee = (p: JupStakePlan): bigint => BigInt(p.solDeltaLamports) + BigInt(p.networkFeeLamports);

/**
 * PURE. Two plans say the same on screen. NEVER the unlock time: an unstake's starts when it lands, so it is seconds later in
 * every new plan, and comparing it would send Approve back to the review for ever. The wait's length is compared instead.
 */
export function sameJupStakeTerms(a: JupStakePlan, b: JupStakePlan): boolean {
  return a.action === b.action && a.amountRaw === b.amountRaw && a.stakedRaw === b.stakedRaw && a.partialRaw === b.partialRaw
    && a.networkFeeLamports === b.networkFeeLamports && jupStakeSolBeyondFee(a) === jupStakeSolBeyondFee(b)
    && (a.action === "withdraw" || a.waitSeconds === b.waitSeconds);
}

export type JupStakeApproval =
  | { kind: "send"; plan: JupStakePlan }
  | { kind: "show"; plan: JupStakePlan }
  | { kind: "stop"; error: JupStakeClientError | "check_failed" };

/**
 * PURE. APPROVE, given the fresh plan asked for at the press (a transaction can land for only about half a minute after it is
 * prepared, and the one on screen has been ageing while it was read):
 *   the same terms       → the fresh one goes to the wallet;
 *   other terms          → they are shown first, and approved again;
 *   we couldn't ask      → the shown one goes, if it hasn't expired;
 *   the server says no   → nothing goes. The stake itself may be the reason (a cancel now too close to the end).
 */
export function resolveJupStakeApproval(shown: JupStakePlan, fresh: JupStakeClientResult, request: JupStakeRequest, row: JupStakeIdentity, nowMs: number): JupStakeApproval {
  if (!fresh.ok && fresh.error === "unavailable" && nowMs < Date.parse(shown.expiresAt)) return { kind: "send", plan: shown };
  const r = resolveJupStakePlan(fresh, request, jupStakeShownOf(shown, row));
  if (!r.ok) return { kind: "stop", error: r.error };
  return { kind: !r.changed && sameJupStakeTerms(shown, r.plan) ? "send" : "show", plan: r.plan };
}

/**
 * The wallet's own JUP (base units), from its liquid rows: plain balances of the exact mint only.
 * KNOWN DIFFERENCE: a row sums ALL of the mint's token accounts, while an add can only spend from the wallet's main one. When
 * some JUP sits elsewhere the screen offers too much, and the server's not_enough_jup says that only the main account counts.
 */
export function walletJupOf(positions: readonly WalletPosition[]): bigint {
  let raw = 0n;
  for (const p of positions) {
    if (p.mint !== JUP_TOKEN_MINT || p.type !== "token" || p.detection !== "direct_wallet_balance") continue;
    try { raw += BigInt(p.amount); } catch { /* malformed base units → ignore */ }
  }
  return raw;
}

export type JupAddAmount = { state: "empty" | "invalid" | "below_min" | "too_much"; raw: bigint | null } | { state: "ok"; raw: bigint };

/** PURE. What is typed in Add's field (JUP and USDC both have 6 decimals, so the USDC field's reader fits). */
export function assessJupAdd(text: string, availableRaw: bigint): JupAddAmount {
  const raw = parseUsdcInput(text);
  if (raw == null || raw === 0n) return { state: "empty", raw };
  if (raw < 0n) return { state: "invalid", raw: null };
  return { state: raw > availableRaw ? "too_much" : raw < JUP_STAKE_MIN_ADD_RAW ? "below_min" : "ok", raw };
}

/** PURE. JUP to the last unit, at least two decimals: 6410031015 → "6,410.031015", 250000000 → "250.00". */
export function formatJupExact(raw: string | bigint): string {
  const r = BigInt(raw);
  const fraction = (r % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${(r / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
}
/** PURE. JUP for a sentence, rounded down to two decimals — exact when that would read as nothing. */
export const formatJup = (raw: string | bigint): string => (BigInt(raw) < 10_000n ? formatJupExact(raw) : formatUsdcCents(BigInt(raw)));

/** PURE. "Dec 24", in the reader's own time zone. */
export function jupStakeDay(unixSeconds: number, timeZone?: string): string {
  return new Date(unixSeconds * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(timeZone ? { timeZone } : {}) });
}
