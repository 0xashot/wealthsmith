/**
 * jupStakeClient — SERVER-ONLY. Reads a wallet's staked JUP, builds the UNSIGNED transaction of an Add / Unstake / Cancel
 * Unstaking / Withdraw, and simulates it (2026-12-17).
 *
 * ONE READ for the decision: the stake account, its JUP account, the wallet's main JUP account, the wallet, the program's
 * locker (how long unstaking takes) and the chain's CLOCK. "Has the wait ended" is asked of the chain's time, never this
 * server's. Every address is derived from the wallet (jupStakeInstructions), never taken from the caller.
 * An account that should be readable and is not is `unavailable`, never "no stake" (wallet/jupStake).
 */
import { Buffer } from "buffer";
import { PublicKey, TransactionMessage, VersionedTransaction, type Connection } from "@solana/web3.js";
import { JUP_STAKE_LOCKER, JUP_TOKEN_MINT, decodeJupEscrow, decodeJupLocker, type JupStakeEscrow } from "../../wallet/jupStake";
import { JUP_STAKE_NETWORK_FEE_LAMPORTS, SYSTEM_PROGRAM, TOKEN_PROGRAM, jupStakeAccounts, jupStakePlanInstructions } from "../../suggestions/jupStakeExecution/jupStakeInstructions";
import { jupStakeStateRefusal } from "../../suggestions/jupStakeExecution/jupStakeAmounts";
import type { JupStakeAction, JupStakeRefusal, JupStakeRequest } from "../../suggestions/jupStakeExecution/jupStakeContracts";

const CLOCK_SYSVAR = "SysvarC1ock11111111111111111111111111111111";
const SYSVAR_OWNER = "Sysvar1111111111111111111111111111111111111";
const CLOCK_SIZE = 40;

/** An account as the planning below needs it. */
export interface JupStakeChainAccount { owner: string; lamports: number; data: Uint8Array }

/** Everything read from the chain for one request, so the planning stays pure. */
export interface JupStakeChainRead {
  escrow: JupStakeChainAccount | null;
  walletJup: JupStakeChainAccount | null;
  wallet: JupStakeChainAccount | null;
  locker: JupStakeChainAccount | null;
  clock: JupStakeChainAccount | null;
}

/** What the plan rests on, for the handler to hold the simulation against. */
export interface JupStakeFacts {
  stake: JupStakeEscrow;
  waitSeconds: number;
  /** The chain's time at the read, unix seconds. */
  chainNow: number;
}

export type JupStakeBuildResult =
  | { ok: true; facts: JupStakeFacts; transaction: VersionedTransaction; lastValidBlockHeight: number }
  | { ok: false; error: JupStakeRefusal | "unavailable" };

const keyAt = (d: Uint8Array, at: number) => new PublicKey(d.slice(at, at + 32)).toBase58();
const viewOf = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);
const forReader = (a: JupStakeChainAccount | null) => (a == null ? null : { owner: new PublicKey(a.owner), data: a.data });

/** PURE. The chain's time from its Clock account (unix_timestamp i64 at 32), or null when that is not what was read. */
export function jupStakeChainTime(clock: JupStakeChainAccount | null): number | null {
  if (clock == null || clock.owner !== SYSVAR_OWNER || clock.data.length !== CLOCK_SIZE) return null;
  const t = Number(viewOf(clock.data).getBigInt64(32, true));
  return Number.isSafeInteger(t) && t > 0 ? t : null;
}

/**
 * PURE. A JUP token account's balance, when it is `owner`'s. "missing": not opened (an address that only holds SOL is
 * still not opened). "foreign": it is not this owner's JUP account.
 */
export function jupTokenBalance(a: JupStakeChainAccount | null, owner: string): bigint | "missing" | "foreign" {
  if (a == null || (a.owner === SYSTEM_PROGRAM && a.data.length === 0)) return "missing";
  if (a.owner !== TOKEN_PROGRAM || a.data.length !== 165 || keyAt(a.data, 0) !== JUP_TOKEN_MINT || keyAt(a.data, 32) !== owner) return "foreign";
  return viewOf(a.data).getBigUint64(64, true);
}

/** PURE. Whether the action can be done now, from what the chain said. */
export function planJupStake(req: JupStakeRequest, read: JupStakeChainRead): { ok: true; facts: JupStakeFacts } | { ok: false; error: JupStakeRefusal | "unavailable" } {
  const refused = (error: JupStakeRefusal | "unavailable") => ({ ok: false as const, error });
  const chainNow = jupStakeChainTime(read.clock);
  if (chainNow == null) return refused("unavailable");
  let stake: JupStakeEscrow | null;
  let waitSeconds: number;
  try {
    stake = decodeJupEscrow(forReader(read.escrow), new PublicKey(req.walletPublicKey));
    waitSeconds = decodeJupLocker(forReader(read.locker)).waitSeconds;
  } catch {
    return refused("unavailable");
  }
  if (!Number.isSafeInteger(waitSeconds) || waitSeconds <= 0) return refused("unavailable");
  const refusal = jupStakeStateRefusal(req.action, stake, chainNow);
  if (refusal != null || stake == null) return refused(refusal ?? "no_position");

  const held = jupTokenBalance(read.walletJup, req.walletPublicKey);
  // The program pays a withdrawal into whatever account it is given. If this one changed hands, the JUP would go with it.
  if (req.action === "withdraw" && held === "foreign") return refused("jup_account_unusable");
  if (req.action === "add" && (typeof held !== "bigint" || held < BigInt(req.amountRaw ?? "0"))) return refused("not_enough_jup");
  // The fee alone. A new JUP account's deposit is the simulation's to judge: its size is the network's to say.
  if (BigInt(read.wallet?.lamports ?? 0) < JUP_STAKE_NETWORK_FEE_LAMPORTS) return refused("not_enough_sol");
  return { ok: true, facts: { stake, waitSeconds, chainNow } };
}

/** PURE. The plan's one transaction: v0, paid by the wallet, no lookup table. */
export function compileJupStakeTransaction(req: Pick<JupStakeRequest, "walletPublicKey" | "action" | "amountRaw">, blockhash: string): VersionedTransaction {
  return new VersionedTransaction(new TransactionMessage({
    payerKey: new PublicKey(req.walletPublicKey), recentBlockhash: blockhash, instructions: jupStakePlanInstructions(req.walletPublicKey, req.action, req.amountRaw),
  }).compileToV0Message());
}

const asAccount = (a: { owner: PublicKey; lamports: number; data: Uint8Array } | null | undefined): JupStakeChainAccount | null =>
  (a == null ? null : { owner: a.owner.toBase58(), lamports: a.lamports, data: Uint8Array.from(a.data) });

type BuildConnection = Pick<Connection, "getMultipleAccountsInfo" | "getLatestBlockhash">;

/** Reads, decides, then builds on a fresh blockhash. Every failure is a refusal, never a throw. */
export async function buildJupStake(connection: BuildConnection, req: JupStakeRequest): Promise<JupStakeBuildResult> {
  try {
    const a = jupStakeAccounts(req.walletPublicKey);
    if (a == null) return { ok: false, error: "unavailable" };
    const infos = await connection.getMultipleAccountsInfo([a.escrow, a.walletJup, req.walletPublicKey, JUP_STAKE_LOCKER, CLOCK_SYSVAR].map((k) => new PublicKey(k)), "confirmed");
    const [escrow, walletJup, wallet, locker, clock] = [0, 1, 2, 3, 4].map((i) => asAccount(infos[i]));
    const planned = planJupStake(req, { escrow, walletJup, wallet, locker, clock });
    if (!planned.ok) return planned;
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    return { ok: true, facts: planned.facts, transaction: compileJupStakeTransaction(req, blockhash), lastValidBlockHeight };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/** One simulation's effect. Only accounts this wallet's own stake uses are read, so other people's activity can't move it. */
export interface JupStakeSimulationEffect {
  ok: true;
  walletLamportsDelta: bigint;
  /** The wallet's main JUP account: its JUP, and its SOL (a deposit, when it was opened). Null: not the wallet's after. */
  walletJupDelta: bigint | null;
  walletJupLamportsDelta: bigint;
  /** The stake's own JUP account. */
  escrowJupDelta: bigint | null;
  /** What the stake account held in SOL before: the deposit that comes back when it closes. */
  escrowLamportsBefore: bigint;
  /** The stake after: gone, its figures, or null when it could not be read. */
  stakeAfter: "closed" | JupStakeEscrow | null;
}

/**
 * A simulation that failed, and what it said (the Orca lane's mapping): the stake or the wallet is the reason → that
 * refusal; a program refused it for another reason → simulation_failed; it never reached a program (an RPC problem, an
 * expired blockhash) → unavailable, which says nothing about the plan.
 */
export type JupStakeSimulationFailure = { ok: false; error: JupStakeRefusal | "unavailable" };

/** The program's own errors that mean something to the user (locked_voter IDL). */
const PROGRAM_ERRORS: Record<number, JupStakeRefusal> = { 6003: "cooling_down", 6004: "not_unstaking", 6013: "partial_unstake_open" };

/** PURE. `lastIndex`: the place of the staking instruction, always the plan's last. */
export function jupStakeSimulationError(err: unknown, action: JupStakeAction, lastIndex: number): JupStakeRefusal | "unavailable" {
  if (err === "InsufficientFundsForFee" || err === "AccountNotFound") return "not_enough_sol";
  if (typeof err !== "object" || err == null) return "unavailable";
  if ("InsufficientFundsForRent" in err) return "not_enough_sol";
  const ie = (err as { InstructionError?: unknown }).InstructionError;
  if (!Array.isArray(ie)) return "unavailable";
  const custom = (ie[1] as { Custom?: unknown } | null)?.Custom;
  const ranShort = custom === 1 || ie[1] === "InsufficientFunds"; // the token and system programs' "insufficient funds"
  if (ie[0] !== lastIndex) return ranShort ? "not_enough_sol" : "simulation_failed"; // opening the JUP account
  if (ranShort) return action === "add" ? "not_enough_jup" : "simulation_failed";
  return (typeof custom === "number" ? PROGRAM_ERRORS[custom] : undefined) ?? "simulation_failed";
}

/** A closed stake account, exactly as a simulation returns it (dry run 2026-12-17): no SOL, no data, the System Program's. */
const isClosed = (a: JupStakeChainAccount) => a.lamports === 0 && a.data.length === 0 && a.owner === SYSTEM_PROGRAM;

/** Simulates (no signature check, the latest blockhash) and reads the same four accounts before and after. */
export async function simulateJupStake(connection: Pick<Connection, "getMultipleAccountsInfo" | "simulateTransaction">, tx: VersionedTransaction, req: Pick<JupStakeRequest, "walletPublicKey" | "action">): Promise<JupStakeSimulationEffect | JupStakeSimulationFailure> {
  const a = jupStakeAccounts(req.walletPublicKey);
  if (a == null) return { ok: false, error: "unavailable" };
  const addresses = [req.walletPublicKey, a.walletJup, a.escrow, a.escrowJup];
  const before = (await connection.getMultipleAccountsInfo(addresses.map((k) => new PublicKey(k)), "confirmed")).map(asAccount);
  const { value } = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses } });
  if (value.err != null) return { ok: false, error: jupStakeSimulationError(value.err, req.action, tx.message.compiledInstructions.length - 1) };
  if (value.accounts == null || value.accounts.length !== addresses.length) return { ok: false, error: "unavailable" };
  const after = value.accounts.map((x): JupStakeChainAccount | null => (x == null ? null : { owner: x.owner, lamports: x.lamports, data: Uint8Array.from(Buffer.from(x.data[0] ?? "", "base64")) }));
  const lamports = (x: JupStakeChainAccount | null | undefined) => BigInt(x?.lamports ?? 0);
  const jupDelta = (i: number, owner: string): bigint | null => {
    const pre = jupTokenBalance(before[i] ?? null, owner), post = jupTokenBalance(after[i] ?? null, owner);
    if (pre === "foreign" || post === "foreign") return null;
    return (post === "missing" ? 0n : post) - (pre === "missing" ? 0n : pre);
  };
  let stakeAfter: JupStakeSimulationEffect["stakeAfter"] = null;
  const escrowAfter = after[2] ?? null;
  if (escrowAfter != null && isClosed(escrowAfter)) stakeAfter = "closed";
  else {
    try { stakeAfter = decodeJupEscrow(forReader(escrowAfter), new PublicKey(req.walletPublicKey)); } catch { stakeAfter = null; }
  }
  return {
    ok: true,
    walletLamportsDelta: lamports(after[0]) - lamports(before[0]),
    walletJupDelta: jupDelta(1, req.walletPublicKey),
    walletJupLamportsDelta: lamports(after[1]) - lamports(before[1]),
    escrowJupDelta: jupDelta(3, a.escrow),
    escrowLamportsBefore: lamports(before[2]),
    stakeAfter,
  };
}
