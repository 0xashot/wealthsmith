/**
 * LstStakeFooter — the staking suggestion's footer when the best option is a liquid staking token (2026-12-11).
 *
 * The staking choice (stakingOptionChoice) weighs native staking and JitoSOL by live APY × safety score and suggests
 * the better one. When that is JitoSOL, the review ends here instead of in a native stake: Cancel beside Stake, then
 * the ordinary swap confirm for exactly the amount the card names (SOL → JitoSOL, exact in). It is the row's Add flow
 * without the amount screen: the same route comparison (Jupiter and Raydium, the cheaper wins), the same checks, the
 * same confirm. The user approves in their own wallet; WealthSmith never signs.
 *
 * When no route can be offered, the reason shows above the footer (as on the row's Add), and Stake stays unusable.
 */
import { useMemo, useState } from "react";
import InfoBanner from "../InfoBanner";
import { LstLegRunner, type Notice, type Step } from "./LstSwapModal";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import type { SwapQuoteFetcher } from "../../suggestions/swapQuote/swapQuoteClient";
import { buildLstSwapLeg, type LstSwapEntry } from "../../suggestions/swapExecution/lstSwapEntry";
import { STAKING_LST_CONTINUE_LABEL } from "../../state/approvedCopy";

interface Props {
  /** The suggestion's id: the swap is reported as that suggestion's. */
  actionId: string;
  amountLamports: string;
  token: { mint: string; symbol: string; solPriceUsd: number };
  fetcher?: SwapQuoteFetcher;
  demo?: boolean;
  onClose: () => void;
  onConnectWallet?: () => void;
  onStepChange: (s: Step | null) => void;
  onSwapProgress?: (progress: SwapProgress) => void;
}

export default function LstStakeFooter({ actionId, amountLamports, token, fetcher, demo = false, onClose, onConnectWallet, onStepChange, onSwapProgress }: Props) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const leg = useMemo(() => {
    const amountRaw = BigInt(amountLamports);
    const entry: LstSwapEntry = {
      kind: "add",
      token: { symbol: token.symbol, mint: token.mint, decimals: 9, balanceRaw: 0n, priceUsd: null },
      availableRaw: amountRaw,
      priceUsd: token.solPriceUsd,
    };
    return buildLstSwapLeg({ entry, amountRaw, rowId: actionId, nowIso: new Date().toISOString(), suggestionId: actionId });
  }, [actionId, amountLamports, token.mint, token.symbol, token.solPriceUsd]);
  return (
    <>
      {notice && <InfoBanner title={notice.heading} description={notice.body} />}
      <LstLegRunner
        leg={leg}
        fetcher={fetcher}
        demo={demo}
        onClose={onClose}
        onConnectWallet={onConnectWallet}
        onStepChange={onStepChange}
        onSwapProgress={onSwapProgress}
        onNotice={setNotice}
        continueLabel={STAKING_LST_CONTINUE_LABEL}
        autoStart={false}
      />
    </>
  );
}
