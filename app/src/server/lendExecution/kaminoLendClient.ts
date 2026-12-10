/**
 * kaminoLendClient — SERVER-ONLY. Builds an UNSIGNED Kamino deposit / withdraw transaction.
 *
 * Kamino's public transactions API returns the INSTRUCTIONS for the action. We do not pass its
 * ready-made transaction through; we compile our own from those instructions, because that lets us:
 *
 *   1. check every instruction against our rule set BEFORE anything is compiled;
 *   2. add a priority fee (Kamino's own transaction sets a compute limit and no price);
 *   3. keep the accounts our rule set reads as STATIC keys, so the browser — which has no RPC — can
 *      re-check the very same bytes;
 *   4. take lookup-table CONTENTS from the chain, never from the provider's response.
 *
 * The destination is not a parameter. Market and reserve come from POSITION_IDENTITY — the one
 * approved Kamino USDC reserve — and nothing a caller sends can change them.
 */
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { POSITION_IDENTITY } from "../../suggestions/klendDirectLendingPosition";
import {
  COMPUTE_BUDGET_PROGRAM_ID,
  KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT,
  KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES,
  kaminoLendStaticAccounts,
  verifyKaminoLendInstructions,
  verifyKaminoLendTransaction,
  LEND_WITHDRAW_ALL,
  type LendActionKind,
  type LendInstruction,
} from "../../suggestions/lendExecution/kaminoLendVerification";
import { rawToDecimalString } from "../../suggestions/lendExecution/lendExecutionContracts";

export const KAMINO_TRANSACTIONS_API_BASE = "https://api.kamino.finance/ktx/klend" as const;
/** Priority fee we attach, in micro-lamports per compute unit. Kamino's limit is 1,000,000 units, so this is 0.00001 SOL. */
export const KAMINO_LEND_COMPUTE_UNIT_PRICE = 10_000;
export const KAMINO_LEND_REQUEST_TIMEOUT_MS = 12_000;
/**
 * How "everything" is asked of Kamino: u64::MAX expressed in USDC's 6 decimals. Kamino turns it into
 * a receipt amount of exactly u64::MAX — the program's "all of it" — which the rule set then requires.
 * Verified against the live API 2026-11-28.
 */
export const KAMINO_WITHDRAW_ALL_AMOUNT = "18446744073709.551615" as const;
/** A Solana transaction is at most 1232 bytes on the wire. */
export const SOLANA_MAX_TRANSACTION_BYTES = 1232;
const MAX_INSTRUCTIONS = 16;
const MAX_LOOKUP_TABLES = 2;
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ROLES = ["READONLY", "WRITABLE", "READONLY_SIGNER", "WRITABLE_SIGNER"] as const;
type Role = (typeof ROLES)[number];

export interface KaminoLendBuildRpc {
  getLatestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  /** A lookup table's addresses, read from the chain. null = it does not exist. */
  getLookupTable(address: string): Promise<{ addresses: string[] } | null>;
  /**
   * What a transaction actually uses, from one simulation: compute units, and the account data it loads.
   * Optional — without it (or when it fails) the transaction keeps Kamino's own limit, as before 2026-12-04.
   */
  measureCompute?(transaction: VersionedTransaction): Promise<{ unitsConsumed: number; loadedAccountsDataSize: number | null } | null>;
  /**
   * Kamino's price refresh for the approved reserve — Scope "RefreshPriceList", built from the chain (the reserve's
   * own price chain) the way Kamino's own app builds it (2026-12-07). Optional: without it, or when it fails, the
   * transaction is built as before. The rule set accepts it only for the approved reserve's price account.
   */
  scopeRefresh?(): Promise<KaminoScopeRefresh | null>;
}

/** One instruction, as plain data: the program, its bytes, and its accounts (none of them a signer). */
export interface KaminoScopeRefresh {
  programId: string;
  data: Uint8Array;
  accounts: Array<{ address: string; writable: boolean }>;
}

/**
 * RIGHT-SIZED LIMITS (2026-12-04). Kamino's instructions ask for 1,000,000 compute units; a deposit uses ~131,000.
 * Phantom shows "This dApp could be malicious" when it cannot simulate a transaction safely, and asks for compute
 * and loaded-data limits set explicitly. We measure with one simulation, then state: units used + 40% (at least
 * +40,000), and data loaded + 10%, rounded up, never above the network's ceilings. A lower limit also lowers the
 * priority fee, which is price × limit.
 */
export function rightSizedComputeBudget(m: { unitsConsumed: number; loadedAccountsDataSize: number | null }): { unitLimit: number; loadedDataLimit: number | null } | null {
  if (!Number.isFinite(m.unitsConsumed) || !(m.unitsConsumed > 0)) return null;
  // +40% (at least +40,000): Kamino's refresh costs vary between the measurement and the real run (seen: +6%).
  const units = Math.max(m.unitsConsumed * 1.4, m.unitsConsumed + 40_000);
  const unitLimit = Math.min(KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT, Math.ceil(units / 1_000) * 1_000);
  const STEP = 256 * 1024;
  const loadedDataLimit = m.loadedAccountsDataSize != null && Number.isFinite(m.loadedAccountsDataSize) && m.loadedAccountsDataSize > 0
    ? Math.min(KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES, Math.ceil((m.loadedAccountsDataSize * 1.1) / STEP) * STEP)
    : null;
  return { unitLimit, loadedDataLimit };
}

/** ComputeBudget SetLoadedAccountsDataSizeLimit (tag 4, u32 bytes) — not in this web3.js, so written out. */
function setLoadedAccountsDataSizeLimit(bytes: number): TransactionInstruction {
  const data = Buffer.alloc(5);
  data.writeUInt8(4, 0);
  data.writeUInt32LE(bytes, 1);
  return new TransactionInstruction({ programId: new PublicKey(COMPUTE_BUDGET_PROGRAM_ID), keys: [], data });
}

export interface KaminoLendBuildRequest {
  kind: LendActionKind;
  walletPublicKey: string;
  /** USDC, raw (6 decimals) — or "all" for a withdrawal of the whole position. */
  amountRaw: string;
}

export interface KaminoLendBuildContext {
  rpc: KaminoLendBuildRpc;
  fetchImpl?: typeof fetch;
  now?: () => number;
  apiBase?: string;
  computeUnitPriceMicroLamports?: number;
  timeoutMs?: number;
}

export type KaminoLendBuildResult =
  | { kind: "built"; unsignedTransaction: string; lastValidBlockHeight: number; firstTimeSetup: boolean; builtAt: string }
  /** The wallet has nothing deposited to withdraw. */
  | { kind: "no_position" }
  | { kind: "unavailable"; reason: string };

interface ProviderAccount { address: string; role: Role }
interface ProviderInstruction { programAddress: string; data: string; accounts: ProviderAccount[] }

const unavailable = (reason: string): KaminoLendBuildResult => ({ kind: "unavailable", reason });

/** Strict shape check of the provider's response. Anything unexpected is refused, never repaired. */
export function parseKaminoInstructionResponse(body: unknown, limits: { maxAccounts?: number } = {}): { instructions: ProviderInstruction[]; lookupTableAddresses: string[] } | null {
  if (body == null || typeof body !== "object") return null;
  const b = body as { instructions?: unknown; lutsByAddress?: unknown };
  if (!Array.isArray(b.instructions) || b.instructions.length === 0 || b.instructions.length > MAX_INSTRUCTIONS) return null;
  const instructions: ProviderInstruction[] = [];
  for (const raw of b.instructions) {
    if (raw == null || typeof raw !== "object") return null;
    const ix = raw as { programAddress?: unknown; data?: unknown; accounts?: unknown };
    if (typeof ix.programAddress !== "string" || !PUBKEY_RE.test(ix.programAddress)) return null;
    if (typeof ix.data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(ix.data)) return null;
    if (!Array.isArray(ix.accounts) || ix.accounts.length > (limits.maxAccounts ?? 40)) return null;
    const accounts: ProviderAccount[] = [];
    for (const rawAccount of ix.accounts) {
      const a = rawAccount as { address?: unknown; role?: unknown } | null;
      if (a == null || typeof a.address !== "string" || !PUBKEY_RE.test(a.address)) return null;
      if (typeof a.role !== "string" || !(ROLES as readonly string[]).includes(a.role)) return null;
      accounts.push({ address: a.address, role: a.role as Role });
    }
    instructions.push({ programAddress: ix.programAddress, data: ix.data, accounts });
  }
  const tables = b.lutsByAddress == null ? {} : b.lutsByAddress;
  if (typeof tables !== "object" || Array.isArray(tables)) return null;
  const lookupTableAddresses = Object.keys(tables as Record<string, unknown>);
  if (lookupTableAddresses.length > MAX_LOOKUP_TABLES || !lookupTableAddresses.every((a) => PUBKEY_RE.test(a))) return null;
  return { instructions, lookupTableAddresses };
}

const isSigner = (role: Role) => role === "READONLY_SIGNER" || role === "WRITABLE_SIGNER";
const isWritable = (role: Role) => role === "WRITABLE" || role === "WRITABLE_SIGNER";

/** A key that is certainly not one of the transaction's accounts — used to hide a table entry from the compiler. */
function maskKey(used: Set<string>): PublicKey {
  for (;;) {
    const candidate = PublicKey.unique();
    if (!used.has(candidate.toBase58())) return candidate;
  }
}

export async function buildKaminoLendTransaction(request: KaminoLendBuildRequest, ctx: KaminoLendBuildContext): Promise<KaminoLendBuildResult> {
  const now = ctx.now ?? Date.now;
  const fetchImpl = ctx.fetchImpl ?? fetch;
  const withdrawAll = request.kind === "withdraw" && request.amountRaw === LEND_WITHDRAW_ALL;
  const amount = withdrawAll ? KAMINO_WITHDRAW_ALL_AMOUNT : rawToDecimalString(request.amountRaw, POSITION_IDENTITY.liquidityDecimals);
  const staticAccounts = kaminoLendStaticAccounts(request.walletPublicKey);
  if (amount == null || staticAccounts == null || (!withdrawAll && !/^[1-9][0-9]*$/.test(request.amountRaw))) return unavailable("invalid_request");

  // 1. Ask Kamino for the instructions. Market and reserve are ours, not the caller's.
  let status: number;
  let body: unknown;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), ctx.timeoutMs ?? KAMINO_LEND_REQUEST_TIMEOUT_MS) : null;
  try {
    const res = await fetchImpl(`${ctx.apiBase ?? KAMINO_TRANSACTIONS_API_BASE}/${request.kind}-instructions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        wallet: request.walletPublicKey,
        market: POSITION_IDENTITY.marketAddress,
        reserve: POSITION_IDENTITY.reserveAddress,
        amount,
      }),
      signal: controller?.signal,
    });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch {
    return unavailable("provider_unreachable");
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (status !== 200) {
    const code = (body as { code?: unknown } | null)?.code;
    if (request.kind === "withdraw" && code === "KLEND_OBLIGATION_NOT_FOUND") return { kind: "no_position" };
    return unavailable(`provider_http_${status}`);
  }
  const parsed = parseKaminoInstructionResponse(body);
  if (parsed == null) return unavailable("provider_malformed");

  // 2. The rule set, on Kamino's instructions as given — before anything is compiled.
  const expectation = { kind: request.kind, walletPublicKey: request.walletPublicKey, amountRaw: request.amountRaw };
  const normalized: LendInstruction[] = parsed.instructions.map((ix) => ({
    programId: ix.programAddress,
    data: Uint8Array.from(Buffer.from(ix.data, "base64")),
    accounts: ix.accounts.map((a) => ({ address: a.address, signer: isSigner(a.role) })),
  }));
  const structure = verifyKaminoLendInstructions(normalized, expectation);
  if (!structure.ok) return unavailable(`structure_${structure.reason}`);

  // 3. Our instruction list: Kamino's, plus a priority fee if it set none.
  let instructions: TransactionInstruction[];
  try {
    instructions = parsed.instructions.map((ix) => new TransactionInstruction({
      programId: new PublicKey(ix.programAddress),
      data: Buffer.from(ix.data, "base64"),
      keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.address), isSigner: isSigner(a.role), isWritable: isWritable(a.role) })),
    }));
  } catch {
    return unavailable("provider_malformed");
  }
  const hasPrice = normalized.some((ix) => ix.programId === COMPUTE_BUDGET_PROGRAM_ID && ix.data[0] === 3);
  if (!hasPrice) {
    instructions.unshift(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: ctx.computeUnitPriceMicroLamports ?? KAMINO_LEND_COMPUTE_UNIT_PRICE }));
  }

  // 3b. KAMINO'S PRICE REFRESH FIRST (2026-12-07) — as Kamino's own app does it: right after the compute budget,
  // before anything else. A refresh that cannot be had is left out; the transaction is then the one we built before.
  const withoutRefresh = instructions;
  let withRefresh: TransactionInstruction[] | null = null;
  if (ctx.rpc.scopeRefresh) {
    let refresh: KaminoScopeRefresh | null = null;
    try { refresh = await ctx.rpc.scopeRefresh(); } catch { refresh = null; }
    if (refresh) {
      try {
        const ix = new TransactionInstruction({
          programId: new PublicKey(refresh.programId),
          data: Buffer.from(refresh.data),
          keys: refresh.accounts.map((a) => ({ pubkey: new PublicKey(a.address), isSigner: false, isWritable: a.writable })),
        });
        const at = withoutRefresh.findIndex((i) => i.programId.toBase58() !== COMPUTE_BUDGET_PROGRAM_ID);
        withRefresh = [...withoutRefresh];
        withRefresh.splice(at < 0 ? withRefresh.length : at, 0, ix);
      } catch { withRefresh = null; /* malformed refresh → left out */ }
    }
  }

  // 4. Lookup tables: the provider names them, the CHAIN says what is in them.
  const used = new Set<string>();
  for (const ix of withRefresh ?? instructions) {
    used.add(ix.programId.toBase58());
    for (const k of ix.keys) used.add(k.pubkey.toBase58());
  }
  const pinned = new Set(staticAccounts);
  const realTables: AddressLookupTableAccount[] = [];
  const maskedTables: AddressLookupTableAccount[] = [];
  let blockhash: string;
  let lastValidBlockHeight: number;
  try {
    for (const address of parsed.lookupTableAddresses) {
      const table = await ctx.rpc.getLookupTable(address);
      if (table == null) return unavailable("lookup_table_unresolved");
      const key = new PublicKey(address);
      const addresses = table.addresses.map((a) => new PublicKey(a));
      const state = { deactivationSlot: BigInt("18446744073709551615"), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, authority: undefined };
      realTables.push(new AddressLookupTableAccount({ key, state: { ...state, addresses } }));
      // Hide the accounts our rule set reads, so the compiler keeps them static. Every other index is unchanged.
      maskedTables.push(new AddressLookupTableAccount({ key, state: { ...state, addresses: addresses.map((a) => (pinned.has(a.toBase58()) ? maskKey(used) : a)) } }));
    }
    ({ blockhash, lastValidBlockHeight } = await ctx.rpc.getLatestBlockhash());
  } catch {
    return unavailable("rpc_unavailable");
  }

  // 5. Compile, then prove the compiled transaction is the one we meant.
  const compile = (ixs: TransactionInstruction[]): { ok: true; base64: string; tx: VersionedTransaction } | { ok: false; reason: string } => {
    try {
      const message = new TransactionMessage({ payerKey: new PublicKey(request.walletPublicKey), recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(maskedTables);
      // Resolved with the REAL tables, every instruction must name exactly the accounts it was given.
      const keys = message.getAccountKeys({ addressLookupTableAccounts: realTables.filter((t) => message.addressTableLookups.some((l) => l.accountKey.equals(t.key))) });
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
  /** Steps 5–6 for one instruction list: compile, right-size, and the browser's own check on the bytes. */
  const finish = async (list: TransactionInstruction[]): Promise<{ ok: true; unsignedTransaction: string; firstTimeSetup: boolean } | { ok: false; reason: string }> => {
    const first = compile(list);
    if (!first.ok) return first;
    let unsignedTransaction = first.base64;

    // 5b. RIGHT-SIZE THE LIMITS from what this very transaction uses (rightSizedComputeBudget). Kamino's own unit
    // limit is replaced; a loaded-data limit is added. Any failure here keeps the first transaction, unchanged.
    if (ctx.rpc.measureCompute) {
      let measured: { unitsConsumed: number; loadedAccountsDataSize: number | null } | null = null;
      try { measured = await ctx.rpc.measureCompute(first.tx); } catch { measured = null; }
      const budget = measured ? rightSizedComputeBudget(measured) : null;
      if (budget) {
        const isLimit = (ix: TransactionInstruction) => ix.programId.toBase58() === COMPUTE_BUDGET_PROGRAM_ID && (ix.data[0] === 2 || ix.data[0] === 4);
        const sized = [
          ComputeBudgetProgram.setComputeUnitLimit({ units: budget.unitLimit }),
          ...(budget.loadedDataLimit != null ? [setLoadedAccountsDataSizeLimit(budget.loadedDataLimit)] : []),
          ...list.filter((ix) => !isLimit(ix)),
        ];
        const second = compile(sized);
        if (second.ok) unsignedTransaction = second.base64;
      }
    }

    // 6. The same check the browser will run, on the same bytes.
    const compiledCheck = verifyKaminoLendTransaction(unsignedTransaction, expectation);
    if (!compiledCheck.ok) return { ok: false, reason: `compiled_${compiledCheck.reason}` };
    return { ok: true, unsignedTransaction, firstTimeSetup: compiledCheck.firstTimeSetup };
  };
  // With Kamino's price refresh when there is one; if that cannot be built or checked, exactly as before without it.
  let done = withRefresh ? await finish(withRefresh) : null;
  if (done == null || !done.ok) done = await finish(withoutRefresh);
  if (!done.ok) return unavailable(done.reason);

  return { kind: "built", unsignedTransaction: done.unsignedTransaction, lastValidBlockHeight, firstTimeSetup: done.firstTimeSetup, builtAt: new Date(now()).toISOString() };
}
