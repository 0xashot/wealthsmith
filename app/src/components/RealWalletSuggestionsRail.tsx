/**
 * RealWalletSuggestionsRail — the shared right-rail renderer for real-wallet
 * Suggestion Engine output, used by BOTH the Dashboard and the Portfolio so the
 * two pages render identically. It renders the RailSuggestions payload lifted
 * from useRailSuggestions:
 *   - loading    → neutral "Preparing…" state
 *   - available  → SuggestionRail with the engine cards, IN ENGINE ORDER (no
 *                  re-sort, no Top Pick reselection) + optional partial-pricing
 *                  notice
 *   - otherwise  → polished unavailable state (never demo cards)
 *
 * "Review" is read-only: it scrolls to the related on-page section when one
 * exists (the Dashboard's Safety Buffer card); it never executes, signs, or
 * completes anything.
 */
import { useCallback, useContext, useRef, useState, useEffect } from "react";
import SuggestionRail from "./SuggestionRail";
import EmptyStateCard from "./EmptyStateCard";
import SuggestionReviewModal from "./SuggestionReviewModal";
import type { DemoExecutionOutcome } from "../suggestions/swapExecution/demoOutcomes";
import SmithInitialLoadingState from "./SmithInitialLoadingState";
import ButtonIcon from "./ButtonIcon";
import { useSolStakingSelectorPresentation } from "../hooks/useSolStakingSelectorPresentation";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";
import type { SuggestionReviewDetails } from "../suggestions/engineTypes";
import type { SwapActionReadiness } from "../suggestions/swapQuote/swapQuoteContracts";
import type { SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import { prefetchSwapQuoteComparison } from "./swapQuote/useSwapQuoteComparison";
import { isGoldPurchaseRefused } from "../suggestions/goldPurchaseRefused";
import type { RightRailState, SuggestionCardState } from "../types/dashboard";
import { railOnTrackUnavailableMessage } from "./portfolioCompletenessUi";
import { useDismissedSuggestions } from "../state/dismissedSuggestions";
import type { AroundWallet, SwapProgress } from "./swapExecution/SwapExecutionSection";
import { SwapExecutionSeamContext } from "./swapExecution/swapExecutionSeam";
import type { TrimFlowPreset } from "./trim/TrimFlowSection";
import { requestWalletPortfolioRefresh } from "../wallet/useWalletPortfolio";
import { useKeptReadShown } from "../wallet/walletReadFailure";
import { clearRebalanceSent, getRebalanceSent, markRebalanceLanded, markRebalanceSent, rebalanceInput, rebalanceRefused, rebalanceSentFrom, useRebalanceWatch, type RebalanceWalletRead } from "../suggestions/rebalanceSent";
import { rebalanceKey, solPurchaseKey, useWalletBeingAsked, walletAsked, walletBeingAsked } from "../suggestions/sentSwaps";
import { endSolPurchase, getSolPurchasesSent, noteSolPurchaseSent, recordSolPurchaseLanded, useSolPurchaseWatch } from "../suggestions/solPurchaseSent";
import { noteSaleUsdc, saleUsdcFrom } from "../suggestions/saleUsdc";
import LendReviewModal from "./lend/LendReviewModal";
import { LendAroundWalletContext, type LendAroundWallet } from "./lend/lendExecutionSeam";
import BurnReviewModal from "./tokenCleanup/BurnReviewModal";
import DcaReviewModal from "./DcaReviewModal";
import AddManualAssetModal from "./AddManualAssetModal";
import { DCA_GOLD_ACTION_ID, DCA_PAUSED_USDC, DCA_SOL_ACTION_ID, withDcaPartsDone, withDcaReviewPaused, withGoldNotOpened, type DcaReview, type DcaReviewLeg } from "../suggestions/dcaReview";
import { getContributionPeriodRecord, goldNotOpenedWhy, goldPartStillOpen, recordGoldBoughtInApp, recordGoldPartSkipped, recordGoldPartUnskipped, recordGoldSwapFailed, recordGoldSwapSent, recordManualBuyCancelled, recordManualBuyConfirmed, recordSolBoughtInApp, recordSolSwapSent, sentOnReadClock, solAlreadyBought, requestOccasionalCancel, requestOccasionalContribution, useGoldSwapFollowUp, useSolSwapFollowUp, useWalletReadsAfterSend } from "../suggestions/contributionPeriodStore";
// The PAXG sale and purchases keep their own record of a wallet request (goldSaleSent); the Rebalance and the SOL purchase use sentSwaps'.
import { clearGoldSaleSent, getGoldSaleSent, walletAsked as goldWalletAsked, walletBeingAsked as goldWalletBeingAsked, goldSaleRefused, goldSaleSentFrom, goldPurchaseKey, goldTopUpEnded, goldTopUpKey, goldTopUpRefused, goldTopUpSentFrom, goldTopUpUnclear, goldTopUpUnsettled, goldSaleUnsettled, markGoldSaleSent, useWalletBeingAsked as useGoldWalletBeingAsked, useGoldSaleSent } from "../suggestions/goldSaleSent";
import { noteGoldTopUpSent, useGoldPurchaseWatch } from "../suggestions/goldPurchaseSent";
import { goldSwapAwaitingConfirmation, type GoldTx } from "../suggestions/contributionSchedule";
import { besideHeldIds, besideHolds, GOLD_SALE_SUGGESTION_ID, isBesideRebalanceCard } from "../suggestions/goldSaleSuggestion";
import { GOLD_ADD_CONTRIBUTION_SUGGESTION_ID, GOLD_TOP_UP_SUGGESTION_ID } from "../suggestions/goldTopUpSuggestion";
import type { ContributionLegTargetId } from "../suggestions/contributionAllocationSplit";
import { clearManualAmount, setManualAmount, useManualAmounts } from "../wallet/manualAssetPositions";
import { isClearingAmount, type ManualAssetChain } from "../state/manualAssets";
import type { BurnReview } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import type { LendReviewModelData, RailLendReview } from "../suggestions/lendExecution/lendReviewModels";
import { yieldPositionMenuItems } from "./yieldPositionActions";
import ToastHost, { type ToastData } from "./ToastHost";
import { DISMISS_DURATION_OPTIONS, type DismissDuration } from "../state/dismissedSuggestions";
import { DCA_GOLD_CONFIRMING_NOTE, DCA_GOLD_UNCLEAR_NOTE, dismissedToastText, GOLD_PURCHASE_NOT_CHECKED_TEXT, type GoldNotOpenedWhy, GOLD_SALE_CONFIRMING_NOTE } from "../state/approvedCopy";
import type { ContributionPeriodRecord } from "../suggestions/contributionSchedule";
import type { ReviewPosition } from "../suggestions/engineTypes";
import type { RowMenuItem } from "./RowActionsMenu";
import type { RailStakeAction } from "../suggestions/stakeExecution/stakeReviewModels";
import { STAKING_SUGGESTION_ID } from "../suggestions/stakingSuggestion";
import { isNativeStakingExecutionSuggestionEnabled } from "../suggestions/solNativeStakingExecutionApproval";
import {
  REAL_WALLET_SUGGESTIONS_TITLE,
  SUGGESTIONS_RAIL_DESC,
  SUGGESTIONS_PREPARING,
  SUGGESTIONS_UNAVAILABLE,
} from "../state/approvedCopy";
import sparcleUrl from "../../../assets/icons/ui/sparcle.svg";

/** The loading animation plays once and reveals nothing itself — the parent
 *  swaps in the ready rail when `loading` flips — so onComplete is a no-op. */
const noop = () => {};

/** How long the rail waits to reopen a review after the Connect Wallet dialog, before giving up. */
export const RESUME_AFTER_CONNECT_CAP_MS = 20_000;

interface Props {
  rail: RailSuggestions | null;
  railLabel: string;
  /** Page navigation, for the cards whose button is "Review Goal". Optional: a review surface has nowhere to go. */
  onNavigate?: (id: string) => void;
  /**
   * The swap quote in an open review gave up after refreshing its full allowance.
   *
   * The review closes itself and the page raises a toast. Optional: a host without a toast
   * simply keeps the expired card, which is what every other expiry shows anyway.
   */
  onSwapQuoteGaveUp?: () => void;
  /**
   * Opens the app's Connect Wallet dialog, for a swap review with no wallet to reconnect to.
   * The review closes itself first. Optional: without it that state keeps a greyed Swap.
   *
   * The host calls `onConnected` once the dialog has closed WITH that wallet connected, and the
   * rail then reopens the same suggestion — the reader left to connect a wallet, not to start
   * over. A host that never calls it simply leaves them on the page, as before.
   */
  onConnectWallet?: (onConnected?: () => void) => void;
  /**
   * REVIEW SURFACES ONLY (the swap walkthrough). `autoOpenId` opens that suggestion's review as
   * soon as the rail has it, once; `trimPreset` opens a multi-token Trim at a given step. The
   * app sets neither.
   */
  autoOpenId?: string;
  trimPreset?: TrimFlowPreset;
  /** Demo Mode — forwarded to the review so the confirm step is reviewable without a wallet. */
  demo?: boolean;
  /** Demo Mode only — forwarded to the review. See SwapExecutionSection. */
  demoOutcome?: DemoExecutionOutcome | null;
  /** Reads the wallet again (Refresh in the plan review). The test page passes its own. */
  refreshWallet?: () => void;
}

/**
 * Everything an open review reads, captured at the moment Review was pressed.
 *
 * The rail re-derives whenever prices or balances refresh, and a swap's amount is computed from
 * a price — so reading the live rail meant the amount under an open review could change by a
 * lamport, which changes the request, which re-ran the route comparison and could name a
 * different route while someone was reading it. In the confirm step it restarted the plan.
 *
 * A review is a decision about one specific proposal. It is frozen when it opens; closing and
 * reopening is how to see a newer one. Nothing that protects the user depends on it being
 * live: the plan is quoted, verified and simulated against the chain when Swap is pressed.
 */
interface OpenedReview {
  id: string;
  card: SuggestionCardState;
  details?: SuggestionReviewDetails;
  contributionReview?: RailSuggestions["contributionReviewById"][string];
  stableYieldReview?: RailSuggestions["stableYieldReviewById"][string];
  swapAction?: SwapActionReadiness;
  swapQuoteFetcher?: SwapQuoteFetcher;
  /** A Rebalance only: the wallet read this review was opened from, and when it was opened (`openedAtMs`, this computer's clock: sentAfterOpening). */
  rebalanceFrom?: RebalanceWalletRead & { openedAtMs?: number };
  /** The in-app Kamino deposit review, when this card carries one. */
  lendReview?: RailLendReview;
  /** The in-app native stake this card's review ends in, when it carries one. */
  stakeAction?: RailStakeAction;
  /** The Burn review (tokens we do not count), when this card carries one. */
  burnReview?: BurnReview;
  /**
   * The consolidated DCA review, when this card carries one — as it was when Review was pressed. UNLIKE the rest
   * of this snapshot it is only the fallback: the open DCA review is drawn from the rail as it is NOW, because its
   * whole job is to show which parts are done and whether the contribution can still go ahead.
   */
  dcaReview?: DcaReview;
  /** The PAXG sale's card only: the wallet read it was opened from; `paxgRaw` absent when a part of that read was missing. */
  goldSaleFrom?: { readAtMs: number; paxgRaw?: string; openedAtMs?: number };
  /** The "Buy PAXG" card only: the wallet read it was opened from. */
  goldTopUpFrom?: NonNullable<RailSuggestions["goldTopUpWallet"]> & { openedAtMs?: number };
}

/** Cards with no review of their own: their button is "Review Goal" and opens the Goal page. */
const GOAL_PAGE_CARD_TYPES: ReadonlySet<string> = new Set(["on_track_goal_check", "on_track_expense_benchmark", GOLD_ADD_CONTRIBUTION_SUGGESTION_ID]);

/** A sent PAXG sale the follow-up reads did not settle (a read failed): the wallet is read again this often. */
const SALE_READ_AGAIN_MS = 60_000;

/** The one asset's own review or editor, opened from the consolidated DCA review. Closing it returns there. */
type PurchaseStep = { kind: "sol" | "paxg"; walletPaxgRaw?: string; /** PAXG: the period's record as it was when this opened. */ goldRecord?: ContributionPeriodRecord | null; review: RailSuggestions["contributionReviewById"][string]; swapAction: SwapActionReadiness; swapQuoteFetcher?: SwapQuoteFetcher; walletUsdcRaw: string | null; periodScope: string | null };
type DcaStep = PurchaseStep | { kind: "manual"; chain: ManualAssetChain };

/**
 * Which portfolio read a suggestion's swap was derived from. Every leg carries the time of the
 * read it was built on (`generatedAt`), which changes when the wallet is read again and not when
 * a price ticks — so "same stamp" means "still the data from before the swap". A suggestion
 * with no swap has no stamp; none is ever acted on this way.
 */
export function portfolioStampOf(swapAction: SwapActionReadiness | undefined): string {
  return swapAction?.status === "ready" ? swapAction.legs.map((l) => l.generatedAt).join("|") : "";
}

/**
 * The portfolio read a card's ACTION was derived from — its swap, or its Kamino deposit. A deposit
 * review carries the time of the read it was built on, exactly as a swap's legs do.
 */
export function actionStampOf(swapAction: SwapActionReadiness | undefined, lendReview: RailLendReview | undefined, stakeAction?: RailStakeAction): string {
  return portfolioStampOf(swapAction) || (lendReview?.generatedAt ?? stakeAction?.generatedAt ?? "");
}

/** Try Again gives up after this long without a finished read on the rail (2026-12-17; a slow read takes ~30 s). */
const READ_RETRY_GIVE_UP_MS = 60_000;

export default function RealWalletSuggestionsRail({ rail, railLabel, onNavigate, onSwapQuoteGaveUp, onConnectWallet, autoOpenId, trimPreset, demo, demoOutcome, refreshWallet = requestWalletPortfolioRefresh }: Props) {
  // The open review, as a snapshot (see OpenedReview). Read-only — opening the modal never
  // transacts, signs, or hands off to a protocol.
  const [opened, setOpened] = useState<OpenedReview | null>(null);
  // True while the wallet data on screen is the last successful read because the latest refresh failed.
  const keptReadShown = useKeptReadShown();
  // The card whose Review button is busy fetching its route. One at a time.
  const [pendingId, setPendingId] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  // AFTER A SWAP, THE SUGGESTION IS OUT OF DATE. `swapProgress` is what the open review's swap
  // has reached; `acted` is the suggestions whose swap landed, each with the stamp of the
  // portfolio read it was made from (see `portfolioStampOf`).
  const swapProgressRef = useRef<SwapProgress | null>(null);
  const [acted, setActed] = useState<Record<string, string>>({});
  // THE CONSOLIDATED DCA REVIEW. `dcaStep` is the one asset's own review or editor opened from it; `dcaDoneAhead`
  // the parts shown as done before the next wallet read confirms them (an in-app SOL purchase that just landed).
  const [dcaStep, setDcaStep] = useState<DcaStep | null>(null);
  // Snackbars of the rail's own (today: "Suggestion dismissed for 1 day"), drawn whatever the rail shows.
  const [toasts, setToasts] = useState<ToastData[]>([]);
  // A Kamino Deposit / Withdraw opened from Review Yield Positions' More menu, and whether it sent a transaction.
  const [positionLend, setPositionLend] = useState<LendReviewModelData | null>(null);
  const positionLendSentRef = useRef(false);
  const [dcaBusy, setDcaBusy] = useState<ContributionLegTargetId | null>(null);
  const [dcaDoneAhead, setDcaDoneAhead] = useState<ContributionLegTargetId[]>([]);
  /** A purchase or entry step was opened from this plan review: coming back, the review does not fade in again. */
  const dcaStepSeenRef = useRef(false);
  /** The part that just became "Allocated", or whose purchase just failed, in this open review: its icon is animated, once. */
  const [dcaJustEnded, setDcaJustEnded] = useState<ContributionLegTargetId | null>(null);
  const lastDcaReviewRef = useRef<DcaReview | null>(null);
  /** The last finished read had no prices, and the open review was put on hold for that. */
  const dcaPricesHoldRef = useRef<"prices" | "usdc" | null>(null);
  const manualAmounts = useManualAmounts();
  const close = () => {
    // An occasional contribution has no next date: once its FINISHED review is closed, the next one may open at once
    // (otherwise it opens by itself a minute later).
    const closing = lastDcaReviewRef.current;
    if (opened?.dcaReview && closing?.occasional && withDcaPartsDone(closing, dcaDoneAhead).completed) requestOccasionalContribution(rail?.dcaPeriodScope);
    // …or, with no amount in the goal, once the wallet shows new USDC: some may have arrived meanwhile.
    const lookForUsdc = opened?.dcaReview != null && closing?.nextNeedsUsdc === true && withDcaPartsDone(closing, dcaDoneAhead).completed;
    const progress = swapProgressRef.current;
    swapProgressRef.current = null;
    if (pendingRef.current === DCA_SOL_ACTION_ID || pendingRef.current === DCA_GOLD_ACTION_ID) pendingRef.current = null;
    setDcaStep(null);
    setDcaBusy(null);
    setDcaDoneAhead([]);
    dcaStepSeenRef.current = false;
    setDcaJustEnded(null);
    setGoldNotOpened(null);
    lastDcaReviewRef.current = null;
    dcaPricesHoldRef.current = null;
    setPositionLend(null);
    setReadRetry(null);
    stopReadRetryTimer();
    if (opened != null && progress != null) {
      // The swap landed: the card it came from goes at once, not when the next read arrives —
      // closing "Swap Completed" onto the same suggestion asked for the swap a second time.
      if (progress === "landed") {
        const stamp = actionStampOf(opened.swapAction, opened.lendReview, opened.stakeAction);
        setActed((prev) => ({ ...prev, [opened.id]: stamp }));
      }
      // And the wallet is read again, the way Refresh dashboard does — for a swap that landed and
      // for one that was sent and not yet confirmed, which may have landed since.
      requestWalletPortfolioRefresh();
    } else if (lookForUsdc || (opened?.goldTopUpFrom && Date.now() - opened.goldTopUpFrom.readAtMs > 30_000)) {
      // "Buy PAXG" closed with nothing sent, from an older read: the server may have refused it because PAXG was bought on
      // another device. Read again, or the card would open the same refused purchase.
      requestWalletPortfolioRefresh();
    }
    setOpened(null);
  };
  // TRY AGAIN (2026-12-17): a Safety Buffer review whose vault amount could not be read reads the wallet again. While it
  // reads, the review stays as it is with its button spinning. The answer is the RAIL, not the read: once the rail has
  // been rebuilt while loading ("reading") and then again from the finished read, the effect below opens the suggestion
  // again from it — the in-app withdrawal if the amount came back, the same review marked "failed" (Kamino beside Try
  // Again) if not. (The read finishing is not enough: the page lifts the rebuilt rail a render later — review 2026-12-17.)
  const [readRetry, setReadRetry] = useState<{ id: string; phase: "checking" | "reading" | "failed" } | null>(null);
  const readRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopReadRetryTimer = () => { if (readRetryTimer.current) { clearTimeout(readRetryTimer.current); readRetryTimer.current = null; } };
  useEffect(() => stopReadRetryTimer, []);
  const onRetryRead = () => {
    if (opened == null || readRetry?.phase === "checking" || readRetry?.phase === "reading") return;
    const id = opened.id;
    setReadRetry({ id, phase: "checking" });
    stopReadRetryTimer();
    // A read that never shows on the rail (or never finishes) still ends: "failed", with Kamino beside Try Again.
    readRetryTimer.current = setTimeout(() => {
      readRetryTimer.current = null;
      setReadRetry((r) => (r?.id === id && r.phase !== "failed" ? { id, phase: "failed" } : r));
    }, READ_RETRY_GIVE_UP_MS);
    requestWalletPortfolioRefresh();
  };
  const saleScope = rail?.goldSaleScope;
  const saleSentAtRef = useRef<number | null>(null);
  const topUpKey = goldTopUpKey(rail?.goldTopUpScope);
  const topUpSentAtRef = useRef<number | null>(null);
  const rebalanceScope = rail?.rebalanceScope;
  const rebalanceSignatureRef = useRef<string | null>(null);
  const onSwapProgress = (progress: SwapProgress) => {
    if (swapProgressRef.current !== "landed") swapProgressRef.current = progress;
    if (progress === "failed" && opened?.id === GOLD_SALE_SUGGESTION_ID) clearGoldSaleSent(saleScope, saleSentAtRef.current ?? undefined);
    if (progress === "failed" && opened?.id === GOLD_TOP_UP_SUGGESTION_ID && topUpSentAtRef.current != null) clearGoldSaleSent(topUpKey, topUpSentAtRef.current);
    if (!rebalanceInput(opened?.swapAction)) return;
    // Heard here first: the Rebalance landed, or nothing moved and it may be made again at once. (useRebalanceWatch asks too.)
    if (progress === "landed") markRebalanceLanded(rebalanceScope, rebalanceSignatureRef.current, lastWalletRead()?.readAtMs ?? 0, Date.now());
    if (progress === "failed") clearRebalanceSent(rebalanceScope, rebalanceSignatureRef.current);
  };
  // The suggestion whose review left for the Connect Wallet dialog. Set when the host reports a
  // wallet connected; the effect further down reopens it from the rail's CURRENT data.
  const [resumeId, setResumeId] = useState<string | null>(null);

  // Step 14Z — the CURRENT SOL staking comparison presentation, fetched once at this shared
  // level from the same-origin runtime artifact (no external provider calls). Demo and Real
  // Wallet consume the SAME presentation object. It never changes selectedProtocolId.
  const { presentation: stakingPresentation } = useSolStakingSelectorPresentation();
  const { dismiss } = useDismissedSuggestions();

  // Read-only "Review": open the details modal when the engine produced details
  // for this suggestion (all Step 10A suggestions do).
  const onReviewSuggestion = (card: SuggestionCardState) => {
    if (GOAL_PAGE_CARD_TYPES.has(card.type)) { onNavigate?.("goal"); return; }
    if (card.id === GOLD_TOP_UP_SUGGESTION_ID && topUpWaits) return;
    if (!rail || pendingRef.current != null || (card.id === GOLD_SALE_SUGGESTION_ID && saleOnItsWay) || (rebalanceOnItsWay && isRebalance(card.id))) return;
    // RWA off, the PAXG sale beside the Rebalance card (2026-12-30): one at a time.
    if (besideBusyIds.includes(card.id)) return;
    // Step 15H / 16H-D — open for engine-detail, plan-backed contribution, OR Stable Yield suggestions.
    const details = rail.reviewDetailsById[card.id];
    const contributionReview = rail.contributionReviewById[card.id];
    const stableYieldReview = rail.stableYieldReviewById[card.id];
    const lendReview = rail.lendReviewById?.[card.id];
    const burnReview = rail.burnReviewById?.[card.id];
    // The DCA card opens the consolidated review: a row and an action per asset. Nothing is fetched to open it.
    const dcaReview = rail.dcaReviewById?.[card.id];
    if (dcaReview) {
      setOpened({ id: card.id, card, dcaReview });
      return;
    }
    if (!details && !contributionReview && !stableYieldReview && !lendReview && !burnReview) return;
    const snapshot: OpenedReview = {
      id: card.id,
      card,
      details,
      contributionReview,
      stableYieldReview,
      swapAction: rail.swapActionById?.[card.id],
      swapQuoteFetcher: rail.swapQuoteFetcher,
      lendReview,
      stakeAction: rail.stakeActionById?.[card.id],
      burnReview,
      ...(card.id === GOLD_SALE_SUGGESTION_ID ? { goldSaleFrom: rail.goldSaleWallet ?? saleRead() ?? { readAtMs: Date.now() } } : {}),
      ...(card.id === GOLD_TOP_UP_SUGGESTION_ID ? { goldTopUpFrom: rail.goldTopUpWallet } : {}),
      ...(isBesideRebalance(card.id) ? { rebalanceFrom: rail.rebalanceWallet ?? lastWalletRead() ?? { readAtMs: 0 } } : {}),
    };
    // TWO TABS (2026-12-30): when this review was opened, by this computer's clock, the one every tab of this browser shares. A
    // swap sent after that, from any tab, was not known to it, whatever the stamp of the read it was opened from (sentAfterOpening).
    const openedAtMs = Date.now();
    if (snapshot.goldSaleFrom) snapshot.goldSaleFrom = { ...snapshot.goldSaleFrom, openedAtMs };
    if (snapshot.goldTopUpFrom) snapshot.goldTopUpFrom = { ...snapshot.goldTopUpFrom, openedAtMs };
    if (snapshot.rebalanceFrom) snapshot.rebalanceFrom = { ...snapshot.rebalanceFrom, openedAtMs };

    // THE REVIEW OPENS WITH ITS ROUTE ALREADY CHOSEN. A suggestion that carries a swap fetches
    // its route comparison first, with the card's Review button busy, and opens once that has
    // answered — so the first thing shown is the selected route and the Swap button, not a
    // loading state that turns into them. Anything without a swap opens at once, as before.
    const showsRoute = !stableYieldReview && snapshot.swapAction?.status === "ready" && !details?.hideSwapRoute;
    const legs = showsRoute && snapshot.swapAction?.status === "ready" ? snapshot.swapAction.legs : [];
    if (legs.length === 0) {
      setOpened(snapshot);
      return;
    }
    pendingRef.current = card.id;
    setPendingId(card.id);
    void prefetchSwapQuoteComparison(legs, { fetcher: snapshot.swapQuoteFetcher }).then(() => {
      if (pendingRef.current !== card.id) return;
      pendingRef.current = null;
      setPendingId(null);
      // "Buy PAXG", and our quote server has just refused the purchase (goldPurchaseRefused.ts, 2026-12-30): the card is
      // leaving the rail, so no review opens on it.
      if (card.id === GOLD_TOP_UP_SUGGESTION_ID && isGoldPurchaseRefused()) return;
      setOpened(snapshot);
    });
  };

  // BACK FROM CONNECT WALLET. Reopened through the same path as pressing Review — a fresh
  // snapshot and a fresh route — never by restoring the old one: what was on screen before was
  // drawn before the wallet was connected. If the rail is reloading it waits; if the suggestion
  // is no longer there, nothing opens.
  useEffect(() => {
    if (resumeId == null) return;
    if (opened != null || pendingRef.current != null) { setResumeId(null); return; }
    if (!rail || rail.loading || !rail.available) return;
    const card = rail.cards.find((c) => c.id === resumeId);
    setResumeId(null);
    if (card) onReviewSuggestion(card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId, rail]);
  // Try Again: follow the rail through the new read — loading, then finished — and open the suggestion again from it.
  useEffect(() => {
    if (readRetry == null || readRetry.phase === "failed" || !rail) return;
    if (opened?.id !== readRetry.id) { stopReadRetryTimer(); setReadRetry(null); return; }
    if (rail.loading) { if (readRetry.phase === "checking") setReadRetry({ id: readRetry.id, phase: "reading" }); return; }
    if (readRetry.phase === "checking") return; // the rail has not started showing the new read yet
    stopReadRetryTimer();
    // The read failed with nothing kept to show: the review stays, and says it still could not read it.
    if (!rail.available) { setReadRetry({ id: readRetry.id, phase: "failed" }); return; }
    const card = rail.cards.find((c) => c.id === readRetry.id);
    if (!card) { setReadRetry(null); close(); return; } // the suggestion is gone (the buffer is full now, say)
    const stillUnread = rail.reviewDetailsById[card.id]?.amountUnreadable === true && rail.lendReviewById?.[card.id] == null;
    setReadRetry(stillUnread ? { id: card.id, phase: "failed" } : null);
    onReviewSuggestion(card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readRetry, rail]);
  // A review surface asking for one suggestion to be open on arrival — through the same path as
  // pressing Review, once.
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (autoOpenId == null || autoOpenedRef.current || !rail || !rail.available) return;
    const card = rail.cards.find((c) => c.id === autoOpenId);
    if (!card) return;
    autoOpenedRef.current = true;
    onReviewSuggestion(card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenId, rail]);
  // A rail that never comes back must not reopen a review minutes later, out of nowhere.
  useEffect(() => {
    if (resumeId == null) return;
    const timer = setTimeout(() => setResumeId(null), RESUME_AFTER_CONNECT_CAP_MS);
    return () => clearTimeout(timer);
  }, [resumeId]);
  // SKIP REMAINING / DISCARD PLAN (occasional contributions): the rail ends the contribution on its next derivation.
  // THE REVIEW STAYS OPEN (Ashot, 2026-12-08): with an amount in the goal a fresh contribution takes its place, from
  // $0 — so nothing shown "done ahead" may carry over to it. With no amount there is none to show until more USDC
  // arrives: the review closes and a snackbar says what happened (owner, 2026-12-29).
  const onCancelInvestment = () => {
    if (!rail) return;
    const closedText = rail.dcaPeriodScope ? shownDcaReview?.cancel?.closedText : undefined;
    if (closedText) close();
    requestOccasionalCancel(rail.dcaPeriodScope);
    setDcaDoneAhead([]);
    if (closedText) requestWalletPortfolioRefresh();
    if (closedText) setToasts((t) => [...t, { id: Date.now(), message: closedText, variant: "success" }]);
  };
  const leaveToConnectWallet = onConnectWallet
    ? () => {
        const id = opened?.id ?? null;
        close();
        onConnectWallet(id != null ? () => setResumeId(id) : undefined);
      }
    : undefined;

  /** The PAXG purchase was not opened, or not sent: why, in one line. */
  // "changed": said in the plan itself, on the PAXG row, by what happened (owner, 2026-12-29: no snackbar); the wallet is read
  // again, so the charts and suggestions show it too. "unchecked": nobody knows, and nothing in the plan changed.
  const [goldNotOpened, setGoldNotOpened] = useState<GoldNotOpenedWhy | null>(null);
  const sayGoldNotOpened = (answer: "changed" | "unchecked", step: PurchaseStep, periodId: string | null | undefined) => {
    if (answer === "unchecked") { setToasts((t) => [...t, { id: Date.now(), message: GOLD_PURCHASE_NOT_CHECKED_TEXT, variant: "info" }]); return; }
    const why = goldNotOpenedWhy(step.periodScope, periodId);
    setGoldNotOpened(why);
    if (why === "bought") setDcaJustEnded("paxg");
    refreshWallet();
  };
  // This rail's own reviews stay up through a wallet read; a dialog of another card on the page may not, so that one is waited for.
  const ownReviewOpenRef = useRef(false);
  ownReviewOpenRef.current = opened != null;
  const mayReadWallet = useCallback(() => ownReviewOpenRef.current || document.querySelector('[aria-modal="true"]') == null, []);
  useGoldSwapFollowUp(rail?.dcaPeriodScope, requestWalletPortfolioRefresh, mayReadWallet);
  // The SOL purchase has its own reads, by its own time: both may stand at once.
  useSolSwapFollowUp(rail?.dcaPeriodScope, requestWalletPortfolioRefresh, mayReadWallet);
  // Every PAXG purchase is also followed by its signature, its review open or closed. `goldTopUpScope`: the same wallet, and there
  // while the wallet is being read too, when `dcaPeriodScope` is not.
  useGoldPurchaseWatch(rail?.goldTopUpScope ?? rail?.dcaPeriodScope, requestWalletPortfolioRefresh, mayReadWallet, useContext(SwapExecutionSeamContext)?.confirmationFetcher);
  /**
   * A PAXG SALE ON ITS WAY (goldSaleSent). Until the wallet shows how it ended, its card stays and its Review button spins: the
   * same sale cannot be made a second time. Kept when the wallet answers, whether or not the review is still open by then.
   */
  const saleSent = useGoldSaleSent(saleScope);
  const saleAsked = useGoldWalletBeingAsked(saleScope);
  // The last wallet read that said how much PAXG there is: while the next one runs, it is still what is known.
  const saleReadRef = useRef<{ scope: string | undefined; read: NonNullable<RailSuggestions["goldSaleWallet"]> } | null>(null);
  if (rail?.goldSaleWallet) saleReadRef.current = { scope: saleScope, read: rail.goldSaleWallet };
  const saleRead = () => (saleReadRef.current?.scope === saleScope ? saleReadRef.current?.read : undefined);
  const saleUnsettled = goldSaleUnsettled(saleSent, saleRead(), Date.now());
  // …nor while the wallet still holds a PAXG purchase: with RWA switched off meanwhile, both would move the same PAXG.
  const goldBuyHeld = useGoldWalletBeingAsked(goldPurchaseKey(saleScope));
  /**
   * THE ONE-OFF PAXG PURCHASE ("Buy PAXG", 2026-12-28) ON ITS WAY, remembered the same way: it has no monthly record. Until the
   * wallet shows how it ended its card's button spins and says so on hover; neither the plan nor a sale moves PAXG meanwhile.
   */
  const topUpSent = useGoldSaleSent(topUpKey);
  const topUpReadRef = useRef<{ key: string | null; read: NonNullable<RailSuggestions["goldTopUpWallet"]> } | null>(null);
  if (rail?.goldTopUpWallet) topUpReadRef.current = { key: topUpKey, read: rail.goldTopUpWallet };
  const topUpRead = () => (topUpReadRef.current?.key === topUpKey ? topUpReadRef.current?.read : undefined);
  const topUpUnsettled = goldTopUpUnsettled(topUpSent, topUpRead(), Date.now());
  // How it ended is written down once it is seen, before the money moves on.
  const topUpEnded = goldTopUpEnded(topUpSent, topUpRead(), Date.now()), topUpSentAtMs = topUpSent?.sentAtMs;
  useEffect(() => {
    const kept = topUpEnded ? getGoldSaleSent(topUpKey) : null;
    if (kept && kept.sentAtMs === topUpSentAtMs) markGoldSaleSent(topUpKey, { ...kept, settled: true });
  }, [topUpEnded, topUpKey, topUpSentAtMs]);
  const saleOnItsWay = saleAsked || saleUnsettled || goldBuyHeld || topUpUnsettled;
  const topUpAsked = useGoldWalletBeingAsked(goldPurchaseKey(rail?.goldTopUpScope));
  const topUpWaits = saleOnItsWay || topUpAsked;
  useWalletReadsAfterSend(topUpUnsettled ? topUpSent?.sentAtMs ?? null : null, requestWalletPortfolioRefresh, mayReadWallet, SALE_READ_AGAIN_MS);
  useWalletReadsAfterSend(saleUnsettled ? saleSent?.sentAtMs ?? null : null, requestWalletPortfolioRefresh, mayReadWallet, SALE_READ_AGAIN_MS);
  const openedRef = useRef<OpenedReview | null>(null);
  openedRef.current = opened;
  useEffect(() => () => { openedRef.current = null; }, []);
  const aroundSaleWallet = (sale: OpenedReview): AroundWallet => async (_plan, ask) => {
    const from = sale.goldSaleFrom ?? { readAtMs: 0 };
    // Sold already, or being sold, by another review than this one: the wallet is not asked again.
    // Beside the Rebalance card (2026-12-30): not while that swap is being made, or is not yet seen to have ended.
    if (beside && (walletBeingAsked(rebalanceKey(rebalanceScope)) || rebalanceRefused(getRebalanceSent(rebalanceScope), from, lastWalletRead(), Date.now()))) { close(); return { kind: "failed", detail: "already_sold" }; }
    if (goldWalletBeingAsked(saleScope, sale) || goldSaleRefused(getGoldSaleSent(saleScope), from, saleRead(), Date.now())) { close(); return { kind: "failed", detail: "already_sold" }; }
    const answered = goldWalletAsked(saleScope, sale);
    try {
      const outcome = await ask();
      if (outcome.kind === "submitted") {
        const amountRaw = sale.swapAction?.status === "ready" ? sale.swapAction.legs[0]?.inputAmountRaw : undefined;
        // Kept with the newest wallet read known now: reviews are told apart by their read's stamp, never by this clock (goldSaleSentFrom).
        saleSentAtRef.current = Date.now();
        if (amountRaw) markGoldSaleSent(saleScope, goldSaleSentFrom(amountRaw, from, saleRead(), saleSentAtRef.current, sentOnReadClock(saleScope, saleSentAtRef.current)));
        // Its USDC is not new money for the plan (saleUsdc.ts): the USDC before it, and about how much it brings, are kept.
        noteSaleUsdc(saleScope, saleUsdcFrom({ sentAtMs: saleSentAtRef.current, read: lastWalletRead(), paxgRawBefore: saleRead()?.paxgRaw ?? from.paxgRaw, paxgAmountRaw: amountRaw, expectedUsd: sale.swapAction?.status === "ready" ? sale.swapAction.legs[0]?.inputAmountUsd : null }));
        if (openedRef.current !== sale && mayReadWallet()) requestWalletPortfolioRefresh();
      }
      return outcome;
    } finally { answered(); }
  };
  /** Approve on the one-off PAXG purchase: never a second one, and what the wallet sent is kept whether or not the review is still open. */
  const aroundTopUpWallet = (buy: OpenedReview): AroundWallet => async (plan, ask) => {
    const from = buy.goldTopUpFrom, held = goldPurchaseKey(rail?.goldTopUpScope), leg = buy.swapAction?.status === "ready" ? buy.swapAction.legs[0] : undefined;
    if (from == null || leg == null || goldWalletBeingAsked(held, buy) || goldWalletBeingAsked(saleScope) || goldTopUpRefused(getGoldSaleSent(topUpKey), from, topUpRead(), Date.now())) { close(); return { kind: "failed", detail: "already_bought" }; }
    const answered = goldWalletAsked(held, buy);
    try {
      const outcome = await ask();
      if (outcome.kind === "submitted") {
        topUpSentAtRef.current = Date.now();
        // Kept with the newest wallet read known now, as the sale is: reads are told apart by their own stamp (goldTopUpSentFrom).
        markGoldSaleSent(topUpKey, goldTopUpSentFrom(leg.inputAmountRaw, from, topUpRead(), topUpSentAtRef.current, sentOnReadClock(rail?.goldTopUpScope, topUpSentAtRef.current)));
        noteGoldTopUpSent(rail?.goldTopUpScope, { signature: outcome.signature, lastValidBlockHeight: plan.lastValidBlockHeight }, topUpSentAtRef.current);
        if (openedRef.current !== buy && mayReadWallet()) requestWalletPortfolioRefresh();
      }
      return outcome;
    } finally { answered(); }
  };
  /**
   * A REBALANCE SWAP ON ITS WAY (rebalanceSent). Until the wallet shows how it ended, its card stays and its Review button
   * spins: the same swap cannot be made a second time. Kept when the wallet answers, whether or not the review is still open.
   */
  const isRebalance = (id: string) => rebalanceInput(rail?.swapActionById?.[id]) != null;
  // The last finished wallet read: while the next one runs, it is still what is known.
  const walletReadRef = useRef<{ scope: string | undefined; read: RebalanceWalletRead } | null>(null);
  if (rail?.rebalanceWallet) walletReadRef.current = { scope: rebalanceScope, read: rail.rebalanceWallet };
  const lastWalletRead = () => (walletReadRef.current?.scope === rebalanceScope ? walletReadRef.current?.read : undefined);
  const rebalanceAsked = useWalletBeingAsked(rebalanceKey(rebalanceScope), lastWalletRead()?.readAtMs, requestWalletPortfolioRefresh, mayReadWallet);
  const swapSeam = useContext(SwapExecutionSeamContext);
  const rebalanceStands = useRebalanceWatch(rebalanceScope, lastWalletRead(), requestWalletPortfolioRefresh, mayReadWallet, swapSeam?.confirmationFetcher);
  const rebalanceOnItsWay = rebalanceAsked || rebalanceStands;
  /**
   * RWA OFF: THE PAXG SALE BESIDE THE REBALANCE CARD (owner, 2026-12-30: "beside"). One at a time: while one is on its way the
   * other's Review button spins and opens nothing, and the wallet read that shows how it ended works the other out again.
   */
  const beside = rail?.goldSaleBesideRebalance === true;
  const besideHeld = besideHolds(beside, saleAsked || saleUnsettled, rebalanceOnItsWay);
  // HELD BY CARD, NOT BY SWAP: the crypto / stablecoin card whose USDC is first withdrawn from Kamino has no ready swap, and its
  // review's button is that withdrawal, of an amount worked out before the sale's USDC arrived.
  const isBesideRebalance = (id: string) => isBesideRebalanceCard(id, isRebalance(id));
  const besideBusyIds = besideHeldIds(besideHeld, (rail?.cards ?? []).map((c) => c.id), isRebalance);
  /** Approve on that card, its swap or its withdrawal: is the PAXG sale being made, not yet seen to have ended, or newer than the read this review was opened from? */
  const saleHoldsRebalance = (from: { readAtMs: number }) => beside && (goldWalletBeingAsked(saleScope) || goldSaleRefused(getGoldSaleSent(saleScope), from, saleRead(), Date.now()));
  /** The withdrawal from Kamino that the card starts with (lendReviewById): stopped before the wallet in the same cases as its swap. */
  const aroundRebalanceWithdrawal = (review: OpenedReview): LendAroundWallet => async (_plan, ask) => {
    if (saleHoldsRebalance(review.rebalanceFrom ?? { readAtMs: 0 })) { close(); return { kind: "failed", detail: "already_swapped" }; }
    return ask();
  };
  const aroundRebalanceWallet = (review: OpenedReview): AroundWallet => async (plan, ask) => {
    const from = review.rebalanceFrom ?? { readAtMs: 0 }, key = rebalanceKey(rebalanceScope);
    // Made already, or being made, by another review than this one: the wallet is not asked again.
    // Beside the PAXG sale (2026-12-30): this card's amounts were worked out before the sale's USDC arrived. Not while the sale
    // is being made or is not yet seen to have ended, nor from a wallet read older than the last sale sent.
    if (saleHoldsRebalance(from)) { close(); return { kind: "failed", detail: "already_swapped" }; }
    if (walletBeingAsked(key, review) || rebalanceRefused(getRebalanceSent(rebalanceScope), from, lastWalletRead(), Date.now())) { close(); return { kind: "failed", detail: "already_swapped" }; }
    const answered = walletAsked(key, review);
    try {
      const outcome = await ask();
      const input = rebalanceInput(review.swapAction);
      if (outcome.kind === "submitted" && input) {
        rebalanceSignatureRef.current = outcome.signature;
        markRebalanceSent(rebalanceScope, rebalanceSentFrom(input, from, { signature: outcome.signature, lastValidBlockHeight: plan.lastValidBlockHeight }, Date.now()));
      }
      return outcome;
    } finally { answered(); }
  };
  // The step on screen NOW, for an answer that arrives after the user has moved on. null once this rail is gone.
  const dcaStepRef = useRef<DcaStep | null>(null);
  dcaStepRef.current = dcaStep;
  if (dcaStep != null) dcaStepSeenRef.current = true;
  useEffect(() => () => { dcaStepRef.current = null; }, []);
  /** The PAXG purchase left the wallet: kept at once, whatever is on screen by then. Told twice, it is kept once. */
  const goldBuyAsked = useGoldWalletBeingAsked(goldPurchaseKey(rail?.dcaPeriodScope));
  // Which review the standing PAXG purchase came from. `shared`: a second one was signed while it stood, so the record holds one
  // time for two purchases, and the failure of either says nothing about the other: then only the wallet settles them.
  const goldSentRef = useRef<{ step: PurchaseStep; sentAtMs: number; shared: boolean } | null>(null);
  const noteGoldSent = (step: PurchaseStep, tx: GoldTx) => {
    const stood = goldSwapAwaitingConfirmation(getContributionPeriodRecord(step.periodScope));
    keepGoldSent(step, tx);
    if (stood) { if (goldSentRef.current) goldSentRef.current.shared = true; return; }
    const attempt = getContributionPeriodRecord(step.periodScope)?.goldSwapAttempt;
    goldSentRef.current = attempt ? { step, sentAtMs: attempt.sentAtMs, shared: false } : null;
  };
  const keepGoldSent = (step: PurchaseStep, tx?: GoldTx) => {
    if (step.walletUsdcRaw == null) return;
    const usd = step.swapAction.status === "ready" ? step.swapAction.legs[0]?.inputAmountUsd ?? undefined : undefined;
    recordGoldSwapSent(step.periodScope, step.goldRecord ?? null, { walletUsdcRaw: step.walletUsdcRaw, walletPaxgRaw: step.walletPaxgRaw ?? "0" }, usd, Date.now(), tx);
  };
  /**
   * APPROVE ON THE PAXG PURCHASE. The server is asked once more before the wallet is, because the review may have been open for
   * a while and PAXG bought on another device meanwhile: not still open, or not known → the wallet is not asked and the review
   * closes. Closed by the user during that question, or the quote too old by then → the wallet is not asked either. What the
   * wallet sent is recorded HERE, not by the review: that may be closed by the time the user has signed.
   */
  const aroundGoldWallet = (step: PurchaseStep): AroundWallet => async (plan, ask) => {
    const answer = await goldPartStillOpen(step.periodScope, step.goldRecord?.periodId);
    if (dcaStepRef.current !== step) return { kind: "declined" };
    if (answer !== "open") {
      closeDcaStep();
      sayGoldNotOpened(answer, step, step.goldRecord?.periodId);
      return { kind: "failed", detail: "not_open_any_more" };
    }
    if (!(Date.parse(plan.expiresAt) > Date.now())) return { kind: "expired" };
    // The wallet still holds this purchase's request from a review that was closed: never two of them.
    if (goldWalletBeingAsked(goldPurchaseKey(step.periodScope), step)) { closeDcaStep(); return { kind: "declined" }; }
    const answered = goldWalletAsked(goldPurchaseKey(step.periodScope), step);
    try {
      const outcome = await ask();
      if (outcome.kind === "submitted") {
        noteGoldSent(step, { signature: outcome.signature, lastValidBlockHeight: plan.lastValidBlockHeight });
        if (dcaStepRef.current !== step && mayReadWallet()) requestWalletPortfolioRefresh();
      }
      return outcome;
    } finally { answered(); }
  };

  /**
   * APPROVE ON THE SOL PURCHASE. What the wallet sent is kept here too, so closing the review before signing loses nothing. And
   * a review opened before that purchase was signed does not buy SOL again: it closes, and the row says how the first one stands.
   * A purchase that ended without moving anything is over at once (solPurchaseSent), its review open or closed, and may be tried again.
   */
  // A SOL purchase the wallet still holds, its review closed: approved later, it would land in a plan that is gone (so the plan
  // cannot be ended meanwhile).
  // Both by the signed-in wallet, there during a wallet read too: the plan's own scope comes only with a finished one, and
  // forgetting the request in between would read the wallet again and again.
  const solBuyAsked = useWalletBeingAsked(solPurchaseKey(rail?.dcaPeriodScope ?? rebalanceScope), lastWalletRead()?.readAtMs, requestWalletPortfolioRefresh, mayReadWallet);
  const solBuyStands = useSolPurchaseWatch(rail?.dcaPeriodScope ?? rebalanceScope, requestWalletPortfolioRefresh, mayReadWallet, swapSeam?.confirmationFetcher);
  // What the review on screen sent: when it hears first how that ended, it says so at once.
  const solSentRef = useRef<{ step: DcaStep; signatures: string[] } | null>(null);
  const noteSolSent = (step: PurchaseStep, tx: { signature: string; lastValidBlockHeight: number | null }) => {
    solSentRef.current = { step, signatures: [...(solSentRef.current?.step === step ? solSentRef.current.signatures : []), tx.signature] };
    if (step.walletUsdcRaw == null) return;
    const usd = step.swapAction.status === "ready" ? step.swapAction.legs[0]?.inputAmountUsd ?? undefined : undefined;
    noteSolPurchaseSent(step.periodScope, tx, { walletUsdcRawBefore: step.walletUsdcRaw, ...(usd != null ? { usd } : {}) }, Date.now());
  };
  const aroundSolWallet = (step: PurchaseStep): AroundWallet => async (plan, ask) => {
    const key = solPurchaseKey(step.periodScope);
    // Bought already, on its way, or the wallet still holds its request from a review that was closed: never two of them.
    if (walletBeingAsked(key, step) || getSolPurchasesSent(step.periodScope).length > 0 || solAlreadyBought(step.periodScope)) { closeDcaStep(); return { kind: "failed", detail: "already_bought" }; }
    const answered = walletAsked(key, step);
    try {
      const outcome = await ask();
      if (outcome.kind === "submitted") {
        noteSolSent(step, { signature: outcome.signature, lastValidBlockHeight: plan.lastValidBlockHeight });
        if (dcaStepRef.current !== step && mayReadWallet()) requestWalletPortfolioRefresh();
      }
      return outcome;
    } finally { answered(); }
  };

  /**
   * ONE ASSET'S ACTION, from the consolidated DCA review. Every one reads the rail AS IT IS NOW, not as it was when
   * Review was pressed — so the SOL purchase is only ever opened from a read on which the Safety Buffer is still
   * fully funded and the wallet's USDC above it still covers the amount (otherwise the rail carries no swap for it).
   * BTC and ETH read nothing about USDC. "Buy USDC on Moonpay" is a link and never reaches here.
   */
  const onDcaLegAction = (leg: DcaReviewLeg) => {
    if (!rail || leg.action == null || leg.action.disabledReason != null || pendingRef.current != null || dcaStep != null || (leg.targetId === "paxg" && (goldBuyAsked || topUpUnsettled))) return;
    setGoldNotOpened(null);
    setDcaJustEnded(null); // coming back from the next step does not play the last one again
    if (leg.targetId === "btc" || leg.targetId === "eth") {
      const chain = leg.targetId;
      // "CONFIRM BTC BUY": the part's amount joins the hand-entered holding, and the part is done — recorded first, so
      // the next derivation already finds it done and measures any later change from the new amount.
      if (leg.action.kind === "confirm_buy" && leg.confirm) {
        const before = Number(manualAmounts[chain] ?? 0);
        const newTotal = String(Number(((Number.isFinite(before) ? before : 0) + Number(leg.confirm.addAmount)).toFixed(8)));
        recordManualBuyConfirmed(rail.dcaPeriodScope, chain, { addAmount: leg.confirm.addAmount, newTotal, valueUsd: leg.confirm.valueUsd });
        setManualAmount(chain, newTotal);
        setDcaJustEnded(chain);
        return;
      }
      // No price to work the amount out: the hand-entry editor.
      if (leg.action.kind === "manual_entry") setDcaStep({ kind: "manual", chain });
      return;
    }
    // THE PAXG PART (RWA target, stage 5). "Skip PAXG" is recorded on this period, so it can close without the purchase; it
    // moves nothing. THE PURCHASE opens the same swap review as SOL's, from its own action: each row only ever opens its own.
    if (leg.targetId === "paxg" && leg.action.kind === "skip") { recordGoldPartSkipped(rail.dcaPeriodScope); return; }
    if (leg.targetId !== "sol" && leg.targetId !== "paxg") return;
    const target = leg.targetId;
    const actionId = target === "sol" ? DCA_SOL_ACTION_ID : DCA_GOLD_ACTION_ID;
    const review = rail.contributionReviewById[actionId];
    const swapAction = rail.swapActionById?.[actionId];
    if (!review || swapAction?.status !== "ready") return;
    // Whose contribution period a landed purchase is recorded on comes with the rail — the rail reads no wallet.
    const step: DcaStep = { kind: target, ...(target === "paxg" ? { walletPaxgRaw: rail.dcaWalletPaxgRaw ?? "0" } : {}), review, swapAction, swapQuoteFetcher: rail.swapQuoteFetcher, walletUsdcRaw: rail.dcaWalletUsdcRaw ?? null, periodScope: rail.dcaPeriodScope ?? null };
    // The button stays busy until Review Swap is actually ready (2026-12-07): the route is fetched first, then the swap
    // review mounts HIDDEN behind this one and is shown — and the button released — only once its step is up.
    pendingRef.current = actionId;
    setDcaBusy(target);
    // PAXG: the server is asked first whether it was bought on another device. If so (or if it cannot say) nothing opens, a
    // short line says why, and the row reads what the record now says.
    const askedPeriodId = getContributionPeriodRecord(step.periodScope)?.periodId;
    const stillOpen = target === "paxg" ? goldPartStillOpen(step.periodScope, askedPeriodId) : Promise.resolve("open" as const);
    void prefetchSwapQuoteComparison(swapAction.legs, { fetcher: step.swapQuoteFetcher }).then(() => stillOpen).then((answer) => {
      if (pendingRef.current !== actionId) return;
      pendingRef.current = null;
      if (answer !== "open") { setDcaBusy(null); sayGoldNotOpened(answer, step, askedPeriodId); return; }
      // Our quote server has just refused the PAXG purchase (goldPurchaseRefused.ts, 2026-12-30): nothing opens. The row is
      // already drawn again from the rail: disabled, with its approved reason, and Skip.
      if (step.kind === "paxg" && isGoldPurchaseRefused()) { setDcaBusy(null); return; }
      setDcaStep(step.kind === "paxg" ? { ...step, goldRecord: getContributionPeriodRecord(step.periodScope) } : step);
    });
  };
  /**
   * THE SOL (OR PAXG) PURCHASE'S PROGRESS, RECORDED AS IT IS REPORTED — not when the review closes, so a reload in the middle of
   * a swap loses nothing. "sent": the swap left the wallet; SOL cannot be bought again until the wallet's balance says
   * how it ended (it may still land, or may have failed). "landed": SOL is done, once, at what the swap spent in USD.
   */
  const onDcaSwapProgress = (progress: SwapProgress) => {
    onSwapProgress(progress);
    if ((dcaStep?.kind !== "sol" && dcaStep?.kind !== "paxg") || dcaStep.walletUsdcRaw == null) return;
    const spentUsd = dcaStep.swapAction.status === "ready" ? dcaStep.swapAction.legs[0]?.inputAmountUsd ?? undefined : undefined;
    if (dcaStep.kind === "paxg") {
      if (progress === "sent") keepGoldSent(dcaStep);
      const sent = goldSentRef.current;
      if (progress === "failed" && sent?.step === dcaStep && !sent.shared) recordGoldSwapFailed(dcaStep.periodScope, sent.sentAtMs);
      if (progress === "landed") {
        recordGoldBoughtInApp(dcaStep.periodScope, dcaStep.goldRecord ?? null, dcaStep.walletUsdcRaw, spentUsd);
        setDcaDoneAhead((prev) => (prev.includes("paxg") ? prev : [...prev, "paxg"]));
        setDcaJustEnded("paxg");
      }
      // BACK TO THE PLAN AT ONCE (owner, 2026-12-29: "no need to show Swap Complete modal"; "Same with F18"): its PAXG row says
      // "Allocated", or that the purchase did not go through. No "Swap Complete" or "Your Swap Failed" page in between.
      if (progress === "failed") setDcaJustEnded("paxg");
      if (progress === "landed" || progress === "failed") closeDcaStep();
      return;
    }
    if (progress === "sent") recordSolSwapSent(dcaStep.periodScope, dcaStep.walletUsdcRaw, spentUsd);
    // The chain said that nothing moved: this review's own purchase is over at once, SOL can be bought again, and the row says so.
    // (Before, the row read "Pending" for up to 3 minutes.)
    if (progress === "failed" && solSentRef.current?.step === dcaStep) solSentRef.current.signatures.forEach((s) => endSolPurchase(dcaStep.periodScope, s, "over"));
    // LANDED: MEASURED FROM THE RECORD'S OWN BALANCE FOR THIS PURCHASE (2026-12-30, solPurchaseSent): that one has moved if a PAXG
    // sale's USDC was set apart since the sending, and this review's copy has not. The line below then changes nothing; it
    // stands for a purchase that is not followed, with the review's copy.
    if (progress === "landed" && solSentRef.current?.step === dcaStep) solSentRef.current.signatures.forEach((s) => recordSolPurchaseLanded(dcaStep.periodScope, s));
    if (progress === "landed") {
      recordSolBoughtInApp(dcaStep.periodScope, dcaStep.walletUsdcRaw, spentUsd);
      setDcaDoneAhead((prev) => (prev.includes("sol") ? prev : [...prev, "sol"]));
      setDcaJustEnded("sol");
      // No longer followed either: else the plan would hold "Skip Remaining" / "Discard Plan" back until the next poll (~4 s).
      if (solSentRef.current?.step === dcaStep) solSentRef.current.signatures.forEach((s) => endSolPurchase(dcaStep.periodScope, s, "landed"));
    }
    // Back to the plan at once, as for PAXG (owner, 2026-12-29: "yes, do the same for SOL, with the immediate failure mark").
    if (progress === "failed") setDcaJustEnded("sol");
    if (progress === "landed" || progress === "failed") closeDcaStep();
  };
  /** Back to the consolidated review. After a swap that was sent — landed or not — the wallet is read again. */
  const closeDcaStep = () => {
    const progress = swapProgressRef.current;
    swapProgressRef.current = null;
    if ((dcaStep?.kind === "sol" || dcaStep?.kind === "paxg") && progress != null) requestWalletPortfolioRefresh();
    setDcaStep(null);
    setDcaBusy(null);
  };
  /** CANCEL a confirmed BTC / ETH buy: the amount it added comes off the holding, and the part is to do again. */
  const onDcaLegUndo = (leg: DcaReviewLeg) => {
    if (!rail || !leg.undo) return;
    setGoldNotOpened(null);
    // A skipped PAXG part (2026-12-28): nothing was bought, so only the record changes.
    if (leg.targetId === "paxg") { recordGoldPartUnskipped(rail.dcaPeriodScope); return; }
    if (leg.targetId !== "btc" && leg.targetId !== "eth") return;
    const chain = leg.targetId;
    const left = Number(((Number(manualAmounts[chain] ?? 0) || 0) - Number(leg.undo.addAmount)).toFixed(8));
    const restored = left > 0 ? String(left) : null;
    recordManualBuyCancelled(rail.dcaPeriodScope, chain, restored);
    if (restored) setManualAmount(chain, restored); else clearManualAmount(chain);
    setDcaDoneAhead((prev) => prev.filter((id) => id !== chain));
  };
  /** The existing manual-asset editor's answer, handled exactly as External Holdings handles it. */
  const confirmDcaManualAmount = (amount: string) => {
    if (dcaStep?.kind !== "manual") return;
    if (isClearingAmount(amount)) clearManualAmount(dcaStep.chain);
    else setManualAmount(dcaStep.chain, amount);
    setDcaStep(null);
  };
  // The DCA review on screen: the rail's CURRENT one; while the rail reloads, the last one seen; and if the rail has
  // settled without one (the card is gone and nothing says the period is finished), the last one, on hold.
  const liveDcaReview = opened?.dcaReview ? rail?.dcaReviewById?.[opened.id] : undefined;
  if (liveDcaReview) lastDcaReviewRef.current = liveDcaReview;
  const dcaReviewBase = opened?.dcaReview ? liveDcaReview ?? lastDcaReviewRef.current ?? opened.dcaReview : null;
  const dcaReviewGone = opened?.dcaReview != null && liveDcaReview == null && rail != null && !rail.loading;
  const dcaReviewDone = dcaReviewBase ? withDcaPartsDone(dcaReviewBase, dcaDoneAhead) : null;
  // PRICES DID NOT LOAD (2026-12-28): the review says so and offers Refresh. While the wallet is read again it stays on hold.
  if (rail != null && !rail.loading) dcaPricesHoldRef.current = opened?.dcaReview == null ? null : dcaReviewGone ? (rail.pricesMissing === true ? "prices" : null) : liveDcaReview?.paused?.refresh !== true ? null : liveDcaReview.paused.description === DCA_PAUSED_USDC.description ? "usdc" : "prices";
  const dcaHold = dcaPricesHoldRef.current ?? (dcaReviewGone ? "other" as const : null);
  const heldDcaReview = dcaReviewDone && dcaHold ? withDcaReviewPaused(dcaReviewDone, dcaHold) : dcaReviewDone;
  const shownDcaReview = heldDcaReview && goldNotOpened && !heldDcaReview.paused ? withGoldNotOpened(heldDcaReview, goldNotOpened) : heldDcaReview;

  const toastHost = toasts.length > 0
    ? <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    : null;

  const selectedCard = opened?.card;
  // Inject the current comparison into the SOL staking suggestion's modal details (read-only).
  const isStakingSelected = selectedCard != null && (selectedCard.type === "stake_idle_sol" || selectedCard.category === "staked_assets");
  // NEVER on the native-staking review — whether it ends in the in-app stake or, with no live rate, in
  // the hand-off to Jupiter: that comparison ranks liquid-staking tokens, and the suggestion here is
  // native staking. (Without this, the no-rate review showed "Current comparison — More market data is
  // needed"; removed at Ashot's request, 2026-12-01.)
  const nativeStakingReview = selectedCard?.id === STAKING_SUGGESTION_ID && isNativeStakingExecutionSuggestionEnabled();
  const detailsForModal = opened?.details && isStakingSelected && stakingPresentation && opened.stakeAction == null && !nativeStakingReview
    ? { ...opened.details, selectorPresentation: stakingPresentation }
    : opened?.details;
  // Acknowledge an OBSERVATION from its own modal. Only observation cards carry a
  // dismissal signature, so every other family renders no Dismiss control at all.
  const onDismissSelected = selectedCard?.dismissalSignature
    ? (untilMs: number | null, duration: DismissDuration) => {
        // For how long (2026-12-07): until the chosen moment, or — Forever — until the situation changes.
        dismiss(selectedCard.dismissalSignature as string, untilMs);
        close();
        // …and a snackbar says so: "Suggestion dismissed for 1 day".
        const label = duration === "forever" ? null : DISMISS_DURATION_OPTIONS.find((o) => o.duration === duration)?.label ?? null;
        setToasts((t) => [...t, { id: Date.now(), message: dismissedToastText(label), variant: "success" }]);
      }
    : undefined;
  /**
   * REVIEW YIELD POSITIONS' MORE MENU (2026-12-07): the Kamino USDC lending row gets the Portfolio row's own Deposit
   * and Withdraw, from the same figures (rail.kaminoUsdcActions). Each opens the existing Kamino review over this one;
   * closing it comes back here, and after a transaction was sent the wallet is read again.
   */
  const openPositionLend = (r: LendReviewModelData) => { positionLendSentRef.current = false; setPositionLend(r); };
  const positionActions = (p: ReviewPosition): RowMenuItem[] => yieldPositionMenuItems(p, rail?.kaminoUsdcActions, openPositionLend);
  const closePositionLend = () => {
    setPositionLend(null);
    if (positionLendSentRef.current) { positionLendSentRef.current = false; requestWalletPortfolioRefresh(); }
  };

  // A card that carries a Kamino action and NO review of its own (the deposit card) opens the lend
  // review. One that has its own review (a Rebalance whose USDC must first be withdrawn) keeps that
  // review, and the withdrawal becomes its footer.
  // The consolidated DCA review, or the one asset's own step opened from it (closing a step returns to the review).
  // The DCA review stays up (its Swap USDC for SOL button busy) while the swap review loads hidden behind it; the
  // positions below are fixed, so the DCA review is never remounted on the way.
  const dcaModal = opened?.dcaReview && shownDcaReview ? (
    <>
      {(dcaStep == null || (dcaStep.kind !== "manual" && dcaBusy === dcaStep.kind)) && (
        <DcaReviewModal review={shownDcaReview} busyTargetId={dcaBusy ?? (goldBuyAsked || topUpUnsettled ? "paxg" : solBuyAsked || solBuyStands ? "sol" : null)} onLegAction={onDcaLegAction} onLegUndo={onDcaLegUndo} onCancelInvestment={solBuyAsked ? undefined : onCancelInvestment} cancelDisabled={!rail?.dcaPeriodScope} onRefresh={refreshWallet} refreshing={rail?.loading === true} instant={dcaStepSeenRef.current} justEndedTargetId={dcaJustEnded} onClose={close} />
      )}
      {(dcaStep?.kind === "sol" || dcaStep?.kind === "paxg") && (
        <SuggestionReviewModal
          contributionReview={dcaStep.review}
          swapAction={dcaStep.swapAction}
          swapQuoteIsDca
          swapQuoteFetcher={dcaStep.swapQuoteFetcher}
          swapStartsAtConfirm
          onSwapStartShown={() => setDcaBusy(null)}
          onClose={closeDcaStep}
          demo={demo}
          demoOutcome={demoOutcome}
          onSwapQuoteGaveUp={() => { closeDcaStep(); onSwapQuoteGaveUp?.(); }}
          onConnectWallet={leaveToConnectWallet}
          onSwapProgress={onDcaSwapProgress}
          swapAroundWallet={dcaStep.kind === "paxg" ? aroundGoldWallet(dcaStep) : aroundSolWallet(dcaStep)}
        />
      )}
      {dcaStep?.kind === "manual" && (
        <AddManualAssetModal chain={dcaStep.chain} initialAmount={manualAmounts[dcaStep.chain]} onConfirm={confirmDcaManualAmount} onCancel={closeDcaStep} />
      )}
    </>
  ) : null;
  const reviewModal = opened?.lendReview && !opened.details ? (
    // A deposit that landed is reported exactly like a swap that landed: the card goes when the
    // review closes, and the wallet is read again.
    <LendReviewModal
      review={opened.lendReview}
      onConnectWallet={leaveToConnectWallet}
      onProgress={onSwapProgress}
      onClose={close}
      demo={demo}
    />
  ) : opened?.stableYieldReview ? (
    <SuggestionReviewModal
      stableYieldReview={opened.stableYieldReview}
      onClose={close}
    />
  ) : opened?.contributionReview ? (
    <SuggestionReviewModal
      contributionReview={opened.contributionReview}
      swapAction={opened.swapAction}
      swapQuoteIsDca={selectedCard?.type === "dca_buy"}
      swapQuoteFetcher={opened.swapQuoteFetcher}
      onClose={close}
      demo={demo}
      demoOutcome={demoOutcome}
      onSwapQuoteGaveUp={() => { close(); onSwapQuoteGaveUp?.(); }}
      onConnectWallet={leaveToConnectWallet}
      onSwapProgress={onSwapProgress}
      swapAroundWallet={opened && rebalanceInput(opened.swapAction) ? aroundRebalanceWallet(opened) : undefined}
    />
  ) : detailsForModal && positionLend ? (
    <LendReviewModal
      review={positionLend}
      onConnectWallet={leaveToConnectWallet}
      onProgress={() => { positionLendSentRef.current = true; }}
      onClose={closePositionLend}
      demo={demo}
    />
  ) : detailsForModal ? (
    // The provider: the Rebalance card's withdrawal from Kamino is stopped before the wallet while a PAXG sale beside it is on its way.
    <LendAroundWalletContext.Provider value={beside && opened?.lendReview && isBesideRebalance(opened.id) ? aroundRebalanceWithdrawal(opened) : null}>
    <SuggestionReviewModal
      details={detailsForModal}
      positionActions={positionActions}
      lendAction={opened?.lendReview}
      onLendProgress={onSwapProgress}
      stakeAction={opened?.stakeAction}
      onStakeProgress={onSwapProgress}
      swapAction={opened?.swapAction}
      swapQuoteIsDca={selectedCard?.type === "dca_buy"}
      swapQuoteFetcher={opened?.swapQuoteFetcher}
      onDismiss={onDismissSelected}
      onClose={close}
      {...(demo ? {} : { onRetryRead, readRetry: readRetry?.id === opened?.id ? (readRetry?.phase === "failed" ? "failed" as const : readRetry?.phase === "checking" || readRetry?.phase === "reading" ? "checking" as const : "idle" as const) : "idle" as const })}
      demo={demo}
      demoOutcome={demoOutcome}
      onSwapQuoteGaveUp={() => { close(); onSwapQuoteGaveUp?.(); }}
      onConnectWallet={leaveToConnectWallet}
      onSwapProgress={onSwapProgress}
      swapAroundWallet={opened?.id === GOLD_SALE_SUGGESTION_ID ? aroundSaleWallet(opened) : opened?.id === GOLD_TOP_UP_SUGGESTION_ID ? aroundTopUpWallet(opened) : opened && rebalanceInput(opened.swapAction) ? aroundRebalanceWallet(opened) : undefined}
      trimPreset={trimPreset}
    />
    </LendAroundWalletContext.Provider>
  ) : opened?.burnReview ? (
    // The Burn card (tokens we do not count) carries no other review. A burn that landed is reported like a swap
    // that landed: the card goes when the review closes, and the wallet is read again.
    <BurnReviewModal
      review={opened.burnReview}
      onConnectWallet={leaveToConnectWallet}
      onProgress={onSwapProgress}
      onClose={close}
      demo={demo}
    />
  // The DCA card carries none of the reviews above: it opens the consolidated one.
  ) : dcaModal;

  // A suggestion acted on stays hidden for as long as the rail is still built from the SAME
  // portfolio read the swap was made from. Once a newer read arrives, whatever the engine says
  // is shown — usually nothing, sometimes what is left (a Trim where one token was declined).
  const visibleCards = rail
    ? rail.cards.filter((c) => acted[c.id] == null || actionStampOf(rail.swapActionById?.[c.id], rail.lendReviewById?.[c.id], rail.stakeActionById?.[c.id]) !== acted[c.id])
        // Sent and not seen in the wallet yet: the card stays, its button spinning and saying why on hover (`busyReasons` below).
        .map((c) => (c.id === GOLD_TOP_UP_SUGGESTION_ID && topUpUnsettled ? { ...c, is_top_pick: false, badge: "" } : c))
    : [];
  // Every card hidden that way means a refresh is on its way and there is nothing to show yet:
  // the same "preparing" state as a reload, not "suggestions unavailable". Unless that refresh FAILED
  // and the last read is being kept (walletReadFailure): then no newer read is coming by itself, so
  // the panel stops waiting — the acted card stays hidden, and the page says the refresh failed.
  const awaitingFreshRead = !keptReadShown && rail != null && rail.available && rail.cards.length > 0 && visibleCards.length === 0;

  if (rail?.loading || awaitingFreshRead) {
    // Same header as the ready/default state (icon + title + description); the
    // single card shows the animated Smith AI symbol + a "preparing" label,
    // mirroring the first-open "Smith AI getting ready" beat.
    return (
      <>
      <aside className="suggestion-rail" aria-label={railLabel}>
        <div className="suggestion-rail__header">
          <h2 className="suggestion-rail__title">
            <span className="suggestion-rail__title-icon">
              <ButtonIcon src={sparcleUrl} size={24} />
            </span>
            {REAL_WALLET_SUGGESTIONS_TITLE}
          </h2>
          <p className="suggestion-rail__description">{SUGGESTIONS_RAIL_DESC}</p>
        </div>
        <div className="suggestion-rail__cards">
          <div className="card suggestion-rail__preparing">
            <SmithInitialLoadingState onComplete={noop} label={SUGGESTIONS_PREPARING} />
          </div>
        </div>
      </aside>
      {/* An open review outlives the rail reloading behind it — it is a snapshot, and taking
          it away mid-swap because balances refreshed would lose the reader their place. */}
      {reviewModal}
      {toastHost}
      </>
    );
  }

  if (rail && rail.available) {
    const railState: RightRailState = {
      title: REAL_WALLET_SUGGESTIONS_TITLE,
      description: SUGGESTIONS_RAIL_DESC,
      state: { status: "active" },
      summary: {
        suggestions_count: visibleCards.length,
        top_pick_id: visibleCards.find((c) => c.is_top_pick)?.id ?? "",
      },
      cards: visibleCards,
    };
    return (
      <>
        <SuggestionRail
          rail={railState}
          railLabel={railLabel}
          notice={rail.notice}
          onReview={onReviewSuggestion}
          busyCardIds={[pendingId, ...(rebalanceOnItsWay ? rail.cards.filter((c) => isRebalance(c.id)).map((c) => c.id) : []), saleOnItsWay ? GOLD_SALE_SUGGESTION_ID : null, topUpWaits ? GOLD_TOP_UP_SUGGESTION_ID : null, ...besideBusyIds]}
          busyReasons={{ ...(topUpUnsettled ? { [GOLD_TOP_UP_SUGGESTION_ID]: goldTopUpUnclear(topUpSent, Date.now()) ? DCA_GOLD_UNCLEAR_NOTE : DCA_GOLD_CONFIRMING_NOTE } : {}), ...(saleUnsettled ? { [GOLD_SALE_SUGGESTION_ID]: GOLD_SALE_CONFIRMING_NOTE } : {}) }}
          stakingPresentation={stakingPresentation}
        />
        {reviewModal}
        {toastHost}
      </>
    );
  }

  // Step 17H.4 — when nothing actionable renders AND the mounted completeness result blocks/leaves On Track
  // unresolved, explain that state rather than falling back to the generic unavailable copy. Uses the
  // already-mounted result (never recomputed). Shown ONLY when completeness is present and On Track is not
  // available for a COMPLETENESS reason — never merely because the rail is empty for another reason.
  const onTrackUnavailable = railOnTrackUnavailableMessage(rail?.portfolioCompleteness);
  return (
    <>
      <aside className="suggestion-rail" aria-label={railLabel}>
        <EmptyStateCard
          title={REAL_WALLET_SUGGESTIONS_TITLE}
          description={onTrackUnavailable ?? SUGGESTIONS_UNAVAILABLE}
        />
      </aside>
      {reviewModal}
      {toastHost}
    </>
  );
}
