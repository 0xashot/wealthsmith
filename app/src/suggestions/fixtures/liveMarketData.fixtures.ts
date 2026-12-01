/**
 * liveMarketData.fixtures — every market figure the app shows is LIVE (Ashot, 2026-11-30).
 *
 * Held here, end to end:
 *   LMD-1  what the server sends is read section by section, and anything implausible is left out;
 *   LMD-2  the app dates every figure itself — an old or future-stamped reading is not shown;
 *   LMD-3  an epoch's length is put in words from the measurement;
 *   LMD-4  the validator's rate is derived from what the chain paid — pure arithmetic;
 *   LMD-5  the read: delinquent / missing validator, pruned epochs, and a commission that just changed;
 *   LMD-6  the service: first read awaited, later ones from memory, failures keep the OLD time;
 *   LMD-7  the app's one request, and what it does when the server has nothing;
 *   LMD-8  nothing on the real-wallet path holds a rate of its own.
 *
 * Figures are the mainnet readings of 2026-11-30: the Jupiter validator's vote account was paid
 * 70.33 SOL for epoch 1100 at 5% commission on 9,665,748 SOL of stake, at 339.8 epochs a year.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  JITOSOL_MINT, MARKET_DATA_MAX_AGE_MS, MARKET_DATA_PATH, MARKET_DATA_SCHEMA_VERSION, NO_LIVE_MARKET_FIGURES, STAKING_APY_SANITY_RANGE_PCT,
  epochLengthText, liveJitoSolStaking, liveMarketFigures, liveNativeStaking, liveNetworkTiming, parseMarketData, withinMarketDataWindow,
  type MarketData,
} from "../marketData/marketDataContracts";
import { fetchMarketData } from "../marketData/marketDataClient";
import { DEMO_LIVE_MARKET_FIGURES } from "../marketData/demoMarketFigures";
import {
  MARKET_DATA_REFRESH_MS, NATIVE_STAKING_REWARD_LOOKBACK_EPOCHS, createMarketDataHandler, createMarketDataService, nativeStakingApyFromVoteReward,
  readJitoSolStaking, readNativeStaking, type CommissionMemo, type MarketDataRpc,
} from "../../server/marketData/marketDataService";
import { epochTimingFromSlotMs } from "../../wallet/epochTiming";
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import type { FixtureCheck } from "./fixtureCheck";

const near = (a: number | null | undefined, b: number, tolerance: number): boolean => typeof a === "number" && Math.abs(a - b) <= tolerance;
const NOW = Date.parse("2026-11-30T17:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const HOUR = 3_600_000;
const SOL = 1_000_000_000;

const doc = (over: Partial<Record<keyof MarketData, unknown>> = {}): Record<string, unknown> => ({
  schemaVersion: 1,
  generatedAt: iso(NOW),
  network: { slotMs: 214.6, epoch: 1101, epochSeconds: 92_700, observedAt: iso(NOW) },
  nativeStaking: { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct: 4.82, commissionPct: 5, rewardEpoch: 1100, observedAt: iso(NOW) },
  liquidStaking: { jitosol: { mint: JITOSOL_MINT, apyPct: 4.93, observedAt: iso(NOW) } },
  ...over,
});

const EPOCH = { epoch: 1101, slotIndex: 205_849, slotsInEpoch: 432_000, absoluteSlot: 475_837_849 };
const TIMING = epochTimingFromSlotMs(EPOCH, 214.6, "performance_samples", NOW)!;

/** The chain, stubbed, with a count of every read. */
function rpcStub(over: Partial<MarketDataRpc> = {}): MarketDataRpc & { calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const count = <A extends unknown[], R>(name: string, fn: (...a: A) => R) => (...a: A): R => { calls[name] = (calls[name] ?? 0) + 1; return fn(...a); };
  const base: MarketDataRpc = {
    getEpochInfo: async () => EPOCH,
    getRecentPerformanceSamples: async () => Array.from({ length: 60 }, () => ({ numSlots: 279, samplePeriodSecs: 60 })),
    getBlockTime: async () => null,
    getValidator: async () => ({ commissionPct: 5, activatedStakeLamports: 9_665_748 * SOL, delinquent: false }),
    getVoteAccountReward: async (_vote, epoch) => (epoch === 1100 ? 70.33 * SOL : epoch === 1099 ? 69.28 * SOL : 69.88 * SOL),
    getStakePoolApyPct: async () => 4.93,
  };
  const merged = { ...base, ...over };
  return {
    calls,
    getEpochInfo: count("getEpochInfo", merged.getEpochInfo),
    getRecentPerformanceSamples: count("getRecentPerformanceSamples", merged.getRecentPerformanceSamples),
    getBlockTime: count("getBlockTime", merged.getBlockTime),
    getValidator: count("getValidator", merged.getValidator),
    getVoteAccountReward: count("getVoteAccountReward", merged.getVoteAccountReward),
    getStakePoolApyPct: count("getStakePoolApyPct", merged.getStakePoolApyPct),
  };
}

const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});

export async function runLiveMarketDataFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const src = (p: string) => readFileSync(join(root, p), "utf8");
  const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  add("LMD-1: what the server sends is read section by section — a missing or implausible figure is left out, and the rest are kept", (() => {
    const good = parseMarketData(doc());
    const section = <K extends "network" | "nativeStaking">(key: K, change: Record<string, unknown>) =>
      parseMarketData(doc({ [key]: { ...(doc()[key] as Record<string, unknown>), ...change } }))?.[key];
    const jito = (change: Record<string, unknown>) => parseMarketData(doc({ liquidStaking: { jitosol: { mint: JITOSOL_MINT, apyPct: 4.93, observedAt: iso(NOW), ...change } } }))?.liquidStaking.jitosol;
    const onlyNetwork = parseMarketData(doc({ nativeStaking: null, liquidStaking: undefined }));
    return good !== null && good.schemaVersion === MARKET_DATA_SCHEMA_VERSION && good.nativeStaking?.apyPct === 4.82 && good.nativeStaking.commissionPct === 5 &&
      good.network?.epochSeconds === 92_700 && good.liquidStaking.jitosol?.apyPct === 4.93 &&
      // Not this document at all.
      parseMarketData(null) === null && parseMarketData("x") === null && parseMarketData([]) === null &&
      parseMarketData(doc({ schemaVersion: 2 })) === null && parseMarketData(doc({ generatedAt: "yesterday" })) === null &&
      // One section gone or broken: only that one is null.
      onlyNetwork !== null && onlyNetwork.network !== null && onlyNetwork.nativeStaking === null && onlyNetwork.liquidStaking.jitosol === null &&
      // A rate for ANOTHER validator is not this card's rate.
      section("nativeStaking", { voteAccount: "Vote111111111111111111111111111111111111111" }) === null &&
      // Implausible rates and commissions are faults, not figures — never clamped into range.
      section("nativeStaking", { apyPct: 0 }) === null && section("nativeStaking", { apyPct: 0.2 }) === null && section("nativeStaking", { apyPct: 25 }) === null &&
      section("nativeStaking", { apyPct: "4.82" }) === null && section("nativeStaking", { apyPct: Number.NaN }) === null &&
      section("nativeStaking", { commissionPct: -1 }) === null && section("nativeStaking", { commissionPct: 101 }) === null &&
      section("nativeStaking", { commissionPct: 0 })?.commissionPct === 0 &&
      section("nativeStaking", { rewardEpoch: 1100.5 }) === null && section("nativeStaking", { observedAt: "soon" }) === null &&
      section("network", { slotMs: 10 }) === null && section("network", { slotMs: 5_000 }) === null &&
      section("network", { epochSeconds: 60 }) === null && section("network", { epochSeconds: 30 * 86_400 }) === null && section("network", { observedAt: 5 }) === null &&
      jito({ mint: "So11111111111111111111111111111111111111112" }) === null && jito({ apyPct: 40 }) === null && jito({ observedAt: null }) === null &&
      // Nothing extra is carried through: only the fields the app uses.
      Object.keys(good.nativeStaking ?? {}).sort().join() === "apyPct,commissionPct,observedAt,rewardEpoch,voteAccount" &&
      STAKING_APY_SANITY_RANGE_PCT.min === 0.5 && STAKING_APY_SANITY_RANGE_PCT.max === 20;
  })(), "parse");

  add("LMD-2: the app dates every figure itself — past its window, or stamped in the future, it is not shown", (() => {
    const at = (ageMs: number) => parseMarketData(doc({
      network: { slotMs: 214.6, epoch: 1101, epochSeconds: 92_700, observedAt: iso(NOW - ageMs) },
      nativeStaking: { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct: 4.82, commissionPct: 5, rewardEpoch: 1100, observedAt: iso(NOW - ageMs) },
      liquidStaking: { jitosol: { mint: JITOSOL_MINT, apyPct: 4.93, observedAt: iso(NOW - ageMs) } },
    }));
    const fresh = at(0), fiveHours = at(5 * HOUR), sevenHours = at(7 * HOUR), day = at(24 * HOUR), twoDays = at(48 * HOUR), future = at(-10 * 60_000), slightlyAhead = at(-2 * 60_000);
    const all = liveMarketFigures(fresh, NOW);
    return MARKET_DATA_MAX_AGE_MS.network === 6 * HOUR && MARKET_DATA_MAX_AGE_MS.nativeStaking === 36 * HOUR && MARKET_DATA_MAX_AGE_MS.liquidStaking === 36 * HOUR &&
      all.network !== null && all.nativeStaking?.apyPct === 4.82 && all.jitoSol?.apyPct === 4.93 &&
      // The slot length ages out first; a staking rate (one reading per epoch) lasts a day and a half.
      liveNetworkTiming(fiveHours, NOW) !== null && liveNetworkTiming(sevenHours, NOW) === null &&
      liveNativeStaking(sevenHours, NOW) !== null && liveNativeStaking(day, NOW) !== null && liveNativeStaking(twoDays, NOW) === null &&
      liveJitoSolStaking(day, NOW) !== null && liveJitoSolStaking(twoDays, NOW) === null &&
      // A server that stopped refreshing cannot keep a number alive: everything goes.
      JSON.stringify(liveMarketFigures(twoDays, NOW)) === JSON.stringify(NO_LIVE_MARKET_FIGURES) &&
      // A reading stamped well ahead of our clock is a broken clock, not a fresh figure; a couple of minutes of drift is fine.
      liveNativeStaking(future, NOW) === null && liveNetworkTiming(future, NOW) === null && liveNativeStaking(slightlyAhead, NOW) !== null &&
      // Nothing supplied.
      JSON.stringify(liveMarketFigures(null, NOW)) === JSON.stringify(NO_LIVE_MARKET_FIGURES) && liveNativeStaking(undefined, NOW) === null &&
      withinMarketDataWindow("not a time", HOUR, NOW) === false && withinMarketDataWindow(iso(NOW), HOUR, Number.NaN) === false;
  })(), "freshness");

  add("LMD-3: an epoch's length is put in words from the measurement — never from a written-in “2 days”", (() =>
    epochLengthText(92_700) === "about 1 day" && epochLengthText(172_800) === "about 2 days" && epochLengthText(129_600) === "about 1.5 days" &&
    epochLengthText(14 * 3600) === "about 14 hours" && epochLengthText(3_600) === "about 1 hour" && epochLengthText(600) === "about 1 hour" &&
    epochLengthText(null) === null && epochLengthText(undefined) === null && epochLengthText(0) === null && epochLengthText(-5) === null && epochLengthText(Number.NaN) === null
  )(), "epoch wording");

  add("LMD-4: the validator's rate is what the chain paid its stakers in one epoch, compounded over the measured year", (() => {
    const args = { voteRewardLamports: 70.33 * SOL, commissionPct: 5, activatedStakeLamports: 9_665_748 * SOL, epochsPerYear: 339.8 };
    const apy = nativeStakingApyFromVoteReward(args);
    return near(apy, 4.81, 0.02) &&
      // The same reward on the old assumed 183-epoch year: the under-reporting this replaces.
      near(nativeStakingApyFromVoteReward({ ...args, epochsPerYear: 182.6 }), 2.55, 0.02) &&
      // A higher commission on the same vote reward means the stakers earned LESS.
      (nativeStakingApyFromVoteReward({ ...args, commissionPct: 10 }) ?? 99) < (apy ?? 0) &&
      // Nothing to scale from, or an impossible result: no figure.
      nativeStakingApyFromVoteReward({ ...args, commissionPct: 0 }) === null && nativeStakingApyFromVoteReward({ ...args, commissionPct: 100 }) === null &&
      nativeStakingApyFromVoteReward({ ...args, voteRewardLamports: 0 }) === null && nativeStakingApyFromVoteReward({ ...args, activatedStakeLamports: 0 }) === null &&
      nativeStakingApyFromVoteReward({ ...args, voteRewardLamports: Number.NaN }) === null && nativeStakingApyFromVoteReward({ ...args, epochsPerYear: 0 }) === null &&
      nativeStakingApyFromVoteReward({ ...args, voteRewardLamports: 7_000 * SOL }) === null && nativeStakingApyFromVoteReward({ ...args, voteRewardLamports: 1 * SOL }) === null;
  })(), "derivation");

  {
    const memo = (): CommissionMemo => ({ commissionPct: null, changedInEpoch: null });
    const good = await readNativeStaking(rpcStub(), TIMING, memo(), NOW);
    const delinquent = await readNativeStaking(rpcStub({ getValidator: async () => ({ commissionPct: 5, activatedStakeLamports: 9_665_748 * SOL, delinquent: true }) }), TIMING, memo(), NOW);
    const gone = await readNativeStaking(rpcStub({ getValidator: async () => null }), TIMING, memo(), NOW);
    // The last epoch's reward is pruned on this node (or throws): the one before is used, and named.
    const prunedRpc = rpcStub({ getVoteAccountReward: async (_v, epoch) => { if (epoch === 1100) throw new Error("pruned"); return epoch === 1099 ? 69.28 * SOL : null; } });
    const pruned = await readNativeStaking(prunedRpc, TIMING, memo(), NOW);
    const nothingPaidRpc = rpcStub({ getVoteAccountReward: async () => null });
    const nothingPaid = await readNativeStaking(nothingPaidRpc, TIMING, memo(), NOW);
    // The commission changed since the last read: past epochs were paid at the OLD one, so nothing is derived
    // until an epoch that began under the new one has completed.
    const changing = memo();
    const before = await readNativeStaking(rpcStub(), TIMING, changing, NOW);
    const raised = rpcStub({ getValidator: async () => ({ commissionPct: 10, activatedStakeLamports: 9_665_748 * SOL, delinquent: false }), getVoteAccountReward: async () => 140 * SOL });
    const justChanged = await readNativeStaking(raised, TIMING, changing, NOW);
    const nextEpoch = await readNativeStaking(raised, { ...TIMING, epoch: 1102 }, changing, NOW);
    const epochAfter = await readNativeStaking(raised, { ...TIMING, epoch: 1103 }, changing, NOW);
    const jitoOk = await readJitoSolStaking(rpcStub(), NOW);
    const jitoNone = await readJitoSolStaking(rpcStub({ getStakePoolApyPct: async () => null }), NOW);
    const jitoAbsurd = await readJitoSolStaking(rpcStub({ getStakePoolApyPct: async () => 61 }), NOW);
    add("LMD-5: the read stops rather than guesses — a validator that is not voting, a pruned epoch, and a commission that just changed", (
      good !== null && good.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT && near(good.apyPct, 4.81, 0.02) && good.commissionPct === 5 && good.rewardEpoch === 1100 && good.observedAt === iso(NOW) &&
      delinquent === null && gone === null &&
      pruned !== null && pruned.rewardEpoch === 1099 && near(pruned.apyPct, 4.74, 0.03) &&
      nothingPaid === null && nothingPaidRpc.calls.getVoteAccountReward === NATIVE_STAKING_REWARD_LOOKBACK_EPOCHS && NATIVE_STAKING_REWARD_LOOKBACK_EPOCHS === 3 &&
      before !== null && changing.commissionPct === 10 && changing.changedInEpoch === 1101 &&
      justChanged === null && nextEpoch === null &&
      epochAfter !== null && epochAfter.rewardEpoch === 1102 && epochAfter.commissionPct === 10 &&
      jitoOk?.mint === JITOSOL_MINT && jitoOk.apyPct === 4.93 && jitoNone === null && jitoAbsurd === null
    ), "reads");
  }

  {
    let clock = NOW;
    const rpc = rpcStub();
    const service = createMarketDataService({ rpc, now: () => clock });
    const first = await service.get();
    /** The readings and the times they were read — everything but the document's own clock. */
    const same = (a: MarketData | null, b: MarketData | null) => a !== null && b !== null && JSON.stringify({ ...a, generatedAt: "" }) === JSON.stringify({ ...b, generatedAt: "" });
    const readsAfterFirst = { ...rpc.calls };
    clock += 60_000;
    const second = await service.get();
    const readsAfterSecond = { ...rpc.calls };
    // Past the refresh interval the chain is read again — in the background; the caller is answered at once.
    clock += MARKET_DATA_REFRESH_MS;
    const third = await service.get();
    await new Promise((r) => setTimeout(r, 0));
    const fourth = await service.get();

    // A later round where every read fails: the previous figures stay, each with the time IT was read.
    let failClock = NOW;
    let failing = false;
    const flaky = rpcStub({
      getEpochInfo: async () => { if (failing) throw new Error("rpc down"); return EPOCH; },
      getValidator: async () => { if (failing) throw new Error("rpc down"); return { commissionPct: 5, activatedStakeLamports: 9_665_748 * SOL, delinquent: false }; },
      getStakePoolApyPct: async () => { if (failing) throw new Error("rpc down"); return 4.93; },
    });
    const flakyService = createMarketDataService({ rpc: flaky, now: () => failClock });
    const ok = await flakyService.get();
    failing = true;
    failClock += 40 * HOUR;
    await flakyService.get();
    await new Promise((r) => setTimeout(r, 0));
    const afterFailure = await flakyService.get();

    // One slow read never holds the others up, and never the caller for long.
    const slow = createMarketDataService({ rpc: rpcStub({ getStakePoolApyPct: () => new Promise(() => undefined) }), now: () => NOW, readTimeoutMs: 20 });
    const withSlow = await slow.get();
    const noRpc = await createMarketDataService({ rpc: null, now: () => NOW }).get();
    const nothingReadable = await createMarketDataService({ rpc: rpcStub({ getEpochInfo: async () => { throw new Error("x"); }, getStakePoolApyPct: async () => null }), now: () => NOW }).get();
    const handlerOk = await createMarketDataHandler(service)();
    const handlerDown = await createMarketDataHandler({ get: async () => null })();
    const handlerThrows = await createMarketDataHandler({ get: async () => { throw new Error("x"); } })();
    add("LMD-6: the service reads at most every few minutes, answers from memory, and a failed read keeps the OLD reading with its OLD time", (
      first !== null && near(first.nativeStaking?.apyPct, 4.81, 0.02) && first.nativeStaking?.commissionPct === 5 && first.liquidStaking.jitosol?.apyPct === 4.93 &&
      near(first.network?.slotMs, 215.05, 0.01) && near((first.network?.epochSeconds ?? 0) / 3600, 25.8, 0.05) && first.network?.epoch === 1101 &&
      parseMarketData(JSON.parse(JSON.stringify(first))) !== null &&
      // Inside the interval nothing is read again.
      // Same readings, same reading times — only the document's own clock (the server's time when sent) moves.
      second !== null && same(second, first) && second.generatedAt === iso(NOW + 60_000) && first.generatedAt === iso(NOW) &&
      JSON.stringify(readsAfterSecond) === JSON.stringify(readsAfterFirst) && MARKET_DATA_REFRESH_MS === 5 * 60_000 &&
      // Past it: answered immediately with what we had, re-read behind.
      third !== null && same(third, first) && fourth !== null && !same(fourth, first) && fourth.nativeStaking?.observedAt === iso(clock) && fourth.generatedAt === iso(clock) && (rpc.calls.getValidator ?? 0) === 2 &&
      // No Kamino source was supplied to this service: that section is simply empty.
      first.kaminoUsdcLending === null &&
      // Failure: figures kept, original times kept — so the APP ages them out (40 hours > the 36-hour window).
      ok !== null && afterFailure !== null && afterFailure.generatedAt === iso(failClock) &&
      afterFailure.nativeStaking?.observedAt === iso(NOW) && afterFailure.network?.observedAt === iso(NOW) && afterFailure.liquidStaking.jitosol?.observedAt === iso(NOW) &&
      liveNativeStaking(afterFailure, failClock) === null && liveJitoSolStaking(afterFailure, failClock) === null && liveNetworkTiming(afterFailure, failClock) === null &&
      withSlow !== null && withSlow.nativeStaking !== null && withSlow.liquidStaking.jitosol === null &&
      noRpc === null &&
      nothingReadable !== null && nothingReadable.network === null && nothingReadable.nativeStaking === null && nothingReadable.liquidStaking.jitosol === null &&
      handlerOk.status === 200 && handlerDown.status === 503 && JSON.stringify(handlerDown.body) === "{\"error\":\"unavailable\"}" && handlerThrows.status === 503
    ), "service");
  }

  {
    const seen: Array<{ url: string; method: string | undefined; hasBody: boolean }> = [];
    const respond = (status: number, body: unknown): typeof fetch => (async (url: unknown, init?: RequestInit) => {
      seen.push({ url: String(url), method: init?.method, hasBody: init?.body != null });
      return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
    }) as typeof fetch;
    const good = await fetchMarketData({ fetchImpl: respond(200, doc()), apiBase: "https://our-server.example.test" });
    const unavailable = await fetchMarketData({ fetchImpl: respond(503, { error: "unavailable" }), apiBase: "" });
    const garbage = await fetchMarketData({ fetchImpl: respond(200, { hello: "world" }), apiBase: "" });
    const offline = await fetchMarketData({ fetchImpl: (async () => { throw new Error("offline"); }) as typeof fetch, apiBase: "" });
    const badJson = await fetchMarketData({ fetchImpl: (async () => ({ ok: true, status: 200, json: async () => { throw new Error("not json"); } }) as unknown as Response) as typeof fetch, apiBase: "" });
    const client = code("suggestions/marketData/marketDataClient.ts");
    const hook = code("suggestions/marketData/useMarketData.ts");
    add("LMD-7: the app makes ONE request — to our own server — and with no answer it has no figures, not old ones", (
      good?.nativeStaking?.apyPct === 4.82 && seen[0].url === "https://our-server.example.test/api/market-data" && seen[0].method === "GET" && seen[0].hasBody === false &&
      MARKET_DATA_PATH === "/api/market-data" && seen[1].url === "/api/market-data" &&
      unavailable === null && garbage === null && offline === null && badJson === null &&
      // The browser asks no protocol, analytics provider or chain for a rate, and stores nothing.
      !/https?:\/\//.test(client) && !/https?:\/\//.test(hook) && !/localStorage|sessionStorage|indexedDB/.test(client + hook) &&
      // The hook reads the shared store, dates figures in SERVER time, and subscribes to nothing when switched off.
      /state\.data \? liveMarketFigures\(state\.data, state\.serverNowMs\) : NO_LIVE_MARKET_FIGURES/.test(hook) &&
      /enabled \? marketDataStore\.subscribe : subscribeToNothing/.test(hook) && !/Date\.now\(\)/.test(hook) &&
      // A failed poll keeps what we had while the clock moves on, so it ages out rather than lingering.
      /data: next \?\? state\.data,/.test(code("suggestions/marketData/marketDataStore.ts"))
    ), "client");
  }

  add("LMD-8: nothing on the real-wallet path holds a rate of its own — the sample figures stay in Demo and review surfaces, and the recorded figure is gone", (() => {
    const files = walk(root);
    const rel = (f: string) => f.slice(root.length + 1);
    const importing = (re: RegExp) => files.filter((f) => re.test(readFileSync(f, "utf8"))).map(rel).sort();
    const demoUsers = importing(/from "[^"]*demoMarketFigures"/);
    const allowedDemoUser = (f: string) => f === "suggestions/useRailSuggestions.ts" || /fixtures/i.test(f) || /^pages\//.test(f);
    const rail = src("suggestions/useRailSuggestions.ts");
    const server = code("server/marketData/marketDataService.ts") + code("server/marketData/connectionMarketDataRpc.ts");
    return demoUsers.length >= 2 && demoUsers.every(allowedDemoUser) &&
      // In the rail the sample figures are reachable ONLY in Demo mode; a real wallet with none supplied gets none.
      /liveMarket: args\.liveMarket \?\? \(dataMode === "demo_fixture" \? DEMO_LIVE_MARKET_FIGURES : null\),/.test(rail) &&
      (rail.match(/DEMO_LIVE_MARKET_FIGURES/g) ?? []).length === 2 &&
      /const liveMarket = useMarketData\(\);/.test(rail) &&
      // The recorded staking rate no longer exists anywhere in the app.
      importing(/NATIVE_STAKING_RECORDED_APY|nativeStakingApyPct\(/).filter((f) => !/fixtures/i.test(f)).length === 0 &&
      // The server derives; it holds no rate, asks no analytics provider, and restamps nothing.
      !/https?:\/\//.test(server) && !/stakewiz|defillama|llama\.fi/i.test(server) && !/apyPct:\s*\d/.test(server) &&
      /nativeStaking: nativeStaking \?\? previous\?\.nativeStaking \?\? null,/.test(server) &&
      // Demo's sample figures are plausible and complete, so Demo shows the same card a real wallet would.
      DEMO_LIVE_MARKET_FIGURES.nativeStaking?.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT && epochLengthText(DEMO_LIVE_MARKET_FIGURES.network?.epochSeconds) === "about 1 day";
  })(), "no written-in rate");

  add("LMD-9: the server says WHEN the current epoch ends, and the app turns that into time left — only while it is still ahead", (() => {
    const net = (over: Record<string, unknown>) => parseMarketData(doc({ network: { slotMs: 214.6, epoch: 1101, epochSeconds: 92_700, observedAt: iso(NOW), ...over } }));
    const endsIn14h = net({ epochEndsAt: iso(NOW + 14 * HOUR) });
    // A server that does not send it yet: the reading stands, with no end time and no time left.
    const older = net({});
    return endsIn14h?.network?.epochEndsAt === iso(NOW + 14 * HOUR) &&
      liveMarketFigures(endsIn14h, NOW).epochEndsInSeconds === 14 * 3600 &&
      // The same reading an hour later: an hour less. Past the end: the epoch has turned — no figure, never a negative one.
      liveMarketFigures(endsIn14h, NOW + HOUR).epochEndsInSeconds === 13 * 3600 &&
      liveMarketFigures(endsIn14h, NOW + 5.9 * HOUR).epochEndsInSeconds === Math.round(8.1 * 3600) &&
      older?.network != null && older.network.epochEndsAt === undefined && liveMarketFigures(older, NOW).epochEndsInSeconds === undefined &&
      // An end before the reading, more than an epoch after it, or not a time: left out; the rest of the reading is kept.
      net({ epochEndsAt: iso(NOW - HOUR) })?.network?.epochEndsAt === undefined && net({ epochEndsAt: iso(NOW - HOUR) })?.network?.epochSeconds === 92_700 &&
      net({ epochEndsAt: iso(NOW + 40 * HOUR) })?.network?.epochEndsAt === undefined && net({ epochEndsAt: "soon" })?.network?.epochEndsAt === undefined &&
      net({ epochEndsAt: 50_400 })?.network?.epochEndsAt === undefined &&
      // An end that has passed while the reading is still within its age window gives no time left.
      liveMarketFigures(net({ epochEndsAt: iso(NOW + HOUR) }), NOW + 2 * HOUR).epochEndsInSeconds === undefined &&
      liveMarketFigures(null, NOW).epochEndsInSeconds === undefined &&
      // The server writes it as a TIME, from its own measurement of the time left.
      /epochEndsAt: new Date\(Date\.parse\(timing\.observedAt\) \+ Math\.round\(timing\.epochEndsInSeconds \* 1000\)\)\.toISOString\(\)/.test(readFileSync(join(process.cwd(), "src/server/marketData/marketDataService.ts"), "utf8"));
  })(), "epoch end");

  return checks;
}
