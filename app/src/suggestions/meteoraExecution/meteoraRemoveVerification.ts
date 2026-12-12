/**
 * meteoraRemoveVerification — the rule set a Meteora Remove plan must pass, on its transaction BYTES (2026-12-11).
 *
 * Runs on the server before a plan is offered and in the browser before the wallet is asked. PURE: no RPC — every
 * address it needs is in the expectation, which the server read from the chain.
 *
 * WHAT A REMOVE MAY CONTAIN — and nothing else:
 *   - Compute budget (unit limit / price). The plan's network fee is capped.
 *   - Associated-token-account creation for the WALLET's own accounts, paid by the wallet.
 *   - Token: only closing the wallet's own wrapped-SOL account back to the wallet (unwrapping SOL it receives).
 *   - The pool's own program, only these instructions, each naming THIS position, THIS pool, the wallet as its only
 *     signer, and the wallet's own token accounts as where the tokens go:
 *       DLMM     remove_liquidity_by_range2 (its bps = the request's), claim_fee2, claim_reward2,
 *                close_position_if_empty / close_position2 (rent back to the wallet).
 *       DAMM v2  remove_liquidity (partial) or remove_all_liquidity (all), claim_position_fee, claim_reward,
 *                refresh_vesting, close_position (rent back to the wallet).
 *       DAMM v1  remove_balance_liquidity only (both tokens; the one-sided withdraw is refused): THIS pool, ITS LP mint
 *                (the position), the wallet's own LP account burning exactly the planned amount, the pool's own share
 *                accounts in its vaults (derived here), Meteora's vault program, the classic token program, the
 *                wallet as signer and its own token accounts as where the tokens go; at most two extra read-only
 *                accounts after (an LST pool's price source, e.g. the Jito stake pool), none a signer.
 *                "All" also closes the wallet's emptied LP token account, back to the wallet (its deposit).
 * One signature, the wallet's, which also pays. No address lookup tables (every account is checkable here).
 * Across the plan: a remove; "all" closes the position, a partial remove never does.
 *
 * Instruction codes are Anchor's (sha256("global:<name>")[0..8]); account order is the programs' own IDLs (checked
 * against @meteora-ag/dlmm 1.9.11 and @meteora-ag/cp-amm-sdk 1.5.1, 2026-12-11).
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey } from "@solana/web3.js";
import { decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import { METEORA_REMOVE_ALL_BPS, METEORA_REMOVE_MAX_NETWORK_FEE_LAMPORTS, type MeteoraRemoveExpectation } from "./meteoraRemoveContracts";

export const METEORA_REMOVE_VERIFICATION_VERSION = "meteora_remove_verification_v1" as const;

export const METEORA_PROGRAMS = {
  dlmm: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
  damm_v2: "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
  damm_v1: "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB",
} as const;
/** Meteora's dynamic vault program — a DAMM v1 pool's tokens sit in its vaults; named (not called) by a v1 withdraw. */
export const METEORA_VAULT_PROGRAM = "24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi";
/** A DAMM v1 withdraw's own accounts (the IDL's 16); an LST pool adds its price source after them. */
const DAMM_V1_ACCOUNTS = 16;
const DAMM_V1_MAX_EXTRA_ACCOUNTS = 2;
const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Anchor instruction codes (first 8 bytes of the data). */
export const METEORA_IX = {
  dlmm: {
    removeLiquidityByRange2: "cc02c391359191cd",
    claimFee2: "70bf65ab1c907fbb",
    claimReward2: "be037f77b2579db7",
    closePositionIfEmpty: "3b7cd4765b986e9d",
    closePosition2: "ae5a2373ba2893e2",
  },
  damm_v2: {
    removeLiquidity: "5055d14818ceb16c",
    removeAllLiquidity: "0a333d2370691855",
    claimPositionFee: "b4269a118521a2d3",
    claimReward: "955fb5f25e5a9ea2",
    refreshVesting: "095ed80e74ccf700",
    closePosition: "7b86510031446262",
  },
  damm_v1: {
    removeBalanceLiquidity: "856d2cb338ee7221",
  },
} as const;

export type MeteoraRemoveFailure =
  | "undecodable" | "not_versioned" | "signer_mismatch" | "lookup_table" | "program_not_allowed" | "instruction_not_allowed"
  | "account_mismatch" | "amount_mismatch" | "fee_too_high" | "structure";

export type MeteoraRemoveResult =
  | { ok: true; networkFeeLamports: bigint; removes: number; closes: boolean }
  | { ok: false; reason: MeteoraRemoveFailure; detail?: string };

const fail = (reason: MeteoraRemoveFailure, detail?: string): MeteoraRemoveResult => ({ ok: false, reason, ...(detail ? { detail } : {}) });
const hex8 = (data: Uint8Array) => Buffer.from(data.subarray(0, 8)).toString("hex");
const at = (ix: LendInstruction, i: number): string | null => ix.accounts[i]?.address ?? null;

/** PURE. The wallet's associated token account for this mint under this token program. */
/** PURE. The pool's own share account in one of its vaults (the v1 program's PDA [vault, pool]). */
export function dammV1VaultShareAccount(vault: string, pool: string): string | null {
  try {
    return PublicKey.findProgramAddressSync([new PublicKey(vault).toBuffer(), new PublicKey(pool).toBuffer()], new PublicKey(METEORA_PROGRAMS.damm_v1))[0].toBase58();
  } catch {
    return null;
  }
}

export function walletTokenAccount(wallet: string, mint: string, tokenProgram: string): string | null {
  try {
    return PublicKey.findProgramAddressSync(
      [new PublicKey(wallet).toBuffer(), new PublicKey(tokenProgram).toBuffer(), new PublicKey(mint).toBuffer()],
      new PublicKey(ATA_PROGRAM),
    )[0].toBase58();
  } catch {
    return null;
  }
}

/** PURE. A token account the wallet owns at `index`, for the mint at `mintIndex` and program at `programIndex`. */
function isWalletAccount(ix: LendInstruction, wallet: string, index: number, mintIndex: number, programIndex: number): boolean {
  const mint = at(ix, mintIndex);
  const program = at(ix, programIndex);
  if (mint == null || program == null || (program !== TOKEN_PROGRAM && program !== TOKEN_2022_PROGRAM)) return false;
  return at(ix, index) != null && at(ix, index) === walletTokenAccount(wallet, mint, program);
}

/** The pool's two sides, in this instruction, are the expected mints and programs. */
function sidesMatch(ix: LendInstruction, e: MeteoraRemoveExpectation, a: [number, number], b: [number, number]): boolean {
  return at(ix, a[0]) === e.tokenA.mint && at(ix, a[1]) === e.tokenA.program && at(ix, b[0]) === e.tokenB.mint && at(ix, b[1]) === e.tokenB.program;
}

/** PURE. One instruction of a remove plan. `kind` says what it did, for the plan-level checks. */
function checkInstruction(ix: LendInstruction, e: MeteoraRemoveExpectation): { ok: true; kind: "other" | "remove" | "close" } | { ok: false; reason: MeteoraRemoveFailure; detail?: string } {
  const w = e.walletPublicKey;
  if (ix.accounts.some((a) => a.address == null)) return { ok: false, reason: "lookup_table" };
  if (ix.programId === COMPUTE_BUDGET) {
    const op = ix.data[0];
    return op === 2 || op === 3 ? { ok: true, kind: "other" } : { ok: false, reason: "instruction_not_allowed", detail: "compute_budget" };
  }
  if (ix.programId === ATA_PROGRAM) {
    // create / create_idempotent: payer, account, owner, mint, system, token program — the wallet's own account.
    const isCreate = ix.data.length === 0 || (ix.data.length === 1 && (ix.data[0] === 0 || ix.data[0] === 1));
    if (!isCreate) return { ok: false, reason: "instruction_not_allowed", detail: "ata" };
    if (at(ix, 0) !== w || at(ix, 2) !== w || !isWalletAccount(ix, w, 1, 3, 5)) return { ok: false, reason: "account_mismatch", detail: "ata" };
    return { ok: true, kind: "other" };
  }
  if (ix.programId === TOKEN_PROGRAM || ix.programId === TOKEN_2022_PROGRAM) {
    // Only close_account (9) of the wallet's wrapped-SOL account, to the wallet: unwrapping SOL the remove paid out.
    // DAMM v1 also: closing the wallet's emptied LP token account (classic token program), to the wallet — "all" only.
    if (!(ix.data.length === 1 && ix.data[0] === 9)) return { ok: false, reason: "instruction_not_allowed", detail: "token" };
    if (at(ix, 1) !== w || at(ix, 2) !== w) return { ok: false, reason: "account_mismatch", detail: "unwrap" };
    if (e.poolType === "damm_v1" && ix.programId === TOKEN_PROGRAM && at(ix, 0) === walletTokenAccount(w, e.position, TOKEN_PROGRAM)) return { ok: true, kind: "close" };
    if (at(ix, 0) !== walletTokenAccount(w, WSOL_MINT, ix.programId)) return { ok: false, reason: "account_mismatch", detail: "unwrap" };
    return { ok: true, kind: "other" };
  }
  if (ix.programId !== METEORA_PROGRAMS[e.poolType]) return { ok: false, reason: "program_not_allowed", detail: ix.programId };
  const code = hex8(ix.data);
  const mismatch = (detail: string) => ({ ok: false as const, reason: "account_mismatch" as const, detail });

  if (e.poolType === "dlmm") {
    const D = METEORA_IX.dlmm;
    if (code === D.removeLiquidityByRange2) {
      // 0 position, 1 lb_pair, 3 user_token_x, 4 user_token_y, 7 mint x, 8 mint y, 9 sender, 10 program x, 11 program y
      if (at(ix, 0) !== e.position || at(ix, 1) !== e.pool || at(ix, 9) !== w) return mismatch("dlmm_remove");
      if (!sidesMatch(ix, e, [7, 10], [8, 11]) || !isWalletAccount(ix, w, 3, 7, 10) || !isWalletAccount(ix, w, 4, 8, 11)) return mismatch("dlmm_remove_tokens");
      // args: from_bin_id i32 @8, to_bin_id i32 @12, bps_to_remove u16 @16
      if (ix.data.length < 18 || Buffer.from(ix.data).readUInt16LE(16) !== e.bps) return { ok: false, reason: "amount_mismatch", detail: "bps" };
      return { ok: true, kind: "remove" };
    }
    if (code === D.claimFee2) {
      // 0 lb_pair, 1 position, 2 sender, 5 user_token_x, 6 user_token_y, 7 mint x, 8 mint y, 9 program x, 10 program y
      if (at(ix, 0) !== e.pool || at(ix, 1) !== e.position || at(ix, 2) !== w) return mismatch("dlmm_claim_fee");
      if (!sidesMatch(ix, e, [7, 9], [8, 10]) || !isWalletAccount(ix, w, 5, 7, 9) || !isWalletAccount(ix, w, 6, 8, 10)) return mismatch("dlmm_claim_fee_tokens");
      return { ok: true, kind: "other" };
    }
    if (code === D.claimReward2) {
      // 0 lb_pair, 1 position, 2 sender, 4 reward mint, 5 user token account, 6 token program
      if (at(ix, 0) !== e.pool || at(ix, 1) !== e.position || at(ix, 2) !== w || !isWalletAccount(ix, w, 5, 4, 6)) return mismatch("dlmm_claim_reward");
      return { ok: true, kind: "other" };
    }
    if (code === D.closePositionIfEmpty || code === D.closePosition2) {
      // 0 position, 1 sender, 2 rent receiver
      if (at(ix, 0) !== e.position || at(ix, 1) !== w || at(ix, 2) !== w) return mismatch("dlmm_close");
      return { ok: true, kind: "close" };
    }
    return { ok: false, reason: "instruction_not_allowed", detail: `dlmm:${code}` };
  }

  if (e.poolType === "damm_v1") {
    if (code !== METEORA_IX.damm_v1.removeBalanceLiquidity) return { ok: false, reason: "instruction_not_allowed", detail: `damm_v1:${code}` };
    const v = e.dammV1;
    if (v == null) return mismatch("damm_v1_expectation");
    // 0 pool, 1 lp mint, 2 user LP, 3 a vault lp, 4 b vault lp, 5 a vault, 6 b vault, 7 a vault lp mint,
    // 8 b vault lp mint, 9 a token vault, 10 b token vault, 11 user a, 12 user b, 13 user, 14 vault program, 15 token program
    if (at(ix, 0) !== e.pool || at(ix, 1) !== e.position || at(ix, 13) !== w || at(ix, 14) !== METEORA_VAULT_PROGRAM || at(ix, 15) !== TOKEN_PROGRAM) return mismatch("damm_v1_pool");
    if (at(ix, 2) !== walletTokenAccount(w, e.position, TOKEN_PROGRAM)) return mismatch("damm_v1_lp");
    if (at(ix, 5) !== v.aVault || at(ix, 6) !== v.bVault || at(ix, 3) !== dammV1VaultShareAccount(v.aVault, e.pool) || at(ix, 4) !== dammV1VaultShareAccount(v.bVault, e.pool)) return mismatch("damm_v1_vaults");
    if (at(ix, 7) !== v.aVaultLpMint || at(ix, 8) !== v.bVaultLpMint || at(ix, 9) !== v.aTokenVault || at(ix, 10) !== v.bTokenVault) return mismatch("damm_v1_vaults");
    if (e.tokenA.program !== TOKEN_PROGRAM || e.tokenB.program !== TOKEN_PROGRAM) return mismatch("damm_v1_tokens");
    if (at(ix, 11) !== walletTokenAccount(w, e.tokenA.mint, TOKEN_PROGRAM) || at(ix, 12) !== walletTokenAccount(w, e.tokenB.mint, TOKEN_PROGRAM)) return mismatch("damm_v1_tokens");
    const extra = ix.accounts.slice(DAMM_V1_ACCOUNTS);
    if (ix.accounts.length < DAMM_V1_ACCOUNTS || extra.length > DAMM_V1_MAX_EXTRA_ACCOUNTS || extra.some((a) => a.signer)) return mismatch("damm_v1_extra");
    // args: pool_token_amount u64 @8, minimum_a_token_out u64 @16, minimum_b_token_out u64 @24
    if (ix.data.length < 32 || Buffer.from(ix.data).readBigUInt64LE(8).toString() !== v.lpAmount) return { ok: false, reason: "amount_mismatch", detail: "lp_amount" };
    return { ok: true, kind: "remove" };
  }

  const V = METEORA_IX.damm_v2;
  const nftAccount = e.positionNftAccount;
  if (code === V.removeLiquidity || code === V.removeAllLiquidity || code === V.claimPositionFee) {
    // 1 pool, 2 position, 3 token a account, 4 token b account, 7 mint a, 8 mint b, 9 nft account, 10 signer, 11 program a, 12 program b
    if (at(ix, 1) !== e.pool || at(ix, 2) !== e.position || at(ix, 9) !== nftAccount || at(ix, 10) !== w) return mismatch("damm_v2_position");
    if (!sidesMatch(ix, e, [7, 11], [8, 12]) || !isWalletAccount(ix, w, 3, 7, 11) || !isWalletAccount(ix, w, 4, 8, 12)) return mismatch("damm_v2_tokens");
    if (code === V.claimPositionFee) return { ok: true, kind: "other" };
    // "All" is remove_all_liquidity; a partial remove is remove_liquidity — never the other way round.
    const all = e.bps === METEORA_REMOVE_ALL_BPS;
    if ((code === V.removeAllLiquidity) !== all) return { ok: false, reason: "amount_mismatch", detail: "remove_kind" };
    return { ok: true, kind: "remove" };
  }
  if (code === V.claimReward) {
    // 1 pool, 2 position, 4 reward mint, 5 user token account, 6 nft account, 7 signer, 8 token program
    if (at(ix, 1) !== e.pool || at(ix, 2) !== e.position || at(ix, 6) !== nftAccount || at(ix, 7) !== w || !isWalletAccount(ix, w, 5, 4, 8)) return mismatch("damm_v2_claim_reward");
    return { ok: true, kind: "other" };
  }
  if (code === V.refreshVesting) {
    // 0 pool, 1 position, 2 nft account, 3 owner
    if (at(ix, 0) !== e.pool || at(ix, 1) !== e.position || at(ix, 2) !== nftAccount || at(ix, 3) !== w) return mismatch("damm_v2_vesting");
    return { ok: true, kind: "other" };
  }
  if (code === V.closePosition) {
    // 0 nft mint, 1 nft account, 2 pool, 3 position, 5 rent receiver, 6 owner
    if (at(ix, 0) !== e.positionNftMint || at(ix, 1) !== nftAccount || at(ix, 2) !== e.pool || at(ix, 3) !== e.position || at(ix, 5) !== w || at(ix, 6) !== w) return mismatch("damm_v2_close");
    return { ok: true, kind: "close" };
  }
  return { ok: false, reason: "instruction_not_allowed", detail: `damm_v2:${code}` };
}

/** PURE. One transaction's instructions (already decoded). */
export function verifyMeteoraRemoveInstructions(instructions: LendInstruction[], e: MeteoraRemoveExpectation): MeteoraRemoveResult {
  let removes = 0;
  let closes = false;
  for (const ix of instructions) {
    const r = checkInstruction(ix, e);
    if (!r.ok) return fail(r.reason, r.detail);
    if (r.kind === "remove") removes += 1;
    if (r.kind === "close") closes = true;
  }
  const fee = kaminoLendNetworkFeeLamports(instructions) ?? 5_000n;
  if (fee > METEORA_REMOVE_MAX_NETWORK_FEE_LAMPORTS) return fail("fee_too_high");
  return { ok: true, networkFeeLamports: fee, removes, closes };
}

/** PURE. The whole plan: every transaction, then what it adds up to. */
export function verifyMeteoraRemovePlan(transactionsBase64: string[], e: MeteoraRemoveExpectation): MeteoraRemoveResult {
  if (transactionsBase64.length === 0) return fail("structure", "empty");
  let removes = 0;
  let closes = false;
  let fee = 0n;
  for (let i = 0; i < transactionsBase64.length; i++) {
    const decoded = decodeKaminoLendTransaction(transactionsBase64[i]);
    if (!decoded.ok) return fail(decoded.reason);
    if (decoded.requiredSignatures !== 1 || decoded.feePayer !== e.walletPublicKey) return fail("signer_mismatch");
    if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table");
    const r = verifyMeteoraRemoveInstructions(decoded.instructions, e);
    if (!r.ok) return r;
    // Closing happens last, never before a later transaction still removes.
    if (closes && r.removes > 0) return fail("structure", "close_before_remove");
    removes += r.removes;
    closes = closes || r.closes;
    fee += r.networkFeeLamports;
  }
  if (removes === 0) return fail("structure", "no_remove");
  const all = e.bps === METEORA_REMOVE_ALL_BPS;
  if (all !== closes) return fail("structure", all ? "all_without_close" : "partial_closes");
  if (fee > METEORA_REMOVE_MAX_NETWORK_FEE_LAMPORTS) return fail("fee_too_high");
  return { ok: true, networkFeeLamports: fee, removes, closes };
}
