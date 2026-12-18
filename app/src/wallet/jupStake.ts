/**
 * jupStake — a wallet's staked JUP as ONE Portfolio row (2026-12-17). PURE: addresses, the two account decoders, the row
 * and its state. No network, no React, no Buffer.
 *
 * Staked JUP sits in the wallet's own "escrow" account of Jupiter's governance staking program (locked-voter). The
 * wallet holds no token for it, so until this reader the stake was missing from the portfolio. Not JupSOL, not Jupiter
 * Lend. The row exists only for a stake the wallet ALREADY has: the app never offers to start one
 * (jupStakingRubricV1Assessment, decision 4).
 *
 * LAYOUT: the program's own IDL (Escrow and Locker), checked against live accounts 2026-12-17 (slot 482,663,824):
 *   Escrow, 322 bytes: locker 8 · owner 40 · amount u64 105 · starts i64 113 · ends i64 121 · max-lock bool 161 ·
 *                      partialUnstakingAmount u64 162
 *   Locker, 665 bytes: token mint 41 · lockedSupply u64 73 (read: 1,167,956,531.399726 JUP) · maxStakeDuration u64 130
 *                      (read: 604,800 s = 7 days)
 *
 * NO STAKE AND COULDN'T READ ARE DIFFERENT ANSWERS. No stake (no escrow, or nothing in it) is an empty list. Anything
 * that should be readable and is not throws JupStakeReadError, so a real stake never quietly leaves the total.
 */
import { PublicKey } from "@solana/web3.js";
import type { JupStakeIdentity, WalletPosition } from "./walletPosition";
import { JUP_STAKE_ALL_IN_PARTIAL_NOTE, JUP_STAKE_APY_INFO, JUP_STAKE_APY_INFO_ARIA, jupStakePartialNote } from "../state/approvedCopy";

export const JUP_STAKE_PROGRAM_ID = "voTpe3tHQ7AjQHMapgSue2HJFAh2cGsdokqN3XqmVSj";
export const JUP_STAKE_LOCKER = "CVMdMd79no569tjc5Sq7kzz8isbfCcFyBS5TLGsrZ5dN";
/** Jupiter's JUP staking page. NOT jup.ag or jup.ag/stake, which stake SOL. */
export const JUP_STAKE_MANAGE_URL = "https://vote.jup.ag";
/** Where staking rewards are claimed. The app never claims: Jupiter's own server builds that transaction. */
export const JUP_STAKE_REWARDS_URL = "https://jup.ag/rewards";
export const JUP_TOKEN_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const JUP_DECIMALS = 6;
const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";

/**
 * WHAT THE ESTIMATED APY RESTS ON: Jupiter's Active Staking Rewards pay 50 million JUP a quarter. The ONE written-in
 * figure behind the estimate; the other half (all JUP staked) is read live. The same formula Jupiter's own staking page
 * uses for its "Estimated APY" (200,000,000 a year ÷ total staked).
 * Sources: forum 39948 ("continues at 50M per quarter", 2026-02-13); docs.jup.ag, Active Staking Rewards; the last four
 * rounds (Oct–Dec 2025 to Jul–Sep 2026) each paid 50M. Nothing found for 2027. CHECK AGAIN when 2027 is announced.
 */
export const JUP_STAKING_REWARDS = { jupPerQuarter: 50_000_000, quartersPerYear: 4, checkedOn: "2026-12-17", confirmedThrough: "2026" } as const;

/** Under two minutes left counts as "almost ready": too close to the end to undo an unstake safely. */
export const JUP_STAKE_ALMOST_READY_SECONDS = 120;
/**
 * The ROW says "ready" this long after the end, not at it (screens review, 2026-12-17). The row runs on this device's
 * clock, the server decides by the chain's, which can be behind: at the very end, Withdraw would be offered and then
 * refused as "still unstaking". The server's rule (jupStakeStateRefusal) is unchanged.
 */
export const JUP_STAKE_READY_MARGIN_SECONDS = 60;

/** Anchor account codes: the first 8 bytes of sha256("account:Escrow") / sha256("account:Locker"). */
const ESCROW_CODE = [0x1f, 0xd5, 0x7b, 0xbb, 0xba, 0x16, 0xda, 0x9b];
const LOCKER_CODE = [0x4a, 0xf6, 0x06, 0x71, 0xf9, 0xe4, 0x4b, 0xa9];
const ESCROW_SIZE = 322;
const LOCKER_SIZE = 665;

export type JupStakeReadProblem = "EscrowOwner" | "EscrowLayout" | "EscrowIdentity" | "LockerMissing" | "LockerOwner" | "LockerLayout" | "LockerIdentity";

/** The stake could not be read. Its `name` says which part (the wallet-read log prints the name only, never an address). */
export class JupStakeReadError extends Error {
  constructor(problem: JupStakeReadProblem) {
    super(`staked JUP could not be read: ${problem}`);
    this.name = `JupStake${problem}`;
  }
}

/** An account as the RPC returns it (web3.js AccountInfo fits). */
export interface JupStakeAccount { owner: PublicKey; data: Uint8Array }

/** The wallet's escrow account: one per wallet, at an address anyone can derive. */
export function jupStakeEscrowAddress(wallet: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("Escrow"), new PublicKey(JUP_STAKE_LOCKER).toBytes(), wallet.toBytes()],
    new PublicKey(JUP_STAKE_PROGRAM_ID),
  )[0];
}

const viewOf = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);
const keyAt = (d: Uint8Array, at: number) => new PublicKey(d.slice(at, at + 32)).toBase58();
const hasShape = (d: Uint8Array, size: number, code: readonly number[]) => d.length === size && code.every((b, i) => d[i] === b);

/** The locker's two facts: how long an unstake started now takes, and all the JUP staked with it. */
export function decodeJupLocker(account: JupStakeAccount | null): { waitSeconds: number; totalStakedRaw: string } {
  if (!account) throw new JupStakeReadError("LockerMissing");
  if (account.owner.toBase58() !== JUP_STAKE_PROGRAM_ID) throw new JupStakeReadError("LockerOwner");
  if (!hasShape(account.data, LOCKER_SIZE, LOCKER_CODE)) throw new JupStakeReadError("LockerLayout");
  if (keyAt(account.data, 41) !== JUP_TOKEN_MINT) throw new JupStakeReadError("LockerIdentity");
  const view = viewOf(account.data);
  return { waitSeconds: Number(view.getBigUint64(130, true)), totalStakedRaw: view.getBigUint64(73, true).toString() };
}

/** An escrow's stake. The two dates mean something only while `maxLock` is false (the program leaves old ones behind). */
export interface JupStakeEscrow { amountRaw: string; partialRaw: string; maxLock: boolean; startsAt: number; endsAt: number }

/** The escrow's stake, or null when there is none (no account, or nothing in it). */
export function decodeJupEscrow(account: JupStakeAccount | null, wallet: PublicKey): JupStakeEscrow | null {
  if (!account) return null;
  const owner = account.owner.toBase58();
  // A closed escrow's address that somebody sent SOL to: an empty System account, which cannot hold a stake.
  if (owner === SYSTEM_PROGRAM_ID && account.data.length === 0) return null;
  if (owner !== JUP_STAKE_PROGRAM_ID) throw new JupStakeReadError("EscrowOwner");
  if (!hasShape(account.data, ESCROW_SIZE, ESCROW_CODE)) throw new JupStakeReadError("EscrowLayout");
  if (keyAt(account.data, 8) !== JUP_STAKE_LOCKER || keyAt(account.data, 40) !== wallet.toBase58()) throw new JupStakeReadError("EscrowIdentity");
  const view = viewOf(account.data);
  const amount = view.getBigUint64(105, true), partial = view.getBigUint64(162, true);
  if (amount === 0n && partial === 0n) return null;
  return { amountRaw: amount.toString(), partialRaw: partial.toString(), maxLock: account.data[161] !== 0, startsAt: Number(view.getBigInt64(113, true)), endsAt: Number(view.getBigInt64(121, true)) };
}

const uiJup = (raw: bigint): number => Number(raw) / 10 ** JUP_DECIMALS;

/** The wallet's row: one, or none. Throws JupStakeReadError when a stake is there and cannot be read whole. */
export function jupStakePositions(wallet: PublicKey, escrowAccount: JupStakeAccount | null, lockerAccount: JupStakeAccount | null): WalletPosition[] {
  const stake = decodeJupEscrow(escrowAccount, wallet);
  if (!stake) return [];
  const locker = decodeJupLocker(lockerAccount);
  const escrow = jupStakeEscrowAddress(wallet).toBase58();
  const partial = BigInt(stake.partialRaw), total = BigInt(stake.amountRaw) + partial;
  const jupStake: JupStakeIdentity = {
    escrow, amountRaw: stake.amountRaw, partialRaw: stake.partialRaw, maxLock: stake.maxLock,
    // While max-lock is on the program leaves an old date behind: it means nothing.
    unlockAt: stake.maxLock ? null : stake.endsAt,
    waitSeconds: locker.waitSeconds, totalStakedRaw: locker.totalStakedRaw,
  };
  return [{
    id: `jup-stake-${escrow}`, dedupeKey: `jup_stake:${escrow}`,
    source: "jupiter", type: "protocol", protocol: "Jupiter", symbol: "JUP", name: "Staked JUP",
    mint: JUP_TOKEN_MINT, icon: "assets/icons/token/jup.svg",
    amount: total.toString(), uiAmount: uiJup(total), decimals: JUP_DECIMALS,
    ...(partial > 0n ? { amountNote: stake.amountRaw === "0" ? JUP_STAKE_ALL_IN_PARTIAL_NOTE : jupStakePartialNote(uiJup(partial).toLocaleString("en-US", { maximumFractionDigits: 2 })) } : {}),
    detection: "protocol_api", valueUsd: null,
    // ALWAYS null. The estimate is not a dependable yield and lives apart (jupStakeEstimatedApyPct): nothing that reads
    // `apy` — Est. Earnings, yield reviews, Smith AI — may take it for one.
    apy: null,
    // No explorerUrl: the asset links to the JUP token page, as staked SOL's does; the stake account (the escrow) links
    // from the stake drawer, as SOL's stake accounts do (aligned with SOL staking, 2026-12-18).
    manageUrl: JUP_STAKE_MANAGE_URL,
    jupStake,
  }];
}

/**
 *   staked       — locked and staking
 *   unstaking    — the wait is running
 *   almost_ready — under two minutes of it left, and the first JUP_STAKE_READY_MARGIN_SECONDS after it
 *   ready        — the wait is over: it can be withdrawn (unless a separate unstake is still open)
 *   partial_only — nothing staked; what is left is in separate unstakes started on Jupiter
 */
export type JupStakeState = "staked" | "unstaking" | "almost_ready" | "ready" | "partial_only";

export function jupStakeState(s: JupStakeIdentity, nowSeconds: number): JupStakeState {
  if (s.amountRaw === "0") return "partial_only";
  if (s.maxLock || s.unlockAt == null) return "staked";
  const left = s.unlockAt - nowSeconds;
  return left <= -JUP_STAKE_READY_MARGIN_SECONDS ? "ready" : left < JUP_STAKE_ALMOST_READY_SECONDS ? "almost_ready" : "unstaking";
}

/**
 * The estimated yearly rate as a PERCENT: a year of rewards ÷ all JUP staked now. DISPLAY ONLY, on this one row (Ashot,
 * 2026-12-17: "We can show 17% with info icon, and tell why it's 17%"). Null — shown as "—" — while the JUP is not
 * staked (unstaking, ready, only separate unstakes), and when the total is missing or cannot be right.
 */
export function jupStakeEstimatedApyPct(s: JupStakeIdentity): number | null {
  if (s.amountRaw === "0" || !s.maxLock) return null;
  return jupStakeRateEstimatePct(s);
}

/**
 * The same estimate as a RATE of JUP staking, whatever this wallet's stake is doing — what the Portfolio row and the
 * drawer's APY card show (AMENDED 2026-12-18, aligned with SOL staking: SOL's row keeps its APY while its stake cools
 * down, so this one keeps its estimate while unstaking or ready). The position review keeps jupStakeEstimatedApyPct.
 */
export function jupStakeRateEstimatePct(s: Pick<JupStakeIdentity, "amountRaw" | "totalStakedRaw">): number | null {
  if (s.totalStakedRaw == null || !/^[0-9]+$/.test(s.totalStakedRaw)) return null;
  const total = BigInt(s.totalStakedRaw);
  if (total === 0n || total < BigInt(s.amountRaw)) return null;
  return ((JUP_STAKING_REWARDS.jupPerQuarter * JUP_STAKING_REWARDS.quartersPerYear) / uiJup(total)) * 100;
}

/** How the estimate is SHOWN, wherever it is shown (the Portfolio row, the position review): whole percent — an estimate
 * has no business with decimals — and always the icon that says why. Never a yield: nothing computes with it. */
export interface JupStakeApyEstimateDisplay { text: string; infoLabel: string; info: string }
export const jupStakeApyEstimateDisplay = (pct: number | null): JupStakeApyEstimateDisplay | null =>
  pct == null ? null : { text: `${Math.round(pct)}%`, infoLabel: JUP_STAKE_APY_INFO_ARIA, info: JUP_STAKE_APY_INFO };
