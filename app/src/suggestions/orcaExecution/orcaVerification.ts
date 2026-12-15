/**
 * orcaVerification — the rule set an Orca Withdraw / Add plan must pass, on its transaction BYTES (2026-12-15).
 *
 * Runs on the server before a plan is offered and in the browser before the wallet is asked. PURE: no RPC — every
 * address it needs is in the expectation (which the server read from the chain) or is re-derived here from it.
 *
 * WHAT A PLAN MAY CONTAIN — and nothing else:
 *   - Compute budget: the unit limit (required, once) and the unit price (once at most), first. The network fee they
 *     set is capped.
 *   - create_idempotent of the WALLET's own associated token account, paid by the wallet, only for the pool's two
 *     tokens and (a closing withdrawal) the rewards it collects — each under the token program that owns the mint.
 *   - System: only an Add with a SOL side, one transfer from the wallet into its OWN wrapped-SOL account of exactly
 *     the SOL side's cap.
 *   - Token (classic program): only on the wallet's own wrapped-SOL account — SyncNative (an Add's wrap) and
 *     CloseAccount back to the wallet, signed by the wallet, exactly once and last.
 *   - Orca's Whirlpool program, only:
 *       withdraw  decrease_liquidity_v2 (exactly the expected liquidity and floors; absent only when the position has
 *                 no liquidity left), collect_fees_v2 (once), and — 10,000 bps only — collect_reward_v2 for each
 *                 expected reward (once each) and the close that matches the position NFT's token program
 *                 (close_position / close_position_with_token_extensions), rent to the wallet. A PARTIAL WITHDRAWAL
 *                 NEVER CLOSES and collects no rewards.
 *       add       increase_liquidity_v2 (once): exactly the expected liquidity and caps.
 *     THIS position (the program's PDA of its mint — a bundled position can never match), its pool, the pool's
 *     vaults, the two tick arrays derived from the position's own ticks; every user token account is the wallet's
 *     own associated account; the position's NFT is in the wallet's own associated account; the memo program and
 *     token programs are the fixed ones. `remaining_accounts_info` is None and no account follows the fixed list
 *     (no transfer-hook accounts). Every account of every instruction is the expected one, in the program's order.
 *   - REFUSED by name: lock_position, transfer_locked_position, reset_position_range, reposition_liquidity_v2,
 *     the V1 liquidity / fee instructions, opening or bundling — and anything else the program has.
 * One transaction, one signature — the wallet's, which also pays. No address lookup tables.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import {
  ORCA_MAX_NETWORK_FEE_LAMPORTS, ORCA_MAX_TRANSACTIONS, ORCA_MEMO_PROGRAM, ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM,
  ORCA_WHIRLPOOL_PROGRAM, ORCA_WITHDRAW_ALL_BPS, ORCA_WSOL_MINT, type OrcaExpectation,
} from "./orcaContracts";
import {
  ORCA_ATA_PROGRAM, ORCA_COMPUTE_BUDGET_PROGRAM, ORCA_IX, ORCA_REFUSED_IX, ORCA_SYSTEM_PROGRAM, ORCA_TOKEN_CLOSE_ACCOUNT, ORCA_TOKEN_SYNC_NATIVE,
  orcaAddWrapLamports, orcaPlanTokenAccounts, orcaPlanUsesWsol, orcaPositionAddress, orcaTickArrayAddress, orcaWalletTokenAccount,
} from "./orcaInstructions";
import { ORCA_MAX_TICK_INDEX, ORCA_MIN_TICK_INDEX } from "../../wallet/orcaMath";

export const ORCA_VERIFICATION_VERSION = "orca_whirlpool_verification_v1" as const;
const U64_MAX = 18_446_744_073_709_551_615n;
const U128_MAX = (1n << 128n) - 1n;
const DEFAULT_KEY = "11111111111111111111111111111111";

export type OrcaVerifyFailure =
  | "undecodable" | "not_versioned" | "signer_mismatch" | "lookup_table" | "program_not_allowed" | "instruction_not_allowed"
  | "account_mismatch" | "amount_mismatch" | "fee_too_high" | "structure" | "bad_expectation";

export type OrcaVerifyResult =
  | { ok: true; networkFeeLamports: bigint; closes: boolean; rewards: number; creates: number }
  | { ok: false; reason: OrcaVerifyFailure; detail?: string };

const fail = (reason: OrcaVerifyFailure, detail?: string): OrcaVerifyResult => ({ ok: false, reason, ...(detail ? { detail } : {}) });
const at = (ix: LendInstruction, i: number): string | null => ix.accounts[i]?.address ?? null;
const isU64 = (s: unknown): s is string => typeof s === "string" && /^(0|[1-9][0-9]{0,19})$/.test(s) && BigInt(s) <= U64_MAX;
const isU128 = (s: unknown): s is string => typeof s === "string" && /^(0|[1-9][0-9]{0,38})$/.test(s) && BigInt(s) <= U128_MAX;
const isTokenProgram = (p: string) => p === ORCA_TOKEN_PROGRAM || p === ORCA_TOKEN_2022_PROGRAM;

/** Everything the rules re-derive from the expectation; null when a key in it is unusable. */
function derived(e: OrcaExpectation) {
  const w = e.walletPublicKey;
  const positionTokenAccount = orcaWalletTokenAccount(w, e.positionMint, e.positionMintProgram);
  const ownerA = orcaWalletTokenAccount(w, e.tokenA.mint, e.tokenA.program);
  const ownerB = orcaWalletTokenAccount(w, e.tokenB.mint, e.tokenB.program);
  const tickArrayLower = orcaTickArrayAddress(e.whirlpool, e.tickLower, e.tickSpacing);
  const tickArrayUpper = orcaTickArrayAddress(e.whirlpool, e.tickUpper, e.tickSpacing);
  const wsol = orcaWalletTokenAccount(w, ORCA_WSOL_MINT, ORCA_TOKEN_PROGRAM);
  if (positionTokenAccount == null || ownerA == null || ownerB == null || tickArrayLower == null || tickArrayUpper == null || wsol == null) return null;
  return { positionTokenAccount, ownerA, ownerB, tickArrayLower, tickArrayUpper, wsol };
}

/**
 * PURE. The expectation itself makes sense: one action's shape, the position is the program's own account for its
 * mint (so never a bundled one), a real range, known token programs, wrapped SOL only under the classic program, and
 * a partial withdrawal that neither closes nor collects rewards.
 */
export function orcaExpectationProblem(e: OrcaExpectation): string | null {
  if ((e.action === "withdraw") !== (e.withdraw != null) || (e.action === "add") !== (e.add != null)) return "action_shape";
  if (e.withdraw != null && e.add != null) return "action_shape";
  if (!isTokenProgram(e.positionMintProgram) || !isTokenProgram(e.tokenA.program) || !isTokenProgram(e.tokenB.program)) return "token_program";
  if (e.tokenA.mint === e.tokenB.mint) return "tokens";
  for (const t of [e.tokenA, e.tokenB]) if (t.mint === ORCA_WSOL_MINT && t.program !== ORCA_TOKEN_PROGRAM) return "wsol_program";
  if (orcaPositionAddress(e.positionMint) !== e.position) return "position_address";
  if (derived(e) == null) return "keys";
  if (!Number.isInteger(e.tickLower) || !Number.isInteger(e.tickUpper) || e.tickLower >= e.tickUpper || e.tickLower < ORCA_MIN_TICK_INDEX || e.tickUpper > ORCA_MAX_TICK_INDEX) return "range";
  if (!Number.isInteger(e.tickSpacing) || e.tickSpacing <= 0 || e.tickSpacing > 65_535) return "tick_spacing";
  if (!isU128(e.liquidity)) return "liquidity";
  if (e.withdraw) {
    const x = e.withdraw;
    if (!Number.isInteger(x.bps) || x.bps < 1 || x.bps > ORCA_WITHDRAW_ALL_BPS) return "bps";
    if (x.closes !== (x.bps === ORCA_WITHDRAW_ALL_BPS)) return "close_shape";
    if (!isU64(x.minA) || !isU64(x.minB)) return "floors";
    // A partial withdrawal takes liquidity out; only a closing one may meet a position with none left (fees only).
    if (!x.closes && BigInt(e.liquidity) === 0n) return "liquidity";
    if (!x.closes && x.rewards.length > 0) return "rewards_shape";
    if (x.rewards.length > 3) return "rewards_shape";
    const seen = new Set<number>();
    for (const r of x.rewards) {
      if (!Number.isInteger(r.index) || r.index < 0 || r.index > 2 || seen.has(r.index)) return "reward_index";
      seen.add(r.index);
      if (!isTokenProgram(r.program) || r.mint === DEFAULT_KEY || r.vault === DEFAULT_KEY) return "reward";
      if (r.mint === ORCA_WSOL_MINT && r.program !== ORCA_TOKEN_PROGRAM) return "wsol_program";
      if (orcaWalletTokenAccount(e.walletPublicKey, r.mint, r.program) == null) return "reward";
      // One mint, one token program: a reward in a pool token names that token's own program.
      for (const t of [e.tokenA, e.tokenB]) if (t.mint === r.mint && t.program !== r.program) return "reward";
    }
  }
  if (e.add) {
    if (!isU64(e.add.maxA) || !isU64(e.add.maxB)) return "caps";
    if (BigInt(e.liquidity) === 0n) return "liquidity";
    if (BigInt(e.add.maxA) === 0n && BigInt(e.add.maxB) === 0n) return "caps";
  }
  return null;
}

type Kind = "budget" | "create" | "transfer" | "sync" | "decrease" | "increase" | "fees" | "reward" | "close_position" | "unwrap";
type Checked = { ok: true; kind: Kind; index?: number; mint?: string; op?: number } | { ok: false; reason: OrcaVerifyFailure; detail?: string };
const bad = (reason: OrcaVerifyFailure, detail?: string): Checked => ({ ok: false, reason, ...(detail ? { detail } : {}) });

/** The accounts equal these, in order, and there are no more and no fewer. */
function accountsAre(ix: LendInstruction, expected: Array<string | null>): boolean {
  return ix.accounts.length === expected.length && expected.every((a, i) => a != null && at(ix, i) === a);
}

const u64At = (data: Buffer, o: number) => data.readBigUInt64LE(o);
const u128At = (data: Buffer, o: number) => data.readBigUInt64LE(o) + (data.readBigUInt64LE(o + 8) << 64n);

/** PURE. One instruction of an Orca plan. */
function checkInstruction(ix: LendInstruction, e: OrcaExpectation, d: NonNullable<ReturnType<typeof derived>>): Checked {
  const w = e.walletPublicKey;
  if (ix.accounts.some((a) => a.address == null)) return bad("lookup_table");
  // Only the wallet ever signs (the transaction has one required signature; this keeps every instruction honest too).
  if (ix.accounts.some((a) => a.signer && a.address !== w)) return bad("signer_mismatch", "instruction");

  if (ix.programId === ORCA_COMPUTE_BUDGET_PROGRAM) {
    const op = ix.data[0];
    if (op === 2 && ix.data.length === 5 && ix.accounts.length === 0) return { ok: true, kind: "budget", op };
    if (op === 3 && ix.data.length === 9 && ix.accounts.length === 0) return { ok: true, kind: "budget", op };
    return bad("instruction_not_allowed", "compute_budget");
  }

  if (ix.programId === ORCA_ATA_PROGRAM) {
    // create_idempotent only: payer, account, owner, mint, system program, token program — the wallet's own account
    // for one of the plan's tokens, under that token's own program, paid by the wallet.
    if (!(ix.data.length === 1 && ix.data[0] === 1)) return bad("instruction_not_allowed", "ata");
    const mint = at(ix, 3);
    const token = orcaPlanTokenAccounts(e).find((t) => t.mint === mint);
    if (mint == null || token == null) return bad("account_mismatch", "ata_mint");
    if (!accountsAre(ix, [w, orcaWalletTokenAccount(w, token.mint, token.program), w, token.mint, ORCA_SYSTEM_PROGRAM, token.program])) return bad("account_mismatch", "ata");
    if (ix.accounts[0]?.signer !== true) return bad("signer_mismatch", "ata_payer");
    return { ok: true, kind: "create", mint };
  }

  if (ix.programId === ORCA_SYSTEM_PROGRAM) {
    // Only an Add's wrap: the wallet → its own wrapped-SOL account, exactly the SOL side's cap.
    const wrap = orcaAddWrapLamports(e);
    if (wrap <= 0n) return bad("instruction_not_allowed", "system");
    const data = Buffer.from(ix.data);
    if (data.length !== 12 || data.readUInt32LE(0) !== 2) return bad("instruction_not_allowed", "system");
    if (!accountsAre(ix, [w, d.wsol]) || ix.accounts[0]?.signer !== true) return bad("account_mismatch", "wrap");
    if (u64At(data, 4) !== wrap) return bad("amount_mismatch", "wrap");
    return { ok: true, kind: "transfer" };
  }

  if (ix.programId === ORCA_TOKEN_PROGRAM) {
    // Only the wallet's own wrapped-SOL account, and only when wrapped SOL passes through it in this plan.
    if (!orcaPlanUsesWsol(e)) return bad("instruction_not_allowed", "token");
    if (ix.data.length === 1 && ix.data[0] === ORCA_TOKEN_SYNC_NATIVE) {
      if (orcaAddWrapLamports(e) <= 0n) return bad("instruction_not_allowed", "sync");
      if (!accountsAre(ix, [d.wsol])) return bad("account_mismatch", "sync");
      return { ok: true, kind: "sync" };
    }
    if (ix.data.length === 1 && ix.data[0] === ORCA_TOKEN_CLOSE_ACCOUNT) {
      // account, destination (the wallet), owner (the wallet, signing).
      if (!accountsAre(ix, [d.wsol, w, w]) || ix.accounts[2]?.signer !== true) return bad("account_mismatch", "unwrap");
      return { ok: true, kind: "unwrap" };
    }
    return bad("instruction_not_allowed", "token");
  }

  if (ix.programId !== ORCA_WHIRLPOOL_PROGRAM) return bad("program_not_allowed", ix.programId);
  const data = Buffer.from(ix.data);
  if (data.length < 8) return bad("instruction_not_allowed", "whirlpool:short");
  const code = data.subarray(0, 8).toString("hex");

  const liquidityAccounts = [
    e.whirlpool, e.tokenA.program, e.tokenB.program, ORCA_MEMO_PROGRAM, w, e.position, d.positionTokenAccount,
    e.tokenA.mint, e.tokenB.mint, d.ownerA, d.ownerB, e.vaultA, e.vaultB, d.tickArrayLower, d.tickArrayUpper,
  ];

  if (code === ORCA_IX.decreaseLiquidityV2) {
    if (e.withdraw == null) return bad("instruction_not_allowed", "decrease_not_expected");
    // Exactly the fixed accounts: anything after them would be transfer-hook accounts, which a plan never carries.
    if (!accountsAre(ix, liquidityAccounts)) return bad("account_mismatch", "decrease");
    if (ix.accounts[4]?.signer !== true) return bad("signer_mismatch", "decrease_authority");
    // 8 + u128 + u64 + u64 + one byte: remaining_accounts_info = None.
    if (data.length !== 41 || data[40] !== 0) return bad("instruction_not_allowed", "remaining_accounts");
    if (u128At(data, 8).toString() !== e.liquidity || BigInt(e.liquidity) === 0n) return bad("amount_mismatch", "decrease_liquidity");
    if (u64At(data, 24).toString() !== e.withdraw.minA || u64At(data, 32).toString() !== e.withdraw.minB) return bad("amount_mismatch", "floors");
    return { ok: true, kind: "decrease" };
  }

  if (code === ORCA_IX.increaseLiquidityV2) {
    if (e.add == null) return bad("instruction_not_allowed", "increase_not_expected");
    if (!accountsAre(ix, liquidityAccounts)) return bad("account_mismatch", "increase");
    if (ix.accounts[4]?.signer !== true) return bad("signer_mismatch", "increase_authority");
    if (data.length !== 41 || data[40] !== 0) return bad("instruction_not_allowed", "remaining_accounts");
    if (u128At(data, 8).toString() !== e.liquidity) return bad("amount_mismatch", "increase_liquidity");
    if (u64At(data, 24).toString() !== e.add.maxA || u64At(data, 32).toString() !== e.add.maxB) return bad("amount_mismatch", "caps");
    return { ok: true, kind: "increase" };
  }

  if (code === ORCA_IX.collectFeesV2) {
    if (e.withdraw == null) return bad("instruction_not_allowed", "fees_not_expected");
    if (!accountsAre(ix, [e.whirlpool, w, e.position, d.positionTokenAccount, e.tokenA.mint, e.tokenB.mint, d.ownerA, e.vaultA, d.ownerB, e.vaultB, e.tokenA.program, e.tokenB.program, ORCA_MEMO_PROGRAM])) {
      return bad("account_mismatch", "fees");
    }
    if (ix.accounts[1]?.signer !== true) return bad("signer_mismatch", "fees_authority");
    if (data.length !== 9 || data[8] !== 0) return bad("instruction_not_allowed", "remaining_accounts");
    return { ok: true, kind: "fees" };
  }

  if (code === ORCA_IX.collectRewardV2) {
    if (e.withdraw == null || !e.withdraw.closes) return bad("instruction_not_allowed", "reward_not_expected");
    if (data.length !== 10 || data[9] !== 0) return bad("instruction_not_allowed", "remaining_accounts");
    const index = data[8];
    const r = e.withdraw.rewards.find((x) => x.index === index);
    if (r == null) return bad("instruction_not_allowed", "reward_not_expected");
    if (!accountsAre(ix, [e.whirlpool, w, e.position, d.positionTokenAccount, orcaWalletTokenAccount(w, r.mint, r.program), r.mint, r.vault, r.program, ORCA_MEMO_PROGRAM])) {
      return bad("account_mismatch", "reward");
    }
    if (ix.accounts[1]?.signer !== true) return bad("signer_mismatch", "reward_authority");
    return { ok: true, kind: "reward", index };
  }

  if (code === ORCA_IX.closePosition || code === ORCA_IX.closePositionWithTokenExtensions) {
    // A PARTIAL WITHDRAWAL NEVER CLOSES; an Add never does.
    if (e.withdraw == null || !e.withdraw.closes) return bad("instruction_not_allowed", "close_not_expected");
    // The close that matches the position NFT's own token program, and no other.
    const expected = e.positionMintProgram === ORCA_TOKEN_2022_PROGRAM ? ORCA_IX.closePositionWithTokenExtensions : ORCA_IX.closePosition;
    if (code !== expected) return bad("instruction_not_allowed", "close_kind");
    if (data.length !== 8) return bad("instruction_not_allowed", "close_data");
    // authority (the wallet, signing), receiver (the wallet), position, its mint, its token account, its token program.
    if (!accountsAre(ix, [w, w, e.position, e.positionMint, d.positionTokenAccount, e.positionMintProgram])) return bad("account_mismatch", "close_position");
    if (ix.accounts[0]?.signer !== true) return bad("signer_mismatch", "close_authority");
    return { ok: true, kind: "close_position" };
  }

  return bad("instruction_not_allowed", `whirlpool:${ORCA_REFUSED_IX[code] ?? code}`);
}

/** PURE. One transaction's instructions (already decoded), against the expectation — the whole plan, in order. */
export function verifyOrcaInstructions(instructions: LendInstruction[], e: OrcaExpectation): OrcaVerifyResult {
  const problem = orcaExpectationProblem(e);
  if (problem) return fail("bad_expectation", problem);
  const d = derived(e);
  if (d == null) return fail("bad_expectation", "keys");
  // The order the steps must come in.
  const stage: Record<Kind, number> = { budget: 0, create: 1, transfer: 2, sync: 3, decrease: 4, increase: 4, fees: 5, reward: 6, close_position: 7, unwrap: 8 };
  let last = 0;
  const count: Record<Kind, number> = { budget: 0, create: 0, transfer: 0, sync: 0, decrease: 0, increase: 0, fees: 0, reward: 0, close_position: 0, unwrap: 0 };
  const budgetOps = new Set<number>();
  const created = new Set<string>();
  const rewarded = new Set<number>();
  for (const ix of instructions) {
    const r = checkInstruction(ix, e, d);
    if (!r.ok) return fail(r.reason, r.detail);
    if (stage[r.kind] < last) return fail("structure", `order:${r.kind}`);
    last = stage[r.kind];
    count[r.kind] += 1;
    if (r.kind === "budget") {
      if (budgetOps.has(r.op as number)) return fail("structure", "compute_budget_twice");
      budgetOps.add(r.op as number);
    }
    if (r.kind === "create") {
      if (created.has(r.mint as string)) return fail("structure", "create_twice");
      created.add(r.mint as string);
    }
    if (r.kind === "reward") {
      if (rewarded.has(r.index as number)) return fail("structure", "reward_twice");
      rewarded.add(r.index as number);
    }
  }
  const wrap = orcaAddWrapLamports(e);
  if (e.withdraw) {
    if (count.decrease !== (BigInt(e.liquidity) > 0n ? 1 : 0)) return fail("structure", "decrease_count");
    if (count.fees !== 1) return fail("structure", "fees_count");
    if (rewarded.size !== e.withdraw.rewards.length) return fail("structure", "reward_count");
    if (count.close_position !== (e.withdraw.closes ? 1 : 0)) return fail("structure", "close_count");
    if (count.increase !== 0 || count.transfer !== 0 || count.sync !== 0) return fail("structure", "withdraw_only");
  } else {
    if (count.increase !== 1) return fail("structure", "increase_count");
    if (count.decrease !== 0 || count.fees !== 0 || count.reward !== 0 || count.close_position !== 0) return fail("structure", "add_only");
    // The SOL side is wrapped exactly once: one transfer, then one sync.
    if (count.transfer !== (wrap > 0n ? 1 : 0) || count.sync !== (wrap > 0n ? 1 : 0)) return fail("structure", "wrap");
  }
  // Wrapped SOL that passed through the wallet's own account is unwrapped back to the wallet, exactly once, last.
  if (count.unwrap !== (orcaPlanUsesWsol(e) ? 1 : 0)) return fail("structure", "unwrap");
  // A token account the plan pays into or out of exists by then: the pool's two tokens and each reward are created.
  for (const t of orcaPlanTokenAccounts(e)) if (!created.has(t.mint)) return fail("structure", "create_missing");
  // The fee is read from the plan's own compute-budget instructions, so the unit limit must be stated: a price with
  // no limit would be a fee this check cannot see.
  if (!budgetOps.has(2)) return fail("structure", "compute_limit_missing");
  const fee = kaminoLendNetworkFeeLamports(instructions);
  if (fee == null || fee > ORCA_MAX_NETWORK_FEE_LAMPORTS) return fail("fee_too_high");
  return { ok: true, networkFeeLamports: fee, closes: count.close_position === 1, rewards: rewarded.size, creates: created.size };
}

/** PURE. The whole plan: exactly one v0 transaction, one signature (the wallet's, which pays), no lookup tables. */
export function verifyOrcaPlan(transactionsBase64: string[], e: OrcaExpectation): OrcaVerifyResult {
  if (transactionsBase64.length !== ORCA_MAX_TRANSACTIONS) return fail("structure", "transaction_count");
  const decoded = decodeKaminoLendTransaction(transactionsBase64[0]);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== e.walletPublicKey) return fail("signer_mismatch");
  if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table");
  return verifyOrcaInstructions(decoded.instructions, e);
}
