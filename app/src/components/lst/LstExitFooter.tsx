/**
 * LstExitFooter — the footer of an exit card's review: a held mSOL, bSOL or JupSOL, none of which passed our safety
 * review (lstExitSuggestion, 2026-12-11).
 *
 *   Keep ▾  — the Dismiss menu, labelled Keep: 1 day, 1 week, 1 month or Forever (until the situation changes).
 *   Convert to SOL — the whole balance, through the ordinary swap flow: the route comparison (Jupiter and Raydium, the
 *                    cheaper wins), then the confirm, started for the user, as the row's Convert to SOL does.
 *
 * After the press this footer stays, Convert to SOL spinning and Keep greyed, while the comparison runs; the confirm step
 * then opens in the review. Back from it returns to this footer. When no route can be offered, the reason shows above it
 * and Convert to SOL can be pressed again.
 * The user approves in their own wallet; WealthSmith never signs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter from "../ModalActionsFooter";
import { LstLegRunner, type Notice, type Step } from "./LstSwapModal";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { swapStepLeft } from "../swapExecution/swapConfirmPresentation";
import type { SwapQuoteFetcher } from "../../suggestions/swapQuote/swapQuoteClient";
import { buildLstSwapLeg, type LstSwapEntry } from "../../suggestions/swapExecution/lstSwapEntry";
import type { LidoBackingFigure } from "../../suggestions/marketData/marketDataContracts";
import { DISMISS_DURATION_OPTIONS, dismissUntilMs, type DismissDuration } from "../../state/dismissedSuggestions";
import { LST_EXIT_CONVERT_LABEL, LST_EXIT_KEEP_LABEL, SWAP_CONFIRM_CHECKING, lstExitKeepAccessibleName } from "../../state/approvedCopy";

/** How long after a swap is offered the confirm may take to open before the swap section's own footer is shown. */
const REVEAL_AFTER_OFFER_MS = 2_500;

interface Props {
  /** The suggestion's id: the swap is reported as that suggestion's. */
  actionId: string;
  exit: { suggestionId?: string; mint: string; symbol: string; amountRaw: string; priceUsd: number; cardLidoBacking?: LidoBackingFigure | null };
  /** Keep (the Dismiss menu). Absent → no Keep, only Cancel. */
  onDismiss?: (untilMs: number | null, duration: DismissDuration) => void;
  fetcher?: SwapQuoteFetcher;
  demo?: boolean;
  onClose: () => void;
  onConnectWallet?: () => void;
  onStepChange: (s: Step | null) => void;
  onSwapProgress?: (progress: SwapProgress) => void;
  /**
   * The review shows the reason itself, directly under its description and above the figures (AMENDED 2026-12-16:
   * "move the banner below the description", as the row's Add / Convert dialog, Orca and Meteora do). Called with the
   * reason while one stands and with null when it clears. Absent → the reason shows above this footer, as before.
   */
  onNotice?: (notice: Notice | null) => void;
}

export default function LstExitFooter({ actionId, exit, onDismiss, fetcher, demo = false, onClose, onConnectWallet, onStepChange, onSwapProgress, onNotice }: Props) {
  const [started, setStarted] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The reason, while one stands, for a review that shows it under its description.
  const shownNotice = notice && !started ? notice : null;
  useEffect(() => { onNotice?.(shownNotice); }, [onNotice, shownNotice]);
  const reachedStepRef = useRef(false);
  const leg = useMemo(() => {
    const amountRaw = BigInt(exit.amountRaw);
    const entry: LstSwapEntry = {
      kind: "convert",
      token: { symbol: exit.symbol, mint: exit.mint, decimals: 9, balanceRaw: amountRaw, priceUsd: exit.priceUsd },
      availableRaw: amountRaw,
      priceUsd: exit.priceUsd,
    };
    return buildLstSwapLeg({ entry, amountRaw, rowId: actionId, nowIso: new Date().toISOString(), suggestionId: actionId });
    // A new leg (and a fresh quote) each time Convert is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionId, exit.mint, exit.symbol, exit.amountRaw, exit.priceUsd, started]);
  const [stepOpen, setStepOpen] = useState(false);
  // A swap was offered but the confirm has not opened yet — the wallet link must be reopened first. Then the swap
  // section's own footer (Reconnect / Connect Wallet) is the one to show, never a spinner that cannot end.
  const [revealRunner, setRevealRunner] = useState(false);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (revealTimerRef.current) clearTimeout(revealTimerRef.current); }, []);
  const onOffered = useCallback(() => {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    revealTimerRef.current = setTimeout(() => setRevealRunner(true), REVEAL_AFTER_OFFER_MS);
  }, []);
  // Back from the confirm step: this footer again (Keep beside Convert to SOL), not the swap's own Cancel / Convert.
  const onStep = useCallback((s: Step | null) => {
    if (s?.active) { reachedStepRef.current = true; setStepOpen(true); if (revealTimerRef.current) clearTimeout(revealTimerRef.current); }
    // Try Again and Refresh do not leave the step (2026-12-30, swapStepLeft): the same swap is prepared again.
    else if (swapStepLeft(reachedStepRef.current, s)) { reachedStepRef.current = false; setStepOpen(false); setRevealRunner(false); setStarted(false); }
    onStepChange(s);
  }, [onStepChange]);
  // Nothing could be offered: stop waiting, show why, and offer Convert to SOL again (a fresh comparison).
  const onRunnerNotice = useCallback((n: Notice | null) => {
    if (n == null) return;
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    setNotice(n);
    setRevealRunner(false);
    setStarted(false);
  }, []);

  // AFTER THE PRESS (Ashot, 2026-12-11: "show the loading state … as we are doing in other modals"): this footer stays,
  // Convert to SOL spinning and Keep greyed, while the route comparison runs out of sight — as the DCA review keeps its
  // button busy while the swap loads behind it. The confirm step replaces it once it opens; if nothing can be offered,
  // the footer comes back with the reason above it.
  const runnerShown = stepOpen || revealRunner;
  const preparing = started && !runnerShown;
  return (
    <>
      {shownNotice && !onNotice && <InfoBanner title={shownNotice.heading} description={shownNotice.body} />}
      {started && (
        <div style={runnerShown ? undefined : { display: "none" }}>
          <LstLegRunner
            leg={leg}
            fetcher={fetcher}
            demo={demo}
            onClose={onClose}
            onConnectWallet={onConnectWallet}
            onStepChange={onStep}
            onSwapProgress={onSwapProgress}
            onNotice={onRunnerNotice}
            onOffered={onOffered}
            continueLabel={LST_EXIT_CONVERT_LABEL}
            place="card"
            // Demo Mode: the backing this card was built with, so its review's row agrees with it (2026-12-18).
            demoLidoBacking={exit.cardLidoBacking ?? null}
          />
        </div>
      )}
      {!runnerShown && (
        <ModalActionsFooter
          {...(onDismiss
            ? {
                secondary: {
                  kind: "menu" as const,
                  label: LST_EXIT_KEEP_LABEL,
                  ariaLabel: lstExitKeepAccessibleName(exit.symbol),
                  disabled: preparing,
                  items: DISMISS_DURATION_OPTIONS.map((o) => ({
                    kind: "button" as const,
                    label: o.label,
                    accessibleName: o.duration === "forever" ? `Keep ${exit.symbol} until the holding changes` : `Keep ${exit.symbol} for ${o.label}`,
                    onClick: () => onDismiss(dismissUntilMs(o.duration, Date.now()), o.duration),
                  })),
                },
              }
            : { onSecondary: onClose })}
          primary={{ kind: "button", label: LST_EXIT_CONVERT_LABEL, busy: preparing, busyStatus: SWAP_CONFIRM_CHECKING, onClick: () => { setNotice(null); setStarted(true); } }}
        />
      )}
    </>
  );
}
