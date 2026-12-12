/**
 * meteoraRemoveApi — the browser's half of a Meteora Withdraw (2026-12-11).
 *
 *   fetchMeteoraRemovePlan   POST /api/meteora-remove (same server as the other execution routes), shape-checked.
 *   checkMeteoraRemovePlan   BEFORE THE WALLET IS ASKED: the plan is for what was asked (this wallet, this position,
 *                            this pool type, this percentage), its tokens are the row's own two, and every transaction
 *                            passes the rule set the server ran (meteoraRemoveVerification) — again, here.
 *   withdrawPercent / bps    the amount screen's field: a percentage of the position, 1–100 (Ashot: "Percentage").
 *   meteoraWithdrawEstimate  what the row's own figures say a percentage returns — an estimate; the plan says exactly.
 */
import { resolveLendApiBase } from "../lendExecution/lendExecutionClient";
import type { WalletPosition } from "../../wallet/walletPosition";
import { METEORA_REMOVE_ALL_BPS, type MeteoraRemovePlan, type MeteoraRemoveRequest } from "./meteoraRemoveContracts";
import { verifyMeteoraRemovePlan } from "./meteoraRemoveVerification";

export const METEORA_REMOVE_ROUTE = "/api/meteora-remove";

export type MeteoraRemoveClientError =
  | "disabled" | "no_position" | "locked" | "too_many_transactions" | "unavailable" | "rejected_request" | "invalid_plan" | "aborted";

export type MeteoraRemoveClientResult = { ok: true; plan: MeteoraRemovePlan } | { ok: false; error: MeteoraRemoveClientError };

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isRaw = (v: unknown): v is string => typeof v === "string" && /^-?[0-9]+$/.test(v);

/** PURE. Every field the app reads, present and of the right kind. */
export function validateMeteoraRemovePlanShape(body: unknown): boolean {
  const p = body as Partial<MeteoraRemovePlan> | null;
  if (p == null || typeof p !== "object") return false;
  if (!isStr(p.planId) || !isStr(p.actionId) || !isStr(p.position) || !isStr(p.pool) || !isStr(p.expiresAt) || !isStr(p.verificationVersion)) return false;
  if (p.poolType !== "dlmm" && p.poolType !== "damm_v2" && p.poolType !== "damm_v1") return false;
  if (typeof p.bps !== "number" || typeof p.closes !== "boolean") return false;
  if (!Array.isArray(p.transactions) || p.transactions.length === 0 || !p.transactions.every(isStr)) return false;
  if (!Array.isArray(p.receive) || !p.receive.every((r) => isStr(r?.mint) && isRaw(r?.raw) && typeof r?.decimals === "number" && (r?.priceUsd === null || typeof r?.priceUsd === "number"))) return false;
  if (!(p.solPriceUsd === null || typeof p.solPriceUsd === "number")) return false;
  if (!isRaw(p.networkFeeLamports) || !isRaw(p.solDeltaLamports)) return false;
  const e = p.expectation;
  return e != null && isStr(e.walletPublicKey) && isStr(e.position) && isStr(e.pool) && isStr(e.tokenA?.mint) && isStr(e.tokenB?.mint) && typeof e.bps === "number";
}

export async function fetchMeteoraRemovePlan(
  request: MeteoraRemoveRequest,
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string } = {},
): Promise<MeteoraRemoveClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  try {
    res = await fetchImpl(`${base}${METEORA_REMOVE_ROUTE}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actionId: request.actionId, walletPublicKey: request.walletPublicKey, poolType: request.poolType, position: request.position, bps: request.bps }),
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return { ok: false, error: "aborted" };
    return { ok: false, error: "unavailable" };
  }
  if (res.status === 503 || res.status === 422) {
    let reason: unknown = null;
    try { reason = ((await res.json()) as { error?: unknown })?.error; } catch { reason = null; }
    if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : "unavailable" };
    if (reason === "no_position" || reason === "locked" || reason === "too_many_transactions") return { ok: false, error: reason };
    return { ok: false, error: "unavailable" };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  let json: unknown;
  try { json = await res.json(); } catch { return { ok: false, error: "invalid_plan" }; }
  return validateMeteoraRemovePlanShape(json) ? { ok: true, plan: json as MeteoraRemovePlan } : { ok: false, error: "invalid_plan" };
}

/**
 * PURE. The plan is the one asked for, about the row's own tokens, and passes the rule set here too. Anything else →
 * false: the wallet is never asked.
 */
export function checkMeteoraRemovePlan(plan: MeteoraRemovePlan, request: MeteoraRemoveRequest, rowMints: readonly string[]): boolean {
  const e = plan.expectation;
  if (e.walletPublicKey !== request.walletPublicKey || e.position !== request.position || e.poolType !== request.poolType || e.bps !== request.bps) return false;
  if (plan.position !== request.position || plan.bps !== request.bps || plan.poolType !== request.poolType || plan.pool !== e.pool) return false;
  const mints = new Set(rowMints);
  if (mints.size !== 2 || !mints.has(e.tokenA.mint) || !mints.has(e.tokenB.mint)) return false;
  if (!plan.receive.every((r) => mints.has(r.mint))) return false;
  const verdict = verifyMeteoraRemovePlan(plan.transactions, e);
  return verdict.ok && verdict.closes === plan.closes;
}

/** PURE. The amount field: digits and one decimal point, at most two decimals, never above 100. */
export function sanitizeWithdrawPercent(input: string): string {
  const cleaned = input.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  const text = rest.length > 0 ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
  return Number(text) > 100 ? "100" : text;
}

/** PURE. A percentage → basis points (1–10,000), or null when it is not a usable amount. */
export function withdrawPercentToBps(text: string): number | null {
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(text)) return null;
  const bps = Math.round(Number(text) * 100);
  return bps >= 1 && bps <= METEORA_REMOVE_ALL_BPS ? bps : null;
}

/**
 * PURE. What the row's own figures say `bps` of the position returns, per token, and in dollars when every token is
 * priced. At 100% the unclaimed fees come along. An estimate: the confirm step shows what the plan pays exactly.
 */
export function meteoraWithdrawEstimate(row: Pick<WalletPosition, "legs" | "feesEarned" | "valueUsd">, bps: number): { legs: Array<{ mint: string; uiAmount: number }>; valueUsd: number | null } {
  const share = bps / METEORA_REMOVE_ALL_BPS;
  const all = bps === METEORA_REMOVE_ALL_BPS;
  const legs = (row.legs ?? []).map((l) => {
    const fee = all ? row.feesEarned?.legs.find((f) => f.mint === l.mint)?.uiAmount ?? 0 : 0;
    return { mint: l.mint, uiAmount: l.uiAmount * share + fee };
  });
  const base = typeof row.valueUsd === "number" ? row.valueUsd * share : null;
  const fees = all ? row.feesEarned?.valueUsd ?? (row.feesEarned ? null : 0) : 0;
  return { legs, valueUsd: base != null && fees != null ? base + fees : null };
}
