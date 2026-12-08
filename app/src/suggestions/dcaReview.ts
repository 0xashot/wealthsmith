/**
 * dcaReview — the CONSOLIDATED INVESTMENT REVIEW behind the one DCA card's "Review" (Ashot, 2026-12-07). PURE.
 *
 * One row per asset of this contribution, each with ITS OWN action, done in any order:
 *
 *   SOL        "Buy SOL"     the in-app USDC → SOL swap for the SOL amount (the existing swap review). Offered when the
 *                            wallet's eligible USDC covers it; otherwise the button stays, disabled, and says how much
 *                            USDC is missing.
 *   USDC       "Buy USDC on Moonpay"  nothing to buy in the app: the amount is held as USDC. Done once it is in the
 *                            wallet; while the wallet is short, the button goes straight to MoonPay.
 *   BTC / ETH  "Record BTC Buy"  bought wherever the user holds it, confirmed here: the part's amount is added to the
 *                            hand-entered holding (External Holdings) and the part is done — Cancel takes it back.
 *
 * INSUFFICIENT USDC NEVER BLOCKS BTC OR ETH: their rows read nothing from the funding figures.
 *
 * WHEN THE CONTRIBUTION CANNOT GO AHEAD (the Safety Buffer is no longer fully funded, a rebalance owns the drift…)
 * the review is `paused`: every action is withheld and the notice says why — this is the Safety Buffer check made
 * again at the moment of acting, since the review is rebuilt from every wallet read.
 *
 * This module only describes. It moves nothing and signs nothing: the swap is quoted, verified and simulated by the
 * swap review when Swap is pressed, and the manual editor only records what the user states.
 */
import { roundToExactTotal, type ContributionLegTargetId } from "./contributionAllocationSplit";
import { dcaCardTitle, dcaSplitDescription, type ContributionLegPrices } from "./contributionSplitSuggestion";
import { CONTRIBUTION_PLAN_READ_ONLY_NOTICE, type ContributionPlanReviewDetails } from "./contributionPlanReviewDetails";
import { GET_USDC_MOONPAY_URL, type DcaUsdcFunding } from "./dcaUsdcFunding";

/** Key of the SOL purchase's own review and swap action (`contributionReviewById` / `swapActionById`). */
export const DCA_SOL_ACTION_ID = "contribution_dca:sol";

export type DcaLegState = "open" | "needs_usdc" | "confirming" | "done";
/**
 * swap         Buy SOL — the in-app swap review;
 * buy_usdc     Buy USDC on Moonpay — a link straight to MoonPay (`href`), opened in a new tab;
 * confirm_buy  Record BTC Buy — marks the part bought, adding its amount to the hand-entered holding (`confirm`);
 * manual_entry Update BTC — the hand-entry editor; only when no price is known to work the amount out.
 */
export type DcaLegActionKind = "swap" | "buy_usdc" | "confirm_buy" | "manual_entry";

export interface DcaReviewLeg {
  targetId: ContributionLegTargetId;
  symbol: string;
  /** Token icon file name (assets/icons/token). */
  icon: string;
  /** "32%" — this asset's share of the contribution. */
  shareText: string;
  /** "$320" */
  amountText: string;
  /** "≈ 1.6 SOL" when a price is known. */
  tokenText: string | null;
  state: DcaLegState;
  /** One line: how this part is done, or what it is waiting for. */
  note: string;
  /**
   * The row's one action — null once the part is done, and for a part that needs no action and is not counted yet
   * (state "open": an occasional contribution's USDC, kept once the rest is done). `disabledReason`: shown, not
   * usable, and why.
   */
  action: { kind: DcaLegActionKind; label: string; disabledReason?: string; href?: string } | null;
  /** confirm_buy: the token amount to add to the holding ("0.0019"), and the value recorded for it. */
  confirm?: { addAmount: string; valueUsd: number };
  /** A part done with "Record BTC Buy": it can be taken back. `addAmount` is what Cancel removes from the holding. */
  undo?: { label: string; addAmount: string };
}

export interface DcaReview {
  cardId: string;
  title: string;
  intro: string;
  legs: DcaReviewLeg[];
  /** Short on USDC for the Solana part: what is missing, and that BTC / ETH are not affected. */
  /** `buy`: the banner's own "Buy USDC on Moonpay" (2026-12-07), straight to MoonPay in a new tab. */
  fundingNotice: { title: string; description: string; buy: { label: string; href: string } } | null;
  /** Set when the contribution cannot go ahead right now: every action is withheld. */
  paused: { title: string; description: string } | null;
  /** Every part is done. */
  completed: boolean;
  /** An occasional contribution (no schedule): closing its finished review lets the next one open at once. */
  occasional: boolean;
  /**
   * OCCASIONAL contributions only (2026-12-08): they never lapse on a date, so the review can end one. What was done
   * stays done; the parts still to do are dropped. null for a scheduled contribution, and once everything is done.
   */
  cancel: { label: string; description: string } | null;
  /** What is invested (recorded values), what remains, and how far along — always shown, $0 invested included. */
  progress: { percent: number; completedText: string; remainingText: string };
}

const LEG: Record<ContributionLegTargetId, { symbol: string; icon: string; decimals: number }> = {
  sol: { symbol: "SOL", icon: "sol.svg", decimals: 4 },
  btc: { symbol: "BTC", icon: "btc.svg", decimals: 6 },
  eth: { symbol: "ETH", icon: "eth.svg", decimals: 4 },
  usdc: { symbol: "USDC", icon: "usdc.svg", decimals: 0 },
};
const LEG_ORDER: readonly ContributionLegTargetId[] = ["sol", "btc", "eth", "usdc"];

const usd = (n: number): string =>
  Math.abs(n - Math.round(n)) < 0.005 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const titleCase = (word: string): string => word.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("-");
const cents = (n: number): number => Math.round(n * 100) / 100;
/** "601" — a USDC amount in tokens, without the dollar sign. */
const usdcTokens = (n: number): string => usd(n).slice(1);

/** The SOL row's button (Ashot, 2026-12-07 — was "Buy SOL"). */
export const DCA_SOL_SWAP_LABEL = "Swap USDC for SOL";
export const dcaUpdateLabel = (symbol: string): string => `Update ${symbol}`;
export const DCA_BUY_USDC_LABEL = "Buy USDC on Moonpay";
/** "Record BTC Buy" (2026-12-07; was "Record BTC Buy"). */
export const dcaConfirmBuyLabel = (symbol: string): string => `Record ${symbol} Buy`;
/** The icon-only Undo on a confirmed BTC / ETH buy: its tooltip (Ashot, 2026-12-07 — was a "Cancel" text button). */
export const DCA_CANCEL_BUY_LABEL = "Undo";
/**
 * Ends an occasional contribution from its review (2026-12-08). Two labels, by what ending it means — "Cancel
 * Investment" read as undoing an investment (Ashot, same day), which it never does:
 *   some of it invested   → "Skip Remaining": what is invested stays, the parts still to do are dropped, and a
 *                           fresh contribution takes its place — the review stays open on it;
 *   nothing invested yet  → "Discard Plan", for money that ARRIVED only: that plan goes, nothing else changes.
 */
export const DCA_DISCARD_PLAN_LABEL = "Discard Plan";
export const DCA_SKIP_REMAINING_LABEL = "Skip Remaining";
const DCA_USDC_UNAVAILABLE = "Your USDC balance isn’t available right now.";
export const DCA_SOL_CONFIRMING_NOTE = "Your SOL purchase was sent and is being confirmed.";
/** The SOL row's button while that purchase is being confirmed: a spinner and this word (Ashot, 2026-12-07). */
export const DCA_SOL_PENDING_LABEL = "Pending";
/** "Swap USDC for SOL" getting the swap review ready — spinner + this label (2026-12-07; like "Preparing Deposit"). */
export const DCA_SOL_PREPARING_LABEL = "Preparing Swap";
export const DCA_SOL_CONFIRMING_REASON = "This purchase is being confirmed, so it can’t be sent again.";
export const DCA_PAUSED_BUFFER = {
  title: "Top up your Safety Buffer first",
  description: "Your Safety Buffer is no longer fully funded, so this contribution is on hold. It continues once the buffer is covered.",
};
export const DCA_PAUSED_OTHER = {
  title: "This contribution is on hold",
  description: "Your portfolio has changed since this plan was made. Close this review and check your suggestions.",
};

export type DcaPauseReason = "safety_buffer" | "other";

/** Whether the wallet's eligible USDC covers the SOL purchase on its own (the USDC part does not have to be covered). */
export function dcaSolPurchaseFunded(funding: DcaUsdcFunding | null | undefined): boolean {
  return funding != null && funding.solUsd > 0 && funding.availableEligibleUsd + 0.005 >= funding.solUsd;
}

/** The USDC row (Ashot, 2026-12-07): "Keep $367 in USDC in your wallet." — the same words before and after. */
const usdcKeepNote = (amountUsd: number): string => `Keep ${usd(amountUsd)} in USDC in your wallet.`;

export function buildDcaReview(args: {
  cardId: string;
  /** "monthly" / "weekly" / "bi-weekly" / "quarterly". */
  cadenceWord?: string;
  /** When this period is due — the title names its month ("Your December Investment"), like the card. */
  periodDueAtMs?: number | null;
  contributionUsd: number;
  /** This contribution's whole split; `open` false for a part already done — `executedUsd` its RECORDED value then. */
  legs: ReadonlyArray<{ targetId: ContributionLegTargetId; usd: number; open: boolean; executedUsd?: number | null; addedAmount?: string | null }>;
  /** The period's progress from its execution records (contributionPeriodProgress); absent or pending: none shown. */
  progress?: { percent: number; completedUsd: number; remainingUsd: number } | null;
  /** The USDC funding figures — null when they cannot be worked out (prices unresolved). */
  funding: DcaUsdcFunding | null;
  /** The in-app swap for the SOL amount is ready (the rail built it). */
  solSwapReady: boolean;
  /** A SOL purchase was sent and is not confirmed yet: it cannot be sent again until the wallet settles it. */
  solConfirming?: boolean;
  prices: ContributionLegPrices;
  paused?: DcaPauseReason | null;
  /** An occasional contribution: what opened it. The copy names no frequency, and the review can end it. */
  occasionalSource?: "new_usdc" | "manual" | null;
  /**
   * The USER has completed a part of it (SOL bought in the app, a BTC / ETH buy recorded) — USDC that was simply
   * already in the wallet does not count. Absent: read from the parts as they stand.
   */
  actedOn?: boolean;
}): DcaReview | null {
  const legs = LEG_ORDER.flatMap((id) => args.legs.filter((l) => l.targetId === id));
  if (legs.length === 0) return null;
  const C = args.contributionUsd;
  const cadence = args.cadenceWord ?? "monthly";
  const shares = roundToExactTotal(legs.map((l) => (C > 0 ? (l.usd / C) * 100 : 0)), 100, 1);
  const f = args.funding;
  const paused = args.paused ? (args.paused === "safety_buffer" ? DCA_PAUSED_BUFFER : DCA_PAUSED_OTHER) : null;
  const shortUsd = f ? f.shortfallUsd : 0;

  const rows: DcaReviewLeg[] = legs.map((l, i) => {
    const c = LEG[l.targetId];
    const price = l.targetId === "usdc" ? null : args.prices[l.targetId];
    const base = {
      targetId: l.targetId, symbol: c.symbol, icon: c.icon,
      // A part that is done shows the value recorded when it was done — never one recalculated from today's price.
      shareText: `${shares[i]}%`, amountText: usd(!l.open && typeof l.executedUsd === "number" ? l.executedUsd : l.usd),
      tokenText: l.open && price && price > 0 ? `≈ ${(l.usd / price).toLocaleString("en-US", { maximumFractionDigits: c.decimals })} ${c.symbol}` : null,
    };
    if (l.targetId === "sol") {
      if (!l.open) return { ...base, state: "done", note: "Bought with USDC in WealthSmith.", action: null };
      // Sent, not confirmed: the button stays, and cannot send the same purchase a second time.
      if (args.solConfirming) {
        return { ...base, state: "confirming", note: DCA_SOL_CONFIRMING_NOTE, action: { kind: "swap", label: DCA_SOL_SWAP_LABEL, disabledReason: DCA_SOL_CONFIRMING_REASON } };
      }
      if (dcaSolPurchaseFunded(f) && args.solSwapReady) {
        return { ...base, state: "open", note: `Swap ${usd(l.usd)} of USDC for SOL`, action: { kind: "swap", label: DCA_SOL_SWAP_LABEL } };
      }
      // Not enough eligible USDC for the SOL amount: the button stays, and says what is missing.
      const missing = f ? cents(Math.max(0, l.usd - f.availableEligibleUsd)) : null;
      const reason = missing != null && missing > 0 ? `Add ${usd(missing)} of USDC to your wallet to buy SOL.` : DCA_USDC_UNAVAILABLE;
      return {
        ...base, state: "needs_usdc",
        note: f ? `Needs ${usd(l.usd)} of USDC in your wallet. ${usd(f.availableEligibleUsd)} is available.` : `Swap ${usd(l.usd)} of USDC for SOL`,
        action: { kind: "swap", label: DCA_SOL_SWAP_LABEL, disabledReason: reason },
      };
    }
    if (l.targetId === "usdc") {
      // Nothing to buy. Held once the wallet has the USDC for everything still planned on Solana…
      // …except in an OCCASIONAL contribution, where it is counted LAST (2026-12-08): while other parts are still to
      // do it is simply what will be kept — not yet "Allocated", no button, and nothing in the progress for it.
      if (l.open && args.occasionalSource && f != null && shortUsd === 0) return { ...base, state: "open", note: usdcKeepNote(l.usd), action: null };
      if (!l.open || (f != null && shortUsd === 0)) return { ...base, state: "done", note: usdcKeepNote(l.usd), action: null };
      // Straight to MoonPay (Ashot, 2026-12-07): the row's button is the purchase itself, not another review.
      const buy = { kind: "buy_usdc" as const, label: DCA_BUY_USDC_LABEL, href: GET_USDC_MOONPAY_URL };
      if (f == null) return { ...base, state: "needs_usdc", note: usdcKeepNote(l.usd), action: { ...buy, disabledReason: DCA_USDC_UNAVAILABLE } };
      return { ...base, state: "needs_usdc", note: usdcKeepNote(l.usd), action: buy };
    }
    // BTC / ETH — never read the USDC funding figures.
    if (!l.open) {
      // Done with "Record BTC Buy": it can be taken back with Cancel.
      return l.addedAmount
        ? { ...base, state: "done", note: `Added to your ${c.symbol} holdings.`, action: null, undo: { label: DCA_CANCEL_BUY_LABEL, addAmount: l.addedAmount } }
        : { ...base, state: "done", note: "Amount updated in External Holdings.", action: null };
    }
    // "Record BTC Buy" (Ashot, 2026-12-07): bought where they hold it, confirmed here in one press — the amount is the
    // part's dollars at today's sourced price. With no price there is no amount to add, so the hand-entry editor opens.
    if (price && price > 0) {
      const addAmount = String(Number((l.usd / price).toFixed(8)));
      return {
        // 2026-12-07: was "Buy $299 of BTC where you hold it, then confirm it here."
        ...base, state: "open", note: `Buy ${c.symbol} elsewhere, then record your purchase here.`,
        action: { kind: "confirm_buy", label: dcaConfirmBuyLabel(c.symbol) }, confirm: { addAmount, valueUsd: l.usd },
      };
    }
    return { ...base, state: "open", note: `Buy ${c.symbol} where you hold it, then update your amount.`, action: { kind: "manual_entry", label: dcaUpdateLabel(c.symbol) } };
  });
  // On hold: the rows stay, their actions are withheld — Cancel too. The review keeps every asset in its usual place,
  // done or not (only the CARD moves the parts done to the bottom — Ashot, 2026-12-07).
  const shown = paused ? rows.map((r) => ({ ...r, ...(r.action ? { action: { ...r.action, disabledReason: paused.title } } : {}), undo: undefined })) : rows;

  const done = shown.filter((r) => r.state === "done").length;
  // Short on USDC (2026-12-07): "Add 601 USDC to Continue" — "You need 701 USDC and have 100 available, excluding your
  // Safety Buffer." USDC amounts in tokens (1 USDC = $1), like the Add USDC for Your Plan card.
  const fundingNotice = !paused && f != null && shortUsd > 0
    ? {
        title: `Add ${usdcTokens(shortUsd)} USDC to Continue`,
        description: `You need ${usdcTokens(f.requiredUsd)} USDC and have ${usdcTokens(f.availableEligibleUsd)} available, excluding your Safety Buffer.`,
        buy: { label: DCA_BUY_USDC_LABEL, href: GET_USDC_MOONPAY_URL },
      }
    : null;

  return {
    cardId: args.cardId,
    title: dcaCardTitle(cadence, args.periodDueAtMs, args.occasionalSource ? { source: args.occasionalSource, contributionUsd: C } : null),
    // The card's own sentence (2026-12-07; was "Your monthly target is $1,000. Swap $429 of USDC for SOL and …").
    intro: dcaSplitDescription(C, cadence, args.occasionalSource),
    legs: shown,
    fundingNotice,
    paused,
    completed: done === shown.length,
    occasional: args.occasionalSource != null,
    // Skip Remaining once part of it is invested. Untouched: only money that ARRIVED can be discarded — a contribution
    // of the goal's amount would simply be there again.
    cancel: !args.occasionalSource || done === shown.length ? null
      : (args.actedOn ?? done > 0) ? { label: DCA_SKIP_REMAINING_LABEL, description: "What you’ve already invested stays invested. The remaining parts are dropped and a new plan starts." }
      : args.occasionalSource === "new_usdc" ? { label: DCA_DISCARD_PLAN_LABEL, description: "Nothing has been invested yet. The plan for this USDC is removed." }
      : null,
    // ALWAYS SHOWN in the review (Ashot, 2026-12-07), "$0 invested" included. From the period's execution records when
    // there are any; without a record (no schedule), from the parts as they stand.
    progress: (() => {
      const fromLegs = () => {
        const completedUsd = cents(legs.filter((l) => !l.open).reduce((t, l) => t + (typeof l.executedUsd === "number" ? l.executedUsd : l.usd), 0));
        const remainingUsd = cents(legs.filter((l) => l.open).reduce((t, l) => t + l.usd, 0));
        const total = completedUsd + remainingUsd;
        const percent = remainingUsd === 0 && total > 0 ? 100 : total > 0 ? Math.min(99, Math.round((completedUsd / total) * 100)) : 0;
        return { completedUsd, remainingUsd, percent };
      };
      const p = args.progress ?? fromLegs();
      return { percent: p.percent, completedText: `${usd(p.completedUsd)} invested`, remainingText: `${usd(p.remainingUsd)} remaining` };
    })(),
  };
}

const doneNote = (l: DcaReviewLeg): string =>
  l.targetId === "usdc" ? usdcKeepNote(Number(l.amountText.replace(/[$,]/g, ""))) : l.targetId === "sol" ? "Bought with USDC in WealthSmith." : "Amount updated in External Holdings.";

/**
 * The open review with some parts shown as done AHEAD of the next wallet read — an in-app SOL purchase that has just
 * landed must read as done at once, not when the refresh arrives. Parts already done are left as they are.
 */
export function withDcaPartsDone(review: DcaReview, targetIds: ReadonlyArray<ContributionLegTargetId>): DcaReview {
  if (!review.legs.some((l) => l.state !== "done" && targetIds.includes(l.targetId))) return review;
  const legs = review.legs.map((l) => (l.state !== "done" && targetIds.includes(l.targetId) ? { ...l, state: "done" as const, note: doneNote(l), action: null } : l));
  return { ...review, legs, completed: legs.every((l) => l.state === "done") };
}

/** The open review put on hold: every remaining action withheld, and the notice says why. A finished one is left alone. */
export function withDcaReviewPaused(review: DcaReview, reason: DcaPauseReason): DcaReview {
  if (review.completed) return review;
  const paused = reason === "safety_buffer" ? DCA_PAUSED_BUFFER : DCA_PAUSED_OTHER;
  return { ...review, paused, fundingNotice: null, legs: review.legs.map((l) => (l.action ? { ...l, action: { ...l.action, disabledReason: paused.title } } : l)) };
}

/** The SOL purchase's own review: the existing swap review, for the SOL amount of this contribution. */
export function buildDcaSolPurchaseReview(args: { solUsd: number; contributionUsd: number; cadenceWord?: string; occasional?: boolean }): ContributionPlanReviewDetails {
  const cadence = args.cadenceWord ?? "monthly";
  return {
    // The swap review keeps its own title (unchanged on purpose — only the DCA review's button was renamed).
    title: "Buy SOL",
    summaryRows: [],
    // The amount of SOL is the route's to say (the quote below, and the confirm step) — never a second estimate here.
    keyMetrics: [
      { label: "From your wallet", value: `${usd(args.solUsd)} of USDC` },
      { label: args.occasional ? "Contribution" : `${titleCase(cadence)} contribution`, value: usd(args.contributionUsd) },
    ],
    whySection: {
      title: "Why this plan",
      body: `This is the SOL part of your ${usd(args.contributionUsd)} ${args.occasional ? "" : `${cadence} `}contribution: ${usd(args.solUsd)} of USDC from your wallet, swapped for SOL. Only USDC above your Safety Buffer is used.`,
    },
    safetyBufferSection: { title: "Safety Buffer", rows: [{ label: "Status", value: "Preserved" }] },
    fundingSection: { title: "Funding source", rows: [{ label: "Source", value: "USDC in your wallet" }] },
    readOnlyNotice: CONTRIBUTION_PLAN_READ_ONLY_NOTICE,
    closeLabel: "Close",
    executionControlsPresent: false,
    focusedLayout: true,
  };
}
