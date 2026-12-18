/**
 * stsolExit.fixtures — the stSOL exit (owner decision, Ashot 2026-12-18: "yes" to items 1–3; item 4 is an operator script).
 *   LDO-1  Lido's state account decodes to its backing (the real 90 bytes read 2026-12-18: 1.296277, epoch 1109), and
 *          anything that is not that account decodes to nothing
 *   LDO-2  the gap math against the live-shaped inputs of 2026-12-18: the card (Price v3 $61.988 / $55.561 → about 14%),
 *          the review (1 stSOL → 1.116340506 SOL: about 14%, 0.18 SOL; 700 stSOL → 772.901354313 SOL: about 15%, 134 SOL)
 *   LDO-3  the backing is read on the SERVER, from one account; a failed read leaves nothing (no old reading carried),
 *          and the app hides a reading older than 20 minutes or outside 1–2 SOL
 *   LDO-4  the card: stSOL only — the approved text with the percentage and the "Below Lido's backing" figure after
 *          "You hold"; a failed read (or no SOL price) hides the figure and drops the percentage; a read with no gap of 1%
 *          (or the market at or above the backing) hides the figure and drops the comparison; other tokens unchanged
 *   LDO-5  the rank is unchanged: category, is_top_pick, scores and the Keep signature are the same with or without a gap
 *   LDO-6  the review row: stSOL → SOL only, its own row after Total cost (never added to it), hidden without a backing;
 *          the live figure comes from our server, polled only for an stSOL sale; Demo uses the demo sample its card used
 *   LDO-7  the refusal texts: stSOL's two (row, card), with and without figures; every other token keeps the approved
 *          2026-12-16 text; the row and the card pass their place
 *   LDO-8  no call to Sanctum's legacy fly.dev quote host anywhere (app source, scripts, the operator watch script)
 *   LDO-9  the walkthrough states show the new figures truthfully (no 72.806%, no sale at full backing), and the new
 *          states exist: backing not read, too large (row and card); each note quotes the row the screen shows
 *   LDO-10 the copy is recorded: approved vs new wording, the amendments quote the old text; the stale comment is gone
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PublicKey } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import {
  LIDO_SOLIDO_PROGRAM_ID, LIDO_STATE_ACCOUNT, STSOL_MINT, backingGapPct, decodeLidoExchangeRate, formatSolLost, stsolCardGap, stsolReviewGap,
} from "../stsolBackingGap";
import { deriveLstExitSuggestions, lstExitSuggestionId } from "../lstExitSuggestion";
import { CATEGORY_PRIORITY } from "../topPick";
import {
  LST_EXIT_STSOL_DESCRIPTION, LST_EXIT_STSOL_DESCRIPTION_NO_GAP, LST_TOO_COSTLY_HEADING, STSOL_BACKING_GAP_LABEL, lstTooCostlyBody, stsolBackingGapReviewValue, stsolTooCostlyBody,
} from "../../state/approvedCopy";
import {
  MARKET_DATA_MAX_AGE_MS, NO_LIVE_MARKET_FIGURES, liveMarketFigures, parseMarketData, type LidoBackingFigure, type LiveMarketFigures, type MarketData,
} from "../marketData/marketDataContracts";
import { DEMO_LIVE_MARKET_FIGURES } from "../marketData/demoMarketFigures";
import { createMarketDataService, type MarketDataRpc } from "../../server/marketData/marketDataService";
import { lstSwapRefusal, buildLstSwapLeg, lstConvertEntry, lstRowOf, formatRefusalPct } from "../swapExecution/lstSwapEntry";
import { STAKE_STATES, buildStakeWalkthroughRail } from "../../pages/stakeWalkthroughFixtures";
import { SANCTUM_STATES, sanctumWalkthroughQuoteFetcher } from "../../pages/sanctumWalkthroughFixtures";
import { stsolWalkthroughQuoteFetcher } from "../../pages/stakeWalkthroughFixtures";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { EngineSuggestion } from "../engineTypes";
import { derivePositionOptimizationAssessment } from "../positionOptimizationAssessment";
import { buildPositionOptimizationCardFromAssessment } from "../positionOptimizationSuggestion";
import { cleanIconUrl } from "../../wallet/tokenListings";
import { stsolHeldAt } from "../../pages/stakeWalkthroughFixtures";

/** Lido's state account, first 90 bytes, read from api.mainnet-beta.solana.com at slot 482,922,755 (2026-12-18). Public chain data. */
const LIDO_STATE_90 = "AQHkxmFF7XfyazBGsxbkicIpBzm78qCfA6yJTPXqXFgDcGJxy3EZR2udzgDYFcj/MV/Iv30oSGM9NJQq39U18t7+VQQAAAAAAAC5HHAcMSQAAGIWsSbqLgAA";
const HSOL = "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A";
const SOL = "So11111111111111111111111111111111111111112";
const READ_AT = "2026-12-18T08:00:00.000Z";
const BACKING: LidoBackingFigure = { solPerStSol: 51_583.20636477 / 39_793.349106873, computedInEpoch: 1109, observedAt: READ_AT };

const listToken = (mint: string, symbol: string, program: string, tokens: number, price: number): WalletPosition => ({
  id: `mint-${mint}`, source: "sanctum", type: "lst", symbol, name: symbol, mint, protocol: program === "Lido" ? "Lido" : "Sanctum", lstProgram: program,
  amount: String(Math.round(tokens * 1e9)), uiAmount: tokens, decimals: 9, detection: "recognized_lst_mint", priceUsd: price, valueUsd: tokens * price, apy: null,
}) as unknown as WalletPosition;

function exits(positions: WalletPosition[], lidoBacking: LidoBackingFigure | null | undefined): EngineSuggestion[] {
  const base = inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions });
  // undefined: the figures of a server that predates the section (no `lidoBacking` at all).
  const liveMarket: LiveMarketFigures = lidoBacking === undefined ? { ...NO_LIVE_MARKET_FIGURES } : { ...NO_LIVE_MARKET_FIGURES, lidoBacking };
  if (lidoBacking === undefined) delete liveMarket.lidoBacking;
  return deriveLstExitSuggestions({ ...base, liveMarket }, FIXTURE_GENERATED_AT);
}

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    return statSync(p).isDirectory() ? filesUnder(p) : /\.(ts|tsx|mts|mjs|js|json)$/.test(name) ? [p] : [];
  });
}

export async function runStsolExitFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const read = (rel: string) => readFileSync(join(root, rel), "utf8");
  const mintBytes = new PublicKey(STSOL_MINT).toBytes();

  /* LDO-1 */
  const bytes = new Uint8Array(Buffer.from(LIDO_STATE_90, "base64"));
  const rate = decodeLidoExchangeRate({ owner: LIDO_SOLIDO_PROGRAM_ID, data: bytes }, mintBytes);
  const flipped = bytes.slice(); flipped[40] ^= 1;
  const notLido = bytes.slice(); notLido[0] = 2;
  const emptySupply = bytes.slice(); emptySupply.fill(0, 74, 82);
  add("LDO-1: Lido's state account decodes to 1.296277 SOL per stSOL, computed in epoch 1109 (the real bytes of 2026-12-18); the address is Lido's",
    rate != null && rate.computedInEpoch === 1109 && rate.stSolSupplyLamports === 39_793_349_106_873n && rate.solBalanceLamports === 51_583_206_364_770n
      && Math.abs(rate.solPerStSol - 1.2962770795) < 1e-9 && LIDO_STATE_ACCOUNT === "49Yi1TKkNyYjPAFdR9LBvoHcUjuPX4Df5T5yv39w2XTn",
    JSON.stringify(rate, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  add("LDO-1: not that account → nothing: another owner, another mint, not a Lido instance, too short, an empty supply",
    decodeLidoExchangeRate({ owner: "11111111111111111111111111111111", data: bytes }, mintBytes) == null
      && decodeLidoExchangeRate({ owner: LIDO_SOLIDO_PROGRAM_ID, data: flipped }, mintBytes) == null
      && decodeLidoExchangeRate({ owner: LIDO_SOLIDO_PROGRAM_ID, data: notLido }, mintBytes) == null
      && decodeLidoExchangeRate({ owner: LIDO_SOLIDO_PROGRAM_ID, data: bytes.slice(0, 89) }, mintBytes) == null
      && decodeLidoExchangeRate({ owner: LIDO_SOLIDO_PROGRAM_ID, data: emptySupply }, mintBytes) == null,
    "refused");

  /* LDO-2 */
  const card = stsolCardGap(61.988, 55.561, BACKING);
  const one = stsolReviewGap({ inputMint: STSOL_MINT, outputMint: SOL, inputAmountTokens: "1", expectedOutputTokens: "1.116340506" }, BACKING);
  const big = stsolReviewGap({ inputMint: STSOL_MINT, outputMint: SOL, inputAmountTokens: "700", expectedOutputTokens: "772.901354313" }, BACKING);
  add("LDO-2: the card's gap from the wallet read's prices — $61.988 stSOL / $55.561 SOL against 1.2963 → about 14%",
    card != null && card.pct === 14 && Math.abs(card.marketSolPerStSol - 1.11567) < 1e-4, JSON.stringify(card));
  add("LDO-2: the review's gap from the quote — 1 stSOL → 1.116340506 SOL: ~14% (~0.18 SOL); 700 stSOL → 772.9 SOL: ~15% (~134 SOL)",
    one != null && one.pct === 14 && formatSolLost(one.solLost) === "0.18" && big != null && big.pct === 15 && formatSolLost(big.solLost) === "134"
      && stsolBackingGapReviewValue(String(one.pct), formatSolLost(one.solLost)) === "~14% (~0.18 SOL)" /* AMENDED 2026-12-18: "~" (Ashot) */,
    `${JSON.stringify(one)} ${JSON.stringify(big)}`);
  add("LDO-2: no figure under 1%, at or above the backing, or without a figure",
    backingGapPct(1.2963, BACKING) == null && backingGapPct(1.4, BACKING) == null && backingGapPct(null, BACKING) == null && backingGapPct(1.1, null) == null
      && stsolCardGap(61.988, null, BACKING) == null && stsolCardGap(null, 55.561, BACKING) == null, "null");

  /* LDO-3 */
  let answer: "ok" | "fail" = "ok";
  let reads = 0;
  const rpc = {
    getEpochInfo: async () => { throw new Error("offline"); },
    getRecentPerformanceSamples: async () => { throw new Error("offline"); },
    getBlockTime: async () => null,
    getValidator: async () => null,
    getVoteAccountReward: async () => null,
    getStakePoolApyPct: async () => null,
    getLidoExchangeRate: async () => { reads += 1; return answer === "ok" ? rate : null; },
  } as unknown as MarketDataRpc;
  let clock = Date.parse(READ_AT);
  const service = createMarketDataService({ rpc, now: () => clock, refreshMs: 1 });
  const first = await service.get();
  answer = "fail"; clock += 10;
  await service.get();
  await new Promise((r) => setTimeout(r, 20));
  const second = await service.get();
  add("LDO-3: the server reads the backing (one account read per refresh) and keeps NO old reading when a read fails",
    first?.lidoBacking?.solPerStSol === rate?.solPerStSol && first?.lidoBacking?.computedInEpoch === 1109 && second != null && second.lidoBacking == null && reads >= 2,
    `${JSON.stringify(first?.lidoBacking)} → ${JSON.stringify(second?.lidoBacking)} (${reads} reads)`);
  const doc = (lidoBacking: unknown) => parseMarketData({ schemaVersion: 1, generatedAt: READ_AT, network: null, nativeStaking: null, liquidStaking: {}, kaminoUsdcLending: null, lidoBacking });
  const fresh = doc(BACKING) as MarketData;
  add("LDO-3: the app keeps a reading only inside 1–2 SOL and for 20 minutes; an old server (no section) shows no gap",
    fresh.lidoBacking?.solPerStSol === BACKING.solPerStSol && doc({ ...BACKING, solPerStSol: 2.4 })?.lidoBacking == null && doc({ ...BACKING, solPerStSol: 0.9 })?.lidoBacking == null
      && doc(undefined)?.lidoBacking == null && MARKET_DATA_MAX_AGE_MS.lidoBacking === 20 * 60 * 1000
      && liveMarketFigures(fresh, Date.parse(READ_AT) + 19 * 60_000).lidoBacking != null && liveMarketFigures(fresh, Date.parse(READ_AT) + 21 * 60_000).lidoBacking == null,
    "windows");
  const service2 = read("server/marketData/marketDataService.ts");
  const conn = read("server/marketData/connectionMarketDataRpc.ts");
  add("LDO-3: the read is the server's own RPC, one getAccountInfo of the state account's first 90 bytes; the browser path has no chain read for it",
    conn.includes("getAccountInfo(new PublicKey(LIDO_STATE_ACCOUNT)") && conn.includes("length: LIDO_STATE_READ_BYTES") && /lidoBacking,\n/.test(service2)
      && !/lidoBacking: lidoBacking \?\? previous/.test(service2) && !/Connection|getAccountInfo/.test(read("suggestions/stsolBackingGap.ts").replace(/\/\*[\s\S]*?\*\//g, "")),
    "server");

  /* LDO-4 */
  const sol = solPosition(5, { price: 55.561 });
  const st = listToken(STSOL_MINT, "stSOL", "Lido", 4, 61.988);
  const hs = listToken(HSOL, "hSOL", "SanctumSpl", 1, 200);
  const withGap = exits([sol, st, hs], BACKING);
  const noRead = exits([sol, st, hs], null);
  const noSolPrice = exits([solPosition(5, { priced: false }), st, hs], BACKING);
  const stCard = (list: EngineSuggestion[]) => list.find((e) => e.id === lstExitSuggestionId(STSOL_MINT));
  const hsCard = (list: EngineSuggestion[]) => list.find((e) => e.id === lstExitSuggestionId(HSOL));
  const labels = (e: EngineSuggestion | undefined) => (e?.reviewDetails?.metrics ?? []).map((m) => m.label);
  const gapFact = (stCard(withGap)?.reviewDetails?.metrics ?? []).find((m) => m.label === STSOL_BACKING_GAP_LABEL);
  // AMENDED 2026-12-18 (Ashot): his second text, "~14%" on the figure, and no Safety review row.
  add("LDO-4: with the live backing, stSOL's card says the owner's text with about 14% and shows the ~14% figure after You hold, with its tooltip; no Safety review",
    stCard(withGap)?.descriptionOverride === "stSOL no longer earns rewards, and Lido withdrawals are currently unavailable. If you convert now, you’ll receive about 14% less SOL than backs your stSOL."
      && stCard(withGap)?.reviewDetails?.summary.reason === stCard(withGap)?.descriptionOverride
      && labels(stCard(withGap)).join("|") === "You hold|Below Lido’s backing"
      && gapFact?.value === "~14%" && gapFact?.tooltip === "Lido’s records say each stSOL is backed by 1.2963 SOL. Selling gets about 1.116 SOL for each.",
    `${stCard(withGap)?.descriptionOverride} | ${labels(stCard(withGap)).join("|")}`);
  add("LDO-4: a failed backing read (or no SOL price) hides the figure and drops the percentage — never an old number",
    [noRead, noSolPrice, exits([sol, st], undefined)].every((list) => stCard(list)?.descriptionOverride === LST_EXIT_STSOL_DESCRIPTION && !labels(stCard(list)).includes(STSOL_BACKING_GAP_LABEL))
      && !/\d+%/.test(LST_EXIT_STSOL_DESCRIPTION),
    [noRead, noSolPrice, exits([sol, st], undefined)].map((list) => `${stCard(list)?.descriptionOverride === LST_EXIT_STSOL_DESCRIPTION}:${labels(stCard(list)).join("|")}`).join(" "));
  // The market at the backing, under 1% below it, or above it: measured, no gap — no figure and no comparison (review 2026-12-18).
  const atBacking = (stPrice: number) => exits([sol, listToken(STSOL_MINT, "stSOL", "Lido", 4, stPrice), hs], BACKING);
  const noGapLists = [atBacking(55.561 * BACKING.solPerStSol), atBacking(55.561 * BACKING.solPerStSol * 0.996), atBacking(55.561 * 1.4)];
  add("LDO-4: backing and prices read but no gap of 1% (or the market at or above the backing) — no figure, and the text makes no comparison",
    stsolCardGap(55.561 * 1.4, 55.561, BACKING)?.pct === null && stsolCardGap(55.561 * BACKING.solPerStSol, 55.561, BACKING)?.pct === null
      && noGapLists.every((list) => stCard(list)?.descriptionOverride === LST_EXIT_STSOL_DESCRIPTION_NO_GAP && !labels(stCard(list)).includes(STSOL_BACKING_GAP_LABEL))
      && !/less SOL|backs your|\d+%/.test(LST_EXIT_STSOL_DESCRIPTION_NO_GAP),
    noGapLists.map((list) => `${stCard(list)?.descriptionOverride === LST_EXIT_STSOL_DESCRIPTION_NO_GAP}:${labels(stCard(list)).join("|")}`).join(" "));
  add("LDO-4: other tokens' cards are unchanged by the backing (hSOL, mSOL): same text, same facts",
    JSON.stringify(hsCard(withGap)?.reviewDetails?.metrics) === JSON.stringify(hsCard(noRead)?.reviewDetails?.metrics) && hsCard(withGap)?.descriptionOverride === hsCard(noRead)?.descriptionOverride
      && !labels(hsCard(withGap)).includes(STSOL_BACKING_GAP_LABEL),
    labels(hsCard(withGap)).join("|"));
  add("LDO-4: no copy promises SOL back from Lido or says to wait for Lido",
    [stCard(withGap)?.descriptionOverride ?? "", LST_EXIT_STSOL_DESCRIPTION, LST_EXIT_STSOL_DESCRIPTION_NO_GAP, gapFact?.tooltip ?? "", stsolTooCostlyBody("1.2", "1", "row"), stsolTooCostlyBody(null, null, "card")]
      .every((t) => !/wait for lido|lido will|get (your )?sol back|full value|redeem/i.test(t)),
    "copy");

  /* LDO-5 */
  const a = stCard(withGap), b = stCard(noRead);
  add("LDO-5: the rank is unchanged (2026-12-11, \"exit card can be the top pick\") — category, is_top_pick, scores, order and the Keep signature are the same with or without the gap",
    a != null && b != null && a.category === "lst_exit" && a.is_top_pick === b.is_top_pick && JSON.stringify(a.scores) === JSON.stringify(b.scores)
      && a.dismissalSignature === b.dismissalSignature && withGap.map((e) => e.id).join() === noRead.map((e) => e.id).join() && CATEGORY_PRIORITY.lst_exit === 4.5,
    JSON.stringify(a?.scores));

  /* LDO-6 */
  const sheet = read("components/swapExecution/SwapConfirmSheet.tsx");
  const section = read("components/swapExecution/SwapExecutionSection.tsx");
  const runner = read("components/lst/LstSwapModal.tsx");
  const total = sheet.indexOf("{SWAP_CONFIRM_TOTAL_COST_LABEL}"), row = sheet.indexOf("{STSOL_BACKING_GAP_LABEL}"), fee = sheet.indexOf("{SWAP_CONFIRM_NETWORK_FEE_LABEL}");
  add("LDO-6: the review row — stSOL → SOL only, hidden without a backing, its own row after Total cost (never added to it)",
    stsolReviewGap({ inputMint: HSOL, outputMint: SOL, inputAmountTokens: "1", expectedOutputTokens: "0.5" }, BACKING) == null
      && stsolReviewGap({ inputMint: SOL, outputMint: STSOL_MINT, inputAmountTokens: "1", expectedOutputTokens: "0.8" }, BACKING) == null
      && stsolReviewGap({ inputMint: STSOL_MINT, outputMint: SOL, inputAmountTokens: "1", expectedOutputTokens: "1.116" }, null) == null
      && total > 0 && row > total && fee > row && sheet.includes("stsolBackingGapReviewValue(String(backingGap.pct), formatSolLost(backingGap.solLost))")
      && (section.match(/backingGap=\{stsolReviewGap\(/g) ?? []).length === 2,
    `${total} < ${row} < ${fee}`);
  add("LDO-6: the live backing reaches the review from our server (useMarketData), polled only for an stSOL sale outside Demo; review surfaces may give their own; Demo uses the sample its card was built with",
    runner.includes("useMarketData({ enabled: isStSolSale && !demo && backingOverride === undefined })") && runner.includes("lidoBacking={lidoBacking}")
      && runner.includes(": demo ? demoLidoBacking") && read("components/lst/LstExitFooter.tsx").includes("demoLidoBacking={exit.cardLidoBacking ?? null}")
      // The card carries the backing it was measured against — only when it shows a figure — and nothing else changes for it.
      && (stCard(withGap)?.reviewDetails as { lstExit?: { cardLidoBacking?: unknown } } | undefined)?.lstExit?.cardLidoBacking === BACKING
      && !("cardLidoBacking" in ((stCard(noRead)?.reviewDetails as { lstExit?: object } | undefined)?.lstExit ?? {}))
      && !("cardLidoBacking" in ((stCard(noGapLists[0])?.reviewDetails as { lstExit?: object } | undefined)?.lstExit ?? {}))
      && !("cardLidoBacking" in ((hsCard(withGap)?.reviewDetails as { lstExit?: object } | undefined)?.lstExit ?? {}))
      && runner.includes("leg.inputAsset.mint === STSOL_MINT && leg.outputAsset.mint === STSOL_SOL_MINT"),
    "runner");

  /* LDO-7 */
  const rowText = stsolTooCostlyBody("1.22", "1", "row"), cardText = stsolTooCostlyBody("1.22", "1", "card");
  // AMENDED 2026-12-18 (Ashot: remove the endings): the banner is the one sentence, on the row and the card alike.
  add("LDO-7: stSOL's refusal text — one sentence, the same on the row and the card, with and without figures; no \"try again later\" and no ending",
    rowText === "Selling this much stSOL at once would cost about 1.22% of its value, above our 1% limit." && cardText === rowText
      && stsolTooCostlyBody(null, null, "row") === "Selling this much stSOL at once would cost more than our limit allows." && stsolTooCostlyBody(null, null, "card") === stsolTooCostlyBody(null, null, "row")
      && ![rowText, cardText].some((t) => /try again later|smaller amount|Convert part|No transaction/i.test(t))
      && ![rowText, cardText].some((t) => /try again later/i.test(t)),
    rowText);
  add("LDO-7: every other token keeps the approved 2026-12-16 text (try again later); the runner picks stSOL's by mint, the card passes place=\"card\"",
    lstTooCostlyBody("hSOL", "1.2", "1") === "Selling hSOL right now would cost about 1.2% of its value, above our 1% limit. Its market is trading below its value; try again later. No transaction was submitted."
      && runner.includes("stsolTooCostlyBody(formatRefusalPct(refusal.costPct), formatRefusalPct(refusal.capPct), place)") && runner.includes("place = \"row\"")
      && read("components/lst/LstExitFooter.tsx").includes("place=\"card\"") && runner.includes("LST_TOO_COSTLY_HEADING") && LST_TOO_COSTLY_HEADING === "Converting now would cost too much",
    "place");

  /* LDO-8 */
  // Built from parts, so this file does not name the host itself.
  const stem = ["sanctum", "s", "api"].join("-");
  const scanned = [...filesUnder(root), ...filesUnder(join(process.cwd(), "scripts")), join(process.cwd(), "..", "..", "tools", "lido-stsol-watch.mts")].filter((p) => existsSync(p));
  const hits = scanned.filter((p) => readFileSync(p, "utf8").includes(stem));
  add("LDO-8: nothing calls Sanctum's legacy fly.dev quote host — not the app, not its scripts, not the operator watch script",
    hits.length === 0 && scanned.length > 100, hits.join(", ") || `${scanned.length} files`);

  /* LDO-9 */
  const stake = (k: string) => STAKE_STATES.find((s) => s.key === k);
  const sanctum = (k: string) => SANCTUM_STATES.find((s) => s.key === k);
  const railCard = (k: string) => {
    const s = stake(k)!;
    return buildStakeWalkthroughRail(s.market, s.extraPositions).cards.find((c) => c.id === lstExitSuggestionId(STSOL_MINT));
  };
  const quoteGap = async (fetcher: ReturnType<typeof stsolWalkthroughQuoteFetcher>, pos: WalletPosition, text: string) => {
    const leg = buildLstSwapLeg({ entry: lstConvertEntry(lstRowOf(pos)!), amountRaw: BigInt(Math.round(Number(text) * 1e9)), rowId: pos.id, nowIso: READ_AT });
    const q = await fetcher(leg, { slippageBps: 50 });
    if (!q.ok) return { leg, gap: null, cost: null, out: null, assessment: null };
    const c = q.assessment.candidates[0];
    const gap = c.expectedOutputTokens ? stsolReviewGap({ inputMint: STSOL_MINT, outputMint: SOL, inputAmountTokens: leg.inputAmountTokens, expectedOutputTokens: c.expectedOutputTokens }, DEMO_LIVE_MARKET_FIGURES.lidoBacking) : null;
    const cost = leg.inputAmountUsd != null && c.expectedOutputUsd != null ? (1 - c.expectedOutputUsd / leg.inputAmountUsd) * 100 : null;
    return { leg, gap, cost, out: Number(c.expectedOutputTokens) / Number(leg.inputAmountTokens), assessment: q.assessment };
  };
  const exitState = stake("exit-stsol")!;
  const exitQ = await quoteGap(exitState.quotes!, exitState.extraPositions![0], "1.1");
  const rowState = sanctum("convert-stsol")!;
  const rowPos = rowState.rows.find((r) => r.mint === STSOL_MINT)!;
  const rowQ = await quoteGap(sanctumWalkthroughQuoteFetcher(rowState), rowPos, "1");
  const cardText9 = railCard("exit-stsol");
  add("LDO-9: ?stake=exit-stsol and ?sanctum=convert-stsol sell at stSOL's market (about 1.11 SOL each), cost well under 1%, and show about 14% below the backing",
    exitQ.out != null && exitQ.out > 1.1 && exitQ.out < 1.12 && exitQ.cost != null && exitQ.cost < 1 && exitQ.gap?.pct === 14
      && rowQ.out != null && rowQ.out > 1.1 && rowQ.out < 1.12 && rowQ.cost != null && rowQ.cost < 1 && rowQ.gap?.pct === 14
      && /about 14% less SOL/.test(cardText9?.description ?? "") && rowPos.priceUsd === 195.35 && exitState.extraPositions![0].priceUsd === 167.45,
    `exit ${exitQ.out?.toFixed(4)} cost ${exitQ.cost?.toFixed(3)}% gap ${exitQ.gap?.pct}; row ${rowQ.out?.toFixed(4)} cost ${rowQ.cost?.toFixed(3)}% gap ${rowQ.gap?.pct}; card “${cardText9?.description}”`);
  // Each note quotes the review row its screen shows (review 2026-12-18: the exit-stsol note said 0.2 SOL; the screen says 0.199).
  const rowText9 = (g: typeof exitQ.gap) => (g ? `“Below Lido’s backing — ${stsolBackingGapReviewValue(String(g.pct), formatSolLost(g.solLost))}”` : "(no row)");
  add("LDO-9: the notes of ?stake=exit-stsol and ?sanctum=convert-stsol quote the review row their screens show",
    exitQ.gap != null && rowQ.gap != null && exitState.note.includes(rowText9(exitQ.gap)) && rowState.note.includes(rowText9(rowQ.gap)),
    `exit ${rowText9(exitQ.gap)}; row ${rowText9(rowQ.gap)}`);
  const noBackingCard = railCard("exit-stsol-no-backing");
  add("LDO-9: the backing-not-read states — the card without a percentage (?stake=exit-stsol-no-backing), the row without its row (?sanctum=convert-stsol-no-backing)",
    noBackingCard?.description === LST_EXIT_STSOL_DESCRIPTION && stake("exit-stsol-no-backing")?.market?.lidoBacking === null && sanctum("convert-stsol-no-backing")?.lidoBacking === "unread",
    String(noBackingCard?.description));
  const tooLarge = async (fetcher: ReturnType<typeof stsolWalkthroughQuoteFetcher>, pos: WalletPosition) => {
    const r = await quoteGap(fetcher, pos, "700");
    return r.assessment ? lstSwapRefusal(r.leg, r.assessment) : null;
  };
  const rowLarge = sanctum("convert-stsol-too-large")!;
  const rowRefusal = await tooLarge(sanctumWalkthroughQuoteFetcher(rowLarge), rowLarge.rows.find((r) => r.mint === STSOL_MINT)!);
  const cardLarge = stake("exit-stsol-too-large")!;
  const cardRefusal = await tooLarge(cardLarge.quotes!, cardLarge.extraPositions![0]);
  const bodyOf = (r: typeof rowRefusal, place: "row" | "card") => r?.kind === "too_costly" ? stsolTooCostlyBody(formatRefusalPct(r.costPct), formatRefusalPct(r.capPct), place) : "";
  add("LDO-9: the too-large states refuse 700 stSOL with stSOL's one sentence (AMENDED 2026-12-18: the endings were removed)",
    bodyOf(rowRefusal, "row") === rowText && bodyOf(cardRefusal, "card") === cardText,
    `${bodyOf(rowRefusal, "row")} | ${bodyOf(cardRefusal, "card")}`);

  /* LDO-10 */
  const copy = read("state/approvedCopy.ts");
  const rule = read("suggestions/lstExitSuggestion.ts");
  add("LDO-10: the copy is recorded — the shown texts approved 2026-12-18, the rest new wording for review, the amendments quote the old texts; the stale comment is gone",
    copy.includes("AMENDED 2026-12-18 (owner decision, stSOL exit item 1")
      && copy.includes("\"Lido ended Solana staking in 2023, and stSOL now earns almost no staking rewards. Once you convert to SOL, you can stake it again to earn rewards.\"")
      && copy.includes("AMENDED 2026-12-18 (owner decision, stSOL exit item 3")
      && copy.includes("\"Selling stSOL right now would cost about {costPct}% of its value, above our {capPct}% limit. Its market is trading below its value; try again later. No transaction was submitted.\"")
      // AMENDED 2026-12-18 (Ashot: "wording is good"): every stSOL string is approved; none is left for review.
      && !/NEW WORDING — for Ashot's review \(2026-12-18\)/.test(copy) && (copy.match(/APPROVED by the owner 2026-12-18/g) ?? []).length >= 5
      && !/Nansen|full-value withdrawal site/.test(rule),
    "copy");
  /* LDO-11 — the "Review Yield Positions" table names and pictures stSOL by its own list entry (Ashot, 2026-12-18: "we
   * don't have a logo here"; it showed "Lido" and a placeholder icon). */
  {
    const big = stsolHeldAt(175, 700);
    const usdc = { id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "1000000000", uiAmount: 1000, decimals: 6, priceUsd: 1, valueUsd: 1000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
    const po = derivePositionOptimizationAssessment({ positions: [usdc, big], requiredBufferUsd: 500, generatedAt: FIXTURE_GENERATED_AT });
    const row = buildPositionOptimizationCardFromAssessment(po, FIXTURE_GENERATED_AT)?.reviewDetails?.involvedPositions?.find((x) => x.assetSymbol === "stSOL");
    const logo = cleanIconUrl(big.logoUrl);
    add("LDO-11: the position review names stSOL \"stSOL\" with its own list logo (allow-listed), not \"Lido\" and a placeholder",
      row != null && logo != null && row.assetIconUrl === logo && row.assetIconPath === undefined && row.assetVenue === "Lido Staked SOL"
        && read("components/SuggestionReviewModal.tsx").includes("p.assetIconUrl ?? (p.iconPath ? resolveProtocolIcon(p.iconPath) : null) ?? fallbackTokenUrl"),
      JSON.stringify(row && { s: row.assetSymbol, u: row.assetIconUrl, v: row.assetVenue }));
  }

  return checks;
}
