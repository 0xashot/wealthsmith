/**
 * orcaWalkthroughFixtures — every state of an Orca Withdraw / Add and of an Orca row, opened directly (2026-12-15,
 * orcaExecutionDecision). REVIEW SURFACE ONLY.
 *
 * The real dialogs and the real Yield Strategies rows (built by the real reader's row maker, orcaPositionToRow), on a
 * PRETEND server and wallet (OrcaSeamContext): nothing reaches a real wallet or our server. The pretend server plans
 * with the lane's own amounts (orcaAmounts) and builds its bytes with the lane's own instruction builder
 * (orcaPlanInstructions), so the browser's own check (checkOrcaPlan → verifyOrcaPlan) runs for real here. The pool's
 * vaults are synthetic; every other account is the real derived one.
 */
import { Buffer } from "buffer";
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { orcaPositionToRow, orcaUnclaimedFees, type OrcaPositionRead } from "../wallet/orcaWhirlpools";
import { orcaIncreaseLiquidityQuoteA, orcaTickIndexToSqrtPrice } from "../wallet/orcaMath";
import { priceFeesEarned } from "../wallet/lpFeesEarned";
import type { OrcaPositionIdentity, WalletPosition } from "../wallet/walletPosition";
import type { OrcaSeam } from "../components/orca/orcaSeam";
import type { OrcaClientError, OrcaPlanResult, OrcaQuoteResult } from "../suggestions/orcaExecution/orcaApi";
import {
  ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM, ORCA_WITHDRAW_ALL_BPS, ORCA_WSOL_MINT,
  type OrcaAddQuote, type OrcaExpectation, type OrcaPlan, type OrcaRequest, type OrcaRewardExpectation,
} from "../suggestions/orcaExecution/orcaContracts";
import { orcaPlanInstructions, orcaPositionAddress } from "../suggestions/orcaExecution/orcaInstructions";
import { verifyOrcaPlan } from "../suggestions/orcaExecution/orcaVerification";
import { orcaRowAddQuote, orcaRowWithdrawQuote } from "../suggestions/orcaExecution/orcaRowAmounts";
import { WALKTHROUGH_STAKE_WALLET } from "./stakeWalkthroughTransactions";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const key = (seed: number) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 17))).publicKey.toBase58();
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const SOL_PRICE = 150;
const PRICE: Record<string, number> = { [ORCA_WSOL_MINT]: SOL_PRICE, [USDC_MINT]: 1, [JUP_MINT]: 0.85 };
/** A SOL/USDC pool at about $150 a SOL (tick −18,972; 9 and 6 decimals), tick spacing 4 — synthetic vaults. */
const POOL = { address: key(30), vaultA: key(31), vaultB: key(32), tickSpacing: 4, tickCurrent: -18_972, sqrtPrice: orcaTickIndexToSqrtPrice(-18_972) };
/** The reward the "with a reward" state collects: 12.5 JUP from the pool's first reward slot. */
const REWARD: OrcaRewardExpectation & { raw: string } = { index: 0, mint: JUP_MINT, program: ORCA_TOKEN_PROGRAM, vault: key(33), decimals: 6, raw: "12500000" };
/** What closing returns: the position account's deposit and its NFT accounts'. */
const POSITION_DEPOSIT_LAMPORTS = 6_500_000n;

const NO_TICK = { initialized: true, feeGrowthOutsideA: 0n, feeGrowthOutsideB: 0n, rewardGrowthsOutside: [0n, 0n, 0n] };
const MINT = (decimals: number) => ({ program: ORCA_TOKEN_PROGRAM, decimals, transferHook: false, transferFeeBps: 0 });

/**
 * One sample position, as the reader reads it: `sol` SOL's worth of liquidity in this range, and these unclaimed fees
 * (in range: grown since the position's checkpoint; out of range: what the account already records).
 */
function read(o: {
  seed: number; tickLower: number; tickUpper: number; sol: number; feeSol: number; feeUsdc: number; nftProgram?: string; locked?: boolean; bundled?: boolean; aprPct?: number;
}): OrcaPositionRead {
  const nftMint = key(o.seed);
  // A bundled position is one of many under a bundle's NFT: its account is NOT the program's own account for that mint.
  const address = o.bundled ? key(o.seed + 100) : (orcaPositionAddress(nftMint) as string);
  // The liquidity that this much SOL buys in the range (below the range the position is all SOL; inside it, SOL and USDC).
  const below = POOL.sqrtPrice < orcaTickIndexToSqrtPrice(o.tickLower);
  const liquidity = orcaIncreaseLiquidityQuoteA(BigInt(Math.round(o.sol * 1e9)), 0, POOL.sqrtPrice, o.tickLower, o.tickUpper).liquidityDelta;
  const feeA = BigInt(Math.round(o.feeSol * 1e9)), feeB = BigInt(Math.round(o.feeUsdc * 1e6));
  // In range the fees are the pool's fee growth since the checkpoint (0) times the liquidity; outside, the recorded amounts.
  const growth = (fee: bigint) => (below || liquidity === 0n ? 0n : (fee << 64n) / liquidity + 1n);
  return {
    address, nftMint, bundled: o.bundled === true, locked: o.locked === true, nftMintProgram: o.nftProgram ?? ORCA_TOKEN_2022_PROGRAM,
    position: {
      whirlpool: POOL.address, positionMint: nftMint, liquidity, tickLower: o.tickLower, tickUpper: o.tickUpper,
      feeGrowthCheckpointA: 0n, feeOwedA: below ? feeA : 0n, feeGrowthCheckpointB: 0n, feeOwedB: below ? feeB : 0n,
      rewards: [0, 1, 2].map(() => ({ growthInsideCheckpoint: 0n, amountOwed: 0n })),
    },
    pool: {
      tickSpacing: POOL.tickSpacing, feeRate: 400, liquidity: liquidity * 1000n, sqrtPrice: POOL.sqrtPrice, tickCurrentIndex: POOL.tickCurrent,
      tokenMintA: ORCA_WSOL_MINT, tokenVaultA: POOL.vaultA, feeGrowthGlobalA: growth(feeA), tokenMintB: USDC_MINT, tokenVaultB: POOL.vaultB, feeGrowthGlobalB: growth(feeB),
      rewardLastUpdatedTimestamp: 0n,
      rewards: [0, 1, 2].map(() => ({ initialized: false, mint: "11111111111111111111111111111111", vault: "11111111111111111111111111111111", emissionsPerSecondX64: 0n, growthGlobalX64: 0n })),
    },
    mintA: MINT(9), mintB: MINT(6), tickLower: NO_TICK, tickUpper: NO_TICK,
    info: { aSymbol: "SOL", bSymbol: "USDC", ...(o.aprPct != null ? { aprPct: o.aprPct } : {}) },
  };
}

/**
 * The sample positions: in range with fees ($135–$165 a SOL), out of range (its range, $160–$180, is above today's
 * price, so it holds only SOL and earns nothing), a locked one and a bundled one — sized so the table (largest value
 * first) lists them in this order.
 */
const READS: OrcaPositionRead[] = [
  read({ seed: 40, tickLower: -20_028, tickUpper: -18_020, sol: 4.2, feeSol: 0.031, feeUsdc: 7.94, aprPct: 18.4 }),
  read({ seed: 41, tickLower: -18_328, tickUpper: -17_148, sol: 1.5, feeSol: 0.002, feeUsdc: 0.41, nftProgram: ORCA_TOKEN_PROGRAM, aprPct: 18.4 }),
  read({ seed: 42, tickLower: -20_028, tickUpper: -18_020, sol: 0.6, feeSol: 0.004, feeUsdc: 0.9, locked: true, aprPct: 18.4 }),
  read({ seed: 43, tickLower: -20_028, tickUpper: -18_020, sol: 0.4, feeSol: 0.001, feeUsdc: 0.2, bundled: true, aprPct: 18.4 }),
];

/** The real reader's row, valued as the price pass would (legs summed, fees priced). */
function priced(r: OrcaPositionRead): WalletPosition {
  const p = orcaPositionToRow(r);
  if (!p) throw new Error("empty sample position");
  const prices = new Map(Object.entries(PRICE).map(([mint, priceUsd]) => [mint, { priceUsd }]));
  const valueUsd = (p.legs ?? []).reduce((sum, l) => sum + (PRICE[l.mint] ?? NaN) * l.uiAmount, 0);
  return priceFeesEarned({ ...p, valueUsd: Number.isFinite(valueUsd) ? valueUsd : null }, prices);
}
export const ORCA_WALKTHROUGH_ROWS: WalletPosition[] = READS.map(priced);
const [IN_ROW, OUT_ROW, LOCKED_ROW] = ORCA_WALKTHROUGH_ROWS.map((r) => r.id);

/** The walkthrough wallet's own SOL and USDC, for Add: 3 SOL (2.9 spare after the 0.1 reserve) and 900 USDC, 500 of it above the Safety Buffer. */
export const ORCA_WALKTHROUGH_WALLET: WalletPosition[] = [
  { id: "w-sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: "3000000000", uiAmount: 3, decimals: 9, priceUsd: SOL_PRICE, valueUsd: 3 * SOL_PRICE, detection: "direct_wallet_balance" },
  { id: "w-usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC_MINT, amount: "900000000", uiAmount: 900, decimals: 6, priceUsd: 1, valueUsd: 900, detection: "direct_wallet_balance" },
] as unknown as WalletPosition[];
export const ORCA_WALKTHROUGH_ABOVE_BUFFER_RAW = "500000000";

export const ORCA_GROUPS = { withdraw: "Orca: Withdraw", add: "Orca: Add", rows: "Orca: rows", endings: "Orca: endings" } as const;

export interface OrcaWalkthroughState {
  key: string;
  group: (typeof ORCA_GROUPS)[keyof typeof ORCA_GROUPS];
  label: string;
  note: string;
  rowId: string;
  /** The dialog that opens by itself; null → the table only (look at the row, open its More menu). */
  action: "withdraw" | "add" | null;
  /** Withdraw: the share the dialog opens at, in basis points. */
  bps?: number;
  /** What the pretend server answers a PLAN request: a plan (built for the request, refused as the real one would), or a refusal. */
  plan: "ok" | OrcaClientError;
  /** A full withdrawal also collects a reward. */
  reward?: boolean;
  wallet?: "approve" | "decline" | "fail";
  chain?: "confirmed" | "failed" | "expired";
  demo?: boolean;
  /** The wallet's USDC above the Safety Buffer for this state (raw) — "0" = none to spare. */
  aboveBufferRaw?: string;
}

const { withdraw: GW, add: GA, rows: GR, endings: GE } = ORCA_GROUPS;
export const ORCA_STATES: OrcaWalkthroughState[] = [
  { key: "withdraw-half", group: GW, label: "Withdraw 50%", note: "A SOL/USDC position in range. The dialog opens at 50% (pick 25% / 50% / 75% / Max, or type any percentage). Withdraw, review what the plan pays, Approve: the pretend wallet signs and the pretend chain confirms. The position stays open.", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "ok" },
  { key: "withdraw-max", group: GW, label: "Withdraw Max (closes)", note: "Max takes everything out, collects the fees and closes the position: the review says “Closes” and shows the other SOL that comes back with it (“Other SOL returned”).", rowId: IN_ROW, action: "withdraw", bps: 10_000, plan: "ok" },
  { key: "withdraw-fees", group: GW, label: "Withdraw with fees", note: "Every withdrawal collects ALL the unclaimed fees, whatever the percentage: at 25% the line under the field and the review's amounts include them, and the review says how much of it is fees.", rowId: IN_ROW, action: "withdraw", bps: 2_500, plan: "ok" },
  { key: "withdraw-reward", group: GW, label: "Withdraw Max — with a reward", note: "A pool that pays a reward: Max collects it before closing, and the review shows it as its own line.", rowId: IN_ROW, action: "withdraw", bps: 10_000, plan: "ok", reward: true },
  { key: "withdraw-out-of-range", group: GW, label: "Withdraw — out of range", note: "The out-of-range position holds only SOL, so only SOL (and its fees in both tokens) comes back.", rowId: OUT_ROW, action: "withdraw", bps: 10_000, plan: "ok" },
  { key: "add", group: GA, label: "Add in range", note: "Type SOL and the USDC amount follows from the price and the range (or type USDC, or press 25% / 50% / 75% / Max — the most you can spare: here 2.9 SOL and the 500 USDC above the Safety Buffer). Typing more than you can spare says so under the fields. Add, review what goes in, Approve.", rowId: IN_ROW, action: "add", plan: "ok" },
  { key: "add-one-side", group: GA, label: "Add out of range (one-sided)", note: "Today's price is outside this position's range, so only SOL can go in: the USDC field is greyed with the reason, and both this screen and the review say that what is added earns no fees until the price returns.", rowId: OUT_ROW, action: "add", plan: "ok" },
  { key: "add-no-spare", group: GA, label: "Add — not enough spare funds", note: "All of the wallet's USDC is Safety Buffer money, and this position takes both tokens right now, so nothing can go in: the banner says which token is missing and why.", rowId: IN_ROW, action: "add", plan: "ok", aboveBufferRaw: "0" },
  { key: "rows", group: GR, label: "Rows: “Out of range” chip and fees earned", note: "The table only. Each Orca row shows its unclaimed fees where an APY would be (the info icon says “Unclaimed fees”); the second row carries the grey “Out of range” chip — hover it (or tab to it) for what it means. Open a row's More menu: Add and Withdraw (Manage appears only on a locked or bundled position).", rowId: IN_ROW, action: null, plan: "ok" },
  { key: "rows-greyed", group: GR, label: "Rows: actions greyed (locked / bundled)", note: "The table only. Open the More menu of the last two rows — a locked position and a bundled one: Add and Withdraw are shown greyed, with the reason on hover and focus; Manage (Orca's own site) stays.", rowId: LOCKED_ROW, action: null, plan: "ok" },
  { key: "declined", group: GE, label: "Declined in the wallet", note: "The pretend wallet declines: Withdrawal Canceled, with Close and Review Withdrawal; nothing was sent.", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "ok", wallet: "decline" },
  { key: "not-sent", group: GE, label: "Wasn't sent", note: "The pretend wallet can't send it: Your Withdrawal Wasn't Sent, with Cancel and Try Again (a fresh plan, then the review).", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "ok", wallet: "fail" },
  { key: "failed", group: GE, label: "Didn't go through", note: "The pretend chain fails the transaction: the position is unchanged; the network fee was charged.", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "ok", chain: "failed" },
  { key: "expired", group: GE, label: "Expired", note: "Sent, but it expired before it landed: nothing moved and no fee was charged; Try Again prepares a fresh one.", rowId: IN_ROW, action: "withdraw", bps: 10_000, plan: "ok", chain: "expired" },
  { key: "no-position", group: GE, label: "Position not found", note: "The server finds no such position in the wallet's own account (422 no_position).", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "no_position" },
  { key: "simulation-failed", group: GE, label: "Orca turns it down", note: "Our server tried the transaction first and Orca's program refused it (422 simulation_failed): nothing is sent to the wallet.", rowId: IN_ROW, action: "withdraw", bps: 10_000, plan: "simulation_failed" },
  { key: "disabled", group: GE, label: "Switched off", note: "The server's switch is off (503 execution_disabled) — what production shows until ORCA_EXECUTION_ENABLED is turned on.", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "disabled" },
  { key: "demo", group: GE, label: "Demo Mode", note: "Demo Mode: the review shows; Approve is disabled.", rowId: IN_ROW, action: "withdraw", bps: 5_000, plan: "ok", demo: true },
  { key: "add-declined", group: GE, label: "Add — declined", note: "The pretend wallet declines: Add Canceled, with Close and Review Add. Press Max, then Add, then Approve.", rowId: IN_ROW, action: "add", plan: "ok", wallet: "decline" },
  { key: "add-not-sent", group: GE, label: "Add — wasn't sent", note: "The pretend wallet can't send it: Your Add Wasn't Sent, with Cancel and Try Again.", rowId: IN_ROW, action: "add", plan: "ok", wallet: "fail" },
  { key: "add-failed", group: GE, label: "Add — didn't go through", note: "The pretend chain fails the transaction: the tokens are still in the wallet; the network fee was charged.", rowId: IN_ROW, action: "add", plan: "ok", chain: "failed" },
  { key: "add-expired", group: GE, label: "Add — expired", note: "Sent, but it expired before it landed: nothing moved; Try Again prepares a fresh one.", rowId: IN_ROW, action: "add", plan: "ok", chain: "expired" },
  { key: "add-price-moved", group: GE, label: "Add — the price moved", note: "The pool's price moved past the plan's caps between the quote and the try-out (422 price_moved): back on the amounts, with the reason.", rowId: IN_ROW, action: "add", plan: "price_moved" },
  { key: "add-disabled", group: GE, label: "Add — switched off", note: "The server's switch is off (503 execution_disabled): the fields stay greyed and the banner says so.", rowId: IN_ROW, action: "add", plan: "disabled" },
];

const encode = (e: OrcaExpectation) =>
  Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(e.walletPublicKey), recentBlockhash: key(50), instructions: orcaPlanInstructions(e) }).compileToV0Message()).serialize()).toString("base64");

/** Refusals the real server answers before it builds anything — a quote request gets them too. */
const BEFORE_BUILD: readonly OrcaClientError[] = ["disabled", "no_position", "bundled", "locked", "nft_outside_wallet_account", "unsupported_token", "unavailable"];

/** The pretend server: the plan or quote for a request, refused the way the real server refuses. */
export function orcaWalkthroughAnswer(state: Pick<OrcaWalkthroughState, "plan" | "reward">, req: OrcaRequest): OrcaPlanResult | OrcaQuoteResult {
  const quoteOnly = req.action === "add" && req.mode === "quote";
  if (state.plan !== "ok" && (!quoteOnly || BEFORE_BUILD.includes(state.plan))) return { ok: false, error: state.plan };
  const r = READS.find((x) => x.address === req.position);
  const identity: OrcaPositionIdentity | undefined = r ? orcaPositionToRow(r)?.orcaPosition : undefined;
  if (r == null || identity == null) return { ok: false, error: "no_position" };
  if (identity.bundled) return { ok: false, error: "bundled" };
  if (identity.locked) return { ok: false, error: "locked" };
  const base = {
    walletPublicKey: req.walletPublicKey, position: identity.position, positionMint: identity.positionMint,
    positionMintProgram: identity.positionMintProgram ?? ORCA_TOKEN_2022_PROGRAM, whirlpool: identity.whirlpool,
    tokenA: identity.tokenA, tokenB: identity.tokenB, vaultA: POOL.vaultA, vaultB: POOL.vaultB,
    tickLower: identity.tickLower, tickUpper: identity.tickUpper, tickSpacing: identity.tickSpacing,
  };
  const finish = (e: OrcaExpectation, rest: Pick<OrcaPlan, "bps" | "closes" | "receive" | "fees" | "quote" | "spend" | "solDeltaLamports">): OrcaPlanResult => {
    const transaction = encode(e);
    const verdict = verifyOrcaPlan([transaction], e);
    if (!verdict.ok) return { ok: false, error: "unavailable" };
    return {
      ok: true,
      plan: {
        planId: `walkthrough-orca-${Date.now()}`, actionId: req.actionId, action: req.action, position: identity.position, whirlpool: identity.whirlpool,
        transactions: [transaction], ...rest, range: identity.range, solPriceUsd: SOL_PRICE,
        networkFeeLamports: verdict.networkFeeLamports.toString(),
        solDeltaLamports: (BigInt(rest.solDeltaLamports) - verdict.networkFeeLamports).toString(),
        expectation: e, expiresAt: new Date(Date.now() + 25_000).toISOString(), verificationVersion: "walkthrough",
      },
    };
  };

  if (req.action === "withdraw") {
    const q = orcaRowWithdrawQuote(identity, req.bps);
    const fees = orcaUnclaimedFees(r) ?? { a: 0n, b: 0n };
    if (q == null || (q.liquidity === 0n && fees.a === 0n && fees.b === 0n)) return { ok: false, error: "nothing_to_withdraw" };
    const closes = req.bps === ORCA_WITHDRAW_ALL_BPS;
    const rewards = closes && state.reward ? [{ index: REWARD.index, mint: REWARD.mint, program: REWARD.program, vault: REWARD.vault, decimals: REWARD.decimals }] : [];
    const e: OrcaExpectation = {
      ...base, action: "withdraw", liquidity: q.liquidity.toString(),
      withdraw: { bps: req.bps, closes, minA: q.minA.toString(), minB: q.minB.toString(), rewards }, add: null,
    };
    const outA = q.estA + fees.a, outB = q.estB + fees.b;
    return finish(e, {
      bps: req.bps, closes, quote: null, spend: [],
      receive: [
        { mint: identity.tokenA.mint, raw: outA.toString(), decimals: identity.tokenA.decimals, priceUsd: PRICE[identity.tokenA.mint] ?? null, kind: "pool_token" },
        { mint: identity.tokenB.mint, raw: outB.toString(), decimals: identity.tokenB.decimals, priceUsd: PRICE[identity.tokenB.mint] ?? null, kind: "pool_token" },
        ...rewards.map((x) => ({ mint: x.mint, raw: REWARD.raw, decimals: x.decimals, priceUsd: PRICE[x.mint] ?? null, kind: "reward" as const })),
      ],
      fees: { a: fees.a.toString(), b: fees.b.toString() },
      // The SOL side arrives unwrapped; a close returns the position's deposit.
      solDeltaLamports: (outA + (closes ? POSITION_DEPOSIT_LAMPORTS : 0n)).toString(),
    });
  }

  const res = orcaRowAddQuote(identity, req.input, req.limits);
  if (!res.ok) return res.error === "invalid_position" ? { ok: false, error: "unavailable" } : { ok: false, error: res.error, ...(res.side ? { side: res.side } : {}) };
  const a = res.quote;
  const quote: OrcaAddQuote = {
    position: identity.position, tokenA: identity.tokenA, tokenB: identity.tokenB, sides: a.sides,
    amountA: a.amountA.toString(), amountB: a.amountB.toString(), maxA: a.maxA.toString(), maxB: a.maxB.toString(), liquidity: a.liquidity.toString(),
  };
  if (req.mode === "quote") return { ok: true, quote };
  if (a.liquidity === 0n) return { ok: false, error: "nothing_to_add" };
  const e: OrcaExpectation = { ...base, action: "add", liquidity: quote.liquidity, withdraw: null, add: { maxA: quote.maxA, maxB: quote.maxB } };
  return finish(e, {
    bps: null, closes: false, receive: [], fees: null, quote,
    spend: [
      { mint: identity.tokenA.mint, raw: quote.amountA, decimals: identity.tokenA.decimals, priceUsd: PRICE[identity.tokenA.mint] ?? null },
      { mint: identity.tokenB.mint, raw: quote.amountB, decimals: identity.tokenB.decimals, priceUsd: PRICE[identity.tokenB.mint] ?? null },
    ].filter((s) => s.raw !== "0"),
    // The SOL side goes in from the wallet's own SOL.
    solDeltaLamports: (-a.amountA).toString(),
  });
}

/** The pretend server, wallet and chain for one state. Nothing here reaches anything real. */
export function orcaWalkthroughSeam(state: OrcaWalkthroughState): OrcaSeam {
  let sent = 0;
  return {
    walletPublicKey: WALKTHROUGH_STAKE_WALLET,
    fetchPlan: async (req) => {
      await wait(900);
      return orcaWalkthroughAnswer(state, req) as OrcaPlanResult;
    },
    fetchAdd: async (req) => {
      await wait(req.mode === "quote" ? 350 : 900);
      return orcaWalkthroughAnswer(state, req);
    },
    send: async () => {
      await wait(1_400);
      if (state.wallet === "decline") return { kind: "declined" };
      if (state.wallet === "fail") return { kind: "failed", detail: "no_signature" };
      sent += 1;
      return { kind: "submitted", signature: `${"5".repeat(40)}${sent}${"R".repeat(46)}`.slice(0, 88) };
    },
    confirm: async () => {
      await wait(1_200);
      return { ok: true, state: state.chain ?? "confirmed" };
    },
  };
}
