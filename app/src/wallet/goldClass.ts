/**
 * goldClass — tokenized gold as its OWN asset class (gold stage 1).
 *
 * ONE SWITCH. `GOLD_CLASS_ENABLED` is false. While it is false the approved gold mint is not in the token
 * registry (`lookupMint` does not know it), so no position is ever stamped `assetClass: "gold"` and every
 * reader below finds nothing: a wallet holding PAXG reads exactly as it did before this file existed
 * (an unnamed token carrying Jupiter's verified listing, counted on the crypto side). Fixture GC-1..GC-4.
 *
 * WHERE THE SWITCH IS READ. Where a position is NAMED (walletPosition.lookupMint and the reserved ticker
 * list in tokenListings) and in `isGoldPosition` below. Everything downstream asks `isGoldPosition`, which
 * needs the switch AND the stamp AND the exact approved mint — a look-alike carrying the ticker "PAXG" on
 * another mint is never gold, and a row that ARRIVES already stamped (a server snapshot, a stored suggestion)
 * is not gold on a build whose own switch is off: it is not drawn as "Gold" and is not taken out of the
 * percentages (review 2026-12-23, findings S2 / 5; fixture GC-23).
 *
 * TWO EXCEPTIONS, PROTECTIVE ONLY — they can only remove an action, never add a word or a number:
 *   - `carriesGoldStamp` ignores the switch. It keeps a stamped row OUT of Trim. No row is stamped in this repo
 *     while the switch is off, so with the switch off it changes nothing.
 *   - THE EXACT MINT IS NEVER BURNED OR CLEANED UP, SWITCH ON OR OFF (owner, 2026-12-23: "Yes"). This is the one
 *     behaviour that differs from before with the switch off: an unpriced PAXG with no sale route used to be
 *     offered for Burn. Read in tokenCleanup/leftOutCleanupRail.ts and suggestions/tokenCleanup/tokenCleanupBuilder.ts
 *     by `APPROVED_GOLD_MINT`. Fixtures GC-4 (off) and GC-16 (on).
 * AMENDED 2026-12-29 (PAXG_SALE_AS_TODAY_RECORD, at the end of this file; owner: "yes, let PAXG sell as today until gold is
 * released"): while the switch is off the servers treat a PAXG SALE as the ordinary swap it is in production. The second
 * exception above is unchanged and is still the one behaviour that differs.
 * AMENDED AGAIN 2026-12-29 (the same record, `leftOutSaleDecided`; owner: "yes, let the Sell card offer PAXG while gold is
 * off"): while the switch is off, PAXG the app leaves out is offered in the Sell card as before the gold work. Of the
 * second exception, "never BURNED" holds switch on or off; "never cleaned up" holds while the switch is on (and for a row
 * that arrives stamped): `isGoldOutOfCleanup` below, asked by tokenCleanup/leftOutCleanupRail.ts. Fixtures GC-26,
 * GC-30, GC-31.
 *
 * WHAT GOLD IS, WITH THE SWITCH ON:
 *   - named and priced like any approved token; counted in the portfolio's total value;
 *   - NOT crypto and NOT stables: Rebalance's crypto / stables percentages are measured over crypto + stables only;
 *   - never a Rebalance source or destination, never a Trim, cleanup, "left out" or burn candidate;
 *   - never part of the Safety Buffer (that list is our own stablecoins; unchanged);
 *   - Trim's share of the portfolio is measured over crypto + stables, the same base as Rebalance (owner,
 *     2026-12-23: "Yes") — NO LONGER: see AMENDED 2026-12-28 below;
 *   - PAXG WITH NO PRICE stops only the portfolio total. It is taken out of what the suggestions are worked out
 *     from (`withoutUnpricedGold`), so Rebalance and the monthly plan read as they would without it (owner,
 *     2026-12-23: "Yes"; useRailSuggestions, fixture GC-27);
 *   - on the Dashboard card the three Current bars are shares of the whole portfolio and add up to 100% (owner,
 *     2026-12-23: "all three as shares of the whole"; `dashboardCurrentBars`, fixture GC-29).
 *
 * DEFAULT, UNDECIDED (the plan's defaults; the owner has not answered these): Rebalance never buys or
 * sells gold; gold counts in Total Portfolio Value; whether Rebalance's percentages, the monthly plan and the
 * target's dollar amounts leave HELD gold out; every word. No share, cap or target for gold exists anywhere in this file.
 *
 * AMENDED 2026-12-23 (the RWA target; the text above is kept as it was written and is still TRUE FOR A USER WITH NO
 * RWA TARGET). The owner chose "B": the Recommended allocation gets a real RWA share. For a user WITH an RWA target
 * (the build switch on, he switched gold on himself, his table cell above 0 — suggestions/rwaTargetSharePolicy.ts):
 *   - gold HAS a target: the share rule as a percentage of the portfolio; crypto and stables split the rest;
 *   - every percentage (Rebalance, Trim, On Track) is a share of the WHOLE portfolio, gold included — this reverses
 *     the two lines above about "crypto + stables only" for these users only (his "A" to decision 5);
 *   - a gold sale is INDICATED only at 10% of the portfolio or more (his "C"); it is a flag — no card, no amount,
 *     because the cost and size of a sale are not decided (he asked "Why we need to sell $500 at a time?");
 *   - Rebalance never buys gold, and gold is never a source for a crypto / stables rebalance;
 *   - PAXG with no price: no RWA percentage, no gold sale or purchase indicated, crypto and stables as if not held.
 * A user with no RWA target (never switched gold on, table cell 0, switched off) keeps everything above, unchanged.
 * The records: GOLD_RWA_TARGET_RECORD below (his words, and what each line of the old undecided list became).
 *
 * AMENDED 2026-12-24 (stage 6). "It is a flag — no card, no amount" is no longer the whole story: the SUGGESTION of a gold
 * sale is built, behind its own switches, off (GOLD_SALE_STAGE6_RECORD at the end of this file). The sale itself is not.
 *
 * AMENDED 2026-12-28 (GOLD_TOP_UP_RECORD): a user with no contribution at all may be shown a "Buy PAXG" card, paid from USDC
 * above the Safety Buffer and the stablecoin target. The Rebalance card itself still never buys gold.
 *
 * AMENDED 2026-12-28 (GOLD_COUNT_RECORD): Trim's share is a share of the WHOLE portfolio for everyone, PAXG included.
 *
 * AMENDED 2026-12-28, LATER (GOLD_THREE_PART_RECORD): for a user with RWA on, Rebalance, its review and the Dashboard bars
 * count all three parts of the whole portfolio from the moment RWA is switched on, not only once RWA has reached its target.
 *
 * AMENDED 2026-12-28, D17 (COUNTED_RWA_RECORD): two more gold tokens, GLDx and XAUt0, COUNT as RWA. Two questions, two functions:
 *   - WHAT IS RWA (every share, total, bar and target): `isRwaPosition` / `deriveRwaValue` — PAXG and the counted tokens;
 *   - WHAT THE APP BUYS AND SELLS (sale, purchase, settlement, its notes and its price): `isGoldPosition` / `deriveGoldValue` /
 *     `goldHeldRaw` — PAXG only, as before.
 *
 * PURE. No fetching, no RPC, no wording.
 */
import type { WalletPosition } from "./walletPosition";

/** THE switch. False: nothing the user sees or the engine outputs changes. Turning it on is a release of all three repos together. */
export const GOLD_CLASS_ENABLED: boolean = false;

/** The one approved gold token: PAX Gold on Solana (Paxos). Exact mint; Token-2022; 6 decimals (read from the mint, fixture GC-6). */
export const APPROVED_GOLD_MINT = "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW" as const;
export const APPROVED_GOLD_TOKEN = {
  mint: APPROVED_GOLD_MINT,
  symbol: "PAXG",
  name: "PAX Gold",
  decimals: 6,
  tokenProgram: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  issuer: "Paxos",
} as const;

/**
 * For fixtures and the internal testing pages ONLY: run `run` as if the switch had the given value, then
 * restore it. Synchronous on purpose — nothing may await inside, so the value can never leak into another read.
 */
let scopedValue: boolean | null = null;
export function withGoldClass<T>(enabled: boolean, run: () => T): T {
  const before = scopedValue;
  scopedValue = enabled;
  try { return run(); } finally { scopedValue = before; }
}

export function isGoldClassEnabled(): boolean {
  return scopedValue ?? GOLD_CLASS_ENABLED;
}

/**
 * RWA TARGET, STAGE 1 (2026-12-23). Did THIS USER switch gold on, on a build where the gold class is on? Takes the
 * stored answer (SavedGoal.rwa_opt_in, read by state/goalState.savedRwaOptIn): only `true` counts; absent is off.
 * With GOLD_CLASS_ENABLED off this is false for everyone, so nothing that hangs on it can be reached.
 */
export function userSwitchedGoldOn(storedAnswer: boolean | null | undefined): boolean {
  return isGoldClassEnabled() && storedAnswer === true;
}

type GoldStampFields = Pick<WalletPosition, "assetClass" | "mint" | "type" | "side">;

/**
 * The stamp alone, whatever the switch says: stamped gold when it was named, AND the exact approved mint, AND a
 * held token (never a liability). PROTECTIVE USE ONLY (never trimmed, never cleaned up or burned) — see the header.
 */
export function carriesGoldStamp(p: GoldStampFields): boolean {
  return p.assetClass === "gold" && p.mint === APPROVED_GOLD_MINT && p.type === "token" && p.side !== "borrowed";
}

/**
 * The gold mint (PAXG) kept out of clean-up ENTIRELY — the sale as well as Burn: while the gold class is on, and for a row
 * that arrives stamped gold whatever the switch says (owner, 2026-12-23: "Yes", "Both I think"). With the class off and no
 * stamp it is false: PAXG the app leaves out may be SOLD as before the gold work (owner, 2026-12-29: "yes, let the Sell card
 * offer PAXG while gold is off" — PAXG_SALE_AS_TODAY_RECORD.leftOutSaleDecided). It is never BURNED either way: that is
 * asked of the mint alone (tokenCleanup/leftOutCleanupRail.ts isBurnCandidate, tokenCleanupBuilder.ts isProtectedFromBurn).
 */
export function isGoldOutOfCleanup(p: GoldStampFields): boolean {
  return p.mint === APPROVED_GOLD_MINT && (isGoldClassEnabled() || carriesGoldStamp(p));
}

/** Gold: the gold class is switched ON in this build, AND the row carries the stamp (exact mint, held token). */
export function isGoldPosition(p: GoldStampFields): boolean {
  return isGoldClassEnabled() && carriesGoldStamp(p);
}

/**
 * How much of the approved gold token a wallet read shows, over all its accounts, in base units ("0": none). By the exact
 * mint and WITHOUT the switch: it settles a purchase the app itself sent (contributionSchedule.resolveGoldSwapAttempt), and
 * that must not hang because the class was switched off afterwards. It values, labels and counts nothing.
 */
export function goldHeldRaw(positions: readonly WalletPosition[]): string {
  let sum = 0n;
  for (const p of positions) if (p.mint === APPROVED_GOLD_MINT && p.type === "token" && p.side !== "borrowed" && /^[0-9]+$/.test(p.amount)) sum += BigInt(p.amount);
  return sum.toString();
}

const valueOf = (positions: readonly WalletPosition[], counts: (p: WalletPosition) => boolean): number => {
  let sum = 0;
  for (const p of positions) if (counts(p) && typeof p.valueUsd === "number" && Number.isFinite(p.valueUsd) && p.valueUsd > 0) sum += p.valueUsd;
  return sum;
};

/** Sourced USD value of the PAXG held. 0 when none, or none priced. What the app can sell; for a share use `deriveRwaValue`. */
export function deriveGoldValue(positions: readonly WalletPosition[]): number {
  return valueOf(positions, isGoldPosition);
}

/**
 * COUNTED AS RWA, NEVER BOUGHT OR SOLD (owner, 2026-12-28 — COUNTED_RWA_RECORD): exact mints, never a ticker or a tag. The next
 * token (a tokenized stock) is his decision, not a new line here.
 */
export const COUNTED_RWA_TOKENS = [
  { mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re", symbol: "GLDx", name: "Gold xStock" },
  { mint: "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P", symbol: "XAUt0", name: "Tether Gold" },
] as const;

/** One of the counted mints, while the gold class is on. By the mint alone: for what must never be offered for sale or Burn. */
export function isCountedRwaMint(mint: string | null | undefined): boolean {
  return isGoldClassEnabled() && COUNTED_RWA_TOKENS.some((t) => t.mint === mint);
}

/** RWA: PAXG, or a counted token held in the wallet (never a liability). Never true while the gold class is off. */
export function isRwaPosition(p: GoldStampFields): boolean {
  return isGoldPosition(p) || (p.type === "token" && p.side !== "borrowed" && isCountedRwaMint(p.mint));
}

/** Sourced USD value of all the RWA held. A counted token with no price is left out of the portfolio like any other (verifiedTokenIdentity). */
export function deriveRwaValue(positions: readonly WalletPosition[]): number {
  return valueOf(positions, isRwaPosition);
}

/**
 * GLDx or XAUt0 is held but left out of the portfolio (no price, or no listing on this read): how much RWA the user has is
 * then not known, so no PAXG is bought. Takes the left-out rows of the wallet read.
 */
export function holdsUnvaluedCountedRwa(leftOut: readonly WalletPosition[]): boolean {
  return leftOut.some((p) => p.type === "token" && p.side !== "borrowed" && isCountedRwaMint(p.mint) && !/^0*$/.test(p.amount));
}

/** PAXG held with no sourced price: it has an amount but no value. (Not gold at all while the switch is off.) */
export function isUnpricedGold(p: WalletPosition): boolean {
  return isGoldPosition(p) && !(typeof p.valueUsd === "number" && Number.isFinite(p.valueUsd));
}

/**
 * The positions the SUGGESTIONS are worked out from: unpriced gold is left out, so it cannot stop Rebalance or the
 * monthly plan — gold is in neither calculation, so its missing price changes neither number (owner, 2026-12-23,
 * question 4: "Yes"). The portfolio TOTAL is still worked out from the full list, and still reads as not verified.
 * No unpriced gold (always, while the switch is off) → the very same array, not a copy.
 */
export function withoutUnpricedGold(positions: WalletPosition[]): WalletPosition[] {
  return positions.some(isUnpricedGold) ? positions.filter((p) => !isUnpricedGold(p)) : positions;
}

/**
 * The Dashboard card's three CURRENT bars (owner, 2026-12-23, question 7: "all three as shares of the whole").
 * With gold held (switch on) each is a share of the whole portfolio and the three add up to 100%. With no gold held
 * (always, while the switch is off) the two percentages are exactly the ones the card worked out before: shares of
 * `wholeTotalUsd`, gold 0. Dollar amounts are not changed by this function.
 */
export function dashboardCurrentBars(args: { wholeTotalUsd: number; stableUsd: number; goldUsd: number }): { cryptoUsd: number; cryptoPct: number; stablePct: number; goldPct: number } {
  const { wholeTotalUsd, stableUsd, goldUsd } = args;
  const base = goldUsd > 0 ? Math.max(0, wholeTotalUsd - goldUsd) : wholeTotalUsd; // crypto + stables
  const cryptoUsd = Math.max(0, base - stableUsd);
  const pct = (usd: number) => (wholeTotalUsd > 0 ? (usd / wholeTotalUsd) * 100 : 0);
  return { cryptoUsd, cryptoPct: pct(cryptoUsd), stablePct: pct(stableUsd), goldPct: goldUsd > 0 ? pct(goldUsd) : 0 };
}

/**
 * What the crypto / stables percentages are a share of: the total without RWA. With none held it is
 * the total itself, untouched (the same number, not a recomputed one).
 */
export function allocationBaseUsd(totalUsd: number, positions: readonly WalletPosition[]): number {
  const gold = deriveRwaValue(positions);
  return gold > 0 ? Math.max(0, totalUsd - gold) : totalUsd;
}

/**
 * OWNER DECISIONS, 2026-12-22 (ws_product_owner, Ashot Gyulzatyan) — encoded, not authored, by the preparer.
 * Only what he decided. His words are verbatim; in the second he typed "PAXF". The sentence stays as he typed
 * it; on 2026-12-23 he confirmed that PAXF means PAXG ("yes PAXG" — GOLD_CLASS_FOLLOW_UP_WORDS, question 1).
 */
const OWNER_TOKEN_STATEMENT_AS_TYPED = "we are solving the problem for the users who wants to invest in gold. so let's do PAXF if it's the most reliable on Solana";

/**
 * ADDED 2026-12-23 (the 2026-12-22 entry is unchanged). The nine stage-1 questions put to the owner on 2026-12-23
 * and his replies. The replies are his words, verbatim, as typed; the questions are as they were passed on with his
 * replies. `status` and `effect` are the evidence preparer's description of what was done with each — not his words.
 *   applied                    — built in this repo from his answer;
 *   recorded_for_a_later_stage — his words are kept; nothing was built from them here;
 *   not_answered               — his reply did not answer the question: nothing changed, it stays undecided;
 *   no_rule                    — a reply about how to proceed, not a product rule.
 */
export const GOLD_CLASS_FOLLOW_UP_WORDS = [
  { n: 1, askedOn: "2026-12-23", question: "Is the quoted sentence his; should it read PAXG?", answer: "yes PAXG", status: "applied",
    effect: "the_sentence_stays_as_typed_and_PAXF_is_confirmed_to_mean_PAXG" },
  { n: 2, askedOn: "2026-12-23", question: "Crypto and Stables percentages leave gold out?", answer: "what do you mean?", status: "not_answered",
    effect: "nothing_changed_kept_as_built_and_still_undecided" },
  { n: 3, askedOn: "2026-12-23", question: "Monthly plan and target dollar amounts leave gold out too?", answer: "No, if user opted in gold, we should add gold dca in the monthle plan and target dollar amounts", status: "recorded_for_a_later_stage",
    effect: "nothing_built_here_the_gold_purchase_in_the_monthly_plan_belongs_to_the_plan_stage_whether_HELD_gold_changes_the_crypto_stables_split_is_still_undecided" },
  { n: 4, askedOn: "2026-12-23", question: "PAXG with no price stops only the portfolio total, not Rebalance or the monthly plan?", answer: "Yes", status: "applied",
    effect: "unpriced_gold_is_left_out_of_what_the_suggestions_are_worked_out_from_the_total_still_reads_as_not_verified" },
  { n: 5, askedOn: "2026-12-23", question: "Protect PAXG from Burn even with the switch off?", answer: "Yes", status: "applied",
    effect: "the_exact_mint_is_never_a_cleanup_or_burn_candidate_and_a_burn_naming_it_is_refused_switch_on_or_off" },
  { n: 6, askedOn: "2026-12-23", question: "Trim's \"X% of your portfolio\" measured over crypto + stables, same as Rebalance?", answer: "Yes", status: "applied",
    effect: "with_gold_held_and_the_switch_on_trims_share_is_measured_over_crypto_plus_stables" },
  { n: 7, askedOn: "2026-12-23", question: "The three Dashboard bars?", answer: "all three as shares of the whole", status: "applied",
    effect: "with_gold_held_and_the_switch_on_the_three_current_bars_are_shares_of_the_whole_portfolio_and_add_up_to_100" },
  { n: 8, askedOn: "2026-12-23", question: "Wording that becomes untrue with gold held?", answer: "Suggest options", status: "no_rule",
    effect: "no_string_changed_options_are_to_be_suggested_to_him" },
  { n: 9, askedOn: "2026-12-23", question: "Prepare the recorded-rule amendments as one list for him to approve?", answer: "ok", status: "no_rule",
    effect: "no_recorded_rule_changed_the_list_is_to_be_prepared_for_his_approval" },
] as const;

export const GOLD_CLASS_DECISION = {
  id: "gold_own_asset_class_paxg_v1",
  decidedAt: "2026-12-22",
  decidedByRole: "ws_product_owner",
  authoredByAutomatedAgent: false,
  ownerWords: [
    { question: "Gold as its own class?", answer: "Yes" },
    {
      question: "(the owner's own statement, on which gold token)",
      answer: OWNER_TOKEN_STATEMENT_AS_TYPED,
    },
  ],
  token: APPROVED_GOLD_TOKEN,
  rule: "Tokenized gold is its own asset class. The gold token is PAXG (Paxos), by exact mint.",
  condition: "PAXG \"if it's the most reliable on Solana\" — the comparison is the vetting review's, not this record's.",
  followUpWords: GOLD_CLASS_FOLLOW_UP_WORDS,
  notDecidedHere: [
    "Whether the crypto and stables percentages leave gold out (built as the plan default: Rebalance's are shares of crypto + stables only; the build brief marks this \"default, undecided\"). Asked 2026-12-23, not answered.",
    "What Rebalance and Trim do with gold (built as the plan default: never bought, sold or trimmed).",
    "Any share, step, cap or target for gold.",
    "Whether gold counts in Total Portfolio Value (built as the plan default: it does).",
    "Whether the monthly plan and the target's dollar amounts leave HELD gold out (built: they are measured over crypto + stables only). His 2026-12-23 reply is about adding a gold purchase to the plan — the plan stage — and does not answer this.",
    "What the concentration review's share of the portfolio is measured over (built: the whole portfolio INCLUDING gold, unchanged — a different base from Rebalance's and, since 2026-12-23, from Trim's).",
    "PAXG as an approved token by name, its ticker reserved against look-alikes (built: yes, while the switch is on).",
    "How the Dashboard card compares Current with Recommended now that the Current bars are shares of the whole (built: the Recommended bars, the target's dollar amounts and the hover \"Difference\" stay shares of crypto + stables).",
    "What else should change while PAXG has no price (built: the Portfolio total reads as not verified and the Dashboard total leaves it out, as for any holding with no price; every suggestion is worked out as if the unpriced gold were not held).",
    "Every user-facing word, the slice colour and the icon.",
    "The opt-in, the plan row, the Vetting row and any purchase.",
    "Turning the switch on.",
  ],
} as const;

/** His nine replies of 2026-12-23, exactly as typed ("monthle" is his). Pinned so a reply cannot be tidied unnoticed. */
const FOLLOW_UP_ANSWERS_AS_TYPED = "yes PAXG | what do you mean? | No, if user opted in gold, we should add gold dca in the monthle plan and target dollar amounts | Yes | Yes | Yes | all three as shares of the whole | Suggest options | ok";

export function validateGoldClassDecision(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const d = GOLD_CLASS_DECISION;
  if (d.decidedByRole !== "ws_product_owner" || d.authoredByAutomatedAgent !== false) errors.push("must be the product owner's decision, not an automated conclusion");
  if (d.decidedAt !== "2026-12-22") errors.push("decision date drifted");
  if (d.ownerWords.length !== 2 || d.ownerWords[0].question !== "Gold as its own class?" || d.ownerWords[0].answer !== "Yes") errors.push("the class answer must be quoted as given");
  // The whole sentence, as typed (his "PAXF" included) — a quote is never corrected or shortened (review 2026-12-23, finding 4).
  if (d.ownerWords[1].answer !== OWNER_TOKEN_STATEMENT_AS_TYPED) errors.push("the token statement must be quoted exactly as he typed it");
  if (/outside the crypto|percentages/i.test(d.rule)) errors.push("the rule must state only what he answered: the percentages are a built default, not his words");
  if (d.token.mint !== APPROVED_GOLD_MINT || d.token.symbol !== "PAXG" || d.token.decimals !== 6) errors.push("the recorded token is not the approved mint");
  if (!/^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(d.token.mint)) errors.push("mint is not a Solana address");
  if (d.notDecidedHere.length < 12) errors.push("the undecided list must stay recorded");
  // 2026-12-23: nine questions, nine replies, as typed. Only 1, 4, 5, 6 and 7 were built from.
  const f = d.followUpWords;
  if (f.length !== 9 || f.some((w, i) => w.n !== i + 1 || w.askedOn !== "2026-12-23")) errors.push("the 2026-12-23 replies must be the nine, in order");
  if (f.map((w) => w.answer).join(" | ") !== FOLLOW_UP_ANSWERS_AS_TYPED) errors.push("a 2026-12-23 reply is not quoted as he typed it");
  if (f.filter((w) => w.status === "applied").map((w) => w.n).join(",") !== "1,4,5,6,7") errors.push("only replies 1, 4, 5, 6 and 7 were built from");
  if (f[1].status !== "not_answered" || !d.notDecidedHere.some((s) => s.includes("percentages leave gold out"))) errors.push("question 2 was not answered and must stay undecided");
  if (f[2].status !== "recorded_for_a_later_stage" || !d.notDecidedHere.some((s) => s.includes("leave HELD gold out"))) errors.push("reply 3 is for the plan stage; held gold in the plan's measure stays undecided");
  if (d.notDecidedHere.some((s) => /no price does|protected from burn/.test(s))) errors.push("burn protection and the no-price case were decided on 2026-12-23");
  if (GOLD_CLASS_ENABLED !== false && d.notDecidedHere.some((s) => s.startsWith("Turning the switch on"))) errors.push("the switch is on, but no decision to turn it on is recorded");
  return { valid: errors.length === 0, errors };
}

export const GOLD_CLASS_DECISION_VALIDATION = validateGoldClassDecision();

/**
 * ADDED 2026-12-23, LATER THE SAME DAY (every entry above is unchanged and stays readable). THE RWA TARGET.
 * The owner chose option "B" and answered the follow-up decisions. His words are verbatim, as typed; `meaning` is the
 * evidence preparer's description of what each reply was given to — not his words. The share table and the sale line
 * themselves live in suggestions/rwaTargetSharePolicy.ts (its own dated, versioned policy record).
 *
 * `oldUndecidedList` goes through GOLD_CLASS_DECISION.notDecidedHere LINE BY LINE (same order, same count) and says
 * what each became. That list is not rewritten: it is what was undecided after the stage-1 answers. `stillNotDecided`
 * is the list as it stands NOW. The list and its check (`validateGoldRwaTargetRecord`) change together.
 */
export const GOLD_RWA_TARGET_RECORD = {
  id: "gold_rwa_target_v1",
  decidedAt: "2026-12-23",
  decidedByRole: "ws_product_owner",
  authoredByAutomatedAgent: false,
  ownerWords: [
    { n: "option", answer: "B", meaning: "the_recommended_allocation_gets_a_real_rwa_share" },
    { n: "labels", answer: "RWA is good", meaning: "the_class_is_called_RWA" },
    { n: "labels", answer: "Yes keep PAXG where it says sol usdc etc", meaning: "per_asset_rows_keep_PAXG" },
    { n: "target_number", answer: "yes, use the share rule", meaning: "the_rwa_target_is_the_share_rule_as_a_percentage_of_the_portfolio" },
    { n: "rebalance_may_suggest_selling_gold_above_target", answer: "yes", meaning: "rebalance_may_suggest_selling_gold_above_target" },
    { n: "below_target_only_the_monthly_plan_buys", answer: "agree", meaning: "rebalance_never_buys_gold" },
    { n: "buying_stops", answer: "stop at the target", meaning: "amends_the_approved_stop_at_10_percent" },
    { n: 1, answer: "C", meaning: "a_gold_sale_is_suggested_only_at_10_percent_of_the_portfolio_or_more" },
    { n: 2, answer: "Why we need to sell $500 at a time?", meaning: "NOT_DECIDED_he_asked_a_question_back" },
    { n: 3, answer: "A", meaning: "no_rwa_target_for_a_holder_who_never_switched_gold_on_a_table_cell_of_0_or_gold_switched_off" },
    { n: 4, answer: "A", meaning: "the_monthly_plan_buys_only_the_approved_share_of_each_contribution" },
    { n: 5, answer: "A", meaning: "with_an_rwa_target_every_percentage_is_a_share_of_the_whole_portfolio" },
    { n: 6, answer: "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete.", meaning: "his_own_sentence" },
    { n: 7, answer: "agree on both", meaning: "the_unpriced_paxg_state_and_the_on_track_state_as_proposed_to_him" },
  ],
  /** One entry per line of GOLD_CLASS_DECISION.notDecidedHere, in its order. */
  oldUndecidedList: [
    { was: "percentages leave gold out", now: "decided_for_users_with_an_rwa_target", by: "A (decision 5): shares of the whole portfolio. For a user with no RWA target it stays as built and undecided." },
    { was: "What Rebalance and Trim do with gold", now: "decided_in_part", by: "yes / agree / C: Rebalance may suggest selling gold above target, only at 10% or more; it never buys gold. Gold is still never trimmed. The sale itself is not built (decision 2)." },
    { was: "Any share, step, cap or target for gold", now: "decided", by: "yes, use the share rule / stop at the target" },
    { was: "Whether gold counts in Total Portfolio Value", now: "still_not_decided", by: "" },
    { was: "leave HELD gold out", now: "decided_for_users_with_an_rwa_target", by: "A (decision 5) for the target and the measurement. The monthly plan's own gold part is the plan stage (decision 4: A) and is not built." },
    { was: "concentration review's share", now: "still_not_decided", by: "" },
    { was: "PAXG as an approved token by name", now: "still_not_decided", by: "" },
    { was: "compares Current with Recommended", now: "decided_for_users_with_an_rwa_target", by: "B / A (decision 5): a third Recommended share, all shares of the whole. The Dashboard card itself is a later stage." },
    { was: "while PAXG has no price", now: "decided_for_users_with_an_rwa_target", by: "agree on both (decision 7)" },
    { was: "Every user-facing word", now: "decided_in_part", by: "RWA is good / Yes keep PAXG where it says sol usdc etc. Every other new word is still proposed." },
    { was: "The opt-in, the plan row", now: "still_not_decided", by: "" },
    { was: "Turning the switch on", now: "still_not_decided", by: "" },
  ],
  stillNotDecided: [
    "What a suggested gold sale may cost and how large one sale may be (decision 2). Asked 2026-12-23; his reply was a question: \"Why we need to sell $500 at a time?\". Nothing is built: no sale card, no sale amount, no sale lane.",
    "Whether gold counts in Total Portfolio Value (built as the plan default: it does).",
    "For a user with NO RWA target: whether the crypto and stables percentages, the monthly plan and the target's dollar amounts leave held gold out (built: they are measured over crypto + stables only).",
    "What the concentration review's share of the portfolio is measured over (built: the whole portfolio including gold, unchanged).",
    "PAXG as an approved token by name, its ticker reserved against look-alikes (built: yes, while the switch is on).",
    "Whether only a share that is over its own target may be the source of a rebalance (built for users with an RWA target, as PROPOSED: USDC moved into crypto is limited to the stables above their target). Proposed to him, never answered in his words.",
    "What an unpriced PAXG means for the crypto and stables TARGETS of a user with an RWA target (built: his three-way target is kept and RWA is measured as unknown). His \"agree on both\" covers the sentence proposed to him, not this detail.",
    "How half shares are shown (1.5%, 2.5%): one decimal is PROPOSED; the screens are a later stage.",
    "Every new user-facing word except \"RWA\", \"PAXG\" and \"Crypto + Stablecoins + RWA\"; the slice colour and the icon.",
    "The opt-in screen, the plan row (stage 5), the Dashboard's third Recommended row (stage 4), the Vetting row and any purchase.",
    "The server and frontend copies (stage 7).",
    "Turning the switch on.",
  ],
} as const;

/** His RWA-target replies of 2026-12-23, exactly as typed. Pinned so a reply cannot be tidied unnoticed. */
const RWA_TARGET_ANSWERS_AS_TYPED = "B | RWA is good | Yes keep PAXG where it says sol usdc etc | yes, use the share rule | yes | agree | stop at the target | C | Why we need to sell $500 at a time? | A | A | A | buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete. | agree on both";

export function validateGoldRwaTargetRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_RWA_TARGET_RECORD;
  if (r.decidedByRole !== "ws_product_owner" || r.authoredByAutomatedAgent !== false) errors.push("must be the product owner's decision, not an automated conclusion");
  if (r.decidedAt !== "2026-12-23") errors.push("decision date drifted");
  if (r.ownerWords.map((w) => w.answer).join(" | ") !== RWA_TARGET_ANSWERS_AS_TYPED) errors.push("an RWA-target reply is not quoted as he typed it");
  // The old list is gone through line by line: same count, same order, each line found by its own words.
  const old = GOLD_CLASS_DECISION.notDecidedHere;
  if (r.oldUndecidedList.length !== old.length) errors.push("every line of the old undecided list must be accounted for");
  r.oldUndecidedList.forEach((e, i) => { if (!(old[i] ?? "").includes(e.was)) errors.push(`old undecided line ${i + 1} is not the one accounted for`); });
  if (r.oldUndecidedList.some((e) => (e.now === "still_not_decided") !== (e.by === ""))) errors.push("a decided line must name the words that decided it, and an undecided one none");
  // Decision 2 is NOT decided: his reply was a question. It must head the list, and nothing may record it as decided.
  const d2 = r.ownerWords.find((w) => w.n === 2);
  if (!d2 || d2.answer !== "Why we need to sell $500 at a time?" || !d2.meaning.startsWith("NOT_DECIDED")) errors.push("decision 2 must be recorded as his question, not decided");
  if (!r.stillNotDecided[0].includes("decision 2") || !r.stillNotDecided[0].includes("Why we need to sell $500 at a time?") || !r.stillNotDecided[0].includes("no sale card, no sale amount, no sale lane")) errors.push("the cost and size of a suggested sale must stay first in the undecided list");
  // Whatever is still undecided in the old list must still be in the list as it stands now.
  for (const key of ["Total Portfolio Value", "concentration review's share", "PAXG as an approved token by name", "Turning the switch on"]) {
    if (!r.stillNotDecided.some((s) => s.includes(key))) errors.push(`still undecided, but missing from the list: ${key}`);
  }
  // What was built beyond his words must be listed as not decided.
  if (!r.stillNotDecided.some((s) => s.includes("over its own target")) || !r.stillNotDecided.some((s) => s.includes("unpriced PAXG")) || !r.stillNotDecided.some((s) => s.includes("half shares"))) errors.push("what was built as PROPOSED must be listed as not decided");
  if (r.stillNotDecided.length !== 12) errors.push("the undecided list and this check change together");
  if (GOLD_CLASS_ENABLED !== false && r.stillNotDecided.some((s) => s.startsWith("Turning the switch on"))) errors.push("the switch is on, but no decision to turn it on is recorded");
  return { valid: errors.length === 0, errors };
}

export const GOLD_RWA_TARGET_RECORD_VALIDATION = validateGoldRwaTargetRecord();

/**
 * ADDED 2026-12-23, AFTER THE RECORD ABOVE (which is unchanged and stays readable). STAGE 4 — THE SURFACES.
 * NO NEW OWNER DECISION is recorded here: he said nothing new. This entry only says what stage 4 built from the
 * replies already quoted in GOLD_RWA_TARGET_RECORD, and what it built BEYOND his words. Three lines of
 * `GOLD_RWA_TARGET_RECORD.stillNotDecided` call the Dashboard's third Recommended row and the half-share display "a
 * later stage"; they are now BUILT (for a user with an RWA target only), and are listed below as PROPOSED where they go
 * beyond his words. Decision 2 (the cost and size of a suggested gold sale) is still NOT decided — his reply was
 * "Why we need to sell $500 at a time?" — so no surface shows a sale.
 */
export const GOLD_RWA_SURFACES_RECORD = {
  id: "gold_rwa_surfaces_stage4_v1",
  addedAt: "2026-12-23",
  /** None. Every decision this stage rests on is quoted, as typed, in GOLD_RWA_TARGET_RECORD.ownerWords. */
  newOwnerWords: [] as readonly string[],
  authoredByAutomatedAgent: true,
  builtFromHisWords: [
    { words: "B", built: "The Dashboard card draws a third Recommended row, RWA, for a user with an RWA target." },
    { words: "A", decision: 5, built: "Every row of that card and every hover Difference is a share of the whole portfolio." },
    { words: "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete.", decision: 6, built: "The Recommended amounts put the Safety Buffer first." },
    { words: "agree on both", decision: 7, built: "With PAXG unpriced the Current RWA row shows no percentage; the On Track sentence says \"your allocation\"." },
    { words: "RWA is good", built: "The row and legend label is RWA." },
  ],
  proposedNeedsOwnerApproval: [
    "One decimal for an RWA percentage and an RWA Difference when the figure is not whole (1.5%, 2.5%); crypto and stables stay whole numbers.",
    "The sentence under the bars when PAXG has no price: \"We couldn\u2019t price your PAXG, so your RWA share isn\u2019t shown.\"",
    "With PAXG unpriced: the three Recommended rows are still drawn, as shares of what is priced; neither RWA row has a hover; the Current RWA amount reads as a dash.",
    "A user with an RWA target who holds no PAXG sees a Current RWA row at $0.",
    "The spoken summary's RWA phrases on both sides.",
    "One more Rebalance review row, \"Current RWA allocation\", for a user with an RWA target holding priced PAXG.",
    "The two sides of one row show the same Difference with opposite signs (the size is rounded, then signed).",
  ],
  notBuilt: [
    "Any gold sale: card, amount, cost line, button (decision 2 is not decided).",
    "The line \"Your monthly plan adds PAXG until RWA reaches your target.\" — the monthly plan buys no gold until stage 5, so the line would be false; it is in no user-facing string.",
    "The monthly plan's review for a user with an RWA target: it still speaks of the crypto / stablecoin split of crypto + stables (stage 5).",
    "The opt-in screen; the server and frontend copies.",
  ],
} as const;

export function validateGoldRwaSurfacesRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_RWA_SURFACES_RECORD;
  if (r.addedAt !== "2026-12-23") errors.push("date drifted");
  if (r.newOwnerWords.length !== 0 || r.authoredByAutomatedAgent !== true) errors.push("this entry records no owner decision and must say an automated agent wrote it");
  // Every quoted reply must be one already on record, letter for letter.
  const onRecord: readonly string[] = GOLD_RWA_TARGET_RECORD.ownerWords.map((w) => w.answer);
  for (const b of r.builtFromHisWords) if (!onRecord.includes(b.words)) errors.push(`not a reply on record: ${b.words}`);
  if (!r.notBuilt[0].includes("decision 2 is not decided")) errors.push("the gold sale must head the not-built list");
  if (!r.proposedNeedsOwnerApproval.some((s) => s.includes("One decimal")) || !r.proposedNeedsOwnerApproval.some((s) => s.includes("Current RWA allocation"))) errors.push("what was built beyond his words must be listed as proposed");
  return { valid: errors.length === 0, errors };
}

/**
 * ADDED 2026-12-23, AFTER THE TWO RECORDS ABOVE (both unchanged and still readable). THE REVIEW OF STAGES 1 TO 4.
 * NO NEW OWNER DECISION is recorded here. Two independent reviews read the build; this entry says what they found that
 * goes BEYOND HIS WORDS and was not marked before, and what must be answered before the gold class may be switched on.
 * Nothing here is a rule of his. Every line is PROPOSED, NEEDS OWNER APPROVAL, or a question for him.
 *
 * Decision 2 (the cost and size of a suggested gold sale) is STILL NOT DECIDED in this record: the only reply of his on
 * record is the question "Why we need to sell $500 at a time?". No sale card, sale amount or sale lane exists.
 */
export const GOLD_RWA_REVIEW_RECORD = {
  id: "gold_rwa_review_stages_1_4_v1",
  addedAt: "2026-12-23",
  /** None. */
  newOwnerWords: [] as readonly string[],
  authoredByAutomatedAgent: true,
  /** Built, reachable only with the switch on and gold switched on, and NOT his words. Each needs his answer. */
  builtBeyondHisWords: [
    "The crypto and stables TARGETS become the three-way shares from the moment gold is switched on, also while RWA is below its target or not held at all. Rebalance cannot buy gold, so the missing RWA share sits in stablecoins, and switching gold on alone can add or enlarge a \"swap SOL to USDC\" card or remove a \"USDC into SOL\" one. Built from the recorded \"crypto and stables split the rest\"; whether it applies before the RWA share is held was never put to him.",
    "Which target \"stop at the target\" means on a small portfolio: the measurement and its flag `monthlyPlanMayBuyGold` use the plain table share; the Dashboard card's Recommended RWA amount is buffer first and can be smaller. Nothing reads the flag; stage 5 must not until he has answered.",
    "The 10% sale line is tested on the unrounded share: a wallet whose share is a hair under 10 can be shown as \"10%\" with no sale indicated.",
    "The market adjustment figure is scaled to the whole portfolio for a user with an RWA target (6 points at a 4% share read 5.76). No screen reads it for these users.",
    "The dash shown in place of the Current RWA amount while PAXG has no price (state/approvedCopy.ts, ALLOCATION_RWA_NO_AMOUNT).",
    "The Total Portfolio Value caption of a user with an RWA target who holds no priced PAXG still reads \"Crypto + Stablecoins\", beside a card with RWA rows.",
    "With a Rebalance card suppressed for a user with an RWA target, the staking suggestion can show while RWA is at 10% or more and no gold card exists.",
  ],
  /** While any line is here the gold class must stay off (the check below refuses a build with the switch on). */
  mustBeSettledBeforeTheSwitchIsOn: [
    "The monthly plan's review still names the two-way target (\"63.5% crypto / 36.5% stablecoin\") beside a Dashboard that shows three shares, and measures over crypto + stables (decision 5, \"A\", names the plan review; it is stage 5 and not built).",
    "The cost and size of a suggested gold sale (decision 2 is not decided), so a user at 10% or more has a flag and no card.",
    "The opt-in screen, and the server and frontend copies.",
  ],
} as const;

export function validateGoldRwaReviewRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_RWA_REVIEW_RECORD;
  if (r.addedAt !== "2026-12-23") errors.push("date drifted");
  if (r.newOwnerWords.length !== 0 || r.authoredByAutomatedAgent !== true) errors.push("this entry records no owner decision and must say an automated agent wrote it");
  if (!r.builtBeyondHisWords[0].includes("also while RWA is below its target")) errors.push("the three-way targets below target must head the list of what was built beyond his words");
  if (!r.builtBeyondHisWords.some((s) => s.includes("stop at the target")) || !r.builtBeyondHisWords.some((s) => s.includes("10% sale line"))) errors.push("the buying target and the sale-line rounding must stay listed as not his words");
  if (!r.mustBeSettledBeforeTheSwitchIsOn.some((s) => s.includes("decision 2 is not decided"))) errors.push("the undecided gold sale must stay among what blocks the switch");
  if (GOLD_CLASS_ENABLED !== false && r.mustBeSettledBeforeTheSwitchIsOn.length > 0) errors.push("the switch is on while the review still lists what must be settled first");
  return { valid: errors.length === 0, errors };
}

export const GOLD_RWA_REVIEW_RECORD_VALIDATION = validateGoldRwaReviewRecord();

/**
 * ADDED 2026-12-23, AFTER THE THREE RECORDS ABOVE (all unchanged and still readable). THE OWNER'S ANSWERS TO THE REVIEW.
 * He answered decision 2 and the eight questions the review of stages 1 to 4 left open, and approved four strings.
 * His words are verbatim, as typed. `putToHim` is the statement each reply was given to, as it was passed on to the
 * preparer with his replies; `meaning`, `status` and every other field are the evidence preparer's, not his words.
 *
 * HOW THE WORDS REACHED THE PREPARER: see `howTheWordsReachedThePreparer`. The preparer did not see the chat itself.
 *
 * WHAT THIS ENTRY DOES TO THE THREE ABOVE. It goes through, line by line and in their order,
 *   GOLD_RWA_TARGET_RECORD.stillNotDecided (12 lines), GOLD_RWA_REVIEW_RECORD.builtBeyondHisWords (7 lines) and
 *   GOLD_RWA_REVIEW_RECORD.mustBeSettledBeforeTheSwitchIsOn (3 lines), and says what each became. Those lists are not
 *   rewritten: they are what stood before these answers. The lists as they stand NOW are `proposedNeedsOwnerApproval`
 *   and `mustBeSettledBeforeTheSwitchIsOnNow` below. The older checks still read their own (frozen) lists; the check of
 *   THIS entry refuses a build with the switch on while `mustBeSettledBeforeTheSwitchIsOnNow` is not empty.
 *
 * DECISION 2 IS NOW ANSWERED AND RECORDED ONLY. No sale card, sale amount, sale lane or cost check for a suggested gold
 * sale exists in the code (stage 6). The $500 limit he approved earlier stays a limit on PURCHASES only.
 */
export const GOLD_RWA_ANSWERS_RECORD = {
  id: "gold_rwa_answers_to_the_review_v1",
  decidedAt: "2026-12-23",
  decidedByRole: "ws_product_owner",
  authoredByAutomatedAgent: false,
  howTheWordsReachedThePreparer:
    "The eight numbered replies and \"wording looks good\" were relayed to the preparer, verbatim, as the owner's own message. The decision-2 reply and the text of what each reply was given to (`putToHim`) came in the task text, which states that the coordinating session saw him type every one of them. The preparer did not see the chat.",
  ownerWords: [
    { n: "decision_2", answer: "no fixed size, cost limit decides, 1% is ok", putToHim: "The cost and size of a suggested gold sale.", status: "recorded_nothing_built",
      meaning: "no_fixed_dollar_size_for_a_suggested_gold_sale_the_app_suggests_the_largest_sale_whose_live_quote_stays_within_a_1_percent_cost_limit_the_500_dollar_limit_stays_for_purchases_only" },
    { n: 1, answer: "Ok", putToHim: "While RWA is under target, crypto and stablecoins are measured only over the part not held as RWA, so switching gold on changes no card.", status: "applied",
      meaning: "see_implementationOfAnswer1" },
    { n: 2, answer: "Yes", putToHim: "On a small portfolio the plan stops buying at the card's buffer-first figure (e.g. $123), not the plain table share.", status: "applied",
      meaning: "the_may_buy_flag_compares_the_gold_held_with_the_dashboard_cards_buffer_first_recommended_rwa_amount" },
    { n: 3, answer: "Agree", putToHim: "A suggested sale sells down to the target, as far as the 1% cost limit allows.", status: "recorded_nothing_built",
      meaning: "a_suggested_gold_sale_aims_at_the_target_and_is_limited_by_the_1_percent_cost_limit_no_sale_is_built" },
    { n: 4, answer: "Agree", putToHim: "The 10% line is tested on the exact share and the share is shown with one decimal (9.9%).", status: "applied",
      meaning: "the_sale_line_stays_tested_on_the_unrounded_share_and_a_share_under_10_never_reads_10_point_0" },
    { n: 5, answer: "Agree", putToHim: "One decimal on all three rows for users with a target.", status: "applied",
      meaning: "every_percentage_of_the_dashboard_card_and_its_spoken_summary_has_one_decimal_for_a_user_with_an_rwa_target" },
    { n: 6, answer: "Ok", putToHim: "Unpriced PAXG keeps the Recommended RWA row.", status: "applied_as_already_built",
      meaning: "with_paxg_unpriced_the_recommended_rwa_row_is_still_drawn" },
    { n: 7, answer: "Ok", putToHim: "Caption stays \"Crypto + Stablecoins\" until PAXG is held.", status: "applied_as_already_built",
      meaning: "the_total_portfolio_value_caption_names_rwa_only_while_priced_paxg_is_held" },
    { n: 8, answer: "Both I think", putToHim: "PAXG with no price is protected from the sell offer as well as Burn.", status: "applied_as_already_built",
      meaning: "the_exact_gold_mint_is_never_a_left_out_cleanup_candidate_neither_the_sell_offer_nor_burn_switch_on_or_off" },
    { n: "wording", answer: "wording looks good", putToHim: "The four strings in `approvedWording`.", status: "applied",
      meaning: "the_four_strings_are_owner_approved_three_are_in_state_approvedCopy_the_fourth_is_for_stage_5" },
  ],
  /** Letter for letter. The first three are constants in state/approvedCopy.ts; the last is in no screen until stage 5. */
  approvedWording: [
    "We couldn\u2019t price your PAXG, so your RWA share isn\u2019t shown.",
    "Your Safety Buffer is fully funded, and your allocation is within the current review range.",
    "Current RWA allocation",
    "Your monthly plan adds PAXG until RWA reaches your target.",
  ],
  /**
   * THE IMPLEMENTATION OF HIS "Ok" (answer 1) — the exact arithmetic, as built (suggestions/rwaTargetSharePolicy.ts,
   * `rwaShareReachedTarget`; read by rebalanceAssessment.ts, trimAssessment.ts, onTrackAssessment.ts,
   * rebalanceSuggestion.ts and rwaAllocationCard.ts). The preparer's working-out, not his words.
   */
  implementationOfAnswer1: {
    rwaShare: "priced gold held, divided by the whole portfolio (gold included)",
    reached: "gold is held with a price AND its share is at or above the user's table share (4% for Medium, 5 Years)",
    whileReached: "as before (decision 5, \"A\"): crypto and stables are shares of the WHOLE portfolio, held against the three-way targets (63.5 / 36.5 at 4% become 60.96 / 35.04 / 4)",
    whileUnder: "crypto and stables are shares of (whole portfolio minus gold held), held against the TWO-WAY target (63.5 / 36.5) — the measurement the same wallet has before gold is switched on",
    covers: "the Rebalance card and its review, On Track and its sentence, Trim's share, the USDC a rebalance may draw, and the Crypto and Stables hover Difference on the Dashboard card",
    notChanged: "the Dashboard card's bars: three Current rows as shares of the whole, three Recommended rows as the three-way shares, the Safety Buffer first",
  },
  /** GOLD_RWA_TARGET_RECORD.stillNotDecided, line by line, in its order. */
  oldStillNotDecided: [
    { was: "decision 2", now: "decided_recorded_nothing_built", by: "no fixed size, cost limit decides, 1% is ok / Agree (answer 3)" },
    { was: "Total Portfolio Value", now: "still_not_decided", by: "" },
    { was: "For a user with NO RWA target", now: "still_not_decided", by: "" },
    { was: "concentration review's share", now: "still_not_decided", by: "" },
    { was: "PAXG as an approved token by name", now: "still_not_decided", by: "" },
    { was: "over its own target", now: "still_not_decided", by: "" },
    { was: "unpriced PAXG", now: "decided_in_part", by: "Ok (answer 6): the Recommended RWA row stays. The crypto and stables TARGETS with PAXG unpriced are now the two-way ones (it counts as under target) — PROPOSED." },
    { was: "half shares", now: "decided", by: "Agree (answer 5)" },
    { was: "Every new user-facing word", now: "decided_in_part", by: "wording looks good: four strings. The dash, the spoken summary's RWA phrases, the slice colour and the icon are still proposed." },
    { was: "The opt-in screen, the plan row", now: "still_not_decided", by: "" },
    { was: "The server and frontend copies", now: "still_not_decided", by: "" },
    { was: "Turning the switch on", now: "still_not_decided", by: "" },
  ],
  /** GOLD_RWA_REVIEW_RECORD.builtBeyondHisWords, line by line, in its order. */
  oldBuiltBeyondHisWords: [
    { was: "also while RWA is below its target", now: "answered_and_changed", by: "Ok (answer 1)" },
    { was: "stop at the target", now: "answered_and_changed", by: "Yes (answer 2)" },
    { was: "10% sale line", now: "answered_kept_and_the_shown_figure_changed", by: "Agree (answer 4)" },
    { was: "market adjustment figure", now: "still_proposed", by: "" },
    { was: "The dash shown in place", now: "still_proposed", by: "" },
    { was: "Total Portfolio Value caption", now: "answered_kept_as_built", by: "Ok (answer 7)" },
    { was: "staking suggestion can show", now: "still_proposed", by: "" },
  ],
  /** GOLD_RWA_REVIEW_RECORD.mustBeSettledBeforeTheSwitchIsOn, line by line, in its order. */
  oldMustBeSettled: [
    { was: "monthly plan's review still names the two-way target", now: "still_must_be_settled", by: "" },
    { was: "decision 2 is not decided", now: "answered", by: "no fixed size, cost limit decides, 1% is ok" },
    { was: "The opt-in screen", now: "still_must_be_settled", by: "" },
  ],
  /** Built, reachable only with the switch on and gold switched on, and NOT his words. As it stands NOW. */
  proposedNeedsOwnerApproval: [
    "\"Under target\" (answer 1) is tested against the plain table share, not the Dashboard card's buffer-first figure. On a small portfolio a user can sit between the two: the plan no longer buys (answer 2) and crypto and stables are still measured as before gold.",
    "PAXG with no price counts as under target: crypto and stables are then measured exactly as before gold was switched on (two-way targets). Before these answers the three-way targets were kept.",
    "While RWA is under target the Dashboard card's Recommended bars stay the three-way shares (61.0 / 35.0 / 4.0), while the Crypto and Stables hover Difference and the Rebalance card use the two-way target (63.5 / 36.5). The bars and the cards can disagree by up to the RWA share.",
    "While RWA is under target: the On Track sentence stays \"your crypto allocation\", the Rebalance review has no \"Current RWA allocation\" row, and Trim's share is measured over crypto + stables — all as before gold was switched on.",
    "The moment RWA reaches its target the measurement moves to the whole portfolio and the three-way targets; a difference near the 10-point review range can then gain or lose a Rebalance card (a two-way gap of 10.3 points reads 9.9 at a 4% share).",
    "One decimal is always shown for a user with an RWA target, also on whole figures (\"4.0%\", \"0.0%\"). The three figures of a side can add up to 99.9 or 100.1.",
    "An RWA share under 10 that would round to 10.0 is shown as 9.9 (his example); every other figure is rounded to the nearest tenth.",
    "The market adjustment figure is scaled to the whole portfolio while the three-way targets apply (6 points at a 4% share read 5.76). No screen reads it for these users.",
    "The dash shown in place of the Current RWA amount while PAXG has no price (state/approvedCopy.ts, ALLOCATION_RWA_NO_AMOUNT).",
    "The spoken summary's RWA phrases on both sides.",
    "With a Rebalance card suppressed for a user with an RWA target, the staking suggestion can show while RWA is at 10% or more and no gold card exists.",
    "A rebalance that moves USDC into crypto is limited to the stables above their own target, once RWA has reached its target.",
  ],
  /** Decided, and not built. Nothing here moves money today. */
  decidedNotBuilt: [
    "A suggested gold sale (stage 6): no fixed size; the largest sale whose live quote stays within a 1% cost limit; down to the target. No card, amount, lane or cost check exists; a user at 10% or more has a flag and no card.",
    "The line \"Your monthly plan adds PAXG until RWA reaches your target.\" (stage 5): approved; in no screen, because the monthly plan buys no gold yet.",
  ],
  /** While any line is here the gold class must stay off (the check below refuses a build with the switch on). */
  mustBeSettledBeforeTheSwitchIsOnNow: [
    "The monthly plan's review still names the two-way target (\"63.5% crypto / 36.5% stablecoin\") beside a Dashboard that shows three shares, and measures over crypto + stables (decision 5, \"A\", names the plan review; it is stage 5 and not built).",
    "The opt-in screen, and the server and frontend copies.",
  ],
} as const;

/** His replies of 2026-12-23 to the review, exactly as typed. Pinned so a reply cannot be tidied unnoticed. */
const RWA_ANSWERS_AS_TYPED = "no fixed size, cost limit decides, 1% is ok | Ok | Yes | Agree | Agree | Agree | Ok | Ok | Both I think | wording looks good";

export function validateGoldRwaAnswersRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_RWA_ANSWERS_RECORD;
  if (r.decidedByRole !== "ws_product_owner" || r.authoredByAutomatedAgent !== false) errors.push("must be the product owner's decision, not an automated conclusion");
  if (r.decidedAt !== "2026-12-23") errors.push("decision date drifted");
  if (r.ownerWords.map((w) => w.answer).join(" | ") !== RWA_ANSWERS_AS_TYPED) errors.push("a reply to the review is not quoted as he typed it");
  if (r.ownerWords.map((w) => String(w.n)).join(",") !== "decision_2,1,2,3,4,5,6,7,8,wording") errors.push("the replies must be decision 2, the eight answers in order, and the wording");
  if (!/did not see the chat/.test(r.howTheWordsReachedThePreparer)) errors.push("the record must say how the words reached the preparer");
  // Decision 2 and answer 3 are about a sale that is NOT built: they must stay recorded as nothing built.
  if (r.ownerWords.filter((w) => w.status === "recorded_nothing_built").map((w) => String(w.n)).join(",") !== "decision_2,3") errors.push("decision 2 and answer 3 are recorded only: no sale is built");
  if (!r.decidedNotBuilt[0].includes("No card, amount, lane or cost check exists")) errors.push("the unbuilt gold sale must head the decided-not-built list");
  if (r.approvedWording.length !== 4) errors.push("four strings were approved");
  // Each older list is gone through line by line: same count, same order, each line found by its own words.
  const lists: Array<[string, ReadonlyArray<{ was: string; now: string; by: string }>, readonly string[]]> = [
    ["the RWA-target record's undecided list", r.oldStillNotDecided, GOLD_RWA_TARGET_RECORD.stillNotDecided],
    ["the review record's built-beyond-his-words list", r.oldBuiltBeyondHisWords, GOLD_RWA_REVIEW_RECORD.builtBeyondHisWords],
    ["the review record's must-be-settled list", r.oldMustBeSettled, GOLD_RWA_REVIEW_RECORD.mustBeSettledBeforeTheSwitchIsOn],
  ];
  for (const [label, mine, old] of lists) {
    if (mine.length !== old.length) errors.push(`every line of ${label} must be accounted for`);
    mine.forEach((e, i) => { if (!(old[i] ?? "").includes(e.was)) errors.push(`${label}: line ${i + 1} is not the one accounted for`); });
    if (mine.some((e) => /^still_/.test(e.now) !== (e.by === ""))) errors.push(`${label}: a decided line must name the words that decided it, and an undecided one none`);
    // Only words on record may decide a line.
    for (const e of mine) if (e.by !== "" && !r.ownerWords.some((w) => e.by.startsWith(w.answer))) errors.push(`${label}: "${e.was}" is decided by words that are not on record`);
  }
  // A must-be-settled line leaves the list only when he answered it; every other one is still in the list as it stands.
  const stillOpen = r.oldMustBeSettled.filter((e) => e.now === "still_must_be_settled");
  if (r.mustBeSettledBeforeTheSwitchIsOnNow.length !== stillOpen.length || !stillOpen.every((e) => r.mustBeSettledBeforeTheSwitchIsOnNow.some((s) => s.includes(e.was)))) errors.push("the must-be-settled list may lose only the lines he answered");
  // What the answers left as built-beyond-his-words must still be listed as proposed.
  for (const key of ["market adjustment figure", "The dash shown in place", "staking suggestion can show"]) if (!r.proposedNeedsOwnerApproval.some((s) => s.includes(key))) errors.push(`still proposed, but missing from the list: ${key}`);
  if (!r.proposedNeedsOwnerApproval[0].includes("plain table share") || !r.proposedNeedsOwnerApproval.some((s) => s.includes("PAXG with no price counts as under target")) || !r.proposedNeedsOwnerApproval.some((s) => s.includes("bars and the cards can disagree"))) errors.push("what answer 1 was built with beyond his words must be listed as proposed");
  if (GOLD_CLASS_ENABLED !== false && r.mustBeSettledBeforeTheSwitchIsOnNow.length > 0) errors.push("the switch is on while this record still lists what must be settled first");
  return { valid: errors.length === 0, errors };
}

export const GOLD_RWA_ANSWERS_RECORD_VALIDATION = validateGoldRwaAnswersRecord();

/**
 * ADDED 2026-12-24, AFTER THE RECORDS ABOVE (all unchanged and still readable). STAGE 5 — THE GOLD PART OF THE MONTHLY PLAN.
 * NO NEW OWNER WORDS are recorded here: `builtFromHisWords` quotes replies already on record above, letter for letter.
 * `standingDecisions` are owner decisions as they were passed on to the preparer — NOT quotations of him.
 *
 * WHAT THIS ENTRY CHANGES IN THE ONE ABOVE. GOLD_RWA_ANSWERS_RECORD.mustBeSettledBeforeTheSwitchIsOnNow has two lines: the
 * plan's review (built here) and the opt-in screen with the copies (still open). Its frozen list still refuses a build
 * with the switch on, which is right: the list as it stands now is `mustBeSettledBeforeTheSwitchIsOnNow` below.
 */
export const GOLD_PLAN_STAGE5_RECORD = {
  id: "gold_monthly_plan_stage5_v1",
  addedAt: "2026-12-24",
  newOwnerWords: [] as readonly string[],
  authoredByAutomatedAgent: true,
  builtFromHisWords: [
    { words: "yes, use the share rule", built: "Each contribution puts the approved share into PAXG, off the top: it adds up to $50 before a purchase, at most $500 per purchase." },
    { words: "A", decision: 4, built: "The plan buys only that share, also while RWA is far below target." },
    { words: "stop at the target", built: "No PAXG part once RWA has reached the target." },
    { words: "Yes", answer: 2, built: "The target the plan stops at is the Dashboard card's buffer-first figure." },
    { words: "buffer first, then RWA and crypto share what is left in proportion and no gold is bought while the buffer is incomplete.", built: "No plan and no PAXG part while the Safety Buffer is incomplete." },
    { words: "agree on both", decision: 7, built: "No PAXG part while PAXG has no price." },
    { words: "A", decision: 5, built: "The plan's review names the three shares of the whole portfolio." },
    { words: "wording looks good", built: "\"Your monthly plan adds PAXG until RWA reaches your target.\" stands under the Dashboard bars while RWA is below target." },
  ],
  /** As passed on to the preparer; not his words. */
  standingDecisions: [
    "A purchase may pass through GLDx.",
    "The $100,000 pool rule cannot see the pools a purchase uses; that blind spot is recorded, not closed.",
    "If gold cannot be bought that day the user may skip the gold part, and the month can close.",
    "No stop on purchases if Paxos changes the token.",
  ],
  proposedNeedsOwnerApproval: [
    "Nothing is carried past a purchase or a skip: a share over $500, the cents under a whole dollar and a skipped amount are not added to a later purchase.",
    "Only a finished contribution adds up: the share of a month left unfinished is not counted; what had added up before it is kept.",
    "The last purchase is cut to the target, so the plan never buys past it; a gap under $50 is not bought.",
    "While gold may not be bought (target reached, no price) nothing adds up; what had added up before is kept.",
    "When less than $50 is left beside the PAXG part, that rest is kept in USDC.",
    "Weekly, quarterly and occasional contributions follow the same rule, each by its own amount.",
    "\"Skip PAXG\" is offered only while PAXG cannot be bought; a skipped amount stays in USDC, counts as $0 invested, and a skip can be taken back that month (owner, 2026-12-28: \"let's have undo in E36 as we have for BTC and ETH\").",
    "The purchase is a minor pair: total cost at most 0.50%, price impact under 0.50%.",
    "When the Dashboard line shows: not while PAXG has no price, not with no contribution amount; it does show while the Safety Buffer is incomplete and for a plan that is not monthly.",
    "Every new word of the PAXG row, the skip, the adding-up line and the three-share sentence (state/approvedCopy.ts, the stage 5 block).",
  ],
  notBuilt: [
    "The purchase itself. The transaction server refuses USDC -> PAXG whatever the switches say; no screen opens the PAXG swap; no record of a sent or landed PAXG purchase exists, so the button must stay off.",
    "The server's half of the period record: it refuses a PAXG part and a skipped part, and silently drops what the share has added up to.",
    "Closing the empty GLDx account a purchase leaves in the wallet.",
  ],
  mustBeSettledBeforeTheSwitchIsOnNow: [
    "The server must accept the PAXG part, \"skipped\" and what the share has added up to, before any browser sends them.",
    "The PAXG purchase: until it works, the Dashboard line and the plan promise what the user can only skip.",
    "The opt-in screen, and the server and frontend copies.",
  ],
} as const;

export function validateGoldPlanStage5Record(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_PLAN_STAGE5_RECORD;
  if (r.addedAt !== "2026-12-24") errors.push("date drifted");
  if (r.newOwnerWords.length !== 0 || r.authoredByAutomatedAgent !== true) errors.push("this entry records no owner decision and must say an automated agent wrote it");
  const onRecord: readonly string[] = [...GOLD_RWA_TARGET_RECORD.ownerWords, ...GOLD_RWA_ANSWERS_RECORD.ownerWords].map((w) => w.answer);
  for (const b of r.builtFromHisWords) if (!onRecord.includes(b.words)) errors.push(`not a reply on record: ${b.words}`);
  if (!r.notBuilt[0].includes("The purchase itself")) errors.push("the unbuilt purchase must head the not-built list");
  if (r.proposedNeedsOwnerApproval.length !== 10) errors.push("the proposed list and this check change together");
  if (GOLD_CLASS_ENABLED !== false && r.mustBeSettledBeforeTheSwitchIsOnNow.length > 0) errors.push("the switch is on while this record still lists what must be settled first");
  return { valid: errors.length === 0, errors };
}

/**
 * ADDED 2026-12-24, AFTER THE RECORDS ABOVE (all unchanged and still readable). STAGE 6 — THE SUGGESTED GOLD SALE.
 * NO NEW OWNER WORDS are recorded here: `builtFromHisWords` quotes replies already on record above, letter for letter.
 *
 * WHAT THIS ENTRY CHANGES IN THE ONES ABOVE. Three lines call the sale "not built": GOLD_RWA_ANSWERS_RECORD.decidedNotBuilt
 * [0] and its two replies with status "recorded_nothing_built" (decision 2, answer 3). They are what stood on 2026-12-23.
 * The SUGGESTION is now built (the amount, the quote lane, the card, the review). THE SALE ITSELF IS STILL NOT BUILT.
 * The blockers of the switch are the ones of GOLD_PLAN_STAGE5_RECORD, plus the one below.
 */
export const GOLD_SALE_STAGE6_RECORD = {
  id: "gold_sale_suggestion_stage6_v1",
  addedAt: "2026-12-24",
  newOwnerWords: [] as readonly string[],
  authoredByAutomatedAgent: true,
  builtFromHisWords: [
    { words: "C", decision: 1, built: "A sale is suggested only when RWA is 10% of the portfolio or more, tested on the exact share." },
    { words: "no fixed size, cost limit decides, 1% is ok", decision: 2, built: "No dollar size. The amount suggested is the largest one asked whose quote cost 1% or less." },
    { words: "Agree", answer: 3, built: "The sale goes down to the target, as far as the 1% cost limit allows." },
    { words: "agree on both", decision: 7, built: "No sale while PAXG has no price; On Track does not show while a sale is indicated." },
    { words: "A", decision: 3, built: "A user with no RWA target is never told to sell." },
  ],
  proposedNeedsOwnerApproval: [
    "How the largest amount is found: the full amount, then $50, then the middle between the largest that passed and the smallest that did not; at most 8 quotes.",
    "The target a sale goes down to is the Dashboard card's Recommended RWA amount (buffer first), on a small portfolio less than the plain table share.",
    "Price impact must be under 1% too. His words name the cost.",
    "The $100,000 pool minimum stays for a pool that can be read; the PAXG / GLDx pool cannot be read ($45,294 on 2026-12-22), and that blind spot is recorded for sales as it is for purchases.",
    "Gold first: while a sale is being checked or can be suggested, the crypto / stablecoin Rebalance card waits for the next wallet read; when no sale can be suggested it shows.",
    "When no sale can be suggested the card stays, greyed, with the reason.",
    "No sale under $50, while the Safety Buffer is incomplete, while the allocation cannot be measured, or while the PAXG balance is not known to be freely movable.",
    "Every new word of the card and the review (state/approvedCopy.ts, the stage 6 block).",
  ],
  notDecided: [
    "Whether the app should still suggest staking SOL beside a flagged gold sale (built: as before, it does).",
  ],
  notBuilt: [
    "The sale itself. The transaction server refuses the category \"gold_sale\" whatever the switches say, and Swap is greyed in the review.",
    "The server and frontend copies.",
  ],
  mustBeSettledBeforeTheSwitchIsOnNow: [
    "The gold sale: until it works, a user at 10% or more reads a suggestion he cannot carry out in the app.",
  ],
} as const;

/**
 * ADDED 2026-12-24, AFTER THE RECORDS ABOVE (all unchanged and still readable). THE REVIEW OF STAGES 5 AND 6.
 * NO NEW OWNER WORDS are recorded here: `fixedToHisWords` quotes replies already on record above, letter for letter.
 */
export const GOLD_STAGES_5_6_REVIEW_RECORD = {
  id: "gold_stages_5_6_review_v1",
  addedAt: "2026-12-24",
  newOwnerWords: [] as readonly string[],
  authoredByAutomatedAgent: true,
  fixedToHisWords: [
    { words: "Ok", answer: 1, was: "With a plan open, switching gold on could change the Rebalance and the Kamino card: the PAXG dollars were no longer set aside, or were claimed too early.", now: "While PAXG cannot be bought the plan sets aside for other cards exactly what it set aside before gold." },
    { words: "stop at the target", was: "Once the user had acted in a month, the fixed PAXG amount was offered whole, up to $500 past the target.", now: "What is offered is cut to what is missing on this read." },
    { words: "Yes", answer: 2, was: "With a loan the plan stopped at a figure the Dashboard card did not show.", now: "The plan, the 10% line and the sale all read the card's own total." },
    { words: "Agree", answer: 4, was: "\"RWA allocation after swap\" could read 10.0% for a share under 10%.", now: "It is shown like every other RWA share: 9.9%." },
  ],
  proposedNeedsOwnerApproval: [
    "A loan is taken off the portfolio before the RWA share is worked out, because the Dashboard card does so; crypto and stablecoins are still measured without the loan, as before gold.",
    "While less than $50 is missing to the target nothing adds up, \"So far: ...\" and the Dashboard's plan line are hidden, and an open PAXG part reads as target reached and may be skipped.",
    "The dollars cut from a month's PAXG part are not bought and not carried: they stay USDC.",
    "When the wallet covers the PAXG part but not the SOL part, Rebalance may use that USDC first, as before gold.",
    "Once PAXG can be bought, a plan that only keeps USDC sets the PAXG dollars aside, so the Kamino card offers that much less than before gold.",
    "A user who has no RWA target on one read loses what had added up.",
    "The sale card's sentence when PAXG sits in two token accounts and only one can be sold from.",
  ],
  /** Seen in the review, left as it was: each needs his answer. */
  notDecided: [
    "Whether the server that builds transactions should refuse every sale of PAXG, whatever the request calls itself, until the sale's switch is on. Today it refuses only the category \"gold_sale\".",
    "Whether an open PAXG part closes by itself when gold is switched off in the middle of a month.",
    "Whether three shares with one decimal may add up to 99.9 or 100.1.",
  ],
} as const;

export function validateGoldStages56ReviewRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_STAGES_5_6_REVIEW_RECORD;
  if (r.addedAt !== "2026-12-24") errors.push("date drifted");
  if (r.newOwnerWords.length !== 0 || r.authoredByAutomatedAgent !== true) errors.push("this entry records no owner decision and must say an automated agent wrote it");
  const onRecord: readonly string[] = [...GOLD_RWA_TARGET_RECORD.ownerWords, ...GOLD_RWA_ANSWERS_RECORD.ownerWords].map((w) => w.answer);
  for (const b of r.fixedToHisWords) if (!onRecord.includes(b.words)) errors.push(`not a reply on record: ${b.words}`);
  if (r.proposedNeedsOwnerApproval.length !== 7 || r.notDecided.length !== 3) errors.push("the proposed and undecided lists and this check change together");
  return { valid: errors.length === 0, errors };
}

export function validateGoldSaleStage6Record(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_SALE_STAGE6_RECORD;
  if (r.addedAt !== "2026-12-24") errors.push("date drifted");
  if (r.newOwnerWords.length !== 0 || r.authoredByAutomatedAgent !== true) errors.push("this entry records no owner decision and must say an automated agent wrote it");
  const onRecord: readonly string[] = [...GOLD_RWA_TARGET_RECORD.ownerWords, ...GOLD_RWA_ANSWERS_RECORD.ownerWords].map((w) => w.answer);
  for (const b of r.builtFromHisWords) if (!onRecord.includes(b.words)) errors.push(`not a reply on record: ${b.words}`);
  if (!r.notBuilt[0].includes("The sale itself")) errors.push("the unbuilt sale must head the not-built list");
  if (r.proposedNeedsOwnerApproval.length !== 8 || !r.notDecided[0].includes("staking SOL")) errors.push("the proposed and undecided lists and this check change together");
  if (GOLD_CLASS_ENABLED !== false && r.mustBeSettledBeforeTheSwitchIsOnNow.length > 0) errors.push("the switch is on while this record still lists what must be settled first");
  return { valid: errors.length === 0, errors };
}

/**
 * HIS FOURTH ROUND OF ANSWERS, 2026-12-24 — four questions left by the step that applied the third round. Every earlier entry
 * stays as written; the lines below say which of their statements no longer hold.
 *   - GOLD_RWA_ANSWERS_RECORD.implementationOfAnswer1: `reached` named the plain table share, and `notChanged` said the
 *     Recommended bars stay the three-way shares while RWA is under target. Answers 1 and 2 replace both.
 */
export const GOLD_RWA_FOURTH_ANSWERS_RECORD = {
  id: "gold_rwa_fourth_answers_v1",
  decidedAt: "2026-12-24",
  decidedByRole: "ws_product_owner",
  /** One reply to all four questions, exactly as typed: each recommended option. */
  ownerWords: "all recommended",
  answers: [
    { n: 1, recommended: "The bars also show 63.5 / 36.5 until RWA reaches its target, with the RWA target shown separately.", status: "applied", where: "suggestions/rwaAllocationCard.ts" },
    { n: 2, recommended: "On a small portfolio RWA counts as at target at the card's buffer-first figure (e.g. $123), for the cards as for the plan.", status: "applied", where: "suggestions/rwaTargetSharePolicy.ts, rebalanceAssessment.ts, trimAssessment.ts (through useRailSuggestions.ts)" },
    { n: 3, recommended: "PAXG with no price counts as under target.", status: "applied_as_already_built", where: "suggestions/rwaTargetSharePolicy.ts" },
    { n: 4, recommended: "Accept that a Rebalance card can appear or disappear when RWA reaches its target.", status: "applied_as_already_built", where: "suggestions/rebalanceAssessment.ts" },
  ],
  /** The preparer's working-out, not his words. */
  proposedNeedsOwnerApproval: [
    "Until RWA reaches its target the Recommended crypto and stables dollars are shares of the part not held as RWA, so with the RWA target beside them the three rows add up to more than the portfolio.",
    "The spoken summary's \"RWA target $1,080 (4.0%).\" in that state.",
    "While the target cannot be worked out on a read (market file loading or failed) Trim tests the plain table share.",
  ],
  notDecided: ["The monthly plan's review still names the three final shares (61% crypto / 35% stablecoin / 4% RWA) while the bars show 63.5 / 36.5."],
} as const;

export function validateGoldRwaFourthAnswersRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_RWA_FOURTH_ANSWERS_RECORD;
  if (r.decidedAt !== "2026-12-24") errors.push("decision date drifted");
  if (r.ownerWords !== "all recommended") errors.push("the owner's reply is not quoted as typed");
  if (r.answers.map((a) => a.n).join() !== "1,2,3,4") errors.push("the four answers are not all there");
  if (r.proposedNeedsOwnerApproval.length !== 3 || r.notDecided.length !== 1) errors.push("the proposed and undecided lists and this check change together");
  return { valid: errors.length === 0, errors };
}

/**
 * 2026-12-24, one more answer. Asked who gets the USDC above the Safety Buffer when it covers the plan's PAXG part but not its
 * SOL part, he answered as below. It settles the fourth line of GOLD_STAGES_5_6_REVIEW_RECORD.proposedNeedsOwnerApproval.
 */
export const GOLD_SOL_FIRST_RECORD = {
  id: "gold_sol_first_v1",
  decidedAt: "2026-12-24",
  decidedByRole: "ws_product_owner",
  ownerWords: "sol should be the priority",
  builtFrom: [
    "Rebalance may use that USDC to buy SOL; nothing is kept back for PAXG (as already built).",
    "The preparer's reading, for the plan itself: PAXG can be bought only when the USDC covers the SOL part still to do as well.",
  ],
} as const;

/** 2026-12-24, the remaining questions about stages 5 and 6 (question 3 is GOLD_SOL_FIRST_RECORD). */
export const GOLD_RWA_FIFTH_ANSWERS_RECORD = {
  id: "gold_rwa_fifth_answers_v1",
  decidedAt: "2026-12-24",
  decidedByRole: "ws_product_owner",
  /** One reply, exactly as typed. "wording is ok" is about: "Your USDC goes to SOL first. PAXG needs $80 on top of that." */
  ownerWords: "wording is ok, all recommended",
  answers: [
    { n: 1, recommended: "The server refuses every PAXG sale until the sale switch is on.", status: "applied" },
    { n: 2, recommended: "With a loan, RWA is a share of what is left after the loan.", status: "applied_as_already_built" },
    { n: 4, recommended: "Gold switched off mid-month: the open PAXG part closes by itself.", status: "applied" },
    { n: 5, recommended: "With less than $50 missing to the target, nothing adds up.", status: "applied_as_already_built" },
    { n: 6, recommended: "The three percentages may add up to 99.9 or 100.1 because of rounding.", status: "applied_as_already_built" },
    { n: 7, recommended: "The RWA target disappears for a moment: what had added up is kept.", status: "applied" },
    { n: 8, recommended: "The plan's text keeps the final split and says it applies once RWA reaches its target.", status: "applied" },
  ],
  /** The preparer's working-out, not his words. */
  proposedNeedsOwnerApproval: [
    "The sentence for answer 8: \"Once RWA reaches its target, your recommended allocation is 61% crypto / 35% stablecoin / 4% RWA.\"",
    "Answer 4: the closed part reads \"Skipped\", as when he skips it himself, and stays skipped that month if gold is switched on again.",
    "Answer 7: kept only while he still wants gold; switching it off himself drops what had added up.",
  ],
} as const;

/** 2026-12-24. The plan's and the sale card's wording approved, and the screen where users switch gold on started. */
export const GOLD_OPT_IN_SCREEN_RECORD = {
  id: "gold_opt_in_screen_v1",
  decidedAt: "2026-12-24",
  decidedByRole: "ws_product_owner",
  ownerWords: "wording ok, start the screen where users switch gold on",
  approvedWording: "The 14 sentences listed to him (state/approvedCopy.ts, stage 5 and 6 blocks). Three strings were not in that list and stay marked PROPOSED.",
  earlierWordsKept: [
    { words: "No", askedOn: "2026-12-22", meaning: "The screen does not say PAXG didn't pass and does not list Paxos's powers." },
    { words: "Approved as written", askedOn: "2026-12-23", meaning: "One switch; the app sets the share from risk level, timeline and goal." },
  ],
  proposedNeedsOwnerApproval: [
    "Where it lives: a fourth card on the Goal page, changed in Edit Mode and saved with Save Changes. Not in Demo Mode or onboarding.",
    "The card names the target before he switches gold on (\"up to\", because the Safety Buffer can make it smaller), says he approves each swap, and says a sale may be suggested at 10%.",
    "Gold switched on and a 1 Year timeline chosen in the same edit is saved as on: nothing is bought, and it takes effect if he later picks a longer timeline.",
    "With no share for his answers the switch cannot be turned on; one already on can be turned off.",
    "Switching off asks for no extra confirmation: the card says what happens, and Save Changes confirms it.",
    "Every word of the card (state/approvedCopy.ts, GOAL_RWA_*).",
  ],
  notBuilt: ["The server field, and the live site's goal mapping (frontend/src/ds/integration/goalMapping.ts)."],
} as const;

/** 2026-12-24, later the same day: the switch is for RWA, and it and a short timeline exclude each other. AMENDS the entry above. */
export const RWA_SWITCH_RECORD = {
  id: "rwa_switch_v1",
  decidedAt: "2026-12-24",
  decidedByRole: "ws_product_owner",
  amends: "gold_opt_in_screen_v1",
  ownerWords: [
    { words: "Let's have Include RWA instead, because we'll add tokenized stocks soon.", built: "The switch reads \"Include RWA\"; the saved field is rwa_opt_in. Nothing was stored under the old name." },
    { words: "No", askedAbout: "a confirmation when switching off", built: "None." },
    { words: "If someone has 1 year timeline - do not let to turn on gold. And tell why on hover. Same if someone turned on gold, dont let to change timeline to 1 year or less", built: "state/rwaOptInCard.ts: the switch is disabled with the reason on hover; while it is on, 6 Months and 1 Year stay in the Timeline menu, disabled, with the reason. Replaces the third and fourth proposals of the entry above." },
  ],
  approved: {
    words: "wording ok, keep the big purchase lock, start the server part",
    decidedAt: "2026-12-24",
    covers: [
      "A big purchase with 2 Years or Not Sure Yet has no share in his table either: locked the same way, from both menus.",
      "The 13 strings of the card and the hovers (state/approvedCopy.ts, GOAL_RWA_*).",
    ],
  },
  /** Asked: when tokenized stocks are added, do users who already switched RWA on get them automatically, or are they asked first? */
  tokenizedStocks: { words: "for now let's do automatically, will rethink it later on", decidedAt: "2026-12-24", built: "Nothing more is needed: one saved answer, rwa_opt_in, covers every RWA. Open to change before stocks are added." },
} as const;

/** 2026-12-25: the switch and its description became a selector. AMENDS the entry above; the locks and the saved answer are as they were. */
export const INVESTMENTS_METHOD_RECORD = {
  id: "investments_method_v1",
  decidedAt: "2026-12-25",
  decidedByRole: "ws_product_owner",
  amends: "rwa_switch_v1",
  ownerWords: "instead of this, let's have a card with heading Investments, and then have a selector called 'Method' - inside we'll have 3 possible selections - Crypto & RWA, Crypto Only. Later on we'll add more options there. and we don't need this description",
  built: "state/investmentMethod.ts and components/GoalSettings.tsx: the two options he named, Crypto Only by default. Crypto & RWA saves rwa_opt_in as true. All four paragraphs of the description are gone, with every other sentence of that card.",
  /** His answers of 2026-12-25: "Just 2 for now" (he had written "3 possible selections"); "Yes" to light purple; "Yes" to the four hover texts (Save Changes, and the three that say "change Method to Crypto Only first"). */
  settled: { options: "Just 2 for now", rwaColour: "Yes", hoverTexts: "Yes", goalPageCases: "All A1-A18 approved" },
  toBeSettled: [],
} as const;

/** 2026-12-25, on "Current vs Recommended Allocation" and the monthly plan. AMENDS GOLD_RWA_ANSWERS_RECORD.approvedWording[3] and the plan's "So far" note approved 2026-12-24: both are in no screen any more. */
export const RWA_ALLOCATION_CARD_RECORD = {
  id: "rwa_allocation_card_v1",
  decidedAt: "2026-12-25",
  decidedByRole: "ws_product_owner",
  ownerWords: [
    "in current vs recommended allocation, remove 'Your monthly plan adds PAXG until RWA reaches your target.",
    "also let's find another color for rwa, the current one looks like warning",
    "from december investment remove 'PAXG is added once its share of your contributions reaches $50. So far: $40.'",
    "in b18, add a bar for rwa in recommended, just show it as 0",
    "in b21, when the price is unavailable, on hovering the recommended bar, say that price is unavailable or something like that",
    "in b25 do not show texts in Recommended as disabled.",
    "in b27, when rwa is on, show the rwa bars in current vs recommended allocations",
  ],
  built: "The line and its rule are deleted, and the plan's note. The share still adds up as before (to $10 since GOLD_SMALLEST_PURCHASE_RECORD); it is only not said. PAXG held with no RWA target: Recommended has an RWA row at $0 (selling it: RWA_OFF_SALE_RECORD). RWA is light purple (chart series 5) in the bars, the legend and both Portfolio charts. He approved the colour the same day.",
} as const;

/** 2026-12-25, on case B1 ("in b1, your december investment, shouldn't we have Paxg as well?"). AMENDS "add up to $50" of the share rule, for PAXG only. */
export const GOLD_SMALLEST_PURCHASE_RECORD = {
  id: "gold_smallest_purchase_v1",
  decidedAt: "2026-12-25",
  decidedByRole: "ws_product_owner",
  amends: "gold_monthly_plan_stage5_v1",
  ownerWords: "buy PAXG every month, check the real swap cost first",
  /** He was offered "for example $10" and answered with the words above; the figure was then checked, not changed. */
  smallestPurchaseUsd: 10,
  /** Live Jupiter quotes of 2026-12-25, USDC to PAXG, read only. Percent under Jupiter's own price; `total` adds our flat $0.01 network fee. The limit is 0.50%. */
  checkedCostPct: [{ usd: 10, quote: 0.033, total: 0.13 }, { usd: 20, quote: 0.015, total: 0.07 }, { usd: 40, quote: 0.015, total: 0.04 }, { usd: 100, quote: 0.011, total: 0.02 }],
  /** Once per wallet, not in the figures above: Solana's deposit for the PAXG account, about 0.0008 SOL ($0.05). */
  firstPurchaseDepositSol: 0.00079825,
  unchanged: ["A share under $10 adds up to it.", "The $50 minimum of SOL, BTC, ETH and of a PAXG sale.", "$500 per purchase, 0.50% cost limit, stop at the target."],
} as const;

/** 2026-12-25. AMENDS decision 3 ("A": a user with no RWA target is never told to sell) for one user: PAXG held, RWA switched off. */
export const RWA_OFF_SALE_RECORD = {
  id: "rwa_off_sale_v1",
  decidedAt: "2026-12-25",
  decidedByRole: "ws_product_owner",
  amends: "gold_sale_suggestion_stage6_v1",
  ownerWords: "if rwa is off, let's tell user to sell his paxg",
  built: "suggestions/goldSaleSizing.ts, deriveGoldOffSaleRequest: with a saved goal and RWA off, the Rebalance card suggests swapping all the PAXG to USDC, through the same quotes, review and checks as the sale to a target. The Dashboard's Recommended amounts are then shares of the whole portfolio.",
  proposedNeedsOwnerApproval: [
    "At any share, from $50: the 10% line is for users with an RWA target.",
    "The same 1% cost limit: a large holding is sold in parts.",
    "Shown below \"Top Up Your Safety Buffer\" as well: USDC only helps the buffer.",
    "The crypto / stablecoin Rebalance card waits for it, as for the sale to a target.",
  ],
  /** Shown to him on 2026-12-25 with the choices above; about those he said nothing. */
  approvedWording: { ownerWords: "wording ok", decidedAt: "2026-12-25", strings: "state/approvedCopy.ts, GOLD_SALE_OFF_*" },
  /** Unchanged: no sale for RWA saved as on with a share of 0 (1 Year; the Goal page does not allow it), PAXG with no price, or no saved goal. (PAXG that cannot be moved: GOLD_SALE_CANNOT_MOVE_RECORD.) */
  notBuilt: [] as readonly string[],
  /**
   * DECIDED 2026-12-29 (it stood in `notBuilt` as "Smith AI is not told of this rule yet."). He was shown the instruction below and
   * answered with the words quoted. It REPLACES, for this user, the proposed line of RWA_SERVER_STEP_RECORD ("Smith AI is told not to
   * suggest buying or selling PAXG to a user who holds it with no RWA target"), which stays for everyone else who holds RWA with no target.
   */
  smithAi: {
    decidedAt: "2026-12-29",
    decidedByRole: "ws_product_owner",
    ownerWords: "yes, build the instruction change with the two smaller items",
    /** What Smith AI is told about a user with a saved goal, Method "Crypto Only", who holds PAXG the app's sale can name. Verbatim. */
    instruction: "RWA target: none. This user's investment method is Crypto Only, but they hold PAXG. The app suggests swapping all of it to USDC; if they ask about their PAXG, say that, and point them to the Rebalance card. Do not suggest buying PAXG. If they would rather keep it, they can change Method to Crypto & RWA on the Goal page.",
    /** The server's half (not in this repo): services/smithAi/prompt.ts, services/wallet/dashboardCards.ts and services/wallet/goldSellBlocked.ts. */
    twoSmallerItems: [
      "The Recommended amounts Smith AI is given for this user are shares of the whole portfolio, as the Dashboard shows them.",
      "The \"Can't sell\" pause (GOLD_SELL_BLOCKED_RECORD) reaches the stored suggestions Smith AI reads.",
    ],
  },
} as const;

/** 2026-12-28, on case C2 (RWA far below its target, no monthly contribution, nothing said). AMENDS "only the monthly plan buys PAXG". */
export const GOLD_TOP_UP_RECORD = {
  id: "gold_top_up_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  amends: ["gold_monthly_plan_stage5_v1", "gold_purchase_lane_v1"],
  ownerWords: ["yes, give me ideas for c2. may be buy paxg?", "yes, build both now, wording ok", "yes to all three, wording ok"],
  built: "suggestions/goldTopUpSuggestion.ts: with RWA below its target and no contribution at all, a \"Buy PAXG\" card swaps the wallet's USDC that is above both the Safety Buffer and the stablecoin target; with no such USDC, a card asks for a monthly contribution and opens the Goal page.",
  unchanged: ["$10 to $500 per purchase, 0.50% cost limit, stop at the target, Safety Buffer first, Jupiter only, through GLDx or directly.", "SOL is never swapped to PAXG, and the Rebalance card never buys it.", "A user with a contribution sees neither card."],
  thenApproved: ["Both cards wait while a crypto / stablecoin Rebalance card can be acted on.", "The title \"Add a Monthly Contribution\", and \"to reach your target\" when the amount does reach it."],
} as const;

/** 2026-12-28. REPLACES the proposed "Gold first" of GOLD_SALE_STAGE6_RECORD and the last proposed line of RWA_OFF_SALE_RECORD. (AMENDED 2026-12-30 for RWA switched off: RWA_OFF_SALE_BESIDE_RECORD, right below.) */
export const GOLD_SALE_ORDER_RECORD = {
  id: "gold_sale_order_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  amends: ["gold_sale_suggestion_stage6_v1", "rwa_off_sale_v1"],
  ownerWords: "yes, suggest whichever is further from its target first",
  built: "suggestions/goldSaleSuggestion.ts, rebalanceGoesFirst: of the PAXG sale and the crypto / stablecoin Rebalance card, the one whose share is further from its target (in percentage points) shows; the other waits until the wallet is read again. The same with RWA switched off (PAXG against 0%).",
  toldToHim: ["USDC from a later PAXG sale stays in USDC until the monthly plan or a later rebalance uses it.", "The Safety Buffer card still comes before both."],
  unchanged: ["When no PAXG sale is possible, the crypto / stablecoin card shows and the PAXG card is greyed with the reason."],
} as const;

/**
 * 2026-12-30. AMENDS GOLD_SALE_ORDER_RECORD for one user: RWA switched off (Method "Crypto Only"), PAXG held. Found in a
 * real-wallet test that day: $72 of PAXG in a $28,700 portfolio whose crypto was 15 points under its target. The crypto /
 * stablecoin card (withdraw $4,475 from Kamino, swap to SOL) always went first, so the PAXG sale could not show until that
 * large, unrelated move was made. He was asked the question below, and answered with the one word quoted.
 */
export const RWA_OFF_SALE_BESIDE_RECORD = {
  id: "rwa_off_sale_beside_v1",
  decidedAt: "2026-12-30",
  decidedByRole: "ws_product_owner",
  amends: ["gold_sale_order_v1", "rwa_off_sale_v1"],
  question: "PAXG sale for a Crypto Only user: keep it waiting behind a larger Rebalance, or show it beside that card?",
  ownerWords: "beside",
  built: "suggestions/useRailSuggestions.ts (`oneWaits` is never true with RWA off): the PAXG sale card and the crypto / stablecoin Rebalance card both show, each with its own review and its own swap; neither waits for the other, whichever is further from its target. suggestions/goldSaleSuggestion.ts, besideHolds, and components/RealWalletSuggestionsRail.tsx: they are made one after the other.",
  /** What he was not asked. Each follows a rule the product already has. */
  proposedNeedsOwnerApproval: [
    "One at a time: while the PAXG sale is with the wallet, or not yet seen to have ended, the Rebalance card's Review button spins and opens nothing — also when its USDC must first be withdrawn from Kamino and its review's button is that withdrawal — and while a Rebalance swap is on its way the PAXG sale's button does the same. The wallet read that shows how it ended works the other card out again; a review opened from an older read is closed at Approve, its swap or its withdrawal. (A withdrawal from Kamino under way does not hold the sale: it moves no PAXG, and the sale is of all of it.)",
    "The Top Pick is the engine's usual choice between the two (the larger effect on the allocation), and the Top Pick is listed first; otherwise the PAXG sale stands above the Rebalance card, as the greyed one already did.",
    "The Rebalance card no longer waits while the sale's quotes are being checked: it shows at once, and the sale card joins it when the quotes are back.",
    "An asset with no price: still one greyed card (the sale's when PAXG would be sold), not two with the same reason.",
  ],
  unchanged: [
    "With an RWA target (Method \"Crypto & RWA\") one of the two shows, whichever is further from its target, exactly as GOLD_SALE_ORDER_RECORD says.",
    "The sale with RWA off is what it was: all the PAXG, from $50, total cost within 1%, in parts when the cost calls for it, greyed with its reason on hover when it cannot be made (RWA_OFF_SALE_RECORD).",
    "Below \"Top Up Your Safety Buffer\" only the PAXG sale shows; no On Track while PAXG is to be sold; not while a PAXG purchase is on its way.",
    "Every sentence on both cards and in both reviews.",
    "What Smith AI is told (RWA_OFF_SALE_RECORD.smithAi): \"point them to the Rebalance card\" names the PAXG card, whose title is Rebalance.",
  ],
} as const;

/** 2026-12-28, on case C16 ("how do we solve C16"): the card said "52% of your portfolio" beside bars that show 50.9%. */
export const GOLD_COUNT_RECORD = {
  id: "gold_count_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  ownerWords: "yes, build both, wording ok",
  /** What he was shown and answered with those words. */
  trim: "Trim always counts the whole portfolio, PAXG included, RWA on or off, and keeps its wording. This replaces answer 6 of 2026-12-23 (crypto + stables) and, for Trim only, his \"Ok\" of the same day.",
  rebalance: "Rebalance keeps its calculation: RWA is left out until it reaches its target. While PAXG is held and left out, the USDC to SOL card and its review say \"Not counting RWA, crypto makes up 52% of your portfolio, below your 63.5% target.\"",
  /** The same day, after the two above were built: the SOL to USDC card, whose review shows the same percentages. */
  otherDirection: { ownerWords: "yes, add it there too, wording ok", text: "Not counting RWA, your crypto allocation is above target." },
  /**
   * WITHDRAWN THE SAME DAY (owner, on case C23: "so if rwa off, do not tell not counting rwa, just remove it"). The words are on
   * no card any more. With RWA off and PAXG held the card says "Crypto makes up 52% of your portfolio" (PAXG left out, as before)
   * beside bars that count the PAXG (48.5%): told to him.
   */
  notCountingRwaWordsRemoved: true,
  /** The preparer's detail, told to him: PAXG with no price is in no total on the page, so the sentence stays as it was. */
  unpriced: "no extra words",
  toldHim: "With a lot of PAXG held, a small token can fall under the Trim line, so fewer Trim cards show.",
} as const;

/**
 * 2026-12-28, after GOLD_COUNT_RECORD. He asked "what if it will answer to the question is your mix of crypto, stablecoins and
 * rwa right?", then "only when rwa is on", and was shown four rules and the card's wording. This REPLACES, for a user with RWA on:
 * his "Ok" of 2026-12-23 (crypto and stablecoins measured over the part not held as RWA until RWA reaches its target), the
 * two-way Recommended bars of "all recommended" (2026-12-24), GOLD_COUNT_RECORD.rebalance (the words "Not counting RWA" now
 * show only with RWA off), and "A user with a contribution sees neither card" of GOLD_TOP_UP_RECORD for the "Buy PAXG" card.
 */
export const GOLD_THREE_PART_RECORD = {
  id: "gold_three_part_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  amends: ["gold_rwa_answers_to_the_review_v1", "gold_rwa_fourth_answers_v1", "gold_count_v1", "gold_top_up_v1"],
  ownerWords: "yes, build the three-part Rebalance now, wording ok",
  scope: "only when rwa is on",
  /** The four rules as they were put to him. */
  rules: [
    "Everything counts all three: the Rebalance card, its review and the Recommended bars use the three shares of the whole portfolio (61% / 35% / 4% for Medium, 5 Years), and the Recommended amounts add up to the portfolio.",
    "Too much USDC: SOL first, then PAXG. Rebalance swaps USDC to SOL up to crypto's share of the whole; then \"Buy PAXG\" uses the USDC still above the stablecoin target, $10 to $500 at a time, at most 0.50% cost.",
    "Too much SOL: the same amount as before RWA was switched on. SOL is never sold to make room for RWA.",
    "Switching RWA on never makes a Rebalance card appear or disappear: what triggers the card stays the measurement from before, only the amounts and percentages change.",
  ],
  toldHim: [
    "Someone with 72% crypto sees a 61% target and no Rebalance card; the monthly plan closes that gap over time.",
    "\"Buy PAXG\" shows for anyone with RWA on and USDC above the stablecoin target, never from USDC the monthly plan needs that month.",
  ],
  /** The preparer's details, not his words. */
  proposedNeedsOwnerApproval: [
    "PAXG with no price: the user reads as with RWA on and no PAXG held (three shares of what is priced).",
    "USDC to SOL is never under $50 when the amount from before RWA was switched on reached $50 (except on a small portfolio where the Safety Buffer sets the target: rebalance_buffer_first_v1).",
    "\"Buy PAXG\" leaves out the USDC the contribution has spoken for and the PAXG the contribution is still to buy.",
    "With a loan, crypto and stablecoins are shares of everything held, and RWA a share of what is left after the loan.",
    "On Track still says \"your crypto allocation is within the current review range\" while RWA is under its target, beside bars that can show a larger three-way Difference.",
    "The monthly plan still splits a contribution on the crypto / stablecoin measurement (its review sentence was changed the same day: \"2. Agree\").",
  ],
} as const;

/**
 * 2026-12-28. NOT ABOUT GOLD ONLY: it changes the Rebalance card of EVERY user whose Safety Buffer is more than the
 * stablecoins' percentage of the portfolio (a small portfolio). He was told: the card followed the plain percentage while the
 * Dashboard bars put the Safety Buffer first; a fix "would change the target shown on the card for small portfolios, for
 * example \"below your 37.5% target\" instead of 61%, for all users". He asked "3. Can we do it now?" and it was built.
 */
export const REBALANCE_BUFFER_FIRST_RECORD = {
  id: "rebalance_buffer_first_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  ownerWords: "3. Can we do it now?",
  built: "suggestions/rebalanceAssessment.ts: the crypto and stablecoin targets of the Rebalance measurement are the Dashboard card's own (recommendedAllocationDisplay.ts): the Safety Buffer in stablecoins first, the rest in crypto (and RWA).",
  /** What follows from it, told to him after it was built. */
  consequences: [
    "On a small portfolio the card names the smaller target and swaps up to it, so USDC above the stablecoin target is left for PAXG.",
    "Whether a card shows is unchanged (the plain percentage's test), and so is the amount for a user with no RWA target; the card now says \"to reach your target\" where it said \"to move closer\".",
    "RWA off with PAXG held: the target named is worked out over crypto and stablecoins, the Dashboard bars over the whole.",
    "RWA on, small portfolio, crypto less than $50 under its buffer-first target: no USDC to SOL card, although the same wallet has one with RWA off. The USDC above the buffer is then offered to \"Buy PAXG\". An exception to rule 4 of gold_three_part_v1.",
    "The monthly plan's own split still uses the plain percentages.",
  ],
} as const;

/** 2026-12-28, on case D6: the monthly plan suggested buying PAXG while the Portfolio said "Can't sell". */
export const GOLD_SELL_BLOCKED_RECORD = {
  id: "gold_sell_blocked_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  ownerWords: "yes, pause PAXG purchases while Can't sell shows",
  built: "suggestions/tokenCheck/useGoldSellBlocked.ts: while CoinGecko flags PAXG as a token that cannot be sold, the monthly plan's PAXG part reads as not available (it can be skipped) and neither \"Buy PAXG\" nor the card that asks for a contribution shows.",
  unchanged: ["\"No stop\" if Paxos changes the token (his answer of 2026-12-22): only this warning pauses a purchase.", "\"High risk\" pauses nothing.", "No answer from the token check pauses nothing."],
  /** 2026-12-29: the hackathon was not won and the paid CoinGecko plan ended. Proposed to him: "PAXG pause: I'd pause purchases when Jupiter returns no sale route for PAXG." */
  amendedAt: "2026-12-29",
  amendmentOwnerWords: "yes, build the free version, all your recommendations ok",
  amendment: "The warning no longer comes from CoinGecko's flag (which answered \"unknown\" for PAXG) but from our server's own sale test: a Jupiter quote of about $50 of PAXG for USDC, at most once a minute (server/tokenCheck/tokenCheckService.ts, TOKEN_CHECK_SALE_TESTED_MINTS). Jupiter answering \"not tradable\" or \"no route\" twice in a row starts the pause, a quote ends it, and a test with no answer does neither (the last answer stands, for up to an hour).",
} as const;

/** 2026-12-28, on case D17: a wallet with $1,080 of GLDx read as 4% more crypto, and its monthly plan still bought PAXG. */
export const COUNTED_RWA_RECORD = {
  id: "counted_rwa_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  ownerWords: "yes, count GLDx and XAUt0 as RWA everywhere",
  /** What he was shown and answered with those words. */
  rules: [
    "GLDx and XAUt0 count as RWA in the charts, the Dashboard, Rebalance and the monthly plan, by exact token address.",
    "Once they fill the RWA target, no PAXG purchase is suggested.",
    "Only PAXG is ever bought or sold: the app never suggests buying or selling GLDx or XAUt0, over the target or with RWA switched off.",
    "Tokenized stocks stay in crypto until he decides on them.",
  ],
  toldHim: [
    "With a lot of GLDx, RWA can stay above its target: only PAXG can be sold to lower it.",
    "Counting is not recommending: neither token passed vetting, and the Vetting page is unchanged.",
  ],
  /** 2026-12-28, after he was shown the details below and the empty suggestions panel. */
  laterOwnerWords: "yes, all OK, show the three information cards",
  /** The preparer's details, approved with those words. */
  approvedDetails: [
    "The \"Crypto Only\" sale card keeps naming PAXG's own share; its review counts every RWA token before and after the sale.",
    "While RWA is 10% or more and above its target only because of GLDx or XAUt0, the three information cards (On Track) show when there is nothing else to do.",
    "Neither token is ever offered in the Sell or Burn cards when it has no price.",
    "While one of them is held with no price, PAXG purchases pause, the way they do while \"Can't sell\" shows.",
    "The hover note \"We suggest selling only when it reaches 10%\" shows only while PAXG is held.",
  ],
} as const;

/** 2026-12-28, on case C11 ("how do we solve C11?"): RWA far above its target, PAXG frozen, and nothing on the page said so. */
export const GOLD_SALE_CANNOT_MOVE_RECORD = {
  id: "gold_sale_cannot_move_v1",
  decidedAt: "2026-12-28",
  decidedByRole: "ws_product_owner",
  amends: ["gold_sale_suggestion_stage6_v1", "rwa_off_sale_v1"],
  ownerWords: "yes, build the greyed-out card, wording ok",
  built: "suggestions/goldSaleSizing.ts, whyGoldCannotMove: when a sale would be suggested but the PAXG cannot be moved, the sale card shows greyed, without a quote, with one of three reasons (frozen by the issuer, blocked otherwise, could not be checked).",
  unchanged: ["Only where a sale would be suggested: RWA at 10% or more, or RWA switched off, from $50.", "Never the Top Pick; every other card shows as before.", "PAXG with no price: no card."],
} as const;

/**
 * ADDED 2026-12-24, AFTER THE RECORDS ABOVE (all unchanged and still readable). THE SERVER'S HALF.
 * NO NEW OWNER WORDS: he asked for the step ("yes, start the server step"); this entry says which lines above it closes.
 */
export const RWA_SERVER_STEP_RECORD = {
  id: "rwa_server_step_v1",
  addedAt: "2026-12-24",
  newOwnerWords: [] as readonly string[],
  authoredByAutomatedAgent: true,
  startedOnHisWords: "yes, start the server step",
  /** Built and checked on the preparer's computer; NOT deployed. The switch may be turned on only after the deploy. */
  builtNotDeployed: [
    "The server's period record accepts a PAXG part, \"skipped\" (PAXG only, $0) and what the share has added up to, and keeps them.",
    "The server's copy of the suggestion code has the RWA target, the PAXG part and the suggested sale.",
    "The frontend copy, the opt-in switch and its saved answer.",
    "Smith AI's chat is told the RWA share and target apart from crypto and stablecoins.",
  ],
  closesOnceDeployed: { record: "gold_monthly_plan_stage5_v1", notBuilt: [1], mustBeSettledBeforeTheSwitchIsOnNow: [0, 2] },
  /** Preparer's choice, not his words. */
  proposedNeedsOwnerApproval: [
    "A PAXG purchase made on one device outranks a skip of the same part made on another.",
    "Smith AI is told not to suggest buying or selling PAXG to a user who holds it with no RWA target.",
  ],
  stillOpen: ["Buying and selling PAXG in the app."],
} as const;

/**
 * ADDED 2026-12-24, AFTER THE RECORDS ABOVE (all unchanged and still readable). BUYING AND SELLING PAXG IN THE APP.
 *
 * WHAT THIS ENTRY CHANGES IN THE ONES ABOVE. "The purchase itself" (GOLD_PLAN_STAGE5_RECORD.notBuilt[0]), "The sale itself"
 * (GOLD_SALE_STAGE6_RECORD.notBuilt[0]) and "Buying and selling PAXG in the app." (RWA_SERVER_STEP_RECORD.stillOpen) are
 * now BUILT, on the preparer's computer. They have not been tried with real money and are not deployed.
 */
export const GOLD_BUY_SELL_RECORD = {
  id: "gold_buy_sell_v1",
  addedAt: "2026-12-24",
  ownerWords: ["yes, start building PAXG buying and selling", "all approved"],
  authoredByAutomatedAgent: true,
  built: [
    "The monthly plan's PAXG row opens the same swap review as SOL's. What was sent and what landed is kept on the month's record.",
    "The suggested sale's review ends in the app's Swap button, for exactly the amount that was quoted.",
    "The server builds one unsigned transaction for either, checks and simulates it, and refuses a route through any token but GLDx.",
  ],
  closes: [
    { record: "gold_monthly_plan_stage5_v1", notBuilt: [0] },
    { record: "gold_sale_suggestion_stage6_v1", notBuilt: [0], mustBeSettledBeforeTheSwitchIsOnNow: [0] },
    { record: "rwa_server_step_v1", stillOpen: [0] },
  ],
  /** Five switches, all off; the purchase and the sale each need theirs in the browser and on the server, plus the class. */
  switchesOff: ["GOLD_CLASS_ENABLED", "GOLD_PURCHASE_BUTTON_ENABLED", "GOLD_SALE_SUGGESTION_ENABLED", "GOLD_DCA_EXECUTION_ENABLED", "GOLD_SALE_EXECUTION_ENABLED"],
  /** The preparer's proposals, shown to him as a numbered list and approved 2026-12-24: "all approved". */
  approvedByOwner: [
    "The cost limits hold again on the transaction's own quote: a purchase at most 0.50%, a sale at most 1%. With no price there is no transaction.",
    "A sale, too, may pass through GLDx and nothing else (his decision on GLDx was about a purchase).",
    "Only Jupiter builds a PAXG swap; Raydium is not used for it.",
    "One purchase at a time: SOL and PAXG wait for each other while one is being confirmed.",
    "A PAXG purchase whose USDC is gone but whose PAXG does not show stays \"being confirmed\" for a day before it can be bought again.",
    "The review of a sale states its total cost before Approve.",
    "The new words, marked \"all approved\" in state/approvedCopy.ts.",
  ],
  /** Not in the list he was shown. */
  proposedNeedsOwnerApproval: ["Price impact under 0.50% for a purchase and under 1.00% for a sale."],
  /** Known, said to him, and not solved here. */
  known: [
    "A first purchase also opens token accounts, whose deposit is paid in SOL and is not in the cost shown.",
    "The PAXG mint is not read again (fee, hook, authorities) before a purchase.",
    "Closing the review while the wallet window is open, buying again and signing both windows buys twice: the app cannot take back what the wallet already shows.",
    "RWA switched off and on again with neither the Dashboard nor the Portfolio opened in between: a page loaded while it was off can still take the PAXG part away until it is reloaded.",
    "Two devices that press Approve within the same moment can both buy: the server is asked first, but it cannot hold the purchase.",
    "A purchase signed in the seconds around the start of a new period can be recorded on the new one.",
    "A December purchase first reported after another device opened January no longer corrects what January had added up.",
  ],
  mustBeSettledBeforeTheSwitchIsOnNow: ["One real purchase and one real sale, signed on his Ledger."],
} as const;

export function validateGoldBuySellRecord(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const r = GOLD_BUY_SELL_RECORD;
  if (r.addedAt !== "2026-12-24") errors.push("date drifted");
  if (r.ownerWords.length !== 2 || r.authoredByAutomatedAgent !== true) errors.push("two replies of his are recorded, and an automated agent wrote this entry");
  if (!GOLD_PLAN_STAGE5_RECORD.notBuilt[r.closes[0].notBuilt[0]].includes("The purchase itself") || !GOLD_SALE_STAGE6_RECORD.notBuilt[r.closes[1].notBuilt[0]].includes("The sale itself") || !RWA_SERVER_STEP_RECORD.stillOpen[r.closes[2].stillOpen[0]].includes("Buying and selling")) errors.push("an entry this one closes says something else");
  if (r.approvedByOwner.length !== 7 || r.proposedNeedsOwnerApproval.length !== 1) errors.push("the approved list, the proposed list and this check change together");
  if (GOLD_CLASS_ENABLED !== false && r.mustBeSettledBeforeTheSwitchIsOnNow.length > 0) errors.push("the switch is on while this record still lists what must be settled first");
  return { valid: errors.length === 0, errors };
}

/**
 * ADDED 2026-12-29, AFTER THE RECORDS ABOVE (all unchanged and still readable). A review found that the transaction server
 * refused EVERY sale of PAXG while GOLD_SALE_EXECUTION_ENABLED was off, and counted only routes through GLDx, although the
 * gold class itself was off: a wallet that can sell PAXG in production today could no longer do so. He was asked, and said:
 */
export const PAXG_SALE_AS_TODAY_RECORD = {
  id: "paxg_sale_as_today_v1",
  decidedAt: "2026-12-29",
  decidedByRole: "ws_product_owner",
  amends: ["gold_buy_sell_v1"],
  ownerWords: "yes, let PAXG sell as today until gold is released",
  built: "suggestions/swapQuote/goldSaleSwapRule.ts, goldRulesHoldForSaleOf: the sale's own switch, the route's tokens (through GLDx or directly), \"only Jupiter\" and the total cost on the plan's own quote hold for a PAXG sale only while GOLD_CLASS_ENABLED is on. Asked by the transaction server (server/swapExecution/executionHandler.ts) and by the quote server (its handler and orchestrator).",
  whileTheClassIsOff: [
    "PAXG sold for USDC is the ordinary \"any token sold for USDC\" swap, planned, quoted, checked and built as in production: any route, Jupiter or Raydium, the ordinary 0.50% limits, the main swap switch only.",
    "The browser never names a PAXG limit for such a sale: it ends as every other swap does.",
  ],
  /** With the class on nothing changes: every line of GOLD_BUY_SELL_RECORD holds as written. */
  unchangedWhileTheClassIsOn: true,
  /** Kept with the class off, because none of them can stop a sale that works today. */
  keptWhileTheClassIsOff: [
    "The exact mint is never burned (his \"Yes\" of 2026-12-23).",
    "The label \"gold_sale\" opens nothing: unknown to the quote route, refused by the transaction server. Nothing in production sends it.",
    "USDC to PAXG is not a pair, as before.",
  ],
  /**
   * DECIDED LATER THE SAME DAY. This entry first left one case open: PAXG that the app leaves out (no price or not verified)
   * was offered in the Sell card before the gold work, and his answers of 2026-12-23 ("Yes", "Both I think") kept it out of
   * the Sell card as well as Burn, switch on or off. He was asked, and said:
   */
  leftOutSaleDecided: {
    decidedAt: "2026-12-29",
    decidedByRole: "ws_product_owner",
    ownerWords: "yes, let the Sell card offer PAXG while gold is off",
    whileTheClassIsOff: [
      "PAXG that the app leaves out is a candidate for the Sell card exactly as in production before the gold work: the same live quote, the same limits, the same card, and the Sell button in its drawer when the quote says the sale is worth making.",
      "It is never offered for Burn: not in the Burn card, not as its drawer's button, not in a burn review. When the quote says the sale is not worth making, or finds no route, PAXG gets no clean-up suggestion at all.",
    ],
    /** Class on: PAXG stays out of clean-up entirely (his "Yes" and "Both I think" of 2026-12-23 hold as written). */
    unchangedWhileTheClassIsOn: true,
    built: "wallet/goldClass.ts (isGoldOutOfCleanup), tokenCleanup/leftOutCleanupRail.ts (isCleanupCandidate, isBurnCandidate, leftOutDrawerAction), tokenCleanup/leftOutDispositions.ts (dispositionFromQuote), components/LiquidAssetsCard.tsx (the drawer's button). Fixtures GC-26, GC-30, GC-31.",
  },
  /** Nothing of this entry is left undecided. */
  needsOwnerDecision: [],
} as const;

/**
 * 2026-12-30. He was given a list of ten known leftovers of the gold work. One of them read, word for word, as `toldToOwner`
 * below. He was not asked how it should be solved, and answered the whole list with the words quoted. What was built for
 * this one, and the three rules the builder chose in doing so, which he has not seen, are listed apart.
 */
export const SALE_USDC_NOT_CONTRIBUTED_RECORD = {
  id: "sale_usdc_not_contributed_v1",
  decidedAt: "2026-12-30",
  decidedByRole: "ws_product_owner",
  toldToOwner: "USDC from a PAXG sale can count as that month's contribution. The plan may think you added money when you only sold gold.",
  ownerWords: "let's fix everything then commit and push",
  built: "suggestions/saleUsdc.ts and suggestions/contributionSchedule.ts, withUsdcNotContributed (moved by suggestions/useRailSuggestions.ts): the app keeps the USDC of its OWN PAXG sale apart from the contribution. The first wallet read that shows that USDC moves every level the plan measures from up by it, once per sale: the month's opening balance, an occasional plan's level, and the balance each purchase on its way is settled against (suggestions/solPurchaseSent.ts). Fixtures SU-1 to SU-8.",
  /** What he was not asked. Chosen by the builder. */
  proposedNeedsOwnerApproval: [
    "More USDC than the sale was expected to bring: only the expected amount is the sale's. The rest counts as money added, as it always did.",
    "Nothing is kept apart after six minutes from the sending (2 × the 3-minute confirmation window): USDC that shows later counts as money added.",
    "The tolerance is 2% of the app's own price for the PAXG sold: a rise in USDC within 2% of that amount is the sale's, to the unit.",
  ],
  notCovered: [
    "The Rebalance's own sale of SOL for USDC, and a withdrawal from Kamino, still read as arrived USDC, as before.",
    "Another device does not hear of the sale: what is kept apart is remembered per wallet, in the browser that sent it.",
  ],
} as const;
