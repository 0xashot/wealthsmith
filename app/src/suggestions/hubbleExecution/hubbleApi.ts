/**
 * hubbleApi — the browser's half of a Hubble Repay / Withdraw / Close (2026-12-15, hubbleDecision AMENDED 2026-12-15).
 *
 *   fetchHubblePlan        POST /api/hubble-execute (same server as the other execution routes), shape-checked; the
 *                          server's refusals mapped to our own keys.
 *   checkHubblePlan        BEFORE THE WALLET IS ASKED: the plan is for what was asked (this wallet, this loan, this
 *                          action, at most this amount), on the row's own market, withdrawing exactly the row's own
 *                          collateral tokens, and its one transaction passes the rule set the server ran
 *                          (hubbleVerification) — again, here.
 *   amounts                the Repay field (USDH, 6 decimals) and the wallet's own USDH / USDC, in base units.
 */
import { resolveLendApiBase } from "../lendExecution/lendExecutionClient";
import { lookupMint, type HubbleLoanIdentity, type WalletPosition } from "../../wallet/walletPosition";
import { HUBBLE_EXECUTE_ROUTE, USDH_MINT, WSOL_MINT, type HubbleAction, type HubblePlan, type HubbleRequest } from "./hubbleContracts";
import { verifyHubblePlan } from "./hubbleVerification";
import { HUBBLE_MAX_PSM_FEE_BPS, hubblePsmUsdcInRaw, hubbleRepayMaxRaw, hubbleWithdrawableCollateral } from "./hubbleAmounts";

/** What can come back instead of a plan — the server's 422 reasons, and our own. */
export type HubbleClientError =
  | "disabled" | "no_position" | "has_debt" | "no_debt" | "no_collateral" | "not_enough_funds" | "conversion_unavailable"
  | "conversion_capacity" | "paused" | "too_many_tokens" | "simulation_failed" | "unavailable" | "rejected_request" | "invalid_plan" | "aborted";

export type HubbleClientResult = { ok: true; plan: HubblePlan } | { ok: false; error: HubbleClientError };

const REFUSALS: readonly HubbleClientError[] = [
  "no_position", "has_debt", "no_debt", "no_collateral", "not_enough_funds", "conversion_unavailable", "conversion_capacity", "paused", "too_many_tokens",
  "simulation_failed",
];

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isRaw = (v: unknown): v is string => typeof v === "string" && /^-?[0-9]+$/.test(v);
const isAction = (v: unknown): v is HubbleAction => v === "repay" || v === "withdraw" || v === "close";

/** PURE. Every field the app reads, present and of the right kind. */
export function validateHubblePlanShape(body: unknown): boolean {
  const p = body as Partial<HubblePlan> | null;
  if (p == null || typeof p !== "object") return false;
  if (!isStr(p.planId) || !isStr(p.actionId) || !isStr(p.metadata) || !isStr(p.market) || !isStr(p.expiresAt) || !isStr(p.verificationVersion)) return false;
  if (!isAction(p.action)) return false;
  if (!Array.isArray(p.transactions) || p.transactions.length === 0 || !p.transactions.every(isStr)) return false;
  const r = p.repay;
  if (!(r === null || (r != null && isRaw(r.amountRaw) && isRaw(r.debtRaw) && (r.debtAfterRaw === null || isRaw(r.debtAfterRaw))
    && isRaw(r.usdhSpentRaw) && isRaw(r.usdcSpentRaw) && isRaw(r.psmFeeRaw)))) return false;
  if (!Array.isArray(p.receive) || !p.receive.every((x) => typeof x?.index === "number" && isStr(x?.mint) && isRaw(x?.raw)
    && typeof x?.decimals === "number" && (x?.priceUsd === null || typeof x?.priceUsd === "number"))) return false;
  if (!(p.solPriceUsd === null || typeof p.solPriceUsd === "number")) return false;
  if (!isRaw(p.networkFeeLamports) || !isRaw(p.solDeltaLamports)) return false;
  const e = p.expectation;
  return e != null && isStr(e.walletPublicKey) && isStr(e.metadata) && isStr(e.market) && isAction(e.action) && Array.isArray(e.collateral)
    && (e.repayRaw === null || isRaw(e.repayRaw));
}

export async function fetchHubblePlan(
  request: HubbleRequest,
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; apiBase?: string } = {},
): Promise<HubbleClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.apiBase ?? resolveLendApiBase();
  let res: Response;
  try {
    res = await fetchImpl(`${base}${HUBBLE_EXECUTE_ROUTE}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Only the loan, the action, the wallet — and, for a repay, the amount. Never a destination.
      body: JSON.stringify({
        actionId: request.actionId, walletPublicKey: request.walletPublicKey, metadata: request.metadata, action: request.action,
        ...(request.action === "repay" ? { amountRaw: request.amountRaw } : {}),
      }),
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
    return REFUSALS.includes(reason as HubbleClientError) ? { ok: false, error: reason as HubbleClientError } : { ok: false, error: "unavailable" };
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, error: "rejected_request" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  let json: unknown;
  try { json = await res.json(); } catch { return { ok: false, error: "invalid_plan" }; }
  return validateHubblePlanShape(json) ? { ok: true, plan: json as HubblePlan } : { ok: false, error: "invalid_plan" };
}

const big = (s: string): bigint | null => (/^[0-9]{1,30}$/.test(s) ? BigInt(s) : null);

/**
 * The most a repay or close may carry, seen from the row: the buffered maximum of the row's debt grown by 1% — the
 * debt grows every hour (the stability fee) between the wallet read and the plan, and the server bounds it again by
 * the debt it read. The program never takes more than the actual debt; the rest stays in the wallet.
 */
export function hubbleRepayCeilingRaw(rowDebtRaw: bigint): bigint {
  return hubbleRepayMaxRaw(rowDebtRaw + rowDebtRaw / 100n);
}

/**
 * PURE. The plan is the one asked for, about the row's own loan, and passes the rule set here too. Anything else →
 * false: the wallet is never asked.
 */
export function checkHubblePlan(plan: HubblePlan, request: HubbleRequest, loan: HubbleLoanIdentity): boolean {
  const e = plan.expectation;
  // Echoes what was asked: this wallet, this loan, this action.
  if (e.walletPublicKey !== request.walletPublicKey || e.metadata !== request.metadata || e.action !== request.action) return false;
  if (plan.actionId !== request.actionId || plan.action !== request.action || plan.metadata !== request.metadata) return false;
  if (request.metadata !== loan.metadata || plan.market !== e.market || e.market !== loan.market) return false;
  const repays = request.action === "repay" || request.action === "close";
  const withdraws = request.action === "withdraw" || request.action === "close";

  // The repay: never more than asked (repay), never more than the row's debt allows (repay / close).
  if (repays) {
    const repayRaw = e.repayRaw == null ? null : big(e.repayRaw);
    const rowDebt = big(loan.debtRaw);
    if (repayRaw == null || rowDebt == null || plan.repay == null || plan.repay.amountRaw !== e.repayRaw) return false;
    if (repayRaw > hubbleRepayCeilingRaw(rowDebt)) return false;
    if (request.action === "repay") {
      const asked = request.amountRaw == null ? null : big(request.amountRaw);
      if (asked == null || repayRaw > asked) return false;
    }
    // USDC leaves only for the conversion; its fee is part of it.
    const usdcSpent = big(plan.repay.usdcSpentRaw);
    const usdcIn = e.psm == null ? 0n : big(e.psm.amountRaw);
    if (usdcSpent == null || usdcIn == null || usdcSpent > usdcIn) return false;
    // The conversion, bounded here from the repay alone (never from the server's stated fee): at most what the repay
    // would take at the highest fee a plan may pay (review finding 1, 2026-12-15). The rules check it again below.
    const usdcBound = hubblePsmUsdcInRaw(repayRaw, HUBBLE_MAX_PSM_FEE_BPS);
    if (usdcBound == null || usdcIn > usdcBound.usdcInRaw) return false;
  } else if (e.repayRaw != null || e.psm != null || plan.repay != null) {
    return false;
  }

  // The collateral: exactly the row's own tokens (by Hubble's index; the mint too wherever the row knows it), each once —
  // ignorable dust left in the loan, as the server leaves it (hubbleWithdrawableCollateral).
  if (withdraws) {
    const held = hubbleWithdrawableCollateral(loan.collateral);
    if (e.collateral.length !== held.length) return false;
    for (const c of held) {
      const x = e.collateral.find((y) => y.index === c.index);
      if (x == null || (c.mint != null && x.mint !== c.mint)) return false;
    }
    if (plan.receive.length !== e.collateral.length) return false;
    for (const r of plan.receive) {
      const x = e.collateral.find((y) => y.index === r.index);
      if (x == null || x.mint !== r.mint || x.raw !== r.raw || x.decimals !== r.decimals) return false;
    }
  } else if (e.collateral.length > 0 || plan.receive.length > 0) {
    return false;
  }

  const verdict = verifyHubblePlan(plan.transactions, e);
  return verdict.ok && verdict.repays === (repays ? 1 : 0) && verdict.withdraws === e.collateral.length && verdict.conversions === (e.psm ? 1 : 0)
    && verdict.networkFeeLamports.toString() === plan.networkFeeLamports;
}

/**
 * The wallet's own USDH and USDC, in base units, from its liquid rows (plain token balances only).
 * KNOWN DIFFERENCE (review finding 4, 2026-12-15): a liquid row sums ALL of a mint's token accounts (its associated
 * account and any other), while the transaction can only spend from the wallet's ASSOCIATED USDH / USDC accounts — so
 * the server counts those alone. The rows carry no per-account split, so a screen can overcount when some USDH or
 * USDC sits in a non-associated account (rare). The server then converts more USDC (shown in the review) or refuses
 * with not_enough_funds, whose message says only the main accounts count. Nothing moves that the review doesn't show.
 */
export function hubbleWalletStablesRaw(positions: readonly WalletPosition[], usdcRaw: bigint): { usdhRaw: bigint; usdcRaw: bigint } {
  let usdhRaw = 0n;
  for (const p of positions) {
    if (p.mint !== USDH_MINT || p.type !== "token" || p.detection !== "direct_wallet_balance") continue;
    try { usdhRaw += BigInt(p.amount); } catch { /* malformed base units → ignore */ }
  }
  return { usdhRaw, usdcRaw };
}

/** PURE. USDH base units (6 decimals) for reading, to the cent and rounded UP — what is owed is never understated. */
export function formatUsdhOwed(raw: bigint): string {
  const cents = (raw + 9_999n) / 10_000n;
  return (Number(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** PURE. Base units → the field's text, exactly (up to 6 decimals, no trailing zeros, no grouping). */
export function hubbleRawToFieldText(raw: bigint): string {
  const whole = raw / 1_000_000n;
  const fraction = (raw % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

/** PURE. A token's display name: the row's own symbol for that collateral, else the app's, else SOL / a short address. */
export function hubbleSymbolOf(loan: HubbleLoanIdentity, index: number, mint: string): string {
  return loan.collateral.find((c) => c.index === index)?.symbol ?? (mint === WSOL_MINT ? "SOL" : lookupMint(mint)?.symbol ?? `${mint.slice(0, 4)}…`);
}

/**
 * PURE. The collateral a Withdraw / Close takes back, as text: "3 SOL + 1 mSOL" (a token whose decimals are unknown is
 * named, without an amount). Ignorable dust stays in the loan, so it is not named here.
 */
export function hubbleCollateralText(loan: HubbleLoanIdentity): string {
  const raw = (s: string): bigint => (/^[0-9]+$/.test(s) ? BigInt(s) : 0n);
  return hubbleWithdrawableCollateral(loan.collateral)
    .map((c) => {
      const symbol = c.symbol ?? (c.mint ? hubbleSymbolOf(loan, c.index, c.mint) : "unknown token");
      return c.decimals == null ? symbol : `${(Number(raw(c.raw)) / 10 ** c.decimals).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${symbol}`;
    })
    .join(" + ");
}
