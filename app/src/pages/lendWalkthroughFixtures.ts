/**
 * Every state of a Kamino deposit / withdrawal, each opened directly (`/swap-walkthrough?lend=…`).
 *
 * Two kinds of state:
 *   • FROZEN — the confirm step opened at one state. Nothing runs.
 *   • LIVE   — the real flow in motion against a pretend server and a pretend wallet. The pretend
 *              server hands back a REAL unsigned transaction (lendWalkthroughTransactions), so the
 *              app's own check genuinely runs; the pretend wallet never signs.
 *
 * Nothing here can reach a real wallet or a real route: the seam replaces all four edges.
 */
import type { LendExecutionSeam } from "../components/lend/lendExecutionSeam";
import type { WalletPosition } from "../wallet/walletPosition";
import type { LendFlowPreset } from "../components/lend/LendFlowSection";
import type { LendExecutionClientError, LendExecutionClientResult } from "../suggestions/lendExecution/lendExecutionClient";
import type { LendExecutionPlan } from "../suggestions/lendExecution/lendExecutionContracts";
import { rawToDecimalString } from "../suggestions/lendExecution/lendExecutionContracts";
import { decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports } from "../suggestions/lendExecution/kaminoLendVerification";
import type { LendFailureKey } from "../suggestions/lendExecution/lendFlow";
import { buildLendDepositReview, buildLendWithdrawReview, type LendReviewModelData } from "../suggestions/lendExecution/lendReviewModels";
import type { SubmitOutcome } from "../suggestions/swapExecution/submitResolution";
import { WALKTHROUGH_LEND_DEPOSIT, WALKTHROUGH_LEND_DEPOSIT_FIRST_TIME, WALKTHROUGH_LEND_WITHDRAW, WALKTHROUGH_LEND_WITHDRAW_ALL, type WalkthroughLendTransaction } from "./lendWalkthroughTransactions";

/** Measured on real wallets 2026-11-28: the rent a first deposit locks. */
const FIRST_TIME_RENT_LAMPORTS = 29_789_120n;
/** Measured live 2026-11-28 for a withdrawal of everything: what arrived, and the Kamino account rent that came back. */
export const WALKTHROUGH_POSITION_RAW = "15496523861";
const RENT_RETURNED_LAMPORTS = -24_165_120n;
const PRETEND_SIGNATURE = "5pretendSignatureWalkthroughOnly1111111111111111111111111111111111111111111111111111111";
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A plan as the server would return it for this transaction, expiring 25s from `nowMs`. */
export function walkthroughLendPlan(tx: WalkthroughLendTransaction, nowMs: number): LendExecutionPlan {
  const decoded = decodeKaminoLendTransaction(tx.unsignedTransaction);
  const fee = (decoded.ok ? kaminoLendNetworkFeeLamports(decoded.instructions) : null) ?? 15_000n;
  const all = tx.amountRaw === "all";
  const rent = all ? RENT_RETURNED_LAMPORTS : tx.firstTimeSetup ? FIRST_TIME_RENT_LAMPORTS : 0n;
  const amount = all ? BigInt(WALKTHROUGH_POSITION_RAW) : BigInt(tx.amountRaw);
  // As measured: a first deposit took one raw unit less than asked; a withdrawal landed one above;
  // a withdrawal of everything has no ask — the plan states what arrived.
  const delta = all ? amount : tx.kind === "deposit" ? -(tx.firstTimeSetup ? amount - 1n : amount) : amount + 1n;
  const statedRaw = all ? delta.toString() : tx.amountRaw;
  return {
    planId: "lend_walkthrough",
    actionId: "lend-walkthrough",
    unsignedTransaction: tx.unsignedTransaction,
    terms: {
      kind: tx.kind, providerId: "kamino", venueName: "Kamino", assetSymbol: "USDC",
      assetMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", assetDecimals: 6,
      amountRaw: statedRaw, amountTokens: rawToDecimalString(statedRaw, 6) ?? statedRaw, withdrawAll: all,
      firstTimeSetup: tx.firstTimeSetup,
      solCostLamports: (fee + rent).toString(), networkFeeLamports: fee.toString(), accountRentLamports: rent.toString(),
    },
    verification: {
      simulatedAssetDeltaRaw: delta.toString(), simulatedSolCostLamports: (fee + rent).toString(),
      checkedAt: new Date(nowMs).toISOString(), methodologyVersion: "walkthrough",
    },
    lastValidBlockHeight: 1,
    builtAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + 25_000).toISOString(),
  };
}

export interface LendWalkthroughState {
  key: string;
  group: string;
  label: string;
  note: string;
  tx: WalkthroughLendTransaction;
  walletConnected: boolean;
  /**
   * With `walletConnected: false`: the session knows a wallet whose link can be reopened (what every page
   * refresh leaves behind). "ok" — the first attempt opens it; "declined" — the first is refused, the
   * second opens it. Absent — no wallet is known at all, and the review offers Connect Wallet.
   */
  relink?: "ok" | "declined";
  /** FROZEN: the confirm step's state. Absent with no `live` → the review itself. */
  preset?: (plan: LendExecutionPlan) => LendFlowPreset;
  /** Show the Portfolio's Yield Strategies table with a Kamino row; the review opens from its Withdraw button. */
  row?: boolean;
  /** LIVE: what the pretend server, wallet and chain answer. */
  live?: { plan: "ok" | LendExecutionClientError; wallet: "approve" | "decline" | "fail"; chain: "confirmed" | "failed" | "never" };
}

const failed = (failure: LendFailureKey, signature: string | null = null) => (plan: LendExecutionPlan): LendFlowPreset =>
  ({ phase: "failed", plan: signature ? plan : null, failure, signature });
const at = (phase: LendFlowPreset["phase"], signature: string | null = null) => (plan: LendExecutionPlan): LendFlowPreset =>
  ({ phase, plan: phase === "preparing" ? null : plan, failure: null, signature });

const D = WALKTHROUGH_LEND_DEPOSIT, F = WALKTHROUGH_LEND_DEPOSIT_FIRST_TIME, W = WALKTHROUGH_LEND_WITHDRAW, A = WALKTHROUGH_LEND_WITHDRAW_ALL;
const REVIEW = "Deposit: review", STEP = "Deposit: confirm step", ENDS = "Deposit: endings", WD = "Withdraw", LIVE = "Live (pretend wallet)";

export const LEND_STATES: LendWalkthroughState[] = [
  { key: "review", group: REVIEW, label: "Review", note: "What opens from the card’s Review Deposit button. Deposit opens the confirm step.", tx: D, walletConnected: true },
  { key: "review-no-wallet", group: REVIEW, label: "No wallet known", note: "No wallet is known here to reconnect to. The primary button offers Connect Wallet instead of Deposit.", tx: D, walletConnected: false },
  { key: "review-relink", group: REVIEW, label: "After a refresh", note: "Signed in, but the wallet link is gone — what every page refresh leaves behind. Deposit is a normal button: pressing it reopens the link, spinning in place, and carries on to the confirm step.", tx: D, walletConnected: false, relink: "ok", live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "review-relink-declined", group: REVIEW, label: "Reconnect declined", note: "Same start, but the wallet declines the first request. Deposit is replaced by Reconnect Wallet; press it and the link opens, and Deposit returns.", tx: D, walletConnected: false, relink: "declined", live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "w-relink", group: REVIEW, label: "Withdraw after a refresh", note: "The same for a withdrawal: Withdraw is unavailable until an amount is typed (try 3 or Max), then reopens the link and carries on.", tx: W, walletConnected: false, relink: "ok", live: { plan: "ok", wallet: "approve", chain: "confirmed" } },

  { key: "preparing", group: STEP, label: "Preparing", note: "The transaction is being built, checked and simulated.", tx: D, walletConnected: true, preset: at("preparing") },
  { key: "ready", group: STEP, label: "Ready to approve", note: "Exact terms. Approve asks the wallet.", tx: D, walletConnected: true, preset: at("ready") },
  { key: "ready-first", group: STEP, label: "Ready — first Kamino deposit", note: "A wallet that has never used Kamino: the one-time account setup has its own line.", tx: F, walletConnected: true, preset: at("ready") },
  { key: "wallet", group: STEP, label: "Waiting for wallet", note: "The wallet has been asked. Cancel is gone: nothing here can cancel it.", tx: D, walletConnected: true, preset: at("awaiting_wallet") },
  { key: "confirming", group: STEP, label: "Confirming", note: "Sent. Waiting for the chain.", tx: D, walletConnected: true, preset: at("confirming", PRETEND_SIGNATURE) },
  { key: "completed", group: STEP, label: "Completed", note: "The amount that actually moved, not the amount asked.", tx: D, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },
  { key: "completed-first", group: STEP, label: "Completed — first deposit", note: "Asked 5, took 4.999999: the protocol rounds in the user’s favour.", tx: F, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },

  { key: "declined", group: ENDS, label: "Declined in wallet", note: "Close only — Cancel would be cancelling a cancellation.", tx: D, walletConnected: true, preset: failed("declined") },
  { key: "expired", group: ENDS, label: "Expired", note: "Not approved within 25 seconds.", tx: D, walletConnected: true, preset: failed("expired") },
  { key: "unavailable", group: ENDS, label: "Couldn’t prepare", note: "Kamino or the server did not answer, or the transaction did not pass the server’s checks.", tx: D, walletConnected: true, preset: failed("unavailable") },
  { key: "no-usdc", group: ENDS, label: "Not enough USDC", note: "The wallet holds less than the deposit.", tx: D, walletConnected: true, preset: failed("insufficient_balance") },
  { key: "no-sol", group: ENDS, label: "Not enough SOL for setup", note: "A first deposit from a wallet that cannot pay the account rent.", tx: F, walletConnected: true, preset: failed("insufficient_sol") },
  { key: "not-verified", group: ENDS, label: "Couldn’t verify", note: "The app’s own check refused the plan. The wallet was never asked.", tx: D, walletConnected: true, preset: failed("verification_failed") },
  { key: "not-sent", group: ENDS, label: "Wasn’t sent", note: "The wallet errored before sending.", tx: D, walletConnected: true, preset: failed("submit_failed") },
  { key: "failed", group: ENDS, label: "Failed on chain", note: "The chain ran it and rejected it. The link is the only way to see what happened.", tx: D, walletConnected: true, preset: failed("reverted", PRETEND_SIGNATURE) },
  { key: "timeout", group: ENDS, label: "Awaiting confirmation", note: "We stopped watching; it may still land. No Try Again — a second deposit must be a fresh decision.", tx: D, walletConnected: true, preset: failed("confirm_timeout", PRETEND_SIGNATURE) },

  { key: "w-row", group: WD, label: "Portfolio row", note: "The Kamino USDC lending row on the Portfolio: Withdraw takes the place of Manage and opens the review here. Type 3 or press Max to carry on with the pretend wallet.", tx: W, walletConnected: true, row: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "w-review", group: WD, label: "Review — choose an amount", note: "Opened from the Withdraw button on the Kamino row of the Portfolio. Type an amount or press Max; Withdraw is unavailable until the amount is valid. (To go on from here, use the live states below.)", tx: W, walletConnected: true },
  { key: "w-ready", group: WD, label: "Ready to approve", note: "No APY row on a withdrawal.", tx: W, walletConnected: true, preset: at("ready") },
  { key: "w-ready-all", group: WD, label: "Ready — everything", note: "Max: the exact amount is the one the simulation saw arrive. Emptying the position closes the Kamino account, so its rent comes back.", tx: A, walletConnected: true, preset: at("ready") },
  { key: "w-completed-all", group: WD, label: "Completed — everything", note: "", tx: A, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },
  { key: "w-completed", group: WD, label: "Completed", note: "Asked 3, received 3.000001: interest accrued between the quote and the transaction.", tx: W, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },
  { key: "w-nothing", group: WD, label: "Nothing to withdraw", note: "No Kamino deposit found for this wallet.", tx: W, walletConnected: true, preset: failed("no_position") },
  { key: "w-declined", group: WD, label: "Declined in wallet", note: "", tx: W, walletConnected: true, preset: failed("declined") },
  { key: "w-failed", group: WD, label: "Failed on chain", note: "", tx: W, walletConnected: true, preset: failed("reverted", PRETEND_SIGNATURE) },

  { key: "live", group: LIVE, label: "Deposit, start to finish", note: "Press Deposit, then Approve. The pretend wallet approves; the pretend chain confirms.", tx: D, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "live-first", group: LIVE, label: "First deposit, start to finish", note: "The same, for a wallet opening its Kamino account.", tx: F, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "live-decline", group: LIVE, label: "Decline in wallet", note: "The pretend wallet declines.", tx: D, walletConnected: true, live: { plan: "ok", wallet: "decline", chain: "confirmed" } },
  { key: "live-revert", group: LIVE, label: "Fails on chain", note: "The pretend chain rejects it.", tx: D, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "failed" } },
  { key: "live-down", group: LIVE, label: "Server unavailable, then Try Again", note: "The first request fails; Try Again succeeds.", tx: D, walletConnected: true, live: { plan: "unavailable", wallet: "approve", chain: "confirmed" } },
  { key: "live-withdraw", group: LIVE, label: "Withdraw 3 USDC, start to finish", note: "Type 3, press Withdraw, then Approve. The pretend server only has transactions for 3 USDC and for Max — any other valid amount gets “couldn’t prepare”.", tx: W, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "live-withdraw-all", group: LIVE, label: "Withdraw everything, start to finish", note: "Press Max, then Withdraw, then Approve.", tx: A, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
];

export function lendWalkthroughReview(state: LendWalkthroughState): LendReviewModelData {
  if (state.tx.kind === "deposit") return buildLendDepositReview({ id: "lend-walkthrough", amountRaw: state.tx.amountRaw, measuredApyPct: 6.42 });
  // A frozen confirm-step state shows a fixed withdrawal; the review and the live runs ask for the amount, as the app does.
  return state.preset
    ? buildLendWithdrawReview({ id: "lend-walkthrough", amountRaw: state.tx.amountRaw === "all" ? WALKTHROUGH_POSITION_RAW : state.tx.amountRaw })
    : buildLendWithdrawReview({ id: "lend-walkthrough", availableRaw: WALKTHROUGH_POSITION_RAW });
}

/**
 * The edges, all pretend. A frozen state never calls them; a live one gets its scripted answers.
 *
 * `link` is the page's own record of the pretend wallet link: whether it has been reopened, how many
 * attempts were made, and how to mark it open. It lives on the page because opening the link gives
 * the review a NEW seam (one with a wallet address), and the count has to outlive that.
 */
export function lendWalkthroughSeam(state: LendWalkthroughState, link?: { linked: boolean; attempts: { current: number }; onLinked: () => void }): LendExecutionSeam {
  let planCalls = 0;
  return {
    walletPublicKey: state.walletConnected || link?.linked === true ? state.tx.wallet : null,
    reconnect: state.relink && link
      ? async () => {
          await wait(1100);
          link.attempts.current += 1;
          if (state.relink === "declined" && link.attempts.current === 1) return false;
          link.onLinked();
          return true;
        }
      : undefined,
    planFetcher: async (request): Promise<LendExecutionClientResult> => {
      await wait(900);
      planCalls += 1;
      const answer = state.live?.plan ?? "unavailable";
      // A scripted outage happens once, so Try Again can be seen working.
      if (answer !== "ok" && planCalls === 1) return { ok: false, error: answer };
      // A withdrawal is sized by the user: the pretend server answers what was ASKED, from the two
      // real transactions it has (3 USDC, and everything). Anything else it cannot prepare.
      const tx = state.tx.kind === "deposit" ? state.tx : request.amountRaw === "all" ? WALKTHROUGH_LEND_WITHDRAW_ALL : request.amountRaw === WALKTHROUGH_LEND_WITHDRAW.amountRaw ? WALKTHROUGH_LEND_WITHDRAW : null;
      if (tx == null) return { ok: false, error: "unavailable" };
      return { ok: true, plan: walkthroughLendPlan(tx, Date.now()) };
    },
    submit: async (): Promise<SubmitOutcome> => {
      await wait(1400);
      if (state.live?.wallet === "approve") return { kind: "submitted", signature: PRETEND_SIGNATURE };
      return state.live?.wallet === "decline" ? { kind: "declined" } : { kind: "failed", detail: "walkthrough" };
    },
    confirmationFetcher: async () => {
      await wait(1200);
      if (state.live?.chain === "never") return { ok: true, state: "pending" };
      return { ok: true, state: state.live?.chain === "failed" ? "failed" : "confirmed" };
    },
  };
}

/** The Kamino USDC lending row as the Portfolio holds it for a position in the wallet's Kamino account. */
export const WALKTHROUGH_KAMINO_ROW: WalletPosition = {
  id: "klend-direct-walkthrough",
  source: "kamino",
  type: "protocol",
  symbol: "USDC",
  name: "Kamino Direct USDC",
  mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  icon: "assets/icons/token/usdc.svg",
  amount: WALKTHROUGH_POSITION_RAW,
  uiAmount: 15496.523861,
  decimals: 6,
  protocol: "Kamino",
  detection: "protocol_api",
  side: "supplied",
  priceUsd: 1,
  valueUsd: 15496.52,
  apy: 6.42,
  candidateId: "kamino_usdc_lending",
  existingPositionOnly: true,
  kaminoAccountHeld: true,
};
