/**
 * In-app native SOL staking — the APP side: the browser's request, the app's own check of a plan, the
 * confirm step's state machine, its analytics events, its copy, and the walls around the wallet.
 *
 * The plans checked here carry REAL unsigned transactions (pages/stakeWalkthroughTransactions, compiled
 * offline by the real server builder), so the app's check runs on genuine bytes.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fetchStakeExecutionPlan, validateStakePlanShape, type StakeExecutionClientResult } from "../stakeExecution/stakeExecutionClient";
import type { StakeExecutionPlan } from "../stakeExecution/stakeExecutionContracts";
import {
  STAKE_FLOW_INITIAL, epochEndsInText, formatSolAmount, reduceStakeFlow, resolveStakePlan, sameShownTerms, stakeEventForTransition, stakeOffersRetry, stakeOffersReview,
  stakeReachedChain, type StakeEvent, type StakeFailureKey, type StakeFlowEvent, type StakeFlowState, type StakePhase, type StakePlanContext, type StakeTransitionContext,
} from "../stakeExecution/stakeFlow";
import { buildStakeReview, buildStakeWithdrawReview, buildUnstakeReview, stakeAccountReviews, stakeAmountLamportsFromSol, stakeApyText, stakeRowReviews, STAKE_REVIEW_COPY } from "../stakeExecution/stakeReviewModels";
import { nativeStakeAccountAction, nativeStakeAccountCooling } from "../../wallet/nativeStakePositionAssessment";
import { createConfirmationChecker } from "../../server/swapExecution/confirmationStatus";
import { fetchConfirmationState } from "../swapExecution/confirmationPolling";
import { STAKE_ACTIVATING_LABEL, STAKE_COOLING_LABEL, stakeRowUpdateLabel, stakeRowUpdatesAccessibleName, stakeRowUpdatesLabel, stakeShortDuration, stakeCoolingChipDetail, stakeCoolingInfo, stakeListActionLabel, stakeListMoreLabel, stakeListOpenLabel, stakeListStatusDetail, stakeListStatusLabel } from "../../state/approvedCopy";
import { isStakeUpdate, stakeAccountStatus, stakeAccountsDetail } from "../stakeExecution/stakeAccountsDetail";
import type { WalletPosition } from "../../wallet/walletPosition";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import { NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION, type StakeActionKind } from "../stakeExecution/nativeStakeVerification";
import {
  stakeAccountShort, stakeAccountSolscanLabel, stakeCompleteNote, stakeCompleteTitle, stakeContinueLabel, stakeEpochValue, stakeFailureCopy, stakeSubpageTitle, stakeUnstakeIntro, stakeVenueValue,
  type StakeFailureCopyKey,
} from "../../state/approvedCopy";
import { STAKE_STATES, stakeWalkthroughReview, stakeWalkthroughSeam, walkthroughStakePlan } from "../../pages/stakeWalkthroughFixtures";
import {
  WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS, WALKTHROUGH_STAKES, WALKTHROUGH_STAKE_WALLET, WALKTHROUGH_STAKE_WITHDRAW, WALKTHROUGH_UNSTAKES,
} from "../../pages/stakeWalkthroughTransactions";
import type { FixtureCheck } from "./fixtureCheck";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const WALLET = WALKTHROUGH_STAKE_WALLET;
const S = WALKTHROUGH_STAKES[0];
const U2 = WALKTHROUGH_UNSTAKES.find((t) => t.stakeAccounts.length === 2) as (typeof WALKTHROUGH_UNSTAKES)[number];
const U1 = WALKTHROUGH_UNSTAKES.find((t) => t.stakeAccounts.length === 1) as (typeof WALKTHROUGH_UNSTAKES)[number];
const W = WALKTHROUGH_STAKE_WITHDRAW;
const plan = (tx: typeof S): StakeExecutionPlan => walkthroughStakePlan(tx, NOW);
const ok = (p: StakeExecutionPlan): StakeExecutionClientResult => ({ ok: true, plan: p });
const addresses = (tx: typeof S) => tx.stakeAccounts.map((a) => a.address);
const stakeCtx: StakePlanContext = { kind: "stake", amountLamports: S.amountLamports, walletPublicKey: WALLET, nowMs: NOW };
const unstakeCtx = (tx: typeof S): StakePlanContext => ({ kind: "unstake", stakeAccounts: addresses(tx), walletPublicKey: WALLET, nowMs: NOW });
const withdrawCtx: StakePlanContext = { kind: "withdraw", stakeAccounts: addresses(W), walletPublicKey: WALLET, nowMs: NOW };
const verdict = (r: ReturnType<typeof resolveStakePlan>) => (r.ok ? "ok" : r.failure);
/** A deep copy with one thing changed. */
function changed(p: StakePlanShape, change: (copy: StakePlanShape) => void): StakeExecutionPlan {
  const copy = JSON.parse(JSON.stringify(p)) as StakePlanShape;
  change(copy);
  return copy as StakeExecutionPlan;
}
type StakePlanShape = StakeExecutionPlan & Record<string, unknown>;
const bump = (v: string, by: bigint) => (BigInt(v) + by).toString();

const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});

export async function runNativeStakeFlowFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  add("NSF-1: a plan's shape is checked before anything reads it — and a plan carrying a signer, a key or a signature is refused", (() => {
    const good = plan(S) as StakePlanShape;
    const bad = (change: (copy: StakePlanShape) => void) => validateStakePlanShape(changed(good, change));
    return validateStakePlanShape(good) === null && validateStakePlanShape(plan(U2)) === null && validateStakePlanShape(plan(W)) === null &&
      validateStakePlanShape(null) === "invalid_plan" && validateStakePlanShape("x") === "invalid_plan" &&
      bad((c) => { c.unsignedTransaction = ""; }) === "invalid_plan" &&
      bad((c) => { (c.terms as unknown as Record<string, unknown>).kind = "delegate"; }) === "invalid_plan" &&
      bad((c) => { c.terms.amountLamports = "1.5"; }) === "invalid_plan" &&
      bad((c) => { c.terms.rentLamports = "-1"; }) === "invalid_plan" &&
      bad((c) => { c.terms.stakeAccounts = []; }) === "invalid_plan" &&
      bad((c) => { c.terms.stakeAccounts[0].lamports = "many"; }) === "invalid_plan" &&
      bad((c) => { (c.terms as unknown as Record<string, unknown>).epoch = "1101"; }) === "invalid_plan" &&
      bad((c) => { c.terms.epochEndsInSeconds = -5; }) === "invalid_plan" &&
      bad((c) => { c.terms.solPriceUsd = -1; }) === "invalid_plan" &&
      bad((c) => { c.verification.simulatedWalletDeltaLamports = "about -12"; }) === "invalid_plan" &&
      bad((c) => { c.expiresAt = "soon"; }) === "invalid_plan" &&
      // No price is fine — it is display only.
      bad((c) => { c.terms.solPriceUsd = null; }) === null &&
      bad((c) => { c.signature = "abc"; }) === "forbidden_field_in_plan" &&
      bad((c) => { (c.terms as unknown as Record<string, unknown>).secretKey = "abc"; }) === "forbidden_field_in_plan";
  })(), "plan shape");

  add("NSF-2: the browser asks with an action, a wallet and an amount or accounts — never a validator or an authority — and every answer is classified", await (async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const respond = (status: number, body: unknown) => (async (url: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
    const stakeRequest = { actionId: "a1", kind: "stake" as const, walletPublicKey: WALLET, amountLamports: S.amountLamports };
    const unstakeRequest = { actionId: "a2", kind: "unstake" as const, walletPublicKey: WALLET, stakeAccounts: addresses(U2) };
    const ask = async (status: number, body: unknown) => { const r = await fetchStakeExecutionPlan(stakeRequest, { fetchImpl: respond(status, body), apiBase: "https://x.test" }); return r.ok ? "ok" : `${r.error}${r.availableRaw != null ? `:${r.availableRaw}` : ""}`; };
    const good = await fetchStakeExecutionPlan(stakeRequest, { fetchImpl: respond(200, plan(S)), apiBase: "https://x.test" });
    await fetchStakeExecutionPlan(unstakeRequest, { fetchImpl: respond(200, plan(U2)), apiBase: "" });
    const keys = (i: number) => Object.keys(sent[i].body).sort().join(",");
    const thrown = await fetchStakeExecutionPlan(stakeRequest, { fetchImpl: (async () => { throw new Error("network"); }) as typeof fetch, apiBase: "" });
    const aborted = await fetchStakeExecutionPlan(stakeRequest, { fetchImpl: (async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; }) as typeof fetch, apiBase: "" });
    return good.ok && sent[0].url === "https://x.test/api/stake-execute" && sent[1].url === "/api/stake-execute" &&
      keys(0) === "actionId,amountLamports,kind,walletPublicKey" && keys(1) === "actionId,kind,stakeAccounts,walletPublicKey" &&
      (await ask(503, { error: "execution_disabled" })) === "disabled" && (await ask(503, { error: "unavailable" })) === "unavailable" &&
      (await ask(422, { error: "insufficient_sol", availableRaw: "363412345" })) === "insufficient_sol:363412345" &&
      // Only plain digits are ever kept from the server's figure.
      (await ask(422, { error: "insufficient_sol", availableRaw: "<b>1</b>" })) === "insufficient_sol" &&
      (await ask(422, { error: "below_minimum" })) === "below_minimum" && (await ask(422, { error: "already_unstaking" })) === "already_unstaking" &&
      (await ask(422, { error: "cooling_down" })) === "cooling_down" && (await ask(422, { error: "locked" })) === "locked" &&
      (await ask(422, { error: "not_your_stake_account" })) === "not_your_stake_account" && (await ask(422, { error: "something_new" })) === "unavailable" &&
      (await ask(400, { error: "destination_not_selectable" })) === "rejected_request" && (await ask(500, {})) === "http_error" &&
      (await ask(200, { planId: "x" })) === "invalid_plan" && (await ask(200, { ...plan(S), signer: "x" })) === "forbidden_field_in_plan" &&
      !thrown.ok && thrown.error === "unavailable" && !aborted.ok && aborted.error === "aborted";
  })(), "client");

  add("NSF-3: the app's own check accepts a real stake, a real unstake and a real withdrawal — to the lamport", (() =>
    verdict(resolveStakePlan(ok(plan(S)), stakeCtx)) === "ok" &&
    verdict(resolveStakePlan(ok(plan(U1)), unstakeCtx(U1))) === "ok" &&
    verdict(resolveStakePlan(ok(plan(U2)), unstakeCtx(U2))) === "ok" &&
    // The accounts may be listed in any order; they must be the same set.
    verdict(resolveStakePlan(ok(plan(U2)), { ...unstakeCtx(U2), stakeAccounts: [...addresses(U2)].reverse() } as StakePlanContext)) === "ok" &&
    verdict(resolveStakePlan(ok(plan(W)), withdrawCtx)) === "ok"
  )(), "accepts real plans");

  add("NSF-4: the app's own check refuses a plan that is not exactly what was asked, whatever the server says", (() => {
    const s = plan(S) as StakePlanShape, u = plan(U2) as StakePlanShape, w = plan(W) as StakePlanShape;
    const stake = (change: (c: StakePlanShape) => void, ctx: StakePlanContext = stakeCtx) => verdict(resolveStakePlan(ok(changed(s, change)), ctx));
    const unstake = (change: (c: StakePlanShape) => void, ctx: StakePlanContext = unstakeCtx(U2)) => verdict(resolveStakePlan(ok(changed(u, change)), ctx));
    const withdraw = (change: (c: StakePlanShape) => void) => verdict(resolveStakePlan(ok(changed(w, change)), withdrawCtx));
    const V = "verification_failed";
    return stake(() => {}) === "ok" &&
      // Not the action, the validator or the amount that was asked for.
      stake(() => {}, { ...stakeCtx, amountLamports: bump(S.amountLamports, 1n) } as StakePlanContext) === V &&
      stake((c) => { c.terms.voteAccount = WALLET; }) === V &&
      verdict(resolveStakePlan(ok(plan(S)), withdrawCtx)) === V && verdict(resolveStakePlan(ok(plan(W)), stakeCtx)) === V &&
      // Built for another wallet.
      stake(() => {}, { ...stakeCtx, walletPublicKey: W.stakeAccounts[0].address } as StakePlanContext) === V &&
      // Out of date.
      stake((c) => { c.expiresAt = new Date(NOW).toISOString(); }) === "expired" &&
      // A figure that does not agree with the transaction, or with the other figures — one lamport is enough.
      stake((c) => { c.terms.amountLamports = bump(S.amountLamports, 1n); }, { ...stakeCtx, amountLamports: bump(S.amountLamports, 1n) } as StakePlanContext) === V &&
      stake((c) => { c.terms.rentLamports = bump(S.rentLamports, 1n); }) === V &&
      stake((c) => { c.terms.rentLamports = "0"; }) === V &&
      stake((c) => { c.terms.networkFeeLamports = bump(c.terms.networkFeeLamports, 1n); }) === V &&
      stake((c) => { c.verification.simulatedWalletDeltaLamports = bump(c.verification.simulatedWalletDeltaLamports, -1n); }) === V &&
      stake((c) => { c.terms.stakeAccounts[0].lamports = bump(c.terms.stakeAccounts[0].lamports, 1n); }) === V &&
      // The new stake account is the one the TRANSACTION creates, not one the plan merely names.
      stake((c) => { c.terms.stakeAccounts[0].address = U1.stakeAccounts[0].address; }) === V &&
      // Someone else's transaction under honest-looking terms.
      stake((c) => { c.unsignedTransaction = w.unsignedTransaction; }) === V &&
      stake((c) => { c.unsignedTransaction = "AAAA"; }) === V &&
      // Unstake: not the accounts that were ticked — one more, one fewer, or another.
      unstake(() => {}) === "ok" &&
      unstake(() => {}, unstakeCtx(U1)) === V &&
      unstake(() => {}, { kind: "unstake", stakeAccounts: [...addresses(U2), W.stakeAccounts[0].address], walletPublicKey: WALLET, nowMs: NOW }) === V &&
      unstake((c) => { c.terms.stakeAccounts[1].address = W.stakeAccounts[0].address; }) === V &&
      unstake((c) => { c.terms.amountLamports = bump(c.terms.amountLamports, 1n); }) === V &&
      unstake((c) => { c.terms.rentLamports = "1"; }) === V &&
      unstake((c) => { c.unsignedTransaction = (plan(U1) as StakePlanShape).unsignedTransaction; }) === V &&
      // An unstake whose simulation moved SOL out of the wallet beyond the fee.
      unstake((c) => { c.verification.simulatedWalletDeltaLamports = bump(c.verification.simulatedWalletDeltaLamports, -1n); }) === V &&
      // Withdraw: less arrives than stated.
      withdraw(() => {}) === "ok" &&
      withdraw((c) => { c.terms.stakeAccounts[0].lamports = bump(c.terms.stakeAccounts[0].lamports, -1n); }) === V &&
      withdraw((c) => { c.verification.simulatedWalletDeltaLamports = bump(c.verification.simulatedWalletDeltaLamports, -1n); }) === V &&
      // A fee overstated by a lamport with the wallet's change adjusted to match: every figure agrees
      // with every other — only reading the fee from the transaction itself catches it.
      stake((c) => { c.terms.networkFeeLamports = bump(c.terms.networkFeeLamports, 1n); c.verification.simulatedWalletDeltaLamports = bump(c.verification.simulatedWalletDeltaLamports, -1n); }) === V &&
      // An UNSTAKE transaction presented as a withdrawal of the same account, with self-consistent
      // terms (the fee is even the transaction's own): only the rule set, run on the bytes, catches it.
      (() => {
        const u1 = plan(U1) as StakePlanShape;
        const disguised = changed(u1, (c) => {
          c.terms.kind = "withdraw";
          c.verification.simulatedWalletDeltaLamports = (BigInt(c.terms.amountLamports) - BigInt(c.terms.networkFeeLamports)).toString();
        });
        return verdict(resolveStakePlan(ok(disguised), { kind: "withdraw", stakeAccounts: addresses(U1), walletPublicKey: WALLET, nowMs: NOW })) === V;
      })() &&
      // What the server refuses is passed on by name; anything else is "couldn't prepare".
      verdict(resolveStakePlan({ ok: false, error: "below_minimum" }, stakeCtx)) === "below_minimum" &&
      verdict(resolveStakePlan({ ok: false, error: "cooling_down" }, withdrawCtx)) === "cooling_down" &&
      verdict(resolveStakePlan({ ok: false, error: "invalid_plan" }, stakeCtx)) === V &&
      verdict(resolveStakePlan({ ok: false, error: "forbidden_field_in_plan" }, stakeCtx)) === V &&
      verdict(resolveStakePlan({ ok: false, error: "disabled" }, stakeCtx)) === "unavailable" &&
      (() => { const r = resolveStakePlan({ ok: false, error: "insufficient_sol", availableRaw: "42" }, stakeCtx); return !r.ok && r.failure === "insufficient_sol" && r.availableRaw === "42"; })();
  })(), "refuses mismatched plans");

  add("NSF-5: the confirm step — one approval per plan, no retry once a transaction may land, and a decline returns to the review", (() => {
    const run = (events: StakeFlowEvent[], from: StakeFlowState = STAKE_FLOW_INITIAL) => events.reduce(reduceStakeFlow, from);
    const p = plan(S);
    const planOk: StakeFlowEvent = { type: "plan", resolution: { ok: true, plan: p } };
    const sent: StakeFlowEvent = { type: "submitted", outcome: { kind: "submitted", signature: "sig" } };
    const ready = run([{ type: "prepare" }, planOk]);
    const confirming = run([{ type: "approve" }, sent], ready);
    const declined = run([{ type: "approve" }, { type: "submitted", outcome: { kind: "declined" } }], ready);
    const timedOut = run([{ type: "confirm_timeout" }], confirming);
    const reverted = run([{ type: "confirmation", state: "failed" }], confirming);
    const short = run([{ type: "prepare" }, { type: "plan", resolution: { ok: false, failure: "insufficient_sol", availableRaw: "42" } }]);
    const retryable: StakeFailureKey[] = ["unavailable", "expired", "submit_failed", "reverted"];
    const all: StakeFailureKey[] = ["unavailable", "insufficient_sol", "below_minimum", "already_unstaking", "cooling_down", "locked", "not_your_stake_account", "verification_failed", "expired", "declined", "submit_failed", "reverted", "confirm_timeout"];
    return ready.phase === "ready" && ready.plan === p &&
      // Approve does nothing without a ready plan; a second approve does nothing.
      run([{ type: "approve" }]).phase === "idle" && run([{ type: "approve" }, { type: "approve" }], ready).phase === "awaiting_wallet" &&
      confirming.phase === "confirming" && confirming.signature === "sig" && stakeReachedChain(confirming) && !stakeReachedChain(ready) &&
      run([{ type: "confirmation", state: "confirmed" }], confirming).phase === "confirmed" &&
      // Only an unapproved plan expires.
      run([{ type: "expire" }], ready).failure === "expired" && run([{ type: "expire" }], confirming).phase === "confirming" &&
      // Nothing can restart or reset the step while the wallet or the chain is answering.
      run([{ type: "prepare" }], confirming) === confirming && run([{ type: "reset" }], confirming) === confirming &&
      // A timeout may still land: it keeps its signature and offers no way to start another.
      timedOut.failure === "confirm_timeout" && timedOut.signature === "sig" && run([{ type: "prepare" }], timedOut) === timedOut &&
      reverted.failure === "reverted" && run([{ type: "prepare" }], reverted).phase === "preparing" &&
      declined.failure === "declined" && stakeOffersReview("declined") && !stakeOffersRetry("declined") && run([{ type: "prepare" }], declined).phase === "preparing" &&
      short.failure === "insufficient_sol" && short.availableRaw === "42" && run([{ type: "prepare" }], short) === short &&
      all.every((f) => stakeOffersRetry(f) === retryable.includes(f)) && all.filter(stakeOffersReview).join() === "declined";
  })(), "state machine");

  add("NSF-6: analytics — a closed set of events that never carries an amount, an address or a signature", (() => {
    const base: StakeTransitionContext = { kind: "stake", failure: null, accounts: 1, sinceApprovalMs: 2500, alreadyOpened: false, alreadyReady: false };
    const ev = (a: StakePhase, b: StakePhase, over: Partial<StakeTransitionContext> = {}) => JSON.stringify(stakeEventForTransition(a, b, { ...base, ...over }));
    const kinds: StakeActionKind[] = ["stake", "unstake", "withdraw"];
    const phases: StakePhase[] = ["idle", "preparing", "ready", "awaiting_wallet", "confirming", "confirmed", "failed"];
    const failures: Array<StakeFailureKey | null> = [null, "unavailable", "insufficient_sol", "below_minimum", "already_unstaking", "cooling_down", "locked", "not_your_stake_account", "verification_failed", "expired", "declined", "submit_failed", "reverted", "confirm_timeout"];
    const events: StakeEvent[] = [];
    for (const kind of kinds) for (const a of phases) for (const b of phases) for (const failure of failures) {
      const e = stakeEventForTransition(a, b, { ...base, kind, failure, accounts: 3 });
      if (e) events.push(e);
    }
    const names = new Set(events.map((e) => e.name));
    const allNames = ["stake_confirm_opened", "stake_terms_ready", "stake_approved", "stake_submitted", "stake_confirmed", "stake_declined", "stake_confirm_timeout", "stake_not_offered", "stake_failed"];
    const allowedKeys = new Set(["name", "kind", "accounts", "reason", "durationMs"]);
    const closed = events.every((e) => Object.keys(e).every((k) => allowedKeys.has(k)));
    // Every value is one of our own words or a small number — nothing a wallet, an account or a transaction could be recognised by.
    const clean = events.every((e) => Object.values(e).every((v) => (typeof v === "number" && v >= 0 && v < 1e7) || (typeof v === "string" && /^[a-z_]{3,30}$/.test(v))));
    const seam = readFileSync(join(root, "components/swapExecution/swapFlowEvents.ts"), "utf8");
    return ev("idle", "preparing") === '{"name":"stake_confirm_opened","kind":"stake"}' &&
      ev("preparing", "ready", { kind: "unstake", accounts: 3 }) === '{"name":"stake_terms_ready","kind":"unstake","accounts":3}' &&
      ev("awaiting_wallet", "confirming") === '{"name":"stake_submitted","kind":"stake"}' &&
      ev("confirming", "confirmed") === '{"name":"stake_confirmed","kind":"stake","durationMs":2500}' &&
      ev("awaiting_wallet", "failed", { failure: "declined" }) === '{"name":"stake_declined","kind":"stake"}' &&
      ev("confirming", "failed", { failure: "reverted" }) === '{"name":"stake_failed","kind":"stake","reason":"reverted"}' &&
      ev("preparing", "failed", { failure: "below_minimum" }) === '{"name":"stake_not_offered","kind":"stake","reason":"below_minimum"}' &&
      // A retry is not a second arrival; no phase change is no event.
      ev("failed", "preparing", { alreadyOpened: true }) === "null" && ev("preparing", "ready", { alreadyReady: true }) === "null" && ev("ready", "ready") === "null" &&
      closed && clean && allNames.every((n) => names.has(n as StakeEvent["name"])) && names.size === allNames.length &&
      /\| StakeEvent;/.test(seam);
  })(), "events");

  add("NSF-7: copy — every ending says what happened to the SOL, an unstake is “Started” not “Complete”, and labels follow the app’s conventions", (() => {
    const kinds: StakeActionKind[] = ["stake", "unstake", "withdraw"];
    const keys: StakeFailureCopyKey[] = ["unavailable", "insufficient_sol", "below_minimum", "already_unstaking", "cooling_down", "locked", "not_your_stake_account", "verification_failed", "expired", "declined", "submit_failed", "reverted", "confirm_timeout"];
    const every = kinds.flatMap((k) => keys.map((f) => stakeFailureCopy(k, f, { amountText: "12.4 SOL", availableText: "0.3634 SOL" })));
    const titleCase = (t: string) => t.split(" ").every((w) => /^[A-Z“”‘’]/.test(w) || ["for", "the", "to", "in", "of", "a"].includes(w));
    const nothingMoved: StakeFailureCopyKey[] = ["unavailable", "below_minimum", "already_unstaking", "cooling_down", "locked", "not_your_stake_account", "verification_failed", "expired", "declined", "submit_failed"];
    return every.every((c) => c.title.length > 0 && c.desc.length > 0 && !/[≈]|undefined|null/.test(c.title + c.desc) && titleCase(c.title)) &&
      kinds.every((k) => nothingMoved.every((f) => /funds haven’t moved/.test(stakeFailureCopy(k, f).desc))) &&
      // A revert names where the SOL is; a timeout never says nothing moved.
      /still in your wallet/.test(stakeFailureCopy("stake", "reverted").desc) && /still staked/.test(stakeFailureCopy("unstake", "reverted").desc) &&
      kinds.every((k) => !/haven’t moved/.test(stakeFailureCopy(k, "confirm_timeout").desc)) &&
      stakeFailureCopy("stake", "insufficient_sol", { amountText: "12.4 SOL", availableText: "0.3634 SOL" }).desc === "You’re trying to stake 12.4 SOL, but only 0.3634 SOL is available in your wallet. Add SOL to continue." &&
      // Without figures the sentence says the same and guesses nothing.
      !/\d/.test(stakeFailureCopy("stake", "insufficient_sol").desc) &&
      stakeFailureCopy("stake", "declined").title === "Stake Canceled" && stakeFailureCopy("withdraw", "expired").title === "Your Withdrawal Timed Out" &&
      kinds.map((k) => stakeContinueLabel(k)).join() === "Stake,Unstake,Withdraw" && kinds.map(stakeSubpageTitle).join() === "Review Stake,Review Unstake,Review Withdrawal" &&
      kinds.map(stakeCompleteTitle).join() === "Staking Confirmed,Unstaking Started,Withdrawal Complete" &&
      stakeCompleteNote("stake", "Jupiter", "about 35 hours") === "Your SOL is staked with Jupiter. It starts earning in about 35 hours." &&
      stakeCompleteNote("unstake", "Jupiter", null) === "Your SOL will be ready to withdraw when the current epoch ends." &&
      // No duration is written in anywhere: without a measured one, the copy names the event only.
      stakeCompleteNote("stake", "Jupiter", null) === "Your SOL is staked with Jupiter. It starts earning when the current epoch ends." &&
      !/\d\s*days?\b/.test(stakeUnstakeIntro(1) + stakeUnstakeIntro(3) + STAKE_REVIEW_COPY.stakeFacts.join(" ")) &&
      stakeVenueValue("stake", "Jupiter") === "Jupiter" && stakeVenueValue("unstake", "Jupiter") === "Jupiter" &&
      // A withdrawal's confirm step has no "To — Your wallet" row at all.
      /\{kind !== "withdraw" && \(\s*<div className="review-modal__metric">\s*<dt className="review-modal__metric-label">\{stakeVenueLabel\(kind\)\}<\/dt>/.test(readFileSync(join(root, "components/stake/StakeConfirmSheet.tsx"), "utf8")) &&
      stakeEpochValue("about 35 hours") === "In about 35 hours" && stakeEpochValue(null) === "When the current epoch ends" &&
      // The Unstake review's description (Ashot's wording, 2026-12-01): two lines; the period's estimate is the LIVE
      // epoch length, and with none the sentence names no time. One stake: nothing to select.
      stakeUnstakeIntro(3, "about 1 day") === "Select one or more stakes. Each selected stake will be unstaked in full.\nYour SOL will become available after the unstaking period, estimated at about 1 day." &&
      stakeUnstakeIntro(3) === "Select one or more stakes. Each selected stake will be unstaked in full.\nYour SOL will become available after the unstaking period." &&
      // One stake: one sentence, in Ashot's words (2026-12-01). Without a live figure it names no time.
      stakeUnstakeIntro(1, "about 1 day") === "Your entire stake will be unstaked and is expected to be ready to withdraw in about 1 day." &&
      stakeUnstakeIntro(1, null) === "Your entire stake will be unstaked and is expected to be ready to withdraw after the unstaking period." &&
      STAKE_REVIEW_COPY.unstakeFacts.join("|") === "No unstaking fee|Once ready, select Withdraw in your Portfolio to move the SOL to your wallet." &&
      stakeAccountShort("2Qx9KxbLSfRWHyNu8XDHAc6tBZj1ZQ9TrCpX9sdQemEK") === "2Qx9…emEK";
  })(), "copy");

  // AMENDED 2026-12-05 (Ashot, "the same as Kamino"): the Portfolio row's Stake More has ONE typed amount
  // field (in StakeReviewModal, shown only with `amountEntry`). Unstake keeps its checkbox picker, the only other input.
  add("NSF-8: only the flow container can reach the wallet — and the only typed field is the row's one amount field", (() => {
    const files = walk(root);
    const rel = (f: string) => f.slice(root.length + 1);
    const importing = (re: RegExp) => files.filter((f) => re.test(readFileSync(f, "utf8"))).map(rel).sort();
    const src = (p: string) => readFileSync(join(root, p), "utf8");
    const flow = src("components/stake/StakeFlowSection.tsx");
    const stakeUi = ["components/stake/StakeReviewModal.tsx", "components/stake/StakeExecutionSection.tsx", "components/stake/StakeConfirmSheet.tsx", "components/stake/StakeFlowSection.tsx"].map(src).join("\n");
    return importing(/import[^;]*from "[^"]*useWalletStakeSubmitter"/).join() === "components/stake/StakeFlowSection.tsx" &&
      // The review surface provides a seam, and with a seam the real submitter is never the one used.
      /const submit = seam \? seam\.submit : walletSubmit;/.test(flow) && /const planFetcher = seam\?\.planFetcher \?\? fetchStakeExecutionPlan;/.test(flow) &&
      /StakeExecutionSeamContext\.Provider value=\{stakeSeam\}/.test(src("pages/SwapWalkthroughPage.tsx")) &&
      !/useWalletStakeSubmitter|wallet-adapter/.test(src("pages/stakeWalkthroughFixtures.ts")) &&
      // Demo Mode and a frozen state never approve; an aged-out plan is not sent; one press, one request.
      /if \(frozen \|\| demo \|\| sendingRef\.current \|\| state\.phase !== "ready" \|\| state\.plan == null \|\| submit == null\) return;/.test(flow) &&
      /if \(!\(Date\.parse\(state\.plan\.expiresAt\) > Date\.now\(\)\)\) \{ dispatch\(\{ type: "expire" \}\); return; \}/.test(flow) &&
      // The only inputs anywhere in the staking UI: the checkboxes that pick whole stake accounts, and the row's ONE
      // amount field — inside the `entry && assessment` branch, decimal text kept by sanitizeSolInput.
      (stakeUi.match(/<input\b/g) ?? []).length === 2 && /<input id=\{id\} type="checkbox"/.test(stakeUi) && !/<textarea|contentEditable|type="number"/.test(stakeUi) &&
      (stakeUi.match(/type="text"/g) ?? []).length === 1 && /\{entry && assessment && \(/.test(stakeUi) && /setText\(sanitizeSolInput\(e\.target\.value\)\)/.test(stakeUi) &&
      // The app's staking code never builds or changes a transaction, and never names a validator in a request.
      !/TransactionMessage|compileToV0Message|\.sign\(|partialSign/.test(stakeUi + src("suggestions/stakeExecution/stakeExecutionClient.ts") + src("suggestions/stakeExecution/stakeFlow.ts")) &&
      !/voteAccount|validator/i.test(src("suggestions/stakeExecution/stakeExecutionClient.ts").split("export async function fetchStakeExecutionPlan")[1].split("let res")[0].replace(/\/\/.*$/gm, ""));
  })(), "walls");

  add("NSF-9: amounts shown are never more than is there, timing is always “about”, and the reviews list whole stake accounts", (() => {
    const a = (n: string, lamports: string) => ({ address: n, lamports });
    const A1 = WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS[0].address, A2 = WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS[1].address, A3 = WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS[2].address;
    const un = buildUnstakeReview({ id: "u", accounts: [a(A1, "5"), a(A2, "9000000000"), a(A3, "7000000000"), a("not an address", "5"), a(W.stakeAccounts[0].address, "0")], solPriceUsd: 150 });
    const many = Array.from({ length: 12 }, (_, i) => a(A1.slice(0, -2) + String.fromCharCode(65 + i) + "x", String(1_000_000_000 + i)));
    const wd = buildStakeWithdrawReview({ id: "w", accounts: many });
    const st = buildStakeReview({ id: "s", amountLamports: "12400000000", apyPct: 4.8249, solPriceUsd: 150 });
    return formatSolAmount("5611876316") === "5.6118" && formatSolAmount("12400000000") === "12.4" && formatSolAmount("1234567999999999") === "1,234,567.9999" &&
      formatSolAmount("99999") === "0.000099999" && formatSolAmount("0") === "0" && formatSolAmount("1e9") === null && formatSolAmount("-5") === null &&
      epochEndsInText(126_000) === "about 35 hours" && epochEndsInText(3_600) === "about 1 hour" && epochEndsInText(1_200) === "less than an hour" &&
      epochEndsInText(172_800) === "about 2 days" && epochEndsInText(150_000) === "about 1.5 days" && epochEndsInText(null) === null && epochEndsInText(-1) === null && epochEndsInText(Number.NaN) === null &&
      stakeAmountLamportsFromSol(12.4) === "12400000000" && stakeAmountLamportsFromSol(1.23456789) === "1234500000" && stakeAmountLamportsFromSol(0.00001) === null &&
      stakeAmountLamportsFromSol(0) === null && stakeAmountLamportsFromSol(Number.NaN) === null && stakeAmountLamportsFromSol(-3) === null &&
      stakeApyText(4.8249) === "~4.82%" && stakeApyText(0) === null && stakeApyText(null) === null &&
      // Largest first; anything that is not a real account with a balance is left out.
      un != null && un.kind === "unstake" && (un.accounts ?? []).map((x) => x.lamports).join() === "9000000000,7000000000,5" && un.apyText === null &&
      buildUnstakeReview({ id: "u", accounts: [] }) === null && buildStakeWithdrawReview({ id: "w", accounts: [a("x", "1")] }) === null &&
      // A withdrawal takes back everything one transaction can hold.
      wd != null && (wd.accounts ?? []).length === NATIVE_STAKE_MAX_ACCOUNTS_PER_TRANSACTION && (wd.accounts ?? [])[0].lamports === "1000000011" &&
      st.kind === "stake" && st.amountLamports === "12400000000" && st.apyText === "~4.82%";
  })(), "display and reviews");

  add("NSF-10: every gallery state opens, and what its pretend server hands back passes the app's own check", await (async () => {
    const keys = STAKE_STATES.map((x) => x.key);
    const unique = new Set(keys).size === keys.length;
    const reviews = STAKE_STATES.every((x) => { const r = stakeWalkthroughReview(x); return r.kind === x.tx.kind && r.title.length > 0 && (r.kind === "stake" ? r.amountLamports === x.tx.amountLamports : (r.accounts ?? []).length > 0); });
    let served = true;
    for (const x of STAKE_STATES.filter((y) => y.live?.plan === "ok" || y.preset != null)) {
      const seam = stakeWalkthroughSeam({ ...x, live: { plan: "ok", wallet: "approve", chain: "confirmed" } });
      const request = x.tx.kind === "stake"
        ? { actionId: "g", kind: "stake" as const, walletPublicKey: WALLET, amountLamports: x.tx.amountLamports }
        : { actionId: "g", kind: x.tx.kind, walletPublicKey: WALLET, stakeAccounts: addresses(x.tx) };
      const result = await seam.planFetcher(request);
      const ctx: StakePlanContext = x.tx.kind === "stake"
        ? { kind: "stake", amountLamports: x.tx.amountLamports, walletPublicKey: WALLET, nowMs: Date.now() }
        : { kind: x.tx.kind, stakeAccounts: addresses(x.tx), walletPublicKey: WALLET, nowMs: Date.now() };
      if (verdict(resolveStakePlan(result, ctx)) !== "ok") served = false;
    }
    // Whatever is ticked in the three-account picker can be prepared: one transaction per combination.
    const combinations = WALKTHROUGH_UNSTAKES.length === 2 ** WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS.length - 1;
    // The pretend server cannot prepare what it was not asked for from its list.
    const seam = stakeWalkthroughSeam(STAKE_STATES[0]);
    const other = await seam.planFetcher({ actionId: "g", kind: "stake", walletPublicKey: WALLET, amountLamports: "777" });
    return unique && reviews && served && combinations && !other.ok && other.error === "unavailable" && seam.walletPublicKey === WALLET &&
      stakeWalkthroughSeam(STAKE_STATES.find((x) => x.key === "review-no-wallet") as (typeof STAKE_STATES)[number]).walletPublicKey === null;
  })(), "gallery");

  add("NSF-11: the Portfolio offers Unstake and Withdraw only on stake with the approved validator, only for accounts that can take that action now", (() => {
    const ME = "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L", OTHER = "Vote111111111111111111111111111111111111111";
    const base = { owned: true, wallet: ME, authorizedStaker: ME, authorizedWithdrawer: ME, lockupState: "unlocked", freshness: "fresh", lifecycleState: "active", totalLamports: 5_000_000_000 } as Parameters<typeof nativeStakeAccountAction>[0];
    const act = (over: Partial<typeof base>) => nativeStakeAccountAction({ ...base, ...over });
    const perAccount = act({}) === "unstake" && act({ lifecycleState: "activating" }) === "unstake" && act({ lifecycleState: "inactive" }) === "withdraw" &&
      // Still cooling: nothing to do until the epoch ends.
      act({ lifecycleState: "deactivating" }) === "none" && act({ lifecycleState: "unresolved" }) === "none" && act({ lifecycleState: "initialized_not_delegated" }) === "none" &&
      act({ lifecycleState: "inactive", totalLamports: 0 }) === "none" &&
      // Anything the wallet does not fully control, that is locked, or that was not read freshly: nothing is offered.
      // Both authorities must be this wallet — read from the authorities themselves.
      act({ authorizedStaker: OTHER }) === "none" && act({ authorizedWithdrawer: OTHER, owned: false }) === "none" && act({ authorizedWithdrawer: OTHER }) === "none" &&
      act({ authorizedStaker: null }) === "none" && act({ authorizedStaker: null, authorizedWithdrawer: null }) === "none" &&
      // Jupiter's own staking names the wallet as the lockup's custodian on every account it creates. With no
      // lockup in force that changes nothing: the wallet holds both authorities, so the stake can be unstaked.
      nativeStakeAccountAction({ ...base, controlState: "wallet_is_custodian" } as Parameters<typeof nativeStakeAccountAction>[0]) === "unstake" &&
      act({ lockupState: "locked_by_epoch" }) === "none" && act({ lockupState: "custodian_override_required" }) === "none" && act({ lockupState: "unresolved" }) === "none" &&
      act({ freshness: "stale" }) === "none" && act({ owned: false }) === "none";
    const [A, B, C] = WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS;
    const D = W.stakeAccounts[0];
    const row = (vote: string | null, accounts: Array<{ address: string; lamports: string; action: "unstake" | "withdraw" | "none"; cooling?: boolean }> | undefined, type = "stake") => ({
      id: "stake-row", source: "wallet", type, symbol: "SOL", name: "Staked SOL", decimals: 9, priceUsd: 150, detection: "native_stake", protocol: "Jupiter",
      stake: { voteAccount: vote, ...(accounts ? { accounts } : {}) },
    }) as unknown as WalletPosition;
    const mixed = stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [
      { ...A, action: "unstake" }, { ...B, action: "unstake" }, { ...C, action: "none" }, { ...D, action: "withdraw" },
    ]));
    const onlyStaked = stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake" }]));
    const cooling = stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "none", cooling: true }]));
    const coolingOf = (over: Partial<typeof base>) => nativeStakeAccountCooling({ ...base, ...over });
    const otherValidator = stakeRowReviews(row("Vote111111111111111111111111111111111111111", [{ ...A, action: "unstake" }, { ...D, action: "withdraw" }]));
    const noDetail = stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, undefined));
    const kaminoRow = stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake" }], "protocol"));
    const src = (f: string) => readFileSync(join(root, f), "utf8");
    const card = src("components/EarningAssetsCard.tsx"), portfolio = src("components/RealWalletPortfolio.tsx"), staked = src("components/PortfolioStakedAssets.tsx");
    const menu = src("components/RowActionsMenu.tsx");
    const gallery = src("pages/SwapWalkthroughPage.tsx");
    return perAccount &&
      // Exactly the accounts that can take each action; the rest are left alone.
      (mixed.unstake?.accounts ?? []).map((a) => a.address).sort().join() === [A.address, B.address].sort().join() && mixed.unstake?.solPriceUsd === 150 &&
      (mixed.withdraw?.accounts ?? []).map((a) => a.address).join() === D.address && mixed.withdraw?.kind === "withdraw" &&
      onlyStaked.unstake != null && onlyStaked.withdraw === null &&
      cooling.unstake === null && cooling.withdraw === null &&
      // Another validator's stake, a row without per-account detail, or a row that is not native stake: Manage only.
      otherValidator.unstake === null && otherValidator.withdraw === null && noDetail.unstake === null && noDetail.withdraw === null &&
      kaminoRow.unstake === null && kaminoRow.withdraw === null &&
      // The row's control is a real button that opens the review; closing after a transaction tells the host, which re-reads the wallet.
      // NO BUTTONS IN THE ROW (Ashot, 2026-12-01): one More button opens the row's menu — its in-app actions, or
      // "Manage" (a link out) only when there is nothing else. The menu is Smith AI's, placed against the viewport.
      /const menuItems: RowMenuItem\[\] = inAppActions\.length > 0\s*\? inAppActions\.map\(\(a\) => \(\{ kind: "button", label: a\.label, accessibleName: a\.accessibleName, onClick: a\.onClick, \.\.\.\(a\.disabled \? \{ disabled: true, \.\.\.\(a\.disabledReason \? \{ disabledReason: a\.disabledReason \} : \{\}\) \} : \{\}\) \}\)\)\s*: manageUrl && !nothingWhileInState\s*\? \[\{ kind: "external-link", label: "Manage", href: manageUrl,/.test(card) &&
      // A row that is ONLY unstaking offers nothing, not even Manage: its More button is shown, disabled.
      /const nothingWhileInState = status\?\.blocksMenu === true && inAppActions\.length === 0;/.test(card) &&
      /\{\(menuItems\.length > 0 \|\| nothingWhileInState\) && \(\s*<RowActionsMenu label=\{[\s\S]{0,120}\} items=\{menuItems\} disabled=\{nothingWhileInState\} \/>/.test(card) &&
      /disabled=\{disabled\}/.test(menu) && !/ManageHandoff|portfolio-table__manage/.test(card) &&
      // While its menu is open the More button keeps its active look — hover does not replace it.
      /\.onboarding-more__btn\[aria-expanded="true"\],\s*\.onboarding-more__btn\[aria-expanded="true"\]:hover:not\(:disabled\),\s*\.onboarding-more__btn\[aria-expanded="true"\]:focus-visible \{/.test(src("styles/dashboard.css")) &&
      /className=\{trigger \? trigger\.className : "onboarding-undo onboarding-more__btn"\}/.test(menu) && /className="onboarding-menu portfolio-table__menu"/.test(menu) && /role="menuitem"/.test(menu) &&
      /style=\{\{ position: "fixed"/.test(menu) && /target="_blank"\s+rel="noopener noreferrer"/.test(menu) &&
      // The chip's words: label, then its time where it has one — no dot.
      /\{status\.detail \? `\$\{status\.label\} \$\{status\.detail\}` : status\.label\}/.test(card) && !/status-dot|•/.test(card.slice(card.indexOf("<span className=\"portfolio-table__row-actions\">"))) &&
      STAKE_ACTIVATING_LABEL === "Activating" && stakeListStatusLabel("activating") === STAKE_ACTIVATING_LABEL &&
      stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake" }])).activating === false &&
      stakeRowReviews(row("Vote111111111111111111111111111111111111111", [{ ...A, action: "unstake", state: "activating" } as never])).activating === false &&
      (stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake", state: "activating" } as never])).unstake?.accounts?.length ?? 0) === 1 &&
      // ONE CHIP, the Top Pick chip's look (Ashot, 2026-12-02): badge badge--info, a button that opens the stake list.
      // One KIND of update → its own words ("Unstaking ~14 hours"); two or three kinds → "2 updates" / "3 updates".
      /className=\{`badge badge--\$\{status\.tone \?\? "info"\} portfolio-table__updates portfolio-table__updates--button`\}/.test(card) &&
      // Not hoverable (Ashot, 2026-12-02): the chip has no hover look of its own.
      !/\.portfolio-table__updates--button:hover/.test(src("styles/dashboard.css")) &&
      // GREY while waiting (unstaking, activating): the lightest grey fill with primary text — not amber, which read as
      // an error; blue (Top Pick) for "Ready to withdraw" and "N updates". Same grey in the drawer.
      /\.badge--grey \{\s*background: var\(--color-subdued-neutral-background-solid\);\s*color: var\(--color-text-primary\);/.test(src("styles/dashboard.css")) &&
      /tone: timed \? "grey" : "info",/.test(staked) &&
      /activating: "grey", unstaking: "grey", active: "success", ready: "info"/.test(src("components/StakeAccountsDrawer.tsx")) &&
      // SHORT times on chips ("~14h"); tooltips and screen readers keep the long form. The drawer's chip shows it too.
      stakeShortDuration("~14 hours") === "~14h" && stakeShortDuration("~1 hour") === "~1h" && stakeShortDuration("~1.5 days") === "~1.5d" &&
      stakeShortDuration("up to ~1 day") === "up to ~1d" && stakeShortDuration("less than an hour") === "<1h" && stakeShortDuration(null) === null &&
      /\{chipTime \? `\$\{label\} \$\{chipTime\}` : label\}/.test(src("components/StakeAccountsDrawer.tsx")) && !/data-tooltip/.test(src("components/StakeAccountsDrawer.tsx")) &&
      /onClick=\{\(e\) => status\.onClick\?\.\(e\.currentTarget\)\}/.test(card) && !/badge--warning/.test(card) &&
      card.indexOf("portfolio-table__updates") < card.indexOf("<RowActionsMenu label=") &&
      /const kinds = \(\["activating", "unstaking", "ready"\] as const\)\.filter\(\(k\) => statuses\.includes\(k\)\);/.test(staked) &&
      /label: single \? stakeRowUpdateLabel\(single\) : stakeRowUpdatesLabel\(kinds\.length\),/.test(staked) &&
      /detail: timed \? stakeShortDuration\(coolingDetail\) : null,/.test(staked) &&
      /onClick: \(trigger\) => \{ stakeListTriggerRef\.current = trigger; setStakeListId\(p\.id\); \},/.test(staked) &&
      /blocksMenu: stakeRowReviews\(p\)\.cooling,/.test(staked) &&
      stakeRowUpdateLabel("unstaking") === STAKE_COOLING_LABEL && stakeRowUpdateLabel("activating") === STAKE_ACTIVATING_LABEL && stakeRowUpdateLabel("ready") === "Ready to withdraw" &&
      stakeRowUpdatesLabel(2) === "2 updates" && stakeRowUpdatesLabel(3) === "3 updates" &&
      // Screen readers hear what the chip stands for: one kind with its time, or a count per kind.
      stakeRowUpdatesAccessibleName(["unstaking", "unstaking"], "~14 hours", "~1 day") === "Unstaking. Ready in ~14 hours. View stakes" &&
      stakeRowUpdatesAccessibleName(["ready"], "~14 hours", "~1 day") === "Ready to withdraw. View stakes" &&
      stakeRowUpdatesAccessibleName(["activating", "unstaking", "unstaking", "ready"], "~14 hours", null) === "3 updates: 1 activating, 2 unstaking, 1 ready to withdraw. View stakes" &&
      isStakeUpdate("activating") && isStakeUpdate("unstaking") && isStakeUpdate("ready") && !isStakeUpdate("active") && !isStakeUpdate("inactive") && !isStakeUpdate("unknown") &&
      stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake", state: "activating" } as never])).activating === true &&
      stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake", state: "active" } as never])).activating === false &&
      stakeCoolingChipDetail("~14 hours", "~1 day") === "~14 hours" && stakeCoolingChipDetail(null, "~1 day") === "up to ~1 day" && stakeCoolingChipDetail(null, null) === null &&
      cooling.cooling === true && onlyStaked.cooling === false && otherValidator.cooling === false && noDetail.cooling === false &&
      stakeRowReviews(row("Vote111111111111111111111111111111111111111", [{ ...A, action: "none", cooling: true }])).cooling === false &&
      coolingOf({}) === false && coolingOf({ lifecycleState: "deactivating" }) === true && coolingOf({ lifecycleState: "inactive" }) === false &&
      coolingOf({ lifecycleState: "deactivating", authorizedStaker: OTHER }) === false && coolingOf({ lifecycleState: "deactivating", freshness: "stale" }) === false &&
      coolingOf({ lifecycleState: "deactivating", lockupState: "locked_by_epoch" }) === false && coolingOf({ lifecycleState: "deactivating", totalLamports: 0 }) === false &&
      STAKE_COOLING_LABEL === "Unstaking" &&
      // The tooltip: the time LEFT in the current epoch when the server sent it; else one epoch's length; else no time at all.
      stakeCoolingInfo("~14 hours", "~1 day") === "Estimated ready in ~14 hours" && stakeCoolingInfo(null, "~1 day") === "Estimated ready within ~1 day" &&
      stakeCoolingInfo(null, null) === "Ready when the current epoch ends" &&
      // The row reviews are given how long an epoch lasts now — the live figure, unless a review surface supplies its own —
      // so the Unstake description can estimate the unstaking period; with no figure it names no time.
      /const reviews = stakeRowReviews\(p, \{ epochSeconds: epochSecondsNow \}\);/.test(staked) && /<StakeReviewModal\s+review=\{stakeReview\}/.test(staked) &&
      /const live = useMarketData\(\{ enabled: epochSeconds === undefined \}\);/.test(staked) &&
      /estimated at about 1 day\.$/.test(stakeRowReviews(row(NATIVE_STAKE_VOTE_ACCOUNT, [{ ...A, action: "unstake" }, { ...B, action: "unstake" }]), { epochSeconds: 92_700 }).unstake?.description ?? "") &&
      /after the unstaking period\.$/.test(onlyStaked.unstake?.description ?? "") && !/\d/.test(onlyStaked.unstake?.description ?? "") &&
      /if \(stakeSentRef\.current\) \{ stakeSentRef\.current = false; onClosedAfterSend\?\.\(\); \}/.test(staked) &&
      /<PortfolioStakedAssets[\s\S]*?onClosedAfterSend=\{requestWalletPortfolioRefresh\}/.test(portfolio) &&
      // ONE component decides which rows get which buttons: the Portfolio and the gallery both render it, and neither decides for itself.
      /<PortfolioStakedAssets\s+positions=\{stakeState\.portfolio\.staked\}/.test(gallery) && !/stakeRowReviews/.test(portfolio + gallery) &&
      // Neither the table nor the Portfolio decides anything about wallets or reaches the submitter.
      !/useWallet\(|useWalletStakeSubmitter|wallet-adapter/.test(portfolio + card + staked);
  })(), "portfolio actions");

  add("NSF-13: a transaction signed too late ends plainly — the server says “expired” only when the chain has finalized past its last valid block, and Approve prepares a fresh one", await (async () => {
    const SIG = "4kzo5uPyt1o1cejrdywHoQSYUPH8oMynFnyKUsW8p1xWrfR2PwdsupyuL6ApTR6fsbpykNkFfFmeYCtr4SvEsFt3"; // the real one that expired on 2026-12-01
    type Seen = { confirmed: boolean; err: unknown } | null;
    // A chain stub: what it answers for the signature on each look, and how far it has finalized.
    const chain = (looks: Seen[], finalizedHeight: number | (() => never)) => {
      let i = 0; let heightReads = 0;
      const checker = createConfirmationChecker({ env: () => undefined, rpc: {
        getStatus: async () => looks[Math.min(i++, looks.length - 1)],
        getFinalizedBlockHeight: async () => { heightReads += 1; return typeof finalizedHeight === "function" ? finalizedHeight() : finalizedHeight; },
      } });
      return { state: async (lastValid?: number | null) => (await checker(SIG, null, lastValid === undefined ? undefined : { lastValidBlockHeight: lastValid }))?.state, looks: () => i, heightReads: () => heightReads };
    };
    const L = 454_217_000;
    const never = chain([null], L + 1), early = chain([null], L), landedLate = chain([null, { confirmed: true, err: null }], L + 50);
    const noLimit = chain([null], L + 1_000_000), heightFails = chain([null], () => { throw new Error("rpc"); });
    const landed = chain([{ confirmed: true, err: null }], L + 1_000_000), reverted = chain([{ confirmed: true, err: { InstructionError: [0, "Custom"] } }], L + 1_000_000);
    const server =
      // Never seen, and the chain has finalized PAST the last valid block: expired — after a second look.
      (await never.state(L)) === "expired" && never.looks() === 2 && never.heightReads() === 1 &&
      // Not past it yet (finalized height equal to the last valid block): it may still land — pending.
      (await early.state(L)) === "pending" &&
      // Past it, but the second look finds it: it landed in the last blocks. Never "expired".
      (await landedLate.state(L)) === "confirmed" &&
      // The caller did not say the last valid block (the swap flow): nothing changes, and the height is not even read.
      (await noLimit.state()) === "pending" && (await noLimit.state(null)) === "pending" && noLimit.heightReads() === 0 &&
      (await noLimit.state(0)) === "pending" && (await noLimit.state(-5)) === "pending" && (await noLimit.state(1.5)) === "pending" &&
      // The height cannot be read: we do not know — pending, never a guess.
      (await heightFails.state(L)) === "pending" &&
      // A transaction that landed is reported as before, whatever limit is sent.
      (await landed.state(L)) === "confirmed" && landed.heightReads() === 0 && (await reverted.state(L)) === "failed";

    // The app sends the limit only when it has one, and understands the new answer.
    const asked: string[] = [];
    const respond = (state: string) => (async (url: string) => { asked.push(String(url)); return { ok: true, json: async () => ({ state }) }; }) as unknown as typeof fetch;
    const withLimit = await fetchConfirmationState(SIG, { fetchImpl: respond("expired"), apiBase: "https://x.test", lastValidBlockHeight: L });
    const without = await fetchConfirmationState(SIG, { fetchImpl: respond("pending"), apiBase: "https://x.test" });
    await fetchConfirmationState(SIG, { fetchImpl: respond("pending"), apiBase: "https://x.test", lastValidBlockHeight: 0 });
    const client = withLimit.ok && withLimit.state === "expired" && without.ok && without.state === "pending" &&
      asked[0].endsWith(`signature=${SIG}&lastValidBlockHeight=${L}`) && !asked[1].includes("lastValidBlockHeight") && !asked[2].includes("lastValidBlockHeight");

    // The flow: "expired" is a definite ending that may be retried; a refreshed plan with other figures goes back to Ready.
    const base = plan(S);
    const run = (...events: Parameters<typeof reduceStakeFlow>[1][]) => events.reduce(reduceStakeFlow, STAKE_FLOW_INITIAL);
    const toConfirming = [{ type: "prepare" }, { type: "plan", resolution: { ok: true, plan: base } }, { type: "approve" }, { type: "submitted", outcome: { kind: "submitted", signature: SIG } }] as Parameters<typeof reduceStakeFlow>[1][];
    const expired = run(...toConfirming, { type: "confirmation", state: "expired" });
    const other = { ...base, planId: "other", terms: { ...base.terms, networkFeeLamports: String(Number(base.terms.networkFeeLamports) + 1) } };
    const fresher = { ...base, planId: "fresher", lastValidBlockHeight: base.lastValidBlockHeight + 100 };
    const replanned = run({ type: "prepare" }, { type: "plan", resolution: { ok: true, plan: base } }, { type: "approve" }, { type: "replan", plan: other });
    const flow = expired.phase === "failed" && expired.failure === "not_landed" && stakeOffersRetry("not_landed") && !stakeOffersRetry("confirm_timeout") &&
      run(...toConfirming, { type: "confirmation", state: "failed" }).failure === "reverted" &&
      // Same figures → signed in place of the shown one. Any figure differs → shown first, approved again.
      sameShownTerms(base.terms, fresher.terms) && !sameShownTerms(base.terms, other.terms) &&
      !sameShownTerms(base.terms, { ...base.terms, amountLamports: "1" }) && !sameShownTerms(base.terms, { ...base.terms, stakeAccounts: [] }) &&
      replanned.phase === "ready" && replanned.plan?.planId === "other" &&
      // A replan is only possible between the press and the wallet — never once something was sent.
      run(...toConfirming, { type: "replan", plan: other }).phase === "confirming" &&
      stakeEventForTransition("confirming", "failed", { kind: "stake", failure: "not_landed", accounts: 1, alreadyOpened: true, alreadyReady: true, sinceApprovalMs: 40_000 })?.name === "stake_confirm_timeout";

    const copy = stakeFailureCopy("stake", "not_landed");
    const section = readFileSync(join(root, "components/stake/StakeFlowSection.tsx"), "utf8");
    const sheet = readFileSync(join(root, "components/stake/StakeConfirmSheet.tsx"), "utf8");
    return server && client && flow &&
      copy.title === "Your Stake Expired" && /^Your funds haven’t moved\./.test(copy.desc) && stakeFailureCopy("unstake", "not_landed").title === "Your Unstake Expired" &&
      // The screen prepares a fresh plan on Approve, sends the last valid block of the plan it actually signed, and shows no link for a transaction that never existed.
      /const fresh = resolveStakePlan\(await planFetcher\(request\), ctx\);/.test(section) && /if \(fresh\.ok && !sameShownTerms\(shown\.terms, fresh\.plan\.terms\)\) \{/.test(section) &&
      /sentPlanRef\.current = toSend;\s*const outcome = await submit\(toSend\);/.test(section) &&
      /confirmationFetcher\(signature, \{ lastValidBlockHeight: sentPlanRef\.current\?\.lastValidBlockHeight \?\? null \}\)/.test(section) &&
      /\{explorer && failure !== "not_landed" && \(/.test(sheet);
  })(), "signed too late");

  add("NSF-12: the rail HOOK hands the page every action the pure rail produced — a real wallet's review gets its footer", (() => {
    const hook = readFileSync(join(root, "suggestions/useRailSuggestions.ts"), "utf8");
    // Every `…ById` field the rail's payload declares…
    const declared = [...(hook.match(/export interface RailSuggestionsData \{[\s\S]*?\n\}/)?.[0] ?? "").matchAll(/\b(\w+ById)\??:/g)].map((m) => m[1]);
    // …is taken from the pure rail AND passed to the page. (The stake action was not, until 2026-12-01: the
    // staking review opened on a real wallet with no Cancel and no Stake. The walkthrough could not show it.)
    const taken = hook.match(/const \{ ([^}]*) \} = deriveRailSuggestions\(\{/)?.[1] ?? "";
    const lifted = hook.match(/onSuggestions\(\{ ([^\n]*) \}\);/)?.[1] ?? "";
    const has = (list: string, name: string) => new RegExp(`\\b${name}\\b`).test(list);
    return declared.length >= 6 && declared.includes("stakeActionById") && declared.includes("lendReviewById") && declared.includes("swapActionById") &&
      declared.every((name) => has(taken, name) && has(lifted, name));
  })(), "hook lifts every action");

  add("NSF-14: a staked row opens the list of its stakes — each with its status, and when it will be active or ready", (() => {
    const [A, B, C] = WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS;
    const D = W.stakeAccounts[0];
    type Acc = NonNullable<NonNullable<WalletPosition["stake"]>["accounts"]>[number];
    const row = (accounts: Acc[] | undefined, type = "stake", vote: string = NATIVE_STAKE_VOTE_ACCOUNT) => ({
      id: "stake-row", source: "wallet", type, symbol: "SOL", name: "Staked SOL", decimals: 9, priceUsd: 150, detection: "native_stake", protocol: "Jupiter",
      stake: { voteAccount: vote, ...(accounts ? { accounts } : {}) },
    }) as unknown as WalletPosition;
    const status = (a: Partial<Acc>) => stakeAccountStatus({ address: A.address, lamports: A.lamports, action: "none", ...a });
    const statuses =
      // The state the wallet read established is what is shown — whoever controls the account.
      status({ state: "activating", action: "unstake" }) === "activating" && status({ state: "active", action: "unstake" }) === "active" &&
      status({ state: "active", action: "none" }) === "active" && status({ state: "deactivating", cooling: true }) === "unstaking" && status({ state: "deactivating" }) === "unstaking" &&
      // "Ready to withdraw" only when THIS wallet can withdraw it now; otherwise it is just not staked.
      status({ state: "inactive", action: "withdraw" }) === "ready" && status({ state: "inactive", action: "none" }) === "inactive" &&
      status({ state: "initialized_not_delegated", action: "withdraw" }) === "ready" && status({ state: "unresolved", action: "unstake" }) === "unknown" &&
      // A read from before the state was sent: only what the flags prove. "unstake" cannot tell active from activating, so it says neither.
      status({ cooling: true }) === "unstaking" && status({ action: "withdraw" }) === "ready" && status({ action: "unstake" }) === "unknown" && status({}) === "unknown";

    const list = stakeAccountsDetail(row([
      { ...D, action: "withdraw", state: "inactive" }, { ...B, action: "unstake", state: "activating" },
      { ...A, action: "unstake", state: "active" }, { ...C, action: "none", cooling: true, state: "deactivating" },
    ])) ?? [];
    const sizes = list.map((s) => BigInt(s.lamports));
    const model =
      list.length === 4 && sizes.every((n, i) => i === 0 || sizes[i - 1] >= n) &&
      list.find((s) => s.address === B.address)?.status === "activating" && list.find((s) => s.address === C.address)?.status === "unstaking" &&
      list.find((s) => s.address === D.address)?.status === "ready" && list.find((s) => s.address === A.address)?.status === "active" &&
      // Any validator: a status is a fact about the account, not something the app does.
      stakeAccountsDetail(row([{ ...A, action: "unstake", state: "active" }], "stake", "Vote111111111111111111111111111111111111111"))?.length === 1 &&
      // Nothing to open: not native stake, no per-account detail, or nothing usable in it.
      stakeAccountsDetail(row([{ ...A, action: "unstake", state: "active" }], "lst")) === null && stakeAccountsDetail(row(undefined)) === null &&
      stakeAccountsDetail(row([])) === null && stakeAccountsDetail(row([{ address: "not an address", lamports: "5", action: "none" }])) === null;

    // EACH STAKE'S MORE BUTTON: the row's rule, for one stake. Unstake while it is staked (active or activating), Withdraw
    // once it has cooled down, nothing while it is cooling — and no in-app action at all with another validator.
    const perStake = stakeAccountReviews(row([
      { ...A, action: "unstake", state: "active" }, { ...B, action: "unstake", state: "activating" },
      { ...C, action: "none", cooling: true, state: "deactivating" }, { ...D, action: "withdraw", state: "inactive" },
    ]), { epochSeconds: 92_700 });
    const one = (address: string) => perStake?.get(address) ?? null;
    const actions =
      perStake?.size === 4 &&
      one(A.address)?.kind === "unstake" && one(A.address)?.accounts?.length === 1 && one(A.address)?.accounts?.[0].address === A.address && one(A.address)?.accounts?.[0].lamports === A.lamports &&
      one(B.address)?.kind === "unstake" && one(B.address)?.accounts?.[0].address === B.address &&
      one(C.address) === null && perStake?.has(C.address) === true &&
      one(D.address)?.kind === "withdraw" && one(D.address)?.accounts?.length === 1 && one(D.address)?.accounts?.[0].address === D.address &&
      // Each review has its own id, so two stakes' reviews are never confused.
      new Set([one(A.address)?.id, one(B.address)?.id, one(D.address)?.id]).size === 3 &&
      one(A.address)?.description === "Your entire stake will be unstaked and is expected to be ready to withdraw in about 1 day." &&
      stakeAccountReviews(row([{ ...A, action: "unstake", state: "active" }], "stake", "Vote111111111111111111111111111111111111111")) === null &&
      stakeAccountReviews(row([{ ...A, action: "unstake", state: "active" }], "lst")) === null && stakeAccountReviews(row(undefined)) === null &&
      stakeListMoreLabel("5.6118", "SOL", A.address) === `More actions for the 5.6118 SOL stake ${stakeAccountShort(A.address)}` &&
      stakeListActionLabel("Unstake", "5.6118", "SOL", A.address) === `Unstake the 5.6118 SOL stake ${stakeAccountShort(A.address)}`;

    const copy =
      stakeListStatusLabel("activating") === "Activating" && stakeListStatusLabel("active") === "Active" && stakeListStatusLabel("unstaking") === STAKE_COOLING_LABEL &&
      stakeListStatusLabel("ready") === "Ready to withdraw" && stakeListStatusLabel("inactive") === "Not staked" && stakeListStatusLabel("unknown") === null &&
      // A time is named only for a stake that is on its way, and only a time we have: the time left, else one epoch's length, else none.
      stakeListStatusDetail("activating", "~14 hours", "~1 day") === "Active in ~14 hours" && stakeListStatusDetail("activating", null, "~1 day") === "Active within ~1 day" &&
      stakeListStatusDetail("activating", null, null) === "Active when the current epoch ends" && !/\d/.test(stakeListStatusDetail("activating", null, null) ?? "") &&
      stakeListStatusDetail("unstaking", "~14 hours", "~1 day") === "Ready in ~14 hours" && stakeListStatusDetail("unstaking", null, "~1 day") === "Ready within ~1 day" &&
      stakeListStatusDetail("unstaking", null, null) === "Ready when the current epoch ends" &&
      (["active", "ready", "inactive", "unknown"] as const).every((s) => stakeListStatusDetail(s, "~14 hours", "~1 day") === null) &&
      stakeListOpenLabel("SOL", "Jupiter") === "View stakes for SOL (Jupiter)" && stakeListOpenLabel("SOL") === "View stakes for SOL";

    const src = (f: string) => readFileSync(join(root, f), "utf8");
    const card = src("components/EarningAssetsCard.tsx"), staked = src("components/PortfolioStakedAssets.tsx"), drawer = src("components/StakeAccountsDrawer.tsx");
    const wiring =
      // The wallet read sends each account's state.
      /state: r\.lifecycleState \}\)\),/.test(src("wallet/nativeStakePositionAssessment.ts")) &&
      // The table opens a row only where the host says so, never from its own links, buttons or menu, and by keyboard from the row itself.
      /const detail = rowDetail\?\.\(p\) \?\? null;/.test(card) && /if \(\(e\.target as HTMLElement\)\.closest\("a,button,\[role='menu'\]"\)\) return;\s*detail\.onOpen\(e\.currentTarget\);/.test(card) &&
      /if \(e\.target !== e\.currentTarget\) return;/.test(card) && /const tappable = detail == null && isMobile && !!manageUrl;/.test(card) &&
      // ONE component decides which rows open and what the list says; it holds the row's id, so a re-read shows new facts.
      /rowDetail=\{\(p\) => \(stakeAccountsDetail\(p\) \? \{/.test(staked) && /positions\.find\(\(p\) => p\.id === stakeListId\)/.test(staked) &&
      /<StakeAccountsDrawer\s+position=\{stakeListPosition\} stakes=\{stakeList\} endsIn=\{readyIn\} within=\{within\} onClose=\{closeStakeList\}/.test(staked) &&
      /stakeListTriggerRef\.current\?\.focus\(\);/.test(staked) &&
      // The drawer decides and does nothing itself: its own button is Close; no link, no wallet, no flow. What a stake's
      // More button offers comes from the host, and the host opens the review.
      (drawer.match(/<button/g) ?? []).length === 1 && !/onClick=\{(?!onClose)/.test(drawer) &&
      // Its ONE link (Ashot, 2026-12-02): each stake's address opens that stake account on Solscan, in a new tab.
      (drawer.match(/<a\b/g) ?? []).length === 1 && /href=\{solscanAccountUrl\(s\.address\)\}\s*target="_blank"\s*rel="noopener noreferrer"/.test(drawer) &&
      /return `https:\/\/solscan\.io\/account\/\$\{encodeURIComponent\(address\)\}`;/.test(drawer) &&
      stakeAccountSolscanLabel("2Qx9KxbLSfRWHyNu8XDHAc6tBZj1ZQ9TrCpX9sdQemEK") === "View stake account 2Qx9…emEK on Solscan (opens in a new tab)" &&
      // Grey, underlined — the stake list keeps the Link blue out: too many colours beside its chips (Ashot, 2026-12-02).
      /\.stake-drawer__address \{\s*color: inherit;\s*text-decoration: underline;/.test(src("styles/dashboard.css")) && !/useWallet|Submitter|StakeReviewModal|stakeRowReviews|stakeAccountReviews|fetch\(/.test(drawer) &&
      /const actions = stakeActions\?\.\(s\) \?\? null;/.test(drawer) && /\{actions && \(\s*<RowActionsMenu/.test(drawer) && /disabled=\{actions\.length === 0\}/.test(drawer) &&
      /const stakeListReviews = stakeListPosition \? stakeAccountReviews\(stakeListPosition, \{ epochSeconds: epochSecondsNow \}\) : null;/.test(staked) &&
      // One layer at a time: the list steps aside for the review and comes back when it closes.
      /stakeListToReopenRef\.current = stakeListPosition\.id; setStakeListId\(null\); setStakeReview\(review\);/.test(staked) &&
      /if \(stakeListToReopenRef\.current != null\) \{ setStakeListId\(stakeListToReopenRef\.current\); stakeListToReopenRef\.current = null; \}/.test(staked) &&
      // The Total card is whole SOL, cut and never rounded up.
      /\{wholeSolAmount\(totalLamports\) \?\? "—"\} \{position\.symbol\}/.test(drawer) && /const whole = BigInt\(lamports\) \/ 1_000_000_000n;/.test(drawer) &&
      /role="dialog"/.test(drawer) && /if \(e\.key === "Escape"\) onClose\(\);/.test(drawer) && /closeRef\.current\?\.focus\(\);/.test(drawer) &&
      // Ashot's review, 2026-12-01: three cards, no heading, and the time is a tooltip on the chip (hover or focus) — never a line of its own.
      (drawer.match(/className="stake-drawer__card"/g) ?? []).length === 3 && !/<h3/.test(drawer) &&
      // No tooltip (Ashot, 2026-12-02): the time is on the chip; screen readers hear the whole sentence.
      /\{\.\.\.\(detail \? \{ "aria-label": `\$\{label\}\. \$\{detail\}` \} : \{\}\)\}/.test(drawer) && !/data-tooltip|tabIndex=\{0\}/.test(drawer) &&
      !/stake-drawer__status--timed/.test(src("styles/dashboard.css"));

    // The gallery shows it: every status in one list, and a newly staked one, both open from the start.
    const all = STAKE_STATES.find((s) => s.key === "p-stakes")?.portfolio, fresh = STAKE_STATES.find((s) => s.key === "p-stakes-new")?.portfolio;
    const shown = (p: typeof all) => (p ? (stakeAccountsDetail(p.staked.find((x) => x.id === p.openStakeList) as WalletPosition) ?? []).map((s) => s.status).sort().join(",") : "");
    const gallery = shown(all) === "activating,active,ready,unstaking" && shown(fresh) === "activating" &&
      /initialStakeListId=\{stakeState\.portfolio\.openStakeList \?\? null\}/.test(src("pages/SwapWalkthroughPage.tsx"));
    return statuses && model && actions && copy && wiring && gallery;
  })(), "stake list");

  return checks;
}
