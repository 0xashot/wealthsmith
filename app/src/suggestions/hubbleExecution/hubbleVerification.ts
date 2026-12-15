/**
 * hubbleVerification — the rule set a Hubble exit plan must pass, on its transaction BYTES (2026-12-15).
 *
 * Runs on the server before a plan is offered and in the browser before the wallet is asked. PURE: no RPC — every
 * address it needs is in the expectation, which the server read from the chain.
 *
 * WHAT A PLAN MAY CONTAIN — and nothing else:
 *   - Compute budget (unit limit / price). The plan's network fee is capped.
 *   - Creating the WALLET's own associated token account (create or create_idempotent, paid by the wallet), only for
 *     USDH (repay with a conversion), the wrapped-SOL account (SOL collateral) and the collateral tokens withdrawn.
 *   - Token: only SyncNative and CloseAccount on the wallet's own wrapped-SOL account (close back to the wallet,
 *     signed by the wallet), and only when SOL collateral is withdrawn — the close after every withdraw.
 *   - Hubble's borrowing program, only:
 *       psm_mint            when the expectation has a conversion: exactly its USDC amount, from the wallet's own USDC
 *                           account to its own USDH account, the PSM reserve the program's own PDA ["PSM", USDC];
 *                           never more USDC than the repay at a 1% fee (HUBBLE_MAX_PSM_FEE_BPS), whatever fee is stated.
 *       repay_loan          repay / close: exactly the expected amount, THIS loan, its market, the wallet's own USDH.
 *       withdraw_collateral withdraw / close: each expected token exactly once, its whole amount, from its own vault
 *                           to the wallet's own token account.
 *     Every account of every Hubble instruction is the expectation's, in the IDL's order, and nothing more.
 * One transaction, one signature — the wallet's, which also pays. No address lookup tables (every account is checkable).
 * Order: the conversion, then the repay, then the withdrawals, then the unwrap.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import { HUBBLE_MAX_NETWORK_FEE_LAMPORTS, HUBBLE_MAX_TRANSACTIONS, HUBBLE_PROGRAM_ID, USDC_MINT, USDH_MINT, WSOL_MINT, type HubbleExpectation } from "./hubbleContracts";
import {
  ATA_PROGRAM, COMPUTE_BUDGET_PROGRAM, HUBBLE_IX, SYSTEM_PROGRAM, TOKEN_CLOSE_ACCOUNT, TOKEN_PROGRAM, TOKEN_SYNC_NATIVE,
  hubblePsmReserveAddress, hubbleWalletTokenAccount,
} from "./hubbleInstructions";
import { HUBBLE_MAX_PSM_FEE_BPS, hubblePsmUsdcInRaw } from "./hubbleAmounts";

export const HUBBLE_VERIFICATION_VERSION = "hubble_exit_verification_v1" as const;
const SYSVAR_RENT = "SysvarRent111111111111111111111111111111111";
const U64_MAX = 18_446_744_073_709_551_615n;

export type HubbleVerifyFailure =
  | "undecodable" | "not_versioned" | "signer_mismatch" | "lookup_table" | "program_not_allowed" | "instruction_not_allowed"
  | "account_mismatch" | "amount_mismatch" | "fee_too_high" | "structure" | "bad_expectation";

export type HubbleVerifyResult =
  | { ok: true; networkFeeLamports: bigint; repays: number; withdraws: number; conversions: number }
  | { ok: false; reason: HubbleVerifyFailure; detail?: string };

const fail = (reason: HubbleVerifyFailure, detail?: string): HubbleVerifyResult => ({ ok: false, reason, ...(detail ? { detail } : {}) });
const at = (ix: LendInstruction, i: number): string | null => ix.accounts[i]?.address ?? null;
const isRawAmount = (s: unknown): s is string => typeof s === "string" && /^[0-9]{1,20}$/.test(s) && BigInt(s) > 0n && BigInt(s) <= U64_MAX;

/** PURE. The expectation itself makes sense: the actions' shapes, the fixed mints, the PSM reserve's own address. */
export function hubbleExpectationProblem(e: HubbleExpectation): string | null {
  const repays = e.action === "repay" || e.action === "close";
  const withdraws = e.action === "withdraw" || e.action === "close";
  if (repays !== (e.repayRaw != null)) return "repay_shape";
  if (e.repayRaw != null && !isRawAmount(e.repayRaw)) return "repay_amount";
  if (withdraws !== (e.collateral.length > 0)) return "collateral_shape";
  if (!repays && e.psm != null) return "psm_shape";
  const seen = new Set<number>();
  for (const c of e.collateral) {
    if (!Number.isInteger(c.index) || c.index < 0 || c.index > 255 || seen.has(c.index)) return "collateral_index";
    seen.add(c.index);
    if (!isRawAmount(c.raw)) return "collateral_amount";
    if (c.mint === USDH_MINT || c.mint === USDC_MINT) return "collateral_mint";
  }
  if (new Set(e.collateral.map((c) => c.mint)).size !== e.collateral.length) return "collateral_mint";
  if (e.psm) {
    if (!isRawAmount(e.psm.amountRaw) || !/^[0-9]{1,20}$/.test(e.psm.feeRaw) || e.repayRaw == null) return "psm_amount";
    // The conversion never buys more USDH than the repay needs (the fee is part of the USDC in, never more than it).
    if (BigInt(e.psm.feeRaw) > BigInt(e.psm.amountRaw) || BigInt(e.psm.amountRaw) - BigInt(e.psm.feeRaw) > BigInt(e.repayRaw)) return "psm_amount";
    // …and bounded on its own, whatever fee the server reports (feeRaw is display only): never more USDC than the
    // whole repay would take at the highest fee a plan may pay (review finding 1, 2026-12-15).
    const bound = hubblePsmUsdcInRaw(BigInt(e.repayRaw), HUBBLE_MAX_PSM_FEE_BPS);
    if (bound == null || BigInt(e.psm.amountRaw) > bound.usdcInRaw) return "psm_amount";
    if (e.psm.reserve !== hubblePsmReserveAddress()) return "psm_reserve";
  }
  if (hubbleWalletTokenAccount(e.walletPublicKey, USDH_MINT) == null) return "wallet";
  return null;
}

type Kind = "other" | "create" | "sync" | "close" | "psm" | "repay" | "withdraw";
type Checked = { ok: true; kind: Kind; index?: number; mint?: string } | { ok: false; reason: HubbleVerifyFailure; detail?: string };
const bad = (reason: HubbleVerifyFailure, detail?: string): Checked => ({ ok: false, reason, ...(detail ? { detail } : {}) });

/** The accounts equal these, in order, and there are no more and no fewer. */
function accountsAre(ix: LendInstruction, expected: Array<string | null>): boolean {
  return ix.accounts.length === expected.length && expected.every((a, i) => a != null && at(ix, i) === a);
}

/** PURE. One instruction of a Hubble exit plan. */
function checkInstruction(ix: LendInstruction, e: HubbleExpectation): Checked {
  const w = e.walletPublicKey;
  if (ix.accounts.some((a) => a.address == null)) return bad("lookup_table");
  // Only the wallet ever signs (the transaction has one required signature; this keeps every instruction honest too).
  if (ix.accounts.some((a) => a.signer && a.address !== w)) return bad("signer_mismatch", "instruction");

  if (ix.programId === COMPUTE_BUDGET_PROGRAM) {
    const op = ix.data[0];
    if (op === 2 && ix.data.length === 5 && ix.accounts.length === 0) return { ok: true, kind: "other" };
    if (op === 3 && ix.data.length === 9 && ix.accounts.length === 0) return { ok: true, kind: "other" };
    return bad("instruction_not_allowed", "compute_budget");
  }

  if (ix.programId === ATA_PROGRAM) {
    // create (no data, and the old form names the rent sysvar last) or create_idempotent ([1]):
    // payer, account, owner, mint, system program, token program — the wallet's own account, paid by the wallet.
    const legacy = ix.data.length === 0;
    if (!(legacy || (ix.data.length === 1 && ix.data[0] === 1))) return bad("instruction_not_allowed", "ata");
    const n = ix.accounts.length;
    if (!(n === 6 || (legacy && n === 7 && at(ix, 6) === SYSVAR_RENT))) return bad("account_mismatch", "ata_accounts");
    const mint = at(ix, 3);
    if (mint == null || at(ix, 0) !== w || at(ix, 2) !== w || at(ix, 4) !== SYSTEM_PROGRAM || at(ix, 5) !== TOKEN_PROGRAM) return bad("account_mismatch", "ata");
    if (at(ix, 1) !== hubbleWalletTokenAccount(w, mint)) return bad("account_mismatch", "ata_owner");
    const allowed = (mint === USDH_MINT && e.repayRaw != null) || (mint === USDC_MINT && e.psm != null)
      || e.collateral.some((c) => c.mint === mint);
    if (!allowed) return bad("account_mismatch", "ata_mint");
    return { ok: true, kind: "create", mint };
  }

  if (ix.programId === TOKEN_PROGRAM) {
    // Only the wallet's own wrapped-SOL account, and only when SOL comes out of the loan.
    const wsol = hubbleWalletTokenAccount(w, WSOL_MINT);
    if (!e.collateral.some((c) => c.mint === WSOL_MINT)) return bad("instruction_not_allowed", "token");
    if (ix.data.length === 1 && ix.data[0] === TOKEN_SYNC_NATIVE) {
      if (!accountsAre(ix, [wsol])) return bad("account_mismatch", "sync");
      return { ok: true, kind: "sync" };
    }
    if (ix.data.length === 1 && ix.data[0] === TOKEN_CLOSE_ACCOUNT) {
      // account, destination (the wallet), owner (the wallet, signing).
      if (!accountsAre(ix, [wsol, w, w]) || ix.accounts[2]?.signer !== true) return bad("account_mismatch", "unwrap");
      return { ok: true, kind: "close" };
    }
    return bad("instruction_not_allowed", "token");
  }

  if (ix.programId !== HUBBLE_PROGRAM_ID) return bad("program_not_allowed", ix.programId);
  const code = Buffer.from(ix.data.subarray(0, 8)).toString("hex");
  const data = Buffer.from(ix.data);
  const usdhAta = hubbleWalletTokenAccount(w, USDH_MINT);

  if (code === HUBBLE_IX.psmMint) {
    const p = e.psm;
    if (p == null) return bad("instruction_not_allowed", "psm_not_expected");
    if (!accountsAre(ix, [w, p.market, p.globalConfig, p.reserve, p.vault, usdhAta, USDH_MINT, p.usdhMintAuthority, p.treasuryVaultOtherStable, hubbleWalletTokenAccount(w, USDC_MINT), USDC_MINT, TOKEN_PROGRAM])) {
      return bad("account_mismatch", "psm");
    }
    if (ix.accounts[0]?.signer !== true) return bad("signer_mismatch", "psm_owner");
    if (data.length !== 16 || data.readBigUInt64LE(8).toString() !== p.amountRaw) return bad("amount_mismatch", "psm");
    return { ok: true, kind: "psm" };
  }

  if (code === HUBBLE_IX.repayLoan) {
    if (e.repayRaw == null) return bad("instruction_not_allowed", "repay_not_expected");
    if (!accountsAre(ix, [w, e.market, e.globalConfig, e.borrowingVaults, e.metadata, USDH_MINT, e.stablecoinMintAuthority, usdhAta, e.burningVault, e.burningVaultAuthority, TOKEN_PROGRAM])) {
      return bad("account_mismatch", "repay");
    }
    if (ix.accounts[0]?.signer !== true) return bad("signer_mismatch", "repay_owner");
    if (data.length !== 16 || data.readBigUInt64LE(8).toString() !== e.repayRaw) return bad("amount_mismatch", "repay");
    return { ok: true, kind: "repay" };
  }

  if (code === HUBBLE_IX.withdrawCollateral) {
    if (data.length !== 17) return bad("amount_mismatch", "withdraw_data");
    const index = data[16];
    const c = e.collateral.find((x) => x.index === index);
    if (c == null) return bad("instruction_not_allowed", "withdraw_not_expected");
    if (!accountsAre(ix, [w, e.market, e.globalConfig, e.borrowingVaults, e.metadata, c.vault, e.collateralVaultsAuthority, hubbleWalletTokenAccount(w, c.mint), e.scopePrices, SYSTEM_PROGRAM, TOKEN_PROGRAM])) {
      return bad("account_mismatch", "withdraw");
    }
    if (ix.accounts[0]?.signer !== true) return bad("signer_mismatch", "withdraw_owner");
    if (data.readBigUInt64LE(8).toString() !== c.raw) return bad("amount_mismatch", "withdraw");
    return { ok: true, kind: "withdraw", index };
  }

  return bad("instruction_not_allowed", `hubble:${code}`);
}

/** PURE. One transaction's instructions (already decoded), against the expectation — the whole plan, in order. */
export function verifyHubbleInstructions(instructions: LendInstruction[], e: HubbleExpectation): HubbleVerifyResult {
  const problem = hubbleExpectationProblem(e);
  if (problem) return fail("bad_expectation", problem);
  // The order the steps must come in: creates / sync first, then psm, repay, withdraws, close.
  const stage: Record<Kind, number> = { other: 0, create: 0, sync: 1, psm: 2, repay: 3, withdraw: 4, close: 5 };
  let last = 0;
  let conversions = 0, repays = 0, closes = 0, syncs = 0;
  const withdrawn = new Set<number>();
  for (const ix of instructions) {
    const r = checkInstruction(ix, e);
    if (!r.ok) return fail(r.reason, r.detail);
    if (r.kind !== "other") {
      if (stage[r.kind] < last) return fail("structure", `order:${r.kind}`);
      last = stage[r.kind];
    }
    if (r.kind === "psm") conversions += 1;
    if (r.kind === "repay") repays += 1;
    if (r.kind === "sync") syncs += 1;
    if (r.kind === "close") closes += 1;
    if (r.kind === "withdraw") {
      if (withdrawn.has(r.index as number)) return fail("structure", "withdraw_twice");
      withdrawn.add(r.index as number);
    }
  }
  if (conversions !== (e.psm ? 1 : 0)) return fail("structure", "conversion_count");
  if (repays !== (e.repayRaw != null ? 1 : 0)) return fail("structure", "repay_count");
  if (withdrawn.size !== e.collateral.length) return fail("structure", "withdraw_count");
  const sol = e.collateral.some((c) => c.mint === WSOL_MINT);
  // SOL collateral arrives as wrapped SOL and is unwrapped back to the wallet in the same transaction, exactly once.
  if (closes !== (sol ? 1 : 0) || syncs > 1) return fail("structure", "unwrap");
  const fee = kaminoLendNetworkFeeLamports(instructions) ?? 5_000n;
  if (fee > HUBBLE_MAX_NETWORK_FEE_LAMPORTS) return fail("fee_too_high");
  return { ok: true, networkFeeLamports: fee, repays, withdraws: withdrawn.size, conversions };
}

/** PURE. The whole plan: exactly one v0 transaction, one signature (the wallet's, which pays), no lookup tables. */
export function verifyHubblePlan(transactionsBase64: string[], e: HubbleExpectation): HubbleVerifyResult {
  if (transactionsBase64.length !== HUBBLE_MAX_TRANSACTIONS) return fail("structure", "transaction_count");
  const decoded = decodeKaminoLendTransaction(transactionsBase64[0]);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== e.walletPublicKey) return fail("signer_mismatch");
  if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table");
  return verifyHubbleInstructions(decoded.instructions, e);
}
