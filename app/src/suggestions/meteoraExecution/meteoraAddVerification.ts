/**
 * meteoraAddVerification — the rule set a Meteora Add plan must pass, on its transaction BYTES (2026-12-12).
 *
 * Runs on the server before a plan is offered and in the browser before the wallet is asked. PURE: no RPC — every
 * address it needs is in the expectation (read from the chain by the server) or derived here.
 *
 * WHAT AN ADD MAY CONTAIN — and nothing else:
 *   - Compute budget (unit limit / price). The plan's network fee is capped.
 *   - Associated-token-account creation for the WALLET's own accounts, paid by the wallet.
 *   - Wrapping the SOL side: a System transfer from the wallet to ITS OWN wrapped-SOL account (never more than the SOL
 *     side's planned amount), Token sync_native on that account, and closing it back to the wallet afterwards.
 *   - The pool's own program, exactly ONE add, naming THIS position, THIS pool, the wallet as its only signer, the
 *     wallet's own token accounts as where the tokens come from, and the pool's own reserves as where they go:
 *       DLMM     add_liquidity_by_strategy2 — amount x ≤ the planned A, amount y ≤ the planned B, the bins inside the
 *                position's range, the even "Spot" shape (on-chain SpotImBalanced), no transfer-hook accounts; its bin
 *                arrays (the remaining accounts) are exactly this pool's arrays covering those bins. Creating a bin
 *                array (it costs a deposit that never comes back) is not allowed.
 *       DAMM v2  add_liquidity — its maximum token a / token b ≤ the planned amounts; this position's NFT account.
 * One signature, the wallet's, which also pays. No address lookup tables.
 *
 * Instruction codes are Anchor's (the IDLs' discriminators); account order is the programs' own IDLs (checked against
 * @meteora-ag/dlmm 1.9.11 and @meteora-ag/cp-amm-sdk 1.5.1, 2026-12-12).
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey } from "@solana/web3.js";
import { decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import { METEORA_PROGRAMS, walletTokenAccount } from "./meteoraRemoveVerification";
import { METEORA_ADD_MAX_NETWORK_FEE_LAMPORTS, type MeteoraAddExpectation } from "./meteoraAddContracts";

export const METEORA_ADD_VERIFICATION_VERSION = "meteora_add_verification_v1" as const;

export const METEORA_ADD_IX = {
  dlmm: { addLiquidityByStrategy2: "03dd95da6f8d76d5" },
  damm_v2: { addLiquidity: "b59d59438fb63448" },
} as const;
/** DLMM's StrategyType SpotImBalanced — what the SDK's "Spot" sends (the even shape, Ashot 2026-12-12). */
export const DLMM_SPOT_STRATEGY = 6;
/** Bins per DLMM bin array. */
const DLMM_BINS_PER_ARRAY = 70;
/** DLMM add_liquidity_by_strategy2's own accounts (the IDL's 14); the bin arrays follow. */
const DLMM_ADD_ACCOUNTS = 14;

const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

export type MeteoraAddFailure =
  | "undecodable" | "not_versioned" | "signer_mismatch" | "lookup_table" | "program_not_allowed" | "instruction_not_allowed"
  | "account_mismatch" | "amount_mismatch" | "fee_too_high" | "structure";

export type MeteoraAddResult =
  | { ok: true; networkFeeLamports: bigint }
  | { ok: false; reason: MeteoraAddFailure; detail?: string };

const fail = (reason: MeteoraAddFailure, detail?: string): MeteoraAddResult => ({ ok: false, reason, ...(detail ? { detail } : {}) });
const hex8 = (data: Uint8Array) => Buffer.from(data.subarray(0, 8)).toString("hex");
const at = (ix: LendInstruction, i: number): string | null => ix.accounts[i]?.address ?? null;
const pda = (seeds: Array<Buffer | Uint8Array>, program: string): string | null => {
  try {
    return PublicKey.findProgramAddressSync(seeds, new PublicKey(program))[0].toBase58();
  } catch {
    return null;
  }
};

/** PURE. A DLMM bin id's array index (floor division by 70). */
export function dlmmBinArrayIndex(binId: number): number {
  return Math.floor(binId / DLMM_BINS_PER_ARRAY);
}

/** PURE. The pool's bin arrays covering [lower, upper], in order (the SDK's getBinArrayKeysCoverage). */
export function dlmmBinArraysCovering(pool: string, lower: number, upper: number): string[] | null {
  const out: string[] = [];
  for (let i = dlmmBinArrayIndex(lower); i <= dlmmBinArrayIndex(upper); i++) {
    const index = Buffer.alloc(8);
    index.writeBigInt64LE(BigInt(i));
    const key = pda([Buffer.from("bin_array"), new PublicKey(pool).toBuffer(), index], METEORA_PROGRAMS.dlmm);
    if (key == null) return null;
    out.push(key);
  }
  return out;
}

/** The planned amount of the wrapped-SOL side, if the pool has one. */
function solSideMax(e: MeteoraAddExpectation): bigint | null {
  if (e.tokenA.mint === WSOL_MINT) return BigInt(e.maxA);
  if (e.tokenB.mint === WSOL_MINT) return BigInt(e.maxB);
  return null;
}

/** PURE. One instruction of an add plan. */
function checkInstruction(ix: LendInstruction, e: MeteoraAddExpectation): { ok: true; add: boolean } | { ok: false; reason: MeteoraAddFailure; detail?: string } {
  const w = e.walletPublicKey;
  const mismatch = (detail: string) => ({ ok: false as const, reason: "account_mismatch" as const, detail });
  if (ix.accounts.some((a) => a.address == null)) return { ok: false, reason: "lookup_table" };
  if (ix.programId === COMPUTE_BUDGET) {
    const op = ix.data[0];
    return op === 2 || op === 3 ? { ok: true, add: false } : { ok: false, reason: "instruction_not_allowed", detail: "compute_budget" };
  }
  if (ix.programId === ATA_PROGRAM) {
    // create / create_idempotent: payer, account, owner, mint, system, token program — the wallet's own account.
    const isCreate = ix.data.length === 0 || (ix.data.length === 1 && (ix.data[0] === 0 || ix.data[0] === 1));
    if (!isCreate) return { ok: false, reason: "instruction_not_allowed", detail: "ata" };
    const mint = at(ix, 3);
    const program = at(ix, 5);
    if (at(ix, 0) !== w || at(ix, 2) !== w || mint == null || program == null || at(ix, 1) !== walletTokenAccount(w, mint, program)) return mismatch("ata");
    return { ok: true, add: false };
  }
  const wsolAccount = walletTokenAccount(w, WSOL_MINT, TOKEN_PROGRAM);
  if (ix.programId === SYSTEM_PROGRAM) {
    // Only transfer (2): wallet → its own wrapped-SOL account, at most the SOL side's planned amount.
    const max = solSideMax(e);
    if (max == null || ix.data.length !== 12 || Buffer.from(ix.data).readUInt32LE(0) !== 2) return { ok: false, reason: "instruction_not_allowed", detail: "system" };
    if (at(ix, 0) !== w || at(ix, 1) !== wsolAccount) return mismatch("wrap");
    if (Buffer.from(ix.data).readBigUInt64LE(4) > max) return { ok: false, reason: "amount_mismatch", detail: "wrap" };
    return { ok: true, add: false };
  }
  if (ix.programId === TOKEN_PROGRAM || ix.programId === TOKEN_2022_PROGRAM) {
    // sync_native (17) of the wallet's wrapped-SOL account, or close_account (9) of it back to the wallet.
    if (ix.programId !== TOKEN_PROGRAM || at(ix, 0) !== wsolAccount) return mismatch("wsol");
    if (ix.data.length === 1 && ix.data[0] === 17) return solSideMax(e) != null ? { ok: true, add: false } : mismatch("wsol");
    if (ix.data.length === 1 && ix.data[0] === 9) return at(ix, 1) === w && at(ix, 2) === w ? { ok: true, add: false } : mismatch("unwrap");
    return { ok: false, reason: "instruction_not_allowed", detail: "token" };
  }
  if (ix.programId !== METEORA_PROGRAMS[e.poolType]) return { ok: false, reason: "program_not_allowed", detail: ix.programId };
  const code = hex8(ix.data);
  const data = Buffer.from(ix.data);
  const walletSide = (index: number, token: MeteoraAddExpectation["tokenA"]) => at(ix, index) === walletTokenAccount(w, token.mint, token.program);

  if (e.poolType === "dlmm") {
    if (code !== METEORA_ADD_IX.dlmm.addLiquidityByStrategy2) return { ok: false, reason: "instruction_not_allowed", detail: `dlmm:${code}` };
    // 0 position, 1 lb_pair, 2 bitmap extension (or the program: none), 3 user x, 4 user y, 5 reserve x, 6 reserve y,
    // 7 mint x, 8 mint y, 9 sender, 10 program x, 11 program y, 12 event authority, 13 program; then the bin arrays.
    if (at(ix, 0) !== e.position || at(ix, 1) !== e.pool || at(ix, 9) !== w) return mismatch("dlmm_add");
    const ext = at(ix, 2);
    if (ext !== METEORA_PROGRAMS.dlmm && ext !== pda([Buffer.from("bitmap"), new PublicKey(e.pool).toBuffer()], METEORA_PROGRAMS.dlmm)) return mismatch("dlmm_bitmap");
    if (at(ix, 7) !== e.tokenA.mint || at(ix, 10) !== e.tokenA.program || at(ix, 8) !== e.tokenB.mint || at(ix, 11) !== e.tokenB.program) return mismatch("dlmm_tokens");
    if (!walletSide(3, e.tokenA) || !walletSide(4, e.tokenB) || at(ix, 5) !== e.reserveA || at(ix, 6) !== e.reserveB) return mismatch("dlmm_tokens");
    if (at(ix, 12) !== pda([Buffer.from("__event_authority")], METEORA_PROGRAMS.dlmm) || at(ix, 13) !== METEORA_PROGRAMS.dlmm) return mismatch("dlmm_event");
    // args: amount_x u64 @8, amount_y u64 @16, active_id i32 @24, max_active_bin_slippage i32 @28,
    //       min_bin_id i32 @32, max_bin_id i32 @36, strategy_type u8 @40, parameters [u8; 64] @41, slices vec @105
    if (data.length < 109) return { ok: false, reason: "structure", detail: "dlmm_args" };
    if (data.readBigUInt64LE(8) > BigInt(e.maxA) || data.readBigUInt64LE(16) > BigInt(e.maxB)) return { ok: false, reason: "amount_mismatch", detail: "dlmm_amount" };
    const minBin = data.readInt32LE(32);
    const maxBin = data.readInt32LE(36);
    if (e.lowerBinId == null || e.upperBinId == null || minBin < e.lowerBinId || maxBin > e.upperBinId || minBin > maxBin) return { ok: false, reason: "amount_mismatch", detail: "dlmm_range" };
    if (data[40] !== DLMM_SPOT_STRATEGY) return { ok: false, reason: "amount_mismatch", detail: "dlmm_shape" };
    // Transfer-hook slices (accounts_type u8, length u8): the SDK names one per token, each EMPTY for an ordinary
    // token. A slice that carries accounts (a token with a transfer hook) is not allowed.
    const slices = data.readUInt32LE(105);
    if (slices > 2 || data.length !== 109 + 2 * slices) return { ok: false, reason: "structure", detail: "dlmm_args" };
    for (let i = 0; i < slices; i++) if (data[109 + 2 * i + 1] !== 0) return { ok: false, reason: "instruction_not_allowed", detail: "dlmm_transfer_hook" };
    const arrays = dlmmBinArraysCovering(e.pool, minBin, maxBin);
    const rest = ix.accounts.slice(DLMM_ADD_ACCOUNTS).map((a) => a.address);
    if (arrays == null || rest.length !== arrays.length || rest.some((a, i) => a !== arrays[i])) return mismatch("dlmm_bin_arrays");
    return { ok: true, add: true };
  }

  if (code !== METEORA_ADD_IX.damm_v2.addLiquidity) return { ok: false, reason: "instruction_not_allowed", detail: `damm_v2:${code}` };
  // 0 pool, 1 position, 2 token a account, 3 token b account, 4 vault a, 5 vault b, 6 mint a, 7 mint b, 8 nft account,
  // 9 signer, 10 program a, 11 program b, 12 event authority, 13 program
  if (at(ix, 0) !== e.pool || at(ix, 1) !== e.position || at(ix, 8) !== e.positionNftAccount || at(ix, 9) !== w) return mismatch("damm_v2_position");
  if (at(ix, 6) !== e.tokenA.mint || at(ix, 10) !== e.tokenA.program || at(ix, 7) !== e.tokenB.mint || at(ix, 11) !== e.tokenB.program) return mismatch("damm_v2_tokens");
  if (!walletSide(2, e.tokenA) || !walletSide(3, e.tokenB) || at(ix, 4) !== e.reserveA || at(ix, 5) !== e.reserveB) return mismatch("damm_v2_tokens");
  if (at(ix, 12) !== pda([Buffer.from("__event_authority")], METEORA_PROGRAMS.damm_v2) || at(ix, 13) !== METEORA_PROGRAMS.damm_v2 || ix.accounts.length !== 14) return mismatch("damm_v2_event");
  // args: liquidity_delta u128 @8, token_a_amount_threshold u64 @24 (the most a may move), token_b_amount_threshold u64 @32
  if (data.length < 40) return { ok: false, reason: "structure", detail: "damm_v2_args" };
  if (data.readBigUInt64LE(24) > BigInt(e.maxA) || data.readBigUInt64LE(32) > BigInt(e.maxB)) return { ok: false, reason: "amount_mismatch", detail: "damm_v2_amount" };
  return { ok: true, add: true };
}

/** PURE. The whole plan: one transaction, exactly one add, the fee capped. */
export function verifyMeteoraAddPlan(transactionsBase64: string[], e: MeteoraAddExpectation): MeteoraAddResult {
  if (transactionsBase64.length !== 1) return fail("structure", "one_transaction");
  const decoded = decodeKaminoLendTransaction(transactionsBase64[0]);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== e.walletPublicKey) return fail("signer_mismatch");
  if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table");
  let adds = 0;
  for (const ix of decoded.instructions) {
    const r = checkInstruction(ix, e);
    if (!r.ok) return fail(r.reason, r.detail);
    if (r.add) adds += 1;
  }
  if (adds !== 1) return fail("structure", adds === 0 ? "no_add" : "more_than_one_add");
  const fee = kaminoLendNetworkFeeLamports(decoded.instructions) ?? 5_000n;
  if (fee > METEORA_ADD_MAX_NETWORK_FEE_LAMPORTS) return fail("fee_too_high");
  return { ok: true, networkFeeLamports: fee };
}
