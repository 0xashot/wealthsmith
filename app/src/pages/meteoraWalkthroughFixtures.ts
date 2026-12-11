/**
 * meteoraWalkthroughFixtures — every state of a Meteora Withdraw, opened directly (2026-12-11). REVIEW SURFACE ONLY.
 *
 * The real modal and the real Yield Strategies row, on a PRETEND server and wallet (MeteoraWithdrawSeamContext):
 * nothing reaches a real wallet or our server. The pretend server builds its plans in the SAME shapes Meteora's SDKs
 * produced for real positions (2026-12-11), so the browser's own check (checkMeteoraRemovePlan) runs for real here.
 */
import { Buffer } from "buffer";
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { WalletPosition } from "../wallet/walletPosition";
import type { MeteoraWithdrawSeam } from "../components/meteora/meteoraWithdrawSeam";
import { METEORA_IX, METEORA_PROGRAMS, walletTokenAccount } from "../suggestions/meteoraExecution/meteoraRemoveVerification";
import { METEORA_REMOVE_ALL_BPS, type MeteoraRemoveExpectation, type MeteoraRemovePlan, type MeteoraRemoveRequest } from "../suggestions/meteoraExecution/meteoraRemoveContracts";
import type { MeteoraRemoveClientError } from "../suggestions/meteoraExecution/meteoraRemoveApi";
import { WALKTHROUGH_STAKE_WALLET } from "./stakeWalkthroughTransactions";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const key = (seed: number) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 11))).publicKey;
const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SOL_PRICE = 150;
const DLMM_POSITION = key(1).toBase58(), DLMM_PAIR = key(2).toBase58(), V2_POSITION = key(3).toBase58(), V2_POOL = key(4).toBase58(), V2_NFT = key(5).toBase58(), V2_NFT_ACCOUNT = key(6).toBase58();

const row = (id: string, name: string, poolType: "dlmm" | "damm_v2", position: string, pool: string, sol: number, usdc: number, feeSol: number, feeUsdc: number): WalletPosition => ({
  id, source: "meteora", type: "protocol", symbol: "SOL/USDC", name, protocol: "Meteora", amount: `${sol} SOL + ${usdc} USDC`,
  legs: [{ mint: SOL_MINT, uiAmount: sol, side: "long" }, { mint: USDC_MINT, uiAmount: usdc, side: "long" }],
  detection: "protocol_api", valueUsd: sol * SOL_PRICE + usdc, apy: null,
  feesEarned: { legs: [{ mint: SOL_MINT, uiAmount: feeSol }, { mint: USDC_MINT, uiAmount: feeUsdc }], valueUsd: feeSol * SOL_PRICE + feeUsdc },
  lpPosition: { poolType, position, pool },
}) as unknown as WalletPosition;

export const METEORA_WALKTHROUGH_ROWS: WalletPosition[] = [
  row(`meteora-dlmm-${DLMM_POSITION}`, "Meteora DLMM", "dlmm", DLMM_POSITION, DLMM_PAIR, 4.2, 610, 0.031, 7.94),
  row(`meteora-damm-v2-${V2_POSITION}`, "Meteora DAMM v2", "damm_v2", V2_POSITION, V2_POOL, 1.5, 220, 0.002, 0.41),
];

export interface MeteoraWalkthroughState {
  key: string;
  label: string;
  note: string;
  /** The row whose Withdraw opens by itself. */
  rowId: string;
  /** What the pretend server answers: a plan (built for the request), or a refusal. */
  plan: "ok" | MeteoraRemoveClientError;
  /** A wide position is removed in this many transactions (approvals). */
  transactions?: 1 | 2;
  wallet?: "approve" | "decline";
  chain?: "confirmed" | "failed";
  demo?: boolean;
}

const DLMM_ROW = METEORA_WALKTHROUGH_ROWS[0].id, V2_ROW = METEORA_WALKTHROUGH_ROWS[1].id;
export const METEORA_STATES: MeteoraWalkthroughState[] = [
  { key: "withdraw", label: "Withdraw — whole flow", note: "A DLMM SOL/USDC position. Pick 25% / 50% / 75% / Max (or type any percentage), Withdraw, review what the plan pays, Approve: the pretend wallet signs and the pretend chain confirms. Max collects the fees and closes the position.", rowId: DLMM_ROW, plan: "ok" },
  { key: "two-approvals", label: "A wide position: two approvals", note: "The plan needs two transactions (a wide DLMM position is removed in chunks): Approve asks the wallet twice, one after the other — the button spins throughout.", rowId: DLMM_ROW, plan: "ok", transactions: 2 },
  { key: "damm-v2", label: "DAMM v2 position", note: "The same flow on a DAMM v2 position.", rowId: V2_ROW, plan: "ok" },
  { key: "declined", label: "Declined in the wallet", note: "The pretend wallet declines: the review stays, with a note; nothing was sent.", rowId: DLMM_ROW, plan: "ok", wallet: "decline" },
  { key: "failed", label: "Didn't go through", note: "The pretend chain fails the transaction: the ending says the position is unchanged and the fee was charged.", rowId: DLMM_ROW, plan: "ok", chain: "failed" },
  { key: "no-position", label: "Position not found", note: "The server finds no such position in the wallet (422 no_position).", rowId: DLMM_ROW, plan: "no_position" },
  { key: "locked", label: "Part of it locked", note: "A DAMM v2 position with vesting liquidity cannot be withdrawn in full (422 locked).", rowId: V2_ROW, plan: "locked" },
  { key: "disabled", label: "Switched off", note: "The server's switch is off (503 execution_disabled) — what production shows until METEORA_EXECUTION_ENABLED is turned on.", rowId: DLMM_ROW, plan: "disabled" },
  { key: "demo", label: "Demo Mode", note: "Demo Mode: the review shows; Approve is disabled.", rowId: DLMM_ROW, plan: "ok", demo: true },
];

/* ---- The pretend server's plan: the shapes Meteora's SDKs produce (see meteoraRemove.fixtures). ---- */
const ata = (owner: string, mint: string) => new PublicKey(walletTokenAccount(owner, mint, TOKEN) as string);
const m = (pubkey: PublicKey, isSigner = false, isWritable = true) => ({ pubkey, isSigner, isWritable });
const filler = () => m(key(40), false, false);
const tokenProgram = new PublicKey(TOKEN);

function dlmmIxs(e: MeteoraRemoveExpectation, close: boolean): TransactionInstruction[] {
  const W = new PublicKey(e.walletPublicKey), P = new PublicKey(e.position), POOL = new PublicKey(e.pool), DL = new PublicKey(METEORA_PROGRAMS.dlmm);
  const A = new PublicKey(e.tokenA.mint), B = new PublicKey(e.tokenB.mint);
  const args = Buffer.alloc(10); args.writeInt32LE(-10, 0); args.writeInt32LE(10, 4); args.writeUInt16LE(e.bps, 8);
  const remove = new TransactionInstruction({ programId: DL, data: Buffer.concat([Buffer.from(METEORA_IX.dlmm.removeLiquidityByRange2, "hex"), args, Buffer.alloc(4)]), keys: [
    m(P), m(POOL), filler(), m(ata(e.walletPublicKey, e.tokenA.mint)), m(ata(e.walletPublicKey, e.tokenB.mint)), filler(), filler(),
    m(A, false, false), m(B, false, false), m(W, true), m(tokenProgram, false, false), m(tokenProgram, false, false), filler(), filler(), m(DL, false, false),
  ] });
  if (!close) return [remove];
  const claim = new TransactionInstruction({ programId: DL, data: Buffer.concat([Buffer.from(METEORA_IX.dlmm.claimFee2, "hex"), Buffer.alloc(12)]), keys: [
    m(POOL), m(P), m(W, true), filler(), filler(), m(ata(e.walletPublicKey, e.tokenA.mint)), m(ata(e.walletPublicKey, e.tokenB.mint)), m(A, false, false), m(B, false, false),
    m(tokenProgram, false, false), m(tokenProgram, false, false), filler(), filler(), m(DL, false, false),
  ] });
  const closeIx = new TransactionInstruction({ programId: DL, data: Buffer.from(METEORA_IX.dlmm.closePositionIfEmpty, "hex"), keys: [m(P), m(W, true), m(W), filler(), m(DL, false, false)] });
  return [remove, claim, closeIx];
}

function dammV2Ixs(e: MeteoraRemoveExpectation): TransactionInstruction[] {
  const W = new PublicKey(e.walletPublicKey), P = new PublicKey(e.position), POOL = new PublicKey(e.pool), V2 = new PublicKey(METEORA_PROGRAMS.damm_v2);
  const A = new PublicKey(e.tokenA.mint), B = new PublicKey(e.tokenB.mint), NFT = new PublicKey(e.positionNftAccount as string), NFT_MINT = new PublicKey(e.positionNftMint as string);
  const all = e.bps === METEORA_REMOVE_ALL_BPS;
  const common = (hex: string, extra: Buffer) => new TransactionInstruction({ programId: V2, data: Buffer.concat([Buffer.from(hex, "hex"), extra]), keys: [
    filler(), m(POOL), m(P), m(ata(e.walletPublicKey, e.tokenA.mint)), m(ata(e.walletPublicKey, e.tokenB.mint)), filler(), filler(), m(A, false, false), m(B, false, false),
    m(NFT, false, false), m(W, true), m(tokenProgram, false, false), m(tokenProgram, false, false), filler(), m(V2, false, false),
  ] });
  if (!all) return [common(METEORA_IX.damm_v2.removeLiquidity, Buffer.alloc(32))];
  const close = new TransactionInstruction({ programId: V2, data: Buffer.from(METEORA_IX.damm_v2.closePosition, "hex"), keys: [
    m(NFT_MINT), m(NFT), m(POOL), m(P), filler(), m(W), m(W, true), m(tokenProgram, false, false), filler(), m(V2, false, false),
  ] });
  return [common(METEORA_IX.damm_v2.claimPositionFee, Buffer.alloc(0)), common(METEORA_IX.damm_v2.removeAllLiquidity, Buffer.alloc(16)), close];
}

const encode = (ixs: TransactionInstruction[], payer: string) =>
  Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(payer), recentBlockhash: key(50).toBase58(), instructions: ixs }).compileToV0Message()).serialize()).toString("base64");

function walkthroughPlan(state: MeteoraWalkthroughState, req: MeteoraRemoveRequest): MeteoraRemovePlan {
  const r = METEORA_WALKTHROUGH_ROWS.find((x) => x.lpPosition?.position === req.position) as WalletPosition;
  const lp = r.lpPosition!;
  const e: MeteoraRemoveExpectation = {
    walletPublicKey: req.walletPublicKey, poolType: lp.poolType, pool: lp.pool, position: lp.position, bps: req.bps,
    tokenA: { mint: SOL_MINT, program: TOKEN, decimals: 9 }, tokenB: { mint: USDC_MINT, program: TOKEN, decimals: 6 },
    ...(lp.poolType === "damm_v2" ? { positionNftMint: V2_NFT, positionNftAccount: V2_NFT_ACCOUNT } : {}),
  };
  const all = req.bps === METEORA_REMOVE_ALL_BPS;
  const share = req.bps / METEORA_REMOVE_ALL_BPS;
  const [sol, usdc] = (r.legs ?? []).map((l) => l.uiAmount);
  const [feeSol, feeUsdc] = (r.feesEarned?.legs ?? []).map((l) => l.uiAmount);
  const solOut = sol * share + (all ? feeSol : 0) + (all ? 0.0574 : 0); // a DLMM position's deposit comes back on close
  const usdcOut = usdc * share + (all ? feeUsdc : 0);
  let transactions: string[];
  if (lp.poolType === "dlmm" && state.transactions === 2) {
    transactions = [encode(dlmmIxs(e, false), req.walletPublicKey), encode(dlmmIxs(e, all), req.walletPublicKey)];
  } else {
    transactions = [encode(lp.poolType === "dlmm" ? dlmmIxs(e, all) : dammV2Ixs(e), req.walletPublicKey)];
  }
  const fee = 5_000 * transactions.length;
  return {
    planId: `walkthrough-${Date.now()}`, actionId: req.actionId, poolType: lp.poolType, position: lp.position, pool: lp.pool, bps: req.bps, closes: all,
    transactions, receive: [{ mint: SOL_MINT, raw: "0", decimals: 9, priceUsd: SOL_PRICE }, { mint: USDC_MINT, raw: String(Math.round(usdcOut * 1e6)), decimals: 6, priceUsd: 1 }],
    solPriceUsd: SOL_PRICE,
    networkFeeLamports: String(fee), solDeltaLamports: String(Math.round(solOut * 1e9) - fee),
    expectation: e, expiresAt: new Date(Date.now() + 25_000).toISOString(), verificationVersion: "walkthrough",
  };
}

/** The pretend server, wallet and chain for one state. Nothing here reaches anything real. */
export function meteoraWalkthroughSeam(state: MeteoraWalkthroughState): MeteoraWithdrawSeam {
  let sent = 0;
  return {
    walletPublicKey: WALKTHROUGH_STAKE_WALLET,
    fetchPlan: async (req) => {
      await wait(900);
      return state.plan === "ok" ? { ok: true, plan: walkthroughPlan(state, req) } : { ok: false, error: state.plan };
    },
    send: async () => {
      await wait(1_400);
      if (state.wallet === "decline") return { kind: "declined" };
      sent += 1;
      return { kind: "submitted", signature: `${"5".repeat(40)}${sent}${"W".repeat(46)}`.slice(0, 88) };
    },
    confirm: async () => {
      await wait(1_200);
      return { ok: true, state: state.chain === "failed" ? "failed" : "confirmed" };
    },
  };
}
