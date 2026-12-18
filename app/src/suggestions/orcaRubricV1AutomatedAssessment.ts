/**
 * orcaRubricV1AutomatedAssessment — the rubric-v1 (12-dimension) automated assessment for
 * Orca liquidity pools (Whirlpools CLMM) — cold-start vetting, no prior engine evidence.
 *
 * RESULT: weighted aggregate 6.71 against a floor of 7 — `meetsMinimum` is FALSE. Orca is the
 * BEST liquidity-pool result this rubric can plausibly produce today: the ONLY assessed
 * protocol with an ACTIVE verified build (OtterSec registry: orca-so/whirlpools @ e5f089b,
 * on-chain hash == executable hash, verified 2026-02-04 — the deployed binary IS the verified
 * open-source commit), six audits with a recent cadence (Kudelski 2022, Neodyme 2022, OtterSec
 * 2024, Sec3 ×3 through Aug 2025), zero exploits found in 4+ years, no rehypothecation layer,
 * and instantly-withdrawable self-custodied positions. What keeps it under the floor is
 * STRUCTURAL to the product class plus one attestation gap: impermanent loss is intrinsic to
 * LP positions (asset exposure 5), concentrated-liquidity math is complex and demands active
 * management (complexity 6), and the upgrade authority has no documented control model
 * (admin 6 × w15). The floor prices principal-preserving products; a best-in-class AMM still
 * is not one.
 *
 * SEPARATION OF DUTIES (risk_separation_of_duties_v2): authored under the
 * ws_automated_risk_assessor identity — scores and aggregates only; NO approval. Numbers
 * reach users ONLY via the Vetting-page Security-score exception.
 *
 * EVERY fact carries its source, collected 2026-08-11 (Claude, evidence preparer,
 * founder-authorized fetch): live mainnet reads via solana-rpc.publicnode.com, the OtterSec
 * verified-build registry, the published audit record (incl. Neodyme's report), DefiLlama
 * TVL + DEX volume, and public incident searches.
 *
 * ^ THE 2026-08-11 RECORD, kept as written. Everything it says about an ACTIVE verified build, "six audits" and an
 *   upgrade authority with "no documented control model" was true on 2026-08-11 and is NOT true today: see below.
 *
 * AMENDED 2026-12-15 (re-review; approved by the product owner on 2026-12-15: score, result reason and tooltip as
 * written). Why re-reviewed: the Whirlpools program was upgraded on 2026-10-15 (deploy slot 457,152,296), which is one
 * of this record's own invalidation triggers. Same pipeline as the 2026-12-14 staking review and the 2026-12-15 Hubble
 * review: a proposal, two independent checkers (facts, scoring), an assembler; every correction that held up was applied
 * (proposal 6.86 → final 6.71: the scoring checker moved audit_security 7 → 6). Every fact and source:
 * wealthsmith-port/tools/vetting-2026-12-15-orca/ (README.md, rows_final.json, check_facts.md, check_scoring.md).
 *
 * RESULT: 6.71 / 10, NOT PASSED (pass mark 7). The SAME total as August with a different composition:
 *   audit_security          7 → 6  the verified build lapsed with the 2026-10-15 upgrade (OtterSec registry: not verified,
 *                                  on-chain hash 75d0cbf1…), so the 11 reports from 4 firms cannot be tied to the running
 *                                  code; three changes (Sep 2025 to Jan 2026: #1061, #1142, #1187) have no published review
 *   upgrade_admin_authority 6 → 7  the upgrade key is PROVEN on chain to be a Squads v4 vault: 5 approvals from 9 voters
 *                                  and a 24-hour lock; the signers are unknown and the settings changed after the upgrade
 *   6×15 + 7×8 + 7×15 + 7×12 + 6×10 + 7×8 + 7×8 + 8×12 + 5×5 + 7×3 + 6×2 + 5×2 = 671 → 6.71
 * The other ten scores are unchanged; their texts are updated (the reported Orca–Loopscale merger of October 2026, a
 * second admin key in the source, the April 2026 Vercel event, our own exit not yet observed on the new binary).
 * Sensitivities (all not passed): audit 7 → 6.86; audit 7 + admin 8, or audit 8 + admin 7 → 7.01 (neither supported
 * today); liquidity 7 → 6.59; audit 5 → 6.56; maturity 6 → 6.63.
 *
 * MANDATORY BLOCKER READING: riskGovernance lists the audit_security blocker "the audited version cannot be related to
 * the deployed bytecode". It is recorded as NOT APPLIED, by the mSOL / Meteora / Raydium precedent (public source, audits
 * of that source, the gap priced as audit 6). This is a precedent-based reading; the review asks the product owner to
 * confirm it, and that confirmation is NOT part of the 2026-12-15 approval recorded here.
 *
 * WHAT THE APPROVAL COVERS: the score (6.71, not passed, audit 6 / admin 7), the Vetting reason and the exit card's
 * Safety review tooltip, verbatim from rows_final.json; the 12 "why" / "what holds it back" texts shown beside the
 * scores come from the same file. Still open with the product owner (rows_final.json → ownerDecisions): the blocker
 * reading, maturity 7 vs 6 for the merger, audit 6 vs 5 for the unreviewed changes, and the ~2026-12-22 withdraw test
 * that liquidity_withdrawal 8 depends on. None of them changes the result.
 *
 * The August scores and texts stay readable below (ORCA_DIMENSION_ASSESSMENTS_2026_08_11, the `asOf20260811` facts,
 * ORCA_HUMAN_REVIEW_DECISION); vettingScoreDetails keeps the August display wording as ORCA_SCORE_DETAILS_2026_08_11.
 */

/* AMENDED 2026-12-15: was "1.0.0". The id is unchanged (orcaExecutionDecision points at it); the amendment has its own. */
export const ORCA_RUBRIC_V1_ASSESSMENT_VERSION = "1.1.0" as const;
export const ORCA_RUBRIC_V1_ASSESSMENT_ID = "orca_rubric_v1_automated_assessment_v1" as const;
export const ORCA_RUBRIC_V1_AMENDMENT_ID = "orca_rubric_v1_amendment_2026_12_15" as const;
export const ORCA_ASSESSMENT_APPROVES_ANYTHING = false;
export const ORCA_ASSESSMENT_ENABLES_TRANSACTIONS = false;

/* ---- Product binding: the Whirlpools CLMM program. ----
 * AMENDED 2026-12-15: the upgrade authority is now proven (a Squads v4 vault); `verifiedCommit` became
 * `lastVerifiedCommit` because the deployed program is no longer verified; the evidence cutoff moved from
 * 2026-08-11T00:00:00.000Z to the re-review's date. */
export const ORCA_ASSESSMENT_BINDING = {
  protocolId: "orca",
  product: "Liquidity pools (Whirlpools CLMM)",
  whirlpoolsProgram: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  whirlpoolsProgramDataAccount: "CtXfPzz36dH5Ws4UYKZvrQ1Xqzn42ecDW6y8NKuiN8nD",
  /** Squads v4 vault (index 0) of the multisig below, proven by derivation and by the upgrade transaction. August: "no documented control model found". */
  upgradeAuthority: "GwH3Hiv5mACLX3ufTw1pFsrhSPon5tdw252DBs4Rx4PV",
  upgradeMultisig: "BQsDWkL417U4tVE2sDnPks469pKdm6YzFgKH77doiEjF",
  mainConfig: "2LecshUwdy9xi7meFgHtFJQNSKk4KdTrcpvaB56dP2NQ",
  /** orca-so/whirlpools, OtterSec registry, 2026-02-04. The LAST verified commit: the 2026-10-15 binary is not verified. */
  lastVerifiedCommit: "e5f089bc5c49b01f5c8abb43c78457ab6c440568",
  evidenceCutoffAt: "2026-12-15T00:00:00.000Z",
  previousEvidenceCutoffAt: "2026-08-11T00:00:00.000Z",
} as const;

/* AMENDED 2026-12-15: read on public RPC on 2026-12-15 (slots 481,790,727 to 481,824,883, all values identical). */
export const ORCA_ONCHAIN_FACTS = {
  lastDeploySlot: 457_152_296, // 2026-10-15 07:22:05 UTC, two months before the re-review
  lastDeployUtc: "2026-10-15T07:22:05Z",
  upgradeTx: "2Z156jvtGjumG6tAEqfMqctBRuh8YmNb5UbQzkqbnAw6xR4TtFgUC4DW8tykwgcibPfeyiEigZQ3x1Pp1kHNwzGT",
  upgradeable: true,
  verifiedBuild: {
    registryHasRecord: true, // two stale records, both from 2026-02-04
    currentlyVerified: false, // lapsed with the 2026-10-15 upgrade; nobody has matched the deployed hash to a build
    lastVerifiedAt: "2026-02-04",
    onChainHashEqualsExecutableHash: false,
    onChainHash: "75d0cbf14e39949d50656d581b2e0065ac9543588da96a1dc4c1091a939c605c",
  },
  /** The upgrade key's multisig (Squads v4, itself no longer upgradeable). Only 9 of the 12 members can vote. */
  upgradeMultisig: {
    threshold: 5,
    members: 12,
    voters: 9,
    initiateExecuteOnly: 3,
    timeLockSeconds: 86_400,
    configAuthority: null,
    transactionIndex: 105,
    staleTransactionIndex: 104, // a settings change executed after the upgrade (transaction 97); not decoded
    signersKnown: false,
  },
  /** Main WhirlpoolsConfig. The fee authority is the same vault; the other two roles sit outside the multisig. */
  mainConfigRoles: {
    feeAuthority: "GwH3Hiv5mACLX3ufTw1pFsrhSPon5tdw252DBs4Rx4PV",
    collectProtocolFeesAuthority: "CRQd5wvbf6FKVmjHC7on8w4pzFPzudij2BKXRcMCu7aK", // a single ordinary key
    rewardEmissionsSuperAuthority: "DXnB9N9JLH5c9AYdKMGHQyspewSsvhFnwLK1tz1iPmZw", // not identified
    defaultProtocolFeeRateBps: 1300,
  },
  /** The 2026-08-11 record, as written then. */
  asOf20260811: {
    lastDeploySlot: 398_059_635, // ~188 days before that cutoff (~2026-02-04)
    verifiedBuild: { registryHasRecord: true, currentlyVerified: true, lastVerifiedAt: "2026-02-04", onChainHashEqualsExecutableHash: true },
  },
} as const;

/* AMENDED 2026-12-15. TVL and volume are a reviewed adoption snapshot only, not scoring evidence for maturity. */
export const ORCA_MARKET_FACTS = {
  tvlUsd: 194_528_017, // DefiLlama api.llama.fi/tvl/orca, 2026-12-15
  dailyVolumeUsd: 169_862_853, // DefiLlama DEX summary total24h, 2026-12-15
  auditProgram:
    "11 published reports from four firms: Kudelski (Jan 2022), Neodyme (May 2022, the last whole-program audit), OtterSec (Aug 2024), " +
    "Sec3 ×8 (Feb, Jun, Aug 2025; Jan 2026 ×2; Aug 2026 ×2; Sep 2026). Open-source repo; Immunefi bounty up to $500,000. " +
    "No published review of #1061, #1142, #1187 (Sep 2025 to Jan 2026).",
  lineage: "Orca live since 2021; Whirlpools CLMM since 2022 (~4.5 years); the running binary dates from 2026-10-15",
  ownership: "Press-reported 2026-10-07: Orca and Loopscale combined into a new company, Formation (Orca's own announcement not read)",
  /** The 2026-08-11 record, as written then. */
  asOf20260811: {
    tvlUsd: 239_054_119,
    dailyVolumeUsd: 116_517_604,
    auditProgram: "Kudelski (Jan 2022), Neodyme (May 2022), OtterSec (Aug 2024), Sec3 (Feb + Jun + Aug 2025) — six audits, recent cadence, open-source repo",
    lineage: "Orca live since 2021; Whirlpools CLMM since 2022 (~4.5 years)",
  },
} as const;

export type OrcaAnchorBand = "unsupported" | "weak" | "partial" | "supported" | "strongly_supported";
export type OrcaConfidence = "low" | "medium" | "high";

export interface OrcaDimensionAssessment {
  dimensionId: string;
  weight: number;
  score: number;
  anchorBand: OrcaAnchorBand;
  confidence: OrcaConfidence;
  limitingFact: string;
  rationale: string;
  /** AMENDED 2026-12-15: the score in the 2026-08-11 record (the amended rows carry it). */
  previousScore?: number;
  /** AMENDED 2026-12-15: the review's one-line reason (README.md of the 2026-12-15 evidence folder, verbatim). */
  oneLine?: string;
}

/**
 * The twelve dimension scores, AS AMENDED 2026-12-15 (the current record). Anchors (riskGovernance STD_ANCHORS):
 * unsupported 0–2, weak 3–4, partial 5–6, supported 7–8, strongly_supported 9–10. Unknowns never score as favourable.
 * `rationale` is the review's "why", `limitingFact` its "what holds it back", `oneLine` its one-line reason — all
 * verbatim from wealthsmith-port/tools/vetting-2026-12-15-orca (rows_final.json, README.md). `previousScore` is August's.
 */
export const ORCA_DIMENSION_ASSESSMENTS: OrcaDimensionAssessment[] = [
  {
    dimensionId: "audit_security", weight: 15, score: 6, previousScore: 7, anchorBand: "partial", confidence: "medium",
    oneLine: "11 reports, 4 firms; but the Oct 15 binary is not verified, so audits cannot be tied to the running code, and three changes (Sep 2025 to Jan 2026) have no published review",
    limitingFact: "The program was upgraded on October 15, 2026 and has not been re-verified since. OtterSec’s verified-build registry lists it as not verified, and we could not match the code running today to any published version of the source. So the link between the audits and the running code is an inference from timing, not something we could prove. The reviews also have gaps: three changes made between September 2025 and January 2026 appear in no published report, including an upgrade of the underlying framework that touched more than 20 source files and a change that lets Orca set adaptive-fee constants. Every report since 2023 reviews individual changes rather than the whole program; the last whole-program audit was Neodyme’s in May 2022, and the last eight reports come from one firm. Two of the 2026 reports reviewed code in a private repository, which we could match to the public code only by title. Two minor findings were accepted without a fix.",
    rationale: "Orca has one of the deepest audit records we reviewed: 11 published reports from four independent firms (Kudelski, Neodyme, OtterSec and Sec3). The five newest, by Sec3 between January and September 2026, cover every program change merged into Orca’s public code after February 2026 and most of those from January. They found nothing above low severity, and the one low-severity finding was fixed. The source code is public, and Orca runs a bug bounty on Immunefi that pays up to $500,000.",
  },
  {
    dimensionId: "maturity", weight: 8, score: 7, previousScore: 7, anchorBand: "supported", confidence: "medium",
    oneLine: "About 4.5 years live; running binary is 2 months old; Orca–Loopscale merger reported Oct 2026",
    limitingFact: "The exact code running today is two months old: the program was upgraded on October 15, 2026, so that version has a short track record. In October 2026 Orca was reported to have merged with the lending protocol Loopscale into a new company, Formation, with new leadership; Orca’s code repository added new code owners “after the merger” in December. The team behind the program is therefore changing. During 2026 Orca also added new ways to add and move liquidity, which have had less time in production than the core functions.",
    rationale: "Orca has operated since 2021, and its Whirlpools pools have been live for about four and a half years. It remains one of the largest trading venues on Solana: as a snapshot on December 15, 2026, about $195M was deposited and about $170M traded per day.",
  },
  {
    dimensionId: "upgrade_admin_authority", weight: 15, score: 7, previousScore: 6, anchorBand: "supported", confidence: "medium",
    oneLine: "Proven Squads v4 vault: 5 approvals from 9 voters + 24 h lock; signers unknown, settings changed after the upgrade",
    limitingFact: "We do not know who holds the 12 keys. Orca’s source code labels the upgrade key as a multisig, but no Orca document gives the number of approvals, the signers or the waiting period. Membership has changed since the October upgrade: one of the signers who approved it is no longer a member, and the multisig’s settings were changed after it. In October 2026 Orca was also reported to have merged with Loopscale, so who controls the keys may have changed. Three further keys can propose and carry out transactions but cannot vote. Some smaller roles sit outside the multisig: a single ordinary key collects Orca’s share of trading fees, reward settings are controlled by an address we could not identify, and the public source code names a second, ordinary admin key that can create new configurations and switch one feature setting. By our reading of the public source code, none of these can reach users’ positions.",
    rationale: "We confirmed on chain how upgrades to Orca’s program are controlled. The upgrade key is the vault of a Squads multisig: a change needs 5 approvals from 9 voting members and then a 24-hour wait before it can take effect. No outside key can change these rules, and the multisig software itself can no longer be upgraded. The October 2026 upgrade followed this process: it had 5 approvals and was carried out about 37 hours after the last of them. The same vault controls the fee settings of Orca’s main configuration.",
  },
  {
    dimensionId: "manager_discretion", weight: 12, score: 7, previousScore: 7, anchorBand: "supported", confidence: "medium",
    oneLine: "No custody of positions; fee changes need the same multisig; caps read in source only",
    limitingFact: "Pool fees and Orca’s share of them, currently 13% of trading fees by default, are still set by the protocol, and a change affects what a position earns. We read the fee caps in the public source, not in the code running today, which is not a verified build. A January 2026 change added adaptive-fee constants that Orca can set, and we found no audit of it. We read only the main configuration; other configurations and the per-pool adaptive-fee settings were not read. The public source also lets a second, ordinary admin key switch one feature setting on a configuration.",
    rationale: "Orca cannot move, lend or seize a user’s liquidity position, and there is no extra layer that lends out idle liquidity. Changing fees on Orca’s main configuration needs the same 5 approvals and 24-hour wait as a program upgrade. The public source code also caps how high fees can be set.",
  },
  {
    dimensionId: "strategy_complexity", weight: 10, score: 6, previousScore: 6, anchorBand: "partial", confidence: "medium",
    oneLine: "One program, but concentrated liquidity needs active management",
    limitingFact: "Concentrated liquidity is complex in itself. Users choose a price range, a position can move out of range and stop earning, and returns depend on range management, fees earned and price movement. A position left alone may not perform as intended. The 2026 upgrades added more functions to the same program, including moving a position to a new range and opening a one-sided position.",
    rationale: "Orca’s design is comparatively contained: one open-source Whirlpools program rather than a large set of interacting programs.",
  },
  {
    dimensionId: "composability_dependency", weight: 8, score: 7, previousScore: 7, anchorBand: "supported", confidence: "medium",
    oneLine: "Funds touch only Whirlpools and the token program",
    limitingFact: "Jupiter and other aggregators bring most of the trading that earns fees for a position, although they never hold liquidity providers’ funds.",
    rationale: "A position’s funds depend only on Orca’s Whirlpools program and Solana’s standard token program. There is no outside lending protocol or separate vault layer holding the funds.",
  },
  {
    dimensionId: "oracle_risk", weight: 8, score: 7, previousScore: 7, anchorBand: "supported", confidence: "medium",
    oneLine: "No outside price feed; pool price can be pushed briefly",
    limitingFact: "Like any trading pool, the price can be pushed briefly by large trades, imbalances or transaction ordering. This comes with the model and is not a price-feed failure.",
    rationale: "Orca does not use an outside price feed. The pool itself sets the trading price, so there is no external feed that can go stale or be faked.",
  },
  {
    dimensionId: "liquidity_withdrawal", weight: 12, score: 8, previousScore: 8, anchorBand: "supported", confidence: "medium",
    oneLine: "Direct exit, no queue; our own exit on the new binary not yet observed",
    limitingFact: "A withdrawal returns whatever the position holds at that moment, at the pool’s current ratio, so the value and mix of tokens can differ from what was deposited. One of the 2026 audits noted that collecting rewards paid in wrapped SOL can be temporarily blocked, and Orca accepted this without a fix. By the public source code a position can be closed only after its rewards are collected, so this could delay closing a position, though not removing the liquidity from it. We have not yet seen one of our own withdrawals go through on the program as upgraded in October 2026.",
    rationale: "Orca has one of the cleanest exits we reviewed. A user withdraws their own position directly, with no waiting period, no queue, no operator approval and no dependence on an outside lending market. Because any program change needs a 24-hour wait, the exit rules cannot be changed without notice.",
  },
  {
    dimensionId: "asset_stablecoin_risk", weight: 5, score: 5, previousScore: 5, anchorBand: "partial", confidence: "high",
    oneLine: "Impermanent loss by design",
    limitingFact: "Concentrated liquidity carries impermanent loss by design. When the two prices move apart, the position can end up worth less than simply holding the two tokens, and a narrower price range makes that effect larger.",
    rationale: "What each position holds is transparent: the two tokens of the chosen trading pair.",
  },
  {
    dimensionId: "withdrawal_fee_transparency", weight: 3, score: 7, previousScore: 7, anchorBand: "supported", confidence: "medium",
    oneLine: "Fees on chain; changed only by the proven vault; differ per pool",
    limitingFact: "Fees differ from pool to pool, and some pools use fees that adapt to market conditions, so there is no single fee that applies to every Orca position.",
    rationale: "Pool fees and Orca’s share of them are recorded on chain and shown in Orca’s app and documentation. We found no contradiction between what is disclosed and what is deployed. We also confirmed who can change them: the same multisig that controls upgrades, with 5 approvals and a 24-hour wait.",
  },
  {
    dimensionId: "operational_dependency_risk", weight: 2, score: 6, previousScore: 6, anchorBand: "partial", confidence: "medium",
    oneLine: "Data read on chain with slot/time; our readers not yet checked against the Oct 15 program",
    limitingFact: "The program changed on October 15, 2026, and we have not yet checked our own readers and the software-kit version we use against the new version. Newer account layouts that our readers do not recognise are reported as unavailable instead of being guessed.",
    rationale: "The data we need can be read directly from the chain: pool and position accounts carry their own state, each read comes with a slot and time, and both the program and Orca’s software kit are open source. We do not depend on an Orca server to know what a position holds.",
  },
  {
    dimensionId: "incident_history", weight: 2, score: 5, previousScore: 5, anchorBand: "partial", confidence: "low",
    oneLine: "No exploit found; April 2026 Vercel credential exposure (press-reported, no fund loss)",
    limitingFact: "In April 2026, according to press reports, credentials Orca used with its website host Vercel may have been exposed in a security incident at Vercel. Orca is reported to have replaced them and said the protocol and user funds were not affected; we have not read Orca’s own statement. Our review is a search of public sources, not a formal incident report, so we do not treat finding nothing as proof of a clean record.",
    rationale: "We found no exploit of Orca’s Whirlpools program and no loss of user funds in more than four years of operation. Orca does not appear in DefiLlama’s list of hacks.",
  },
];

/**
 * THE 2026-08-11 SCORES AND TEXTS, kept as written (superseded by the 2026-12-15 amendment above; not displayed).
 * Same total, 6.71: audit_security was 7 and upgrade_admin_authority was 6.
 */
export const ORCA_DIMENSION_ASSESSMENTS_2026_08_11: OrcaDimensionAssessment[] = [
  {
    dimensionId: "audit_security", weight: 15, score: 7, anchorBand: "supported", confidence: "high",
    limitingFact: "The most recent audit (Sec3, Aug 2025) predates the deployed commit (~Feb 2026); the delta is inspectable in the open repo but was not independently audited.",
    rationale: "The strongest audit posture of any protocol assessed: six audits across four firms with a recent cadence, an open-source program, and — uniquely — an ACTIVE verified build: the OtterSec registry ties the deployed bytes to commit e5f089b with matching hashes. The deployed program is exactly what the public repo says it is. `supported`.",
  },
  {
    dimensionId: "maturity", weight: 8, score: 7, anchorBand: "supported", confidence: "medium",
    limitingFact: "TVL ($239M) sits below bull-market peaks, and the deployed binary is ~6 months old.",
    rationale: "Whirlpools has run for ~4.5 years (Orca since 2021) and remains a top-tier venue by volume ($116.5M/day at the cutoff) with no adverse operational trend. `supported`.",
  },
  {
    dimensionId: "upgrade_admin_authority", weight: 15, score: 6, anchorBand: "partial", confidence: "medium",
    limitingFact: "The upgrade authority has no documented control model (no multisig attestation found in Orca's docs) — the program is upgradeable by an unattested key.",
    rationale: "Behavioral evidence is favorable: the binary has been stable ~6 months, and the verified-build discipline means any upgrade is publicly relatable to source. LP positions are user-owned, bounding the blast radius. But the attestation gap on a w15 dimension is real. Top of `partial`.",
  },
  {
    dimensionId: "manager_discretion", weight: 12, score: 7, anchorBand: "supported", confidence: "medium",
    limitingFact: "Pool and fee parameters are protocol-set; a future parameter change could alter LP economics (within the program's constraints).",
    rationale: "LP positions are self-custodied — no operator can move, lend, or seize them, and there is NO rehypothecation layer (unlike Meteora's vault routing). Discretion is limited to pool parameters. `supported`.",
  },
  {
    dimensionId: "strategy_complexity", weight: 10, score: 6, anchorBand: "partial", confidence: "medium",
    limitingFact: "Concentrated liquidity is intrinsically complex: tick math, range management, and fee dynamics — and positions REQUIRE active management to perform as intended.",
    rationale: "A single open-source program (far simpler than Meteora's ten-program family), but the CLMM model itself is among the most intricate DeFi primitives, and passive holders can end up out-of-range. `partial`.",
  },
  {
    dimensionId: "composability_dependency", weight: 8, score: 7, anchorBand: "supported", confidence: "medium",
    limitingFact: "Aggregator routing (Jupiter) dominates real-world usage, though it is not in the custody path.",
    rationale: "Self-contained: LP principal touches only the Whirlpools program and SPL Token — no external lending, no vault layer, no third-party program in the custody path. `supported`.",
  },
  {
    dimensionId: "oracle_risk", weight: 8, score: 7, anchorBand: "supported", confidence: "medium",
    limitingFact: "AMM pricing is manipulable within a block (sandwiching, imbalance) — inherent to the model.",
    rationale: "No external price oracle in the custody path — pool state is the price; nothing to go stale or be spoofed. `supported`.",
  },
  {
    dimensionId: "liquidity_withdrawal", weight: 12, score: 8, anchorBand: "supported", confidence: "high",
    limitingFact: "Withdrawal returns the CURRENT composition of the position (both assets at pool ratio) — instant, but not at a guaranteed value.",
    rationale: "The cleanest exit of any product assessed: an LP withdraws their own position instantly and permissionlessly — no epoch gate, no NAV queue, no operator freeze, no vault-lent slice, no market-depth dependence. Top of `supported`.",
  },
  {
    dimensionId: "asset_stablecoin_risk", weight: 5, score: 5, anchorBand: "partial", confidence: "high",
    limitingFact: "Impermanent loss is intrinsic: the position's value diverges from holding its assets whenever prices move — amplified in concentrated ranges.",
    rationale: "The position holds two assets plus a divergence term, and concentration AMPLIFIES divergence relative to constant-product LPs. Structural to the product class — `partial`, as for Meteora.",
  },
  {
    dimensionId: "withdrawal_fee_transparency", weight: 3, score: 7, anchorBand: "supported", confidence: "medium",
    limitingFact: "Fees are per-pool parameters — accurate and on-chain, but there is no single protocol-wide number.",
    rationale: "Pool fees and the protocol's take are on-chain parameters surfaced in the app and docs; no contradiction between disclosure and deployment was found. `supported`.",
  },
  {
    dimensionId: "operational_dependency_risk", weight: 2, score: 6, anchorBand: "partial", confidence: "medium",
    limitingFact: "Operational practices (key custody, deployment process) are undocumented, even though the on-chain protocol runs permissionlessly.",
    rationale: "A stable, long-running team with no adverse events on record and verified-build discipline — the strongest ops posture of the LP protocols — held at `partial` only by the absence of documentation.",
  },
  {
    dimensionId: "incident_history", weight: 2, score: 5, anchorBand: "partial", confidence: "low",
    limitingFact: "Point-in-time search result, not a sourced incident review.",
    rationale: "Public searches surface NO exploit, loss event, or litigation across 4+ years — secondary sources describe it as the strongest security record among major Solana DEXs. Same standard as the peers: absence of found evidence is not a verified clean record. `partial`.",
  },
];

/* ------------------------------------------------------------------ *
 * Aggregate — same computation semantics as the other v1 assessments.
 * ------------------------------------------------------------------ */
export const ORCA_AGGREGATE_COMPUTATION_VERSION = "riskGovernance.aggregateRiskScore@v1" as const;

export function computeOrcaAggregate(items: OrcaDimensionAssessment[] = ORCA_DIMENSION_ASSESSMENTS) {
  const totalWeight = items.reduce((s, d) => s + d.weight, 0);
  const weightedPoints = items.reduce((s, d) => s + d.score * d.weight, 0);
  return { totalWeight, weightedPoints, aggregate: Math.round((weightedPoints / totalWeight) * 100) / 100 };
}

export const ORCA_AGGREGATE_RESULT = computeOrcaAggregate();
/** The 2026-08-11 scores through the same computation: also 671 → 6.71. */
export const ORCA_AGGREGATE_RESULT_2026_08_11 = computeOrcaAggregate(ORCA_DIMENSION_ASSESSMENTS_2026_08_11);

/* AMENDED 2026-12-15: the numbers are unchanged (671 → 6.71, not passed); the blocker result and the interpretation
 * are the re-review's. August's are kept as `mandatoryBlockerResult20260811` and `interpretation20260811`. */
export const ORCA_ASSESSMENT_OUTCOME = {
  computationVersion: ORCA_AGGREGATE_COMPUTATION_VERSION,
  /** "the audited version cannot be related to the deployed bytecode" is arguable after the upgrade; recorded as not
   *  applied by the mSOL / Meteora / Raydium precedent, the gap priced as audit 6. Awaits the owner's confirmation. */
  mandatoryBlockerResult: "not_applied_by_precedent" as const,
  mandatoryBlockerResult20260811: "none_present" as const,
  weightedPoints: 671,
  totalWeight: 100,
  aggregate: 6.71,
  arithmetic: "6×15 + 7×8 + 7×15 + 7×12 + 6×10 + 7×8 + 7×8 + 8×12 + 5×5 + 7×3 + 6×2 + 5×2 = 671 → 6.71",
  minimumThreshold: 7,
  meetsMinimum: false,
  result: "not_passed" as const,
  previousAggregate: 6.71,
  proposedAggregate: 6.86,
  scoresAdjustedAfterSeeingAggregate: false,
  /** All not passed. The highest defensible combination today is 6.86. */
  sensitivities: { audit7: 6.86, audit7admin8: 7.01, audit8admin7: 7.01, liquidity7: 6.59, audit5: 6.56, maturity6: 6.63 },
  interpretation:
    "6.71 against a pass mark of 7, the same total as August with a different composition. The upgrade key is now " +
    "proven on chain to be a Squads v4 multisig vault (5 approvals from 9 voters, then a 24-hour wait): admin 6 → 7. " +
    "The program was upgraded on 2026-10-15 and has not been re-verified, so the audit record (11 reports, four firms) " +
    "can no longer be tied to the running code: audit 7 → 6. What else holds it under the pass mark is the product " +
    "class itself: impermanent loss (5 × w5) and concentrated-liquidity complexity (6 × w10). The margin is thin " +
    "(a re-verified build gives 6.86), so the standing rule that liquidity-pool products pass only by a rubric-policy " +
    "amendment is what holds the result, not the number alone.",
  interpretation20260811:
    "6.71 against a floor of 7 — Orca does NOT meet the internal suitability minimum, but the composition " +
    "matters: this is the strongest possible showing for a liquidity-pool product under this rubric. The code " +
    "story is best-in-class (active verified build, six audits, zero exploits found, self-custodied instant " +
    "exits). What holds it under the floor is the product class itself — impermanent loss (5 × w5) and CLMM " +
    "complexity (6 × w10) are design properties, plus one closable gap: the unattested upgrade authority " +
    "(6 × w15). Compare: Meteora 5.83 (same class, weaker on every operator dimension). The floor exists to " +
    "protect a buffer-first product; an AMM position that can lose value against simply holding is not a " +
    "principal-preserving destination, however well built. A human reviewer may accept, reject, or override " +
    "with a recorded rationale.",
} as const;

/**
 * Sensitivity: a documented + proven upgrade-authority multisig moves admin to 7
 * (+0.15 → 6.86) — still below the floor. The remaining distance is structural (impermanent
 * loss, CLMM complexity): it re-scores only if the product class changes, which is to say it
 * does not. Orca clears the floor only if the rubric someday weighs LP products on a
 * different basis — a policy question, not an evidence question.
 *
 * AMENDED 2026-12-15: that step happened (admin 6 → 7) while the verified build lapsed (audit 7 → 6), so the total is
 * still 6.71. Today's sensitivities are in ORCA_ASSESSMENT_OUTCOME.sensitivities; the nearest is a re-verified build
 * (audit 7 → 6.86), still below the pass mark.
 */
export const ORCA_SENSITIVITY_NOTE = "best_in_class_lp_still_structurally_below_floor" as const;

/**
 * HUMAN REVIEW DECISION (recorded, 2026-08-11). The authorized human product owner
 * (ws_product_owner) reviewed the assessment in conversation and ACCEPTED it as-is:
 * Orca's liquidity pools are recorded as NOT PASSED at 6.71, with zero overrides.
 * The decision affirms the floor's intent: an AMM position that can lose value against
 * simply holding is not a principal-preserving destination, however well built. If LP
 * products are ever to pass, the path is an explicit rubric-policy amendment — not a
 * one-off override.
 *
 * AMENDED 2026-12-15: this is the AUGUST decision, kept as recorded. Its first reopen condition ("a documented / proven
 * upgrade-authority multisig") was met and its "only active verified build" no longer holds; the current decision is
 * ORCA_ASSESSMENT_AMENDMENT_2026_12_15 below.
 */
export const ORCA_HUMAN_REVIEW_DECISION = {
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-08-11",
  decision: "accepted_automated_assessment" as const,
  outcome: "not_passed" as const,
  overridesApplied: 0,
  mainReason:
    "Below the floor (6.71 vs 7) for structural reasons: liquidity-pool positions carry impermanent loss by " +
    "design — amplified by concentrated ranges — and the upgrade authority has no documented control model. " +
    "The code itself is best-in-class: the only active verified build assessed, six audits, and no exploit " +
    "found in over four years.",
  reopenOn: [
    "a documented / proven upgrade-authority multisig",
    "an audit covering the deployed commit",
    "a rubric-policy amendment changing how LP products are weighed (product-owner decision)",
  ],
} as const;

/**
 * THE AMENDMENT'S DECISION (recorded, 2026-12-15). The product owner approved the re-review as written: the score
 * (6.71, not passed; audit_security 6, upgrade_admin_authority 7), the Vetting reason and the exit card's Safety review
 * tooltip. The wording is APPROVED, not "for review". This approves no product and enables no transaction.
 */
export const ORCA_ASSESSMENT_AMENDMENT_2026_12_15 = {
  amendmentId: ORCA_RUBRIC_V1_AMENDMENT_ID,
  amends: ORCA_RUBRIC_V1_ASSESSMENT_ID,
  decidedByRole: "ws_product_owner" as const,
  decidedAt: "2026-12-15",
  decision: "approved_amendment_as_written" as const,
  approvedScope: ["score", "result_reason", "tooltip"] as const,
  outcome: "not_passed" as const,
  overridesApplied: 0,
  wordingApproved: true,
  vettedOn: "Dec 15, 2026",
  evidence: "wealthsmith-port/tools/vetting-2026-12-15-orca/rows_final.json",
  changedParts: {
    audit_security: { from: 7, to: 6 },
    upgrade_admin_authority: { from: 6, to: 7 },
  },
  /** Recorded by precedent. CONFIRMED by the owner 2026-12-17: asked on JUP staking, told his answer settles Orca too, he
   * chose to show the score (jupStakingRubricV1Assessment). Was `confirmedByOwner: false`. */
  blockerReading: {
    blocker: "the audited version cannot be related to the deployed bytecode",
    applied: false,
    precedent: ["mSOL", "Meteora", "Raydium"] as const,
    confirmedByOwner: true,
  },
  /** rows_final.json → ownerDecisions that the 2026-12-15 approval does not settle. None changes the result. */
  stillOpenWithOwner: [
    "confirm the standing rule that liquidity-pool products pass only by a rubric-policy amendment",
    "merger: maturity stays 7 with the merger named, or 6 (total 6.63)",
    "audit gap: audit stays 6, or 5 for the unreviewed changes of Sep 2025 to Jan 2026 (total 6.56)",
    "the ~2026-12-22 withdraw test on the upgraded program (a block moves liquidity_withdrawal to 7, total 6.59)",
    "optional: build Orca's public source and compare with the deployed hash (a match returns audit to 7, total 6.86)",
  ],
  reopenOn: [
    "a verified build of the deployed program, or our own hash match (audit_security 6 → 7, total 6.86)",
    "an audit covering the deployed commit",
    "a rubric-policy amendment changing how LP products are weighed (product-owner decision)",
  ],
} as const;

/* AMENDED 2026-12-15. August's four limitations were: the unreviewed delta between the Aug 2025 audit and the Feb 2026
 * commit; no pool's fee configuration decoded; "the upgrade-authority control model is unattested" (now proven); and the
 * incident history being a point-in-time search. */
export const ORCA_ASSESSMENT_LIMITATIONS = [
  "What source the deployed bytes were built from is not verified by Orca, OtterSec or us; the link from the audits to the running code is an inference from timing.",
  "Who holds the 12 multisig keys is unknown, especially after the reported October 2026 merger; the settings change in transaction 104 was not decoded.",
  "The merger is known from press summaries and two repository commits; Orca's own announcement was not read.",
  "#1061, #1142 and #1187 have no published review; the January 2026 reports cover private-repository commits matched to public code by title only.",
  "Only the main WhirlpoolsConfig was read; fee caps, the close-position rule and the admin-key checks were read in the public source, not in the deployed bytes.",
  "Who holds the protocol-fee collection key, the reward authority and the second admin key named in the source is unknown.",
  "Our own withdrawal on the 2026-10-15 binary is not yet observed (test about 2026-12-22), and our decoders and SDK version are not yet checked against it.",
  "No specific pool's fee configuration was decoded.",
  "Incident history is a point-in-time search of public sources; Orca's own April 2026 statement on the Vercel incident was not read.",
] as const;

/* AMENDED 2026-12-15. August's second trigger, "a documented / proven upgrade-authority multisig (reopens
 * upgrade_admin_authority)", was met by this re-review; its first, a program upgrade, is what caused it. */
export const ORCA_ASSESSMENT_INVALIDATION_TRIGGERS = [
  "Whirlpools program upgrade (deploy slot changes from 457,152,296)",
  "a verified build of the deployed program, or our own hash match (reopens audit_security toward 7)",
  "an audit covering the deployed commit, or a published review of #1061 / #1142 / #1187",
  "a change of the multisig's threshold, voters or time lock, or its signers becoming known (reopens upgrade_admin_authority)",
  "the real withdraw test on the upgraded program showing a block (liquidity_withdrawal 8 → 7)",
  "Orca's or Formation's own statement on the merger changing who controls the keys or maintains the program",
  "a material incident, exploit, or loss event",
  "a rubric-policy change to how LP products are weighed (product-owner decision)",
] as const;
