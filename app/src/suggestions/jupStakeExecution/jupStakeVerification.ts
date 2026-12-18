/**
 * jupStakeVerification — the rule set a staked-JUP plan must pass, on its transaction BYTES (2026-12-17).
 *
 * Runs on the server before a plan is offered and in the browser before the wallet is asked. PURE: no RPC. It is given
 * what was ASKED (the wallet, the action, an add's amount) and nothing the server found: the stake account, the stake's
 * JUP account and the wallet's JUP account are derived here from the wallet. That matters twice — the program lets
 * anyone add to anyone's stake, and it does not check whose account a withdrawal pays into.
 *
 * WHAT A PLAN MAY CONTAIN — and nothing else:
 *   - Compute budget: at most one unit limit and one price, the fee capped.
 *   - Withdraw only: EXACTLY ONE create_idempotent of the wallet's own JUP account, before the withdrawal. Required, not
 *     optional: it is the step that fails when that account belongs to someone else.
 *   - EXACTLY ONE staking instruction, with its exact code, length and account list:
 *       add             increaseLockedAmount, exactly the amount asked
 *       unstake         toggleMaxLock(false)   ┐ one code for two opposite actions: the last byte must be the one
 *       cancel_unstake  toggleMaxLock(true)    ┘ that was asked for, and 0 or 1 exactly
 *       withdraw        withdraw
 *     So opening a stake account (a first stake) and the separate, partial unstakes are refused, like any other code.
 * One v0 transaction, one signature — the wallet's, which also pays. No address lookup tables.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { JUP_STAKE_LOCKER, JUP_STAKE_PROGRAM_ID, JUP_TOKEN_MINT } from "../../wallet/jupStake";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID, COMPUTE_BUDGET_PROGRAM_ID, decodeKaminoLendTransaction, kaminoLendNetworkFeeLamports, type LendInstruction,
} from "../lendExecution/kaminoLendVerification";
import { JUP_STAKE_MAX_NETWORK_FEE_LAMPORTS, type JupStakeAction, type JupStakeRequest } from "./jupStakeContracts";
import { JUP_STAKE_IX, SYSTEM_PROGRAM, TOKEN_PROGRAM, jupStakeAccounts, type JupStakeAccounts } from "./jupStakeInstructions";

export const JUP_STAKE_VERIFICATION_VERSION = "jup_stake_verification_v1" as const;
const U64_MAX = 18_446_744_073_709_551_615n;
const BASE_FEE_LAMPORTS = 5_000n;

export type JupStakeVerifyFailure =
  | "undecodable" | "not_versioned" | "signer_mismatch" | "lookup_table" | "program_not_allowed" | "instruction_not_allowed"
  | "account_mismatch" | "amount_mismatch" | "wrong_direction" | "fee_too_high" | "structure" | "bad_request";

export type JupStakeVerifyResult =
  | { ok: true; networkFeeLamports: bigint }
  | { ok: false; reason: JupStakeVerifyFailure; detail?: string };

/** What was asked — all the rules are ever told. */
export type JupStakeAsked = Pick<JupStakeRequest, "walletPublicKey" | "action" | "amountRaw">;

const fail = (reason: JupStakeVerifyFailure, detail?: string): JupStakeVerifyResult => ({ ok: false, reason, ...(detail ? { detail } : {}) });

/** PURE. A positive u64 in base units, written the one plain way (no leading zeros). */
export function isJupStakeAmountRaw(v: unknown): v is string {
  return typeof v === "string" && /^[1-9][0-9]{0,19}$/.test(v) && BigInt(v) <= U64_MAX;
}

/** The accounts equal these, in order, and there are no more and no fewer. */
const accountsAre = (ix: LendInstruction, expected: string[]): boolean =>
  ix.accounts.length === expected.length && expected.every((a, i) => ix.accounts[i].address === a);

/** The one staking instruction this action is made of. Null when it is exactly that. */
function stakingProblem(ix: LendInstruction, asked: JupStakeAsked, a: JupStakeAccounts): { reason: JupStakeVerifyFailure; detail: string } | null {
  const w = asked.walletPublicKey;
  const data = Buffer.from(ix.data);
  const code = data.subarray(0, 8).toString("hex");
  const expected: Record<JupStakeAction, { code: string; size: number; accounts: string[] }> = {
    add: { code: JUP_STAKE_IX.increaseLockedAmount, size: 16, accounts: [JUP_STAKE_LOCKER, a.escrow, a.escrowJup, w, a.walletJup, TOKEN_PROGRAM] },
    unstake: { code: JUP_STAKE_IX.toggleMaxLock, size: 9, accounts: [JUP_STAKE_LOCKER, a.escrow, w] },
    cancel_unstake: { code: JUP_STAKE_IX.toggleMaxLock, size: 9, accounts: [JUP_STAKE_LOCKER, a.escrow, w] },
    withdraw: { code: JUP_STAKE_IX.withdraw, size: 8, accounts: [JUP_STAKE_LOCKER, a.escrow, w, a.escrowJup, a.walletJup, w, TOKEN_PROGRAM] },
  };
  const want = expected[asked.action];
  if (code !== want.code) return { reason: "instruction_not_allowed", detail: `staking:${code}` };
  if (data.length !== want.size) return { reason: "instruction_not_allowed", detail: "length" };
  if (!accountsAre(ix, want.accounts)) return { reason: "account_mismatch", detail: asked.action };
  if (asked.action === "add" && data.readBigUInt64LE(8).toString() !== asked.amountRaw) return { reason: "amount_mismatch", detail: "add" };
  if (asked.action === "unstake" && data[8] !== 0) return { reason: "wrong_direction", detail: "unstake" };
  if (asked.action === "cancel_unstake" && data[8] !== 1) return { reason: "wrong_direction", detail: "cancel_unstake" };
  return null;
}

/** PURE. A plan's instructions (already decoded) against what was asked. */
export function verifyJupStakeInstructions(instructions: LendInstruction[], asked: JupStakeAsked): JupStakeVerifyResult {
  const w = asked.walletPublicKey;
  const a = jupStakeAccounts(w);
  if (a == null) return fail("bad_request", "wallet");
  if (asked.action === "add" ? !isJupStakeAmountRaw(asked.amountRaw) : asked.amountRaw !== undefined) return fail("bad_request", "amount");

  let limits = 0, prices = 0, creates = 0, stakings = 0;
  for (const ix of instructions) {
    if (ix.accounts.some((x) => x.address == null)) return fail("lookup_table");
    // Only the wallet ever signs (the transaction has one required signature; this keeps every instruction honest too).
    if (ix.accounts.some((x) => x.signer && x.address !== w)) return fail("signer_mismatch", "instruction");

    if (ix.programId === COMPUTE_BUDGET_PROGRAM_ID) {
      if (ix.accounts.length !== 0) return fail("instruction_not_allowed", "compute_budget");
      if (ix.data[0] === 2 && ix.data.length === 5) limits += 1;
      else if (ix.data[0] === 3 && ix.data.length === 9) prices += 1;
      else return fail("instruction_not_allowed", "compute_budget");
    } else if (ix.programId === ASSOCIATED_TOKEN_PROGRAM_ID) {
      if (asked.action !== "withdraw") return fail("instruction_not_allowed", "jup_account");
      // create_idempotent only: payer, account, owner, mint, system program, token program.
      if (ix.data.length !== 1 || ix.data[0] !== 1) return fail("instruction_not_allowed", "jup_account");
      if (!accountsAre(ix, [w, a.walletJup, w, JUP_TOKEN_MINT, SYSTEM_PROGRAM, TOKEN_PROGRAM])) return fail("account_mismatch", "jup_account");
      if (stakings > 0) return fail("structure", "order");
      creates += 1;
    } else if (ix.programId === JUP_STAKE_PROGRAM_ID) {
      const problem = stakingProblem(ix, asked, a);
      if (problem) return fail(problem.reason, problem.detail);
      stakings += 1;
    } else {
      return fail("program_not_allowed", ix.programId);
    }
  }
  if (stakings !== 1) return fail("structure", "staking_count");
  if (creates !== (asked.action === "withdraw" ? 1 : 0)) return fail("structure", "jup_account_count");
  // A price without a limit would be charged on the network's default limit, which the bytes don't show.
  if (limits > 1 || prices > 1 || prices > limits) return fail("structure", "compute_budget");
  const fee = kaminoLendNetworkFeeLamports(instructions) ?? BASE_FEE_LAMPORTS;
  if (fee > JUP_STAKE_MAX_NETWORK_FEE_LAMPORTS) return fail("fee_too_high");
  return { ok: true, networkFeeLamports: fee };
}

/** PURE. The whole plan: exactly one v0 transaction, one signature (the wallet's, which pays), no lookup tables. */
export function verifyJupStakePlan(transactionsBase64: string[], asked: JupStakeAsked): JupStakeVerifyResult {
  if (transactionsBase64.length !== 1) return fail("structure", "transaction_count");
  const decoded = decodeKaminoLendTransaction(transactionsBase64[0]);
  if (!decoded.ok) return fail(decoded.reason);
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== asked.walletPublicKey) return fail("signer_mismatch");
  if (decoded.lookupTableAddresses.length > 0) return fail("lookup_table");
  return verifyJupStakeInstructions(decoded.instructions, asked);
}
