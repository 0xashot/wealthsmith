/**
 * dcaWalkthrough.fixtures — the page with every DCA flow on it (/swap-walkthrough?dca; Ashot, 2026-12-07). Held here:
 *
 *   DWK-1  every flow in the list opens on the state its name says — each one built by the real pipeline;
 *   DWK-2  the sandbox's controls do what they say: USDC arriving, a pending swap landing or not, the clock moving;
 *   DWK-3  it is a review surface: its own period scope, the walkthrough's pretend wallet, no wallet or network code.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { buildDcaWalkthroughFlow, deriveDcaSandbox, DCA_WALKTHROUGH_FLOWS, DCA_WALKTHROUGH_SCOPE } from "../../pages/dcaWalkthroughSandbox";
import { CONTRIBUTION_DCA_CARD_ID, CONTRIBUTION_DCA_COMPLETED_CARD_ID } from "../contributionSplitSuggestion";
import { DCA_SOL_ACTION_ID } from "../dcaReview";
import { GET_USDC_CARD_ID } from "../dcaUsdcFunding";
import { SOL_SWAP_CONFIRM_WINDOW_MS, solSwapAwaitingConfirmation } from "../contributionSchedule";
import { DEMO_CONTRIBUTION_SCOPE, getContributionPeriodRecord, replaceContributionPeriodRecord, resetContributionPeriodRecords, type ContributionPeriodStorage } from "../contributionPeriodStore";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const code = (path: string) => readFileSync(join(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** A flow as the page shows it: its starting point, run through the pipeline at the sandbox's clock. */
function open(key: string) {
  const flow = buildDcaWalkthroughFlow(key, NOW);
  const nowMs = NOW + flow.state.clockOffsetMs;
  const rail = deriveDcaSandbox(flow.state, flow.manual, flow.record, nowMs);
  const ids = rail.cards.map((c) => c.id);
  const card = rail.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID);
  const review = rail.dcaReviewById?.[CONTRIBUTION_DCA_CARD_ID];
  return {
    flow, rail, ids, card, review, nowMs,
    record: rail.contributionPeriod?.record ?? null,
    symbols: (card?.allocationRows ?? []).map((r) => r.symbol).join(","),
    row: (id: string) => review?.legs.find((l) => l.targetId === id),
    hasGetUsdc: ids.includes(GET_USDC_CARD_ID),
    solSwap: rail.swapActionById?.[DCA_SOL_ACTION_ID]?.status ?? null,
  };
}

export function runDcaWalkthroughFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  add("DWK-1: every flow on the DCA page opens on the state its name says — each built by the real pipeline", (() => {
    const expected: Record<string, (f: ReturnType<typeof open>) => boolean> = {
      "assets-none": (f) => f.symbols === "SOL,USDC" && !f.hasGetUsdc,
      "usdc-only-get": (f) => f.hasGetUsdc && f.card === undefined && f.ids[0] === GET_USDC_CARD_ID && f.review != null,
      "assets-btc": (f) => f.symbols === "SOL,BTC,USDC",
      "assets-eth": (f) => f.symbols === "SOL,ETH,USDC",
      "assets-both": (f) => f.symbols === "SOL,BTC,ETH,USDC",
      "buffer-short": (f) => f.ids.join(",") === "top_up_buffer" && f.record === null,
      "buffer-drops": (f) => f.ids.join(",") === "top_up_buffer" && f.record?.status === "partially_completed" && f.review?.paused != null && f.row("btc")?.state === "done",
      "usdc-none": (f) => f.hasGetUsdc && f.rail.dcaUsdcFunding?.availableEligibleUsd === 0 && f.row("btc")?.action?.disabledReason === undefined && f.solSwap === null,
      "usdc-buffer": (f) => f.hasGetUsdc && f.rail.dcaUsdcFunding?.availableEligibleUsd === 0 && !f.ids.includes("top_up_buffer"),
      "usdc-short": (f) => f.hasGetUsdc && f.rail.cards.find((c) => c.is_top_pick)?.id === GET_USDC_CARD_ID && f.rail.dcaUsdcFunding?.availableEligibleUsd === 100 && f.row("sol")?.state === "needs_usdc",
      "usdc-partial": (f) => f.hasGetUsdc && f.solSwap === "ready" && f.row("sol")?.state === "open" && f.row("usdc")?.state === "needs_usdc",
      "usdc-funded": (f) => !f.hasGetUsdc && f.card?.cta.label === "Review" && f.solSwap === "ready" && f.record?.status === "pending",
      "progress-btc-first": (f) => f.hasGetUsdc && f.row("btc")?.state === "done" && f.row("sol")?.state === "needs_usdc" && f.card?.cta.label === "Review",
      "progress-partial": (f) => f.card?.cta.label === "Review" && f.card.progress != null && f.row("btc")?.state === "done" && f.solSwap === "ready",
      "progress-confirming": (f) => solSwapAwaitingConfirmation(f.record) && f.row("sol")?.state === "confirming" && f.solSwap === null && f.card != null,
      "progress-completed": (f) => f.card === undefined && f.ids[f.ids.length - 1] === CONTRIBUTION_DCA_COMPLETED_CARD_ID && f.record?.status === "completed",
      "schedule-next": (f) => f.card?.cta.label === "Review" && !f.ids.includes(CONTRIBUTION_DCA_COMPLETED_CARD_ID) && f.record?.periodId === "monthly:2027-01-01" && f.record.status === "pending",
    };
    const keys = DCA_WALKTHROUGH_FLOWS.map((f) => f.key);
    return keys.length === 17 && new Set(keys).size === keys.length &&
      // Every flow in the list is checked, and every check has a flow.
      keys.every((k) => expected[k] != null) && Object.keys(expected).every((k) => keys.includes(k)) &&
      keys.every((k) => expected[k](open(k))) &&
      DCA_WALKTHROUGH_FLOWS.every((f) => f.label.length > 0 && f.note.length > 20 && !/!/.test(f.note));
  })(), "flows");

  add("DWK-2: the sandbox's controls do what they say — USDC arriving, a pending swap landing or not, the clock moving", (() => {
    // Insufficient USDC, then $900 received: Get USDC clears by itself.
    const short = open("usdc-short");
    const received = deriveDcaSandbox({ ...short.flow.state, usdcUsd: short.flow.state.usdcUsd + 900 }, short.flow.manual, short.record, NOW);
    // A pending SOL swap: "it lands" moves the USDC into SOL; "it never lands" moves the clock past the window.
    const pending = open("progress-confirming");
    const attempt = pending.record?.solSwapAttempt;
    if (!attempt) return false;
    const lands = deriveDcaSandbox({ ...pending.flow.state, usdcUsd: pending.flow.state.usdcUsd - attempt.usd, solUsd: pending.flow.state.solUsd + attempt.usd }, pending.flow.manual, pending.record, NOW + 30_000);
    const never = deriveDcaSandbox(pending.flow.state, pending.flow.manual, pending.record, NOW + SOL_SWAP_CONFIRM_WINDOW_MS + 5_000);
    // Completed, then the clock is moved to the next contribution date.
    const done = open("progress-completed");
    const due = done.record?.nextDueAtMs ?? 0;
    const next = deriveDcaSandbox(done.flow.state, done.flow.manual, done.record, due + 60_000);
    const sol = (r: typeof lands) => r.contributionPeriod?.record?.legs.find((l) => l.targetId === "sol");
    return !received.cards.some((c) => c.id === GET_USDC_CARD_ID) && received.dcaUsdcFunding?.shortfallUsd === 0 &&
      sol(lands)?.completedBy === "in_app_swap" && sol(lands)?.executedUsd === attempt.usd && !solSwapAwaitingConfirmation(lands.contributionPeriod?.record) &&
      sol(never)?.completedAtMs === null && !solSwapAwaitingConfirmation(never.contributionPeriod?.record) && never.swapActionById?.[DCA_SOL_ACTION_ID]?.status === "ready" &&
      next.cards.some((c) => c.id === CONTRIBUTION_DCA_CARD_ID) && !next.cards.some((c) => c.id === CONTRIBUTION_DCA_COMPLETED_CARD_ID) &&
      next.contributionPeriod?.record?.periodId !== done.record?.periodId;
  })(), "controls");

  add("DWK-3: a review surface — its own period scope, the walkthrough's pretend wallet, and no wallet or network code", (() => {
    const sandbox = code("src/pages/dcaWalkthroughSandbox.tsx");
    const page = code("src/pages/SwapWalkthroughPage.tsx");
    // The store's review-surface setter puts exactly one record under a scope, and takes it away again.
    const data = new Map<string, string>();
    const store: ContributionPeriodStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
    resetContributionPeriodRecords(store);
    const partial = open("progress-partial").record;
    const fresh = open("usdc-funded").record;
    if (!partial || !fresh) { resetContributionPeriodRecords(null); return false; }
    replaceContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE, partial);
    // No merge: a flow that starts from nothing done really starts from nothing done.
    replaceContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE, fresh);
    const replaced = getContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE);
    const stored = data.size;
    replaceContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE, null);
    const cleared = getContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE) === null && data.size === 0;
    resetContributionPeriodRecords(null);
    return replaced?.status === "pending" && replaced.legs.every((l) => l.completedBy !== "manual_entry") && stored === 1 && cleared &&
      // Its own scope: saved in this browser like a wallet's (so a reload keeps the progress), and never Demo's.
      String(DCA_WALKTHROUGH_SCOPE) !== String(DEMO_CONTRIBUTION_SCOPE) && /^[a-z-]+$/.test(DCA_WALKTHROUGH_SCOPE) &&
      // The rail is the real pipeline's, and it records on that scope.
      /deriveRailSuggestions\(\{/.test(sandbox) && /dcaPeriodScope: DCA_WALKTHROUGH_SCOPE/.test(sandbox) &&
      // No wallet, no request: the "wallet" is the walkthrough's pretend one, provided by the page.
      !/wallet-adapter|useWallet\(|sendTransaction|signTransaction|fetch\(/.test(sandbox) &&
      /if \(typeof window !== "undefined" && new URLSearchParams\(window\.location\.search\)\.has\("dca"\)\) return <DcaFlowsWalkthrough \/>;/.test(page) &&
      /<SwapExecutionSeamContext\.Provider value=\{seam\}>\s*<DcaClockOffsetContext\.Provider value=\{sandbox\.state\.clockOffsetMs\}>\s*<RealWalletSuggestionsRail/.test(page) &&
      /<a href="\?dca" className="swap-walkthrough__outcome">/.test(page) &&
      // The app itself never moves the countdown's clock or replaces a record.
      !/DcaClockOffsetContext\.Provider|replaceContributionPeriodRecord/.test(code("src/components/RealWalletSuggestionsRail.tsx") + code("src/suggestions/useRailSuggestions.ts") + code("src/suggestions/useDemoContributionRail.ts"));
  })(), "review surface");

  return checks;
}
