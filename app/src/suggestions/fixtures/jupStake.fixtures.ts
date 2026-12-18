/**
 * jupStake.fixtures — a wallet's staked JUP as one read-only Portfolio row (2026-12-17). Synthetic accounts of a made-up
 * wallet; the byte layout is the program's own (checked on chain 2026-12-17).
 *   JSR-1 the reader: amount at 105, max-lock at 161, end at 121, separate unstakes at 162; the wait and the total from the locker
 *   JSR-2 no stake is an empty list: no escrow, an emptied escrow (max-locked too), a closed one that was sent SOL
 *   JSR-3 couldn't read is an ERROR, never "no stake": wrong owner, size, code, locker, wallet or mint, a missing locker
 *   JSR-4 the states: staked, unstaking, almost ready (under 2 minutes), ready, only separate unstakes; an old date while max-locked means nothing
 *   JSR-5 the row: priced by JUP (never SOL), once in Staked Assets, never in Yield Strategies, one JUP slice in the donut
 *   JSR-6 not Safety Buffer, not SOL exposure, never a Trim candidate, never a Rebalance source, never opens a token check
 *   JSR-7 the estimated APY: 200M ÷ all staked (17%), only while staked; "—" without a believable total
 *   JSR-8 …and it is nobody's yield: `apy` is null in every state, only the row's own file reads the estimate, no yield review uses it
 *   JSR-9 the review card stays ("Review Your Jupiter Position") and opens vote.jup.ag; Manage does too; native stake's link is unchanged
 *   JSR-10 chips and words; the chip and the row open the stake drawer (AMENDED 2026-12-18: no phone line, no chip tooltip)
 *   JSR-13 the stake drawer (2026-12-18, aligned with SOL staking): its cards, its chips, its menus — and SOL's drawer unchanged
 *   JSR-11 wiring: one request, a failed read is retried, logged and counted as failed; the walkthrough's states are there
 *   JSR-12 no escrow → no row and no offer: nothing in the engine suggests JUP staking
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import type { WalletPosition } from "../../wallet/walletPosition";
import {
  JUP_STAKE_LOCKER, JUP_STAKE_MANAGE_URL, JUP_STAKE_PROGRAM_ID, JUP_STAKE_READY_MARGIN_SECONDS, JUP_STAKING_REWARDS, JupStakeReadError,
  jupStakeEscrowAddress, jupStakeEstimatedApyPct, jupStakePositions, jupStakeState, type JupStakeAccount,
} from "../../wallet/jupStake";
import { fetchJupStakePositions } from "../../wallet/jupStakeRead";
import { priceMintFor } from "../../wallet/portfolioPositionDerivation";
import { deriveStableValue, deriveValueBreakdown, getLiquidPositions, getProtocolPositions, getStakedPositions } from "../../wallet/walletSummary";
import { assessPositionCompleteness, classifyPositionClass } from "../../wallet/portfolioCompleteness";
import { computeSafetyBufferCoverage } from "../../wallet/safetyBufferCoverage";
import { deriveAssetAllocation } from "../../wallet/assetAllocation";
import { deriveSolEconomicExposureUsd } from "../contributionPortfolioAdapter";
import { deriveTrimAssessment } from "../trimAssessment";
import { deriveRebalanceAssessment } from "../rebalanceAssessment";
import { tokenCheckSubject } from "../tokenCheck/tokenCheckRules";
import { derivePositionOptimizationAssessment } from "../positionOptimizationAssessment";
import { buildPositionOptimizationCardFromAssessment } from "../positionOptimizationSuggestion";
import { JUP_MINT } from "../productAssetOwnership";
import { explorerUrl, formatAmount, manageUrlFor } from "../../components/deployTable";
import { jupDrawerMenuDisabled, jupStakeApyEstimate, jupStakeEarningsEstimateUsd, jupStakeDrawerActions, jupStakeDrawerChip, jupStakeRowActions, jupStakeRowStatus, wholeJupAmount } from "../../components/jupStakeRow";
import type { RowMenuItem } from "../../components/RowActionsMenu";
import {
  JUP_STAKE_ALMOST_READY_LABEL, JUP_STAKE_APY_INFO, JUP_STAKE_PARTIAL_FIRST, JUP_STAKE_SEPARATE_UNSTAKE_LABEL, JUP_STAKE_WAITING_ON_PARTIAL_LABEL,
  stakeListStatusLabel, stakeRowUpdatesAccessibleName,
} from "../../state/approvedCopy";
import { JUP_STAKE_FLOW_STATES } from "../../pages/jupStakeWalkthroughFixtures";
import { JUP_STAKE_STATES, JUP_STAKE_WALKTHROUGH_NOW as NOW, JUP_STAKE_WALKTHROUGH_WALLET as WALLET, sampleJupEscrow, sampleJupLocker } from "../../pages/jupStakeWalkthroughFixtures";

const GEN = 1_700_000_000_000;
const stateRow = (key: string): WalletPosition => {
  const s = JUP_STAKE_STATES.find((x) => x.key === key);
  if (!s) throw new Error(`no walkthrough state ${key}`);
  return s.row;
};
const held = (o: Partial<WalletPosition>): WalletPosition => ({ id: "x", source: "wallet", type: "token", symbol: "X", name: "X", amount: "1", detection: "direct_wallet_balance", ...o });
const USDC_ROW = held({ id: "usdc", symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "100000000", uiAmount: 100, decimals: 6, priceUsd: 1, valueUsd: 100 });
const JUP_ROW = held({ id: "mint-jup", symbol: "JUP", name: "Jupiter", mint: JUP_MINT, amount: "1000000000", uiAmount: 1000, decimals: 6, priceUsd: 0.2, valueUsd: 200 });

/** Every source file of the app, fixtures and review surfaces aside. */
const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const path = join(dir, f);
  return statSync(path).isDirectory() ? (f === "fixtures" ? [] : sources(path)) : /\.tsx?$/.test(f) ? [path] : [];
});

export async function runJupStakeFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");
  const locker = sampleJupLocker();

  const [p] = jupStakePositions(WALLET, sampleJupEscrow({ amountRaw: 6_410_031_015n, partialRaw: 300_000_000n, maxLock: false, endsAt: NOW + 60 }), locker);
  add("JSR-1: the reader takes the amount at 105, the end at 121, max-lock at 161 and separate unstakes at 162; the wait and the total come from the locker",
    p?.jupStake != null && p.jupStake.amountRaw === "6410031015" && p.jupStake.partialRaw === "300000000" && p.jupStake.maxLock === false && p.jupStake.unlockAt === NOW + 60
      && p.jupStake.waitSeconds === 604_800 && p.jupStake.totalStakedRaw === "1167956531399726" && p.jupStake.escrow === jupStakeEscrowAddress(WALLET).toBase58()
      && p.amount === "6710031015" && p.uiAmount === 6710.031015 && JSON.stringify(JSON.parse(JSON.stringify(p))) === JSON.stringify(p),
    JSON.stringify(p?.jupStake));

  const system = new PublicKey("11111111111111111111111111111111");
  const none = [
    jupStakePositions(WALLET, null, locker), jupStakePositions(WALLET, null, null),
    jupStakePositions(WALLET, sampleJupEscrow({ amountRaw: 0n, maxLock: true }), locker), jupStakePositions(WALLET, sampleJupEscrow({ amountRaw: 0n, maxLock: false }), locker),
    jupStakePositions(WALLET, { owner: system, data: new Uint8Array(0) }, locker),
  ];
  add("JSR-2: no stake is an empty list — no escrow, an emptied escrow (max-locked or not), a closed one that was sent SOL", none.every((r) => r.length === 0), JSON.stringify(none.map((r) => r.length)));

  const good = sampleJupEscrow({ amountRaw: 5_000_000n, maxLock: true });
  const changed = (a: JupStakeAccount, at: number): JupStakeAccount => { const data = a.data.slice(); data[at] ^= 0xff; return { owner: a.owner, data }; };
  const other = Keypair.fromSeed(Uint8Array.from({ length: 32 }, () => 7)).publicKey;
  const problem = (escrow: JupStakeAccount | null, l: JupStakeAccount | null): string => {
    try { return `rows:${jupStakePositions(WALLET, escrow, l).length}`; } catch (e) { return e instanceof JupStakeReadError ? e.name : "other"; }
  };
  const problems = [
    problem({ owner: other, data: good.data }, locker), problem({ owner: good.owner, data: good.data.slice(0, 321) }, locker), problem(changed(good, 0), locker),
    problem(sampleJupEscrow({ amountRaw: 5n, maxLock: true, locker: other.toBase58() }), locker), problem(sampleJupEscrow({ amountRaw: 5n, maxLock: true, wallet: other }), locker),
    problem(good, null), problem(good, { owner: other, data: locker.data }), problem(good, { owner: locker.owner, data: locker.data.slice(0, 600) }), problem(good, changed(locker, 0)),
    problem(good, sampleJupLocker({ mint: other.toBase58() })), problem(good, locker),
  ];
  add("JSR-3: a stake that can't be read is an error, never \"no stake\"; the error names the part, never an address",
    problems.join() === "JupStakeEscrowOwner,JupStakeEscrowLayout,JupStakeEscrowLayout,JupStakeEscrowIdentity,JupStakeEscrowIdentity,JupStakeLockerMissing,JupStakeLockerOwner,JupStakeLockerLayout,JupStakeLockerLayout,JupStakeLockerIdentity,rows:1", problems.join());

  const at = (left: number) => jupStakeState({ ...p.jupStake!, partialRaw: "0", unlockAt: NOW + left }, NOW);
  const states = JUP_STAKE_STATES.map((s) => `${s.key}:${jupStakeState(s.row.jupStake!, NOW)}`).join();
  // AMENDED 2026-12-17 (screens review): the row says "ready" a minute after the end, not at it — this device's clock may be
  // ahead of the chain's, by which the server decides (JUP_STAKE_READY_MARGIN_SECONDS).
  add("JSR-4: the states, with the two-minute edge and the end (ready a minute after it); while max-lock is on the old date is dropped",
    states === "staked:staked,unstaking:unstaking,almost-ready:almost_ready,ready:ready,partial:staked,ready-partial:ready,partial-only:partial_only,no-total:staked"
      && at(120) === "unstaking" && at(119) === "almost_ready" && at(1) === "almost_ready" && at(0) === "almost_ready" && at(-59) === "almost_ready" && at(-60) === "ready"
      && JUP_STAKE_READY_MARGIN_SECONDS === 60 && stateRow("staked").jupStake?.unlockAt === null, `${states} | ${at(120)} ${at(119)} ${at(0)} ${at(-59)} ${at(-60)}`);

  const staked = stateRow("staked");
  const all = [USDC_ROW, JUP_ROW, staked];
  const donut = deriveAssetAllocation(all);
  const unpriced = { ...staked, valueUsd: null };
  // AMENDED 2026-12-18 (aligned with SOL staking): the asset links to the JUP token page, as staked SOL's links to SOL's; the
  // stake account (the escrow) links from the stake drawer, as SOL's stake accounts do (JSR-13).
  add("JSR-5: one row priced by the JUP mint, in Staked Assets and nowhere else; it counts in the total; the donut has one JUP slice; unpriced, it is an unresolved holding; the asset links to the JUP token page",
    priceMintFor(staked) === JUP_MINT && Math.abs((staked.valueUsd ?? 0) - 6410.031015 * 0.2) < 1e-9 && staked.legs === undefined
      && getStakedPositions(all).map((x) => x.id).join() === staked.id && getProtocolPositions(all).length === 0 && !getLiquidPositions(all).some((x) => x.id === staked.id)
      && Math.abs((deriveValueBreakdown(all).totalUsd ?? 0) - (300 + (staked.valueUsd ?? 0))) < 1e-9 && donut.segments.filter((s) => s.label === "JUP").length === 1
      && formatAmount(staked) === "6,410.03 JUP" && staked.explorerUrl === undefined && explorerUrl(staked) === `https://solscan.io/token/${JUP_MINT}`
      && assessPositionCompleteness(staked).valueState === "complete" && assessPositionCompleteness(unpriced).valueState === "unresolved",
    JSON.stringify({ value: staked.valueUsd, slices: donut.segments.map((s) => s.label) }));

  const bonk = held({ id: "bonk", symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", amount: "1", uiAmount: 1, decimals: 5, priceUsd: 400, valueUsd: 400 });
  const trim = deriveTrimAssessment({ positions: [...all, bonk], requiredBufferUsd: 0, generatedAt: GEN });
  const trimText = JSON.stringify([trim.candidateHoldings, trim.unresolvedHoldings]);
  const reb = deriveRebalanceAssessment({ positions: [USDC_ROW, staked], targetAllocation: null, requiredBufferUsd: 0, generatedAt: GEN });
  const sources_ = reb.sourceCandidates.filter((c) => c.positionId === staked.id);
  const cover = computeSafetyBufferCoverage([USDC_ROW, staked], 3000), coverWithout = computeSafetyBufferCoverage([USDC_ROW], 3000);
  add("JSR-6: not Safety Buffer, not SOL exposure, never a Trim candidate (nor is JUP in the wallet), never a source Rebalance can use, no token check",
    classifyPositionClass(staked) === "protocol_other" && cover.coverageState === coverWithout.coverageState && cover.verifiedLiquidStableValueUsd === coverWithout.verifiedLiquidStableValueUsd && cover.unresolvedStableValueUsd === 0
      && deriveStableValue([staked]) === 0 && deriveSolEconomicExposureUsd([staked]) === 0
      && trim.candidateHoldings.length === 1 && trim.candidateHoldings[0].symbol === "BONK" && !trimText.includes(JUP_MINT)
      && sources_.every((c) => c.eligibilityState === "unsupported" && c.technicallyAvailableValueUsd === 0) && tokenCheckSubject(staked) === null,
    JSON.stringify({ trim: trim.candidateHoldings.map((h) => h.symbol), reb: sources_.map((c) => c.eligibilityState) }));

  const est = jupStakeEstimatedApyPct(staked.jupStake!);
  const shown = JUP_STAKE_STATES.map((s) => `${s.key}:${jupStakeApyEstimate(s.row)?.text ?? "—"}`).join();
  const broken = [null, "", "x", "0", "1"].map((t) => jupStakeEstimatedApyPct({ ...staked.jupStake!, totalStakedRaw: t }));
  // AMENDED 2026-12-18 (aligned with SOL staking): the row shows the rate in every state, as SOL's row keeps its APY while
  // its stake cools down (was: only while staked). The position review still uses it only while staked (JSR-9b).
  add("JSR-7: the estimate is 200M JUP ÷ all the JUP staked — 17% on 2026-12-17's total; on the row in every state, like SOL's APY; \"—\" without a believable total; the review's figure only while staked",
    est != null && Math.abs(est - (200_000_000 / 1_167_956_531.399726) * 100) < 1e-9 && shown === "staked:17%,unstaking:17%,almost-ready:17%,ready:17%,partial:17%,ready-partial:17%,partial-only:17%,no-total:—"
      && JUP_STAKE_STATES.filter((s) => s.key !== "staked" && s.key !== "partial").every((s) => jupStakeEstimatedApyPct(s.row.jupStake!) === null)
      && broken.every((x) => x === null) && JUP_STAKING_REWARDS.jupPerQuarter === 50_000_000 && JUP_STAKE_APY_INFO === "Estimated annual rate. It varies with the total JUP staked. Claim JUP rewards on Jupiter each quarter. Rewards after 2026 are unconfirmed." /* AMENDED 2026-12-18: the owner's own words */
      && JUP_STAKE_APY_INFO.includes(`after ${JUP_STAKING_REWARDS.confirmedThrough}`) && jupStakeApyEstimate(staked)?.info === JUP_STAKE_APY_INFO,
    `${est?.toFixed(3)} | ${shown}`);

  // Est. earnings in dollars (the owner, 2026-12-18: "yes"): value × the same rate, on the row (with the rate's icon) and in
  // Stake More; display only — nothing stores it, `apy` stays null (JSR-8).
  const yr = jupStakeEarningsEstimateUsd(staked);
  const cardSrc = src("components/EarningAssetsCard.tsx");
  add("JSR-7b: Est. earnings is value × the estimated rate, in dollars a year with the rate's icon; none without a value or a believable rate",
    yr != null && typeof staked.valueUsd === "number" && Math.abs(yr - (staked.valueUsd * (est as number)) / 100) < 1e-9
      && jupStakeEarningsEstimateUsd(staked, 250) === (250 * (est as number)) / 100 && jupStakeEarningsEstimateUsd(staked, 0) === null && jupStakeEarningsEstimateUsd(staked, null) === null
      && jupStakeEarningsEstimateUsd({ ...staked, jupStake: { ...staked.jupStake!, totalStakedRaw: null } }) === null
      && cardSrc.includes("const estimatedYr = estimate ? earningsEstimate?.(p) ?? null : null;") && cardSrc.includes("+{usd0(estimatedYr)}/yr")
      && src("components/PortfolioStakedAssets.tsx").includes("earningsEstimate={(p) => jupStakeEarningsEstimateUsd(p)}"),
    `${yr}`);

  const big: WalletPosition = { ...staked, uiAmount: 10_000, valueUsd: 2_000 };
  const po = derivePositionOptimizationAssessment({ positions: [{ ...USDC_ROW, uiAmount: 1_000, valueUsd: 1_000 }, big], requiredBufferUsd: 500, generatedAt: GEN });
  const reviewed = po.flaggedPositions.find((x) => x.positionId === staked.id);
  // AMENDED 2026-12-18 (aligned with SOL staking): the row reads the rate (jupStakeRateEstimatePct), shown in every state;
  // the review keeps jupStakeEstimatedApyPct (staked only). Either way only these files read it.
  const readers = sources(join(process.cwd(), "src")).filter((f) => /jupStake(EstimatedApy|RateEstimate)Pct\(/.test(readFileSync(f, "utf8"))).map((f) => f.split("/src/")[1]).sort().join();
  // AMENDED 2026-12-17 (owner decision 2, "NOT —"): the position review shows the row's estimate too, so its assessment
  // is the one other reader — into a display-only field (apyEstimatePct), never `apy`. JSR-9b pins what it shows.
  add("JSR-8: the estimate is nobody's yield — `apy` is null in every state, only the row's file and the review's display field read the estimate, and the review of the position has no APY figure or low-yield reason",
    JUP_STAKE_STATES.every((s) => s.row.apy === null && s.row.apyObservedAt === undefined) && readers === "components/jupStakeRow.ts,suggestions/positionOptimizationAssessment.ts,wallet/jupStake.ts"
      && reviewed != null && reviewed.apy.apyValuePct === null && reviewed.apy.apyState === "unsupported" && !reviewed.lowYieldEligible && !reviewed.missingDataEligible
      && src("components/EarningAssetsCard.tsx").includes('if (typeof p.valueUsd !== "number" || typeof p.apy !== "number") return null;'),
    `${readers} | ${reviewed?.apy.apyState}`);

  const card = buildPositionOptimizationCardFromAssessment(po, GEN);
  const link = card?.reviewDetails?.involvedPositions[0]?.reviewLink;
  const native = held({ id: "stk", source: "jupiter", type: "stake", symbol: "SOL", name: "Native stake", protocol: "Jupiter", detection: "native_stake", amount: "1", uiAmount: 10, valueUsd: 2_000, manageUrl: "https://jup.ag", stakeLifecycleState: "active" });
  const nativePo = derivePositionOptimizationAssessment({ positions: [{ ...USDC_ROW, uiAmount: 1_000, valueUsd: 1_000 }, native], requiredBufferUsd: 500, generatedAt: GEN });
  const nativeLink = buildPositionOptimizationCardFromAssessment(nativePo, GEN)?.reviewDetails?.involvedPositions[0]?.reviewLink;
  add("JSR-9: the review card stays for staked JUP, and its link — like Manage — opens vote.jup.ag; SOL staked with Jupiter keeps jup.ag",
    card?.titleOverride === "Review Your Jupiter Position" && link?.url === "https://vote.jup.ag" && link.opensInNewTab === true && JUP_STAKE_MANAGE_URL === link.url && manageUrlFor(staked) === link.url
      && nativeLink?.url === "https://jup.ag" && nativePo.flaggedPositions[0]?.positionPageUrl === null,
    JSON.stringify({ title: card?.titleOverride, link, nativeLink }));

  const involved = card?.reviewDetails?.involvedPositions[0];
  const waitingPo = derivePositionOptimizationAssessment({ positions: [{ ...USDC_ROW, uiAmount: 1_000, valueUsd: 1_000 }, { ...stateRow("unstaking"), uiAmount: 10_000, valueUsd: 2_000 }], requiredBufferUsd: 500, generatedAt: GEN });
  const waitingInvolved = buildPositionOptimizationCardFromAssessment(waitingPo, GEN)?.reviewDetails?.involvedPositions[0];
  const modal = src("components/SuggestionReviewModal.tsx");
  add("JSR-9b: the review's APY cell shows the row's estimate with its icon, not \"—\" (owner decision 2) — display only: its `apy` stays null; none while unstaking; native stake has none",
    involved != null && involved.apy === null && involved.apyEstimate?.text === jupStakeApyEstimate(big)?.text && involved.apyEstimate?.text === "17%"
      && involved.apyEstimate.info === JUP_STAKE_APY_INFO && reviewed?.apyEstimatePct === jupStakeEstimatedApyPct(big.jupStake!)
      && (waitingInvolved == null || waitingInvolved.apyEstimate === undefined) && nativePo.flaggedPositions[0]?.apyEstimatePct === null
      && modal.includes("typeof p.apy !== \"number\" && p.apyEstimate ?") && modal.includes("<InfoPopover label={p.apyEstimate.infoLabel} strategy=\"fixed\">{p.apyEstimate.info}</InfoPopover>"),
    JSON.stringify({ apy: involved?.apy, estimate: involved?.apyEstimate?.text, waiting: waitingInvolved?.apyEstimate?.text ?? null }));

  // AMENDED 2026-12-18 (aligned with SOL staking): the chip has the staked-SOL chip's screen-reader sentence ("… View stakes")
  // and opens the stake drawer, as SOL's opens its stake list (the host adds the click); no tooltip (SOL's chips have none —
  // the claim warning moved into the drawer, JSR-13) and no phone line (on a phone a tap on the row opens the drawer, as SOL's).
  const chip = (key: string) => { const s = jupStakeRowStatus(stateRow(key), NOW); return s ? `${s.label}${s.detail ? ` ${s.detail}` : ""}/${s.tone}/${s.accessibleName}/${s.tooltip ? "tip" : "-"}` : "none"; };
  const chips = JUP_STAKE_STATES.map((s) => chip(s.key)).join("|");
  const table = src("components/EarningAssetsCard.tsx"), rowsSrc = src("components/PortfolioStakedAssets.tsx");
  add("JSR-10: the chips — none, grey with the time left, grey almost ready, blue ready, grey waiting on a separate unstake — heard as SOL's (\"… View stakes\"), with no tooltip; the chip and the row open the stake drawer (on a phone too); separate unstakes named in grey under the amount",
    chips === [
      "none", "Unstaking ~5d/grey/Unstaking. Ready in ~5 days. View stakes/-", "Almost ready to withdraw/grey/Almost ready to withdraw. View stakes/-",
      "Ready to withdraw/info/Ready to withdraw. View stakes/-", "none", "Waiting on separate unstake/grey/Waiting on separate unstake. View stakes/-", "none", "none",
    ].join("|")
      && jupStakeRowStatus(stateRow("unstaking"), NOW)?.accessibleName === stakeRowUpdatesAccessibleName(["unstaking"], "~5 days", null)
      && stateRow("partial").amountNote === "Includes 300 JUP in a separate unstake" && stateRow("partial-only").amountNote === "All of it is in separate unstakes" && staked.amountNote === undefined
      && !table.includes("noteOnPhone") && table.includes("const tappable = detail == null && isMobile && !!manageUrl;")
      && rowsSrc.includes("return status ? { ...status, onClick: (trigger) => openJupDrawer(p, trigger) } : null;")
      && /isJupStakeRow\(p\) \? \{\s*\/\/[^\n]*\n\s*accessibleName: stakeListOpenLabel\(p\.symbol, p\.protocol\),\s*onOpen: \(trigger\) => openJupDrawer\(p, trigger\),/.test(rowsSrc),
    chips);

  const asked: string[][] = [];
  const connection = { getMultipleAccountsInfo: async (keys: PublicKey[]) => { asked.push(keys.map((k) => k.toBase58())); return [good, locker]; } };
  const read = await fetchJupStakePositions(connection as unknown as Parameters<typeof fetchJupStakePositions>[0], WALLET);
  const hook = src("wallet/useWalletPortfolio.ts"), page = src("pages/SwapWalkthroughPage.tsx"), rows = src("components/PortfolioStakedAssets.tsx");
  add("JSR-11: one request for the escrow and the locker; the hook tries a failed read again, logs it and lists it as failed; the walkthrough shows each state on the real table",
    read.length === 1 && asked.length === 1 && asked[0].join() === [jupStakeEscrowAddress(WALLET).toBase58(), JUP_STAKE_LOCKER].join() && good.owner.toBase58() === JUP_STAKE_PROGRAM_ID
      && hook.includes('readWithOneRetry("Staked JUP", () => fetchJupStakePositions(connection, owner)') && hook.includes('if (rows == null) throw new Error("jup_stake read failed twice")')
      && hook.includes('...(jupStakeRes.status !== "fulfilled" ? (["jup_stake"] as const) : []),')
      // AMENDED 2026-12-18 (aligned with SOL staking): the table gives the JUP chip a click that opens the stake drawer.
      && page.includes('.get("jupStake")') && page.includes("positions={[state.row]}") && rows.includes("const status = jupStakeRowStatus(p, now);") && rows.includes("apyEstimate={jupStakeApyEstimate}")
      && ["staked", "unstaking", "almost-ready", "ready", "partial", "partial-only"].every((k) => JUP_STAKE_STATES.some((s) => s.key === k)),
    JSON.stringify(asked));

  /* JSR-13 — THE STAKE DRAWER (2026-12-18, aligned with SOL staking). */
  {
    const drawerChip = (key: string) => { const c = jupStakeDrawerChip(stateRow(key).jupStake!, NOW); return c ? `${c.label}${c.time ? ` ${c.time}` : ""}/${c.tone}${c.accessibleName ? `/${c.accessibleName}` : ""}` : "none"; };
    const drawerChips = JUP_STAKE_STATES.map((x) => drawerChip(x.key)).join("|");
    const wantChips = [
      `${stakeListStatusLabel("active")}/success`, "Unstaking ~5d/grey/Unstaking. Ready in ~5 days", `${JUP_STAKE_ALMOST_READY_LABEL}/grey`, "Ready to withdraw/info",
      `${stakeListStatusLabel("active")}/success`, `${JUP_STAKE_WAITING_ON_PARTIAL_LABEL}/grey`, "none", `${stakeListStatusLabel("active")}/success`,
    ].join("|");
    add("JSR-13: the drawer's stake chip is SOL's stake-list chip — green Active, grey Unstaking with the short time (heard as \"Ready in ~5 days\"), blue Ready to withdraw — plus JUP's own grey Almost ready and Waiting on separate unstake; no stake row when only separate unstakes are left",
      drawerChips === wantChips, drawerChips);
    add("JSR-13: the Total card is whole JUP, cut never rounded (SOL's rule), of the stake and its separate unstakes; under 1 JUP the exact amount",
      wholeJupAmount(6_710_031_015n) === "6,710" && wholeJupAmount(999_999n) === "0.999999" && wholeJupAmount(1_999_999n) === "1" && wholeJupAmount(1_234_567_000_000n) === "1,234,567",
      `${wholeJupAmount(6_710_031_015n)} ${wholeJupAmount(999_999n)} ${wholeJupAmount(1_999_999n)}`);
    const drawer = src("components/jupStake/JupStakeDrawer.tsx"), rowsSrc = src("components/PortfolioStakedAssets.tsx"), solDrawer = src("components/StakeAccountsDrawer.tsx");
    add("JSR-13: the drawer is the SOL drawer's pattern — its shell, close button, cards, list name, address link to Solscan and More label; the APY card is the row's estimate with its icon, never SOL's two decimals",
      ["className=\"vetting-drawer__backdrop\"", "aria-label={`${name} stakes`}", "aria-label={STAKE_LIST_CLOSE_LABEL}", "<dl className=\"stake-drawer__cards\">", "{STAKE_LIST_TOTAL_LABEL}", "{STAKE_LIST_VALUE_LABEL}", "{STAKE_LIST_APY_LABEL}",
        "aria-label={STAKE_LIST_TITLE}", "href={solscanAccountUrl(s.escrow)}", "aria-label={stakeAccountSolscanLabel(s.escrow)}", "{stakeAccountShort(s.escrow)}",
        "label={stakeListMoreLabel(stakedAmount, position.symbol, s.escrow)}", "<InfoPopover label={estimate.infoLabel} strategy=\"fixed\">{estimate.info}</InfoPopover>",
        "{JUP_STAKE_SEPARATE_UNSTAKE_LABEL}", "{ready && <InfoBanner title={JUP_STAKE_WITHDRAW_FIRST_HEADING} description={JUP_STAKE_WITHDRAW_FIRST_BODY} />}"].every((x) => drawer.includes(x))
        && !drawer.includes("toFixed(2)") && JUP_STAKE_SEPARATE_UNSTAKE_LABEL === "Separate unstake",
      "drawer source");
    // MENU PARITY: the drawer's stake offers the row's items (one builder), named as SOL's drawer names them; the
    // separate unstakes offer Manage alone; the drawer steps aside for the dialog and comes back, as SOL's stake list.
    // AMENDED 2026-12-18 (aligned with SOL staking, review): the drawer's stake has no Stake More — SOL's drawer stakes offer
    // only what is done to them — and its More button is disabled when every item is greyed, as SOL's empty one.
    const menuOf = (key: string) => jupStakeRowActions(stateRow(key), 1_000_000_000n, NOW).map((x) => `${x.action}=${x.disabledReason ?? "on"}`).join(";");
    const drawerMenuOf = (key: string) => jupStakeDrawerActions(stateRow(key), 1_000_000_000n, NOW).map((x) => `${x.action}=${x.disabledReason ?? "on"}`).join(";");
    const drawerMenus = ["staked", "unstaking", "almost-ready", "ready", "ready-partial", "partial-only"].map((k) => `${k}: ${drawerMenuOf(k)}`).join(" | ");
    const wantDrawer = ["staked: unstake=on", "unstaking: cancel_unstake=on", `almost-ready: cancel_unstake=${JUP_STAKE_ALMOST_READY_LABEL}`, "ready: withdraw=on",
      `ready-partial: withdraw=${JUP_STAKE_PARTIAL_FIRST}`, "partial-only: "].join(" | ");
    const item = (disabled: boolean): RowMenuItem => ({ kind: "button", label: "x", onClick: () => {}, ...(disabled ? { disabled: true, disabledReason: "why" } : {}) });
    add("JSR-13: the drawer's stake offers what is done to it — no Stake More (the row's), greyed items with their reasons; its More button is disabled when every item is greyed (almost ready, ready with a separate unstake), as SOL's",
      drawerMenus === wantDrawer && jupDrawerMenuDisabled([item(true)]) && jupDrawerMenuDisabled([item(true), item(true)]) && !jupDrawerMenuDisabled([item(true), item(false)])
        && drawer.includes("disabled={jupDrawerMenuDisabled(stakeActions)}")
        && rowsSrc.includes("(inDrawer ? jupStakeDrawerActions : jupStakeRowActions)(p, walletJup, now)"),
      drawerMenus);
    add("JSR-13: a drawer whose row is gone (Withdraw all, then the re-read) lets go of its id, so the row coming back never reopens it by itself",
      rowsSrc.includes("const jupDrawerGone = jupDrawerId != null && jupDrawerPosition == null;") && /if \(!jupDrawerGone\) return;\s*setJupDrawerId\(null\);/.test(rowsSrc),
      "host source");
    add("JSR-13: the drawer's stake has the row's own menu — one builder for both (greyed items with their reasons, no Manage); the separate unstakes have Manage alone; the drawer steps aside for the dialog and comes back",
      rowsSrc.includes("if (isJupStakeRow(p)) return jupItemsFor(p, false);") && rowsSrc.includes("stakeActions={jupItemsFor(jupDrawerPosition, true).map((i): RowMenuItem => ({ kind: \"button\", ...i }))}")
        && rowsSrc.includes("accessibleName: inDrawer ? stakeListActionLabel(label, formatJup(p.jupStake.amountRaw), p.symbol, p.jupStake.escrow) : stakedItemName(label, p),")
        && rowsSrc.includes("if (inDrawer) { jupDrawerToReopenRef.current = p.id; setJupDrawerId(null); }")
        && rowsSrc.includes("if (jupDrawerToReopenRef.current != null) { setJupDrawerId(jupDrawerToReopenRef.current); jupDrawerToReopenRef.current = null; }")
        && /separateActions=\{\(\(\) => \{[\s\S]*?label: "Manage", href,[\s\S]*?\}\)\(\)\}/.test(rowsSrc) && !/stakeActions[^\n]*Manage/.test(rowsSrc)
        && menuOf("staked") === "add=on;unstake=on" && menuOf("partial-only") === "",
      `${menuOf("staked")} | ${menuOf("partial-only") || "(Manage only)"}`);
    // SOL UNCHANGED: the staked-SOL drawer is not this one and knows nothing of JUP; the SOL row's item names are built by
    // the same words as before ("Unstake SOL staked with Jupiter"); the walkthrough has every drawer state.
    const drawerStates = JUP_STAKE_FLOW_STATES.filter((x) => x.drawer === true).map((x) => x.key).join();
    add("JSR-13: the staked-SOL drawer is untouched (no JUP in it), SOL's item names are unchanged, and the walkthrough opens every drawer state (?jupStake=drawer-…)",
      !/jupStake|JupStake|\bJUP\b/.test(solDrawer) && rowsSrc.includes("const stakedItemName = (label: string, p: WalletPosition): string => `${label} ${p.symbol}${p.protocol ? ` staked with ${p.protocol}` : \"\"}`;")
        && rowsSrc.includes("const named = (label: string) => stakedItemName(label, p);")
        && drawerStates === "drawer-staked,drawer-unstaking,drawer-ready,drawer-partial,drawer-ready-partial,drawer-partial-only"
        && src("pages/SwapWalkthroughPage.tsx").includes("initialJupStakeDrawer={state.drawer === true}") && JUP_STAKE_PARTIAL_FIRST.length > 0,
      drawerStates);
  }

  const engine = src("suggestions/engine.ts");
  add("JSR-12: without an escrow there is no row, so nothing to act on; and no suggestion offers JUP staking",
    jupStakePositions(WALLET, null, locker).length === 0 && !/jupStake|jupStakingSuggestion/.test(engine) && !existsSync(join(process.cwd(), "src/suggestions/jupStakingSuggestion.ts")), "ok");
  return checks;
}
