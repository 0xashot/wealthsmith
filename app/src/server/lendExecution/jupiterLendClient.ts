/**
 * jupiterLendClient — SERVER-ONLY. Builds an UNSIGNED Jupiter Lend (Earn) USDC deposit / withdraw transaction.
 *
 * NO PROVIDER IS CALLED. Jupiter Lend's deposit and withdraw are one instruction each, and for the USDC market
 * every account in it is the wallet's own or a fixed protocol account (jupiterLendVerification pins them). So
 * the instruction is written here, not fetched: no API key, no rate limit, no third party in the request.
 *
 * The transaction, in order — the shape jup.ag itself sends (read from a jup.ag deposit, 2026-12-09), with our
 * own right-sized limits in place of its flat 1,400,000 units:
 *   compute-unit limit · loaded-account-data limit · compute-unit price
 *   create the wallet's destination token account if it is missing (jlUSDC on a deposit, USDC on a withdrawal)
 *   the Jupiter Lend instruction
 * No lookup table: the whole transaction is ~800 bytes with every account written out.
 *
 * ROOM FOR THE WALLET'S OWN CHECKS. Phantom covers Jupiter Lend with its safeguard and may append its Lighthouse
 * assertions before signing (three, on the jup.ag deposit we read). The limits leave room for them.
 */
import { ComputeBudgetProgram, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT,
  KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES,
  LEND_WITHDRAW_ALL,
  U64_MAX,
  type LendActionKind,
} from "../../suggestions/lendExecution/kaminoLendVerification";
import {
  JUPITER_LEND_PROGRAM_ID,
  JUPITER_LEND_USDC_ACCOUNTS,
  SPL_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
  jupiterLendInstructionAccounts,
  jupiterLendInstructionData,
  jupiterLendWalletAccounts,
  verifyJupiterLendTransaction,
} from "../../suggestions/lendExecution/jupiterLendVerification";
import { SOLANA_MAX_TRANSACTION_BYTES } from "./kaminoLendClient";

/** Priority fee, micro-lamports per compute unit — the lend lane's own figure (Kamino uses the same). */
export const JUPITER_LEND_COMPUTE_UNIT_PRICE = 10_000;
/** Before measuring, and when measuring is not possible: what jup.ag itself asks for, minus nothing. */
export const JUPITER_LEND_FALLBACK_COMPUTE_UNIT_LIMIT = 400_000;
/** Room left for the wallet's own appended checks (Phantom's Lighthouse assertions): units, bytes of loaded data, bytes on the wire. */
export const JUPITER_LEND_WALLET_CHECK_HEADROOM = { computeUnits: 60_000, loadedDataBytes: 1024 * 1024, transactionBytes: 200 } as const;

export interface JupiterLendBuildRpc {
  getLatestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  /** What a transaction actually uses, from one simulation. Optional: without it the fallback limit stays. */
  measureCompute?(transaction: VersionedTransaction): Promise<{ unitsConsumed: number; loadedAccountsDataSize: number | null } | null>;
}

export interface JupiterLendBuildRequest {
  kind: LendActionKind;
  walletPublicKey: string;
  /** USDC, raw (6 decimals) — or "all" for a withdrawal of the whole position. */
  amountRaw: string;
}

export type JupiterLendBuildResult =
  | { kind: "built"; unsignedTransaction: string; lastValidBlockHeight: number; builtAt: string }
  | { kind: "unavailable"; reason: string };

const unavailable = (reason: string): JupiterLendBuildResult => ({ kind: "unavailable", reason });

/** ComputeBudget SetLoadedAccountsDataSizeLimit (tag 4, u32 bytes) — not in this web3.js, so written out. */
function setLoadedAccountsDataSizeLimit(bytes: number): TransactionInstruction {
  const data = Buffer.alloc(5);
  data.writeUInt8(4, 0);
  data.writeUInt32LE(bytes, 1);
  return new TransactionInstruction({ programId: new PublicKey(COMPUTE_BUDGET_PROGRAM_ID), keys: [], data });
}

/**
 * PURE. Limits from one measurement: units used +40% (at least +40,000) and data loaded +10%, each with room for
 * the wallet's own checks on top, rounded up, never above the network's ceilings.
 */
export function jupiterLendComputeBudget(m: { unitsConsumed: number; loadedAccountsDataSize: number | null }): { unitLimit: number; loadedDataLimit: number | null } | null {
  if (!Number.isFinite(m.unitsConsumed) || !(m.unitsConsumed > 0)) return null;
  const H = JUPITER_LEND_WALLET_CHECK_HEADROOM;
  const units = Math.max(m.unitsConsumed * 1.4, m.unitsConsumed + 40_000) + H.computeUnits;
  const unitLimit = Math.min(KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT, Math.ceil(units / 1_000) * 1_000);
  const STEP = 256 * 1024;
  const loadedDataLimit = m.loadedAccountsDataSize != null && Number.isFinite(m.loadedAccountsDataSize) && m.loadedAccountsDataSize > 0
    ? Math.min(KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES, Math.ceil((m.loadedAccountsDataSize * 1.1 + H.loadedDataBytes) / STEP) * STEP)
    : null;
  return { unitLimit, loadedDataLimit };
}

/** "Create my token account if it is missing" — Associated Token program, tag 1 (idempotent). */
function createTokenAccountIfMissing(wallet: PublicKey, tokenAccount: string, mint: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID),
    data: Buffer.from([1]),
    keys: [
      { pubkey: wallet, isSigner: true, isWritable: true },
      { pubkey: new PublicKey(tokenAccount), isSigner: false, isWritable: true },
      { pubkey: wallet, isSigner: false, isWritable: false },
      { pubkey: new PublicKey(mint), isSigner: false, isWritable: false },
      { pubkey: new PublicKey(SYSTEM_PROGRAM_ID), isSigner: false, isWritable: false },
      { pubkey: new PublicKey(SPL_TOKEN_PROGRAM_ID), isSigner: false, isWritable: false },
    ],
  });
}

export async function buildJupiterLendTransaction(
  request: JupiterLendBuildRequest,
  ctx: { rpc: JupiterLendBuildRpc; now?: () => number; computeUnitPriceMicroLamports?: number },
): Promise<JupiterLendBuildResult> {
  const now = ctx.now ?? Date.now;
  const withdrawAll = request.kind === "withdraw" && request.amountRaw === LEND_WITHDRAW_ALL;
  if (!withdrawAll && !/^[1-9][0-9]{0,19}$/.test(request.amountRaw)) return unavailable("invalid_request");
  const amount = withdrawAll ? U64_MAX : BigInt(request.amountRaw);
  if (!withdrawAll && amount >= U64_MAX) return unavailable("invalid_request");
  const own = jupiterLendWalletAccounts(request.walletPublicKey);
  const metas = jupiterLendInstructionAccounts(request.kind, request.walletPublicKey);
  const data = jupiterLendInstructionData(request.kind, amount);
  if (own == null || metas == null || data == null) return unavailable("invalid_request");

  let wallet: PublicKey;
  let action: TransactionInstruction;
  let setup: TransactionInstruction;
  try {
    wallet = new PublicKey(request.walletPublicKey);
    action = new TransactionInstruction({
      programId: new PublicKey(JUPITER_LEND_PROGRAM_ID),
      data: Buffer.from(data),
      keys: metas.map((m) => ({ pubkey: new PublicKey(m.address), isSigner: m.signer, isWritable: m.writable })),
    });
    // The account the action PAYS INTO must exist: jlUSDC for a deposit, USDC for a withdrawal.
    setup = request.kind === "deposit"
      ? createTokenAccountIfMissing(wallet, own.shareAccount, JUPITER_LEND_USDC_ACCOUNTS.fTokenMint)
      : createTokenAccountIfMissing(wallet, own.usdcAccount, JUPITER_LEND_USDC_ACCOUNTS.mint);
  } catch {
    return unavailable("invalid_request");
  }

  let blockhash: string;
  let lastValidBlockHeight: number;
  try {
    ({ blockhash, lastValidBlockHeight } = await ctx.rpc.getLatestBlockhash());
  } catch {
    return unavailable("rpc_unavailable");
  }

  const price = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: ctx.computeUnitPriceMicroLamports ?? JUPITER_LEND_COMPUTE_UNIT_PRICE });
  const compile = (unitLimit: number, loadedDataLimit: number | null): { ok: true; base64: string; tx: VersionedTransaction } | { ok: false; reason: string } => {
    try {
      const instructions = [
        ComputeBudgetProgram.setComputeUnitLimit({ units: unitLimit }),
        ...(loadedDataLimit != null ? [setLoadedAccountsDataSizeLimit(loadedDataLimit)] : []),
        price,
        setup,
        action,
      ];
      const message = new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions }).compileToV0Message();
      const tx = new VersionedTransaction(message);
      const bytes = tx.serialize();
      // Leave room on the wire for what the wallet may append.
      if (bytes.length > SOLANA_MAX_TRANSACTION_BYTES - JUPITER_LEND_WALLET_CHECK_HEADROOM.transactionBytes) return { ok: false, reason: "transaction_too_large" };
      return { ok: true, base64: Buffer.from(bytes).toString("base64"), tx };
    } catch {
      return { ok: false, reason: "compile_failed" };
    }
  };

  const first = compile(JUPITER_LEND_FALLBACK_COMPUTE_UNIT_LIMIT, null);
  if (!first.ok) return unavailable(first.reason);
  let unsignedTransaction = first.base64;

  // Right-size from what this very transaction uses. Any failure here keeps the first transaction, unchanged.
  if (ctx.rpc.measureCompute) {
    let measured: { unitsConsumed: number; loadedAccountsDataSize: number | null } | null = null;
    try { measured = await ctx.rpc.measureCompute(first.tx); } catch { measured = null; }
    const budget = measured ? jupiterLendComputeBudget(measured) : null;
    if (budget) {
      const second = compile(budget.unitLimit, budget.loadedDataLimit);
      if (second.ok) unsignedTransaction = second.base64;
    }
  }

  // The same check the browser will run, on the same bytes.
  const check = verifyJupiterLendTransaction(unsignedTransaction, { kind: request.kind, walletPublicKey: request.walletPublicKey, amountRaw: request.amountRaw });
  if (!check.ok) return unavailable(`compiled_${check.reason}`);

  return { kind: "built", unsignedTransaction, lastValidBlockHeight, builtAt: new Date(now()).toISOString() };
}
