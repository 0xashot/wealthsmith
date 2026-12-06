/**
 * demoKaminoDeposit — Demo Mode's Kamino works like the real app's (Ashot, 2026-12-06: "in demo mode we should always
 * have the same functionality. The only difference is that the final button for sending a transaction is disabled
 * with a tooltip on it").
 *
 *   - The demo "Earn Yield on USDC" card opens the SAME in-app deposit review the real Kamino card opens
 *     (buildLendDepositReview), from the figures the demo card already states — not a hand-off to Kamino's site.
 *   - The demo Kamino USDC row in Yield Strategies is the SAME row the real Portfolio offers Deposit / Withdraw on.
 *   - The deposit step gets pretend terms (demoLendPlan) so it reaches its last screen; there, Approve is disabled and
 *     says why (LendConfirmSheet `demo`). Nothing is fetched, built, signed or sent: Demo Mode has no wallet.
 *
 * PURE. Demo-only: nothing here is used on the real-wallet path.
 */
import type { WalletPosition } from "../../wallet/walletPosition";
import type { RailSuggestions } from "../useRailSuggestions";
import { LEND_CARD_REVIEW_LABEL } from "../../state/approvedCopy";
import { buildLendDepositReview, type RailLendReview } from "./lendReviewModels";
import { LEND_WITHDRAW_ALL, type LendActionKind } from "./kaminoLendVerification";
import { rawToDecimalString, type LendExecutionPlan } from "./lendExecutionContracts";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** Whole cents → raw USDC (6 decimals). */
const centsToRaw = (cents: number): string => (BigInt(Math.round(cents)) * 10_000n).toString();
const usdToRaw = (usd: number): string => centsToRaw(Math.round(usd * 100));

/** The demo's sample clock (DEMO_PRICED_AS_OF) — so the demo review is the same on every render. */
const DEMO_GENERATED_AT = new Date(Date.UTC(2026, 6, 15, 0, 0, 0)).toISOString();

/**
 * The demo rail with its Kamino stable-yield card opening the in-app deposit review, as the real card does, and the
 * USDC above the Safety Buffer that the Portfolio row's Deposit shows (null when the demo has no such card).
 */
export function withDemoKaminoLendReview<R extends Pick<RailSuggestions, "cards" | "stableYieldReviewById" | "lendReviewById">>(rail: R): R & { demoAboveBufferRaw: string | null } {
  const lendReviewById: Record<string, RailLendReview> = { ...(rail.lendReviewById ?? {}) };
  let demoAboveBufferRaw: string | null = null;
  const cards = rail.cards.map((card) => {
    const sy = rail.stableYieldReviewById[card.id];
    if (!sy || sy.protocolName !== "Kamino" || sy.fundingSource !== "direct_wallet_usdc" || !(sy.amountCents >= 100)) return card;
    const apy = Number.parseFloat(sy.apy.display);
    const share = sy.bufferShare;
    lendReviewById[card.id] = {
      ...buildLendDepositReview({
        id: card.id,
        amountRaw: centsToRaw(sy.amountCents),
        measuredApyPct: Number.isFinite(apy) && apy > 0 ? apy : null,
        ...(share && share.fromBufferUsd > 0 ? { fromBufferRaw: usdToRaw(share.fromBufferUsd), staysInWalletRaw: usdToRaw(share.staysInWalletUsd) } : {}),
      }),
      generatedAt: DEMO_GENERATED_AT,
    };
    demoAboveBufferRaw = centsToRaw(sy.amountCents - Math.round((share?.fromBufferUsd ?? 0) * 100));
    // The real Kamino card's button.
    return { ...card, cta: { ...card.cta, label: LEND_CARD_REVIEW_LABEL } };
  });
  return { ...rail, cards, lendReviewById, demoAboveBufferRaw };
}

/** The demo Kamino USDC lend row as the real Portfolio's Kamino USDC position, so it gets the same Deposit / Withdraw. */
export function asDemoKaminoUsdcRow(p: WalletPosition): WalletPosition {
  if (p.source !== "kamino" || p.mint !== USDC_MINT) return p;
  return { ...p, candidateId: "kamino_usdc_lending", existingPositionOnly: true, kaminoAccountHeld: true };
}

/** The network fee of a real Kamino deposit, measured on mainnet 2026-12-05 (lamports). Display only. */
const DEMO_NETWORK_FEE_LAMPORTS = "6800";
/** Demo SOL price (the demo holdings' own). */
const DEMO_SOL_PRICE_USD = 150;

/**
 * Pretend terms for a demo deposit or withdrawal: exactly what was asked, the measured network fee, no account to
 * open (the demo already holds a Kamino position). A withdrawal of everything states the demo position. There is no
 * transaction — Approve is never available in Demo Mode — and it does not age out.
 */
export function demoLendPlan(kind: LendActionKind, amountRaw: string, opts: { approxAllRaw?: string; nowMs: number }): LendExecutionPlan {
  const all = amountRaw === LEND_WITHDRAW_ALL;
  const stated = all ? (opts.approxAllRaw ?? "2000000000") : amountRaw;
  return {
    planId: "demo",
    actionId: "demo",
    unsignedTransaction: "",
    terms: {
      kind, providerId: "kamino", venueName: "Kamino", assetSymbol: "USDC", assetMint: USDC_MINT, assetDecimals: 6,
      amountRaw: stated, amountTokens: rawToDecimalString(stated, 6) ?? stated, withdrawAll: all, firstTimeSetup: false,
      solCostLamports: DEMO_NETWORK_FEE_LAMPORTS, networkFeeLamports: DEMO_NETWORK_FEE_LAMPORTS, accountRentLamports: "0",
      solPriceUsd: DEMO_SOL_PRICE_USD,
    },
    verification: {
      simulatedAssetDeltaRaw: kind === "deposit" ? `-${stated}` : stated,
      simulatedSolCostLamports: DEMO_NETWORK_FEE_LAMPORTS,
      checkedAt: new Date(opts.nowMs).toISOString(),
      methodologyVersion: "demo",
    },
    lastValidBlockHeight: 0,
    builtAt: new Date(opts.nowMs).toISOString(),
    // Far ahead: a demo plan never expires on screen.
    expiresAt: new Date(opts.nowMs + 24 * 3600_000).toISOString(),
  };
}
