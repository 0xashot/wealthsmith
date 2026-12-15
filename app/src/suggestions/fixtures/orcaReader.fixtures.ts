/**
 * orcaReader.fixtures — the Orca Whirlpool READER and the row it makes (orcaExecutionDecision, 2026-12-15).
 *   ORD-1 the row, from the chain: tokens, "Fees earned" from tick data (not the stale checkpoint), the range, the
 *         execution identity tagged by venue, Manage; Orca's live API adds symbols and the pool's recent yield
 *   ORD-2 a position NEVER vanishes for lack of an HTTP answer: API down, an error, a pool it does not list, an
 *         unknown token — the row is still there, APY "—"
 *   ORD-3 out of range (the chip's source), no liquidity but fees, tick data that cannot be read, locked, bundled
 *   ORD-4 the venue tag: an Orca row never carries Meteora's `lpPosition`, and nothing Meteora picks it up
 *   ORD-5 what the browser needs before a plan: the estimate, the Add from one typed side, the spare-funds limits
 *         (Meteora's own rule), why actions are greyed
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Buffer } from "buffer";
import { PublicKey } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { ORCA_MANAGE_URL, ORCA_POOL_INFO_RETRY_AFTER_MS, ORCA_POOLS_URL, fetchOrcaPositions, isNftCandidate, orcaPositionToRow, orcaUnclaimedFees, parseOrcaPoolsResponse } from "../../wallet/orcaWhirlpools";
import { ORCA_ACCOUNT, ORCA_WHIRLPOOL_PROGRAM_ID, decodeOrcaPosition, decodeOrcaTick, decodeOrcaWhirlpool } from "../../wallet/orcaAccounts";
import { orcaTickIndexToSqrtPrice } from "../../wallet/orcaMath";
import { priceFeesEarned } from "../../wallet/lpFeesEarned";
import { applyPrice } from "../../wallet/portfolioPositionDerivation";
import type { WalletPosition } from "../../wallet/walletPosition";
import { ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM, ORCA_WSOL_MINT } from "../orcaExecution/orcaContracts";
import { orcaAddQuote } from "../orcaExecution/orcaAmounts";
import { orcaActionBlockedReason, orcaAddLimits, orcaRowAddQuote, orcaRowWithdrawQuote, orcaWithdrawEstimate } from "../orcaExecution/orcaRowAmounts";
import { meteoraAddLimits } from "../meteoraExecution/meteoraAddApi";
import { deriveMeteoraExitSuggestions } from "../meteoraExitSuggestion";
import { METEORA_WALKTHROUGH_ROWS } from "../../pages/meteoraWalkthroughFixtures";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";
import { SCENE, USDC, key, mintData, positionData, scene, type Scene } from "./orcaFixtureChain";

// Kept apart from the path so this file never holds a full API address as one literal (16H-G-BJ).
const LIVE_API = "https://" + "api.orca.so/v2/solana/pools";
const J = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));
const near = (a: number | null | undefined, b: number) => typeof a === "number" && Math.abs(a - b) < 1e-9;

/** A pretend Orca API: answers for the pools given, counts the calls, or fails the way the test says. */
function api(pools: Array<{ address: string; a?: string; b?: string; week?: string }>, mode: "ok" | "throw" | "500" | "garbage" = "ok") {
  const calls: string[] = [];
  const fetchImpl = (async (url: unknown) => {
    calls.push(String(url));
    if (mode === "throw") throw new Error("network down");
    if (mode === "500") return new Response("oops", { status: 500 });
    if (mode === "garbage") return new Response("<html>", { status: 200 });
    return new Response(JSON.stringify({ data: pools.map((p) => ({ address: p.address, tokenA: { symbol: p.a }, tokenB: { symbol: p.b }, stats: { "7d": { yieldOverTvl: p.week } } })) }), { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

let clock = 1_800_000_000_000;
/** Each read an hour after the last, so the reader's own 10-minute pool-info cache never answers for the API. */
const read = async (s: Scene, a: ReturnType<typeof api>, mints?: string[]): Promise<WalletPosition[]> => {
  clock += 3_600_000;
  return fetchOrcaPositions(s.chain.connection, mints ?? [s.positionMint], { fetchImpl: a.fetchImpl, now: clock });
};

export async function runOrcaReaderFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const source = (f: string) => readFileSync(join(root, f), "utf8");
  const WEEK = "0.0125798726754985"; // Orca's own figure for the SOL/USDC pool, 2026-12-15

  /* ORD-1 */
  const s = scene();
  const live = api([{ address: s.whirlpool, a: "SOL", b: "USDC", week: WEEK }]);
  const rows = await read(s, live);
  const row = rows[0];
  add("ORD-1: one row per position — Orca, the pair, the two tokens the position stands for at the pool's price (0.7307 SOL + 60.0491 USDC), keyed by its NFT, valued later from its legs",
    rows.length === 1 && row.id === `orca-${s.position}` && row.source === "orca" && row.type === "protocol" && row.protocol === "Orca" && row.name === "Orca Whirlpool" && row.symbol === "SOL/USDC" && row.mint === s.positionMint
      && row.detection === "protocol_api" && row.valueUsd === null && J(row.legs) === J([{ mint: ORCA_WSOL_MINT, uiAmount: 0.730747379, side: "long" }, { mint: USDC, uiAmount: 60.049067, side: "long" }]) && /^0\.7307 SOL \+ 60\.049\d* USDC$/.test(row.amount),
    rows.length === 1 ? `${row.symbol} ${row.amount}` : `${rows.length} rows`);
  add("ORD-1: FEES EARNED are read properly — owed plus what has grown inside the range since (0.003313906 SOL + 1.839214 USDC), not the 7 / 11 base units the account's stale checkpoint records",
    J(row?.feesEarned) === J({ legs: [{ mint: ORCA_WSOL_MINT, uiAmount: 0.003313906 }, { mint: USDC, uiAmount: 1.839214 }], valueUsd: null }), J(row?.feesEarned));
  const priced = row ? priceFeesEarned(applyPrice(row, new Map([[ORCA_WSOL_MINT, { priceUsd: 55 }], [USDC, { priceUsd: 1 }]])), new Map([[ORCA_WSOL_MINT, { priceUsd: 55 }], [USDC, { priceUsd: 1 }]])) : null;
  add("ORD-1: the portfolio's own pricing values the row from its legs and its fees from the same prices — no extra wiring",
    near(priced?.valueUsd, 0.730747379 * 55 + 60.049067) && near(priced?.feesEarned?.valueUsd, 0.003313906 * 55 + 1.839214), `${priced?.valueUsd} / ${priced?.feesEarned?.valueUsd}`);
  const id = row?.orcaPosition;
  add("ORD-1: the row carries its execution identity, TAGGED BY VENUE: the position, its NFT mint and that mint's token program, the pool, the range, the liquidity and the price as read, both tokens with their programs and decimals",
    J(id) === J({
      venue: "orca_whirlpool", position: s.position, positionMint: s.positionMint, positionMintProgram: ORCA_TOKEN_2022_PROGRAM, whirlpool: s.whirlpool,
      tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper, tickSpacing: SCENE.tickSpacing, liquidity: SCENE.liquidity.toString(), sqrtPrice: SCENE.sqrtPrice.toString(),
      tokenA: { mint: ORCA_WSOL_MINT, program: ORCA_TOKEN_PROGRAM, decimals: 9 }, tokenB: { mint: USDC, program: ORCA_TOKEN_PROGRAM, decimals: 6 },
      range: "in", bundled: false, locked: false,
    }), J(id));
  add("ORD-1: Manage goes to Orca's own portfolio page", row?.manageUrl === "https://www.orca.so/portfolio" && ORCA_MANAGE_URL === row?.manageUrl, String(row?.manageUrl));
  // AMENDED 2026-12-15 (the owner: "keep it empty"): the pool's 7-day yield is still read, but an Orca row carries NO
  // rate — so no Est. Earnings; its unclaimed fees are shown instead.
  add("ORD-1: Orca's LIVE API is asked only for the pools held, by address, no key — and the row carries no rate (APY and Est. Earnings empty), even in range",
    live.calls.length === 1 && live.calls[0] === `${ORCA_POOLS_URL}?addresses=${s.whirlpool}` && ORCA_POOLS_URL === LIVE_API && row?.apy === null && row?.orcaPosition?.range === "in", `${row?.apy}`);
  add("ORD-1: three batched chain reads for a plain position (the position; its pool, NFT mint and lock record; the token mints and tick arrays)", s.chain.requests === 3, `${s.chain.requests}`);

  /* ORD-2 — never vanishes */
  {
    const outcomes: Array<[string, WalletPosition[], boolean]> = [];
    const down = scene();
    outcomes.push(["the API is unreachable", await read(down, api([], "throw")), true]);
    outcomes.push(["the API answers 500", await read(scene(), api([], "500")), true]);
    outcomes.push(["the API answers something that is not JSON", await read(scene(), api([], "garbage")), true]);
    outcomes.push(["the API does not list this pool", await read(scene(), api([{ address: key(150), a: "X", b: "Y", week: "0.5" }])), true]);
    const bad = outcomes.filter(([, r]) => !(r.length === 1 && r[0].apy === null && r[0].symbol === "SOL/USDC" && r[0].feesEarned != null && r[0].orcaPosition?.venue === "orca_whirlpool" && r[0].legs?.length === 2));
    add("ORD-2: A POSITION NEVER VANISHES for lack of an HTTP answer — API unreachable, an error, not JSON, a pool it does not list: the row is still there from chain data (tokens, fees, identity), APY \"—\"",
      bad.length === 0, bad.map(([l, r]) => `${l}: ${r.length} rows`).join("; ") || `${outcomes.length} cases`);
    /* Review finding 8 (2026-12-15) — after a failed or timed-out call the API is left alone for 90 s. An injected clock. */
    {
      const s = scene({}, 60);
      const answer = [{ address: s.whirlpool, a: "SOL", b: "USDC", week: WEEK }];
      clock += 3_600_000;
      const t0 = clock;
      const at = async (ms: number, a: ReturnType<typeof api>) => ({ rows: await fetchOrcaPositions(s.chain.connection, [s.positionMint], { fetchImpl: a.fetchImpl, now: t0 + ms }), calls: a.calls.length });
      const whole = (r: { rows: WalletPosition[] }) => r.rows.length === 1 && r.rows[0].symbol === "SOL/USDC" && r.rows[0].feesEarned != null && r.rows[0].orcaPosition?.venue === "orca_whirlpool";
      // A call that never answers in time: the reader's own timeout aborts it (here the pretend API rejects as an abort does).
      const hung = { calls: [] as string[], fetchImpl: (async (url: unknown) => { hung.calls.push(String(url)); throw new DOMException("The operation was aborted.", "AbortError"); }) as typeof fetch };
      const first = await at(0, hung);
      const soon = await at(30_000, api(answer));
      const justBefore = await at(ORCA_POOL_INFO_RETRY_AFTER_MS - 1, api(answer));
      const after = await at(ORCA_POOL_INFO_RETRY_AFTER_MS, api(answer));
      const cached = await at(ORCA_POOL_INFO_RETRY_AFTER_MS + 60_000, api([], "throw"));
      // A 500 and a non-JSON answer are failures too; a good answer that does not list the pool is not.
      const s2 = scene({}, 70);
      const at2 = async (ms: number, a: ReturnType<typeof api>) => { const rows = await fetchOrcaPositions(s2.chain.connection, [s2.positionMint], { fetchImpl: a.fetchImpl, now: t0 + ms }); return { rows, calls: a.calls.length }; };
      const e500 = await at2(0, api([], "500")), after500 = await at2(1_000, api([]));
      const garbage = await at2(100_000, api([], "garbage")), afterGarbage = await at2(101_000, api([]));
      const unlisted = await at2(200_000, api([])), afterUnlisted = await at2(201_000, api([]));
      clock = t0 + 300_000;
      add("ORD-2: AFTER A FAILED OR TIMED-OUT CALL Orca's API is not asked again for 90 s (injected clock) — the first refresh waits on it once, the next ones do not call it at all and still show the row from the chain; at 90 s it is asked again; a 500 and a non-JSON answer count as failures, an answer that merely lacks the pool does not; a good answer is still kept 10 minutes",
        ORCA_POOL_INFO_RETRY_AFTER_MS === 90_000
          && first.calls === 1 && whole(first) && first.rows[0].apy === null
          && soon.calls === 0 && whole(soon) && soon.rows[0].apy === null
          && justBefore.calls === 0 && whole(justBefore)
          // AMENDED 2026-12-15: rows carry no rate now, so the cache is proven by the calls alone.
          && after.calls === 1 && whole(after) && after.rows[0].apy === null
          && cached.calls === 0 && whole(cached)
          && e500.calls === 1 && after500.calls === 0 && whole(e500) && whole(after500)
          && garbage.calls === 1 && afterGarbage.calls === 0 && whole(afterGarbage)
          && unlisted.calls === 1 && afterUnlisted.calls === 1 && whole(afterUnlisted),
        J([first.calls, soon.calls, justBefore.calls, after.calls, cached.calls, e500.calls, after500.calls, garbage.calls, afterGarbage.calls, unlisted.calls, afterUnlisted.calls, after.rows[0]?.apy]));
    }
    const unknownA = key(151), unknownB = key(152);
    const odd = () => scene({ mintA: { address: unknownA, program: ORCA_TOKEN_2022_PROGRAM, data: mintData(5) }, mintB: { address: unknownB, program: ORCA_TOKEN_PROGRAM, data: mintData(8) } });
    const noApi = (await read(odd(), api([], "throw")))[0];
    const withApi = (await read(odd(), api([{ address: odd().whirlpool, a: "FOO", b: "BAR", week: "0.001" }])))[0];
    add("ORD-2: tokens the app does not know — decimals and token programs still come from the chain; the symbols are Orca's when it answers, else shortened mints (never a dropped row)",
      noApi != null && noApi.symbol === `${unknownA.slice(0, 4)}…${unknownA.slice(-4)}/${unknownB.slice(0, 4)}…${unknownB.slice(-4)}` && noApi.orcaPosition?.tokenA.decimals === 5 && noApi.orcaPosition.tokenA.program === ORCA_TOKEN_2022_PROGRAM && noApi.orcaPosition.tokenB.decimals === 8
        && withApi != null && withApi.symbol === "FOO/BAR" && /FOO \+ .* BAR$/.test(withApi.amount), `${noApi?.symbol} | ${withApi?.symbol}`);
    const parsed = parseOrcaPoolsResponse({ data: [null, 5, { address: 7 }, { address: "p1" }, { address: "p2", tokenA: { symbol: "" }, tokenB: { symbol: "X".repeat(40) }, stats: { "7d": { yieldOverTvl: "abc" } } }, { address: "p3", stats: { "7d": { yieldOverTvl: "-0.1" } } }, { address: "p4", stats: { "7d": { yieldOverTvl: "50" } } }, { address: "p5", tokenA: { symbol: "SOL" }, tokenB: { symbol: "USDC" }, stats: { "7d": { yieldOverTvl: 0.007 } } }] });
    add("ORD-2: Orca's answer is read tolerantly — a missing, malformed, negative or absurd figure is simply absent; nothing in it can break the read",
      parsed.size === 5 && J(parsed.get("p1")) === "{}" && J(parsed.get("p2")) === "{}" && J(parsed.get("p3")) === "{}" && J(parsed.get("p4")) === "{}" && parsed.get("p5")?.aSymbol === "SOL" && near(parsed.get("p5")?.aprPct, 36.5)
        && parseOrcaPoolsResponse(null).size === 0 && parseOrcaPoolsResponse({ data: "x" }).size === 0 && parseOrcaPoolsResponse([]).size === 0, J([...parsed]));
    const reader = source("wallet/orcaWhirlpools.ts");
    const code = reader.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    add("ORD-2: the frozen v1 pool list is gone from the reader (it was 18 MB, 20 months stale, and dropped any pool it lacked); no WASM is loaded; the portfolio read still calls it the same way",
      !code.includes("api.mainnet.orca.so") && !code.includes("whirlpool/list") && !/@orca-so\//.test(code) && reader.includes("REWRITTEN 2026-12-15") && reader.includes('import { Buffer } from "buffer"')
        && source("wallet/useWalletPortfolio.ts").includes("mod.fetchOrcaPositions(connection, candidateNftMints)"), "reader");
  }

  /* ORD-3 — range, empty positions, unreadable ticks, locked, bundled */
  {
    const info = (x: Scene) => api([{ address: x.whirlpool, a: "SOL", b: "USDC", week: WEEK }]);
    const below = scene({ sqrtPrice: orcaTickIndexToSqrtPrice(-40000), tickCurrent: -40000 });
    const above = scene({ sqrtPrice: orcaTickIndexToSqrtPrice(-20000), tickCurrent: -20000 });
    const rb = (await read(below, info(below)))[0], ra = (await read(above, info(above)))[0];
    add("ORD-3: OUT OF RANGE is on the row (the chip's source): below the range the position is all token A, above it all token B — and its APY is \"—\", because it earns nothing there, whatever the pool's rate",
      rb?.orcaPosition?.range === "below" && rb.legs?.[1].uiAmount === 0 && (rb.legs?.[0].uiAmount ?? 0) > 0 && rb.apy === null
        && ra?.orcaPosition?.range === "above" && ra.legs?.[0].uiAmount === 0 && (ra.legs?.[1].uiAmount ?? 0) > 0 && ra.apy === null && rows[0].orcaPosition?.range === "in", `${rb?.orcaPosition?.range} ${ra?.orcaPosition?.range}`);
    const empty = scene({ liquidity: 0n, owedA: 700_000n, owedB: 900_000n });
    const re = await read(empty, info(empty));
    add("ORD-3: a position with NO liquidity left but unclaimed fees is still shown (it was dropped) — 0 of each token, the fees the account records, no APY; two reads suffice (no tick arrays needed)",
      re.length === 1 && re[0].legs?.every((l) => l.uiAmount === 0) === true && J(re[0].feesEarned?.legs.map((l) => l.uiAmount)) === J([0.0007, 0.9]) && re[0].apy === null && re[0].orcaPosition?.liquidity === "0", J(re[0]?.feesEarned));
    const gone = scene({ liquidity: 0n, owedA: 0n, owedB: 0n });
    add("ORD-3: no liquidity and nothing to collect is not a holding — no row", (await read(gone, info(gone))).length === 0, "0 rows");
    const dynamic = scene({ dynamicTickArrays: true });
    const rd = (await read(dynamic, info(dynamic)))[0];
    add("ORD-3: tick data that cannot be decoded (a dynamic tick array) → the row is shown with NO fees figure, never a guessed one",
      rd != null && rd.feesEarned === undefined && rd.orcaPosition?.range === "in" && rd.legs?.length === 2 && decodeOrcaTick(dynamic.chain.accounts.get([...dynamic.chain.accounts.keys()].find((k) => dynamic.chain.accounts.get(k)!.data.length === 400)!)!.data, dynamic.whirlpool, SCENE.tickLower, 4) === null, String(rd?.feesEarned));
    const locked = scene({ locked: true });
    const rl = (await read(locked, info(locked)))[0];
    add("ORD-3: a LOCKED position (its lock record exists) is flagged on the row", rl?.orcaPosition?.locked === true && rl.orcaPosition.bundled === false && rows[0].orcaPosition?.locked === false, String(rl?.orcaPosition?.locked));
    // A bundle: its NFT is the bundle's mint; each occupied slot is a Position account at its own address.
    const b = scene();
    const bundleMint = key(160);
    const program = new PublicKey(ORCA_WHIRLPOOL_PROGRAM_ID);
    const bundle = PublicKey.findProgramAddressSync([Buffer.from("position_bundle"), new PublicKey(bundleMint).toBuffer()], program)[0].toBase58();
    const slot = PublicKey.findProgramAddressSync([Buffer.from("bundled_position"), new PublicKey(bundleMint).toBuffer(), Buffer.from("3")], program)[0].toBase58();
    const bundleData = Buffer.alloc(136);
    Buffer.from(ORCA_ACCOUNT.positionBundle, "hex").copy(bundleData, 0);
    new PublicKey(bundleMint).toBuffer().copy(bundleData, 8);
    bundleData[40] = 1 << 3;
    b.chain.set(bundle, ORCA_WHIRLPOOL_PROGRAM_ID, bundleData);
    b.chain.set(slot, ORCA_WHIRLPOOL_PROGRAM_ID, positionData({ whirlpool: b.whirlpool, mint: bundleMint, liquidity: SCENE.liquidity, tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper, checkpointA: SCENE.checkpointA, checkpointB: SCENE.checkpointB }));
    b.chain.set(bundleMint, ORCA_TOKEN_PROGRAM, mintData(0));
    const both = await read(b, info(b), [b.positionMint, bundleMint]);
    const bundled = both.find((r) => r.id === `orca-${slot}`);
    add("ORD-3: a BUNDLED position is read (through the bundle's NFT) and flagged — its row names the bundle's mint, beside the wallet's plain position",
      both.length === 2 && bundled?.orcaPosition?.bundled === true && bundled.mint === bundleMint && bundled.orcaPosition.position === slot && both.some((r) => r.id === `orca-${b.position}` && r.orcaPosition?.bundled === false), both.map((r) => `${r.id.slice(5, 11)}:${r.orcaPosition?.bundled}`).join(","));
    const none = scene();
    add("ORD-3: an NFT that is not an Orca position gives nothing; no candidates, no requests",
      (await read(none, info(none), [key(161)])).length === 0 && (await fetchOrcaPositions(none.chain.connection, [])).length === 0 && isNftCandidate(0, "1") && !isNftCandidate(6, "1") && !isNftCandidate(0, "0"), `${none.chain.requests}`);
    const pos = decodeOrcaPosition(s.chain.accounts.get(s.position)!.data), pool = decodeOrcaWhirlpool(s.chain.accounts.get(s.whirlpool)!.data);
    add("ORD-3: the decoders check what they are given — a pool's bytes are not a position, a position's are not a pool, a short buffer is neither",
      pos?.whirlpool === s.whirlpool && pos.positionMint === s.positionMint && pos.liquidity === SCENE.liquidity && pool?.tickSpacing === 4 && pool.tokenMintB === USDC && pool.sqrtPrice === SCENE.sqrtPrice
        && decodeOrcaPosition(s.chain.accounts.get(s.whirlpool)!.data) === null && decodeOrcaWhirlpool(s.chain.accounts.get(s.position)!.data) === null && decodeOrcaPosition(Buffer.alloc(10)) === null && decodeOrcaPosition(Buffer.alloc(216)) === null, "decoders");
    const stale = orcaUnclaimedFees({ position: { ...pos!, liquidity: 5n }, pool: pool!, tickLower: null, tickUpper: null });
    add("ORD-3: with liquidity and no tick data the fees are unknown (null) — the stale checkpoint is never shown as if it were the amount", stale === null && orcaPositionToRow({ address: s.position, nftMint: s.positionMint, bundled: false, locked: false, nftMintProgram: null, position: { ...pos!, tickUpper: pos!.tickLower }, pool: pool!, mintA: { program: ORCA_TOKEN_PROGRAM, decimals: 9, transferHook: false, transferFeeBps: 0 }, mintB: { program: ORCA_TOKEN_PROGRAM, decimals: 6, transferHook: false, transferFeeBps: 0 }, tickLower: null, tickUpper: null }) === null, String(stale));
  }

  /* ORD-4 — the venue tag: Meteora never picks an Orca row */
  {
    const valued = { ...row, valueUsd: 5_000, feesEarned: { ...row.feesEarned!, valueUsd: 12.5 } } as WalletPosition;
    const exitsFor = (positions: WalletPosition[]) => deriveMeteoraExitSuggestions({ ...inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), ...positions] }) }, FIXTURE_GENERATED_AT);
    const meteoraRow = { ...METEORA_WALKTHROUGH_ROWS[0], valueUsd: 1240 } as WalletPosition;
    add("ORD-4: an Orca row never carries `lpPosition` (Meteora's) — its identity is `orcaPosition`, venue \"orca_whirlpool\"",
      rows.every((r) => r.lpPosition === undefined && r.orcaPosition?.venue === "orca_whirlpool") && !("lpPosition" in row), Object.keys(row).join(","));
    add("ORD-4: Meteora's exit card ignores a $5,000 Orca row with two tokens and fees — and still finds the Meteora row beside it",
      exitsFor([valued]).length === 0 && exitsFor([valued, meteoraRow]).length === 1 && exitsFor([valued, meteoraRow])[0].reviewDetails?.meteoraExit?.row.id === meteoraRow.id, `${exitsFor([valued]).length} / ${exitsFor([valued, meteoraRow]).length}`);
    const types = source("wallet/walletPosition.ts");
    const exitRule = source("suggestions/meteoraExitSuggestion.ts");
    const menu = source("components/PortfolioYieldStrategies.tsx");
    add("ORD-4: Meteora's checks still key on `lpPosition` alone, whose pool types are still only Meteora's three — the Orca identity is a separate field",
      types.includes('lpPosition?: { poolType: "dlmm" | "damm_v2" | "damm_v1"; position: string; pool: string };') && types.includes("orcaPosition?: OrcaPositionIdentity;") && types.includes('venue: "orca_whirlpool";')
        && exitRule.includes("const lp = p.lpPosition;") && exitRule.includes("if (lp == null || legs.length !== 2) continue;") && menu.includes("if (p.lpPosition && (p.legs?.length ?? 0) === 2) {"), "lpPosition");
    const readerCode = source("wallet/orcaWhirlpools.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    add("ORD-4: the reader's code never writes an `lpPosition`", !/lpPosition/.test(readerCode) && /orcaPosition,/.test(readerCode), "reader");
  }

  /* ORD-5 — what the browser needs before a plan */
  {
    const idn = row.orcaPosition!;
    const pricedRow = { ...row, valueUsd: 100.24, feesEarned: { ...row.feesEarned!, valueUsd: 2.02 } } as WalletPosition;
    const halfEst = orcaWithdrawEstimate(pricedRow, 5000), allEst = orcaWithdrawEstimate(pricedRow, 10_000);
    add("ORD-5: withdraw estimate from the row's own figures — the share of each token PLUS the unclaimed fees at every share (an Orca withdrawal always collects them); dollars only when priced",
      near(halfEst.legs[0].uiAmount, 0.730747379 / 2 + 0.003313906) && near(halfEst.legs[1].uiAmount, 60.049067 / 2 + 1.839214) && near(halfEst.legs[1].feeUiAmount, 1.839214) && near(halfEst.valueUsd, 50.12 + 2.02)
        && near(allEst.valueUsd, 102.26) && orcaWithdrawEstimate(row, 5000).valueUsd === null, J(halfEst));
    const wq = orcaRowWithdrawQuote(idn, 5000);
    add("ORD-5: the same share in base units from the row's identity (liquidity, range, price as read) — core's figures",
      wq != null && wq.liquidity === 446840838n && wq.estA === 365373689n && wq.estB === 30024533n && wq.minA === 361719952n && orcaRowWithdrawQuote({ ...idn, liquidity: "x" }, 5000) === null && orcaRowWithdrawQuote(idn, 0) === null, J(wq));
    const typed = orcaRowAddQuote(idn, { side: "a", raw: "100000000" }, { a: "2900000000", b: "500000000" });
    const direct = orcaAddQuote({ sqrtPrice: SCENE.sqrtPrice, tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper, input: { side: "a", raw: 100_000_000n }, limits: { a: 2_900_000_000n, b: 500_000_000n } });
    const outOfRange = orcaRowAddQuote({ ...idn, sqrtPrice: orcaTickIndexToSqrtPrice(-20000).toString(), range: "above" }, { max: true }, { a: "2900000000", b: "500000000" });
    const wrong = orcaRowAddQuote({ ...idn, sqrtPrice: orcaTickIndexToSqrtPrice(-20000).toString(), range: "above" }, { side: "a", raw: "1000" }, { a: "2900000000", b: "500000000" });
    add("ORD-5: an Add from ONE typed side, from the row — the other side follows (0.1 SOL → 8.217487 USDC); out of range it is one-sided (only USDC above the range; SOL typed → wrong_side); a malformed figure is no quote",
      typed.ok && J(typed) === J(direct) && typed.quote.amountB === 8_217_487n && outOfRange.ok && outOfRange.quote.sides === "b_only" && outOfRange.quote.amountA === 0n && outOfRange.quote.maxB === 500_000_000n
        && !wrong.ok && wrong.error === "wrong_side" && !orcaRowAddQuote(idn, { side: "a", raw: "1.5" }, { a: "1", b: "1" }).ok && !orcaRowAddQuote({ ...idn, sqrtPrice: "" }, { max: true }, { a: "1", b: "1" }).ok, J([typed, outOfRange]));
    const wallet: WalletPosition[] = [
      { id: "sol", source: "wallet", type: "native", symbol: "SOL", amount: "3000000000", uiAmount: 3, decimals: 9, detection: "direct_wallet_balance" },
      { id: "usdc", source: "wallet", type: "token", symbol: "USDC", mint: USDC, amount: "900000000", uiAmount: 900, decimals: 6, detection: "direct_wallet_balance" },
    ];
    const mints: [string, string] = [ORCA_WSOL_MINT, USDC];
    add("ORD-5: SPARE FUNDS ONLY, by Meteora Add's own rule and function — SOL less the 0.1 SOL reserve, USDC above the Safety Buffer (none when the buffer can't be sized)",
      J(orcaAddLimits(mints, wallet, "500000000")) === J({ a: "2900000000", b: "500000000" }) && J(orcaAddLimits(mints, wallet, null)) === J({ a: "2900000000", b: "0" })
        && [["500000000"], [null], ["5000000000"], ["x"]].every(([above]) => J(orcaAddLimits(mints, wallet, above)) === J(meteoraAddLimits(mints, wallet, above)))
        && source("suggestions/orcaExecution/orcaRowAmounts.ts").includes("return meteoraAddLimits(mints, positions, aboveBufferRaw);"), J(orcaAddLimits(mints, wallet, "500000000")));
    add("ORD-5: why a row's Withdraw and Add are greyed — bundled, else locked; otherwise they are offered",
      orcaActionBlockedReason({ bundled: true, locked: true }) === "bundled" && orcaActionBlockedReason({ bundled: false, locked: true }) === "locked" && orcaActionBlockedReason({ bundled: false, locked: false }) === null && orcaActionBlockedReason(undefined) === null, "reasons");
  }

  return checks;
}
