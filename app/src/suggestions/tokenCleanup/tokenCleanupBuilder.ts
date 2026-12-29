/**
 * tokenCleanupBuilder — Builds the UNSIGNED transaction that burns tokens WealthSmith does not count and
 * closes their accounts (kind "burn"), or closes accounts a sale has just emptied (kind "close").
 *
 * NO PROVIDER. Like native staking there is nobody to ask for this transaction: this file reads the chain, decides
 * whether the action is possible, and assembles SPL Token instructions. It never signs, never submits, never sees a
 * key. Whatever it builds is checked by the shared rule set (tokenCleanupVerification) before it is returned.
 *
 * WHAT IT REFUSES, before building anything:
 *   protected_token — burning a token on our approved list (SOL, USDC, USDT, BONK, …): those are counted, never
 *                     burned. Closing an EMPTY account of any token is allowed.
 *   not_fungible    — a token with 0 decimals (an NFT or other whole-unit item): it may be worth something no
 *                     market price shows.
 *   frozen          — an account its issuer has frozen: it cannot be burned or closed.
 *   not_empty       — a close of an account that still holds tokens.
 *   not_found       — the wallet holds no account for the token.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { ComputeBudgetProgram, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { lookupMint } from "../../wallet/walletPosition";
import { APPROVED_GOLD_MINT, isCountedRwaMint } from "../../wallet/goldClass";
import { TOKEN_CLEANUP_MAX_MINTS, type TokenCleanupAccount, type TokenCleanupKind } from "./tokenCleanupContracts";
import {
  SPL_TOKEN_INSTRUCTION,
  TOKEN_CLEANUP_PROGRAM_IDS,
  encodeBurnChecked,
  verifyTokenCleanupTransaction,
  type TokenCleanupExpectation,
} from "./tokenCleanupVerification";

/** Priority fee, in micro-lamports per compute unit — the same as staking's. */
export const TOKEN_CLEANUP_COMPUTE_UNIT_PRICE = 10_000;
/** Compute units per account: a Token-2022 burn + close is the costly case. Kept close to need: the fee is computed from it. */
export const TOKEN_CLEANUP_COMPUTE_UNITS = { base: 2_000, perBurn: 12_000, perClose: 8_000 } as const;
const WSOL_MINT = "So11111111111111111111111111111111111111112";

export interface TokenCleanupChainAccount {
  address: string;
  programId: string;
  amountRaw: string;
  decimals: number;
  lamports: bigint;
  frozen: boolean;
}

export interface TokenCleanupBuildRpc {
  getLatestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  /** The wallet's token accounts for one mint (any token program). An empty list when it holds none. */
  getTokenAccounts(walletPublicKey: string, mint: string): Promise<TokenCleanupChainAccount[]>;
}

export type TokenCleanupRefusal = "protected_token" | "not_fungible" | "frozen" | "not_empty" | "not_found";

export type TokenCleanupBuildResult =
  | {
      kind: "built";
      unsignedTransaction: string;
      lastValidBlockHeight: number;
      builtAt: string;
      accounts: TokenCleanupAccount[];
      reclaimLamports: bigint;
      expectation: TokenCleanupExpectation;
    }
  | { kind: "refused"; reason: TokenCleanupRefusal }
  | { kind: "unavailable"; reason: string };

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const unavailable = (reason: string): TokenCleanupBuildResult => ({ kind: "unavailable", reason });
const refused = (reason: TokenCleanupRefusal): TokenCleanupBuildResult => ({ kind: "refused", reason });

/**
 * Tokens that are never burned: our approved list, wrapped SOL, and the gold mint (PAXG) — the last one whether the gold
 * class is switched on or off (owner, 2026-12-23, question 5: "Yes"; wallet/goldClass.ts).
 */
export function isProtectedFromBurn(mint: string): boolean {
  return mint === WSOL_MINT || mint === APPROVED_GOLD_MINT || isCountedRwaMint(mint) || lookupMint(mint) != null;
}

export async function buildTokenCleanupTransaction(
  request: { kind: TokenCleanupKind; walletPublicKey: string; mints: string[] },
  ctx: { rpc: TokenCleanupBuildRpc; now?: () => number; computeUnitPriceMicroLamports?: number },
): Promise<TokenCleanupBuildResult> {
  const now = ctx.now ?? Date.now;
  const price = ctx.computeUnitPriceMicroLamports ?? TOKEN_CLEANUP_COMPUTE_UNIT_PRICE;
  const { kind, walletPublicKey, mints } = request;
  if (!PUBKEY_RE.test(walletPublicKey)) return unavailable("wallet_invalid");
  if (!Array.isArray(mints) || mints.length === 0 || mints.length > TOKEN_CLEANUP_MAX_MINTS || new Set(mints).size !== mints.length) return unavailable("mints_invalid");
  if (!mints.every((m) => typeof m === "string" && PUBKEY_RE.test(m))) return unavailable("mints_invalid");
  if (kind === "burn" && mints.some(isProtectedFromBurn)) return refused("protected_token");

  let wallet: PublicKey;
  try { wallet = new PublicKey(walletPublicKey); } catch { return unavailable("wallet_invalid"); }

  let latest: { blockhash: string; lastValidBlockHeight: number };
  let perMint: TokenCleanupChainAccount[][];
  try {
    [latest, perMint] = await Promise.all([
      ctx.rpc.getLatestBlockhash(),
      Promise.all(mints.map((m) => ctx.rpc.getTokenAccounts(walletPublicKey, m))),
    ]);
  } catch {
    return unavailable("rpc_unavailable");
  }

  const accounts: TokenCleanupAccount[] = [];
  for (let i = 0; i < mints.length; i++) {
    const found = perMint[i];
    if (found.length === 0) return refused("not_found");
    for (const a of found) {
      if (!PUBKEY_RE.test(a.address) || !TOKEN_CLEANUP_PROGRAM_IDS.includes(a.programId)) return unavailable("account_unreadable");
      if (!/^[0-9]+$/.test(a.amountRaw) || !Number.isInteger(a.decimals) || a.decimals < 0 || a.decimals > 255) return unavailable("account_unreadable");
      if (a.frozen) return refused("frozen");
      if (kind === "burn" && a.decimals === 0) return refused("not_fungible");
      if (kind === "close" && a.amountRaw !== "0") return refused("not_empty");
      accounts.push({ address: a.address, mint: mints[i], programId: a.programId, amountRaw: kind === "burn" ? a.amountRaw : "0", decimals: a.decimals, lamports: a.lamports.toString() });
    }
  }
  // One transaction holds a bounded number of accounts (8 burns + closes stay under the 1,232-byte limit); a wallet
  // with several accounts for one token can exceed it, and is then asked to do fewer tokens at a time.
  if (accounts.length > TOKEN_CLEANUP_MAX_MINTS) return unavailable("too_many_accounts");

  const units = TOKEN_CLEANUP_COMPUTE_UNITS.base + accounts.length * (TOKEN_CLEANUP_COMPUTE_UNITS.perClose + (kind === "burn" ? TOKEN_CLEANUP_COMPUTE_UNITS.perBurn : 0));
  const instructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: price }),
  ];
  for (const a of accounts) {
    const program = new PublicKey(a.programId);
    const account = new PublicKey(a.address);
    if (kind === "burn") {
      instructions.push(new TransactionInstruction({
        programId: program,
        keys: [
          { pubkey: account, isSigner: false, isWritable: true },
          { pubkey: new PublicKey(a.mint), isSigner: false, isWritable: true },
          { pubkey: wallet, isSigner: true, isWritable: false },
        ],
        data: Buffer.from(encodeBurnChecked(BigInt(a.amountRaw), a.decimals)),
      }));
    }
    instructions.push(new TransactionInstruction({
      programId: program,
      keys: [
        { pubkey: account, isSigner: false, isWritable: true },
        { pubkey: wallet, isSigner: false, isWritable: true },
        { pubkey: wallet, isSigner: true, isWritable: false },
      ],
      data: Buffer.from([SPL_TOKEN_INSTRUCTION.closeAccount]),
    }));
  }

  let unsignedTransaction: string;
  try {
    const message = new TransactionMessage({ payerKey: wallet, recentBlockhash: latest.blockhash, instructions }).compileToV0Message();
    unsignedTransaction = Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
  } catch {
    return unavailable("compile_failed");
  }
  const expectation: TokenCleanupExpectation = { kind, walletPublicKey: wallet.toBase58(), accounts };
  // Never hand out a transaction our own rule set would refuse.
  const check = verifyTokenCleanupTransaction(unsignedTransaction, expectation);
  if (!check.ok) return unavailable(`self_check:${check.reason}`);
  const reclaimLamports = accounts.reduce((s, a) => s + BigInt(a.lamports), 0n);
  return { kind: "built", unsignedTransaction, lastValidBlockHeight: latest.lastValidBlockHeight, builtAt: new Date(now()).toISOString(), accounts, reclaimLamports, expectation };
}
