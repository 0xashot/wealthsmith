/**
 * rwaAllocationCard — the Dashboard card "Current vs Recommended Allocation" for a user WITH an RWA target.
 * Stage 4 of the RWA target (2026-12-23). Numbers and the spoken summary only; the card itself is drawn by
 * components/DashboardBody.tsx.
 *
 * WHO THIS IS FOR. Only a user for whom the rail's target summary carries the three shares of the whole portfolio
 * (suggestions/rwaTargetSharePolicy.ts: the gold class is on in the build, he switched gold on himself, and his table
 * cell is above 0). For everyone else `deriveRwaAllocationCard` returns null and the card is drawn exactly as before.
 *
 * OWNER DECISIONS, 2026-12-23 (ws_product_owner, Ashot Gyulzatyan) — his words, quoted:
 *   - "B": the Recommended allocation gets a real RWA share → a third Recommended row.
 *   - decision 5, "A": for a user with an RWA target every percentage is a share of the WHOLE portfolio → the three
 *     Current rows, the three Recommended rows and each row's hover "Difference" are all measured over the whole.
 *   - decision 6: "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the
 *     buffer is incomplete." → the Recommended amounts come from recommendedAllocationDisplay.ts, which does that.
 *   - decision 7, "agree on both": PAXG with no price → the RWA row shows no percentage; crypto and stables work as if
 *     gold were not held.
 *   - Labels: the class is "RWA" ("RWA is good").
 *
 * HIS ANSWERS OF 2026-12-23, LATER THE SAME DAY (wallet/goldClass.ts, GOLD_RWA_ANSWERS_RECORD) — applied here:
 *   - "Agree" (one decimal on all three rows for users with a target): every percentage this file prints — the spoken
 *     summary on both sides and every hover "Difference" — has ONE decimal, for Crypto, Stables and RWA alike ("61.0%",
 *     "35.0%", "4.0%"; a half share reads "1.5%"). So the three figures of a side are on one footing (51.2 + 47.3 + 1.5).
 *   - "Agree" (the 10% line is tested on the exact share and the share is shown with one decimal (9.9%)): an RWA share
 *     UNDER the 10% sale line never reads "10.0%" — 9.99% reads "9.9%" (`rwaPctText`). What is shown can no longer say
 *     "10%" while no sale is indicated.
 *   - "Ok" (while RWA is under target, crypto and stablecoins are measured only over the part not held as RWA, so
 *     switching gold on changes no card): while his RWA share is UNDER its target, the hover "Difference" of the Crypto
 *     and Stables rows is the measurement he had before gold was switched on — his share of (portfolio − gold held)
 *     against the two-way Recommended share of that same part, the Safety Buffer first. It is the figure the Rebalance
 *     card speaks of. The RWA rows' Difference is always the RWA share of the whole against its Recommended share.
 *     THE BARS ARE NOT CHANGED BY THAT ANSWER: the three Current rows are shares of the whole portfolio, and the three
 *     Recommended rows are the three-way shares (61.0 / 35.0 / 4.0 at 4%) — where the monthly plan is taking him.
 *     So, while RWA is under target, a Crypto bar can read 72.0% beside a Recommended bar of 61.0% while its hover says
 *     +8.5% (72.0 against the two-way 63.5) and no Rebalance card shows. That mismatch is a QUESTION FOR THE OWNER.
 *   - "Ok" (unpriced PAXG keeps the Recommended RWA row): as built.
 *
 * AMENDED 2026-12-24 ("all recommended" — GOLD_RWA_FOURTH_ANSWERS_RECORD). The question above is answered: UNTIL RWA
 * REACHES ITS TARGET THE RECOMMENDED CRYPTO AND STABLES BARS SHOW THE TWO-WAY TARGET the cards use (63.5 / 36.5 for
 * Medium, 5 Years), as shares and dollars of the part not held as RWA, the Safety Buffer first. The RWA target keeps its
 * own row (4.0%, the buffer-first amount of the whole portfolio) and is NOT part of that 100%: in this state the three
 * Recommended rows add up to more than the portfolio. Once RWA has reached its target all three are shares of the whole
 * again (61.0 / 35.0 / 4.0). "Reached" is tested against that same buffer-first RWA amount. The Current rows are
 * unchanged: always shares of the whole portfolio.
 *
 * AMENDED 2026-12-28 (owner: "yes, build the three-part Rebalance now, wording ok" — GOLD_THREE_PART_RECORD). The two
 * paragraphs above no longer hold: EVERY bar and every Difference is a share of the whole against the three-way targets,
 * under the RWA target too, and the three Recommended rows always add up to the portfolio.
 *
 * PROPOSED, NEEDS OWNER APPROVAL (none of these is his words):
 *   - UNPRICED PAXG, the detail: the three Recommended rows are drawn as shares of what IS priced. The Current RWA row
 *     has no bar and no amount. Both RWA hovers say "Price unavailable" for Current and have no Difference (owner: Recommended
 *     2026-12-25, Current 2026-12-28).
 *   - NO GOLD HELD: a user with an RWA target sees the Current RWA row at $0 and 0.0%.
 *   - The spoken summary's RWA phrases (", RWA $… (N%)" on both sides).
 *   - A Difference of nothing reads "0.0%".
 *
 * NOT HERE: any gold sale. He has answered decision 2 ("no fixed size, cost limit decides, 1% is ok") — it is recorded
 * only; no sale is built, so this card shows no sale line, amount or button, at any RWA share.
 *
 * PURE. No fetching, no switch read (the caller is only ever handed three shares for a user who has a target).
 */
import { dashboardCurrentBars } from "../wallet/goldClass";
import { recommendedAllocation } from "./recommendedAllocationDisplay";
import { RWA_SALE_LINE_PCT, rwaShareShownPct } from "./rwaTargetSharePolicy";
import {
  ALLOCATION_LABEL_CRYPTO,
  ALLOCATION_LABEL_GOLD,
  ALLOCATION_LABEL_STABLES,
  ALLOCATION_MARKET_EXCLUDED,
  ALLOCATION_RWA_UNPRICED,
  ALLOCATION_TARGET_CURRENT,
} from "../state/approvedCopy";

export interface RwaAllocationCardInput {
  /** The rail's three shares of the whole portfolio (RailTargetSummary.rwa). Absent → no RWA target → null. */
  rwaTarget: { targetRwaPct: number; portfolioCryptoPct: number; portfolioStablePct: number } | null | undefined;
  /** Sourced value of everything counted, gold included (unpriced positions are not in it). */
  wholeTotalUsd: number;
  stableUsd: number;
  /** Sourced value of the RWA held (PAXG, GLDx, XAUt0); 0 when none is held or none has a price. */
  goldUsd: number;
  /** PAXG is held with no sourced price (decision 7). */
  goldUnpriced: boolean;
  bufferTargetUsd: number | null | undefined;
}

export interface RwaAllocationCard {
  /** Nothing with a price is held: every amount is $0, the Recommended bars show the target shares, and there is nothing to compare. */
  empty: boolean;
  /** False: PAXG is held with no price — the Current RWA row shows no percentage and no amount. */
  rwaPriced: boolean;
  /** Shares of the whole portfolio. `rwaUsd` / `rwaPct` are null when PAXG has no price. */
  current: { cryptoUsd: number; cryptoPct: number; stableUsd: number; stablePct: number; rwaUsd: number | null; rwaPct: number | null };
  /**
   * The Safety Buffer first. All three are shares of the whole portfolio and add up to 100 (2026-12-28, GOLD_THREE_PART_RECORD).
   */
  recommended: { cryptoUsd: number; cryptoPct: number; stableUsd: number; stablePct: number; rwaUsd: number; rwaPct: number; bufferFloorApplied: boolean };
  /** Hover "Difference" of each CURRENT row: current share − recommended share, same base. `rwa` null when unpriced. */
  currentDifference: { crypto: string; stables: string; rwa: string | null };
  /** Hover "Difference" of each RECOMMENDED row: recommended share − current share. `rwa` null when unpriced. */
  recommendedDifference: { crypto: string; stables: string; rwa: string | null };
  /** RWA reads above its Recommended share but is under the 10% sale line, so no sale is suggested: the RWA hovers say why (owner, 2026-12-25). */
  rwaAboveTargetHeld: boolean;
}

/**
 * ONE DECIMAL, ALWAYS (owner, 2026-12-23: "Agree" — one decimal on all three rows for users with a target): "61.0",
 * "35.0", "4.0", "1.5". Used for Crypto, Stables and the Recommended RWA share.
 */
export function pctText1(pct: number): string {
  return (Math.round(pct * 10) / 10).toFixed(1);
}

/**
 * THE CURRENT RWA SHARE, AS SHOWN (owner, 2026-12-23: "Agree" — the 10% line is tested on the exact share and the share
 * is shown with one decimal (9.9%)). One decimal, and a share that is UNDER the sale line never rounds up onto it:
 * 9.99% reads "9.9", never "10.0" (`rwaShareShownPct`, rwaTargetSharePolicy.ts — the Rebalance review row uses it too).
 */
export function rwaPctText(pct: number): string {
  return rwaShareShownPct(pct).toFixed(1);
}

/**
 * Signed difference in percentage points, as the card's hover shows it ("+34.2%", "-2.0%", "0.0%"), one decimal on
 * every row. The SIZE is rounded, then the sign is put in front, so the two sides of one row always show the same
 * number with opposite signs (a gap of 2.25 points reads "+2.3%" on one bar and "-2.3%" on the other).
 * Used with RWA off too since 2026-12-25 (owner: "change the hover boxes to one decimal"): whole numbers read -2% and +3%
 * for one gap of 2.5.
 */
export function pointDifference(a: number, b: number): string {
  const size = Math.round(Math.abs(a - b) * 10) / 10;
  return `${size === 0 ? "" : a > b ? "+" : "-"}${size.toFixed(1)}%`;
}

export function deriveRwaAllocationCard(input: RwaAllocationCardInput): RwaAllocationCard | null {
  const t = input.rwaTarget;
  if (!t) return null; // no RWA target: the card is drawn as before
  const { wholeTotalUsd, stableUsd } = input;
  if (!Number.isFinite(wholeTotalUsd) || wholeTotalUsd < 0) return null;
  // AN EMPTY WALLET (owner, 2026-12-25: "when rwa is on, show the rwa bars"): the shares under-target users see, all at $0.
  if (wholeTotalUsd === 0) {
    // The three shares of the whole (GOLD_THREE_PART_RECORD, 2026-12-28).
    const stablePct = t.portfolioStablePct;
    const none = { crypto: "0.0%", stables: "0.0%", rwa: null };
    return {
      empty: true, rwaPriced: !input.goldUnpriced, 
      current: { cryptoUsd: 0, cryptoPct: 0, stableUsd: 0, stablePct: 0, rwaUsd: input.goldUnpriced ? null : 0, rwaPct: input.goldUnpriced ? null : 0 },
      recommended: { cryptoUsd: 0, cryptoPct: t.portfolioCryptoPct, stableUsd: 0, stablePct, rwaUsd: 0, rwaPct: t.targetRwaPct, bufferFloorApplied: false },
      currentDifference: none, recommendedDifference: none, rwaAboveTargetHeld: false,
    };
  }
  const rec = recommendedAllocation({ totalUsd: wholeTotalUsd, targetStablePct: t.portfolioStablePct, bufferTargetUsd: input.bufferTargetUsd, targetRwaPct: t.targetRwaPct });
  if (!rec || rec.rwaUsd === undefined || rec.rwaPct === undefined) return null; // the three shares do not fit: no guess
  const rwaPriced = !input.goldUnpriced;
  // Unpriced PAXG is in no total, so it is no part of any bar: crypto and stables read as if it were not held.
  // (GLDx or XAUt0 held beside it does have a price: never read as crypto, but the RWA share is still not known.)
  const goldUsd = Math.max(0, input.goldUsd);
  const bars = dashboardCurrentBars({ wholeTotalUsd, stableUsd, goldUsd });
  const current = { cryptoUsd: bars.cryptoUsd, cryptoPct: bars.cryptoPct, stableUsd, stablePct: bars.stablePct, rwaUsd: rwaPriced ? goldUsd : null, rwaPct: rwaPriced ? bars.goldPct : null };
  // WHAT CRYPTO AND STABLES ARE COMPARED ON. AMENDED 2026-12-28 (owner: "yes, build the three-part Rebalance now, wording
  // ok" — GOLD_THREE_PART_RECORD): ALL bars and Differences are shares of the whole against the three-way targets, under
  // the RWA target too; the three Recommended rows add up to the portfolio. (Until then: the two-way target of the part not
  // held as RWA while RWA was under its target.) PAXG with no price is in no total, so the whole is what is priced.
  const recommended = { cryptoUsd: rec.cryptoUsd, cryptoPct: rec.cryptoPct, stableUsd: rec.stableUsd, stablePct: rec.stablePct, rwaUsd: rec.rwaUsd, rwaPct: rec.rwaPct, bufferFloorApplied: rec.bufferFloorApplied };
  const compare = { curCrypto: current.cryptoPct, curStable: current.stablePct, recCrypto: recommended.cryptoPct, recStable: recommended.stablePct };
  return {
    empty: false,
    rwaPriced,
    current,
    recommended,
    currentDifference: {
      crypto: pointDifference(compare.curCrypto, compare.recCrypto),
      stables: pointDifference(compare.curStable, compare.recStable),
      rwa: current.rwaPct === null ? null : pointDifference(current.rwaPct, recommended.rwaPct),
    },
    recommendedDifference: {
      crypto: pointDifference(compare.recCrypto, compare.curCrypto),
      stables: pointDifference(compare.recStable, compare.curStable),
      rwa: current.rwaPct === null ? null : pointDifference(recommended.rwaPct, current.rwaPct),
    },
    // The exact share against the line, as the sale itself is tested; a gap that reads "0.0%" needs no explanation.
    rwaAboveTargetHeld: current.rwaPct !== null && current.rwaPct < RWA_SALE_LINE_PCT && pointDifference(current.rwaPct, recommended.rwaPct).startsWith("+"),
  };
}

const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * The card's spoken summary (its aria-label) for a user with an RWA target: RWA on BOTH sides, and ONE DECIMAL on all
 * three figures of each side (owner, 2026-12-23: "Agree"). The RWA phrases themselves are PROPOSED, NEEDS OWNER
 * APPROVAL. With PAXG unpriced the Current side says so (owner-approved sentence) instead of giving an RWA figure.
 */
export function rwaAllocationSummary(card: RwaAllocationCard, opts: { title: string; marketExcluded: boolean }): string {
  const c = card.current, r = card.recommended;
  return (
    `${opts.title}. Current mix by value: ` +
    `${ALLOCATION_LABEL_CRYPTO} ${usd0(c.cryptoUsd)} (${pctText1(c.cryptoPct)}%), ` +
    `${ALLOCATION_LABEL_STABLES} ${usd0(c.stableUsd)} (${pctText1(c.stablePct)}%)` +
    (c.rwaUsd !== null && c.rwaPct !== null ? `, ${ALLOCATION_LABEL_GOLD} ${usd0(c.rwaUsd)} (${rwaPctText(c.rwaPct)}%). ` : `. ${ALLOCATION_RWA_UNPRICED} `) +
    `Recommended target: ${ALLOCATION_LABEL_CRYPTO} ${usd0(r.cryptoUsd)} (${pctText1(r.cryptoPct)}%), ` +
    `${ALLOCATION_LABEL_STABLES} ${usd0(r.stableUsd)} (${pctText1(r.stablePct)}%)` +
    `, ${ALLOCATION_LABEL_GOLD} ` +
    `${usd0(r.rwaUsd)} (${pctText1(r.rwaPct)}%).` +
    (opts.marketExcluded ? ` ${ALLOCATION_MARKET_EXCLUDED}` : ` ${ALLOCATION_TARGET_CURRENT}`)
  );
}
