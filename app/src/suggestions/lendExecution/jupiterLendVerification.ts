/**
 * jupiterLendVerification — the rule set a Jupiter Lend (Earn) USDC deposit / withdraw transaction must pass
 * before it is offered to a wallet. PURE: no network, no RPC. It runs on the server before a plan is offered
 * and in the browser before the wallet is asked to sign, on the same bytes.
 *
 * Jupiter Lend's Earn deposit and withdraw are ONE instruction each, and for the USDC market every account in
 * it is either the wallet's own (the wallet, its USDC account, its jlUSDC account) or a fixed protocol account.
 * So the rule is simple and total: the instruction must be EXACTLY the one known instruction for this wallet —
 * same program, same kind, same amount, the same accounts in the same positions — and nothing else may be in
 * the transaction except a compute budget and "create my own token account if missing".
 *
 * WHAT IS ESTABLISHED
 *   • one signature, the wallet's, which also pays the fee; no lookup table (every account is readable here);
 *   • programs: Compute Budget, Associated Token, Jupiter Lend — nothing else;
 *   • exactly one Jupiter Lend instruction: a deposit or a withdrawal as asked, of the USDC amount asked
 *     (a withdrawal of everything carries the program's own sentinel, u64::MAX), with the pinned accounts.
 *
 * WHAT IS NOT ESTABLISHED HERE: what the transaction does when it runs — USDC moved, jlUSDC received or
 * burned, SOL spent. That is the simulation's job (jupiterLendPlanVerification, server side).
 *
 * The protocol accounts were read from Jupiter's own API and from a jup.ag deposit on 2026-12-09 and agree
 * with the on-chain identity in wallet/jupiterLendExistingPosition.ts (a test holds the two together; this file
 * does not import it, because a host app that reads wallets on its server does not carry that module). If Jupiter ever changes one, plans
 * stop being offered (fail closed) until this file is updated — wealthsmith-port/tools/juplend-drift.mts reports the difference.
 */
import { associatedTokenAddress } from "../swapExecution/executionVerification";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT,
  KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE,
  KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES,
  LEND_WITHDRAW_ALL,
  U64_MAX,
  decodeKaminoLendTransaction,
  type LendActionKind,
  type LendInstruction,
} from "./kaminoLendVerification";

export const JUPITER_LEND_VERIFICATION_VERSION = "jupiter_lend_verification_1.0.0" as const;

export const JUPITER_LEND_PROGRAM_ID = "jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9" as const;
export const SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as const;
/** The Portfolio row this lane belongs to (the wallet read's candidate id for a Jupiter Lend USDC position). */
export const JUPITER_LEND_ROW_CANDIDATE_ID = "jupiter_lend_usdc" as const;
export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111" as const;

/** The USDC market's fixed accounts, by the names Jupiter's program gives them. Observed 2026-12-09. */
export const JUPITER_LEND_USDC_ACCOUNTS = {
  mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  fTokenMint: "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D",
  lendingAdmin: "5nmGjA4s7ATzpBQXC5RNceRpaJ7pYw2wKsNBWyuSAZV6",
  lending: "2vVYHYM8VYnvZqQWpTJSj8o8DBf1wM8pVs3bsTgYZiqJ",
  supplyTokenReservesLiquidity: "94vK29npVbyRHXH63rRcTiSr26SFhrQTzbpNJuhQEDu",
  lendingSupplyPositionOnLiquidity: "Hf9gtkM4dpVBahVSzEXSVCAPpKzBsBcns3s8As3z77oF",
  rateModel: "5pjzT5dFTsXcwixoab1QDLvZQvpYJxJeBphkyfHGn688",
  vault: "BmkUoKMFYBxNSzWXyUjyMJjMAaVz4d8ZnxwwmhDCUXFB",
  claimAccount: "HN1r4VfkDn53xQQfeGDYrNuDKFdemAhZsHYRwBrFhsW",
  liquidity: "7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z",
  liquidityProgram: "jupeiUmn818Jg1ekPURTpr4mFo29p46vygyykFJ3wZC",
  rewardsRateModel: "5xSPBiD3TibamAnwHDhZABdB4z4F9dcj5PnbteroBTTd",
  observedAt: "2026-12-09",
} as const;

/** Instruction kinds, by 8-byte discriminator (hex): sha256("global:deposit") / ("global:withdraw"), first 8 bytes. */
export const JUPITER_LEND_INSTRUCTION = {
  /** discriminator + u64 USDC amount. */
  deposit: "f223c68952e1f2b6",
  /** discriminator + u64 USDC amount; u64::MAX = the whole position. */
  withdraw: "b712469c946da122",
} as const;

export interface JupiterLendAccountMeta {
  address: string;
  signer: boolean;
  writable: boolean;
}

/** The wallet's two token accounts this lane touches. null for a wallet address that is not one. */
export function jupiterLendWalletAccounts(walletBase58: string): { usdcAccount: string; shareAccount: string } | null {
  const usdcAccount = associatedTokenAddress(walletBase58, JUPITER_LEND_USDC_ACCOUNTS.mint);
  const shareAccount = associatedTokenAddress(walletBase58, JUPITER_LEND_USDC_ACCOUNTS.fTokenMint);
  return usdcAccount == null || shareAccount == null ? null : { usdcAccount, shareAccount };
}

/**
 * THE instruction's account list for a wallet — the one the server builds from and the one this rule set
 * requires. Order and writability are the program's own (Jupiter's Earn CPI reference and its API agree).
 */
export function jupiterLendInstructionAccounts(kind: LendActionKind, walletBase58: string): JupiterLendAccountMeta[] | null {
  const own = jupiterLendWalletAccounts(walletBase58);
  if (own == null) return null;
  const A = JUPITER_LEND_USDC_ACCOUNTS;
  const w = (address: string): JupiterLendAccountMeta => ({ address, signer: false, writable: true });
  const r = (address: string): JupiterLendAccountMeta => ({ address, signer: false, writable: false });
  const signer: JupiterLendAccountMeta = { address: walletBase58, signer: true, writable: true };
  const tail = [r(A.liquidityProgram), r(A.rewardsRateModel), r(SPL_TOKEN_PROGRAM_ID), r(ASSOCIATED_TOKEN_PROGRAM_ID), r(SYSTEM_PROGRAM_ID)];
  if (kind === "deposit") {
    return [
      signer, w(own.usdcAccount), w(own.shareAccount), r(A.mint), r(A.lendingAdmin), w(A.lending), w(A.fTokenMint),
      w(A.supplyTokenReservesLiquidity), w(A.lendingSupplyPositionOnLiquidity), r(A.rateModel), w(A.vault), w(A.liquidity), ...tail,
    ];
  }
  return [
    signer, w(own.shareAccount), w(own.usdcAccount), r(A.lendingAdmin), w(A.lending), r(A.mint), w(A.fTokenMint),
    w(A.supplyTokenReservesLiquidity), w(A.lendingSupplyPositionOnLiquidity), r(A.rateModel), w(A.vault), w(A.claimAccount), w(A.liquidity), ...tail,
  ];
}

/** The instruction's 16 bytes: discriminator, then the amount (u64, little-endian). */
export function jupiterLendInstructionData(kind: LendActionKind, amount: bigint): Uint8Array | null {
  if (amount <= 0n || amount > U64_MAX) return null;
  const out = new Uint8Array(16);
  const disc = JUPITER_LEND_INSTRUCTION[kind];
  for (let i = 0; i < 8; i++) out[i] = parseInt(disc.slice(i * 2, i * 2 + 2), 16);
  let v = amount;
  for (let i = 0; i < 8; i++) { out[8 + i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

export interface JupiterLendExpectation {
  kind: LendActionKind;
  walletPublicKey: string;
  /** USDC, raw (6 decimals). For a withdrawal of the whole position: LEND_WITHDRAW_ALL. */
  amountRaw: string;
}

export type JupiterLendStructuralFailure =
  | "undecodable"
  | "not_versioned"
  | "lookup_table_present"
  | "signer_mismatch"
  | "program_not_allowed"
  | "compute_budget_not_recognized"
  | "compute_budget_too_high"
  | "token_account_setup_mismatch"
  | "instruction_not_allowed"
  | "instruction_malformed"
  | "account_mismatch"
  | "action_count"
  | "amount_mismatch";

export type JupiterLendStructuralResult =
  | { ok: true; /** How many "create my token account if missing" steps the transaction carries. */ tokenAccountSetups: number }
  | { ok: false; reason: JupiterLendStructuralFailure; detail: string | null };

const fail = (reason: JupiterLendStructuralFailure, detail: string | null = null): JupiterLendStructuralResult => ({ ok: false, reason, detail });
const hex = (bytes: Uint8Array, from = 0, to = bytes.length): string =>
  Array.from(bytes.slice(from, to)).map((b) => b.toString(16).padStart(2, "0")).join("");
function u64le(bytes: Uint8Array, offset: number): bigint | null {
  if (bytes.length < offset + 8) return null;
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(bytes[offset + i]);
  return v;
}
function u32le(bytes: Uint8Array, offset: number): number | null {
  if (bytes.length < offset + 4) return null;
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

/** The rule set, on a normalized instruction list. */
export function verifyJupiterLendInstructions(instructions: LendInstruction[], expectation: JupiterLendExpectation): JupiterLendStructuralResult {
  const wallet = expectation.walletPublicKey;
  const withdrawAll = expectation.kind === "withdraw" && expectation.amountRaw === LEND_WITHDRAW_ALL;
  if (!withdrawAll && !/^[1-9][0-9]*$/.test(expectation.amountRaw)) return fail("amount_mismatch", "expected_amount_invalid");
  const expectedAmount = withdrawAll ? U64_MAX : BigInt(expectation.amountRaw);
  // A stated amount can never be the sentinel.
  if (!withdrawAll && expectedAmount >= U64_MAX) return fail("amount_mismatch", "expected_amount_invalid");
  const own = jupiterLendWalletAccounts(wallet);
  const expectedAccounts = jupiterLendInstructionAccounts(expectation.kind, wallet);
  if (own == null || expectedAccounts == null) return fail("signer_mismatch", "wallet_invalid");

  // No instruction may be signed by anyone but the wallet, and every account must be readable here.
  for (const ix of instructions) {
    for (const account of ix.accounts) {
      if (account.address == null) return fail("lookup_table_present", "unresolved_account");
      if (account.signer && account.address !== wallet) return fail("signer_mismatch", "foreign_signer");
    }
  }

  let unitLimitSeen = false;
  let unitPriceSeen = false;
  let loadedDataLimitSeen = false;
  let actions = 0;
  const created = new Set<string>();

  for (const ix of instructions) {
    if (ix.programId === COMPUTE_BUDGET_PROGRAM_ID) {
      const tag = ix.data[0];
      if (tag === 2 && ix.data.length === 5 && !unitLimitSeen) {
        unitLimitSeen = true;
        if ((u32le(ix.data, 1) ?? Infinity) > KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT) return fail("compute_budget_too_high", "unit_limit");
      } else if (tag === 3 && ix.data.length === 9 && !unitPriceSeen) {
        unitPriceSeen = true;
        if ((u64le(ix.data, 1) ?? BigInt(Number.MAX_SAFE_INTEGER)) > BigInt(KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE)) return fail("compute_budget_too_high", "unit_price");
      } else if (tag === 4 && ix.data.length === 5 && !loadedDataLimitSeen) {
        loadedDataLimitSeen = true;
        const bytes = u32le(ix.data, 1) ?? 0;
        if (!(bytes > 0) || bytes > KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES) return fail("compute_budget_too_high", "loaded_data_limit");
      } else {
        return fail("compute_budget_not_recognized", String(tag));
      }
      continue;
    }

    if (ix.programId === ASSOCIATED_TOKEN_PROGRAM_ID) {
      // Only "create if missing" (tag 1), only one of the wallet's own two accounts, paid for and owned by the wallet.
      const a = (i: number) => ix.accounts[i]?.address;
      const target = a(1) === own.shareAccount && a(3) === JUPITER_LEND_USDC_ACCOUNTS.fTokenMint ? "share"
        : a(1) === own.usdcAccount && a(3) === JUPITER_LEND_USDC_ACCOUNTS.mint ? "usdc" : null;
      const ok = ix.data.length === 1 && ix.data[0] === 1 && ix.accounts.length === 6 && target != null &&
        a(0) === wallet && a(2) === wallet && a(4) === SYSTEM_PROGRAM_ID && a(5) === SPL_TOKEN_PROGRAM_ID && !created.has(target);
      if (!ok || target == null) return fail("token_account_setup_mismatch");
      created.add(target);
      continue;
    }

    if (ix.programId !== JUPITER_LEND_PROGRAM_ID) return fail("program_not_allowed", ix.programId);

    // Jupiter Lend: the one instruction.
    if (ix.data.length !== 16) return fail("instruction_malformed", String(ix.data.length));
    const kind = hex(ix.data, 0, 8);
    const thisKind: LendActionKind | null = kind === JUPITER_LEND_INSTRUCTION.deposit ? "deposit" : kind === JUPITER_LEND_INSTRUCTION.withdraw ? "withdraw" : null;
    if (thisKind == null || thisKind !== expectation.kind) return fail("instruction_not_allowed", thisKind ?? kind);
    actions += 1;
    if (ix.accounts.length !== expectedAccounts.length) return fail("account_mismatch", `count_${ix.accounts.length}`);
    for (let i = 0; i < expectedAccounts.length; i++) {
      if (ix.accounts[i].address !== expectedAccounts[i].address) return fail("account_mismatch", `position_${i}`);
      if (ix.accounts[i].signer !== expectedAccounts[i].signer) return fail("signer_mismatch", `position_${i}`);
    }
    const amount = u64le(ix.data, 8);
    if (amount == null || amount !== expectedAmount) return fail("amount_mismatch", String(amount));
  }

  if (actions !== 1) return fail("action_count", String(actions));
  return { ok: true, tokenAccountSetups: created.size };
}

/** The rule set on transaction bytes. This is what the browser runs before asking the wallet to sign. */
export function verifyJupiterLendTransaction(unsignedTransactionBase64: string, expectation: JupiterLendExpectation): JupiterLendStructuralResult {
  // The decoder is the lend lane's own: static accounts by address, table-loaded ones as null.
  const decoded = decodeKaminoLendTransaction(unsignedTransactionBase64);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.lookupTableAddresses.length !== 0) return fail("lookup_table_present", String(decoded.lookupTableAddresses.length));
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== expectation.walletPublicKey) return fail("signer_mismatch", "fee_payer");
  return verifyJupiterLendInstructions(decoded.instructions, expectation);
}
