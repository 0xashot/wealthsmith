/**
 * orcaExecutionDecision.fixtures — the Orca decision as recorded (2026-12-14, amended 2026-12-15).
 *   OXD-1 whose decision, when, in whose words; what is allowed and what never is
 *   OXD-2 the row figure and the amendment it extends; the switch; what is refused; the comparison
 *   OXD-3 what is NOT the owner's words is marked as awaiting him (AMENDED 2026-12-15: the exit card is confirmed, and
 *         hidden until the switch is on); what the real test will not cover is said
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { ORCA_EXECUTION_DECISION, ORCA_EXECUTION_DECISION_ID, orcaActionAllowed } from "../orcaExecutionDecision";
import { ORCA_ASSESSMENT_BINDING, ORCA_ASSESSMENT_OUTCOME, ORCA_HUMAN_REVIEW_DECISION, ORCA_RUBRIC_V1_ASSESSMENT_ID } from "../orcaRubricV1AutomatedAssessment";
import { METEORA_EXECUTION_DECISION } from "../meteoraExecutionDecision";
import { ORCA_EXECUTION_ENABLED_KEY, ORCA_MAX_TRANSACTIONS, ORCA_SLIPPAGE_BPS, ORCA_WHIRLPOOL_PROGRAM } from "../orcaExecution/orcaContracts";
import { ORCA_MANAGE_URL } from "../../wallet/orcaWhirlpools";

export function runOrcaExecutionDecisionFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const d = ORCA_EXECUTION_DECISION;
  const root = join(process.cwd(), "src");
  const record = readFileSync(join(root, "suggestions/orcaExecutionDecision.ts"), "utf8");

  add("OXD-1: recorded as the product owner's decision — 2026-12-14 \"good\" on the sprint plan, amended 2026-12-15 in his words: Add as well",
    ORCA_EXECUTION_DECISION_ID === "orca_execution_decision_v1" && d.decidedByRole === "ws_product_owner" && d.decidedAt === "2026-12-14" && d.ownerWords === "good"
      && d.amendedAt === "2026-12-15" && d.amendedOwnerWords === "yes, start orca. we should have Add as well." && record.includes('2026-12-15: "yes, start orca. we should have Add as well."'), d.amendedOwnerWords);
  add("OXD-1: Withdraw and Add, on a position already held, the range kept — nothing else",
    d.actions.join(",") === "withdraw,add" && orcaActionAllowed("withdraw") && orcaActionAllowed("add") && d.addToExistingPositionOnly === true && d.add.keepsRange && d.add.oneSidedOutOfRange
      && /No new positions, no range choice, no repositioning, no locking\./.test(record), d.actions.join(","));
  add("OXD-1: Withdraw is 25 / 50 / 75 / Max; every withdrawal collects fees; Max also collects rewards and closes; a partial one never closes",
    d.withdraw.percentChoices.join(",") === "25,50,75,100" && d.withdraw.collectsFees === "always" && d.withdraw.maxCollectsRewards && d.withdraw.maxClosesPosition && d.withdraw.partialNeverCloses, JSON.stringify(d.withdraw));
  add("OXD-1: Add is spare funds only (Meteora Add's rule), and Smith AI never suggests it — Orca did not pass vetting (the rule of 2026-12-01)",
    d.add.limits === "spare_funds_only" && d.add.limits === METEORA_EXECUTION_DECISION.add.limits && d.add.smithAiSuggests === false && d.vetting === ORCA_RUBRIC_V1_ASSESSMENT_ID
      && ORCA_HUMAN_REVIEW_DECISION.outcome === "not_passed" && ORCA_ASSESSMENT_OUTCOME.meetsMinimum === false && /Smith AI NEVER suggests adding/.test(record), String(ORCA_ASSESSMENT_OUTCOME.aggregate));

  add("OXD-2: the row shows fees earned in place of an APY, and an out-of-range chip — the 2026-12-11 Meteora amendment, EXTENDED to Orca and noted on Meteora's own record",
    d.rowFigure === "fees_earned_unclaimed" && d.rowFigure === METEORA_EXECUTION_DECISION.rowFigure && d.amendsLivePositionApyRule === true && d.rowChip === "out_of_range"
      && /AMENDED 2026-12-15 \(orcaExecutionDecision/.test(readFileSync(join(root, "suggestions/meteoraExecutionDecision.ts"), "utf8")) && /AMENDED 2026-12-15 \(orcaExecutionDecision\)/.test(readFileSync(join(root, "wallet/walletPosition.ts"), "utf8")), d.rowFigure);
  add("OXD-2: one switch for both actions, the one the server reads — ORCA_EXECUTION_ENABLED, off by default",
    d.switch === "ORCA_EXECUTION_ENABLED" && d.switch === ORCA_EXECUTION_ENABLED_KEY && /off by default/.test(record), d.switch);
  add("OXD-2: the build — our own builder on the installed core 2.0.0, no new package; one transaction per action, no lookup table, the server never signs; the program is the one vetted",
    d.builder.package === "@orca-so/whirlpools-core" && d.builder.version === "2.0.0" && d.builder.newPackages === false && d.builder.transactionsPerAction === ORCA_MAX_TRANSACTIONS && d.builder.lookupTables === false && d.builder.serverSigns === false
      && d.program === ORCA_ASSESSMENT_BINDING.whirlpoolsProgram && d.program === ORCA_WHIRLPOOL_PROGRAM
      && JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")).dependencies["@orca-so/whirlpools-core"] === "2.0.0", JSON.stringify(d.builder));
  add("OXD-2: not in the app (Manage only): bundled, locked, the NFT outside the wallet's own account, a transfer-hook or transfer-fee token, three rewards before a close",
    d.notInApp.join(",") === "bundled_position,locked_position,nft_outside_wallet_account,transfer_hook_or_fee_token,three_rewards_to_collect_before_close" && d.manageUrl === ORCA_MANAGE_URL, d.notInApp.join(","));
  add("OXD-2: Orca leaves the swap route comparison (it never quoted); Jupiter still routes through its pools", d.swapComparison === "removed" && /ORCA LEAVES THE SWAP ROUTE COMPARISON/.test(record) && /Jupiter still routes\s+\*?\s*through Orca's pools/.test(record), d.swapComparison);

  // AMENDED 2026-12-15: was `enabled` true, `confirmedByOwner === false` and "exit_card" in the awaiting list. The owner
  // confirmed the card and decided it stays hidden until ORCA_EXECUTION_ENABLED is on in production; the original
  // "NOT IN THE OWNER'S WORDS" paragraph is kept as written, with the amendment under it.
  // AMENDED 2026-12-16: was `enabled === false`. The owner's real test passed and he approved shipping the card with the
  // switch ("yes, commit and push") — `enabled: true`, with his words and the date recorded on it.
  add("OXD-3: the exit card mirrors Meteora's ($50, one per position, straight to the review of withdrawing everything) — confirmed by the owner 2026-12-15, hidden until the switch, SHOWN from 2026-12-16 with the switch; the first record of it is kept",
    d.exitCard.enabled === true && d.exitCard.shownFrom === "2026-12-16" && d.exitCard.shownOwnerWords === "yes, commit and push" && /AMENDED 2026-12-16 \(the product owner\)/.test(record) && d.exitCard.minUsd === METEORA_EXECUTION_DECISION.exitCard.minUsd && d.exitCard.perPosition && d.exitCard.opensReviewDirectly && d.exitCard.endsIn === "withdraw_all" && d.exitCard.confirmedByOwner === true
      && d.exitCard.amendedOwnerWords === "Hide the card until the switch is on" && /NOT IN THE OWNER'S WORDS/.test(record) && /AMENDED 2026-12-15 \(the product owner, on the card/.test(record)
      && !(d.awaitingOwnerConfirmation as readonly string[]).includes("exit_card"), JSON.stringify(d.exitCard));
  // AMENDED 2026-12-15: "out_of_range_add_wording" left the list — the owner approved all Orca wording after reviewing every
  // screen ("everything else looks good"), except the "Other SOL returned" tooltip, which was not on screen.
  /* AMENDED 2026-12-16: was "every one of manage_url, price_tolerance_100_bps, apy_column_for_in_range_positions is in
     awaitingOwnerConfirmation" and `stillForReview` === "ORCA_OTHER_SOL_TOOLTIP" — owner approved ("orca choices are good" /
     "wording is good"): the list is empty, the choices themselves are unchanged (1% tolerance, the Manage URL), and no Orca
     wording is still for review. */
  add("OXD-3: the other choices made for the build and not stated by him were listed for his confirmation: the Manage URL, the 1% price tolerance, the APY of an in-range row (the wording is approved, 2026-12-15) — AMENDED 2026-12-16: all confirmed by the owner, and the last tooltip approved",
    (d.awaitingOwnerConfirmation as readonly string[]).length === 0 && ORCA_SLIPPAGE_BPS === 100 && d.manageUrl === "https://www.orca.so/portfolio"
      && d.choicesConfirmedAt === "2026-12-16" && d.choicesConfirmedOwnerWords === "orca choices are good"
      && !(d.awaitingOwnerConfirmation as readonly string[]).includes("out_of_range_add_wording")
      && d.wording.approvedAt === "2026-12-15" && d.wording.stillForReview.length === 0 && d.wording.lastApprovedOwnerWords === "wording is good"
      && /ALL\s+\*\s+Orca wording is approved/.test(record) && /AMENDED 2026-12-16 \(the product owner, in chat: "orca choices are good\." and "wording is good\."\)/.test(record), d.awaitingOwnerConfirmation.join(","));
  add("OXD-3: before switch-on — his real test (tiny SOL/USDC position, about 2026-12-22), not done yet; what it cannot cover (a reward, a classic-NFT close, a second pool) was simulated on mainnet only, and the record says so",
    d.realTest.plannedFor === "2026-12-22" && d.realTest.done === false && d.realTest.notCoveredByIt.join(",") === "collect_reward_v2,close_position_classic_nft,second_pool" && d.realTest.simulatedOnMainnet === "2026-12-15"
      && /SIMULATION ONLY/.test(record) && /is the owner's call/.test(record), JSON.stringify(d.realTest));
  return checks;
}
