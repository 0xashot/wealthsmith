/**
 * jupStakeFlow.fixtures — the staked-JUP lane's BROWSER half (2026-12-17, slice 3): the client, the row's menu, the
 * dialogs, Approve, analytics and the walkthrough. A made-up wallet (the walkthrough's); nothing here reaches a server.
 *   JSF-1 fetchJupStakePlan: the request names only the wallet, the action and (Add only) the amount; the server's answers
 *         map to our own keys (switch off → disabled; every 422 reason kept, an unknown one → rejected; 4xx → rejected;
 *         the server's own check failing → invalid_plan) — and only "couldn't ask" lets Approve send the plan on screen
 *   JSF-2 the check before the wallet, on the pretend server's plans: each action's plan passes; a grown stake → changed;
 *         another wallet's, another action's or a self-contradicting plan → refused
 *   JSF-3 APPROVE asks for a fresh plan: the same terms → the fresh one goes; other terms → shown first; a moved unlock
 *         time is not other terms, so it never loops; couldn't ask → the shown one only while unexpired; a refusal → nothing
 *   JSF-4 the row's menu by state, greyed with the reason; no first stake anywhere. AMENDED 2026-12-18 (aligned with SOL
 *         staking): Withdraw is hidden while the JUP simply waits (SOL hides it while a stake cools down), and a row with only
 *         separate unstakes has nothing in the app — Manage alone; Add is "Stake More"; the items are named as SOL's
 *   JSF-5 Add's amount: Min 1 JUP, Max the wallet's JUP, too much / too little / not a number; the wallet's JUP is its
 *         direct JUP balances only; JUP and dates as read
 *   JSF-6 analytics: the funnel by transition, a closed set of keys — never an amount, a date, an address or a signature
 *   JSF-7 the flow and the dialogs, by their source: one fresh plan per Approve, one at a time, the last valid block passed
 *         on (so "expired" is reachable), Demo Mode never reaches the wallet, the dialogs' warnings (corrections 2, 5, 6)
 *   JSF-8 the walkthrough: every dialog and ending opens directly on the pretend seam; its plans pass the real check; each
 *         dialog's action is one the row's menu offers in that state
 *   JSF-9 the wording: a notice for every refusal, the main-JUP-account sentence, marked for Ashot's review
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { Keypair } from "@solana/web3.js";
import type { WalletPosition } from "../../wallet/walletPosition";
import { JUP_TOKEN_MINT } from "../../wallet/jupStake";
import { JUP_STAKE_ACTIONS, type JupStakeAction, type JupStakePlan, type JupStakeRefusal, type JupStakeRequest } from "../jupStakeExecution/jupStakeContracts";
import { jupStakeAccounts } from "../jupStakeExecution/jupStakeInstructions";
import {
  assessJupAdd, fetchJupStakePlan, formatJup, formatJupExact, jupStakeDay, resolveJupStakeApproval, resolveJupStakePlan,
  sameJupStakeTerms, validateJupStakePlanShape, walletJupOf, type JupStakeClientResult,
} from "../jupStakeExecution/jupStakeApi";
import { jupStakeEventForTransition, type JupStakeEvent, type JupStakePhaseKind } from "../jupStakeExecution/jupStakeEvents";
import { jupStakeRowActions, jupStakeRowStatus } from "../../components/jupStakeRow";
import {
  JUP_STAKE_FLOW_STATES, JUP_STAKE_STATES, JUP_STAKE_WALKTHROUGH_NOW as NOW, JUP_STAKE_WALKTHROUGH_WALLET, jupStakeWalkthroughPlan, jupStakeWalkthroughSeam,
  jupStakeWalkthroughState, jupStakeWalkthroughWalletJup,
} from "../../pages/jupStakeWalkthroughFixtures";
import {
  JUP_STAKE_ADD_NEEDS_JUP, JUP_STAKE_ADD_NOT_STAKED, JUP_STAKE_ADD_UNSTAKING, JUP_STAKE_ALMOST_READY_LABEL, JUP_STAKE_CHAIN_FAILED, JUP_STAKE_CLAIM_FIRST_BODY, JUP_STAKE_CLAIM_FIRST_HEADING,
  JUP_STAKE_WAIT_ENDS_LABEL,
  JUP_STAKE_PARTIAL_FIRST, JUP_STAKE_PLAN_NOTICE, JUP_STAKE_WITHDRAW_FIRST_BODY, JUP_STAKE_WITHDRAW_FIRST_HEADING,
  jupStakeAlsoPartial, jupStakeCancelDescription, jupStakeUnstakeDescription, jupStakeWaitText,
  JUP_STAKE_ACTION_LABEL, JUP_STAKE_ACTION_TITLE, JUP_STAKE_AMOUNT_LABEL, JUP_STAKE_DONE_LABEL, JUP_STAKE_DONE_TITLE,
  JUP_STAKE_MAX_ACCESSIBLE_NAME, JUP_STAKE_REVIEW_TITLE, JUP_STAKE_WITHDRAW_DONE_BODY, jupStakeAddDoneBody, jupStakePreparingLabel, jupStakeUnstakeDoneBody, jupStakeUnstakeDoneBodyWithPartial,
  stakeAmountLabel, stakeCompleteLabel, stakeCompleteTitle, stakeContinueLabel, stakeEpochValue, stakePreparingLabel, stakeSubpageTitle,
} from "../../state/approvedCopy";
import { epochEndsInText } from "../stakeExecution/stakeFlow";

const WALLET = JUP_STAKE_WALKTHROUGH_WALLET.toBase58();
const OTHER = Keypair.fromSeed(Uint8Array.from({ length: 32 }, () => 7)).publicKey.toBase58();
const ESCROW = jupStakeAccounts(WALLET)!.escrow;
const REFUSALS: JupStakeRefusal[] = [
  "no_position", "nothing_to_unstake", "already_unstaking", "not_unstaking", "almost_ready", "wait_over", "cooling_down",
  "partial_unstake_open", "not_enough_jup", "not_enough_sol", "jup_account_unusable", "simulation_failed",
];

export async function runJupStakeFlowFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const read = (f: string) => readFileSync(join(root, f), "utf8");
  const stateOf = (k: string) => {
    const s = jupStakeWalkthroughState(k);
    if (!s) throw new Error(`no walkthrough state ${k}`);
    return s;
  };
  const req = (action: JupStakeAction, o: Partial<JupStakeRequest> = {}): JupStakeRequest => ({
    actionId: `jup-stake-${action}:${action === "add" ? "250000000" : "all"}`, walletPublicKey: WALLET, action,
    ...(action === "add" ? { amountRaw: "250000000" } : {}), ...o,
  });
  const planOf = (r: JupStakeClientResult): JupStakePlan | null => (r.ok ? r.plan : null);
  const stakeOf = (k: string) => stateOf(k).row.jupStake!;

  /* JSF-1 */
  {
    const sent: Array<Record<string, unknown>> = [];
    const fake = (status: number, body: unknown, throws?: Error): typeof fetch => (async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body ?? "{}")));
      if (throws) throw throws;
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    }) as typeof fetch;
    const r = req("add");
    const good = planOf(jupStakeWalkthroughPlan(stateOf("add-review"), r))!;
    const answers: Array<[number, unknown, Error?]> = [
      [503, { error: "execution_disabled" }], [503, { error: "unavailable" }], [422, { error: "almost_ready" }], [422, { error: "jup_account_unusable" }],
      [422, { error: "not_enough_jup" }], [422, { error: "something_new" }], [429, { error: "rate_limited" }], [400, { error: "field_not_accepted" }],
      [200, "not json"], [200, { ...good, lastValidBlockHeight: undefined }], [0, null, new TypeError("network")],
      [0, null, Object.assign(new Error("x"), { name: "AbortError" })], [200, good], [503, { error: "plan_check_failed" }],
    ];
    const results = await Promise.all(answers.map(([s, b, t]) => fetchJupStakePlan(r, { fetchImpl: fake(s, b, t), apiBase: "" })));
    const errors = results.map((x) => (x.ok ? "ok" : x.error)).join(",");
    await fetchJupStakePlan(req("unstake", { amountRaw: "5" }), { fetchImpl: fake(503, {}), apiBase: "" });
    const addBody = sent[0], unstakeBody = sent[sent.length - 1];
    // AMENDED 2026-12-17 (funds review): an unknown 422 was "unavailable", which let Approve send the plan on screen past a
    // refusal this file doesn't know yet; it is now rejected_request. The server's own failed check → invalid_plan.
    add("JSF-1: the server's answers map to our own keys (switch off → disabled; every 422 reason kept, an unknown one → rejected; 429 → unavailable; 4xx → rejected; a bad body → invalid_plan; network → unavailable; abort → aborted; the server's own check failed → invalid_plan)",
      errors === "disabled,unavailable,almost_ready,jup_account_unusable,not_enough_jup,rejected_request,unavailable,rejected_request,invalid_plan,invalid_plan,unavailable,aborted,ok,invalid_plan", errors);
    // What Approve does with each: the plan on screen goes ONLY when we couldn't ask (503 outage, 429, network).
    const shownPlan = planOf(jupStakeWalkthroughPlan(stateOf("add-review"), r))!;
    const beforeExpiry = Date.parse(shownPlan.expiresAt) - 1;
    const approvals = results.map((x) => resolveJupStakeApproval(shownPlan, x, r, stakeOf("staked"), beforeExpiry).kind).join(",");
    add("JSF-1: Approve sends the plan on screen only when we couldn't ask — never past an unknown refusal or the server's own failed check (funds review)",
      approvals === "stop,send,stop,stop,stop,stop,send,stop,stop,stop,send,stop,send,stop", approvals);
    add("JSF-1: the request names the wallet, the action and — for Add only — the amount; never the stake account, a JUP account or a destination",
      Object.keys(addBody).sort().join() === "action,actionId,amountRaw,walletPublicKey" && Object.keys(unstakeBody).sort().join() === "action,actionId,walletPublicKey"
        && addBody.amountRaw === "250000000" && !JSON.stringify(sent).includes(ESCROW),
      `${Object.keys(addBody).sort().join()} | ${Object.keys(unstakeBody).sort().join()}`);
  }

  /* JSF-2 */
  {
    const cases: Array<[string, JupStakeAction]> = [["add-review", "add"], ["unstake-review", "unstake"], ["cancel", "cancel_unstake"], ["withdraw-review", "withdraw"]];
    const each = cases.map(([k, action]) => {
      const r = req(action);
      const res = resolveJupStakePlan(jupStakeWalkthroughPlan(stateOf(k), r), r, stakeOf(k));
      return `${action}:${res.ok ? (res.changed ? "changed" : "ok") : res.error}`;
    }).join(",");
    const unstake = req("unstake");
    const grown = jupStakeWalkthroughPlan(stateOf("replan"), unstake, 2);
    const grownVsRow = resolveJupStakePlan(grown, unstake, stakeOf("replan"));
    const good = planOf(jupStakeWalkthroughPlan(stateOf("unstake-review"), unstake))!;
    const tampered = (p: Partial<JupStakePlan>, r = unstake) => {
      const res = resolveJupStakePlan({ ok: true, plan: { ...good, ...p } }, r, stakeOf("staked"));
      return res.ok ? (res.changed ? "changed" : "ok") : res.error;
    };
    const refused = [
      tampered({ walletPublicKey: OTHER }), tampered({ action: "cancel_unstake" }), tampered({}, req("cancel_unstake")), tampered({ amountRaw: "1" }),
      tampered({ unlockAt: null }), tampered({ solDeltaLamports: "1000000" }), tampered({ networkFeeLamports: "5000" }),
      tampered({ transactions: planOf(jupStakeWalkthroughPlan(stateOf("cancel"), req("cancel_unstake")))!.transactions }),
    ].join(",");
    const otherWallet = jupStakeWalkthroughPlan(stateOf("unstake-review"), req("unstake", { walletPublicKey: OTHER }));
    add("JSF-2: each action's plan passes the check before the wallet (add, unstake, cancel, withdraw)", each === "add:ok,unstake:ok,cancel_unstake:ok,withdraw:ok", each);
    add("JSF-2: a stake that grew since it was shown is a CHANGED plan (shown first, never straight to the wallet)",
      grownVsRow.ok && grownVsRow.changed, JSON.stringify(grownVsRow.ok ? { changed: grownVsRow.changed } : grownVsRow));
    add("JSF-2: another wallet, another action, another amount, a plan that contradicts itself or another action's bytes → refused; another wallet's stake is not found",
      refused === Array(8).fill("check_failed").join(",") && !otherWallet.ok && otherWallet.error === "no_position", `${refused} | ${otherWallet.ok ? "ok" : otherWallet.error}`);
  }

  /* JSF-3 */
  {
    const r = req("unstake");
    const row = stakeOf("staked");
    const first = planOf(jupStakeWalkthroughPlan(stateOf("unstake-review"), r, 1))!;
    const second = jupStakeWalkthroughPlan(stateOf("unstake-review"), r, 2);
    const moved = resolveJupStakeApproval(first, second, r, row, Date.now());
    const unlockMoved = second.ok && first.unlockAt != null && second.plan.unlockAt === first.unlockAt + 1;
    // The changed state: shown → (stake grew) show → approve again → send. Never more than one detour.
    const replan = stateOf("replan");
    let shown = planOf(jupStakeWalkthroughPlan(replan, r, 1))!;
    const steps: string[] = [];
    for (let asked = 2; asked <= 6 && steps[steps.length - 1] !== "send"; asked += 1) {
      const next = resolveJupStakeApproval(shown, jupStakeWalkthroughPlan(replan, r, asked), r, row, Date.now());
      steps.push(next.kind);
      if (next.kind !== "stop") shown = next.plan;
    }
    const soon = Date.parse(first.expiresAt) - 1, late = Date.parse(first.expiresAt) + 1;
    const offline = resolveJupStakeApproval(first, { ok: false, error: "unavailable" }, r, row, soon);
    const offlineLate = resolveJupStakeApproval(first, { ok: false, error: "unavailable" }, r, row, late);
    const tooLate = resolveJupStakeApproval(first, { ok: false, error: "almost_ready" }, r, row, soon);
    const off = resolveJupStakeApproval(first, { ok: false, error: "disabled" }, r, row, soon);
    // A withdrawal that now has to set aside a new JUP account's deposit: same JUP, other SOL → shown first.
    const w = req("withdraw");
    const wFirst = planOf(jupStakeWalkthroughPlan(stateOf("withdraw-review"), w, 1))!;
    const wFresh = planOf(jupStakeWalkthroughPlan(stateOf("withdraw-review"), w, 2))!;
    const deposit = resolveJupStakeApproval(wFirst, { ok: true, plan: { ...wFresh, solDeltaLamports: (BigInt(wFresh.solDeltaLamports) - 754_475n).toString() } }, w, stakeOf("ready"), soon);
    add("JSF-3: Approve sends the FRESH plan when its terms are the same — the unlock time moved a second, and that is not a term",
      moved.kind === "send" && second.ok && moved.plan === second.plan && unlockMoved && sameJupStakeTerms(first, { ...first, unlockAt: (first.unlockAt ?? 0) + 30 })
        && !sameJupStakeTerms(first, { ...first, waitSeconds: first.waitSeconds + 86_400 }),
      `${moved.kind} moved:${unlockMoved}`);
    add("JSF-3: figures that changed are shown first, then Approve again sends — one detour, never a loop", steps.join(">") === "show>send", steps.join(">"));
    add("JSF-3: couldn't ask → the shown plan goes only while unexpired; a refusal or the switch off → nothing goes; a new SOL deposit → shown first",
      offline.kind === "send" && offline.plan === first && offlineLate.kind === "stop" && tooLate.kind === "stop" && tooLate.error === "almost_ready"
        && off.kind === "stop" && off.error === "disabled" && deposit.kind === "show",
      `${offline.kind} ${offlineLate.kind} ${tooLate.kind} ${off.kind} ${deposit.kind}`);
  }

  /* JSF-4 */
  {
    const menu = (k: string, walletJup = jupStakeWalkthroughWalletJup(stateOf(k))) =>
      jupStakeRowActions(stateOf(k).row, walletJup, NOW).map((x) => `${x.action}=${x.disabledReason ?? "on"}`).join(";");
    const got = ["staked", "no-jup", "partial", "unstaking", "almost-ready", "ready", "ready-partial", "partial-only"].map((k) => `${k}: ${menu(k)}`);
    const want = [
      "staked: add=on;unstake=on",
      `no-jup: add=${JUP_STAKE_ADD_NEEDS_JUP};unstake=on`,
      "partial: add=on;unstake=on",
      // AMENDED 2026-12-18 (aligned with SOL staking): no Withdraw while it simply waits — SOL's row hides it while a stake
      // cools down, and the time left is on the chip.
      `unstaking: add=${JUP_STAKE_ADD_UNSTAKING};cancel_unstake=on`,
      `almost-ready: add=${JUP_STAKE_ADD_NOT_STAKED};cancel_unstake=${JUP_STAKE_ALMOST_READY_LABEL}`,
      `ready: add=${JUP_STAKE_ADD_NOT_STAKED};withdraw=on`,
      `ready-partial: add=${JUP_STAKE_ADD_NOT_STAKED};withdraw=${JUP_STAKE_PARTIAL_FIRST}`,
      // AMENDED 2026-12-17 (screens review): no Withdraw here — once the separate unstakes are finished the row is gone,
      // so there is never anything to withdraw, and "finish … first" promised there would be.
      // AMENDED 2026-12-18 (aligned with SOL staking): nothing at all — Manage alone, like SOL's rows with nothing to do in the app.
      "partial-only: ",
    ];
    const plain: WalletPosition = { id: "x", source: "wallet", type: "token", symbol: "JUP", name: "JUP", amount: "1", detection: "direct_wallet_balance", mint: JUP_TOKEN_MINT };
    const table = read("components/PortfolioStakedAssets.tsx");
    // Screens review: a separate unstake blocks Withdraw after the wait too, so while it is open the reason is that, never
    // a time after which it would still be blocked. And the row's own clock may be ahead of the chain's: Withdraw opens a
    // minute after the end, as the blue chip does, so the server never answers "still unstaking" to a row that said ready.
    const withPartial = (k: string) => { const r = stateOf(k).row; return { ...r, jupStake: { ...r.jupStake!, partialRaw: "300000000" } }; };
    // AMENDED 2026-12-18 (aligned with SOL staking): while it simply waits, Withdraw is not there at all ("hidden").
    const withdrawWhy = (p: WalletPosition, now: number) => { const w = jupStakeRowActions(p, 0n, now).find((x) => x.action === "withdraw"); return w ? w.disabledReason ?? "on" : "hidden"; };
    const end = stateOf("unstaking").row.jupStake!.unlockAt!;
    const edges = [withdrawWhy(withPartial("unstaking"), NOW), withdrawWhy(withPartial("almost-ready"), NOW), withdrawWhy(stateOf("unstaking").row, end),
      withdrawWhy(stateOf("unstaking").row, end + 59), withdrawWhy(stateOf("unstaking").row, end + 60)];
    const chipAt = (now: number) => jupStakeRowStatus(stateOf("unstaking").row, now)?.label ?? "none";
    add("JSF-4: while a separate unstake is open Withdraw says to finish it first, whatever the time; Withdraw and the blue chip open together, a minute after the end",
      edges.join("|") === [JUP_STAKE_PARTIAL_FIRST, JUP_STAKE_PARTIAL_FIRST, "hidden", "hidden", "on"].join("|")
        && chipAt(end + 59) === JUP_STAKE_ALMOST_READY_LABEL && chipAt(end + 60) === "Ready to withdraw",
      `${edges.join("|")} | ${chipAt(end + 59)} ${chipAt(end + 60)}`);
    add("JSF-4: the row's menu by state — what can't be done now is greyed with the reason; an empty stake is never added to (correction 6)",
      got.join("\n") === want.join("\n"), got.filter((g, i) => g !== want[i]).join(" || ") || "ok");
    // AMENDED 2026-12-18 (aligned with SOL staking): what is offered still greys rather than hides; the item is "Stake More"
    // and the items are named as the SOL row's ("Unstake JUP staked with Jupiter"), JUP_STAKE_ACTION_ACCESSIBLE_NAME retired.
    add("JSF-4: no stake, no menu (no first stake); the table greys an offered item rather than hiding it, keeps Manage last, names the items as SOL's, and reads no wallet itself",
      jupStakeRowActions(plain, 10_000_000n, NOW).length === 0
        && table.includes("const label = action === \"add\" ? STAKE_ROW_STAKE_LABEL : JUP_STAKE_ACTION_LABEL[action];") && !table.includes("JUP_STAKE_ACTION_ACCESSIBLE_NAME")
        && !read("state/approvedCopy.ts").includes("export const JUP_STAKE_ACTION_ACCESSIBLE_NAME")
        && table.includes("...(disabledReason != null ? { disabled: true, disabledReason } : {})") && table.includes("keepExternalLink={isJupStakeRow}")
        && table.indexOf("if (lstActions) return lstActions.items;") < table.indexOf("if (isJupStakeRow(p)) {")
        && !table.includes("useWallet(") && !table.includes("amountLamports"),
      "table source");
  }

  /* JSF-5 */
  {
    const wallet = 1_000_000_000n;
    const states = ["", "0", ".", "abc", "0.5", "0.999999", "1", "1000", "1000.000001", "1.0000001"].map((t) => `${t || "∅"}:${assessJupAdd(t, wallet).state}`).join(",");
    const held = (o: Partial<WalletPosition>): WalletPosition => ({ id: "h", source: "wallet", type: "token", symbol: "JUP", name: "Jupiter", amount: "1", detection: "direct_wallet_balance", mint: JUP_TOKEN_MINT, ...o });
    const rows = [held({ amount: "700000000" }), held({ id: "h2", amount: "300000000" }), held({ id: "o", mint: "So11111111111111111111111111111111111111112", amount: "5" }),
      held({ id: "p", type: "protocol", detection: "protocol_api", amount: "999" }), stateOf("staked").row];
    add("JSF-5: Add's amount — empty, not a number, under Min (1 JUP), up to Max (the wallet's JUP), over it",
      states === "∅:empty,0:empty,.:empty,abc:invalid,0.5:below_min,0.999999:below_min,1:ok,1000:ok,1000.000001:too_much,1.0000001:invalid", states);
    add("JSF-5: the wallet's JUP is its direct JUP balances only — never the staked row, another token or a protocol position",
      walletJupOf(rows) === 1_000_000_000n, String(walletJupOf(rows)));
    add("JSF-5: JUP and dates as read — exact to the unit in the review, to the cent in a sentence; the ready day",
      formatJupExact(6_410_031_015n) === "6,410.031015" && formatJupExact(250_000_000n) === "250.00" && formatJup(6_410_031_015n) === "6,410.03"
        && formatJup(5n) === "0.000005" && jupStakeDay(NOW + 604_800, "UTC") === "Dec 24",
      `${formatJupExact(6_410_031_015n)} ${formatJup(6_410_031_015n)} ${jupStakeDay(NOW + 604_800, "UTC")}`);
  }

  /* JSF-6 */
  {
    const phases: JupStakePhaseKind[] = ["amount", "preparing", "review", "refreshing", "awaiting", "confirming", "done", "declined", "send_failed", "chain_failed", "expired", "pending"];
    const all: JupStakeEvent[] = [];
    for (const a of JUP_STAKE_ACTIONS) for (const p of phases) for (const n of phases) for (const notOffered of [null, "almost_ready", "check_failed"] as const) {
      const e = jupStakeEventForTransition(p, n, { action: a, notOffered, sinceApprovalMs: 12_345.6, alreadyOpened: false, alreadyReady: false });
      if (e) all.push(e);
    }
    const keys = [...new Set(all.flatMap((e) => Object.keys(e)))].sort().join();
    const ctx = { action: "unstake" as const, notOffered: null, sinceApprovalMs: 4_000, alreadyOpened: false, alreadyReady: false };
    const path: Array<[JupStakePhaseKind, JupStakePhaseKind, Partial<typeof ctx>]> = [
      ["amount", "preparing", {}], ["preparing", "review", {}], ["review", "refreshing", { alreadyOpened: true }], ["refreshing", "review", { alreadyOpened: true, alreadyReady: true }],
      ["review", "refreshing", { alreadyOpened: true, alreadyReady: true }], ["refreshing", "awaiting", {}], ["awaiting", "confirming", {}], ["confirming", "done", {}],
    ];
    const funnel = path.map(([p, n, o]) => jupStakeEventForTransition(p, n, { ...ctx, ...o })?.name ?? "-").join(">");
    const stopped = jupStakeEventForTransition("refreshing", "amount", { ...ctx, notOffered: "almost_ready" });
    const expired = jupStakeEventForTransition("confirming", "expired", ctx);
    const flow = read("components/jupStake/JupStakeFlow.tsx");
    const text = JSON.stringify(all);
    add("JSF-6: the funnel by transition — opened, plan ready once (not again after a changed plan), approved, submitted, confirmed; an Approve refused is not offered; expired is a failure",
      funnel === "jup_stake_review_opened>jup_stake_plan_ready>->->->jup_stake_approved>jup_stake_submitted>jup_stake_confirmed"
        && stopped?.name === "jup_stake_not_offered" && stopped.reason === "almost_ready" && expired?.name === "jup_stake_failed" && expired.reason === "expired",
      funnel);
    add("JSF-6: events carry only the action, one of our reason keys and a whole duration — never an amount, a date, an address or a signature; no transport in the flow",
      keys === "action,durationMs,name,reason" && all.every((e) => !("durationMs" in e) || Number.isInteger(e.durationMs)) && !/[1-9A-HJ-NP-Za-km-z]{32,}/.test(text)
        && !/posthog|analytics\//i.test(flow) && flow.includes("useContext(SwapFlowEventsContext)") && read("components/swapExecution/swapFlowEvents.ts").includes("| JupStakeEvent |"),
      keys);
  }

  /* JSF-7 */
  {
    const flow = read("components/jupStake/JupStakeFlow.tsx"), seam = read("components/jupStake/jupStakeSeam.ts"), modal = read("components/jupStake/JupStakeActionModal.tsx");
    const real = seam.slice(seam.indexOf("function useRealJupStakeSeam"), seam.indexOf("/** The seam a review surface provides"));
    const approve = flow.slice(flow.indexOf("const approve = async"), flow.indexOf("// REVIEW SURFACES ONLY"));
    add("JSF-7: every Approve asks for a fresh plan and sends only what resolveJupStakeApproval returns; one at a time; Demo Mode and another wallet stop before the wallet",
      approve.includes("resolveJupStakeApproval(plan, await seam.fetchPlan(request), request, stake, Date.now())") && approve.includes("seam.send(toSend.transactions[0])")
        && approve.includes("const toSend = next.plan;") && approve.indexOf("approving.current") < approve.indexOf("seam.fetchPlan")
        && approve.includes("demo || approving.current") && approve.includes("seam.walletPublicKey !== request.walletPublicKey")
        && (approve.match(/seam\.send\(/g) ?? []).length === 1,
      "approve source");
    add("JSF-7: the plan's last valid block goes to the confirmation reader, so an expired transaction ends as Expired, not a minute and a half of waiting",
      seam.includes("fetchConfirmationState(signature, { lastValidBlockHeight })") && flow.includes("waitForChain(outcome.signature, toSend.lastValidBlockHeight)")
        && flow.includes('landed === "failed" ? "chain_failed" : landed') && !real.includes("walkthrough"),
      "seam source");
    add("JSF-7: the browser modules import Buffer explicitly wherever they use it",
      ["components/jupStake/jupStakeSeam.ts", "pages/jupStakeWalkthroughFixtures.ts", "suggestions/jupStakeExecution/jupStakeInstructions.ts"]
        .every((f) => read(f).includes('import { Buffer } from "buffer";')) && !flow.includes("Buffer.") && !modal.includes("Buffer."),
      "imports");
    // AMENDED 2026-12-18 (aligned with SOL staking): Stake More has Max only, as Stake More SOL — no Min chip (was "Add has Min and Max").
    add("JSF-7: the dialogs — Unstake says claim first and the staked amount only (with the separate unstake's line), Withdraw says withdraw before claiming, Stake More has Max (no Min chip, as SOL's); greyed, not hidden",
      modal.includes("<InfoBanner title={JUP_STAKE_CLAIM_FIRST_HEADING} description={JUP_STAKE_CLAIM_FIRST_BODY}") && modal.includes("const staked = formatJup(stake.amountRaw);")
        && modal.includes('action === "unstake" && hasPartial && <LinkedLine {...jupStakeAlsoPartial(formatJup(stake.partialRaw))}')
        && modal.includes("<InfoBanner title={JUP_STAKE_WITHDRAW_FIRST_HEADING} description={JUP_STAKE_WITHDRAW_FIRST_BODY} />")
        && !modal.includes("LST_MIN_LABEL") && !modal.includes("lend-amount--with-min") && modal.includes("{LEND_MAX_LABEL}") && modal.includes("review-modal__primary-action--disabled") && !modal.includes("row.amount"),
      "modal source");
    // AMENDED 2026-12-18 (aligned with SOL staking): the dialogs behave as StakeReviewModal / StakeFlowSection / StakeConfirmSheet.
    const steps = flow.slice(flow.indexOf("export function JupStakeSteps"));
    add("JSF-7: as SOL's dialogs — the X is \"Close review details\" and always closes (so do the scrim and Escape); a send after closing still reaches the host; the busy button says what is happening, visibly; no Cancel once the wallet is asked",
      modal.includes('aria-label="Close review details" onClick={onClose}>') && !modal.includes("disabled={busy}") && modal.includes('if (e.key === "Escape") { e.preventDefault(); onClose(); return; }')
        && modal.includes("if (e.target === e.currentTarget) onClose();") && flow.includes('if (outcome.kind === "submitted") onProgress?.("sent");')
        && read("components/PortfolioStakedAssets.tsx").includes("onProgress={() => { if (jupStakeOpenRef.current) jupStakeSentRef.current = true; else onClosedAfterSend?.(); }}")
        && modal.includes("<JupStakeBusyButton text={flow.stepLabel} />") && steps.includes("<JupStakeBusyButton text={stepLabel} />") && !flow.includes("sr-only")
        && steps.includes("{!afterApproval && <button type=\"button\" className=\"review-modal__tertiary-action\" onClick={onClose}>{leave}</button>}"),
      "dialog source");
    add("JSF-7: as SOL's — the venue row with Jupiter's logo (none on a withdrawal), the ready time said relative, the back control gone once anything reached the chain, no Solscan link on an expired one, SOL's ending marks",
      steps.includes('const venueIcon = action === "withdraw" ? null : resolveProtocolIcon("jupiter.svg");') && steps.includes("stakeVenueValue(copyKind(action), row.protocol ?? \"Jupiter\")")
        && flow.includes('const backState: "available" | "disabled" | "hidden" = busy ? "disabled" : ended || signature != null ? "hidden" : "available";')
        && steps.includes('{explorer && phase !== "expired" && (') && steps.includes('phase === "chain_failed" ? { kind: "warning", glyph: alertCircleUrl, text: JUP_STAKE_CHAIN_FAILED }')
        && modal.includes("jupStakeReadyValue(stake.waitSeconds, null)") && steps.includes("jupStakeReadyValue(plan.waitSeconds, plan.unlockAt)")
        && stakeEpochValue(epochEndsInText(604_800)) === "In about 7 days" && !flow.includes("https://solscan.io/tx/") && flow.includes("solscanTransactionUrl(signature)"),
      "steps source");
    const direct = flow.slice(flow.indexOf("// DIRECT: the checked plan goes to Approve once"), flow.indexOf("// REVIEW SURFACES ONLY (seam.walkthrough)"));
    add("JSF-7: Stake More JUP is direct, as Stake More SOL — the press prepares and checks the plan, then Approve runs by itself (its fresh plan and check included); a refusal stops on the first screen, changed figures on the review; never in Demo Mode",
      flow.includes("const direct = action === \"add\";") && flow.includes("setAutoRun(direct && !r.changed);") && direct.includes("if (!direct || demo || !autoRun || phase !== \"review\" || autoFired.current) return;")
        && direct.includes("void approve();") && flow.includes('if (next.kind === "show") { setAutoRun(false); show(next.plan, true); return; }') && flow.includes("setAutoRun(false);\n    setPlan(null);")
        && approve.includes("resolveJupStakeApproval(plan, await seam.fetchPlan(request), request, stake, Date.now())"),
      "direct source");
    add("JSF-7: no wallet link — the main button is SOL's remedy (deriveLendEntry): the press reopens the link and carries on, then Reconnect Wallet, or Connect Wallet; Approve still checks the wallet",
      modal.includes("const entry = deriveLendEntry({ demo, walletReady, canReconnect: wallet.link.canReconnect, reconnectFailed: walletFailed, canChooseWallet: onConnectWallet != null });")
        && modal.includes("{CONNECT_WALLET_LABEL}") && modal.includes("{SWAP_ENTRY_RECONNECT_LABEL}") && modal.includes('if (was === "continue") void flow.start(typed.raw ?? undefined);')
        && approve.includes("seam.walletPublicKey !== request.walletPublicKey") && read("components/PortfolioStakedAssets.tsx").includes("onConnectWallet={onConnectWallet}\n"),
      "wallet source");
    // REVIEW 2026-12-18 (aligned with SOL staking) — each of these would have caught what the reviews found.
    const metrics = modal.slice(modal.indexOf("{/* ALWAYS shown, as Stake More SOL's"), modal.indexOf("</dl>", modal.indexOf("{/* ALWAYS shown, as Stake More SOL's")));
    const order = ["{STAKE_APY_LABEL}", "{LEND_EST_EARNINGS_LABEL}", "{JUP_STAKE_AFTER_LABEL}", "{LEND_STAYS_IN_WALLET_LABEL}"].map((x) => metrics.indexOf(x));
    add("JSF-7: Stake More shows SOL's figure cards under the field, always (\"—\" until they apply) — Estimated APY with its info icon, Est. earnings (AMENDED 2026-12-18, the owner's \"yes\": the typed amount's estimate in dollars a year, like SOL's, with the same icon), Staked after, Stays in your wallet — so the wallet is never the first figure seen",
      order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])) && metrics.includes("<InfoPopover label={estimate.infoLabel} strategy=\"fixed\">{estimate.info}</InfoPopover>")
        && metrics.includes("lendEstEarningsValue(usdCents(estYearlyUsd))") && (metrics.match(/<InfoPopover label=\{estimate\.infoLabel\} strategy="fixed">\{estimate\.info\}<\/InfoPopover>/g) ?? []).length === 2
        && modal.includes("const estYearlyUsd = jupStakeEarningsEstimateUsd(row, usd);")
        && metrics.includes("formatJup(BigInt(stake.amountRaw) + addRaw)") && metrics.includes("formatJup(walletJupRaw - addRaw)")
        && modal.includes('const addRaw = action === "add" && typed.state === "ok" && typed.raw != null ? typed.raw : null;')
        && JUP_STAKE_MAX_ACCESSIBLE_NAME === "Stake all the JUP available",
      order.join(","));
    const cancelPrepare = flow.slice(flow.indexOf("const cancelPrepare = () => {"), flow.indexOf("};", flow.indexOf("const cancelPrepare = () => {")));
    add("JSF-7: Cancel while preparing goes back to the first screen, unlocked (as SOL's canCancel → onBack), and the press's answers still in flight are ignored — never shown, never sent",
      modal.includes("onClick={preparing ? flow.cancelPrepare : onClose} disabled={flow.afterApproval}") && cancelPrepare.includes("attempt.current += 1;") && cancelPrepare.includes('setPhase("amount");')
        && cancelPrepare.includes("setAutoRun(false);") && flow.includes("const stale = (mine: number) => cancelled.current || mine !== attempt.current;")
        && approve.includes("const mine = attempt.current;") && approve.indexOf("if (stale(mine)) return;") > approve.indexOf("seam.fetchPlan") && approve.indexOf("if (stale(mine)) return;") < approve.indexOf("seam.send(")
        && (flow.match(/if \(stale\(mine\)\) return;/g) ?? []).length === 3,
      "cancel source");
    const wait = flow.slice(flow.indexOf("const waitForChain = async"), flow.indexOf("// Approve runs once at a time"));
    add("JSF-7: closed while confirming, the transaction is still followed to the chain and \"landed\" still reaches the host (which re-reads), bounded by the deadline",
      wait.includes("while (Date.now() - startedAt < deadline) {") && !wait.includes("cancelled.current")
        && approve.indexOf('if (landed === "confirmed") onProgress?.("landed");') > 0
        && approve.indexOf('if (landed === "confirmed") onProgress?.("landed");') < approve.lastIndexOf("if (cancelled.current) return;"),
      "confirm source");
    add("JSF-7: an Escape that closes the APY info popover closes only the popover, in the dialog and in the drawer (InfoPopover and SOL's own untouched)",
      [modal, read("components/jupStake/JupStakeDrawer.tsx")].every((f) => f.includes('if (e.key === "Escape" && (e.target as HTMLElement | null)?.closest?.(".info-popover")) return;'))
        && !read("components/InfoPopover.tsx").includes("stopPropagation"),
      "escape source");
  }

  /* JSF-8 */
  {
    const keys = [...JUP_STAKE_STATES, ...JUP_STAKE_FLOW_STATES].map((s) => s.key);
    const unique = new Set(keys).size === keys.length;
    const problems: string[] = [];
    for (const s of JUP_STAKE_FLOW_STATES) {
      if (s.action == null) continue;
      const offered = jupStakeRowActions(s.row, jupStakeWalkthroughWalletJup(s), NOW).find((x) => x.action === s.action);
      if (!offered || offered.disabledReason != null) problems.push(`${s.key}: not offered`);
      const amount = s.action === "add" ? assessJupAdd(s.amount ?? "250", jupStakeWalkthroughWalletJup(s)) : null;
      if (s.press && amount && amount.state !== "ok") problems.push(`${s.key}: amount ${amount.state}`);
      const r = req(s.action, s.action === "add" ? { amountRaw: String(amount?.raw ?? 0n) } : {});
      const res = jupStakeWalkthroughPlan(s, r, 1);
      if (s.key === "add-too-much") {
        // Typed over what the wallet holds: the screen greys Add, and the pretend server refuses it as the real one would.
        if (amount?.state !== "too_much" || res.ok || res.error !== "not_enough_jup") problems.push(`${s.key}: ${amount?.state}`);
      } else if (s.plan === "ok" || s.plan === "changed") {
        const checked = resolveJupStakePlan(res, r, s.row.jupStake!);
        if (!checked.ok || checked.changed || !validateJupStakePlanShape(res.ok ? res.plan : null)) problems.push(`${s.key}: ${checked.ok ? "changed" : checked.error}`);
      } else if (res.ok || res.error !== s.plan) problems.push(`${s.key}: ${res.ok ? "ok" : res.error}`);
    }
    const seam = jupStakeWalkthroughSeam(stateOf("done-unstake"));
    const sent = await seam.send("x");
    const confirmed = await seam.confirm("x", 1);
    const page = read("pages/SwapWalkthroughPage.tsx"), fixtures = read("pages/jupStakeWalkthroughFixtures.ts");
    const groups = ["Staked JUP: the dialogs", "Staked JUP: endings"].map((g) => JUP_STAKE_FLOW_STATES.filter((s) => s.group === g).map((s) => s.key).join(",")).join(" | ");
    add("JSF-8: every dialog and ending opens directly (?jupStake=<key>), keys unique; its action is one the menu offers in that state; its plans pass the real check, or are refused as named",
      unique && problems.length === 0 && jupStakeWalkthroughState("staked")?.action === null && jupStakeWalkthroughState("nope") === null,
      problems.join("; ") || groups);
    add("JSF-8: the walkthrough runs on the pretend seam only — a made-up wallet, no wallet adapter, the Provider around the table",
      seam.walletPublicKey === WALLET && sent.kind === "submitted" && confirmed.ok && confirmed.state === "confirmed"
        && !/useWallet|sendTransaction|signTransaction/.test(fixtures) && page.includes("<JupStakeSeamContext.Provider value={seam}>")
        && page.includes("initialJupStake={state.action}") && page.includes("demo={state.demo === true}"),
      `${seam.walletPublicKey === WALLET}`);
  }

  /* JSF-9 */
  {
    const copy = read("state/approvedCopy.ts");
    const missing = [...REFUSALS, "disabled", "unavailable", "check_failed"].filter((k) => !(k in JUP_STAKE_PLAN_NOTICE));
    const section = copy.slice(copy.indexOf("STAKED JUP: ADD, UNSTAKE, CANCEL UNSTAKING, WITHDRAW"), copy.indexOf("export const stakeCoolingInfo"));
    add("JSF-9: a notice for every refusal; not_enough_jup says only the main JUP account counts (correction 11); switched off and the separate-unstake refusals link to Jupiter",
      missing.length === 0 && JUP_STAKE_PLAN_NOTICE.not_enough_jup.body.includes("main JUP account") && JUP_STAKE_PLAN_NOTICE.disabled.site === true
        && JUP_STAKE_PLAN_NOTICE.partial_unstake_open.site === true && JUP_STAKE_PLAN_NOTICE.nothing_to_unstake.site === true,
      missing.join() || "all");
    add("JSF-9: the reviewer's sentences (corrections 2, 5) and the live wait, marked approved (was NEW WORDING) for Ashot's review (2026-12-17)",
      `${JUP_STAKE_CLAIM_FIRST_HEADING} ${JUP_STAKE_CLAIM_FIRST_BODY}` === "Claim your rewards first. You can't claim while unstaking."
        && `${JUP_STAKE_WITHDRAW_FIRST_HEADING} ${JUP_STAKE_WITHDRAW_FIRST_BODY}` === "Withdraw before claiming rewards. Claiming first may lock this JUP again."
        && jupStakeAlsoPartial("300.00").text === "You also have 300.00 JUP in a separate unstake. Withdraw that on Jupiter first, then withdraw the rest here."
        && jupStakeWaitText(604_800) === "7 days" && jupStakeUnstakeDescription("6,410.03", 604_800) === "All 6,410.03 of your staked JUP will start unstaking. In about 7 days you can withdraw it here."
        && jupStakeCancelDescription(604_800).endsWith("starts a new 7-day wait.") && section.includes("APPROVED by Ashot (2026-12-17; approved 2026-12-18)") /* AMENDED 2026-12-18: wording approved */,
      jupStakeCancelDescription(604_800));
    // Screens review: with a separate unstake open, nothing says the JUP will be READY when the wait ends (the Unstake
    // dialog and its review say when the unstaking ends); the failed ending doesn't say "staked" after a Withdraw or Cancel.
    const modal = read("components/jupStake/JupStakeActionModal.tsx"), flow = read("components/jupStake/JupStakeFlow.tsx");
    // Each new string's own comment, just above it, marks it for Ashot's review.
    const newWords = ["JUP_STAKE_WAIT_ENDS_LABEL", "JUP_STAKE_WAITING_ON_PARTIAL_LABEL"].every((name) => {
      const at = copy.indexOf(`export const ${name} =`);
      return at > 0 && copy.slice(copy.lastIndexOf("/**", at), at).includes("APPROVED by Ashot (2026-12-17; approved 2026-12-18)");
    });
    add("JSF-9: with a separate unstake open the Unstake dialog and review say \"Unstaking ends\", not \"Ready to withdraw\"; a failed ending says \"Your JUP is unchanged\"",
      modal.includes("{hasPartial ? JUP_STAKE_WAIT_ENDS_LABEL : JUP_STAKE_READY_LABEL}") && flow.includes('label={plan.partialRaw !== "0" ? JUP_STAKE_WAIT_ENDS_LABEL : JUP_STAKE_READY_LABEL}')
        && JUP_STAKE_WAIT_ENDS_LABEL === "Unstaking ends" && JUP_STAKE_CHAIN_FAILED === "It didn't go through. Your JUP is unchanged; the network fee was charged." && newWords,
      JUP_STAKE_CHAIN_FAILED);
  }

  /* JSF-9 — AMENDED 2026-12-18 (aligned with SOL staking): the staked-SOL words where SOL has them. */
  {
    const copy = read("state/approvedCopy.ts");
    const sol = [
      JUP_STAKE_ACTION_TITLE.add === "Stake More JUP", JUP_STAKE_ACTION_LABEL.add === stakeContinueLabel("stake"), JUP_STAKE_ACTION_LABEL.unstake === stakeContinueLabel("unstake"),
      JUP_STAKE_REVIEW_TITLE.unstake === stakeSubpageTitle("unstake"), JUP_STAKE_REVIEW_TITLE.withdraw === stakeSubpageTitle("withdraw"), JUP_STAKE_REVIEW_TITLE.cancel_unstake === "Review Cancellation",
      JUP_STAKE_AMOUNT_LABEL.add === stakeAmountLabel("stake"), JUP_STAKE_AMOUNT_LABEL.unstake === stakeAmountLabel("unstake"), JUP_STAKE_AMOUNT_LABEL.cancel_unstake === "You stake again",
      JUP_STAKE_DONE_TITLE.add === stakeCompleteTitle("stake"), JUP_STAKE_DONE_TITLE.withdraw === "Withdrawal Complete", JUP_STAKE_DONE_TITLE.cancel_unstake === "Unstaking Canceled",
      JUP_STAKE_DONE_LABEL.unstake === stakeCompleteLabel("unstake"), JUP_STAKE_DONE_LABEL.cancel_unstake === "Staked again",
      jupStakePreparingLabel("unstake") === stakePreparingLabel("unstake") && jupStakePreparingLabel("add") === "Preparing Stake" && jupStakePreparingLabel("cancel_unstake") === "Preparing Cancellation",
      JUP_STAKE_WITHDRAW_DONE_BODY === "The JUP is back in your wallet." && jupStakeUnstakeDoneBody("about 7 days") === "Your JUP will be ready to withdraw in about 7 days.",
      jupStakeUnstakeDoneBodyWithPartial("about 7 days").includes("Withdraw your separate unstake on Jupiter first, then the rest here."),
      jupStakeAddDoneBody("6,660.03") === "It's staked with the rest of your JUP: 6,660.03 JUP in all.",
      JUP_STAKE_ADD_NEEDS_JUP.endsWith("to stake more.") && JUP_STAKE_ADD_UNSTAKING === "Cancel unstaking to stake more.",
    ];
    const marked = ["JUP_STAKE_PREPARING_CANCEL", "JUP_STAKE_MAX_ACCESSIBLE_NAME", "jupStakeAddDoneBody", "JUP_STAKE_WITHDRAW_DONE_BODY", "JUP_STAKE_SEPARATE_UNSTAKE_LABEL", "JUP_STAKE_ADD_NEEDS_JUP", "JUP_STAKE_ADD_UNSTAKING"].filter((name) => {
      const at = copy.indexOf(`export const ${name} =`);
      return !(at > 0 && copy.slice(copy.lastIndexOf("/**", at), at).includes("APPROVED by Ashot (2026-12-18; approved 2026-12-18)"));
    });
    add("JSF-9: the dialogs take the staked-SOL words where SOL has them (titles, amount labels, busy and ending words); JUP's own stay for Cancel Unstaking; the new strings are marked approved (Ashot, 2026-12-18)",
      sol.every(Boolean) && marked.length === 0 && !copy.includes("JUP_STAKE_WITHDRAW_FIRST_TIP"),
      `${sol.map((x, i) => (x ? "" : i)).filter((x) => x !== "").join(",") || "words ok"} | unmarked: ${marked.join(",") || "none"}`);
  }

  return checks;
}
