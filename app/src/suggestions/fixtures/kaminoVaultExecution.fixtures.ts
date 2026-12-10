/**
 * kaminoVaultExecution.fixtures — in-app Kamino Vault deposit / withdraw (2026-12-10): any Kamino USDC vault the
 * wallet already holds ("option 1"). Most checks run on the Steakhouse vault's captures; KVI / KVM cover the rest.
 * Offline: the builder and handler run against Kamino's captured answers and a stub of the chain.
 *
 *   KVV — the rule set (what the browser re-checks before the wallet signs)
 *     KVV-1 every pinned account is the vault's or the farm's own derived address; the wallet's farm account is derived
 *     KVV-2 Kamino's six captured answers pass — staked and loose shares, a stated amount and everything, with and
 *           without opening the farm account, both withdraw instructions
 *     KVV-3 any other wallet, amount, kind, account, signer, program, order or a second action fails
 *     KVV-4 on compiled bytes: only the vault's own table, and no checked position may come from a table
 *   KVB — the builder
 *     KVB-1 our limits and price first, then Kamino's instructions unchanged; checked accounts static; inside the size limit
 *     KVB-2 limits are right-sized from a measurement, with headroom; without one the fallback stays
 *     KVB-3 Kamino is asked for the pinned vault only; anything it returns beyond the rule set is refused
 *   KVJ — the judgement of what a simulation showed, and the shares a stated amount needs
 *   KVR — staked shares, read from the wallet's farm account
 *   KVH — the handler
 *     KVH-1 kill switch off by default; malformed requests refused; the caller never names a destination
 *     KVH-2 existing positions only — shares in the wallet OR in the farm count; none → no_position
 *     KVH-3 a deposit plan states what the simulation showed; a short USDC balance is named
 *     KVH-4 a stated withdrawal is measured, then asked for in the shares that pay it
 *     KVH-5 more than the position holds is named with what it would pay; everything is by the sentinel
 *     KVH-6 a simulation that shows anything else is not offered; wiring: its own route and switch
 *   KVI — a vault's identity: derived from its address, read from its on-chain bytes, refused unless a Kamino USDC vault
 *   KVM — other vaults: one with no farm (Kamino Private Credit), a withdrawal split in parts, one naming 51 accounts
 *   KVA — in the app (the Portfolio row's Deposit / Withdraw, reusing the lend screens)
 *     KVA-1 the client asks the vault route and accepts only a vault plan
 *     KVA-2 the app's own check accepts the server's plans and refuses anything altered
 *     KVA-3 the amount field, the row's reviews, the copy, and the wiring down to the confirm sheet
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AddressLookupTableAccount, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { LEND_WITHDRAW_ALL, decodeKaminoLendTransaction, type LendExpectation, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import {
  KAMINO_FARMS_PROGRAM_ID,
  KAMINO_FARM_STAKE_SCALE,
  KAMINO_FARM_USER_STATE,
  KAMINO_VAULT_INSTRUCTION,
  KAMINO_VAULT_PROGRAM_ID,
  KAMINO_VAULT_STATE,
  KAMINO_VAULT_STEAKHOUSE_USDC,
  KAMINO_VAULT_TOKEN_PROGRAM_ID,
  KAMINO_VAULT_USDC_MINT,
  STEAKHOUSE_VAULT_IDENTITY,
  deriveKaminoVaultIdentity,
  kaminoVaultStaticAccounts,
  parseKaminoVaultState,
  type KaminoVaultIdentity,
  kaminoVaultWalletAccounts,
  verifyKaminoVaultInstructions,
  verifyKaminoVaultTransaction,
} from "../lendExecution/kaminoVaultVerification";
import { KAMINO_VAULT_MAX_SOL_COST_LAMPORTS, judgeKaminoVaultEffect, vaultSharesForUsdc } from "../lendExecution/kaminoVaultContracts";
import { KAMINO_VAULT_FALLBACK_COMPUTE_UNIT_LIMIT, KAMINO_VAULT_TRANSACTIONS_API_BASE, buildKaminoVaultTransaction, kaminoVaultComputeBudget, type KaminoVaultBuildRpc } from "../../server/lendExecution/kaminoVaultClient";
import { createKaminoVaultExecuteHandler } from "../../server/lendExecution/kaminoVaultExecutionHandler";
import type { KaminoVaultBalances, KaminoVaultSimulationRpc } from "../../server/lendExecution/kaminoVaultPlanVerification";
import { stakedVaultShares } from "../../server/lendExecution/connectionKaminoVaultRpc";
import { KAMINO_WITHDRAW_ALL_AMOUNT, SOLANA_MAX_TRANSACTION_BYTES } from "../../server/lendExecution/kaminoLendClient";
import { LEND_PLAN_ROUTE, fetchLendExecutionPlan, validateLendPlanShape } from "../lendExecution/lendExecutionClient";
import { resolveLendPlan } from "../lendExecution/lendFlow";
import { assessLendAmount } from "../lendExecution/lendAmountEntry";
import { buildKaminoVaultRowDepositReview, buildKaminoVaultRowWithdrawReview, kaminoVaultRow } from "../lendExecution/lendReviewModels";
import { yieldRowSubLabel } from "../../components/yieldPositionActions";
import { lendAvailableText, lendCompleteNote, lendFromBufferTooltip, lendRentReturnedLabel, lendTooMuchText, lendVenueValue } from "../../state/approvedCopy";
import type { LendExecutionPlan } from "../lendExecution/lendExecutionContracts";
import { STEAKHOUSE_CANDIDATE_ID, STEAKHOUSE_IDENTITY, STEAKHOUSE_POSITION_ID } from "../../wallet/steakhouseExistingPosition";
import {
  CAPTURED_VAULT, CAPTURED_VAULT_ALLEZ, CAPTURED_VAULT_LOOKUP_TABLE, CAPTURED_VAULT_LOOSE_WALLET, CAPTURED_VAULT_MORE_LOOKUP_TABLES,
  CAPTURED_VAULT_PRIVATE_CREDIT, CAPTURED_VAULT_STAKED_WALLET, type CapturedVaultInstruction,
} from "./kaminoVaultCaptured";

const STAKED = CAPTURED_VAULT_STAKED_WALLET;
const LOOSE = CAPTURED_VAULT_LOOSE_WALLET;
const OTHER = "48JvVKwFXYNEYAFqzHdbmEtE5kgYtAZzcrxTqzPwaueE";
const BLOCKHASH = "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi";
const U64_MAX = 18_446_744_073_709_551_615n;
const V = KAMINO_VAULT_STEAKHOUSE_USDC;
const SH = STEAKHOUSE_VAULT_IDENTITY;
const NO_ADDRESS = "11111111111111111111111111111111";
/** Kamino Private Credit USDC: no farm. */
const PC = deriveKaminoVaultIdentity(CAPTURED_VAULT_PRIVATE_CREDIT.vault, null, CAPTURED_VAULT_PRIVATE_CREDIT.lookupTable) as KaminoVaultIdentity;
/** Allez USDC — its farm plays no part in the captured withdrawal (the wallet's shares are loose), so none is given. */
const AZ = deriveKaminoVaultIdentity(CAPTURED_VAULT_ALLEZ.vault, null, CAPTURED_VAULT_ALLEZ.lookupTable) as KaminoVaultIdentity;
const TABLES: Record<string, readonly string[]> = { [V.lookupTable]: CAPTURED_VAULT_LOOKUP_TABLE, ...CAPTURED_VAULT_MORE_LOOKUP_TABLES };
/**
 * A vault's account as the chain holds it — built byte by byte at the documented offsets (the real accounts are
 * 62,552 bytes; only the fields the parser reads are filled). `over` breaks one thing at a time.
 */
function vaultAccount(id: KaminoVaultIdentity, over: { owner?: string; mint?: string; decimals?: number; tokenProgram?: string; sharesDecimals?: number; size?: number; discriminator?: string; tokenVault?: string } = {}) {
  const L = KAMINO_VAULT_STATE;
  const d = Buffer.alloc(over.size ?? L.size);
  Buffer.from(over.discriminator ?? L.discriminator, "hex").copy(d, 0);
  const put = (offset: number, address: string) => new PublicKey(address).toBuffer().copy(d, offset);
  put(L.baseVaultAuthority, id.baseVaultAuthority);
  put(L.tokenMint, over.mint ?? KAMINO_VAULT_USDC_MINT);
  d.writeBigUInt64LE(BigInt(over.decimals ?? 6), L.tokenMintDecimals);
  put(L.tokenVault, over.tokenVault ?? id.tokenVault);
  put(L.tokenProgram, over.tokenProgram ?? KAMINO_VAULT_TOKEN_PROGRAM_ID);
  put(L.sharesMint, id.sharesMint);
  d.writeBigUInt64LE(BigInt(over.sharesDecimals ?? 6), L.sharesMintDecimals);
  put(L.vaultLookupTable, id.lookupTable ?? NO_ADDRESS);
  put(L.vaultFarm, id.farm?.state ?? NO_ADDRESS);
  return { owner: over.owner ?? KAMINO_VAULT_PROGRAM_ID, data: Uint8Array.from(d) };
}
/** What one share paid on the day of the captures, in parts per 10,000 — only to make the stub chain's answers plausible. */
const SHARE_PRICE_BPS = 10_693n;

const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from((s.match(/../g) ?? []).map((p) => parseInt(p, 16)));
const u64 = (n: bigint) => { const b = new Uint8Array(8); let v = n; for (let i = 0; i < 8; i++) { b[i] = Number(v & 255n); v >>= 8n; } return hex(b); };
const u128 = (n: bigint) => { const b = new Uint8Array(16); let v = n; for (let i = 0; i < 16; i++) { b[i] = Number(v & 255n); v >>= 8n; } return hex(b); };

/** A captured answer as the rule set reads it. */
const toInstructions = (list: readonly CapturedVaultInstruction[]): LendInstruction[] => list.map((ix) => ({
  programId: ix.program,
  data: unhex(ix.data),
  accounts: ix.accounts.split(" ").filter(Boolean).map((a) => ({ address: a.slice(1), signer: a[0] === "s" || a[0] === "S" })),
}));
const ROLE: Record<string, string> = { r: "READONLY", w: "WRITABLE", s: "READONLY_SIGNER", S: "WRITABLE_SIGNER" };
/** A captured answer as Kamino's API sends it. */
const toProviderBody = (list: readonly CapturedVaultInstruction[], tables: string[] = [V.lookupTable]) => ({
  instructions: list.map((ix) => ({
    programAddress: ix.program,
    data: Buffer.from(unhex(ix.data)).toString("base64"),
    accounts: ix.accounts.split(" ").filter(Boolean).map((a) => ({ address: a.slice(1), role: ROLE[a[0]] })),
  })),
  lutsByAddress: Object.fromEntries(tables.map((t) => [t, []])),
});
/** The same answer for another share amount: the vault instruction's u64 and, when present, the farm unstake's u128. */
function withShares(list: readonly CapturedVaultInstruction[], shares: bigint): CapturedVaultInstruction[] {
  return list.map((ix) => {
    const kind = ix.data.slice(0, 16);
    if (ix.program === KAMINO_VAULT_PROGRAM_ID && (kind === KAMINO_VAULT_INSTRUCTION.withdraw || kind === KAMINO_VAULT_INSTRUCTION.withdrawFromAvailable)) return { ...ix, data: kind + u64(shares) };
    if (ix.program === KAMINO_FARMS_PROGRAM_ID && kind === KAMINO_VAULT_INSTRUCTION.farmUnstake) return { ...ix, data: kind + u128(shares * KAMINO_FARM_STAKE_SCALE) };
    return ix;
  });
}
const expect = (kind: "deposit" | "withdraw", walletPublicKey: string, amountRaw: string): LendExpectation => ({ kind, walletPublicKey, amountRaw });
const edit = (list: LendInstruction[], index: number, change: (ix: LendInstruction) => LendInstruction): LendInstruction[] => list.map((ix, i) => (i === index ? change(ix) : ix));
const setAccount = (ix: LendInstruction, at: number, address: string, signer = false): LendInstruction => ({ ...ix, accounts: ix.accounts.map((a, i) => (i === at ? { address, signer } : a)) });

/** Kamino's API, answering from the captures. `answer` picks the instruction list for a request. */
function provider(answer: (kind: string, amount: string, wallet: string) => { status?: number; body: unknown }) {
  const calls: Array<{ url: string; body: { wallet?: string; kvault?: string; amount?: string } & Record<string, unknown> }> = [];
  const fetchImpl = (async (url: string, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}");
    calls.push({ url: String(url), body });
    const kind = String(url).includes("deposit") ? "deposit" : "withdraw";
    const a = answer(kind, String(body.amount), String(body.wallet));
    return { status: a.status ?? 200, json: async () => a.body };
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const decimalShares = (amount: string): bigint => { const [w, f = ""] = amount.split("."); return BigInt(w) * 1_000_000n + BigInt((f + "000000").slice(0, 6)); };

type Stub = KaminoVaultBuildRpc & KaminoVaultSimulationRpc & { simulated: VersionedTransaction[] };
/**
 * A chain that holds `before`. Simulating a transaction shows `after` when given; otherwise what the transaction's
 * own vault instruction implies at the day's share price (shares burned pay USDC; USDC paid mints shares).
 */
function chain(before: Partial<KaminoVaultBalances>, after?: { lamports?: bigint; usdcRaw?: bigint; walletSharesRaw?: bigint; stakedSharesRaw?: bigint; err?: unknown }, opts: { measure?: { unitsConsumed: number; loadedAccountsDataSize: number | null } | null; table?: readonly string[] | null; vaults?: KaminoVaultIdentity[] } = {}): Stub {
  const b: KaminoVaultBalances = { lamports: 100_000_000n, usdcRaw: 50_000_000n, walletSharesRaw: 0n, stakedSharesRaw: 794_964_790n, ...before };
  const simulated: VersionedTransaction[] = [];
  return {
    simulated,
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 1000 }),
    getVaultAccount: async (address) => { const id = (opts.vaults ?? [SH, PC]).find((v) => v.vaultState === address); return id ? vaultAccount(id) : null; },
    getLookupTable: async (address) => (opts.table === null ? null : address === V.lookupTable && opts.table ? { addresses: [...opts.table] } : TABLES[address] ? { addresses: [...TABLES[address]] } : null),
    measureCompute: opts.measure === undefined ? async () => ({ unitsConsumed: 180_000, loadedAccountsDataSize: 3_000_000 }) : async () => opts.measure ?? null,
    getBalances: async () => b,
    simulate: async ({ transaction }) => {
      simulated.push(transaction);
      const none = { lamports: null, usdcRaw: null, walletSharesRaw: null, stakedSharesRaw: null };
      if (after?.err != null) return { err: after.err, ...none };
      if (after != null) return { err: null, lamports: after.lamports ?? b.lamports - 9_000n, usdcRaw: after.usdcRaw ?? b.usdcRaw, walletSharesRaw: after.walletSharesRaw ?? b.walletSharesRaw, stakedSharesRaw: after.stakedSharesRaw ?? b.stakedSharesRaw };
      const decoded = decodeKaminoLendTransaction(Buffer.from(transaction.serialize()).toString("base64"));
      const vaultIxs = decoded.ok ? decoded.instructions.filter((ix) => ix.programId === KAMINO_VAULT_PROGRAM_ID) : [];
      const vaultIx = vaultIxs[0];
      if (vaultIx == null) return { err: "no_vault_instruction", ...none };
      const amountOf = (ix: LendInstruction) => BigInt("0x" + (hex(ix.data.slice(8, 16)).match(/../g) ?? []).reverse().join(""));
      const amount = vaultIxs.some((ix) => amountOf(ix) === U64_MAX) ? U64_MAX : vaultIxs.reduce((sum, ix) => sum + amountOf(ix), 0n);
      const held = b.walletSharesRaw + b.stakedSharesRaw;
      if (hex(vaultIx.data.slice(0, 8)) === KAMINO_VAULT_INSTRUCTION.deposit) {
        // Everything ends up staked (the farm stake takes the whole share account).
        return { err: null, lamports: b.lamports - 9_000n, usdcRaw: b.usdcRaw - amount, walletSharesRaw: 0n, stakedSharesRaw: held + (amount * 10_000n) / SHARE_PRICE_BPS };
      }
      const burned = amount === U64_MAX ? held : amount;
      if (burned > held) return { err: { InstructionError: [4, "Custom"] }, ...none };
      const fromWallet = burned < b.walletSharesRaw ? burned : b.walletSharesRaw;
      return { err: null, lamports: b.lamports - 9_000n, usdcRaw: b.usdcRaw + (burned * SHARE_PRICE_BPS) / 10_000n, walletSharesRaw: b.walletSharesRaw - fromWallet, stakedSharesRaw: b.stakedSharesRaw - (burned - fromWallet) };
    },
  };
}
const on = (k: string) => (k === "KAMINO_VAULT_EXECUTION_ENABLED" ? "true" : undefined);
const body = (over: Record<string, unknown> = {}) => ({ actionId: "a1", kind: "deposit", amountRaw: "5000000", walletPublicKey: STAKED, vault: V.vaultState, ...over });
/** The staked wallet's answers, at whatever share amount Kamino is asked for. */
const stakedAnswers = (kind: string, amount: string) => ({
  body: toProviderBody(kind === "deposit" ? CAPTURED_VAULT.stakedDeposit5
    : amount === KAMINO_WITHDRAW_ALL_AMOUNT ? CAPTURED_VAULT.stakedWithdrawAll : withShares(CAPTURED_VAULT.stakedWithdraw5, decimalShares(amount))),
});

export async function runKaminoVaultExecutionFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const pda = (seeds: Array<Buffer | Uint8Array>, program: string) => PublicKey.findProgramAddressSync(seeds, new PublicKey(program))[0].toBase58();
  const key = (s: string) => new PublicKey(s).toBuffer();

  /* ---------------- KVV: the rule set ---------------- */
  add("KVV-1: the vault's token vault, authority, share mint, global config and event authority are its program's own derived addresses",
    pda([Buffer.from("token_vault"), key(V.vaultState)], KAMINO_VAULT_PROGRAM_ID) === V.tokenVault &&
    pda([Buffer.from("authority"), key(V.vaultState)], KAMINO_VAULT_PROGRAM_ID) === V.baseVaultAuthority &&
    pda([Buffer.from("shares"), key(V.vaultState)], KAMINO_VAULT_PROGRAM_ID) === V.sharesMint &&
    pda([Buffer.from("global_config")], KAMINO_VAULT_PROGRAM_ID) === V.globalConfig &&
    pda([Buffer.from("__event_authority")], KAMINO_VAULT_PROGRAM_ID) === V.eventAuthority, V.vaultState);
  add("KVV-1: the farm's vault and authority are the farm program's own derived addresses",
    pda([Buffer.from("fvault"), key(V.farmState), key(V.sharesMint)], KAMINO_FARMS_PROGRAM_ID) === V.farmVault &&
    pda([Buffer.from("authority"), key(V.farmState)], KAMINO_FARMS_PROGRAM_ID) === V.farmVaultsAuthority, V.farmState);
  const ownStaked = kaminoVaultWalletAccounts(STAKED, SH)!;
  const ownLoose = kaminoVaultWalletAccounts(LOOSE, SH)!;
  const capturedFarmAccount = CAPTURED_VAULT.stakedDeposit5[2].accounts.split(" ")[1].slice(1);
  const capturedShareAccount = CAPTURED_VAULT.stakedDeposit5[0].accounts.split(" ")[1].slice(1);
  add("KVV-1: the wallet's farm account and share account are derived — and are the ones Kamino's answer names",
    ownStaked.farmUserState === capturedFarmAccount && ownStaked.shareAccount === capturedShareAccount && ownLoose.farmUserState !== ownStaked.farmUserState &&
    kaminoVaultWalletAccounts("not-a-key", SH) === null, `${ownStaked.farmUserState} / ${ownStaked.shareAccount}`);
  add("KVV-1: the vault is the one the Portfolio's Steakhouse row is — same vault, share mint, USDC and candidate",
    V.vaultState === STEAKHOUSE_IDENTITY.vaultAddress && V.sharesMint === STEAKHOUSE_IDENTITY.shareMint && V.tokenMint === STEAKHOUSE_IDENTITY.usdcMint &&
    KAMINO_VAULT_PROGRAM_ID === STEAKHOUSE_IDENTITY.kvaultProgram && SH.farm?.state === V.farmState && SH.farm?.vault === V.farmVault && SH.farm?.authority === V.farmVaultsAuthority &&
    SH.sharesMint === V.sharesMint && SH.tokenVault === V.tokenVault && SH.baseVaultAuthority === V.baseVaultAuthority && SH.lookupTable === V.lookupTable, SH.vaultState);

  const cases: Array<[string, readonly CapturedVaultInstruction[], LendExpectation, boolean, string | null]> = [
    ["staked · withdraw 5 shares", CAPTURED_VAULT.stakedWithdraw5, expect("withdraw", STAKED, "5346708"), false, "5000000"],
    ["staked · withdraw everything", CAPTURED_VAULT.stakedWithdrawAll, expect("withdraw", STAKED, LEND_WITHDRAW_ALL), false, U64_MAX.toString()],
    ["staked · deposit 5", CAPTURED_VAULT.stakedDeposit5, expect("deposit", STAKED, "5000000"), false, null],
    ["loose · withdraw 5 shares", CAPTURED_VAULT.looseWithdraw5, expect("withdraw", LOOSE, "5000000"), false, "5000000"],
    ["loose · withdraw everything (redeems from a reserve)", CAPTURED_VAULT.looseWithdrawAll, expect("withdraw", LOOSE, LEND_WITHDRAW_ALL), false, U64_MAX.toString()],
    ["loose · deposit 5, opening the farm account", CAPTURED_VAULT.looseDeposit5, expect("deposit", LOOSE, "5000000"), true, null],
  ];
  for (const [label, captured, expectation, opensFarm, shares] of cases) {
    const r = verifyKaminoVaultInstructions(toInstructions(captured), expectation, SH);
    add(`KVV-2: Kamino's captured answer passes — ${label}`, r.ok && r.opensFarmAccount === opensFarm && r.sharesRaw === shares, r.ok ? `${captured.length} instructions` : `${r.reason} ${r.detail ?? ""}`);
  }
  add("KVV-2: the 33-account withdraw and the 22-account one are both among the captures",
    CAPTURED_VAULT.looseWithdrawAll.some((ix) => ix.data.startsWith(KAMINO_VAULT_INSTRUCTION.withdraw) && ix.accounts.split(" ").length === 33) &&
    CAPTURED_VAULT.stakedWithdraw5.some((ix) => ix.data.startsWith(KAMINO_VAULT_INSTRUCTION.withdrawFromAvailable) && ix.accounts.split(" ").length === 22), "both kinds");

  const sw5 = toInstructions(CAPTURED_VAULT.stakedWithdraw5);
  const swAll = toInstructions(CAPTURED_VAULT.stakedWithdrawAll);
  const sd5 = toInstructions(CAPTURED_VAULT.stakedDeposit5);
  const ld5 = toInstructions(CAPTURED_VAULT.looseDeposit5);
  const lwAll = toInstructions(CAPTURED_VAULT.looseWithdrawAll);
  const reason = (list: LendInstruction[], e: LendExpectation, vault: KaminoVaultIdentity = SH): string => { const r = verifyKaminoVaultInstructions(list, e, vault); return r.ok ? "ok" : r.reason; };
  const eW5 = expect("withdraw", STAKED, "5346708");
  const eD5 = expect("deposit", STAKED, "5000000");
  const eAll = expect("withdraw", STAKED, LEND_WITHDRAW_ALL);
  const transfer: LendInstruction = { programId: SystemProgram.programId.toBase58(), data: Uint8Array.from([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]), accounts: [{ address: STAKED, signer: true }, { address: OTHER, signer: false }] };
  const tampered: Array<[string, string, string]> = [
    ["another wallet's answer", reason(sd5, expect("deposit", LOOSE, "5000000")), "signer_mismatch"],
    ["a deposit of another amount", reason(sd5, expect("deposit", STAKED, "5000001")), "amount_mismatch"],
    ["a deposit when a withdrawal was asked", reason(sd5, eW5), "vault_instruction_not_allowed"],
    ["a withdrawal when a deposit was asked", reason(sw5, eD5), "vault_instruction_not_allowed"],
    ["more shares than the USDC asked for", reason(sw5, expect("withdraw", STAKED, "4999999")), "amount_out_of_bounds"],
    ["everything by the sentinel, in two parts", reason([...swAll.slice(0, 5), swAll[4], swAll[5]], eAll), "amount_mismatch"],
    ["a stated amount carrying the sentinel", reason(swAll, expect("withdraw", STAKED, "900000000")), "amount_out_of_bounds"],
    ["a System transfer added", reason([...sd5, transfer], eD5), "program_not_allowed"],
    ["a second deposit", reason([...sd5, sd5[1]], eD5), "action_count"],
    ["the USDC paid from someone else's account", reason(edit(sd5, 1, (ix) => setAccount(ix, 6, OTHER)), eD5), "account_mismatch"],
    ["the shares credited to someone else's account", reason(edit(sd5, 1, (ix) => setAccount(ix, 7, OTHER)), eD5), "account_mismatch"],
    ["another vault", reason(edit(sd5, 1, (ix) => setAccount(ix, 1, OTHER)), eD5), "vault_mismatch"],
    ["the withdrawn USDC sent to someone else's account", reason(edit(sw5, 4, (ix) => setAccount(ix, 5, OTHER)), eW5), "account_mismatch"],
    ["the wallet's USDC account among the reserve accounts", reason(edit(sd5, 1, (ix) => setAccount(ix, 14, ownStaked.usdcAccount)), eD5), "wallet_account_out_of_place"],
    ["a second signer", reason(edit(sd5, 1, (ix) => setAccount(ix, 14, OTHER, true)), eD5), "signer_mismatch"],
    ["a stake of a stated part", reason(edit(sd5, 2, (ix) => ({ ...ix, data: unhex(KAMINO_VAULT_INSTRUCTION.farmStake + u64(1_000_000n)) })), eD5), "farm_instruction_malformed"],
    ["a stake into another farm", reason(edit(sd5, 2, (ix) => setAccount(ix, 2, OTHER)), eD5), "farm_instruction_malformed"],
    ["a stake into someone else's farm account", reason(edit(sd5, 2, (ix) => setAccount(ix, 1, ownLoose.farmUserState as string)), eD5), "farm_instruction_malformed"],
    ["the stake before the deposit", reason([sd5[0], sd5[2], sd5[1]], eD5), "sequence"],
    ["a farm account opened for someone else", reason(edit(ld5, 2, (ix) => setAccount(ix, 3, OTHER)), expect("deposit", LOOSE, "5000000")), "farm_instruction_malformed"],
    ["a farm account opened and nothing staked", reason(ld5.slice(0, 3), expect("deposit", LOOSE, "5000000")), "sequence"],
    ["an unstake on a deposit", reason([...sd5, sw5[1]], eD5), "sequence"],
    ["an unstake with no return of the shares", reason(sw5.filter((_, i) => i !== 2), eW5), "sequence"],
    ["unstaked shares sent to someone else's account", reason(edit(sw5, 2, (ix) => setAccount(ix, 3, OTHER)), eW5), "farm_instruction_malformed"],
    ["more unstaked than withdrawn", reason(edit(sw5, 1, (ix) => ({ ...ix, data: unhex(KAMINO_VAULT_INSTRUCTION.farmUnstake + u128(7_000_000n * KAMINO_FARM_STAKE_SCALE)) })), eW5), "amount_out_of_bounds"],
    ["the share account closed on a stated withdrawal", reason([...sw5, swAll[5]], eW5), "sequence"],
    ["the share account closed to someone else", reason(edit(swAll, 5, (ix) => setAccount(ix, 1, OTHER)), eAll), "close_account_mismatch"],
    ["a Token transfer in place of the close", reason(edit(swAll, 5, (ix) => ({ ...ix, data: Uint8Array.from([3, 1, 0, 0, 0, 0, 0, 0, 0]) })), eAll), "close_account_mismatch"],
    ["a token account opened for another mint", reason(edit(sd5, 0, (ix) => setAccount(ix, 3, OTHER)), eD5), "token_account_setup_mismatch"],
    ["an unknown vault instruction", reason(edit(sd5, 1, (ix) => ({ ...ix, data: unhex("875cb88945487607" + u64(1n)) })), eD5), "vault_instruction_not_allowed"],
    ["an unknown farm instruction", reason(edit(sd5, 2, (ix) => ({ ...ix, data: unhex("0102030405060708") })), eD5), "farm_instruction_not_allowed"],
    ["the reserve side of a 33-account withdraw pointing at another vault", reason(edit(lwAll, 1, (ix) => setAccount(ix, 14, OTHER)), expect("withdraw", LOOSE, LEND_WITHDRAW_ALL)), "account_mismatch"],
    ["nothing but the supporting steps", reason(sd5.filter((_, i) => i !== 1), eD5), "action_count"],
  ];
  for (const [label, got, want] of tampered) add(`KVV-3: refused — ${label}`, got === want, `${got} (want ${want})`);

  /* ---------------- KVB: the builder ---------------- */
  const kamino = provider(stakedAnswers);
  const stub = chain({});
  const builtDeposit = await buildKaminoVaultTransaction({ kind: "deposit", vault: SH, walletPublicKey: STAKED, amountRaw: "5000000" }, { rpc: stub, fetchImpl: kamino.fetchImpl, now: () => 1_700_000_000_000 });
  const builtWithdraw = await buildKaminoVaultTransaction({ kind: "withdraw", vault: SH, walletPublicKey: STAKED, amountRaw: "5346708", sharesRaw: "5000000" }, { rpc: stub, fetchImpl: kamino.fetchImpl });
  const builtAll = await buildKaminoVaultTransaction({ kind: "withdraw", vault: SH, walletPublicKey: STAKED, amountRaw: LEND_WITHDRAW_ALL, sharesRaw: LEND_WITHDRAW_ALL }, { rpc: stub, fetchImpl: kamino.fetchImpl });
  const looseKamino = provider((kind, amount) => ({ body: toProviderBody(kind === "deposit" ? CAPTURED_VAULT.looseDeposit5 : amount === KAMINO_WITHDRAW_ALL_AMOUNT ? CAPTURED_VAULT.looseWithdrawAll : CAPTURED_VAULT.looseWithdraw5) }));
  const builtLooseAll = await buildKaminoVaultTransaction({ kind: "withdraw", vault: SH, walletPublicKey: LOOSE, amountRaw: LEND_WITHDRAW_ALL, sharesRaw: LEND_WITHDRAW_ALL }, { rpc: stub, fetchImpl: looseKamino.fetchImpl });
  const builtLooseDeposit = await buildKaminoVaultTransaction({ kind: "deposit", vault: SH, walletPublicKey: LOOSE, amountRaw: "5000000" }, { rpc: stub, fetchImpl: looseKamino.fetchImpl });
  const allBuilt = [builtDeposit, builtWithdraw, builtAll, builtLooseAll, builtLooseDeposit];
  add("KVB-1: all five shapes build — deposit, stated withdrawal, everything, the reserve-redeeming withdraw, a deposit that opens the farm account",
    allBuilt.every((b) => b.kind === "built") && builtLooseDeposit.kind === "built" && builtLooseDeposit.opensFarmAccount === true && builtDeposit.kind === "built" && builtDeposit.opensFarmAccount === false,
    allBuilt.map((b) => (b.kind === "built" ? "built" : b.reason)).join(", "));
  if (builtDeposit.kind === "built" && builtWithdraw.kind === "built" && builtAll.kind === "built" && builtLooseAll.kind === "built" && builtLooseDeposit.kind === "built") {
    const d = decodeKaminoLendTransaction(builtDeposit.unsignedTransaction);
    const tx = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(builtDeposit.unsignedTransaction, "base64")));
    const staticKeys = tx.message.staticAccountKeys.map((k) => k.toBase58());
    const want = sd5;
    add("KVB-1: our unit limit, loaded-data limit and price come first, then Kamino's instructions in its order, data unchanged",
      d.ok && d.instructions.length === 3 + want.length && d.instructions.slice(0, 3).map((ix) => ix.data[0]).join() === "2,4,3" &&
      d.instructions.slice(3).every((ix, i) => ix.programId === want[i].programId && hex(ix.data) === hex(want[i].data) && ix.accounts.length === want[i].accounts.length),
      d.ok ? d.instructions.map((ix) => ix.programId.slice(0, 4)).join(" ") : "undecodable");
    add("KVB-1: one signer, the wallet pays, and the only table is the vault's own",
      d.ok && d.requiredSignatures === 1 && d.feePayer === STAKED && d.lookupTableAddresses.join() === V.lookupTable, d.ok ? d.lookupTableAddresses.join() : "");
    // Every account the rule set reads by address is a static key wherever the transaction uses it at all.
    const used = new Set(sd5.flatMap((ix) => [ix.programId, ...ix.accounts.map((a) => a.address as string)]));
    const pinnedUsed = kaminoVaultStaticAccounts(STAKED, SH)!.filter((a) => used.has(a));
    add("KVB-1: every checked account the transaction uses is a static key; the reserves come from the table",
      pinnedUsed.length >= 12 && pinnedUsed.every((a) => staticKeys.includes(a)) && tx.message.addressTableLookups.length === 1 &&
      tx.message.addressTableLookups[0].writableIndexes.length + tx.message.addressTableLookups[0].readonlyIndexes.length >= 8,
      `${pinnedUsed.length} checked accounts static, ${staticKeys.length} static keys`);
    const sizes = [builtDeposit, builtWithdraw, builtAll, builtLooseAll, builtLooseDeposit].map((b) => Buffer.from(b.unsignedTransaction, "base64").length);
    add("KVB-1: every shape is inside the network's size limit, with room to spare", sizes.every((n) => n <= SOLANA_MAX_TRANSACTION_BYTES - 150), sizes.join(", "));
    add("KVB-1: each built transaction passes the browser's check, and names the shares that were asked for",
      verifyKaminoVaultTransaction(builtDeposit.unsignedTransaction, eD5, SH).ok && verifyKaminoVaultTransaction(builtAll.unsignedTransaction, eAll, SH).ok &&
      (() => { const r = verifyKaminoVaultTransaction(builtWithdraw.unsignedTransaction, eW5, SH); return r.ok && r.sharesRaw === "5000000"; })() &&
      verifyKaminoVaultTransaction(builtLooseAll.unsignedTransaction, expect("withdraw", LOOSE, LEND_WITHDRAW_ALL), SH).ok &&
      !verifyKaminoVaultTransaction(builtDeposit.unsignedTransaction, expect("deposit", STAKED, "5000001"), SH).ok &&
      !verifyKaminoVaultTransaction(builtDeposit.unsignedTransaction, expect("deposit", LOOSE, "5000000"), SH).ok, "five shapes");

    const unitLimit = (b64: string): number | null => { const x = decodeKaminoLendTransaction(b64); const ix = x.ok ? x.instructions.find((i) => i.data[0] === 2 && i.data.length === 5) : undefined; return ix ? ix.data[1] | (ix.data[2] << 8) | (ix.data[3] << 16) | (ix.data[4] << 24) : null; };
    const noMeasure = await buildKaminoVaultTransaction({ kind: "deposit", vault: SH, walletPublicKey: STAKED, amountRaw: "5000000" }, { rpc: chain({}, undefined, { measure: null }), fetchImpl: kamino.fetchImpl });
    const budget = kaminoVaultComputeBudget({ unitsConsumed: 180_000, loadedAccountsDataSize: 3_000_000 });
    add("KVB-2: limits come from the measurement — units +40% and room for a wallet's own checks, data +10% and 1 MiB",
      budget?.unitLimit === 312_000 && budget.loadedDataLimit === 4_456_448 && unitLimit(builtDeposit.unsignedTransaction) === 312_000, JSON.stringify(budget));
    add("KVB-2: without a measurement the fallback limit stays and the transaction is still offered",
      noMeasure.kind === "built" && unitLimit(noMeasure.unsignedTransaction) === KAMINO_VAULT_FALLBACK_COMPUTE_UNIT_LIMIT && kaminoVaultComputeBudget({ unitsConsumed: 0, loadedAccountsDataSize: null }) === null &&
      kaminoVaultComputeBudget({ unitsConsumed: 1_300_000, loadedAccountsDataSize: null })?.unitLimit === 1_400_000, noMeasure.kind);

    // KVV-4, on compiled bytes.
    const message = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: [new AddressLookupTableAccount({ key: new PublicKey(V.lookupTable), state: { deactivationSlot: U64_MAX, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, authority: undefined, addresses: CAPTURED_VAULT_LOOKUP_TABLE.map((a) => new PublicKey(a)) } })] });
    const table = (keyAddress: string, addresses: string[]) => new AddressLookupTableAccount({ key: new PublicKey(keyAddress), state: { deactivationSlot: U64_MAX, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, authority: undefined, addresses: addresses.map((a) => new PublicKey(a)) } });
    const recompile = (tables: AddressLookupTableAccount[]) => Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(STAKED), recentBlockhash: BLOCKHASH, instructions: message.instructions }).compileToV0Message(tables)).serialize()).toString("base64");
    const foreignTable = verifyKaminoVaultTransaction(recompile([table(OTHER, [...CAPTURED_VAULT_LOOKUP_TABLE])]), eD5, SH);
    // A table that also holds the wallet's own share account: the compiler then loads a checked position from it.
    const leaky = verifyKaminoVaultTransaction(recompile([table(V.lookupTable, [...CAPTURED_VAULT_LOOKUP_TABLE, ownStaked.shareAccount, V.vaultState])]), eD5, SH);
    add("KVV-4: a transaction using any table but the vault's own is refused", !foreignTable.ok && foreignTable.reason === "lookup_table_not_allowed", foreignTable.ok ? "ok" : foreignTable.reason);
    add("KVV-4: a checked position loaded from a table is a failure, not a pass", !leaky.ok && (leaky.reason === "account_mismatch" || leaky.reason === "token_account_setup_mismatch"), leaky.ok ? "ok" : leaky.reason);
    const legacy = verifyKaminoVaultTransaction("AAAA", eD5, SH);
    add("KVV-4: bytes that are not a transaction are refused", !legacy.ok && legacy.reason === "undecodable", legacy.ok ? "ok" : legacy.reason);
  }
  add("KVB-3: Kamino is asked for the pinned vault, this wallet and a decimal amount — USDC for a deposit, shares for a withdrawal, the 'all' figure for everything",
    kamino.calls.length >= 3 && kamino.calls.every((c) => c.body.kvault === V.vaultState && c.body.wallet === STAKED && Object.keys(c.body).sort().join() === "amount,kvault,wallet") &&
    kamino.calls[0].url === `${KAMINO_VAULT_TRANSACTIONS_API_BASE}/deposit-instructions` && kamino.calls[0].body.amount === "5" &&
    kamino.calls[1].url === `${KAMINO_VAULT_TRANSACTIONS_API_BASE}/withdraw-instructions` && kamino.calls[1].body.amount === "5" && kamino.calls[2].body.amount === KAMINO_WITHDRAW_ALL_AMOUNT,
    kamino.calls.map((c) => c.body.amount).join(", "));
  const refusal = async (answer: Parameters<typeof provider>[0], request: Parameters<typeof buildKaminoVaultTransaction>[0], rpc: Stub = chain({})): Promise<string> => {
    const r = await buildKaminoVaultTransaction(request, { rpc, fetchImpl: provider(answer).fetchImpl });
    return r.kind === "built" ? "built" : r.reason;
  };
  const depositRequest = { kind: "deposit" as const, vault: SH, walletPublicKey: STAKED, amountRaw: "5000000" };
  const withdrawRequest = { kind: "withdraw" as const, vault: SH, walletPublicKey: STAKED, amountRaw: "5346708", sharesRaw: "5000000" };
  const refused: Array<[string, string, string]> = [
    ["Kamino answers with an error", await refusal(() => ({ status: 500, body: { code: "X" } }), depositRequest), "provider_http_500"],
    ["Kamino's answer is not instructions", await refusal(() => ({ body: { ok: true } }), depositRequest), "provider_malformed"],
    ["Kamino names another lookup table", await refusal(() => ({ body: toProviderBody(CAPTURED_VAULT.stakedDeposit5, [OTHER]) }), depositRequest), "lookup_table_not_allowed"],
    ["Kamino's answer carries another amount", await refusal(() => ({ body: toProviderBody(CAPTURED_VAULT.stakedDeposit5) }), { ...depositRequest, amountRaw: "6000000" }), "structure_amount_mismatch"],
    ["Kamino's answer burns other shares than asked", await refusal(() => ({ body: toProviderBody(withShares(CAPTURED_VAULT.stakedWithdraw5, 4_000_000n)) }), withdrawRequest), "structure_shares_changed"],
    ["Kamino's answer adds a transfer", await refusal(() => ({ body: toProviderBody([...CAPTURED_VAULT.stakedDeposit5, { program: SystemProgram.programId.toBase58(), data: "020000000100000000000000", accounts: `S${STAKED} w${OTHER}` }]) }), depositRequest), "structure_program_not_allowed"],
    ["the vault's table cannot be read from the chain", await refusal(stakedAnswers, depositRequest, chain({}, undefined, { table: null })), "lookup_table_unresolved"],
    ["'all' asked in one figure and not the other", await refusal(stakedAnswers, { kind: "withdraw", vault: SH, walletPublicKey: STAKED, amountRaw: LEND_WITHDRAW_ALL, sharesRaw: "5000000" }), "invalid_request"],
    ["a share amount that is not a number", await refusal(stakedAnswers, { ...withdrawRequest, sharesRaw: "5.5" }), "invalid_request"],
  ];
  for (const [label, got, want] of refused) add(`KVB-3: nothing is built when ${label}`, got === want, `${got} (want ${want})`);

  /* ---------------- KVJ: the judgement ---------------- */
  const J = (p: Partial<Parameters<typeof judgeKaminoVaultEffect>[0]>, usdc: bigint, shares: bigint, sol: bigint) =>
    judgeKaminoVaultEffect({ kind: "deposit", amountRaw: 5_000_000n, opensFarmAccount: false, shareBalanceBeforeRaw: 0n, ...p }, usdc, shares, sol);
  add("KVJ-1: a deposit takes the amount (up to 3 raw less, never more) and credits shares worth it",
    J({}, -5_000_000n, 4_674_892n, 8_560n) === null && J({}, -4_999_997n, 4_674_892n, 8_560n) === null && J({}, -4_999_996n, 4_674_892n, 8_560n) === "asset_delta_mismatch" &&
    J({}, -5_000_001n, 4_674_892n, 8_560n) === "asset_delta_mismatch" && J({}, -5_000_000n, 0n, 8_560n) === "share_delta_mismatch" &&
    J({}, -5_000_000n, 5_000_001n, 8_560n) === "share_delta_mismatch" && J({}, -5_000_000n, 1_600_000n, 8_560n) === "share_delta_mismatch", "deposit");
  const W = { kind: "withdraw" as const };
  add("KVJ-1: a stated withdrawal arrives within 0.1% (+2 raw) and burns no more shares than USDC arrived",
    J(W, 4_999_936n, -4_675_775n, 9_310n) === null && J(W, 5_005_002n, -4_680_000n, 9_310n) === null && J(W, 5_005_003n, -4_680_000n, 9_310n) === "asset_delta_mismatch" &&
    J(W, 4_994_997n, -4_670_000n, 9_310n) === "asset_delta_mismatch" && J(W, 5_000_000n, -5_000_002n, 9_310n) === "share_delta_mismatch" && J(W, 5_000_000n, 0n, 9_310n) === "share_delta_mismatch", "withdraw");
  const A = { kind: "withdraw" as const, all: true, amountRaw: 0n, shareBalanceBeforeRaw: 794_964_790n };
  add("KVJ-1: everything means every share held is gone, and at least that many USDC arrive",
    J(A, 850_246_975n, -794_964_790n, -2_029_670n) === null && J(A, 850_246_975n, -794_964_789n, 9_000n) === "share_delta_mismatch" &&
    J(A, 794_964_789n, -794_964_790n, 9_000n) === "asset_delta_mismatch" && J(A, 2_384_894_371n, -794_964_790n, 9_000n) === "asset_delta_mismatch", "all");
  add("KVJ-2: SOL — a fee and up to two token accounts; more only when the farm account is opened; back only when everything is withdrawn",
    J({}, -5_000_000n, 4_674_892n, KAMINO_VAULT_MAX_SOL_COST_LAMPORTS.ordinary) === null && J({}, -5_000_000n, 4_674_892n, KAMINO_VAULT_MAX_SOL_COST_LAMPORTS.ordinary + 1n) === "sol_cost_too_high" &&
    J({ opensFarmAccount: true }, -5_000_000n, 4_674_892n, 7_303_290n) === null && J({ opensFarmAccount: true }, -5_000_000n, 4_674_892n, 13_000_001n) === "sol_cost_too_high" &&
    J({}, -5_000_000n, 4_674_892n, -1n) === "sol_cost_too_high" && J(W, 4_999_936n, -4_675_775n, -1n) === "sol_cost_too_high" && J(A, 850_246_975n, -794_964_790n, -3_000_001n) === "sol_cost_too_high", "sol");
  add("KVJ-3: the shares for a stated amount come from one measured rate, rounded up, never more than held",
    vaultSharesForUsdc(5_000_000n, { sharesRaw: 5_000_000n, usdcRaw: 5_346_708n }, 794_964_790n) === 4_675_775n &&
    vaultSharesForUsdc(849_000_000n, { sharesRaw: 794_964_790n, usdcRaw: 850_246_974n }, 794_964_790n) === 793_798_893n &&
    vaultSharesForUsdc(900_000_000n, { sharesRaw: 794_964_790n, usdcRaw: 850_246_974n }, 794_964_790n) === 794_964_790n &&
    vaultSharesForUsdc(5_000_000n, { sharesRaw: 0n, usdcRaw: 1n }, 1n) === null && vaultSharesForUsdc(5_000_000n, { sharesRaw: 1n, usdcRaw: 0n }, 1n) === null && vaultSharesForUsdc(0n, { sharesRaw: 1n, usdcRaw: 1n }, 1n) === null,
    String(vaultSharesForUsdc(5_000_000n, { sharesRaw: 5_000_000n, usdcRaw: 5_346_708n }, 794_964_790n)));

  /* ---------------- KVR: staked shares from the farm account ---------------- */
  const farmAccount = (staked: bigint, over: { farm?: string; owner?: string; program?: string; size?: number } = {}) => {
    const data = Buffer.alloc(over.size ?? KAMINO_FARM_USER_STATE.size);
    if (data.length >= 80) { key(over.farm ?? V.farmState).copy(data, KAMINO_FARM_USER_STATE.farmStateOffset); key(over.owner ?? STAKED).copy(data, KAMINO_FARM_USER_STATE.ownerOffset); }
    if (data.length >= KAMINO_FARM_USER_STATE.activeStakeScaledOffset + 16) Buffer.from(unhex(u128(staked))).copy(data, KAMINO_FARM_USER_STATE.activeStakeScaledOffset);
    return { owner: over.program ?? KAMINO_FARMS_PROGRAM_ID, data: Uint8Array.from(data) };
  };
  // The live account's own figure on 2026-12-10: 794.964790475575… shares, held scaled by 1e18.
  add("KVR-1: whole staked shares are read from the wallet's farm account; no account means none",
    stakedVaultShares(farmAccount(794_964_790_475_575_000_876_523_705n), STAKED, V.farmState) === 794_964_790n && stakedVaultShares(null, STAKED, V.farmState) === 0n && stakedVaultShares(farmAccount(0n), STAKED, V.farmState) === 0n, "794964790");
  add("KVR-1: an account of another program, farm or owner, or too short, is unreadable — never zero",
    stakedVaultShares(farmAccount(5n * KAMINO_FARM_STAKE_SCALE, { program: OTHER }), STAKED, V.farmState) === null && stakedVaultShares(farmAccount(5n * KAMINO_FARM_STAKE_SCALE, { farm: OTHER }), STAKED, V.farmState) === null &&
    stakedVaultShares(farmAccount(5n * KAMINO_FARM_STAKE_SCALE, { owner: OTHER }), STAKED, V.farmState) === null && stakedVaultShares(farmAccount(0n, { size: 400 }), STAKED, V.farmState) === null, "null ×4");

  /* ---------------- KVH: the handler ---------------- */
  const handler = (rpc: Stub | null, answers: Parameters<typeof provider>[0] = stakedAnswers, env: (k: string) => string | undefined = on) => {
    const p = provider(answers);
    return { calls: p.calls, run: createKaminoVaultExecuteHandler({ env, rpc, fetchImpl: p.fetchImpl, now: () => 1_700_000_000_000, planId: () => "kvault_test", solUsdPrice: async () => 150 }) };
  };
  const off = await handler(chain({}), stakedAnswers, () => undefined).run({ method: "POST", body: body() });
  const offFalse = await handler(chain({}), stakedAnswers, (k) => (k === "KAMINO_VAULT_EXECUTION_ENABLED" ? "TRUE" : undefined)).run({ method: "POST", body: body() });
  const otherSwitches = await handler(chain({}), stakedAnswers, (k) => (k === "LEND_EXECUTION_ENABLED" || k === "JUPITER_LEND_EXECUTION_ENABLED" ? "true" : undefined)).run({ method: "POST", body: body() });
  add("KVH-1: off unless its own switch is exactly \"true\" — and no other lane's switch turns it on",
    off.status === 503 && off.body.error === "execution_disabled" && offFalse.status === 503 && otherSwitches.status === 503 && otherSwitches.body.error === "execution_disabled", `${off.status}`);
  const h = handler(chain({}));
  const bad = async (b: unknown, method = "POST") => { const r = await h.run({ method, body: b }); return r.status === 200 ? "200" : `${r.status}:${r.body.error}`; };
  const malformed = [
    await bad(body(), "GET"), await bad(body({ kind: "borrow" })), await bad(body({ amountRaw: "999999" })), await bad(body({ amountRaw: "1.5" })), await bad(body({ amountRaw: "all" })),
    await bad(body({ walletPublicKey: "nope" })), await bad(body({ actionId: "" })), await bad(body({ rpcUrl: "https://example.invalid" })), await bad(body({ secretKey: "x" })),
  ];
  add("KVH-1: malformed requests are refused before any work",
    malformed.join() === "405:method_not_allowed,400:invalid_kind,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_wallet,400:invalid_action,400:arbitrary_url_not_allowed,400:credential_in_request" && h.calls.length === 0, malformed.join(" "));
  const destinations = await Promise.all(["kvault", "farm", "market", "reserve", "mint", "pool", "lookupTable", "shareMint"].map((k) => bad(body({ [k]: OTHER }))));
  add("KVH-1: the caller names the vault and nothing else about where the money goes", destinations.every((d) => d === "400:destination_not_selectable") && h.calls.length === 0, destinations[0]);
  const vaults = [await bad(body({ vault: undefined })), await bad(body({ vault: "nope" })), await bad(body({ vault: OTHER })), await bad(body({ vault: KAMINO_VAULT_USDC_MINT }))];
  add("KVH-1: a missing vault, or one that is not a Kamino USDC vault on chain, is refused before Kamino is asked",
    vaults.join() === "400:invalid_vault,400:invalid_vault,400:invalid_vault,400:invalid_vault" && h.calls.length === 0, vaults.join(" "));
  const noRpc = await handler(null).run({ method: "POST", body: body() });
  add("KVH-1: with no chain access nothing is offered", noRpc.status === 503 && noRpc.body.error === "unavailable", `${noRpc.status}`);

  const empty = handler(chain({ walletSharesRaw: 0n, stakedSharesRaw: 0n }));
  const emptyDeposit = await empty.run({ method: "POST", body: body() });
  const emptyWithdraw = await empty.run({ method: "POST", body: body({ kind: "withdraw", amountRaw: "all" }) });
  add("KVH-2: a wallet with no vault shares anywhere gets no_position — for a deposit as for a withdrawal — and Kamino is never asked",
    emptyDeposit.status === 422 && emptyDeposit.body.error === "no_position" && emptyWithdraw.status === 422 && emptyWithdraw.body.error === "no_position" && empty.calls.length === 0, `${emptyDeposit.status}/${emptyWithdraw.status}`);
  const stakedOnly = await handler(chain({ walletSharesRaw: 0n, stakedSharesRaw: 1n })).run({ method: "POST", body: body() });
  const looseOnly = await handler(chain({ walletSharesRaw: 1n, stakedSharesRaw: 0n })).run({ method: "POST", body: body() });
  add("KVH-2: shares in the farm alone, or in the wallet alone, are a position", stakedOnly.status === 200 && looseOnly.status === 200, `${stakedOnly.status}/${looseOnly.status}`);

  const depositChain = chain({});
  const deposit = await handler(depositChain).run({ method: "POST", body: body() });
  add("KVH-3: a deposit plan states the amount asked, the shares credited and the SOL the simulation saw leave, fee and rent apart",
    deposit.status === 200 && deposit.body.terms.providerId === "kamino_vault" && deposit.body.terms.venueName === "Kamino Vault" && deposit.body.terms.amountRaw === "5000000" && deposit.body.terms.amountTokens === "5" &&
    deposit.body.terms.withdrawAll === false && deposit.body.terms.firstTimeSetup === false && deposit.body.verification.simulatedAssetDeltaRaw === "-5000000" && deposit.body.terms.shareDeltaRaw === "4675956" &&
    deposit.body.terms.shareMint === V.sharesMint && deposit.body.terms.assetMint === V.tokenMint && deposit.body.terms.solCostLamports === "9000" &&
    BigInt(deposit.body.terms.networkFeeLamports) + BigInt(deposit.body.terms.accountRentLamports) === 9_000n && deposit.body.terms.solPriceUsd === 150 &&
    deposit.body.planId === "kvault_test" && deposit.body.expiresAt === new Date(1_700_000_025_000).toISOString(),
    deposit.status === 200 ? `shares ${deposit.body.terms.shareDeltaRaw}, fee ${deposit.body.terms.networkFeeLamports}` : `${deposit.status} ${deposit.body.error}`);
  const short = await handler(chain({ usdcRaw: 4_999_999n })).run({ method: "POST", body: body() });
  add("KVH-3: a deposit larger than the wallet's USDC is named with what the wallet holds", short.status === 422 && short.body.error === "insufficient_balance" && short.body.availableRaw === "4999999", `${short.status}`);
  const broke = await handler(chain({ lamports: 50_000n }, { err: { InsufficientFundsForFee: {} } })).run({ method: "POST", body: body() });
  add("KVH-3: a wallet with next to no SOL is told so, with what it holds", broke.status === 422 && broke.body.error === "insufficient_sol" && broke.body.availableRaw === "50000", `${broke.status}`);

  const w = handler(chain({}));
  const stated = await w.run({ method: "POST", body: body({ kind: "withdraw", amountRaw: "5000000" }) });
  add("KVH-4: a stated withdrawal is measured first — as many shares as the USDC asked for — then asked for in the shares that pay it",
    w.calls.length === 2 && w.calls[0].body.amount === "5" && w.calls[1].body.amount === "4.675957" && stated.status === 200 && stated.body.terms.amountRaw === "5000000" &&
    stated.body.terms.shareDeltaRaw === "-4675957" && stated.body.verification.simulatedAssetDeltaRaw === "5000000",
    stated.status === 200 ? `asked ${w.calls.map((c) => c.body.amount).join(" then ")}, arrives ${stated.body.verification.simulatedAssetDeltaRaw}` : `${stated.status} ${stated.body.error}`);
  const small = handler(chain({ stakedSharesRaw: 3_000_000n }));
  const nearAll = await small.run({ method: "POST", body: body({ kind: "withdraw", amountRaw: "3207000" }) });
  add("KVH-4: the measurement never asks for more shares than the wallet holds",
    small.calls[0]?.body.amount === "3" && nearAll.status === 200 && nearAll.body.terms.shareDeltaRaw === "-2999159", nearAll.status === 200 ? nearAll.body.terms.shareDeltaRaw ?? "" : `${nearAll.status} ${nearAll.body.error}`);
  const tooMuch = await handler(chain({ stakedSharesRaw: 3_000_000n })).run({ method: "POST", body: body({ kind: "withdraw", amountRaw: "4000000" }) });
  add("KVH-5: a withdrawal of more than the position pays is named with what it would pay", tooMuch.status === 422 && tooMuch.body.error === "insufficient_balance" && tooMuch.body.availableRaw === "3207900", `${tooMuch.status} ${tooMuch.status !== 200 ? tooMuch.body.availableRaw : ""}`);
  const e = handler(chain({}, { usdcRaw: 50_000_000n + 850_246_975n, walletSharesRaw: 0n, stakedSharesRaw: 0n, lamports: 100_000_000n + 2_029_670n }));
  const everything = await e.run({ method: "POST", body: body({ kind: "withdraw", amountRaw: "all" }) });
  add("KVH-5: everything is one request by Kamino's 'all' figure; the plan states what arrives and the rent that comes back",
    e.calls.length === 1 && e.calls[0].body.amount === KAMINO_WITHDRAW_ALL_AMOUNT && everything.status === 200 && everything.body.terms.withdrawAll === true && everything.body.terms.amountRaw === "850246975" &&
    everything.body.terms.shareDeltaRaw === "-794964790" && everything.body.terms.solCostLamports === "-2029670" && everything.body.terms.accountRentLamports.startsWith("-"),
    everything.status === 200 ? `${everything.body.terms.amountTokens} USDC, rent ${everything.body.terms.accountRentLamports}` : `${everything.status} ${everything.body.error}`);

  const wrong: Array<[string, Parameters<typeof chain>[1], Record<string, unknown>]> = [
    ["more USDC leaves than asked", { usdcRaw: 44_999_999n, stakedSharesRaw: 799_639_682n }, {}],
    ["no shares are credited", { usdcRaw: 45_000_000n }, {}],
    ["SOL leaves beyond the ceiling", { usdcRaw: 45_000_000n, stakedSharesRaw: 799_639_682n, lamports: 94_000_000n }, {}],
    ["the simulation fails", { err: { InstructionError: [4, { Custom: 1 }] } }, {}],
    ["everything leaves shares behind", { usdcRaw: 900_000_000n, stakedSharesRaw: 10n }, { kind: "withdraw", amountRaw: "all" }],
    ["a stated withdrawal brings SOL in", { usdcRaw: 55_000_000n, stakedSharesRaw: 790_288_833n, lamports: 100_000_001n }, { kind: "withdraw", amountRaw: "5000000" }],
  ];
  for (const [label, after, over] of wrong) {
    const r = await handler(chain({}, after)).run({ method: "POST", body: body(over) });
    add(`KVH-6: not offered when ${label}`, r.status === 503 && r.body.error === "unavailable", `${r.status}`);
  }
  const kaminoDown = await handler(chain({}), () => ({ status: 502, body: null })).run({ method: "POST", body: body() });
  add("KVH-6: not offered when Kamino cannot be reached", kaminoDown.status === 503 && kaminoDown.body.error === "unavailable", `${kaminoDown.status}`);
  const server = readFileSync(join(root, "server/swapExecution/executionServer.ts"), "utf8");
  const handlerSource = readFileSync(join(root, "server/lendExecution/kaminoVaultExecutionHandler.ts"), "utf8");
  add("KVH-6: wiring — its own route and its own switch on the execute server; the handler never signs or sends",
    /startsWith\("\/api\/kamino-vault-execute"\)/.test(server) && /createKaminoVaultExecuteHandler\(\{ env, rpc: createKaminoVaultRpcFromEnv\(env\)/.test(server) &&
    /KAMINO_VAULT_EXECUTION_ENABLED/.test(handlerSource) && !/sendRawTransaction|sendTransaction|\.sign\(|Keypair/.test(handlerSource) &&
    !/sendRawTransaction|sendTransaction|\.sign\(|Keypair/.test(readFileSync(join(root, "server/lendExecution/kaminoVaultClient.ts"), "utf8")) &&
    !/sendRawTransaction|sendTransaction|\.sign\(|Keypair/.test(readFileSync(join(root, "server/lendExecution/connectionKaminoVaultRpc.ts"), "utf8")), "route + switch");

  /* ---------------- KVI: a vault's identity ---------------- */
  const pcPda = (seed: string) => PublicKey.findProgramAddressSync([Buffer.from(seed), key(PC.vaultState)], new PublicKey(KAMINO_VAULT_PROGRAM_ID))[0].toBase58();
  add("KVI-1: a vault's token vault, authority and share mint are derived from its address; its farm's accounts from the farm",
    PC.tokenVault === pcPda("token_vault") && PC.baseVaultAuthority === pcPda("authority") && PC.sharesMint === pcPda("shares") &&
    CAPTURED_VAULT_PRIVATE_CREDIT.deposit1[1].accounts.split(" ")[5].slice(1) === PC.sharesMint && PC.farm === null &&
    deriveKaminoVaultIdentity("nope", null, null) === null && deriveKaminoVaultIdentity(PC.vaultState, NO_ADDRESS, null) === null && deriveKaminoVaultIdentity(PC.vaultState, PC.vaultState, null) === null,
    PC.sharesMint);
  const parsed = parseKaminoVaultState(V.vaultState, vaultAccount(SH));
  const parsedPc = parseKaminoVaultState(PC.vaultState, vaultAccount(PC));
  const noTable = deriveKaminoVaultIdentity(PC.vaultState, null, null) as KaminoVaultIdentity;
  const parsedNoTable = parseKaminoVaultState(PC.vaultState, vaultAccount(noTable));
  add("KVI-2: a vault's bytes give its identity — with its farm and lookup table, or none where it has none",
    parsed.ok && JSON.stringify(parsed.identity) === JSON.stringify(SH) && parsedPc.ok && parsedPc.identity.farm === null && parsedPc.identity.lookupTable === PC.lookupTable &&
    parsedNoTable.ok && parsedNoTable.identity.lookupTable === null, parsed.ok ? "ok" : parsed.reason);
  const refusedVault = (account: Parameters<typeof parseKaminoVaultState>[1], address = V.vaultState) => { const r = parseKaminoVaultState(address, account); return r.ok ? "ok" : r.reason; };
  const notVaults: Array<[string, string, string]> = [
    ["no account", refusedVault(null), "not_a_vault"],
    ["another program's account", refusedVault(vaultAccount(SH, { owner: OTHER })), "not_a_vault"],
    ["another layout", refusedVault(vaultAccount(SH, { size: 62_000 })), "not_a_vault"],
    ["another account type", refusedVault(vaultAccount(SH, { discriminator: "0102030405060708" })), "not_a_vault"],
    ["a vault of another token", refusedVault(vaultAccount(SH, { mint: "So11111111111111111111111111111111111111112" })), "not_usdc"],
    ["USDC with other decimals", refusedVault(vaultAccount(SH, { decimals: 9 })), "not_usdc"],
    ["the Token-2022 program", refusedVault(vaultAccount(SH, { tokenProgram: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" })), "not_usdc"],
    ["shares with other decimals", refusedVault(vaultAccount(SH, { sharesDecimals: 9 })), "unexpected_layout"],
    ["a stored token vault that is not its own", refusedVault(vaultAccount(SH, { tokenVault: OTHER })), "unexpected_layout"],
    ["another vault's bytes under this address", refusedVault(vaultAccount(PC), V.vaultState), "unexpected_layout"],
  ];
  for (const [label, got, want] of notVaults) add(`KVI-2: refused — ${label}`, got === want, `${got} (want ${want})`);

  /* ---------------- KVM: other vaults ---------------- */
  const PCW = CAPTURED_VAULT_PRIVATE_CREDIT.wallet;
  const pcD = toInstructions(CAPTURED_VAULT_PRIVATE_CREDIT.deposit1);
  const pcW = toInstructions(CAPTURED_VAULT_PRIVATE_CREDIT.withdraw3);
  const pcAll = toInstructions(CAPTURED_VAULT_PRIVATE_CREDIT.withdrawAllSplit);
  const azAll = toInstructions(CAPTURED_VAULT_ALLEZ.withdrawAll);
  const parts = pcAll.filter((ix) => ix.programId === KAMINO_VAULT_PROGRAM_ID).map((ix) => BigInt("0x" + (hex(ix.data.slice(8, 16)).match(/../g) ?? []).reverse().join("")));
  const vr = (list: LendInstruction[], e: LendExpectation, vault: KaminoVaultIdentity) => verifyKaminoVaultInstructions(list, e, vault);
  const pcDep = vr(pcD, expect("deposit", PCW, "1000000"), PC);
  const pcWd = vr(pcW, expect("withdraw", PCW, "3207912"), PC);
  const pcAllR = vr(pcAll, expect("withdraw", PCW, LEND_WITHDRAW_ALL), PC);
  const azAllR = vr(azAll, expect("withdraw", CAPTURED_VAULT_ALLEZ.wallet, LEND_WITHDRAW_ALL), AZ);
  add("KVM-1: a vault with no farm — Kamino's deposit and withdrawal pass with no farm steps", pcDep.ok && !pcDep.opensFarmAccount && pcWd.ok && pcWd.sharesRaw === "3000000",
    `${pcDep.ok ? "ok" : pcDep.reason} / ${pcWd.ok ? pcWd.sharesRaw : pcWd.reason}`);
  // A stake as the Steakhouse capture has it, signed by this wallet instead.
  const foreignStake = setAccount(sd5[2], 0, PCW, true);
  const noFarm = reason([...pcD, foreignStake], expect("deposit", PCW, "1000000"), PC);
  add("KVM-1: farm steps on a vault with no farm are refused", noFarm === "farm_instruction_not_allowed", noFarm);
  const crossed = [reason(pcD.slice(1), expect("deposit", PCW, "1000000"), SH), reason(sd5.slice(1, 2), eD5, PC)];
  add("KVM-1: one vault's instructions checked against another vault are refused", crossed.every((r) => r === "vault_mismatch"), crossed.join(" / "));
  add("KVM-2: everything, split by Kamino into two stated parts, passes — reporting all the shares together",
    parts.length === 2 && pcAllR.ok && pcAllR.sharesRaw === (parts[0] + parts[1]).toString(), pcAllR.ok ? `${pcAllR.sharesRaw}` : pcAllR.reason);
  add("KVM-2: a stated withdrawal may come in parts too — bounded by the USDC asked for, all parts together",
    reason(pcAll, expect("withdraw", PCW, (parts[0] + parts[1]).toString()), PC) === "ok" && reason(pcAll, expect("withdraw", PCW, (parts[0] + parts[1] - 1n).toString()), PC) === "amount_out_of_bounds", "parts");
  add("KVM-2: parts kept apart, or more than four, are refused",
    reason([pcAll[0], pcAll[1], pcAll[0], pcAll[2]], expect("withdraw", PCW, LEND_WITHDRAW_ALL), PC) === "sequence" &&
    reason([pcAll[0], pcAll[1], pcAll[1], pcAll[1], pcAll[1], pcAll[1]], expect("withdraw", PCW, LEND_WITHDRAW_ALL), PC) === "action_count", "apart / five");
  add("KVM-3: a withdrawal naming 51 accounts (many reserves) passes, the share account closed after it", azAllR.ok && azAllR.sharesRaw === U64_MAX.toString() && azAll[1].accounts.length === 51,
    azAllR.ok ? "ok" : azAllR.reason);
  const pcKamino = provider((kind, amount) => ({ body: toProviderBody(kind === "deposit" ? CAPTURED_VAULT_PRIVATE_CREDIT.deposit1 : amount === KAMINO_WITHDRAW_ALL_AMOUNT ? CAPTURED_VAULT_PRIVATE_CREDIT.withdrawAllSplit : CAPTURED_VAULT_PRIVATE_CREDIT.withdraw3, [PC.lookupTable as string]) }));
  const pcChain = chain({ usdcRaw: 50_000_000n, walletSharesRaw: 4_495_401_298_575n, stakedSharesRaw: 0n });
  const pcBuiltD = await buildKaminoVaultTransaction({ kind: "deposit", vault: PC, walletPublicKey: PCW, amountRaw: "1000000" }, { rpc: pcChain, fetchImpl: pcKamino.fetchImpl });
  const pcBuiltAll = await buildKaminoVaultTransaction({ kind: "withdraw", vault: PC, walletPublicKey: PCW, amountRaw: LEND_WITHDRAW_ALL, sharesRaw: LEND_WITHDRAW_ALL }, { rpc: pcChain, fetchImpl: pcKamino.fetchImpl });
  const azKamino = provider(() => ({ body: toProviderBody(CAPTURED_VAULT_ALLEZ.withdrawAll, [AZ.lookupTable as string]) }));
  const azBuilt = await buildKaminoVaultTransaction({ kind: "withdraw", vault: AZ, walletPublicKey: CAPTURED_VAULT_ALLEZ.wallet, amountRaw: LEND_WITHDRAW_ALL, sharesRaw: LEND_WITHDRAW_ALL }, { rpc: pcChain, fetchImpl: azKamino.fetchImpl });
  const size = (b: typeof azBuilt) => (b.kind === "built" ? Buffer.from(b.unsignedTransaction, "base64").length : 0);
  add("KVM-4: the builder handles them — Kamino asked for THAT vault; each built transaction inside the size limit and passing the browser's check",
    pcBuiltD.kind === "built" && pcBuiltAll.kind === "built" && azBuilt.kind === "built" && pcKamino.calls.every((c) => c.body.kvault === PC.vaultState) &&
    [pcBuiltD, pcBuiltAll, azBuilt].every((b) => size(b) > 0 && size(b) <= SOLANA_MAX_TRANSACTION_BYTES) &&
    pcBuiltD.kind === "built" && verifyKaminoVaultTransaction(pcBuiltD.unsignedTransaction, expect("deposit", PCW, "1000000"), PC).ok &&
    azBuilt.kind === "built" && verifyKaminoVaultTransaction(azBuilt.unsignedTransaction, expect("withdraw", CAPTURED_VAULT_ALLEZ.wallet, LEND_WITHDRAW_ALL), AZ).ok,
    [pcBuiltD, pcBuiltAll, azBuilt].map((b) => (b.kind === "built" ? `${size(b)}b` : b.reason)).join(", "));
  const noTableBuilt = await buildKaminoVaultTransaction({ kind: "deposit", vault: noTable, walletPublicKey: PCW, amountRaw: "1000000" },
    { rpc: pcChain, fetchImpl: provider(() => ({ body: toProviderBody(CAPTURED_VAULT_PRIVATE_CREDIT.deposit1, []) })).fetchImpl });
  const noTableNamed = await buildKaminoVaultTransaction({ kind: "deposit", vault: noTable, walletPublicKey: PCW, amountRaw: "1000000" }, { rpc: pcChain, fetchImpl: pcKamino.fetchImpl });
  add("KVM-4: a vault with no lookup table gets a transaction with none — and a table Kamino names for it is refused",
    noTableBuilt.kind === "built" && decodeKaminoLendTransaction(noTableBuilt.unsignedTransaction).ok && (decodeKaminoLendTransaction(noTableBuilt.unsignedTransaction) as { lookupTableAddresses: string[] }).lookupTableAddresses.length === 0 &&
    verifyKaminoVaultTransaction(noTableBuilt.unsignedTransaction, expect("deposit", PCW, "1000000"), noTable).ok &&
    noTableNamed.kind === "unavailable" && noTableNamed.reason === "lookup_table_not_allowed", noTableBuilt.kind === "built" ? `${size(noTableBuilt)}b` : noTableBuilt.reason);
  const pcHandler = handler(chain({ usdcRaw: 50_000_000n, walletSharesRaw: 4_495_401_298_575n, stakedSharesRaw: 0n }), (kind, amount) => ({ body: toProviderBody(
    kind === "deposit" ? CAPTURED_VAULT_PRIVATE_CREDIT.deposit1 : amount === KAMINO_WITHDRAW_ALL_AMOUNT ? CAPTURED_VAULT_PRIVATE_CREDIT.withdrawAllSplit : withShares(CAPTURED_VAULT_PRIVATE_CREDIT.withdraw3, decimalShares(amount)),
    [PC.lookupTable as string]) }));
  const pcDeposit = await pcHandler.run({ method: "POST", body: body({ walletPublicKey: PCW, vault: PC.vaultState, amountRaw: "1000000" }) });
  const pcStated = await pcHandler.run({ method: "POST", body: body({ walletPublicKey: PCW, vault: PC.vaultState, kind: "withdraw", amountRaw: "3000000" }) });
  const pcEverything = await pcHandler.run({ method: "POST", body: body({ walletPublicKey: PCW, vault: PC.vaultState, kind: "withdraw", amountRaw: "all" }) });
  add("KVM-5: the handler serves a vault with no farm — and its plans say so (no farm) and pass the app's own check",
    pcDeposit.status === 200 && pcDeposit.body.terms.vaultAddress === PC.vaultState && pcDeposit.body.terms.vaultFarm === null && pcDeposit.body.terms.vaultLookupTable === PC.lookupTable &&
    pcStated.status === 200 && resolveLendPlan({ ok: true, plan: pcDeposit.body as unknown as LendExecutionPlan }, { venue: "kamino_vault", vault: PC.vaultState, kind: "deposit", amountRaw: "1000000", walletPublicKey: PCW, nowMs: 1_700_000_000_000 }).ok &&
    resolveLendPlan({ ok: true, plan: pcStated.body as unknown as LendExecutionPlan }, { venue: "kamino_vault", vault: PC.vaultState, kind: "withdraw", amountRaw: "3000000", walletPublicKey: PCW, nowMs: 1_700_000_000_000 }).ok,
    `${pcDeposit.status}/${pcStated.status}`);
  // The same split answer for a wallet whose every share it burns: then it IS everything, and the app holds the parts
  // to the shares the plan says left.
  const partsTotal = parts.reduce((a, b) => a + b, 0n);
  const pcWhole = handler(chain({ usdcRaw: 50_000_000n, walletSharesRaw: partsTotal, stakedSharesRaw: 0n }), () => ({ body: toProviderBody(CAPTURED_VAULT_PRIVATE_CREDIT.withdrawAllSplit, [PC.lookupTable as string]) }));
  const whole = await pcWhole.run({ method: "POST", body: body({ walletPublicKey: PCW, vault: PC.vaultState, kind: "withdraw", amountRaw: "all" }) });
  const wholeCtx = { venue: "kamino_vault" as const, vault: PC.vaultState, kind: "withdraw" as const, amountRaw: "all", walletPublicKey: PCW, nowMs: 1_700_000_000_000 };
  add("KVM-5: everything in stated parts is offered when the parts burn every share — and the app holds the parts to the shares the plan states",
    whole.status === 200 && whole.body.terms.shareDeltaRaw === (-partsTotal).toString() && resolveLendPlan({ ok: true, plan: whole.body as unknown as LendExecutionPlan }, wholeCtx).ok &&
    !resolveLendPlan({ ok: true, plan: { ...(whole.body as unknown as LendExecutionPlan), terms: { ...whole.body.terms, shareDeltaRaw: (-partsTotal + 1n).toString() } } }, wholeCtx).ok,
    whole.status === 200 ? whole.body.terms.shareDeltaRaw : `${whole.status}`);
  add("KVM-5: Kamino's \"everything\" that leaves shares behind (capped at what the vault can pay now) is not offered as everything",
    pcEverything.status === 503 && pcEverything.body.error === "unavailable", `${pcEverything.status}`);

  /* ---------------- KVA: in the app ---------------- */
  const rows = readFileSync(join(root, "components/PortfolioYieldStrategies.tsx"), "utf8");
  const asFetch = (status: number, json: unknown) => { const seen: string[] = []; return { seen, fetchImpl: (async (url: string) => { seen.push(String(url)); return { status, ok: status >= 200 && status < 300, json: async () => json }; }) as unknown as typeof fetch }; };
  if (deposit.status === 200 && stated.status === 200 && everything.status === 200) {
    const net = asFetch(200, deposit.body);
    let sentBody: Record<string, unknown> = {};
    const spy = (async (url: string, init?: { body?: string }) => { sentBody = JSON.parse(init?.body ?? "{}"); return net.fetchImpl(url); }) as unknown as typeof fetch;
    const fetched = await fetchLendExecutionPlan({ venue: "kamino_vault", vault: V.vaultState, actionId: "a1", kind: "deposit", amountRaw: "5000000", walletPublicKey: STAKED }, { fetchImpl: spy, apiBase: "" });
    let jupiterBody: Record<string, unknown> = {};
    await fetchLendExecutionPlan({ venue: "jupiter_lend", vault: V.vaultState, actionId: "a1", kind: "deposit", amountRaw: "5000000", walletPublicKey: STAKED },
      { fetchImpl: (async (_u: string, init?: { body?: string }) => { jupiterBody = JSON.parse(init?.body ?? "{}"); return { status: 503, ok: false, json: async () => ({}) }; }) as unknown as typeof fetch, apiBase: "" });
    add("KVA-1: the vault goes with a vault request — and with no other venue's", sentBody.vault === V.vaultState && !("vault" in jupiterBody), JSON.stringify(sentBody));
    add("KVA-1: the client asks the vault's own route and accepts a vault plan",
      LEND_PLAN_ROUTE.kamino_vault === "/api/kamino-vault-execute" && net.seen.join() === "/api/kamino-vault-execute" && fetched.ok && LEND_PLAN_ROUTE.kamino === "/api/lend-execute" && LEND_PLAN_ROUTE.jupiter_lend === "/api/jupiter-lend-execute", net.seen.join());
    const plan = deposit.body as unknown as LendExecutionPlan;
    add("KVA-1: a plan of another venue, or one that leaves out the share figures, is not a vault plan",
      validateLendPlanShape(plan, "kamino_vault") === null && validateLendPlanShape(plan, "kamino") === "invalid_plan" && validateLendPlanShape(plan, "jupiter_lend") === "invalid_plan" &&
      validateLendPlanShape({ ...plan, terms: { ...plan.terms, shareDeltaRaw: undefined } }, "kamino_vault") === "invalid_plan" &&
      validateLendPlanShape({ ...plan, terms: { ...plan.terms, shareMint: "" } }, "kamino_vault") === "invalid_plan" &&
      validateLendPlanShape({ ...plan, terms: { ...plan.terms, vaultAddress: undefined } }, "kamino_vault") === "invalid_plan" &&
      validateLendPlanShape({ ...plan, terms: { ...plan.terms, vaultFarm: 5 as unknown as string } }, "kamino_vault") === "invalid_plan" &&
      validateLendPlanShape({ ...plan, terms: { ...plan.terms, vaultLookupTable: undefined } }, "kamino_vault") === "invalid_plan", "shape");
    const ctx = (kind: "deposit" | "withdraw", amountRaw: string, wallet = STAKED, vault: string = V.vaultState) => ({ venue: "kamino_vault" as const, vault, kind, amountRaw, walletPublicKey: wallet, nowMs: 1_700_000_000_000 });
    const accept = (p: unknown, c: ReturnType<typeof ctx>) => { const r = resolveLendPlan({ ok: true, plan: p as LendExecutionPlan }, c); return r.ok ? "ok" : r.failure; };
    add("KVA-2: the app's own check accepts the server's deposit, stated withdrawal and withdrawal of everything",
      accept(deposit.body, ctx("deposit", "5000000")) === "ok" && accept(stated.body, ctx("withdraw", "5000000")) === "ok" && accept(everything.body, ctx("withdraw", "all")) === "ok", "three plans");
    const t = plan.terms;
    const altered: Array<[string, string]> = [
      ["asked for another amount", accept(plan, ctx("deposit", "6000000"))],
      ["asked by another wallet", accept(plan, ctx("deposit", "5000000", LOOSE))],
      ["asked as a withdrawal", accept(plan, ctx("withdraw", "5000000"))],
      ["a stated amount that is not the one asked", accept({ ...plan, terms: { ...t, amountRaw: "4000000" } }, ctx("deposit", "5000000"))],
      ["more USDC leaving than the amount", accept({ ...plan, verification: { ...plan.verification, simulatedAssetDeltaRaw: "-5000001" } }, ctx("deposit", "5000000"))],
      ["no shares credited", accept({ ...plan, terms: { ...t, shareDeltaRaw: "0" } }, ctx("deposit", "5000000"))],
      ["a fee that is not the transaction's own", accept({ ...plan, terms: { ...t, networkFeeLamports: "1" } }, ctx("deposit", "5000000"))],
      ["a SOL cost over the ceiling", accept({ ...plan, terms: { ...t, solCostLamports: "5000001", accountRentLamports: (5_000_001n - BigInt(t.networkFeeLamports)).toString() }, verification: { ...plan.verification, simulatedSolCostLamports: "5000001" } }, ctx("deposit", "5000000"))],
      ["another share mint", accept({ ...plan, terms: { ...t, shareMint: OTHER } }, ctx("deposit", "5000000"))],
      ["asked about another vault", accept(plan, ctx("deposit", "5000000", STAKED, PC.vaultState))],
      ["a plan stating another vault", accept({ ...plan, terms: { ...t, vaultAddress: PC.vaultState } }, ctx("deposit", "5000000"))],
      ["a plan stating another farm", accept({ ...plan, terms: { ...t, vaultFarm: OTHER } }, ctx("deposit", "5000000"))],
      ["a plan stating no farm for a transaction with farm steps", accept({ ...plan, terms: { ...t, vaultFarm: null } }, ctx("deposit", "5000000"))],
      ["a plan stating another lookup table", accept({ ...plan, terms: { ...t, vaultLookupTable: OTHER } }, ctx("deposit", "5000000"))],
      ["asked with no vault at all", accept(plan, { ...ctx("deposit", "5000000"), vault: undefined as unknown as string })],
      ["a first-time-setup flag", accept({ ...plan, terms: { ...t, firstTimeSetup: true } }, ctx("deposit", "5000000"))],
      ["another transaction under the same terms", accept({ ...plan, unsignedTransaction: (stated.body as unknown as LendExecutionPlan).unsignedTransaction }, ctx("deposit", "5000000"))],
      ["a stated withdrawal whose shares are not the transaction's", accept({ ...stated.body, terms: { ...stated.body.terms, shareDeltaRaw: "-4675000" } }, ctx("withdraw", "5000000"))],
      ["rent coming back on a stated withdrawal", accept({ ...stated.body, terms: { ...stated.body.terms, accountRentLamports: "-1", solCostLamports: (BigInt(stated.body.terms.networkFeeLamports) - 1n).toString() }, verification: { ...stated.body.verification, simulatedSolCostLamports: (BigInt(stated.body.terms.networkFeeLamports) - 1n).toString() } }, ctx("withdraw", "5000000"))],
    ];
    for (const [label, got] of altered) add(`KVA-2: refused — ${label}`, got === "verification_failed", got);
    add("KVA-2: a plan past its time is expired, not failed", accept(plan, { ...ctx("deposit", "5000000"), nowMs: 1_700_000_025_000 }) === "expired", "expired");
    add("KVA-2: the same plan is not accepted as a Kamino lending or a Jupiter Lend plan",
      resolveLendPlan({ ok: true, plan }, { kind: "deposit", amountRaw: "5000000", walletPublicKey: STAKED, nowMs: 1_700_000_000_000 }).ok === false &&
      resolveLendPlan({ ok: true, plan }, { venue: "jupiter_lend", kind: "deposit", amountRaw: "5000000", walletPublicKey: STAKED, nowMs: 1_700_000_000_000 }).ok === false, "other venues");
    add("KVA-2: a plan for everything by the sentinel is accepted (it names no number; the server judged it against the balance)",
      accept(everything.body, ctx("withdraw", "all")) === "ok", "sentinel");
  } else {
    add("KVA: the handler's plans were available to check in the app", false, `${deposit.status}/${stated.status}/${everything.status}`);
  }
  const refusedByServer = resolveLendPlan({ ok: false, error: "no_position" }, { venue: "kamino_vault", vault: V.vaultState, kind: "deposit", amountRaw: "5000000", walletPublicKey: STAKED, nowMs: 0 });
  add("KVA-2: the server's refusals reach the screen as themselves", !refusedByServer.ok && refusedByServer.failure === "no_position", refusedByServer.ok ? "ok" : refusedByServer.failure);

  const max = assessLendAmount({ venue: "kamino_vault", kind: "withdraw", availableRaw: "850246975" }, "", true);
  const tiny = assessLendAmount({ venue: "kamino_vault", kind: "withdraw", availableRaw: "400000" }, "", true);
  const part = assessLendAmount({ venue: "kamino_vault", kind: "withdraw", availableRaw: "850246975" }, "100", false);
  const nearly = assessLendAmount({ venue: "kamino_vault", kind: "withdraw", availableRaw: "850246975" }, "849.9", false);
  const dep = assessLendAmount({ venue: "kamino_vault", kind: "deposit", availableRaw: "50000000", aboveBufferRaw: "20000000", apyPct: 3.93, priceUsd: 1 }, "30", false);
  add("KVA-3: Max withdraws everything — also from a position under 1 USDC — and nothing says a Kamino account closes",
    max.state === "ok" && max.amountRaw === "all" && max.closesAccount === false && tiny.state === "ok" && tiny.amountRaw === "all" && part.state === "ok" && part.amountRaw === "100000000" &&
    nearly.state === "ok" && nearly.amountRaw === "all" && nearly.closesAccount === false, `${max.amountRaw}/${tiny.amountRaw}/${part.amountRaw}/${nearly.amountRaw}`);
  add("KVA-3: a deposit beyond the wallet's spare USDC says how much is Safety Buffer money, as on the other rows",
    dep.state === "ok" && dep.amountRaw === "30000000" && dep.fromBufferRaw === "10000000" && dep.staysInWalletRaw === "20000000" && dep.estYearlyUsd != null && Math.abs(dep.estYearlyUsd - 1.179) < 1e-9, `${dep.fromBufferRaw}`);
  const ref = { address: V.vaultState, name: "Steakhouse USDC" };
  const depositReview = buildKaminoVaultRowDepositReview({ id: "row-deposit:x", vault: ref, walletUsdcRaw: "50000000", aboveBufferRaw: "20000000", apyPct: 3.93, priceUsd: 1 });
  const withdrawReview = buildKaminoVaultRowWithdrawReview({ id: "row-withdraw:x", vault: ref, positionRaw: "850246975", priceUsd: 1 });
  add("KVA-3: the row's two reviews are vault reviews with an amount field",
    depositReview.venue === "kamino_vault" && depositReview.amountEntry?.venue === "kamino_vault" && depositReview.kind === "deposit" && depositReview.apyText === "~3.93%" && depositReview.keyFacts.length === 0 &&
    withdrawReview.venue === "kamino_vault" && withdrawReview.amountEntry?.venue === "kamino_vault" && withdrawReview.amountEntry?.availableRaw === "850246975" && withdrawReview.apyText === null &&
    depositReview.vault === ref && withdrawReview.vault === ref && depositReview.title === "Deposit USDC into the Steakhouse USDC vault" && withdrawReview.title === "Withdraw USDC from the Steakhouse USDC vault",
    `${depositReview.title} / ${withdrawReview.title}`);
  const shRow = { id: STEAKHOUSE_POSITION_ID, source: "kamino", type: "protocol", candidateId: STEAKHOUSE_CANDIDATE_ID, mint: STEAKHOUSE_IDENTITY.usdcMint, name: "Steakhouse USDC", amount: "850246975", uiAmount: 850.246975,
    curatedLending: { productName: "Steakhouse USDC" } };
  const genericRow = { id: `kamino-vault-${PC.vaultState}`, source: "kamino", type: "protocol", mint: KAMINO_VAULT_USDC_MINT, name: "Kamino Private Credit USDC", amount: "3.207912", uiAmount: 3.2079126 };
  const sh = kaminoVaultRow(shRow), generic = kaminoVaultRow(genericRow);
  add("KVA-3: every Kamino USDC vault row is a vault row — the Steakhouse row with its exact amount, any other from its USDC amount, rounded down",
    sh?.vault.address === V.vaultState && sh.vault.name === "Steakhouse USDC" && sh.withdrawableRaw === "850246975" &&
    generic?.vault.address === PC.vaultState && generic.vault.name === "Kamino Private Credit USDC" && generic.withdrawableRaw === "3207912", `${sh?.withdrawableRaw} / ${generic?.withdrawableRaw}`);
  add("KVA-3: not a vault row — another mint, another source, a malformed id, the Kamino lending row; an unvalued or empty vault row offers no Withdraw",
    kaminoVaultRow({ ...genericRow, mint: STEAKHOUSE_IDENTITY.shareMint }) === null && kaminoVaultRow({ ...genericRow, source: "wallet" }) === null &&
    kaminoVaultRow({ ...genericRow, id: "kamino-vault-nope" }) === null && kaminoVaultRow({ ...genericRow, id: "kamino-usdc-lending" }) === null &&
    kaminoVaultRow({ ...shRow, uiAmount: undefined })?.withdrawableRaw === null && kaminoVaultRow({ ...genericRow, uiAmount: 0 })?.withdrawableRaw === null &&
    kaminoVaultRow({ ...genericRow, name: "" })?.vault.name === null, "rows");
  add("KVA-3: Kamino rows name where: \"Kamino · SOL/BTC Market\" for its USDC lending, \"Kamino · Allez USDC\" for a vault; other rows keep their protocol",
    yieldRowSubLabel({ ...genericRow, protocol: "Kamino" }) === "Kamino · Kamino Private Credit USDC" &&
    yieldRowSubLabel({ ...shRow, protocol: "Kamino" }) === "Kamino · Steakhouse USDC" &&
    yieldRowSubLabel({ ...genericRow, protocol: "Kamino", name: "" }) === "Kamino vault" &&
    yieldRowSubLabel({ id: "kamino-usdc-lending", source: "kamino", protocol: "Kamino", candidateId: "kamino_usdc_lending" }) === "Kamino · SOL/BTC Market" &&
    yieldRowSubLabel({ id: "kamino-other", source: "kamino", protocol: "Kamino" }) === "Kamino" &&
    yieldRowSubLabel({ id: "jupiter-lend-usdc", source: "jupiter", protocol: "Jupiter Lend" }) === "Jupiter Lend" &&
    /subLabel=\{yieldRowSubLabel\}/.test(rows), yieldRowSubLabel({ ...genericRow, protocol: "Kamino" }) ?? "");
  add("KVA-3: the copy names the vault by its own name wherever the screens name a place",
    lendVenueValue("kamino_vault", "Allez USDC") === "Allez USDC (Kamino vault)" && lendVenueValue("kamino_vault") === "Kamino vault" &&
    lendAvailableText("withdraw", "1.99", "kamino_vault", "Allez USDC") === "Available: 1.99 USDC" &&
    lendAvailableText("withdraw", "1.99", "kamino_vault") === "Available: 1.99 USDC" &&
    lendAvailableText("deposit", "50.00", "kamino_vault", "Allez USDC") === "In wallet: 50.00 USDC" &&
    lendTooMuchText("withdraw", "850.24", "kamino_vault", "Allez USDC") === "You have 850.24 USDC in the Allez USDC vault." &&
    lendCompleteNote("deposit", "kamino_vault", "Allez USDC") === "Your USDC was deposited into the Allez USDC vault." && lendCompleteNote("withdraw", "kamino_vault", "Allez USDC") === lendCompleteNote("withdraw") &&
    lendFromBufferTooltip("kamino_vault", "Allez USDC") === "This part still counts toward your Safety Buffer while it can be withdrawn from the Allez USDC vault." &&
    lendRentReturnedLabel("kamino_vault") === "Account rent returned" && lendRentReturnedLabel() === "Kamino account rent returned" &&
    lendRentReturnedLabel("jupiter_lend") === "Kamino account rent returned", lendVenueValue("kamino_vault", "Allez USDC"));
  add("KVA-3: the Kamino and Jupiter Lend lines read exactly as before",
    lendVenueValue() === "Kamino USDC lending" && lendVenueValue("jupiter_lend") === "Jupiter Lend USDC" && lendAvailableText("withdraw", "1.00") === "Available: 1.00 USDC" &&
    lendAvailableText("withdraw", "1.00", "jupiter_lend") === "Available: 1.00 USDC" && lendTooMuchText("withdraw", "1.00") === "You have 1.00 USDC in Kamino." &&
    lendTooMuchText("withdraw", "1.00", "jupiter_lend") === "You have 1.00 USDC in Jupiter Lend.", "unchanged");
  const sheet = readFileSync(join(root, "components/lend/LendConfirmSheet.tsx"), "utf8");
  const modal = readFileSync(join(root, "components/lend/LendReviewModal.tsx"), "utf8");
  const flow = readFileSync(join(root, "components/lend/LendFlowSection.tsx"), "utf8");
  add("KVA-3: wiring — every vault row offers Deposit and Withdraw outside Demo Mode only; the review hands the vault down; the flow sends and checks it",
    /const vaultRow = demo \? null : kaminoVaultRow\(p\);/.test(rows) && /vault: vaultRow\.vault, walletUsdcRaw/.test(rows) && /vault: vaultRow\.vault, positionRaw: vaultRaw/.test(rows) && /disabled: vaultRaw == null/.test(rows) &&
    /<LendVaultContext\.Provider value=\{vault\}>/.test(modal) && (flow.match(/planFetcher\(\{ venue, actionId, kind, amountRaw, walletPublicKey(: wallet)?, vault \}/g) ?? []).length === 2 &&
    (flow.match(/resolveLendPlan\([^;]*\{ venue, kind, amountRaw, walletPublicKey(: wallet)?, vault, nowMs/g) ?? []).length === 2 &&
    /\{lendVenueValue\(venue, vaultName\)\}/.test(sheet) && /\{lendCompleteNote\(kind, venue, vaultName\)\}/.test(sheet) &&
    /venue === "kamino" \|\| venue === "kamino_vault" \? resolveProtocolIcon\("kamino\.svg"\) : null/.test(sheet) && /\{rentReturned \? lendRentReturnedLabel\(venue\) : LEND_ACCOUNT_RENT_LABEL\}/.test(sheet) &&
    /venue\?: "kamino" \| "jupiter_lend" \| "kamino_vault";/.test(modal), "rows → modal → sheet");

  return checks;
}
