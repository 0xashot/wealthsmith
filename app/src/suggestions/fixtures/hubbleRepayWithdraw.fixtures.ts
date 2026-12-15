/**
 * hubbleRepayWithdraw.fixtures — the Hubble exit lane's BROWSER half (hubbleDecision AMENDED 2026-12-15): the client,
 * the row's menu, the dialog, analytics, the walkthrough and the /testing gallery.
 *   HRW-1 fetchHubblePlan: the request names only the loan, the action, the wallet (and a repay's amount); the server's
 *         answers map to our own keys (switch off → disabled; 422 reasons kept; anything else → unavailable / rejected)
 *   HRW-2 checkHubblePlan, BEFORE the wallet is asked: a plan for what was asked passes (repay, repay with conversion,
 *         withdraw, close); another wallet, loan, market or action, a repay above the amount or the row's debt, a
 *         token left out or swapped, a changed amount, foreign bytes → refused
 *   HRW-3 amounts on screen: the wallet's own USDH / USDC; the field's text; owed rounded up; Withdraw greyed while in
 *         debt (reason "Repay the debt first"), Repay only on a loan with debt; Manage stays after the in-app actions
 *   HRW-4 the dialog and the flow: the plan is checked here before the wallet, Demo Mode never reaches the wallet, one
 *         transaction, Close reusable by the exit card; disable-don't-hide on the first screen
 *   HRW-5 analytics: the funnel by transition, a closed set of words and a duration — never an amount or an address;
 *         emitted to the host's receiver only
 *   HRW-6 review surfaces: every walkthrough state opens directly on the pretend seam (?hubble=<key>), its plans pass the
 *         real check; the /testing gallery's rows carry their loan; the wording is marked for review
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { Buffer } from "buffer";
import { PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { WalletPosition } from "../../wallet/walletPosition";
import { USDH_MINT, WSOL_MINT, type HubbleExpectation, type HubblePlan, type HubbleRequest } from "../hubbleExecution/hubbleContracts";
import { hubblePlanInstructions } from "../hubbleExecution/hubbleInstructions";
import { checkHubblePlan, fetchHubblePlan, formatUsdhOwed, hubbleCollateralText, hubbleRawToFieldText, hubbleRepayCeilingRaw, hubbleWalletStablesRaw, validateHubblePlanShape } from "../hubbleExecution/hubbleApi";
import { hubbleEventForTransition, type HubbleEvent, type HubblePhaseKind } from "../hubbleExecution/hubbleEvents";
import { HUBBLE_MAX_PSM_FEE_BPS, hubblePsmUsdcInRaw, hubbleRepayMaxRaw, hubbleWithdrawState } from "../hubbleExecution/hubbleAmounts";
import { HUBBLE_STATES, HUBBLE_WALKTHROUGH_ROWS, hubbleWalkthroughPlan, hubbleWalkthroughWallet } from "../../pages/hubbleWalkthroughFixtures";
import { HUBBLE_PLAN_NOTICE, HUBBLE_WITHDRAW_HAS_DEBT_REASON } from "../../state/approvedCopy";

const WALLET = "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L"; // the walkthrough's pretend wallet
const OTHER = "11111111111111111111111111111112";

export async function runHubbleRepayWithdrawFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const read = (f: string) => readFileSync(join(root, f), "utf8");
  const [loanRow, collRow] = HUBBLE_WALKTHROUGH_ROWS;
  const loan = loanRow.hubbleLoan!, coll = collRow.hubbleLoan!;
  const stateOf = (k: string) => HUBBLE_STATES.find((s) => s.key === k)!;
  const req = (action: HubbleRequest["action"], o: Partial<HubbleRequest> = {}): HubbleRequest => ({
    actionId: `hubble-${action}:x`, walletPublicKey: WALLET, metadata: action === "withdraw" ? coll.metadata : loan.metadata, action,
    ...(action === "repay" ? { amountRaw: "100000000" } : {}), ...o,
  });
  const planFor = (k: string, r: HubbleRequest): HubblePlan | null => {
    const res = hubbleWalkthroughPlan(stateOf(k), r);
    return res.ok ? res.plan : null;
  };

  /* HRW-1 */
  {
    const sent: unknown[] = [];
    const fake = (status: number, body: unknown, throws?: Error): typeof fetch => (async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body ?? "{}")));
      if (throws) throw throws;
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    }) as typeof fetch;
    const r = req("repay");
    const good = planFor("repay", r)!;
    const results = await Promise.all([
      fetchHubblePlan(r, { fetchImpl: fake(503, { error: "execution_disabled" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(503, { error: "unavailable" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(422, { error: "not_enough_funds" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(422, { error: "has_debt" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(422, { error: "simulation_failed" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(422, { error: "something_new" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(400, { error: "invalid_amount" }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(200, "not json"), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(200, { ...good, transactions: [] }), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(0, null, new TypeError("network")), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(0, null, Object.assign(new Error("x"), { name: "AbortError" })), apiBase: "" }),
      fetchHubblePlan(r, { fetchImpl: fake(200, good), apiBase: "" }),
    ]);
    const errors = results.map((x) => (x.ok ? "ok" : x.error)).join(",");
    await fetchHubblePlan(req("withdraw", { amountRaw: "5" }), { fetchImpl: fake(503, {}), apiBase: "" });
    const repayBody = sent[0] as Record<string, unknown>, withdrawBody = sent[sent.length - 1] as Record<string, unknown>;
    add("HRW-1: the server's answers map to our own keys (switch off → disabled; 422 reasons kept, unknown → unavailable; 4xx → rejected; bad body → invalid_plan; network → unavailable; abort → aborted)",
      errors === "disabled,unavailable,not_enough_funds,has_debt,simulation_failed,unavailable,rejected_request,invalid_plan,invalid_plan,unavailable,aborted,ok", errors);
    add("HRW-1: the request names only the loan, the action, the wallet — and a repay's amount (never for withdraw / close, never a destination)",
      Object.keys(repayBody).sort().join() === "action,actionId,amountRaw,metadata,walletPublicKey"
        && Object.keys(withdrawBody).sort().join() === "action,actionId,metadata,walletPublicKey", `${Object.keys(repayBody)} | ${Object.keys(withdrawBody)}`);
    add("HRW-1: the plan's shape is checked (a walkthrough plan passes; a missing field fails)",
      validateHubblePlanShape(good) && !validateHubblePlanShape({ ...good, repay: { ...good.repay, debtRaw: 5 } }) && !validateHubblePlanShape({ ...good, action: "borrow" }) && !validateHubblePlanShape(null), "shape");
  }

  /* HRW-2 */
  {
    const repayReq = req("repay");
    const repay = planFor("repay", repayReq)!;
    const convReq = req("repay", { amountRaw: "150000000" });
    const conv = planFor("repay-convert", convReq)!;
    const wReq = req("withdraw");
    const withdraw = planFor("withdraw", wReq)!;
    const cReq = req("close");
    const close = planFor("close", cReq)!;
    const ok = checkHubblePlan(repay, repayReq, loan) && checkHubblePlan(conv, convReq, loan) && checkHubblePlan(withdraw, wReq, coll) && checkHubblePlan(close, cReq, loan);
    const shapes = repay.expectation.psm == null && conv.expectation.psm != null && withdraw.repay == null && withdraw.receive.length === 1
      && close.receive.length === 2 && close.expectation.psm != null && close.repay?.debtAfterRaw === "0";
    add("HRW-2: a plan for what was asked passes the check here (repay, repay with a USDC conversion, withdraw all, close)", ok && shapes,
      `${checkHubblePlan(repay, repayReq, loan)},${checkHubblePlan(conv, convReq, loan)},${checkHubblePlan(withdraw, wReq, coll)},${checkHubblePlan(close, cReq, loan)}`);
    const tamper = (p: HubblePlan, f: (x: HubblePlan) => HubblePlan) => f(JSON.parse(JSON.stringify(p)) as HubblePlan);
    const refused: Array<[string, boolean]> = [
      ["another wallet", checkHubblePlan(repay, { ...repayReq, walletPublicKey: OTHER }, loan)],
      ["another loan", checkHubblePlan(repay, repayReq, { ...loan, metadata: coll.metadata })],
      ["another market", checkHubblePlan(repay, repayReq, { ...loan, market: OTHER })],
      ["another action", checkHubblePlan(tamper(repay, (x) => ({ ...x, action: "close" })), repayReq, loan)],
      ["repay above the amount asked", checkHubblePlan(repay, { ...repayReq, amountRaw: "99999999" }, loan)],
      ["close above the row's debt", checkHubblePlan(close, cReq, { ...loan, debtRaw: "1000000" })],
      ["a token left out", checkHubblePlan(close, cReq, { ...loan, collateral: [...loan.collateral, { index: 4, mint: null, raw: "5", decimals: 6, symbol: null }] })],
      ["a token swapped", checkHubblePlan(withdraw, wReq, { ...coll, collateral: [{ ...coll.collateral[0], mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So" }] })],
      ["a receive amount changed", checkHubblePlan(tamper(withdraw, (x) => ({ ...x, receive: [{ ...x.receive[0], raw: "1" }] })), wReq, coll)],
      ["the bytes of another plan", checkHubblePlan(tamper(close, (x) => ({ ...x, transactions: repay.transactions })), cReq, loan)],
      ["USDC beyond the conversion", checkHubblePlan(tamper(conv, (x) => ({ ...x, repay: { ...x.repay!, usdcSpentRaw: "999999999999" } })), convReq, loan)],
      ["a repay slipped into a withdraw", checkHubblePlan(tamper(withdraw, (x) => ({ ...x, repay: close.repay })), wReq, coll)],
      ["another fee", checkHubblePlan(tamper(repay, (x) => ({ ...x, networkFeeLamports: "1" })), repayReq, loan)],
    ];
    // Review finding 1 (2026-12-15): plans whose BYTES match their own (tampered) expectation — only the bounds stop them.
    const rebuilt = (p: HubblePlan, e: HubbleExpectation, repay: Partial<NonNullable<HubblePlan["repay"]>> = {}): HubblePlan => ({
      ...p, expectation: e, repay: p.repay ? { ...p.repay, amountRaw: e.repayRaw ?? p.repay.amountRaw, ...repay } : null,
      transactions: [Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(e.walletPublicKey), recentBlockhash: "11111111111111111111111111111111", instructions: hubblePlanInstructions(e) }).compileToV0Message()).serialize()).toString("base64")],
    });
    const convRepay = BigInt(conv.expectation.repayRaw!);
    const overBound = String((hubblePsmUsdcInRaw(convRepay, HUBBLE_MAX_PSM_FEE_BPS)?.usdcInRaw ?? 0n) + 1n);
    const bigPsm = rebuilt(conv, { ...conv.expectation, psm: { ...conv.expectation.psm!, amountRaw: "400000000", feeRaw: "400000000" } }, { usdcSpentRaw: "400000000" });
    const justOver = rebuilt(conv, { ...conv.expectation, psm: { ...conv.expectation.psm!, amountRaw: overBound, feeRaw: overBound } }, { usdcSpentRaw: overBound });
    const repayMore = rebuilt(repay, { ...repay.expectation, repayRaw: "100000001" });
    const closeMore = rebuilt(close, { ...close.expectation, repayRaw: String(hubbleRepayCeilingRaw(BigInt(loan.debtRaw)) + 1n) });
    refused.push(
      ["a conversion of the wallet's USDC hidden as its own fee (feeRaw = amountRaw > the repay)", checkHubblePlan(bigPsm, convReq, loan)],
      ["a conversion just over the repay at a 1% fee", checkHubblePlan(justOver, convReq, loan)],
      ["a repay one unit above the amount asked (bytes to match)", checkHubblePlan(repayMore, repayReq, loan)],
      ["a close above Max for the row's debt (bytes to match)", checkHubblePlan(closeMore, cReq, loan)],
    );
    const sane = checkHubblePlan(rebuilt(conv, conv.expectation), convReq, loan);
    add("HRW-2: (control) a rebuilt plan with the same expectation still passes — the refusals below are the bounds, not the rebuild", sane, String(sane));
    // Review finding 2 (2026-12-15): ignorable dust stays in the loan; the check expects exactly the rest.
    const fttDust = { index: 5, mint: "AGFEad2et2ZJif9jaGpdMixQqvW5i81aBdvKe7PHNfz3", raw: "12800", decimals: 6, symbol: "FTT" };
    const dustColl = { ...coll, collateral: [...coll.collateral, fttDust] };
    const dustRows = [loanRow, { ...collRow, hubbleLoan: dustColl }];
    const dustPlan = hubbleWalkthroughPlan(stateOf("withdraw"), wReq, dustRows);
    add("HRW-2: a withdraw from a loan holding FTT dust takes everything but the dust, and passes the check here",
      dustPlan.ok && dustPlan.plan.receive.length === 1 && checkHubblePlan(dustPlan.plan, wReq, dustColl) && hubbleCollateralText(dustColl) === "2.5 SOL",
      dustPlan.ok ? `${dustPlan.plan.receive.length} ${hubbleCollateralText(dustColl)}` : dustPlan.error);
    const leaked = refused.filter(([, pass]) => pass).map(([n]) => n);
    add("HRW-2: …and anything else is refused before the wallet is asked", leaked.length === 0, leaked.join(", ") || "all refused");
    add("HRW-2: the repay ceiling seen from the row is the buffered maximum of the debt grown by 1%",
      hubbleRepayCeilingRaw(190_500_000n) === hubbleRepayMaxRaw(192_405_000n) && hubbleRepayCeilingRaw(0n) === 0n, String(hubbleRepayCeilingRaw(190_500_000n)));
  }

  /* HRW-3 */
  {
    const wallet = hubbleWalkthroughWallet(stateOf("repay-convert"));
    const stables = hubbleWalletStablesRaw([...wallet.positions, { ...wallet.positions[0], detection: "protocol_api" } as WalletPosition], wallet.usdcRaw);
    add("HRW-3: the wallet's own USDH (plain balances only) and USDC, in base units",
      stables.usdhRaw === 50_000_000n && stables.usdcRaw === 400_000_000n, `${stables.usdhRaw},${stables.usdcRaw}`);
    add("HRW-3: the field's text is exact, and what is owed is shown rounded UP to the cent",
      hubbleRawToFieldText(190_690_500n) === "190.6905" && hubbleRawToFieldText(5_000_000n) === "5" && formatUsdhOwed(190_500_001n) === "190.51" && formatUsdhOwed(190_500_000n) === "190.50",
      `${hubbleRawToFieldText(190_690_500n)} ${formatUsdhOwed(190_500_001n)}`);
    const w1 = hubbleWithdrawState(loan), w2 = hubbleWithdrawState(coll);
    add("HRW-3: Withdraw on a loan with debt is greyed with the reason; a repaid loan's is allowed",
      !w1.allowed && w1.reason === "has_debt" && w2.allowed && HUBBLE_WITHDRAW_HAS_DEBT_REASON === "Repay the debt first", JSON.stringify([w1, w2]));
    const table = read("components/PortfolioYieldStrategies.tsx");
    const card = read("components/EarningAssetsCard.tsx");
    add("HRW-3: the row menu — Repay only with debt, Withdraw always shown (disabled with its reason, never hidden), and Manage kept after them",
      table.includes("if (isHubbleRow(p)) {") && table.includes("if (!owes) return [withdraw];") && table.includes("disabledReason: withdrawState.reason === \"has_debt\" ? HUBBLE_WITHDRAW_HAS_DEBT_REASON : HUBBLE_WITHDRAW_NOTHING_REASON,")
        /* AMENDED 2026-12-15 (orcaExecutionDecision): the rows that keep Manage are now a Hubble loan AND an Orca position. */
        && table.includes("keepExternalLink={keepsExternalLink}") && table.includes("const keepsExternalLink = (p: WalletPosition) => isHubbleRow(p) || (isOrcaRow(p) && orcaActionBlockedReason(p.orcaPosition) != null);") /* AMENDED 2026-12-15: an Orca row keeps Manage only when locked or bundled */ && card.includes("if (inAppActions.length > 0 && manageUrl && keepExternalLink?.(p)) {")
        && table.includes("<HubbleActionModal row={hubble.row} action={hubble.action} walletStables={hubbleWalletStablesRaw(walletPositions, walletUsdc.raw)}"), "menu");
    add("HRW-3: the collateral is named as tokens (unknown decimals → named only)",
      hubbleCollateralText(loan) === "3 SOL + 1 mSOL" && hubbleCollateralText({ ...coll, collateral: [{ index: 11, mint: null, raw: "5", decimals: null, symbol: null }] }) === "unknown token",
      hubbleCollateralText(loan));
  }

  /* HRW-4 */
  {
    const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const flow = read("components/hubble/HubbleFlow.tsx");
    const modal = read("components/hubble/HubbleActionModal.tsx");
    const seam = read("components/hubble/hubbleSeam.ts");
    add("HRW-4: the flow asks the seam, checks every plan here before the wallet, and sends ONE transaction; Demo Mode never reaches the wallet",
      flow.includes("const seam = useHubbleSeam();") && flow.includes("return checkHubblePlan(res.plan, req, loan) ? res.plan : { error: \"check_failed\" };")
        && flow.includes("if (plan == null || request == null || demo) return;") && flow.includes("await seam.send(current.transactions[0]);")
        && flow.includes("HUBBLE_DEMO_APPROVE_DISABLED") && /import \{ Buffer \} from "buffer";/.test(seam) && !/signTransaction|Keypair/.test(strip(flow + modal)), "flow");
    add("HRW-4: an aged plan is renewed and shown before anything is sent; Try Again prepares a fresh one",
      /if \(Date\.now\(\) > Date\.parse\(current\.expiresAt\)\) \{\s*setPhase\(\{ kind: "refreshing" \}\);/.test(flow) && flow.includes("const retry = async () => {"), "renew");
    add("HRW-4: every ending is there — completed, declined, not sent, didn't go through, expired, still confirming — and every refusal has its words",
      ["\"done\"", "\"declined\"", "\"send_failed\"", "\"chain_failed\"", "\"expired\"", "\"pending\""].every((k) => flow.includes(`kind: ${k}`))
        && (["disabled", "no_position", "has_debt", "no_debt", "no_collateral", "not_enough_funds", "conversion_unavailable", "conversion_capacity", "paused", "too_many_tokens", "simulation_failed", "unavailable", "check_failed"] as const)
          .every((k) => HUBBLE_PLAN_NOTICE[k].heading.length > 0 && HUBBLE_PLAN_NOTICE[k].body.length > 0), "endings");
    add("HRW-4: disable, don't hide — the first screen's action stays, greyed, with the reason beside it; Close (the exit card's action) uses the same dialog and flow",
      modal.includes("review-modal__primary-action--disabled\" aria-disabled=\"true\" aria-describedby={noteId}") && modal.includes("HUBBLE_NOT_ENOUGH_FUNDS")
        && modal.includes("action === \"close\" ? maxRaw") && flow.includes("export function useHubbleFlow(row: HubbleFlowRow, action: HubbleAction")
        && flow.includes("export function HubbleSteps("), "dialog");
    /* AMENDED 2026-12-15: the simulation-refusal body is now only the likely cause (no "use Manage" line) — wording change. */
    add("HRW-4: Hubble refusing it in simulation names the likely cause (a token without a price); not enough funds says only the main USDH / USDC accounts count; a Close converting USDC shows the USDH that may be left",
      HUBBLE_PLAN_NOTICE.simulation_failed.body === "One of the loan's tokens may no longer have a price on Hubble."
        && /main USDH and USDC accounts/.test(HUBBLE_PLAN_NOTICE.not_enough_funds.body)
        && flow.includes("{leftover != null && (") && flow.includes("hubbleLeftoverText(fmtStable(leftover))"), "copy");
    add("HRW-4: no reviewer names in the user-facing Hubble components",
      !/Ashot/.test(flow + modal + seam), "names");
  }

  /* HRW-5 */
  {
    const ctx = { action: "repay" as const, notOffered: null, sinceApprovalMs: 2_400, alreadyOpened: false, alreadyReady: false };
    const path: HubblePhaseKind[] = ["amount", "preparing", "review", "awaiting", "confirming", "done"];
    const events: HubbleEvent[] = [];
    for (let i = 1; i < path.length; i++) { const e = hubbleEventForTransition(path[i - 1], path[i], ctx); if (e) events.push(e); }
    const more = [
      hubbleEventForTransition("awaiting", "declined", ctx), hubbleEventForTransition("awaiting", "send_failed", ctx),
      hubbleEventForTransition("confirming", "chain_failed", ctx), hubbleEventForTransition("confirming", "expired", ctx),
      hubbleEventForTransition("confirming", "pending", ctx), hubbleEventForTransition("preparing", "amount", { ...ctx, notOffered: "not_enough_funds" }),
      hubbleEventForTransition("preparing", "amount", ctx), hubbleEventForTransition("amount", "preparing", { ...ctx, alreadyOpened: true }),
      hubbleEventForTransition("refreshing", "review", { ...ctx, alreadyReady: true }),
    ];
    const names = events.map((e) => e.name).join(",") + "|" + more.map((e) => e?.name ?? "-").join(",");
    const all = [...events, ...more.filter((e): e is HubbleEvent => e != null)];
    const allowedKeys = new Set(["name", "action", "reason", "durationMs"]);
    const closed = all.every((e) => Object.keys(e).every((k) => allowedKeys.has(k)))
      && all.every((e) => Object.values(e).every((v) => (typeof v === "number" && v >= 0 && v < 1e7) || (typeof v === "string" && /^[a-z_]{3,30}$/.test(v))));
    add("HRW-5: the funnel by transition (opened → ready → approved → submitted → confirmed; declined / failed / expired / timeout / not offered), each once",
      names === "hubble_review_opened,hubble_plan_ready,hubble_approved,hubble_submitted,hubble_confirmed|hubble_declined,hubble_failed,hubble_failed,hubble_failed,hubble_confirm_timeout,hubble_not_offered,-,-,-", names);
    const flow = read("components/hubble/HubbleFlow.tsx");
    const evSrc = read("suggestions/hubbleExecution/hubbleEvents.ts");
    const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    add("HRW-5: a closed set of words and a duration — never an amount, a balance or an address — sent only to the host's receiver",
      closed && flow.includes("const emit = useContext(SwapFlowEventsContext);") && flow.includes("if (event && emit) emit(event);")
        && !/posthog|analytics\/analytics/i.test(strip(flow) + strip(evSrc))
        && /export type SwapFlowEvent = [^;]*\| HubbleEvent \|/.test(read("components/swapExecution/swapFlowEvents.ts")), JSON.stringify(all[4]));
  }

  /* HRW-6 */
  {
    const keys = HUBBLE_STATES.map((s) => s.key);
    // Each state's own plan, built by the pretend server: the real check passes it, or it is refused as the real server would.
    const outcomes = HUBBLE_STATES.filter((s) => s.plan === "ok" && s.action != null).map((s) => {
      const row = HUBBLE_WALKTHROUGH_ROWS.find((r) => r.id === s.rowId)!;
      const r: HubbleRequest = { actionId: `x:${s.key}`, walletPublicKey: WALLET, metadata: row.hubbleLoan!.metadata, action: s.action!,
        ...(s.action === "repay" ? { amountRaw: String(hubbleRepayMaxRaw(BigInt(row.hubbleLoan!.debtRaw))) } : {}) };
      const res = hubbleWalkthroughPlan(s, r);
      return `${s.key}:${res.ok ? (checkHubblePlan(res.plan, r, row.hubbleLoan!) ? "ok" : "check_failed") : res.error}`;
    });
    const expected = ["repay:ok", "repay-convert:ok", "repay-convert-fee:ok", "repay-short:not_enough_funds", "withdraw:ok", "close:ok", "close-short:not_enough_funds",
      "declined:ok", "not-sent:ok", "failed:ok", "expired:ok", "demo:ok"];
    add("HRW-6: the “Hubble turns it down” ending (?hubble=simulation-failed) is a Close answered 422 simulation_failed",
      stateOf("simulation-failed")?.plan === "simulation_failed" && stateOf("simulation-failed")?.action === "close", JSON.stringify(stateOf("simulation-failed")));
    add("HRW-6: every walkthrough state's plan passes the browser's real check (or is refused as the server would refuse it)",
      new Set(keys).size === keys.length && outcomes.join(",") === expected.join(","), outcomes.join(","));
    const fee = hubbleWalkthroughPlan(stateOf("repay-convert-fee"), req("repay", { amountRaw: "150000000" }));
    add("HRW-6: a converter fee is charged in USDC on top (rounded against us) and shown", fee.ok && BigInt(fee.plan.repay!.psmFeeRaw) > 0n
      && BigInt(fee.plan.repay!.usdcSpentRaw) === 100_000_000n + BigInt(fee.plan.repay!.psmFeeRaw), fee.ok ? JSON.stringify(fee.plan.repay) : fee.error);
    const page = read("pages/SwapWalkthroughPage.tsx");
    add("HRW-6: the walkthrough opens each state directly (?hubble=<key>) on the pretend Hubble seam — never the real wallet — and the rail's exit card has it too",
      page.includes("href={`?hubble=${x.key}`}") && /<HubbleSeamContext\.Provider value=\{hubbleSeam\}>[\s\S]{0,300}<PortfolioYieldStrategies/.test(page)
        && page.includes("initialHubble={hubbleState.action ? { rowId: hubbleState.rowId, action: hubbleState.action } : null}")
        && /<MeteoraWithdrawSeamContext\.Provider value=\{railMeteoraSeam\}>\s*<HubbleSeamContext\.Provider value=\{railHubbleSeam\}>/.test(page), "page");
    const gallery = read("pages/hubbleTestingFixtures.tsx");
    add("HRW-6: /testing?tab=hubble — its rows carry their loan, run on the pretend seam in Demo Mode, and its notes name the new menu",
      gallery.includes("loan: identity(facts)") && gallery.includes("<HubbleSeamContext.Provider value={hubbleWalkthroughSeam(GALLERY_STATE, positions)}>")
        && gallery.includes("More → Repay") && !gallery.includes("More → Manage opens Hubble’s app."), "gallery");
    add("HRW-6: the rows are the real reader's, each with its loan; SOL arrives unwrapped (a wrapped-SOL token withdrawn and closed)",
      loanRow.source === "hubble" && loanRow.hubbleLoan?.collateral[0].mint === WSOL_MINT && collRow.amountNote === "No debt" && loanRow.legs?.some((l) => l.mint === USDH_MINT && l.side === "debt") === true,
      JSON.stringify(loanRow.hubbleLoan));
    add("HRW-6: the Repay / Withdraw / Close wording is recorded as new, for review",
      /HUBBLE REPAY \/ WITHDRAW \/ CLOSE[\s\S]{0,700}NEW WORDING — for Ashot's review \(2026-12-15\)/.test(read("state/approvedCopy.ts")), "copy");
  }
  return checks;
}
