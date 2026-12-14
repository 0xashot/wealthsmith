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

/** Kamino's name for the market the app's Kamino USDC lending is in (formerly "Main Market"; EXISTING_POSITION_SEMANTICS). */
const KAMINO_LENDING_MARKET_NAME = "SOL/BTC Market";

/**
 * The second line under a Yield Strategies row's asset (2026-12-10). The protocol, as before — except on Kamino, where
 * it also names WHERE: "Kamino · SOL/BTC Market" for its USDC lending, "Kamino · Allez USDC" for a vault. Without
 * that, a vault and the lending both read "Kamino" (Ashot: "it shows kamino for both"; "should we name the top one as
 * well?"). A vault row is one the wallet read made for a Kamino vault (its id carries the vault's address); its name
 * is the vault's own on-chain name. No name → "Kamino vault".
 */
/**
 * The Yield Strategies order (Ashot, 2026-12-12: "kamino positions goes first, and only then meteora"): lending and
 * vault positions (Kamino, Jupiter Lend, Kamino vaults) are group 0; liquidity-pool positions, the two-token rows
 * (Meteora and any other pool), are group 1. Within a group the table keeps its value order.
 */
export function yieldRowGroup(p: { legs?: readonly unknown[] | null; lpPosition?: unknown; source?: string }): number {
  // A Hubble loan or its collateral is not a liquidity pool, whatever its number of tokens (2026-12-14).
  if (p.source === "hubble") return 0;
  return p.lpPosition != null || (p.legs?.length ?? 0) >= 2 ? 1 : 0;
}

export function yieldRowSubLabel(p: { id: string; source?: string; protocol?: string; candidateId?: string | null; name?: string | null; curatedLending?: { productName?: string | null } | null }): string | undefined {
  if (p.candidateId === "kamino_usdc_lending") return `${p.protocol ?? "Kamino"} · ${KAMINO_LENDING_MARKET_NAME}`;
  if (!p.id.startsWith("kamino-vault-") || p.source !== "kamino") return p.protocol;
  const name = (p.curatedLending?.productName ?? p.name ?? "").trim();
  return name ? `${p.protocol ?? "Kamino"} · ${name}` : `${p.protocol ?? "Kamino"} vault`;
}
