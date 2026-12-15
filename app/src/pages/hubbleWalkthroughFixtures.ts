/**
 * hubbleWalkthroughFixtures — every state of a Hubble Repay / Withdraw / Close, opened directly (2026-12-15,
 * hubbleDecision AMENDED 2026-12-15). REVIEW SURFACE ONLY.
 *
 * The real dialog and the real Yield Strategies rows (built by the real reader, hubbleLoanToPosition), on a PRETEND
 * server and wallet (HubbleSeamContext): nothing reaches a real wallet or our server. The pretend server builds its
 * plan with the lane's own instruction builder (hubblePlanInstructions), so the browser's own check
 * (checkHubblePlan → verifyHubblePlan) runs for real here. Synthetic protocol accounts; the PSM reserve is the real PDA.
 */
import { Buffer } from "buffer";
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { hubbleLoanToPosition, type HubbleLoanFacts } from "../wallet/hubble";
import type { HubbleLoanIdentity, WalletPosition } from "../wallet/walletPosition";
import type { HubbleSeam } from "../components/hubble/hubbleSeam";
import type { HubbleClientError } from "../suggestions/hubbleExecution/hubbleApi";
import { USDH_MINT, WSOL_MINT, type HubbleAction, type HubbleExpectation, type HubblePlan, type HubbleRequest } from "../suggestions/hubbleExecution/hubbleContracts";
import { hubblePlanInstructions, hubblePsmReserveAddress } from "../suggestions/hubbleExecution/hubbleInstructions";
import { verifyHubblePlan } from "../suggestions/hubbleExecution/hubbleVerification";
import { hubbleRepayMaxRaw, hubbleWithdrawState, hubbleWithdrawableCollateral, planHubbleRepay } from "../suggestions/hubbleExecution/hubbleAmounts";
import { WALKTHROUGH_STAKE_WALLET } from "./stakeWalkthroughTransactions";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const key = (seed: number) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 13))).publicKey.toBase58();
const MSOL_MINT = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So";
const PRICE: Record<string, number> = { [WSOL_MINT]: 140, [MSOL_MINT]: 175, [USDH_MINT]: 1 };
const MARKET = key(62);
/** Synthetic protocol accounts (the server reads the real ones from the chain). */
const PROTOCOL = {
  globalConfig: key(70), borrowingVaults: key(71), stablecoinMintAuthority: key(72), burningVault: key(73), burningVaultAuthority: key(74),
  collateralVaultsAuthority: key(75), scopePrices: key(76), psmVault: key(77), psmTreasury: key(78),
};
const vaultOf = (index: number) => key(80 + index);

/** A sample loan → the real reader's row, valued as the price pass would (legs summed, debt subtracted). */
function row(facts: Omit<HubbleLoanFacts, "extras" | "unknownCollateralCount" | "stabilityFeeBps">): WalletPosition {
  const p = hubbleLoanToPosition({ extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500, ...facts });
  if (!p) throw new Error("empty sample loan");
  const value = (p.legs ?? []).reduce((sum, l) => sum + (l.side === "debt" ? -1 : 1) * (PRICE[l.mint] ?? NaN) * l.uiAmount, 0);
  return { ...p, valueUsd: Number.isFinite(value) ? value : null };
}
const SOL = (index: number, sol: number) => ({ index, mint: WSOL_MINT, raw: String(Math.round(sol * 1e9)), decimals: 9, symbol: "SOL" });
const MSOL = (sol: number) => ({ index: 6, mint: MSOL_MINT, raw: String(Math.round(sol * 1e9)), decimals: 9, symbol: "mSOL" });
const LOAN_META = key(61), COLLATERAL_META = key(63);
const LOAN_IDENTITY: HubbleLoanIdentity = { metadata: LOAN_META, market: MARKET, debtRaw: "190500000", collateral: [SOL(0, 3), MSOL(1)] };
const COLLATERAL_IDENTITY: HubbleLoanIdentity = { metadata: COLLATERAL_META, market: MARKET, debtRaw: "0", collateral: [SOL(0, 2.5)] };

/** A loan with debt (3 SOL + 1 mSOL, 190.5 USDH owed) and a repaid loan whose collateral is still in (2.5 SOL). */
export const HUBBLE_WALKTHROUGH_ROWS: WalletPosition[] = [
  row({ id: `hubble-loan-${LOAN_META}`, debtUsdh: 190.5, base: { sol: 3, msol: 1 }, loan: LOAN_IDENTITY }),
  row({ id: `hubble-loan-${COLLATERAL_META}`, debtUsdh: 0, base: { sol: 2.5 }, loan: COLLATERAL_IDENTITY }),
];
const LOAN_ROW = HUBBLE_WALKTHROUGH_ROWS[0].id, COLLATERAL_ROW = HUBBLE_WALKTHROUGH_ROWS[1].id;

/** The wallet's own USDH (its liquid row; USDC comes through walletUsdc) for a state. */
export function hubbleWalkthroughWallet(state: HubbleWalkthroughState): { positions: WalletPosition[]; usdcRaw: bigint } {
  const usdh = state.usdh ?? 250;
  return {
    positions: usdh > 0 ? [{
      id: "w-usdh", source: "wallet", type: "token", symbol: "USDH", name: "USDH", mint: USDH_MINT, amount: String(Math.round(usdh * 1e6)),
      uiAmount: usdh, decimals: 6, priceUsd: 1, valueUsd: usdh, detection: "direct_wallet_balance",
    } as unknown as WalletPosition] : [],
    usdcRaw: BigInt(Math.round((state.usdc ?? 0) * 1e6)),
  };
}

export interface HubbleWalkthroughState {
  key: string;
  group: "Hubble: Repay / Withdraw / Close" | "Hubble: endings";
  label: string;
  note: string;
  rowId: string;
  /** The dialog that opens by itself; null → the table only (open the row's More menu). */
  action: HubbleAction | null;
  /** The wallet's USDH and USDC (whole tokens). Default 250 USDH, no USDC. */
  usdh?: number;
  usdc?: number;
  /** The converter's fee (basis points) the pretend server reads. Default 0, as on chain 2026-12-15. */
  psmFeeBps?: number;
  /** What the pretend server answers: a plan (built for the request, refused as the real one would), or a refusal. */
  plan: "ok" | HubbleClientError;
  wallet?: "approve" | "decline" | "fail";
  chain?: "confirmed" | "failed" | "expired";
  demo?: boolean;
}

const G1 = "Hubble: Repay / Withdraw / Close" as const, G2 = "Hubble: endings" as const;
export const HUBBLE_STATES: HubbleWalkthroughState[] = [
  { key: "repay", group: G1, label: "Repay — USDH held", note: "A loan of 190.5 USDH against 3 SOL + 1 mSOL; the wallet holds 250 USDH. Type an amount or press Max (the whole debt plus a small buffer), Repay, review, Approve: the pretend wallet signs and the pretend chain confirms.", rowId: LOAN_ROW, action: "repay", plan: "ok" },
  { key: "repay-convert", group: G1, label: "Repay — with USDC conversion", note: "The wallet holds 50 USDH and 400 USDC: the rest of the repayment is converted from USDC at 1:1 in the same transaction. The line under the amount and the review say how much of each.", rowId: LOAN_ROW, action: "repay", usdh: 50, usdc: 400, plan: "ok" },
  { key: "repay-convert-fee", group: G1, label: "Repay — conversion with a fee", note: "As above, with the converter charging 0.1% (it charges nothing today): the review shows the conversion fee.", rowId: LOAN_ROW, action: "repay", usdh: 50, usdc: 400, psmFeeBps: 10, plan: "ok" },
  { key: "repay-short", group: G1, label: "Repay — not enough USDH or USDC", note: "The wallet holds 10 USDH and 20 USDC. Press Max or type more than 30: Repay stays, greyed, and the line under the amount says why.", rowId: LOAN_ROW, action: "repay", usdh: 10, usdc: 20, plan: "ok" },
  { key: "withdraw-in-debt", group: G1, label: "Withdraw greyed while in debt", note: "The table only. Open the loan row's More menu: Repay, Withdraw greyed with “Repay the debt first” on hover and focus, and Manage (Hubble's own site). The repaid loan's menu has Withdraw and Manage.", rowId: LOAN_ROW, action: null, plan: "ok" },
  { key: "withdraw", group: G1, label: "Withdraw — collateral only", note: "A repaid loan with 2.5 SOL still in: Withdraw takes all of it back in one transaction (as wrapped SOL, unwrapped to SOL in the same transaction).", rowId: COLLATERAL_ROW, action: "withdraw", plan: "ok" },
  { key: "close", group: G1, label: "Close loan (repay all + withdraw all)", note: "What the Hubble exit card ends in: the whole debt repaid (50 USDH held, the rest from USDC) and all the collateral back, in one transaction.", rowId: LOAN_ROW, action: "close", usdh: 50, usdc: 400, plan: "ok" },
  { key: "close-short", group: G1, label: "Close loan — not enough to repay", note: "10 USDH and 20 USDC can't cover 190.5 USDH: Close Loan stays, greyed, with the reason.", rowId: LOAN_ROW, action: "close", usdh: 10, usdc: 20, plan: "ok" },
  { key: "declined", group: G2, label: "Declined in the wallet", note: "The pretend wallet declines: Repayment Canceled, with Close and Review Repayment; nothing was sent.", rowId: LOAN_ROW, action: "repay", plan: "ok", wallet: "decline" },
  { key: "not-sent", group: G2, label: "Wasn't sent", note: "The pretend wallet can't send it: Your Repayment Wasn't Sent, with Cancel and Try Again (a fresh plan, then the review).", rowId: LOAN_ROW, action: "repay", plan: "ok", wallet: "fail" },
  { key: "failed", group: G2, label: "Didn't go through", note: "The pretend chain fails the transaction: the loan is unchanged; the network fee was charged.", rowId: LOAN_ROW, action: "repay", plan: "ok", chain: "failed" },
  { key: "expired", group: G2, label: "Expired", note: "Sent, but it expired before it landed: nothing moved and no fee was charged; Try Again prepares a fresh one.", rowId: COLLATERAL_ROW, action: "withdraw", plan: "ok", chain: "expired" },
  { key: "no-position", group: G2, label: "Loan not found", note: "The server finds no such loan in the wallet (422 no_position).", rowId: LOAN_ROW, action: "repay", plan: "no_position" },
  { key: "simulation-failed", group: G2, label: "Hubble turns it down (use Hubble's site)", note: "Close Loan: our server tried the transaction first and Hubble refused it (422 simulation_failed) — e.g. a collateral token whose price Hubble no longer updates (stSOL, JSOL). Nothing is sent; the notice points to Manage on Hubble's own site.", rowId: LOAN_ROW, action: "close", usdh: 50, usdc: 400, plan: "simulation_failed" },
  { key: "disabled", group: G2, label: "Switched off", note: "The server's switch is off (503 execution_disabled) — what production shows until HUBBLE_EXECUTION_ENABLED is turned on.", rowId: LOAN_ROW, action: "repay", plan: "disabled" },
  { key: "demo", group: G2, label: "Demo Mode", note: "Demo Mode: the review shows; Approve is disabled.", rowId: LOAN_ROW, action: "repay", plan: "ok", demo: true },
];

const encode = (e: HubbleExpectation) =>
  Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(e.walletPublicKey), recentBlockhash: key(50), instructions: hubblePlanInstructions(e) }).compileToV0Message()).serialize()).toString("base64");

/** The pretend server: the plan for a request, refused the way the real server refuses. */
export function hubbleWalkthroughPlan(state: HubbleWalkthroughState, req: HubbleRequest, rows: readonly WalletPosition[] = HUBBLE_WALKTHROUGH_ROWS): { ok: true; plan: HubblePlan } | { ok: false; error: HubbleClientError } {
  const r = rows.find((x) => x.hubbleLoan?.metadata === req.metadata);
  if (!r?.hubbleLoan) return { ok: false, error: "no_position" };
  const loan = r.hubbleLoan;
  const debt = BigInt(loan.debtRaw);
  const wallet = hubbleWalkthroughWallet(state);
  const usdh = BigInt(wallet.positions[0]?.amount ?? "0");
  const repays = req.action === "repay" || req.action === "close";
  const withdraws = req.action === "withdraw" || req.action === "close";
  if (req.action === "withdraw") {
    const w = hubbleWithdrawState(loan);
    if (!w.allowed) return { ok: false, error: w.reason };
  }
  if (req.action === "close" && debt === 0n) return { ok: false, error: "no_debt" };
  let funding: { repayRaw: bigint; convertRaw: bigint; usdcInRaw: bigint; psmFeeRaw: bigint } | null = null;
  if (repays) {
    const f = planHubbleRepay({
      debtRaw: debt, amountRaw: req.action === "close" ? hubbleRepayMaxRaw(debt) : BigInt(req.amountRaw ?? "0"), usdhHeldRaw: usdh, usdcHeldRaw: wallet.usdcRaw,
      psm: { mintFeeBps: state.psmFeeBps ?? 0, capacityLeftRaw: 4_000_000_000_000n, blocked: false },
    });
    if (!f.ok) return { ok: false, error: f.reason === "nothing_owed" ? "no_debt" : f.reason === "invalid_amount" ? "unavailable" : f.reason };
    funding = f;
  }
  const collateral = withdraws
    ? hubbleWithdrawableCollateral(loan.collateral).map((c) => ({ index: c.index, mint: c.mint ?? key(90 + c.index), vault: vaultOf(c.index), decimals: c.decimals ?? 9, raw: c.raw }))
    : [];
  const e: HubbleExpectation = {
    walletPublicKey: req.walletPublicKey, action: req.action, metadata: loan.metadata, market: loan.market,
    globalConfig: PROTOCOL.globalConfig, borrowingVaults: PROTOCOL.borrowingVaults, stablecoinMintAuthority: PROTOCOL.stablecoinMintAuthority,
    burningVault: PROTOCOL.burningVault, burningVaultAuthority: PROTOCOL.burningVaultAuthority, collateralVaultsAuthority: PROTOCOL.collateralVaultsAuthority,
    scopePrices: PROTOCOL.scopePrices, repayRaw: funding ? funding.repayRaw.toString() : null,
    psm: funding && funding.convertRaw > 0n ? {
      reserve: hubblePsmReserveAddress(), market: loan.market, globalConfig: PROTOCOL.globalConfig, vault: PROTOCOL.psmVault, treasuryVaultOtherStable: PROTOCOL.psmTreasury,
      usdhMintAuthority: PROTOCOL.stablecoinMintAuthority, amountRaw: funding.usdcInRaw.toString(), feeRaw: funding.psmFeeRaw.toString(),
    } : null,
    collateral,
  };
  const transaction = encode(e);
  const verdict = verifyHubblePlan([transaction], e);
  if (!verdict.ok) return { ok: false, error: "unavailable" };
  const burned = funding ? (funding.repayRaw < debt ? funding.repayRaw : debt) : 0n;
  const solIn = BigInt(collateral.find((c) => c.mint === WSOL_MINT)?.raw ?? "0");
  return {
    ok: true,
    plan: {
      planId: `walkthrough-hubble-${Date.now()}`, actionId: req.actionId, action: req.action, metadata: loan.metadata, market: loan.market,
      transactions: [transaction],
      repay: funding ? {
        amountRaw: funding.repayRaw.toString(), debtRaw: debt.toString(), debtAfterRaw: (debt - burned).toString(),
        usdhSpentRaw: (burned > funding.convertRaw ? burned - funding.convertRaw : 0n).toString(), usdcSpentRaw: funding.usdcInRaw.toString(), psmFeeRaw: funding.psmFeeRaw.toString(),
      } : null,
      receive: collateral.map((c) => ({ index: c.index, mint: c.mint, raw: c.raw, decimals: c.decimals, priceUsd: PRICE[c.mint] ?? null })),
      solPriceUsd: PRICE[WSOL_MINT],
      networkFeeLamports: verdict.networkFeeLamports.toString(),
      solDeltaLamports: (solIn - verdict.networkFeeLamports).toString(),
      expectation: e,
      expiresAt: new Date(Date.now() + 25_000).toISOString(),
      verificationVersion: "walkthrough",
    },
  };
}

/** The pretend server, wallet and chain for one state (over these rows). Nothing here reaches anything real. */
export function hubbleWalkthroughSeam(state: HubbleWalkthroughState, rows: readonly WalletPosition[] = HUBBLE_WALKTHROUGH_ROWS): HubbleSeam {
  let sent = 0;
  return {
    walletPublicKey: WALKTHROUGH_STAKE_WALLET,
    fetchPlan: async (req) => {
      await wait(900);
      return state.plan === "ok" ? hubbleWalkthroughPlan(state, req, rows) : { ok: false, error: state.plan };
    },
    send: async () => {
      await wait(1_400);
      if (state.wallet === "decline") return { kind: "declined" };
      if (state.wallet === "fail") return { kind: "failed", detail: "no_signature" };
      sent += 1;
      return { kind: "submitted", signature: `${"4".repeat(40)}${sent}${"H".repeat(46)}`.slice(0, 88) };
    },
    confirm: async () => {
      await wait(1_200);
      return { ok: true, state: state.chain ?? "confirmed" };
    },
  };
}
