/**
 * yieldPositionActions — the items of a position's More menu in Review Yield Positions (2026-12-07): what the app
 * itself can do with the position. Today only Kamino USDC lending, which gets the Portfolio row's own Deposit and
 * Withdraw from the same figures (rail.kaminoUsdcActions) — greyed, never hidden, when they cannot be used. Each item
 * only hands back a review to open; nothing here builds or sends a transaction.
 */
import { buildLendRowDepositReview, buildLendRowWithdrawReview, type LendReviewModelData } from "../suggestions/lendExecution/lendReviewModels";
import { LEND_ENTRY_MIN_RAW } from "../suggestions/lendExecution/lendAmountEntry";
import { lendContinueLabel } from "../state/approvedCopy";
import type { ReviewPosition } from "../suggestions/engineTypes";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";
import type { RowMenuItem } from "./RowActionsMenu";

export function yieldPositionMenuItems(
  p: ReviewPosition,
  k: RailSuggestions["kaminoUsdcActions"] | undefined,
  open: (review: LendReviewModelData) => void,
): RowMenuItem[] {
  if (p.inAppProduct !== "kamino_usdc_lending" || !k) return [];
  const name = `USDC${p.protocol ? ` (${p.protocol})` : ""}`;
  const add = lendContinueLabel("deposit");
  const take = lendContinueLabel("withdraw");
  return [
    {
      kind: "button", label: add, accessibleName: `${add} ${name}`,
      disabled: BigInt(k.walletUsdcRaw) < LEND_ENTRY_MIN_RAW,
      onClick: () => open(buildLendRowDepositReview({ id: "yield-review-deposit:kamino_usdc_lending", walletUsdcRaw: k.walletUsdcRaw, aboveBufferRaw: k.aboveBufferRaw, apyPct: k.apyPct, priceUsd: k.priceUsd })),
    },
    {
      kind: "button", label: take, accessibleName: `${take} ${name}`,
      disabled: k.positionRaw == null,
      onClick: () => { if (k.positionRaw != null) open(buildLendRowWithdrawReview({ id: "yield-review-withdraw:kamino_usdc_lending", positionRaw: k.positionRaw, apyPct: k.apyPct, priceUsd: k.priceUsd })); },
    },
  ];
}
