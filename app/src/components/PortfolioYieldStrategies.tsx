/**
 * PortfolioYieldStrategies — the Portfolio's "Yield Strategies" table together with the in-app actions on its
 * Kamino USDC lending row: Deposit and Withdraw, each with an amount the user types (Ashot, 2026-12-04, after a
 * Mobbin review of Kraken / Uniswap / Glow / Base).
 *
 * The row's More menu is Deposit and Withdraw ONLY — no "Manage" link to Kamino for this row (Ashot's choice).
 * An action that exists but cannot be used is shown greyed, never hidden: Deposit with less than 1 USDC in
 * the wallet, Withdraw when the position is not in the wallet's Kamino account (kaminoWithdrawableRaw).
 * Other rows keep their "Manage" link.
 *
 * ONE component so the Portfolio and the walkthrough gallery show the same thing. It decides nothing about
 * wallets and never reaches a submitter — the review it opens does that, behind its own seam.
 */
import { useRef, useState } from "react";
import EarningAssetsCard from "./EarningAssetsCard";
import LendReviewModal from "./lend/LendReviewModal";
import { buildLendRowDepositReview, buildLendRowWithdrawReview, type LendReviewModelData } from "../suggestions/lendExecution/lendReviewModels";
import { kaminoWithdrawableRaw } from "../suggestions/lendExecution/lendExecutionContracts";
import { LEND_ENTRY_MIN_RAW } from "../suggestions/lendExecution/lendAmountEntry";
import { lendContinueLabel } from "../state/approvedCopy";
import type { WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";

/** The canonical USDC mint — the only USDC a Kamino USDC deposit takes. */
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** The Kamino USDC lending row — the one row with in-app Deposit / Withdraw. */
const isKaminoUsdcRow = (p: WalletPosition) => p.candidateId === "kamino_usdc_lending" && p.existingPositionOnly === true && p.mint === USDC_MINT;

interface Props {
  title: string;
  caption: string;
  /** The yield rows: vaults and lending positions. */
  positions: WalletPosition[];
  /** The wallet's own USDC (walletUsdcOf over the liquid rows). */
  walletUsdc: { raw: bigint; priceUsd: number | null };
  /** The wallet's USDC above the Safety Buffer, raw (rail.walletUsdcAboveBufferRaw) — null when not known. */
  aboveBufferRaw: string | null;
  loading?: boolean;
  onManageOpen?: () => void;
  completeness?: PortfolioCompletenessResult | null;
  /** Opens the host's Connect Wallet dialog when no wallet is known. */
  onConnectWallet?: () => void;
  /** A review was closed after a transaction had been sent from it: the host re-reads the wallet. */
  onClosedAfterSend?: () => void;
  demo?: boolean;
  /** REVIEW SURFACES ONLY (the walkthrough): open with this review on screen. */
  initialReview?: LendReviewModelData | null;
}

export default function PortfolioYieldStrategies({ title, caption, positions, walletUsdc, aboveBufferRaw, loading, onManageOpen, completeness, onConnectWallet, onClosedAfterSend, demo = false, initialReview = null }: Props) {
  const [review, setReview] = useState<LendReviewModelData | null>(initialReview);
  const sentRef = useRef(false);
  const close = () => {
    setReview(null);
    if (sentRef.current) { sentRef.current = false; onClosedAfterSend?.(); }
  };
  const open = (r: LendReviewModelData) => { sentRef.current = false; setReview(r); };

  return (
    <>
      <EarningAssetsCard
        title={title}
        caption={caption}
        valueHeader="Value"
        positions={positions}
        loading={loading}
        onManageOpen={onManageOpen}
        completeness={completeness}
        rowActions={(p) => {
          if (!isKaminoUsdcRow(p)) return [];
          const name = `USDC${p.protocol ? ` (${p.protocol})` : ""}`;
          const apyPct = typeof p.apy === "number" ? p.apy : null;
          const priceUsd = walletUsdc.priceUsd ?? (typeof p.priceUsd === "number" ? p.priceUsd : null);
          const positionRaw = kaminoWithdrawableRaw(p);
          return [
            {
              label: lendContinueLabel("deposit"),
              accessibleName: `${lendContinueLabel("deposit")} ${name}`,
              disabled: walletUsdc.raw < LEND_ENTRY_MIN_RAW,
              onClick: () => open(buildLendRowDepositReview({ id: `row-deposit:${p.id}`, walletUsdcRaw: walletUsdc.raw.toString(), aboveBufferRaw, apyPct, priceUsd })),
            },
            {
              label: lendContinueLabel("withdraw"),
              accessibleName: `${lendContinueLabel("withdraw")} ${name}`,
              disabled: positionRaw == null,
              onClick: () => { if (positionRaw != null) open(buildLendRowWithdrawReview({ id: `row-withdraw:${p.id}`, positionRaw, apyPct, priceUsd })); },
            },
          ];
        }}
      />
      {review && (
        <LendReviewModal
          review={review}
          onConnectWallet={onConnectWallet}
          onProgress={() => { sentRef.current = true; }}
          onClose={close}
          demo={demo}
        />
      )}
    </>
  );
}
