/**
 * sanctumPart2.fixtures — Add / Convert to SOL and exit cards for held Sanctum-list tokens (Ashot, 2026-12-14).
 *   SP2-1 the swap rule: Convert any list token; Add only a checkable, healthy pool the wallet holds; not the app's four
 *         LSTs, not SOL; nothing changes without a server allowance
 *   SP2-2 the server's reader fails closed: not on the list, a read that throws, a failed pool read → denied
 *   SP2-3 the switch gates building only, like the swap switch: execute off → 503 execution_disabled before any read; quotes
 *         are never switched off (the reader decides), so an off switch ends like any switched-off swap
 *   SP2-4 the rows: list tokens get Convert and Add; Add greyed with the reason when the pool is not confirmed or stSOL
 *   SP2-5 pool health is carried onto list rows only; the wallet read passes the set; the program is kept on the row
 *   SP2-6 exit cards: one per held list token ≥ $50, its group's score, INF's own row, stSOL's own words, largest first
 *   SP2-7 Manage: app.sanctum.so only for rows labelled Sanctum
 *   SP2-8 logos: the list's logo_uri (https, allow-listed icon host only — tokenListings.cleanIconUrl) reaches the row; generic icon as fallback
 *   SP2-9 every liquid staking token row opens the stake list's drawer with one row — the holding — and the row's own menu
 *   SP2-10 review surfaces: every ?sanctum=<key> state opens directly on the pretend swap seam; its plans pass the browser's
 *          real check (or end as the server would end them); the greyed rows, no-route and endings are what they say
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import type { WalletPosition } from "../../wallet/walletPosition";
import { withLstPoolHealth } from "../../wallet/walletPosition";
import { SUPPORTED_LSTS } from "../../wallet/lstUnderlyingNormalization";
import {
  SANCTUM_LST_EXECUTION_ENABLED_KEY, isSanctumLstExecutionEnabled, sanctumListAllowanceFrom, sanctumListApproves, sanctumListCandidate,
} from "../swapQuote/sanctumListSwapRule";
import { classifySwapPair } from "../swapQuote/swapPairRegistry";
import { createSanctumListResolver } from "../../server/swapQuote/sanctumListAllowance";
import { createSwapExecuteHandler } from "../../server/swapExecution/executionHandler";
import { createSwapQuoteHandler } from "../../server/swapQuote/httpHandler";
import { lstRowOf, lstListAddBlock } from "../swapExecution/lstSwapEntry";
import { deriveLstExitSuggestions, lstExitListReview, lstExitSuggestionId } from "../lstExitSuggestion";
import { STAKING_REVIEW_ROWS } from "../stakingVettingReview20261214";
import { VETTING_SCORE_ROWS } from "../../state/vettingState";
import { LST_ADD_BLOCKED_TOOLTIP, LST_EXIT_GROUP_SAFETY_TOOLTIP, LST_EXIT_STSOL_DESCRIPTION_NO_GAP } from "../../state/approvedCopy";
import { manageUrlFor } from "../../components/deployTable";
import { parseSanctumLstList } from "../../wallet/sanctumLsts";
import { SANCTUM_EXIT_CARD_ID, SANCTUM_STATES, buildSanctumWalkthroughRail, sanctumWalkthroughQuoteFetcher, sanctumWalkthroughSeam, type SanctumWalkthroughState } from "../../pages/sanctumWalkthroughFixtures";
import { buildLstSwapLeg, lstAddEntry, lstAddUsable, lstConvertEntry } from "../swapExecution/lstSwapEntry";
import { eventsForPlanResult } from "../swapExecution/planResolution";
import { presentSwapQuote } from "../swapQuote/quotePresentation";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const HSOL = "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A"; // SanctumSpl
const DEFIN = "DEFiNxQpBkYKqLv7VZFjWJmkTz1Xf2uHf8UZfPxoyosZ"; // stand-in SanctumSplMulti mint
const BNSOL = "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85"; // Spl
const INF = "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm"; // SPool
const STSOL = "7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj"; // Lido
const WALLET = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";
const JITOSOL = SUPPORTED_LSTS.jitosol.mint;

const LIST = new Map([
  [HSOL, { symbol: "hSOL", name: "Helius Staked SOL", program: "SanctumSpl", pool: "3wK2g8ZdzAH8FJ7PKr2RcvGh7V9VYson5hrVsJM5Lmws" }],
  [DEFIN, { symbol: "definSOL", name: "definSOL", program: "SanctumSplMulti", pool: "9mhGNSPArRMHpLDMSmxAvuoizBqtBGqYdT8WGuqgxNdn" }],
  [BNSOL, { symbol: "BNSOL", name: "Binance Staked SOL", program: "Spl", pool: "Hr9pzexrBge3vgmBNRR8u42CNQgBXdHm4UkUN2DH4a7r" }],
  [INF, { symbol: "INF", name: "Infinity", program: "SPool" }],
  [STSOL, { symbol: "stSOL", name: "Lido Staked SOL", program: "Lido" }],
  [SOL, { symbol: "SOL", name: "SOL", program: "ReservePool" }],
]);

const listPos = (mint: string, tokens: number, price: number, over: Partial<WalletPosition> = {}): WalletPosition => {
  const info = LIST.get(mint)!;
  const protocol = info.program === "Lido" ? "Lido" : info.program === "Spl" ? undefined : "Sanctum";
  return {
    id: `mint-${mint}`, source: "sanctum", type: "lst", symbol: info.symbol, name: info.name, mint, ...(protocol ? { protocol } : {}),
    lstProgram: info.program, amount: String(Math.round(tokens * 1e9)), uiAmount: tokens, decimals: 9, detection: "recognized_lst_mint",
    priceUsd: price, valueUsd: tokens * price, apy: null, ...over,
  } as unknown as WalletPosition;
};

export async function runSanctumPart2FixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  /* SP2-1 the rule */
  const allow = (mint: string, poolHealthy: boolean, takerHolds: boolean | null) => sanctumListAllowanceFrom(mint, LIST.get(mint), { poolHealthy, takerHolds });
  add("SP2-1: Convert for any list token; Add only for a stake-pool program with a healthy pool the wallet holds",
    allow(HSOL, true, true).convert && allow(HSOL, true, true).add && allow(DEFIN, true, true).add && allow(BNSOL, true, null).add
      && !allow(HSOL, false, true).add && !allow(HSOL, true, false).add && allow(HSOL, false, false).convert
      && allow(STSOL, true, true).convert && !allow(STSOL, true, true).add && allow(INF, true, true).convert && !allow(INF, true, true).add
      && !allow(SOL, true, true).convert && !sanctumListAllowanceFrom("UnknownMint1111111111111111111111111111111", undefined, { poolHealthy: true, takerHolds: true }).convert,
    JSON.stringify(allow(HSOL, true, true)));
  add("SP2-1: only SOL ↔ a token that is not one of the app's four LSTs is a candidate; the allowance must be for that token and that way",
    JSON.stringify(sanctumListCandidate(SOL, HSOL)) === JSON.stringify({ mint: HSOL, direction: "add" })
      && JSON.stringify(sanctumListCandidate(HSOL, SOL)) === JSON.stringify({ mint: HSOL, direction: "convert" })
      && sanctumListCandidate(SOL, JITOSOL) == null && sanctumListCandidate(HSOL, USDC) == null && sanctumListCandidate(HSOL, BNSOL) == null && sanctumListCandidate(SOL, SOL) == null
      && sanctumListApproves(HSOL, SOL, allow(HSOL, false, false)) && !sanctumListApproves(SOL, HSOL, allow(HSOL, false, false))
      && !sanctumListApproves(SOL, HSOL, allow(BNSOL, true, true)) && !sanctumListApproves(SOL, HSOL, null),
    "candidate");
  add("SP2-1: the pair registry is unchanged without a server allowance, and an approved list pair is MINOR; list ↔ list or ↔ USDC-buy never",
    classifySwapPair(SOL, HSOL) === "unresolved" && classifySwapPair(HSOL, SOL) === "unresolved" && classifySwapPair(HSOL, USDC) === "minor"
      && classifySwapPair(SOL, HSOL, allow(HSOL, true, true)) === "minor" && classifySwapPair(HSOL, SOL, allow(HSOL, false, false)) === "minor"
      && classifySwapPair(SOL, HSOL, allow(HSOL, false, true)) === "unresolved" && classifySwapPair(HSOL, BNSOL, allow(HSOL, true, true)) === "unresolved"
      && classifySwapPair(USDC, HSOL, allow(HSOL, true, true)) === "unresolved" && classifySwapPair(SOL, JITOSOL) === "minor",
    "registry");
  add("SP2-1: the switch is its own, exactly \"true\", off by default",
    SANCTUM_LST_EXECUTION_ENABLED_KEY === "SANCTUM_LST_EXECUTION_ENABLED" && !isSanctumLstExecutionEnabled(() => undefined)
      && !isSanctumLstExecutionEnabled(() => "1") && isSanctumLstExecutionEnabled((k) => (k === "SANCTUM_LST_EXECUTION_ENABLED" ? "true" : undefined)),
    "switch");

  /* SP2-2 the reader */
  let poolReads = 0;
  let holdsReads = 0;
  const never = <T,>() => new Promise<T>(() => {});
  const reader = (o: { pool?: boolean | "throw" | "hang"; holds?: boolean | "throw"; list?: "throw" | "hang" } = {}) => createSanctumListResolver({
    timeoutMs: 30,
    listMap: async () => { if (o.list === "throw") throw new Error("cdn"); if (o.list === "hang") return never(); return LIST; },
    poolHealthy: async () => { poolReads += 1; if (o.pool === "throw") throw new Error("rpc"); if (o.pool === "hang") return never(); return o.pool ?? true; },
    takerHolds: async () => { holdsReads += 1; if (o.holds === "throw") throw new Error("rpc"); return o.holds ?? true; },
  });
  const r1 = await reader()(HSOL, "add", WALLET);
  const r2 = await reader({ pool: "throw" })(HSOL, "add", WALLET);
  const r3 = await reader({ holds: "throw" })(HSOL, "add", WALLET);
  const r4 = await reader({ list: "throw" })(HSOL, "convert", WALLET);
  const r5 = await reader()("NotOnTheList11111111111111111111111111111111", "convert", WALLET);
  const r7 = await reader({ pool: "hang" })(HSOL, "add", WALLET);
  const r8 = await reader({ list: "hang" })(HSOL, "convert", WALLET);
  const before = { pool: poolReads, holds: holdsReads };
  const r6 = await reader()(STSOL, "add", null);
  const r9 = await reader()(BNSOL, "convert", WALLET);
  add("SP2-2: the reader fails closed — a failed or slow pool or holdings read denies Add, a failed or slow list read or a token not on it denies both; Convert reads the list only",
    r1.add && r1.convert && !r2.add && !r3.add && !r4.convert && !r4.add && !r5.convert && !r7.add && !r8.convert
      && r6.convert && !r6.add && r9.convert && poolReads === before.pool && holdsReads === before.holds,
    JSON.stringify({ r1, r2, r3, r4, r5, r6, r7, r8, r9 }));

  /* SP2-3 the switch on both routes */
  const envWith = (sanctum: boolean) => (k: string) => (k === "SWAP_EXECUTION_ENABLED" ? "true" : k === "SANCTUM_LST_EXECUTION_ENABLED" && sanctum ? "true" : undefined);
  let resolverCalls = 0;
  const denying = async (mint: string) => { resolverCalls += 1; return { mint, convert: false, add: false }; };
  const body = (inputMint: string, outputMint: string) => ({
    actionId: "lst-convert:x:1", legId: "lst-convert:x:1:0", inputMint, outputMint, inputSymbol: "hSOL", outputSymbol: "SOL",
    inputDecimals: 9, outputDecimals: 9, inputAmountRaw: "1000000000", slippageBps: 50, takerPublicKey: WALLET,
  });
  const exec = (sanctum: boolean) => createSwapExecuteHandler({ quoteEndpoint: "https://example.invalid/quote", env: envWith(sanctum), sanctumList: denying, fetchImpl: (async () => { throw new Error("no network in fixtures"); }) as unknown as typeof fetch });
  const eOff = await exec(false)({ method: "POST", body: body(HSOL, SOL) });
  const callsAfterOff = resolverCalls;
  const eDeny = await exec(true)({ method: "POST", body: body(SOL, HSOL) });
  const quote = (sanctum: boolean) => createSwapQuoteHandler({
    env: envWith(sanctum), sanctumListResolver: denying,
    priceSource: { async getPrices() { return new Map(); } } as never, liquiditySource: { async getLiquidity() { return null; } } as never,
  });
  const qReq = { method: "POST", category: "lst_convert", suggestionId: "s", inputMint: HSOL, outputMint: SOL, inputDecimals: 9, outputDecimals: 9, inputAmountRaw: "1000000000", slippageBps: 50 };
  const qOff = await quote(false)(qReq);
  const qOffCalls = resolverCalls;
  const qDeny = await quote(true)(qReq);
  const quoteSrc = readFileSync(join(process.cwd(), "src/server/swapQuote/httpHandler.ts"), "utf8");
  add("SP2-3: the switch gates building only — execute off → 503 execution_disabled with no read; the quote route has no switch (as for every swap) and the reader decides",
    eOff.status === 503 && (eOff.body as { error: string }).error === "execution_disabled" && callsAfterOff === 0
      && eDeny.status === 400 && (eDeny.body as { error: string }).error === "pair_not_approved"
      && qOff.status === 422 && (qOff.body as { error: string }).error === "pair_not_approved" && qOffCalls === callsAfterOff + 2
      && qDeny.status === 422 && (qDeny.body as { error: string }).error === "pair_not_approved"
      && !/isSanctumLstExecutionEnabled|SANCTUM_LST_EXECUTION_ENABLED/.test(quoteSrc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")),
    `exec off=${eOff.status} deny=${eDeny.status}; quote off=${qOff.status} deny=${qDeny.status}`);

  /* SP2-4 the rows */
  const healthy = lstRowOf(listPos(HSOL, 2, 190, { lstPoolHealthy: true }));
  const stale = lstRowOf(listPos(HSOL, 2, 190, { lstPoolHealthy: false }));
  const stsol = lstRowOf(listPos(STSOL, 2, 240));
  const inf = lstRowOf(listPos(INF, 2, 230, { lstPoolHealthy: true }));
  const jito = lstRowOf({ type: "lst", detection: "recognized_lst_mint", mint: JITOSOL, amount: "1000000000", decimals: 9, priceUsd: 200, source: "wallet" });
  add("SP2-4: list tokens get the LST row — Add greyed with why when the pool is not confirmed, stSOL, INF; the app's LSTs unchanged",
    healthy?.symbol === "hSOL" && healthy.addBlocked === null && stale?.addBlocked === "pool_unchecked" && stsol?.addBlocked === "deposits_closed"
      && inf?.addBlocked === "pool_unchecked" && jito != null && !("addBlocked" in jito)
      && lstRowOf(listPos(HSOL, 2, 190, { decimals: undefined })) == null && lstRowOf(listPos(HSOL, 0, 190)) == null
      && lstListAddBlock({ lstProgram: "Spl", lstPoolHealthy: true }) === null
      && LST_ADD_BLOCKED_TOOLTIP.deposits_closed.includes("stSOL") && Object.values(LST_ADD_BLOCKED_TOOLTIP).every((t) => t.length < 200),
    JSON.stringify({ healthy: healthy?.addBlocked, stale: stale?.addBlocked, stsol: stsol?.addBlocked, inf: inf?.addBlocked }));

  /* SP2-5 health and program on the rows */
  const root = join(process.cwd(), "src");
  const hook = readFileSync(join(root, "wallet/useWalletPortfolio.ts"), "utf8");
  const apy = readFileSync(join(root, "wallet/lstApy.ts"), "utf8");
  const derivation = readFileSync(join(root, "wallet/portfolioPositionDerivation.ts"), "utf8");
  const marked = withLstPoolHealth([listPos(HSOL, 1, 1), listPos(BNSOL, 1, 1), { source: "wallet", mint: JITOSOL } as WalletPosition], new Set([HSOL]));
  add("SP2-5: pool health is marked on list rows only (missing → false); the wallet read collects it; the row keeps the list's program",
    marked[0].lstPoolHealthy === true && marked[1].lstPoolHealthy === false && !("lstPoolHealthy" in marked[2])
      && (apy.match(/healthyPools\?\.add\(mint\);/g) ?? []).length === 2
      && /withLstPoolHealth\(positions\.map/.test(hook) && hook.includes("fetchLstApys(connection, apyMints, sanctumMap, healthyPools)")
      && derivation.includes("...(sanctum.program ? { lstProgram: sanctum.program } : {}),"),
    "health");

  /* SP2-6 exit cards */
  const exits = deriveLstExitSuggestions(inputsFor({
    safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2),
    positions: [solPosition(5), listPos(HSOL, 0.5, 200), listPos(DEFIN, 0.3, 200), listPos(BNSOL, 1, 210), listPos(INF, 0.4, 230), listPos(STSOL, 0.5, 240), listPos(HSOL, 0.1, 200), listPos(DEFIN, 0.01, 200)],
  }), FIXTURE_GENERATED_AT);
  const byId = new Map(exits.map((e) => [e.id, e]));
  const fact = (id: string) => (byId.get(id)?.reviewDetails?.metrics ?? []).find((m) => m.label === "Safety review");
  const vettingRow = (product: string) => VETTING_SCORE_ROWS.find((r) => r.product === product);
  add("SP2-6: one card per held list token ≥ $50 (two hSOL rows add up; $2 of definSOL gets none), by mint, largest first",
    exits.map((e) => e.id).join(",") === [BNSOL, HSOL, STSOL, INF, DEFIN].map(lstExitSuggestionId).join(",")
      && exits.every((e) => e.category === "lst_exit") && byId.get(lstExitSuggestionId(HSOL))?.amount?.valueUsd === 120,
    exits.map((e) => `${e.id.slice(9, 14)}:${Math.round(e.amount?.valueUsd ?? 0)}`).join(" "));
  add("SP2-6: each card shows its group's score (the Vetting page's group rows) or INF's own row, not passed, with the short reason",
    lstExitListReview("SanctumSpl")?.kind === "group" && fact(lstExitSuggestionId(HSOL))?.value === `${STAKING_REVIEW_ROWS.sanctumValidatorGroup.aggregate.toFixed(2)} / 10`
      && fact(lstExitSuggestionId(DEFIN))?.value === "6.83 / 10" && fact(lstExitSuggestionId(BNSOL))?.value === "6.87 / 10" && fact(lstExitSuggestionId(INF))?.value === "6.02 / 10"
      && vettingRow("Validator LSTs")?.total === "7.05" && vettingRow("Multi-validator LSTs")?.total === "6.83" && vettingRow("Independent stake-pool LSTs")?.total === "6.87" && vettingRow("INF multi-LST pool")?.total === "6.02"
      && fact(lstExitSuggestionId(HSOL))?.tooltip === LST_EXIT_GROUP_SAFETY_TOOLTIP.sanctumValidatorGroup && fact(lstExitSuggestionId(INF))?.subValue === "Not passed"
      && Object.values(LST_EXIT_GROUP_SAFETY_TOOLTIP).every((t) => t.length < 200)
      && /^hSOL was assessed as part of Sanctum’s validator token group, which didn’t pass our safety review\. After converting, you can stake your SOL with an option that passed its own review\.$/.test(byId.get(lstExitSuggestionId(HSOL))?.descriptionOverride ?? ""),
    String(byId.get(lstExitSuggestionId(HSOL))?.descriptionOverride));
  const st = byId.get(lstExitSuggestionId(STSOL));
  // AMENDED 2026-12-18 (stSOL exit): the card no longer points anywhere and now says selling is the only way out. Here the
  // harness's Demo figures carry the sample backing (1.2963) and this stSOL is priced ABOVE it ($240 against SOL's
  // price), so there is no gap: the text without any comparison (review 2026-12-18 — it first expected the no-backing
  // text, which says "for less SOL than backs your stSOL" and was false here). The gap and the no-backing text are
  // pinned in stsolExit.fixtures (LDO-4).
  // AMENDED 2026-12-18 (Ashot: "we can remove safety review from this case"): stSOL's card has no Safety review row (was
  // "Not reviewed" with LST_EXIT_STSOL_SAFETY_TOOLTIP).
  add("SP2-6: stSOL's card — priced above Lido's backing — no percentage and no comparison; no Safety review row",
    st?.descriptionOverride === LST_EXIT_STSOL_DESCRIPTION_NO_GAP && !/nansen/.test(LST_EXIT_STSOL_DESCRIPTION_NO_GAP) && st != null && fact(lstExitSuggestionId(STSOL)) === undefined
      && st?.iconProtocolId === undefined,
    String(st?.descriptionOverride));
  const hs = byId.get(lstExitSuggestionId(HSOL));
  const lstExitOf = (e: typeof hs) => (e?.reviewDetails as { lstExit?: { mint: string; amountRaw: string } } | undefined)?.lstExit;
  add("SP2-6: Convert takes the whole holding; Sanctum's logo for Sanctum's own tokens without a logo of their own; mSOL/bSOL never come through the list path",
    lstExitOf(hs)?.mint === HSOL && lstExitOf(hs)?.amountRaw === "600000000" && hs?.iconProtocolId === "sanctum" && byId.get(lstExitSuggestionId(BNSOL))?.iconProtocolId === undefined
      && deriveLstExitSuggestions(inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), { ...listPos(HSOL, 1, 200), source: "wallet" } as WalletPosition] }), FIXTURE_GENERATED_AT).length === 0,
    "convert");

  /* SP2-6b card logo (Ashot, 2026-12-15): Sanctum's own tokens keep Sanctum's logo; others use their own list logo if allow-listed. */
  {
    const logoExits = (logo: string) => deriveLstExitSuggestions(inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2),
      positions: [solPosition(5), listPos(BNSOL, 2, 200, { logoUrl: logo } as Partial<WalletPosition>), listPos(HSOL, 1, 200, { logoUrl: "https://raw.githubusercontent.com/x/hSOL.png" } as Partial<WalletPosition>)] }), FIXTURE_GENERATED_AT);
    const ok = logoExits("https://arweave.net/abc?ext=png");
    const bad = logoExits("https://evil.example/abc.png");
    const bn = ok.find((e) => e.id === lstExitSuggestionId(BNSOL)), hs2 = ok.find((e) => e.id === lstExitSuggestionId(HSOL));
    /* AMENDED 2026-12-15 (later): every token's own allow-listed logo comes first, hSOL included; Sanctum's logo only without one. */
    add("SP2-6b: BNSOL's and hSOL's cards use their own allow-listed logos; a Sanctum token without one gets Sanctum's; a logo on another host is dropped",
      bn?.iconUrl === "https://arweave.net/abc?ext=png" && bn?.iconProtocolId === undefined && hs2?.iconUrl === "https://raw.githubusercontent.com/x/hSOL.png" && hs2?.iconProtocolId === undefined
        && hs?.iconProtocolId === "sanctum" /* the SP2-6 hSOL row carries no logo */
        && bad.find((e) => e.id === lstExitSuggestionId(BNSOL))?.iconUrl === undefined,
      `${bn?.iconUrl} ${hs2?.iconProtocolId}`);
  }

  /* SP2-7 Manage */
  add("SP2-7: Manage goes to app.sanctum.so only for a row labelled Sanctum — not stSOL (Lido), not BNSOL (standard stake pool)",
    manageUrlFor(listPos(HSOL, 1, 1)) === "https://app.sanctum.so" && manageUrlFor(listPos(STSOL, 1, 1)) === undefined && manageUrlFor(listPos(BNSOL, 1, 1)) === undefined,
    String(manageUrlFor(listPos(STSOL, 1, 1))));

  /* SP2-8 logos */
  const parsed = parseSanctumLstList(`[[sanctum_lst_list]]
name = "Helius Staked SOL"
symbol = "hSOL"
mint = "${HSOL}"
logo_uri = "https://raw.githubusercontent.com/igneous-labs/lst-offchain-metadata/master/hSOL/hSOL.png"
[[sanctum_lst_list]]
name = "Bad"
symbol = "BAD"
mint = "${BNSOL}"
logo_uri = "http://example.com/a.png"
[[sanctum_lst_list]]
name = "Worse"
symbol = "WORSE"
mint = "${STSOL}"
logo_uri = "javascript:alert(1)"
[[sanctum_lst_list]]
name = "Elsewhere"
symbol = "ELSE"
mint = "${INF}"
logo_uri = "https://tracker.example.com/logo.png"
`);
  const card = readFileSync(join(root, "components/EarningAssetsCard.tsx"), "utf8");
  add("SP2-8: a list token's logo comes from the list — https, on the app's allow-listed icon hosts only — reaches the row, and falls back to the generic icon",
    parsed.get(HSOL)?.logoUri === "https://raw.githubusercontent.com/igneous-labs/lst-offchain-metadata/master/hSOL/hSOL.png"
      && parsed.get(BNSOL)?.logoUri === undefined && parsed.get(STSOL)?.logoUri === undefined && parsed.get(INF)?.logoUri === undefined
      && derivation.includes("...(sanctum.logoUri ? { logoUrl: sanctum.logoUri } : {}),")
      && card.includes("p.icon ? resolveTokenIcon(p.icon).url : p.logoUrl ?? fallbackTokenUrl")
      && card.includes("{...(!p.icon && p.logoUrl ? { iconFallbackUrl: fallbackTokenUrl } : {})}"),
    String(parsed.get(HSOL)?.logoUri));

  /* SP2-9 the token drawer */
  const staked = readFileSync(join(root, "components/PortfolioStakedAssets.tsx"), "utf8");
  const drawer = readFileSync(join(root, "components/lst/LstHoldingDrawer.tsx"), "utf8");
  add("SP2-9: an LST row opens the stake list's drawer — three cards, ONE holding row, the row's own Add / Convert — and returns after the amount screen",
    /: lstRowOf\(p\) \? \{[\s\S]*?onOpen: \(trigger\) => \{ lstDrawerTriggerRef\.current = trigger; setLstDrawerId\(p\.id\); \}/.test(staked)
      && /const lstActions = lstActionsFor\(p\);\s*if \(lstActions\) return lstActions\.items;/.test(staked)
      && staked.includes("lstActionsFor(lstDrawerPosition, () => { lstDrawerToReopenRef.current = lstDrawerPosition.id; setLstDrawerId(null); })")
      && /if \(lstDrawerToReopenRef\.current != null\) \{ setLstDrawerId\(lstDrawerToReopenRef\.current\);/.test(staked)
      && ["vetting-drawer", "stake-drawer__cards", "STAKE_LIST_TOTAL_LABEL", "STAKE_LIST_VALUE_LABEL", "STAKE_LIST_APY_LABEL", "stake-drawer__stake", "solscanTokenUrl(token.mint)"].every((k) => drawer.includes(k))
      && (drawer.match(/<li /g) ?? []).length === 1 && !/signTransaction|sendTransaction/.test(drawer),
    "drawer");
  /* SP2-10 the walkthrough's Sanctum states (?sanctum=<key>) */
  {
    const keys = SANCTUM_STATES.map((x) => x.key);
    const stateOf = (k: string) => SANCTUM_STATES.find((x) => x.key === k) as SanctumWalkthroughState;
    // The swap each state starts: the row's amount screen as opened, or the exit card's whole holding.
    const legOf = (st: SanctumWalkthroughState) => {
      const open = st.open === "exit" ? { rowId: st.rows[0].id, kind: "convert" as const, text: String(st.rows[0].uiAmount) } : st.open;
      if (open == null) return null;
      const row = lstRowOf(st.rows.find((r) => r.id === open.rowId)!)!;
      const entry = open.kind === "add" ? lstAddEntry(row, { lamports: BigInt(st.walletSolLamports), priceUsd: 175 }) : lstConvertEntry(row);
      const amountRaw = open.text ? BigInt(Math.round(Number(open.text) * 1e9)) : entry.availableRaw;
      return buildLstSwapLeg({ entry, amountRaw, rowId: open.rowId, nowIso: new Date().toISOString() });
    };
    const outcomes = await Promise.all(SANCTUM_STATES.map(async (st) => {
      const leg = legOf(st);
      if (leg == null) return `${st.key}:table`;
      const quote = await sanctumWalkthroughQuoteFetcher(st)(leg, { slippageBps: 50 });
      if (!quote.ok) return `${st.key}:quote_${quote.error}`;
      if (quote.assessment.status === "no_valid_route") return `${st.key}:no_route_${quote.assessment.blockingReasons.join("+")}`;
      const seam = sanctumWalkthroughSeam(st);
      const plan = await seam.planFetcher({ action: leg, takerPublicKey: seam.takerPublicKey!, slippageBps: 50, providerId: "jupiter" });
      const events = eventsForPlanResult(plan, { takerPublicKey: seam.takerPublicKey!, nowMs: Date.now(), providerId: "jupiter", inputAmountRaw: leg.inputAmountRaw });
      const last = events[events.length - 1];
      return `${st.key}:${last.type}${last.type === "plan_failed" ? `_${last.detail}` : last.type === "verification_failed" ? `_${last.detail}` : ""}`;
    }));
    // AMENDED 2026-12-18 (stSOL exit): two stSOL states added — the backing not read (a plan as usual) and a Convert too
    // large for the market (no route: price impact over the ceiling).
    const expected = ["convert-hsol:verified", "convert-exit:verified", "convert-stsol:verified", "convert-stsol-no-backing:verified", "convert-stsol-too-large:no_route_price_impact_high", "convert-too-small:no_route_estimated_cost_high", "add-hsol:verified",
      "add-greyed-bnsol:table", "add-greyed-stsol-inf:table", "add-no-sol:table", "no-route:no_route_price_impact_high", "quote-unavailable:quote_unavailable",
      "declined:verified", "not-sent:verified", "failed:verified", "quote-expired:expire", "not-landed:verified", "pending:verified",
      "disabled:plan_failed_disabled", "refused:plan_failed_rejected_request", "demo:verified"];
    add("SP2-10: every ?sanctum= state's plan passes the browser's real check — or ends as the server or the comparison would end it",
      new Set(keys).size === keys.length && outcomes.join(",") === expected.join(","), outcomes.join(","));

    // The endings after Approve: the pretend wallet and chain answer as named (a send fault once, so Try Again goes through).
    const run = async (k: string) => {
      const seam = sanctumWalkthroughSeam(stateOf(k));
      const leg = legOf(stateOf(k))!;
      const plan = await seam.planFetcher({ action: leg, takerPublicKey: seam.takerPublicKey!, slippageBps: 50, providerId: "jupiter" });
      if (!plan.ok) return "no plan";
      const first = await seam.submit(plan.plan);
      if (first.kind === "declined") return "declined";
      const second = first.kind === "failed" ? await seam.submit(plan.plan) : null;
      const sig = first.kind === "submitted" ? first.signature : second?.kind === "submitted" ? second.signature : "x";
      const reads = [];
      for (let i = 0; i < 4; i += 1) { const r = await seam.confirmationFetcher(sig); reads.push(r.ok ? r.state : "error"); }
      return `${first.kind}${second ? `>${second.kind}` : ""}:${reads[reads.length - 1]}`;
    };
    const endings = await Promise.all(["convert-hsol", "declined", "not-sent", "failed", "not-landed", "pending"].map(async (k) => `${k}=${await run(k)}`));
    add("SP2-10: the endings — declined, wasn't sent (then sent), failed on chain, expired after signing, still pending; the happy path lands",
      endings.join(",") === "convert-hsol=submitted:confirmed,declined=declined,not-sent=failed>submitted:confirmed,failed=submitted:failed,not-landed=submitted:expired,pending=submitted:pending",
      endings.join(","));

    // The banner's words for no route, and the greyed Add on every row that has one.
    const nr = stateOf("no-route");
    const nrQuote = await sanctumWalkthroughQuoteFetcher(nr)(legOf(nr)!, { slippageBps: 50 });
    const view = nrQuote.ok ? presentSwapQuote(nrQuote.assessment, { nowMs: Date.now() }) : null;
    const rows = stateOf("add-greyed-bnsol").rows.map((r) => lstRowOf(r)!);
    const blocked = rows.map((r) => `${r.symbol}:${r.addBlocked ?? "ok"}`).join(",");
    const hsolLowSol = lstAddUsable(lstAddEntry(lstRowOf(stateOf("add-no-sol").rows[0])!, { lamports: BigInt(stateOf("add-no-sol").walletSolLamports), priceUsd: 175 }));
    add("SP2-10: no route says “No swap currently meets our limits” · “Unavailable: Raydium”; Add is greyed on BNSOL, stSOL and INF for their reasons, and on hSOL with 0.11 SOL",
      view?.heading === "No swap currently meets our limits" && view.body === "Unavailable: Raydium"
        && blocked === "hSOL:ok,BNSOL:pool_unchecked,stSOL:deposits_closed,INF:pool_unchecked" && !hsolLowSol,
      `${view?.heading} / ${view?.body} / ${blocked} / ${hsolLowSol}`);

    // The exit card's state opens the hSOL card the real pipeline builds, on the state's own quotes.
    const exitState = stateOf("convert-exit");
    const rail = buildSanctumWalkthroughRail(exitState, sanctumWalkthroughQuoteFetcher(exitState));
    const page = readFileSync(join(process.cwd(), "src/pages/SwapWalkthroughPage.tsx"), "utf8");
    add("SP2-10: the walkthrough opens each state directly (?sanctum=<key>) on the pretend swap seam — never the real wallet — the rows' quotes and the exit card's too",
      rail.cards.some((c) => c.id === SANCTUM_EXIT_CARD_ID) && page.includes("href={`?sanctum=${x.key}`}")
        && /<SwapExecutionSeamContext\.Provider value=\{seam\}>[\s\S]{0,1500}<PortfolioStakedAssets[\s\S]{0,900}lstQuoteFetcher=\{quotes\}/.test(page)
        && page.includes("initialLstSwap={state.open !== \"exit\" ? state.open : null}") && page.includes("autoOpenId={SANCTUM_EXIT_CARD_ID}"),
      rail.cards.map((c) => c.id).join(","));
  }
  return checks;
}
