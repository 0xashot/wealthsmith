/**
 * meteoraAdd.fixtures — Meteora Add (2026-12-12).
 *   MAD-1 the decisions: even shape across the range, spare funds only, label "Add", Withdraw's switch; DAMM v1 has none
 *   MAD-2 the rule set (meteoraAddVerification) on plans in the SDKs' own shapes: passes; refuses more than planned, the
 *         wrong range or shape, a bin array created, transfer-hook accounts, wrapping more SOL than planned, another
 *         program, a second add, another signer
 *   MAD-3 spare funds: SOL less the 0.1 reserve, USDC above the Safety Buffer (none when it can't be sized), any other
 *         token its balance; the amount fields
 *   MAD-4 the server: the shared switch, the caller never names an account, over the limit refused, a quote within the
 *         limits, a plan whose simulation took more than planned is not offered; what went in = the reserves' gain
 *   MAD-5 the browser's checks before the wallet, the screens' wiring, the walkthrough on its pretend seam
 *   MAD-6 AMENDED 2026-12-15 (the owner: "align Meteora to it as well" — Orca's Add, approved today): banners under the
 *         description, Add spinning while the other amount updates, "No … to spare" derived (no click clears it, all
 *         disabled), the out-of-range reason as a tooltip on the greyed field with its quick buttons disabled, not hidden
 */
import { Buffer } from "buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { METEORA_EXECUTION_DECISION, meteoraActionAllowed } from "../meteoraExecutionDecision";
import { DLMM_SPOT_STRATEGY, METEORA_ADD_IX, verifyMeteoraAddPlan } from "../meteoraExecution/meteoraAddVerification";
import { checkMeteoraAddPlan, checkMeteoraAddQuote, meteoraAddLimits, parseTokenInput, rawToDisplayInput, rawToInput } from "../meteoraExecution/meteoraAddApi";
import type { MeteoraAddPlan, MeteoraAddQuote, MeteoraAddRequest } from "../meteoraExecution/meteoraAddContracts";
import { createMeteoraAddHandler, type MeteoraAddBuildAnswer, type MeteoraAddSimulation } from "../../server/meteoraExecution/meteoraAddHandler";
import { METEORA_STATES, METEORA_WALKTHROUGH_ROWS, METEORA_WALKTHROUGH_WALLET, meteoraWalkthroughSeam } from "../../pages/meteoraWalkthroughFixtures";
import { WALKTHROUGH_STAKE_WALLET } from "../../pages/stakeWalkthroughTransactions";
import { METEORA_PROGRAMS, walletTokenAccount } from "../meteoraExecution/meteoraRemoveVerification";
import type { WalletPosition } from "../../wallet/walletPosition";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const [DLMM_ROW, V2_ROW, V1_ROW] = METEORA_WALKTHROUGH_ROWS;
const addState = METEORA_STATES.find((s) => s.key === "add")!;
const W = WALKTHROUGH_STAKE_WALLET;
const LIMITS = { a: "2900000000", b: "500000000" };
const reqFor = (row: WalletPosition, mode: "quote" | "plan", input: MeteoraAddRequest["input"]): MeteoraAddRequest =>
  ({ actionId: "t", walletPublicKey: W, poolType: row.lpPosition!.poolType === "damm_v2" ? "damm_v2" : "dlmm", position: row.lpPosition!.position, mode, input, limits: LIMITS });

/** Decode → change one instruction → re-encode (the same wallet, the same blockhash). */
function edit(b64: string, change: (ixs: TransactionInstruction[]) => TransactionInstruction[]): string {
  const tx = VersionedTransaction.deserialize(Buffer.from(b64, "base64"));
  const msg = TransactionMessage.decompile(tx.message);
  const ixs = change(msg.instructions.map((ix) => new TransactionInstruction({ programId: ix.programId, keys: ix.keys.map((k) => ({ ...k })), data: Buffer.from(ix.data) })));
  return Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: msg.payerKey, recentBlockhash: msg.recentBlockhash, instructions: ixs }).compileToV0Message()).serialize()).toString("base64");
}
const isProgram = (ix: TransactionInstruction, p: string) => ix.programId.toBase58() === p;

export async function runMeteoraAddFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const seam = meteoraWalkthroughSeam(addState);
  const planOf = async (row: WalletPosition, input: MeteoraAddRequest["input"]) => {
    const res = await seam.fetchAdd(reqFor(row, "plan", input));
    return res.ok && "plan" in res ? res.plan : null;
  };

  /* MAD-1 */
  const a = METEORA_EXECUTION_DECISION.add;
  add("MAD-1: the decisions are recorded — even shape (Spot), spare funds only, \"Add\", Withdraw's switch (Ashot, 2026-12-12)",
    a.dlmmShape === "spot" && a.limits === "spare_funds_only" && a.label === "Add" && a.switch === "METEORA_EXECUTION_ENABLED" && DLMM_SPOT_STRATEGY === 6
      && /ADD DETAILS \(Ashot, 2026-12-12\)/.test(readFileSync(join(root, "suggestions/meteoraExecutionDecision.ts"), "utf8")), JSON.stringify(a));
  add("MAD-1: DLMM and DAMM v2 may add; DAMM v1 may not", meteoraActionAllowed("dlmm", "add") && meteoraActionAllowed("damm_v2", "add") && !meteoraActionAllowed("damm_v1", "add"), "actions");

  /* MAD-2 */
  const dlmm = await planOf(DLMM_ROW, { side: "a", raw: "500000000" });
  const v2 = await planOf(V2_ROW, { max: true });
  add("MAD-2: a DLMM add and a DAMM v2 add in the SDKs' own shapes pass the rule set",
    dlmm != null && v2 != null && verifyMeteoraAddPlan(dlmm.transactions, dlmm.expectation).ok && verifyMeteoraAddPlan(v2.transactions, v2.expectation).ok, String(dlmm != null && v2 != null));
  const refused = (b64: string, e = dlmm!.expectation) => { const r = verifyMeteoraAddPlan([b64], e); return r.ok ? "passed" : `${r.reason}:${r.detail ?? ""}`; };
  const dlmmAdd = (f: (ix: TransactionInstruction) => void) => edit(dlmm!.transactions[0], (ixs) => ixs.map((ix) => { if (isProgram(ix, METEORA_PROGRAMS.dlmm)) f(ix); return ix; }));
  const cases: Record<string, string> = {
    "more USDC than planned": refused(dlmm!.transactions[0], { ...dlmm!.expectation, maxB: String(BigInt(dlmm!.expectation.maxB) - 1n) }),
    "outside the range": refused(dlmmAdd((ix) => { ix.data.writeInt32LE(-11, 32); })),
    "another shape (Curve)": refused(dlmmAdd((ix) => { ix.data[40] = 7; })),
    "transfer-hook accounts": refused(dlmmAdd((ix) => { ix.data[110] = 1; })),
    "another pool": refused(dlmmAdd((ix) => { ix.keys[1] = { ...ix.keys[1], pubkey: new PublicKey(USDC) }; })),
    "tokens from someone else's account": refused(dlmmAdd((ix) => { ix.keys[4] = { ...ix.keys[4], pubkey: new PublicKey(USDC) }; })),
    "a bin array missing": refused(dlmmAdd((ix) => { ix.keys.pop(); })),
    "creating a bin array": refused(edit(dlmm!.transactions[0], (ixs) => [new TransactionInstruction({ programId: new PublicKey(METEORA_PROGRAMS.dlmm), keys: [], data: Buffer.from("235613b94ed44bd30000000000000000", "hex") }), ...ixs])),
    "wrapping more SOL than planned": refused(edit(dlmm!.transactions[0], (ixs) => ixs.map((ix) => { if (isProgram(ix, "11111111111111111111111111111111")) ix.data.writeBigUInt64LE(BigInt(dlmm!.expectation.maxA) + 1n, 4); return ix; }))),
    "a second add": refused(edit(dlmm!.transactions[0], (ixs) => [...ixs, ...ixs.filter((ix) => isProgram(ix, METEORA_PROGRAMS.dlmm))])),
    "another program": refused(edit(dlmm!.transactions[0], (ixs) => [...ixs, new TransactionInstruction({ programId: new PublicKey(METEORA_PROGRAMS.damm_v1), keys: [], data: Buffer.alloc(8) })])),
    "DAMM v2: more SOL than planned": refused(v2!.transactions[0], { ...v2!.expectation, maxA: String(BigInt(v2!.expectation.maxA) - 1n) }),
  };
  add("MAD-2: refused — more than planned, outside the range, another shape, transfer-hook accounts, another pool or account, a missing or new bin array, extra wrapped SOL, a second add, another program",
    Object.values(cases).every((v) => v !== "passed") && METEORA_ADD_IX.dlmm.addLiquidityByStrategy2 === "03dd95da6f8d76d5" && METEORA_ADD_IX.damm_v2.addLiquidity === "b59d59438fb63448", JSON.stringify(cases));

  /* MAD-3 */
  const wallet = METEORA_WALKTHROUGH_WALLET;
  const l = meteoraAddLimits([SOL, USDC], wallet, "500000000");
  add("MAD-3: spare funds — 3 SOL less the 0.1 reserve = 2.9; 900 USDC of which 500 above the Safety Buffer = 500",
    l.a === "2900000000" && l.b === "500000000", JSON.stringify(l));
  add("MAD-3: a Safety Buffer that can't be sized leaves no USDC spare; above-buffer can't exceed what's held",
    meteoraAddLimits([SOL, USDC], wallet, null).b === "0" && meteoraAddLimits([SOL, USDC], wallet, "5000000000").b === "900000000", "buffer");
  const other = [{ id: "x", source: "wallet", type: "token", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount: "1234000", decimals: 6, detection: "direct_wallet_balance" }] as unknown as WalletPosition[];
  add("MAD-3: any other token: its wallet balance", meteoraAddLimits(["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", USDC], other, null).a === "1234000", "other");
  add("MAD-3: the fields — \"0.5\" SOL → 500,000,000; too many decimals, 0 and letters are not amounts; raw → text",
    parseTokenInput("0.5", 9) === 500_000_000n && parseTokenInput("1.1234567", 6) === null && parseTokenInput("0", 6) === null && parseTokenInput("abc", 6) === null
      && rawToInput("72619047", 6) === "72.619047" && rawToInput("2900000000", 9) === "2.9" && rawToInput("0", 6) === "0", "fields");

  add("MAD-3: what a field shows is rounded DOWN — cents for USDC, 4 decimals for SOL (\"0.724999999\" → \"0.7249\"); Ashot, 2026-12-12",
    rawToDisplayInput("724999999", 9, SOL) === "0.7249" && rawToDisplayInput("105297619", 6, USDC) === "105.29" && rawToDisplayInput("2900000000", 9, SOL) === "2.9", "display");
  const modalSrc = readFileSync(join(root, "components/meteora/MeteoraAddModal.tsx"), "utf8");
  add("MAD-3: 25% / 50% / 75% / Max in each field that can take tokens; a field's percentage leads with ITS token (USDC's 25% = a quarter of the USDC side)",
    modalSrc.includes("const pickPct = (i: 0 | 1, pct: number)") && modalSrc.includes('const side: "a" | "b" = i === 0 ? "a" : "b";') && modalSrc.includes("onClick={() => pickPct(i, c.pct)}")
      && readFileSync(join(root, "state/approvedCopy.ts"), "utf8").includes('[{ label: "25%", pct: 25 }, { label: "50%", pct: 50 }, { label: "75%", pct: 75 }]'), "chips");

  /* MAD-4 */
  const ON = (k: string) => (k === "METEORA_EXECUTION_ENABLED" ? "true" : undefined);
  const OFF = () => undefined;
  const okBuild = async (r: MeteoraAddRequest): Promise<MeteoraAddBuildAnswer> => {
    const p = (await planOf(DLMM_ROW, r.input))!;
    return { ok: true, quote: p, expectation: p.expectation, transactions: [VersionedTransaction.deserialize(Buffer.from(p.transactions[0], "base64"))] };
  };
  const sim = (inA: bigint, inB: bigint, lamports = -(inA + 5000n)): (() => Promise<MeteoraAddSimulation>) => async () =>
    ({ ok: true, lamportsDelta: lamports, tokenDelta: new Map([[SOL, 0n], [USDC, -inB]]), reserveDelta: { a: inA, b: inB } });
  const handler = (o: { env?: (k: string) => string | undefined; simulate?: () => Promise<MeteoraAddSimulation>; quote?: (r: MeteoraAddRequest) => Promise<{ ok: true; quote: MeteoraAddQuote } | { ok: false; error: "over_limit" }> } = {}) =>
    createMeteoraAddHandler({ env: o.env ?? ON, build: okBuild, simulate: o.simulate ?? sim(500_000_000n, 72_619_047n), quote: o.quote ?? (async (r) => { const res = await seam.fetchAdd({ ...r, mode: "quote" }); return res.ok && "quote" in res ? { ok: true, quote: res.quote } : { ok: false, error: "over_limit" }; }), now: () => 1_000_000, planId: () => "p" });
  const body = (r: MeteoraAddRequest, extra: Record<string, unknown> = {}) => ({ method: "POST", body: { ...r, ...extra } });
  const typed = reqFor(DLMM_ROW, "plan", { side: "a", raw: "500000000" });
  const off = await handler({ env: OFF })(body(typed));
  const named = await handler()(body(typed, { reserveX: USDC }));
  add("MAD-4: Withdraw's switch — off answers 503 execution_disabled; naming an account is refused (400 destination_not_selectable)",
    off.status === 503 && (off.body as { error: string }).error === "execution_disabled" && named.status === 400 && (named.body as { error: string }).error === "destination_not_selectable", `${off.status} / ${named.status}`);
  const plan = await handler()(body(typed));
  const p = plan.body as MeteoraAddPlan;
  add("MAD-4: a plan — what went in is what the pool's reserves gained (here 0.5 SOL + 72.619047 USDC); the fee; within the limits",
    plan.status === 200 && p.spend.map((s) => s.raw).join(",") === "500000000,72619047" && p.networkFeeLamports === "5000" && p.amountA === "500000000", JSON.stringify(p.spend ?? plan.body));
  const greedy = await handler({ simulate: sim(500_000_001n, 72_619_047n) })(body(typed));
  const giving = await handler({ simulate: async () => ({ ok: true, lamportsDelta: -500_005_000n, tokenDelta: new Map([[SOL, 0n], [USDC, 1n]]), reserveDelta: { a: 500_000_000n, b: 72_619_047n } }) })(body(typed));
  add("MAD-4: not offered when the simulation took more than planned from the pool's side, or a token ARRIVED in the wallet",
    greedy.status === 503 && giving.status === 503, `${greedy.status} / ${giving.status}`);
  const quote = await handler()(body(reqFor(DLMM_ROW, "quote", { max: true })));
  const over = await handler()(body(reqFor(DLMM_ROW, "quote", { side: "b", raw: "600000000" })));
  add("MAD-4: a quote: Max = the most within both limits (2.9 SOL → 421.19 USDC); over the limit → 422 over_limit",
    quote.status === 200 && (quote.body as MeteoraAddQuote).amountA === "2900000000" && (quote.body as MeteoraAddQuote).amountB === "421190476" && over.status === 422, `${JSON.stringify(quote.body)} / ${over.status}`);

  /* MAD-5 */
  const mints = [SOL, USDC] as const;
  const okReq = reqFor(DLMM_ROW, "plan", { side: "a", raw: "500000000" });
  add("MAD-5: the browser's check before the wallet — this plan passes; asked for another amount, limit, position or token, it doesn't",
    dlmm != null && checkMeteoraAddPlan(dlmm, okReq, mints) && !checkMeteoraAddPlan(dlmm, { ...okReq, input: { side: "a", raw: "400000000" } }, mints)
      && !checkMeteoraAddPlan(dlmm, { ...okReq, limits: { a: "100000000", b: LIMITS.b } }, mints) && !checkMeteoraAddPlan(dlmm, { ...okReq, position: V2_ROW.lpPosition!.position }, mints)
      && !checkMeteoraAddPlan(dlmm, okReq, [USDC, SOL]) && checkMeteoraAddQuote(dlmm, okReq, mints), "browser");
  const table = readFileSync(join(root, "components/PortfolioYieldStrategies.tsx"), "utf8");
  const modal = readFileSync(join(root, "components/meteora/MeteoraAddModal.tsx"), "utf8");
  const page = readFileSync(join(root, "pages/SwapWalkthroughPage.tsx"), "utf8");
  add("MAD-5: Add sits beside Withdraw in a DLMM / DAMM v2 row's menu, never on a DAMM v1 row; the dialog checks every plan before the wallet",
    table.includes('if (p.lpPosition.poolType === "damm_v1") return [withdraw];') && table.includes("label: METEORA_ADD_LABEL") && table.includes("<MeteoraAddModal row={meteoraAddRow} walletPositions={walletPositions}")
      && modal.includes("checkMeteoraAddPlan(res.plan, req, mints)") && modal.includes("if (plan == null || request == null || demo) return;") && V1_ROW.lpPosition?.poolType === "damm_v1", "wiring");
  add("MAD-5: the walkthrough's Add runs on its pretend seam, with its own wallet (2.9 SOL / 500 USDC spare) — never a real wallet",
    /<MeteoraWithdrawSeamContext\.Provider value=\{meteoraSeam\}>[\s\S]{0,600}walletPositions=\{METEORA_WALKTHROUGH_WALLET\}/.test(page) && METEORA_STATES.filter((s) => s.add != null).length >= 6, "walkthrough");
  const server = readFileSync(join(root, "server/swapExecution/executionServer.ts"), "utf8");
  add("MAD-5: the local server mounts /api/meteora-add; the dev proxy forwards it; the wording is recorded as approved by Ashot (2026-12-14)",
    server.includes('req.url?.startsWith("/api/meteora-add")') && readFileSync(join(process.cwd(), "vite.config.ts"), "utf8").includes('"/api/meteora-add"')
      && /METEORA ADD \(2026-12-12\) — wording Reviewed and approved by Ashot 2026-12-14/.test(readFileSync(join(root, "state/approvedCopy.ts"), "utf8")) && walletTokenAccount(W, USDC, TOKEN) != null, "mounted");
  /* MAD-6 — AMENDED 2026-12-15 (the owner: "align Meteora to it as well"). */
  {
    const css = readFileSync(join(root, "styles/dashboard.css"), "utf8");
    const orca = readFileSync(join(root, "components/orca/OrcaAddModal.tsx"), "utf8");
    add("MAD-6: every banner — No … to spare, The price moved, the refusals — sits right under the description, never under the fields",
      /meteoraAddDescription\(pair\)\}<\/p>[\s\S]{0,500}\{shownNotice && <InfoBanner title=\{shownNotice\.heading\}/.test(modal) && (modal.match(/<InfoBanner title=\{(shownNotice|notice)\./g) ?? []).length === 1, "banners");
    add("MAD-6: while the other amount is being updated, Add shows its loading state (spinner); the “Updating amount” line under the fields is gone",
      modal.includes("{preparing || quoting ? (") && modal.includes("{preparing ? METEORA_PREPARING : METEORA_ADD_QUOTING}")
        && !modal.includes('quoting ? <p className="goal-field__helper">{METEORA_ADD_QUOTING}</p>') && !/\(fieldError \|\| quoting \|\|/.test(modal), "quoting");
    add("MAD-6: nothing to spare — the banner is derived from the Max quote (no click can clear it); every field and quick button is disabled, and Add is never ready",
      modal.includes('const nothingSpare = shape != null && shape.maxA === "0" && shape.maxB === "0";') && modal.includes("const shownNotice = notice ?? nothingSpareNotice;")
        && !/setNotice\(meteoraAddNothingSpare/.test(modal) && modal.includes("const disabled = shape == null || preparing || !takes(i) || nothingSpare;")
        && modal.includes("fieldError == null && !nothingSpare;"), "no spare");
    add("MAD-6: price outside the range — no paragraph on the amount screen; the reason is a tooltip on the greyed field of the token that cannot go in (hover, or keyboard focus), as Orca's",
      !modal.includes('<p className="modal__intro">{meteoraAddOneSide(') && modal.includes('role="tooltip" id={tipId}>{meteoraAddOneSide(oneSideSymbol!)}</span>')
        && modal.includes('tabIndex: 0, "aria-describedby": tipId') && modal.includes("swap-confirm__approve-wrap lp-add__not-taken") && orca.includes("swap-confirm__approve-wrap lp-add__not-taken")
        && css.includes(".lend-amount__control.lp-add__not-taken {") && css.includes(".lend-amount__control.lp-add__not-taken:focus-visible {") && !/\.orca-add__not-taken \{/.test(css)
        && modal.includes("<span className=\"goal-field__helper\">{ORCA_ADD_FIELD_NOT_TAKEN}</span>"), "tooltip");
    add("MAD-6: disable, don't hide — 25% / 50% / 75% / Max stay on the token that cannot go in, disabled with its field, never pressed",
      !/\{takes\(i\) && \(\s*<span className="lend-amount__quick"/.test(modal) && (modal.match(/className="lend-amount__max"[^>]*disabled=\{disabled\}/g) ?? []).length === 2
        && modal.includes('aria-pressed={takes(i) && pickedPct === c.pct && lead === (i === 0 ? "a" : "b")}') && modal.includes('aria-pressed={takes(i) && lead === "max"}'), "quick amounts");
    add("MAD-6: the review is unchanged — what goes in, the range unchanged, the network fee",
      modal.includes("{METEORA_ADD_RANGE_LABEL}") && modal.includes("{spendCards(plan).map((c) => (") && modal.includes("{LEND_NETWORK_FEE_LABEL}"), "review");
  }
  return checks;
}
