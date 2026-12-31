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
 *   PAXG       RWA target only (stage 5, 2026-12-24). Like SOL, bought with USDC. When it cannot be bought now, its button
 *              stays, disabled, with the reason, and "Skip PAXG" lets the user close the period without it (a standing
 *              owner decision, as passed on to the preparer, not a quotation: if gold cannot be bought that day the user
 *              may skip the gold part and the month can close). A skipped part is recorded at $0 and its dollars stay USDC.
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
import { GOLD_NOT_OPENED_TEXT, type GoldNotOpenedWhy } from "../state/approvedCopy";
import { roundToExactTotal, type ContributionLegTargetId } from "./contributionAllocationSplit";
import { dcaCardTitle, dcaSplitDescription, type ContributionLegPrices } from "./contributionSplitSuggestion";
import { CONTRIBUTION_PLAN_READ_ONLY_NOTICE, type ContributionPlanReviewDetails } from "./contributionPlanReviewDetails";
import { GET_USDC_MOONPAY_URL, type DcaUsdcFunding } from "./dcaUsdcFunding";
import { GOLD_PLAN_MAX_PURCHASE_USD, GOLD_PLAN_MIN_PURCHASE_USD, type GoldPurchaseBlock } from "./goldPlanPolicy";
import {
  DCA_GOLD_AFTER_SOL_NOTE, DCA_GOLD_KEEPS_CRYPTO_INFO, DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO, DCA_BALANCE_UPDATING_REASON, DCA_GOLD_CONFIRMING_NOTE, DCA_GOLD_UNCLEAR_NOTE, DCA_GOLD_LEFT_UNCLEAR_NOTE, DCA_GOLD_LEFT_UNCLEAR_AFTER_SOL_NOTE, DCA_SOL_LAST_FAILED_NOTE, DCA_GOLD_LAST_FAILED_NOTE, DCA_GOLD_LAST_FAILED_AFTER_SOL_NOTE, DCA_GOLD_LIMIT_INFO, DCA_GOLD_LIMIT_INFO_LABEL, DCA_DISCARDED_TOAST, DCA_DISCARD_HINT, DCA_REST_SKIPPED_TOAST, DCA_SKIP_REST_HINT, DCA_GOLD_NEXT_PLAN_INFO, DCA_GOLD_SMALL_INFO, DCA_GOLD_STARTED_INFO, DCA_GOLD_NO_PRICE_INFO, DCA_GOLD_NO_PRICE_INFO_LABEL, DCA_GOLD_NO_PRICE_RETURNS, DCA_GOLD_REVIEW_TITLE, DCA_GOLD_REVIEW_WHY, DCA_NEXT_PLAN_WAITS_REASON, DCA_OTHER_PURCHASE_REASON, DCA_GOLD_NEEDS_USDC_REASON, DCA_GOLD_SKIP_LABEL, DCA_GOLD_SKIPPED_LABEL, DCA_GOLD_SWAP_LABEL,
  DCA_GOLD_CUT_INFO, DCA_GOLD_TARGET_REACHED_REASON, DCA_GOLD_SKIPPED_INFO_LABEL, DCA_GOLD_SKIPPED_RWA_OFF_INFO, DCA_GOLD_UNAVAILABLE_REASON, DCA_GOLD_CANT_SELL_REASON,
} from "../state/approvedCopy";

/** Key of the SOL purchase's own review and swap action (`contributionReviewById` / `swapActionById`). */
export const DCA_SOL_ACTION_ID = "contribution_dca:sol";
/** Key of the PAXG purchase's swap action (RWA target, stage 5). Made only while the purchase button is switched on. */
export const DCA_GOLD_ACTION_ID = "contribution_dca:paxg";

export type DcaLegState = "open" | "needs_usdc" | "confirming" | "done";
/**
 * swap         Buy SOL — the in-app swap review;
 * buy_usdc     Buy USDC on Moonpay — a link straight to MoonPay (`href`), opened in a new tab;
 * confirm_buy  Record BTC Buy — marks the part bought, adding its amount to the hand-entered holding (`confirm`);
 * manual_entry Update BTC — the hand-entry editor; only when no price is known to work the amount out;
 * skip         Skip PAXG — RWA target only (stage 5): closes the PAXG part without a purchase. It moves nothing.
 */
export type DcaLegActionKind = "swap" | "buy_usdc" | "confirm_buy" | "manual_entry" | "skip";

export interface DcaReviewLeg {
  targetId: ContributionLegTargetId;
  symbol: string;
  /** Token icon file name (assets/icons/token). */
  icon: string;
  /** "32%" — this asset's share of the contribution. */
  shareText: string;
  /** "$320" */
  amountText: string;
  /** Why the amount is what it is, behind an info icon beside it: a PAXG part held at the purchase limit. */
  amountInfo?: { label: string; text: string };
  /** "≈ 1.6 SOL" when a price is known. */
  tokenText: string | null;
  state: DcaLegState;
  /** One line: how this part is done, or what it is waiting for. "" for one bought or recorded ("Allocated" says it), and for PAXG that cannot be bought now (its button says why) (2026-12-28). */
  note: string;
  /** The note says a purchase failed: a warning icon stands before it (owner, 2026-12-29). */
  noteWarning?: boolean;
  /** …and that sentence on its own: it is in the error colour, what follows it in the note is not (owner, 2026-12-29). */
  noteFailed?: string;
  /**
   * The row's one action — null once the part is done, and for a part that needs no action and is not counted yet
   * (state "open": an occasional contribution's USDC, kept once the rest is done). `disabledReason`: shown, not
   * usable, and why.
   */
  action: { kind: DcaLegActionKind; label: string; disabledReason?: string; href?: string } | null;
  /** confirm_buy: the token amount to add to the holding ("0.0019"), and the value recorded for it. */
  confirm?: { addAmount: string; valueUsd: number };
  /** A part done with "Record BTC Buy": it can be taken back. `addAmount` is what Cancel removes from the holding. Without it: a skipped PAXG part. */
  undo?: { label: string; addAmount?: string };
  /** The PAXG part cannot be bought now: a second action beside its disabled button (RWA target, stage 5). */
  skip?: { kind: "skip"; label: string };
  /** What a done part says in place of "Allocated": a skipped PAXG part. */
  doneLabel?: string;
  /** Beside `doneLabel`, an info icon that says why (PAXG skipped by the app, not by a press on Skip). */
  doneInfo?: { label: string; text: string };
}

export interface DcaReview {
  cardId: string;
  title: string;
  intro: string;
  legs: DcaReviewLeg[];
  /** RWA target only: PAXG is not in this plan because its price could not be loaded — a grey row with "—" after the parts, and why. */
  leftOut?: { symbol: string; icon: string; amountText: string; why: GoldLeftOut; info: { label: string; text: string } };
  /** Short on USDC for the Solana part: what is missing, and that BTC / ETH are not affected. */
  /** `buy`: the banner's own "Buy USDC on Moonpay" (2026-12-07), straight to MoonPay in a new tab. */
  fundingNotice: { title: string; description: string; buy: { label: string; href: string } } | null;
  /** Set when the contribution cannot go ahead right now: every action is withheld. */
  paused: { title: string; description: string; /** Prices did not load: the notice offers Refresh. */ refresh?: boolean } | null;
  /** Every part is done. */
  completed: boolean;
  /** An occasional contribution (no schedule): closing its finished review lets the next one open at once. */
  occasional: boolean;
  /** One line above the rows (withGoldNotOpened). */
  planNote?: string;
  /** The line withGoldNotOpened added, wherever it stands: read out to a screen reader too. */
  planSaid?: string;
  /** The next plan waits for new USDC: the wallet is read again once this one is over. */
  nextNeedsUsdc?: boolean;
  /**
   * OCCASIONAL contributions only (2026-12-08): they never lapse on a date, so the review can end one. What was done
   * stays done; the parts still to do are dropped. null for a scheduled contribution, and once everything is done.
   */
  /** `closedText`: no plan takes this one's place, so the review closes and this is said (owner, 2026-12-29). */
  cancel: { label: string; description: string; closedText?: string; /** The wallet read is incomplete: it waits for the next one. */ disabled?: boolean } | null;
  /** What is invested (recorded values), what remains, and how far along — always shown, $0 invested included. */
  progress: { percent: number; completedText: string; remainingText: string };
}

const LEG: Record<ContributionLegTargetId, { symbol: string; icon: string; decimals: number }> = {
  sol: { symbol: "SOL", icon: "sol.svg", decimals: 4 },
  btc: { symbol: "BTC", icon: "btc.svg", decimals: 6 },
  eth: { symbol: "ETH", icon: "eth.svg", decimals: 4 },
  usdc: { symbol: "USDC", icon: "usdc.svg", decimals: 0 },
  paxg: { symbol: "PAXG", icon: "paxg.svg", decimals: 6 },
};
/** PAXG right after SOL (owner, 2026-12-29): both are bought here; BTC and ETH are bought elsewhere and recorded. */
const LEG_ORDER: readonly ContributionLegTargetId[] = ["sol", "paxg", "btc", "eth", "usdc"];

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
 * With no amount in the goal nothing takes its place until more USDC arrives: the review closes (`closedText`, 2026-12-29).
 */
export const DCA_DISCARD_PLAN_LABEL = "Discard Plan";
export const DCA_SKIP_REMAINING_LABEL = "Skip Remaining";
const DCA_USDC_UNAVAILABLE = "Your USDC balance isn’t available right now.";
/** Said on hover of the "Pending" button only, for SOL and PAXG alike (owner, 2026-12-29: "show it only when user hovers the Pending button"). */
export const DCA_SOL_CONFIRMING_NOTE = "Your SOL purchase was sent and is being confirmed.";
/** The SOL row's button while that purchase is being confirmed: a spinner and this word (Ashot, 2026-12-07). */
export const DCA_SOL_PENDING_LABEL = "Pending";
/** "Swap USDC for SOL" getting the swap review ready — spinner + this label (2026-12-07; like "Preparing Deposit"). */
export const DCA_SOL_PREPARING_LABEL = "Preparing Swap";
export const DCA_PAUSED_BUFFER = {
  title: "Top up your Safety Buffer first",
  description: "Your Safety Buffer is no longer fully funded, so this contribution is on hold. It continues once the buffer is covered.",
};
export const DCA_PAUSED_OTHER = {
  title: "This contribution is on hold",
  description: "Your portfolio has changed since this plan was made. Close this review and check your suggestions.",
};

/** Nothing changed: the prices did not load (approved 2026-12-28, "yes, build the Refresh button, wording ok"). */
export const DCA_PAUSED_PRICES = {
  title: "This contribution is on hold",
  description: "We couldn’t load some prices. You can continue once they load.",
  refresh: true,
};

/** The wallet's USDC could not be read (owner, 2026-12-29: "yes, use the new text"). Refresh reads it again. */
export const DCA_PAUSED_USDC = {
  title: "This contribution is on hold",
  description: "We couldn’t read your USDC balance. You can continue once it loads.",
  refresh: true,
};
export type DcaPauseReason = "safety_buffer" | "prices" | "usdc" | "other";
const PAUSED: Record<DcaPauseReason, NonNullable<DcaReview["paused"]>> = { safety_buffer: DCA_PAUSED_BUFFER, prices: DCA_PAUSED_PRICES, usdc: DCA_PAUSED_USDC, other: DCA_PAUSED_OTHER };

/** Whether the wallet's eligible USDC covers the SOL purchase on its own (the USDC part does not have to be covered). */
export function dcaSolPurchaseFunded(funding: DcaUsdcFunding | null | undefined): boolean {
  return funding != null && funding.solUsd > 0 && funding.availableEligibleUsd + 0.005 >= funding.solUsd;
}

/**
 * The PAXG purchase (RWA target, stage 5). SOL FIRST (owner, 2026-12-24: "sol should be the priority"): it is covered only by
 * the USDC left after the SOL purchase still to do, so PAXG never takes USDC that SOL needs. (A SOL purchase already sent is
 * committed, not in `solUsd`.) Before this answer each purchase was covered on its own.
 */
export function dcaGoldPurchaseFunded(funding: DcaUsdcFunding | null | undefined): boolean {
  return funding?.goldUsd != null && funding.availableEligibleUsd + 0.005 >= funding.solUsd + funding.goldUsd;
}

const withMax = (text: string): string => text.replace("{max}", usd(GOLD_PLAN_MAX_PURCHASE_USD));

/** The crypto parts the grey PAXG row may name (owner, 2026-12-31: "4. agree"): exactly SOL, BTC or ETH. */
export type GoldKeptPartId = "sol" | "btc" | "eth";
const GOLD_KEPT_PART_NAME: Record<GoldKeptPartId, "SOL" | "BTC" | "ETH"> = { sol: "SOL", btc: "BTC", eth: "ETH" };
const isGoldKeptPartId = (id: ContributionLegTargetId): id is GoldKeptPartId => id === "sol" || id === "btc" || id === "eth";
/**
 * The ONE crypto part that would fall under its $50 beside PAXG, for the sentence that names it. Null with none, with two or
 * more ("covers both" would be untrue: `goldKeptPartsAreSeveral`), or with a part the sentence may not name.
 */
export function goldKeptPartToName(forIds: readonly ContributionLegTargetId[]): GoldKeptPartId | null {
  const id = forIds.length === 1 ? forIds[0] : null;
  return id != null && isGoldKeptPartId(id) ? id : null;
}
/**
 * TWO OR MORE of the plan's crypto parts would fall under their $50 beside PAXG (owner, 2026-12-31: "Yes, I approve"): the
 * row has the sentence that names none of them. Only SOL, BTC and ETH count; with any other part there are no approved words.
 */
export function goldKeptPartsAreSeveral(forIds: readonly ContributionLegTargetId[]): boolean {
  return forIds.length >= 2 && forIds.every(isGoldKeptPartId);
}
/** What the grey PAXG row may say of the parts that keep their $50: the one part to name, "several" (two or more), or null: no row. */
export function goldKeptPartsToSay(forIds: readonly ContributionLegTargetId[]): GoldKeptPartId | "several" | null {
  return goldKeptPartToName(forIds) ?? (goldKeptPartsAreSeveral(forIds) ? "several" : null);
}

/** Why PAXG is not in this plan. `returns`: no price now, and it joins by itself once the price is back. `forId`: the one part that keeps its $50, or "several": two or more do. */
export type GoldLeftOut = { kind: "no_price"; returns: boolean } | { kind: "small"; partUsd: number } | { kind: "keeps_crypto"; partUsd: number; forId: GoldKeptPartId | "several" } | { kind: "next_plan" } | { kind: "started" };
const goldKeepsCryptoText = (partUsd: number, forId: GoldKeptPartId | "several"): string =>
  forId === "several" ? DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO.replace("{part}", usd(partUsd))
    : DCA_GOLD_KEEPS_CRYPTO_INFO.replace("{part}", usd(partUsd)).replace("{asset}", GOLD_KEPT_PART_NAME[forId]);
const goldLeftOutText = (why: GoldLeftOut): string =>
  why.kind === "small" ? DCA_GOLD_SMALL_INFO.replace("{part}", usd(why.partUsd)).replaceAll("{min}", usd(GOLD_PLAN_MIN_PURCHASE_USD))
    : why.kind === "keeps_crypto" ? goldKeepsCryptoText(why.partUsd, why.forId)
    : why.kind === "next_plan" ? DCA_GOLD_NEXT_PLAN_INFO
    : why.kind === "started" ? DCA_GOLD_STARTED_INFO
    : why.returns ? `${DCA_GOLD_NO_PRICE_INFO} ${DCA_GOLD_NO_PRICE_RETURNS}` : DCA_GOLD_NO_PRICE_INFO;
const goldLeftOutRow = (why: GoldLeftOut): NonNullable<DcaReview["leftOut"]> => ({
  symbol: LEG.paxg.symbol, icon: LEG.paxg.icon, amountText: "—", why,
  info: { label: DCA_GOLD_NO_PRICE_INFO_LABEL, text: goldLeftOutText(why) },
});

const withDisabled = (disabled: boolean, cancel: DcaReview["cancel"]): DcaReview["cancel"] => (cancel && disabled ? { ...cancel, disabled } : cancel);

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
  /** The last SOL purchase bought nothing (solLastFailed). */
  solLastFailed?: boolean;
  prices: ContributionLegPrices;
  paused?: DcaPauseReason | null;
  /** An occasional contribution: what opened it. The copy names no frequency, and the review can end it. */
  occasionalSource?: "new_usdc" | "manual" | null;
  /**
   * The USER has completed a part of it (SOL bought in the app, a BTC / ETH buy recorded) — USDC that was simply
   * already in the wallet does not count. Absent: read from the parts as they stand.
   */
  actedOn?: boolean;
  /** Occasional, with no amount in the goal: once this plan is ended, the next one waits for more USDC. */
  nextNeedsUsdc?: boolean;
  readPartial?: boolean;
  /**
   * RWA target only (stage 5). `block`: why an open PAXG part cannot be bought now (null: it can); `skipped`: it was
   * skipped.
   */
  gold?: { block: GoldPurchaseBlock | null; swapReady: boolean; skipped: boolean; /** The skip can be taken back: not once RWA is off or at its target, which skips it again. */ canUnskip?: boolean; /** The planned amount, when less is offered now ("stop at the target"). */ cutFromUsd?: number; /** Why not. */ skipFixedBy?: "rwa_off" | "target_reached"; /** Sent, not confirmed. */ confirming?: boolean; /** …and that for some minutes now (goldSwapUnclear). */ unclear?: boolean; /** An earlier one was never confirmed, and PAXG can be bought again (goldLeftUnclear). */ leftUnclear?: boolean; /** The last one bought nothing (goldLastFailed). */ lastFailed?: boolean; /** The purchase limit decided the amount (goldPartAtLimit). */ atLimit?: boolean };
  /** RWA is on and this plan has no PAXG part: the review says why (goldLeftOutForPrice, goldLeftOutWhy). */
  goldLeftOut?: GoldLeftOut | null;
  /** One purchase at a time (inAppPurchaseUnsettled): the part whose button waits while the other purchase is being settled. */
  waitsForOther?: "sol" | "paxg" | null;
  /** That other purchase is finished: only the wallet's new balance is waited for. */
  otherFinished?: boolean;
  /** The next period has begun, and opens once the PAXG purchase is settled: nothing else of this one can be bought. */
  nextPlanWaits?: boolean;
}): DcaReview | null {
  const legs = LEG_ORDER.flatMap((id) => args.legs.filter((l) => l.targetId === id));
  if (legs.length === 0) return null;
  const C = args.contributionUsd;
  const cadence = args.cadenceWord ?? "monthly";
  const shares = roundToExactTotal(legs.map((l) => (C > 0 ? (l.usd / C) * 100 : 0)), 100, 1);
  const f = args.funding;
  const paused = args.paused ? PAUSED[args.paused] : null;
  const shortUsd = f ? f.shortfallUsd : 0;

  const waitReason = args.otherFinished ? DCA_BALANCE_UPDATING_REASON : DCA_OTHER_PURCHASE_REASON;
  const rows: DcaReviewLeg[] = legs.map((l, i): DcaReviewLeg => {
    const row = rowOf(l, i);
    const failed = [DCA_SOL_LAST_FAILED_NOTE, DCA_GOLD_LAST_FAILED_NOTE].find((text) => row.note.startsWith(text));
    return failed ? { ...row, noteWarning: true, noteFailed: failed } : row;
  });
  function rowOf(l: (typeof legs)[number], i: number): DcaReviewLeg {
    const c = LEG[l.targetId];
    const price = l.targetId === "usdc" ? null : args.prices[l.targetId];
    const base = {
      targetId: l.targetId, symbol: c.symbol, icon: c.icon,
      // A part that is done shows the value recorded when it was done — never one recalculated from today's price.
      shareText: `${shares[i]}%`, amountText: usd(!l.open && typeof l.executedUsd === "number" ? l.executedUsd : l.usd),
      tokenText: l.open && price && price > 0 ? `≈ ${(l.usd / price).toLocaleString("en-US", { maximumFractionDigits: c.decimals })} ${c.symbol}` : null,
      ...(l.targetId === "paxg" && l.open && args.gold?.cutFromUsd != null ? { amountInfo: { label: DCA_GOLD_LIMIT_INFO_LABEL.replace("{max}", usd(l.usd)), text: DCA_GOLD_CUT_INFO.replace("{planned}", usd(args.gold.cutFromUsd)).replace("{amount}", usd(l.usd)).replace("{rest}", usd(cents(args.gold.cutFromUsd - l.usd))) } }
        : l.targetId === "paxg" && l.open && args.gold?.atLimit ? { amountInfo: { label: withMax(DCA_GOLD_LIMIT_INFO_LABEL), text: withMax(DCA_GOLD_LIMIT_INFO) } } : {}),
    };
    if (l.targetId === "sol") {
      if (!l.open) return { ...base, state: "done", note: "", action: null };
      const solNote = args.solLastFailed ? DCA_SOL_LAST_FAILED_NOTE : ""; // The plain "Swap $960 of USDC for SOL" is gone (owner, 2026-12-28: "I think it's obvious").
      // Sent, not confirmed: the button stays, and cannot send the same purchase a second time.
      if (args.solConfirming) {
        return { ...base, state: "confirming", note: "", action: { kind: "swap", label: DCA_SOL_SWAP_LABEL, disabledReason: DCA_SOL_CONFIRMING_NOTE } };
      }
      if (args.waitsForOther === "sol") return { ...base, state: "open", note: solNote, action: { kind: "swap", label: DCA_SOL_SWAP_LABEL, disabledReason: args.nextPlanWaits && !args.otherFinished ? DCA_NEXT_PLAN_WAITS_REASON : waitReason } };
      if (dcaSolPurchaseFunded(f) && args.solSwapReady) {
        return { ...base, state: "open", note: solNote, action: { kind: "swap", label: DCA_SOL_SWAP_LABEL } };
      }
      // Not enough eligible USDC for the SOL amount: the button stays, and says what is missing.
      const missing = f ? cents(Math.max(0, l.usd - f.availableEligibleUsd)) : null;
      const reason = missing != null && missing > 0 ? `Add ${usd(missing)} of USDC to your wallet to buy SOL.` : DCA_USDC_UNAVAILABLE;
      return {
        ...base, state: "needs_usdc",
        note: f ? `${args.solLastFailed ? `${solNote} ` : ""}Needs ${usd(l.usd)} of USDC in your wallet. ${usd(f.availableEligibleUsd)} is available.` : solNote,
        action: { kind: "swap", label: DCA_SOL_SWAP_LABEL, disabledReason: reason },
      };
    }
    if (l.targetId === "paxg") {
      const g = args.gold;
      if (!l.open) {
        return g?.skipped
          ? { ...base, amountText: usd(l.usd), state: "done", note: "", action: null, doneLabel: DCA_GOLD_SKIPPED_LABEL, ...(g.canUnskip ? { undo: { label: DCA_CANCEL_BUY_LABEL } } : {}),
              ...(g.skipFixedBy ? { doneInfo: { label: DCA_GOLD_SKIPPED_INFO_LABEL, text: g.skipFixedBy === "rwa_off" ? DCA_GOLD_SKIPPED_RWA_OFF_INFO : DCA_GOLD_TARGET_REACHED_REASON } } : {}) }
          : { ...base, state: "done", note: "", action: null };
      }
      const swap = { kind: "swap" as const, label: DCA_GOLD_SWAP_LABEL };
      // Said first, before why the button waits. The plain "Swap $40 of USDC for PAXG" is gone (owner, 2026-12-28).
      const last = g?.leftUnclear ? DCA_GOLD_LEFT_UNCLEAR_NOTE : g?.lastFailed ? DCA_GOLD_LAST_FAILED_NOTE : null;
      const also = (note: string) => (last ? `${last} ${note}` : note);
      const swapNote = last ?? "";
      const afterSol = g?.leftUnclear ? DCA_GOLD_LEFT_UNCLEAR_AFTER_SOL_NOTE : g?.lastFailed ? DCA_GOLD_LAST_FAILED_AFTER_SOL_NOTE : DCA_GOLD_AFTER_SOL_NOTE;
      // Sent, not confirmed: as the SOL row. It can be neither sent again nor skipped.
      if (g?.confirming) return { ...base, state: "confirming", note: g.unclear ? DCA_GOLD_UNCLEAR_NOTE : "", action: { ...swap, disabledReason: DCA_GOLD_CONFIRMING_NOTE } };
      // Cannot be bought now (or nothing says it can): the button stays, disabled, and the part may be skipped.
      const block = g ? g.block : "unavailable";
      if (block != null) {
        const reached = block === "target_reached";
        return { ...base, state: "open", note: last ?? "", action: { ...swap, disabledReason: reached ? DCA_GOLD_TARGET_REACHED_REASON : block === "cant_sell" ? DCA_GOLD_CANT_SELL_REASON : DCA_GOLD_UNAVAILABLE_REASON }, skip: { kind: "skip", label: DCA_GOLD_SKIP_LABEL } };
      }
      if (args.waitsForOther === "paxg") return { ...base, state: "open", note: swapNote, action: { ...swap, disabledReason: waitReason } };
      if (dcaGoldPurchaseFunded(f) && g?.swapReady) return { ...base, state: "open", note: swapNote, action: swap };
      // Not enough USDC: exactly as the SOL row — what is missing, and no skip (it can be bought once the USDC is there).
      // SOL first: what is missing is counted after the SOL purchase still to do, and the row says so.
      const missing = f ? cents(Math.max(0, f.solUsd + l.usd - f.availableEligibleUsd)) : null;
      return {
        ...base, state: "needs_usdc",
        note: !f ? swapNote : f.solUsd > 0 ? afterSol.replace("{amount}", usd(l.usd)) : also(`Needs ${usd(l.usd)} of USDC in your wallet. ${usd(f.availableEligibleUsd)} is available.`),
        action: { ...swap, disabledReason: missing != null && missing > 0 ? DCA_GOLD_NEEDS_USDC_REASON.replace("{amount}", usd(missing)) : DCA_USDC_UNAVAILABLE },
      };
    }
    if (l.targetId === "usdc") {
      // No sentence on this row (Ashot, 2026-12-29: "let's remove 'Keep $132 in USDC in your wallet.'").
      // Nothing to buy. Held once the wallet has the USDC for everything still planned on Solana…
      // …except in an OCCASIONAL contribution, where it is counted LAST (2026-12-08): while other parts are still to
      // do it is simply what will be kept — not yet "Allocated", no button, and nothing in the progress for it.
      if (l.open && args.occasionalSource && f != null && shortUsd === 0) return { ...base, state: "open", note: "", action: null };
      if (!l.open || (f != null && shortUsd === 0)) return { ...base, state: "done", note: "", action: null };
      // Straight to MoonPay (Ashot, 2026-12-07): the row's button is the purchase itself, not another review.
      const buy = { kind: "buy_usdc" as const, label: DCA_BUY_USDC_LABEL, href: GET_USDC_MOONPAY_URL };
      if (f == null) return { ...base, state: "needs_usdc", note: "", action: { ...buy, disabledReason: DCA_USDC_UNAVAILABLE } };
      return { ...base, state: "needs_usdc", note: "", action: buy };
    }
    // BTC / ETH — never read the USDC funding figures.
    if (!l.open) {
      // Done with "Record BTC Buy": it can be taken back with Cancel.
      return l.addedAmount
        ? { ...base, state: "done", note: "", action: null, undo: { label: DCA_CANCEL_BUY_LABEL, addAmount: l.addedAmount } }
        : { ...base, state: "done", note: "", action: null };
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
  }
  // On hold: the rows stay, their actions are withheld — Cancel too. The review keeps every asset in its usual place,
  // done or not (only the CARD moves the parts done to the bottom — Ashot, 2026-12-07).
  const shown = paused ? rows.map((r) => ({ ...r, ...(r.action ? { action: { ...r.action, disabledReason: paused.title } } : {}), undo: undefined, ...(r.skip ? { skip: undefined } : {}) })) : rows;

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
    ...(args.goldLeftOut && !paused && !legs.some((l) => l.targetId === "paxg") ? { leftOut: goldLeftOutRow(args.goldLeftOut) } : {}),
    fundingNotice,
    paused,
    completed: done === shown.length,
    occasional: args.occasionalSource != null,
    ...(args.occasionalSource && args.nextNeedsUsdc ? { nextNeedsUsdc: true } : {}),
    // Skip Remaining once part of it is invested. Untouched: only money that ARRIVED can be discarded — a contribution
    // of the goal's amount would simply be there again.
    cancel: withDisabled(args.readPartial === true, !args.occasionalSource || done === shown.length ? null
      : args.nextNeedsUsdc && (args.actedOn ?? done > 0) ? { label: DCA_SKIP_REMAINING_LABEL, description: DCA_SKIP_REST_HINT, closedText: DCA_REST_SKIPPED_TOAST }
      : (args.actedOn ?? done > 0) ? { label: DCA_SKIP_REMAINING_LABEL, description: "What you’ve already invested stays invested. The remaining parts are dropped and a new plan starts." }
      : args.nextNeedsUsdc ? { label: DCA_DISCARD_PLAN_LABEL, description: DCA_DISCARD_HINT, closedText: DCA_DISCARDED_TOAST }
      : args.occasionalSource === "new_usdc" ? { label: DCA_DISCARD_PLAN_LABEL, description: "Nothing has been invested yet. The plan for this USDC is removed." }
      : null),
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

/**
 * The open review with some parts shown as done AHEAD of the next wallet read — an in-app SOL purchase that has just
 * landed must read as done at once, not when the refresh arrives. Parts already done are left as they are.
 */
export function withDcaPartsDone(review: DcaReview, targetIds: ReadonlyArray<ContributionLegTargetId>): DcaReview {
  if (!review.legs.some((l) => l.state !== "done" && targetIds.includes(l.targetId))) return review;
  const legs = review.legs.map((l) => (l.state !== "done" && targetIds.includes(l.targetId) ? { ...l, state: "done" as const, note: "", action: null, amountInfo: undefined } : l));
  const completed = legs.every((l) => l.state === "done"), why = review.leftOut?.why;
  // Something was bought: with no price, PAXG no longer joins this plan. A finished plan has no row for the others (goldLeftOutWhy).
  const leftOut = why == null ? {} : why.kind === "no_price" ? { leftOut: goldLeftOutRow({ ...why, returns: false }) } : completed ? { leftOut: undefined } : {};
  return { ...review, legs, ...leftOut, completed };
}

/** The open review put on hold: every remaining action withheld, and the notice says why. A finished one is left alone. */
export function withDcaReviewPaused(review: DcaReview, reason: DcaPauseReason): DcaReview {
  if (review.completed) return review;
  const paused = PAUSED[reason];
  return { ...review, paused, leftOut: undefined, fundingNotice: null, legs: review.legs.map((l) => (l.action ? { ...l, action: { ...l.action, disabledReason: paused.title }, ...(l.skip ? { skip: undefined } : {}) } : l)) };
}

/** The PAXG purchase's own review: SOL's, with PAXG's title and sentence. */
export function buildDcaGoldPurchaseReview(args: { goldUsd: number; contributionUsd: number; cadenceWord?: string; occasional?: boolean }): ContributionPlanReviewDetails {
  const review = buildDcaSolPurchaseReview({ ...args, solUsd: args.goldUsd });
  const contribution = `${usd(args.contributionUsd)} ${args.occasional ? "" : `${args.cadenceWord ?? "monthly"} `}contribution`;
  return { ...review, title: DCA_GOLD_REVIEW_TITLE, whySection: { ...review.whySection, body: DCA_GOLD_REVIEW_WHY.replace("{contribution}", contribution).replace("{amount}", usd(args.goldUsd)) } };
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

/**
 * PAXG was not opened because the plan is not what this page showed: said on its row, by what happened (owner, 2026-12-29). Bought
 * elsewhere: "Allocated" says it, no line (owner, the same day: "showing allocated is enough"). A line stays only while it is true.
 * On a row that already has something to say, it stands above the rows instead (`planNote`). Another plan in the place of the one
 * that was asked about (a new month, or the next occasional plan) reads as changed.
 */
export function withGoldNotOpened(review: DcaReview, why: GoldNotOpenedWhy): DcaReview {
  const leg = review.legs.find((l) => l.targetId === "paxg");
  const toDo = leg?.state === "open" || leg?.state === "needs_usdc";
  const say = (text: string): DcaReview => (leg == null || leg.note !== ""
    ? { ...review, planNote: text, planSaid: text }
    : { ...review, planSaid: text, legs: review.legs.map((l) => (l === leg ? { ...l, note: text } : l)) });
  if (why === "confirming") return leg?.state === "confirming" || (toDo && leg?.action?.disabledReason === DCA_OTHER_PURCHASE_REASON) ? say(GOLD_NOT_OPENED_TEXT.confirming) : review;
  if (why === "skipped" && leg?.state === "done" && leg.doneLabel === DCA_GOLD_SKIPPED_LABEL) return say(GOLD_NOT_OPENED_TEXT.skipped);
  return leg == null || toDo ? say(GOLD_NOT_OPENED_TEXT.changed) : review;
}
