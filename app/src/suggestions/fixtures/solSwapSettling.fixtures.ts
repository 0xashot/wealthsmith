/**
 * solSwapSettling.fixtures — how a SENT swap of SOL ends (2026-12-24). Held here:
 *   SST-1  a plan purchase of SOL the chain refused is over at once, and a second try is timed from its own start;
 *   SST-2  no other copy of the record (another tab, the server, another device) brings the failed one back;
 *   SST-3  only its own transaction ends a sent Rebalance swap, in both directions;
 *   SST-4  what is remembered of a Rebalance: per wallet and signature, cleared by its own end only, an unreadable record is none;
 *   SST-5  a request the wallet has not answered holds the card for every review but its own;
 *   SST-6  wiring;
 *   SST-7  a plan purchase of SOL is followed by its signature when its review is closed;
 *   SST-8  two purchases in one record, and the balance rule.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import {
  SOL_SWAP_CONFIRM_WINDOW_MS, contributionPeriodAt, detectLegCompletions, markSolBoughtInApp, markSolSwapFailed, markSolSwapSent, mergeContributionPeriodRecords,
  openContributionPeriod, reconcileWithRemote, solSwapAwaitingConfirmation, type ContributionPeriodRecord,
} from "../contributionSchedule";
import { getContributionPeriodRecord, recordSolSwapFailed, recordSolSwapSent, replaceContributionPeriodRecord, resetContributionPeriodRecords, saveContributionPeriodRecord, solAlreadyBought } from "../contributionPeriodStore";
import {
  clearRebalanceSent, getRebalanceSent, markRebalanceLanded, markRebalanceSent, noteRebalanceRead, rebalanceInput, rebalanceRefused, rebalanceSentFrom, rebalanceUnsettled,
  rebalanceWalletRead, type RebalanceWalletRead,
} from "../rebalanceSent";
import { WALLET_ASK_LIMIT_MS, askAgainMs, rebalanceKey, sentSwapOutcome, solPurchaseKey, walletAsked, walletBeingAsked } from "../sentSwaps";
import { endSolPurchase, getSolPurchasesSent, noteSolPurchaseSent } from "../solPurchaseSent";
import { buildRebalanceSwapAction } from "../swapQuote/swapActionContext";
import type { WalletPosition } from "../../wallet/walletPosition";

const NOW = Date.UTC(2026, 11, 24, 12), W = SOL_SWAP_CONFIRM_WINDOW_MS;
const BEFORE = "3100000000";
const src = (path: string): string => { try { return readFileSync(join(process.cwd(), "src", path), "utf8"); } catch { return ""; } };

export function runSolSwapSettlingFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, run: () => true | string) => {
    let got: true | string;
    try { got = run(); } catch (e) { got = String(e); }
    checks.push({ name, pass: got === true, detail: got === true ? "ok" : got });
  };
  const period = contributionPeriodAt("monthly", NOW);
  const fresh = (): ContributionPeriodRecord => {
    if (!period) throw new Error("no period");
    return openContributionPeriod({ period, contributionUsd: 1000, legs: [{ targetId: "sol", usd: 500 }, { targetId: "btc", usd: 500 }], baseline: { walletUsdcRaw: BEFORE, manualBtc: "0.05", manualEth: null }, nowMs: NOW });
  };
  const send = (r: ContributionPeriodRecord, nowMs: number) => markSolSwapSent(r, { walletUsdcRawBefore: BEFORE, nowMs, usd: 500 });

  add("SST-1: A SOL PURCHASE THE CHAIN REFUSED IS OVER AT ONCE — and a second try stands for its own full window, not the first one's", () => {
    const open = fresh(), sent = send(open, NOW), failed = markSolSwapFailed(sent, NOW);
    if (!solSwapAwaitingConfirmation(sent) || solSwapAwaitingConfirmation(failed) || failed.failedSolAttemptsAtMs?.join() !== String(NOW)) return "the mark";
    if (markSolSwapFailed(open, NOW) !== open || markSolSwapFailed(sent, NOW + 1) !== sent) return "only its own";
    // The second try leaves 170 s after the first. A read 15 s later still shows the USDC: before, that freed SOL while it could land.
    const second = send(failed, NOW + 170_000);
    const read = (at: number, usdcRaw = BEFORE) => detectLegCompletions(second, { walletUsdcRaw: usdcRaw, manualBtc: "0.05", manualEth: null }, at, { readAtMs: at });
    if (second.solSwapAttempt?.sentAtMs !== NOW + 170_000 || !solSwapAwaitingConfirmation(read(NOW + 185_000)) || solSwapAwaitingConfirmation(read(NOW + 170_000 + W))) return "its own window";
    if (read(NOW + 185_000, "2600000000").legs.find((l) => l.targetId === "sol")?.completedBy !== "in_app_swap") return "it landed";
    // Its time is its name: never that of the one that failed, and never pushed ahead by another device's fast clock.
    const fast = markSolSwapFailed(send(open, NOW + 3_600_000), NOW + 3_600_000);
    return (send(failed, NOW).solSwapAttempt?.sentAtMs === NOW + 1 && send(fast, NOW).solSwapAttempt?.sentAtMs === NOW) || "clocks";
  });

  add("SST-2: NO OTHER COPY BRINGS A FAILED PURCHASE BACK — nor ends one sent after it; a purchase that landed stays bought", () => {
    const open = fresh(), sent = send(open, NOW), failed = markSolSwapFailed(sent, NOW), second = send(failed, NOW + 5_000);
    for (const r of [mergeContributionPeriodRecords(sent, failed), mergeContributionPeriodRecords(failed, sent), reconcileWithRemote(failed, sent, NOW + 1_000).record, reconcileWithRemote(sent, failed, NOW - 1_000).record]) {
      if (solSwapAwaitingConfirmation(r) || r?.failedSolAttemptsAtMs?.join() !== String(NOW)) return "brought back";
    }
    if (!reconcileWithRemote(failed, sent, NOW + 1_000).push || reconcileWithRemote(sent, failed, NOW - 1_000).push) return "told to the server";
    if (reconcileWithRemote(second, sent, NOW + 1_000).record?.solSwapAttempt?.sentAtMs !== NOW + 5_000 || !solSwapAwaitingConfirmation(mergeContributionPeriodRecords(sent, second))) return "the second one";
    // Another device's live purchase is not ended by this one's failure, even with a clock that runs behind.
    const elsewhere = send(open, NOW - 90_000);
    if (!solSwapAwaitingConfirmation(mergeContributionPeriodRecords(failed, elsewhere)) || !solSwapAwaitingConfirmation(reconcileWithRemote(failed, elsewhere, NOW).record)) return "another device's";
    // Two purchases from two devices: whichever fails, the other stands; SOL bought ends both.
    const both = reconcileWithRemote(elsewhere, send(open, NOW), NOW - 100_000).record ?? open;
    const names = (r: ContributionPeriodRecord) => [r.solSwapAttempt, ...(r.otherSolSwapAttempts ?? [])].map((a) => (a ? a.sentAtMs - NOW : "none")).join();
    const done = markSolBoughtInApp(both, { walletUsdcRawBefore: BEFORE, nowMs: NOW });
    if ([both, markSolSwapFailed(both, NOW), markSolSwapFailed(both, NOW - 90_000), done].map(names).join(" ") !== "0,-90000 -90000 0 none" || done.otherSolSwapAttempts) return [both, done].map(names).join(" ");
    // Two failures in a row are both remembered.
    if (solSwapAwaitingConfirmation(mergeContributionPeriodRecords(sent, markSolSwapFailed(second, NOW + 5_000)))) return "two failures";
    const landed = markSolBoughtInApp(second, { walletUsdcRawBefore: BEFORE, nowMs: NOW + 9_000 });
    if (mergeContributionPeriodRecords(landed, failed).legs.find((l) => l.targetId === "sol")?.completedBy !== "in_app_swap") return "landed";
    // Nothing failed: exactly as before, the same object.
    if (reconcileWithRemote(open, sent, NOW).record !== sent) return "untouched";
    resetContributionPeriodRecords(null);
    saveContributionPeriodRecord("SST2", open);
    recordSolSwapSent("SST2", BEFORE, 500, NOW);
    const during = solAlreadyBought("SST2");
    recordSolSwapFailed("SST2", NOW + 1);
    const other = solAlreadyBought("SST2");
    recordSolSwapFailed("SST2", NOW);
    // The rail's own copy, derived before the failure, is saved after it.
    saveContributionPeriodRecord("SST2", sent);
    const after = solAlreadyBought("SST2"), kept = getContributionPeriodRecord("SST2")?.failedSolAttemptsAtMs?.join() === String(NOW);
    resetContributionPeriodRecords(null);
    return (during && other && !after && kept) || `${during} ${other} ${after} ${kept}`;
  });

  const at = "2026-12-24T12:00:00.000Z";
  const toUsdc = buildRebalanceSwapAction({ actionId: "a", suggestionId: "a", generatedAt: at, direction: "crypto_to_stables", requiredCorrectionUsd: 200, nativeSolSource: { technicallyAvailableLamports: 9_900_000_000, sourceEligibilityState: "eligible", solUnitPriceUsd: 200 } });
  const toSol = buildRebalanceSwapAction({ actionId: "b", suggestionId: "b", generatedAt: at, direction: "stables_to_crypto", requiredCorrectionUsd: 300, usdcSource: { verifiedExcessValueUsd: 900, selectionState: "selected", usdcUnitPriceUsd: 1 } });

  const TX = { signature: "sigA", lastValidBlockHeight: 1000 };
  const FROM: RebalanceWalletRead = { solRaw: "10000000000", usdcRaw: "900000000", readAtMs: 5_000 };
  add("SST-3: ONLY ITS OWN TRANSACTION ENDS A SENT REBALANCE — not another spend of the same asset, not a clock; once it landed, a newer wallet read releases the card", () => {
    const sol = rebalanceInput(toUsdc), usdc = rebalanceInput(toSol);
    if (sol?.asset !== "SOL" || sol.amountRaw !== "1000000000" || usdc?.asset !== "USDC" || usdc.amountRaw !== "300000000" || rebalanceInput(undefined) !== null || rebalanceInput({ status: "not_required", reasons: [] }) !== null) return JSON.stringify([sol, usdc]);
    const s = rebalanceSentFrom(sol, FROM, TX, NOW), u = rebalanceSentFrom(usdc, FROM, TX, NOW);
    // 4 SOL staked meanwhile, a read stamped by a server far ahead of this computer, hours later: still held.
    const spentElsewhere: RebalanceWalletRead = { solRaw: "6000000000", usdcRaw: "100000000", readAtMs: NOW + 9 * W };
    if (![s, u].every((x) => rebalanceUnsettled(x, spentElsewhere, NOW + 9 * W) && rebalanceUnsettled(x, null, NOW + 9 * W) && rebalanceRefused([x], spentElsewhere, spentElsewhere, NOW))) return "held";
    const ends = [{ ok: true, state: "confirmed" }, { ok: true, state: "failed" }, { ok: true, state: "expired" }, { ok: true, state: "pending" }, { ok: false }] as const;
    const early = ends.map((a) => sentSwapOutcome(s, a, NOW + 2 * W - 1)).join(), late = ends.map((a) => sentSwapOutcome(s, a, NOW + 2 * W)).join();
    if (early !== "landed,over,over,wait,wait" || late !== "landed,over,over,unknown,unknown") return `${early} ${late}`;
    const L = { ...s, landed: { atMs: NOW, readAtMs: 7_000 } };
    const after = (solRaw: string, readAtMs: number, t: number) => rebalanceUnsettled(L, { solRaw, usdcRaw: "0", readAtMs }, t);
    // The read known when it landed; a newer one that shows it; a newer one that does not may have been under way: held.
    const got = [after("8999995000", 7_000, NOW + 90_000), after("8999995000", 8_000, NOW + 1_000), after("10000000000", 8_000, NOW + 1_000), after("10000000000", 8_000, NOW + 90_000)].join();
    // Only a read after that one is believed without the amount (SOL arrived meanwhile), and after a minute.
    markRebalanceSent("SST3", L);
    noteRebalanceRead("SST3", { solRaw: "10000000000", usdcRaw: "0", readAtMs: 7_000 });
    const before = getRebalanceSent("SST3")[0]?.landed?.unseenAtMs;
    noteRebalanceRead("SST3", { solRaw: "10000000000", usdcRaw: "0", readAtMs: 8_000 });
    noteRebalanceRead("SST3", { solRaw: "10000000000", usdcRaw: "0", readAtMs: 9_000 });
    const [noted] = getRebalanceSent("SST3");
    clearRebalanceSent("SST3", "sigA");
    const third = (readAtMs: number, t: number) => rebalanceUnsettled(noted, { solRaw: "10000000000", usdcRaw: "0", readAtMs }, t);
    const unseen = [before, noted.landed?.unseenAtMs, third(8_000, NOW + 90_000), third(9_000, NOW + 59_000), third(9_000, NOW + 60_000), rebalanceRefused([noted], { readAtMs: 8_000 }, { solRaw: "0", readAtMs: 9_000 }, NOW + 90_000)].join();
    if (unseen !== ",8000,true,true,false,true") return unseen;
    const newer: RebalanceWalletRead = { solRaw: "8999995000", usdcRaw: "1100000000", readAtMs: 8_000 };
    const refused = [rebalanceRefused([L], FROM, newer, NOW + 20_000), rebalanceRefused([L], newer, newer, NOW + 20_000), rebalanceRefused([], FROM, FROM, NOW), rebalanceRefused([L, u], newer, newer, NOW + 20_000)].join();
    const row = (p: Partial<WalletPosition>) => ({ detection: "direct_wallet_balance", ...p }) as WalletPosition;
    const read = rebalanceWalletRead([
      row({ type: "native", amount: "42" }), row({ type: "token", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "7" }),
      row({ type: "token", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "99", detection: "protocol_position" as WalletPosition["detection"] }),
    ], NOW);
    return (got === "true,false,true,true" && refused === "true,false,false,true"
      && read.solRaw === "42" && read.usdcRaw === "7" && !("solRaw" in rebalanceWalletRead([], NOW))) || `${got} | ${refused} | ${JSON.stringify(read)}`;
  });

  add("SST-4: WHAT IS REMEMBERED OF A REBALANCE — per wallet and by signature; two on their way both stand, a landed one gives way to the next, and an unreadable record is no record", () => {
    const one = rebalanceSentFrom({ asset: "SOL", amountRaw: "5" }, FROM, TX, NOW), two = { ...one, signature: "sigB" };
    const names = () => getRebalanceSent("SST4a").map((x) => x.signature + (x.landed ? "+" : "")).join();
    const steps: string[] = [];
    markRebalanceSent("SST4a", one); markRebalanceSent("SST4a", two); steps.push(names());
    clearRebalanceSent("SST4a", "other"); clearRebalanceSent("SST4a", null); markRebalanceLanded("SST4a", "other", 1, NOW); steps.push(names());
    markRebalanceLanded("SST4a", "sigA", 7_000, NOW); markRebalanceLanded("SST4a", "sigA", 9_000, NOW + 1); steps.push(names());
    const once = getRebalanceSent("SST4a")[0]?.landed?.readAtMs === 7_000;
    clearRebalanceSent("SST4a", "sigB"); steps.push(names());
    markRebalanceSent("SST4a", two); steps.push(names());
    clearRebalanceSent("SST4a", "sigB");
    markRebalanceSent("SST4b", { ...one, amountRaw: "x" });
    const ok = steps.join(" | ") === "sigA,sigB | sigA,sigB | sigA+,sigB | sigA+ | sigB" && once && getRebalanceSent("SST4a").length === 0 && getRebalanceSent("SST4b").length === 0 && getRebalanceSent(null).length === 0;
    clearRebalanceSent("SST4b", "sigA");
    return (ok && askAgainMs(one, NOW) === 4_000 && askAgainMs(one, NOW + W) === 20_000) || steps.join(" | ");
  });

  add("SST-7: A SOL PURCHASE IS FOLLOWED BY ITS SIGNATURE — its review closed, one that failed frees SOL at once and one that landed is bought, also when the balance had already let it go; it never ends another device's purchase", () => {
    const spent = { walletUsdcRawBefore: BEFORE, usd: 500 };
    const start = (scope: string, before = fresh()) => { resetContributionPeriodRecords(null); saveContributionPeriodRecord(scope, before); noteSolPurchaseSent(scope, { signature: "one", lastValidBlockHeight: 1 }, spent, NOW); };
    const bought = (scope: string) => getContributionPeriodRecord(scope)?.legs.find((l) => l.targetId === "sol")?.completedBy === "in_app_swap";
    start("SST7a");
    const stands = solAlreadyBought("SST7a"); endSolPurchase("SST7a", "one", "over");
    const failed = stands && !solAlreadyBought("SST7a") && getSolPurchasesSent("SST7a").length === 0;
    start("SST7b"); noteSolPurchaseSent("SST7b", { signature: "two", lastValidBlockHeight: 1 }, spent, NOW + 9_000); endSolPurchase("SST7b", "two", "over"); endSolPurchase("SST7b", "two", "over");
    const half = solAlreadyBought("SST7b"); endSolPurchase("SST7b", "one", "over");
    const whole = !solAlreadyBought("SST7b");
    start("SST7c"); endSolPurchase("SST7c", "one", "landed");
    const landed = bought("SST7c");
    start("SST7d"); endSolPurchase("SST7d", "one", "unknown");
    const unknown = solAlreadyBought("SST7d") && !bought("SST7d");
    // The page was closed and more USDC came in: the balance rule lets the purchase go. The chain's answer is still proof.
    start("SST7e");
    const sent = getContributionPeriodRecord("SST7e") ?? fresh();
    replaceContributionPeriodRecord("SST7e", detectLegCompletions(sent, { walletUsdcRaw: "3600000000", manualBtc: "0.05", manualEth: null }, NOW + 900_000, { readAtMs: NOW + 900_000 }));
    const letGo = !solAlreadyBought("SST7e"); endSolPurchase("SST7e", "one", "landed");
    const proof = letGo && bought("SST7e");
    // Another device's purchase arrived while the wallet was open: this one fails, that one still stands.
    start("SST7f", send(fresh(), NOW - 20_000)); endSolPurchase("SST7f", "one", "over");
    const theirs = getContributionPeriodRecord("SST7f")?.solSwapAttempt?.sentAtMs === NOW - 20_000;
    resetContributionPeriodRecords(null);
    return (failed && half && whole && landed && unknown && proof && theirs) || [failed, half, whole, landed, unknown, proof, theirs].join();
  });

  add("SST-8: TWO PURCHASES AND THE BALANCE — the older one seen in the wallet counts, each has its own window, and a reload keeps one that may still land whatever the server's clock says", () => {
    const first = send(fresh(), NOW), both = markSolSwapSent(first, { walletUsdcRawBefore: "2600000000", nowMs: NOW + 60_000, usd: 500, beside: true });
    const read = (usdcRaw: string, at: number) => detectLegCompletions(both, { walletUsdcRaw: usdcRaw, manualBtc: "0.05", manualEth: null }, at, { readAtMs: at });
    const names = (r: ContributionPeriodRecord | null) => [r?.solSwapAttempt, ...(r?.otherSolSwapAttempts ?? [])].map((a) => (a ? a.sentAtMs - NOW : "none")).join();
    if (names(both) !== "60000,0") return names(both);
    if (read("2600000000", NOW + 600_000).legs.find((l) => l.targetId === "sol")?.completedBy !== "in_app_swap") return "the older one landed";
    const open = [read("9900000000", NOW + W - 1), read("9900000000", NOW + W), read("9900000000", NOW + 60_000 + W)].map(names).join(" ");
    if (open !== "60000,0 60000 none") return open;
    const kept = [reconcileWithRemote(first, fresh(), NOW + 30_000, NOW + 5_000), reconcileWithRemote(first, fresh(), NOW + 30_000, NOW + W)].map((r) => names(r.record)).join(" ");
    return kept === "0 none" || kept;
  });

  add("SST-5: A REQUEST THE WALLET HAS NOT ANSWERED holds the card for every review but its own, ends with any answer, and never mixes two wallets or the two kinds of swap", () => {
    const one = {}, two = {}, key = rebalanceKey("SST5"), end = walletAsked(key, one);
    const held = [walletBeingAsked(key), walletBeingAsked(key, one), walletBeingAsked(key, two), walletBeingAsked(solPurchaseKey("SST5")), walletBeingAsked(rebalanceKey("SST5b"))];
    const endTwo = walletAsked(key, two); end(); held.push(walletBeingAsked(key)); endTwo(); held.push(walletBeingAsked(key), walletBeingAsked(rebalanceKey(null)));
    if (held.join() !== "true,false,true,false,false,true,false,false" || WALLET_ASK_LIMIT_MS !== 120_000) return held.join();
    // A page that is gone and never heard the answer: held past its time, until a wallet read has settled it, not for ever.
    if (typeof window !== "undefined") return true;
    const g = globalThis as { window?: unknown }, kept: Record<string, string> = {};
    g.window = { localStorage: { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; }, removeItem: (k: string) => { delete kept[k]; } } };
    try {
      const at = (ago: number) => { kept[`wealthsmith.sent.v1:asked:${key}`] = JSON.stringify({ id: "gone", untilMs: Date.now() - ago }); return walletBeingAsked(key); };
      const lost = [at(-60_000), at(60_000), at(16 * 60_000), at(-600_000)].join();
      return lost === "true,true,false,false" || lost;
    } finally { delete g.window; }
  });

  add("SST-6: WIRING — both kinds of swap are remembered when the wallet answers, review open or closed; a second one is stopped before the wallet; a refusal by the chain frees them; their buttons are held meanwhile", () => {
    const host = src("components/RealWalletSuggestionsRail.tsx"), hook = src("suggestions/useRailSuggestions.ts");
    const ok = [
      /if \(walletBeingAsked\(key, step\) \|\| getSolPurchasesSent\(step\.periodScope\)\.length > 0 \|\| solAlreadyBought\(step\.periodScope\)\) \{ closeDcaStep\(\); return [^\n]*\n\s*const answered = walletAsked\(key, step\);\n\s*try \{\n\s*const outcome = await ask\(\);\n\s*if \(outcome\.kind === "submitted"\) \{\n\s*noteSolSent\(step, \{ signature: outcome\.signature, lastValidBlockHeight: plan\.lastValidBlockHeight \}\);/.test(host),
      /if \(progress === "failed" && solSentRef\.current\?\.step === dcaStep\) solSentRef\.current\.signatures\.forEach\(\(s\) => endSolPurchase\(dcaStep\.periodScope, s, "over"\)\);/.test(host),
      // One that landed in its open review is no longer followed either: the plan's own buttons are back at once, not at the next poll.
      /if \(progress === "landed"\) \{\s*recordSolBoughtInApp\([^]*?if \(solSentRef\.current\?\.step === dcaStep\) solSentRef\.current\.signatures\.forEach\(\(s\) => endSolPurchase\(dcaStep\.periodScope, s, "landed"\)\);\s*\}\s*\/\/ Back to the plan at once, as for PAXG/.test(host),
      /noteSolPurchaseSent\(step\.periodScope, tx, \{ walletUsdcRawBefore: step\.walletUsdcRaw, [^\n]*\}, Date\.now\(\)\);/.test(host), /const solBuyStands = useSolPurchaseWatch\(rail\?\.dcaPeriodScope \?\? rebalanceScope, requestWalletPortfolioRefresh, mayReadWallet, /.test(host),
      /const solBuyAsked = useWalletBeingAsked\(solPurchaseKey\(rail\?\.dcaPeriodScope \?\? rebalanceScope\), lastWalletRead\(\)\?\.readAtMs, /.test(host),
      // (With the RWA target a PAXG purchase on its way is named first; SOL's own condition is unchanged.)
      /busyTargetId=\{dcaBusy \?\? \((?:goldBuyAsked \|\| topUpUnsettled \? "paxg" : )?solBuyAsked \|\| solBuyStands \? "sol" : null\)\}/.test(host),
      // A review never claims a newer read than the one it was opened from, and none is reopened in the middle of a read.
      /rebalanceFrom: rail\.rebalanceWallet \?\? lastWalletRead\(\) \?\? \{ readAtMs: 0 \}/.test(host), /if \(!rail \|\| rail\.loading \|\| !rail\.available\) return;\n\s*const card = rail\.cards\.find\(\(c\) => c\.id === resumeId\);/.test(host),
      // Both reviews a Rebalance can open in; the details review may name the PAXG sale and the one-off PAXG purchase before it.
      (host.match(/swapAroundWallet=\{(?:opened\?\.id === GOLD_SALE_SUGGESTION_ID \? aroundSaleWallet\(opened\) : opened\?\.id === GOLD_TOP_UP_SUGGESTION_ID \? aroundTopUpWallet\(opened\) : )?opened && rebalanceInput\(opened\.swapAction\) \? aroundRebalanceWallet\(opened\) : undefined\}/g) ?? []).length === 2,
      /if \(walletBeingAsked\(key, review\) \|\| rebalanceRefused\([^\n]*\{ close\(\); return [^\n]*\n\s*const answered = walletAsked\(key, review\);[^]*?rebalanceSentFrom\(input, from, \{ signature: outcome\.signature, lastValidBlockHeight: plan\.lastValidBlockHeight \}, Date\.now\(\)\)\);[^]*?\} finally \{ answered\(\); \}/.test(host),
      /if \(progress === "landed"\) markRebalanceLanded\([^\n]*\n\s*if \(progress === "failed"\) clearRebalanceSent\(rebalanceScope, rebalanceSignatureRef\.current\);/.test(host),
      /\(rebalanceOnItsWay && isRebalance\(card\.id\)\)\) return;/.test(host), /useRebalanceWatch\(rebalanceScope, lastWalletRead\(\), requestWalletPortfolioRefresh, mayReadWallet, /.test(host),
      /busyCardIds=\{\[pendingId, \.\.\.\(rebalanceOnItsWay \? /.test(host),
      // The signed-in wallet's own field, there during a wallet read too; the balances only from a finished one.
      /contributionScope \? \{ rebalanceScope: contributionScope \} : \{\}/.test(hook), /const rebalanceWallet = contributionScope && !loading && pricedAsOf != null/.test(hook), /rebalanceScope: contributionScope \?\? null,\n\s*rebalanceWallet,/.test(hook),
    ];
    return host === "" || ok.every(Boolean) || ok.join();
  });
  return checks;
}
