/**
 * orcaExecutionDecision — a product decision, recorded: WHAT the app lets a user do with an Orca Whirlpool position.
 *
 * THE DECISION (Ashot Gyulzatyan, product owner).
 *   2026-12-14: "good", on the sprint plan's Orca recommendations — Withdraw and Add on a held position, "Fees earned"
 *               and an out-of-range chip on the row, Orca out of the swap route comparison, our own thin transaction
 *               builder on the installed @orca-so/whirlpools-core 2.0.0 (no new package). The plan had Add as "later".
 *   2026-12-15: "yes, start orca. we should have Add as well." — Add is built WITH Withdraw, not after it.
 *
 *   1. ACTIONS, on a Whirlpool position the wallet ALREADY HOLDS, its price range kept:
 *        WITHDRAW — 25 / 50 / 75 / Max of the position's liquidity. Every withdrawal also collects the position's
 *                   unclaimed fees, in the same transaction. Max also collects any rewards owed and CLOSES the position
 *                   (its rent returns). A partial withdrawal never closes and collects no rewards.
 *        ADD      — to the same position: one token's amount is typed, the other follows from the pool's price and
 *                   the range; outside the range only one token goes in (and the review says that liquidity added
 *                   out of range earns nothing until the price returns). SPARE FUNDS ONLY, exactly Meteora Add's
 *                   rule: USDC above the Safety Buffer, SOL less the 0.1 SOL reserve.
 *      No new positions, no range choice, no repositioning, no locking.
 *   2. THE ROW (wallet/orcaWhirlpools.ts): "Fees earned" — the fees the position could collect now, read on chain —
 *      in place of an APY; an "Out of range" chip when the pool's price has left the position's range (the read-only
 *      idea agreed 2026-11-27). This EXTENDS to Orca the 2026-12-11 amendment of the live-position APY rule that
 *      meteoraExecutionDecision recorded "for Meteora LP positions only". The reader no longer depends on Orca's
 *      frozen v1 pool list (its APYs were 20 months old and a pool missing from it made the position vanish).
 *   3. ORCA LEAVES THE SWAP ROUTE COMPARISON. It never quoted (every comparison ended "partial", every banner read
 *      "Unavailable: Orca"). This amends the recorded provider order Jupiter → Raydium → Orca; Jupiter still routes
 *      through Orca's pools. Orca SWAP execution stays off the roadmap (2026-11-27).
 *   4. HOW IT IS BUILT: the server builds ONE unsigned transaction per action from the chain, checks its bytes against
 *      a rule set the browser runs again (orcaExecution/orcaVerification), simulates it, and never signs. The wallet
 *      is the only signer and pays. No address lookup table. One switch, ORCA_EXECUTION_ENABLED, off by default,
 *      for Withdraw and Add together (one switch per venue, as every lane).
 *   5. NOT IN THE APP (the row keeps "Manage" → Orca's own site, the actions are greyed with the reason): a BUNDLED
 *      position, a LOCKED position, a position whose NFT is not in the wallet's own token account, a pool whose
 *      token has a transfer hook or a transfer fee, and a close that would first have to collect three rewards (it
 *      does not fit one transaction — measured 2026-12-15 — and a second approval was judged worse than Orca's site).
 *   6. THE RULE OF 2026-12-01 STANDS: Orca did not pass vetting (orcaRubricV1AutomatedAssessment: 6.71, 2026-08-11;
 *      its program was upgraded 2026-10-15 and an amendment of that record is handled separately — expected to stay
 *      not passed). So the actions exist only for positions already held, and Smith AI NEVER suggests adding.
 *      AMENDED 2026-12-15: that amendment is recorded (ORCA_ASSESSMENT_AMENDMENT_2026_12_15, approved by the product
 *      owner): still 6.71, not passed (audit_security 7 → 6, upgrade_admin_authority 6 → 7). Nothing here changes.
 *   7. THE EXIT CARD (Smith AI rail): the Meteora card's twin — "Withdraw <pair> from Orca", one per position worth at
 *      least $50, Keep beside it, its button straight to the review of withdrawing everything.
 *      NOT IN THE OWNER'S WORDS: neither message names the card. It is built from the 2026-12-15 build brief as the
 *      direct counterpart of the Meteora and Hubble exit cards he approved, and is recorded here as AWAITING HIS
 *      CONFIRMATION (`exitCard.confirmedByOwner: false`) — as are the Manage URL, the 1% price tolerance and the
 *      out-of-range wording.
 *      AMENDED 2026-12-15 (the product owner, on the card: "Hide the card until the switch is on"): the card itself
 *      is CONFIRMED (`exitCard.confirmedByOwner: true`; it leaves the list of choices still awaiting him — the Manage
 *      URL, the 1% price tolerance, the out-of-range wording and the APY column stay on it). But it STAYS HIDDEN
 *      until ORCA_EXECUTION_ENABLED is turned on in production: a card whose Withdraw All the server would refuse is
 *      not shown. The server's switch is off by default and the browser cannot read it, so the card is gated by this
 *      record: `exitCard.enabled: false` (was true). By default the engine produces NO Orca exit card, for any
 *      wallet, Demo included. TURNING THE CARD ON is a one-line change here (`enabled: true`), shipped TOGETHER WITH
 *      the switch — never before it. The Portfolio row (Fees earned, the chip, Add / Withdraw / Manage) does not
 *      read this flag. For review and tests only, the walkthrough states (?stake=orca-exit…) and the fixtures pass
 *      an explicit `orcaExitCardEnabled: true` engine input (engineInputs); the live rail and Demo never set it.
 *      AMENDED 2026-12-15 (the product owner, after reviewing every Orca screen: "everything else looks good"): ALL
 *      Orca wording is approved — the row, Withdraw, Add, the plan notices and the exit card (approvedCopy, "ORCA ROW /
 *      WITHDRAW / ADD" and "ORCA EXIT CARD"), the out-of-range wording included, so "out_of_range_add_wording" leaves
 *      the list awaiting him. One exception: the tooltip of "Other SOL returned" was not on screen ("other sol
 *      returned doesn't have a tooltip"), so its text stays for review until he has seen it. The Manage URL, the 1%
 *      price tolerance and the APY column are choices, not wording, and stay on the list.
 *      AMENDED 2026-12-16 (the product owner, in chat: "orca choices are good." and "wording is good."): the three
 *      remaining choices — the Manage URL, the 1% price tolerance and the APY column of an in-range row — are
 *      CONFIRMED, so the list awaiting him is empty; and the "Other SOL returned" tooltip is approved, so no Orca
 *      wording is still for review.
 *
 * REAL TEST DONE 2026-12-16 (AMENDED): a ~$2 position in the main pool Czfq3x… opened in Orca's app (Token-2022 NFT) —
 * Add, a partial Withdraw and Withdraw everything (closing it) all landed from localhost against production. The exit
 * card is shown from now on (`exitCard.enabled: true`, item 7 amendment of 2026-12-16), together with the switch.
 * BEFORE THE SWITCH IS TURNED ON: Ashot's real test with a tiny SOL/USDC position (about $15–20, the main pool
 * Czfq3x…), planned for about 2026-12-22 — a withdrawal and an add on localhost, then on the live domain (Phantom
 * blocked Kamino there; Meteora passed). That pool pays no reward today and a position opened in Orca's app gets a
 * Token-2022 NFT, so the real test does NOT exercise: collecting a reward (collect_reward_v2), closing a classic-NFT
 * position (close_position), or a second pool. Those three were run in SIMULATION ONLY against mainnet on 2026-12-15
 * (SOL/bSOL pool 8phK65…: a Token-2022 position with a live BLZE reward — withdraw all + close, 50%, add in range; a
 * classic-NFT position out of range — withdraw all + close, a one-sided add): all succeeded and passed the server's
 * checks. Whether simulation is enough for them, or a real test of each is a switch-on condition, is the owner's call.
 */
import { ORCA_ASSESSMENT_BINDING, ORCA_RUBRIC_V1_ASSESSMENT_ID } from "./orcaRubricV1AutomatedAssessment";

export const ORCA_EXECUTION_DECISION_ID = "orca_execution_decision_v1" as const;

export type OrcaDecisionAction = "withdraw" | "add";

export const ORCA_EXECUTION_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-14",
  ownerWords: "good",
  /** 2026-12-15: Add moved from "later" to now. */
  amendedAt: "2026-12-15",
  amendedOwnerWords: "yes, start orca. we should have Add as well.",
  actions: ["withdraw", "add"] as readonly OrcaDecisionAction[],
  addToExistingPositionOnly: true,
  /** The row: fees earned (unclaimed) in place of an APY — the 2026-12-11 Meteora amendment, extended to Orca. */
  rowFigure: "fees_earned_unclaimed" as const,
  amendsLivePositionApyRule: true,
  rowChip: "out_of_range" as const,
  withdraw: { percentChoices: [25, 50, 75, 100] as const, collectsFees: "always" as const, maxCollectsRewards: true, maxClosesPosition: true, partialNeverCloses: true },
  add: { limits: "spare_funds_only" as const, label: "Add" as const, keepsRange: true, oneSidedOutOfRange: true, smithAiSuggests: false },
  /** One switch for both actions, off by default. Never set by this repository. */
  switch: "ORCA_EXECUTION_ENABLED" as const,
  /** What the app refuses (the row keeps Manage → Orca's own site). */
  notInApp: ["bundled_position", "locked_position", "nft_outside_wallet_account", "transfer_hook_or_fee_token", "three_rewards_to_collect_before_close"] as const,
  /**
   * The Smith AI exit card — the Meteora card's twin. Built from the build brief, not from the owner's first two
   * messages.
   * AMENDED 2026-12-15: the owner confirmed the card (was `confirmedByOwner: false`) and decided it stays hidden
   * until ORCA_EXECUTION_ENABLED is on in production (`enabled` was true). To show it: `enabled: true`, one line,
   * shipped together with the switch.
   * AMENDED 2026-12-16 (the product owner): the real test passed on 2026-12-16 (localhost against production, his
   * Ledger: a ~$2 SOL/USDC position in the main pool — Add, a partial Withdraw, then Withdraw everything, which closed
   * it; every transaction landed). Asked "push … together with the exit-card change for turning Orca on?", he answered
   * "yes, commit and push". So `enabled: true` (was false) — shipped in the same push as the request to turn
   * ORCA_EXECUTION_ENABLED on in production; the card must not go live before that switch does.
   */
  exitCard: {
    enabled: true, minUsd: 50, endsIn: "withdraw_all" as const, perPosition: true, opensReviewDirectly: true, confirmedByOwner: true,
    hiddenUntil: "ORCA_EXECUTION_ENABLED_on_in_production" as const, amendedAt: "2026-12-15", amendedOwnerWords: "Hide the card until the switch is on",
    shownFrom: "2026-12-16" as const, shownOwnerWords: "yes, commit and push" as const,
  },
  /** Orca is no longer queried or listed as a swap provider; Jupiter still routes through its pools. */
  swapComparison: "removed" as const,
  builder: { package: "@orca-so/whirlpools-core" as const, version: "2.0.0" as const, newPackages: false, transactionsPerAction: 1, lookupTables: false, serverSigns: false },
  /**
   * Chosen for the build, not stated by the owner — for his confirmation. AMENDED 2026-12-15: "exit_card" left this list (confirmed, hidden until the switch is on).
   * AMENDED 2026-12-15: "out_of_range_add_wording" left this list (all Orca wording approved by the owner after his screen-by-screen review).
   * AMENDED 2026-12-16 (the product owner: "orca choices are good"): was ["manage_url", "price_tolerance_100_bps",
   * "apy_column_for_in_range_positions"] — all three confirmed; nothing awaits him.
   */
  awaitingOwnerConfirmation: [] as readonly string[],
  choicesConfirmedAt: "2026-12-16" as const,
  choicesConfirmedOwnerWords: "orca choices are good" as const,
  /**
   * AMENDED 2026-12-15: the owner approved all Orca wording, except the "Other SOL returned" tooltip, which was not on screen.
   * AMENDED 2026-12-16 (the product owner: "wording is good"): was `stillForReview: ["ORCA_OTHER_SOL_TOOLTIP"]` — the
   * tooltip is approved too; no Orca wording is still for review.
   */
  wording: {
    approvedAt: "2026-12-15", approvedOwnerWords: "everything else looks good", stillForReview: [] as readonly string[],
    lastApprovedAt: "2026-12-16" as const, lastApprovedOwnerWords: "wording is good" as const,
  },
  manageUrl: "https://www.orca.so/portfolio" as const,
  /** Before switch-on: the owner's real test; what it cannot cover was simulated on mainnet 2026-12-15 only. */
  realTest: {
    plannedFor: "2026-12-22",
    position: "tiny SOL/USDC position on the main pool" as const,
    done: false,
    notCoveredByIt: ["collect_reward_v2", "close_position_classic_nft", "second_pool"] as const,
    simulatedOnMainnet: "2026-12-15",
  },
  program: ORCA_ASSESSMENT_BINDING.whirlpoolsProgram,
  vetting: ORCA_RUBRIC_V1_ASSESSMENT_ID,
} as const;

/** PURE. Whether the decision allows this action on a held Orca position. */
export function orcaActionAllowed(action: OrcaDecisionAction): boolean {
  return ORCA_EXECUTION_DECISION.actions.includes(action);
}
