/**
 * jupiterLendExecution.fixtures — in-app Jupiter Lend USDC deposit / withdraw, server side (2026-12-09).
 * Offline: the builder and handler run against a stub of the chain; nothing here reaches a network.
 *
 *   JLV — the rule set (what the browser re-checks before the wallet signs)
 *     JLV-1 the pinned instruction for a wallet is the one Jupiter's own API returned (captured 2026-12-09)
 *     JLV-2 a built deposit, withdrawal and withdrawal of everything pass
 *     JLV-3 any other amount, kind, account, signer, program or a second action fails
 *     JLV-4 only the compute budget and "create my own token account" may accompany the action
 *   JLB — the builder
 *     JLB-1 shape: limits, price, the destination token account, the action — no lookup table, room left for the wallet's checks
 *     JLB-2 limits are right-sized from a measurement, with headroom; without one the fallback stays
 *   JLJ — the judgement of what a simulation showed
 *   JLH — the handler
 *     JLH-1 kill switch off by default; malformed requests refused; the caller never names a destination
 *     JLH-2 existing positions only: no jlUSDC → no_position, for a deposit as for a withdrawal
 *     JLH-3 a plan states what the simulation showed; a short USDC balance is named with what the wallet holds
 *     JLH-4 a simulation that shows anything else is not offered
 *     JLH-5 wiring: its own route and switch; no provider is called
 *   JLA — in the app (the Portfolio row's Deposit / Withdraw, reusing the Kamino screens)
 *     JLA-1 the client asks the Jupiter Lend route and accepts only a Jupiter Lend plan; Kamino is untouched
 *     JLA-2 the app's own check accepts the server's plans and refuses anything altered
 *     JLA-3 the amount field: Max withdraws everything even from a position under 1 USDC; nothing "closes"
 *     JLA-4 the row's reviews, the copy, and the wiring from the Portfolio row down to the confirm sheet
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { decodeKaminoLendTransaction, type LendInstruction } from "../lendExecution/kaminoLendVerification";
import {
  JUPITER_LEND_INSTRUCTION,
  JUPITER_LEND_PROGRAM_ID,
  JUPITER_LEND_ROW_CANDIDATE_ID,
  JUPITER_LEND_USDC_ACCOUNTS,
  SPL_TOKEN_PROGRAM_ID,
  jupiterLendInstructionAccounts,
  jupiterLendInstructionData,
  jupiterLendWalletAccounts,
  verifyJupiterLendInstructions,
  verifyJupiterLendTransaction,
} from "../lendExecution/jupiterLendVerification";
import { JUPITER_LEND_MAX_SOL_COST_LAMPORTS, judgeJupiterLendEffect } from "../lendExecution/jupiterLendContracts";
import { JUPITER_LEND_FALLBACK_COMPUTE_UNIT_LIMIT, JUPITER_LEND_WALLET_CHECK_HEADROOM, buildJupiterLendTransaction, jupiterLendComputeBudget, type JupiterLendBuildRpc } from "../../server/lendExecution/jupiterLendClient";
import { createJupiterLendExecuteHandler } from "../../server/lendExecution/jupiterLendExecutionHandler";
import type { JupiterLendBalances, JupiterLendSimulationRpc } from "../../server/lendExecution/jupiterLendPlanVerification";
import { LEND_PLAN_ROUTE, fetchLendExecutionPlan, validateLendPlanShape } from "../lendExecution/lendExecutionClient";
import { resolveLendPlan } from "../lendExecution/lendFlow";
import { assessLendAmount } from "../lendExecution/lendAmountEntry";
import { buildJupiterLendRowDepositReview, buildJupiterLendRowWithdrawReview, buildLendRowWithdrawReview } from "../lendExecution/lendReviewModels";
import { lendAvailableText, lendCompleteNote, lendFromBufferTooltip, lendTooMuchText, lendVenueValue } from "../../state/approvedCopy";
import type { LendExecutionPlan } from "../lendExecution/lendExecutionContracts";
import { JUPITER_LEND_CANDIDATE_ID, JUPITER_LEND_IDENTITY, buildJupiterLendExistingPosition, toJupiterLendWalletPosition } from "../../wallet/jupiterLendExistingPosition";
import { formatAmount } from "../../components/deployTable";
import { JUPITER_LEND_REDEMPTION_VALUATION, buildJupiterLendRedemptionSimulation, readJupiterLendRedemption, redemptionExchangeRate } from "../../wallet/jupiterLendRedemptionValuation";
import { SOURCE_TO_ACCOUNT_APPLICABILITY } from "../../wallet/jupiterLendShareAccounting";
import { classifyPositionCoverage } from "../../wallet/safetyBufferCoverage";
import { assessPositionCompleteness } from "../../wallet/portfolioCompleteness";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import type { WalletPosition } from "../../wallet/walletPosition";
import { JUPITER_LEND_TOKENS_URL, fetchJupiterLendUsdcRate, parseJupiterLendUsdcRate } from "../../wallet/jupiterLendPublishedRate";

const WALLET = "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L";
const OTHER = "48JvVKwFXYNEYAFqzHdbmEtE5kgYtAZzcrxTqzPwaueE";
const BLOCKHASH = "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi";
const U64_MAX = 18_446_744_073_709_551_615n;

/** Jupiter's own API answer for this wallet and 1 USDC, captured read-only on 2026-12-09 (addresses in order). */
const CAPTURED = {
  deposit: [
    WALLET, "GGWrXkRRSmC3GKewoc7FigdMif3W4JNhsUaW4EC6xzw", "8jZMG4J8MSaNgqX17JQtph6gtj2v1fbswmcyXEEVGAwk", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "5nmGjA4s7ATzpBQXC5RNceRpaJ7pYw2wKsNBWyuSAZV6", "2vVYHYM8VYnvZqQWpTJSj8o8DBf1wM8pVs3bsTgYZiqJ", "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D",
    "94vK29npVbyRHXH63rRcTiSr26SFhrQTzbpNJuhQEDu", "Hf9gtkM4dpVBahVSzEXSVCAPpKzBsBcns3s8As3z77oF", "5pjzT5dFTsXcwixoab1QDLvZQvpYJxJeBphkyfHGn688",
    "BmkUoKMFYBxNSzWXyUjyMJjMAaVz4d8ZnxwwmhDCUXFB", "7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z", "jupeiUmn818Jg1ekPURTpr4mFo29p46vygyykFJ3wZC",
    "5xSPBiD3TibamAnwHDhZABdB4z4F9dcj5PnbteroBTTd", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "11111111111111111111111111111111",
  ],
  depositWritable: "1110011110110000 0".replace(" ", ""),
  depositData: "f223c68952e1f2b640420f0000000000",
  withdraw: [
    WALLET, "8jZMG4J8MSaNgqX17JQtph6gtj2v1fbswmcyXEEVGAwk", "GGWrXkRRSmC3GKewoc7FigdMif3W4JNhsUaW4EC6xzw", "5nmGjA4s7ATzpBQXC5RNceRpaJ7pYw2wKsNBWyuSAZV6",
    "2vVYHYM8VYnvZqQWpTJSj8o8DBf1wM8pVs3bsTgYZiqJ", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D",
    "94vK29npVbyRHXH63rRcTiSr26SFhrQTzbpNJuhQEDu", "Hf9gtkM4dpVBahVSzEXSVCAPpKzBsBcns3s8As3z77oF", "5pjzT5dFTsXcwixoab1QDLvZQvpYJxJeBphkyfHGn688",
    "BmkUoKMFYBxNSzWXyUjyMJjMAaVz4d8ZnxwwmhDCUXFB", "HN1r4VfkDn53xQQfeGDYrNuDKFdemAhZsHYRwBrFhsW", "7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z",
    "jupeiUmn818Jg1ekPURTpr4mFo29p46vygyykFJ3wZC", "5xSPBiD3TibamAnwHDhZABdB4z4F9dcj5PnbteroBTTd", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "11111111111111111111111111111111",
  ],
  withdrawWritable: "111010111011100000",
  withdrawData: "b712469c946da12240420f0000000000",
} as const;

const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");

type Stub = JupiterLendBuildRpc & JupiterLendSimulationRpc;
/** A chain that holds `before` and, when simulated, shows `after`. */
function chain(before: Partial<JupiterLendBalances>, after: { lamports?: bigint; usdcRaw?: bigint; shareRaw?: bigint; err?: unknown }, opts: { measure?: { unitsConsumed: number; loadedAccountsDataSize: number | null } | null } = {}): Stub & { simulated: VersionedTransaction[] } {
  const b: JupiterLendBalances = { lamports: 100_000_000n, usdcRaw: 5_000_000n, shareRaw: 10_000_000n, usdcAccountExists: true, shareAccountExists: true, ...before };
  const simulated: VersionedTransaction[] = [];
  return {
    simulated,
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 1000 }),
    measureCompute: opts.measure === undefined ? async () => ({ unitsConsumed: 70_000, loadedAccountsDataSize: 1_668_739 }) : async () => opts.measure ?? null,
    getBalances: async () => b,
    simulate: async ({ transaction }) => {
      simulated.push(transaction);
      if (after.err != null) return { err: after.err, lamports: null, usdcRaw: null, shareRaw: null };
      return { err: null, lamports: after.lamports ?? b.lamports - 6_700n, usdcRaw: after.usdcRaw ?? b.usdcRaw, shareRaw: after.shareRaw ?? b.shareRaw };
    },
  };
}
const on = (k: string) => (k === "JUPITER_LEND_EXECUTION_ENABLED" ? "true" : undefined);
const body = (over: Record<string, unknown> = {}) => ({ actionId: "a1", kind: "deposit", amountRaw: "1000000", walletPublicKey: WALLET, ...over });

export async function runJupiterLendExecutionFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  /* ---------------- JLV: the rule set ---------------- */
  const dep = jupiterLendInstructionAccounts("deposit", WALLET)!;
  const wd = jupiterLendInstructionAccounts("withdraw", WALLET)!;
  const flags = (list: typeof dep) => list.map((a) => (a.writable ? "1" : "0")).join("");
  add("JLV-1: the pinned deposit instruction is the one Jupiter's API returned for this wallet",
    dep.map((a) => a.address).join() === CAPTURED.deposit.join() && flags(dep) === CAPTURED.depositWritable && dep.filter((a) => a.signer).map((a) => a.address).join() === WALLET &&
    hex(jupiterLendInstructionData("deposit", 1_000_000n)!) === CAPTURED.depositData, `${dep.length} accounts, flags ${flags(dep)}`);
  add("JLV-1: the pinned withdraw instruction is the one Jupiter's API returned for this wallet",
    wd.map((a) => a.address).join() === CAPTURED.withdraw.join() && flags(wd) === CAPTURED.withdrawWritable && wd.filter((a) => a.signer).map((a) => a.address).join() === WALLET &&
    hex(jupiterLendInstructionData("withdraw", 1_000_000n)!) === CAPTURED.withdrawData, `${wd.length} accounts, flags ${flags(wd)}`);
  add("JLV-1: the wallet's own two token accounts are derived, not taken from anyone",
    (() => { const own = jupiterLendWalletAccounts(WALLET); return own?.usdcAccount === CAPTURED.deposit[1] && own?.shareAccount === CAPTURED.deposit[2] && jupiterLendWalletAccounts("not-a-key") == null; })(), "USDC and jlUSDC accounts");
  add("JLV-1: the pinned accounts are the same position the wallet read identifies (program, mints, pool, row id)",
    JUPITER_LEND_PROGRAM_ID === JUPITER_LEND_IDENTITY.lendingProgram && SPL_TOKEN_PROGRAM_ID === JUPITER_LEND_IDENTITY.receiptTokenProgram &&
    JUPITER_LEND_USDC_ACCOUNTS.mint === JUPITER_LEND_IDENTITY.underlyingUsdcMint && JUPITER_LEND_USDC_ACCOUNTS.fTokenMint === JUPITER_LEND_IDENTITY.receiptTokenMint &&
    JUPITER_LEND_USDC_ACCOUNTS.lendingAdmin === JUPITER_LEND_IDENTITY.poolAccount && JUPITER_LEND_USDC_ACCOUNTS.liquidityProgram === JUPITER_LEND_IDENTITY.liquidityProgram &&
    JUPITER_LEND_ROW_CANDIDATE_ID === JUPITER_LEND_CANDIDATE_ID, "identity");
  add("JLV-1: an amount of zero or above u64 has no instruction", jupiterLendInstructionData("deposit", 0n) == null && jupiterLendInstructionData("deposit", U64_MAX + 1n) == null, "bounds");

  const rpc = chain({}, {});
  const built = {
    deposit: await buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: WALLET, amountRaw: "1000000" }, { rpc, now: () => 0 }),
    withdraw: await buildJupiterLendTransaction({ kind: "withdraw", walletPublicKey: WALLET, amountRaw: "2500000" }, { rpc, now: () => 0 }),
    all: await buildJupiterLendTransaction({ kind: "withdraw", walletPublicKey: WALLET, amountRaw: "all" }, { rpc, now: () => 0 }),
  };
  const tx = (r: typeof built.deposit) => (r.kind === "built" ? r.unsignedTransaction : "");
  const ok = (b64: string, kind: "deposit" | "withdraw", amountRaw: string, wallet = WALLET) => verifyJupiterLendTransaction(b64, { kind, walletPublicKey: wallet, amountRaw });
  add("JLV-2: a built deposit, withdrawal and withdrawal of everything pass the rule set",
    ok(tx(built.deposit), "deposit", "1000000").ok && ok(tx(built.withdraw), "withdraw", "2500000").ok && ok(tx(built.all), "withdraw", "all").ok,
    [built.deposit.kind, built.withdraw.kind, built.all.kind].join());
  const reason = (r: ReturnType<typeof ok>) => (r.ok ? "ok" : r.reason);
  add("JLV-3: another amount fails", reason(ok(tx(built.deposit), "deposit", "1000001")) === "amount_mismatch" && reason(ok(tx(built.withdraw), "withdraw", "2500001")) === "amount_mismatch", "amount");
  add("JLV-3: a stated amount is never 'everything', and 'everything' is never a stated amount",
    reason(ok(tx(built.all), "withdraw", "1000000")) === "amount_mismatch" && reason(ok(tx(built.withdraw), "withdraw", "all")) === "amount_mismatch" && reason(ok(tx(built.deposit), "deposit", "all")) === "amount_mismatch", "all");
  add("JLV-3: the other kind fails", reason(ok(tx(built.deposit), "withdraw", "1000000")) === "instruction_not_allowed" && reason(ok(tx(built.withdraw), "deposit", "2500000")) === "instruction_not_allowed", "kind");
  add("JLV-3: a transaction built for another wallet fails", reason(ok(tx(built.deposit), "deposit", "1000000", OTHER)) === "signer_mismatch", "wallet");

  const decoded = decodeKaminoLendTransaction(tx(built.deposit));
  const list: LendInstruction[] = decoded.ok ? decoded.instructions : [];
  const action = list.findIndex((i) => i.programId === JUPITER_LEND_PROGRAM_ID);
  const check = (instructions: LendInstruction[]) => { const r = verifyJupiterLendInstructions(instructions, { kind: "deposit", walletPublicKey: WALLET, amountRaw: "1000000" }); return r.ok ? "ok" : r.reason; };
  const swapAccount = (index: number, address: string | null, signer = false) => list.map((ix, i) => (i !== action ? ix : { ...ix, accounts: ix.accounts.map((a, k) => (k === index ? { address, signer } : a)) }));
  add("JLV-3: every account position is pinned — any one changed fails",
    list.length > 0 && action >= 0 && dep.every((_, k) => check(swapAccount(k, OTHER)) !== "ok"), "17 positions");
  add("JLV-3: the wallet's token accounts cannot be swapped for someone else's",
    check(swapAccount(1, jupiterLendWalletAccounts(OTHER)!.usdcAccount)) === "account_mismatch" && check(swapAccount(2, jupiterLendWalletAccounts(OTHER)!.shareAccount)) === "account_mismatch", "source and destination");
  add("JLV-3: a second signer fails", check(swapAccount(5, dep[5].address, true)) === "signer_mismatch", "foreign signer");
  add("JLV-3: an account loaded from a lookup table fails (it cannot be read here)", check(swapAccount(9, null)) === "lookup_table_present", "unresolved");
  add("JLV-3: one action exactly — none, or two, fails", check(list.filter((_, i) => i !== action)) === "action_count" && check([...list, list[action]]) === "action_count", "count");
  add("JLV-3: an unknown Jupiter Lend instruction fails",
    check(list.map((ix, i) => (i !== action ? ix : { ...ix, data: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, ...ix.data.slice(8)]) }))) === "instruction_not_allowed" &&
    check(list.map((ix, i) => (i !== action ? ix : { ...ix, data: ix.data.slice(0, 12) }))) === "instruction_malformed", "discriminator and length");

  const sys: LendInstruction = { programId: SystemProgram.programId.toBase58(), data: Uint8Array.from([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]), accounts: [{ address: WALLET, signer: true }, { address: OTHER, signer: false }] };
  add("JLV-4: any other program fails — a plain SOL transfer included", check([...list, sys]) === "program_not_allowed", "System");
  const ata = list.findIndex((i) => i.programId.startsWith("ATokenGPv"));
  const ataTo = (accounts: Array<string>) => list.map((ix, i) => (i !== ata ? ix : { ...ix, accounts: accounts.map((address, k) => ({ address, signer: k === 0 })) }));
  const own = jupiterLendWalletAccounts(WALLET)!;
  const otherOwn = jupiterLendWalletAccounts(OTHER)!;
  add("JLV-4: 'create my token account' may only create the wallet's own jlUSDC or USDC account",
    ata >= 0 && check(list) === "ok" &&
    check(ataTo([WALLET, own.usdcAccount, WALLET, CAPTURED.deposit[3], CAPTURED.deposit[16], CAPTURED.deposit[14]])) === "ok" &&
    check(ataTo([WALLET, otherOwn.shareAccount, OTHER, CAPTURED.deposit[6], CAPTURED.deposit[16], CAPTURED.deposit[14]])) === "token_account_setup_mismatch" &&
    check(ataTo([WALLET, own.shareAccount, WALLET, CAPTURED.deposit[3], CAPTURED.deposit[16], CAPTURED.deposit[14]])) === "token_account_setup_mismatch" &&
    check([...list, list[ata]]) === "token_account_setup_mismatch", "own accounts, once each");
  const budget = (tag: number, value: bigint, bytes: number): LendInstruction => {
    const data = new Uint8Array(1 + bytes); data[0] = tag; let v = value; for (let i = 0; i < bytes; i++) { data[1 + i] = Number(v & 0xffn); v >>= 8n; }
    return { programId: "ComputeBudget111111111111111111111111111111", data, accounts: [] };
  };
  const withoutBudget = list.filter((i) => !i.programId.startsWith("ComputeBudget"));
  add("JLV-4: the compute budget is bounded: limit, price and loaded-data limit each once, within their ceilings",
    check([budget(2, 1_400_000n, 4), budget(3, 200_000n, 8), budget(4, 3_145_728n, 4), ...withoutBudget]) === "ok" &&
    check([budget(2, 1_400_001n, 4), ...withoutBudget]) === "compute_budget_too_high" &&
    check([budget(3, 200_001n, 8), ...withoutBudget]) === "compute_budget_too_high" &&
    check([budget(2, 100_000n, 4), budget(2, 100_000n, 4), ...withoutBudget]) === "compute_budget_not_recognized" &&
    check([budget(1, 1_000n, 4), ...withoutBudget]) === "compute_budget_not_recognized", "ceilings");
  add("JLV-4: a transaction paid for by someone else, or asking for two signatures, fails", (() => {
    const message = new TransactionMessage({ payerKey: new PublicKey(OTHER), recentBlockhash: BLOCKHASH, instructions: VersionedTransaction.deserialize(Buffer.from(tx(built.deposit), "base64")).message.compiledInstructions.length > 0 ? [SystemProgram.transfer({ fromPubkey: new PublicKey(OTHER), toPubkey: new PublicKey(WALLET), lamports: 1 })] : [] }).compileToV0Message();
    const foreign = Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
    return reason(ok(foreign, "deposit", "1000000")) === "signer_mismatch" && reason(ok("%%%", "deposit", "1000000")) === "undecodable";
  })(), "fee payer");

  /* ---------------- JLB: the builder ---------------- */
  add("JLB-1: a built transaction is: limit, loaded-data limit, price, create-if-missing, the action — and nothing else", (() => {
    const order = list.map((i) => (i.programId.startsWith("ComputeBudget") ? `cb${i.data[0]}` : i.programId.startsWith("ATokenGPv") ? "ata" : i.programId === JUPITER_LEND_PROGRAM_ID ? "jl" : "other")).join();
    return order === "cb2,cb4,cb3,ata,jl" && decoded.ok && decoded.lookupTableAddresses.length === 0 && decoded.requiredSignatures === 1 && decoded.feePayer === WALLET;
  })(), "order");
  add("JLB-1: a deposit makes sure the jlUSDC account exists; a withdrawal, the USDC account", (() => {
    const d = decodeKaminoLendTransaction(tx(built.withdraw));
    const a1 = list[ata]?.accounts[1]?.address;
    const a2 = d.ok ? d.instructions.find((i) => i.programId.startsWith("ATokenGPv"))?.accounts[1]?.address : null;
    return a1 === own.shareAccount && a2 === own.usdcAccount;
  })(), "destination account");
  add("JLB-1: it fits with room to spare for what the wallet appends", [built.deposit, built.withdraw, built.all].every((r) => r.kind === "built" && Buffer.from(r.unsignedTransaction, "base64").length <= 1232 - JUPITER_LEND_WALLET_CHECK_HEADROOM.transactionBytes),
    [built.deposit, built.withdraw].map((r) => (r.kind === "built" ? Buffer.from(r.unsignedTransaction, "base64").length : 0)).join());
  add("JLB-1: a withdrawal of everything carries the program's own sentinel, u64::MAX", (() => {
    const d = decodeKaminoLendTransaction(tx(built.all));
    const a = d.ok ? d.instructions.find((i) => i.programId === JUPITER_LEND_PROGRAM_ID) : null;
    return a != null && hex(a.data) === `${JUPITER_LEND_INSTRUCTION.withdraw}ffffffffffffffff`;
  })(), "sentinel");
  const limitOf = (b64: string) => { const d = decodeKaminoLendTransaction(b64); const i = d.ok ? d.instructions.find((x) => x.programId.startsWith("ComputeBudget") && x.data[0] === 2) : null; return i ? new DataView(i.data.buffer, i.data.byteOffset).getUint32(1, true) : null; };
  const dataLimitOf = (b64: string) => { const d = decodeKaminoLendTransaction(b64); const i = d.ok ? d.instructions.find((x) => x.programId.startsWith("ComputeBudget") && x.data[0] === 4) : null; return i ? new DataView(i.data.buffer, i.data.byteOffset).getUint32(1, true) : null; };
  add("JLB-2: limits come from the measurement, with room for the wallet's checks",
    json(jupiterLendComputeBudget({ unitsConsumed: 70_000, loadedAccountsDataSize: 1_668_739 })) === json({ unitLimit: 170_000, loadedDataLimit: 3_145_728 }) &&
    limitOf(tx(built.deposit)) === 170_000 && dataLimitOf(tx(built.deposit)) === 3_145_728, `${limitOf(tx(built.deposit))} units, ${dataLimitOf(tx(built.deposit))} bytes`);
  add("JLB-2: limits never exceed the network's ceilings; a bad measurement gives none",
    json(jupiterLendComputeBudget({ unitsConsumed: 5_000_000, loadedAccountsDataSize: 90_000_000 })) === json({ unitLimit: 1_400_000, loadedDataLimit: 67_108_864 }) &&
    jupiterLendComputeBudget({ unitsConsumed: 0, loadedAccountsDataSize: 1 }) == null && jupiterLendComputeBudget({ unitsConsumed: 70_000, loadedAccountsDataSize: null })?.loadedDataLimit === null, "ceilings");
  const unmeasured = await buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: WALLET, amountRaw: "1000000" }, { rpc: chain({}, {}, { measure: null }), now: () => 0 });
  const noMeasure = await buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: WALLET, amountRaw: "1000000" }, { rpc: { getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 1 }) }, now: () => 0 });
  add("JLB-2: with no measurement the fallback limit stays and the transaction still passes",
    limitOf(tx(unmeasured)) === JUPITER_LEND_FALLBACK_COMPUTE_UNIT_LIMIT && limitOf(tx(noMeasure)) === JUPITER_LEND_FALLBACK_COMPUTE_UNIT_LIMIT && ok(tx(noMeasure), "deposit", "1000000").ok, "fallback");
  add("JLB-2: a bad request or an unreachable chain builds nothing", (await Promise.all([
    buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: WALLET, amountRaw: "all" }, { rpc }),
    buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: WALLET, amountRaw: "0" }, { rpc }),
    buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: "nope", amountRaw: "1000000" }, { rpc }),
    buildJupiterLendTransaction({ kind: "deposit", walletPublicKey: WALLET, amountRaw: "1000000" }, { rpc: { getLatestBlockhash: async () => { throw new Error("down"); } } }),
  ])).every((r) => r.kind === "unavailable"), "unavailable");

  /* ---------------- JLJ: the judgement ---------------- */
  const J = (p: { kind: "deposit" | "withdraw"; amount: bigint; all?: boolean; held?: bigint }, usdc: bigint, share: bigint, sol = 6_700n) =>
    judgeJupiterLendEffect({ kind: p.kind, amountRaw: p.amount, all: p.all, shareBalanceBeforeRaw: p.held ?? 10_000_000n }, usdc, share, sol);
  const D = { kind: "deposit" as const, amount: 1_000_000n };
  add("JLJ: a deposit takes the amount (2 raw less at most, never more) and gives jlUSDC worth it",
    J(D, -1_000_000n, 932_330n) === null && J(D, -999_998n, 932_330n) === null && J(D, -999_997n, 932_330n) === "asset_delta_mismatch" &&
    J(D, -1_000_001n, 932_330n) === "asset_delta_mismatch" && J(D, 0n, 932_330n) === "asset_delta_mismatch", "USDC");
  add("JLJ: a deposit that gives no jlUSDC, too little, or more than it took, is refused",
    J(D, -1_000_000n, 0n) === "share_delta_mismatch" && J(D, -1_000_000n, 333_333n) === "share_delta_mismatch" && J(D, -1_000_000n, 333_334n) === null &&
    J(D, -1_000_000n, 1_000_001n) === "share_delta_mismatch" && J(D, -1_000_000n, -5n) === "share_delta_mismatch", "jlUSDC");
  const W = { kind: "withdraw" as const, amount: 1_000_000n };
  add("JLJ: a withdrawal brings the amount (±2 raw) and burns no more jlUSDC than that",
    J(W, 1_000_000n, -932_332n) === null && J(W, 1_000_002n, -932_332n) === null && J(W, 1_000_003n, -932_332n) === "asset_delta_mismatch" &&
    J(W, 999_997n, -932_332n) === "asset_delta_mismatch" && J(W, 1_000_000n, -1_000_002n) === "share_delta_mismatch" && J(W, 1_000_000n, 0n) === "share_delta_mismatch", "withdraw");
  const A = { kind: "withdraw" as const, amount: 0n, all: true, held: 10_000_000n };
  add("JLJ: a withdrawal of everything burns every jlUSDC held and brings at least that many USDC",
    J(A, 10_726_000n, -10_000_000n) === null && J(A, 10_726_000n, -9_999_999n) === "share_delta_mismatch" && J(A, 9_999_999n, -10_000_000n) === "asset_delta_mismatch" &&
    J(A, 30_000_001n, -10_000_000n) === "asset_delta_mismatch", "all");
  add("JLJ: SOL never arrives, and never more leaves than a fee and one token account's rent",
    J(D, -1_000_000n, 932_330n, JUPITER_LEND_MAX_SOL_COST_LAMPORTS) === null && J(D, -1_000_000n, 932_330n, JUPITER_LEND_MAX_SOL_COST_LAMPORTS + 1n) === "sol_cost_too_high" &&
    J(D, -1_000_000n, 932_330n, -1n) === "sol_cost_too_high" && J(A, 10_726_000n, -10_000_000n, -1n) === "sol_cost_too_high", "SOL");

  /* ---------------- JLH: the handler ---------------- */
  const handler = (stub: Stub, env: (k: string) => string | undefined = on) => createJupiterLendExecuteHandler({ env, rpc: stub, now: () => 1_700_000_000_000, planId: () => "p1", solUsdPrice: async () => 60 });
  const good = chain({}, { usdcRaw: 4_000_000n, shareRaw: 10_932_330n });
  add("JLH-1: off unless the switch is exactly 'true' — and then it does no work", await (async () => {
    const stub = chain({}, {});
    const answers = await Promise.all([undefined, "TRUE", "1", "yes"].map((v) => handler(stub, (k) => (k === "JUPITER_LEND_EXECUTION_ENABLED" ? v : undefined))({ method: "POST", body: body() })));
    return answers.every((r) => r.status === 503 && "error" in r.body && r.body.error === "execution_disabled") && stub.simulated.length === 0;
  })(), "default off");
  add("JLH-1: malformed requests are refused before anything is built", await (async () => {
    const stub = chain({}, {});
    const h = handler(stub);
    const r = await Promise.all([
      h({ method: "GET", body: body() }),
      h({ method: "POST", body: body({ kind: "borrow" }) }),
      h({ method: "POST", body: body({ amountRaw: "999999" }) }),
      h({ method: "POST", body: body({ amountRaw: "1.5" }) }),
      h({ method: "POST", body: body({ kind: "deposit", amountRaw: "all" }) }),
      h({ method: "POST", body: body({ walletPublicKey: "nope" }) }),
      h({ method: "POST", body: body({ actionId: "" }) }),
      h({ method: "POST", body: body({ rpcUrl: "https://example.invalid" }) }),
      h({ method: "POST", body: body({ secretKey: "x" }) }),
    ]);
    return r.map((x) => x.status).join() === "405,400,400,400,400,400,400,400,400" && stub.simulated.length === 0;
  })(), "validation");
  add("JLH-1: the caller never names where the money goes", await (async () => {
    const h = handler(chain({}, {}));
    const r = await Promise.all(["market", "reserve", "mint", "assetMint", "asset", "vault", "pool"].map((k) => h({ method: "POST", body: body({ [k]: "x" }) })));
    return r.every((x) => x.status === 400 && "error" in x.body && x.body.error === "destination_not_selectable");
  })(), "destination");
  add("JLH-2: existing positions only — no jlUSDC means no deposit and no withdrawal, and nothing is built", await (async () => {
    const stub = chain({ shareRaw: 0n, shareAccountExists: false }, {});
    const r = await Promise.all([handler(stub)({ method: "POST", body: body() }), handler(stub)({ method: "POST", body: body({ kind: "withdraw" }) }), handler(stub)({ method: "POST", body: body({ kind: "withdraw", amountRaw: "all" }) })]);
    return r.every((x) => x.status === 422 && "error" in x.body && x.body.error === "no_position") && stub.simulated.length === 0;
  })(), "no_position");
  add("JLH-3: a short USDC balance is named with what the wallet holds", await (async () => {
    const r = await handler(chain({ usdcRaw: 400_000n }, {}))({ method: "POST", body: body() });
    return r.status === 422 && "error" in r.body && r.body.error === "insufficient_balance" && r.body.availableRaw === "400000";
  })(), "insufficient_balance");
  const depositPlan = await handler(good)({ method: "POST", body: body() });
  add("JLH-3: a deposit plan states what the simulation showed", (() => {
    if (depositPlan.status !== 200) return false;
    const t = depositPlan.body.terms;
    return t.providerId === "jupiter_lend" && t.venueName === "Jupiter Lend" && t.kind === "deposit" && t.amountRaw === "1000000" && t.amountTokens === "1" && t.withdrawAll === false &&
      t.shareSymbol === "jlUSDC" && t.shareDeltaRaw === "932330" && t.firstTimeSetup === false && t.solCostLamports === "6700" && t.networkFeeLamports === "6700" && t.accountRentLamports === "0" &&
      t.solPriceUsd === 60 && depositPlan.body.verification.simulatedAssetDeltaRaw === "-1000000" && depositPlan.body.planId === "p1" &&
      Date.parse(depositPlan.body.expiresAt) - 1_700_000_000_000 === 25_000 && ok(depositPlan.body.unsignedTransaction, "deposit", "1000000").ok;
  })(), depositPlan.status === 200 ? depositPlan.body.terms.shareDeltaRaw : String(depositPlan.status));
  add("JLH-3: the fee is read from the transaction itself: 5,000 + price × limit", (() => {
    // 170,000 units × 10,000 micro-lamports = 1,700 lamports, plus the 5,000 base fee.
    return depositPlan.status === 200 && depositPlan.body.terms.networkFeeLamports === "6700";
  })(), "6,700 lamports");
  add("JLH-3: a withdrawal that has to open the wallet's USDC account states its rent apart from the fee (never as a 'first-time setup')", await (async () => {
    const stub = chain({ usdcRaw: 0n, usdcAccountExists: false }, { usdcRaw: 2_500_000n, shareRaw: 10_000_000n - 2_330_830n, lamports: 100_000_000n - 6_700n - 1_488_440n });
    const r = await handler(stub)({ method: "POST", body: body({ kind: "withdraw", amountRaw: "2500000" }) });
    return r.status === 200 && r.body.terms.firstTimeSetup === false && r.body.terms.accountRentLamports === "1488440" && r.body.terms.shareDeltaRaw === "-2330830" && r.body.terms.amountTokens === "2.5";
  })(), "rent");
  add("JLH-3: a withdrawal of everything states the USDC the simulation saw arrive", await (async () => {
    const stub = chain({ usdcRaw: 0n }, { usdcRaw: 10_726_114n, shareRaw: 0n });
    const r = await handler(stub)({ method: "POST", body: body({ kind: "withdraw", amountRaw: "all" }) });
    return r.status === 200 && r.body.terms.withdrawAll === true && r.body.terms.amountRaw === "10726114" && r.body.terms.amountTokens === "10.726114" && r.body.terms.shareDeltaRaw === "-10000000" &&
      ok(r.body.unsignedTransaction, "withdraw", "all").ok;
  })(), "all");
  add("JLH-4: a simulation that fails, or shows any other effect, is not offered", await (async () => {
    const cases: Array<Parameters<typeof chain>[1]> = [
      { err: { InstructionError: [4, "Custom"] } },
      { usdcRaw: 3_999_999n, shareRaw: 10_932_330n },          // took more than asked
      { usdcRaw: 4_000_000n, shareRaw: 10_000_000n },          // gave no jlUSDC
      { usdcRaw: 4_000_000n, shareRaw: 10_100_000n },          // gave far too little
      { usdcRaw: 4_000_000n, shareRaw: 10_932_330n, lamports: 100_000_000n - 3_000_001n }, // cost too much SOL
      { usdcRaw: 4_000_000n, shareRaw: 10_932_330n, lamports: 100_000_001n },               // SOL arrived
    ];
    const r = await Promise.all(cases.map((after) => handler(chain({}, after))({ method: "POST", body: body() })));
    return r.every((x) => x.status === 503 && "error" in x.body && x.body.error === "unavailable");
  })(), "unavailable");
  add("JLH-4: a wallet with next to no SOL is told so, with what it holds", await (async () => {
    const r = await handler(chain({ lamports: 50_000n }, { err: "InsufficientFundsForFee" }))({ method: "POST", body: body() });
    return r.status === 422 && "error" in r.body && r.body.error === "insufficient_sol" && r.body.availableRaw === "50000";
  })(), "insufficient_sol");
  add("JLH-4: no chain, or an unreadable wallet, offers nothing", await (async () => {
    const none = await createJupiterLendExecuteHandler({ env: on, rpc: null })({ method: "POST", body: body() });
    const blind = await handler({ ...chain({}, {}), getBalances: async () => null })({ method: "POST", body: body() });
    return none.status === 503 && blind.status === 503;
  })(), "503");

  const read = (p: string) => { try { return readFileSync(join(root, p), "utf8"); } catch { return ""; } };
  const server = read("server/swapExecution/executionServer.ts");
  add("JLH-5: its own route on the execution server, behind its own switch",
    /req\.url\?\.startsWith\("\/api\/jupiter-lend-execute"\)/.test(server) && /createJupiterLendExecuteHandler\(\{ env, rpc: createJupiterLendRpcFromEnv\(env\)/.test(server) &&
    /JUPITER_LEND_EXECUTION_ENABLED_KEY = "JUPITER_LEND_EXECUTION_ENABLED"/.test(read("server/lendExecution/jupiterLendExecutionHandler.ts")), "route");
  add("JLH-5: the lane calls no provider — the instruction is written from pinned accounts",
    ["server/lendExecution/jupiterLendClient.ts", "server/lendExecution/jupiterLendExecutionHandler.ts", "server/lendExecution/jupiterLendPlanVerification.ts", "suggestions/lendExecution/jupiterLendVerification.ts", "suggestions/lendExecution/jupiterLendContracts.ts"]
      .every((f) => { const s = read(f); return s.length > 0 && !/\bfetch\(|fetchImpl|api\.jup\.ag/.test(s); }), "no fetch");
  add("JLH-5: the rule set and the contract are browser-safe: no server import, no node API",
    ["suggestions/lendExecution/jupiterLendVerification.ts", "suggestions/lendExecution/jupiterLendContracts.ts"].every((f) => { const s = read(f); return s.length > 0 && !/from "\.\.\/\.\.\/server|from "node:|process\.env/.test(s); }), "pure");

  /* ---------------- JLA: in the app ---------------- */
  const NOW = 1_700_000_000_000;
  const planOf = async (stub: Stub, over: Record<string, unknown>) => {
    const r = await handler(stub)({ method: "POST", body: body(over) });
    return r.status === 200 ? (JSON.parse(JSON.stringify(r.body)) as LendExecutionPlan) : null;
  };
  const jDeposit = await planOf(chain({}, { usdcRaw: 4_000_000n, shareRaw: 10_932_330n }), {});
  const jWithdraw = await planOf(chain({}, { usdcRaw: 7_500_000n, shareRaw: 10_000_000n - 2_330_830n }), { kind: "withdraw", amountRaw: "2500000" });
  const jAll = await planOf(chain({ usdcRaw: 0n }, { usdcRaw: 10_726_114n, shareRaw: 0n }), { kind: "withdraw", amountRaw: "all" });
  const respond = (status: number, payload: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => payload }) as unknown as Response;

  add("JLA-1: a Jupiter Lend plan has the shape the app reads — and is not mistaken for a Kamino one",
    jDeposit != null && validateLendPlanShape(jDeposit, "jupiter_lend") === null && validateLendPlanShape(jDeposit) === "invalid_plan" &&
    validateLendPlanShape({ ...jDeposit, terms: { ...jDeposit.terms, shareDeltaRaw: undefined } }, "jupiter_lend") === "invalid_plan" &&
    validateLendPlanShape({ ...jDeposit, terms: { ...jDeposit.terms, providerId: "kamino" } }, "jupiter_lend") === "invalid_plan", "shape");
  add("JLA-1: the client asks the Jupiter Lend route for a Jupiter Lend request, and Kamino's for everything else", await (async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => { urls.push(url); return respond(503, { error: "execution_disabled" }); }) as unknown as typeof fetch;
    const a = await fetchLendExecutionPlan({ venue: "jupiter_lend", actionId: "a", kind: "deposit", amountRaw: "1000000", walletPublicKey: WALLET }, { fetchImpl, apiBase: "" });
    await fetchLendExecutionPlan({ actionId: "a", kind: "deposit", amountRaw: "1000000", walletPublicKey: WALLET }, { fetchImpl, apiBase: "" });
    await fetchLendExecutionPlan({ venue: "kamino", actionId: "a", kind: "deposit", amountRaw: "1000000", walletPublicKey: WALLET }, { fetchImpl, apiBase: "" });
    return urls.join() === "/api/jupiter-lend-execute,/api/lend-execute,/api/lend-execute" && LEND_PLAN_ROUTE.jupiter_lend === "/api/jupiter-lend-execute" && !a.ok && a.error === "disabled";
  })(), "routes");
  add("JLA-1: the server's answers reach the flow as its own failures — no position, a short balance", await (async () => {
    const via = (status: number, payload: unknown) => fetchLendExecutionPlan({ venue: "jupiter_lend", actionId: "a", kind: "deposit", amountRaw: "1000000", walletPublicKey: WALLET }, { fetchImpl: (async () => respond(status, payload)) as unknown as typeof fetch, apiBase: "" });
    const none = await via(422, { error: "no_position" });
    const short = await via(422, { error: "insufficient_balance", availableRaw: "400000" });
    const good = await via(200, jDeposit);
    return !none.ok && none.error === "no_position" && !short.ok && short.error === "insufficient_balance" && short.availableRaw === "400000" && good.ok;
  })(), "answers");

  const resolve = (plan: LendExecutionPlan | null, kind: "deposit" | "withdraw", amountRaw: string, over: { venue?: "kamino" | "jupiter_lend"; nowMs?: number; wallet?: string } = {}) => {
    if (plan == null) return "no_plan";
    const r = resolveLendPlan({ ok: true, plan }, { venue: over.venue ?? "jupiter_lend", kind, amountRaw, walletPublicKey: over.wallet ?? WALLET, nowMs: over.nowMs ?? NOW });
    return r.ok ? "ok" : r.failure;
  };
  const withTerms = (plan: LendExecutionPlan | null, terms: Record<string, unknown>) => (plan == null ? null : ({ ...plan, terms: { ...plan.terms, ...terms } } as LendExecutionPlan));
  add("JLA-2: the app's own check accepts the server's deposit, withdrawal and withdrawal of everything",
    resolve(jDeposit, "deposit", "1000000") === "ok" && resolve(jWithdraw, "withdraw", "2500000") === "ok" && resolve(jAll, "withdraw", "all") === "ok",
    [resolve(jDeposit, "deposit", "1000000"), resolve(jWithdraw, "withdraw", "2500000"), resolve(jAll, "withdraw", "all")].join());
  add("JLA-2: a plan for another amount, kind, wallet or destination is refused",
    resolve(jDeposit, "deposit", "1000001") === "verification_failed" && resolve(jDeposit, "withdraw", "1000000") === "verification_failed" &&
    resolve(jDeposit, "deposit", "1000000", { wallet: OTHER }) === "verification_failed" && resolve(jDeposit, "deposit", "1000000", { venue: "kamino" }) === "verification_failed" &&
    resolve(withTerms(jDeposit, { providerId: "kamino" }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jDeposit, { shareMint: OTHER }), "deposit", "1000000") === "verification_failed", "what was asked");
  add("JLA-2: figures that do not agree with the transaction or with each other are refused",
    resolve(withTerms(jDeposit, { shareDeltaRaw: "0" }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jDeposit, { shareDeltaRaw: "1000001" }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jDeposit, { networkFeeLamports: "5000" }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jDeposit, { accountRentLamports: "-1", solCostLamports: "6699" }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jDeposit, { solCostLamports: "3000001" }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jDeposit, { firstTimeSetup: true }), "deposit", "1000000") === "verification_failed" &&
    resolve(withTerms(jAll, { amountRaw: "20000000" }), "withdraw", "all") === "verification_failed", "figures");
  add("JLA-2: an expired plan is 'expired', and a Kamino check never accepts a Jupiter Lend plan",
    resolve(jDeposit, "deposit", "1000000", { nowMs: NOW + 25_001 }) === "expired" && resolve(jWithdraw, "withdraw", "2500000", { venue: "kamino" }) === "verification_failed", "expiry");

  const jEntry = { venue: "jupiter_lend" as const, kind: "withdraw" as const, availableRaw: "999998" };
  add("JLA-3: Max withdraws everything from a Jupiter Lend position under 1 USDC; a typed amount still needs 1 USDC", (() => {
    const max = assessLendAmount(jEntry, "", true);
    const typed = assessLendAmount(jEntry, "0.5", false);
    return max.state === "ok" && max.amountRaw === "all" && max.approxAllRaw === "999998" && max.closesAccount === false && typed.state === "below_min";
  })(), "small position");
  add("JLA-3: taking everything from Jupiter Lend closes no account — from Kamino it still does", (() => {
    const big = { ...jEntry, availableRaw: "5000000" };
    const j = assessLendAmount(big, "", true), jNear = assessLendAmount(big, "4.5", false), jPart = assessLendAmount(big, "2", false);
    const k = assessLendAmount({ kind: "withdraw", availableRaw: "5000000" }, "", true);
    const kSmall = assessLendAmount({ kind: "withdraw", availableRaw: "999998" }, "", true);
    return j.amountRaw === "all" && j.closesAccount === false && jNear.amountRaw === "all" && jNear.closesAccount === false && jPart.amountRaw === "2000000" && jPart.remainingRaw === "3000000" &&
      k.amountRaw === "all" && k.closesAccount === true && kSmall.state === "below_min";
  })(), "closes nothing");
  add("JLA-3: a Jupiter Lend deposit follows the same field rules as Kamino's, and names Safety Buffer money", (() => {
    const e = { venue: "jupiter_lend" as const, kind: "deposit" as const, availableRaw: "5000000", aboveBufferRaw: "2000000" };
    const a = assessLendAmount(e, "3", false);
    return a.state === "ok" && a.amountRaw === "3000000" && a.fromBufferRaw === "1000000" && a.staysInWalletRaw === "2000000" && assessLendAmount(e, "6", false).state === "too_much" && assessLendAmount(e, "0.5", false).state === "below_min";
  })(), "deposit field");

  add("JLA-4: the row's two reviews are Jupiter Lend's, with an amount field and no rate figure", (() => {
    const d = buildJupiterLendRowDepositReview({ id: "row-deposit:x", walletUsdcRaw: "5000000", aboveBufferRaw: "0", apyPct: null, priceUsd: 1 });
    const w = buildJupiterLendRowWithdrawReview({ id: "row-withdraw:x", positionRaw: "999998", priceUsd: 1 });
    const k = buildLendRowWithdrawReview({ id: "k", positionRaw: "5000000", apyPct: 3, priceUsd: 1 });
    return d.venue === "jupiter_lend" && d.kind === "deposit" && d.title === "Deposit USDC into Jupiter Lend" && d.apyText === null && d.amountEntry?.venue === "jupiter_lend" && d.amountEntry.availableRaw === "5000000" &&
      w.venue === "jupiter_lend" && w.kind === "withdraw" && w.title === "Withdraw USDC from Jupiter Lend" && w.amountEntry?.availableRaw === "999998" && k.venue === undefined && k.amountEntry?.venue === undefined;
  })(), "reviews");
  add("JLA-4: every line that names the destination names Jupiter Lend — and the Kamino lines read as before",
    lendVenueValue("jupiter_lend") === "Jupiter Lend USDC" && lendVenueValue() === "Kamino USDC lending" &&
    /* Amended 2026-12-10: "Available:" on every withdraw screen (Ashot). */ lendAvailableText("withdraw", "1.00", "jupiter_lend") === "Available: 1.00 USDC" && lendAvailableText("withdraw", "1.00") === "Available: 1.00 USDC" && lendAvailableText("deposit", "1.00", "jupiter_lend") === "In wallet: 1.00 USDC" &&
    lendTooMuchText("withdraw", "1.00", "jupiter_lend") === "You have 1.00 USDC in Jupiter Lend." && lendTooMuchText("withdraw", "1.00") === "You have 1.00 USDC in Kamino." &&
    lendCompleteNote("deposit", "jupiter_lend") === "Your USDC was deposited into Jupiter Lend." && lendCompleteNote("deposit") === "Your USDC was deposited into Kamino’s SOL/BTC lending market." &&
    lendCompleteNote("withdraw", "jupiter_lend") === lendCompleteNote("withdraw") &&
    lendFromBufferTooltip("jupiter_lend") === "This part still counts toward your Safety Buffer while it can be withdrawn from Jupiter Lend." && /withdrawn from Kamino\.$/.test(lendFromBufferTooltip()), "copy");
  const portfolio = read("components/PortfolioYieldStrategies.tsx");
  add("JLA-4: the Jupiter Lend row offers Deposit and Withdraw — never in Demo Mode, Withdraw greyed until its value is read",
    /isJupiterLendRow = \(p: WalletPosition\) => p\.candidateId === JUPITER_LEND_ROW_CANDIDATE_ID && p\.existingPositionOnly === true/.test(portfolio) &&
    /const jupiterRow = demo \? undefined : positions\.find\(isJupiterLendRow\)/.test(portfolio) &&
    /const jupiterRowRaw = jupiterRow != null && jupiterRow\.symbol === "USDC" && jupiterRow\.uiAmount != null/.test(portfolio) && /useJupiterLendPositionValue\(jupiterRow != null && jupiterRowRaw == null,/.test(portfolio) && /if \(isJupiterLendRow\(p\) && !demo\)/.test(portfolio) &&
    /disabled: jupiterValueRaw == null/.test(portfolio) && /buildJupiterLendRowDepositReview\(/.test(portfolio) && /buildJupiterLendRowWithdrawReview\(/.test(portfolio), "row actions");
  const modal = read("components/lend/LendReviewModal.tsx"), flow = read("components/lend/LendFlowSection.tsx"), sheet = read("components/lend/LendConfirmSheet.tsx"), hook = read("components/lend/useJupiterLendPositionValue.ts");
  add("JLA-4: the review hands its destination down; the flow asks and checks for that destination; the sheet names it",
    /const venue = review\.venue \?\? "kamino";/.test(modal) && /<LendVenueContext\.Provider value=\{venue\}>/.test(modal) &&
    (flow.match(/planFetcher\(\{ venue, actionId, kind, amountRaw/g) ?? []).length === 2 && (flow.match(/resolveLendPlan\([^;]*\{ venue, kind, amountRaw/g) ?? []).length === 2 &&
    // Amended 2026-12-10: the sheet also passes the Kamino vault's name (null for Jupiter Lend).
    /\{lendVenueValue\(venue, vaultName\)\}/.test(sheet) && /\{lendCompleteNote\(kind, venue, vaultName\)\}/.test(sheet) && // Amended 2026-12-10: the sheet shows Kamino's mark for the Kamino Vault as well — still never for Jupiter Lend.
    /venue === "kamino" \|\| venue === "kamino_vault" \? resolveProtocolIcon\("kamino\.svg"\) : null/.test(sheet), "threading");
  add("JLA-4: the position's value comes from a checked withdraw-everything plan, and is dropped when the wallet or balance changes",
    /amountRaw: LEND_WITHDRAW_ALL/.test(hook) && /resolveLendPlan\(result, \{ venue: "jupiter_lend"/.test(hook) && /value\.key === key \? value\.raw : null/.test(hook) && !/useWalletLendSubmitter|signTransaction|sendTransaction/.test(hook), "value");

  /* ---------------- JLP: the Portfolio row itself ---------------- */
  const rowOf = (exchangeRate: Parameters<typeof buildJupiterLendExistingPosition>[0]["exchangeRate"]) => toJupiterLendWalletPosition(buildJupiterLendExistingPosition({
    receiptBalanceRaw: "932329", exchangeRate, liquidity: null, price: { usdcPriceUsd: 1, fresh: true }, observedAt: "2026-12-09T00:00:00.000Z", sourceSlot: 0, walletFresh: true, sourceAccounts: [],
  }));
  const unvalued = rowOf(null);
  add("JLP-1: a position the app cannot value shows its receipt balance for what it is — 0.93 jlUSDC, never raw units under a USDC label",
    unvalued != null && unvalued.symbol === "jlUSDC" && unvalued.uiAmount === 0.932329 && unvalued.amount === "932329" && unvalued.valueUsd === null && formatAmount(unvalued) === "0.93 jlUSDC",
    unvalued ? formatAmount(unvalued) : "no row");
  add("JLP-1: the row carries the underlying asset's logo, and is still the one the in-app actions look for",
    unvalued != null && typeof unvalued.icon === "string" && unvalued.icon.length > 0 && unvalued.candidateId === JUPITER_LEND_ROW_CANDIDATE_ID && unvalued.existingPositionOnly === true, unvalued?.icon ?? "no icon");
  const valued = rowOf({ underlyingPerShareNum: "1000000", underlyingPerShareDen: "932329", calculationVersion: "test", sourceAccounts: [], sourceSlot: 1 });
  add("JLP-1: once a conversion is supplied the same row reads in USDC, with a value",
    valued != null && valued.symbol === "USDC" && valued.amount === "1000000" && valued.uiAmount === 1 && valued.valueUsd === 1 && formatAmount(valued) === "1 USDC", valued ? formatAmount(valued) : "no row");

  /* ---------------- JLX: the position's value, from a simulated withdrawal (amendment of 2026-12-09) ---------------- */
  const tokenAccount = (amount: bigint) => { const d = Buffer.alloc(165); d.writeBigUInt64LE(amount, 64); return d; };
  /** A node that holds `shares` jlUSDC (and `usdc` USDC) and answers each simulated withdrawal with `answer`. */
  const node = (shares: bigint, usdc: bigint | null, answer: (amount: "all" | bigint) => { usdcOut: bigint; burned: bigint } | "fail" | "throw") => {
    const asked: Array<"all" | bigint> = [];
    const rpc = {
      asked,
      getMultipleAccountsInfo: async () => [usdc == null ? null : { data: tokenAccount(usdc) }, shares < 0n ? null : { data: tokenAccount(shares) }],
      simulateTransaction: async (transaction: VersionedTransaction) => {
        const d = decodeKaminoLendTransaction(Buffer.from(transaction.serialize()).toString("base64"));
        const ix = d.ok ? d.instructions.find((i) => i.programId === JUPITER_LEND_PROGRAM_ID) : null;
        const raw = ix ? new DataView(ix.data.buffer, ix.data.byteOffset).getBigUint64(8, true) : 0n;
        const amount = raw === U64_MAX ? "all" as const : raw;
        asked.push(amount);
        const a = answer(amount);
        if (a === "throw") throw new Error("node down");
        if (a === "fail") return { context: { slot: 77 }, value: { err: { InstructionError: [1, "Custom"] }, accounts: null } };
        return { context: { slot: 77 }, value: { err: null, accounts: [{ data: [tokenAccount((usdc ?? 0n) + a.usdcOut).toString("base64"), "base64"] }, { data: [tokenAccount(shares - a.burned).toString("base64"), "base64"] }] } };
      },
    };
    return rpc as unknown as Parameters<typeof readJupiterLendRedemption>[0] & { asked: Array<"all" | bigint> };
  };
  add("JLX-1: the rate is exactly what the simulation showed — and impossible figures are no rate at all",
    json(redemptionExchangeRate({ usdcOutRaw: 1_000_000n, sharesBurnedRaw: 932_329n, slot: 5, sourceAccounts: ["a"] })) === json({ underlyingPerShareNum: "1000000", underlyingPerShareDen: "932329", calculationVersion: "jup_lend_redemption_valuation_1.0.0", sourceAccounts: ["a"], sourceSlot: 5 }) &&
    redemptionExchangeRate({ usdcOutRaw: 0n, sharesBurnedRaw: 5n, slot: 1, sourceAccounts: [] }) == null && redemptionExchangeRate({ usdcOutRaw: 5n, sharesBurnedRaw: 0n, slot: 1, sourceAccounts: [] }) == null &&
    redemptionExchangeRate({ usdcOutRaw: 100n, sharesBurnedRaw: 102n, slot: 1, sourceAccounts: [] }) == null && redemptionExchangeRate({ usdcOutRaw: 100n, sharesBurnedRaw: 101n, slot: 1, sourceAccounts: [] }) != null &&
    redemptionExchangeRate({ usdcOutRaw: 301n, sharesBurnedRaw: 100n, slot: 1, sourceAccounts: [] }) == null, "bounds");
  add("JLX-1: what is simulated is the wallet's own withdrawal — the exact instruction the rule set knows, and nothing else of the wallet's", (() => {
    const all = buildJupiterLendRedemptionSimulation(WALLET, "all"), part = buildJupiterLendRedemptionSimulation(WALLET, 5_000_000n);
    const b64 = (v: VersionedTransaction | null) => (v ? Buffer.from(v.serialize()).toString("base64") : "");
    return ok(b64(all), "withdraw", "all").ok && ok(b64(part), "withdraw", "5000000").ok && buildJupiterLendRedemptionSimulation("nope", "all") == null;
  })(), "simulated transaction");
  const full = node(932_329n, 5_000_000n, (amount) => (amount === "all" ? { usdcOut: 1_000_000n, burned: 932_329n } : "fail"));
  const fullRead = await readJupiterLendRedemption(full, WALLET);
  add("JLX-2: everything can be withdrawn → the value is the USDC that would arrive, all of it liquid, in one simulation",
    fullRead != null && fullRead.exchangeRate.underlyingPerShareNum === "1000000" && fullRead.exchangeRate.underlyingPerShareDen === "932329" && fullRead.exchangeRate.sourceSlot === 77 &&
    fullRead.liquidity.currentlyLiquidUnderlyingRaw === "1000000" && fullRead.liquidity.limited === false && fullRead.liquidity.fresh === true && full.asked.join() === "all", full.asked.join());
  const limited = node(149_840_690_952_125n, 0n, (amount) => (amount === "all" ? "fail" : { usdcOut: amount, burned: 932_330_000n }));
  const limitedRead = await readJupiterLendRedemption(limited, WALLET);
  add("JLX-2: everything cannot leave at once → a 1,000 USDC withdrawal gives the rate, and only that much counts as liquid",
    limitedRead != null && limitedRead.exchangeRate.underlyingPerShareNum === "1000000000" && limitedRead.exchangeRate.underlyingPerShareDen === "932330000" &&
    limitedRead.liquidity.limited === true && limitedRead.liquidity.currentlyLiquidUnderlyingRaw === "1000000000" && limited.asked.join() === "all,1000000000", limited.asked.join());
  add("JLX-2: a small position that cannot leave whole is probed with no more than it holds", await (async () => {
    const n = node(400_000n, 0n, (amount) => (amount === "all" ? "fail" : { usdcOut: amount, burned: 372_931n }));
    const r = await readJupiterLendRedemption(n, WALLET);
    return r != null && n.asked.join() === "all,400000" && r.liquidity.limited === true;
  })(), "probe size");
  add("JLX-2: no value when nothing can be simulated, the figures are impossible, the account is empty or the node fails", await (async () => {
    const cases = await Promise.all([
      readJupiterLendRedemption(node(932_329n, 0n, () => "fail"), WALLET),
      readJupiterLendRedemption(node(932_329n, 0n, () => "throw"), WALLET),
      readJupiterLendRedemption(node(932_329n, 0n, (a) => (a === "all" ? { usdcOut: 500_000n, burned: 932_329n } : "fail")), WALLET), // less than 1 USDC a share
      readJupiterLendRedemption(node(932_329n, 0n, (a) => (a === "all" ? { usdcOut: 5_000_000n, burned: 932_329n } : "fail")), WALLET), // more than 3
      readJupiterLendRedemption(node(0n, 0n, () => ({ usdcOut: 1n, burned: 1n })), WALLET),
      readJupiterLendRedemption(node(-1n, 0n, () => ({ usdcOut: 1n, burned: 1n })), WALLET),
      readJupiterLendRedemption(node(932_329n, 0n, () => "fail"), "nope"),
    ]);
    return cases.every((r) => r == null);
  })(), "fail closed");
  add("JLX-2: a wallet with no USDC account yet is still valued (the simulation opens it)", await (async () => {
    const r = await readJupiterLendRedemption(node(932_329n, null, (a) => (a === "all" ? { usdcOut: 1_000_000n, burned: 932_329n } : "fail")), WALLET);
    return r != null && r.liquidity.currentlyLiquidUnderlyingRaw === "1000000";
  })(), "no USDC account");
  const valuedRow = (reading: Awaited<ReturnType<typeof readJupiterLendRedemption>>, shares: string) => toJupiterLendWalletPosition(buildJupiterLendExistingPosition({
    receiptBalanceRaw: shares, exchangeRate: reading?.exchangeRate ?? null, liquidity: reading?.liquidity ?? null, price: { usdcPriceUsd: 1, fresh: true }, observedAt: "2026-12-09T00:00:00.000Z", sourceSlot: 77, walletFresh: true, sourceAccounts: [],
  }));
  const rowFull = valuedRow(fullRead, "932329"), rowLimited = valuedRow(limitedRead, "149840690952125");
  add("JLX-3: the valued row reads in USDC with a dollar value, is fully withdrawable, and counts toward the Safety Buffer",
    rowFull != null && formatAmount(rowFull) === "1 USDC" && rowFull.valueUsd === 1 && rowFull.liquidValueUsd === 1 && rowFull.withdrawalState === "fully_withdrawable" &&
    classifyPositionCoverage(rowFull).inclusionState === "included_liquid" && classifyPositionCoverage(rowFull).verifiedLiquidValueUsd === 1, rowFull ? formatAmount(rowFull) : "no row");
  add("JLX-3: a position too large to leave at once is valued in full, but only the proven part counts as liquid",
    rowLimited != null && rowLimited.withdrawalState === "partially_withdrawable" && rowLimited.amount === "160716367543814" && Math.round(rowLimited.valueUsd ?? 0) === 160_716_368 && rowLimited.liquidValueUsd === 1000 &&
    classifyPositionCoverage(rowLimited).inclusionState === "included_partial" && classifyPositionCoverage(rowLimited).verifiedLiquidValueUsd === 1000, String(rowLimited?.valueUsd));
  add("JLX-3: an unvalued row counts toward nothing, as before", unvalued != null && classifyPositionCoverage(unvalued).verifiedLiquidValueUsd === 0 && unvalued.withdrawalState === "unresolved", "unvalued");
  const walletRead = read("wallet/useWalletPortfolio.ts");
  add("JLX-4: the wallet read values the position by simulation — and the July finding about the layout still stands, undecoded",
    /readJupiterLendRedemption\(connection, owner\.toBase58\(\)\)/.test(walletRead) && /exchangeRate: redemption\?\.exchangeRate \?\? null,/.test(walletRead) && /liquidity: redemption\?\.liquidity \?\? null,/.test(walletRead) &&
    !/resolveJupiterLendExchangeRate/.test(walletRead) && SOURCE_TO_ACCOUNT_APPLICABILITY.status === "unresolved" &&
    JUPITER_LEND_REDEMPTION_VALUATION.decidedAt === "2026-12-09" && JUPITER_LEND_REDEMPTION_VALUATION.doesNotMakeSuggestionEligible === true &&
    !/getAccountInfo|\.data\.slice|readBigUInt64LE\((?!64)/.test(read("wallet/jupiterLendRedemptionValuation.ts").replace(/tokenAmount[\s\S]*?\n}\n/, "")), "amendment");

  /* ---------------- JLY: the yearly rate, as Jupiter publishes it (live) ---------------- */
  /** The USDC entry of Jupiter's token list, as captured read-only on 2026-12-09 (only the fields read here). */
  const usdcEntry = (over: Record<string, unknown> = {}) => ({ address: "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D", symbol: "jlUSDC", assetAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", rewardsRate: "27", supplyRate: "315", totalRate: "342", ...over });
  const otherMarket = { address: "2uQsyo1fXXQkDtcpXnLofWy88PxcvnfH2L8FPSE62FVU", symbol: "jlSOL", assetAddress: "So11111111111111111111111111111111111111112", rewardsRate: "0", supplyRate: "500", totalRate: "500" };
  add("JLY-1: Jupiter's published rate for the USDC market is read as percent a year: 342 → 3.42% (3.15% lending + 0.27% rewards)",
    json(parseJupiterLendUsdcRate([otherMarket, usdcEntry()])) === json({ totalApyPct: 3.42, supplyApyPct: 3.15, rewardsApyPct: 0.27 }), json(parseJupiterLendUsdcRate([otherMarket, usdcEntry()])));
  add("JLY-1: the market is found by both mints — never by a symbol — and anything that does not add up or is not plausible is no rate",
    parseJupiterLendUsdcRate([otherMarket]) == null && parseJupiterLendUsdcRate([{ ...otherMarket, symbol: "jlUSDC" }]) == null &&
    parseJupiterLendUsdcRate([usdcEntry({ assetAddress: otherMarket.assetAddress })]) == null && parseJupiterLendUsdcRate([usdcEntry(), usdcEntry()]) == null &&
    parseJupiterLendUsdcRate([usdcEntry({ totalRate: "400" })]) == null && parseJupiterLendUsdcRate([usdcEntry({ supplyRate: "5001", rewardsRate: "0", totalRate: "5001" })]) == null &&
    parseJupiterLendUsdcRate([usdcEntry({ supplyRate: "0", rewardsRate: "0", totalRate: "0" })]) == null && parseJupiterLendUsdcRate([usdcEntry({ totalRate: 342 })]) == null &&
    parseJupiterLendUsdcRate([usdcEntry({ supplyRate: "-1" })]) == null && parseJupiterLendUsdcRate({}) == null && parseJupiterLendUsdcRate(null) == null, "fail closed");
  add("JLY-2: it is read live from Jupiter's own API, and no answer is no rate — never an error, never an old figure", await (async () => {
    const urls: string[] = [];
    const good = await fetchJupiterLendUsdcRate((async (url: string) => { urls.push(url); return respond(200, [usdcEntry()]); }) as unknown as typeof fetch);
    const down = await fetchJupiterLendUsdcRate((async () => respond(503, {})) as unknown as typeof fetch);
    const thrown = await fetchJupiterLendUsdcRate((async () => { throw new Error("offline"); }) as unknown as typeof fetch);
    const junk = await fetchJupiterLendUsdcRate((async () => ({ status: 200, json: async () => { throw new Error("not json"); } })) as unknown as typeof fetch);
    return good?.totalApyPct === 3.42 && urls.join() === JUPITER_LEND_TOKENS_URL && JUPITER_LEND_TOKENS_URL.endsWith("/lend/v1/earn/tokens") && down == null && thrown == null && junk == null;
  })(), "live");
  const rated = toJupiterLendWalletPosition(buildJupiterLendExistingPosition({
    receiptBalanceRaw: "932329", exchangeRate: fullRead?.exchangeRate ?? null, liquidity: fullRead?.liquidity ?? null, price: { usdcPriceUsd: 1, fresh: true },
    observedAt: "2026-12-09T00:00:00.000Z", sourceSlot: 77, walletFresh: true, sourceAccounts: [], publishedApyPct: 3.42,
  }));
  add("JLY-3: the row carries the rate; with none read it carries none — a rate is never invented",
    rated?.apy === 3.42 && rowFull?.apy === null && unvalued?.apy === null &&
    toJupiterLendWalletPosition(buildJupiterLendExistingPosition({ receiptBalanceRaw: "1", exchangeRate: null, liquidity: null, price: { usdcPriceUsd: 1, fresh: true }, observedAt: "x", sourceSlot: 0, walletFresh: true, publishedApyPct: Number.NaN }))?.apy === null, String(rated?.apy));
  add("JLY-3: the row's Deposit screen states that rate, and estimates earnings from it", (() => {
    const d = buildJupiterLendRowDepositReview({ id: "row-deposit:x", walletUsdcRaw: "5000000", aboveBufferRaw: "5000000", apyPct: 3.42, priceUsd: 1 });
    const none = buildJupiterLendRowDepositReview({ id: "row-deposit:x", walletUsdcRaw: "5000000", aboveBufferRaw: "5000000", apyPct: null, priceUsd: 1 });
    const a = d.amountEntry ? assessLendAmount(d.amountEntry, "2", false) : null;
    return d.apyText === "~3.42%" && none.apyText === null && a?.estYearlyUsd != null && Math.abs(a.estYearlyUsd - 0.0684) < 1e-9;
  })(), "deposit screen");
  add("JLY-4: the wallet read asks for the value and the rate together, and hands the rate to the row",
    walletRead.includes("const [redemption, publishedRate] = await Promise.all([readJupiterLendRedemption(connection, owner.toBase58()), fetchJupiterLendUsdcRate()]);") &&
    walletRead.includes("publishedApyPct: publishedRate?.totalApyPct ?? null,") && portfolio.includes('const apyPct = typeof p.apy === "number" ? p.apy : null;'), "wiring");

  /* ---------------- JLR: a held Jupiter Lend position and the rest of the rail (Ashot, 2026-12-09: "did you lost rebalance") ---------------- */
  // Opening a 1 USDC Jupiter Lend position took Rebalance, Add USDC and Review Yield Positions off a $15.5k wallet: the
  // completeness check marked ANY Jupiter Lend row "value could not be verified", which makes the whole allocation
  // unmeasurable. A VALUED row is now complete; an unvalued one still holds the rail back (fail closed, as before).
  const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const walletLike = (): WalletPosition[] => [
    { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", mint: "So11111111111111111111111111111111111111112", amount: "2000000000", uiAmount: 2, decimals: 9, priceUsd: 150, valueUsd: 300, detection: "direct_wallet_balance" },
    { id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC_MINT, amount: "5000000", uiAmount: 5, decimals: 6, priceUsd: 1, valueUsd: 5, detection: "direct_wallet_balance" },
    { id: "kamino-usdc", source: "wallet", type: "token", symbol: "USDC", name: "Kamino USDC", mint: USDC_MINT, amount: "15514000000", uiAmount: 15514, decimals: 6, priceUsd: 1, valueUsd: 15514, liquidValueUsd: 15514, detection: "protocol_position", candidateId: "kamino_usdc_lending", existingPositionOnly: true, withdrawalState: "fully_withdrawable" },
  ] as unknown as WalletPosition[];
  const NOW_R = Date.parse("2026-12-09T10:00:00Z");
  const railIds = (positions: WalletPosition[]) => {
    const r = deriveRailSuggestions({ positions, pricedAsOf: NOW_R, goal: DEMO_GOAL, dataMode: "demo_fixture", externalMeasurementPositions: [],
      marketConditionsCacheInput: buildDemoMarketCacheInput(NOW_R), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW_R, contributionSchedule: { nowMs: NOW_R, record: null } });
    // AMENDED 2026-12-29: a Rebalance that cannot be sized shows greyed (it says why on its button): held back, as before.
    return r.cards.filter((c) => !(c.id === "rebalance_to_plan" && c.status === "disabled" && r.swapActionById?.[c.id] == null && r.reviewDetailsById[c.id] == null)).map((c) => c.id);
  };
  const without = railIds(walletLike());
  const withValued = rowFull ? railIds([...walletLike(), rowFull]) : [];
  const withUnvalued = unvalued ? railIds([...walletLike(), unvalued]) : [];
  add("JLR-1: a valued Jupiter Lend position leaves the rail as it was — Rebalance included",
    without.includes("rebalance_to_plan") && json(withValued) === json(without), `${without.join(",")} | ${withValued.join(",")}`);
  add("JLR-1: an unvalued one still holds back what needs the whole allocation (fail closed, as before the valuation)",
    !withUnvalued.includes("rebalance_to_plan"), withUnvalued.join(","));
  add("JLR-2: the completeness check: valued → complete; unvalued → 'could not be verified'",
    rowFull != null && unvalued != null && assessPositionCompleteness(rowFull).valueState === "complete" && assessPositionCompleteness(unvalued).valueState === "unresolved", "completeness");
  add("JLR-3: a valued Jupiter Lend position is on the stable side, and never a source the app proposes moving money out of",
    /p\.candidateId === "kamino_usdc_lending" \|\| p\.candidateId === "kamino_steakhouse_usdc" \|\| p\.candidateId === "jupiter_lend_usdc"/.test(read("suggestions/rebalanceAssessment.ts")) &&
    /if \(cls === "jupiter_lend"\) return exclude\("existing_position_only"/.test(read("suggestions/rebalanceAssessment.ts")), "rebalance");
  return checks;
}

function json(v: unknown): string { return JSON.stringify(v); }
