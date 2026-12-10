/**
 * kaminoVaultClient — SERVER-ONLY. Builds an UNSIGNED Kamino Vault (any Kamino USDC vault) deposit / withdraw transaction.
 *
 * Kamino's public transactions API returns the INSTRUCTIONS — the same ones its own app sends, including the
 * farm steps (shares are staked in the vault's farm after a deposit and unstaked before a withdrawal). As in the
 * Kamino lending lane, its ready-made transaction is not passed through; we compile our own, so that:
 *
 *   1. every instruction is checked against our rule set BEFORE anything is compiled;
 *   2. the compute limits are stated and right-sized, and a priority fee is set;
 *   3. the accounts the rule set reads stay STATIC keys, so the browser — which has no RPC — re-checks the same bytes;
 *   4. the only lookup table is the vault's own, and its CONTENTS come from the chain, never from the response.
 *
 * The vault is a KaminoVaultIdentity the HANDLER read from the chain (parseKaminoVaultState) — never one a caller
 * describes. A vault with no lookup table gets a transaction with none.
 *
 * A WITHDRAWAL IS ASKED OF KAMINO IN SHARES, not USDC. The handler works out how many (kaminoVaultExecutionHandler).
 */
import { AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import {
  COMPUTE_BUDGET_PROGRAM_ID,
  KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT,
  KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES,
  LEND_WITHDRAW_ALL,
  type LendActionKind,
  type LendExpectation,
  type LendInstruction,
} from "../../suggestions/lendExecution/kaminoLendVerification";
import {
  kaminoVaultStaticAccounts,
  type KaminoVaultIdentity,
  verifyKaminoVaultInstructions,
  verifyKaminoVaultTransaction,
} from "../../suggestions/lendExecution/kaminoVaultVerification";
import { rawToDecimalString } from "../../suggestions/lendExecution/lendExecutionContracts";
import { KAMINO_WITHDRAW_ALL_AMOUNT, SOLANA_MAX_TRANSACTION_BYTES, parseKaminoInstructionResponse } from "./kaminoLendClient";

export const KAMINO_VAULT_TRANSACTIONS_API_BASE = "https://api.kamino.finance/ktx/kvault" as const;
/** Priority fee, micro-lamports per compute unit — the lend lane's own figure. */
export const KAMINO_VAULT_COMPUTE_UNIT_PRICE = 10_000;
export const KAMINO_VAULT_REQUEST_TIMEOUT_MS = 12_000;
/** The most accounts one of Kamino's vault instructions may name: the 25 fixed ones and reserves for up to 25 allocations. */
export const KAMINO_VAULT_MAX_INSTRUCTION_ACCOUNTS = 80;
/** Before measuring, and when measuring is not possible. A withdrawal that redeems from a reserve is the heaviest. */
export const KAMINO_VAULT_FALLBACK_COMPUTE_UNIT_LIMIT = 1_000_000;
/** Room left in the limits for checks a wallet may append before signing: compute units and bytes of loaded data. */
export const KAMINO_VAULT_WALLET_CHECK_HEADROOM = { computeUnits: 60_000, loadedDataBytes: 1024 * 1024 } as const;

export interface KaminoVaultBuildRpc {
  getLatestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  /** A lookup table's addresses, read from the chain. null = it does not exist. */
  getLookupTable(address: string): Promise<{ addresses: string[] } | null>;
  /** What a transaction actually uses, from one simulation. Optional: without it the fallback limit stays. */
  measureCompute?(transaction: VersionedTransaction): Promise<{ unitsConsumed: number; loadedAccountsDataSize: number | null } | null>;
}

export type KaminoVaultBuildRequest = {
  /** The vault, as read from the chain. */
  vault: KaminoVaultIdentity;
  walletPublicKey: string;
  /**
   * What the user asked for, in USDC raw (or "all") — what the RULE SET holds the transaction to. A deposit carries
   * exactly this; a withdrawal's share amount may never exceed it.
   */
  amountRaw: string;
} & ({ kind: "deposit" } | {
  kind: "withdraw";
  /** The vault shares to burn, raw (6 decimals) — or "all". This is what Kamino is asked for. */
  sharesRaw: string;
});

export interface KaminoVaultBuildContext {
  rpc: KaminoVaultBuildRpc;
  fetchImpl?: typeof fetch;
  now?: () => number;
  apiBase?: string;
  computeUnitPriceMicroLamports?: number;
  timeoutMs?: number;
}

export type KaminoVaultBuildResult =
  | { kind: "built"; unsignedTransaction: string; lastValidBlockHeight: number; opensFarmAccount: boolean; builtAt: string }
  | { kind: "unavailable"; reason: string };

const unavailable = (reason: string): KaminoVaultBuildResult => ({ kind: "unavailable", reason });
const isSigner = (role: string) => role === "READONLY_SIGNER" || role === "WRITABLE_SIGNER";
const isWritable = (role: string) => role === "WRITABLE" || role === "WRITABLE_SIGNER";

/** ComputeBudget SetLoadedAccountsDataSizeLimit (tag 4, u32 bytes) — not in this web3.js, so written out. */
function setLoadedAccountsDataSizeLimit(bytes: number): TransactionInstruction {
  const data = Buffer.alloc(5);
  data.writeUInt8(4, 0);
  data.writeUInt32LE(bytes, 1);
  return new TransactionInstruction({ programId: new PublicKey(COMPUTE_BUDGET_PROGRAM_ID), keys: [], data });
}

/**
 * PURE. Limits from one measurement: units used +40% (at least +40,000) and data loaded +10%, each with room for a
 * wallet's own checks on top, rounded up, never above the network's ceilings.
 */
export function kaminoVaultComputeBudget(m: { unitsConsumed: number; loadedAccountsDataSize: number | null }): { unitLimit: number; loadedDataLimit: number | null } | null {
  if (!Number.isFinite(m.unitsConsumed) || !(m.unitsConsumed > 0)) return null;
  const H = KAMINO_VAULT_WALLET_CHECK_HEADROOM;
  const units = Math.max(m.unitsConsumed * 1.4, m.unitsConsumed + 40_000) + H.computeUnits;
  const unitLimit = Math.min(KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT, Math.ceil(units / 1_000) * 1_000);
  const STEP = 256 * 1024;
  const loadedDataLimit = m.loadedAccountsDataSize != null && Number.isFinite(m.loadedAccountsDataSize) && m.loadedAccountsDataSize > 0
    ? Math.min(KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES, Math.ceil((m.loadedAccountsDataSize * 1.1 + H.loadedDataBytes) / STEP) * STEP)
    : null;
  return { unitLimit, loadedDataLimit };
}

/** A key that is certainly not one of the transaction's accounts — used to hide a table entry from the compiler. */
function maskKey(used: Set<string>): PublicKey {
  for (;;) {
    const candidate = PublicKey.unique();
    if (!used.has(candidate.toBase58())) return candidate;
  }
}

export async function buildKaminoVaultTransaction(request: KaminoVaultBuildRequest, ctx: KaminoVaultBuildContext): Promise<KaminoVaultBuildResult> {
  const now = ctx.now ?? Date.now;
  const fetchImpl = ctx.fetchImpl ?? fetch;
  const V = request.vault;
  const withdrawAll = request.kind === "withdraw" && request.amountRaw === LEND_WITHDRAW_ALL;
  if (!withdrawAll && !/^[1-9][0-9]{0,19}$/.test(request.amountRaw)) return unavailable("invalid_request");
  // "All" is asked for as all, in both figures — never one without the other.
  if (request.kind === "withdraw" && (request.sharesRaw === LEND_WITHDRAW_ALL) !== withdrawAll) return unavailable("invalid_request");
  if (request.kind === "withdraw" && !withdrawAll && !/^[1-9][0-9]{0,19}$/.test(request.sharesRaw)) return unavailable("invalid_request");
  const amount = request.kind === "deposit" ? rawToDecimalString(request.amountRaw, 6)
    : withdrawAll ? KAMINO_WITHDRAW_ALL_AMOUNT : rawToDecimalString(request.sharesRaw, 6);
  const staticAccounts = kaminoVaultStaticAccounts(request.walletPublicKey, V);
  if (amount == null || staticAccounts == null) return unavailable("invalid_request");

  // 1. Ask Kamino for the instructions. The vault is ours, not the caller's.
  let status: number;
  let body: unknown;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), ctx.timeoutMs ?? KAMINO_VAULT_REQUEST_TIMEOUT_MS) : null;
  try {
    const res = await fetchImpl(`${ctx.apiBase ?? KAMINO_VAULT_TRANSACTIONS_API_BASE}/${request.kind}-instructions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: request.walletPublicKey, kvault: V.vaultState, amount }),
      signal: controller?.signal,
    });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch {
    return unavailable("provider_unreachable");
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (status !== 200) return unavailable(`provider_http_${status}`);
  // A vault withdrawal names every reserve it may redeem from (51 accounts seen on Allez USDC, 2026-12-10).
  const parsed = parseKaminoInstructionResponse(body, { maxAccounts: KAMINO_VAULT_MAX_INSTRUCTION_ACCOUNTS });
  if (parsed == null) return unavailable("provider_malformed");
  // The only table a vault transaction may use is the vault's own — none, for a vault that has none.
  if (parsed.lookupTableAddresses.some((a) => a !== V.lookupTable)) return unavailable("lookup_table_not_allowed");

  // 2. The rule set, on Kamino's instructions as given — before anything is compiled.
  const expectation: LendExpectation = { kind: request.kind as LendActionKind, walletPublicKey: request.walletPublicKey, amountRaw: request.amountRaw };
  const normalized: LendInstruction[] = parsed.instructions.map((ix) => ({
    programId: ix.programAddress,
    data: Uint8Array.from(Buffer.from(ix.data, "base64")),
    accounts: ix.accounts.map((a) => ({ address: a.address, signer: isSigner(a.role) })),
  }));
  const structure = verifyKaminoVaultInstructions(normalized, expectation, V);
  if (!structure.ok) return unavailable(`structure_${structure.reason}`);
  // A withdrawal burns exactly the shares we asked Kamino for — not "about" them.
  if (request.kind === "withdraw" && !withdrawAll && structure.sharesRaw !== request.sharesRaw) return unavailable("structure_shares_changed");

  // 3. Our instruction list: Kamino's, without any compute budget of its own — ours is stated below.
  let provider: TransactionInstruction[];
  let wallet: PublicKey;
  try {
    wallet = new PublicKey(request.walletPublicKey);
    provider = parsed.instructions
      .filter((ix) => ix.programAddress !== COMPUTE_BUDGET_PROGRAM_ID)
      .map((ix) => new TransactionInstruction({
        programId: new PublicKey(ix.programAddress),
        data: Buffer.from(ix.data, "base64"),
        keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.address), isSigner: isSigner(a.role), isWritable: isWritable(a.role) })),
      }));
  } catch {
    return unavailable("provider_malformed");
  }
  const price = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: ctx.computeUnitPriceMicroLamports ?? KAMINO_VAULT_COMPUTE_UNIT_PRICE });

  // 4. The vault's lookup table: named by us, its contents from the CHAIN.
  const used = new Set<string>();
  for (const ix of provider) {
    used.add(ix.programId.toBase58());
    for (const k of ix.keys) used.add(k.pubkey.toBase58());
  }
  const pinned = new Set(staticAccounts);
  let realTable: AddressLookupTableAccount | null = null;
  let maskedTable: AddressLookupTableAccount | null = null;
  let blockhash: string;
  let lastValidBlockHeight: number;
  try {
    if (V.lookupTable != null) {
      const table = await ctx.rpc.getLookupTable(V.lookupTable);
      if (table == null) return unavailable("lookup_table_unresolved");
      const key = new PublicKey(V.lookupTable);
      const addresses = table.addresses.map((a) => new PublicKey(a));
      const state = { deactivationSlot: BigInt("18446744073709551615"), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, authority: undefined };
      realTable = new AddressLookupTableAccount({ key, state: { ...state, addresses } });
      // Hide the accounts our rule set reads, so the compiler keeps them static. Every other index is unchanged.
      maskedTable = new AddressLookupTableAccount({ key, state: { ...state, addresses: addresses.map((a) => (pinned.has(a.toBase58()) ? maskKey(used) : a)) } });
    }
    ({ blockhash, lastValidBlockHeight } = await ctx.rpc.getLatestBlockhash());
  } catch {
    return unavailable("rpc_unavailable");
  }

  // 5. Compile, then prove the compiled transaction is the one we meant.
  const compile = (unitLimit: number, loadedDataLimit: number | null): { ok: true; base64: string; tx: VersionedTransaction } | { ok: false; reason: string } => {
    try {
      const ixs = [
        ComputeBudgetProgram.setComputeUnitLimit({ units: unitLimit }),
        ...(loadedDataLimit != null ? [setLoadedAccountsDataSizeLimit(loadedDataLimit)] : []),
        price,
        ...provider,
      ];
      const message = new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(maskedTable ? [maskedTable] : []);
      // Resolved with the REAL table, every instruction must name exactly the accounts it was given.
      const keys = message.getAccountKeys({ addressLookupTableAccounts: message.addressTableLookups.length > 0 && realTable ? [realTable] : [] });
      for (let i = 0; i < ixs.length; i++) {
        const compiled = message.compiledInstructions[i];
        const want = ixs[i];
        if (keys.get(compiled.programIdIndex)?.toBase58() !== want.programId.toBase58()) return { ok: false, reason: "compile_mismatch" };
        if (compiled.accountKeyIndexes.length !== want.keys.length) return { ok: false, reason: "compile_mismatch" };
        for (let k = 0; k < want.keys.length; k++) {
          if (keys.get(compiled.accountKeyIndexes[k])?.toBase58() !== want.keys[k].pubkey.toBase58()) return { ok: false, reason: "compile_mismatch" };
        }
      }
      const tx = new VersionedTransaction(message);
      const bytes = tx.serialize();
      if (bytes.length > SOLANA_MAX_TRANSACTION_BYTES) return { ok: false, reason: "transaction_too_large" };
      return { ok: true, base64: Buffer.from(bytes).toString("base64"), tx };
    } catch {
      return { ok: false, reason: "compile_failed" };
    }
  };

  const first = compile(KAMINO_VAULT_FALLBACK_COMPUTE_UNIT_LIMIT, null);
  if (!first.ok) return unavailable(first.reason);
  let unsignedTransaction = first.base64;

  // 5b. Right-size the limits from what this very transaction uses. Any failure here keeps the first transaction.
  if (ctx.rpc.measureCompute) {
    let measured: { unitsConsumed: number; loadedAccountsDataSize: number | null } | null = null;
    try { measured = await ctx.rpc.measureCompute(first.tx); } catch { measured = null; }
    const budget = measured ? kaminoVaultComputeBudget(measured) : null;
    if (budget) {
      const second = compile(budget.unitLimit, budget.loadedDataLimit);
      if (second.ok) unsignedTransaction = second.base64;
    }
  }

  // 6. The same check the browser will run, on the same bytes.
  const check = verifyKaminoVaultTransaction(unsignedTransaction, expectation, V);
  if (!check.ok) return unavailable(`compiled_${check.reason}`);
  if (request.kind === "withdraw" && !withdrawAll && check.sharesRaw !== request.sharesRaw) return unavailable("compiled_shares_changed");

  return { kind: "built", unsignedTransaction, lastValidBlockHeight, opensFarmAccount: check.opensFarmAccount, builtAt: new Date(now()).toISOString() };
}
