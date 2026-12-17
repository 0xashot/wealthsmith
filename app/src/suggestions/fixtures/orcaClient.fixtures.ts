/**
 * orcaClient.fixtures — the Orca lane's BROWSER half (2026-12-15, orcaExecutionDecision): the client, the row, the two
 * dialogs, analytics and the walkthrough.
 *   ORC-1 fetchOrcaWithdraw / fetchOrcaAdd: the request names only the position, the action, the wallet and the share
 *         (or one amount and the limits); the server's answers map to our own keys (switch off → disabled; the 422
 *         reasons kept, over_limit with its side; anything else → unavailable / rejected)
 *   ORC-2 checkOrcaPlan, BEFORE the wallet is asked: a plan for what was asked passes (withdraw part / all / with a
 *         reward / out of range; add in range / one-sided); another wallet, position, share or row, a locked row, more
 *         liquidity than the share, missing floors, rewards on a partial, a foreign token, caps above the limits or
 *         not the instruction's, foreign bytes → refused
 *         AMENDED 2026-12-15 (review findings 1, 3, 4): floors worth less than 97% of the browser's own estimate, and an
 *         add whose caps or liquidity are more than the browser's own math gives for the amount asked → refused. Those
 *         variants REBUILD the transaction from the altered expectation (orcaPlanInstructions), so the bytes agree
 *         with it and only the rule under test can refuse.
 *   ORC-3 checkOrcaAddQuote: within the limits (the caps too), the row's own tokens, the typed amount kept
 *   ORC-4 the row: Add / Withdraw / Manage; greyed with the reason when locked or bundled; the "Out of range" chip;
 *         fees earned; the estimate under the percentage includes the fees; a Meteora dialog never opens on an Orca row
 *   ORC-5 the dialogs and the flow: checked here before the wallet, Demo Mode never reaches it, one transaction, every
 *         ending and refusal has its words, the out-of-range note is on the review, disable-don't-hide
 *   ORC-6 analytics: the funnel by transition, a closed set of words and a duration — never an amount or an address
 *   ORC-7 review surfaces: every walkthrough state opens directly on the pretend seam (?orca=<key>) and its plan passes
 *         the real check (or is refused as the server would); the wording is marked approved (AMENDED 2026-12-15: was
 *         "for review"; the "Other SOL returned" tooltip alone stays for review — it was not on screen)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Buffer } from "buffer";
import { PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import type { OrcaPositionIdentity, WalletPosition } from "../../wallet/walletPosition";
import type { OrcaAddQuote, OrcaAddRequest, OrcaExpectation, OrcaPlan, OrcaRequest, OrcaWithdrawRequest } from "../orcaExecution/orcaContracts";
import {
  ORCA_ADD_PRICE_DRIFT_BPS, ORCA_REFUSALS, ORCA_WITHDRAW_FLOOR_MIN_BPS, checkOrcaAddQuote, checkOrcaPlan, fetchOrcaAdd, fetchOrcaWithdraw, validateOrcaPlanShape, validateOrcaQuoteShape,
} from "../orcaExecution/orcaApi";
import { orcaAddQuote } from "../orcaExecution/orcaAmounts";
import { ORCA_SLIPPAGE_BPS } from "../orcaExecution/orcaContracts";
import { orcaMaxWithSlippage, orcaTickIndexToSqrtPrice } from "../../wallet/orcaMath";
import { orcaPlanInstructions } from "../orcaExecution/orcaInstructions";
import { verifyOrcaPlan } from "../orcaExecution/orcaVerification";
import { orcaEventForTransition, type OrcaEvent, type OrcaPhaseKind } from "../orcaExecution/orcaEvents";
import { orcaActionBlockedReason, orcaAddLimits, orcaWithdrawEstimate, orcaWithdrawUsdRange, orcaWithdrawUsdToBps } from "../orcaExecution/orcaRowAmounts";
import { ORCA_GROUPS, ORCA_STATES, ORCA_WALKTHROUGH_ABOVE_BUFFER_RAW, ORCA_WALKTHROUGH_ROWS, ORCA_WALKTHROUGH_WALLET, orcaWalkthroughAnswer } from "../../pages/orcaWalkthroughFixtures";
import { METEORA_STATES } from "../../pages/meteoraWalkthroughFixtures";
import { ORCA_ADD_OUT_OF_RANGE_NOTE, ORCA_BLOCKED_REASON, ORCA_OTHER_SOL_LABEL, ORCA_OTHER_SOL_TOOLTIP, ORCA_OUT_OF_RANGE_LABEL, ORCA_OUT_OF_RANGE_TOOLTIP, ORCA_PLAN_NOTICE, orcaWithdrawUsdRangeText, type OrcaNoticeKey } from "../../state/approvedCopy";

const WALLET = "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L"; // the walkthrough's pretend wallet
const OTHER = "11111111111111111111111111111112";
const OK = { plan: "ok" as const };

export async function runOrcaClientFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const read = (f: string) => readFileSync(join(root, f), "utf8");
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const [inRow, outRow, lockedRow, bundledRow] = ORCA_WALKTHROUGH_ROWS;
  const id = (r: WalletPosition) => r.orcaPosition as OrcaPositionIdentity;
  const mintsOf = (r: WalletPosition) => [id(r).tokenA.mint, id(r).tokenB.mint] as const;
  const limitsOf = (r: WalletPosition, above: string = ORCA_WALKTHROUGH_ABOVE_BUFFER_RAW) => orcaAddLimits(mintsOf(r), ORCA_WALKTHROUGH_WALLET, above);
  const wReq = (r: WalletPosition, bps: number, o: Partial<OrcaWithdrawRequest> = {}): OrcaWithdrawRequest =>
    ({ actionId: `orca-withdraw:${id(r).position}:${bps}`, walletPublicKey: WALLET, position: id(r).position, action: "withdraw", bps, ...o });
  const aReq = (r: WalletPosition, mode: "quote" | "plan", input: OrcaAddRequest["input"], o: Partial<OrcaAddRequest> = {}): OrcaAddRequest =>
    ({ actionId: `orca-add:${id(r).position}`, walletPublicKey: WALLET, position: id(r).position, action: "add", mode, input, limits: limitsOf(r), ...o });
  const planOf = (req: OrcaRequest, state: { plan: "ok"; reward?: boolean } = OK): OrcaPlan | null => {
    const res = orcaWalkthroughAnswer(state, req);
    return res.ok && "plan" in res ? res.plan : null;
  };
  const quoteOf = (req: OrcaAddRequest): OrcaAddQuote | null => {
    const res = orcaWalkthroughAnswer(OK, req);
    return res.ok && "quote" in res ? res.quote : null;
  };
  /**
   * AMENDED 2026-12-15 (review finding 4): a tampered plan whose BYTES ARE REBUILT from its altered expectation with
   * the lane's own builder — the transaction agrees with the expectation and passes the rule set, so a refusal can
   * only come from the browser's own rule under test (never from amount_mismatch).
   */
  const encode = (e: OrcaExpectation) =>
    Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(e.walletPublicKey), recentBlockhash: OTHER, instructions: orcaPlanInstructions(e) }).compileToV0Message()).serialize()).toString("base64");
  const rebuilt = (plan: OrcaPlan, e: OrcaExpectation, quote: OrcaAddQuote | null = plan.quote): OrcaPlan => ({ ...plan, quote, expectation: e, transactions: [encode(e)] });
  const withQuote = (plan: OrcaPlan, quote: OrcaAddQuote): OrcaPlan =>
    rebuilt(plan, { ...plan.expectation, liquidity: quote.liquidity, add: { maxA: quote.maxA, maxB: quote.maxB } }, quote);
  const bytesAgree = (p: OrcaPlan) => verifyOrcaPlan(p.transactions, p.expectation).ok;

  /* ORC-1 */
  {
    const sent: Array<Record<string, unknown>> = [];
    const fake = (status: number, body: unknown, throws?: Error): typeof fetch => (async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      if (throws) throw throws;
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    }) as typeof fetch;
    const w = wReq(inRow, 5_000);
    const a = aReq(inRow, "quote", { side: "a", raw: "1000000000" });
    const good = planOf(w)!;
    const okPlan = await fetchOrcaWithdraw({ ...w, extra: "x" } as OrcaWithdrawRequest, { fetchImpl: fake(200, good), apiBase: "" });
    await fetchOrcaAdd({ ...a, whirlpool: "x", tokenMaxA: "9" } as unknown as OrcaAddRequest, { fetchImpl: fake(200, quoteOf(a)), apiBase: "" });
    add("ORC-1: a withdrawal names only the position, the action, the wallet and the share; an add only those and its mode, amount and limits — never a destination or a cap",
      okPlan.ok && Object.keys(sent[0]).sort().join(",") === "action,actionId,bps,position,walletPublicKey"
        && Object.keys(sent[1]).sort().join(",") === "action,actionId,input,limits,mode,position,walletPublicKey"
        && JSON.stringify(sent[1].input) === "{\"side\":\"a\",\"raw\":\"1000000000\"}", JSON.stringify(sent.map((s) => Object.keys(s))));
    const answers = await Promise.all([
      fetchOrcaWithdraw(w, { fetchImpl: fake(503, { error: "execution_disabled" }), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(503, { error: "unavailable" }), apiBase: "" }),
      ...ORCA_REFUSALS.map((r) => fetchOrcaWithdraw(w, { fetchImpl: fake(422, { error: r }), apiBase: "" })),
      fetchOrcaWithdraw(w, { fetchImpl: fake(422, { error: "something_new" }), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(400, { error: "destination_not_selectable" }), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(500, {}), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(200, { planId: "x" }), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(200, "not json"), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(0, null, new Error("down")), apiBase: "" }),
      fetchOrcaWithdraw(w, { fetchImpl: fake(0, null, Object.assign(new Error("stop"), { name: "AbortError" })), apiBase: "" }),
    ]);
    const got = answers.map((x) => (x.ok ? "ok" : x.error)).join(",");
    const want = ["disabled", "unavailable", ...ORCA_REFUSALS, "unavailable", "rejected_request", "unavailable", "invalid_answer", "invalid_answer", "unavailable", "aborted"].join(",");
    add("ORC-1: the server's answers map to our own keys — the switch, every 422 reason kept, anything unknown unavailable, a bad shape refused", got === want, got);
    const over = await fetchOrcaAdd(a, { fetchImpl: fake(422, { error: "over_limit", side: "b" }), apiBase: "" });
    const quoteAsPlan = await fetchOrcaAdd({ ...a, mode: "plan" }, { fetchImpl: fake(200, quoteOf(a)), apiBase: "" });
    const planAsQuote = await fetchOrcaAdd(a, { fetchImpl: fake(200, { position: id(inRow).position }), apiBase: "" });
    add("ORC-1: over_limit keeps the side the server names; a quote is never taken for a plan (nor a half-shaped answer for a quote)",
      !over.ok && over.error === "over_limit" && over.side === "b" && !quoteAsPlan.ok && quoteAsPlan.error === "invalid_answer" && !planAsQuote.ok && planAsQuote.error === "invalid_answer"
        && validateOrcaPlanShape(good) && !validateOrcaPlanShape({ ...good, transactions: [good.transactions[0], good.transactions[0]] }) && !validateOrcaPlanShape({ ...good, range: "near" })
        && validateOrcaQuoteShape(quoteOf(a)) && !validateOrcaQuoteShape({ ...quoteOf(a), maxA: "-1" }), JSON.stringify(over));
  }

  /* ORC-2 */
  {
    const half = wReq(inRow, 5_000), all = wReq(inRow, 10_000), outAll = wReq(outRow, 10_000);
    const pHalf = planOf(half)!, pAll = planOf(all)!, pReward = planOf(all, { plan: "ok", reward: true })!, pOut = planOf(outAll)!;
    const addMax = aReq(inRow, "plan", { max: true }), addTyped = aReq(inRow, "plan", { side: "a", raw: "1000000000" }), addOne = aReq(outRow, "plan", { side: "a", raw: "500000000" });
    const pAdd = planOf(addMax)!, pTyped = planOf(addTyped)!, pOne = planOf(addOne)!;
    add("ORC-2: a plan for what was asked, about the row's own position, passing the rule set — accepted (withdraw 50%, Max, Max with a reward, out of range; add Max, typed, one-sided)",
      [checkOrcaPlan(pHalf, half, id(inRow)), checkOrcaPlan(pAll, all, id(inRow)), checkOrcaPlan(pReward, all, id(inRow)), checkOrcaPlan(pOut, outAll, id(outRow)),
        checkOrcaPlan(pAdd, addMax, id(inRow)), checkOrcaPlan(pTyped, addTyped, id(inRow)), checkOrcaPlan(pOne, addOne, id(outRow))].every(Boolean),
      `${pHalf != null},${pAll != null},${pReward != null},${pOut != null},${pAdd != null},${pTyped != null},${pOne != null}`);
    add("ORC-2: a partial withdrawal stays open and collects no reward; Max closes; a reward is its own line; the out-of-range position pays only SOL and its fees",
      !pHalf.closes && pHalf.expectation.withdraw?.rewards.length === 0 && pAll.closes && pReward.receive.filter((r) => r.kind === "reward").length === 1
        && pOut.expectation.withdraw?.minB === "0" && BigInt(pOut.receive[1].raw) === BigInt(pOut.fees!.b) && BigInt(pHalf.receive[0].raw) > BigInt(pHalf.fees!.a) && pHalf.fees!.a !== "0",
      JSON.stringify(pOut.receive));
    const e = pHalf.expectation;
    const noFloors = rebuilt(pHalf, { ...e, withdraw: { ...e.withdraw!, minA: "0", minB: "0" } });
    const partialReward = rebuilt(pHalf, { ...e, withdraw: { ...e.withdraw!, rewards: pReward.expectation.withdraw!.rewards } });
    const partialRewardRules = verifyOrcaPlan(partialReward.transactions, partialReward.expectation);
    const partialRewardVerdict = partialRewardRules.ok ? "ok" : JSON.stringify(partialRewardRules).includes("rewards_shape") ? "rewards_shape" : JSON.stringify(partialRewardRules);
    /* Review finding 3 (2026-12-15): the floors, valued at the row's price, are at least 97% of the browser's own estimate. */
    {
      const floors = (minA: bigint, minB: bigint) => rebuilt(pHalf, { ...e, withdraw: { ...e.withdraw!, minA: minA.toString(), minB: minB.toString() } });
      const honestA = BigInt(e.withdraw!.minA), honestB = BigInt(e.withdraw!.minB); // the estimate less 1%
      const scaled = (bps: bigint) => floors((honestA * 100n * bps) / 990_000n, (honestB * 100n * bps) / 990_000n); // bps of the ESTIMATE
      const cases: Array<[string, OrcaPlan, boolean]> = [
        ["the honest floors, rebuilt", rebuilt(pHalf, e), true],
        ["floors of one base unit and nothing", floors(1n, 0n), false],
        ["floors at 96% of the estimate", scaled(9_600n), false],
        ["floors at 98% of the estimate", scaled(9_800n), true],
        ["all of it on one token, worth 60%", floors((honestA * 12n) / 10n, 0n), false],
      ];
      add("ORC-2: a withdrawal's floors are worth at least 97% of the browser's own estimate at the row's price — the bytes rebuilt to match, so only this rule refuses",
        ORCA_WITHDRAW_FLOOR_MIN_BPS === 9_700 && cases.every(([, p, want]) => bytesAgree(p) && checkOrcaPlan(p, half, id(inRow)) === want),
        cases.map(([n, p]) => `${n}: bytes ${bytesAgree(p)}, check ${checkOrcaPlan(p, half, id(inRow))}`).join("; "));
    }
    const refusedWithdraw: Array<[string, boolean]> = [
      ["for another wallet", checkOrcaPlan(pHalf, { ...half, walletPublicKey: OTHER }, id(inRow))],
      ["for another position", checkOrcaPlan(pHalf, { ...half, position: id(outRow).position }, id(inRow))],
      ["for another share", checkOrcaPlan(pHalf, { ...half, bps: 2_500 }, id(inRow))],
      ["under another action id", checkOrcaPlan(pHalf, { ...half, actionId: "x" }, id(inRow))],
      ["about another row's position", checkOrcaPlan(pHalf, half, { ...id(outRow), position: id(inRow).position })],
      ["on another pool than the row's", checkOrcaPlan(pHalf, half, { ...id(inRow), whirlpool: OTHER })],
      ["with another range than the row's", checkOrcaPlan(pHalf, half, { ...id(inRow), tickLower: id(inRow).tickLower - 4 })],
      ["with another token program than the row's", checkOrcaPlan(pHalf, half, { ...id(inRow), tokenB: { ...id(inRow).tokenB, program: OTHER } })],
      ["with another NFT program than the row read", checkOrcaPlan(pHalf, half, { ...id(inRow), positionMintProgram: OTHER })],
      ["on a locked row", checkOrcaPlan(pHalf, half, { ...id(inRow), locked: true })],
      ["on a bundled row", checkOrcaPlan(pHalf, half, { ...id(inRow), bundled: true })],
      ["taking more liquidity than the share of the row's", checkOrcaPlan(pHalf, half, { ...id(inRow), liquidity: (BigInt(id(inRow).liquidity) - 2n).toString() })],
      /* AMENDED 2026-12-15 (review finding 4): the bytes were kept while only the expectation changed, so the rule set
         refused on amount_mismatch whether or not the floors rule existed. Now rebuilt from the altered expectation. */
      ["with both floors at nothing", checkOrcaPlan(noFloors, half, id(inRow)) || !bytesAgree(noFloors)],
      ["that says it closes when it was a partial (or stays open at Max)", checkOrcaPlan({ ...pHalf, closes: true }, half, id(inRow)) || checkOrcaPlan({ ...pAll, closes: false }, all, id(inRow))],
      /* AMENDED 2026-12-15 (review finding 4): rebuilt from the altered expectation. This rule is carried twice — by
         the browser's check and by the rule set itself (rewards_shape, read from the expectation before any byte) —
         so the rule set's own refusal is pinned to that reason: it is never amount_mismatch. */
      ["a partial collecting a reward", checkOrcaPlan(partialReward, half, id(inRow)) || partialRewardVerdict !== "rewards_shape"],
      ["a Max plan offered for a partial request", checkOrcaPlan(pAll, half, id(inRow))],
      ["paying a token the pool does not hold", checkOrcaPlan({ ...pHalf, receive: [{ ...pHalf.receive[0], mint: OTHER }, pHalf.receive[1]] }, half, id(inRow))],
      ["paying a reward the plan does not collect", checkOrcaPlan({ ...pAll, receive: [...pAll.receive, pReward.receive[2]] }, all, id(inRow))],
      ["carrying an add beside the withdrawal", checkOrcaPlan({ ...pHalf, spend: pAdd.spend }, half, id(inRow))],
      ["whose transaction does not pass the rules", checkOrcaPlan({ ...pHalf, transactions: [pHalf.transactions[0].slice(0, -8) + "AAAAAAAA"] }, half, id(inRow))],
      ["whose transaction is another plan's", checkOrcaPlan({ ...pHalf, transactions: pAll.transactions }, half, id(inRow))],
      ["stating another network fee than its bytes carry", checkOrcaPlan({ ...pHalf, networkFeeLamports: "1" }, half, id(inRow))],
    ];
    add("ORC-2: a withdrawal plan is refused when it is not the one asked for, not about the row's position, or not what its bytes say",
      refusedWithdraw.every(([, passed]) => !passed), refusedWithdraw.filter(([, passed]) => passed).map(([n]) => n).join("; ") || "all refused");
    const q = pAdd.quote!, ea = pAdd.expectation;
    const lowerB = (BigInt(q.maxB) - 1n).toString();
    /* Review finding 1 (2026-12-15): an add's caps and liquidity are bounded by the browser's own math from the amount asked. */
    {
      const small = aReq(inRow, "plan", { side: "a", raw: "10000000" }); // 0.01 SOL typed
      const pSmall = planOf(small)!, qs = pSmall.quote!, limits = limitsOf(inRow);
      // What a server quoting at ANOTHER price would answer for the same typed amount (the lane's own amounts).
      const atPrice = (bpsOfPrice: bigint): OrcaPlan | null => {
        const sqrtPrice = (BigInt(id(inRow).sqrtPrice) * (20_000n + bpsOfPrice)) / 20_000n;
        const r = orcaAddQuote({ sqrtPrice, tickLower: id(inRow).tickLower, tickUpper: id(inRow).tickUpper, input: { side: "a", raw: 10_000_000n }, limits: { a: BigInt(limits.a), b: BigInt(limits.b) } });
        if (!r.ok) return null;
        const quote: OrcaAddQuote = { ...qs, amountA: r.quote.amountA.toString(), amountB: r.quote.amountB.toString(), maxA: r.quote.maxA.toString(), maxB: r.quote.maxB.toString(), liquidity: r.quote.liquidity.toString() };
        return { ...withQuote(pSmall, quote), spend: [{ ...pSmall.spend[0], raw: quote.amountA }, { ...pSmall.spend[1], raw: quote.amountB }] };
      };
      const times200 = (BigInt(qs.liquidity) * 200n).toString();
      const cases: Array<[string, OrcaPlan | null, OrcaAddRequest, boolean]> = [
        ["typed: the honest plan, rebuilt", withQuote(pSmall, qs), small, true],
        ["typed: the typed token's cap raised to the whole limit", withQuote(pSmall, { ...qs, maxA: limits.a }), small, false],
        ["typed: the typed token's cap one base unit over the amount plus 1%", withQuote(pSmall, { ...qs, maxA: (BigInt(qs.maxA) + 1n).toString() }), small, false],
        ["typed: the other token's cap raised to the whole limit", withQuote(pSmall, { ...qs, maxB: limits.b }), small, false],
        ["typed: the liquidity 200 times the amount's, caps honest", withQuote(pSmall, { ...qs, liquidity: times200 }), small, false],
        ["typed: caps at the whole limits and the liquidity 200 times (the review's proof)", withQuote(pSmall, { ...qs, maxA: limits.a, maxB: limits.b, liquidity: times200 }), small, false],
        ["typed: quoted at a price 1% higher than the row's (inside the 2% allowed)", atPrice(100n), small, true],
        ["typed: quoted at a price 1% lower than the row's", atPrice(-100n), small, true],
        ["typed: quoted at a price 5% higher than the row's", atPrice(500n), small, false],
        ["Max: the honest plan, rebuilt", withQuote(pAdd, q), addMax, true],
        ["Max: a cap raised to the whole limit, past its amount plus 1%", withQuote(pAdd, { ...q, maxB: limits.b }), addMax, false],
        ["Max: the liquidity 200 times what the amounts buy", withQuote(pAdd, { ...q, liquidity: (BigInt(q.liquidity) * 200n).toString() }), addMax, false],
        ["one-sided: the honest plan, rebuilt", withQuote(pOne, pOne.quote!), addOne, true],
        ["one-sided: the liquidity doubled", withQuote(pOne, { ...pOne.quote!, liquidity: (BigInt(pOne.quote!.liquidity) * 2n).toString() }), addOne, false],
      ];
      const ran = cases.map(([n, p, r, want]) => ({ n, bytes: p != null && bytesAgree(p), got: p != null && checkOrcaPlan(p, r, id(r.position === id(outRow).position ? outRow : inRow)), want }));
      add("ORC-2: an add's caps and liquidity are no more than the browser's own math gives for the amount asked (typed: amount + 1% and the other side at the row's price, moved 2% at most; Max: what its amounts buy) — bytes rebuilt to match, so only this rule refuses",
        ORCA_ADD_PRICE_DRIFT_BPS === 200 && q.maxB !== limits.b && ran.every((x) => x.bytes && x.got === x.want),
        ran.filter((x) => !x.bytes || x.got !== x.want).map((x) => `${x.n}: bytes ${x.bytes}, check ${x.got}`).join("; ") || `all ${ran.length} as expected`);
      const qReq = aReq(inRow, "quote", { side: "a", raw: "10000000" });
      add("ORC-3: the same bound holds on a QUOTE, before any plan — a quote carrying the whole limits or 200 times the liquidity for 0.01 SOL typed is refused",
        checkOrcaAddQuote(qs, qReq, id(inRow)) && !checkOrcaAddQuote({ ...qs, maxA: limits.a }, qReq, id(inRow)) && !checkOrcaAddQuote({ ...qs, maxB: limits.b }, qReq, id(inRow))
          && !checkOrcaAddQuote({ ...qs, liquidity: times200 }, qReq, id(inRow)), JSON.stringify(qs));
      /* AMENDED 2026-12-15 (verification of finding 1): the other token's amount AND cap raised together — only the
         browser's own quote of the typed amount can refuse this (the amount + 1% rule cannot). */
      const doubleB = (BigInt(qs.amountB) * 2n).toString();
      add("ORC-3: 0.01 SOL typed with the other token's amount and cap doubled TOGETHER is refused (the cap is within its own amount + 1%, so only the browser's own quote of the typed amount refuses it)",
        !checkOrcaAddQuote({ ...qs, amountB: doubleB, maxB: orcaMaxWithSlippage(BigInt(doubleB), ORCA_SLIPPAGE_BPS).toString() }, qReq, id(inRow)), doubleB);
      /* Near the range's edge: the row's price 1% under the upper edge. An honest server whose price is 0.5% further
         that way must still be accepted (it was refused); a cap past its shown amount + 1%, or past the limit, is not. */
      {
        const upper = orcaTickIndexToSqrtPrice(id(inRow).tickUpper);
        const edgeId = { ...id(inRow), sqrtPrice: ((upper * 19_900n) / 20_000n).toString() };
        const honestAt = (bps: bigint): OrcaAddQuote | null => {
          const r = orcaAddQuote({ sqrtPrice: (BigInt(edgeId.sqrtPrice) * (20_000n + bps)) / 20_000n, tickLower: edgeId.tickLower, tickUpper: edgeId.tickUpper, input: { side: "a", raw: 10_000_000n }, limits: { a: BigInt(limits.a), b: BigInt(limits.b) } });
          return r.ok ? { ...qs, amountA: r.quote.amountA.toString(), amountB: r.quote.amountB.toString(), maxA: r.quote.maxA.toString(), maxB: r.quote.maxB.toString(), liquidity: r.quote.liquidity.toString() } : null;
        };
        const same = honestAt(0n), drifted = honestAt(50n), back = honestAt(-50n);
        add("ORC-3: near the range's edge (row price 1% under the upper edge) an honest quote at the row's price, 0.5% further towards the edge and 0.5% back is accepted; a cap one unit past its shown amount + 1%, or past the spare-funds limit, is still refused",
          same != null && drifted != null && back != null
            && checkOrcaAddQuote(same, qReq, edgeId) && checkOrcaAddQuote(drifted, qReq, edgeId) && checkOrcaAddQuote(back, qReq, edgeId)
            && !checkOrcaAddQuote({ ...drifted, maxB: (BigInt(drifted.maxB) + 1n).toString() }, qReq, edgeId)
            && !checkOrcaAddQuote({ ...drifted, maxA: (BigInt(drifted.maxA) + 1n).toString() }, qReq, edgeId)
            && !checkOrcaAddQuote(drifted, { ...qReq, limits: { a: limits.a, b: (BigInt(drifted.maxB) - 1n).toString() } }, edgeId),
          JSON.stringify({ same, drifted, back }));
      }
    }
    const refusedAdd: Array<[string, boolean]> = [
      ["for another wallet", checkOrcaPlan(pAdd, { ...addMax, walletPublicKey: OTHER }, id(inRow))],
      ["answering a quote request", checkOrcaPlan(pAdd, { ...addMax, mode: "quote" }, id(inRow))],
      ["with caps above the limits", checkOrcaPlan(pAdd, { ...addMax, limits: { a: "1", b: "1" } }, id(inRow))],
      ["whose instruction carries other caps than the quote", checkOrcaPlan({ ...pAdd, quote: { ...q, maxA: (BigInt(q.maxA) - 1n).toString() } }, addMax, id(inRow))],
      /* AMENDED 2026-12-15 (review finding 1): this variant raised the cap to the whole limit, which the browser's own
         bound now refuses before the bytes are read. To keep it a test of "the expectation is not what the bytes
         carry", the cap is LOWERED by one base unit (inside every bound) in the quote and the expectation, bytes kept. */
      ["whose expectation carries other caps than its bytes", checkOrcaPlan({ ...pAdd, quote: { ...q, maxB: lowerB }, expectation: { ...ea, add: { ...ea.add!, maxB: lowerB } } }, addMax, id(inRow))
        || !checkOrcaAddQuote({ ...q, maxB: lowerB }, addMax, id(inRow))],
      ["adding other liquidity than the quote", checkOrcaPlan({ ...pAdd, quote: { ...q, liquidity: "1" } }, addMax, id(inRow))],
      ["changing the typed amount", checkOrcaPlan(pTyped, { ...addTyped, input: { side: "a", raw: "999999999" } }, id(inRow))],
      ["showing more going in than the caps", checkOrcaPlan({ ...pAdd, spend: [{ ...pAdd.spend[0], raw: (BigInt(q.maxA) + 1n).toString() }, pAdd.spend[1]] }, addMax, id(inRow))],
      ["spending a token the pool does not hold", checkOrcaPlan({ ...pAdd, spend: [{ ...pAdd.spend[0], mint: OTHER }] }, addMax, id(inRow))],
      ["that also pays something out or closes", checkOrcaPlan({ ...pAdd, receive: pHalf.receive }, addMax, id(inRow)) || checkOrcaPlan({ ...pAdd, closes: true }, addMax, id(inRow))],
      ["about another row", checkOrcaPlan(pAdd, addMax, { ...id(inRow), positionMint: id(outRow).positionMint })],
      ["a one-sided add carrying the other token", checkOrcaPlan({ ...pOne, quote: { ...pOne.quote!, maxB: "5" } }, addOne, id(outRow))],
      ["whose transaction is a withdrawal's", checkOrcaPlan({ ...pAdd, transactions: pHalf.transactions }, addMax, id(inRow))],
    ];
    add("ORC-2: an add plan is refused when its caps are above the limits or not the instruction's, it is not the one asked for, or not what its bytes say",
      refusedAdd.every(([, passed]) => !passed), refusedAdd.filter(([, passed]) => passed).map(([n]) => n).join("; ") || "all refused");
    add("ORC-2: an add's caps are the estimate plus the tolerance and never above the spare funds; the one-sided add takes SOL only and says it is out of range",
      BigInt(q.maxA) >= BigInt(q.amountA) && BigInt(q.maxB) >= BigInt(q.amountB) && BigInt(q.maxA) <= BigInt(limitsOf(inRow).a) && BigInt(q.maxB) <= BigInt(limitsOf(inRow).b)
        && pOne.quote!.sides === "a_only" && pOne.quote!.amountB === "0" && pOne.range === "below" && pOne.spend.length === 1 && pAdd.range === "in", JSON.stringify(q));
  }

  /* ORC-3 */
  {
    const r = aReq(inRow, "quote", { side: "a", raw: "1000000000" });
    const q = quoteOf(r)!;
    const max = aReq(inRow, "quote", { max: true });
    const noSpare = quoteOf({ ...max, limits: limitsOf(inRow, "0") })!;
    const other = orcaWalkthroughAnswer(OK, aReq(outRow, "quote", { side: "b", raw: "1000000" }));
    // 499 USDC is within the 500 spare, but the SOL that must go in with it is more than the 2.9 SOL spare.
    const over = orcaWalkthroughAnswer(OK, aReq(inRow, "quote", { side: "b", raw: "499000000" }));
    add("ORC-3: a quote for what was asked passes; typing SOL gives the USDC that follows (about $150 a SOL in this range)",
      q != null && checkOrcaAddQuote(q, r, id(inRow)) && q.amountA === "1000000000" && Number(q.amountB) / 1e6 > 100 && Number(q.amountB) / 1e6 < 220 && q.sides === "both", JSON.stringify(q));
    const bad: Array<[string, boolean]> = [
      ["for another position", checkOrcaAddQuote({ ...q, position: OTHER }, r, id(inRow))],
      ["about other tokens than the row's", checkOrcaAddQuote({ ...q, tokenB: { ...q.tokenB, mint: OTHER } }, r, id(inRow))],
      ["with other decimals than the row's", checkOrcaAddQuote({ ...q, tokenA: { ...q.tokenA, decimals: 6 } }, r, id(inRow))],
      ["a cap above the limit", checkOrcaAddQuote({ ...q, maxB: (BigInt(r.limits.b) + 1n).toString() }, r, id(inRow))],
      ["an amount above its cap", checkOrcaAddQuote({ ...q, amountB: (BigInt(q.maxB) + 1n).toString() }, r, id(inRow))],
      ["the typed amount changed", checkOrcaAddQuote({ ...q, amountA: "999999999" }, r, id(inRow))],
      ["a one-sided quote carrying the other token", checkOrcaAddQuote({ ...q, sides: "a_only" }, r, id(inRow))],
    ];
    add("ORC-3: a quote is refused when it is about another position or other tokens, above the limits, or not the amount typed",
      bad.every(([, passed]) => !passed), bad.filter(([, passed]) => passed).map(([n]) => n).join("; ") || "all refused");
    add("ORC-3: with no USDC to spare a Max quote is zeros (the dialog names the missing token); the wrong side out of range and an amount above the spare funds are refused with their reasons",
      noSpare.amountA === "0" && noSpare.amountB === "0" && noSpare.liquidity === "0" && checkOrcaAddQuote(noSpare, { ...max, limits: limitsOf(inRow, "0") }, id(inRow))
        && !other.ok && other.error === "wrong_side" && !over.ok && over.error === "over_limit" && over.side === "a", `${JSON.stringify(other)} ${JSON.stringify(over)}`);
  }

  /* ORC-4 */
  {
    const table = read("components/PortfolioYieldStrategies.tsx");
    const card = read("components/EarningAssetsCard.tsx");
    add("ORC-4: the rows are the real reader's — tagged by venue, never with a Meteora identity; the Meteora walkthrough has no Orca row either",
      ORCA_WALKTHROUGH_ROWS.every((r) => r.source === "orca" && r.orcaPosition?.venue === "orca_whirlpool" && r.lpPosition == null && r.manageUrl === "https://www.orca.so/portfolio" && r.legs?.length === 2)
        && METEORA_STATES.length > 0 && table.includes("p.source === \"orca\" && p.orcaPosition != null && p.orcaPosition.venue === \"orca_whirlpool\" && p.lpPosition == null && (p.legs?.length ?? 0) === 2"),
      ORCA_WALKTHROUGH_ROWS.map((r) => r.id.slice(0, 12)).join(","));
    add("ORC-4: the Orca branch comes BEFORE the Meteora one, and the Meteora dialogs still open only on a row with lpPosition",
      table.indexOf("if (isOrcaRow(p)) {") > 0 && table.indexOf("if (isOrcaRow(p)) {") < table.indexOf("if (p.lpPosition && (p.legs?.length ?? 0) === 2) {")
        && table.includes("positions.find((p) => p.id === initialMeteoraRowId && p.lpPosition)") && table.includes("positions.find((p) => p.id === initialMeteoraAddRowId && p.lpPosition)"), "order");
    // AMENDED 2026-12-15 (the owner): Manage only when Add and Withdraw are not available (locked or bundled).
    add("ORC-4: the row menu — Add and Withdraw; Manage only on a locked or bundled position, where both are greyed with the reason (never hidden) and never open a dialog",
      table.includes("label: ORCA_ADD_LABEL,") && table.includes("label: ORCA_WITHDRAW_LABEL,") && table.includes("keepExternalLink={keepsExternalLink}")
        && table.includes("isHubbleRow(p) || (isOrcaRow(p) && orcaActionBlockedReason(p.orcaPosition) != null)")
        && /\{status\.tooltip\}<\/span>/.test(card) && /Today’s price is outside this position’s price range/.test(ORCA_OUT_OF_RANGE_TOOLTIP)
        && table.includes("const off = blocked ? { disabled: true, disabledReason: ORCA_BLOCKED_REASON[blocked] } : {};")
        && table.includes("onClick: () => { if (!blocked) { sentRef.current = false; setOrcaRow(p); } },") && table.includes("onClick: () => { if (!blocked) { sentRef.current = false; setOrcaAddRow(p); } },")
        && table.includes("return row && isOrcaRow(row) && orcaActionBlockedReason(row.orcaPosition) == null ? row : null;")
        && card.includes("if (inAppActions.length > 0 && manageUrl && keepExternalLink?.(p)) {")
        && orcaActionBlockedReason(id(lockedRow)) === "locked" && orcaActionBlockedReason(id(bundledRow)) === "bundled" && orcaActionBlockedReason(id(inRow)) === null
        && ORCA_BLOCKED_REASON.locked.length > 0 && ORCA_BLOCKED_REASON.bundled.length > 0, `${orcaActionBlockedReason(id(lockedRow))},${orcaActionBlockedReason(id(bundledRow))}`);
    add("ORC-4: the “Out of range” chip — grey, only on a position whose pool price has left its range, and it never blocks the menu",
      table.includes("rowStatus={(p) => (isOrcaRow(p) && p.orcaPosition.range !== \"in\" ? { label: ORCA_OUT_OF_RANGE_LABEL, tone: \"grey\", tooltip: ORCA_OUT_OF_RANGE_TOOLTIP } : null)}") // AMENDED 2026-12-15: with its tooltip
        && ORCA_OUT_OF_RANGE_LABEL === "Out of range" && id(inRow).range === "in" && id(outRow).range === "below" && !/blocksMenu/.test(strip(table)), `${id(inRow).range},${id(outRow).range}`);
    const fees = inRow.feesEarned!;
    add("ORC-4: fees earned are on the row (the amounts and their dollar value), shown where an APY would be; the out-of-range row has no APY at all",
      Math.abs(fees.legs[0].uiAmount - 0.031) < 1e-6 && Math.abs(fees.legs[1].uiAmount - 7.94) < 1e-4 && Math.abs((fees.valueUsd ?? 0) - 12.59) < 0.01
        && card.includes("p.feesEarned ? (") && inRow.apy === null && outRow.apy === null /* AMENDED 2026-12-15: no rate on any Orca row */ && outRow.legs?.[1].uiAmount === 0, JSON.stringify(fees));
    const half = orcaWithdrawEstimate(inRow, 5_000), all = orcaWithdrawEstimate(inRow, 10_000);
    add("ORC-4: the estimate under the percentage is the share of each token PLUS all the unclaimed fees, at every share",
      Math.abs(half.legs[0].uiAmount - (inRow.legs![0].uiAmount / 2 + 0.031)) < 1e-6 && Math.abs(all.legs[1].uiAmount - (inRow.legs![1].uiAmount + 7.94)) < 1e-4
        && half.valueUsd != null && Math.abs(half.valueUsd - (inRow.valueUsd! / 2 + fees.valueUsd!)) < 1e-6, JSON.stringify(half));
    /* 2026-12-15 (the owner): the Withdraw field is in DOLLARS — Max shows the whole value, not "100%"; the line under
       the field lists the tokens without repeating the dollars. */
    const range = orcaWithdrawUsdRange(inRow)!;
    const wm = read("components/orca/OrcaWithdrawModal.tsx");
    const back = (b: number) => orcaWithdrawUsdToBps(Math.round(orcaWithdrawEstimate(inRow, b).valueUsd! * 100) / 100, range);
    add("ORC-4: the dollar field — Max is the whole value (position + fees) and gives 10,000; 25/50/75% give their own share back from their dollar value; below the fees plus one basis point, or above Max, is refused; a row with no dollar value has no range (percentage fallback)",
      range != null && Math.abs(range.maxUsd - Math.round((inRow.valueUsd! + fees.valueUsd!) * 100) / 100) < 1e-9
        && orcaWithdrawUsdToBps(range.maxUsd, range) === 10_000 && back(2_500) === 2_500 && back(5_000) === 5_000 && back(7_500) === 7_500
        && orcaWithdrawUsdToBps(range.maxUsd + 0.01, range) === null && orcaWithdrawUsdToBps(range.minUsd - 0.01, range) === null
        && (orcaWithdrawUsdToBps(range.maxUsd - 0.01, range) ?? 0) < 10_000 && (orcaWithdrawUsdToBps(range.minUsd, range) ?? 0) >= 1
        && orcaWithdrawUsdRange({ ...inRow, valueUsd: null }) === null
        && orcaWithdrawUsdRangeText("$12.73", "$1,339.62") === "Enter an amount from $12.73 to $1,339.62.",
      JSON.stringify(range));
    add("ORC-4: the dialog shows dollars in the field (\"$1,339.62\" at Max), the quick buttons fill the dollar value of their share and keep that share exactly, and the estimate line no longer repeats the dollars",
      wm.includes("value={usdDisplay(text)}") && wm.includes("setText(usdOf(c.bps)); setChosenBps(c.bps);")
        && wm.includes('<p className="goal-field__helper">{meteoraEstimateText(estimateTokens)}</p>') && !wm.includes("≈ ${orcaUsdCents(estimate.valueUsd)}"), "modal");
  }

  /* ORC-5 */
  {
    const flow = read("components/orca/OrcaWithdrawFlow.tsx");
    const wModal = read("components/orca/OrcaWithdrawModal.tsx");
    const aModal = read("components/orca/OrcaAddModal.tsx");
    const seam = read("components/orca/orcaSeam.ts");
    add("ORC-5: both flows ask the seam, check every plan here before the wallet, and send ONE transaction; Demo Mode never reaches the wallet",
      flow.includes("const seam = useOrcaSeam();") && flow.includes("return checkOrcaPlan(res.plan, req, identity) ? res.plan : { error: \"check_failed\" };")
        && aModal.includes("return checkOrcaPlan(res.plan, req, identity) ? res.plan : { error: \"check_failed\" };") && aModal.includes("if (!checkOrcaAddQuote(res.quote, req, identity))")
        && flow.includes("if (plan == null || request == null || demo) return;") && aModal.includes("if (plan == null || request == null || demo) return;")
        && flow.includes("await seam.send(current.transactions[0]);") && aModal.includes("await seam.send(plan.transactions[0]);")
        && flow.includes("METEORA_DEMO_APPROVE_DISABLED") && aModal.includes("METEORA_DEMO_APPROVE_DISABLED")
        && /import \{ Buffer \} from "buffer";/.test(seam) && !/signTransaction|Keypair/.test(strip(flow + wModal + aModal + seam)), "flow");
    add("ORC-5: an aged plan is renewed and shown before anything is sent; Try Again prepares a fresh one",
      /if \(Date\.now\(\) > Date\.parse\(current\.expiresAt\)\) \{\s*setPhase\(\{ kind: "refreshing" \}\);/.test(flow) && flow.includes("const retry = async () => {")
        && aModal.includes("if (Date.now() > Date.parse(plan.expiresAt)) { await refresh(); return; }"), "renew");
    const keys: OrcaNoticeKey[] = ["disabled", "no_position", "bundled", "locked", "nft_outside_wallet_account", "unsupported_token", "rewards_do_not_fit", "nothing_to_withdraw",
      "over_limit", "wrong_side", "nothing_to_add", "price_moved", "not_enough_funds", "simulation_failed", "unavailable", "check_failed"];
    add("ORC-5: every ending is there — completed, declined, not sent, didn't go through, expired, still confirming — and every refusal has its words, for both actions",
      ["\"done\"", "\"declined\"", "\"send_failed\"", "\"chain_failed\"", "\"expired\"", "\"pending\""].every((k) => flow.includes(`kind: ${k}`))
        && ["\"declined\"", "\"send_failed\"", "\"expired\"", "\"done\"", "\"pending\""].every((k) => aModal.includes(`phase.kind === ${k}`)) && aModal.includes("METEORA_ADD_CHAIN_FAILED")
        && keys.every((k) => (["withdraw", "add"] as const).every((a) => ORCA_PLAN_NOTICE[a][k].heading.length > 0 && ORCA_PLAN_NOTICE[a][k].body.length > 0))
        && ORCA_REFUSALS.every((r) => keys.includes(r as OrcaNoticeKey)), "endings");
    add("ORC-5: the review of a withdrawal shows each token, the fees in it, any reward, whether the position closes and the network fee; Max from a card goes straight to it",
      flow.includes("{receiveCards(plan).map((c) => (") && flow.includes("ORCA_FEES_INCLUDED_LABEL") && flow.includes("orcaRewardLabel(symbol)")
        && flow.includes("{plan.closes ? METEORA_POSITION_CLOSES : METEORA_POSITION_STAYS}") && flow.includes("LEND_NETWORK_FEE_LABEL")
        && flow.includes("export function useOrcaWithdrawFlow(row: OrcaFlowRow") && flow.includes("export function OrcaWithdrawSteps(") && flow.includes("const start = async (bps: number) => {")
        // AMENDED 2026-12-15 (the dollar field): a share chosen up front opens as its DOLLAR value, kept exactly as that share.
        && wModal.includes("initialBps != null && initialBps >= 1 && initialBps <= 10_000 ? initialBps : null")
        && wModal.includes("validInitial == null ? \"\" : usdRange ? usdOf(validInitial) : String(validInitial / 100)") && wModal.includes("useState<number | null>(usdRange ? validInitial : null)"), "review");
    // AMENDED 2026-12-15 (the owner): on the amount screen the reason is a TOOLTIP on the greyed field, not a paragraph.
    add("ORC-5: adding out of range — the other token's field stays, greyed, with the reason as a tooltip on it (hover, or keyboard focus); the review says it earns nothing until the price returns",
      aModal.includes("const disabled = shape == null || preparing || !takes(i) || nothingSpare;") && aModal.includes("<span className=\"goal-field__helper\">{ORCA_ADD_FIELD_NOT_TAKEN}</span>")
        && aModal.includes("role=\"tooltip\" id={tipId}>{meteoraAddOneSide(oneSideSymbol!)} {ORCA_ADD_OUT_OF_RANGE_NOTE.body}</span>")
        && aModal.includes("tabIndex: 0, \"aria-describedby\": tipId") && !aModal.includes("<p className=\"modal__intro\">{meteoraAddOneSide(")
        && aModal.includes("{plan.range !== \"in\" && <InfoBanner title={ORCA_ADD_OUT_OF_RANGE_NOTE.heading} description={ORCA_ADD_OUT_OF_RANGE_NOTE.body} />}")
        && /earns no fees until the price returns/.test(ORCA_ADD_OUT_OF_RANGE_NOTE.body), "out of range");
    /* 2026-12-15 (the owner: "in no USDC to spare case, when I click on Max, the banner disappears"). */
    add("ORC-5: nothing to spare — the banner saying which token is missing is derived from the Max quote (no click can clear it), and every field and quick button is disabled",
      aModal.includes('const nothingSpare = shape != null && shape.maxA === "0" && shape.maxB === "0";') && aModal.includes("const shownNotice = notice ?? nothingSpareNotice;")
        // AMENDED 2026-12-15 (the owner): every banner sits right under the description.
        && aModal.includes("{shownNotice && <InfoBanner title={shownNotice.heading} description={shownNotice.body} />}")
        && !/setNotice\(meteoraAddNothingSpare/.test(aModal), "no spare");
    add("ORC-5: while the other amount is being updated, Add shows its loading state (spinner), not a disabled look",
      aModal.includes("{preparing || quoting ? (") && aModal.includes("{preparing ? METEORA_PREPARING : METEORA_ADD_QUOTING}")
        // and the "Updating amount" line under the fields is gone (the button says it).
        && !aModal.includes("quoting ? <p className=\"goal-field__helper\">{METEORA_ADD_QUOTING}</p>"), "quoting");
    /* 2026-12-15 (the owner): banners under the description; the chip says what it means; Manage only when Add and Withdraw are not available. */
    add("ORC-5: both dialogs put their banner right under the description (Position not found, The price moved, No … to spare, …), never under the fields",
      /orcaAddDescription\(pair\)\}<\/p>[\s\S]{0,400}\{shownNotice && <InfoBanner/.test(aModal) && /orcaWithdrawDescription\(pair\)\}<\/p>[\s\S]{0,300}\{notice && <InfoBanner/.test(wModal)
        && (aModal.match(/<InfoBanner title=\{(shownNotice|notice)\./g) ?? []).length === 1 && (wModal.match(/<InfoBanner/g) ?? []).length === 1, "banners");
    add("ORC-5: the add's limits are Meteora Add's spare-funds rule, and the review states the most the transaction can take",
      aModal.includes("orcaAddLimits(mints, walletPositions, aboveBufferRaw)") && read("suggestions/orcaExecution/orcaRowAmounts.ts").includes("return meteoraAddLimits(mints, positions, aboveBufferRaw);")
        && aModal.includes("ORCA_ADD_CAP_LABEL") && limitsOf(inRow).a === "2900000000" && limitsOf(inRow).b === "500000000" && limitsOf(inRow, "0").b === "0", JSON.stringify(limitsOf(inRow)));
    add("ORC-5: disable, don't hide — the first screen's action stays, greyed, until there is something to send; Close is disabled while busy",
      wModal.includes("review-modal__primary-action review-modal__primary-action--disabled\" aria-disabled=\"true\"") && aModal.includes("review-modal__primary-action review-modal__primary-action--disabled\" aria-disabled=\"true\"")
        && wModal.includes("onClick={onClose} disabled={busy}>") && aModal.includes("onClick={onClose} disabled={busy}>"), "disabled");
    /* AMENDED 2026-12-15 (review finding 9): the quick-amount buttons were hidden (`takes(i) && …`) on the token the range does not take. */
    add("ORC-5: disable, don't hide — 25% / 50% / 75% / Max stay on the token the range does not take, disabled with its field, never pressed",
      !/\{takes\(i\) && \(\s*<span className="lend-amount__quick"/.test(aModal) && (aModal.match(/className="lend-amount__max"[^>]*disabled=\{disabled\}/g) ?? []).length === 2
        && !/className="lend-amount__max"[^>]*disabled=\{shape == null \|\| preparing\}/.test(aModal)
        && aModal.includes("aria-pressed={takes(i) && pickedPct === c.pct && lead === (i === 0 ? \"a\" : \"b\")}") && aModal.includes("aria-pressed={takes(i) && lead === \"max\"}"), "quick amounts");
    /* AMENDED 2026-12-15 (review finding 6): the closing review's extra SOL line was Meteora's "Position deposit returned", which the
       figure is not when the wallet already held wrapped SOL or a token account is opened. It says what it is; the tooltip says what is in it. */
    add("ORC-5: a closing withdrawal's extra SOL is labelled as what it is — “Other SOL returned”, never the position's deposit alone — with what it counts in the tooltip",
      flow.includes("{ORCA_OTHER_SOL_LABEL} <InfoPopover label={`${ORCA_OTHER_SOL_LABEL} — more info`} strategy=\"fixed\">{ORCA_OTHER_SOL_TOOLTIP}</InfoPopover>") /* AMENDED 2026-12-15 (the owner: it had no visible tooltip): an info icon, as the other review metrics */ && !flow.includes("METEORA_DEPOSIT_BACK_LABEL")
        && ORCA_OTHER_SOL_LABEL === "Other SOL returned" && /wrapped SOL you already held/.test(ORCA_OTHER_SOL_TOOLTIP) && /new token account/.test(ORCA_OTHER_SOL_TOOLTIP)
        /* AMENDED 2026-12-15: was the "NEW WORDING — for review (2026-12-15)." marker on both. The label is approved (the owner's
           screen-by-screen review); the tooltip was not on screen then, so it alone stays for review. */
        /* AMENDED 2026-12-16: was the label line directly followed by the comment's end — owner approved ("wording is good"): the tooltip's approval line now sits between them */
        && /Label: APPROVED by the owner 2026-12-15 \(reviewed screen by screen\)\.\s*\* AMENDED 2026-12-16: the tooltip is now approved too \(the owner, 2026-12-16: "wording is good"\)\.\s*\*\/\s*export const ORCA_OTHER_SOL_LABEL/.test(read("state/approvedCopy.ts"))
        /* AMENDED 2026-12-16: was the "NEW WORDING — for review (2026-12-15): not yet seen by the owner" marker on the tooltip — owner approved ("wording is good") */
        && /\/\*\* APPROVED by the owner 2026-12-16 \("wording is good"\)\. AMENDED 2026-12-16: was "NEW WORDING — for review \(2026-12-15\): not yet seen by the owner \(see above\)\." \*\/\s*export const ORCA_OTHER_SOL_TOOLTIP/.test(read("state/approvedCopy.ts")), ORCA_OTHER_SOL_LABEL);
    add("ORC-5: no reviewer names in the user-facing Orca components", !/Ashot/.test(flow + wModal + aModal + seam), "names");
  }

  /* ORC-6 */
  {
    const ctx = { action: "withdraw" as const, notOffered: null, sinceApprovalMs: 2_400, alreadyOpened: false, alreadyReady: false };
    const path: OrcaPhaseKind[] = ["amount", "preparing", "review", "awaiting", "confirming", "done"];
    const events: OrcaEvent[] = [];
    for (let i = 1; i < path.length; i++) { const e = orcaEventForTransition(path[i - 1], path[i], ctx); if (e) events.push(e); }
    const more = [
      orcaEventForTransition("awaiting", "declined", ctx), orcaEventForTransition("awaiting", "send_failed", ctx),
      orcaEventForTransition("confirming", "chain_failed", ctx), orcaEventForTransition("confirming", "expired", ctx),
      orcaEventForTransition("confirming", "pending", ctx), orcaEventForTransition("preparing", "amount", { ...ctx, action: "add", notOffered: "price_moved" }),
      orcaEventForTransition("preparing", "amount", ctx), orcaEventForTransition("amount", "preparing", { ...ctx, alreadyOpened: true }),
      orcaEventForTransition("refreshing", "review", { ...ctx, alreadyReady: true }),
    ];
    const names = events.map((e) => e.name).join(",") + "|" + more.map((e) => e?.name ?? "-").join(",");
    const all = [...events, ...more.filter((e): e is OrcaEvent => e != null)];
    const allowedKeys = new Set(["name", "action", "reason", "durationMs"]);
    const closed = all.every((e) => Object.keys(e).every((k) => allowedKeys.has(k)))
      && all.every((e) => Object.values(e).every((v) => (typeof v === "number" && v >= 0 && v < 1e7) || (typeof v === "string" && /^[a-z_]{3,30}$/.test(v))));
    add("ORC-6: the funnel by transition (opened → ready → approved → submitted → confirmed; declined / failed / expired / timeout / not offered), each once",
      names === "orca_review_opened,orca_plan_ready,orca_approved,orca_submitted,orca_confirmed|orca_declined,orca_failed,orca_failed,orca_failed,orca_confirm_timeout,orca_not_offered,-,-,-", names);
    const flow = read("components/orca/OrcaWithdrawFlow.tsx"), aModal = read("components/orca/OrcaAddModal.tsx"), evSrc = read("suggestions/orcaExecution/orcaEvents.ts");
    add("ORC-6: a closed set of words and a duration — never an amount, a share, a balance or an address — sent only to the host's receiver, from both dialogs",
      closed && [flow, aModal].every((s) => s.includes("const emit = useContext(SwapFlowEventsContext);") && s.includes("if (event && emit) emit(event);"))
        && flow.includes("action: \"withdraw\", notOffered") && aModal.includes("action: \"add\", notOffered")
        && !/posthog|analytics\/analytics/i.test(strip(flow) + strip(aModal) + strip(evSrc)) && !/bps|raw|amount|position:|signature/i.test(strip(evSrc).replace(/"amount"/g, ""))
        && /export type SwapFlowEvent = [^;]*\| OrcaEvent \|/.test(read("components/swapExecution/swapFlowEvents.ts")), JSON.stringify(all[4]));
  }

  /* ORC-7 */
  {
    const keys = ORCA_STATES.map((s) => s.key);
    // Each state's own plan, built by the pretend server: the real check passes it, or it is refused as the real server would.
    const outcomes = ORCA_STATES.filter((s) => s.action != null).map((s) => {
      const row = ORCA_WALKTHROUGH_ROWS.find((r) => r.id === s.rowId)!;
      if (s.action === "withdraw") {
        const r = wReq(row, s.bps ?? 10_000);
        const res = orcaWalkthroughAnswer(s, r);
        return `${s.key}:${res.ok && "plan" in res ? (checkOrcaPlan(res.plan, r, id(row)) ? "ok" : "check_failed") : res.ok ? "quote" : res.error}`;
      }
      const limits = limitsOf(row, s.aboveBufferRaw ?? ORCA_WALKTHROUGH_ABOVE_BUFFER_RAW);
      const quoteReq = aReq(row, "quote", { max: true }, { limits });
      const quote = orcaWalkthroughAnswer(s, quoteReq);
      if (!quote.ok) return `${s.key}:quote ${quote.error}`;
      if (!("quote" in quote) || !checkOrcaAddQuote(quote.quote, quoteReq, id(row))) return `${s.key}:quote check_failed`;
      const r = aReq(row, "plan", { max: true }, { limits });
      const res = orcaWalkthroughAnswer(s, r);
      return `${s.key}:${res.ok && "plan" in res ? (checkOrcaPlan(res.plan, r, id(row)) ? "ok" : "check_failed") : res.ok ? "quote" : res.error}`;
    });
    const expected = ["withdraw-half:ok", "withdraw-max:ok", "withdraw-fees:ok", "withdraw-reward:ok", "withdraw-out-of-range:ok", "add:ok", "add-one-side:ok", "add-no-spare:nothing_to_add",
      "declined:ok", "not-sent:ok", "failed:ok", "expired:ok", "no-position:no_position", "simulation-failed:simulation_failed", "disabled:disabled", "demo:ok",
      "add-declined:ok", "add-not-sent:ok", "add-failed:ok", "add-expired:ok", "add-price-moved:price_moved", "add-disabled:quote disabled"];
    add("ORC-7: every walkthrough state's plan passes the browser's real check (or is refused as the server would refuse it)",
      new Set(keys).size === keys.length && outcomes.join(",") === expected.join(","), outcomes.join(","));
    const need = ["withdraw-half", "withdraw-max", "withdraw-fees", "add", "add-one-side", "add-no-spare", "rows", "rows-greyed", "declined", "not-sent", "failed", "expired", "no-position", "simulation-failed", "disabled", "demo"];
    add("ORC-7: the states the brief asks for are all there, in their groups (Withdraw, Add, rows, endings); the two table-only states open no dialog",
      need.every((k) => keys.includes(k)) && Object.values(ORCA_GROUPS).every((g) => ORCA_STATES.some((s) => s.group === g))
        && ORCA_STATES.filter((s) => s.action == null).map((s) => s.key).join(",") === "rows,rows-greyed", keys.join(","));
    const lockedTry = orcaWalkthroughAnswer(OK, wReq(lockedRow, 10_000)), bundledTry = orcaWalkthroughAnswer(OK, wReq(bundledRow, 10_000));
    add("ORC-7: the pretend server refuses a locked and a bundled position as the real one does",
      !lockedTry.ok && lockedTry.error === "locked" && !bundledTry.ok && bundledTry.error === "bundled", `${JSON.stringify(lockedTry)} ${JSON.stringify(bundledTry)}`);
    const page = read("pages/SwapWalkthroughPage.tsx");
    add("ORC-7: the walkthrough opens each state directly (?orca=<key>) on the pretend Orca seam — never the real wallet — and the rail has that seam too",
      page.includes("href={`?orca=${x.key}`}") && /<OrcaSeamContext\.Provider value=\{orcaSeam\}>[\s\S]{0,300}<PortfolioYieldStrategies/.test(page)
        && page.includes("initialOrcaRowId={orcaState.action === \"withdraw\" ? orcaState.rowId : null}") && page.includes("initialOrcaAddRowId={orcaState.action === \"add\" ? orcaState.rowId : null}")
        && (page.match(/<OrcaSeamContext\.Provider value=\{railOrcaSeam\}>/g) ?? []).length === 2, "page");
    // AMENDED 2026-12-15: was "recorded as new, for review" (NEW WORDING — for Ashot's review). The owner reviewed every Orca screen.
    add("ORC-7: the Orca wording is recorded as approved by the owner 2026-12-15",
      /ORCA ROW \/ WITHDRAW \/ ADD[\s\S]{0,700}APPROVED by the owner 2026-12-15 \(reviewed screen by screen\)/.test(read("state/approvedCopy.ts"))
        && !/ORCA ROW \/ WITHDRAW \/ ADD[\s\S]{0,700}\n \* NEW WORDING — for Ashot's review/.test(read("state/approvedCopy.ts")), "copy");
  }
  return checks;
}
