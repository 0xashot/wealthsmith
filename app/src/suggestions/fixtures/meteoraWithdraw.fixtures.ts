/**
 * meteoraWithdraw.fixtures — the Meteora Withdraw screens (2026-12-11).
 *   MWD-1 the amount: a percentage (Ashot), 25 / 50 / 75 / Max, any typed 0.01–100; the estimate from the row's figures
 *   MWD-2 the browser's check before the wallet: the plan asked for, the row's own tokens, the rule set again
 *   MWD-3 the server's answers mapped to what the screen says
 *   MWD-5 the Yield Strategies order: lending and vaults first, then pool positions, each by value
 *   MWD-4 wiring: one row per position with its identity; Withdraw on DLMM / DAMM v2 / DAMM v1 rows; the walkthrough on a
 *         pretend seam (never a real wallet); the wording reviewed and approved by Ashot (2026-12-14)
 *   MWD-6 AMENDED 2026-12-15 (the owner: "align Meteora to it as well" — Orca's Withdraw and row menu, approved today):
 *         the field in dollars (only Max collects the fees), the tokens-only line, the banner under the description,
 *         Manage only when Add and Withdraw are not available, and no "Out of range" chip (a Meteora row has no range)
 */
import { earningAssetsRows } from "../../components/earningAssetsRows";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { checkMeteoraRemovePlan, fetchMeteoraRemovePlan, meteoraWithdrawEstimate, meteoraWithdrawUsdInGap, meteoraWithdrawUsdRange, meteoraWithdrawUsdToBps, sanitizeWithdrawPercent, withdrawPercentToBps } from "../meteoraExecution/meteoraRemoveApi";
import type { MeteoraRemoveRequest } from "../meteoraExecution/meteoraRemoveContracts";
import { METEORA_STATES, METEORA_WALKTHROUGH_ROWS, meteoraWalkthroughSeam } from "../../pages/meteoraWalkthroughFixtures";
import { WALKTHROUGH_STAKE_WALLET } from "../../pages/stakeWalkthroughTransactions";
import { METEORA_PERCENT_CHOICES, meteoraWithdrawUsdGapText, orcaWithdrawUsdRangeText, withdrawUsdRangeText } from "../../state/approvedCopy";
import { sanitizeUsd, usdDisplay } from "../../components/withdrawUsdField";
import { manageUrlFor } from "../../components/deployTable";
import { yieldRowGroup } from "../../components/yieldPositionActions";

export async function runMeteoraWithdrawFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  /* MWD-1 */
  add("MWD-1: the quick choices are 25% / 50% / 75% / Max (= 100%)", METEORA_PERCENT_CHOICES.map((c) => `${c.label}:${c.bps}`).join(",") === "25%:2500,50%:5000,75%:7500,Max:10000", "chips");
  const typed = ["50", "12.5", "0.01", "100", "100.5", "0", "", "abc", "33.333", "1.2.3"].map((t) => `${t}→${sanitizeWithdrawPercent(t)}→${withdrawPercentToBps(sanitizeWithdrawPercent(t))}`);
  add("MWD-1: any percentage 0.01–100, two decimals at most; above 100 becomes 100; 0, empty and letters are not an amount",
    typed.join(" | ") === "50→50→5000 | 12.5→12.5→1250 | 0.01→0.01→1 | 100→100→10000 | 100.5→100→10000 | 0→0→null | →→null | abc→→null | 33.333→33.33→3333 | 1.2.3→1.23→123", typed.join(" | "));
  const dlmm = METEORA_WALKTHROUGH_ROWS[0];
  const half = meteoraWithdrawEstimate(dlmm, 5_000);
  const all = meteoraWithdrawEstimate(dlmm, 10_000);
  add("MWD-1: the estimate — half of each token at 50%; at Max the unclaimed fees come along; dollars from the row's own value",
    half.legs[0].uiAmount === 2.1 && half.legs[1].uiAmount === 305 && half.valueUsd === 620
      && Math.abs(all.legs[0].uiAmount - 4.231) < 1e-9 && Math.abs(all.legs[1].uiAmount - 617.94) < 1e-9 && Math.abs((all.valueUsd ?? 0) - 1252.59) < 1e-6, JSON.stringify({ half, all }));

  /* MWD-2 */
  const okState = METEORA_STATES.find((s) => s.key === "withdraw")!;
  const lp = dlmm.lpPosition!;
  const req: MeteoraRemoveRequest = { actionId: "a", walletPublicKey: WALKTHROUGH_STAKE_WALLET, poolType: lp.poolType, position: lp.position, bps: 10_000 };
  const res = await meteoraWalkthroughSeam(okState).fetchPlan(req);
  const plan = res.ok ? res.plan : null;
  const mints = (dlmm.legs ?? []).map((l) => l.mint);
  add("MWD-2: a plan for what was asked, about the row's tokens, passing the rule set — accepted", plan != null && checkMeteoraRemovePlan(plan, req, mints), res.ok ? "ok" : res.error);
  if (plan) {
    const refused: Array<[string, boolean]> = [
      ["for another wallet", checkMeteoraRemovePlan(plan, { ...req, walletPublicKey: lp.pool }, mints)],
      ["for another position", checkMeteoraRemovePlan(plan, { ...req, position: lp.pool }, mints)],
      ["for another percentage", checkMeteoraRemovePlan(plan, { ...req, bps: 5_000 }, mints)],
      ["about other tokens than the row's", checkMeteoraRemovePlan(plan, req, [mints[0], lp.pool])],
      ["whose transactions do not pass the rules", checkMeteoraRemovePlan({ ...plan, transactions: [plan.transactions[0].slice(0, -8) + "AAAAAAAA"] }, req, mints)],
      ["that says it closes when its transactions do not (or the other way round)", checkMeteoraRemovePlan({ ...plan, closes: false }, req, mints)],
      ["paying a token the row does not hold", checkMeteoraRemovePlan({ ...plan, receive: [...plan.receive, { mint: lp.pool, raw: "1", decimals: 0, priceUsd: null }] }, req, mints)],
    ];
    for (const [label, accepted] of refused) add(`MWD-2: refused before the wallet — a plan ${label}`, accepted === false, String(accepted));
  }

  /* MWD-3 */
  const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  const mapped = await Promise.all([
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(503, { error: "execution_disabled" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(503, { error: "unavailable" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(422, { error: "no_position" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(422, { error: "locked" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(422, { error: "too_many_transactions" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(400, { error: "destination_not_selectable" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: answer(200, { planId: "x" }), apiBase: "" }),
    fetchMeteoraRemovePlan(req, { fetchImpl: (async () => { throw new Error("down"); }) as unknown as typeof fetch, apiBase: "" }),
  ]);
  add("MWD-3: the server's answers → switched off, unavailable, position not found, locked, too large, a refused request, a malformed plan, no server",
    mapped.map((r) => (r.ok ? "plan" : r.error)).join(",") === "disabled,unavailable,no_position,locked,too_many_transactions,rejected_request,invalid_plan,unavailable", mapped.map((r) => (r.ok ? "plan" : r.error)).join(","));
  const okFetch = await fetchMeteoraRemovePlan(req, { fetchImpl: answer(200, plan), apiBase: "" });
  add("MWD-3: a well-formed plan comes through as it was sent", okFetch.ok && okFetch.plan.planId === plan?.planId, okFetch.ok ? "plan" : okFetch.error);

  // DAMM v1 (2026-12-11): the position is the LP mint; Max closes the emptied LP account; a partial one keeps it.
  const v1 = METEORA_WALKTHROUGH_ROWS.find((r) => r.lpPosition?.poolType === "damm_v1")!;
  const v1Mints = (v1.legs ?? []).map((l) => l.mint);
  const v1Checks = await Promise.all([10_000, 2_500].map(async (bps) => {
    const r: MeteoraRemoveRequest = { actionId: "v1", walletPublicKey: WALKTHROUGH_STAKE_WALLET, poolType: "damm_v1", position: v1.lpPosition!.position, bps };
    const got = await meteoraWalkthroughSeam(METEORA_STATES.find((s) => s.key === "damm-v1")!).fetchPlan(r);
    return got.ok && checkMeteoraRemovePlan(got.plan, r, v1Mints) && got.plan.closes === (bps === 10_000) && !checkMeteoraRemovePlan(got.plan, { ...r, bps: bps === 10_000 ? 5_000 : 10_000 }, v1Mints);
  }));
  add("MWD-2: DAMM v1 — a plan for Max (closes the LP account) and for 25% (keeps it) passes the browser's check; another amount is refused",
    v1Checks.every(Boolean), JSON.stringify(v1Checks));

  /* MWD-4 */
  const dlmmReader = readFileSync(join(root, "wallet/meteoraDlmm.ts"), "utf8");
  const v2Reader = readFileSync(join(root, "wallet/meteoraDammV2.ts"), "utf8");
  add("MWD-4: one row per position, each with its identity (pool type, position, pool); a withdrawn DLMM position with unclaimed fees keeps its row",
    dlmmReader.includes("id: `meteora-dlmm-${position}`") && dlmmReader.includes('lpPosition: { poolType: "dlmm", position, pool: lbPair }')
      && dlmmReader.includes("!(feeX > 0) && !(feeY > 0)) continue;") && v2Reader.includes('lpPosition: { poolType: "damm_v2", position: o.position.toBase58(), pool: poolKey }')
      && readFileSync(join(root, "wallet/meteoraDamm.ts"), "utf8").includes('lpPosition: { poolType: "damm_v1", position: mint, pool: pool.toBase58() }'), "readers");
  const yieldTable = readFileSync(join(root, "components/PortfolioYieldStrategies.tsx"), "utf8");
  add("MWD-4: the row's More menu offers Withdraw on a DLMM / DAMM v2 / DAMM v1 row (one with its own position and two tokens), opening the Meteora modal",
    yieldTable.includes("if (p.lpPosition && (p.legs?.length ?? 0) === 2) {") && yieldTable.includes("label: METEORA_WITHDRAW_LABEL") && yieldTable.includes("<MeteoraWithdrawModal row={meteoraRow}"), "menu");
  const page = readFileSync(join(root, "pages/SwapWalkthroughPage.tsx"), "utf8");
  // The withdrawal's steps live in MeteoraWithdrawFlow (shared by the row's dialog and the exit card, 2026-12-12).
  const modal = readFileSync(join(root, "components/meteora/MeteoraWithdrawModal.tsx"), "utf8") + readFileSync(join(root, "components/meteora/MeteoraWithdrawFlow.tsx"), "utf8");
  add("MWD-4: the walkthrough's Meteora table sits inside its pretend seam (never the real wallet); the modal asks the seam, and checks every plan before the wallet",
    /<MeteoraWithdrawSeamContext\.Provider value=\{meteoraSeam\}>\s*<p className="modal__intro">[\s\S]{0,200}<PortfolioYieldStrategies/.test(page)
      && modal.includes("const seam = useMeteoraWithdrawSeam();") && modal.includes("checkMeteoraRemovePlan(res.plan, req, rowMints)"), "seam");
  const noAction = { ...dlmm, id: "meteora-x", lpPosition: undefined } as typeof dlmm;
  add("MWD-4: every Meteora row can at least open Meteora's own app (Manage) — shown when the row has no in-app action",
    manageUrlFor(dlmm) === "https://app.meteora.ag" && manageUrlFor(noAction) === "https://app.meteora.ag", String(manageUrlFor(noAction)));
  add("MWD-4: Demo Mode never reaches the wallet (Approve disabled)", modal.includes("if (plan == null || request == null || demo) return;") && modal.includes("METEORA_DEMO_APPROVE_DISABLED"), "demo");
  add("MWD-4: the Withdraw wording is recorded as reviewed and approved by Ashot (2026-12-14)", /METEORA WITHDRAW[\s\S]{0,400}Reviewed and approved by Ashot 2026-12-14/.test(readFileSync(join(root, "state/approvedCopy.ts"), "utf8")), "copy");
  /* MWD-6 — AMENDED 2026-12-15 (the owner: "align Meteora to it as well"). */
  {
    const range = meteoraWithdrawUsdRange(dlmm);
    const r = range!;
    const back = (b: number) => meteoraWithdrawUsdToBps(Math.round(meteoraWithdrawEstimate(dlmm, b).valueUsd! * 100) / 100, r);
    add("MWD-6: the dollar range by Meteora's own rule — the smallest is one basis point of the position (no fees: only Max collects them), the largest is Max (position + fees, $1,252.59)",
      range != null && r.maxUsd === 1252.59 && r.minUsd === 0.13 && r.positionUsd === 1240 && Math.abs(r.feesUsd - 12.59) < 1e-9, JSON.stringify(range));
    // AMENDED 2026-12-15 (verification): an amount between the largest partial withdrawal and Max is REFUSED with its
    // own message (it was moved to the nearer of the two, so the field showed a figure that was not withdrawn).
    add("MWD-6: a dollar amount maps to the share — Max to 10,000; 25/50/75% give their own share back from their dollar value; up to the largest partial withdrawal ($1,239.87) the share; between it and Max refused (its own message); outside the range, none",
      meteoraWithdrawUsdToBps(r.maxUsd, r) === 10_000 && back(2_500) === 2_500 && back(5_000) === 5_000 && back(7_500) === 7_500
        && r.partialMaxUsd === 1239.87 && meteoraWithdrawUsdToBps(1239.87, r) === 9_999 && meteoraWithdrawUsdToBps(1240, r) === null && meteoraWithdrawUsdToBps(1252.58, r) === null
        && meteoraWithdrawUsdInGap(1240, r) && meteoraWithdrawUsdInGap(1252.58, r) && !meteoraWithdrawUsdInGap(1252.59, r) && !meteoraWithdrawUsdInGap(1239.87, r)
        && meteoraWithdrawUsdGapText("$1,239.87", "$1,252.59") === "Enter up to $1,239.87, or use Max to withdraw everything with its unclaimed fees ($1,252.59)."
        && meteoraWithdrawUsdRange({ ...dlmm, valueUsd: 0.003, feesEarned: undefined }) === null
        && meteoraWithdrawUsdToBps(620, r) === 5_000
        && meteoraWithdrawUsdToBps(r.minUsd, r) === 1 && meteoraWithdrawUsdToBps(r.minUsd - 0.01, r) === null && meteoraWithdrawUsdToBps(r.maxUsd + 0.01, r) === null
        && meteoraWithdrawUsdToBps(Number.NaN, r) === null, [back(2_500), back(5_000), back(7_500), meteoraWithdrawUsdToBps(1240, r)].join(","));
    add("MWD-6: a row with no dollar value, or with unpriced fees, has no range (the field falls back to the percentage)",
      meteoraWithdrawUsdRange({ ...dlmm, valueUsd: null }) === null && meteoraWithdrawUsdRange({ ...dlmm, feesEarned: { ...dlmm.feesEarned!, valueUsd: null } }) === null
        && meteoraWithdrawUsdRange({ ...dlmm, feesEarned: undefined })?.maxUsd === 1240, "fallback");
    add("MWD-6: the out-of-range message is Orca's approved wording, under a venue-neutral name (Orca's name kept as an alias)",
      withdrawUsdRangeText("$0.13", "$1,252.59") === "Enter an amount from $0.13 to $1,252.59." && orcaWithdrawUsdRangeText === withdrawUsdRangeText
        && sanitizeUsd("$1,252.599") === "1252.59" && usdDisplay("1252.59") === "$1,252.59", "copy");
    const wm = readFileSync(join(root, "components/meteora/MeteoraWithdrawModal.tsx"), "utf8");
    add("MWD-6: the dialog shows dollars in the field; the quick buttons fill the dollar value of their share and keep that share; a typed amount maps through meteoraWithdrawUsdToBps; the error says the range; the percentage stays as the fallback",
      wm.includes("value={usdDisplay(text)}") && wm.includes("setText(usdOf(c.bps)); setChosenBps(c.bps);") && wm.includes("meteoraWithdrawUsdToBps(usdTyped, usdRange)")
        && wm.includes("withdrawUsdRangeText(usdCents(usdRange.minUsd), usdCents(usdRange.maxUsd))") && wm.includes("meteoraWithdrawUsdGapText(usdCents(usdRange.partialMaxUsd), usdCents(usdRange.maxUsd))") && wm.includes("onChange={(e) => { setText(sanitizeWithdrawPercent(e.target.value)); setNotice(null); }}")
        && wm.includes("const usdRange = useMemo(() => meteoraWithdrawUsdRange(row), [row]);"), "field");
    add("MWD-6: the line under the field lists the tokens only — no “≈ $…”",
      wm.includes('<p className="goal-field__helper">{meteoraEstimateText(estimateTokens)}</p>') && !wm.includes("≈"), "line");
    add("MWD-6: the banner (Position not found, the refusals) sits right under the description, and only there",
      /meteoraWithdrawDescription\(pair\)\}<\/p>[\s\S]{0,300}\{notice && <InfoBanner/.test(wm) && (wm.match(/<InfoBanner/g) ?? []).length === 1, "banner");
    const card = readFileSync(join(root, "components/EarningAssetsCard.tsx"), "utf8");
    const branch = yieldTable.slice(yieldTable.indexOf("if (p.lpPosition && (p.legs?.length ?? 0) === 2) {"), yieldTable.indexOf("if (isJupiterLendRow(p) && !demo) {"));
    add("MWD-6: the row menu — Add and Withdraw alone (DAMM v1: Withdraw alone), never greyed, so no Manage; a Meteora row without its position gets no in-app action and keeps Manage",
      branch.length > 0 && !/disabled/.test(branch) && branch.includes("return [withdraw];") && branch.includes("}, withdraw];")
        && yieldTable.includes("const keepsExternalLink = (p: WalletPosition) => isHubbleRow(p) || (isOrcaRow(p) && orcaActionBlockedReason(p.orcaPosition) != null);")
        && card.includes("if (inAppActions.length > 0 && manageUrl && keepExternalLink?.(p)) {") && card.includes(": manageUrl && !nothingWhileInState"), "menu");
    add("MWD-6: no “Out of range” chip on a Meteora row — its row carries no range reading (lpPosition is pool type, position, pool), so none is added",
      /rowStatus=\{\(p\) => \(isOrcaRow\(p\) && p\.orcaPosition\.range !== "in"/.test(yieldTable) && Object.keys(dlmm.lpPosition ?? {}).sort().join(",") === "pool,poolType,position", "chip");
  }

  /* MWD-5 */
  {
    const row = (id: string, valueUsd: number): { id: string; valueUsd: number; legs?: unknown[] } => ({ id, valueUsd });
    const lending = row("kamino-usdc-lending", 15_526), vault = row("kamino-vault-x", 2), jup = row("jupiter-lend-usdc", 30);
    const pools = METEORA_WALKTHROUGH_ROWS.map((r, i) => ({ ...r, valueUsd: [4, 900, 50][i] }));
    // The card's own order (components/earningAssetsRows.ts, where it moved on 2026-12-30), not a copy of it.
    const order = earningAssetsRows([pools[0], vault, pools[1], lending, jup, pools[2]] as never, [], yieldRowGroup as never).rows.map((r) => r.valueUsd);
    const card = readFileSync(join(root, "components/EarningAssetsCard.tsx"), "utf8");
    const table = readFileSync(join(root, "components/PortfolioYieldStrategies.tsx"), "utf8");
    add("MWD-5: Kamino, Jupiter Lend and vault rows come first, then Meteora (and any two-token pool) rows — each group by value (Ashot, 2026-12-12)",
      order.join(",") === "15526,30,2,900,50,4" && yieldRowGroup({ legs: [1, 2] }) === 1 && yieldRowGroup({}) === 0
        && card.includes("earningAssetsRows(positions, leftOut, (p) => rowGroup?.(p) ?? 0)") && /group\(a\) - group\(b\) \|\| \(b\.valueUsd/.test(readFileSync(join(root, "components/earningAssetsRows.ts"), "utf8")) && /rowGroup=\{yieldRowGroup\}/.test(table), order.join(","));
  }
  return checks;
}
