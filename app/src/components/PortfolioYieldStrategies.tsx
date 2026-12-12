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
import { yieldRowGroup, yieldRowSubLabel } from "./yieldPositionActions";
import EarningAssetsCard from "./EarningAssetsCard";
import LendReviewModal from "./lend/LendReviewModal";
import MeteoraWithdrawModal from "./meteora/MeteoraWithdrawModal";
import MeteoraAddModal from "./meteora/MeteoraAddModal";
import { buildJupiterLendRowDepositReview, buildJupiterLendRowWithdrawReview, buildKaminoVaultRowDepositReview, buildKaminoVaultRowWithdrawReview, buildLendRowDepositReview, buildLendRowWithdrawReview, kaminoVaultRow, type LendReviewModelData } from "../suggestions/lendExecution/lendReviewModels";
import { useJupiterLendPositionValue } from "./lend/useJupiterLendPositionValue";
import { JUPITER_LEND_ROW_CANDIDATE_ID } from "../suggestions/lendExecution/jupiterLendVerification";
import { kaminoWithdrawableRaw } from "../suggestions/lendExecution/lendExecutionContracts";
import { LEND_ENTRY_MIN_RAW } from "../suggestions/lendExecution/lendAmountEntry";
import { METEORA_ADD_LABEL, METEORA_WITHDRAW_LABEL, lendContinueLabel } from "../state/approvedCopy";
import type { WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";

/** The canonical USDC mint — the only USDC a Kamino USDC deposit takes. */
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** The Kamino USDC lending row — the one row with in-app Deposit / Withdraw. */
const isKaminoUsdcRow = (p: WalletPosition) => p.candidateId === "kamino_usdc_lending" && p.existingPositionOnly === true && p.mint === USDC_MINT;

/**
 * The Jupiter Lend USDC row (2026-12-09) — Deposit and Withdraw too, but only ever on a position the wallet already
 * holds: the row exists only then, the app never suggests Jupiter Lend, and the server refuses a wallet without one.
 */
const isJupiterLendRow = (p: WalletPosition) => p.candidateId === JUPITER_LEND_ROW_CANDIDATE_ID && p.existingPositionOnly === true;

interface Props {
  title: string;
  caption: string;
  /** The yield rows: vaults and lending positions. */
  positions: WalletPosition[];
  /** The wallet's own USDC (walletUsdcOf over the liquid rows). */
  walletUsdc: { raw: bigint; priceUsd: number | null };
  /** The wallet's USDC above the Safety Buffer, raw (rail.walletUsdcAboveBufferRaw) — null when not known. */
  aboveBufferRaw: string | null;
  /** The wallet's liquid rows — Meteora Add reads what the wallet can spare from them (2026-12-12). */
  walletPositions?: readonly WalletPosition[];
  /** Meteora Add's spare USDC: the wallet's USDC above the Safety Buffer the Dashboard shows (raw); falls back to aboveBufferRaw. */
  spareUsdcRaw?: string | null;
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
  /** REVIEW SURFACES ONLY (the walkthrough): open with this Meteora row's Withdraw on screen. */
  initialMeteoraRowId?: string | null;
  /** REVIEW SURFACES ONLY (the walkthrough): open with this Meteora row's Add on screen. */
  initialMeteoraAddRowId?: string | null;
}

export default function PortfolioYieldStrategies({ title, caption, positions, walletUsdc, aboveBufferRaw, walletPositions = [], spareUsdcRaw, loading, onManageOpen, completeness, onConnectWallet, onClosedAfterSend, demo = false, initialReview = null, initialMeteoraRowId = null, initialMeteoraAddRowId = null }: Props) {
  const [review, setReview] = useState<LendReviewModelData | null>(initialReview);
  // METEORA (2026-12-11): a DLMM or DAMM v2 row's Withdraw — a percentage of the position.
  const [meteoraRow, setMeteoraRow] = useState<WalletPosition | null>(() => positions.find((p) => p.id === initialMeteoraRowId && p.lpPosition) ?? null);
  // Meteora Add (2026-12-12): its own dialog, on a DLMM or DAMM v2 row.
  const [meteoraAddRow, setMeteoraAddRow] = useState<WalletPosition | null>(() => positions.find((p) => p.id === initialMeteoraAddRowId && p.lpPosition) ?? null);
  const sentRef = useRef(false);
  const close = () => {
    setReview(null);
    setMeteoraRow(null);
    if (sentRef.current) { sentRef.current = false; onClosedAfterSend?.(); }
  };
  const open = (r: LendReviewModelData) => { sentRef.current = false; setReview(r); };
  // What the Jupiter Lend position is worth in USDC, for Withdraw. The row says so itself once the wallet read has
  // valued it (its amount is then USDC). A row that arrived unvalued — the read could not value it, or a server that
  // does not value it yet — gets the figure from the execute server instead (never in Demo Mode), read again whenever
  // the balance changes. Until one of the two is known, Withdraw is shown greyed.
  const jupiterRow = demo ? undefined : positions.find(isJupiterLendRow);
  const jupiterRowRaw = jupiterRow != null && jupiterRow.symbol === "USDC" && jupiterRow.uiAmount != null && /^[1-9][0-9]*$/.test(jupiterRow.amount) ? jupiterRow.amount : null;
  const jupiterServerRaw = useJupiterLendPositionValue(jupiterRow != null && jupiterRowRaw == null, jupiterRow?.amount ?? "");
  const jupiterValueRaw = jupiterRowRaw ?? jupiterServerRaw;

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
        subLabel={yieldRowSubLabel}
        // Lending and vault positions first, then liquidity-pool positions (Meteora and other two-token pools), each
        // by value (Ashot, 2026-12-12).
        rowGroup={yieldRowGroup}
        rowActions={(p) => {
          // METEORA (2026-12-11, meteoraExecutionDecision): Withdraw on a DLMM or DAMM v2 position the wallet holds — the
          // row exists only then. Its own modal; Approve is disabled in Demo Mode. (DLMM, DAMM v2 and DAMM v1.)
          if (p.lpPosition && (p.legs?.length ?? 0) === 2) {
            const withdraw = {
              label: METEORA_WITHDRAW_LABEL,
              accessibleName: `${METEORA_WITHDRAW_LABEL} from ${p.symbol} (Meteora)`,
              onClick: () => { sentRef.current = false; setMeteoraRow(p); },
            };
            // ADD (2026-12-12): DLMM and DAMM v2 only — a DAMM v1 position is withdraw-only (meteoraExecutionDecision).
            if (p.lpPosition.poolType === "damm_v1") return [withdraw];
            return [{
              label: METEORA_ADD_LABEL,
              accessibleName: `${METEORA_ADD_LABEL} to ${p.symbol} (Meteora)`,
              onClick: () => { sentRef.current = false; setMeteoraAddRow(p); },
            }, withdraw];
          }
          if (isJupiterLendRow(p) && !demo) {
            const name = `USDC${p.protocol ? ` (${p.protocol})` : ""}`;
            const priceUsd = walletUsdc.priceUsd ?? (typeof p.priceUsd === "number" ? p.priceUsd : null);
            const apyPct = typeof p.apy === "number" ? p.apy : null;
            return [
              {
                label: lendContinueLabel("deposit"),
                accessibleName: `${lendContinueLabel("deposit")} ${name}`,
                disabled: walletUsdc.raw < LEND_ENTRY_MIN_RAW,
                onClick: () => open(buildJupiterLendRowDepositReview({ id: `row-deposit:${p.id}`, walletUsdcRaw: walletUsdc.raw.toString(), aboveBufferRaw, apyPct, priceUsd })),
              },
              {
                label: lendContinueLabel("withdraw"),
                accessibleName: `${lendContinueLabel("withdraw")} ${name}`,
                disabled: jupiterValueRaw == null,
                onClick: () => { if (jupiterValueRaw != null) open(buildJupiterLendRowWithdrawReview({ id: `row-withdraw:${p.id}`, positionRaw: jupiterValueRaw, priceUsd })); },
              },
            ];
          }
          // KAMINO VAULTS (2026-12-10): every Kamino USDC vault row — any vault the wallet already holds. Deposit and
          // Withdraw on the same terms as Jupiter Lend: never suggested, and refused by the server without a position.
          const vaultRow = demo ? null : kaminoVaultRow(p);
          if (vaultRow) {
            const name = `USDC (${yieldRowSubLabel(p) ?? "Kamino vault"})`;
            const priceUsd = walletUsdc.priceUsd ?? (typeof p.priceUsd === "number" ? p.priceUsd : null);
            const apyPct = typeof p.apy === "number" ? p.apy : null;
            // The row's own USDC value. A row that could not be valued shows Withdraw greyed.
            const vaultRaw = vaultRow.withdrawableRaw;
            return [
              {
                label: lendContinueLabel("deposit"),
                accessibleName: `${lendContinueLabel("deposit")} ${name}`,
                disabled: walletUsdc.raw < LEND_ENTRY_MIN_RAW,
                onClick: () => open(buildKaminoVaultRowDepositReview({ id: `row-deposit:${p.id}`, vault: vaultRow.vault, walletUsdcRaw: walletUsdc.raw.toString(), aboveBufferRaw, apyPct, priceUsd })),
              },
              {
                label: lendContinueLabel("withdraw"),
                accessibleName: `${lendContinueLabel("withdraw")} ${name}`,
                disabled: vaultRaw == null,
                onClick: () => { if (vaultRaw != null) open(buildKaminoVaultRowWithdrawReview({ id: `row-withdraw:${p.id}`, vault: vaultRow.vault, positionRaw: vaultRaw, priceUsd })); },
              },
            ];
          }
          if (!isKaminoUsdcRow(p)) return [];
          const name = `USDC (${yieldRowSubLabel(p) ?? "Kamino"})`;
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
      {meteoraAddRow && (
        <MeteoraAddModal row={meteoraAddRow} walletPositions={walletPositions} aboveBufferRaw={spareUsdcRaw !== undefined ? spareUsdcRaw : aboveBufferRaw}
          onClose={() => { setMeteoraAddRow(null); if (sentRef.current) { sentRef.current = false; onClosedAfterSend?.(); } }}
          onProgress={() => { sentRef.current = true; }} demo={demo} />
      )}
      {meteoraRow && (
        <MeteoraWithdrawModal row={meteoraRow} onClose={close} onProgress={() => { sentRef.current = true; }} demo={demo} />
      )}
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
