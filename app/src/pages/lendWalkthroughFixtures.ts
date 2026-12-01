/**
 * Every state of a Kamino deposit / withdrawal, each opened directly (`/swap-walkthrough?lend=…`).
 *
 * Two kinds of state:
 *   • FROZEN — the confirm step opened at one state. Nothing runs until a Refresh / Try Again is pressed;
 *              then it carries on with the pretend server and wallet, as the app would with real ones.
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
import { WALKTHROUGH_LEND_DEPOSIT, WALKTHROUGH_LEND_DEPOSIT_CARD, WALKTHROUGH_LEND_DEPOSIT_FIRST_TIME, WALKTHROUGH_LEND_WITHDRAW, WALKTHROUGH_LEND_WITHDRAW_ALL, WALKTHROUGH_LEND_WITHDRAW_REBALANCE, type WalkthroughLendTransaction } from "./lendWalkthroughTransactions";
import { buildDemoContributionRail, DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { deriveRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import { freshSnapshotOrNull, klendMarketHookStateFrom } from "../suggestions/useKlendDirectUsdcMarketSnapshot";
import type { KlendRealizedRate } from "../suggestions/klendDirectUsdcMarketData";
import { DEMO_LIVE_MARKET_FIGURES } from "../suggestions/marketData/demoMarketFigures";
import { WALKTHROUGH_KAMINO_MARKET_READ, WALKTHROUGH_KAMINO_MARKET_READ_SLOT } from "./kaminoWalkthroughMarketRead";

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
      solPriceUsd: 150,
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
  /**
   * Show the suggestions rail of a wallet whose USDC sits in Kamino, with its Rebalance review open: the
   * withdrawal is that review's own footer, for exactly the amount the card names.
   */
  rail?: boolean;
  /** LIVE: what the pretend server, wallet and chain answer. */
  live?: { plan: "ok" | LendExecutionClientError; wallet: "approve" | "decline" | "fail"; chain: "confirmed" | "failed" | "never" };
  /**
   * Show the suggestions rail of a wallet with USDC above its Safety Buffer (Medium risk), built by the REAL pipeline
   * from what our server would have sent about the Kamino reserve:
   *   "fresh"          a current read whose measured rate agrees with Kamino's published one → the card;
   *   "no_measurement" the server has just started (one read is not a measurement) → no card;
   *   "disagree"       measured and published differ by more than 10% → no card;
   *   "stale"          the read is more than two minutes old → no card.
   */
  card?: "fresh" | "no_measurement" | "disagree" | "stale" | "emergency";
}

const failed = (failure: LendFailureKey, signature: string | null = null, availableRaw: string | null = null) => (plan: LendExecutionPlan): LendFlowPreset =>
  ({ phase: "failed", plan: signature ? plan : null, failure, signature, ...(availableRaw != null ? { availableRaw } : {}) });
const at = (phase: LendFlowPreset["phase"], signature: string | null = null) => (plan: LendExecutionPlan): LendFlowPreset =>
  ({ phase, plan: phase === "preparing" ? null : plan, failure: null, signature });

const C = WALKTHROUGH_LEND_DEPOSIT_CARD;
const D = WALKTHROUGH_LEND_DEPOSIT, F = WALKTHROUGH_LEND_DEPOSIT_FIRST_TIME, W = WALKTHROUGH_LEND_WITHDRAW, A = WALKTHROUGH_LEND_WITHDRAW_ALL, R = WALKTHROUGH_LEND_WITHDRAW_REBALANCE;
const CARD = "Deposit: the card and its live rate", REVIEW = "Deposit: review", STEP = "Deposit: confirm step", ENDS = "Deposit: endings", RB = "Withdraw: from the Rebalance suggestion", WD = "Withdraw: confirm step", LIVE = "Live (pretend wallet)";

export const LEND_STATES: LendWalkthroughState[] = [
  { key: "card", group: CARD, label: "Card → review → Deposit", note: "A wallet with $3,500 USDC, a $3,000 Safety Buffer and a Medium risk profile. The card is the engine’s own: $2,600 — the $500 above the buffer plus 70% of the buffer ($2,100) — at the rate our server MEASURED on chain (4.17%), which agrees with Kamino’s published rate. The review says how much is buffer money and that $900 stays in the wallet. The older “Put Stablecoins to Work” card is not shown beside it. Press Deposit, then Approve — the pretend wallet approves.", tx: C, walletConnected: true, rail: true, card: "fresh", live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "card-no-measurement", group: CARD, label: "No rate yet", note: "Our server has just started: it has read the reserve once, and one read is not a measurement. For about three minutes there is no rate. The card still shows and says the live rate isn’t available — no stale or published-only number stands in. Its button is “Review”; the review shows “Variable APY — Not available” and ends in “Deposit on Kamino”, which opens Kamino’s own app in a new tab. There is no in-app deposit without a rate (Ashot, 2026-12-01: the same as staking).", tx: C, walletConnected: true, rail: true, card: "no_measurement" },
  { key: "card-disagree", group: CARD, label: "Rates disagree", note: "The rate measured on chain and the rate Kamino publishes differ by more than 10% (here 10.00% against 4.17% — what Kamino’s SDK reported on 2026-11-30). Neither is trusted, so neither is shown: the card says the rate isn’t available and hands off to Kamino, as in “No rate yet”.", tx: C, walletConnected: true, rail: true, card: "disagree" },
  { key: "card-emergency", group: CARD, label: "Kamino in emergency mode", note: "A fresh read with a trusted rate — and the reserve in emergency mode. A refusal we KNOW about hides the card entirely (so does a fresh read saying deposits are off, or that the market is too full for the amount); the older “Put Stablecoins to Work” card shows instead. Only a rate that is missing, too old or disputed leaves the card up without one.", tx: C, walletConnected: true, rail: true, card: "emergency" },
  { key: "card-stale", group: CARD, label: "Read too old", note: "The last read of the reserve is three minutes old (the window is two). Nothing it said is used: the card says the rate isn’t available and hands off to Kamino until a fresh read arrives.", tx: C, walletConnected: true, rail: true, card: "stale" },

  { key: "review", group: REVIEW, label: "Review", note: "What opens from the card’s Review Deposit button. Deposit opens the confirm step.", tx: D, walletConnected: true },
  { key: "review-no-wallet", group: REVIEW, label: "No wallet known", note: "No wallet is known here to reconnect to. The primary button offers Connect Wallet instead of Deposit.", tx: D, walletConnected: false },
  { key: "review-relink", group: REVIEW, label: "After a refresh", note: "Signed in, but the wallet link is gone — what every page refresh leaves behind. Deposit is a normal button: pressing it reopens the link, spinning in place, and carries on to the confirm step.", tx: D, walletConnected: false, relink: "ok", live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "review-relink-declined", group: REVIEW, label: "Reconnect declined", note: "Same start, but the wallet declines the first request. Deposit is replaced by Reconnect Wallet; press it and the link opens, and Deposit returns.", tx: D, walletConnected: false, relink: "declined", live: { plan: "ok", wallet: "approve", chain: "confirmed" } },

  { key: "preparing", group: STEP, label: "Preparing", note: "The transaction is being built, checked and simulated.", tx: D, walletConnected: true, preset: at("preparing") },
  { key: "ready", group: STEP, label: "Ready to approve", note: "Exact terms. Approve asks the wallet.", tx: D, walletConnected: true, preset: at("ready") },
  { key: "ready-first", group: STEP, label: "Ready — first Kamino deposit", note: "A wallet that has never used Kamino: the one-time account setup has its own line.", tx: F, walletConnected: true, preset: at("ready") },
  { key: "wallet", group: STEP, label: "Waiting for Wallet", note: "The wallet has been asked. Cancel is gone: nothing here can cancel it.", tx: D, walletConnected: true, preset: at("awaiting_wallet") },
  { key: "confirming", group: STEP, label: "Confirming", note: "Sent. Waiting for the chain.", tx: D, walletConnected: true, preset: at("confirming", PRETEND_SIGNATURE) },
  { key: "completed", group: STEP, label: "Completed", note: "The amount that actually moved, not the amount asked.", tx: D, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },
  { key: "completed-first", group: STEP, label: "Completed — first deposit", note: "Asked 5, took 4.999999: the protocol rounds in the user’s favour.", tx: F, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },

  { key: "declined", group: ENDS, label: "Declined in wallet", note: "Review Deposit returns to the confirm step with fresh terms. Close beside it — Cancel would be cancelling a cancellation.", tx: D, walletConnected: true, preset: failed("declined") },
  { key: "expired", group: ENDS, label: "Expired", note: "Not approved within 25 seconds.", tx: D, walletConnected: true, preset: failed("expired") },
  { key: "unavailable", group: ENDS, label: "Couldn’t prepare", note: "Kamino or the server did not answer, or the transaction did not pass the server’s checks.", tx: D, walletConnected: true, preset: failed("unavailable") },
  { key: "no-usdc", group: ENDS, label: "Not enough USDC", note: "The wallet holds less than the deposit: the sentence states the amount asked for and the balance found (here 1.204311 USDC, shown to the cent, rounded down).", tx: D, walletConnected: true, preset: failed("insufficient_balance", null, "1204311") },
  { key: "no-sol", group: ENDS, label: "Not enough SOL for setup", note: "A first deposit from a wallet that cannot pay the account rent: the sentence states what is needed and the SOL found (here 0.012345678 SOL, shown to four decimals, rounded down).", tx: F, walletConnected: true, preset: failed("insufficient_sol", null, "12345678") },
  { key: "not-verified", group: ENDS, label: "Couldn’t verify", note: "The app’s own check refused the plan. The wallet was never asked.", tx: D, walletConnected: true, preset: failed("verification_failed") },
  { key: "not-sent", group: ENDS, label: "Wasn’t sent", note: "The wallet errored before sending.", tx: D, walletConnected: true, preset: failed("submit_failed") },
  { key: "failed", group: ENDS, label: "Failed on chain", note: "The chain ran it and rejected it. The link is the only way to see what happened.", tx: D, walletConnected: true, preset: failed("reverted", PRETEND_SIGNATURE) },
  { key: "signed-late", group: ENDS, label: "Signed too late", note: "Approved in the wallet after the transaction’s life (about half a minute) had run out — a slow hardware-wallet approval. It never reached the chain: nothing moved, there is no link, and Try Again starts over. The same ending as staking’s.", tx: D, walletConnected: true, preset: failed("not_landed", PRETEND_SIGNATURE) },
  { key: "timeout", group: ENDS, label: "Awaiting confirmation", note: "We stopped watching; it may still land. No Try Again — a second deposit must be a fresh decision.", tx: D, walletConnected: true, preset: failed("confirm_timeout", PRETEND_SIGNATURE) },

  { key: "rb-withdraw", group: RB, label: "Rebalance: withdraw from Kamino", note: "A wallet whose USDC sits in Kamino. The Rebalance card names the amount; its review ends in Withdraw, which opens the confirm step for exactly that amount — nothing is typed. Press Withdraw, then Approve.", tx: R, walletConnected: true, rail: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "rb-withdraw-relink", group: RB, label: "Rebalance: after a refresh", note: "The same, signed in but with the wallet link gone. Withdraw is a normal button: pressing it reopens the link, spinning in place, and carries on to the confirm step.", tx: R, walletConnected: false, relink: "ok", rail: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "rb-withdraw-decline", group: RB, label: "Rebalance: declined in wallet", note: "The pretend wallet declines the withdrawal.", tx: R, walletConnected: true, rail: true, live: { plan: "ok", wallet: "decline", chain: "confirmed" } },

  { key: "w-ready", group: WD, label: "Ready to approve", note: "No APY row on a withdrawal.", tx: W, walletConnected: true, preset: at("ready") },
  { key: "w-ready-all", group: WD, label: "Ready — everything", note: "A withdrawal of the whole position: the exact amount is the one the simulation saw arrive. Emptying the position closes the Kamino account, so its rent comes back.", tx: A, walletConnected: true, preset: at("ready") },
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
  { key: "live-withdraw", group: LIVE, label: "Withdraw 3 USDC, start to finish", note: "Press Withdraw, then Approve.", tx: W, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
  { key: "live-withdraw-all", group: LIVE, label: "Withdraw everything, start to finish", note: "Press Withdraw, then Approve. The amount shown is approximate until the transaction is prepared.", tx: A, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "confirmed" } },
];

export function lendWalkthroughReview(state: LendWalkthroughState): LendReviewModelData {
  if (state.tx.kind === "deposit") return buildLendDepositReview({ id: "lend-walkthrough", amountRaw: state.tx.amountRaw, measuredApyPct: 6.42 });
  // A withdrawal's amount is given, as in the app — "all" with the position's value as its approximation.
  return buildLendWithdrawReview({ id: "lend-walkthrough", amountRaw: state.tx.amountRaw, ...(state.tx.amountRaw === "all" ? { approxAllRaw: WALKTHROUGH_POSITION_RAW } : {}) });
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
      const answer = state.live?.plan ?? "ok";
      // A scripted outage happens once, so Try Again can be seen working.
      if (answer !== "ok" && planCalls === 1) return { ok: false, error: answer };
      // The pretend server answers what was ASKED, from the real withdrawals it has (3 USDC, the
      // Rebalance's 7,650 USDC, and everything). Anything else it cannot prepare.
      const tx = state.tx.kind === "deposit" ? state.tx : [WALKTHROUGH_LEND_WITHDRAW, WALKTHROUGH_LEND_WITHDRAW_REBALANCE, WALKTHROUGH_LEND_WITHDRAW_ALL].find((t) => t.amountRaw === request.amountRaw) ?? null;
      if (tx == null) return { ok: false, error: "unavailable" };
      return { ok: true, plan: walkthroughLendPlan(tx, Date.now()) };
    },
    submit: async (): Promise<SubmitOutcome> => {
      await wait(1400);
      // A state with no script of its own carries on happily: the pretend wallet approves.
      if ((state.live?.wallet ?? "approve") === "approve") return { kind: "submitted", signature: PRETEND_SIGNATURE };
      return state.live?.wallet === "decline" ? { kind: "declined" } : { kind: "failed", detail: "walkthrough" };
    },
    confirmationFetcher: async () => {
      await wait(1200);
      if (state.live?.chain === "never") return { ok: true, state: "pending" };
      return { ok: true, state: state.live?.chain === "failed" ? "failed" : "confirmed" };
    },
  };
}

/**
 * The rail of a wallet whose stables all sit in Kamino — built by the REAL pipeline, so the Rebalance
 * card, its amount ("Withdraw $7,650 from Kamino and swap it to SOL") and the withdrawal it carries are
 * what the engine produces, not a mock-up. WALKTHROUGH_LEND_WITHDRAW_REBALANCE is the real unsigned
 * Kamino transaction for exactly that amount.
 */
export function buildKaminoRebalanceWalkthroughRail(opts: { kaminoAccountHeld?: boolean } = {}): RailSuggestions {
  const sol = { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((6000 / 150) * 1e9)), uiAmount: 6000 / 150, decimals: 9, priceUsd: 150, valueUsd: 6000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  const kamino = { ...WALKTHROUGH_KAMINO_ROW, kaminoAccountHeld: opts.kaminoAccountHeld ?? true, withdrawalState: "fully_withdrawable", liquidValueUsd: 15496.52, recognizedValueUsd: 15496.52, dedupeKey: "klend:walkthrough" } as unknown as WalletPosition;
  return buildDemoContributionRail(DEMO_GOAL, [sol, kamino]);
}

/** The Kamino USDC lending position as the portfolio holds it when it sits in the wallet's Kamino account. */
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

/** The id of the engine's own Kamino deposit card. */
export const KAMINO_DEPOSIT_CARD_ID = "direct-lending-production";

/**
 * The rail of a wallet with USDC above its Safety Buffer — built by the REAL pipeline, on the real-wallet
 * path, from the market-data document our server would have sent. The document goes through the SAME
 * function the app's hook uses (klendMarketHookStateFrom → freshSnapshotOrNull), so whether the card
 * appears is the app's decision, not the gallery's. `nowMs` is the server's clock.
 */
export function buildKaminoCardWalkthroughRail(kind: NonNullable<LendWalkthroughState["card"]>, nowMs: number): RailSuggestions {
  const measured: KlendRealizedRate = { supplyApyPct: 4.17, publishedSupplyApyPct: 4.17, windowSeconds: 240, fromSlot: WALKTHROUGH_KAMINO_MARKET_READ_SLOT - 1100, toSlot: WALKTHROUGH_KAMINO_MARKET_READ_SLOT };
  const realizedRate: KlendRealizedRate | null =
    kind === "no_measurement" ? null : kind === "disagree" ? { ...measured, supplyApyPct: 10.0 } : measured;
  const observedAt = new Date(nowMs - (kind === "stale" ? 180_000 : 20_000)).toISOString();
  // "emergency": a fresh read, a trusted rate — and the reserve in emergency mode. A KNOWN refusal: no card at all.
  const availability = kind === "emergency" ? { ...WALKTHROUGH_KAMINO_MARKET_READ.availability, reserveEmergencyMode: 1 } : WALKTHROUGH_KAMINO_MARKET_READ.availability;
  const kaminoUsdcLending = { ...WALKTHROUGH_KAMINO_MARKET_READ, availability, observedAt, realizedRate };
  const hook = klendMarketHookStateFrom(
    { data: { schemaVersion: 1, generatedAt: new Date(nowMs).toISOString(), network: null, nativeStaking: null, liquidStaking: { jitosol: null }, kaminoUsdcLending }, serverNowMs: nowMs, version: 1 },
    true,
  );
  const snapshot = freshSnapshotOrNull(hook);
  const sol = { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(60 * 1e9), uiAmount: 60, decimals: 9, priceUsd: 150, valueUsd: 9000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  const usdc = { id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "3500000000", uiAmount: 3500, decimals: 6, priceUsd: 1, valueUsd: 3500, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  const data = deriveRailSuggestions({
    positions: [sol, usdc], pricedAsOf: nowMs, goal: DEMO_GOAL, dataMode: "real_wallet",
    ...(snapshot ? { klendMarketSnapshot: snapshot } : {}),
    liveMarket: DEMO_LIVE_MARKET_FIGURES,
  });
  return { ...data, loading: false };
}
