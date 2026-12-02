/**
 * tokenCleanupVerification — the rule set a burn / close transaction must pass, on its own bytes. PURE: the server
 * runs it on what it built before handing it out, and the browser runs it again before the wallet is asked.
 *
 * A burn or close transaction may contain ONLY:
 *   - compute-budget instructions setting a unit limit and a unit price, each within a ceiling;
 *   - for each stated account, in order:
 *       burn  → BurnChecked(account, its mint, the wallet as owner) of EXACTLY the stated amount and decimals,
 *               then CloseAccount(account, the wallet as destination, the wallet as owner);
 *       close → CloseAccount(account, the wallet as destination, the wallet as owner) only.
 * Nothing else: no transfer, no approve, no other program, no lookup table, exactly one signer — the wallet, which
 * also pays the fee. The rent of every closed account can therefore only go to the wallet that signs.
 */
import { COMPUTE_BUDGET_PROGRAM_ID, decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "../../wallet/walletPosition";
import type { TokenCleanupAccount, TokenCleanupKind } from "./tokenCleanupContracts";

export const TOKEN_CLEANUP_VERIFICATION_VERSION = "token_cleanup_verification_1.0.0" as const;
export const TOKEN_CLEANUP_PROGRAM_IDS: readonly string[] = [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID] as const;
/** SPL Token instruction tags (the same in Token-2022). */
export const SPL_TOKEN_INSTRUCTION = { closeAccount: 9, burnChecked: 15 } as const;
export const TOKEN_CLEANUP_MAX_COMPUTE_UNIT_LIMIT = 400_000;
export const TOKEN_CLEANUP_MAX_COMPUTE_UNIT_PRICE = 200_000;

export interface TokenCleanupExpectation {
  kind: TokenCleanupKind;
  walletPublicKey: string;
  accounts: ReadonlyArray<Pick<TokenCleanupAccount, "address" | "mint" | "programId" | "amountRaw" | "decimals">>;
}

export type TokenCleanupStructuralFailure =
  | "undecodable" | "not_versioned" | "lookup_table_not_allowed" | "signer_mismatch"
  | "program_not_allowed" | "compute_budget" | "instruction_count" | "unexpected_instruction"
  | "account_mismatch" | "amount_mismatch" | "owner_mismatch" | "destination_mismatch" | "no_accounts";

export type TokenCleanupStructuralResult = { ok: true } | { ok: false; reason: TokenCleanupStructuralFailure; detail?: string };

const fail = (reason: TokenCleanupStructuralFailure, detail?: string): TokenCleanupStructuralResult => (detail ? { ok: false, reason, detail } : { ok: false, reason });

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

/** BurnChecked data: [15, u64 amount, u8 decimals]. */
export function encodeBurnChecked(amountRaw: bigint, decimals: number): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = SPL_TOKEN_INSTRUCTION.burnChecked;
  let v = amountRaw;
  for (let i = 0; i < 8; i++) { data[1 + i] = Number(v & 0xffn); v >>= 8n; }
  data[9] = decimals;
  return data;
}

/** The rule set on a decoded instruction list. */
export function verifyTokenCleanupInstructions(instructions: LendInstruction[], expectation: TokenCleanupExpectation): TokenCleanupStructuralResult {
  if (expectation.accounts.length === 0) return fail("no_accounts");
  const wallet = expectation.walletPublicKey;

  // Compute budget first, then the token instructions.
  let i = 0;
  let sawLimit = false, sawPrice = false;
  while (i < instructions.length && instructions[i].programId === COMPUTE_BUDGET_PROGRAM_ID) {
    const d = instructions[i].data;
    if (instructions[i].accounts.length !== 0) return fail("compute_budget", "accounts");
    if (d[0] === 2 && d.length === 5 && !sawLimit) {
      const limit = u32le(d, 1);
      if (limit == null || limit > TOKEN_CLEANUP_MAX_COMPUTE_UNIT_LIMIT) return fail("compute_budget", "limit");
      sawLimit = true;
    } else if (d[0] === 3 && d.length === 9 && !sawPrice) {
      const price = u64le(d, 1);
      if (price == null || price > BigInt(TOKEN_CLEANUP_MAX_COMPUTE_UNIT_PRICE)) return fail("compute_budget", "price");
      sawPrice = true;
    } else {
      return fail("compute_budget", "kind");
    }
    i++;
  }
  if (!sawLimit) return fail("compute_budget", "no_limit");

  const perAccount = expectation.kind === "burn" ? 2 : 1;
  if (instructions.length - i !== expectation.accounts.length * perAccount) return fail("instruction_count");

  for (const expected of expectation.accounts) {
    if (!TOKEN_CLEANUP_PROGRAM_IDS.includes(expected.programId)) return fail("program_not_allowed", "expected");
    if (expectation.kind === "burn") {
      const burn = instructions[i++];
      if (burn.programId !== expected.programId) return fail("program_not_allowed");
      if (burn.data.length !== 10 || burn.data[0] !== SPL_TOKEN_INSTRUCTION.burnChecked) return fail("unexpected_instruction", "burn");
      if (burn.accounts.length !== 3) return fail("unexpected_instruction", "burn_accounts");
      if (burn.accounts[0].address !== expected.address || burn.accounts[1].address !== expected.mint) return fail("account_mismatch", "burn");
      if (burn.accounts[2].address !== wallet || !burn.accounts[2].signer) return fail("owner_mismatch", "burn");
      if (!/^[0-9]+$/.test(expected.amountRaw) || u64le(burn.data, 1) !== BigInt(expected.amountRaw) || burn.data[9] !== expected.decimals) return fail("amount_mismatch");
    }
    const close = instructions[i++];
    if (close.programId !== expected.programId) return fail("program_not_allowed");
    if (close.data.length !== 1 || close.data[0] !== SPL_TOKEN_INSTRUCTION.closeAccount) return fail("unexpected_instruction", "close");
    if (close.accounts.length !== 3) return fail("unexpected_instruction", "close_accounts");
    if (close.accounts[0].address !== expected.address) return fail("account_mismatch", "close");
    if (close.accounts[1].address !== wallet) return fail("destination_mismatch");
    if (close.accounts[2].address !== wallet || !close.accounts[2].signer) return fail("owner_mismatch", "close");
  }
  return { ok: true };
}

/** The network fee this transaction pays, read from its own compute-budget instructions. */
export const tokenCleanupNetworkFeeLamports = kaminoLendNetworkFeeLamports;
/** Decode a compiled transaction into the normalized instruction list (the decoder the lend and stake lanes use). */
export const decodeTokenCleanupTransaction = decodeKaminoLendTransaction;

/** The rule set on transaction bytes. This is what the browser runs before asking the wallet to sign. */
export function verifyTokenCleanupTransaction(unsignedTransactionBase64: string, expectation: TokenCleanupExpectation): TokenCleanupStructuralResult {
  const decoded = decodeTokenCleanupTransaction(unsignedTransactionBase64);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table_not_allowed");
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== expectation.walletPublicKey) return fail("signer_mismatch");
  return verifyTokenCleanupInstructions(decoded.instructions, expectation);
}
