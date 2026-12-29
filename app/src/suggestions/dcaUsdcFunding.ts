/**
 * dcaUsdcFunding — how much USDC the Solana part of a DCA needs, and the "Get USDC" suggestion when the wallet is
 * short (Ashot, 2026-12-07). PURE.
 *
 *   Required USDC   = planned SOL purchase + planned USDC contribution   (the parts of this period still to do)
 *   USDC shortfall  = Required USDC − Available eligible USDC            (never negative)
 *
 * BTC and ETH are NOT in the calculation: the user may fund those from other wallets, chains or exchanges.
 *
 * AVAILABLE ELIGIBLE USDC is the wallet's own USDC that can be used right now, and excludes:
 *   - USDC allocated to the Safety Buffer            → the caller passes the wallet's USDC ABOVE the buffer;
 *   - USDC already committed to completed investment actions in this contribution period
 *                                                     → `committedUsd`: this period's USDC contribution, once done
 *                                                       (it is being held as the contribution — it cannot also buy SOL);
 *   - USDC that is not available for immediate use   → only USDC sitting in the wallet counts; USDC lent on Kamino or
 *                                                       held in any other position is never counted.
 *
 * WHEN SHORT, one "Get USDC" card is produced, placed BEFORE the DCA cards. Its review states the figures and offers
 * buying USDC with MoonPay (where MoonPay is available); USDC sent to the wallet over Solana clears it just the same,
 * but the review no longer shows a "Receive USDC on Solana" block with the address (removed at Ashot's request,
 * 2026-12-07). It NEVER suggests swapping what the user already holds into USDC to fund a DCA. It carries no state of its own: the next time suggestions are derived
 * with enough USDC in the wallet, the shortfall is zero and the card is simply not produced.
 */
import type { SuggestionCardState } from "../types/dashboard";
import type { ContributionLegTargetId } from "./contributionAllocationSplit";
import { GET_USDC_GOLD_PART } from "../state/approvedCopy";
import { CONTRIBUTION_PLAN_READ_ONLY_NOTICE, type ContributionPlanReviewDetails } from "./contributionPlanReviewDetails";

/** The DCA assets paid for with USDC on Solana. BTC and ETH are deliberately absent. */
export const DCA_USDC_FUNDED_TARGET_IDS: readonly ContributionLegTargetId[] = ["sol", "usdc"] as const;

export const GET_USDC_CARD_ID = "contribution_get_usdc";
export const GET_USDC_CARD_TYPE = "get_usdc";
export const GET_USDC_MOONPAY_URL = "https://www.moonpay.com/buy/usdc";

export interface DcaUsdcFunding {
  /** Planned SOL purchase still to do. */
  solUsd: number;
  /** Planned USDC contribution still to do. */
  usdcUsd: number;
  /** Planned PAXG purchase still to do (RWA target only, stage 5). Absent when there is none. */
  goldUsd?: number;
  /** solUsd + usdcUsd (+ goldUsd). */
  requiredUsd: number;
  /** The wallet's usable USDC: above the Safety Buffer, less what this period has already committed. Never negative. */
  availableEligibleUsd: number;
  /** requiredUsd − availableEligibleUsd, never negative. */
  shortfallUsd: number;
  /**
   * The wallet USDC this period's DCA has spoken for: what it will use of the available USDC (never more than is
   * there) plus what it has already committed. Another suggestion must not offer these dollars a second time — the
   * Kamino deposit card leaves them out of its amount (Ashot, 2026-12-07).
   */
  reservedForDcaUsd: number;
}

const cents = (n: number): number => Math.round(n * 100) / 100;
const nonNeg = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

/**
 * The wallet's own USDC that is NOT allocated to the Safety Buffer, in USD, to the cent.
 *
 * The buffer is covered by every liquid stablecoin that counts toward it (`bufferCountedStableUsd`, which includes
 * the wallet's USDC). What those hold beyond the buffer's target is free — and no more of it than the wallet's own
 * USDC can be USDC: min(wallet USDC, counted stables − target). So $3,100 of USDC against a $3,000 buffer leaves
 * $100; with $3,000 of another stablecoin also counted, all $3,100 is free. Never negative.
 *
 * Deliberately NOT the yield lane's "excess" figure (deriveUsdcAboveBufferUsd): that one has a minimum built in and
 * answers 0 for a small surplus, which would call $100 of spare USDC nothing.
 */
export function walletUsdcAboveBufferUsd(args: { walletUsdcUsd: number; bufferTargetUsd: number; bufferCountedStableUsd: number }): number {
  const surplus = nonNeg(args.bufferCountedStableUsd) - nonNeg(args.bufferTargetUsd);
  return cents(Math.max(0, Math.min(nonNeg(args.walletUsdcUsd), surplus)));
}

/**
 * `legs`: this period's split — `open` false for an asset already completed (it needs no more USDC).
 * `usdcAboveBufferUsd`: the wallet's own USDC above the Safety Buffer (USDC in the wallet only).
 * `committedUsd`: USDC already committed by this period's completed actions.
 */
export function computeDcaUsdcFunding(args: {
  legs: ReadonlyArray<{ targetId: ContributionLegTargetId; usd: number; open: boolean }>;
  usdcAboveBufferUsd: number;
  committedUsd?: number;
}): DcaUsdcFunding {
  const planned = (id: ContributionLegTargetId) => cents(args.legs.filter((l) => l.targetId === id && l.open).reduce((s, l) => s + nonNeg(l.usd), 0));
  const solUsd = planned("sol");
  const usdcUsd = planned("usdc");
  const goldUsd = planned("paxg");
  const requiredUsd = cents(solUsd + usdcUsd + goldUsd);
  const committedUsd = Math.min(nonNeg(args.committedUsd), nonNeg(args.usdcAboveBufferUsd));
  const availableEligibleUsd = cents(Math.max(0, nonNeg(args.usdcAboveBufferUsd) - committedUsd));
  return {
    solUsd, usdcUsd, ...(goldUsd > 0 ? { goldUsd } : {}), requiredUsd, availableEligibleUsd,
    shortfallUsd: cents(Math.max(0, requiredUsd - availableEligibleUsd)),
    reservedForDcaUsd: cents(Math.min(requiredUsd, availableEligibleUsd) + committedUsd),
  };
}

/**
 * THE PLAN CAN USE THE WALLET'S USDC RIGHT NOW: its SOL purchase is covered (the purchase is made for its whole
 * amount, never part of it) — or, with no SOL left to buy, its USDC part is. When it cannot, the USDC that is there
 * does nothing for the plan until more arrives: Rebalance may use it instead (Ashot, 2026-12-08), and the plan then
 * asks for what it needs without counting it.
 */
export function dcaCanUseWalletUsdc(f: DcaUsdcFunding): boolean {
  // A PAXG part (RWA target only) does not count on its own: covering PAXG but not SOL is no reason to keep the USDC from
  // Rebalance, which had it before gold was switched on (his "Ok"). PROPOSED: goldPlanPolicy.ts, P9.
  return f.solUsd > 0 ? f.availableEligibleUsd + 0.005 >= f.solUsd : f.shortfallUsd === 0;
}

/** The part of `reservedForDcaUsd` the plan has ALREADY committed (its USDC part held, a SOL purchase on its way). */
export function dcaCommittedUsd(f: DcaUsdcFunding): number {
  return cents(Math.max(0, f.reservedForDcaUsd - Math.min(f.requiredUsd, f.availableEligibleUsd)));
}

const usd = (n: number): string =>
  Math.abs(n - Math.round(n)) < 0.005 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "701" — a USDC amount in tokens (1 USDC = $1), without the dollar sign: "Your plan needs 701 USDC". */
const usdcTokens = (n: number): string => usd(n).slice(1);

/** "$224 to buy SOL and $477 to keep in USDC" — only the parts that are planned. */
function neededForText(f: DcaUsdcFunding): string {
  const parts = [f.solUsd > 0 ? `${usd(f.solUsd)} to buy SOL` : null, f.goldUsd != null ? GET_USDC_GOLD_PART.replace("{amount}", usd(f.goldUsd)) : null, f.usdcUsd > 0 ? `${usd(f.usdcUsd)} to keep in USDC` : null].filter(Boolean);
  return parts.length > 2 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts.join(" and ");
}

/** Was "Get USDC" (2026-12-07). */
export const GET_USDC_TITLE = "Add USDC for Your Plan";
export const GET_USDC_BUY_LABEL = "Buy USDC on Moonpay";

export interface GetUsdcSuggestion {
  card: SuggestionCardState;
  review: ContributionPlanReviewDetails;
}

/** The "Get USDC" card and its review — or null when the wallet is not short (shortfall 0). */
export function buildGetUsdcSuggestion(f: DcaUsdcFunding): GetUsdcSuggestion | null {
  if (!(f.shortfallUsd > 0)) return null;
  // "Your plan needs 701 USDC: $224 to buy SOL and $477 to keep in USDC. You already have 100 USDC available."
  // (2026-12-07). The second sentence only when some is available — "You already have 0 USDC" says nothing.
  const description = [
    `Your plan needs ${usdcTokens(f.requiredUsd)} USDC: ${neededForText(f)}.`,
    f.availableEligibleUsd > 0 ? `You already have ${usdcTokens(f.availableEligibleUsd)} USDC available.` : null,
  ].filter(Boolean).join(" ");
  return {
    card: {
      id: GET_USDC_CARD_ID,
      title: GET_USDC_TITLE,
      type: GET_USDC_CARD_TYPE,
      category: "contribution_plan",
      badge: "",
      is_top_pick: false,
      status: "active",
      actionability: "actionable",
      severity: "info",
      description,
      impact_text: `Add ${usd(f.shortfallUsd)} of USDC`,
      tag: "Funding",
      accessibleCtaLabel: `${GET_USDC_TITLE}. ${description} Review.`,
      cta: { label: "Review", action: null, executes_transaction: false, requires_wallet_signature: false, completion_on_click: false },
    },
    review: {
      title: GET_USDC_TITLE,
      summaryRows: [],
      keyMetrics: [
        // 2026-12-07: was "USDC needed on Solana" / "Additional USDC needed"; the amount still needed is set bolder.
        { label: "Needed for your plan", value: usd(f.requiredUsd) },
        { label: "Available now", value: usd(f.availableEligibleUsd) },
        { label: "Still needed", value: usd(f.shortfallUsd), emphasis: true },
      ],
      whySection: {
        title: "Why this plan",
        // Only what is needed and why (Ashot, 2026-12-07: the Safety Buffer note and "clears by itself" came out).
        // The card's own words (2026-12-07).
        body: description,
      },
      safetyBufferSection: { title: "Safety Buffer", rows: [{ label: "Status", value: "Preserved" }] },
      fundingSection: { title: "Funding source", rows: [{ label: "Source", value: "USDC you add to your wallet" }] },
      externalLink: { label: "Moonpay", url: GET_USDC_MOONPAY_URL, ctaLabel: GET_USDC_BUY_LABEL, secondaryLabel: "Cancel", opensInNewTab: true },
      readOnlyNotice: CONTRIBUTION_PLAN_READ_ONLY_NOTICE,
      closeLabel: "Close",
      executionControlsPresent: false,
      focusedLayout: true,
    },
  };
}
