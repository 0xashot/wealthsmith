/**
 * The LIVE SOL staking suggestion since 2026-11-30: native staking with Jupiter's validator, carried
 * out in-app (solNativeStakingExecutionApproval — Ashot's decision). Held here:
 *
 *   1. what the card and its review say, and the exact amount they carry to the Stake button;
 *   2. no staking card below Solana's 1 SOL minimum — and no fallback to another protocol;
 *   3. the rail hands the review an in-app stake for exactly the card's amount, in place of a link out;
 *   4. the review offers no other protocol beside it (the "Other protocols" section was removed 2026-12-01);
 *   5. rollback: switched off, the suggestion is the Jito read-only recommendation, untouched;
 *   6. every market figure on it is LIVE — and with no live rate there is no staking card.
 *
 * The suites written while the suggestion was Jito run against the rollback setting (see `jitoEra` in
 * suggestionEngine.fixtures.ts); this is the live one.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { deriveStakingSuggestion, STAKING_SUGGESTION_ID } from "../stakingSuggestion";
import {
  NATIVE_STAKING_EXECUTION_APPROVAL, NATIVE_STAKING_MIN_SUGGESTION_SOL, NATIVE_STAKING_RATE_SOURCE_NAME, SOL_NATIVE_STAKING_EXECUTION_ENABLES_TRANSACTIONS,
  SOL_NATIVE_STAKING_EXECUTION_REPLACES_JITO_AS_SUGGESTION, SOL_NATIVE_STAKING_EXECUTION_REQUIRES_USER_WALLET_SIGNATURE, SOL_NATIVE_STAKING_EXECUTION_SHIPS_UNSTAKE_WITH_STAKE,
  SOL_NATIVE_STAKING_EXECUTION_SUGGESTION_ENABLED, isNativeStakingExecutionSuggestionEnabled, withNativeStakingSuggestion,
} from "../solNativeStakingExecutionApproval";
import { JITOSOL_MINT, type LiveMarketFigures } from "../marketData/marketDataContracts";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import { JUPITER_NATIVE_STAKE_VOTE_ACCOUNT } from "../nativeValidatorMarketData";
import { buildDemoContributionRail, DEMO_GOAL } from "../demoContributionScenario";
import { toSuggestionCards } from "../toSuggestionCard";
import type { WalletPosition } from "../../wallet/walletPosition";
import { FIXTURE_GENERATED_AT, allocationFixture, bufferFixture, inputsFor, solPosition } from "./engineFixtureHarness";
import type { FixtureCheck } from "./fixtureCheck";

const funded = bufferFixture(5000, 1000, 3);
const aligned = allocationFixture(15000, 62, 2);
/** Live figures as the server read them on 2026-11-30 — already checked for age by whoever supplies them. */
const AT = "2026-11-30T17:00:00.000Z";
const LIVE: LiveMarketFigures = {
  network: { slotMs: 214.6, epoch: 1101, epochSeconds: 92_700, observedAt: AT },
  nativeStaking: { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct: 4.82, commissionPct: 5, rewardEpoch: 1100, observedAt: AT },
  jitoSol: { mint: JITOSOL_MINT, apyPct: 4.93, observedAt: AT },
};
const NOTHING_LIVE: LiveMarketFigures = { network: null, nativeStaking: null, jitoSol: null };
const stakingFor = (sol: number, extra: WalletPosition[] = [], liveMarket: LiveMarketFigures | null = LIVE) =>
  deriveStakingSuggestion({ ...inputsFor({ safetyBuffer: funded, allocation: aligned, positions: [solPosition(sol), ...extra] }), liveMarket }, FIXTURE_GENERATED_AT);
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
    // The decision records WHO and WHAT — it holds no rate and no commission. Those are read live.
    NATIVE_STAKING_RATE_SOURCE_NAME.length > 0 &&
    !/apyPct|commissionPct|RECORDED/.test(readFileSync(join(root, "suggestions/solNativeStakingExecutionApproval.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""))
  )(), "decision");

  add("NSS-2: idle SOL → “Stake SOL on Jupiter”, with the exact amount, the estimated APY and both timings — and nothing is “received”", (() => {
    const s = stakingFor(10);
    const d = s?.reviewDetails;
    const card = s ? toSuggestionCards([s])[0] : null;
    const labels = (d?.metrics ?? []).map((m) => m.label).join(",");
    return s != null && s.id === STAKING_SUGGESTION_ID && s.protocolSelection?.status === "selected" &&
      s.protocolSelection.selectedProtocolId === "jupiter_native_stake" && s.protocolSelection.selectedProtocolName === "Jupiter" && s.protocolSelection.selectedLstSymbol === undefined &&
      // 10 SOL less the 0.1 SOL kept for wallet activity.
      s.stakeExecution?.amountLamports === "9900000000" && s.stakeExecution.apyPct === 4.82 &&
      s.impactTextOverride === "Stake 9.9 SOL" &&
      s.descriptionOverride === "You have 9.9 SOL available to stake. Stake it through Jupiter to earn an estimated 4.82% APY, while keeping 0.1 SOL available for wallet activity." &&
      /^\+\$\d[\d,]*\/year \(4\.82% APY\)$/.test(s.apyIncomeChip ?? "") &&
      card?.title === "Stake SOL on Jupiter" && card.description === s.descriptionOverride && card.cta.executes_transaction === false &&
      d?.summary.title === "Stake SOL on Jupiter" && labels === "Stake,Validator,Estimated APY,Estimated yearly rewards,Starts earning,Unstake" &&
      d.focusedLayout === true && d.externalLink === undefined && !/Receive|JitoSOL/.test(labels) &&
      // Commission and the epoch's length are the live readings, in words.
      d.metrics.find((m) => m.label === "Validator")?.subValue === "5% fee on staking rewards" &&
      d.metrics.find((m) => m.label === "Unstake")?.value === "~1 day" &&
      d.metrics.find((m) => m.label === "Starts earning")?.tooltip === "A new stake starts earning when the current epoch ends, within about 1 day." &&
      // The review names no other protocol: no "Other protocols" section, no link out (Ashot, 2026-12-01).
      !("focusedAlternatives" in d) && !/Jito/.test(JSON.stringify(d)) &&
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

  add("NSS-5: the rate, the commission and the epoch's length are LIVE — with no live rate the card says so and hands off to Jupiter, and no figure is ever written in", (() => {
    const heldStake = (apy: number | undefined, vote = NATIVE_STAKE_VOTE_ACCOUNT) => ({
      id: "stake-held", source: "wallet", type: "stake", symbol: "SOL", name: "Staked SOL", decimals: 9, amount: "5000000000", uiAmount: 5, priceUsd: 75, valueUsd: 375,
      detection: "native_stake", protocol: "Jupiter", ...(apy != null ? { apy } : {}), stake: { voteAccount: vote },
    }) as unknown as WalletPosition;
    const metric = (x: ReturnType<typeof stakingFor>, label: string) => x?.reviewDetails?.metrics.find((m) => m.label === label);
    // Whatever the server read is what the card says — another day, another rate.
    const other = stakingFor(10, [], { ...LIVE, nativeStaking: { ...LIVE.nativeStaking!, apyPct: 5.37, commissionPct: 7.5 }, network: { ...LIVE.network!, epochSeconds: 172_800 }, jitoSol: { ...LIVE.jitoSol!, apyPct: 6.02 } });
    // Nothing live at all, and no stake held with the validator: the card stays, WITHOUT a rate (Ashot, 2026-12-01). Same when nothing is supplied.
    const none = stakingFor(10, [], NOTHING_LIVE);
    const unsupplied = stakingFor(10, [], null);
    // No server reading, but the wallet holds stake with THIS validator: that position's live reading stands in.
    const fromHeld = stakingFor(10, [heldStake(5.11)], NOTHING_LIVE);
    // The server's reading wins over the position's when both exist.
    const both = stakingFor(10, [heldStake(5.11)]);
    // A held position with no reading, an implausible one, or stake with ANOTHER validator: says nothing here.
    const heldNoApy = stakingFor(10, [heldStake(undefined)], NOTHING_LIVE);
    const heldAbsurd = stakingFor(10, [heldStake(250)], NOTHING_LIVE);
    const heldZero = stakingFor(10, [heldStake(0)], NOTHING_LIVE);
    const heldElsewhere = stakingFor(10, [heldStake(9.9, "Vote111111111111111111111111111111111111111")], NOTHING_LIVE);
    // A rate but no commission, no epoch length and no Jito rate: the card is shown, and those lines simply carry no figure.
    const rateOnly = stakingFor(10, [heldStake(5.11)], NOTHING_LIVE);
    const card = readFileSync(join(root, "suggestions/stakingSuggestion.ts"), "utf8");
    const nativeBranch = card.slice(card.indexOf("if (nativeStakeLamports != null) {"), card.indexOf("} else if (isJitoSolBetaReadOnlyEnabled())"));
    return other?.stakeExecution?.apyPct === 5.37 && /\(5\.37% APY\)$/.test(other.apyIncomeChip ?? "") &&
      (other.descriptionOverride ?? "").includes("an estimated 5.37% APY") &&
      metric(other, "Validator")?.subValue === "7.5% fee on staking rewards" && metric(other, "Unstake")?.value === "~2 days" &&
      metric(other, "Starts earning")?.tooltip === "A new stake starts earning when the current epoch ends, within about 2 days." &&
      // NO LIVE RATE: the card is shown, names no rate and no income, offers no in-app stake, and its review
      // ends in "Stake on Jupiter" — a link to Jupiter's own staking page, opened in a new tab.
      [none, unsupplied, heldNoApy, heldAbsurd, heldZero, heldElsewhere].every((x) =>
        x != null && x.stakeExecution === undefined && x.apyIncomeChip === undefined &&
        x.descriptionOverride === "You have 9.9 SOL available to stake. The live staking rate isn’t available right now. You can still stake it on Jupiter, while keeping 0.1 SOL available for wallet activity." &&
        !/%/.test(x.descriptionOverride) && metric(x, "Estimated APY")?.value === "Not available" && metric(x, "Estimated yearly rewards") === undefined &&
        metric(x, "Stake")?.value === "9.9 SOL" && metric(x, "Validator")?.value === "Jupiter" &&
        x.reviewDetails?.externalLink?.url === "https://jup.ag/stake" && x.reviewDetails.externalLink.ctaLabel === "Stake on Jupiter" && x.reviewDetails.externalLink.opensInNewTab === true) &&
      // A card WITH a rate never carries the hand-off link: its review ends in the in-app Stake.
      other?.reviewDetails?.externalLink === undefined && fromHeld?.reviewDetails?.externalLink === undefined &&
      fromHeld?.stakeExecution?.apyPct === 5.11 && both?.stakeExecution?.apyPct === 4.82 &&
      metric(rateOnly, "Validator")?.subValue === undefined && metric(rateOnly, "Unstake")?.value === "Next epoch" &&
      metric(rateOnly, "Starts earning")?.tooltip === "A new stake starts earning when the current epoch ends." &&
      // Staked SOL is never counted as idle: the amount is still the liquid SOL less the reserve.
      both?.stakeExecution?.amountLamports === "9900000000" &&
      // The native branch contains no percentage, no "N days" and no recorded-figure lookup of its own.
      !/\d+(\.\d+)?\s*%|\d\s*(days?|hours?)|getJitoSolBetaMarketData|RECORDED/.test(nativeBranch.replace(/\/\/.*$/gm, ""));
  })(), "live figures");

  add("NSS-6: the rail hands the review an in-app stake for exactly the card's amount — in place of a link out — and no other protocol is offered beside it", (() => {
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
      !/Jito/.test(JSON.stringify(details)) &&
      // Rollback: the Jito recommendation with its link out, and no in-app action.
      off.cards.find((c) => c.id === STAKING_SUGGESTION_ID)?.title === "Stake SOL on Jito" && off.stakeActionById?.[STAKING_SUGGESTION_ID] === undefined &&
      off.reviewDetailsById[STAKING_SUGGESTION_ID]?.externalLink != null &&
      // The review's footer is the stake section, for the rail's amount; the link out yields to it.
      // AMENDED 2026-12-11 (stakingOptionChoice): the native stake is the footer when the action is not JitoSOL's (`lst`).
      /\{stakeAction && !stakeAction\.lst && !swapLeg && !lendAction && \(\s*<StakeExecutionSection\s+action=\{\{ kind: "stake", amountLamports: stakeAction\.amountLamports \}\}/.test(modal) &&
      action.lst === undefined &&
      /\{details\.externalLink && !swapLeg && !lendAction && !stakeAction && \(/.test(modal) &&
      // The focused review has no "Other protocols" section at all.
      !/focusedAlternatives/.test(modal) && !/aria-label="Other protocols"/.test(modal) &&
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
