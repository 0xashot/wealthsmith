/**
 * PortfolioStakedAssets — the Portfolio's "Staked Assets" table together with the in-app actions on
 * its rows. Native stake with the approved validator gets, in its More menu: Stake More (Ashot, 2026-12-05, "the same
 * as Kamino": a typed amount, straight to the wallet; greyed when it cannot be used, and hovering it says why), Unstake
 * (the picker of whole stakes — "keep my picker") and Withdraw once some of it has cooled down.
 *
 * ONE component so the Portfolio and the walkthrough gallery show exactly the same thing: which rows
 * get which buttons is decided here (through `stakeRowReviews`) and nowhere else. It decides nothing
 * about wallets and never reaches a submitter — the review it opens does that, behind its own seam.
 *
 * A liquid-staking token's row (JitoSOL, mSOL, bSOL, JupSOL — held in the wallet) gets Add and Convert to SOL (2026-12-10):
 * a typed amount, then a swap through the app's own swap flow (LstSwapModal). Add is greyed when there is no spare SOL.
 *
 * A native-stake row also OPENS ITS STAKE LIST when clicked (Ashot, 2026-12-01): a drawer with every
 * stake behind the row, each with its status and when it should be active / ready to withdraw.
 */
import { useRef, useState } from "react";
import EarningAssetsCard from "./EarningAssetsCard";
import StakeReviewModal from "./stake/StakeReviewModal";
import StakeAccountsDrawer from "./StakeAccountsDrawer";
import LstSwapModal from "./lst/LstSwapModal";
import LstHoldingDrawer from "./lst/LstHoldingDrawer";
import type { RowMenuItem } from "./RowActionsMenu";
import { formatLstAmount, lstAddEntry, lstAddNeededLamports, lstAddUsable, lstConvertEntry, lstRowOf, type LstSwapEntry, type LstSwapKind } from "../suggestions/swapExecution/lstSwapEntry";
import type { SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import { LST_ROW_ADD_LABEL, LST_ROW_CONVERT_LABEL, lstAddUnavailableTooltip, LST_ADD_BLOCKED_TOOLTIP, lstHoldingOpenLabel } from "../state/approvedCopy";
import { isStakeUpdate, stakeAccountsDetail } from "../suggestions/stakeExecution/stakeAccountsDetail";
import { buildStakeRowStakeReview, stakeAccountReviews, stakeRowReviews, type StakeReviewModelData } from "../suggestions/stakeExecution/stakeReviewModels";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../suggestions/stakeExecution/nativeStakeVerification";
import { stakeMoreUnavailable } from "../suggestions/stakeExecution/stakeAmountEntry";
import { formatSolAmount } from "../suggestions/stakeExecution/stakeFlow";
import { useMarketData } from "../suggestions/marketData/useMarketData";
import { epochLengthText } from "../suggestions/marketData/marketDataContracts";
import { epochEndsInText } from "../suggestions/stakeExecution/stakeFlow";
import { PORT_STAKED_CAPTION, PORT_STAKED_TITLE, STAKE_ROW_STAKE_LABEL, stakeContinueLabel, stakeMoreUnavailableTooltip, stakeCoolingChipDetail, stakeListActionLabel, stakeListOpenLabel, stakeRowUpdateLabel, stakeRowUpdatesAccessibleName, stakeRowUpdatesLabel, stakeShortDuration } from "../state/approvedCopy";
import type { WalletPosition } from "../wallet/walletPosition";
import type { PortfolioCompletenessResult } from "../wallet/portfolioCompleteness";

/** Lamports as SOL rounded UP to 0.0001 — what the wallet must hold, never understated ("1.1017"). */
const solUp = (lamports: bigint): string => {
  const tenThousandths = (lamports + 99_999n) / 100_000n;
  const whole = tenThousandths / 10_000n;
  const frac = (tenThousandths % 10_000n).toString().padStart(4, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
};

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
  /** A row whose stake list is open from the start — for the walkthrough, which shows each state directly. */
  initialStakeListId?: string | null;
  /** A liquid staking token row whose drawer is open from the start — for the walkthrough, likewise. */
  initialLstDrawerId?: string | null;
  /** The wallet's own SOL (walletSolLamportsOf over the liquid rows) — Stake More's Max. Absent: no Stake More. */
  walletSol?: { lamports: bigint; priceUsd: number | null };
  /** REVIEW SURFACES ONLY (the walkthrough): open with this review on screen. */
  initialReview?: StakeReviewModelData | null;
  /**
   * REVIEW SURFACES ONLY: LST Add / Convert open in Demo Mode — the swap step never reaches a wallet or a submitter, and
   * Approve stays disabled. A review surface that does not set it would reach the real wallet adapter (SWXE-21).
   */
  demo?: boolean;
  /** REVIEW SURFACES ONLY (the walkthrough, on its pretend swap seam): the quote source of LST Add / Convert. */
  lstQuoteFetcher?: SwapQuoteFetcher;
  /** REVIEW SURFACES ONLY: open with a row's Add or Convert amount screen on screen, holding this text. */
  initialLstSwap?: { rowId: string; kind: LstSwapKind; text: string } | null;
}

export default function PortfolioStakedAssets({ positions, loading, onManageOpen, completeness, onConnectWallet, onClosedAfterSend, epochSeconds, epochEndsInSeconds, initialStakeListId, initialLstDrawerId, walletSol, initialReview = null, demo = false, lstQuoteFetcher, initialLstSwap = null }: Props) {
  // How long an epoch lasts now — the Unstake review's estimate of the unstaking period. The live figure
  // from our server, unless a review surface (the walkthrough) supplies its own.
  const live = useMarketData({ enabled: epochSeconds === undefined });
  const epochSecondsNow = epochSeconds !== undefined ? epochSeconds : live.network?.epochSeconds ?? null;
  // How long until the current epoch ends — when stake that is cooling down should be ready to withdraw.
  const epochEndsInNow = epochEndsInSeconds !== undefined ? epochEndsInSeconds : live.epochEndsInSeconds ?? null;
  const approx = (text: string | null): string | null => (text ? text.replace(/^about /, "~") : null);
  const readyIn = approx(epochEndsInText(epochEndsInNow));
  const within = approx(epochLengthText(epochSecondsNow));
  const coolingDetail = stakeCoolingChipDetail(readyIn, within);
  const [stakeReview, setStakeReview] = useState<StakeReviewModelData | null>(initialReview);
  // LST Add / Convert to SOL: the open amount screen, and whether a swap was sent from it (the host re-reads on close).
  const [lstSwap, setLstSwap] = useState<{ entry: LstSwapEntry; rowId: string; initialText?: string } | null>(() => {
    const p = initialLstSwap ? positions.find((x) => x.id === initialLstSwap.rowId) : undefined;
    const lst = p ? lstRowOf(p) : null;
    if (!initialLstSwap || !lst) return null;
    const entry = initialLstSwap.kind === "add" ? (walletSol ? lstAddEntry(lst, walletSol) : null) : lstConvertEntry(lst);
    return entry ? { entry, rowId: initialLstSwap.rowId, initialText: initialLstSwap.text } : null;
  });
  const lstSentRef = useRef(false);
  // THE TOKEN DRAWER (LstHoldingDrawer): a liquid staking token row opens it, like the stake list. Held by the row's id.
  const [lstDrawerId, setLstDrawerId] = useState<string | null>(initialLstDrawerId ?? null);
  const lstDrawerTriggerRef = useRef<HTMLElement | null>(null);
  /** Add / Convert opened from the drawer: the drawer steps aside and comes back when the amount screen closes. */
  const lstDrawerToReopenRef = useRef<string | null>(null);
  const closeLstDrawer = () => {
    setLstDrawerId(null);
    lstDrawerTriggerRef.current?.focus();
    lstDrawerTriggerRef.current = null;
  };
  const closeLstSwap = () => {
    setLstSwap(null);
    if (lstDrawerToReopenRef.current != null) { setLstDrawerId(lstDrawerToReopenRef.current); lstDrawerToReopenRef.current = null; }
    if (lstSentRef.current) { lstSentRef.current = false; onClosedAfterSend?.(); }
  };
  /** A liquid staking token's Add and Convert to SOL — the row's More menu and the drawer's, the same items. */
  const lstActionsFor = (p: WalletPosition, onBeforeOpen?: () => void) => {
    const lst = lstRowOf(p);
    if (!lst) return null;
    const openSwap = (entry: LstSwapEntry) => { onBeforeOpen?.(); lstSentRef.current = false; setLstSwap({ entry, rowId: p.id }); };
    const add = walletSol ? lstAddEntry(lst, walletSol) : null;
    const convert = lstConvertEntry(lst);
    // A Sanctum-list token whose pool we could not confirm (or stSOL): Add stays visible, greyed, saying why.
    const addBlockedReason = lst.addBlocked ? LST_ADD_BLOCKED_TOOLTIP[lst.addBlocked] : null;
    return {
      lst,
      items: [
        ...(add ? [addBlockedReason == null && lstAddUsable(add)
          ? { label: LST_ROW_ADD_LABEL, accessibleName: `${LST_ROW_ADD_LABEL} ${lst.symbol}`, onClick: () => openSwap(add) }
          : { label: LST_ROW_ADD_LABEL, accessibleName: `${LST_ROW_ADD_LABEL} ${lst.symbol}`, disabled: true, onClick: () => {}, disabledReason: addBlockedReason ?? lstAddUnavailableTooltip(formatLstAmount(lstAddNeededLamports(add))) }] : []),
        { label: LST_ROW_CONVERT_LABEL, accessibleName: `${LST_ROW_CONVERT_LABEL}: ${lst.symbol}`, onClick: () => openSwap(convert) },
      ],
    };
  };
  const lstDrawerPosition = lstDrawerId != null ? positions.find((p) => p.id === lstDrawerId) ?? null : null;
  const lstDrawer = lstDrawerPosition
    ? lstActionsFor(lstDrawerPosition, () => { lstDrawerToReopenRef.current = lstDrawerPosition.id; setLstDrawerId(null); })
    : null;
  const stakeSentRef = useRef(false);
  // THE STAKE LIST. Held by the row's id, not a copy of the row: a wallet re-read while it is open
  // shows the new facts, and a row that is gone closes it.
  const [stakeListId, setStakeListId] = useState<string | null>(initialStakeListId ?? null);
  /** The row element that opened the list — focus returns here on close. */
  const stakeListTriggerRef = useRef<HTMLElement | null>(null);
  const closeStakeList = () => {
    setStakeListId(null);
    stakeListTriggerRef.current?.focus();
    stakeListTriggerRef.current = null;
  };
  const stakeListPosition = stakeListId != null ? positions.find((p) => p.id === stakeListId) ?? null : null;
  const stakeList = stakeListPosition ? stakeAccountsDetail(stakeListPosition) : null;
  // What each stake in the open list offers: the same reviews as the row's, for that ONE stake. null for a
  // row the app cannot act on (another validator) — its stakes get no More button.
  const stakeListReviews = stakeListPosition ? stakeAccountReviews(stakeListPosition, { epochSeconds: epochSecondsNow }) : null;
  /**
   * A review opened from the stake list: the list steps aside while the review is on screen (one layer at
   * a time) and comes back when the review closes — by then showing what the wallet re-read finds.
   */
  const stakeListToReopenRef = useRef<string | null>(null);
  const closeStakeReview = () => {
    setStakeReview(null);
    if (stakeListToReopenRef.current != null) { setStakeListId(stakeListToReopenRef.current); stakeListToReopenRef.current = null; }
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
        // Under the symbol: the protocol; for a staking token with none (BNSOL, PSOL, … — on the standard staking
        // program, not Sanctum's), its own name ("Binance Staked SOL"), so the row is never a bare ticker (2026-12-14).
        subLabel={(p) => p.protocol ?? (p.source === "sanctum" ? p.name : undefined)}
        // Native stake with the approved validator: Unstake while it is staked, Withdraw once it has
        // cooled down. Each opens a review; the user approves in their own wallet.
        rowActions={(p) => {
          // A liquid-staking token held in the wallet: Add (spare SOL → the token) and Convert to SOL.
          const lstActions = lstActionsFor(p);
          if (lstActions) return lstActions.items;
          const reviews = stakeRowReviews(p, { epochSeconds: epochSecondsNow });
          const named = (label: string) => `${label} ${p.symbol}${p.protocol ? ` staked with ${p.protocol}` : ""}`;
          const open = (review: StakeReviewModelData) => { stakeSentRef.current = false; setStakeReview(review); };
          // Stake More (a typed amount): only on native stake with THE APPROVED VALIDATOR, and only once the wallet's
          // SOL is known. Greyed when the wallet cannot stake 1 SOL — and hovering it says why (Ashot, 2026-12-05).
          const ours = p.type === "stake" && p.stake?.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT;
          const stakeMore = ours && walletSol ? (() => {
            const priceUsd = walletSol.priceUsd ?? (typeof p.priceUsd === "number" && p.priceUsd > 0 ? p.priceUsd : null);
            const apyPct = typeof p.apy === "number" ? p.apy : null;
            const review = buildStakeRowStakeReview({ id: `row-stake:${p.id}`, walletLamports: walletSol.lamports.toString(), apyPct, priceUsd, epochEndsText: readyIn });
            const unavailable = stakeMoreUnavailable(walletSol.lamports);
            return unavailable == null
              ? { label: STAKE_ROW_STAKE_LABEL, accessibleName: named(STAKE_ROW_STAKE_LABEL), onClick: () => open(review) }
              : {
                  label: STAKE_ROW_STAKE_LABEL, accessibleName: named(STAKE_ROW_STAKE_LABEL), disabled: true, onClick: () => {},
                  disabledReason: stakeMoreUnavailableTooltip(solUp(unavailable.neededLamports)),
                };
          })() : null;
          // Unstake (the picker of whole stakes) and Withdraw, as before.
          return [
            ...(stakeMore ? [stakeMore] : []),
            ...[reviews.unstake, reviews.withdraw].flatMap((review) => (review ? [{ label: stakeContinueLabel(review.kind), accessibleName: named(stakeContinueLabel(review.kind)), onClick: () => open(review) }] : [])),
          ];
        }}
        // ONE chip, the Top Pick chip's look (Ashot, 2026-12-02): what has changed among the row's stakes — the KINDS
        // of update: activating, unstaking, ready to withdraw. One kind (however many stakes) → its own words,
        // "Unstaking ~14 hours"; two or three kinds → "2 updates" / "3 updates". Clicking it opens the stake list,
        // where each stake says what and when. Any validator: a stake's status is a fact about the account. The
        // time is the time left in the epoch (activating and unstaking both end there).
        rowStatus={(p) => {
          const statuses = (stakeAccountsDetail(p) ?? []).map((s) => s.status).filter(isStakeUpdate);
          const kinds = (["activating", "unstaking", "ready"] as const).filter((k) => statuses.includes(k));
          if (kinds.length === 0) return null;
          const single = kinds.length === 1 ? kinds[0] : null;
          // Unstaking / activating: waiting on the network, so GREY with a short time ("Unstaking ~14h"); ready to
          // withdraw and "N updates" keep the Top Pick blue (Ashot, 2026-12-02).
          const timed = single === "activating" || single === "unstaking";
          return {
            label: single ? stakeRowUpdateLabel(single) : stakeRowUpdatesLabel(kinds.length),
            detail: timed ? stakeShortDuration(coolingDetail) : null,
            tone: timed ? "grey" : "info",
            accessibleName: stakeRowUpdatesAccessibleName(statuses, readyIn, within),
            onClick: (trigger) => { stakeListTriggerRef.current = trigger; setStakeListId(p.id); },
            // Only unstaking, nothing to do yet: the More menu offers nothing (Ashot, 2026-12-01).
            blocksMenu: stakeRowReviews(p).cooling,
          };
        }}
        // Native stake: the row opens the list of its stakes. Any validator — a stake's status is a fact
        // about the account, whether or not the app can act on it. No list when the read carried none.
        rowDetail={(p) => (stakeAccountsDetail(p) ? {
          accessibleName: stakeListOpenLabel(p.symbol, p.protocol),
          onOpen: (trigger) => { stakeListTriggerRef.current = trigger; setStakeListId(p.id); },
        } : lstRowOf(p) ? {
          // A liquid staking token: the same drawer, with one row — the holding (Ashot, 2026-12-14).
          accessibleName: lstHoldingOpenLabel(lstRowOf(p)?.symbol ?? p.symbol, p.protocol ?? (p.source === "sanctum" ? p.name : undefined)),
          onOpen: (trigger) => { lstDrawerTriggerRef.current = trigger; setLstDrawerId(p.id); },
        } : null)}
      />
      {stakeListPosition && stakeList && (
        <StakeAccountsDrawer
          position={stakeListPosition} stakes={stakeList} endsIn={readyIn} within={within} onClose={closeStakeList}
          // The list steps aside for the review and returns when it closes (see stakeListToReopenRef).
          {...(stakeListReviews ? { stakeActions: (s) => {
            const review = stakeListReviews.get(s.address) ?? null;
            if (!review) return [];
            const label = stakeContinueLabel(review.kind);
            return [{ label, accessibleName: stakeListActionLabel(label, formatSolAmount(s.lamports) ?? "", stakeListPosition.symbol, s.address), onClick: () => { stakeSentRef.current = false; stakeListToReopenRef.current = stakeListPosition.id; setStakeListId(null); setStakeReview(review); } }];
          } } : {})}
        />
      )}
      {lstDrawerPosition && lstDrawer && (
        <LstHoldingDrawer position={lstDrawerPosition} token={lstDrawer.lst} actions={lstDrawer.items.map((i): RowMenuItem => ({ kind: "button", ...i }))} onClose={closeLstDrawer} />
      )}
      {stakeReview && (
        <StakeReviewModal
          review={stakeReview}
          onConnectWallet={onConnectWallet}
          onProgress={() => { stakeSentRef.current = true; }}
          onClose={closeStakeReview}
        />
      )}
      {lstSwap && (
        <LstSwapModal
          entry={lstSwap.entry}
          rowId={lstSwap.rowId}
          onClose={closeLstSwap}
          onConnectWallet={onConnectWallet}
          onSwapProgress={() => { lstSentRef.current = true; }}
          demo={demo}
          {...(lstQuoteFetcher ? { fetcher: lstQuoteFetcher } : {})}
          {...(lstSwap.initialText ? { initialText: lstSwap.initialText } : {})}
        />
      )}
    </>
  );
}
