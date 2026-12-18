/**
 * jupStakeInstructions — PURE builders of the instructions a staked-JUP plan is made of (2026-12-17). No RPC: every
 * address is a constant or derived from the wallet. Used by the server's builder, the fixtures and the walkthrough.
 *
 * Codes, arguments and account order are the program's own IDL (locked_voter 0.2.0, stored on chain), checked against
 * real transactions: an add (2026-10-30), a full unstake and a withdrawal (2026-12-17).
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { JUP_STAKE_LOCKER, JUP_STAKE_PROGRAM_ID, JUP_TOKEN_MINT, jupStakeEscrowAddress } from "../../wallet/jupStake";
import { associatedTokenAddress } from "../swapExecution/executionVerification";
import { ASSOCIATED_TOKEN_PROGRAM_ID, COMPUTE_BUDGET_PROGRAM_ID } from "../lendExecution/kaminoLendVerification";
import type { JupStakeAction } from "./jupStakeContracts";

/**
 * Anchor instruction codes (sha256("global:<name>")[0..8]), hex. Unstake and cancel are ONE instruction with opposite
 * arguments: its ninth byte is the difference between them.
 */
export const JUP_STAKE_IX = {
  increaseLockedAmount: "05a87635482ecb92",
  toggleMaxLock: "a39da184b36b7f8f",
  withdraw: "b712469c946da122",
} as const;

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";

/** Simple actions use 6,000–17,000 units and a withdrawal with its account step 37,093 (dry run, 2026-12-17). */
export const JUP_STAKE_COMPUTE_UNITS = 100_000;
/** Micro-lamports per unit: 100k × 20,000 = 2,000 lamports on top of the 5,000 base fee. */
export const JUP_STAKE_PRIORITY_MICRO_LAMPORTS = 20_000n;
/** What every plan of ours pays (the rules compute it again from the bytes). */
export const JUP_STAKE_NETWORK_FEE_LAMPORTS = 7_000n;

export interface JupStakeAccounts {
  /** The wallet's stake account (the program's "escrow"). */
  escrow: string;
  /** The stake's own JUP account. */
  escrowJup: string;
  /** The wallet's main JUP account. */
  walletJup: string;
}

/** PURE. Every account of a plan that belongs to this wallet, derived from it. Null for a bad key. */
export function jupStakeAccounts(wallet: string): JupStakeAccounts | null {
  try {
    const escrow = jupStakeEscrowAddress(new PublicKey(wallet)).toBase58();
    const escrowJup = associatedTokenAddress(escrow, JUP_TOKEN_MINT);
    const walletJup = associatedTokenAddress(wallet, JUP_TOKEN_MINT);
    return escrowJup == null || walletJup == null ? null : { escrow, escrowJup, walletJup };
  } catch {
    return null;
  }
}

const pk = (a: string) => new PublicKey(a);
const meta = (address: string, isSigner: boolean, isWritable: boolean) => ({ pubkey: pk(address), isSigner, isWritable });
const code = (hex: string) => Buffer.from(hex, "hex");

/** increaseLockedAmount(amount: u64) — the wallet's JUP into the wallet's stake. */
export function jupStakeAddIx(wallet: string, a: JupStakeAccounts, amountRaw: string): TransactionInstruction {
  const amount = Buffer.alloc(8);
  amount.writeBigUInt64LE(BigInt(amountRaw));
  return new TransactionInstruction({
    programId: pk(JUP_STAKE_PROGRAM_ID),
    data: Buffer.concat([code(JUP_STAKE_IX.increaseLockedAmount), amount]),
    keys: [
      meta(JUP_STAKE_LOCKER, false, true), meta(a.escrow, false, true), meta(a.escrowJup, false, true),
      meta(wallet, true, false), meta(a.walletJup, false, true), meta(TOKEN_PROGRAM, false, false),
    ],
  });
}

/** toggleMaxLock(isMaxLock: bool) — false starts unstaking everything, true stakes it again. */
export function jupStakeToggleIx(wallet: string, a: JupStakeAccounts, maxLock: boolean): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(JUP_STAKE_PROGRAM_ID),
    data: Buffer.concat([code(JUP_STAKE_IX.toggleMaxLock), Buffer.from([maxLock ? 1 : 0])]),
    keys: [meta(JUP_STAKE_LOCKER, false, false), meta(a.escrow, false, true), meta(wallet, true, false)],
  });
}

/** withdraw() — everything in the stake to the wallet's main JUP account; the stake account's SOL deposit to the wallet. */
export function jupStakeWithdrawIx(wallet: string, a: JupStakeAccounts): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(JUP_STAKE_PROGRAM_ID),
    data: code(JUP_STAKE_IX.withdraw),
    keys: [
      meta(JUP_STAKE_LOCKER, false, true), meta(a.escrow, false, true), meta(wallet, true, false), meta(a.escrowJup, false, true),
      meta(a.walletJup, false, true), meta(wallet, true, true), meta(TOKEN_PROGRAM, false, false),
    ],
  });
}

/** The wallet's main JUP account, created only if missing, paid by the wallet. It FAILS if the account is someone else's. */
export function jupStakeCreateJupAccountIx(wallet: string, a: JupStakeAccounts): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(ASSOCIATED_TOKEN_PROGRAM_ID),
    data: Buffer.from([1]),
    keys: [meta(wallet, true, true), meta(a.walletJup, false, true), meta(wallet, false, false), meta(JUP_TOKEN_MINT, false, false), meta(SYSTEM_PROGRAM, false, false), meta(TOKEN_PROGRAM, false, false)],
  });
}

export function jupStakeComputeIxs(units = JUP_STAKE_COMPUTE_UNITS, microLamports = JUP_STAKE_PRIORITY_MICRO_LAMPORTS): TransactionInstruction[] {
  const limit = Buffer.alloc(5); limit[0] = 2; limit.writeUInt32LE(units, 1);
  const price = Buffer.alloc(9); price[0] = 3; price.writeBigUInt64LE(microLamports, 1);
  return [limit, price].map((data) => new TransactionInstruction({ programId: pk(COMPUTE_BUDGET_PROGRAM_ID), data, keys: [] }));
}

/** PURE. The whole plan, in order: compute budget ×2 → [withdraw: the wallet's JUP account] → the one staking instruction. */
export function jupStakePlanInstructions(wallet: string, action: JupStakeAction, amountRaw?: string): TransactionInstruction[] {
  const a = jupStakeAccounts(wallet);
  if (a == null) throw new Error("bad key");
  const ixs = jupStakeComputeIxs();
  if (action === "add") {
    if (amountRaw == null) throw new Error("no amount");
    ixs.push(jupStakeAddIx(wallet, a, amountRaw));
  } else if (action === "withdraw") {
    ixs.push(jupStakeCreateJupAccountIx(wallet, a), jupStakeWithdrawIx(wallet, a));
  } else {
    ixs.push(jupStakeToggleIx(wallet, a, action === "cancel_unstake"));
  }
  return ixs;
}
