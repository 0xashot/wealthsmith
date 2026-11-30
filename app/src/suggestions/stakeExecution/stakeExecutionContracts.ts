/**
 * stakeExecutionContracts — what the browser asks the server for, and what comes back, for native SOL
 * staking through the approved validator. Shared by the server lane and the app, so neither can drift.
 *
 * Amounts are LAMPORTS as decimal strings, never floats. The caller names an action and an amount (or
 * the stake accounts to act on); it never names a validator — there is one approved validator and a
 * request cannot choose another.
 */
import type { StakeActionKind } from "./nativeStakeVerification";

export type StakeExecutionRequest =
  | { actionId: string; kind: "stake"; walletPublicKey: string; /** Lamports to stake. */ amountLamports: string }
  | { actionId: string; kind: "unstake"; walletPublicKey: string; /** The stake accounts to deactivate. */ stakeAccounts: string[] }
  | { actionId: string; kind: "withdraw"; walletPublicKey: string; /** The cooled-down stake accounts to take back. */ stakeAccounts: string[] };

export interface StakeExecutionTerms {
  kind: StakeActionKind;
  validatorName: string;
  voteAccount: string;
  /**
   * stake    — the SOL staked (delegated to the validator);
   * unstake  — the SOL in the accounts being unstaked (what becomes withdrawable after the cooldown);
   * withdraw — the SOL that arrives in the wallet from the accounts (stake and their rent together).
   */
  amountLamports: string;
  /**
   * stake only: the stake account's rent-exempt reserve, locked on top of the amount and returned when
   * the stake is withdrawn. "0" otherwise.
   */
  rentLamports: string;
  /**
   * The accounts this acts on, each with its lamports: stake — the ONE new account (amount + rent);
   * unstake — each account's balance; withdraw — exactly what is taken from each (its whole balance).
   */
  stakeAccounts: Array<{ address: string; lamports: string }>;
  /** The network fee, read from the transaction's own compute budget. */
  networkFeeLamports: string;
  /** The epoch the plan was built in. A stake starts earning, and an unstake finishes cooling, when it ends. */
  epoch: number;
  /** About how long until this epoch ends, in seconds. An estimate from the slot rate; null if unknown. */
  epochEndsInSeconds: number | null;
  /**
   * SOL's USD price when the plan was built — for the dollar figure under each SOL figure. DISPLAY
   * ONLY: nothing is checked against it. null (or absent) when no price was available.
   */
  solPriceUsd?: number | null;
}

export interface StakeExecutionVerification {
  /** Signed change of the wallet's SOL in simulation, in lamports: negative when SOL leaves. */
  simulatedWalletDeltaLamports: string;
  checkedAt: string;
  methodologyVersion: string;
}

export interface StakeExecutionPlan {
  planId: string;
  actionId: string;
  /** base64, unsigned. The wallet signs and sends it; nobody else can. */
  unsignedTransaction: string;
  terms: StakeExecutionTerms;
  verification: StakeExecutionVerification;
  lastValidBlockHeight: number;
  builtAt: string;
  expiresAt: string;
}

/**
 * PURE. What the wallet's SOL must change by, exactly, for the stated terms — every lamport accounted
 * for. Staking has no price, no slippage and no rounding, so there is no tolerance band at all:
 *   stake    — the amount, its rent and the fee leave;
 *   unstake  — only the fee leaves (the stake stays in its accounts, cooling down);
 *   withdraw — the stated amount arrives, less the fee.
 */
export function expectedWalletDeltaLamports(terms: Pick<StakeExecutionTerms, "kind" | "amountLamports" | "rentLamports" | "networkFeeLamports">): bigint | null {
  if (!/^[0-9]+$/.test(terms.amountLamports) || !/^[0-9]+$/.test(terms.rentLamports) || !/^[0-9]+$/.test(terms.networkFeeLamports)) return null;
  const amount = BigInt(terms.amountLamports), rent = BigInt(terms.rentLamports), fee = BigInt(terms.networkFeeLamports);
  if (terms.kind === "stake") return -(amount + rent + fee);
  if (terms.kind === "unstake") return -fee;
  return amount - fee;
}

/** "5200000000" lamports → "5.2": exact decimal, no float, no trailing zeros. null for anything that is not digits. */
export function lamportsToSolString(lamports: string): string | null {
  if (!/^[0-9]+$/.test(lamports)) return null;
  const v = BigInt(lamports);
  const whole = (v / 1_000_000_000n).toString();
  const fraction = (v % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction.length > 0 ? `${whole}.${fraction}` : whole;
}

/** SOL (a decimal number of whole SOL, as the engine states it) → lamports, rounded DOWN to four decimals. */
export function stakeAmountLamportsFromSol(sol: number): string | null {
  if (!Number.isFinite(sol) || !(sol > 0)) return null;
  const tenThousandths = Math.floor(sol * 10_000 + 1e-6);
  return tenThousandths > 0 ? (BigInt(tenThousandths) * 100_000n).toString() : null;
}
