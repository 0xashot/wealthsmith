/**
 * The Safety Buffer MOVE (product decision 2026-12-16) — every screen, each opened directly
 * (`/swap-walkthrough?bufferMove=…`), plus what the /testing Safety Buffer gallery needs to build its Move cards.
 *
 * The rails are built by the REAL pipeline (deriveRailSuggestions, real-wallet path, Medium risk) from a wallet with a
 * Kamino vault that has not passed WealthSmith's vetting, and the Kamino SOL/BTC read our tests captured. Every step
 * screen is a FROZEN preset of the real two-step flow (BufferMoveSteps). There is no real Kamino Vault transaction to
 * replay, so step 1 never runs live; step 2 does: the pretend server answers a 2,600 USDC deposit with the REAL unsigned
 * transaction the Kamino card walkthrough already uses (WALKTHROUGH_LEND_DEPOSIT_CARD), so the app's own check runs on
 * it. That is why this walkthrough's wallet has a $2,600 gap ($400 USDC against a $3,000 buffer). The pretend wallet
 * never signs anything; nothing is sent anywhere.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import type { LendExecutionSeam } from "../components/lend/lendExecutionSeam";
import type { LendFlowPreset } from "../components/lend/LendFlowSection";
import type { BufferMovePreset } from "../components/lend/BufferMoveSteps";
import type { LendExecutionPlan } from "../suggestions/lendExecution/lendExecutionContracts";
import type { LendFailureKey } from "../suggestions/lendExecution/lendFlow";
import type { SubmitOutcome } from "../suggestions/swapExecution/submitResolution";
import type { KlendDirectUsdcMarketSnapshot, KlendRealizedRate } from "../suggestions/klendDirectUsdcMarketData";
import type { SavedGoal } from "../types/goal";
import { deriveRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import { freshSnapshotOrNull, klendMarketHookStateFrom } from "../suggestions/useKlendDirectUsdcMarketSnapshot";
import { DEMO_LIVE_MARKET_FIGURES } from "../suggestions/marketData/demoMarketFigures";
import { DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { BUFFER_SUGGESTION_ID } from "../suggestions/bufferSuggestion";
import { WALKTHROUGH_KAMINO_MARKET_READ, WALKTHROUGH_KAMINO_MARKET_READ_SLOT } from "./kaminoWalkthroughMarketRead";
import { WALKTHROUGH_LEND_DEPOSIT_CARD } from "./lendWalkthroughTransactions";
import { walkthroughLendPlan } from "./lendWalkthroughFixtures";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** A made-up Allez vault address (base58, 44 characters) — never a real account. */
export const BUFFER_MOVE_ALLEZ_VAULT = "A11ezVau1t1111111111111111111111111111111111";
const PRETEND_SIGNATURE = "5pretendSignatureBufferMoveOnly11111111111111111111111111111111111111111111111111111111";
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A Kamino curated-vault USDC row exactly as the wallet read makes one ("kamino-vault-<address>"), not yet vetted. */
export function bufferMoveVaultRow(usd: number, vault: string = BUFFER_MOVE_ALLEZ_VAULT, product = "Allez USDC", curator = "Allez Labs"): WalletPosition {
  return {
    id: `kamino-vault-${vault}`, source: "kamino", type: "protocol", symbol: "USDC", name: product, mint: USDC_MINT,
    amount: String(usd), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, recognizedValueUsd: usd,
    protocol: "Kamino", detection: "protocol_api", side: "supplied", existingPositionOnly: true, withdrawalState: "unresolved",
    curatedLending: { protocol: "Kamino", productName: product, curator, vaultAddress: vault, detectionConfidence: "high" },
  } as unknown as WalletPosition;
}
export const bufferMoveWalletUsdc = (usd: number): WalletPosition => ({
  id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC_MINT, amount: String(Math.round(usd * 1e6)),
  uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance",
} as unknown as WalletPosition);
const sol = { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(60 * 1e9), uiAmount: 60, decimals: 9, priceUsd: 150, valueUsd: 9000, detection: "direct_wallet_balance" } as unknown as WalletPosition;

/**
 * The Kamino SOL/BTC read the tests captured, as our server would send it at `nowMs`, through the SAME functions the
 * app's hook uses. "fresh": a trusted measured rate; "stale": three minutes old — no trusted rate, so no in-app move.
 */
export function bufferMoveMarketSnapshot(nowMs: number, kind: "fresh" | "stale" = "fresh"): KlendDirectUsdcMarketSnapshot | null {
  const realizedRate: KlendRealizedRate = { supplyApyPct: 4.17, publishedSupplyApyPct: 4.17, windowSeconds: 240, fromSlot: WALKTHROUGH_KAMINO_MARKET_READ_SLOT - 1100, toSlot: WALKTHROUGH_KAMINO_MARKET_READ_SLOT };
  const observedAt = new Date(nowMs - (kind === "stale" ? 180_000 : 20_000)).toISOString();
  const kaminoUsdcLending = { ...WALKTHROUGH_KAMINO_MARKET_READ, observedAt, realizedRate };
  const hook = klendMarketHookStateFrom(
    { data: { schemaVersion: 1, generatedAt: new Date(nowMs).toISOString(), network: null, nativeStaking: null, liquidStaking: { jitosol: null }, kaminoUsdcLending }, serverNowMs: nowMs, version: 1 },
    true,
  );
  return freshSnapshotOrNull(hook) ?? (kind === "stale" ? hook.snapshot ?? null : null);
}

/** A rail built by the real pipeline: wallet USDC + one unvetted Allez vault, a $3,000 buffer ($1,000 × 3 months). */
export function buildBufferMoveRail(o: { walletUsd: number; vaultUsd: number; profile?: string; market?: "fresh" | "stale" }, nowMs: number): RailSuggestions {
  const goal: SavedGoal = { ...DEMO_GOAL, risk_tolerance: o.profile ?? "medium" };
  const snapshot = bufferMoveMarketSnapshot(nowMs, o.market ?? "fresh");
  const data = deriveRailSuggestions({
    positions: [sol, bufferMoveWalletUsdc(o.walletUsd), bufferMoveVaultRow(o.vaultUsd)], pricedAsOf: nowMs, goal, dataMode: "real_wallet",
    ...(snapshot ? { klendMarketSnapshot: snapshot } : {}),
    liveMarket: DEMO_LIVE_MARKET_FIGURES,
  });
  return { ...data, loading: false };
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * The step screens: hand-built plans for frozen presets (display only — a frozen state runs no check).
 * ------------------------------------------------------------------------------------------------------------------ */
/** What step 1 returned in these screens: the $5,000 position plus a little interest. */
export const BUFFER_MOVE_ARRIVED_RAW = "5000012345";
const SHARE_ACCOUNT_RENT_RETURNED = -2_039_280n;

function vaultWithdrawPlan(nowMs: number, arrivedRaw: string = BUFFER_MOVE_ARRIVED_RAW): LendExecutionPlan {
  const base = walkthroughLendPlan(WALKTHROUGH_LEND_DEPOSIT_CARD, nowMs);
  const fee = BigInt(base.terms.networkFeeLamports);
  return {
    ...base,
    terms: {
      ...base.terms, kind: "withdraw", providerId: "kamino_vault", venueName: "Kamino Vault", amountRaw: arrivedRaw, amountTokens: arrivedRaw,
      withdrawAll: true, firstTimeSetup: false, accountRentLamports: SHARE_ACCOUNT_RENT_RETURNED.toString(),
      solCostLamports: (fee + SHARE_ACCOUNT_RENT_RETURNED).toString(), vaultAddress: BUFFER_MOVE_ALLEZ_VAULT,
    },
    verification: { ...base.verification, simulatedAssetDeltaRaw: arrivedRaw, simulatedSolCostLamports: (fee + SHARE_ACCOUNT_RENT_RETURNED).toString() },
  } as LendExecutionPlan;
}
function depositPlan(nowMs: number, opts: { amountRaw?: string; firstTime?: boolean } = {}): LendExecutionPlan {
  const base = walkthroughLendPlan(WALKTHROUGH_LEND_DEPOSIT_CARD, nowMs);
  const amountRaw = opts.amountRaw ?? base.terms.amountRaw;
  const rent = opts.firstTime ? 29_789_120n : 0n;
  const fee = BigInt(base.terms.networkFeeLamports);
  return {
    ...base,
    terms: { ...base.terms, amountRaw, amountTokens: amountRaw, firstTimeSetup: opts.firstTime === true, accountRentLamports: rent.toString(), solCostLamports: (fee + rent).toString() },
    verification: { ...base.verification, simulatedAssetDeltaRaw: `-${amountRaw}`, simulatedSolCostLamports: (fee + rent).toString() },
  } as LendExecutionPlan;
}
const at = (phase: LendFlowPreset["phase"], plan: LendExecutionPlan | null, signature: string | null = null): LendFlowPreset =>
  ({ phase, plan: phase === "preparing" ? null : plan, failure: null, signature });
const failed = (failure: LendFailureKey, availableRaw: string | null = null): LendFlowPreset =>
  ({ phase: "failed", plan: null, failure, signature: null, ...(availableRaw != null ? { availableRaw } : {}) });

export interface BufferMoveWalkthroughState {
  key: string;
  group: string;
  label: string;
  note: string;
  /** The wallet the rail is built from. Default: $400 USDC + $5,000 Allez, Medium. */
  wallet?: { walletUsd: number; vaultUsd: number; profile?: string; market?: "fresh" | "stale" };
  /** "rail": the suggestions rail with the Safety Buffer card's review open (live). Otherwise the review by itself. */
  rail?: boolean;
  /** The steps, frozen at a screen. Absent: the review itself, nothing pressed. */
  preset?: (nowMs: number) => BufferMovePreset;
  /** What the pretend wallet answers in a step that runs live (step 2). Default: approves. */
  wallet2?: "approve" | "decline";
}

const CARD = "Card and review", S1 = "Step 1: withdraw everything from the vault", S2 = "Step 2: deposit the gap into Kamino SOL/BTC", OTHER = "Other wallets";
const step1 = (p: (nowMs: number) => LendFlowPreset, arrivedRaw: string | null = null) => (nowMs: number): BufferMovePreset => ({ stage: "step1", step1: p(nowMs), arrivedRaw });
const step2 = (p: (nowMs: number) => LendFlowPreset) => (nowMs: number): BufferMovePreset => ({ stage: "step2", step2: p(nowMs), arrivedRaw: BUFFER_MOVE_ARRIVED_RAW });

export const BUFFER_MOVE_STATES: BufferMoveWalkthroughState[] = [
  { key: "bm-card", group: CARD, label: "The card → its review", rail: true, note: "A Medium wallet with $400 USDC, a $3,000 Safety Buffer and $5,000 in Allez USDC, a Kamino vault that has not passed WealthSmith's vetting. The Safety Buffer card is the engine's own: move it, put the $2,600 gap into Kamino SOL/BTC, keep $2,400. Its review opens with Start Step 1. (Pressing it here ends on “Couldn't Prepare”: there is no real vault transaction to replay — the frozen screens below show each step.)" },
  { key: "bm-review", group: CARD, label: "Review", note: "What Review Move opens: the two labelled steps and the figures. Start Step 1 opens step 1." },
  { key: "bm-step1-ready", group: S1, label: "Ready to approve", note: "Step 1 of 2: everything in the vault, the vault's share-account rent coming back, the network fee.", preset: step1((n) => at("ready", vaultWithdrawPlan(n))) },
  { key: "bm-step1-wallet", group: S1, label: "Waiting for Wallet", note: "The wallet has been asked. The back control stays, disabled; Cancel is gone.", preset: step1((n) => at("awaiting_wallet", vaultWithdrawPlan(n))) },
  { key: "bm-step1-confirming", group: S1, label: "Confirming", note: "Sent. Waiting for the chain.", preset: step1((n) => at("confirming", vaultWithdrawPlan(n), PRETEND_SIGNATURE)) },
  { key: "bm-step1-done", group: S1, label: "Withdrawal Complete → Continue to Step 2", note: "Step 1 landed: what arrived, and the next step's line. Press Continue to Step 2: step 2 runs LIVE on the pretend server — a real 2,600 USDC deposit transaction is checked, the pretend wallet approves, the pretend chain confirms.", preset: step1((n) => at("confirmed", vaultWithdrawPlan(n), PRETEND_SIGNATURE), BUFFER_MOVE_ARRIVED_RAW) },
  { key: "bm-step1-unavailable", group: S1, label: "Couldn't prepare", note: "The vault can't pay out everything right now, or the server didn't answer. Nothing moved.", preset: step1(() => failed("unavailable")) },
  { key: "bm-step1-timeout", group: S1, label: "Awaiting Confirmation", note: "Sent, but the chain didn't confirm in time. The withdrawal may still complete; no Continue to Step 2 is offered — closing re-reads the wallet.", preset: step1(() => ({ ...failed("confirm_timeout"), signature: PRETEND_SIGNATURE })) },
  { key: "bm-step1-declined", group: S1, label: "Declined in wallet", note: "Nothing moved; Review Withdrawal starts step 1 again.", preset: step1(() => failed("declined")) },
  { key: "bm-step2-ready", group: S2, label: "Ready to approve", note: "Step 2 of 2: exactly the $2,600 gap, the measured rate, the network fee.", preset: step2((n) => at("ready", depositPlan(n))) },
  { key: "bm-step2-ready-first", group: S2, label: "Ready — first Kamino deposit", note: "A wallet that has never used Kamino lending: the one-time account setup has its own line.", preset: step2((n) => at("ready", depositPlan(n, { firstTime: true }))) },
  { key: "bm-step2-wallet", group: S2, label: "Waiting for Wallet", note: "", preset: step2((n) => at("awaiting_wallet", depositPlan(n))) },
  { key: "bm-step2-confirming", group: S2, label: "Confirming", note: "", preset: step2((n) => at("confirming", depositPlan(n), PRETEND_SIGNATURE)) },
  { key: "bm-step2-done", group: S2, label: "Deposit Complete", note: "Both steps landed. Closing re-reads the wallet: the buffer is complete and the card is gone.", preset: step2((n) => at("confirmed", depositPlan(n), PRETEND_SIGNATURE)) },
  { key: "bm-step2-declined", group: S2, label: "Declined in wallet", note: "The honest line under the ending: the USDC is in the wallet and already counts; the Earn Yield on USDC suggestion offers the deposit.", preset: step2(() => failed("declined")) },
  { key: "bm-step2-expired", group: S2, label: "Timed out", note: "", preset: step2(() => failed("expired")) },
  { key: "bm-step2-timeout", group: S2, label: "Awaiting Confirmation", note: "Sent, but the chain didn't confirm in time. The deposit may still complete, so the “Your USDC is in your wallet” line is NOT shown here — it could invite a second deposit.", preset: step2(() => ({ ...failed("confirm_timeout"), signature: PRETEND_SIGNATURE })) },
  { key: "bm-step2-not-enough", group: S2, label: "Not enough USDC", note: "Asked once more after 2 seconds (the server's read can lag right after step 1), then this ending.", preset: step2(() => failed("insufficient_balance", "400000000")) },
  { key: "bm-step2-not-enough-sol", group: S2, label: "Not enough SOL for setup", note: "A first Kamino deposit needs about 0.03 SOL.", preset: step2(() => failed("insufficient_sol", "12345678")) },
  { key: "bm-vault-smaller", group: OTHER, label: "Vault smaller than the gap — review", wallet: { walletUsd: 400, vaultUsd: 1500 }, note: "$1,500 in the vault against a $2,600 gap: step 2 deposits all of it; nothing stays." },
  { key: "bm-high", group: OTHER, label: "High risk profile — review", wallet: { walletUsd: 400, vaultUsd: 5000, profile: "high" }, note: "High is covered by the decision too: the same move." },
  { key: "bm-low", group: OTHER, label: "Low risk profile — withdraw only", wallet: { walletUsd: 400, vaultUsd: 5000, profile: "low" }, note: "Low may not lend, so nothing points to Kamino SOL/BTC. The review withdraws everything to the wallet, in the app, with one approval: Withdraw prepares the transaction in place (“Preparing Transaction”) and goes straight to the wallet — no Review Withdrawal step. Very Low and Very High work the same. (Pressing Withdraw here ends on “Couldn't Prepare”: there is no real vault transaction to replay.)" },
  { key: "bm-no-rate", group: OTHER, label: "No trusted rate — withdraw only", wallet: { walletUsd: 400, vaultUsd: 5000, market: "stale" }, note: "The Kamino SOL/BTC read is too old: no in-app deposit without a trusted rate, so the card stays review-only." },
];

/** The pretend edges. Step 2's deposit of 2,600 USDC gets the REAL unsigned transaction; anything else cannot be prepared. */
export function bufferMoveWalkthroughSeam(state: BufferMoveWalkthroughState): LendExecutionSeam {
  return {
    walletPublicKey: WALKTHROUGH_LEND_DEPOSIT_CARD.wallet,
    planFetcher: async (request) => {
      await wait(900);
      if ((request.venue ?? "kamino") === "kamino" && request.kind === "deposit" && request.amountRaw === WALKTHROUGH_LEND_DEPOSIT_CARD.amountRaw) {
        return { ok: true, plan: walkthroughLendPlan(WALKTHROUGH_LEND_DEPOSIT_CARD, Date.now()) };
      }
      return { ok: false, error: "unavailable" };
    },
    submit: async (): Promise<SubmitOutcome> => {
      await wait(1400);
      return state.wallet2 === "decline" ? { kind: "declined" } : { kind: "submitted", signature: PRETEND_SIGNATURE };
    },
    confirmationFetcher: async () => {
      await wait(1200);
      return { ok: true, state: "confirmed" };
    },
  };
}

/** The card's id on the rail. */
export const BUFFER_MOVE_CARD_ID = BUFFER_SUGGESTION_ID;
