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
import { METEORA_IX, METEORA_PROGRAMS, METEORA_VAULT_PROGRAM, dammV1VaultShareAccount, walletTokenAccount } from "../suggestions/meteoraExecution/meteoraRemoveVerification";
import { METEORA_REMOVE_ALL_BPS, type MeteoraRemoveExpectation, type MeteoraRemovePlan, type MeteoraRemoveRequest } from "../suggestions/meteoraExecution/meteoraRemoveContracts";
import type { MeteoraRemoveClientError } from "../suggestions/meteoraExecution/meteoraRemoveApi";
import type { MeteoraAddClientError } from "../suggestions/meteoraExecution/meteoraAddApi";
import type { MeteoraAddExpectation, MeteoraAddPlan, MeteoraAddQuote, MeteoraAddRequest } from "../suggestions/meteoraExecution/meteoraAddContracts";
import { METEORA_ADD_IX, dlmmBinArraysCovering } from "../suggestions/meteoraExecution/meteoraAddVerification";
import { WALKTHROUGH_STAKE_WALLET } from "./stakeWalkthroughTransactions";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const key = (seed: number) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 11))).publicKey;
const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SOL_PRICE = 150;
const DLMM_POSITION = key(1).toBase58(), DLMM_PAIR = key(2).toBase58(), V2_POSITION = key(3).toBase58(), V2_POOL = key(4).toBase58(), V2_NFT = key(5).toBase58(), V2_NFT_ACCOUNT = key(6).toBase58();
/** DAMM v1: the position is the pool's LP mint; the pool's two vaults, their token accounts and LP mints. */
const V1_LP_MINT = key(14).toBase58(), V1_POOL = key(15).toBase58();
const V1_VAULTS = { aVault: key(7).toBase58(), bVault: key(8).toBase58(), aTokenVault: key(9).toBase58(), bTokenVault: key(10).toBase58(), aVaultLpMint: key(12).toBase58(), bVaultLpMint: key(13).toBase58() };
/** The wallet's LP balance in the pretend v1 pool (raw), burned in proportion. */
const V1_LP_BALANCE = 1_250_000_000n;
/** What closing comes back with: a DLMM / DAMM v2 position account's deposit, or a v1 LP token account's. */
const DEPOSIT_BACK_SOL = { dlmm: 0.0574, damm_v2: 0.0574, damm_v1: 0.00204 } as const;

const row = (id: string, name: string, poolType: "dlmm" | "damm_v2" | "damm_v1", position: string, pool: string, sol: number, usdc: number, feeSol: number, feeUsdc: number): WalletPosition => ({
  id, source: "meteora", type: "protocol", symbol: "SOL/USDC", name, protocol: "Meteora", amount: `${sol} SOL + ${usdc} USDC`,
  legs: [{ mint: SOL_MINT, uiAmount: sol, side: "long" }, { mint: USDC_MINT, uiAmount: usdc, side: "long" }],
  detection: "protocol_api", valueUsd: sol * SOL_PRICE + usdc, apy: null,
  // A v1 pool adds its fees into the position itself: no separate fees (as the v1 reader shows it).
  ...(feeSol > 0 || feeUsdc > 0 ? { feesEarned: { legs: [{ mint: SOL_MINT, uiAmount: feeSol }, { mint: USDC_MINT, uiAmount: feeUsdc }], valueUsd: feeSol * SOL_PRICE + feeUsdc } } : {}),
  lpPosition: { poolType, position, pool },
}) as unknown as WalletPosition;

export const METEORA_WALKTHROUGH_ROWS: WalletPosition[] = [
  row(`meteora-dlmm-${DLMM_POSITION}`, "Meteora DLMM", "dlmm", DLMM_POSITION, DLMM_PAIR, 4.2, 610, 0.031, 7.94),
  row(`meteora-damm-v2-${V2_POSITION}`, "Meteora DAMM v2", "damm_v2", V2_POSITION, V2_POOL, 1.5, 220, 0.002, 0.41),
  row(`meteora-damm-${V1_LP_MINT}`, "Meteora DAMM", "damm_v1", V1_LP_MINT, V1_POOL, 0.8, 118, 0, 0),
];

/** The walkthrough wallet's own SOL and USDC, for Add: 3 SOL (2.9 spare after the 0.1 reserve) and 900 USDC, 500 of it above the Safety Buffer. */
export const METEORA_WALKTHROUGH_WALLET: WalletPosition[] = [
  { id: "w-sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: "3000000000", uiAmount: 3, decimals: 9, priceUsd: SOL_PRICE, valueUsd: 3 * SOL_PRICE, detection: "direct_wallet_balance" },
  { id: "w-usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC_MINT, amount: "900000000", uiAmount: 900, decimals: 6, priceUsd: 1, valueUsd: 900, detection: "direct_wallet_balance" },
] as unknown as WalletPosition[];
export const METEORA_WALKTHROUGH_ABOVE_BUFFER_RAW = "500000000";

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
  wallet?: "approve" | "decline" | "fail";
  chain?: "confirmed" | "failed";
  demo?: boolean;
  /** METEORA ADD (2026-12-12): open the row's Add instead of its Withdraw; what the pretend server answers. */
  add?: "ok" | "one_side" | MeteoraAddClientError;
  /** The wallet's USDC above the Safety Buffer for this state (raw) — "0" = none to spare. */
  aboveBufferRaw?: string;
}

const DLMM_ROW = METEORA_WALKTHROUGH_ROWS[0].id, V2_ROW = METEORA_WALKTHROUGH_ROWS[1].id, V1_ROW = METEORA_WALKTHROUGH_ROWS[2].id;
export const METEORA_STATES: MeteoraWalkthroughState[] = [
  // AMENDED 2026-12-15 (the owner: "align Meteora to it as well"): the notes of withdraw, no-position, add, add-one-side and
  // add-no-usdc describe the Orca-aligned screens (dollar field, banners under the description, Add spinning while it
  // updates, the out-of-range reason as a tooltip, nothing-to-spare that no click clears).
  { key: "withdraw", label: "Withdraw — whole flow", note: "A DLMM SOL/USDC position. The amount is in dollars: pick 25% / 50% / 75% / Max (Max is the whole value, fees included) or type a dollar amount; the line under it lists the tokens. Withdraw, review what the plan pays, Approve: the pretend wallet signs and the pretend chain confirms. Max collects the fees and closes the position.", rowId: DLMM_ROW, plan: "ok" },
  { key: "two-approvals", label: "A wide position: two approvals", note: "The plan needs two transactions (a wide DLMM position is removed in chunks): Approve asks the wallet twice, one after the other — the button spins throughout.", rowId: DLMM_ROW, plan: "ok", transactions: 2 },
  { key: "damm-v2", label: "DAMM v2 position", note: "The same flow on a DAMM v2 position.", rowId: V2_ROW, plan: "ok" },
  { key: "damm-v1", label: "DAMM v1 position", note: "The same flow on an older DAMM v1 pool (its LP tokens are the position). Max burns all of them and closes the emptied LP token account, so its small deposit comes back.", rowId: V1_ROW, plan: "ok" },
  { key: "declined", label: "Declined in the wallet", note: "The pretend wallet declines: Withdrawal Canceled, with Close and Review Withdrawal; nothing was sent.", rowId: DLMM_ROW, plan: "ok", wallet: "decline" },
  { key: "not-sent", label: "Wasn't sent", note: "The pretend wallet can't send it: Your Withdrawal Wasn't Sent, with Cancel and Try Again (a fresh plan, then the review).", rowId: DLMM_ROW, plan: "ok", wallet: "fail" },
  { key: "failed", label: "Didn't go through", note: "The pretend chain fails the transaction: the ending says the position is unchanged and the fee was charged.", rowId: DLMM_ROW, plan: "ok", chain: "failed" },
  { key: "no-position", label: "Position not found", note: "The server finds no such position in the wallet (422 no_position); the banner sits right under the description.", rowId: DLMM_ROW, plan: "no_position" },
  { key: "locked", label: "Part of it locked", note: "A DAMM v2 position with vesting liquidity cannot be withdrawn in full (422 locked).", rowId: V2_ROW, plan: "locked" },
  { key: "disabled", label: "Switched off", note: "The server's switch is off (503 execution_disabled) — what production shows until METEORA_EXECUTION_ENABLED is turned on.", rowId: DLMM_ROW, plan: "disabled" },
  { key: "add", label: "Add — whole flow", note: "Add to the DLMM SOL/USDC position: type SOL (or USDC) and the other amount follows from the range (Add spins while it updates), or press Max (the most you can spare: here 2.9 SOL and the 500 USDC above the Safety Buffer). Add, review what goes in, Approve: the pretend wallet signs and the pretend chain confirms.", rowId: DLMM_ROW, plan: "ok", add: "ok" },
  { key: "add-damm-v2", label: "Add — DAMM v2", note: "The same Add on a DAMM v2 position (the pool's own deposit quote sets the second amount).", rowId: V2_ROW, plan: "ok", add: "ok" },
  { key: "add-one-side", label: "Add — price outside the range", note: "Today's price is outside this position's range, so only SOL can go in: the USDC field is greyed, with its 25% / 50% / 75% / Max disabled; hover or focus it to see why.", rowId: DLMM_ROW, plan: "ok", add: "one_side" },
  { key: "add-declined", label: "Add — declined", note: "The pretend wallet declines: Add Canceled, with Close and Review Add.", rowId: DLMM_ROW, plan: "ok", add: "ok", wallet: "decline" },
  { key: "add-not-sent", label: "Add — wasn't sent", note: "The pretend wallet can't send it: Your Add Wasn't Sent, with Cancel and Try Again.", rowId: DLMM_ROW, plan: "ok", add: "ok", wallet: "fail" },
  { key: "add-no-usdc", label: "Add — no USDC to spare", note: "All of the wallet's USDC is Safety Buffer money, and this position takes both tokens right now, so nothing can go in: the banner under the description says which token is missing and why; no click clears it, and every field and quick button is disabled.", rowId: DLMM_ROW, plan: "ok", add: "ok", aboveBufferRaw: "0" },
  { key: "add-disabled", label: "Add — switched off", note: "The server's switch is off (503 execution_disabled).", rowId: DLMM_ROW, plan: "ok", add: "disabled" },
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

function dammV1Ixs(e: MeteoraRemoveExpectation): TransactionInstruction[] {
  const W = new PublicKey(e.walletPublicKey), V1 = new PublicKey(METEORA_PROGRAMS.damm_v1), v = e.dammV1!;
  const pk = (s: string) => new PublicKey(s);
  const args = Buffer.alloc(24); args.writeBigUInt64LE(BigInt(v.lpAmount), 0); args.writeBigUInt64LE(1n, 8); args.writeBigUInt64LE(1n, 16);
  const lpAccount = ata(e.walletPublicKey, e.position);
  const remove = new TransactionInstruction({ programId: V1, data: Buffer.concat([Buffer.from(METEORA_IX.damm_v1.removeBalanceLiquidity, "hex"), args]), keys: [
    m(pk(e.pool)), m(pk(e.position)), m(lpAccount), m(pk(dammV1VaultShareAccount(v.aVault, e.pool) as string)), m(pk(dammV1VaultShareAccount(v.bVault, e.pool) as string)),
    m(pk(v.aVault)), m(pk(v.bVault)), m(pk(v.aVaultLpMint)), m(pk(v.bVaultLpMint)), m(pk(v.aTokenVault)), m(pk(v.bTokenVault)),
    m(ata(e.walletPublicKey, e.tokenA.mint)), m(ata(e.walletPublicKey, e.tokenB.mint)), m(W, true, false), m(pk(METEORA_VAULT_PROGRAM), false, false), m(tokenProgram, false, false),
  ] });
  // The SDK unwraps the SOL it paid out (the wallet's wrapped-SOL account closed back to it).
  const unwrap = new TransactionInstruction({ programId: tokenProgram, data: Buffer.from([9]), keys: [m(ata(e.walletPublicKey, SOL_MINT)), m(W), m(W, true, false)] });
  if (e.bps !== METEORA_REMOVE_ALL_BPS) return [remove, unwrap];
  const closeLp = new TransactionInstruction({ programId: tokenProgram, data: Buffer.from([9]), keys: [m(lpAccount), m(W), m(W, true, false)] });
  return [remove, unwrap, closeLp];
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
    ...(lp.poolType === "damm_v1" ? { dammV1: { ...V1_VAULTS, lpAmount: ((V1_LP_BALANCE * BigInt(req.bps)) / BigInt(METEORA_REMOVE_ALL_BPS)).toString() } } : {}),
  };
  const all = req.bps === METEORA_REMOVE_ALL_BPS;
  const share = req.bps / METEORA_REMOVE_ALL_BPS;
  const [sol, usdc] = (r.legs ?? []).map((l) => l.uiAmount);
  const [feeSol, feeUsdc] = (r.feesEarned?.legs ?? []).map((l) => l.uiAmount);
  const solOut = sol * share + (all ? feeSol ?? 0 : 0) + (all ? DEPOSIT_BACK_SOL[lp.poolType] : 0); // the closed account's deposit comes back
  const usdcOut = usdc * share + (all ? feeUsdc ?? 0 : 0);
  let transactions: string[];
  if (lp.poolType === "dlmm" && state.transactions === 2) {
    transactions = [encode(dlmmIxs(e, false), req.walletPublicKey), encode(dlmmIxs(e, all), req.walletPublicKey)];
  } else {
    transactions = [encode(lp.poolType === "dlmm" ? dlmmIxs(e, all) : lp.poolType === "damm_v1" ? dammV1Ixs(e) : dammV2Ixs(e), req.walletPublicKey)];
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

/* ---- METEORA ADD (2026-12-12): the pretend server's quote and plan, in the shapes the SDKs produced for real positions. ---- */
const ADD_RESERVES = { a: key(20).toBase58(), b: key(21).toBase58() };
const ADD_RANGE = { lower: -10, upper: 10 };

function walkthroughAddAmounts(state: MeteoraWalkthroughState, req: MeteoraAddRequest): { quote: MeteoraAddQuote } | { error: MeteoraAddClientError } {
  const r = METEORA_WALKTHROUGH_ROWS.find((x) => x.lpPosition?.position === req.position) as WalletPosition;
  const [sol, usdc] = (r.legs ?? []).map((l) => l.uiAmount);
  const usdcPerSol = usdc / sol; // the position's own mix: the other amount follows
  const sides = state.add === "one_side" ? "a_only" as const : "both" as const;
  const la = BigInt(req.limits.a), lb = BigInt(req.limits.b);
  const bFromA = (a: bigint) => (sides === "a_only" ? 0n : BigInt(Math.floor((Number(a) / 1e9) * usdcPerSol * 1e6)));
  const aFromB = (b: bigint) => BigInt(Math.floor((Number(b) / 1e6 / usdcPerSol) * 1e9));
  let a: bigint, b: bigint;
  if ("max" in req.input) { a = la; b = bFromA(la); if (b > lb) { b = lb; a = aFromB(lb); } }
  else if (req.input.side === "a") { a = BigInt(req.input.raw); b = bFromA(a); }
  else { if (sides === "a_only") return { error: "wrong_side" }; b = BigInt(req.input.raw); a = aFromB(b); }
  if (a > la || b > lb) return { error: "over_limit" };
  if (a === 0n && b === 0n && !(req.mode === "quote" && "max" in req.input)) return { error: "nothing_to_add" };
  return { quote: { poolType: req.poolType, position: req.position, sides, amountA: a.toString(), amountB: b.toString(),
    tokenA: { mint: SOL_MINT, program: TOKEN, decimals: 9 }, tokenB: { mint: USDC_MINT, program: TOKEN, decimals: 6 } } };
}

function addIxs(e: MeteoraAddExpectation): TransactionInstruction[] {
  const W = new PublicKey(e.walletPublicKey), P = new PublicKey(e.position), POOL = new PublicKey(e.pool);
  const A = new PublicKey(e.tokenA.mint), B = new PublicKey(e.tokenB.mint);
  const evt = (program: string) => PublicKey.findProgramAddressSync([Buffer.from("__event_authority")], new PublicKey(program))[0];
  const wsol = ata(e.walletPublicKey, SOL_MINT);
  // The SDK wraps the SOL side first: transfer to the wallet's wrapped-SOL account, then sync it.
  const lamports = Buffer.alloc(12); lamports.writeUInt32LE(2, 0); lamports.writeBigUInt64LE(BigInt(e.maxA), 4);
  const wrap = [
    new TransactionInstruction({ programId: new PublicKey("11111111111111111111111111111111"), data: lamports, keys: [m(W, true), m(wsol)] }),
    new TransactionInstruction({ programId: tokenProgram, data: Buffer.from([17]), keys: [m(wsol)] }),
  ];
  const unwrap = new TransactionInstruction({ programId: tokenProgram, data: Buffer.from([9]), keys: [m(wsol), m(W), m(W, true, false)] });
  if (e.poolType === "dlmm") {
    const DL = new PublicKey(METEORA_PROGRAMS.dlmm);
    const args = Buffer.alloc(8 + 8 + 4 + 4 + 4 + 4 + 1 + 64 + 4 + 4);
    args.writeBigUInt64LE(BigInt(e.maxA), 0); args.writeBigUInt64LE(BigInt(e.maxB), 8); args.writeInt32LE(0, 16); args.writeInt32LE(3, 20);
    args.writeInt32LE(ADD_RANGE.lower, 24); args.writeInt32LE(ADD_RANGE.upper, 28); args[32] = 6; args.writeUInt32LE(2, 97); args[101] = 0; args[102] = 0; args[103] = 1; args[104] = 0;
    const arrays = (dlmmBinArraysCovering(e.pool, ADD_RANGE.lower, ADD_RANGE.upper) ?? []).map((k) => m(new PublicKey(k)));
    const add = new TransactionInstruction({ programId: DL, data: Buffer.concat([Buffer.from(METEORA_ADD_IX.dlmm.addLiquidityByStrategy2, "hex"), args]), keys: [
      m(P), m(POOL), m(DL, false, false), m(ata(e.walletPublicKey, e.tokenA.mint)), m(ata(e.walletPublicKey, e.tokenB.mint)), m(new PublicKey(e.reserveA)), m(new PublicKey(e.reserveB)),
      m(A, false, false), m(B, false, false), m(W, true), m(tokenProgram, false, false), m(tokenProgram, false, false), m(evt(METEORA_PROGRAMS.dlmm), false, false), m(DL, false, false), ...arrays,
    ] });
    return [...wrap, add, unwrap];
  }
  const V2 = new PublicKey(METEORA_PROGRAMS.damm_v2);
  const args = Buffer.alloc(32); args.writeBigUInt64LE(1_000_000n, 0); args.writeBigUInt64LE(BigInt(e.maxA), 16); args.writeBigUInt64LE(BigInt(e.maxB), 24);
  const add = new TransactionInstruction({ programId: V2, data: Buffer.concat([Buffer.from(METEORA_ADD_IX.damm_v2.addLiquidity, "hex"), args]), keys: [
    m(POOL), m(P), m(ata(e.walletPublicKey, e.tokenA.mint)), m(ata(e.walletPublicKey, e.tokenB.mint)), m(new PublicKey(e.reserveA)), m(new PublicKey(e.reserveB)),
    m(A, false, false), m(B, false, false), m(new PublicKey(V2_NFT_ACCOUNT), false, false), m(W, true), m(tokenProgram, false, false), m(tokenProgram, false, false), m(evt(METEORA_PROGRAMS.damm_v2), false, false), m(V2, false, false),
  ] });
  return [...wrap, add, unwrap];
}

function walkthroughAddPlan(req: MeteoraAddRequest, quote: MeteoraAddQuote): MeteoraAddPlan {
  const r = METEORA_WALKTHROUGH_ROWS.find((x) => x.lpPosition?.position === req.position) as WalletPosition;
  const lp = r.lpPosition!;
  const e: MeteoraAddExpectation = {
    walletPublicKey: req.walletPublicKey, poolType: req.poolType, pool: lp.pool, position: lp.position, tokenA: quote.tokenA, tokenB: quote.tokenB,
    maxA: quote.amountA, maxB: quote.amountB, reserveA: ADD_RESERVES.a, reserveB: ADD_RESERVES.b,
    ...(req.poolType === "dlmm" ? { lowerBinId: ADD_RANGE.lower, upperBinId: ADD_RANGE.upper } : { positionNftAccount: V2_NFT_ACCOUNT }),
  };
  return {
    ...quote, planId: `walkthrough-add-${Date.now()}`, actionId: req.actionId, pool: lp.pool, transactions: [encode(addIxs(e), req.walletPublicKey)],
    spend: [{ mint: SOL_MINT, raw: quote.amountA, decimals: 9, priceUsd: SOL_PRICE }, { mint: USDC_MINT, raw: quote.amountB, decimals: 6, priceUsd: 1 }],
    solPriceUsd: SOL_PRICE, networkFeeLamports: "5000", solDeltaLamports: String(-(BigInt(quote.amountA) + 5000n)),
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
    fetchAdd: async (req) => {
      await wait(req.mode === "plan" ? 900 : 350);
      if (state.add != null && state.add !== "ok" && state.add !== "one_side") return { ok: false, error: state.add };
      const amounts = walkthroughAddAmounts(state, req);
      if ("error" in amounts) return { ok: false, error: amounts.error };
      return req.mode === "plan" ? { ok: true, plan: walkthroughAddPlan(req, amounts.quote) } : { ok: true, quote: amounts.quote };
    },
    send: async () => {
      await wait(1_400);
      if (state.wallet === "decline") return { kind: "declined" };
      if (state.wallet === "fail") return { kind: "failed", detail: "no_signature" };
      sent += 1;
      return { kind: "submitted", signature: `${"5".repeat(40)}${sent}${"W".repeat(46)}`.slice(0, 88) };
    },
    confirm: async () => {
      await wait(1_200);
      return { ok: true, state: state.chain === "failed" ? "failed" : "confirmed" };
    },
  };
}
