/**
 * goldPlanPolicy — the GOLD PART OF A CONTRIBUTION, for a user WITH an RWA target. Stage 5 of the RWA target (2026-12-24).
 *
 * HIS WORDS (ws_product_owner, Ashot Gyulzatyan, 2026-12-23), quoted in wallet/goldClass.ts and rwaTargetSharePolicy.ts:
 *   - "yes, use the share rule" and decision 4, "A" — the plan buys only the approved share of each contribution. The
 *     approved sentence (tools/gold-share-rule-2026-12-22/recommendation.md, section 7) reads: 2 / 3 / 4 / 5 / 5; half for
 *     2 Years and Not Sure Yet; none for 6 Months and 1 Year; Big Purchase one step down; off the top; add up to $50;
 *     $500 per purchase; stop at 10%.
 *   - "stop at the target" — amends that sentence's "stop at 10%". "Yes" — the target meant is the Dashboard card's
 *     buffer-first Recommended RWA amount ("e.g. $123"), not the plain table share.
 *   - "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is
 *     incomplete."
 *   - "agree on both" — PAXG with no price: no gold purchase is suggested.
 *   - 2026-12-25: "buy PAXG every month, check the real swap cost first" — amends "add up to $50": the smallest PAXG
 *     purchase is $10 (wallet/goldClass.ts, GOLD_SMALLEST_PURCHASE_RECORD). The $50 minimum of every other part stays.
 *
 * THE ARITHMETIC, in one place:
 *   this contribution's share = share % x the contribution            (4% of $1,000 = $40)
 *   added up                  = what earlier contributions added up to + this share
 *   PAXG part                 = added up, but never more than $500, than what is missing to the target, or than the
 *                               contribution itself — and NOTHING while that is under $10 (the share keeps adding up)
 *   the rest                  = the contribution - the PAXG part, split between crypto and stables exactly as before
 *
 * PROPOSED, NEEDS OWNER APPROVAL — none of these is in his words or in the approved sentence:
 *   P1. NOTHING IS CARRIED past a purchase or a skip: a share over $500, the cents under a whole dollar, and a skipped
 *       amount follow the normal split or stay USDC (the recommendation's own note, not part of the approved sentence).
 *   P2. ONLY A FINISHED CONTRIBUTION ADDS UP: the share of a period left unfinished is not counted for the next one (that
 *       money was not all invested). What had added up before it is kept.
 *   P3. THE LAST PURCHASE IS CUT TO THE TARGET, so the plan never buys past it. A gap under $10 is therefore not bought.
 *   P4. While gold may not be bought (target reached, no price) nothing adds up; what had added up before is kept.
 *       The same while LESS THAN $10 IS MISSING to the target: no purchase that small is made, so nothing adds up
 *       (added after the review of stages 5 and 6). That
 *       nothing adds up then is DECIDED (owner, 2026-12-24, answer 5, at $50).
 *   P5. DECIDED (owner, 2026-12-30: "Keeps its $50" — GOLD_PLAN_KEEPS_CRYPTO_RECORD). A crypto part the plan would buy
 *       without PAXG keeps its $50: the PAXG part is cut to what the contribution has beyond it, and under $10 there is no
 *       PAXG in that contribution. Until then all of the rest was kept in USDC and no SOL was bought.
 *       DECIDED (owner, 2026-12-31, "2. Agree on this" — the record's answersOf20261231): while PAXG is left out FOR THIS
 *       REASON its share does NOT add up. A finished contribution it was left out of leaves what had added up exactly as it
 *       was, so the grey row reads the same figure every month ($11, not $11, $13, $16…). `goldPartKeepingCrypto` writes
 *       that into the period's memory (own share 0). Under the smallest purchase the share adds up as before.
 *       DECIDED (owner, 2026-12-31, "4. agree"): the grey row names the ONE part that would drop (SOL, BTC or ETH).
 *       DECIDED (owner, 2026-12-31, "Yes, I approve"): with two or more such parts the row is shown too, with a sentence
 *       that names none of them ("…for another part of your plan… covers them all."). Until then that plan had no row.
 *       NOTED (owner, 2026-12-31, "3. Agree", nothing changed): which contributions leave PAXG out depends on the plan; with
 *       a USDC part the same happens at larger amounts ($110 = SOL $52 + USDC $58 buys no PAXG).
 *       STILL PROPOSED: with NO crypto part to keep (the plan buys none, or the contribution is under $50), what is
 *       left beside the PAXG part, when under $50, is kept in USDC as before.
 *   P6. Every kind of contribution counts (weekly, quarterly, occasional), each by its own amount.
 *   P7. A MONTH ALREADY STARTED keeps its planned PAXG amount, but the purchase offered is cut to what is missing to the
 *       target on this read ("stop at the target"); under $10 missing it reads as target reached and may be skipped. The
 *       dollars cut off are not bought and not carried: they stay USDC.
 *   P8. DECIDED (owner, 2026-12-24, answers 4 and 7). The target disappears while he still wants gold (a horizon of 1 Year):
 *       what had added up is kept, and nothing is added. He switches gold off himself: it is dropped, and the open PAXG part of
 *       a month already acted on closes as skipped.
 *   P9. WHILE A PAXG PART IS OPEN the plan sets aside for other cards the USDC it set aside before gold (his "Ok": switching
 *       gold on changes no card), also while PAXG cannot be bought; and when the wallet covers the PAXG part but not the
 *       SOL part, Rebalance may use that USDC first, as before gold (useRailSuggestions.ts, `dcaClaim`). This half is DECIDED
 *       (owner, 2026-12-24: "sol should be the priority"); the plan's own PAXG purchase waits for SOL too (dcaReview.ts).
 *
 * PURE. No fetching, no switch read, no wording. Every caller hands it a user who HAS an RWA target; for everyone else
 * `splitWithGoldPart(args, null)` is `computeContributionAllocationSplit(args)`, the very same result.
 */
import { CONTRIBUTION_SPLIT_MIN_LEG_USD, computeContributionAllocationSplit, type ContributionAllocationSplit, type ContributionLegTargetId } from "./contributionAllocationSplit";
import { contributionPeriodStatus, goldSwapAwaitingConfirmation, type ContributionPeriodRecord, type GoldPlanMemory } from "./contributionSchedule";
import { GOLD_PURCHASE_LANE_POLICY } from "./swapQuote/goldPurchaseSwapRule";

/** The smallest PAXG purchase (owner, 2026-12-25: "buy PAXG every month"). A smaller share adds up to it. Not the $50 of the other parts. */
export const GOLD_PLAN_MIN_PURCHASE_USD = 10;
/** "$500 per purchase" — one constant for the plan and the quote lane. It is a limit on PURCHASES only, never on a sale. */
export const GOLD_PLAN_MAX_PURCHASE_USD = GOLD_PURCHASE_LANE_POLICY.maxPurchaseUsd;

const cents = (n: number): number => Math.round(n * 100) / 100;
const amount = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

export interface GoldPlanPart {
  /** What this contribution puts into PAXG: 0, or $10 to $500. */
  buyUsd: number;
  /** What the period's record keeps. */
  memory: GoldPlanMemory;
}

/**
 * What earlier contributions have added up to, unspent, for a contribution about to be split. `stored` is the record the
 * host keeps (any period's); `periodId` the period being split, or null for a new occasional contribution.
 *   the same period (split again, nothing done in it yet) → what it was opened with;
 *   an earlier one whose PAXG part was bought or skipped  → 0 (P1);
 *   an earlier one that was finished with no PAXG part    → what it was opened with + its own share (its own share is 0
 *                                                           when PAXG was left out so that a crypto part kept its $50:
 *                                                           owner, 2026-12-31 — `goldPartKeepingCrypto`);
 *   an earlier one left unfinished                        → what it was opened with (P2).
 */
export function goldAddedUpBefore(stored: ContributionPeriodRecord | null | undefined, periodId: string | null): number {
  const g = stored?.goldPlan;
  if (!stored || !g) return 0;
  if (periodId != null && stored.periodId === periodId) return amount(g.beforeUsd);
  if (stored.legs.some((l) => l.targetId === "paxg" && l.completedAtMs != null)) return 0;
  // Sent and not settled: its dollars may be spent, so they are not carried on to be spent again (review 2026-12-24).
  if (goldSwapAwaitingConfirmation(stored)) return 0;
  return cents(amount(g.beforeUsd) + (contributionPeriodStatus(stored) === "completed" ? amount(g.ownUsd) : 0));
}

/**
 * How much of one contribution goes into PAXG. `mayBuy` is the measurement's own flag (rebalanceAssessment.ts,
 * `monthlyPlanMayBuyGold`: priced, below the card's figure, the Safety Buffer complete); `roomUsd` what is missing to
 * that figure.
 */
export function decideGoldPart(args: { sharePct: number; contributionUsd: number; addedUpBeforeUsd: number; mayBuy: boolean; roomUsd: number }): GoldPlanPart {
  const C = amount(args.contributionUsd);
  const beforeUsd = cents(amount(args.addedUpBeforeUsd));
  const mayBuy = args.mayBuy && goldRoomIsEnough(args.roomUsd);
  const ownUsd = mayBuy ? cents((C * amount(args.sharePct)) / 100) : 0;
  const memory: GoldPlanMemory = { sharePct: args.sharePct, beforeUsd, ownUsd };
  if (!mayBuy) return { buyUsd: 0, memory };
  const most = Math.min(beforeUsd + ownUsd, GOLD_PLAN_MAX_PURCHASE_USD, amount(args.roomUsd), C);
  // Whole dollars, rounded DOWN (cents when the contribution has cents): never over a limit or past the target.
  const buyUsd = Number.isInteger(C) ? Math.floor(most + 1e-9) : Math.floor(most * 100 + 1e-6) / 100;
  return { buyUsd: buyUsd >= GOLD_PLAN_MIN_PURCHASE_USD ? buyUsd : 0, memory };
}

/** Did "$500 per purchase" decide this PAXG part: its share came to more, and exactly the limit is offered? */
export function goldPartAtLimit(offeredUsd: number, memory: GoldPlanMemory | null | undefined): boolean {
  return memory != null && offeredUsd === GOLD_PLAN_MAX_PURCHASE_USD && cents(amount(memory.beforeUsd) + amount(memory.ownUsd)) > GOLD_PLAN_MAX_PURCHASE_USD;
}

/**
 * Is PAXG left out of this contribution ONLY because the PAXG held has no price (owner, 2026-12-28: the review says so)? With a price
 * it would have a part: its share, with what had added up, is enough for a purchase. Whether RWA is already at its target is not known then.
 */
export function goldLeftOutForPrice(args: { goldPriced: boolean; bufferComplete: boolean; sharePct: number; contributionUsd: number; addedUpBeforeUsd: number; recommendedRwaUsd: number | null }): boolean {
  return !args.goldPriced && args.bufferComplete && decideGoldPart({ sharePct: args.sharePct, contributionUsd: args.contributionUsd, addedUpBeforeUsd: args.addedUpBeforeUsd, mayBuy: true, roomUsd: args.recommendedRwaUsd ?? 0 }).buyUsd > 0;
}

type SplitArgs = Parameters<typeof computeContributionAllocationSplit>[0];

/**
 * RWA is on, below its target and PAXG has a price, and still this contribution has no PAXG part (owner, 2026-12-29: the review says why):
 *   "small"     its share, with what had added up, is under the smallest purchase;
 *   "next_plan" something was bought before RWA was switched on, so the amounts are fixed;
 *   "started"   they are fixed (`fixed`), and nothing counts as bought yet: its USDC arrived, or SOL is being confirmed;
 *   "keeps_crypto" its part is large enough, but buying it would leave a crypto part under its $50 (owner, 2026-12-30).
 * null: nothing to say — it has a part, it is finished, or RWA is at its target.
 * WHICH FIGURE (review 2026-12-31). Left out for a crypto part's $50, the answer is "keeps_crypto" with the part the split
 * itself could not buy (`now.keepsCrypto`, from this plan's own amount) — asked FIRST, never the smallest-purchase row: that
 * plan keeps an own share of 0, and a share guessed in its place may come to less than $10. Every other own share of 0 (RWA
 * switched on after a purchase; PAXG could not be bought when the plan opened) is read as the share of the NEXT plan, whose
 * amount the caller gives in the cadence's own amount (`now.nextUsd`: $150 for $50 a month paid quarterly, never the $50).
 */
export function goldLeftOutWhy(record: ContributionPeriodRecord, now: { sharePct: number; mayBuy: boolean; roomUsd: number; /** The amount of the next plan, from the goal, in the cadence's own amount (one week's, one quarter's); null: not known, and this plan's is used. */ nextUsd: number | null; fixed: boolean; /** `goldPartBesideCrypto(...).leftOut` for this plan on this read. */ keepsCrypto?: { partUsd: number; forIds: ContributionLegTargetId[] } | null }): { kind: "small"; partUsd: number } | { kind: "keeps_crypto"; partUsd: number; forIds: ContributionLegTargetId[] } | { kind: "next_plan" } | { kind: "started" } | null {
  if (!now.mayBuy || !goldRoomIsEnough(now.roomUsd) || contributionPeriodStatus(record) === "completed" || record.legs.length === 0 || record.legs.some((l) => l.targetId === "paxg")) return null;
  // Its part is large enough, and the crypto part keeps its $50 (2026-12-30): the next plan would leave it out as well. The
  // figure is the split's own, and it is answered before any share is worked out here (review 2026-12-31).
  if (now.keepsCrypto) return { kind: "keeps_crypto", partUsd: now.keepsCrypto.partUsd, forIds: now.keepsCrypto.forIds };
  const share = amount(record.goldPlan?.ownUsd) || (amount(now.nextUsd ?? record.contributionUsd) * amount(now.sharePct)) / 100;
  const partUsd = share > 0 ? cents(amount(record.goldPlan?.beforeUsd) + share) : 0;
  if (partUsd === 0) return null;
  if (partUsd < GOLD_PLAN_MIN_PURCHASE_USD) return { kind: "small", partUsd };
  return record.legs.some((l) => l.completedBy === "in_app_swap" || l.completedBy === "manual_entry") ? { kind: "next_plan" } : now.fixed ? { kind: "started" } : null;
}

/** Is there room for the smallest purchase before the target? Under $10 missing: no purchase, and nothing adds up (P4). */
export function goldRoomIsEnough(roomUsd: number): boolean {
  return Math.round(amount(roomUsd) * 100) >= GOLD_PLAN_MIN_PURCHASE_USD * 100;
}

/** What an open PAXG part of a month already started may still buy: the planned amount, cut to what is missing (P7). 0: nothing. */
export function goldPartOffered(plannedUsd: number, roomUsd: number): number {
  if (!goldRoomIsEnough(roomUsd)) return 0;
  // Uncut → the planned amount itself; cut → whole dollars, rounded down, so never past the target.
  return plannedUsd <= roomUsd + 1e-9 ? plannedUsd : Math.floor(roomUsd + 1e-9);
}

/** Is every crypto part named in `ids` still bought when `restUsd` is split? (No ids: nothing to keep.) */
const restKeepsCrypto = (args: SplitArgs, restUsd: number, ids: readonly ContributionLegTargetId[]): boolean => {
  if (ids.length === 0) return true;
  if (restUsd < CONTRIBUTION_SPLIT_MIN_LEG_USD) return false;
  const rest = computeContributionAllocationSplit({ ...args, monthlyContributionUsd: restUsd });
  // No split at all is not this rule's business: `splitWithGoldPart` answers it as before (null).
  return !rest || ids.every((id) => rest.legs.some((l) => l.targetId === id && l.applies));
};

/**
 * THE CRYPTO PART KEEPS ITS $50 (owner, 2026-12-30: "Keeps its $50" — wallet/goldClass.ts, GOLD_PLAN_KEEPS_CRYPTO_RECORD).
 * PAXG comes off the top, but never so that a crypto part the plan WOULD buy without PAXG (SOL, BTC, ETH: at least $50)
 * is no longer bought. Then the PAXG part is cut to the most that still leaves those parts in the plan; and when that is
 * under the smallest PAXG purchase ($10) there is NO PAXG in this contribution — and its share does not add up while that
 * is so (owner, 2026-12-31; `goldPartKeepingCrypto`).
 *   `buyUsd`   what PAXG gets: the part itself wherever no crypto part would drop out (no change), a smaller one, or 0;
 *   `leftOut`  set only when it is 0 for this reason: the part that could not be bought, and the crypto parts that would
 *              not have been bought beside even the smallest PAXG purchase.
 * Amounts stay whole dollars (cents when the contribution has cents), like the part itself.
 */
export function goldPartBesideCrypto(args: SplitArgs, part: GoldPlanPart | null): { buyUsd: number; leftOut: { partUsd: number; forIds: ContributionLegTargetId[] } | null } {
  const wantUsd = part && part.buyUsd > 0 ? part.buyUsd : 0;
  const plain = wantUsd > 0 ? computeContributionAllocationSplit(args) : null;
  if (!plain) return { buyUsd: wantUsd, leftOut: null };
  const C = args.monthlyContributionUsd;
  const kept = plain.legs.filter((l) => l.applies && l.targetId !== "usdc" && l.targetId !== "paxg").map((l) => l.targetId);
  const keeps = (goldUsd: number): boolean => restKeepsCrypto(args, cents(C - goldUsd), kept);
  if (keeps(wantUsd)) return { buyUsd: wantUsd, leftOut: null };
  // The most that still keeps them, from the smallest purchase up to the part itself, in the contribution's own unit.
  const scale = Number.isInteger(C) ? 1 : 100;
  let lo = GOLD_PLAN_MIN_PURCHASE_USD * scale, hi = Math.floor(wantUsd * scale + 1e-6) - 1;
  if (hi < lo || !keeps(lo / scale)) {
    const rest = cents(C - GOLD_PLAN_MIN_PURCHASE_USD);
    const beside = rest >= CONTRIBUTION_SPLIT_MIN_LEG_USD ? computeContributionAllocationSplit({ ...args, monthlyContributionUsd: rest }) : null;
    return { buyUsd: 0, leftOut: { partUsd: wantUsd, forIds: kept.filter((id) => !beside?.legs.some((l) => l.targetId === id && l.applies)) } };
  }
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (keeps(mid / scale)) lo = mid; else hi = mid - 1;
  }
  return { buyUsd: lo / scale, leftOut: null };
}

/**
 * THE PART AS THE PERIOD KEEPS IT (owner, 2026-12-31: "2. Agree on this"). While PAXG is left out of a contribution because a
 * crypto part must keep its $50 — this reason only — its share does not add up: the part comes back with nothing to buy and
 * an own share of 0, so that the finished contribution leaves what had added up exactly as it was before it
 * (`goldAddedUpBefore`). Every other part comes back as it is, the very same object: a part that is bought, cut, under the
 * smallest purchase, or not allowed. `args` null (no split on this read): the part as it is.
 */
export function goldPartKeepingCrypto(args: SplitArgs | null, part: GoldPlanPart | null): GoldPlanPart | null {
  if (!args || !part || !goldPartBesideCrypto(args, part).leftOut) return part;
  return { buyUsd: 0, memory: { ...part.memory, ownUsd: 0 } };
}

/**
 * One contribution split with its PAXG part taken off the top. No part (null, or $0) → the split exactly as it was.
 * The part is first cut, or left out, so that the crypto parts keep their $50 (`goldPartBesideCrypto`).
 */
export function splitWithGoldPart(args: SplitArgs, part: GoldPlanPart | null): ContributionAllocationSplit | null {
  const plain = computeContributionAllocationSplit(args);
  if (!plain || !part || !(part.buyUsd > 0)) return plain;
  const buyUsd = goldPartBesideCrypto(args, part).buyUsd;
  if (!(buyUsd > 0)) return plain;
  const C = args.monthlyContributionUsd;
  const restUsd = cents(C - buyUsd);
  // What is left is under the app's own minimum, and no crypto part would have been bought anyway: kept in USDC, never a swap that small.
  const tiny = restUsd < CONTRIBUTION_SPLIT_MIN_LEG_USD;
  const rest = tiny ? null : computeContributionAllocationSplit({ ...args, monthlyContributionUsd: restUsd });
  if (!tiny && !rest) return null;
  const legs = [...(rest ? rest.legs : restUsd > 0 ? [{ targetId: "usdc" as const, usd: restUsd, applies: true }] : []), { targetId: "paxg" as const, usd: buyUsd, applies: true }];
  return {
    ...plain,
    legs: legs.sort((a, b) => b.usd - a.usd),
    cryptoUsd: rest ? rest.cryptoUsd : 0,
    usdcUsd: rest ? rest.usdcUsd : restUsd,
    growthSubAllocated: rest ? rest.growthSubAllocated : false,
  };
}

/**
 * THIS PAGE'S GOAL IS OLDER THAN THE PLAN (review 2026-12-24): it was opened before Include RWA was switched on elsewhere, and
 * still says "off". Such a page may not take the PAXG part away: the newer answer stands. Unknown times → not older.
 */
export function goalOlderThanGoldPlan(record: ContributionPeriodRecord | null | undefined, goalKnownAtMs: number | undefined): boolean {
  const madeAtMs = record?.goldPlan?.goalAtMs;
  return madeAtMs != null && goalKnownAtMs != null && goalKnownAtMs < madeAtMs;
}

/** The record with what the gold share has added up to now. The very same record when nothing changes. */
export function withGoldPlanMemory(record: ContributionPeriodRecord, memory: GoldPlanMemory | null): ContributionPeriodRecord {
  const was = record.goldPlan;
  if (!memory && !was) return record;
  if (memory && was && was.sharePct === memory.sharePct && was.beforeUsd === memory.beforeUsd && was.ownUsd === memory.ownUsd) return record;
  const { goldPlan: _was, ...rest } = record;
  return memory ? { ...rest, goldPlan: { ...memory } } : rest;
}

/** Why an open PAXG part cannot be bought on this read (null: it can). The user may then skip it and close the period. */
export type GoldPurchaseBlock = "target_reached" | "unavailable" | "cant_sell";
