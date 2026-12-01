/**
 * PortfolioStakedAssets — the Portfolio's "Staked Assets" table together with the in-app actions on
 * its rows: Unstake while native stake with the approved validator is staked, Withdraw once it has
 * cooled down. Each button opens a review; the user approves in their own wallet.
 *
 * ONE component so the Portfolio and the walkthrough gallery show exactly the same thing: which rows
 * get which buttons is decided here (through `stakeRowReviews`) and nowhere else. It decides nothing
 * about wallets and never reaches a submitter — the review it opens does that, behind its own seam.
 */
import { useRef, useState } from "react";
import EarningAssetsCard from "./EarningAssetsCard";
import StakeReviewModal from "./stake/StakeReviewModal";
import { stakeRowReviews, type StakeReviewModelData } from "../suggestions/stakeExecution/stakeReviewModels";
import { useMarketData } from "../suggestions/marketData/useMarketData";
import { epochLengthText } from "../suggestions/marketData/marketDataContracts";
import { epochEndsInText } from "../suggestions/stakeExecution/stakeFlow";
import { PORT_STAKED_CAPTION, PORT_STAKED_TITLE, STAKE_COOLING_LABEL, stakeContinueLabel, stakeCoolingInfo } from "../state/approvedCopy";
import type { WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";

interface Props {
  /** The staked rows: recognized liquid staking tokens and native stake. */
  positions: WalletPosition[];
  loading?: boolean;
  onManageOpen?: () => void;
  completeness?: PortfolioCompletenessResult | null;
  /** Opens the host's Connect Wallet dialog when no wallet is known. */
  onConnectWallet?: () => void;
  /** A review was closed after a transaction had been sent from it: the host re-reads the wallet. */
  onClosedAfterSend?: () => void;
  /**
   * How long an epoch lasts, in seconds — only for a review surface with no server (the walkthrough).
   * Left out, the component reads the live figure itself; null means "not known" and names no time.
   */
  epochSeconds?: number | null;
  /** Seconds until the current epoch ends — for the walkthrough, like `epochSeconds`. */
  epochEndsInSeconds?: number | null;
}

export default function PortfolioStakedAssets({ positions, loading, onManageOpen, completeness, onConnectWallet, onClosedAfterSend, epochSeconds, epochEndsInSeconds }: Props) {
  // How long an epoch lasts now — the Unstake review's estimate of the unstaking period. The live figure
  // from our server, unless a review surface (the walkthrough) supplies its own.
  const live = useMarketData({ enabled: epochSeconds === undefined });
  const epochSecondsNow = epochSeconds !== undefined ? epochSeconds : live.network?.epochSeconds ?? null;
  // How long until the current epoch ends — when stake that is cooling down should be ready to withdraw.
  const epochEndsInNow = epochEndsInSeconds !== undefined ? epochEndsInSeconds : live.epochEndsInSeconds ?? null;
  const approx = (text: string | null): string | null => (text ? text.replace(/^about /, "~") : null);
  const coolingInfo = stakeCoolingInfo(approx(epochEndsInText(epochEndsInNow)), approx(epochLengthText(epochSecondsNow)));
  const [stakeReview, setStakeReview] = useState<StakeReviewModelData | null>(null);
  const stakeSentRef = useRef(false);
  const closeStakeReview = () => {
    setStakeReview(null);
    if (stakeSentRef.current) { stakeSentRef.current = false; onClosedAfterSend?.(); }
  };
  return (
    <>
      {/* Staked Assets — recognized LSTs + native stake; APY sourced or "—". The asset sub-label is the
          PROTOCOL: an LST's protocol (Marinade/…), or, for native stake, the recognized validator
          ("Jupiter") else the generic "Native Stake". */}
      <EarningAssetsCard
        title={PORT_STAKED_TITLE}
        caption={PORT_STAKED_CAPTION}
        valueHeader="Value"
        positions={positions}
        loading={loading}
        onManageOpen={onManageOpen}
        completeness={completeness}
        // Native stake with the approved validator: Unstake while it is staked, Withdraw once it has
        // cooled down. Each opens a review; the user approves in their own wallet.
        rowActions={(p) => {
          const reviews = stakeRowReviews(p, { epochSeconds: epochSecondsNow });
          const actions: Array<{ label: string; accessibleName: string; onClick?: () => void; disabled?: boolean; info?: string }> =
            [reviews.unstake, reviews.withdraw].flatMap((review) => (review ? [{
              label: stakeContinueLabel(review.kind),
              accessibleName: `${stakeContinueLabel(review.kind)} ${p.symbol}${p.protocol ? ` staked with ${p.protocol}` : ""}`,
              onClick: () => { stakeSentRef.current = false; setStakeReview(review); },
            }] : []));
          // Stake that is cooling down: nothing to press yet. A disabled "Unstaking" button says what is
          // happening, and the info icon on its left says when it should be ready (Ashot, 2026-12-01).
          if (reviews.cooling) actions.push({ label: STAKE_COOLING_LABEL, accessibleName: `${STAKE_COOLING_LABEL}. ${coolingInfo}`, disabled: true, info: coolingInfo });
          return actions;
        }}
      />
      {stakeReview && (
        <StakeReviewModal
          review={stakeReview}
          onConnectWallet={onConnectWallet}
          onProgress={() => { stakeSentRef.current = true; }}
          onClose={closeStakeReview}
        />
      )}
    </>
  );
}
