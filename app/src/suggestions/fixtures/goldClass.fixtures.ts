/**
 * Gold as its own asset class (gold stage 1) — wallet/goldClass.ts.
 *
 * TWO HALVES.
 *   SINCE 2026-12-30 THE SWITCH IS ON (GOLD_TURN_ON_RECORD: "got it. turn on for everyone. I'll test one more time on real
 *   website"). Every switch-off check below still runs, inside `withGoldClass(false, …)`: that is the state the app goes
 *   back to if the switch is turned off again. "today" in the older lines means the day they were written.
 *   SWITCH OFF (GOLD_CLASS_ENABLED = false, until 2026-12-30): a wallet holding PAXG reads exactly as before — an unnamed
 *   token with Jupiter's verified listing, on the crypto side. GC-1..GC-5.
 *   A row that ARRIVES already stamped (a server snapshot) on a build whose switch is off is not gold either;
 *   the stamp alone only keeps it out of Trim and cleanup. GC-23.
 *   SWITCH ON (only ever through `withGoldClass(true, …)`, here and on the internal testing page): the exact
 *   approved mint is named, priced, its own class; it changes no Rebalance, Trim, cleanup, buffer or plan
 *   result — every card equals the same wallet's without the gold. GC-6 onward.
 *   THE OWNER'S ANSWERS OF 2026-12-23 (questions 1, 4, 5, 6, 7): GC-22 (the record), GC-26 (never burned, switch on
 *   or off — the one change with the switch off), GC-27 (no price stops only the total), GC-28 (Trim's base),
 *   GC-29 (the Dashboard's three bars).
 *
 *   THE RWA TARGET (owner, 2026-12-23, later the same day: "B"). GC-10..GC-14, GC-25 and GC-28 state what holds for a user
 *   with NO RWA TARGET (never switched gold on, a table cell of 0, switched off) — every wallet in this file is one, so
 *   they stand unedited. For a user WITH an RWA target his decisions reverse them; that second set is rwaTarget.fixtures.ts.
 *
 * The PAXG row is built by the wallet read's own steps (toTokenPosition → applyPrice → the Token-2022
 * assessment → listings). The mint facts are the recorded real mint's (token2022PaxosLayout.fixtures.ts).
 * The price ($3,600) is a round fixture figure, not a quote. No real wallet address is in this file.
 */
import { readFileSync } from "node:fs";
import * as spl from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { PAXG_MINT_ACCOUNT_BASE64 } from "./token2022PaxosLayout.fixtures";
import {
  APPROVED_GOLD_MINT, APPROVED_GOLD_TOKEN, GOLD_CLASS_DECISION, GOLD_CLASS_DECISION_VALIDATION, GOLD_CLASS_ENABLED, GOLD_CLASS_FOLLOW_UP_WORDS, GOLD_TURN_ON_RECORD, turnOnAccountsFor, turnOnIsRecorded, validateGoldTurnOnRecord,
  allocationBaseUsd, carriesGoldStamp, dashboardCurrentBars, deriveGoldValue, userSwitchedGoldOn, isGoldClassEnabled, isGoldPosition, isUnpricedGold, validateGoldClassDecision, withGoldClass, withoutUnpricedGold,
  GOLD_COUNT_RECORD, PAXG_SALE_AS_TODAY_RECORD,
} from "../../wallet/goldClass";
import { lookupMint, TOKEN_REGISTRY, type WalletPosition } from "../../wallet/walletPosition";
import { applyPrice, toTokenPosition } from "../../wallet/portfolioPositionDerivation";
import * as T22 from "../../wallet/token2022PositionAssessment";
import { attachTokenListings, listingCandidates, sanitizeTokenListing, type TokenListing } from "../../wallet/tokenListings";
import { isLeftOutToken, splitCountedPositions } from "../../wallet/verifiedTokenIdentity";
import { computeSafetyBufferCoverage } from "../../wallet/safetyBufferCoverage";
import { membersText } from "../../components/DonutAllocationChart";
import { deriveAssetAllocation, GOLD_COLOR } from "../../wallet/assetAllocation";
import { deriveStableValue, deriveValueBreakdown } from "../../wallet/walletSummary";
import { deriveRebalanceAssessment } from "../rebalanceAssessment";
import type { CanonicalTargetAllocation } from "../canonicalTargetAllocation";
import { deriveTrimAssessment } from "../trimAssessment";
import { SELL_LEFT_OUT_SUGGESTION_ID, buildLeftOutCleanupRail, burnReviewForToken, isBurnCandidate, isCleanupCandidate, leftOutDrawerAction, withLeftOutCleanup } from "../../tokenCleanup/leftOutCleanupRail";
import { dispositionFromQuote, leftOutSaleLeg } from "../../tokenCleanup/leftOutDispositions";
import { demoAssessment } from "../swapQuote/demoSwapQuote";
import { isProtectedFromBurn } from "../tokenCleanup/tokenCleanupBuilder";
import { assessTokenCheck, tokenCheckSubject } from "../tokenCheck/tokenCheckRules";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { ALLOCATION_LABEL_GOLD, DCA_GOLD_SKIPPED_RWA_OFF_INFO, DCA_GOLD_UNAVAILABLE_REASON, GOLD_SALE_NO_QUOTE_REASON } from "../../state/approvedCopy";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
/** A different, made-up mint that calls itself PAXG (44 base58 characters; not a real token). */
const LOOKALIKE_MINT = "PAXGLookALike1111111111111111111111111111111";
/** A made-up mint nobody lists (44 base58 characters; not a real token): the control that IS still offered for Burn. */
const UNLISTED_MINT = "UnListedToken1111111111111111111111111111111";
const PRICE = 3600;
const PAXG_LISTING: TokenListing = { symbol: "PAXG", name: "PAX Gold", iconUrl: null, meme: false, stable: false, source: "jupiter_verified" };

const sol = (usd: number): WalletPosition => ({ id: "native-sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" });
const usdc = (usd: number): WalletPosition => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC_MINT, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" });
const bonk = (usd: number): WalletPosition => ({ id: "bonk", source: "wallet", type: "token", symbol: "BONK", name: "Bonk", mint: BONK_MINT, amount: String(Math.round(usd * 1e5 * 1e5)), uiAmount: usd * 1e5, decimals: 5, priceUsd: 0.00001, valueUsd: usd, detection: "direct_wallet_balance" });

/** One token account → the row the wallet read builds, under the given switch value. `priced: false` = no price arrived. */
function tokenRow(on: boolean, mint: string, tokens: number, listing: TokenListing | null, priced = true): WalletPosition {
  return withGoldClass(on, () => {
    const raw = String(Math.round(tokens * 1e6));
    let p = toTokenPosition({ pubkey: `acct-${mint.slice(0, 4)}`, account: { data: { parsed: { info: { mint, tokenAmount: { amount: raw, decimals: 6, uiAmount: tokens } } } } } } as never) as WalletPosition;
    if (priced) p = applyPrice(p, new Map([[mint, { priceUsd: PRICE }]]));
    // The recorded PAXG mint's facts after the reader fix: eight extensions, no hook program, fee 0.
    const mintFacts = { mint, mintOwnerProgram: T22.TOKEN_2022_PROGRAM_ID, mintExtensionTypes: [3, 12, 1, 4, 16, 14, 18, 19], nonTransferable: false, paused: undefined, hasTransferHook: false, hasConfidentialMint: true, transferFee: { currentBps: 0, currentMaxFeeRaw: "0" }, fresh: true, sourceSlot: 1 };
    const r = T22.assessToken2022Position([{ address: "acct", mint, owner: "owner", ownerProgram: T22.TOKEN_2022_PROGRAM_ID, amountRaw: raw, accountState: 1, accountExtensionTypes: [7, 2, 15], withheldRaw: "0", fresh: true, sourceSlot: 1 }], mintFacts as never);
    p = T22.applyToken2022Assessment(p, r, 6, priced ? PRICE : null as never, true);
    return listing ? attachTokenListings([p], new Map([[mint, listing]]))[0] : p;
  });
}
const paxg = (on: boolean, tokens: number, priced = true): WalletPosition => tokenRow(on, APPROVED_GOLD_MINT, tokens, PAXG_LISTING, priced);

/** The same rows for the RWA-target fixtures (rwaTarget.fixtures.ts) — one way of building a PAXG row, not two. */
export const GOLD_FIXTURE_ROWS = { NOW, PRICE, sol, usdc, bonk, paxg } as const;

/** The whole engine on one wallet, under the given switch value: the cards as the rail would show them. */
function cards(on: boolean, positions: WalletPosition[]): string {
  return withGoldClass(on, () => {
    const counted = splitCountedPositions(positions).counted;
    const r = deriveRailSuggestions({ positions: counted, pricedAsOf: NOW, goal: DEMO_GOAL, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW });
    return JSON.stringify({ cards: r.cards, review: r.reviewDetailsById, plan: r.contributionReviewById });
  });
}
const cardLines = (json: string): string[] => (JSON.parse(json).cards as Array<{ type?: string; title?: string; description?: string }>).map((c) => `${c.type}|${c.title ?? ""}|${c.description ?? ""}`);

const TARGET = { targetStablePct: 44, targetCryptoPct: 56, targetStableUsd: null, targetCryptoUsd: null, targetConfidence: "full", marketExcluded: false, marketExclusionReason: null, marketAdjustmentVsProfileOnlyPct: 0, methodologyVersion: "fixture", policyVersion: "fixture", rebalanceTargetEligible: true, dcaTargetEligible: true, onTrackTargetEligible: true } as unknown as CanonicalTargetAllocation;
const rebalance = (positions: WalletPosition[]) => deriveRebalanceAssessment({ positions: splitCountedPositions(positions).counted, targetAllocation: TARGET, requiredBufferUsd: 0, generatedAt: NOW });

const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };

export function runGoldClassFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, fn: () => boolean | string) => {
    try { const r = fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  // ---------------- SWITCH OFF: until 2026-12-30, and again whenever it is switched back off (each check forces it off) ----------------
  add("GC-1: the switch is ON (owner, 2026-12-30: \"got it. turn on for everyone. I'll test one more time on real website\"), either state can be forced for a check, and the scoped test value never leaks (restored after a throw too)", () => {
    const seen: { inside: boolean | null } = { inside: null };
    try { withGoldClass(false, () => { seen.inside = isGoldClassEnabled(); throw new Error("x"); }); } catch { /* expected */ }
    const afterThrow = isGoldClassEnabled();
    const nested = withGoldClass(false, () => withGoldClass(true, () => isGoldClassEnabled()) === true && isGoldClassEnabled() === false)
      && withGoldClass(true, () => withGoldClass(false, () => isGoldClassEnabled()) === false && isGoldClassEnabled() === true);
    const r = GOLD_TURN_ON_RECORD, v = validateGoldTurnOnRecord();
    return (GOLD_CLASS_ENABLED === true && isGoldClassEnabled() === true && seen.inside === false && afterThrow === true && nested === true
      && v.valid && turnOnIsRecorded() && r.ownerWords === "got it. turn on for everyone. I'll test one more time on real website" && r.decidedAt === "2026-12-30" && r.decidedByRole === "ws_product_owner"
      && r.switchedOn.length === 3 && r.accountsFor.length === 5 && r.accountsFor.map((a) => a.lines.length).join() === "3,2,3,1,1"
      // An older record's list is accepted only line by line: a missing, extra or unknown line still refuses the switch.
      && turnOnAccountsFor("gold_buy_sell_v1", ["One real purchase and one real sale, signed on his Ledger."]) === true
      && turnOnAccountsFor("gold_buy_sell_v1", ["One real purchase and one real sale, signed on his Ledger.", "Anything else."]) === false
      && turnOnAccountsFor("gold_buy_sell_v1", ["Something the owner was never asked."]) === false && turnOnAccountsFor("no_such_record", ["x"]) === false) || v.errors.join("; ") || "unexpected result";
  });
  add("GC-1b: THE REAL TEST AND THE WAY BACK, AS RECORDED (2026-12-30, later; the signing device answered 2026-12-31) \u2014 the line \"One real purchase and one real sale, signed on his Ledger.\" is not plainly settled: it rests on the owner's own words after the real-wallet test (\"buying worked\", \"selling worked as well\", \"I'm done all fine\"), run locally and not on the real website; the signing device, NOT STATED that day, is the Ledger by the owner's answer of 2026-12-31 (\"6. yes.\") to the question as it was put, and only the owner's own test on the real website stays on the list for the owner to confirm. SWITCHING BACK OFF: three brakes in order (the purchase's server setting, the sale's server setting, the three constants), the sentences they lead to are the approved ones, the full one lists the 13 checks and 5 backend tests to turn back first, and the sentence that would then be untrue has no approved alternative", () => {
    const r = GOLD_TURN_ON_RECORD, v = validateGoldTurnOnRecord(), line = r.accountsFor[4].lines[0], t = r.realWalletTest, off = r.switchingBackOff;
    if (!v.valid) return v.errors.join("; ");
    if (line.now !== "settled_in_the_owners_words_signing_device_confirmed" || /reported to the preparer as passed/.test(line.by) || !line.by.includes("\"buying worked\"") || !line.by.includes("\"selling worked as well\"") || !line.by.includes("\"I'm done all fine\"") || !line.by.includes("was not stated that day") || !line.by.includes("Asked on 2026-12-31 whether the local purchase and sale were signed on the Ledger, the owner answered \"6. yes.\"")) return `the line: ${JSON.stringify(line)}`;
    const d = t.signingDeviceAnswer;
    if (t.signingDevice !== "ledger" || d.ownerWords !== "6. yes." || d.answeredAt !== "2026-12-31" || d.asked !== "Your test. Was the local purchase and sale signed on the Ledger? The record currently says 'device not stated'.") return `the signing device: ${JSON.stringify([t.signingDevice, d])}`;
    if (t.ownerWords.join("|") !== "buying worked|selling worked as well|I'm done all fine" || t.date !== "2026-12-30" || !t.whatWasDone.includes("0.020336 PAXG") || !t.whatWasDone.includes("about $73") || !t.whatWasDone.includes("0 PAXG afterwards") || !t.where.includes("localhost")) return `the test: ${JSON.stringify(t)}`;
    if (r.forTheOwnerToConfirm.length !== 1 || r.forTheOwnerToConfirm[0] !== "The owner's own test on the real website (\"I'll test one more time on real website\"): its result is not recorded here.") return "what is left for the owner";
    const [buy, sell, full] = off.brakes;
    return (off.brakes.length === 3 && buy.how.includes("GOLD_DCA_EXECUTION_ENABLED") && buy.effect.includes("422 pair_not_approved") && buy.effect.includes("goldPurchaseRefused") && DCA_GOLD_UNAVAILABLE_REASON === "PAXG can\u2019t be bought right now."
      && sell.how.includes("GOLD_SALE_EXECUTION_ENABLED") && sell.effect.includes(GOLD_SALE_NO_QUOTE_REASON) && sell.effect.includes("NO exit")
      && r.switchedOn.every((c) => full.how.includes("three constants") && c.endsWith("_ENABLED")) && full.effect.includes("Skipped")
      && off.revertFirst.designSystemFixtures.join() === "GC-1,GC-21,OB-2,OB-14,GO-4,GO-5,RT-1,RT-36,RS-11,RS-17,SL-4,RP-20,GT-54" && off.revertFirst.backendTests.join() === "paxgSaleAsToday,allocationRwa,goldSellBlocked,goldQuoteSwitchesUnset,priceMissDiscover"
      && off.untrueSentenceAfterBrake3.sentence === DCA_GOLD_SKIPPED_RWA_OFF_INFO && off.untrueSentenceAfterBrake3.approvedAlternative === null) || JSON.stringify(off);
  });
  add("GC-1c: THE OWNER'S TWO OTHER ANSWERS OF 2026-12-31, AS RECORDED \u2014 holders of PAXG who were never asked the Method question: \"1. no need to change anything.\", so never asked is treated as Crypto Only, as built (a stored answer of null or nothing is not on; only true is), and nothing changed; the legal note: \"5. no need for now\", no behaviour. Each is kept with what the owner had been told, word for word", () => {
    const r = GOLD_TURN_ON_RECORD, v = validateGoldTurnOnRecord(), a = r.answersOf20261231, never = a.neverAskedTheMethodQuestion, legal = a.legal;
    if (!v.valid) return v.errors.join("; ");
    if (a.answeredAt !== "2026-12-31" || a.decidedByRole !== "ws_product_owner" || a.authoredByAutomatedAgent !== false) return `whose and when: ${JSON.stringify([a.answeredAt, a.decidedByRole])}`;
    if (never.ownerWords !== "1. no need to change anything." || never.neverAskedIsTreatedAs !== "crypto_only" || never.behaviourChanged !== false
      || never.toldToOwner !== "People who already hold PAXG and were never asked the Method question. As built, from the deploy on they get 'Swap all your PAXG to USDC' (Top Pick for larger holdings), and Smith AI says the same. Your words were 'if rwa is off, let's tell user to sell his paxg'; treating 'never asked' as 'off' was the builder's reading. I recommend showing no sale card until they have chosen a Method once.") return `never asked: ${JSON.stringify(never)}`;
    if (legal.ownerWords !== "5. no need for now" || legal.behaviourChanged !== false || legal.toldToOwner !== "Nothing in the app restricts RWA by region, and I can't see whether your terms page covers it. That's your call.") return `legal: ${JSON.stringify(legal)}`;
    // As built, measured with the switch on: only a stored `true` is on.
    return withGoldClass(true, () => userSwitchedGoldOn(undefined) === false && userSwitchedGoldOn(null) === false && userSwitchedGoldOn(false) === false && userSwitchedGoldOn(true) === true) || "never asked does not read as Crypto Only";
  });
  add("GC-2: switch off — the gold mint is not an approved token: lookupMint misses, TOKEN_REGISTRY does not hold it, the row is the unnamed listed token", () => withGoldClass(false, () => {
    const p = paxg(false, 1);
    return (lookupMint(APPROVED_GOLD_MINT) === undefined && TOKEN_REGISTRY[APPROVED_GOLD_MINT] === undefined && p.name === "Unknown token" && p.assetClass === undefined
      && p.listing?.symbol === "PAXG" && isGoldPosition(p) === false && deriveGoldValue([p]) === 0 && p.valueUsd === PRICE) || JSON.stringify({ name: p.name, cls: p.assetClass });
  }));
  add("GC-3: switch off — PAXG still counts as crypto: an on-target wallet plus 3 PAXG is told to move $4,776 of crypto to stables (target 56%), and SOL is the source", () => withGoldClass(false, () => {
    const base = rebalance([sol(5400), usdc(4200)]);
    const withGold = rebalance([sol(5400), usdc(4200), paxg(false, 3)]);
    return (base.direction === "within_threshold" && withGold.direction === "crypto_to_stables" && withGold.otherClassifiedAssetValueUsd === 0
      && withGold.allocatableAssetValueUsd === 20400 && withGold.cryptoAssetValueUsd === 16200 && withGold.requiredCorrectionUsd === 4776
      && withGold.sourceCandidates.some((c) => c.symbol === "SOL")) || `${withGold.direction} ${withGold.allocatableAssetValueUsd} ${withGold.cryptoAssetValueUsd} ${withGold.requiredCorrectionUsd}`;
  }));
  add("GC-4: switch off — the look-alike ticker rule is unchanged: Jupiter's verified PAXG listing is still accepted for the real mint, and PAXG with no price is still left out of the totals", () => withGoldClass(false, () => {
    const l = sanitizeTokenListing({ id: APPROVED_GOLD_MINT, isVerified: true, symbol: "PAXG", name: "PAX Gold", tags: ["verified", "rwa"] }, APPROVED_GOLD_MINT);
    // Left out as before — but no longer a Burn candidate (owner, 2026-12-23, question 5; the full check is GC-26). A candidate
    // for the SALE again, as before the gold work (owner, 2026-12-29: "yes, let the Sell card offer PAXG while gold is off"; GC-31).
    return l?.symbol === "PAXG" && isLeftOutToken(paxg(false, 1, false)) === true && isProtectedFromBurn(APPROVED_GOLD_MINT) === true && lookupMint(APPROVED_GOLD_MINT) === undefined
      && isCleanupCandidate(paxg(false, 1, false)) === true && isBurnCandidate(paxg(false, 1, false)) === false;
  }));
  add("GC-5: switch off — every gold reader returns the untouched number when no position is gold", () => withGoldClass(false, () => {
    const ps = [sol(5400), usdc(4200), paxg(false, 3)];
    return allocationBaseUsd(20400, ps) === 20400 && deriveGoldValue(ps) === 0 && !deriveAssetAllocation(ps).segments.some((s) => s.id === "gold");
  }));

  // ---------------- SWITCH ON: recognition ----------------
  add("GC-6: switch on — the approved mint is in the registry: PAXG, PAX Gold, 6 decimals (as the recorded mint itself says), Token-2022, class gold", () => {
    const info = withGoldClass(true, () => lookupMint(APPROVED_GOLD_MINT));
    const onChain = spl.unpackMint(new PublicKey(APPROVED_GOLD_MINT), { data: Buffer.from(PAXG_MINT_ACCOUNT_BASE64, "base64"), owner: spl.TOKEN_2022_PROGRAM_ID, executable: false, lamports: 1 }, spl.TOKEN_2022_PROGRAM_ID);
    return (info?.symbol === "PAXG" && info.name === "PAX Gold" && info.decimals === 6 && onChain.decimals === 6 && info.assetClass === "gold" && info.type === "token"
      && info.tokenProgram === T22.TOKEN_2022_PROGRAM_ID && APPROVED_GOLD_TOKEN.tokenProgram === spl.TOKEN_2022_PROGRAM_ID.toBase58() && info.icon === "assets/icons/token/paxg.svg") || JSON.stringify(info);
  });
  add("GC-7: switch on — the held row is named (never \"Unknown token\"), priced as before, stamped gold, fully transferable, and needs no listing", () => {
    const p = paxg(true, 2);
    return (p.symbol === "PAXG" && p.name === "PAX Gold" && p.assetClass === "gold" && p.valueUsd === 2 * PRICE && p.listing === undefined && withGoldClass(true, () => isGoldPosition(p))
      && p.withdrawalState === "fully_withdrawable" && listingCandidates([p]).length === 0 && withGoldClass(true, () => deriveGoldValue([p])) === 7200) || JSON.stringify({ n: p.name, c: p.assetClass, v: p.valueUsd, w: p.withdrawalState });
  });
  add("GC-8: switch on — only the exact mint is gold: a look-alike \"PAXG\" on another mint loses the ticker, is not stamped, and a forged stamp on it is not gold", () => {
    const refused = withGoldClass(true, () => sanitizeTokenListing({ id: LOOKALIKE_MINT, isVerified: true, symbol: "PAXG", name: "PAX Gold", tags: ["verified"] }, LOOKALIKE_MINT));
    const fake = tokenRow(true, LOOKALIKE_MINT, 3, null);
    const forged = { ...fake, assetClass: "gold" as const, symbol: "PAXG", name: "PAX Gold" };
    const r = withGoldClass(true, () => rebalance([sol(5400), usdc(4200), forged]));
    const [fakeGold, forgedGold, forgedValue] = withGoldClass(true, () => [isGoldPosition(fake), isGoldPosition(forged), deriveGoldValue([forged])] as const);
    return (refused === null && fake.name === "Unknown token" && fake.assetClass === undefined && fakeGold === false && forgedGold === false && carriesGoldStamp(forged) === false
      && forgedValue === 0 && r.otherClassifiedAssetValueUsd === 0) || `${refused} ${fake.name} ${r.otherClassifiedAssetValueUsd}`;
  });
  add("GC-9: the token drawer opens for PAXG; switch on it is judged like a stablecoin (owner, 2026-12-28: \"yes, treat PAXG like stablecoins\") — a $46k pool, 93% in the top 10 and mostly selling give no \"Use caution\" and no orange dot, with the holders and trades still listed; a failed sale test still says so; its main pool is neither shown nor judged (owner, 2026-12-29: \"Stop judging paxg\"); a trust score, were one sent, adds no row (free sources, 2026-12-29); no verified mark at the source changes nothing (our own list says it, D5), and the green chip is never beside a red one (D6); switch off it is an ordinary token", () => {
    const off = withGoldClass(false, () => tokenCheckSubject(paxg(false, 1))), on = withGoldClass(true, () => tokenCheckSubject(paxg(true, 1)));
    const facts = { mint: APPROVED_GOLD_MINT, found: true, symbol: "PAXG", name: "PAX Gold", trustScore: 41, verified: true, mintAuthority: "active", freezeAuthority: "active", honeypot: null, holderCount: 1870, top10Pct: 93.17, liquidityUsd: 46_000, firstTradedAt: null, volume24hUsd: 1, buys24h: 120, sells24h: 310, observedAt: new Date(NOW).toISOString() } as unknown as Parameters<typeof assessTokenCheck>[0] & object;
    const of = (o: object, kind: "gold" | "token" = "gold") => assessTokenCheck({ ...facts, ...o } as typeof facts, NOW, kind), g = of({});
    return (off?.kind === "token" && on?.kind === "gold" && on.mint === APPROVED_GOLD_MINT && of({}, "token").verdict === "caution"
      && g.verdict === "no_red_flags" && !g.facts.some((f) => f.tone === "caution" || f.tone === "risk") && ["holders", "trades"].every((k) => g.facts.some((f) => f.key === k)) && !g.facts.some((f) => f.key === "score" || f.key === "liquidity")
      && of({ verified: false }).verdict === "no_red_flags" && of({ verified: false }).facts.some((f) => f.key === "mint" && f.value === "Issuer can add") && of({ verified: false }, "token").verdict === "high_risk" && (!src("components/TokenCheckDrawer.tsx") || (src("components/TokenCheckDrawer.tsx").includes('verified === true && VERDICT_TONE[verdict] !== "danger"') && !/\{verified &&/.test(src("components/TokenCheckDrawer.tsx")))) && of({ liquidityUsd: 900 }).verdict === "no_red_flags" && of({ liquidityUsd: 0 }).verdict === "no_red_flags" && of({ liquidityUsd: 900 }, "token").verdict === "high_risk" && of({ honeypot: true }).verdict === "cant_sell" && of({ found: false }).verdict === "no_data") || JSON.stringify({ off, on, g });
  });

  // ---------------- SWITCH ON: the allocation ----------------
  add("GC-10: switch on — gold is neither crypto nor stables: the same wallet plus 3 PAXG stays within threshold, measured over $9,600", () => {
    const base = rebalance([sol(5400), usdc(4200)]);
    const r = withGoldClass(true, () => rebalance([sol(5400), usdc(4200), paxg(true, 3)]));
    return (r.direction === "within_threshold" && r.otherClassifiedAssetValueUsd === 10800 && r.allocatableAssetValueUsd === 9600 && r.grossAssetValueUsd === 20400 && r.netWorthUsd === 20400
      && r.cryptoAssetValueUsd === 5400 && r.stableAssetValueUsd === 4200 && r.currentCryptoPct === base.currentCryptoPct && r.currentStablePct === base.currentStablePct
      && r.requiredCorrectionUsd === 0 && r.sourceCandidates.length === 0) || `${r.direction} ${r.allocatableAssetValueUsd} ${r.currentCryptoPct}`;
  });
  add("GC-11: switch on — a wallet that IS over in crypto gets the same correction with or without gold, and gold is never a source", () => {
    const base = rebalance([sol(12000), usdc(3100)]);
    const r = withGoldClass(true, () => rebalance([sol(12000), usdc(3100), paxg(true, 1)]));
    return (base.direction === "crypto_to_stables" && r.direction === "crypto_to_stables" && r.requiredCorrectionUsd === base.requiredCorrectionUsd && r.requiredCorrectionUsd > 0
      && r.sourceCandidates.length === base.sourceCandidates.length && !r.sourceCandidates.some((c) => c.mint === APPROVED_GOLD_MINT)) || `${base.requiredCorrectionUsd} vs ${r.requiredCorrectionUsd}`;
  });
  add("GC-12: switch on — short of crypto: the correction is the same with or without gold, and gold is not a source there either", () => {
    const base = rebalance([sol(2000), usdc(6000)]);
    const r = withGoldClass(true, () => rebalance([sol(2000), usdc(6000), paxg(true, 2)]));
    return (base.direction === "stables_to_crypto" && r.direction === "stables_to_crypto" && r.requiredCorrectionUsd === base.requiredCorrectionUsd
      && !r.sourceCandidates.some((c) => c.mint === APPROVED_GOLD_MINT) && r.proposedDestination?.assetId !== "PAXG") || `${base.requiredCorrectionUsd} vs ${r.requiredCorrectionUsd}`;
  });
  add("GC-13: switch on — WHOLE ENGINE: for four wallets, every card, review and plan with gold held equals the same wallet's without it", () => {
    const wallets: Array<[string, WalletPosition[], number]> = [
      ["on target", [sol(5400), usdc(4200)], 3], ["over in crypto", [sol(12000), usdc(3100)], 1], ["short of crypto", [sol(2000), usdc(6000)], 2], ["buffer short", [sol(5400), usdc(1000)], 1],
    ];
    for (const [label, ps, n] of wallets) {
      const without = cards(true, ps);
      const withGold = cards(true, [...ps, paxg(true, n)]);
      if (/Not counting RWA/.test(withGold)) return `${label}: "Not counting RWA" is back (withdrawn 2026-12-28)`;
      if (without !== withGold) return `${label}: ${cardLines(without).join(" ; ")}  ≠  ${cardLines(withGold).join(" ; ")}`;
      if (/PAXG|Gold/i.test(withGold)) return `${label}: a card mentions gold`;
    }
    return true;
  });
  add("GC-14: THE REPAIR — the on-target wallet plus 3 PAXG: switch off shows a Rebalance card that sells SOL; switch on shows none", () => {
    const ps = (on: boolean) => [sol(5400), usdc(4200), paxg(on, 3)];
    const off = cardLines(cards(false, ps(false)));
    const on = cardLines(cards(true, ps(true)));
    const offRebalance = off.find((l) => l.startsWith("rebalance_to_plan"));
    return (offRebalance != null && /SOL/.test(offRebalance) && !on.some((l) => l.startsWith("rebalance_to_plan")) && on.length > 0) || `off: ${off.join(" ; ")} | on: ${on.join(" ; ")}`;
  });

  // ---------------- SWITCH ON: never Trim, cleanup, left out, burn, buffer ----------------
  add("GC-15: switch on — never Trim: gold is out of scope by exact mint while BONK beside it is still a candidate", () => {
    const t = withGoldClass(true, () => deriveTrimAssessment({ positions: [sol(5400), usdc(4200), bonk(900), paxg(true, 1)], generatedAt: NOW }));
    const gold = [...t.candidateHoldings, ...t.excludedHoldings, ...t.unresolvedHoldings].find((h) => h.mint === APPROVED_GOLD_MINT);
    return (gold?.reviewEligibilityState === "excluded_scope" && !t.candidateHoldings.some((h) => h.mint === APPROVED_GOLD_MINT) && t.candidateHoldings.some((h) => h.mint === BONK_MINT)) || `${gold?.reviewEligibilityState}`;
  });
  add("GC-16: switch on — never left out, cleaned up or burned: priced or not, the row is counted and protected", () => {
    const priced = paxg(true, 1), unpriced = paxg(true, 1, false);
    const split = splitCountedPositions([sol(5400), priced, unpriced]);
    return withGoldClass(true, () => isLeftOutToken(priced) === false && isLeftOutToken(unpriced) === false && split.leftOut.length === 0
      && isCleanupCandidate(priced) === false && isCleanupCandidate(unpriced) === false && isProtectedFromBurn(APPROVED_GOLD_MINT) === true)
      // The stamp protects the row from cleanup even if the switch were read as off afterwards.
      && isCleanupCandidate(priced) === false && isCleanupCandidate(unpriced) === false;
  });
  add("GC-17: switch on — never the Safety Buffer: coverage of a $3,000 buffer is the same with $7,200 of gold held", () => {
    const a = computeSafetyBufferCoverage([sol(5400), usdc(1000)], 3000);
    const b = withGoldClass(true, () => computeSafetyBufferCoverage([sol(5400), usdc(1000), paxg(true, 2)], 3000));
    return (b.coverageState === a.coverageState && b.verifiedLiquidStableValueUsd === 1000 && b.recognizedStableValueUsd === a.recognizedStableValueUsd && b.coverageState === "incomplete") || `${b.coverageState} ${b.verifiedLiquidStableValueUsd}`;
  });

  // ---------------- SWITCH ON: display ----------------
  add("GC-18: switch on — the per-asset donut gives gold its own colour, light purple and not the warning-like amber, and no other asset can land on it", () => {
    // Seven non-stable assets, each above 5% so each has its own slice: without gold one of them lands on RWA's colour.
    const many = [sol(2000), usdc(1000), paxg(true, 0.5), ...["a", "b", "c", "d", "e", "f"].map((k, i): WalletPosition => ({ id: k, source: "wallet", type: "token", symbol: `T${k}`, name: `Token ${k}`, mint: `m${k}`, amount: "1", uiAmount: 1, decimals: 6, priceUsd: 1500 - i, valueUsd: 1500 - i, detection: "direct_wallet_balance" }))];
    const withGold = withGoldClass(true, () => deriveAssetAllocation(many).segments);
    const without = withGoldClass(true, () => deriveAssetAllocation(many.filter((p) => !isGoldPosition(p))).segments);
    const gold = withGold.find((s) => s.label === "PAXG");
    return (GOLD_COLOR === "--color-chart-series-5" && gold?.colorToken === GOLD_COLOR && withGold.filter((s) => s.colorToken === GOLD_COLOR).length === 1 && without.some((s) => s.colorToken === GOLD_COLOR)) || JSON.stringify(withGold.map((s) => [s.label, s.colorToken]));
  });
  add("GC-19: the base the percentages are a share of is the total without gold; gold's value is the sum of priced gold rows only", () => {
    const ps = [sol(5400), usdc(4200), paxg(true, 3), paxg(true, 1, false)];
    return withGoldClass(true, () => deriveGoldValue(ps) === 10800 && allocationBaseUsd(20400, ps) === 9600 && allocationBaseUsd(5000, ps) === 0);
  });
  add("GC-20: the gold slice and row are drawn only when gold is held, and the word comes from approvedCopy (owner wording 2026-12-23: RWA)", () => {
    const donuts = src("components/PortfolioAllocationDonuts.tsx"), dash = src("components/DashboardBody.tsx"), copy = src("state/approvedCopy.ts");
    if (!donuts || !dash || !copy) return true; // source not present in this runner
    return ALLOCATION_LABEL_GOLD === "RWA" && /OWNER WORDING 2026-12-23[^]{0,400}ALLOCATION_LABEL_GOLD = "RWA"/.test(copy)
      && /FS_TOTAL_VALUE_CAPTION_WITH_RWA = "Crypto \+ Stablecoins \+ RWA"/.test(copy) && /goldUsd > 0 \? FS_TOTAL_VALUE_CAPTION_WITH_RWA : FS_TOTAL_VALUE_CAPTION/.test(dash)
      && /\.\.\.\(goldUsd > 0\s*\? \[\{ id: "gold", label: ALLOCATION_LABEL_GOLD/.test(donuts) && /total - stableUsd - goldUsd/.test(donuts)
      && /\{goldUsd > 0 && allocationRow\(ALLOCATION_LABEL_GOLD, goldPct, goldUsd, "gold", pops\?\.currentRwa\)\}/.test(dash) && /const showAllocation = priced && wholeTotal > 0;/.test(dash)
      && !/"Gold"|"RWA"/.test(donuts) && !/"Gold"|"RWA"/.test(dash);
  });

  // ---------------- The switch is read in two places only; the record ----------------
  add("GC-21: the switch is read where a token is NAMED (walletPosition, tokenListings) and inside isGoldPosition — no other file reads it", () => {
    const readers = ["wallet/walletPosition.ts", "wallet/tokenListings.ts"];
    const others = ["suggestions/rebalanceAssessment.ts", "suggestions/trimAssessment.ts", "suggestions/useRailSuggestions.ts", "suggestions/contributionProductInput.ts", "wallet/assetAllocation.ts", "wallet/portfolioPositionDerivation.ts", "tokenCleanup/leftOutCleanupRail.ts", "suggestions/tokenCleanup/tokenCleanupBuilder.ts", "components/PortfolioAllocationDonuts.tsx", "components/DashboardBody.tsx"];
    if (!src(readers[0])) return true; // source not present in this runner
    const bad = others.filter((f) => /isGoldClassEnabled|GOLD_CLASS_ENABLED|withGoldClass/.test(src(f)));
    return (readers.every((f) => /isGoldClassEnabled\(\)/.test(src(f))) && bad.length === 0 && /export const GOLD_CLASS_ENABLED: boolean = true;/.test(src("wallet/goldClass.ts"))
      && /return isGoldClassEnabled\(\) && carriesGoldStamp\(p\);/.test(src("wallet/goldClass.ts"))) || `also read in: ${bad.join(", ")}`;
  });
  add("GC-22: the class and the token are a dated owner decision quoting his words, and it records what he has NOT decided", () => {
    const d = GOLD_CLASS_DECISION;
    return (GOLD_CLASS_DECISION_VALIDATION.valid && validateGoldClassDecision().errors.length === 0 && d.decidedAt === "2026-12-22" && d.decidedByRole === "ws_product_owner"
      && d.ownerWords[0].question === "Gold as its own class?" && d.ownerWords[0].answer === "Yes"
      // The whole sentence as he typed it, "PAXF" included: a quote is never corrected (review 2026-12-23, finding 4).
      && d.ownerWords[1].answer === "we are solving the problem for the users who wants to invest in gold. so let's do PAXF if it's the most reliable on Solana"
      // The rule states only what he answered; the percentages, the plan, Trim's base, approved-token status and the no-price case are listed as built defaults.
      && d.rule === "Tokenized gold is its own asset class. The gold token is PAXG (Paxos), by exact mint."
      // Still undecided after 2026-12-23: the percentages (question 2 was not answered), held gold in the plan's measure
      // (reply 3 is about the plan stage), the concentration review's base, the approved-token name, the Dashboard comparison.
      && ["percentages leave gold out", "leave HELD gold out", "concentration review's share", "approved token", "compares Current with Recommended", "while PAXG has no price"].every((k) => d.notDecidedHere.some((s) => s.includes(k)))
      && d.notDecidedHere.length === 12 && !d.notDecidedHere.some((s) => /protected from burn|Trim's and the concentration/.test(s))
      && d.token.mint === APPROVED_GOLD_MINT && d.notDecidedHere.some((s) => s.includes("Rebalance and Trim")) && d.notDecidedHere.some((s) => s.includes("share, step, cap"))
      // 2026-12-23 — his nine replies, as typed ("monthle" is his). The 2026-12-22 sentence stays as typed; reply 1 says PAXF means PAXG.
      && d.followUpWords === GOLD_CLASS_FOLLOW_UP_WORDS && d.followUpWords.length === 9 && d.followUpWords.every((w) => w.askedOn === "2026-12-23")
      && JSON.stringify(d.followUpWords.map((w) => w.answer)) === JSON.stringify(["yes PAXG", "what do you mean?", "No, if user opted in gold, we should add gold dca in the monthle plan and target dollar amounts", "Yes", "Yes", "Yes", "all three as shares of the whole", "Suggest options", "ok"])
      && JSON.stringify(d.followUpWords.map((w) => w.status)) === JSON.stringify(["applied", "not_answered", "recorded_for_a_later_stage", "applied", "applied", "applied", "applied", "no_rule", "no_rule"])) || GOLD_CLASS_DECISION_VALIDATION.errors.join("; ");
  });

  // ---------------- Review 2026-12-23 ----------------
  add("GC-23: a row that ARRIVES stamped gold while THIS build's switch is off is not gold: no gold value, no gold slice, counted as crypto exactly like the unnamed row — and still never trimmed, cleaned up or burned", () => {
    const stamped = paxg(true, 3); // as a server with its switch on would send it
    const unpricedStamped = paxg(true, 1, false);
    const ps = [sol(5400), usdc(4200), stamped];
    return withGoldClass(false, () => { // this build: switch off (forced: the switch itself is on since 2026-12-30)
    const off = rebalance(ps); // this build: switch off
    const today = rebalance([sol(5400), usdc(4200), paxg(false, 3)]);
    const trim = deriveTrimAssessment({ positions: [...ps, bonk(900)], generatedAt: NOW });
    const trimmed = [...trim.candidateHoldings, ...trim.excludedHoldings, ...trim.unresolvedHoldings].find((h) => h.mint === APPROVED_GOLD_MINT);
    return (isGoldClassEnabled() === false && stamped.assetClass === "gold" && carriesGoldStamp(stamped) === true && isGoldPosition(stamped) === false
      && deriveGoldValue(ps) === 0 && allocationBaseUsd(20400, ps) === 20400 && !deriveAssetAllocation(ps).segments.some((s) => s.colorToken === GOLD_COLOR && s.label === "PAXG")
      && off.otherClassifiedAssetValueUsd === 0 && off.allocatableAssetValueUsd === 20400 && off.cryptoAssetValueUsd === today.cryptoAssetValueUsd
      && off.direction === today.direction && off.requiredCorrectionUsd === today.requiredCorrectionUsd
      && trimmed?.reviewEligibilityState === "excluded_scope" && !trim.candidateHoldings.some((h) => h.mint === APPROVED_GOLD_MINT)
      && isCleanupCandidate(stamped) === false && isCleanupCandidate(unpricedStamped) === false
      // …and the same row on a build whose switch is on IS gold.
      && withGoldClass(true, () => isGoldPosition(stamped) && deriveGoldValue(ps) === 10800)) || `${isGoldPosition(stamped)} ${deriveGoldValue(ps)} ${off.otherClassifiedAssetValueUsd} ${off.requiredCorrectionUsd}/${today.requiredCorrectionUsd} ${trimmed?.reviewEligibilityState}`;
    });
  });
  add("GC-24: gold is a HELD TOKEN only: the same stamp and mint on a borrowed row, or on a row that is not a wallet token, is not gold and carries no stamp", () => {
    const held = paxg(true, 1);
    const borrowed = { ...held, id: "borrowed-paxg", side: "borrowed" as const };
    const notToken = { ...held, id: "lp-paxg", type: "protocol" as const };
    return withGoldClass(true, () => isGoldPosition(held) === true && carriesGoldStamp(held) === true
      && isGoldPosition(borrowed) === false && carriesGoldStamp(borrowed) === false && isGoldPosition(notToken) === false && carriesGoldStamp(notToken) === false
      && deriveGoldValue([held, borrowed, notToken]) === PRICE && allocationBaseUsd(3 * PRICE, [held, borrowed, notToken]) === 2 * PRICE);
  });
  add("GC-25: switch on — the target's DOLLAR amounts are shares of crypto + stables: with 3 PAXG held they add up to $9,600 (not $20,400) and equal the same wallet's without gold", () => {
    const target = (ps: WalletPosition[]) => withGoldClass(true, () => deriveRailSuggestions({ positions: splitCountedPositions(ps).counted, pricedAsOf: NOW, goal: DEMO_GOAL, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW }).targetContext?.canonicalTargetAllocation ?? null);
    const without = target([sol(5400), usdc(4200)]);
    const withGold = target([sol(5400), usdc(4200), paxg(true, 3)]);
    if (!without || !withGold || without.targetStableUsd == null || without.targetCryptoUsd == null || withGold.targetStableUsd == null || withGold.targetCryptoUsd == null) return "no target dollar amounts";
    const sum = withGold.targetStableUsd + withGold.targetCryptoUsd;
    return (Math.abs(sum - 9600) < 0.01 && withGold.targetStableUsd === without.targetStableUsd && withGold.targetCryptoUsd === without.targetCryptoUsd) || `${sum} ${withGold.targetStableUsd} vs ${without.targetStableUsd}`;
  });

  // ---------------- The owner's answers of 2026-12-23 ----------------
  add("GC-26: ANSWER 5 — PAXG is never offered for Burn, switch OFF or ON: an unpriced PAXG with no sale route gets no card and no review, while an unlisted token beside it still does; it is a candidate for the SALE only while the switch is off (owner, 2026-12-29)", () => {
    const junk: WalletPosition = { ...tokenRow(false, UNLISTED_MINT, 5, null, false), id: "junk" };
    const burnAll = (rows: WalletPosition[]) => new Map(rows.map((r) => [r.mint as string, { kind: "burn" as const, reason: "no_route" as const, valueUsd: null }]));
    for (const on of [false, true]) {
      const gold = paxg(on, 1, false); // no price
      const pricedGold = paxg(on, 1);
      const ok = withGoldClass(on, () => {
        const rail = buildLeftOutCleanupRail({ leftOut: [gold, junk], dispositions: burnAll([gold, junk]), solPriceUsd: 150, generatedAt: "" });
        const reviews = Object.values(rail.burnReviewById);
        const sellRail = buildLeftOutCleanupRail({ leftOut: [pricedGold], dispositions: new Map([[APPROVED_GOLD_MINT, { kind: "sell" as const, expectedUsd: 3600 }]]), solPriceUsd: 150, generatedAt: "" });
        // The sale: switch off, as before the gold work (owner, 2026-12-29: "yes, let the Sell card offer PAXG while gold is off"); on, never.
        return isCleanupCandidate(gold) === !on && isCleanupCandidate(pricedGold) === !on && isCleanupCandidate(junk) === true
          && isBurnCandidate(gold) === false && isBurnCandidate(pricedGold) === false && isBurnCandidate(junk) === true
          && isProtectedFromBurn(APPROVED_GOLD_MINT) === true && isProtectedFromBurn(UNLISTED_MINT) === false
          && burnReviewForToken(gold, { kind: "burn", reason: "no_route", valueUsd: null }, 150, null) === null
          && burnReviewForToken(junk, { kind: "burn", reason: "no_route", valueUsd: null }, 150, null) !== null
          && rail.cards.length === 1 && reviews.length === 1 && reviews[0].tokens.length === 1 && reviews[0].tokens[0].mint === UNLISTED_MINT
          && sellRail.cards.length === (on ? 0 : 1) && !JSON.stringify(rail).includes(APPROVED_GOLD_MINT);
      });
      if (!ok) return `switch ${on ? "on" : "off"}: PAXG can still be burned, or (switch on) cleaned up`;
    }
    // Switch off, the row is otherwise exactly as before: unnamed, not stamped, left out of the totals.
    const off = paxg(false, 1, false);
    return withGoldClass(false, () => off.name === "Unknown token" && off.assetClass === undefined && isLeftOutToken(off) === true && isGoldPosition(off) === false);
  });
  add("GC-30: OWNER, 2026-12-23, \"Both I think\" — PAXG WITH NO PRICE IS PROTECTED FROM THE SELL OFFER AS WELL AS BURN while the switch is ON: with a sale route found for it there is no \"sell it\" card, with none there is no Burn card, while an unlisted token beside it still gets its sell card. AMENDED 2026-12-29 (\"yes, let the Sell card offer PAXG while gold is off\"): switch OFF, the sale route puts it in the Sell card; never a Burn card either way", () => {
    const junk: WalletPosition = { ...tokenRow(false, UNLISTED_MINT, 5, null, false), id: "junk" };
    for (const on of [false, true]) {
      const gold = paxg(on, 1, false); // no price
      const ok = withGoldClass(on, () => {
        const sell = buildLeftOutCleanupRail({ leftOut: [gold, junk], dispositions: new Map([[APPROVED_GOLD_MINT, { kind: "sell" as const, expectedUsd: 3600 }], [UNLISTED_MINT, { kind: "sell" as const, expectedUsd: 40 }]]), solPriceUsd: 150, generatedAt: "" });
        const burn = buildLeftOutCleanupRail({ leftOut: [gold], dispositions: new Map([[APPROVED_GOLD_MINT, { kind: "burn" as const, reason: "no_route" as const, valueUsd: null }]]), solPriceUsd: 150, generatedAt: "" });
        const goldOnly = buildLeftOutCleanupRail({ leftOut: [gold], dispositions: new Map([[APPROVED_GOLD_MINT, { kind: "sell" as const, expectedUsd: 3600 }]]), solPriceUsd: 150, generatedAt: "" });
        return sell.cards.length === 1 && JSON.stringify(sell).includes(APPROVED_GOLD_MINT) === !on && JSON.stringify(sell).includes(UNLISTED_MINT)
          && burn.cards.length === 0 && Object.keys(burn.burnReviewById).length === 0 && goldOnly.cards.length === (on ? 0 : 1)
          && isCleanupCandidate(gold) === !on && isBurnCandidate(gold) === false && isProtectedFromBurn(APPROVED_GOLD_MINT) === true;
      });
      if (!ok) return `switch ${on ? "on" : "off"}: an unpriced PAXG is offered for burn, or for sale with the switch on, or is missing from the Sell card with it off, or the unlisted token lost its card`;
    }
    return true;
  });
  add("GC-31: OWNER, 2026-12-29, \"yes, let the Sell card offer PAXG while gold is off\" — switch OFF, left-out PAXG is sold as before the gold work: a quote that passes means Sell, it is in the Sell card with its whole balance to USDC, and its drawer offers Sell; a quote that says burn or finds no route means NO suggestion and no Burn button; switch ON it is not a candidate at all", () => withGoldClass(false, () => {
    const nowIso = new Date(NOW).toISOString();
    const gold = paxg(false, 1, false); // switch off, no price: left out
    if (isGoldClassEnabled() !== false || isLeftOutToken(gold) !== true) return "the row is not a left-out PAXG with the switch off";
    // 1. The live decision: the same quote, the same checks as every left-out token.
    const leg = leftOutSaleLeg(gold, nowIso);
    // The quote service's answer for that sale (the row itself has no price; the quote states the dollars).
    const good = leg ? demoAssessment({ ...leg, inputAmountUsd: PRICE }, NOW) : null;
    if (!leg || !good) return "switch off: no sale is asked for left-out PAXG";
    const sellD = dispositionFromQuote(gold, leg, { ok: true, assessment: good }, NOW);
    const noRoute = dispositionFromQuote(gold, leg, { ok: true, assessment: { ...good, status: "no_valid_route", selectedProviderId: null, candidates: [], expectedOutputTokens: null } }, NOW);
    const worthLess = dispositionFromQuote(gold, leg, { ok: true, assessment: { ...good, status: "no_valid_route", selectedProviderId: null, candidates: good.candidates.map((c) => ({ ...c, eligible: false, expectedOutputUsd: 0.4 })) } }, NOW);
    // The control: the same two answers for an unlisted token ARE a Burn.
    const junk: WalletPosition = { ...tokenRow(false, UNLISTED_MINT, 5, null, false), id: "junk" };
    const junkLeg = leftOutSaleLeg(junk, nowIso);
    const junkNoRoute = junkLeg ? dispositionFromQuote(junk, junkLeg, { ok: true, assessment: { ...good, status: "no_valid_route", selectedProviderId: null, candidates: [], expectedOutputTokens: null } }, NOW) : undefined;
    if (leg.inputAsset.mint !== APPROVED_GOLD_MINT || leg.inputAmountRaw !== "1000000" || leg.outputAsset.symbol !== "USDC") return `the sale asked: ${leg.inputAsset.mint} ${leg.inputAmountRaw} to ${leg.outputAsset.symbol}`;
    if (sellD?.kind !== "sell") return `switch off, a quote that passes: ${JSON.stringify(sellD)} (expected sell)`;
    if (noRoute !== undefined || worthLess !== undefined || junkNoRoute?.kind !== "burn") return `switch off, no sale worth making: PAXG ${JSON.stringify(noRoute)} / ${JSON.stringify(worthLess)} (expected nothing), unlisted ${JSON.stringify(junkNoRoute)} (expected burn)`;
    // 2. The Sell card, on its own and joined to the rail; the drawer's button.
    const burnD = { kind: "burn" as const, reason: "no_route" as const, valueUsd: null };
    const sellRail = buildLeftOutCleanupRail({ leftOut: [gold], dispositions: new Map([[APPROVED_GOLD_MINT, sellD]]), solPriceUsd: 150, generatedAt: nowIso });
    const swap = sellRail.swapActionById[SELL_LEFT_OUT_SUGGESTION_ID];
    const shown = withLeftOutCleanup({ cards: [] as typeof sellRail.cards, reviewDetailsById: {} as typeof sellRail.reviewDetailsById, available: false as boolean }, sellRail);
    const sold = sellRail.cards.length === 1 && sellRail.cards[0].type === "sell_left_out" && swap?.status === "ready" && swap.legs.length === 1
      && swap.legs[0].inputAsset.mint === APPROVED_GOLD_MINT && swap.legs[0].inputAmountRaw === "1000000" && swap.legs[0].outputAsset.symbol === "USDC"
      && sellRail.reviewDetailsById[SELL_LEFT_OUT_SUGGESTION_ID]?.involvedAssets.some((a) => a.mint === APPROVED_GOLD_MINT) === true
      && Object.keys(sellRail.burnReviewById).length === 0 && shown.available === true && shown.cards.some((c) => c.id === SELL_LEFT_OUT_SUGGESTION_ID)
      && leftOutDrawerAction(gold, sellD) === "sell";
    if (!sold) return `switch off: left-out PAXG with a sale quote is not in the Sell card (cards ${sellRail.cards.map((c) => c.type).join() || "none"}, drawer ${leftOutDrawerAction(gold, sellD)})`;
    // 3. Never Burn — even if a burn answer reached the card or the drawer some other way.
    const burnRail = buildLeftOutCleanupRail({ leftOut: [gold, junk], dispositions: new Map([[APPROVED_GOLD_MINT, burnD], [UNLISTED_MINT, burnD]]), solPriceUsd: 150, generatedAt: nowIso });
    const neverBurned = leftOutDrawerAction(gold, burnD) === null && leftOutDrawerAction(gold, undefined) === null && leftOutDrawerAction(junk, burnD) === "burn"
      && burnReviewForToken(gold, burnD, 150, null) === null && burnRail.cards.length === 1 && burnRail.cards[0].type === "burn_left_out" && !JSON.stringify(burnRail).includes(APPROVED_GOLD_MINT);
    if (!neverBurned) return "switch off: PAXG is offered for Burn (the card, the review or the drawer's button)";
    // 4. Switch on: out of clean-up entirely, unpriced or not, whatever a disposition says.
    const on = withGoldClass(true, () => {
      const g = paxg(true, 1, false);
      const rail = buildLeftOutCleanupRail({ leftOut: [g], dispositions: new Map([[APPROVED_GOLD_MINT, sellD]]), solPriceUsd: 150, generatedAt: nowIso });
      return isCleanupCandidate(g) === false && isCleanupCandidate(gold) === false && leftOutSaleLeg(g, nowIso) === null && leftOutSaleLeg(gold, nowIso) === null
        && rail.cards.length === 0 && leftOutDrawerAction(g, sellD) === null && leftOutDrawerAction(g, burnD) === null;
    });
    if (!on) return "switch on: PAXG is a clean-up candidate";
    // 5. His words are the record's, and nothing of it is left undecided; the drawer asks the one rule.
    const r = PAXG_SALE_AS_TODAY_RECORD, card = src("components/LiquidAssetsCard.tsx");
    return (r.leftOutSaleDecided.ownerWords === "yes, let the Sell card offer PAXG while gold is off" && r.leftOutSaleDecided.decidedAt === "2026-12-29" && r.leftOutSaleDecided.unchangedWhileTheClassIsOn === true
      && r.needsOwnerDecision.length === 0 && (!card || (card.includes("leftOutDrawerAction(position, dispositions.get(tokenCheckOpen.mint))") && !/d\.kind === "sell" \? SELL_ACTION_LABEL/.test(card)))) || "the record, or the drawer's button does not ask leftOutDrawerAction";
  }));
  add("GC-27: ANSWER 4 — switch on, PAXG with no price stops ONLY the portfolio total: every card, review and plan equals the same wallet's without it (Rebalance and the monthly plan included), and the total reads as not verified", () => {
    const rail = (ps: WalletPosition[]) => withGoldClass(true, () => deriveRailSuggestions({ positions: splitCountedPositions(ps).counted, pricedAsOf: NOW, goal: DEMO_GOAL, dataMode: "real_wallet", externalMeasurementPositions: [], marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW }));
    const unpriced = paxg(true, 1, false);
    for (const [label, ps] of [["over in crypto", [sol(12000), usdc(3100)]], ["short of crypto", [sol(2000), usdc(6000)]], ["on target", [sol(5400), usdc(4200)]]] as Array<[string, WalletPosition[]]>) {
      const without = cards(true, ps), withGold = cards(true, [...ps, unpriced]);
      if (without !== withGold) return `${label}: ${cardLines(without).join(" ; ")}  ≠  ${cardLines(withGold).join(" ; ")}`;
    }
    const lines = cardLines(cards(true, [sol(12000), usdc(3100), unpriced]));
    const base = rail([sol(12000), usdc(3100)]), held = rail([sol(12000), usdc(3100), unpriced]);
    const whole = [sol(12000), usdc(3100), unpriced];
    return (lines.some((l) => l.startsWith("rebalance_to_plan")) && lines.some((l) => /Your Plan/.test(l))
      // The total: still not verified with the unpriced gold held; verified without it.
      && base.portfolioCompleteness?.netWorthState === "complete" && held.portfolioCompleteness?.netWorthState !== "complete" && held.portfolioCompleteness?.hasUnknownMagnitudeValue === true
      && withGoldClass(true, () => deriveValueBreakdown(whole).anyUnpriced === true && isUnpricedGold(unpriced) && withoutUnpricedGold(whole).length === 2)
      // Priced gold is never taken out, and with no unpriced gold the list is the very same array (switch off: always).
      && withGoldClass(true, () => { const ps = [sol(1), paxg(true, 1)]; return withoutUnpricedGold(ps) === ps; })
      && withGoldClass(false, () => { const ps = [sol(1), unpriced, paxg(false, 1, false)]; return withoutUnpricedGold(ps) === ps && isUnpricedGold(unpriced) === false; })) || `${lines.join(" ; ")} | ${base.portfolioCompleteness?.netWorthState} / ${held.portfolioCompleteness?.netWorthState}`;
  });
  add("GC-30: ASSET ALLOCATION LEAVES NOTHING OUT (Ashot, 2026-12-28, D12: \"yes, always show Other with the hover list, fix the color\") — a sixth and seventh small token are \"Other\" however small, listed largest first, the slices add up to the whole and to 100%; five tokens or fewer have no \"Other\"; while PAXG is held its colour is no other token's, also inside \"Other\" or with no price", () => {
    const t = (symbol: string, usd: number) => ({ ...bonk(usd), id: symbol, symbol, name: symbol, mint: `Mint${symbol}` }) as WalletPosition;
    const five = [sol(9000), usdc(9450), t("AAA", 5000), t("BBB", 2500), t("CCC", 2500)], all = [...five, t("TINY", 20), paxg(true, 0.1)];
    const a = withGoldClass(true, () => deriveAssetAllocation(all)), five5 = withGoldClass(true, () => deriveAssetAllocation(five)), bare = withGoldClass(true, () => deriveAssetAllocation([...five, paxg(true, 0.1, false)]));
    const other = a.segments[a.segments.length - 1];
    const purple = (x: typeof a) => x.segments.filter((s) => s.colorToken === GOLD_COLOR).map((s) => s.label).join();
    return (a.totalUsd === 28830 && other.label === "Other" && other.valueUsd === 380 && other.members?.join() === "PAXG,TINY" && Math.abs(a.segments.reduce((s, x) => s + x.percent, 0) - 100) < 1e-9
      && a.segments.reduce((s, x) => s + x.valueUsd, 0) === 28830 && !five5.segments.some((s) => s.label === "Other") && purple(a) === "" && purple(bare) === "" && purple(five5) !== ""
      && membersText(["A", "B", "C", "D", "E", "F"]) === "A, B, C, D, E, F" && membersText(["A", "B", "C", "D", "E", "F", "G", "H"]) === "A, B, C, D, E, F +2 more") || JSON.stringify({ t: a.totalUsd, other, p: [purple(a), purple(bare), purple(five5)] });
  });
  add("GC-28: AMENDED 2026-12-28 (GOLD_COUNT_RECORD; answer 6 of 2026-12-23 was crypto + stables) — Trim's share is a share of the WHOLE portfolio, switch on or off: BONK $600 is 6.25% of $9,600, and 2.94% of $20,400 with 3 PAXG", () => {
    const ps = [sol(5000), usdc(4000), bonk(600)];
    const trim = (on: boolean, rows: WalletPosition[]) => withGoldClass(on, () => deriveTrimAssessment({ positions: splitCountedPositions(rows).counted, generatedAt: NOW }));
    const seen = [trim(true, ps), trim(false, ps), trim(true, [...ps, paxg(true, 3)]), trim(false, [...ps, paxg(false, 3)]), trim(false, [...ps, paxg(true, 3)])];
    const r = GOLD_COUNT_RECORD;
    return (seen.map((t) => t.denominatorValueUsd).join() === "9600,9600,20400,20400,20400" && seen.every((t) => t.denominatorValueUsd === t.grossAssetValueUsd && t.candidatePortfolioShare === 600 / t.grossAssetValueUsd)
      && /BONK/.test(cards(true, ps)) && !/BONK/.test(cardLines(cards(true, [...ps, paxg(true, 3)])).join())
      && r.ownerWords === "yes, build both, wording ok" && r.decidedByRole === "ws_product_owner") || seen.map((t) => `${t.denominatorValueUsd} ${t.candidatePortfolioShare}`).join(" | ");
  });
  add("GC-29: ANSWER 7 — the Dashboard card's three Current bars are shares of the WHOLE portfolio and add up to 100% when gold is held (switch on); with no gold, or the switch off, they are exactly as before", () => {
    const before = (totalUsd: number, stableUsd: number) => { const cryptoUsd = Math.max(0, totalUsd - stableUsd); return { cryptoUsd, cryptoPct: totalUsd > 0 ? (cryptoUsd / totalUsd) * 100 : 0, stablePct: totalUsd > 0 ? (stableUsd / totalUsd) * 100 : 0, goldPct: 0 }; };
    const bars = (on: boolean, ps: WalletPosition[]) => withGoldClass(on, () => dashboardCurrentBars({ wholeTotalUsd: deriveValueBreakdown(ps).totalUsd ?? 0, stableUsd: deriveStableValue(ps), goldUsd: deriveGoldValue(ps) }));
    const held = bars(true, [sol(5400), usdc(4200), paxg(true, 3)]); // $5,400 + $4,200 + $10,800 = $20,400
    const none = bars(true, [sol(5400), usdc(4200)]);
    const off = bars(false, [sol(5400), usdc(4200), paxg(false, 3)]);
    const stampedOff = bars(false, [sol(5400), usdc(4200), paxg(true, 3)]);
    const goldOnly = bars(true, [paxg(true, 3)]);
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const dash = src("components/DashboardBody.tsx");
    return (held.cryptoUsd === 5400 && near(held.cryptoPct, (5400 / 20400) * 100) && near(held.stablePct, (4200 / 20400) * 100) && near(held.goldPct, (10800 / 20400) * 100)
      && near(held.cryptoPct + held.stablePct + held.goldPct, 100)
      // No gold held: the very figures the card worked out before this change.
      && JSON.stringify(none) === JSON.stringify(before(9600, 4200)) && none.cryptoPct === 56.25
      // Switch off: PAXG is crypto, as today — two bars, no gold share, the same arithmetic as before (stamped or not).
      && JSON.stringify(off) === JSON.stringify(before(20400, 4200)) && JSON.stringify(stampedOff) === JSON.stringify(off)
      && goldOnly.goldPct === 100 && goldOnly.cryptoPct === 0 && goldOnly.stablePct === 0
      && JSON.stringify(dashboardCurrentBars({ wholeTotalUsd: 0, stableUsd: 0, goldUsd: 0 })) === JSON.stringify(before(0, 0))
      // The card draws from this one function (source not present in every runner).
      && (!dash || (/const \{ cryptoUsd, cryptoPct, stablePct, goldPct \} = dashboardCurrentBars\(\{ wholeTotalUsd: wholeTotal, stableUsd, goldUsd \}\);/.test(dash)
        && /allocationRow\(ALLOCATION_LABEL_CRYPTO, showAllocation \? cryptoPct : null/.test(dash) && /allocationRow\(ALLOCATION_LABEL_STABLES, showAllocation \? stablePct : null/.test(dash)))) || JSON.stringify({ held, none, off });
  });

  return checks;
}
