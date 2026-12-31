/**
 * earningAssetsRows — PURE. What the Staked Assets / Yield Strategies card lists and totals (EarningAssetsCard.tsx).
 *
 * `leftOut` are rows that are in NO total (owner, 2026-12-30: staked-SOL tokens without a sourced price —
 * wallet/verifiedTokenIdentity.ts, isUnpricedListLst). They are listed last, with no value, and the card says how many
 * there are. Apart from them nothing here is new: the order, the total and "unpriced" are the card's own, as before.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { unpricedTokensNote } from "../state/approvedCopy";

export function earningAssetsRows(positions: readonly WalletPosition[], leftOut: readonly WalletPosition[] = [], group: (p: WalletPosition) => number = () => 0): {
  /** Every row, in the table's order: what counts (by group, then the largest value first), then the left-out rows. */
  rows: WalletPosition[];
  countedCount: number;
  /** The counted rows' sourced total; null when none of them has a value. */
  totalUsd: number | null;
  /** A COUNTED row could not be priced. Left-out rows have their own sentence and never set this. */
  anyUnpriced: boolean;
  /** The sentence for the left-out rows; null with none. */
  leftOutNote: string | null;
} {
  // By group first (when the host gives one), then priced rows (largest value on top), unpriced after in detected order.
  const counted = [...positions].sort((a, b) => group(a) - group(b) || (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const priced = counted.filter((p) => typeof p.valueUsd === "number");
  return {
    rows: [...counted, ...leftOut],
    countedCount: counted.length,
    totalUsd: priced.length > 0 ? priced.reduce((s, p) => s + (p.valueUsd as number), 0) : null,
    anyUnpriced: priced.length < counted.length,
    leftOutNote: leftOut.length > 0 ? unpricedTokensNote(leftOut.length) : null,
  };
}
