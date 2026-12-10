/**
 * lendExecutionClient — the browser's request for a Kamino deposit / withdraw plan.
 *
 * It sends an action, an amount and the wallet's public address. Nothing else: no market, no
 * reserve, no URL — the server holds the one approved destination. What comes back is checked for
 * shape here and for SUBSTANCE in lendPlanResolution before anything is shown as approvable.
 */
import { scanForForbiddenExecutionFields } from "../swapExecution/executionGuard";
import type { LendExecutionPlan, LendExecutionRequest, LendVenueId } from "./lendExecutionContracts";

export type LendExecutionClientError =
  | "disabled" | "unavailable" | "insufficient_balance" | "insufficient_sol" | "no_position"
  | "rejected_request" | "invalid_plan" | "forbidden_field_in_plan" | "aborted" | "http_error";

export type LendExecutionClientResult =
  | { ok: true; plan: LendExecutionPlan }
  | {
      ok: false;
      error: LendExecutionClientError;
      /** When the server said so: what the wallet held — USDC raw with insufficient_balance, lamports with insufficient_sol. */
      availableRaw?: string;
    };

export interface FetchLendExecutionPlanOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  apiBase?: string;
}

/** One route per destination — each its own handler and kill switch on the server. */
export const LEND_PLAN_ROUTE: Record<LendVenueId, string> = { kamino: "/api/lend-execute", jupiter_lend: "/api/jupiter-lend-execute", kamino_vault: "/api/kamino-vault-execute" };

/** Same base as the swap execution route — the two live on one server. Empty = same origin. */
export function resolveLendApiBase(): string {
  try {
    const base = import.meta.env.VITE_SWAP_EXECUTE_API_BASE as string | undefined;
    return typeof base === "string" ? base.replace(/\/$/, "") : "";
  } catch {
    return "";
  }
}

const isString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isAmount = (v: unknown): v is string => typeof v === "string" && /^-?[0-9]+$/.test(v);

/** Shape only. Every field the app reads must be present and of the right kind. */
export function validateLendPlanShape(body: unknown, venue: LendVenueId = "kamino"): LendExecutionClientError | null {
  if (body == null || typeof body !== "object") return "invalid_plan";
  if (!scanForForbiddenExecutionFields(body).clean) return "forbidden_field_in_plan";
  const p = body as Partial<LendExecutionPlan>;
  const t = p.terms as Partial<LendExecutionPlan["terms"]> | undefined;
  const v = p.verification as Partial<LendExecutionPlan["verification"]> | undefined;
  if (!isString(p.planId) || !isString(p.actionId) || !isString(p.unsignedTransaction)) return "invalid_plan";
  if (typeof p.lastValidBlockHeight !== "number" || !Number.isFinite(Date.parse(String(p.expiresAt)))) return "invalid_plan";
  if (t == null || (t.kind !== "deposit" && t.kind !== "withdraw") || t.providerId !== venue || !isString(t.assetMint)) return "invalid_plan";
  // Jupiter Lend and the Kamino Vault state what happened to the receipt token as well.
  if ((venue === "jupiter_lend" || venue === "kamino_vault") && (!isAmount(t.shareDeltaRaw) || !isString(t.shareMint))) return "invalid_plan";
  // The Kamino Vault also says which vault, and that vault's farm and lookup table (each an address or null).
  const keyOrNull = (v: unknown) => v === null || isString(v);
  if (venue === "kamino_vault" && (!isString(t.vaultAddress) || !keyOrNull(t.vaultFarm) || !keyOrNull(t.vaultLookupTable))) return "invalid_plan";
  if (!isAmount(t.amountRaw) || !isString(t.amountTokens) || typeof t.firstTimeSetup !== "boolean" || typeof t.withdrawAll !== "boolean") return "invalid_plan";
  if (!isAmount(t.solCostLamports) || !isAmount(t.networkFeeLamports) || !isAmount(t.accountRentLamports)) return "invalid_plan";
  if (v == null || !isAmount(v.simulatedAssetDeltaRaw) || !isAmount(v.simulatedSolCostLamports)) return "invalid_plan";
  // Display-only, optional — but if stated it is a real price, never a negative, a string or NaN.
  if (t.solPriceUsd != null && !(typeof t.solPriceUsd === "number" && Number.isFinite(t.solPriceUsd) && t.solPriceUsd > 0)) return "invalid_plan";
  return null;
}

export async function fetchLendExecutionPlan(request: LendExecutionRequest, opts: FetchLendExecutionPlanOptions = {}): Promise<LendExecutionClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  try {
    res = await fetchImpl(`${base}${LEND_PLAN_ROUTE[request.venue ?? "kamino"]}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actionId: request.actionId, kind: request.kind, amountRaw: request.amountRaw, walletPublicKey: request.walletPublicKey,
        // Only the Kamino Vault route takes a vault; the others refuse any named destination.
        ...(request.venue === "kamino_vault" && request.vault ? { vault: request.vault } : {}),
      }),
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return { ok: false, error: "aborted" };
    return { ok: false, error: "unavailable" };
  }
  if (res.status === 503 || res.status === 422) {
    let reason: unknown = null;
    let availableRaw: unknown = null;
    try { const body = (await res.json()) as { error?: unknown; availableRaw?: unknown }; reason = body?.error; availableRaw = body?.availableRaw; } catch { reason = null; }
    if (res.status === 503) return { ok: false, error: reason === "execution_disabled" ? "disabled" : "unavailable" };
    if (reason === "insufficient_balance" || reason === "insufficient_sol") {
      // Only plain digits are kept — it is shown to the user, never used for anything else.
      return typeof availableRaw === "string" && /^[0-9]{1,20}$/.test(availableRaw) ? { ok: false, error: reason, availableRaw } : { ok: false, error: reason };
    }
    if (reason === "no_position") return { ok: false, error: reason };
    return { ok: false, error: "unavailable" };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "http_error" };
  let json: unknown;
  try { json = await res.json(); } catch { return { ok: false, error: "invalid_plan" }; }
  const failure = validateLendPlanShape(json, request.venue ?? "kamino");
  if (failure) return { ok: false, error: failure };
  return { ok: true, plan: json as LendExecutionPlan };
}

/**
 * SUBMIT A SIGNED TRANSACTION through our server (POST /api/lend-execute/submit, 2026-12-04). The wallet only SIGNS;
 * our server re-checks the signed bytes with the same Kamino rule set and sends them through its own RPC, preflight
 * on — Phantom's guidance for its "This dApp could be malicious" warning. Never retried here: a second send of the
 * same signed bytes is the caller's decision, after checking the first signature.
 */
export type LendSubmitClientResult =
  | { ok: true; signature: string }
  | { ok: false; error: "rejected" | "expired" | "not_allowed" | "disabled" | "unavailable" };

export async function submitSignedLendTransaction(
  request: { kind: "deposit" | "withdraw"; amountRaw: string; walletPublicKey: string; signedTransaction: string },
  opts: { fetchImpl?: typeof fetch; apiBase?: string } = {},
): Promise<LendSubmitClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  try {
    res = await fetchImpl(`${base}/api/lend-execute/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    return { ok: false, error: "unavailable" };
  }
  let body: { signature?: unknown; error?: unknown } | null = null;
  try { body = (await res.json()) as { signature?: unknown; error?: unknown }; } catch { body = null; }
  if (res.ok) {
    // A Solana signature: 64 bytes in base58, 87–88 characters.
    return typeof body?.signature === "string" && /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(body.signature) ? { ok: true, signature: body.signature } : { ok: false, error: "unavailable" };
  }
  const e = body?.error;
  if (e === "execution_disabled") return { ok: false, error: "disabled" };
  if (e === "rejected" || e === "expired") return { ok: false, error: e };
  if (e === "not_allowed" || e === "wrong_signer" || e === "not_signed" || e === "invalid_transaction") return { ok: false, error: "not_allowed" };
  return { ok: false, error: "unavailable" };
}
