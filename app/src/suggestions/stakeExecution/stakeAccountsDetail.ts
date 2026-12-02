/**
 * stakeAccountsDetail — the Portfolio's stake list: every stake account behind one staked row, each with
 * where it is in its life. PURE; built only from the wallet read.
 *
 * WHY (Ashot, 2026-12-01, after his first real stake): a row adds its accounts together, so a newly
 * staked amount looked the same as stake that had been active for months — there was no way to see that
 * it was still activating, or when it would be active. The row now opens a list of its stakes, and each
 * says its status and, while it is on its way somewhere, when it should get there.
 *
 * A status is a FACT ABOUT THE ACCOUNT, read from chain — shown for stake with any validator, whether or
 * not the app can act on it. "Ready to withdraw" is the one exception: it is said only when this wallet
 * can withdraw it now (the same rule as the row's Withdraw action).
 */
import type { NativeStakeAccountSummary, WalletPosition } from "../../wallet/walletPosition";

/**
 *   activating — staked, not yet active: it becomes active when the current epoch ends
 *   active     — staked and earning
 *   unstaking  — unstaked, still cooling down until the current epoch ends
 *   ready      — not staked, and this wallet can withdraw it now
 *   inactive   — not staked, and not withdrawable by this wallet now (locked, or controlled elsewhere)
 *   unknown    — the read did not establish it (or came from a server that does not send it yet)
 */
export type StakeAccountStatus = "activating" | "active" | "unstaking" | "ready" | "inactive" | "unknown";

export interface StakeAccountDetailRow { address: string; lamports: string; status: StakeAccountStatus }

/** A status worth telling the user about on the row (Ashot, 2026-12-02): it is on its way somewhere, or can be acted on. */
export function isStakeUpdate(status: StakeAccountStatus): status is "activating" | "unstaking" | "ready" {
  return status === "activating" || status === "unstaking" || status === "ready";
}

export function stakeAccountStatus(a: NativeStakeAccountSummary): StakeAccountStatus {
  switch (a.state) {
    case "activating": return "activating";
    case "active": return "active";
    case "deactivating": return "unstaking";
    case "inactive":
    case "initialized_not_delegated": return a.action === "withdraw" ? "ready" : "inactive";
    case "unresolved": return "unknown";
    default:
      // A read from before each account carried its state: only what the action flags already prove.
      // ("unstake" covers both active and activating — it cannot tell them apart, so it says neither.)
      if (a.cooling === true) return "unstaking";
      if (a.action === "withdraw") return "ready";
      return "unknown";
  }
}

const bySizeDesc = (a: { lamports: string }, b: { lamports: string }): number => {
  const x = BigInt(a.lamports), y = BigInt(b.lamports);
  return y > x ? 1 : y < x ? -1 : 0;
};

/**
 * The stakes behind a row, largest first — or null when the row has no list to open: it is not native
 * stake, or the read carried no per-account detail.
 */
export function stakeAccountsDetail(position: WalletPosition): StakeAccountDetailRow[] | null {
  if (position.type !== "stake") return null;
  const accounts = (position.stake?.accounts ?? []).filter((a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.address) && /^[0-9]+$/.test(a.lamports));
  if (accounts.length === 0) return null;
  return accounts.map((a) => ({ address: a.address, lamports: a.lamports, status: stakeAccountStatus(a) })).sort(bySizeDesc);
}
