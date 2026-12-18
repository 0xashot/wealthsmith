/**
 * jupStakeWalkthroughFixtures — every state of the staked-JUP row, and every dialog and ending of its actions (2026-12-17,
 * `?jupStake=<key>`). REVIEW SURFACE ONLY.
 *
 * The real row: synthetic escrow and locker accounts for a MADE-UP wallet go through the real reader
 * (jupStakePositions) and the real pricing (applyPrice), then into the Portfolio's own Staked Assets table. The clock is
 * held still, so a state stays the state it is named after. Sample figures, except the locker's, which are as read on
 * chain 2026-12-17.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { JUP_STAKE_LOCKER, JUP_STAKE_PROGRAM_ID, jupStakePositions, type JupStakeAccount } from "../wallet/jupStake";
import { applyPrice } from "../wallet/portfolioPositionDerivation";
import type { WalletPosition } from "../wallet/walletPosition";
import { JUP_MINT } from "../suggestions/productAssetOwnership";
import type { JupStakeSeam } from "../components/jupStake/jupStakeSeam";
import { JUP_STAKE_PLAN_TTL_MS, type JupStakeAction, type JupStakeRequest } from "../suggestions/jupStakeExecution/jupStakeContracts";
import { jupStakeAccounts, jupStakePlanInstructions } from "../suggestions/jupStakeExecution/jupStakeInstructions";
import { verifyJupStakePlan } from "../suggestions/jupStakeExecution/jupStakeVerification";
import { jupStakeStateRefusal } from "../suggestions/jupStakeExecution/jupStakeAmounts";
import type { JupStakeClientError, JupStakeClientResult } from "../suggestions/jupStakeExecution/jupStakeApi";

/** A made-up wallet: nobody's. */
export const JUP_STAKE_WALKTHROUGH_WALLET: PublicKey = Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 91 : 13))).publicKey;
/** The moment every state is shown at (unix seconds): 2026-12-17 12:00 UTC. */
export const JUP_STAKE_WALKTHROUGH_NOW = Date.UTC(2026, 11, 17, 12) / 1000;
/** The locker as read on chain 2026-12-17: 1,167,956,531.399726 JUP staked, 7 days to unstake. */
const LOCKER_TOTAL_RAW = 1_167_956_531_399_726n, LOCKER_WAIT = 604_800;
/** A sample price. */
const JUP_PRICE_USD = 0.2;

const program = new PublicKey(JUP_STAKE_PROGRAM_ID);
const account = (size: number, code: readonly number[], fill: (d: Uint8Array, v: DataView) => void): JupStakeAccount => {
  const data = new Uint8Array(size);
  data.set(code, 0);
  fill(data, new DataView(data.buffer));
  return { owner: program, data };
};

/** An escrow account's bytes, as the program lays them out. */
export function sampleJupEscrow(o: { amountRaw: bigint; partialRaw?: bigint; maxLock: boolean; endsAt?: number; wallet?: PublicKey; locker?: string }): JupStakeAccount {
  return account(322, [0x1f, 0xd5, 0x7b, 0xbb, 0xba, 0x16, 0xda, 0x9b], (d, v) => {
    d.set(new PublicKey(o.locker ?? JUP_STAKE_LOCKER).toBytes(), 8);
    d.set((o.wallet ?? JUP_STAKE_WALKTHROUGH_WALLET).toBytes(), 40);
    v.setBigUint64(105, o.amountRaw, true);
    v.setBigInt64(113, BigInt((o.endsAt ?? 0) - LOCKER_WAIT), true);
    v.setBigInt64(121, BigInt(o.endsAt ?? 0), true);
    d[161] = o.maxLock ? 1 : 0;
    v.setBigUint64(162, o.partialRaw ?? 0n, true);
  });
}

/** The locker account's bytes. */
export function sampleJupLocker(o: { totalRaw?: bigint; waitSeconds?: number; mint?: string } = {}): JupStakeAccount {
  return account(665, [0x4a, 0xf6, 0x06, 0x71, 0xf9, 0xe4, 0x4b, 0xa9], (d, v) => {
    d.set(new PublicKey(o.mint ?? JUP_MINT).toBytes(), 41);
    v.setBigUint64(73, o.totalRaw ?? LOCKER_TOTAL_RAW, true);
    v.setBigUint64(122, 86_400n, true);
    v.setBigUint64(130, BigInt(o.waitSeconds ?? LOCKER_WAIT), true);
  });
}

export interface JupStakeWalkthroughState { key: string; label: string; note: string; row: WalletPosition }

const STAKED = 6_410_031_015n, PARTIAL = 300_000_000n;
const row = (escrow: Parameters<typeof sampleJupEscrow>[0], locker?: Parameters<typeof sampleJupLocker>[0]): WalletPosition => {
  const [p] = jupStakePositions(JUP_STAKE_WALKTHROUGH_WALLET, sampleJupEscrow(escrow), sampleJupLocker(locker));
  if (!p) throw new Error("a sample stake must have a row");
  return applyPrice(p, new Map([[JUP_MINT, { priceUsd: JUP_PRICE_USD }]]));
};
const inSeconds = (s: number) => JUP_STAKE_WALKTHROUGH_NOW + s;

export const JUP_STAKE_STATES: JupStakeWalkthroughState[] = [
  { key: "staked", label: "Staked", note: "No chip. The APY is an estimate: its info icon says how it is worked out. Est. Earnings is the same estimate in dollars a year, with the same icon (2026-12-18).", row: row({ amountRaw: STAKED, maxLock: true, endsAt: 1 }) },
  { key: "unstaking", label: "Unstaking", note: "Everything is being unstaked: a grey chip with the time left. The APY estimate stays, as SOL's row keeps its APY while it cools down. On a phone the same words sit under the amount.", row: row({ amountRaw: STAKED, maxLock: false, endsAt: inSeconds(5 * 86_400) }) },
  { key: "almost-ready", label: "Almost ready", note: "Under two minutes left, and the first minute after the end (this device's clock may be ahead of the chain's). (In the real app the chip turns into “Ready to withdraw” by itself; here the clock is held still.)", row: row({ amountRaw: STAKED, maxLock: false, endsAt: inSeconds(90) }) },
  { key: "ready", label: "Ready to withdraw", note: "The wait is over and the JUP is still in the stake: a blue chip. The APY estimate stays, as on SOL's row.", row: row({ amountRaw: STAKED, maxLock: false, endsAt: inSeconds(-3_600) }) },
  { key: "partial", label: "Staked, plus a separate unstake", note: "Part of it was unstaked on Jupiter's own site: the amount is everything the stake holds, and the grey line says how much is in the separate unstake.", row: row({ amountRaw: STAKED, partialRaw: PARTIAL, maxLock: true, endsAt: 1 }) },
  { key: "ready-partial", label: "Ready, plus a separate unstake", note: "The wait is over, but Withdraw waits for the separate unstake to be finished on Jupiter: a grey chip, not the blue one. On a phone the state and the grey line are two lines under the amount.", row: row({ amountRaw: STAKED, partialRaw: PARTIAL, maxLock: false, endsAt: inSeconds(-3_600) }) },
  { key: "partial-only", label: "Only separate unstakes left", note: "Nothing is staked any more; what is left is in separate unstakes started on Jupiter. No chip (their dates are not read); the APY estimate stays, as on SOL's row. Add and Unstake greyed, no Withdraw: they are finished on Jupiter (Manage).", row: row({ amountRaw: 0n, partialRaw: PARTIAL, maxLock: true, endsAt: 1 }) },
  { key: "no-total", label: "Total staked not readable", note: "Staked, but the program's total can't be right, so there is no estimate: the APY is “—”.", row: row({ amountRaw: STAKED, maxLock: true, endsAt: 1 }, { totalRaw: 0n }) },
];

/*
 * THE ACTIONS (2026-12-17, slice 3): every dialog of the row's menu and every ending, opened directly (`?jupStake=<key>`), on
 * a PRETEND server and wallet (JupStakeSeamContext) — nothing reaches a real wallet or our server. The pretend server builds
 * its plan with the lane's own builder (jupStakePlanInstructions) and refuses with the lane's own rule
 * (jupStakeStateRefusal), so the browser's own check (checkJupStakePlan → verifyJupStakePlan) runs for real here.
 */

/** A pretend chain's blockhash, and the SOL a stake account holds (a real one's, read 2026-12-17): what a withdrawal gives back. */
const PRETEND_BLOCKHASH = Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 92 : 13))).publicKey.toBase58();
const ESCROW_LAMPORTS = 3_132_000n;
/** Sample prices and the JUP the wallet holds unless a state says otherwise (whole JUP). */
const SOL_PRICE_USD = 140;
const WALLET_JUP = 1_000;

export interface JupStakeFlowWalkthroughState {
  key: string;
  group: "Staked JUP: the row" | "Staked JUP: the drawer" | "Staked JUP: the dialogs" | "Staked JUP: endings";
  label: string;
  note: string;
  row: WalletPosition;
  /** The dialog that opens by itself; null → the table only (open the row's More menu). */
  action: JupStakeAction | null;
  /** The row's stake drawer is open from the start (2026-12-18, like SOL's `?stake=p-stakes`). */
  drawer?: boolean;
  /** The JUP in the wallet, whole tokens. Default 1,000. */
  walletJup?: number;
  /** Add's field, filled in. */
  amount?: string;
  /** How far the buttons are pressed by themselves: to the review, or through Approve. Left out: the first screen. */
  press?: "review" | "approve";
  /** What the pretend server answers: a plan; a plan whose stake grew by the time Approve asks again; or a refusal. */
  plan: "ok" | "changed" | JupStakeClientError;
  wallet?: "approve" | "decline" | "fail";
  chain?: "confirmed" | "failed" | "expired" | "pending";
  demo?: boolean;
}

const rowOf = (key: string): WalletPosition => {
  const s = JUP_STAKE_STATES.find((x) => x.key === key);
  if (!s) throw new Error(`no row state ${key}`);
  return s.row;
};
const R = "Staked JUP: the row" as const, DR = "Staked JUP: the drawer" as const, D = "Staked JUP: the dialogs" as const, E = "Staked JUP: endings" as const;

export const JUP_STAKE_FLOW_STATES: JupStakeFlowWalkthroughState[] = [
  { key: "no-jup", group: R, label: "Staked, no JUP in the wallet", note: "Open the row's More menu: Stake More is greyed with the reason on hover and focus; Unstake and Manage are there.", row: rowOf("staked"), action: null, walletJup: 0, plan: "ok" },
  // THE STAKE DRAWER (2026-12-18, aligned with SOL staking): clicking the row, or its chip, opens it — open here from the start.
  { key: "drawer-staked", group: DR, label: "Drawer: staked", note: "Click the row: the same drawer as staked SOL. Total (whole JUP), Value, and the APY estimate with its info icon; then the stake — its amount over its value and the stake account's address (Solscan), a green Active chip, and its own More button: Unstake — what is done to this stake, as in SOL's drawer (no Stake More, which is the row's, and no Manage). Choosing one opens the dialog; the drawer comes back when it closes.", row: rowOf("staked"), action: null, drawer: true, plan: "ok" },
  { key: "drawer-unstaking", group: DR, label: "Drawer: unstaking", note: "The row's grey \u201cUnstaking ~5d\u201d chip opens this drawer (so does the row). The stake's chip says the same (screen readers hear \u201cReady in ~5 days\u201d); the APY is \u201c\u2014\u201d while it waits. Its More button: Cancel Unstaking; no Withdraw until it is ready, as on SOL's.", row: rowOf("unstaking"), action: null, drawer: true, plan: "ok" },
  { key: "drawer-ready", group: DR, label: "Drawer: ready to withdraw", note: "A blue \u201cReady to withdraw\u201d chip, and under the cards the claim warning the chip used to carry on hover: withdraw before claiming rewards. Its More button: Withdraw.", row: rowOf("ready"), action: null, drawer: true, plan: "ok" },
  { key: "drawer-partial", group: DR, label: "Drawer: with a separate unstake", note: "300 JUP was unstaked on Jupiter's own site: a row of its own — its amount and value, no address (we don't read those accounts), a grey \u201cSeparate unstake\u201d chip with no time (we don't read their dates either), and Manage alone in its More button: it can only be finished on Jupiter. Total counts both.", row: rowOf("partial"), action: null, drawer: true, plan: "ok" },
  { key: "drawer-ready-partial", group: DR, label: "Drawer: ready, separate unstake open", note: "The wait is over but a separate unstake is still open: the stake's chip is grey \u201cWaiting on separate unstake\u201d, and its More button is disabled, as SOL's when a stake has nothing to do now (the row's menu has Withdraw greyed, saying to finish the separate unstake on Jupiter first). The claim warning is shown too.", row: rowOf("ready-partial"), action: null, drawer: true, plan: "ok" },
  { key: "drawer-partial-only", group: DR, label: "Drawer: only separate unstakes", note: "Nothing is staked here any more: the separate unstake is the only row, with Manage. The row's own More menu is Manage alone too.", row: rowOf("partial-only"), action: null, drawer: true, plan: "ok" },
  // AMENDED 2026-12-18 (aligned with SOL staking): Stake More JUP is direct, as Stake More SOL — no review step.
  { key: "add", group: D, label: "Stake More", note: "The wallet holds 1,000 JUP. Type an amount, or press Max: the cards under the field (Estimated APY with its info icon, Est. earnings in dollars a year with the same icon, Staked after, Stays in your wallet) fill in, as Stake More SOL's. Then Stake (Cancel while it prepares goes back to this screen, the amount kept): no review step, as Stake More SOL — the button says \u201cPreparing Stake\u201d, \u201cWaiting for Wallet\u201d, \u201cConfirming\u201d, and the pretend wallet signs and the pretend chain confirms.", row: rowOf("staked"), action: "add", plan: "ok" },
  { key: "add-too-much", group: D, label: "Stake More — more than the wallet holds", note: "5,000 JUP typed, 1,000 held: Stake stays, greyed, and the line under the field says why.", row: rowOf("staked"), action: "add", amount: "5000", plan: "ok" },
  { key: "add-review", group: D, label: "Stake More — figures changed", note: "250 JUP, pressed: between the press and the wallet the stake grew by 5 JUP (a reward claimed on Jupiter), so it stops on the review — the only time Stake More has one — with the banner: what is staked, with Jupiter, what is staked after, the network fee. Approve by hand.", row: rowOf("staked"), action: "add", amount: "250", press: "review", plan: "changed" },
  { key: "unstake", group: D, label: "Unstake", note: "All of it starts unstaking: when it will be ready, and claim rewards first (you can't while unstaking), with a Claim on Jupiter button.", row: rowOf("staked"), action: "unstake", plan: "ok" },
  { key: "unstake-with-partial", group: D, label: "Unstake, with a separate unstake open", note: "300 JUP is already in a separate unstake started on Jupiter: the dialog says to withdraw that on Jupiter first. The figure is the staked amount only.", row: rowOf("partial"), action: "unstake", plan: "ok" },
  { key: "unstake-review", group: D, label: "Unstake — the review", note: "What is unstaked, the day it should be ready, and the network fee.", row: rowOf("staked"), action: "unstake", press: "review", plan: "ok" },
  { key: "cancel", group: D, label: "Cancel Unstaking", note: "The JUP is staked again, and the time already waited is lost.", row: rowOf("unstaking"), action: "cancel_unstake", plan: "ok" },
  { key: "withdraw", group: D, label: "Withdraw", note: "The wait is over: all of it back to the wallet — before claiming rewards, not after.", row: rowOf("ready"), action: "withdraw", plan: "ok" },
  { key: "withdraw-review", group: D, label: "Withdraw — the review", note: "What comes back, the stake account's SOL deposit returned, and the network fee.", row: rowOf("ready"), action: "withdraw", press: "review", plan: "ok" },
  { key: "done-add", group: E, label: "Staking confirmed", note: "Stake More 250 JUP, approved and confirmed: what is staked in all now.", row: rowOf("staked"), action: "add", amount: "250", press: "approve", plan: "ok" },
  { key: "done-unstake", group: E, label: "Unstaking started", note: "Approved and confirmed: when it should be ready, and that it has to be withdrawn here.", row: rowOf("staked"), action: "unstake", press: "approve", plan: "ok" },
  { key: "done-cancel", group: E, label: "Unstaking canceled", note: "Approved and confirmed: staked again.", row: rowOf("unstaking"), action: "cancel_unstake", press: "approve", plan: "ok" },
  { key: "done-withdraw", group: E, label: "Withdrawn", note: "Approved and confirmed: the JUP is back in the wallet.", row: rowOf("ready"), action: "withdraw", press: "approve", plan: "ok" },
  { key: "declined", group: E, label: "Declined in the wallet", note: "The pretend wallet declines an Unstake: nothing was sent; Close, or back to the review.", row: rowOf("staked"), action: "unstake", press: "approve", plan: "ok", wallet: "decline" },
  { key: "not-sent", group: E, label: "Wasn't sent", note: "The pretend wallet can't send an Add: Try Again prepares a fresh one and shows it.", row: rowOf("staked"), action: "add", amount: "250", press: "approve", plan: "ok", wallet: "fail" },
  { key: "failed", group: E, label: "Didn't go through", note: "The pretend chain fails a Withdraw: the stake is unchanged; the network fee was charged.", row: rowOf("ready"), action: "withdraw", press: "approve", plan: "ok", chain: "failed" },
  { key: "expired", group: E, label: "Expired", note: "A Cancel Unstaking was sent but never landed: nothing moved; Try Again prepares a fresh one.", row: rowOf("unstaking"), action: "cancel_unstake", press: "approve", plan: "ok", chain: "expired" },
  { key: "pending", group: E, label: "Still confirming", note: "The pretend chain never answers (here after a few seconds, not a minute and a half): the transaction is on Solscan.", row: rowOf("staked"), action: "unstake", press: "approve", plan: "ok", chain: "pending" },
  { key: "replan", group: E, label: "Figures changed at Approve", note: "Between the review and Approve the stake grew by 5 JUP (a reward claimed on Jupiter): the new figures are shown first. Approve again: the unlock time has moved by a second, and that alone never sends it back to the review.", row: rowOf("staked"), action: "unstake", press: "approve", plan: "changed" },
  { key: "no-position", group: E, label: "No staked JUP found", note: "The server finds no stake for this wallet (422 no_position).", row: rowOf("staked"), action: "add", amount: "250", press: "review", plan: "no_position" },
  { key: "too-late", group: E, label: "Too late to cancel", note: "Under two minutes were left by the time it was asked (422 almost_ready): canceling could start the whole wait again.", row: rowOf("unstaking"), action: "cancel_unstake", press: "review", plan: "almost_ready" },
  { key: "partial-open", group: E, label: "Separate unstake still open", note: "A separate unstake was opened on Jupiter since the row was read (422 partial_unstake_open): with a link to Jupiter's site.", row: rowOf("ready"), action: "withdraw", press: "review", plan: "partial_unstake_open" },
  { key: "not-enough-jup", group: E, label: "Not enough JUP in the main account", note: "Some JUP sits outside the wallet's main JUP account, so the server finds less than the screen did (422 not_enough_jup).", row: rowOf("staked"), action: "add", amount: "250", press: "review", plan: "not_enough_jup" },
  { key: "off", group: E, label: "Switched off", note: "The server's switch is off (503 execution_disabled) — what production shows until JUP_STAKE_EXECUTION_ENABLED is turned on: with a link to Jupiter's site.", row: rowOf("staked"), action: "unstake", press: "review", plan: "disabled" },
  { key: "demo", group: E, label: "Demo Mode", note: "Demo Mode: the review shows; Approve is disabled.", row: rowOf("staked"), action: "unstake", press: "review", plan: "ok", demo: true },
];

/** A `?jupStake=` key: one of the row states (the table, no dialog) or one of the above. */
export function jupStakeWalkthroughState(key: string | null): JupStakeFlowWalkthroughState | null {
  const flow = JUP_STAKE_FLOW_STATES.find((x) => x.key === key);
  if (flow) return flow;
  const r = JUP_STAKE_STATES.find((x) => x.key === key);
  return r ? { ...r, group: R, action: null, plan: "ok" } : null;
}

const whole = (jup: number): bigint => BigInt(Math.round(jup * 1e6));
/** The wallet's own JUP (base units) for a state. */
export const jupStakeWalkthroughWalletJup = (state: JupStakeFlowWalkthroughState): bigint => whole(state.walletJup ?? WALLET_JUP);

/**
 * The pretend server: the plan for a request, refused the way the real server refuses. `asked`: how many plans this
 * dialog has asked for — every unstake plan ends a second later than the one before, as a real one would.
 */
export function jupStakeWalkthroughPlan(state: JupStakeFlowWalkthroughState, req: JupStakeRequest, asked = 1): JupStakeClientResult {
  if (state.plan !== "ok" && state.plan !== "changed") return { ok: false, error: state.plan };
  const s = state.row.jupStake;
  if (!s || jupStakeAccounts(req.walletPublicKey)?.escrow !== s.escrow) return { ok: false, error: "no_position" };
  const refusal = jupStakeStateRefusal(req.action, { amountRaw: s.amountRaw, partialRaw: s.partialRaw, maxLock: s.maxLock, startsAt: 0, endsAt: s.unlockAt ?? 0 }, JUP_STAKE_WALKTHROUGH_NOW);
  if (refusal) return { ok: false, error: refusal };
  if (req.action === "add" && BigInt(req.amountRaw ?? "0") > jupStakeWalkthroughWalletJup(state)) return { ok: false, error: "not_enough_jup" };
  const stakedRaw = (BigInt(s.amountRaw) + (state.plan === "changed" && asked > 1 ? whole(5) : 0n)).toString();
  const transaction = Buffer.from(new VersionedTransaction(new TransactionMessage({
    payerKey: new PublicKey(req.walletPublicKey), recentBlockhash: PRETEND_BLOCKHASH, instructions: jupStakePlanInstructions(req.walletPublicKey, req.action, req.amountRaw),
  }).compileToV0Message()).serialize()).toString("base64");
  const verdict = verifyJupStakePlan([transaction], req);
  if (!verdict.ok) return { ok: false, error: "unavailable" };
  const fee = verdict.networkFeeLamports;
  return {
    ok: true,
    plan: {
      planId: `walkthrough-jup-stake-${asked}`, actionId: req.actionId, action: req.action, walletPublicKey: req.walletPublicKey,
      transactions: [transaction], lastValidBlockHeight: 1_000 + asked,
      amountRaw: req.action === "add" ? req.amountRaw ?? "0" : stakedRaw, stakedRaw, partialRaw: s.partialRaw, waitSeconds: s.waitSeconds,
      unlockAt: req.action === "add" ? null : req.action === "unstake" ? JUP_STAKE_WALKTHROUGH_NOW + s.waitSeconds + asked : s.unlockAt,
      networkFeeLamports: fee.toString(),
      // A withdrawal gives the stake account's deposit back (the wallet's JUP account exists here, so none is set aside).
      solDeltaLamports: (req.action === "withdraw" ? ESCROW_LAMPORTS - fee : -fee).toString(),
      solPriceUsd: SOL_PRICE_USD,
      expiresAt: new Date(Date.now() + JUP_STAKE_PLAN_TTL_MS).toISOString(),
      verificationVersion: "walkthrough",
    },
  };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The pretend server, wallet and chain for one state. Nothing here reaches anything real. */
export function jupStakeWalkthroughSeam(state: JupStakeFlowWalkthroughState): JupStakeSeam {
  let asked = 0, sent = 0;
  return {
    walletPublicKey: JUP_STAKE_WALKTHROUGH_WALLET.toBase58(),
    fetchPlan: async (req) => {
      await wait(900);
      asked += 1;
      return jupStakeWalkthroughPlan(state, req, asked);
    },
    send: async () => {
      await wait(1_400);
      if (state.wallet === "decline") return { kind: "declined" };
      if (state.wallet === "fail") return { kind: "failed", detail: "no_signature" };
      sent += 1;
      return { kind: "submitted", signature: `${"5".repeat(40)}${sent}${"J".repeat(46)}`.slice(0, 88) };
    },
    confirm: async () => {
      await wait(1_200);
      return { ok: true, state: state.chain ?? "confirmed" };
    },
    walkthrough: { amount: state.amount, press: state.press, ...(state.chain === "pending" ? { confirmDeadlineMs: 4_000 } : {}) },
  };
}
