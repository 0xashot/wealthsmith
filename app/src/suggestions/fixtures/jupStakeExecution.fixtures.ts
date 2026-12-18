/**
 * jupStakeExecution.fixtures — the staked-JUP lane (2026-12-17): the rules and the server, switch off. A made-up wallet;
 * every address of its own is derived from it.
 *   JSX-1 our builders make the recorded real add, unstake and withdrawal: same codes, lengths, accounts, order and flags
 *   JSX-2 the rules accept our four plans (7,000 lamports each) and the recorded shapes
 *   JSX-3 …and refuse everything else: another wallet's stake, another destination or source, the opposite direction, an
 *         extra signer, a first stake, separate unstakes, every other instruction of the program, wrong lengths, extra or
 *         missing instructions, a costly fee, a lookup table, a legacy transaction
 *   JSX-4 when each action is allowed, by the chain's clock: an empty max-locked stake is never added to; no cancel under
 *         two minutes from the end
 *   JSX-5 the chain read: no stake and couldn't read are different answers; funds; a JUP account that changed hands
 *   JSX-6 the simulation: what it reads, what a failure means
 *   JSX-7 the handler: switch first, four fields and nothing else, refusals, and a plan only when the simulation did exactly
 *         what the action is
 *   JSX-8 the check before the wallet: ok, changed (show the new figures first), refused
 *   JSX-9 wiring: mounted, proxied, the switch is set nowhere, nothing signs, no first stake can be built
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Buffer } from "buffer";
import { AddressLookupTableAccount, Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { JUP_STAKE_LOCKER, JUP_STAKE_PROGRAM_ID, JUP_TOKEN_MINT, type JupStakeAccount, type JupStakeEscrow } from "../../wallet/jupStake";
import { JUP_STAKE_WALKTHROUGH_NOW as NOW, JUP_STAKE_WALKTHROUGH_WALLET, sampleJupEscrow, sampleJupLocker } from "../../pages/jupStakeWalkthroughFixtures";
import {
  JUP_STAKE_ACTIONS, JUP_STAKE_EXECUTE_ROUTE, JUP_STAKE_EXECUTION_ENABLED_KEY, JUP_STAKE_PLAN_TTL_MS,
  type JupStakeAction, type JupStakePlan, type JupStakeRequest,
} from "../jupStakeExecution/jupStakeContracts";
import {
  JUP_STAKE_IX, JUP_STAKE_NETWORK_FEE_LAMPORTS, SYSTEM_PROGRAM, TOKEN_PROGRAM, jupStakeAccounts, jupStakeAddIx, jupStakeComputeIxs,
  jupStakeCreateJupAccountIx, jupStakePlanInstructions, jupStakeToggleIx, jupStakeWithdrawIx,
} from "../jupStakeExecution/jupStakeInstructions";
import { jupStakeStateRefusal } from "../jupStakeExecution/jupStakeAmounts";
import { verifyJupStakePlan, type JupStakeAsked } from "../jupStakeExecution/jupStakeVerification";
import { checkJupStakePlan, type JupStakeShown } from "../jupStakeExecution/jupStakePlanCheck";
import {
  buildJupStake, compileJupStakeTransaction, jupStakeSimulationError, planJupStake, simulateJupStake,
  type JupStakeBuildResult, type JupStakeChainAccount, type JupStakeChainRead, type JupStakeSimulationEffect,
} from "../../server/jupStakeExecution/jupStakeClient";
import { createJupStakeHandler, isJupStakeExecutionEnabled, type JupStakeDeps } from "../../server/jupStakeExecution/jupStakeHandler";
import { createJupStakeHandlerFromEnv } from "../../server/jupStakeExecution/jupStakeFromEnv";

const WALLET = JUP_STAKE_WALKTHROUGH_WALLET.toBase58();
const OTHER = Keypair.fromSeed(Uint8Array.from({ length: 32 }, () => 7)).publicKey.toBase58();
const MINE = jupStakeAccounts(WALLET)!;
const THEIRS = jupStakeAccounts(OTHER)!;
const BLOCKHASH = "11111111111111111111111111111111";
const ADD_RAW = "250000000", STAKED = 6_410_031_015n, WAIT = 604_800, FEE = JUP_STAKE_NETWORK_FEE_LAMPORTS;
const ESCROW_LAMPORTS = 3_132_000n, DEPOSIT = 754_475n; // a real stake account's and a new JUP account's, 2026-12-17

const pk = (a: string) => new PublicKey(a);
const req = (action: JupStakeAction, o: Partial<JupStakeRequest> = {}): JupStakeRequest =>
  ({ actionId: `jup-stake-${action}:x`, walletPublicKey: WALLET, action, ...(action === "add" ? { amountRaw: ADD_RAW } : {}), ...o });
const b64 = (tx: VersionedTransaction) => Buffer.from(tx.serialize()).toString("base64");
const v0 = (instructions: TransactionInstruction[], payer = WALLET) => b64(new VersionedTransaction(new TransactionMessage({ payerKey: pk(payer), recentBlockhash: BLOCKHASH, instructions }).compileToV0Message()));
const verdict = (txs: string[], asked: JupStakeAsked) => { const r = verifyJupStakePlan(txs, asked); return r.ok ? `ok:${r.networkFeeLamports}` : `${r.reason}${r.detail ? `/${r.detail}` : ""}`; };
/** The instruction as a wallet would see it: program, data, and each account with its flags. */
const told = (ix: TransactionInstruction) => `${ix.programId.toBase58()} ${Buffer.from(ix.data).toString("hex")} ${ix.keys.map((k) => `${k.pubkey.toBase58()}${k.isSigner ? "S" : ""}${k.isWritable ? "W" : ""}`).join(" ")}`;

const tokenAccount = (owner: string, amount: bigint, lamports = 2_039_280, mint = JUP_TOKEN_MINT): JupStakeChainAccount => {
  const data = new Uint8Array(165);
  data.set(pk(mint).toBytes(), 0);
  data.set(pk(owner).toBytes(), 32);
  new DataView(data.buffer).setBigUint64(64, amount, true);
  data[108] = 1;
  return { owner: TOKEN_PROGRAM, lamports, data };
};
const clockAccount = (seconds: number): JupStakeChainAccount => {
  const data = new Uint8Array(40);
  new DataView(data.buffer).setBigInt64(32, BigInt(seconds), true);
  return { owner: "Sysvar1111111111111111111111111111111111111", lamports: 1, data };
};
const onChain = (a: JupStakeAccount, lamports: bigint = ESCROW_LAMPORTS): JupStakeChainAccount => ({ owner: a.owner.toBase58(), lamports: Number(lamports), data: a.data });
const system = (lamports: number): JupStakeChainAccount => ({ owner: SYSTEM_PROGRAM, lamports, data: new Uint8Array(0) });
type Escrow = Parameters<typeof sampleJupEscrow>[0];
const IN_5_DAYS = NOW + 5 * 86_400;
const staking: Escrow = { amountRaw: STAKED, maxLock: true, endsAt: 1 }, unstaking: Escrow = { amountRaw: STAKED, maxLock: false, endsAt: IN_5_DAYS }, ready: Escrow = { amountRaw: STAKED, maxLock: false, endsAt: NOW - 60 };
/** The state each action needs. */
const good: Record<JupStakeAction, Escrow> = { add: staking, unstake: staking, cancel_unstake: unstaking, withdraw: ready };
const chain = (escrow: Escrow | null, o: Partial<JupStakeChainRead> = {}): JupStakeChainRead => ({
  escrow: escrow && onChain(sampleJupEscrow(escrow)), walletJup: tokenAccount(WALLET, 1_000_000_000n), wallet: system(50_000_000), locker: onChain(sampleJupLocker()), clock: clockAccount(NOW), ...o,
});

export async function runJupStakeExecutionFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  /* JSX-1 — THE RECORDED TRANSACTIONS (2026-10-30 add; 2026-12-17 full unstake and withdrawal), one signer each: program,
     data, and each account's role and resolved flags, as read from the chain. Their wallets are replaced by ours and the
     wallet's accounts derived again; the added amount is ours. */
  const role = { L: JUP_STAKE_LOCKER, E: MINE.escrow, V: MINE.escrowJup, W: WALLET, J: MINE.walletJup, T: TOKEN_PROGRAM };
  const recorded = (data: string, accounts: string) => new TransactionInstruction({
    programId: pk(JUP_STAKE_PROGRAM_ID), data: Buffer.from(data, "hex"),
    keys: accounts.split(" ").map((a) => ({ pubkey: pk(role[a[0] as keyof typeof role]), isSigner: a.includes("s"), isWritable: a.includes("w") })),
  });
  const amountHex = "80b2e60e00000000"; // 250,000,000
  const REAL: Record<"add" | "unstake" | "withdraw", TransactionInstruction> = {
    add: recorded(`05a87635482ecb92${amountHex}`, "Lw Ew Vw Wsw Jw T"),
    unstake: recorded("a39da184b36b7f8f00", "L Ew Wsw"),
    withdraw: recorded("b712469c946da122", "Lw Ew Wsw Vw Jw Wsw T"),
  };
  /* The recorded flags are the MESSAGE's: the wallet pays, so it reads as writable everywhere. Ours resolve the same way. */
  const resolved = (ix: TransactionInstruction) => told(new TransactionInstruction({ programId: ix.programId, data: ix.data, keys: ix.keys.map((k) => (k.pubkey.toBase58() === WALLET ? { ...k, isSigner: true, isWritable: true } : k)) }));
  const ours = { add: jupStakeAddIx(WALLET, MINE, ADD_RAW), unstake: jupStakeToggleIx(WALLET, MINE, false), withdraw: jupStakeWithdrawIx(WALLET, MINE) };
  for (const k of ["add", "unstake", "withdraw"] as const) {
    add(`JSX-1: our ${k} is the recorded real one: same code, length, accounts, order and flags`, resolved(ours[k]) === told(REAL[k]), resolved(ours[k]));
  }
  add("JSX-1: cancel is the unstake instruction with its last byte turned to 1, and nothing else differs",
    told(jupStakeToggleIx(WALLET, MINE, true)) === told(ours.unstake).replace("7f8f00", "7f8f01"), told(jupStakeToggleIx(WALLET, MINE, true)));

  /* JSX-2 */
  const compiled = (action: JupStakeAction) => b64(compileJupStakeTransaction(req(action), BLOCKHASH));
  const oks = JUP_STAKE_ACTIONS.map((a) => verdict([compiled(a)], req(a)));
  add("JSX-2: the rules accept our four plans, and compute the 7,000-lamport fee from the bytes", oks.every((x) => x === "ok:7000") && FEE === 7_000n, oks.join());
  const recordedBudget = jupStakeComputeIxs(150_000, 666n); // the recorded ones: last in the transaction, 5,100 lamports paid
  add("JSX-2: …and the recorded real add and unstake, compute budget last (5,100 lamports)",
    verdict([v0([REAL.add, ...recordedBudget])], req("add")) === "ok:5100" && verdict([v0([REAL.unstake, ...recordedBudget])], req("unstake")) === "ok:5100",
    `${verdict([v0([REAL.add, ...recordedBudget])], req("add"))} ${verdict([v0([REAL.unstake, ...recordedBudget])], req("unstake"))}`);
  add("JSX-2: the recorded real withdrawal passes with our JUP-account step in front, and not without it: the step is required",
    verdict([v0([jupStakeCreateJupAccountIx(WALLET, MINE), REAL.withdraw])], req("withdraw")) === "ok:5000" && verdict([v0([REAL.withdraw])], req("withdraw")) === "structure/jup_account_count",
    verdict([v0([REAL.withdraw])], req("withdraw")));

  /* JSX-3 */
  const swap = (ix: TransactionInstruction, at: number, to: string) => new TransactionInstruction({ programId: ix.programId, data: ix.data, keys: ix.keys.map((k, i) => (i === at ? { ...k, pubkey: pk(to) } : k)) });
  const withData = (ix: TransactionInstruction, hex: string) => new TransactionInstruction({ programId: ix.programId, data: Buffer.from(hex, "hex"), keys: ix.keys });
  const budget = jupStakeComputeIxs();
  const create = jupStakeCreateJupAccountIx(WALLET, MINE);
  const signerToo = new TransactionInstruction({ programId: ours.unstake.programId, data: ours.unstake.data, keys: [...ours.unstake.keys, { pubkey: pk(OTHER), isSigner: true, isWritable: true }] });
  const anchor = (hex: string, keys = ours.unstake.keys) => new TransactionInstruction({ programId: pk(JUP_STAKE_PROGRAM_ID), data: Buffer.from(hex, "hex"), keys });
  const transfer = new TransactionInstruction({ programId: pk(SYSTEM_PROGRAM), data: Buffer.from("0200000001000000000000", "hex"), keys: [{ pubkey: pk(WALLET), isSigner: true, isWritable: true }, { pubkey: pk(OTHER), isSigner: false, isWritable: true }] });
  const tokenTransfer = new TransactionInstruction({ programId: pk(TOKEN_PROGRAM), data: Buffer.from("030100000000000000", "hex"), keys: [{ pubkey: pk(MINE.walletJup), isSigner: false, isWritable: true }, { pubkey: pk(THEIRS.walletJup), isSigner: false, isWritable: true }, { pubkey: pk(WALLET), isSigner: true, isWritable: false }] });
  const memo = new TransactionInstruction({ programId: pk("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), data: Buffer.from("x"), keys: [] });
  const lookup = new AddressLookupTableAccount({ key: pk(OTHER), state: { deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: [pk(MINE.escrow)] } });
  const withTable = b64(new VersionedTransaction(new TransactionMessage({ payerKey: pk(WALLET), recentBlockhash: BLOCKHASH, instructions: [...budget, ours.unstake] }).compileToV0Message([lookup])));
  const legacy = b64(new VersionedTransaction(new TransactionMessage({ payerKey: pk(WALLET), recentBlockhash: BLOCKHASH, instructions: [...budget, ours.unstake] }).compileToLegacyMessage()));
  const refusals: Array<[string, JupStakeAction, TransactionInstruction[] | string[], string]> = [
    ["an add into someone else's stake (the program allows it)", "add", [swap(ours.add, 1, THEIRS.escrow)], "account_mismatch/add"],
    ["an add whose JUP goes to another account", "add", [swap(ours.add, 2, THEIRS.escrowJup)], "account_mismatch/add"],
    ["an add from another JUP account", "add", [swap(ours.add, 4, THEIRS.walletJup)], "account_mismatch/add"],
    ["an add under another locker", "add", [swap(ours.add, 0, OTHER)], "account_mismatch/add"],
    ["an add of one unit more than asked", "add", [jupStakeAddIx(WALLET, MINE, "250000001")], "amount_mismatch/add"],
    ["an add cut short", "add", [withData(ours.add, "05a87635482ecb92")], "instruction_not_allowed/length"],
    ["an add with a byte too many", "add", [withData(ours.add, `05a87635482ecb92${amountHex}00`)], "instruction_not_allowed/length"],
    ["two adds", "add", [ours.add, ours.add], "structure/staking_count"],
    ["no staking instruction", "add", [], "structure/staking_count"],
    ["an add that also opens a JUP account", "add", [create, ours.add], "instruction_not_allowed/jup_account"],
    ["unstake asked, cancel built (the last byte flipped)", "unstake", [jupStakeToggleIx(WALLET, MINE, true)], "wrong_direction/unstake"],
    ["cancel asked, unstake built", "cancel_unstake", [ours.unstake], "wrong_direction/cancel_unstake"],
    ["cancel with a last byte of 2", "cancel_unstake", [withData(ours.unstake, "a39da184b36b7f8f02")], "wrong_direction/cancel_unstake"],
    ["unstake without its last byte", "unstake", [withData(ours.unstake, "a39da184b36b7f8f")], "instruction_not_allowed/length"],
    ["someone else's stake unstaked", "unstake", [swap(ours.unstake, 1, THEIRS.escrow)], "account_mismatch/unstake"],
    ["an unstake with an account too many", "unstake", [new TransactionInstruction({ ...ours.unstake, keys: [...ours.unstake.keys, { pubkey: pk(OTHER), isSigner: false, isWritable: false }] })], "account_mismatch/unstake"],
    ["unstake and cancel together", "unstake", [ours.unstake, jupStakeToggleIx(WALLET, MINE, true)], "wrong_direction/unstake"],
    ["an add slipped in with an unstake", "unstake", [ours.unstake, ours.add], "instruction_not_allowed/staking:05a87635482ecb92"],
    ["an extra signer", "unstake", [signerToo], "signer_mismatch"],
    ["another wallet paying", "unstake", [v0([...budget, ours.unstake], OTHER)], "signer_mismatch"],
    ["a withdrawal into someone else's JUP account (the program doesn't check)", "withdraw", [create, swap(ours.withdraw, 4, THEIRS.walletJup)], "account_mismatch/withdraw"],
    ["a withdrawal of someone else's stake", "withdraw", [create, swap(swap(ours.withdraw, 1, THEIRS.escrow), 3, THEIRS.escrowJup)], "account_mismatch/withdraw"],
    ["a withdrawal before its JUP-account step", "withdraw", [ours.withdraw, create], "structure/order"],
    ["the JUP-account step twice", "withdraw", [create, create, ours.withdraw], "structure/jup_account_count"],
    ["a JUP account opened for someone else", "withdraw", [jupStakeCreateJupAccountIx(OTHER, THEIRS), ours.withdraw], "signer_mismatch"],
    ["an account opened for another token", "withdraw", [swap(create, 3, "So11111111111111111111111111111111111111112"), ours.withdraw], "account_mismatch/jup_account"],
    ["the JUP-account step in its non-idempotent form", "withdraw", [withData(create, "00"), ours.withdraw], "instruction_not_allowed/jup_account"],
    ["a withdrawal with a byte too many", "withdraw", [create, withData(ours.withdraw, "b712469c946da12200")], "instruction_not_allowed/length"],
    ["an add asked, a withdrawal built", "add", [create, ours.withdraw], "instruction_not_allowed/jup_account"],
    ["a memo", "unstake", [ours.unstake, memo], "program_not_allowed/MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    ["a SOL transfer", "unstake", [ours.unstake, transfer], `program_not_allowed/${SYSTEM_PROGRAM}`],
    ["a JUP transfer", "withdraw", [create, ours.withdraw, tokenTransfer], `program_not_allowed/${TOKEN_PROGRAM}`],
    ["a fee of 20,001 lamports", "unstake", [v0([...jupStakeComputeIxs(100_000, 150_001n), ours.unstake])], "fee_too_high"],
    ["two compute prices", "unstake", [budget[1], ours.unstake], "structure/compute_budget"],
    ["a compute price without a limit", "unstake", [v0([budget[1], ours.unstake])], "structure/compute_budget"],
    ["an unknown compute-budget instruction", "unstake", [new TransactionInstruction({ programId: budget[0].programId, data: Buffer.from("0400000001", "hex"), keys: [] }), ours.unstake], "instruction_not_allowed/compute_budget"],
    ["an address lookup table", "unstake", [withTable], "lookup_table"],
    ["a legacy transaction", "unstake", [legacy], "not_versioned"],
    ["bytes that are not a transaction", "unstake", ["AAAA"], "undecodable"],
    ["two transactions", "unstake", [compiled("unstake"), compiled("unstake")], "structure/transaction_count"],
      ];
  // Every other instruction of the program, by its own code (IDL locked_voter 0.2.0), whichever action was asked.
  for (const [name, hex] of [
    ["newEscrow: a first stake", "d8b68f0bdc2656b9"], ["newLocker", "b185205ae5d8832f"], ["extendLockDuration", "b169c481998988e6"], ["openPartialUnstaking", "c989cfaf4f5fdc1b"],
    ["mergePartialUnstaking", "be9aa399a87328ad"], ["withdrawPartialUnstaking", "c9ca897c0203f557"], ["setVoteDelegate", "2eecf1f3fb6c9c0c"],
    ["castVote", "14d40fbd45b44597"], ["activateProposal", "5abacbea46b9bf15"], ["setLockerParams", "6a278454fe4da1a9"],
  ]) refusals.push([name, "unstake", [ours.unstake, anchor(hex)], `instruction_not_allowed/staking:${hex}`]);
  for (const [label, action, content, want] of refusals) {
    const txs = typeof content[0] === "string" ? (content as string[]) : [v0([...budget, ...(content as TransactionInstruction[])])];
    const got = verdict(txs, req(action));
    add(`JSX-3: refused — ${label}`, got === want, got);
  }
  add("JSX-3: refused — no transaction", verdict([], req("unstake")) === "structure/transaction_count", verdict([], req("unstake")));
  const badAsks = [verdict([compiled("add")], req("add", { amountRaw: undefined })), verdict([compiled("add")], req("add", { amountRaw: "0" })), verdict([compiled("add")], req("add", { amountRaw: "0250000000" })), verdict([compiled("unstake")], req("unstake", { amountRaw: "5" })), verdict([compiled("unstake")], req("unstake", { walletPublicKey: "nope" }))];
  add("JSX-3: refused — what was asked does not add up: an add without a plain positive amount, an amount on anything else, a bad wallet",
    badAsks.slice(0, 4).every((x) => x === "bad_request/amount") && badAsks[4] === "signer_mismatch", badAsks.join());
  add("JSX-3: the stake and both JUP accounts come from the wallet inside the rules: the same bytes are refused for another wallet",
    JUP_STAKE_ACTIONS.every((a) => verdict([compiled(a)], req(a, { walletPublicKey: OTHER })) === "signer_mismatch") && MINE.escrow !== THEIRS.escrow && jupStakeAccounts("nope") === null, "derived");

  /* JSX-4 */
  const s = (o: Partial<JupStakeEscrow> = {}): JupStakeEscrow => ({ amountRaw: "5000000", partialRaw: "0", maxLock: true, startsAt: 0, endsAt: 1, ...o });
  const table = (stake: JupStakeEscrow | null) => JUP_STAKE_ACTIONS.map((a) => jupStakeStateRefusal(a, stake, NOW) ?? "yes").join();
  const states: Array<[string, JupStakeEscrow | null, string]> = [
    ["no stake", null, "no_position,no_position,no_position,no_position"],
    ["staked", s(), "yes,yes,not_unstaking,not_unstaking"],
    ["staked, a separate unstake open", s({ partialRaw: "300" }), "yes,yes,not_unstaking,not_unstaking"],
    ["unstaking", s({ maxLock: false, endsAt: IN_5_DAYS }), "already_unstaking,already_unstaking,yes,cooling_down"],
    ["two minutes left", s({ maxLock: false, endsAt: NOW + 120 }), "already_unstaking,already_unstaking,yes,cooling_down"],
    ["under two minutes left", s({ maxLock: false, endsAt: NOW + 119 }), "already_unstaking,already_unstaking,almost_ready,cooling_down"],
    ["a second left", s({ maxLock: false, endsAt: NOW + 1 }), "already_unstaking,already_unstaking,almost_ready,cooling_down"],
    ["the wait just ended", s({ maxLock: false, endsAt: NOW }), "wait_over,wait_over,wait_over,yes"],
    ["ready, a separate unstake open", s({ maxLock: false, endsAt: NOW - 5, partialRaw: "300" }), "wait_over,wait_over,wait_over,partial_unstake_open"],
    ["only separate unstakes left, max-locked", s({ amountRaw: "0", partialRaw: "300" }), "no_position,nothing_to_unstake,not_unstaking,partial_unstake_open"],
    ["only separate unstakes left, not max-locked", s({ amountRaw: "0", partialRaw: "300", maxLock: false, endsAt: NOW - 5 }), "no_position,nothing_to_unstake,not_unstaking,partial_unstake_open"],
  ];
  for (const [label, stake, want] of states) add(`JSX-4: ${label} — add, unstake, cancel, withdraw: ${want}`, table(stake) === want, table(stake));

  /* JSX-5 */
  const planned = (r: JupStakeRequest, read: JupStakeChainRead) => { const p = planJupStake(r, read); return p.ok ? `ok:${p.facts.stake.amountRaw}:${p.facts.waitSeconds}:${p.facts.chainNow}` : p.error; };
  const fine = `ok:${STAKED}:${WAIT}:${NOW}`;
  const reads: Array<[string, JupStakeRequest, JupStakeChainRead, string]> = [
    ...JUP_STAKE_ACTIONS.map((a): [string, JupStakeRequest, JupStakeChainRead, string] => [`${a}, in its own state`, req(a), chain(good[a]), fine]),
    ...JUP_STAKE_ACTIONS.map((a): [string, JupStakeRequest, JupStakeChainRead, string] => [`${a} for a wallet with no stake account`, req(a), chain(null), "no_position"]),
    ["an add to an EMPTY stake account that is still max-locked: it would be a first stake", req("add"), chain({ amountRaw: 0n, maxLock: true }), "no_position"],
    ["an unstake of an empty max-locked stake account", req("unstake"), chain({ amountRaw: 0n, maxLock: true }), "no_position"],
    ["an add when only separate unstakes are left", req("add"), chain({ amountRaw: 0n, partialRaw: 300_000_000n, maxLock: true }), "no_position"],
    ["a closed stake account somebody sent SOL to", req("withdraw"), chain(null, { escrow: system(5_000) }), "no_position"],
    ["cancel 60 s before the end by the CHAIN's clock", req("cancel_unstake"), chain(unstaking, { clock: clockAccount(IN_5_DAYS - 60) }), "almost_ready"],
    ["withdraw, the chain's clock a second short", req("withdraw"), chain(unstaking, { clock: clockAccount(IN_5_DAYS - 1) }), "cooling_down"],
    ["withdraw, a separate unstake open", req("withdraw"), chain({ ...ready, partialRaw: 300_000_000n }), "partial_unstake_open"],
    ["withdraw with no JUP account yet: the plan opens it", req("withdraw"), chain(ready, { walletJup: null }), fine],
    ["withdraw when the wallet's JUP account now belongs to someone else", req("withdraw"), chain(ready, { walletJup: tokenAccount(OTHER, 5n) }), "jup_account_unusable"],
    ["add, one unit short", req("add"), chain(staking, { walletJup: tokenAccount(WALLET, 249_999_999n) }), "not_enough_jup"],
    ["add of exactly all the wallet's JUP", req("add"), chain(staking, { walletJup: tokenAccount(WALLET, 250_000_000n) }), fine],
    ["add with no JUP account", req("add"), chain(staking, { walletJup: null }), "not_enough_jup"],
    ["add when the JUP account is someone else's", req("add"), chain(staking, { walletJup: tokenAccount(OTHER, 1_000_000_000n) }), "not_enough_jup"],
    ["not enough SOL for the fee", req("unstake"), chain(staking, { wallet: system(6_999) }), "not_enough_sol"],
    ["a wallet with no SOL at all", req("unstake"), chain(staking, { wallet: null }), "not_enough_sol"],
    ["the stake account owned by another program", req("unstake"), chain(staking, { escrow: { ...onChain(sampleJupEscrow(staking)), owner: OTHER } }), "unavailable"],
    ["a stake account of another size", req("unstake"), chain(staking, { escrow: { owner: JUP_STAKE_PROGRAM_ID, lamports: 1, data: new Uint8Array(321) } }), "unavailable"],
    ["someone else's stake account", req("unstake"), chain({ ...staking, wallet: pk(OTHER) }), "unavailable"],
    ["no locker", req("unstake"), chain(staking, { locker: null }), "unavailable"],
    ["a locker with no wait", req("unstake"), chain(staking, { locker: onChain(sampleJupLocker({ waitSeconds: 0 })) }), "unavailable"],
    ["no clock", req("cancel_unstake"), chain(unstaking, { clock: null }), "unavailable"],
    ["a clock that is not the clock", req("withdraw"), chain(ready, { clock: { ...clockAccount(NOW), owner: OTHER } }), "unavailable"],
  ];
  for (const [label, r, read, want] of reads) { const got = planned(r, read); add(`JSX-5: ${label} → ${want === fine ? "yes" : want}`, got === want, got); }

  /* A pretend RPC: the read, the blockhash, the accounts before and after a simulation. */
  const info = (a: JupStakeChainAccount | null) => (a == null ? null : { owner: pk(a.owner), lamports: a.lamports, data: Buffer.from(a.data), executable: false });
  const asked: string[][] = [];
  const rpc = (o: { infos?: Array<JupStakeChainAccount | null>; after?: Array<JupStakeChainAccount | null> | null; err?: unknown; throws?: boolean }) => ({
    getMultipleAccountsInfo: async (keys: PublicKey[]) => { if (o.throws) throw new Error("rpc"); asked.push(keys.map((k) => k.toBase58())); return (o.infos ?? []).map(info); },
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 420_000_123 }),
    simulateTransaction: async () => ({ context: { slot: 1 }, value: { err: o.err ?? null, logs: [], accounts: o.after === null ? null : (o.after ?? []).map((a) => (a == null ? null : { owner: a.owner, lamports: a.lamports, executable: false, data: [Buffer.from(a.data).toString("base64"), "base64"] })) } }),
  });
  const readList = (r: JupStakeChainRead) => [r.escrow, r.walletJup, r.wallet, r.locker, r.clock];
  type BuildRpc = Parameters<typeof buildJupStake>[0];
  type SimRpc = Parameters<typeof simulateJupStake>[0];
  const built = await buildJupStake(rpc({ infos: readList(chain(ready)) }) as unknown as BuildRpc, req("withdraw"));
  const notBuilt = await buildJupStake(rpc({ infos: readList(chain({ amountRaw: 0n, maxLock: true })) }) as unknown as BuildRpc, req("add"));
  const rpcDown = await buildJupStake(rpc({ throws: true }) as unknown as BuildRpc, req("add"));
  const shortAnswer = await buildJupStake(rpc({ infos: [] }) as unknown as BuildRpc, req("unstake"));
  add("JSX-5: one read of five accounts, all derived (stake, wallet's JUP, wallet, locker, the chain's clock); the plan carries its last valid block; an RPC that fails or answers short is unavailable",
    built.ok && built.lastValidBlockHeight === 420_000_123 && b64(built.transaction) === compiled("withdraw") && asked[0]?.join() === [MINE.escrow, MINE.walletJup, WALLET, JUP_STAKE_LOCKER, "SysvarC1ock11111111111111111111111111111111"].join()
      && !notBuilt.ok && notBuilt.error === "no_position" && !rpcDown.ok && rpcDown.error === "unavailable" && !shortAnswer.ok && shortAnswer.error === "unavailable",
    JSON.stringify([built.ok, notBuilt, rpcDown, shortAnswer]));

  /* JSX-6 — the order read: wallet, the wallet's JUP, the stake, the stake's JUP */
  const SOL = 50_000_000;
  const before = [system(SOL), null, onChain(sampleJupEscrow(ready)), tokenAccount(MINE.escrow, STAKED)];
  const closed: JupStakeChainAccount = { owner: SYSTEM_PROGRAM, lamports: 0, data: new Uint8Array(0) };
  const afterWithdraw = [system(SOL + Number(ESCROW_LAMPORTS - FEE - DEPOSIT)), tokenAccount(WALLET, STAKED, Number(DEPOSIT)), closed, tokenAccount(MINE.escrow, 0n)];
  const simulate = (o: Parameters<typeof rpc>[0], action: JupStakeAction = "withdraw") => simulateJupStake(rpc(o) as unknown as SimRpc, compileJupStakeTransaction(req(action), BLOCKHASH), req(action));
  asked.length = 0;
  const withdrawn = await simulate({ infos: before, after: afterWithdraw });
  add("JSX-6: a withdrawal as the simulation shows it: the JUP arrives, a new JUP account takes its deposit, and a stake account at 0 SOL with no data under the System Program reads as CLOSED",
    withdrawn.ok && withdrawn.stakeAfter === "closed" && withdrawn.walletJupDelta === STAKED && withdrawn.walletJupLamportsDelta === DEPOSIT && withdrawn.escrowJupDelta === -STAKED && withdrawn.escrowLamportsBefore === ESCROW_LAMPORTS
      && withdrawn.walletLamportsDelta === ESCROW_LAMPORTS - FEE - DEPOSIT && asked[0]?.join() === [WALLET, MINE.walletJup, MINE.escrow, MINE.escrowJup].join(), withdrawn.ok ? String(withdrawn.stakeAfter) : withdrawn.error);
  const unread = [
    await simulate({ infos: before, after: [afterWithdraw[0], afterWithdraw[1], null, afterWithdraw[3]] }),
    await simulate({ infos: before, after: [afterWithdraw[0], afterWithdraw[1], { ...closed, lamports: 5 }, afterWithdraw[3]] }),
    await simulate({ infos: before, after: [afterWithdraw[0], afterWithdraw[1], { ...closed, owner: OTHER }, afterWithdraw[3]] }),
  ];
  const foreignAfter = await simulate({ infos: before, after: [afterWithdraw[0], tokenAccount(OTHER, STAKED, Number(DEPOSIT)), closed, afterWithdraw[3]] });
  const noAccounts = [await simulate({ infos: before, after: null }), await simulate({ infos: before, after: [closed] })];
  add("JSX-6: a stake account not returned, or not quite closed, is not \"closed\"; JUP in an account that isn't the wallet's doesn't count as arrived; no accounts → unavailable",
    unread.every((x) => x.ok && x.stakeAfter === null) && foreignAfter.ok && foreignAfter.walletJupDelta === null && noAccounts.every((x) => !x.ok && x.error === "unavailable"),
    JSON.stringify([unread.map((x) => x.ok && x.stakeAfter), noAccounts]));
  const custom = (i: number, code: number) => ({ InstructionError: [i, { Custom: code }] });
  const failures: Array<[string, unknown, JupStakeAction, number, string]> = [
    ["the fee can't be paid", "InsufficientFundsForFee", "unstake", 2, "not_enough_sol"],
    ["a wallet that never held SOL", "AccountNotFound", "unstake", 2, "not_enough_sol"],
    ["the wallet would drop under the network's minimum", { InsufficientFundsForRent: { account_index: 0 } }, "add", 2, "not_enough_sol"],
    ["a new JUP account's deposit can't be paid", custom(2, 1), "withdraw", 3, "not_enough_sol"],
    ["the JUP account belongs to someone else", { InstructionError: [2, "IllegalOwner"] }, "withdraw", 3, "simulation_failed"],
    ["the JUP ran short", custom(2, 1), "add", 2, "not_enough_jup"],
    ["6003: the wait hasn't ended", custom(3, 6003), "withdraw", 3, "cooling_down"],
    ["6004: it is staked", custom(3, 6004), "withdraw", 3, "not_unstaking"],
    ["6013: a separate unstake is open", custom(3, 6013), "withdraw", 3, "partial_unstake_open"],
    ["6000: too little time left", custom(2, 6000), "add", 2, "simulation_failed"],
    ["another program error", { InstructionError: [2, "InvalidAccountData"] }, "unstake", 2, "simulation_failed"],
    ["an expired blockhash", "BlockhashNotFound", "unstake", 2, "unavailable"],
    ["something unknown", { Weird: 1 }, "unstake", 2, "unavailable"],
  ];
  for (const [label, err, action, last, want] of failures) { const got = jupStakeSimulationError(err, action, last); add(`JSX-6: ${label} → ${want}`, got === want, got); }
  const failed = await simulate({ infos: before, err: custom(3, 6003) });
  add("JSX-6: a failed simulation is read by the staking instruction's own place in the plan", !failed.ok && failed.error === "cooling_down", JSON.stringify(failed));

  /* JSX-7 */
  const ON = (k: string) => (k === JUP_STAKE_EXECUTION_ENABLED_KEY ? "true" : undefined);
  const stakeOf = (e: Escrow): JupStakeEscrow => ({ amountRaw: String(e.amountRaw), partialRaw: String(e.partialRaw ?? 0n), maxLock: e.maxLock, startsAt: (e.endsAt ?? 0) - WAIT, endsAt: e.endsAt ?? 0 });
  const builtFor = (r: JupStakeRequest, e: Escrow = good[r.action]): JupStakeBuildResult => ({ ok: true, facts: { stake: stakeOf(e), waitSeconds: WAIT, chainNow: NOW }, transaction: compileJupStakeTransaction(r, BLOCKHASH), lastValidBlockHeight: 420_000_123 });
  const quiet = { ok: true as const, walletJupLamportsDelta: 0n, escrowLamportsBefore: ESCROW_LAMPORTS, walletLamportsDelta: -FEE, walletJupDelta: 0n, escrowJupDelta: 0n };
  const effects: Record<JupStakeAction, JupStakeSimulationEffect> = {
    add: { ...quiet, walletJupDelta: -250_000_000n, escrowJupDelta: 250_000_000n, stakeAfter: { ...stakeOf(staking), amountRaw: String(STAKED + 250_000_000n) } },
    unstake: { ...quiet, stakeAfter: { ...stakeOf(staking), maxLock: false, startsAt: NOW + 1, endsAt: NOW + 1 + WAIT } },
    cancel_unstake: { ...quiet, stakeAfter: { ...stakeOf(unstaking), maxLock: true } },
    withdraw: { ...quiet, walletJupDelta: STAKED, escrowJupDelta: -STAKED, walletJupLamportsDelta: DEPOSIT, walletLamportsDelta: ESCROW_LAMPORTS - FEE - DEPOSIT, stakeAfter: "closed" },
  };
  let builds = 0;
  const handler = (o: Partial<JupStakeDeps> = {}) => createJupStakeHandler({
    env: ON, build: async (r) => { builds += 1; return builtFor(r); }, simulate: async (_tx, r) => effects[r.action], now: () => 1_000_000, planId: () => "p1", solUsdPrice: async () => 150, ...o,
  });
  const ask = (o: Partial<JupStakeDeps>, body: unknown, method = "POST") => handler(o)({ method, body });
  const says = (r: { status: number; body: unknown }) => `${r.status} ${r.status === 200 ? "plan" : (r.body as { error: string }).error}`;

  const offs = await Promise.all([undefined, "", "TRUE", "1", "yes", "true ", " true", "false"].map((v) => ask({ env: (k) => (k === JUP_STAKE_EXECUTION_ENABLED_KEY ? v : undefined) }, { rpcUrl: "https://x", action: "nonsense" })));
  add("JSX-7: the switch is JUP_STAKE_EXECUTION_ENABLED, off unless exactly \"true\" — 503 execution_disabled before the request is even read, and nothing is built; another lane's switch does not open it",
    offs.every((r) => says(r) === "503 execution_disabled") && builds === 0 && JUP_STAKE_EXECUTION_ENABLED_KEY === "JUP_STAKE_EXECUTION_ENABLED" && isJupStakeExecutionEnabled(ON)
      && !isJupStakeExecutionEnabled((k) => (k === "STAKE_EXECUTION_ENABLED" || k === "SWAP_EXECUTION_ENABLED" ? "true" : undefined)), offs.map(says).join());
  const named = ["locker", "escrow", "governor", "mint", "vault", "tokenAccount", "escrowTokens", "sourceTokens", "destinationTokens", "destination", "receiver", "owner", "payer", "feePayer", "duration", "waitSeconds", "program", "programId", "partialUnstake", "memo", "isMaxLock", "anythingElse"];
  const namedAnswers = await Promise.all(named.map((k) => ask({}, { ...req("add"), [k]: "x" })));
  add("JSX-7: four fields and nothing else: a body that names the locker, the stake, a token account, a destination, an owner, a payer, a wait or a program is refused", namedAnswers.every((r) => says(r) === "400 field_not_accepted"), named.filter((_, i) => says(namedAnswers[i]) !== "400 field_not_accepted").join() || `${named.length} refused`);
  const bodies: Array<[string, unknown, string]> = [
    ["an RPC URL", { ...req("add"), rpcUrl: "https://x" }, "400 arbitrary_url_not_allowed"], ["a private key", { ...req("add"), secretKey: "x" }, "400 credential_in_request"],
    ["a first stake", { ...req("add"), action: "stake" }, "400 invalid_kind"], ["a partial unstake", { ...req("unstake"), action: "unstake_part" }, "400 invalid_kind"], ["a claim", { ...req("withdraw"), action: "claim" }, "400 invalid_kind"],
    ["add without an amount", { ...req("add"), amountRaw: undefined }, "400 invalid_amount"], ["add under 1 JUP", req("add", { amountRaw: "999999" }), "400 invalid_amount"], ["add of exactly 1 JUP", req("add", { amountRaw: "1000000" }), "503 plan_check_failed"],
    ["add of a number", { ...req("add"), amountRaw: 250_000_000 }, "400 invalid_amount"], ["add of a decimal", req("add", { amountRaw: "1.5" }), "400 invalid_amount"], ["add above u64", req("add", { amountRaw: "18446744073709551616" }), "400 invalid_amount"],
    ["an unstake that names an amount", req("unstake", { amountRaw: "5000000" }), "400 invalid_amount"], ["a withdrawal that names an amount", req("withdraw", { amountRaw: "5000000" }), "400 invalid_amount"],
    ["no wallet", { ...req("unstake"), walletPublicKey: "nope" }, "400 invalid_wallet"], ["a wallet of the wrong length", { ...req("unstake"), walletPublicKey: "z".repeat(44) }, "400 invalid_wallet"],
    ["no action id", { ...req("unstake"), actionId: "" }, "400 invalid_action"], ["a list", [], "400 invalid_action"], ["nothing", null, "400 invalid_action"],
  ];
  // (Exactly 1 JUP passes validation; the pretend simulation then answers for another amount, so no plan — our own check
  // fails, so plan_check_failed. AMENDED 2026-12-17 (funds review): was "unavailable", which the browser read as "couldn't ask".)
  for (const [label, b, want] of bodies) { const got = says(await ask({}, b)); add(`JSX-7: ${label} → ${want}`, got === want, got); }
  const others = [await ask({}, req("unstake"), "GET"), await ask({ build: null }, req("unstake")), await ask({ simulate: null }, req("unstake")), await createJupStakeHandlerFromEnv(ON)({ method: "POST", body: req("unstake") }), await createJupStakeHandlerFromEnv((k) => (k === "SOLANA_RPC_URL" ? "http://x" : ON(k)))({ method: "POST", body: req("unstake") })].map(says);
  add("JSX-7: GET → 405; no RPC, or one that isn't https → 503 unavailable", others.join() === "405 method_not_allowed,503 unavailable,503 unavailable,503 unavailable,503 unavailable", others.join());
  for (const error of ["no_position", "nothing_to_unstake", "already_unstaking", "not_unstaking", "almost_ready", "wait_over", "cooling_down", "partial_unstake_open", "not_enough_jup", "not_enough_sol", "jup_account_unusable"] as const) {
    const got = says(await ask({ build: async () => ({ ok: false, error }) }, req("add")));
    add(`JSX-7: the builder's ${error} → 422`, got === `422 ${error}`, got);
  }
  const end = await Promise.all([
    ask({ build: async () => ({ ok: false, error: "unavailable" }) }, req("add")), ask({ build: async () => { throw new Error("x"); } }, req("add")), ask({ simulate: async () => { throw new Error("rpc"); } }, req("add")),
    ask({ simulate: async () => ({ ok: false, error: "unavailable" }) }, req("add")), ask({ simulate: async () => ({ ok: false, error: "simulation_failed" }) }, req("add")),
  ]);
  add("JSX-7: an RPC failure stays \"try again\" (503); only the program's own refusal is 422 simulation_failed", end.map(says).join() === "503 unavailable,503 unavailable,503 unavailable,503 unavailable,422 simulation_failed", end.map(says).join());

  const plans = {} as Record<JupStakeAction, JupStakePlan>;
  for (const a of JUP_STAKE_ACTIONS) {
    const r = await ask({}, req(a));
    if (r.status === 200) plans[a] = r.body;
    add(`JSX-7: ${a} — a plan when the simulation did exactly that`, r.status === 200, says(r));
  }
  const p = plans;
  add("JSX-7: what a plan says: the one transaction as built, its last block, the amounts, the wait, when it is ready, the fee and the SOL, 25 s to approve",
    JUP_STAKE_ACTIONS.every((a) => p[a].transactions.join() === compiled(a) && p[a].lastValidBlockHeight === 420_000_123 && p[a].waitSeconds === WAIT && p[a].stakedRaw === String(STAKED) && p[a].partialRaw === "0"
      && p[a].networkFeeLamports === "7000" && p[a].solPriceUsd === 150 && p[a].walletPublicKey === WALLET && Date.parse(p[a].expiresAt) - 1_000_000 === JUP_STAKE_PLAN_TTL_MS)
      && p.add.amountRaw === ADD_RAW && [p.unstake, p.cancel_unstake, p.withdraw].every((x) => x.amountRaw === String(STAKED))
      && p.add.unlockAt === null && p.unstake.unlockAt === NOW + 1 + WAIT && p.cancel_unstake.unlockAt === IN_5_DAYS && p.withdraw.unlockAt === NOW - 60
      && p.unstake.solDeltaLamports === "-7000" && p.withdraw.solDeltaLamports === String(ESCROW_LAMPORTS - FEE - DEPOSIT),
    JSON.stringify({ ...p.unstake, transactions: 1 }));
  const noPrice = await Promise.all([ask({ solUsdPrice: async () => { throw new Error("x"); } }, req("unstake")), ask({ solUsdPrice: async () => -1 }, req("unstake"))]);
  add("JSX-7: no SOL price → no dollar figure, still a plan", noPrice.every((r) => r.status === 200 && r.body.solPriceUsd === null), noPrice.map(says).join());

  const off = (a: JupStakeAction, o: Partial<JupStakeSimulationEffect>) => ({ ...effects[a], ...o });
  const after = (a: JupStakeAction, o: Partial<JupStakeEscrow>) => off(a, { stakeAfter: { ...(effects[a].stakeAfter as JupStakeEscrow), ...o } });
  const mismatches: Array<[string, JupStakeAction, JupStakeSimulationEffect]> = [
    ["an add takes a unit more from the wallet", "add", off("add", { walletJupDelta: -250_000_001n })],
    ["an add takes nothing", "add", off("add", { walletJupDelta: 0n })],
    ["an add does not reach the stake's JUP account", "add", off("add", { escrowJupDelta: 0n })],
    ["an add is a unit short in the stake", "add", after("add", { amountRaw: String(STAKED + 249_999_999n) })],
    ["an add changes the separate unstakes", "add", after("add", { partialRaw: "1" })],
    ["an add leaves it unstaking", "add", after("add", { maxLock: false })],
    ["an add costs SOL beyond the fee", "add", off("add", { walletLamportsDelta: -FEE - 1n })],
    ["an unstake moves JUP", "unstake", off("unstake", { walletJupDelta: 1n })],
    ["an unstake takes JUP from the stake", "unstake", off("unstake", { escrowJupDelta: -1n })],
    ["an unstake leaves it staked", "unstake", after("unstake", { maxLock: true })],
    ["an unstake's wait is a second longer than the program's", "unstake", after("unstake", { endsAt: NOW + 2 + WAIT })],
    ["an unstake starts in the past", "unstake", after("unstake", { startsAt: NOW - 3_600, endsAt: NOW - 3_600 + WAIT })],
    ["an unstake changes the amount", "unstake", after("unstake", { amountRaw: "1" })],
    ["an unstake closes the stake", "unstake", off("unstake", { stakeAfter: "closed" })],
    ["a cancel leaves it unstaking", "cancel_unstake", after("cancel_unstake", { maxLock: false })],
    ["a cancel changes the amount", "cancel_unstake", after("cancel_unstake", { amountRaw: String(STAKED - 1n) })],
    ["a cancel costs SOL beyond the fee", "cancel_unstake", off("cancel_unstake", { walletLamportsDelta: -FEE - 1n })],
    ["a withdrawal is a unit short", "withdraw", off("withdraw", { walletJupDelta: STAKED - 1n })],
    ["a withdrawal arrives in an account that isn't the wallet's", "withdraw", off("withdraw", { walletJupDelta: null })],
    ["a withdrawal leaves the stake account", "withdraw", off("withdraw", { stakeAfter: { ...stakeOf(ready), amountRaw: "1" } })],
    ["a withdrawal after which the stake can't be read", "withdraw", off("withdraw", { stakeAfter: null })],
    ["a withdrawal keeps the stake account's SOL", "withdraw", off("withdraw", { walletLamportsDelta: -FEE - DEPOSIT })],
    ["a withdrawal sets aside more than an account's deposit", "withdraw", off("withdraw", { walletJupLamportsDelta: 2_500_001n, walletLamportsDelta: ESCROW_LAMPORTS - FEE - 2_500_001n })],
    ["a withdrawal takes SOL out of the JUP account", "withdraw", off("withdraw", { walletJupLamportsDelta: -1n, walletLamportsDelta: ESCROW_LAMPORTS - FEE + 1n })],
  ];
  // AMENDED 2026-12-17 (funds review): a plan that fails our own check answers 503 plan_check_failed, not "unavailable",
  // so the browser stops instead of sending the plan it showed before.
  for (const [label, a, effect] of mismatches) { const got = says(await ask({ simulate: async () => effect }, req(a))); add(`JSX-7: no plan when ${label}`, got === "503 plan_check_failed", got); }
  const kept = await ask({ simulate: async () => off("withdraw", { walletJupLamportsDelta: 0n, walletLamportsDelta: ESCROW_LAMPORTS - FEE }) }, req("withdraw"));
  add("JSX-7: a withdrawal into a JUP account that already exists returns the whole deposit", kept.status === 200 && kept.body.solDeltaLamports === String(ESCROW_LAMPORTS - FEE), says(kept));
  const wrongBuilds: Array<[string, JupStakeRequest, JupStakeRequest]> = [
    ["another amount", req("add"), req("add", { amountRaw: "250000001" })], ["the opposite action", req("unstake"), req("cancel_unstake")], ["another wallet", req("withdraw"), req("withdraw", { walletPublicKey: OTHER })],
  ];
  for (const [label, r, wrong] of wrongBuilds) { const got = says(await ask({ build: async () => builtFor(wrong, good[r.action]) }, r)); add(`JSX-7: no plan when the builder answers for ${label}`, got === "503 plan_check_failed", got); }

  /* JSX-8 */
  const shown = (e: Escrow, o: Partial<JupStakeShown> = {}): JupStakeShown => ({ escrow: MINE.escrow, amountRaw: String(e.amountRaw), partialRaw: String(e.partialRaw ?? 0n), maxLock: e.maxLock, waitSeconds: WAIT, ...o });
  const check = (a: JupStakeAction, o: Partial<JupStakePlan> = {}, s2: Partial<JupStakeShown> = {}, r: Partial<JupStakeRequest> = {}) => checkJupStakePlan({ ...p[a], ...o }, req(a, r), shown(good[a], s2));
  add("JSX-8: the plan that was asked for, with the figures on screen → ask the wallet (all four)", JUP_STAKE_ACTIONS.every((a) => check(a) === "ok"), JUP_STAKE_ACTIONS.map((a) => check(a)).join());
  const changed: Array<[string, string]> = [
    ["the stake grew (rewards claimed on Jupiter) before an unstake", check("unstake", {}, { amountRaw: String(STAKED - 5n) })],
    ["the stake grew before a withdrawal", check("withdraw", {}, { amountRaw: String(STAKED - 5n) })],
    ["the stake shrank (a separate unstake started on Jupiter)", check("unstake", {}, { amountRaw: String(STAKED + 5n) })],
    ["the stake under an add is not the one shown", check("add", {}, { amountRaw: "5" })],
    ["a separate unstake was opened", check("unstake", { partialRaw: "300" })],
    ["the program's wait changed, before an unstake", check("unstake", {}, { waitSeconds: 2_592_000 })],
    ["the program's wait changed, before a cancel", check("cancel_unstake", {}, { waitSeconds: 2_592_000 })],
  ];
  for (const [label, got] of changed) add(`JSX-8: ${label} → show the new figures first`, got === "changed", got);
  add("JSX-8: once the plan's own figures have been shown, the same plan passes; a withdrawal doesn't care about a wait that has passed",
    check("unstake", {}, { amountRaw: p.unstake.stakedRaw, partialRaw: p.unstake.partialRaw, waitSeconds: p.unstake.waitSeconds }) === "ok" && check("withdraw", {}, { waitSeconds: 2_592_000 }) === "ok", "ok");
  const refusedHere: Array<[string, string]> = [
    ["another request's plan", check("unstake", { actionId: "other" })], ["a plan for another action", check("unstake", { action: "cancel_unstake" })], ["a plan for another wallet", check("unstake", { walletPublicKey: OTHER })],
    ["a row of another wallet", check("unstake", {}, { escrow: THEIRS.escrow })], ["cancel's bytes under an unstake", check("unstake", { transactions: p.cancel_unstake.transactions })],
    ["unstake's bytes under a cancel", check("cancel_unstake", { transactions: p.unstake.transactions })], ["an add of another amount (bytes)", check("add", {}, {}, { amountRaw: "240000000" })],
    ["an add of another amount (stated)", check("add", { amountRaw: "240000000" })], ["an add to a row with nothing staked", check("add", {}, { amountRaw: "0" })], ["an add to a row that is unstaking", check("add", {}, { maxLock: false })],
    ["a withdrawal from a row that is staked", check("withdraw", {}, { maxLock: true })], ["an unstake that states part of the stake", check("unstake", { amountRaw: "5" })], ["another fee", check("unstake", { networkFeeLamports: "5000" })],
    ["SOL leaving beyond the fee", check("unstake", { solDeltaLamports: "-7001" })], ["a withdrawal that costs more than a deposit", check("withdraw", { solDeltaLamports: "-2507001" })],
    ["a withdrawal with a separate unstake open", check("withdraw", { partialRaw: "300" })], ["no date on an unstake", check("unstake", { unlockAt: null })], ["a date on an add", check("add", { unlockAt: NOW })],
    ["figures that aren't figures", check("unstake", { stakedRaw: "x" })], ["no wait", check("unstake", { waitSeconds: 0 })], ["a wait that isn't a number", check("unstake", { waitSeconds: "7 days" as unknown as number })],
    ["no transaction", check("unstake", { transactions: [] })],
  ];
  const through = refusedHere.filter(([, got]) => got !== "refused").map(([n, got]) => `${n}: ${got}`);
  add(`JSX-8: the wallet is never asked for: ${refusedHere.map(([n]) => n).join("; ")}`, through.length === 0, through.join(", ") || "all refused");

  /* JSX-9 */
  const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
  const server = read("src/server/swapExecution/executionServer.ts"), vite = read("vite.config.ts");
  add("JSX-9: the route is on the execution server — its own handler, in the not-found gate and the dispatch — and on the dev proxy",
    JUP_STAKE_EXECUTE_ROUTE === "/api/jup-stake-execute" && server.includes('req.url?.startsWith("/api/jup-stake-execute") === true') && server.includes("createJupStakeHandlerFromEnv(env, ") && server.includes("&& !isJupStake &&")
      && server.includes('isJupStake ? await jupStakeHandler({ method: "POST", body })') && vite.includes('"/api/jup-stake-execute": { target: process.env.SWAP_EXECUTE_DEV_TARGET ?? "http://localhost:8788", changeOrigin: true }'), "wired");
  const lane = ["server/jupStakeExecution/jupStakeClient", "server/jupStakeExecution/jupStakeHandler", "server/jupStakeExecution/jupStakeFromEnv", "suggestions/jupStakeExecution/jupStakeContracts", "suggestions/jupStakeExecution/jupStakeInstructions", "suggestions/jupStakeExecution/jupStakeAmounts", "suggestions/jupStakeExecution/jupStakeVerification", "suggestions/jupStakeExecution/jupStakePlanCheck"].map((f) => ({ f, text: read(`src/${f}.ts`) }));
  const all = lane.map((x) => x.text).join("\n");
  add("JSX-9: nothing in the lane signs or submits, nothing sets the switch, and every file that uses Buffer imports it",
    !/sendTransaction|sendRawTransaction|\.sign\(|signTransaction|Keypair/.test(all) && !/JUP_STAKE_EXECUTION_ENABLED\s*[:=]\s*["']?true/.test(all + server + vite)
      && lane.every((x) => !/\bBuffer\./.test(x.text) || x.text.includes('import { Buffer } from "buffer"')), "unsigned, unset");
  add("JSX-9: the builders know three codes — add, toggle, withdraw: a first stake and a partial unstake cannot be built",
    Object.values(JUP_STAKE_IX).join() === "05a87635482ecb92,a39da184b36b7f8f,b712469c946da122" && JUP_STAKE_ACTIONS.join() === "add,unstake,cancel_unstake,withdraw"
      && JUP_STAKE_ACTIONS.every((a) => jupStakePlanInstructions(WALLET, a, ADD_RAW).length === (a === "withdraw" ? 4 : 3)), Object.keys(JUP_STAKE_IX).join());
  return checks;
}
