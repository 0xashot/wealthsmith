/**
 * The LIVE SOL staking suggestion since 2026-11-30: native staking with Jupiter's validator, carried
 * out in-app (solNativeStakingExecutionApproval — Ashot's decision). Held here:
 *
 *   1. what the card and its review say, and the exact amount they carry to the Stake button;
 *   2. no staking card below Solana's 1 SOL minimum — and no fallback to another protocol;
 *   3. the rail hands the review an in-app stake for exactly the card's amount, in place of a link out;
 *   4. Jito stays in the review as another option, with a link out, and is never the suggestion;
 *   5. rollback: switched off, the suggestion is the Jito read-only recommendation, untouched.
 *
 * The suites written while the suggestion was Jito run against the rollback setting (see `jitoEra` in
 * suggestionEngine.fixtures.ts); this is the live one.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { deriveStakingSuggestion, STAKING_SUGGESTION_ID } from "../stakingSuggestion";
import {
  NATIVE_STAKING_EXECUTION_APPROVAL, NATIVE_STAKING_MIN_SUGGESTION_SOL, NATIVE_STAKING_RECORDED_APY, SOL_NATIVE_STAKING_EXECUTION_ENABLES_TRANSACTIONS,
  SOL_NATIVE_STAKING_EXECUTION_REPLACES_JITO_AS_SUGGESTION, SOL_NATIVE_STAKING_EXECUTION_REQUIRES_USER_WALLET_SIGNATURE, SOL_NATIVE_STAKING_EXECUTION_SHIPS_UNSTAKE_WITH_STAKE,
  SOL_NATIVE_STAKING_EXECUTION_SUGGESTION_ENABLED, isNativeStakingExecutionSuggestionEnabled, nativeStakingApyPct, withNativeStakingSuggestion,
} from "../solNativeStakingExecutionApproval";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import { JUPITER_NATIVE_STAKE_VOTE_ACCOUNT } from "../nativeValidatorMarketData";
import { buildDemoContributionRail, DEMO_GOAL } from "../demoContributionScenario";
import { toSuggestionCards } from "../toSuggestionCard";
import type { WalletPosition } from "../../wallet/walletPosition";
import { FIXTURE_GENERATED_AT, allocationFixture, bufferFixture, inputsFor, solPosition } from "./engineFixtureHarness";
import type { FixtureCheck } from "./fixtureCheck";

const funded = bufferFixture(5000, 1000, 3);
const aligned = allocationFixture(15000, 62, 2);
const stakingFor = (sol: number, extra: WalletPosition[] = []) =>
  deriveStakingSuggestion(inputsFor({ safetyBuffer: funded, allocation: aligned, positions: [solPosition(sol), ...extra] }), FIXTURE_GENERATED_AT);
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});

export function runNativeStakeSuggestionFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  add("NSS-1: the decision is recorded — native staking is the suggestion, transactions are on, the user's wallet signs, and unstake ships with stake", (() =>
    SOL_NATIVE_STAKING_EXECUTION_SUGGESTION_ENABLED === true && isNativeStakingExecutionSuggestionEnabled() &&
    SOL_NATIVE_STAKING_EXECUTION_REPLACES_JITO_AS_SUGGESTION === true && SOL_NATIVE_STAKING_EXECUTION_ENABLES_TRANSACTIONS === true &&
    SOL_NATIVE_STAKING_EXECUTION_REQUIRES_USER_WALLET_SIGNATURE === true && SOL_NATIVE_STAKING_EXECUTION_SHIPS_UNSTAKE_WITH_STAKE === true &&
    NATIVE_STAKING_EXECUTION_APPROVAL.approvedAt === "2026-11-30" && NATIVE_STAKING_EXECUTION_APPROVAL.reviewerRole === "founder" &&
    NATIVE_STAKING_EXECUTION_APPROVAL.scope.custodyByWealthSmith === false && NATIVE_STAKING_EXECUTION_APPROVAL.basis.vettingScore === 8.19 &&
    // One validator everywhere: the one the wallet read recognises is the one a stake is built for.
    NATIVE_STAKING_EXECUTION_APPROVAL.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT && NATIVE_STAKE_VOTE_ACCOUNT === JUPITER_NATIVE_STAKE_VOTE_ACCOUNT &&
    NATIVE_STAKING_MIN_SUGGESTION_SOL === 1 &&
    // The APY is a recorded figure with its source and date — never a bare number.
    NATIVE_STAKING_RECORDED_APY.apyPct > 0 && NATIVE_STAKING_RECORDED_APY.sourceUrl.includes(NATIVE_STAKE_VOTE_ACCOUNT) && /^\d{4}-\d{2}-\d{2}$/.test(NATIVE_STAKING_RECORDED_APY.recordedAt)
  )(), "decision");

  add("NSS-2: idle SOL → “Stake SOL on Jupiter”, with the exact amount, the estimated APY and both timings — and nothing is “received”", (() => {
    const s = stakingFor(10);
    const d = s?.reviewDetails;
    const card = s ? toSuggestionCards([s])[0] : null;
    const labels = (d?.metrics ?? []).map((m) => m.label).join(",");
    return s != null && s.id === STAKING_SUGGESTION_ID && s.protocolSelection?.status === "selected" &&
      s.protocolSelection.selectedProtocolId === "jupiter_native_stake" && s.protocolSelection.selectedProtocolName === "Jupiter" && s.protocolSelection.selectedLstSymbol === undefined &&
      // 10 SOL less the 0.1 SOL kept for wallet activity.
      s.stakeExecution?.amountLamports === "9900000000" && s.stakeExecution.apyPct === NATIVE_STAKING_RECORDED_APY.apyPct &&
      s.impactTextOverride === "Stake 9.9 SOL" &&
      s.descriptionOverride === "You have 9.9 SOL available to stake. Stake it through Jupiter’s validator to earn an estimated 4.82% APY, while keeping 0.1 SOL available for wallet activity." &&
      /^\+\$\d[\d,]*\/year \(4\.82% APY\)$/.test(s.apyIncomeChip ?? "") &&
      card?.title === "Stake SOL on Jupiter" && card.description === s.descriptionOverride && card.cta.executes_transaction === false &&
      d?.summary.title === "Stake SOL on Jupiter" && labels === "Stake,Validator,Estimated APY,Estimated yearly rewards,Starts earning,Unstake" &&
      d.focusedLayout === true && d.externalLink === undefined && !/Receive|JitoSOL/.test(labels) &&
      // What it says about custody is still true with transactions on: the user's own wallet approves.
      (d.safetyNotes ?? []).map((n) => n.text).join(" | ") === "WealthSmith does not move funds for you. | You approve the stake in your own wallet.";
  })(), "live suggestion");

  add("NSS-3: the amount is rounded DOWN to four decimals and is the same on the card, in the review and in the request", (() => {
    const s = stakingFor(12.44567); // 12.34567 eligible
    const stake = s?.reviewDetails?.metrics.find((m) => m.label === "Stake");
    const exact = stakingFor(1.1); // exactly the minimum
    return s?.stakeExecution?.amountLamports === "12345600000" && s.impactTextOverride === "Stake 12.3456 SOL" && stake?.value === "12.3456 SOL" &&
      (s.descriptionOverride ?? "").startsWith("You have 12.3456 SOL available to stake.") &&
      exact?.stakeExecution?.amountLamports === "1000000000" && exact.impactTextOverride === "Stake 1 SOL";
  })(), "exact amount");

  add("NSS-4: below 1 SOL there is no staking card at all — the minimum is Solana's, and there is no fallback to another protocol", (() => {
    const below = stakingFor(1.05); // 0.95 eligible: above the old dollar minimum, below one stake
    const justBelow = stakingFor(1.0999);
    // The same wallet with the suggestion switched off gets the old Jito recommendation — the rule is this suggestion's.
    const rollback = withNativeStakingSuggestion(false, () => stakingFor(1.05));
    return below === null && justBelow === null && rollback != null && rollback.protocolSelection?.selectedProtocolName === "Jito";
  })(), "minimum");

  add("NSS-5: a live APY from stake the wallet already holds with the validator is preferred; anything implausible falls back to the recorded figure", (() => {
    const heldStake = (apy: number | undefined, vote = NATIVE_STAKE_VOTE_ACCOUNT) => ({
      id: "stake-held", source: "wallet", type: "stake", symbol: "SOL", name: "Staked SOL", decimals: 9, amount: "5000000000", uiAmount: 5, priceUsd: 75, valueUsd: 375,
      detection: "native_stake", protocol: "Jupiter", ...(apy != null ? { apy } : {}), stake: { voteAccount: vote },
    }) as unknown as WalletPosition;
    const apyOf = (extra: WalletPosition[]) => stakingFor(10, extra)?.stakeExecution?.apyPct;
    return nativeStakingApyPct(5.11) === 5.11 && nativeStakingApyPct(null) === 4.82 && nativeStakingApyPct(0) === 4.82 && nativeStakingApyPct(250) === 4.82 && nativeStakingApyPct(Number.NaN) === 4.82 &&
      apyOf([heldStake(5.11)]) === 5.11 && apyOf([heldStake(undefined)]) === 4.82 &&
      // Stake with ANOTHER validator says nothing about this one.
      apyOf([heldStake(9.9, "Vote111111111111111111111111111111111111111")]) === 4.82 &&
      // Staked SOL is never counted as idle: the amount is still the liquid SOL less the reserve.
      stakingFor(10, [heldStake(5.11)])?.stakeExecution?.amountLamports === "9900000000";
  })(), "apy");

  add("NSS-6: the rail hands the review an in-app stake for exactly the card's amount — in place of a link out — and Jito stays as another option", (() => {
    const sol = { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(60 * 1e9), uiAmount: 60, decimals: 9, priceUsd: 150, valueUsd: 9000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
    const usdc = { id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "6000000000", uiAmount: 6000, decimals: 6, priceUsd: 1, valueUsd: 6000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
    const rail = buildDemoContributionRail(DEMO_GOAL, [sol, usdc]);
    const card = rail.cards.find((c) => c.id === STAKING_SUGGESTION_ID);
    const action = rail.stakeActionById?.[STAKING_SUGGESTION_ID];
    const details = rail.reviewDetailsById[STAKING_SUGGESTION_ID];
    const off = withNativeStakingSuggestion(false, () => buildDemoContributionRail(DEMO_GOAL, [sol, usdc]));
    const modal = readFileSync(join(root, "components/SuggestionReviewModal.tsx"), "utf8");
    const railUi = readFileSync(join(root, "components/RealWalletSuggestionsRail.tsx"), "utf8");
    return card?.title === "Stake SOL on Jupiter" && card.impact_text === "Stake 59.9 SOL" &&
      action != null && action.id === STAKING_SUGGESTION_ID && action.amountLamports === "59900000000" && action.apyText === "~4.82%" && !Number.isNaN(Date.parse(action.generatedAt)) &&
      details?.externalLink === undefined &&
      (details?.focusedAlternatives ?? []).length === 1 && details?.focusedAlternatives?.[0].name === "Jito" && /^https:\/\//.test(details?.focusedAlternatives?.[0].link.url ?? "") &&
      // Rollback: the Jito recommendation with its link out, and no in-app action.
      off.cards.find((c) => c.id === STAKING_SUGGESTION_ID)?.title === "Stake SOL on Jito" && off.stakeActionById?.[STAKING_SUGGESTION_ID] === undefined &&
      off.reviewDetailsById[STAKING_SUGGESTION_ID]?.externalLink != null &&
      // The review's footer is the stake section, for the rail's amount; the link out yields to it.
      /\{stakeAction && !swapLeg && !lendAction && \(\s*<StakeExecutionSection\s+action=\{\{ kind: "stake", amountLamports: stakeAction\.amountLamports \}\}/.test(modal) &&
      /\{details\.externalLink && !swapLeg && !lendAction && !stakeAction && \(/.test(modal) &&
      /details\.focusedLayout && details\.focusedAlternatives && details\.focusedAlternatives\.length > 0/.test(modal) &&
      /stakeAction=\{opened\?\.stakeAction\}\s*onStakeProgress=\{onSwapProgress\}/.test(railUi) && /stakeAction: rail\.stakeActionById\?\.\[card\.id\],/.test(railUi);
  })(), "rail");

  add("NSS-7: the switch that forces the suggestion on or off is for fixtures only — no app code can reach it", (() => {
    const users = walk(root).filter((f) => /withNativeStakingSuggestion/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length + 1)).sort();
    const allowed = (f: string) => f === "suggestions/solNativeStakingExecutionApproval.ts" || /fixtures/i.test(f);
    // It always puts the setting back, including after an error.
    let threw = false;
    try { withNativeStakingSuggestion(false, () => { throw new Error("x"); }); } catch { threw = true; }
    const nested = withNativeStakingSuggestion(false, () => [isNativeStakingExecutionSuggestionEnabled(), withNativeStakingSuggestion(true, () => isNativeStakingExecutionSuggestionEnabled()), isNativeStakingExecutionSuggestionEnabled()].join());
    return users.every(allowed) && users.length >= 2 && threw && isNativeStakingExecutionSuggestionEnabled() && nested === "false,true,false";
  })(), "fixtures-only switch");

  return checks;
}
