/**
 * dcaRemote.fixtures — the DCA period record kept on a host's server as well as in the browser (2026-12-08), so
 * progress follows the wallet to every device. Held here:
 *   DRM-1  a new device waits for the server (the DCA is withheld), then shows what was done elsewhere;
 *   DRM-2  a stale save can never reopen a completed purchase;
 *   DRM-3  the first save reaches the server; an unchanged record is not sent again;
 *   DRM-4  Undo is sent as the server's "reopen", and its answer is adopted without a request loop;
 *   DRM-5  a server with no such API → the browser's copy is all there is (as before);
 *   DRM-6  a server that cannot be reached → not ready, nothing sent;
 *   DRM-7  an action done after the server's last write is kept and sent; an older one it lacks stays undone;
 *   DRM-8  Demo never asks or tells a server;
 *   DRM-9  the pure rules: reconcileWithRemote and sameContributionPeriodRecord;
 *   DRM-10 wiring: the rail withholds every DCA while the record is pending;
 *   DRM-11 the period is keyed by the signed-in wallet, not the open wallet link (a refresh keeps the record).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { cancelManualBuy, markLegCompleted, confirmManualBuy, contributionPeriodAt, markSolBoughtInApp, mergeContributionPeriodRecords, openContributionPeriod, reconcileWithRemote, sameContributionPeriodRecord, type ContributionPeriodRecord } from "../contributionSchedule";
import {
  contributionPeriodReady, getContributionPeriodRecord, recordManualBuyCancelled, resetContributionPeriodRecords, saveContributionPeriodRecord, setContributionPeriodRemote,
  type ContributionPeriodRemote, type ContributionPeriodRemoteAnswer, type ContributionPeriodStorage, goldPartStillOpen, recordGoldPartSkipped, recordGoldPartUnskipped,
} from "../contributionPeriodStore";

const NOW = Date.UTC(2026, 11, 7, 12);
const src = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const tick = (ms = 5) => new Promise<void>((r) => setTimeout(r, ms));

function memory(): ContributionPeriodStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** A pretend server: one record, the user's completed actions kept against stale copies (as the real one does). */
function server(initial: ContributionPeriodRecord | null, savedAtMs: number | null, mode: { down?: boolean; missing?: boolean } = {}) {
  const st = { record: initial, savedAtMs, loads: 0, saves: 0, reopened: [] as string[] };
  const remote: ContributionPeriodRemote = {
    load: async (): Promise<ContributionPeriodRemoteAnswer | null> => {
      st.loads += 1;
      await tick(1);
      if (mode.down) throw new Error("unreachable");
      return mode.missing ? null : { record: st.record, savedAtMs: st.savedAtMs };
    },
    save: async (_scope, record, opts) => {
      st.saves += 1;
      await tick(1);
      if (opts.reopen) st.reopened.push(opts.reopen);
      const kept = (st.record?.periodId === record.periodId ? st.record.legs : []).filter((l) => l.completedBy === "in_app_swap" || ((l.completedBy === "manual_entry" || l.completedBy === "skipped") && l.targetId !== opts.reopen));
      st.record = { ...record, legs: record.legs.map((l) => kept.find((k) => k.targetId === l.targetId) ?? l) };
      st.savedAtMs = Date.now();
      return { record: st.record, savedAtMs: st.savedAtMs };
    },
  };
  return { st, remote };
}

export async function runDcaRemoteFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  const period = contributionPeriodAt("monthly", NOW);
  if (!period) return [{ name: "DRM-0: a monthly period exists", pass: false, detail: "no period" }];
  const fresh = (): ContributionPeriodRecord => openContributionPeriod({
    period, contributionUsd: 1000,
    legs: [{ targetId: "sol", usd: 224 }, { targetId: "btc", usd: 299 }, { targetId: "usdc", usd: 477 }],
    baseline: { walletUsdcRaw: "3100000000", manualBtc: "0.003333", manualEth: null }, nowMs: NOW,
  });
  const solBought = (r: ContributionPeriodRecord, atMs = NOW) => markSolBoughtInApp(r, { walletUsdcRawBefore: "3100000000", nowMs: atMs, executedUsd: 224 });
  const btcBought = (r: ContributionPeriodRecord, atMs = NOW + 1000) => confirmManualBuy(r, "btc", { addAmount: "0.003322", newTotal: "0.006655", valueUsd: 299, nowMs: atMs });
  const leg = (r: ContributionPeriodRecord | null | undefined, id: string) => r?.legs.find((l) => l.targetId === id);

  try {
    // DRM-1 / DRM-2 — a new device, and the server already holds SOL bought.
    resetContributionPeriodRecords(memory());
    let s = server(solBought(fresh()), NOW);
    setContributionPeriodRemote(s.remote);
    const before = getContributionPeriodRecord("W1");
    const readyBefore = contributionPeriodReady("W1");
    await tick(20);
    add("DRM-1: a new device waits for the server — the DCA is withheld — then shows what was done on another device",
      before === null && readyBefore === false && contributionPeriodReady("W1") && leg(getContributionPeriodRecord("W1"), "sol")?.completedBy === "in_app_swap" && s.st.loads === 1 && s.st.saves === 0, "new device");
    saveContributionPeriodRecord("W1", fresh());
    await tick(20);
    add("DRM-2: a stale save can never reopen a completed purchase — here or on the server",
      leg(getContributionPeriodRecord("W1"), "sol")?.completedAtMs != null && leg(s.st.record, "sol")?.completedAtMs != null, "no double execution");

    // DRM-3 — the first device ever.
    resetContributionPeriodRecords(memory());
    s = server(null, null);
    setContributionPeriodRemote(s.remote);
    getContributionPeriodRecord("W2");
    await tick(20);
    saveContributionPeriodRecord("W2", fresh());
    await tick(20);
    const firstSaves = s.st.saves;
    saveContributionPeriodRecord("W2", fresh());
    await tick(20);
    add("DRM-3: the first save reaches the server; saving the same record again sends nothing",
      firstSaves === 1 && s.st.record?.periodId === period.periodId && s.st.saves === 1, "first save");

    // DRM-4 — Undo.
    const w2 = getContributionPeriodRecord("W2");
    if (w2) saveContributionPeriodRecord("W2", btcBought(w2));
    await tick(20);
    const savesBeforeUndo = s.st.saves;
    recordManualBuyCancelled("W2", "btc", "0.003333");
    await tick(60);
    add("DRM-4: Undo is sent as the server's reopen; BTC is open on both sides; no request loop follows",
      s.st.reopened.join() === "btc" && leg(s.st.record, "btc")?.completedAtMs == null && leg(getContributionPeriodRecord("W2"), "btc")?.completedAtMs == null && s.st.saves === savesBeforeUndo + 1, "undo");

    // DRM-4f — Undo of a skipped PAXG part (2026-12-28): sent the same way, and the server's copy does not bring the skip back.
    resetContributionPeriodRecords(memory());
    const gold = { ...fresh(), legs: [...fresh().legs, { targetId: "paxg" as const, usd: 40, completedAtMs: null, completedBy: null, executedUsd: null }], goldPlan: { sharePct: 4, beforeUsd: 0, ownUsd: 40 } };
    const g = server(gold, NOW);
    setContributionPeriodRemote(g.remote);
    getContributionPeriodRecord("W4");
    await tick(20);
    recordGoldPartSkipped("W4", NOW + 1000);
    await tick(20);
    const skippedThere = leg(g.st.record, "paxg")?.completedBy;
    recordGoldPartUnskipped("W4");
    const asked = await goldPartStillOpen("W4", gold.periodId);
    await tick(60);
    add("DRM-4f: Undo of a skipped PAXG part is sent as the server's reopen; PAXG is open on both sides, also when the server is read again meanwhile",
      skippedThere === "skipped" && g.st.reopened.join() === "paxg" && asked !== "changed" && leg(g.st.record, "paxg")?.completedAtMs == null && leg(getContributionPeriodRecord("W4"), "paxg")?.completedAtMs == null, `${skippedThere} ${g.st.reopened} ${asked}`);
    resetContributionPeriodRecords(memory());
    setContributionPeriodRemote(s.remote);

    // DRM-4b — Undo of a FINISHED occasional contribution (review 2026-12-24): it is open again, and an open one holds no
    // watermark. The server refuses a record that has both, and the undone buy then came back.
    const btcDone = w2 ? btcBought(w2) : null;
    const finishedOcc = btcDone ? { ...btcDone, frequency: "occasional" as const, status: "completed" as const, occasional: { source: "manual" as const, watermarkUsdcRaw: "3000000000" } } : null;
    const undone = finishedOcc ? cancelManualBuy(finishedOcc, "btc", "0.003333") : null;
    add("DRM-4b: Undo on a finished occasional contribution drops its watermark; a scheduled record gains no such field",
      undone?.occasional?.source === "manual" && undone.occasional.watermarkUsdcRaw === null && leg(undone, "btc")?.completedAtMs == null && btcDone != null && !("occasional" in cancelManualBuy(btcDone, "btc", "0.003333")), "watermark");

    // DRM-4e — another tab still shows the undone buy as bought: its copy keeps the amount, so Undo is offered again.
    const otherTab = btcDone && undone ? mergeContributionPeriodRecords(btcDone, undone) : null;
    add("DRM-4e: a completed manual buy kept over an open copy keeps its amount, so it can still be undone",
      leg(otherTab, "btc")?.completedBy === "manual_entry" && leg(otherTab, "btc")?.addedAmount != null && leg(otherTab, "btc")?.addedAmount === leg(btcDone, "btc")?.addedAmount, "addedAmount");

    // DRM-4c / 4d (review 2026-12-24, RWA target only): the save that says how a contribution ended fails, and the next one
    // opens before the retry (here: after a reload). The server hears of the finished one FIRST. With no goldPlan: as before.
    for (const withGold of [true, false]) {
      const store = memory(), order: string[] = [];
      const jan = contributionPeriodAt("monthly", Date.UTC(2027, 0, 7));
      const plan = withGold ? { goldPlan: { sharePct: 4, beforeUsd: 0, ownUsd: 40 } } : {};
      const mode = { down: false }, base = server(null, null);
      const failing: ContributionPeriodRemote = { load: base.remote.load, save: async (scope, r, o) => { if (mode.down) { await tick(1); throw new Error("unreachable"); } order.push(`${r.periodId} ${r.status}`); return base.remote.save(scope, r, o); } };
      resetContributionPeriodRecords(store);
      setContributionPeriodRemote(failing);
      getContributionPeriodRecord("W9");
      await tick(20);
      const opened = { ...fresh(), ...plan };
      saveContributionPeriodRecord("W9", opened);
      await tick(20);
      mode.down = true;
      const ended = opened.legs.reduce((r, l) => markLegCompleted(r, l.targetId, l.targetId === "btc" ? "manual_entry" : l.targetId === "usdc" ? "usdc_arrived" : "in_app_swap", NOW), opened);
      saveContributionPeriodRecord("W9", ended);
      await tick(20);
      if (jan) saveContributionPeriodRecord("W9", { ...openContributionPeriod({ period: jan, contributionUsd: 1000, legs: [{ targetId: "sol", usd: 1000 }], baseline: opened.baseline, nowMs: Date.UTC(2027, 0, 7) }), ...plan });
      await tick(20);
      mode.down = false;
      resetContributionPeriodRecords(store); // a reload
      setContributionPeriodRemote(failing);
      getContributionPeriodRecord("W9");
      await tick(60);
      const want = ["monthly:2026-12-01 pending", ...(withGold ? ["monthly:2026-12-01 completed"] : []), "monthly:2027-01-01 pending"];
      add(withGold ? "DRM-4c: a finished contribution the server never heard of is sent before the next one, after a reload too, and once" : "DRM-4d: with no RWA target nothing extra is ever sent",
        order.join() === want.join() && getContributionPeriodRecord("W9")?.periodId === "monthly:2027-01-01" && base.st.record?.periodId === "monthly:2027-01-01", order.join(" | "));
    }

    // DRM-5 — the server has no such API.
    resetContributionPeriodRecords(memory());
    s = server(null, null, { missing: true });
    setContributionPeriodRemote(s.remote);
    getContributionPeriodRecord("W3");
    await tick(20);
    saveContributionPeriodRecord("W3", fresh());
    await tick(20);
    add("DRM-5: a server with no such API → the browser's copy is all there is: ready, kept here, nothing sent",
      contributionPeriodReady("W3") && getContributionPeriodRecord("W3") != null && s.st.saves === 0, "browser only");

    // DRM-6 — the server cannot be reached.
    resetContributionPeriodRecords(memory());
    s = server(null, null, { down: true });
    setContributionPeriodRemote(s.remote);
    getContributionPeriodRecord("W4");
    await tick(20);
    add("DRM-6: a server that cannot be reached → not ready (the DCA stays withheld), nothing sent",
      contributionPeriodReady("W4") === false && s.st.saves === 0, "unreachable");

    // DRM-7 — what this device did while the server did not hear of it.
    const offline = memory();
    resetContributionPeriodRecords(offline);
    setContributionPeriodRemote(null);
    saveContributionPeriodRecord("W5", solBought(fresh(), NOW + 5000));
    resetContributionPeriodRecords(offline);
    s = server(fresh(), NOW);                      // last written BEFORE the purchase
    setContributionPeriodRemote(s.remote);
    getContributionPeriodRecord("W5");
    await tick(30);
    const keptAndSent = leg(s.st.record, "sol")?.completedBy === "in_app_swap" && s.st.saves === 1;
    const older = memory();
    resetContributionPeriodRecords(older);
    setContributionPeriodRemote(null);
    saveContributionPeriodRecord("W6", btcBought(fresh()));
    resetContributionPeriodRecords(older);
    s = server(fresh(), NOW + 60_000);             // written AFTER it: undone on another device
    setContributionPeriodRemote(s.remote);
    getContributionPeriodRecord("W6");
    await tick(30);
    add("DRM-7: an action done after the server's last write is kept and sent; an older one the server lacks was undone elsewhere and stays undone",
      keptAndSent && leg(getContributionPeriodRecord("W6"), "btc")?.completedAtMs == null && s.st.saves === 0, "offline");

    // DRM-8 — Demo.
    resetContributionPeriodRecords(memory());
    s = server(null, null);
    setContributionPeriodRemote(s.remote);
    saveContributionPeriodRecord("demo", fresh());
    await tick(20);
    add("DRM-8: Demo never asks or tells a server, and is always ready",
      s.st.loads === 0 && s.st.saves === 0 && contributionPeriodReady("demo") && getContributionPeriodRecord("demo") != null, "demo");
  } finally {
    setContributionPeriodRemote(null);
    resetContributionPeriodRecords(null);
  }

  add("DRM-9: the pure rules — the server's record is the truth; only this device's unsent actions are added; field order and empty fields do not count as a change", (() => {
    const a = fresh();
    const next = contributionPeriodAt("monthly", Date.UTC(2027, 0, 5));
    const later = next ? openContributionPeriod({ period: next, contributionUsd: 1000, legs: [{ targetId: "sol", usd: 1000 }], baseline: a.baseline, nowMs: Date.UTC(2027, 0, 5) }) : null;
    const reordered = { ...Object.fromEntries(Object.entries(a).reverse()), pendingSwapSpend: null } as unknown as ContributionPeriodRecord;
    const attempt = { usd: 224, walletUsdcRawBefore: "3100000000", sentAtMs: NOW + 9000 };
    const withAttempt = reconcileWithRemote({ ...a, solSwapAttempt: attempt }, a, NOW);
    return !!later &&
      reconcileWithRemote(null, null, null).record === null && reconcileWithRemote(null, null, null).push === false &&
      reconcileWithRemote(a, null, null).record === a && reconcileWithRemote(a, null, null).push === true &&
      reconcileWithRemote(null, a, NOW).record === a && reconcileWithRemote(null, a, NOW).push === false &&
      // Different periods: the later one stands.
      reconcileWithRemote(later, a, NOW).record === later && reconcileWithRemote(later, a, NOW).push === true &&
      reconcileWithRemote(a, later, NOW).record === later && reconcileWithRemote(a, later, NOW).push === false &&
      // The same period, nothing new here: exactly the server's record.
      reconcileWithRemote(a, solBought(a), NOW).push === false && leg(reconcileWithRemote(a, solBought(a), NOW).record, "sol")?.completedAtMs != null &&
      // A sent, unconfirmed SOL purchase newer than the server's write travels too.
      withAttempt.push === true && withAttempt.record?.solSwapAttempt?.sentAtMs === NOW + 9000 &&
      reconcileWithRemote({ ...a, solSwapAttempt: { ...attempt, sentAtMs: NOW - 9000 } }, a, NOW).push === false &&
      sameContributionPeriodRecord(a, reordered) && !sameContributionPeriodRecord(a, solBought(a)) && sameContributionPeriodRecord(null, undefined);
  })(), "pure rules");

  add("DRM-10: wiring — while the record is pending the rail produces no DCA at all; every save goes to the server, Undo with reopen", (() => {
    const hook = src("src/suggestions/useRailSuggestions.ts");
    const store = src("src/suggestions/contributionPeriodStore.ts");
    // AMENDED 2026-12-08: the occasional branch now sits between the two — still after the "pending" return.
    return /if \(args\.contributionPeriodPending\) return null;[\s\S]{0,900}?if \(args\.contributionSchedule && scheduleNow && isOccasionalFrequency\(/.test(hook) &&
      hook.indexOf("if (args.contributionPeriodPending) return null;") < hook.indexOf("if (args.contributionSchedule && scheduleNow) {") &&
      /const periodReady = useContributionPeriodReady\(contributionScope\);/.test(hook) &&
      /positions\.length > 0 && periodReady;/.test(hook) && /const contributionSchedule = scheduleOn\s*\? \{ nowMs: Date\.now\(\), record: periodRecordNow, occasionalRequest, [^\n]*\}\n\s*: null;/.test(hook) &&
      /\.\.\.\(contributionScope && !periodReady \? \{ contributionPeriodPending: true \} : \{\}\)/.test(hook) &&
      /if \(persists\(scope\)\) writeStored\(scope, next\);\s*sendRemote\(scope\);/.test(store) && /sendRemote\(scope, targetId\);/.test(store) &&
      // Never Demo, and never before the server has answered.
      /if \(!remote \|\| !persists\(scope\) \|\| remoteState\[scope\] !== "ready"\) return;/.test(store);
  })(), "wiring");

  add("DRM-11: the period is keyed by the SIGNED-IN wallet, not the open wallet link — a page refresh (link closed, still signed in) keeps the record", (() => {
    const hook = src("src/suggestions/useRailSuggestions.ts").replace(/^\s*\/\/.*$/gm, "");
    const wallet = src("src/components/lend/useLendWallet.ts");
    return /const \{ sessionPublicKey: contributionScope \} = useLendWallet\(useContext\(LendExecutionSeamContext\)\);/.test(hook) &&
      !/publicKey: contributionScope \} = useLendWallet/.test(hook.replace("sessionPublicKey: contributionScope", "")) &&
      /sessionPublicKey: string \| null;/.test(wallet) && /sessionPublicKey: seam \? seam\.walletPublicKey : adapterKey/.test(wallet);
  })(), "signed-in wallet");

  return checks;
}
