/**
 * contributionSplitSuggestion — renders the "maintain / restore the recommended allocation" contribution split
 * (contributionAllocationSplit.ts) as ONE CONSOLIDATED DCA CARD (Ashot, 2026-12-07 — it replaces the earlier one card
 * per asset, "Build SOL Gradually" / "Build Your USDC Position" / …):
 *
 *   Your December Investment                              ← the period's month (a monthly plan), else its frequency
 *   Split your $1,000 monthly contribution as shown …     ← the total, and what the split does
 *   SOL   20%   $200                                      ← every eligible asset, its share and its amount
 *   BTC   40%   $400
 *   ETH   25%   $250
 *   USDC  15%   $150
 *   [ Review ]
 *
 * Copy follows content/suggestion-card-copy.md: the title starts with an action verb, in the cards' Title Case, with
 * no urgency and no promise of a better entry; the button opens the review and executes nothing.
 *
 * Read-only presentation only: it builds card + review state from already-computed amounts. It moves no funds,
 * requests no signature, and computes no allocation itself (that is the split calculator) — the shares shown are the
 * amounts' own percentages of the contribution, rounded so they total 100.
 */
import type { SuggestionCardState, SuggestionAllocationRow } from "../types/dashboard";
import { roundToExactTotal, type ContributionAllocationSplit, type ContributionLegTargetId } from "./contributionAllocationSplit";
import {
  type ContributionPlanReviewDetails,
  CONTRIBUTION_PLAN_READ_ONLY_NOTICE,
} from "./contributionPlanReviewDetails";
import { DCA_GOLD_HOW_TEXT, DCA_GOLD_SKIPPED_LABEL, DCA_GOLD_SKIP_TO_FINISH_TEXT, DCA_THREE_SHARES_TEXT, DCA_THREE_SHARES_TOWARD_TEXT } from "../state/approvedCopy";

/** The one DCA card's id. */
export const CONTRIBUTION_DCA_CARD_ID = "contribution_dca";
/** Nothing done yet: the standard card. Plain "Review", like the other cards (Ashot, 2026-12-07; was "Review DCA", then "Review Investment"). */
export const CONTRIBUTION_DCA_CTA_LABEL = "Review";
/** Some of it done: the same button (Ashot, 2026-12-07 — was "Continue Investment"). */
export const CONTRIBUTION_DCA_CONTINUE_LABEL = "Review";
/** The compact card a COMPLETED period shows in place of the DCA card — a different card, so the two never coexist. */
export const CONTRIBUTION_DCA_COMPLETED_CARD_ID = "contribution_dca_completed";
export const CONTRIBUTION_DCA_COMPLETED_CARD_TYPE = "dca_completed";

/** What the period's execution records say, for the card (contributionPeriodProgress). Absent: nothing is tracked. */
export interface DcaCardProgress {
  status: "pending" | "partially_completed";
  completedUsd: number;
  remainingUsd: number;
  percent: number;
  /** The RECORDED value of each fulfilled asset — shown on its row instead of the planned amount. */
  executedUsdById: Partial<Record<ContributionLegTargetId, number>>;
  /** RWA target only (stage 5): the PAXG part was skipped — it reads "Skipped", with the amount that was planned. */
  goldSkipped?: boolean;
  /** Occasional contributions only: RWA is at its target, so the open PAXG part is to be skipped, not bought (a month closes it itself). */
  goldAtTarget?: boolean;
}

/** Per-asset presentation, in the order the card lists them: SOL, BTC, ETH, (PAXG — RWA target only), then USDC. */
const LEG: Record<ContributionLegTargetId, { symbol: string; icon: string; decimals: number }> = {
  sol: { symbol: "SOL", icon: "sol.svg", decimals: 4 },
  btc: { symbol: "BTC", icon: "btc.svg", decimals: 6 },
  eth: { symbol: "ETH", icon: "eth.svg", decimals: 4 },
  usdc: { symbol: "USDC", icon: "usdc.svg", decimals: 0 },
  paxg: { symbol: "PAXG", icon: "paxg.svg", decimals: 6 },
};
const LEG_ORDER: readonly ContributionLegTargetId[] = ["sol", "paxg", "btc", "eth", "usdc"];

// Leg amounts arrive already rounded so they total the contribution (whole dollars; cents only when the
// contribution itself has cents): a whole amount prints whole, one with cents keeps them.
const usd0 = (n: number) =>
  Math.abs(n - Math.round(n)) < 0.005
    ? `$${Math.round(n).toLocaleString("en-US")}`
    : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Percent with at most one decimal, no suffix, for card copy (63.5 → "63.5", 60 → "60"). */
const pct1 = (n: number) => { const r = Math.round(n * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };

/** Sourced USD price per token for each leg; a missing price shows the USD amount only. */
export type ContributionLegPrices = Partial<Record<ContributionLegTargetId, number>>;

export interface ContributionSplitCardsResult {
  cards: SuggestionCardState[];
  /** Keyed by the same card ids — merged into the rail's `contributionReviewById`. */
  contributionReviewById: Record<string, ContributionPlanReviewDetails>;
}

/** "weekly" → "Weekly", "bi-weekly" → "Bi-Weekly" — the frequency word inside the Title Case heading. */
const titleCase = (word: string): string => word.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("-");

/**
 * "Your December Investment" (2026-12-07; was "Invest Your Monthly Contribution"): a monthly plan names the month the
 * period is due (UTC); any other frequency, or no schedule, names the frequency — "Your Weekly Investment".
 */
export function dcaCardTitle(cadenceWord: string | undefined, periodDueAtMs?: number | null, occasional?: { source: "new_usdc" | "manual"; contributionUsd: number } | null): string {
  // An occasional contribution names no frequency (2026-12-08): the money that arrived, or the amount the user typed.
  if (occasional) return occasional.source === "new_usdc" ? "Your New Investment" : `Your ${usd0(occasional.contributionUsd)} Investment`;
  const cadence = cadenceWord ?? "monthly";
  const word = cadence === "monthly" && typeof periodDueAtMs === "number" && Number.isFinite(periodDueAtMs)
    ? new Date(periodDueAtMs).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })
    : titleCase(cadence);
  return `Your ${word} Investment`;
}

/**
 * "Split your $1,000 monthly contribution as shown below to move your portfolio toward your target allocation." — the
 * DCA card's description before anything is done, and the review's opening line (2026-12-07): one sentence, one place.
 */
export function dcaSplitDescription(contributionUsd: number, cadenceWord: string | undefined, occasionalSource?: "new_usdc" | "manual" | null): string {
  if (occasionalSource === "new_usdc") return `You have ${usd0(contributionUsd)} of new USDC in your wallet. Split it as shown below to move your portfolio toward your target allocation.`;
  if (occasionalSource === "manual") return `Split your ${usd0(contributionUsd)} contribution as shown below to move your portfolio toward your target allocation.`;
  return `Split your ${usd0(contributionUsd)} ${cadenceWord ?? "monthly"} contribution as shown below to move your portfolio toward your target allocation.`;
}

/** "$200 to SOL, $400 to BTC, $250 to ETH and $150 to USDC" — the whole split, for the review's why-copy. */
function legListText(legs: ReadonlyArray<{ targetId: ContributionLegTargetId; usd: number }>): string {
  const parts = legs.map((l) => `${usd0(l.usd)} to ${LEG[l.targetId].symbol}`);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** How each asset is bought or held (Ashot, 2026-12-07) — said once, in the review. */
function howText(legs: ReadonlyArray<{ targetId: ContributionLegTargetId }>): string {
  const has = (id: ContributionLegTargetId) => legs.some((l) => l.targetId === id);
  const others = (["btc", "eth"] as const).filter(has).map((id) => LEG[id].symbol);
  return [
    has("sol") ? "Buy SOL with USDC in your wallet." : null,
    has("paxg") ? DCA_GOLD_HOW_TEXT : null,
    has("usdc") ? "Keep the USDC part as USDC." : null,
    others.length > 0 ? `Buy ${others.join(" and ")} where you hold ${others.length > 1 ? "them" : "it"}, then update the amount under External Holdings.` : null,
  ].filter(Boolean).join(" ");
}

export function buildContributionSplitCards(
  split: ContributionAllocationSplit,
  prices: ContributionLegPrices,
  progress?: DcaCardProgress | null,
): ContributionSplitCardsResult {
  // The whole split of this contribution, in the card's order. An asset already done this period (applies === false
  // on a period record's leg) is still listed — marked done — so the card always adds up to the contribution.
  const legs = LEG_ORDER.flatMap((id) => split.legs.filter((l) => l.targetId === id));
  if (legs.length === 0 || !legs.some((l) => l.applies)) return { cards: [], contributionReviewById: {} };

  const C = split.contributionUsd;
  const cadence = split.cadenceWord ?? "monthly";
  const occasional = split.occasionalSource ? { source: split.occasionalSource, contributionUsd: C } : null;
  const title = dcaCardTitle(split.cadenceWord, split.schedule?.dueAtMs, occasional);
  // Each asset's share of THIS contribution, in whole percents that total 100 (the amounts are the split's own).
  const shares = roundToExactTotal(legs.map((l) => (C > 0 ? (l.usd / C) * 100 : 0)), 100, 1);
  // RWA target (stage 5): the three shares of the whole portfolio, as on the Dashboard card — never the two-way split.
  const allocation = split.rwa
    ? DCA_THREE_SHARES_TEXT.replace("{crypto}", pct1(split.rwa.portfolioCryptoPct)).replace("{stable}", pct1(split.rwa.portfolioStablePct)).replace("{rwa}", pct1(split.rwa.targetRwaPct))
    : `${pct1(split.targetCryptoPct)}% crypto / ${pct1(split.targetStablePct)}% stablecoin`;
  // PARTIALLY COMPLETED (some investment actions are done): the card says what is invested and what remains, shows
  // how far along it is, and its button continues. PENDING: the standard card.
  const partial = progress?.status === "partially_completed";
  const remaining = legs.filter((l) => l.applies).map((l) => LEG[l.targetId].symbol);
  const remainingList = remaining.length <= 1 ? remaining[0] ?? "" : `${remaining.slice(0, -1).join(", ")} and ${remaining[remaining.length - 1]}`;
  // "December target" for a monthly plan with a schedule (the month the period is due, UTC); else "weekly target" etc.
  const targetWord = cadence === "monthly" && split.schedule
    ? new Date(split.schedule.dueAtMs).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })
    : cadence;
  // PAXG is all that is left to do (USDC is kept by itself once the rest is done).
  const onlyGoldLeft = legs.some((l) => l.applies && l.targetId === "paxg") && legs.every((l) => !l.applies || l.targetId === "paxg" || l.targetId === "usdc");
  const description = partial && progress
    ? `You’ve invested ${usd0(progress.completedUsd)} of your ${usd0(C)} ${occasional ? "contribution" : `${targetWord} target`}. ${progress.goldAtTarget && onlyGoldLeft ? DCA_GOLD_SKIP_TO_FINISH_TEXT : `You have ${usd0(progress.remainingUsd)} left to invest in ${remainingList}.`}`
    : dcaSplitDescription(C, cadence, split.occasionalSource);
  const ctaLabel = partial ? CONTRIBUTION_DCA_CONTINUE_LABEL : CONTRIBUTION_DCA_CTA_LABEL;

  const skipped = (l: { targetId: ContributionLegTargetId; applies: boolean }) => progress?.goldSkipped === true && l.targetId === "paxg" && !l.applies;
  const allRows: SuggestionAllocationRow[] = legs.map((l, i) => ({
    symbol: LEG[l.targetId].symbol,
    icon: LEG[l.targetId].icon,
    shareText: `${shares[i]}%`,
    // A fulfilled asset shows the value RECORDED when it was done; one still to do, its planned amount.
    amountText: usd0(l.applies || skipped(l) ? l.usd : progress?.executedUsdById[l.targetId] ?? l.usd),
    ...(l.applies ? {} : { done: true }),
    // Once part of the period is done, or PAXG is skipped (2026-12-28), every row says where it stands (Ashot, 2026-12-07); the card shows no %.
    ...(skipped(l) ? { statusText: DCA_GOLD_SKIPPED_LABEL } : partial || progress?.goldSkipped === true ? { statusText: l.applies ? "Remaining" : "Completed" } : {}),
  }));
  // What is still to do first; the parts done move to the bottom (Ashot, 2026-12-07).
  const rows = [...allRows.filter((r) => !r.done), ...allRows.filter((r) => r.done)];
  const rowsSpoken = rows.map((r) => `${r.symbol}, ${r.amountText}${r.statusText ? `, ${r.statusText.toLowerCase()}` : ""}`).join("; ");

  const card: SuggestionCardState = {
    id: CONTRIBUTION_DCA_CARD_ID,
    title,
    type: "dca_buy",
    category: "contribution_plan",
    badge: "",
    is_top_pick: false,
    status: "active",
    actionability: "actionable",
    severity: "info",
    description,
    // The asset rows carry the amounts; there is no separate impact line.
    impact_text: "",
    allocationRows: rows,
    // ALWAYS SHOWN (2026-12-07), "$0 invested" included — like the review. From the period's records when there are
    // any; without a schedule (Demo), from the parts as they stand.
    progress: (() => {
      const p = progress ?? (() => {
        const completedUsd = legs.filter((l) => !l.applies).reduce((t, l) => t + l.usd, 0);
        const remainingUsd = legs.filter((l) => l.applies).reduce((t, l) => t + l.usd, 0);
        const total = completedUsd + remainingUsd;
        return { completedUsd, remainingUsd, percent: total > 0 ? Math.min(99, Math.round((completedUsd / total) * 100)) : 0 };
      })();
      return { percent: p.percent, completedText: `${usd0(p.completedUsd)} invested`, remainingText: `${usd0(p.remainingUsd)} remaining` };
    })(),
    tag: "DCA",
    accessibleCtaLabel: `${ctaLabel}: ${title}. ${description} ${rowsSpoken}.`,
    cta: { label: ctaLabel, action: null, executes_transaction: false, requires_wallet_signature: false, completion_on_click: false },
  };

  const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const review: ContributionPlanReviewDetails = {
    title,
    summaryRows: [],
    // The total first, then one card per asset: its share, and its amount in tokens over dollars when a price is known.
    keyMetrics: [
      { label: "Total contribution", value: usd0(C) },
      ...legs.map((l, i) => {
        const c = LEG[l.targetId];
        // USDC is a dollar stablecoin — its unit price is 1 by definition, so it never needs a price feed.
        const price = l.targetId === "usdc" ? 1 : prices[l.targetId];
        const label = `${c.symbol} · ${shares[i]}%${l.applies ? "" : skipped(l) ? ` · ${DCA_GOLD_SKIPPED_LABEL}` : " · Done"}`;
        return price && price > 0
          ? { label, value: `${(l.usd / price).toLocaleString("en-US", { maximumFractionDigits: c.decimals })} ${c.symbol}`, subValue: usd0(l.usd) }
          : { label, value: usd0(l.usd) };
      }),
    ],
    whySection: {
      title: "Why this plan",
      body: `Your ${usd0(C)} ${occasional ? "" : `${cadence} `}contribution is split to match your financial plan: ${legListText(legs)}. ${split.rwa && !split.rwa.reached ? DCA_THREE_SHARES_TOWARD_TEXT.replace("{shares}", allocation) : `This keeps your portfolio at your recommended ${allocation} allocation.`} ${howText(legs)}`,
    },
    safetyBufferSection: { title: "Safety Buffer", rows: [{ label: "Status", value: "Preserved" }] },
    fundingSection: {
      title: "Funding source",
      rows: split.schedule
        ? [
            { label: "Source", value: "This period's contribution" },
            { label: "Scheduled", value: day(split.schedule.dueAtMs) },
            { label: "Next contribution", value: day(split.schedule.nextDueAtMs) },
          ]
        : occasional
          ? [{ label: "Source", value: occasional.source === "new_usdc" ? "New USDC in your wallet" : "Your contribution" }]
          : [
              { label: "Source", value: "Upcoming contribution" },
              { label: "Timing", value: "Expected future contribution" },
            ],
    },
    readOnlyNotice: CONTRIBUTION_PLAN_READ_ONLY_NOTICE,
    closeLabel: "Close",
    executionControlsPresent: false,
    focusedLayout: true,
  };

  return { cards: [card], contributionReviewById: { [card.id]: review } };
}

/* ------------------------------------------------------------------ *
 * The completed period
 * ------------------------------------------------------------------ */

/** "Monthly Investment Complete" — the heading follows the contribution frequency, in the cards' Title Case. */
export function dcaCompletedTitle(cadenceWord: string | undefined): string {
  return `${titleCase(cadenceWord ?? "monthly")} Investment Complete`;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const unit = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * "Next DCA in 25 days" — the time until the next scheduled contribution, as of `nowMs`. Whole units, rounded up, so
 * it never reads "in 0 days": days while more than a day is left, then hours, then minutes. Once the date has
 * arrived it says so (the rail replaces the card with the new contribution at that moment).
 */
export function dcaCountdownText(nextDueAtMs: number, nowMs: number): string {
  const left = nextDueAtMs - nowMs;
  if (!Number.isFinite(left) || left <= 0) return "Next DCA is due";
  if (left > DAY_MS) return `Next DCA in ${unit(Math.ceil(left / DAY_MS), "day")}`;
  if (left > HOUR_MS) return `Next DCA in ${unit(Math.ceil(left / HOUR_MS), "hour")}`;
  if (left > MINUTE_MS) return `Next DCA in ${unit(Math.ceil(left / MINUTE_MS), "minute")}`;
  return "Next DCA in less than a minute";
}

/**
 * THE COMPLETED STATE (Ashot, 2026-12-07): once every planned asset is fulfilled the DCA card gives way to this
 * compact, informational one — no asset rows, no button — listed LAST in the feed. It states the total invested
 * (the recorded values, never recalculated) and counts down to the next scheduled contribution. It is built from the
 * current period's record only, so there is never more than one, and when the next period opens it is simply no
 * longer produced: the new actionable DCA card takes its place.
 */
export function buildDcaCompletedCard(args: { cadenceWord?: string; investedUsd: number; nextDueAtMs: number }): SuggestionCardState {
  const title = dcaCompletedTitle(args.cadenceWord);
  const description = `You’ve invested ${usd0(args.investedUsd)} according to your financial plan.`;
  return {
    id: CONTRIBUTION_DCA_COMPLETED_CARD_ID,
    title,
    type: CONTRIBUTION_DCA_COMPLETED_CARD_TYPE,
    category: "contribution_plan",
    badge: "",
    is_top_pick: false,
    status: "active",
    actionability: "informational",
    severity: "info",
    description,
    impact_text: "",
    nextDcaAtMs: args.nextDueAtMs,
    tag: "DCA",
    // An empty label: informational cards render no button.
    cta: { label: "", action: null, executes_transaction: false, requires_wallet_signature: false, completion_on_click: false },
  };
}
