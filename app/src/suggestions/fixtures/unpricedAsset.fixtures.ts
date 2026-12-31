/**
 * AN ASSET WITH NO PRICE NO LONGER HOLDS THE REBALANCE CARD GREY FOR AS LONG AS IT IS HELD (owner, 2026-12-30: "As you
 * recommend" — wallet/verifiedTokenIdentity.ts, UNPRICED_ASSET_RECORD). Two things, for ALL users (no gold switch here):
 *
 *   C. a staked-SOL token from Sanctum's list (not one of the app's own) with no sourced price is left out of the TOTALS
 *      only: it blocks nothing, stays a staking row with its own actions, is never a Sell / Burn candidate, and is counted
 *      again on the read that prices it;
 *   B. what still greys the card names the asset on its button.
 *
 * NARROWED THE SAME DAY, AFTER REVIEW (UNPRICED_ASSET_RECORD.narrowedAfterReview — the builder's proposal, the owner has
 * not seen it): C holds only on a read where every price source ANSWERED and none had a price (the row's
 * `noPriceConfirmed`). A failed price call, or a row that does not say, leaves the token counted: UA-9 to UA-12.
 *
 * WORDING AMENDED 2026-12-31 (UNPRICED_ASSET_RECORD.wordingAmended20261231; the owner: "this JUP has no price right now, so we
 * can’t measure your portfolio to size this swap."): the sentences on the button end "…, so we can’t measure your portfolio to
 * size this swap." They ended "…, so we can’t size this swap." Every pin below is the amended sentence; UA-8 pins both the
 * approval of 2026-12-30, kept as it was, and the amendment.
 *
 * The rail checks run the real rail on the gallery's own round figures (SOL $150). No network (UA-9 to UA-11 hand the
 * real price read canned answers in place of `fetch`). No real wallet address.
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import type { WalletPosition } from "../../wallet/walletPosition";
import { lookupMint } from "../../wallet/walletPosition";
import type { SavedGoal } from "../../types/goal";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { rebalanceUnpricedReason } from "../rebalanceSuggestion";
import { lstExitSuggestionId } from "../lstExitSuggestion";
import { lstConvertEntry, lstRowOf } from "../swapExecution/lstSwapEntry";
import { UNPRICED_ASSET_RECORD, isLeftOutToken, isUnpricedListLst, splitCountedPositions } from "../../wallet/verifiedTokenIdentity";
import { computePortfolioCompleteness } from "../../wallet/portfolioCompleteness";
import { getStakedPositions } from "../../wallet/walletSummary";
import { buildLeftOutCleanupRail, isBurnCandidate, isCleanupCandidate, leftOutDrawerAction } from "../../tokenCleanup/leftOutCleanupRail";
import { REBALANCE_UNPRICED_REASON, leftOutTokensNote, rebalanceUnpricedNamedReason, unpricedTokensNote } from "../../state/approvedCopy";
import { earningAssetsRows } from "../../components/earningAssetsRows";
import { fetchTokenPrices, SOL_MINT } from "../../wallet/tokenPrices";
import { applyPrice } from "../../wallet/portfolioPositionDerivation";
import { rwaGallerySol as sol, rwaGalleryUsdc as usdc } from "../../pages/rwaTargetTestingScenarios";

const src = (rel: string): string => { try { return readFileSync(`src/${rel}`, "utf8"); } catch { return ""; } };
const NOW = Date.parse("2026-12-07T10:00:00Z");
/** Binance Staked SOL: on Sanctum's list, not one of the app's own. */
const BNSOL = "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85";
const JITOSOL = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

/**
 * A Sanctum-list row as the wallet read builds it (portfolioPositionDerivation.ts): named from the list, no value until a
 * price arrives. With no value it is the row of a read on which EVERY PRICE SOURCE ANSWERED AND NONE HAD A PRICE
 * (`noPriceConfirmed: true`, as applyPrice marks it — UA-9 builds the same row through the real price read). The row of a
 * read whose price call failed, or of a row that does not say: `unconfirmed` below.
 */
export const listLst = (tokens: number, valueUsd: number | null, o: Partial<WalletPosition> = {}): WalletPosition => ({
  id: `mint-${BNSOL}`, source: "sanctum", type: "lst", symbol: "BNSOL", name: "Binance Staked SOL", mint: BNSOL, lstProgram: "Spl",
  amount: String(Math.round(tokens * 1e9)), uiAmount: tokens, decimals: 9, detection: "recognized_lst_mint",
  valueUsd, ...(valueUsd != null ? { priceUsd: valueUsd / tokens } : { noPriceConfirmed: true }), apy: null, ...o,
} as WalletPosition);
/** The same row with no value and NO mark: exactly what every such row was before the mark existed. */
const unconfirmed = (tokens: number): WalletPosition => { const { noPriceConfirmed: _mark, ...row } = listLst(tokens, null); return row as WalletPosition; };
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** What one price feed does on a read: an answer (its JSON body), an error status, or no connection at all. */
type FeedReply = { body: unknown } | { status: number } | "unreachable";
/**
 * THE REAL PRICE READ (wallet/tokenPrices.ts) with canned feed answers in place of the network, then THE REAL applyPrice on
 * the list token's row — the two steps the wallet read takes. SOL and USDC keep the gallery's own figures.
 */
async function readWith(llama: FeedReply, jupiter: FeedReply, tokens: number): Promise<{ row: WalletPosition; priced: string[]; confirmed: string[] }> {
  const real = globalThis.fetch;
  const reply = (r: FeedReply) => (r === "unreachable" ? Promise.reject(new Error("fetch failed")) : Promise.resolve({ ok: !("status" in r), status: "status" in r ? r.status : 200, json: async () => ("body" in r ? r.body : {}) } as Response));
  globalThis.fetch = ((url: unknown) => reply(String(url).includes("llama") ? llama : jupiter)) as typeof fetch;
  try {
    const { prices, confirmedNoPrice } = await fetchTokenPrices([SOL_MINT, USDC, BNSOL]);
    return { row: applyPrice(unconfirmed(tokens), prices, confirmedNoPrice), priced: [...prices.keys()].map((m) => (m === SOL_MINT ? "SOL" : m === USDC ? "USDC" : "BNSOL")), confirmed: [...confirmedNoPrice].map((m) => (m === BNSOL ? "BNSOL" : "other")) };
  } finally { globalThis.fetch = real; }
}
/** DefiLlama's answer for SOL and USDC, with no entry for BNSOL; and Jupiter's, the same. */
const LLAMA_OTHERS = { coins: { [`solana:${SOL_MINT}`]: { price: 150, confidence: 0.99 }, [`solana:${USDC}`]: { price: 1, confidence: 0.99 } } };
const JUP_OTHERS = { [SOL_MINT]: { usdPrice: 150, priceChange24h: 1 }, [USDC]: { usdPrice: 1 } };
/** One of the app's own staked-SOL tokens, with no price on this read. */
const jitoNoPrice: WalletPosition = { id: `mint-${JITOSOL}`, source: "jito", type: "lst", symbol: "JitoSOL", name: "Jito Staked SOL", mint: JITOSOL, protocol: "Jito", amount: "20000000000", uiAmount: 20, decimals: 9, detection: "recognized_lst_mint", valueUsd: null, apy: null } as WalletPosition;
/** A registry token with no price on this read. */
const jupNoPrice: WalletPosition = { id: `mint-${JUP}`, source: "wallet", type: "token", symbol: "JUP", name: "Jupiter", mint: JUP, amount: "1000000", uiAmount: 1, decimals: 6, detection: "direct_wallet_balance", valueUsd: null, apy: null } as WalletPosition;
/** A token nobody verified, with a quoted value. */
const unverified: WalletPosition = { id: "mint-Unverified1111111111111111111111111111111111", source: "wallet", type: "token", symbol: "Unve…1111", name: "Unknown token", mint: "Unverified1111111111111111111111111111111111", amount: "5000000", uiAmount: 5, decimals: 6, detection: "direct_wallet_balance", valueUsd: 900, priceUsd: 180, apy: null } as WalletPosition;

const GOAL = { ...DEMO_GOAL } as SavedGoal;
/** The real rail over what the wallet hook hands on: the COUNTED positions, and the left-out rows for the clean-up. */
const rail = (read: WalletPosition[]) => {
  const split = splitCountedPositions(read);
  return { split, data: deriveRailSuggestions({ positions: split.counted, pricedAsOf: NOW, goal: GOAL, dataMode: "real_wallet", marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW }) };
};
const rebalance = (read: WalletPosition[]) => rail(read).data.cards.find((c) => c.id === "rebalance_to_plan");
/** The greyed crypto / stablecoin Rebalance card's sentence and action line, spelled out (owner, 2026-12-31: "3. Agree"; state/approvedCopy.ts). */
const GREY_SAYS = "Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price.", GREY_LINE = "Swap between crypto and stablecoins";
const WHY = (symbol: string, others = 0) => (others > 0 ? `${symbol} and ${others} more have no price right now, so we can\u2019t measure your portfolio to size this swap.` : `${symbol} has no price right now, so we can\u2019t measure your portfolio to size this swap.`);

export async function runUnpricedAssetFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, fn: () => boolean | string) => {
    try { const r = fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  add("UA-1: WHICH TOKEN — a staked-SOL token from Sanctum's list, held, with no sourced price, and not one of the app's own: BNSOL with no value is; priced it is not; nor an empty row, JitoSOL with no price (the app's own, whatever its source says), a registry token with no price, or a token nobody verified; the split puts it in `unpriced` only — never among the counted positions, never among the tokens we couldn't verify — and unchanged but for its value", () => {
    const row = listLst(12, null), got = [row, listLst(12, 2400), listLst(0, null, { amount: "0" }), jitoNoPrice, { ...jitoNoPrice, source: "sanctum" } as WalletPosition, jupNoPrice, unverified].map(isUnpricedListLst).join();
    const split = splitCountedPositions([sol(26000), usdc(4000), row, jitoNoPrice, jupNoPrice, unverified]);
    const ids = (ps: WalletPosition[]) => ps.map((p) => p.symbol).join();
    return (lookupMint(BNSOL) == null && lookupMint(JITOSOL) != null && got === "true,false,false,false,false,false,false" && !isLeftOutToken(row)
      && ids(split.counted) === "SOL,USDC,JitoSOL,JUP" && ids(split.unpriced) === "BNSOL" && split.leftOut.length === 1 && split.leftOut[0].valueUsd === null
      && JSON.stringify(split.unpriced[0]) === JSON.stringify({ ...row, valueUsd: null, priceUsd: null })) || `${got} | ${ids(split.counted)} | ${ids(split.unpriced)} | ${split.leftOut.length}`;
  });

  add("UA-2: LEFT OUT OF THE TOTALS, AND REBALANCE IS NOT GREY — WHOLE ENGINE: SOL $26,000 + USDC $4,000 + 12 BNSOL with no price → the very same cards, review and completeness as the wallet without the token: the Rebalance card can be acted on and is sized on the rest; nothing is unresolved (net worth, allocation: complete), so On Track, Trim and the position review are not held back either. Fed to the engine unsplit — as it arrived until 2026-12-30 — the same token greys the card", () => {
    const withToken = rail([sol(26000), usdc(4000), listLst(12, null)]), without = rail([sol(26000), usdc(4000)]);
    const card = withToken.data.cards.find((c) => c.id === "rebalance_to_plan");
    const done = computePortfolioCompleteness(withToken.split.counted, { requiredBufferUsd: 0 });
    const unsplit = deriveRailSuggestions({ positions: [sol(26000), usdc(4000), listLst(12, null)], pricedAsOf: NOW, goal: GOAL, dataMode: "real_wallet", marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW }).cards.find((c) => c.id === "rebalance_to_plan");
    if (!card || card.status === "disabled" || card.disabled_reason_text) return `the card: ${JSON.stringify(card)}`;
    if (JSON.stringify(withToken.data.cards) !== JSON.stringify(without.data.cards) || JSON.stringify(withToken.data.reviewDetailsById) !== JSON.stringify(without.data.reviewDetailsById)) return "the token changed a card";
    if (done.netWorthState !== "complete" || done.allocationState !== "complete" || done.hasUnknownMagnitudeValue) return `completeness: ${done.netWorthState} / ${done.allocationState}`;
    return (unsplit?.status === "disabled" && unsplit.disabled_reason_text === WHY("BNSOL")) || `unsplit: ${JSON.stringify(unsplit)}`;
  });

  add("UA-3: COUNTED AGAIN ON THE READ THAT PRICES IT — the same 12 BNSOL at $2,400: among the counted positions, nothing left out, the Rebalance measured with it (not the cards of the wallet without it), and its own Convert to SOL card is back (it needs a price to be sized; with no price there was none, as before)", () => {
    const priced = rail([sol(26000), usdc(4000), listLst(12, 2400)]), noPrice = rail([sol(26000), usdc(4000), listLst(12, null)]);
    const exit = lstExitSuggestionId(BNSOL);
    return (priced.split.unpriced.length === 0 && priced.split.counted.some((p) => p.mint === BNSOL && p.valueUsd === 2400)
      && JSON.stringify(priced.data.cards) !== JSON.stringify(noPrice.data.cards) && priced.data.cards.some((c) => c.id === exit) && !noPrice.data.cards.some((c) => c.id === exit)
      && rebalance([sol(26000), usdc(4000), listLst(12, 2400)])?.status !== "disabled") || JSON.stringify([priced.data.cards.map((c) => c.id), noPrice.data.cards.map((c) => c.id)]);
  });

  add("UA-4: OUT OF THE TOTALS ONLY — it is never a clean-up candidate: not for Sell, not for Burn, no drawer action, no clean-up card (with a disposition forced on it as well), and it is not handed to the clean-up at all; ITS OWN ACTIONS STAY: the row is still a liquid staking row the app can swap (Convert to SOL for its whole balance, with no dollar line), and it is still listed with the staked assets", () => {
    const { split } = rail([sol(26000), usdc(4000), listLst(12, null), unverified]);
    const row = split.unpriced[0], lst = row && lstRowOf(row);
    const forced = buildLeftOutCleanupRail({ leftOut: [...split.leftOut, row], dispositions: new Map([[row.mint as string, { kind: "burn" }]]) as never, solPriceUsd: 150, generatedAt: new Date(NOW).toISOString() });
    if (!row || isCleanupCandidate(row) || isBurnCandidate(row) || leftOutDrawerAction(row, { kind: "burn" } as never) !== null || leftOutDrawerAction(row, { kind: "sell" } as never) !== null) return "a clean-up candidate";
    if (split.leftOut.some((p) => p.mint === BNSOL) || JSON.stringify(forced).includes(BNSOL)) return "it reached the clean-up";
    if (!lst || lst.symbol !== "BNSOL" || lst.balanceRaw !== 12_000_000_000n || lst.priceUsd !== null) return `the row: ${JSON.stringify(lst, (_, v) => (typeof v === "bigint" ? String(v) : v))}`;
    const convert = lstConvertEntry(lst);
    return (convert.kind === "convert" && convert.availableRaw === 12_000_000_000n && convert.priceUsd === null && getStakedPositions(split.unpriced).length === 1) || JSON.stringify(convert, (_, v) => (typeof v === "bigint" ? String(v) : v));
  });

  add("UA-5: WHAT STILL GREYS THE CARD NAMES THE ASSET — WHOLE ENGINE: one of the app's own staked-SOL tokens with no price (JitoSOL), or a registry token (JUP), stays counted and the Rebalance card stays grey, exactly as before but for its button's words: one asset \u2192 \"JitoSOL has no price right now, so we can\u2019t measure your portfolio to size this swap.\"; several \u2192 \"JUP and 1 more have no price right now, \u2026\" (the first in the wallet read's order; the others counted once each); with BNSOL unpriced beside them it is not among the others (it is left out)", () => {
    // AMENDED 2026-12-31 (owner: "3. Agree"): the grey card reads its amended sentence above an action line that names no direction. Until then: "Your allocation may be off target." and impact_text === "".
    const grey = (extra: WalletPosition[]) => { const c = rebalance([sol(26000), usdc(4000), ...extra]); return c?.status === "disabled" && c.disabled_reason_on_hover === true && c.description === GREY_SAYS && c.impact_text === GREY_LINE ? c.disabled_reason_text : JSON.stringify(c); };
    const got = [grey([jitoNoPrice]), grey([jupNoPrice]), grey([jupNoPrice, jitoNoPrice]), grey([jitoNoPrice, jupNoPrice]), grey([jupNoPrice, { ...jupNoPrice, id: "second-account" }, jitoNoPrice]), grey([listLst(12, null), jitoNoPrice])];
    const want = [WHY("JitoSOL"), WHY("JUP"), WHY("JUP", 1), WHY("JitoSOL", 1), WHY("JUP", 1), WHY("JitoSOL")];
    return (JSON.stringify(got) === JSON.stringify(want) && splitCountedPositions([jitoNoPrice, jupNoPrice]).counted.length === 2 && rebalanceUnpricedNamedReason("JUP", 0) === WHY("JUP") && rebalanceUnpricedNamedReason("JUP", 3) === WHY("JUP", 3)) || JSON.stringify(got);
  });

  add("UA-6: WHAT IS NAMED — by the name the row shows (a verified listing's ticker); priced rows, debt and empty rows are never counted; a position inside a protocol whose value could not be read is not named (its token has a price) but counts among the others; with nothing to name the sentence of 2026-12-29 stays, with the ending of 2026-12-31", () => {
    const lending = { id: "kamino-usdc", source: "kamino", type: "protocol", symbol: "USDC", name: "Kamino Lend", amount: "5000000", uiAmount: 5, decimals: 6, valueUsd: null, apy: null } as unknown as WalletPosition;
    const listed = { ...unverified, valueUsd: null, listing: { symbol: "PYUSD", name: "PayPal USD", iconUrl: null, meme: false, stable: true, source: "jupiter_verified" } } as unknown as WalletPosition;
    const debt = { ...lending, id: "loan", side: "borrowed" } as unknown as WalletPosition, empty = { ...jupNoPrice, id: "empty", amount: "0", uiAmount: 0 } as WalletPosition;
    const got = [rebalanceUnpricedReason([sol(100), lending]), rebalanceUnpricedReason([lending, jupNoPrice, debt, empty]), rebalanceUnpricedReason([sol(100), usdc(5), debt, empty]), rebalanceUnpricedReason([{ ...listed, name: "PayPal USD" } as WalletPosition]), rebalanceUnpricedReason([unverified, { ...unverified, valueUsd: null }])];
    const OLD = "Some of your assets have no price right now, so we can\u2019t measure your portfolio to size this swap.";
    return (JSON.stringify(got) === JSON.stringify([OLD, WHY("JUP", 1), OLD, WHY("PYUSD"), OLD]) && REBALANCE_UNPRICED_REASON === OLD) || JSON.stringify(got);
  });

  add("UA-7: THE SENTENCE, AND BOTH KINDS IN ONE WALLET — \"1 token without a price isn\u2019t included in your totals.\" / \"{n} tokens without a price aren\u2019t included in your totals.\", built like the sentence for tokens we couldn\u2019t verify, which is unchanged. Staked Assets: the row is listed last with no value, the total is the counted rows' alone, and no \"unpriced\" note is set by it; the card puts the sentence after its caption, and the Portfolio page hands it the rows. A wallet with BOTH kinds has both sentences, each as approved: the unverified token goes to Liquid Assets with its own, the unpriced one to Staked Assets with this one, neither in the other's list", () => {
    const one = "1 token without a price isn\u2019t included in your totals.", three = "3 tokens without a price aren\u2019t included in your totals.";
    if (unpricedTokensNote(1) !== one || unpricedTokensNote(3) !== three || unpricedTokensNote(2) !== leftOutTokensNote(2).replace("we couldn\u2019t verify", "without a price") || unpricedTokensNote(1) !== leftOutTokensNote(1).replace("we couldn\u2019t verify", "without a price")) return "the sentence";
    if (leftOutTokensNote(1) !== "1 token we couldn\u2019t verify isn\u2019t included in your totals." || leftOutTokensNote(2) !== "2 tokens we couldn\u2019t verify aren\u2019t included in your totals.") return "the other sentence changed";
    const { split } = rail([sol(26000), usdc(4000), listLst(12, 2400, { id: "priced", symbol: "PSOL", mint: "pSo1f9nQXWgXibFtKf7NWYxb5enAM4qfP6UJSiXRQfL" }), listLst(12, null), unverified]);
    const staked = earningAssetsRows(getStakedPositions(split.counted), getStakedPositions(split.unpriced));
    if (staked.rows.map((p) => `${p.symbol} ${p.valueUsd}`).join() !== "PSOL 2400,BNSOL null" || staked.totalUsd !== 2400 || staked.anyUnpriced || staked.countedCount !== 1 || staked.leftOutNote !== one) return `staked: ${JSON.stringify(staked)}`;
    if (split.leftOut.length !== 1 || split.leftOut[0].name !== "Unknown token" || getStakedPositions(split.leftOut).length !== 0 || split.unpriced.some((p) => p.type !== "lst")) return "a row in the other card's list";
    const none = earningAssetsRows(getStakedPositions(split.counted));
    if (none.leftOutNote !== null || none.rows.length !== 1 || none.totalUsd !== 2400) return `with none: ${JSON.stringify(none)}`;
    const card = src("components/EarningAssetsCard.tsx"), page = src("components/RealWalletPortfolio.tsx"), table = src("components/PortfolioStakedAssets.tsx"), liquidCard = src("components/LiquidAssetsCard.tsx");
    return (card.includes("{leftOutNote ? ` ${leftOutNote}` : \"\"}") && card.includes("earningAssetsRows(positions, leftOut,") && card.includes("{countedCount === 0 ? \"$0\" : totalUsd != null ? usdValue(totalUsd)")
      && page.includes("unpriced={settled ? unpricedTokens : []}") && page.includes("leftOut={settled ? leftOutTokens : []}") && !/leftOut=\{[^}]*unpricedTokens/.test(page)
      && table.includes("const positions = unpriced && unpriced.length > 0 ? [...counted, ...unpriced] : counted;") && table.includes("positions={counted}\n        leftOut={unpriced}")
      && liquidCard.includes("{leftOut.length > 0 ? ` ${leftOutTokensNote(leftOut.length)}` : \"\"}") && src("wallet/useWalletPortfolio.ts").includes("positions: split.counted, leftOutTokens: split.leftOut, unpricedTokens: split.unpriced")) || "the cards are not wired as checked";
  });

  add("UA-8: THE RECORD — the owner's words and the recommendation as put to the owner; the caption approved 2026-12-30 is the one the app shows, character for character; the two sentences that name the asset are kept as approved 2026-12-30 and AMENDED 2026-12-31 in the owner's own words (\"\u2026, so we can\u2019t measure your portfolio to size this swap.\"), and it is the amended ones the app shows, character for character; the sentence for when nothing can be named carries the same ending, recorded as the builder's (told to the owner, not objected to), not as the owner's words; THE NARROWING IS RECORDED AS THE BUILDER'S, NOT THE OWNER'S: dated 2026-12-30, \"proposed by the builder after review, needs owner confirmation\", not seen by the owner, with no new wording, and it is also listed among what needs the owner's approval; so is what \"answered\" means (a usable price for at least one mint asked), and the case it leaves open (a source that omits the token only) is named, with where it is closed; the server's rule that closes it (left out only if never seen priced in this wallet's stored read) is recorded the same way, as a proposal the owner has not seen, with its limits", () => {
    const r = UNPRICED_ASSET_RECORD, n = r.narrowedAfterReview, a = r.wordingAmended20261231;
    if (n.date !== "2026-12-30" || n.status !== "proposed by the builder after review, needs owner confirmation" || n.ownerHasSeenIt !== false || !n.narrowing.startsWith("The token is left out ONLY when, on that read, every price source asked for its mint answered and none had a price for it.")
      || !n.wordingUsed.startsWith("None new.") || !n.how.includes("noPriceConfirmed")
      || !n.answeredMeans.startsWith("A source has ANSWERED a read only when its reply carries a usable price for at least one of the mints asked on that read.") || !n.answeredMeans.includes("null or unusable") || !n.stillLeftOpenHere.includes("DOES still confirm") || !n.stillLeftOpenHere.includes("never seen priced in this wallet") || !n.stillLeftOpenHere.includes("not built in this file") || n.neverSeenPricedOnTheServer.status !== n.status || n.neverSeenPricedOnTheServer.ownerHasSeenIt !== false || !n.neverSeenPricedOnTheServer.rule.includes("ONLY if this wallet's stored read has never shown it with a price") || !n.neverSeenPricedOnTheServer.how.includes("pricedBefore") || !n.neverSeenPricedOnTheServer.limits.includes("sold completely and bought again") || n.neverSeenPricedOnTheServer.wordingUsed !== "None new." || !r.proposedNeedsOwnerApproval[3].includes("narrowedAfterReview") || "ownerWords" in n) return "the narrowing is not recorded as a proposal";
    return (r.decidedAt === "2026-12-30" && r.decidedByRole === "ws_product_owner" && r.ownerWords === "As you recommend" && r.recommendationAsPutToOwner.startsWith("Treat such a token like any other token without a price: leave it out of the totals, so it never blocks")
      && r.approvedWording.caption[0] === unpricedTokensNote(1) && r.approvedWording.caption[1].replace("{n}", "4") === unpricedTokensNote(4)
      // The approval of 2026-12-30 is kept as it was given; what the app shows is the amendment of 2026-12-31.
      && r.approvedWording.oneAsset === "{SYMBOL} has no price right now, so we can\u2019t size this swap." && r.approvedWording.severalAssets === "{SYMBOL} and {n} more have no price right now, so we can\u2019t size this swap."
      && a.date === "2026-12-31" && a.decidedByRole === "ws_product_owner" && a.ownerWordsOnSeeingIt === "but we are telling to swap paxg to usdc" && a.ownerWords === "this JUP has no price right now, so we can\u2019t measure your portfolio to size this swap."
      && a.amends.join() === "approvedWording.oneAsset,approvedWording.severalAssets" && a.ownerWords === `this ${a.oneAsset.replace("{SYMBOL}", "JUP")}`
      && a.oneAsset.replace("{SYMBOL}", "JUP") === rebalanceUnpricedNamedReason("JUP", 0) && a.severalAssets.replace("{SYMBOL}", "JUP").replace("{n}", "2") === rebalanceUnpricedNamedReason("JUP", 2)
      && a.oneAsset === r.approvedWording.oneAsset.replace("so we can\u2019t size", "so we can\u2019t measure your portfolio to size") && a.severalAssets === r.approvedWording.severalAssets.replace("so we can\u2019t size", "so we can\u2019t measure your portfolio to size")
      && a.noneNamed.sentence === REBALANCE_UNPRICED_REASON && a.noneNamed.status === "same ending applied by the builder, told to the owner 2026-12-31, not objected to" && !("ownerWords" in a.noneNamed)
      && r.built.length === 2 && r.proposedNeedsOwnerApproval.length === 4) || "the record drifted";
  });

  // ── NARROWED AFTER REVIEW (the builder's proposal; UNPRICED_ASSET_RECORD.narrowedAfterReview). The price read is the real one. ──
  const answeredNoPrice = await readWith({ body: LLAMA_OTHERS }, { body: JUP_OTHERS }, 12);
  const BIG = 250, BIG_USD = 50_000;
  const failures: Array<[string, FeedReply, FeedReply]> = [
    ["Jupiter unreachable", { body: LLAMA_OTHERS }, "unreachable"],
    ["Jupiter answers 429", { body: LLAMA_OTHERS }, { status: 429 }],
    ["Jupiter sends something that is not an answer", { body: LLAMA_OTHERS }, { body: [] }],
    ["DefiLlama unreachable", "unreachable", { body: JUP_OTHERS }],
    ["DefiLlama answers 500", { status: 500 }, { body: JUP_OTHERS }],
    ["DefiLlama answers without its list", { body: {} }, { body: JUP_OTHERS }],
    ["both unreachable", "unreachable", "unreachable"],
    ["DefiLlama has a price it is not confident of (refused), Jupiter has none", { body: { coins: { ...LLAMA_OTHERS.coins, [`solana:${BNSOL}`]: { price: 200, confidence: 0.4 } } } }, { body: JUP_OTHERS }],
    // HTTP 200 IS NOT AN ANSWER BY ITSELF (2026-12-30, later): a body with no usable price for any mint asked says nothing.
    ["Jupiter answers 200 with an empty body", { body: LLAMA_OTHERS }, { body: {} }],
    ["Jupiter answers 200 with an error-shaped body", { body: LLAMA_OTHERS }, { body: { error: "Too many requests", code: 429 } }],
    ["Jupiter answers 200 with the token's entry null", { body: LLAMA_OTHERS }, { body: { ...JUP_OTHERS, [BNSOL]: null } }],
    ["DefiLlama answers 200 with an empty list, Jupiter prices SOL only", { body: { coins: {} } }, { body: { [SOL_MINT]: { usdPrice: 150, priceChange24h: 1 } } }],
  ];
  const failedReads: Array<{ what: string; row: WalletPosition; confirmed: string[] }> = [];
  for (const [what, llama, jupiter] of failures) failedReads.push({ what, ...(await readWith(llama, jupiter, BIG)) });
  const pricedByJupiter = await readWith({ body: LLAMA_OTHERS }, { body: { ...JUP_OTHERS, [BNSOL]: { usdPrice: 200 } } }, BIG);
  const unsplitRail = (read: WalletPosition[]) => deriveRailSuggestions({ positions: read, pricedAsOf: NOW, goal: GOAL, dataMode: "real_wallet", marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW });

  /** The engine's answer: every card and every review. (The rest of the rail's result carries the time it was worked out.) */
  const sameAnswer = (x: ReturnType<typeof unsplitRail>, y: ReturnType<typeof unsplitRail>) => JSON.stringify([x.cards, x.reviewDetailsById]) === JSON.stringify([y.cards, y.reviewDetailsById]);

  add("UA-9: (1) THE FEEDS ANSWERED AND NONE HAD A PRICE \u2192 LEFT OUT, REBALANCE ACTIVE \u2014 THE REAL PRICE READ: DefiLlama and Jupiter both answer for SOL, USDC and BNSOL with no entry for BNSOL \u2192 SOL and USDC are priced, BNSOL alone is confirmed to have no price, applyPrice marks its row `noPriceConfirmed: true` (the row UA-1 to UA-7 use, to the character), and the wallet is the one the owner approved: the token in `unpriced`, the Rebalance card active, every card the same as without the token", () => {
    const { row, priced, confirmed } = answeredNoPrice;
    if (priced.join() !== "SOL,USDC" || confirmed.join() !== "BNSOL" || row.noPriceConfirmed !== true || row.valueUsd != null) return `the read: ${priced} | ${confirmed} | ${JSON.stringify(row)}`;
    if (JSON.stringify(row) !== JSON.stringify(listLst(12, null)) && JSON.stringify(Object.entries(row).sort()) !== JSON.stringify(Object.entries(listLst(12, null)).sort())) return `not the row the other checks use: ${JSON.stringify(row)}`;
    const withToken = rail([sol(26000), usdc(4000), row]), without = rail([sol(26000), usdc(4000)]);
    const card = withToken.data.cards.find((c) => c.id === "rebalance_to_plan");
    return (withToken.split.unpriced.length === 1 && withToken.split.counted.length === 2 && !!card && card.status !== "disabled" && !card.disabled_reason_text && JSON.stringify(withToken.data.cards) === JSON.stringify(without.data.cards)) || `the card: ${JSON.stringify(card)}`;
  });

  add("UA-10: (2) A PRICE FEED FAILED \u2192 COUNTED, THE GREY CARD THAT NAMES IT, TOTALS AS BEFORE 2026-12-30 \u2014 THE REAL PRICE READ, twelve ways (Jupiter or DefiLlama unreachable, an error status, an answer that is not one, both down, a DefiLlama price refused for low confidence; and four HTTP 200 answers that say nothing about the mints asked: Jupiter's body empty, error-shaped, or with the token's own entry null, and DefiLlama's list empty while Jupiter prices SOL only): SOL $26,000 + USDC $4,000 + 250 BNSOL, a holding of $50,000 whenever Jupiter prices it (it does here when it answers: counted at $50,000). On the failed read NOTHING is confirmed, the row carries no mark, it is NOT left out, and the whole engine's answer (every card, every review) is the one it gave before 2026-12-30 (the read fed to it unsplit), to the character: the Rebalance card grey, \"BNSOL has no price right now, so we can\u2019t measure your portfolio to size this swap.\", net worth unresolved, the token an ordinary counted row of Staked Assets with no \"without a price\" sentence \u2014 never an active Rebalance sized on a portfolio missing the $50,000", () => {
    if (pricedByJupiter.row.valueUsd !== BIG_USD || pricedByJupiter.row.noPriceConfirmed !== undefined || pricedByJupiter.confirmed.length !== 0 || splitCountedPositions([pricedByJupiter.row]).counted.length !== 1) return `when Jupiter answers: ${JSON.stringify(pricedByJupiter)}`;
    for (const { what, row, confirmed } of failedReads) {
      if (confirmed.length !== 0 || "noPriceConfirmed" in row || row.valueUsd != null) return `${what}: ${confirmed} | ${JSON.stringify(row)}`;
      const read = [sol(26000), usdc(4000), row], got = rail(read), before = unsplitRail(read);
      if (got.split.unpriced.length !== 0 || got.split.leftOut.length !== 0 || got.split.counted.length !== 3 || isUnpricedListLst(row)) return `${what}: left out`;
      const card = got.data.cards.find((c) => c.id === "rebalance_to_plan");
      // (Its sentence and its action line: the owner's of 2026-12-31, "3. Agree". Until then the line was empty.)
      if (card?.status !== "disabled" || card.disabled_reason_text !== WHY("BNSOL") || card.disabled_reason_on_hover !== true || card.description !== GREY_SAYS || card.impact_text !== GREY_LINE) return `${what}: the card is ${JSON.stringify(card)}`;
      if (!sameAnswer(got.data, before)) return `${what}: not the engine's answer of before 2026-12-30`;
      const done = computePortfolioCompleteness(got.split.counted, { requiredBufferUsd: 0 });
      if (done.netWorthState === "complete" || !done.hasUnknownMagnitudeValue) return `${what}: completeness ${done.netWorthState}`;
      const staked = earningAssetsRows(getStakedPositions(got.split.counted), getStakedPositions(got.split.unpriced));
      if (staked.leftOutNote !== null || staked.rows.map((p) => `${p.symbol} ${p.valueUsd}`).join() !== "BNSOL null" || staked.countedCount !== 1) return `${what}: Staked Assets ${JSON.stringify(staked)}`;
    }
    return failedReads.length === 12 || "not every failure was read";
  });

  add("UA-11: (3) NO INFORMATION \u2192 COUNTED \u2014 a row that does not say whether the price sources answered (a row stored before the mark existed: no such field), or says anything but `true` (false, null, \"true\", 1), is not left out: the grey card that names it, the engine's answer of before 2026-12-30. THE MARK TRAVELS WITH THE ROW: stored as JSON and read back, the marked row is still left out and the unmarked one still counted. A LATER PRICING PASS OWNS THE MARK: applyPrice with a price takes it off (the row is counted, valued); with no answer about the mint (no set, or a set without it) it takes it off too; only a pass that confirms it again keeps it", () => {
    const bare = unconfirmed(12);
    if ("noPriceConfirmed" in bare || JSON.stringify({ ...bare, noPriceConfirmed: true }) === JSON.stringify(bare)) return "the unmarked row is marked";
    for (const mark of [undefined, false, null, "true", 1]) {
      const row = (mark === undefined ? bare : { ...bare, noPriceConfirmed: mark }) as WalletPosition, read = [sol(26000), usdc(4000), row], got = rail(read);
      const card = got.data.cards.find((c) => c.id === "rebalance_to_plan");
      if (isUnpricedListLst(row) || got.split.unpriced.length !== 0 || got.split.counted.length !== 3 || card?.status !== "disabled" || card.disabled_reason_text !== WHY("BNSOL") || !sameAnswer(got.data, unsplitRail(read))) return `mark ${String(mark)}: ${JSON.stringify(card)}`;
    }
    const stored = JSON.parse(JSON.stringify([sol(26000), usdc(4000), listLst(12, null)])) as WalletPosition[], storedBare = JSON.parse(JSON.stringify([sol(26000), usdc(4000), bare])) as WalletPosition[];
    if (splitCountedPositions(stored).unpriced.length !== 1 || rebalance(stored)?.status === "disabled" || splitCountedPositions(storedBare).unpriced.length !== 0 || rebalance(storedBare)?.status !== "disabled") return "the mark did not travel with the stored row";
    const marked = listLst(12, null), repriced = applyPrice(marked, new Map([[BNSOL, { priceUsd: 200 }]]), new Set()), noAnswer = applyPrice(marked, new Map()), otherMint = applyPrice(marked, new Map(), new Set([USDC])), again = applyPrice(marked, new Map(), new Set([BNSOL]));
    return (repriced.valueUsd === 2400 && !("noPriceConfirmed" in repriced) && !("noPriceConfirmed" in noAnswer) && !("noPriceConfirmed" in otherMint) && again.noPriceConfirmed === true && marked.noPriceConfirmed === true
      && !isUnpricedListLst(repriced) && !isUnpricedListLst(noAnswer) && isUnpricedListLst(again)) || JSON.stringify([repriced, noAnswer, otherMint, again]);
  });

  add("UA-12: THE COUNT OF OTHERS INCLUDES A HUBBLE LOAN WITH NO VALUE, AND THE WIRING \u2014 a Hubble collateral row's amount is a phrase (\"0.5 SOL\"), so it holds something when a collateral leg does: beside JUP with no price the button says \"JUP and 1 more \u2026\" (it said \"JUP \u2026\" alone); alone it is not named (the sentence of 2026-12-29); with an empty collateral leg, or as debt, it is not counted. One balance test, the completeness assessment's (walletPosition.ts, positionHoldsBalance). The lines that carry the narrowing are in place: the price read confirms only when both feeds answered (each with a usable price for at least one mint asked) and neither has an entry, the wallet read hands that to applyPrice, and isUnpricedListLst requires the mark", () => {
    const hubble = (ui: number, o: Partial<WalletPosition> = {}) => ({ id: "hubble-loan-1", source: "hubble", type: "protocol", symbol: "SOL", name: "Hubble Collateral", protocol: "Hubble", amount: `${ui} SOL`, amountNote: "No debt", legs: [{ mint: SOL_MINT, uiAmount: ui }], detection: "protocol_api", valueUsd: null, apy: null, ...o } as unknown as WalletPosition);
    const OLD = "Some of your assets have no price right now, so we can\u2019t measure your portfolio to size this swap.";
    const got = [rebalanceUnpricedReason([sol(100), jupNoPrice, hubble(0.5)]), rebalanceUnpricedReason([sol(100), hubble(0.5)]), rebalanceUnpricedReason([sol(100), jupNoPrice, hubble(0)]), rebalanceUnpricedReason([sol(100), jupNoPrice, hubble(0.5, { side: "borrowed" } as never)]), rebalanceUnpricedReason([sol(100), jupNoPrice, hubble(0.5, { valueUsd: 75 })])];
    if (JSON.stringify(got) !== JSON.stringify([WHY("JUP", 1), OLD, WHY("JUP"), WHY("JUP"), WHY("JUP")])) return JSON.stringify(got);
    const identity = src("wallet/verifiedTokenIdentity.ts"), completeness = src("wallet/portfolioCompleteness.ts"), prices = src("wallet/tokenPrices.ts"), hook = src("wallet/useWalletPortfolio.ts"), derivation = src("wallet/portfolioPositionDerivation.ts");
    return (identity.includes("    if (!positionHoldsBalance(p)) continue;\n") && completeness.includes("const hasBalance = positionHoldsBalance;\n") && identity.includes("  if (p.noPriceConfirmed !== true) return false;\n")
      && prices.includes("      if (bothAnswered && !hasEntry(coins, \"solana:\" + m) && !hasEntry(jup, m)) confirmedNoPrice.add(m);\n") && prices.includes("  const bothAnswered = llamaAnswered && jupAnswered;\n")
      && prices.includes("  const llamaAnswered = unique.some((m) => isFigure(coins[\"solana:\" + m]?.price));\n") && prices.includes("  const jupAnswered = unique.some((m) => isFigure(jup[m]?.usdPrice));\n")
      && hook.includes("priceFeesEarned(applyPrice(p, prices, confirmedNoPrice), prices)") && hook.includes(".catch(() => ({ prices: new Map<string, { priceUsd: number; change24hPct?: number }>(), confirmedNoPrice: new Set<string>() }));")
      && derivation.includes("    if (!pi && confirmedNoPrice?.has(mint)) return p.noPriceConfirmed === true ? p : { ...p, noPriceConfirmed: true };\n")) || "the lines are not as checked";
  });

  return checks;
}
