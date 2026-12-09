/**
 * jupiterLendRedemptionValuation — what a Jupiter Lend USDC position is worth, taken from the chain's own answer.
 *
 * AMENDMENT (Ashot, 2026-12-09). Since 2026-07-18 the app has not valued a Jupiter Lend position: Jupiter publishes
 * no verifiable source for how jlUSDC converts to USDC, and the rule was never to decode a layout we cannot verify
 * (jupiterLendShareAccounting.ts — that finding STANDS; nothing here reads a field of any Jupiter account).
 *
 * This values the position a different way: it SIMULATES a withdrawal of everything, for this wallet, and reads
 * what the deployed program itself would pay out — USDC arriving, jlUSDC burned. That is not a published rate, not
 * a price and not a decoded layout; it is the transaction the user would send, run by the node without being sent.
 * The same simulation is what the server requires before it offers a withdrawal (jupiterLendPlanVerification).
 *
 *   • everything can be withdrawn now → value = the USDC that would arrive; all of it is liquid;
 *   • it cannot (Jupiter limits how much may leave at once) → a smaller withdrawal is simulated for the RATE;
 *     the position is valued at that rate and only the amount proven withdrawable counts as liquid;
 *   • neither simulation succeeds, or the figures are not possible → no value. The row then shows the receipt
 *     balance (jlUSDC) and says its value could not be verified — exactly as before this amendment.
 *
 * Nothing is signed and nothing is sent. Read-only.
 */
import { Buffer } from "buffer"; // explicit: a host app sets no global Buffer
import { PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction, type Connection } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, U64_MAX } from "../suggestions/lendExecution/kaminoLendVerification";
import {
  JUPITER_LEND_PROGRAM_ID, JUPITER_LEND_USDC_ACCOUNTS, SPL_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID,
  jupiterLendInstructionAccounts, jupiterLendInstructionData, jupiterLendWalletAccounts,
} from "../suggestions/lendExecution/jupiterLendVerification";
import type { JupiterLendExchangeRate, JupiterLendLiquidity } from "./jupiterLendExistingPosition";

export const JUPITER_LEND_REDEMPTION_VALUATION = {
  artifactId: "jupiter_lend_usdc_redemption_valuation",
  version: "1.0.0",
  decidedBy: "owner",
  decidedAt: "2026-12-09",
  amends: "jupiter_lend_usdc_share_accounting_applicability 1.0.0 (2026-07-18) — the layout stays unverified and undecoded",
  method: "simulate this wallet's own withdrawal of everything (u64::MAX) with the deployed program; value = USDC that would arrive",
  fallback: "if everything cannot leave now: the rate from a smaller simulated withdrawal; only that amount counts as liquid",
  failClosed: "no successful simulation, or impossible figures → no value (receipt balance shown, value unverified)",
  isNotRiskApproval: true,
  doesNotMakeSuggestionEligible: true,
} as const;

/** The smaller withdrawal simulated when everything cannot leave at once: 1,000 USDC, or the position if less. */
export const JUPITER_LEND_REDEMPTION_PROBE_RAW = 1_000_000_000n;
/** One jlUSDC is worth at least 1 USDC and only appreciates; a rate outside 1–3 USDC is not a rate. */
const MAX_USDC_PER_SHARE = 3n;
const SPL_TOKEN_AMOUNT_OFFSET = 64;
/** Any 32 bytes: the simulation replaces the blockhash. */
const PLACEHOLDER_BLOCKHASH = "11111111111111111111111111111111";

export interface JupiterLendRedemptionObservation {
  /** USDC that arrived in the simulation (raw, 6 decimals). */
  usdcOutRaw: bigint;
  /** jlUSDC burned for it (raw, 6 decimals). */
  sharesBurnedRaw: bigint;
  slot: number;
  sourceAccounts: string[];
}

/**
 * PURE. The exact rate a simulated withdrawal showed: USDC out per jlUSDC burned. null when the figures are not
 * possible — nothing burned, nothing arrived, less than 1 USDC a share (beyond one unit of rounding) or more than 3.
 */
export function redemptionExchangeRate(o: JupiterLendRedemptionObservation): JupiterLendExchangeRate | null {
  if (o.usdcOutRaw <= 0n || o.sharesBurnedRaw <= 0n) return null;
  if (o.sharesBurnedRaw > o.usdcOutRaw + 1n || o.usdcOutRaw > o.sharesBurnedRaw * MAX_USDC_PER_SHARE) return null;
  return {
    underlyingPerShareNum: o.usdcOutRaw.toString(),
    underlyingPerShareDen: o.sharesBurnedRaw.toString(),
    calculationVersion: `jup_lend_redemption_valuation_${JUPITER_LEND_REDEMPTION_VALUATION.version}`,
    sourceAccounts: o.sourceAccounts,
    sourceSlot: o.slot,
  };
}

/** PURE. The unsigned transaction that is simulated: make sure the USDC account exists, then withdraw. Never sent. */
export function buildJupiterLendRedemptionSimulation(walletBase58: string, amount: bigint | "all"): VersionedTransaction | null {
  const own = jupiterLendWalletAccounts(walletBase58);
  const metas = jupiterLendInstructionAccounts("withdraw", walletBase58);
  const data = jupiterLendInstructionData("withdraw", amount === "all" ? U64_MAX : amount);
  if (own == null || metas == null || data == null) return null;
  try {
    const wallet = new PublicKey(walletBase58);
    const createUsdcAccountIfMissing = new TransactionInstruction({
      programId: new PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID),
      data: Buffer.from([1]),
      keys: [
        { pubkey: wallet, isSigner: true, isWritable: true },
        { pubkey: new PublicKey(own.usdcAccount), isSigner: false, isWritable: true },
        { pubkey: wallet, isSigner: false, isWritable: false },
        { pubkey: new PublicKey(JUPITER_LEND_USDC_ACCOUNTS.mint), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(SYSTEM_PROGRAM_ID), isSigner: false, isWritable: false },
        { pubkey: new PublicKey(SPL_TOKEN_PROGRAM_ID), isSigner: false, isWritable: false },
      ],
    });
    const withdraw = new TransactionInstruction({
      programId: new PublicKey(JUPITER_LEND_PROGRAM_ID),
      data: Buffer.from(data),
      keys: metas.map((m) => ({ pubkey: new PublicKey(m.address), isSigner: m.signer, isWritable: m.writable })),
    });
    const message = new TransactionMessage({ payerKey: wallet, recentBlockhash: PLACEHOLDER_BLOCKHASH, instructions: [createUsdcAccountIfMissing, withdraw] }).compileToV0Message();
    return new VersionedTransaction(message);
  } catch {
    return null;
  }
}

function tokenAmount(data: Uint8Array | null | undefined): bigint | null {
  if (data == null) return 0n; // no account → holds nothing
  if (data.length < SPL_TOKEN_AMOUNT_OFFSET + 8) return null;
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(data[SPL_TOKEN_AMOUNT_OFFSET + i]);
  return v;
}

export interface JupiterLendRedemptionReading {
  exchangeRate: JupiterLendExchangeRate;
  liquidity: JupiterLendLiquidity;
}

type RedemptionRpc = Pick<Connection, "getMultipleAccountsInfo" | "simulateTransaction">;

/** One simulated withdrawal: what arrived and what was burned, or null when it did not succeed. */
async function simulateWithdrawal(rpc: RedemptionRpc, wallet: string, own: { usdcAccount: string; shareAccount: string }, amount: bigint | "all", before: { usdc: bigint; shares: bigint }): Promise<JupiterLendRedemptionObservation | null> {
  const transaction = buildJupiterLendRedemptionSimulation(wallet, amount);
  if (transaction == null) return null;
  const sim = await rpc.simulateTransaction(transaction, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
    accounts: { encoding: "base64", addresses: [own.usdcAccount, own.shareAccount] },
  });
  if (sim.value.err != null) return null;
  const read = (account: { data: unknown } | null | undefined): bigint | null => {
    if (account == null) return 0n;
    const raw = Array.isArray(account.data) ? account.data[0] : account.data;
    return typeof raw === "string" ? tokenAmount(Uint8Array.from(Buffer.from(raw, "base64"))) : null;
  };
  const [usdcAfter, sharesAfter] = [read(sim.value.accounts?.[0]), read(sim.value.accounts?.[1])];
  if (usdcAfter == null || sharesAfter == null) return null;
  return { usdcOutRaw: usdcAfter - before.usdc, sharesBurnedRaw: before.shares - sharesAfter, slot: sim.context.slot, sourceAccounts: [own.shareAccount, JUPITER_LEND_USDC_ACCOUNTS.lending] };
}

/**
 * READ-ONLY. The wallet's Jupiter Lend position, valued by simulation. null = no value can be established (see the
 * file comment) — the caller then mounts the position unvalued. Never throws for an RPC failure: that is "no value".
 */
export async function readJupiterLendRedemption(rpc: RedemptionRpc, walletBase58: string): Promise<JupiterLendRedemptionReading | null> {
  const own = jupiterLendWalletAccounts(walletBase58);
  if (own == null) return null;
  try {
    const [usdcInfo, shareInfo] = await rpc.getMultipleAccountsInfo([new PublicKey(own.usdcAccount), new PublicKey(own.shareAccount)], "confirmed");
    const usdc = tokenAmount(usdcInfo?.data);
    const shares = tokenAmount(shareInfo?.data);
    // The in-app withdrawal acts on the wallet's own jlUSDC account; with nothing in it there is nothing to simulate.
    if (usdc == null || shares == null || shares <= 0n) return null;
    const before = { usdc, shares };

    // 1. Everything.
    const all = await simulateWithdrawal(rpc, walletBase58, own, "all", before);
    if (all != null && all.sharesBurnedRaw === shares) {
      const exchangeRate = redemptionExchangeRate(all);
      if (exchangeRate == null) return null;
      return { exchangeRate, liquidity: { currentlyLiquidUnderlyingRaw: all.usdcOutRaw.toString(), limited: false, paused: false, sourceSlot: all.slot, fresh: true } };
    }

    // 2. Not everything can leave now: a smaller withdrawal gives the rate, and proves that much is withdrawable.
    //    A share is worth at least 1 USDC, so `shares` USDC is never more than the position.
    const probeAmount = shares < JUPITER_LEND_REDEMPTION_PROBE_RAW ? shares : JUPITER_LEND_REDEMPTION_PROBE_RAW;
    const probe = await simulateWithdrawal(rpc, walletBase58, own, probeAmount, before);
    if (probe == null) return null;
    const exchangeRate = redemptionExchangeRate(probe);
    if (exchangeRate == null) return null;
    return { exchangeRate, liquidity: { currentlyLiquidUnderlyingRaw: probe.usdcOutRaw.toString(), limited: true, paused: false, sourceSlot: probe.slot, fresh: true } };
  } catch {
    return null;
  }
}
