/**
 * RealWalletPortfolio — the Portfolio page body when a REAL wallet is connected.
 *
 * Structure: Balance Overview + Asset Allocation donuts, then the Asset
 * Deployment Overview section with its three category tables (Liquid Assets /
 * Staked Assets / Yield Strategies), populated entirely from live read-only
 * positions. Value-based fields show honest unavailable states; empty categories
 * show a polished "none detected" state in the same card (patterns/
 * portfolio-overview.md — Real Connected Wallet Mode).
 *
 * The hook is called ONCE here and its state is passed to the child sections, so
 * the page performs a single read cycle. READ-ONLY: no invented USD value or APY;
 * Manage links are review-only new-tab handoffs — nothing signed or moved.
 */
import { useEffect, useState } from "react";
import { useWalletPortfolio } from "../wallet/useWalletPortfolio";
import {
  getLiquidPositions,
  getStakedPositions,
  getProtocolPositions,
  deriveSafetyBuffer,
} from "../wallet/walletSummary";
import { useRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import { useKlendDirectUsdcMarketSnapshot, freshSnapshotOrNull } from "../suggestions/useKlendDirectUsdcMarketSnapshot";
import type { SavedGoal } from "../types/goal";
import PortfolioAllocationDonuts from "./PortfolioAllocationDonuts";
import ExternalHoldingsSection from "./ExternalHoldingsSection";
import { useManualAssets } from "../wallet/manualAssetPositions";
import LiquidAssetsCard from "./LiquidAssetsCard";
import PortfolioYieldStrategies from "./PortfolioYieldStrategies";
import { walletSolLamportsOf } from "../suggestions/stakeExecution/stakeAmountEntry";
import { aboveBufferRawFromUsd, walletUsdcOf } from "../suggestions/lendExecution/lendAmountEntry";
import { walletJupOf } from "../suggestions/jupStakeExecution/jupStakeApi";
import { getSafetyBufferTargetMonths } from "../wallet/safetyBufferTarget";
import PortfolioStakedAssets from "./PortfolioStakedAssets";
import { requestWalletPortfolioRefresh } from "../wallet/useWalletPortfolio";
import WalletReadErrorPage from "./WalletReadErrorPage";
import {
  PORT_DEPLOYMENT_TITLE,
  PORT_YIELD_TITLE,
  PORT_YIELD_CAPTION,
  PROTOCOL_OPENED_TOAST,
} from "../state/approvedCopy";

interface Props {
  /** Approved toast for the review-only Manage handoffs (navigation only). */
  pushToast?: (message: string, helper?: string) => void;
  /** Saved plan — drives the shared real-wallet Suggestion Engine rail. */
  goal?: SavedGoal;
  /** Receive engine suggestions for the Portfolio right rail (same as Dashboard). */
  onSuggestions?: (data: RailSuggestions) => void;
  /** The page has become the wallet-read error page: the host hides its header and the suggestions panel. */
  onReadFailedChange?: (failed: boolean) => void;
}

export default function RealWalletPortfolio({ pushToast, goal, onSuggestions, onReadFailedChange }: Props) {
  const { status, positions, leftOutTokens, unpricedTokens, warning, pricedAsOf, loading: reading, partialRead, usdcMissing, refresh } = useWalletPortfolio();
  // The wallet could not be read and there is nothing earlier to show: the page becomes its own error page
  // (WalletReadErrorPage, 2026-12-14). It stays up while "Try again" reads again, and goes once a read works.
  const [readFailed, setReadFailed] = useState(false);
  useEffect(() => {
    if (status === "error") setReadFailed(true);
    else if (status === "ready" || status === "idle") setReadFailed(false);
  }, [status]);
  useEffect(() => {
    onReadFailedChange?.(readFailed);
  }, [readFailed, onReadFailedChange]);
  // Manually added External Holdings (BTC/ETH) — display + allocation measurement.
  const manual = useManualAssets();
  // "Settled" = the wallet read, its pricing pass, AND the external BTC/ETH price
  // feed have all completed. Until then every deployment card skeletons, so no
  // category flashes its "none detected" empty state while data is still
  // resolving. The external feed is part of this because it resolves FASTER than
  // the wallet: without it the page would briefly render a portfolio composed of
  // nothing but the manually added assets.
  const settled = status === "ready" && !reading && !manual.pricesLoading;
  // The rail shows the "preparing" loader on the SAME lifecycle as the body
  // skeletons (read + pricing), not just the initial read. This keeps it from
  // flashing a partial-pricing notice or an "unavailable" card while prices are
  // still resolving. A hard wallet error is not a loading state (the rail then
  // shows its unavailable state alongside the body error).
  const railLoading = status !== "error" && !settled;

  // SAME shared hook + engine the Dashboard uses — no Portfolio-specific
  // suggestion logic. It reuses THIS component's single wallet read.
  const klendMarket = useKlendDirectUsdcMarketSnapshot();
  const rail = useRailSuggestions({ positions, pricedAsOf, goal, loading: railLoading, onSuggestions, klendMarketSnapshot: freshSnapshotOrNull(klendMarket), externalMeasurementPositions: manual.positions, leftOutPositions: leftOutTokens, walletReadPartial: partialRead, walletUsdcMissing: usdcMissing });

  // These join the DISPLAY arrays below; the rail above receives them only as an
  // allocation MEASUREMENT input (never as positions, never as a sell source).
  //
  // Held back until `settled`: the donuts drop their skeleton as soon as they can
  // compute a total, so contributing manual assets early would render a portfolio
  // that is 100% BTC/ETH while the wallet is still being read. Withholding them
  // (rather than forcing the skeleton on) also preserves the no-flash behaviour on
  // a background refresh, where the wallet positions are retained.
  const displayPositions =
    settled && manual.positions.length > 0 ? [...positions, ...manual.positions] : positions;

  // LIQUID ASSETS IS THE WALLET'S OWN — never the BTC / ETH added by hand under External Holdings. Those
  // are not in the wallet; they have their own section below (and still count in the charts above).
  // Building this table from `displayPositions` listed them here as if they were held (fixed 2026-12-01).
  const liquid = getLiquidPositions(positions);
  const staked = getStakedPositions(positions);
  const protocol = getProtocolPositions(positions);

  // METEORA ADD's spare USDC (Ashot, 2026-12-12: "i have 2 usdc above safety buffer"): the SAME Safety Buffer the
  // Dashboard shows — its counted stablecoins (withdrawable Kamino USDC included) above the target — and never more
  // than the wallet's own USDC. The Kamino deposit row keeps its own capital policy (aboveBufferRaw).
  const spareUsdcRaw = (() => {
    if (pricedAsOf == null) return null;
    const buffer = deriveSafetyBuffer(positions, goal?.expenses_monthly, getSafetyBufferTargetMonths(goal?.risk_tolerance));
    if (buffer == null) return null;
    const usdc = walletUsdcOf(liquid);
    const walletUsdcUsd = usdc.priceUsd != null ? (Number(usdc.raw) / 1e6) * usdc.priceUsd : 0;
    return aboveBufferRawFromUsd({ aboveBufferUsd: Math.max(0, buffer.stableUsd - buffer.targetUsd), walletUsdcRaw: usdc.raw, walletUsdcUsd });
  })();

  const onManageOpen = () => pushToast?.(PROTOCOL_OPENED_TOAST);

  return (
    <>
      {readFailed ? (
        <WalletReadErrorPage onTryAgain={refresh} retrying={status === "loading"} />
      ) : (
        <>
          {/* The read's own note — a refresh that failed (the last read is kept), or balances that could not all be
              read. Said here as on the Dashboard: a kept read must never pass for a fresh one. */}
          {warning && status !== "idle" && (
            <p className="live-wallet__warning" role="status">
              {warning}
            </p>
          )}
          {/* Balance Overview + Asset Allocation composition donuts. */}
          <PortfolioAllocationDonuts positions={displayPositions} loading={!settled} completeness={rail.portfolioCompleteness} goal={goal} />

          {/* Asset Deployment Overview — the three category tables under one section
              heading. Every card skeletons until the read + pricing settle, so no
              category flashes its "none detected" empty state mid-load. */}
          <section className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE} aria-busy={settled ? undefined : true}>
            <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>

            {/* Liquid Assets — native + wallet-held tokens (incl. stables). */}
            {/* Tokens we could not verify are listed last, with no value, and are never in a total. */}
            <LiquidAssetsCard positions={liquid} leftOut={settled ? leftOutTokens : []} loading={!settled} completeness={rail.portfolioCompleteness} />

            {/* Staked Assets, with Unstake / Withdraw on native stake with the approved validator — the
                same component the walkthrough gallery shows. Closing a review after a transaction was
                sent re-reads the wallet. */}
            <PortfolioStakedAssets
              positions={staked}
              // Staked-SOL tokens with no price: listed last with no value, in no total, with their own actions (2026-12-30).
              unpriced={settled ? unpricedTokens : []}
              loading={!settled}
              onManageOpen={onManageOpen}
              completeness={rail.portfolioCompleteness}
              onClosedAfterSend={requestWalletPortfolioRefresh}
              // Stake More's Max: the wallet's own SOL (2026-12-05).
              walletSol={walletSolLamportsOf(liquid)}
              // Staked JUP's Add: the JUP in the wallet (2026-12-17).
              walletJup={walletJupOf(liquid)}
            />

            {/* Yield Strategies — live protocol positions (vaults/lending); the asset cell shows the underlying
                token symbol + protocol. The Kamino USDC row offers Deposit / Withdraw with a typed amount
                (2026-12-04); closing a review after a transaction was sent re-reads the wallet. */}
            <PortfolioYieldStrategies
              title={PORT_YIELD_TITLE}
              caption={PORT_YIELD_CAPTION}
              positions={protocol}
              walletUsdc={walletUsdcOf(liquid)}
              aboveBufferRaw={rail.walletUsdcAboveBufferRaw ?? null}
              // Meteora Add reads what the wallet can spare from its liquid rows, and the USDC above the Safety Buffer (2026-12-12).
              walletPositions={liquid}
              spareUsdcRaw={spareUsdcRaw}
              loading={!settled}
              onManageOpen={onManageOpen}
              completeness={rail.portfolioCompleteness}
              onClosedAfterSend={requestWalletPortfolioRefresh}
            />
          </section>

          {/* External Holdings — manually added BTC/ETH (empty state for now).
              Display-only: never part of totals, allocation, or suggestions. */}
          <ExternalHoldingsSection
            loading={!settled}
            amounts={manual.amounts}
            prices={manual.prices}
            onSetAmount={manual.setAmount}
            onClearAmount={manual.clearAmount}
            pushToast={pushToast}
          />
        </>
      )}
    </>
  );
}
