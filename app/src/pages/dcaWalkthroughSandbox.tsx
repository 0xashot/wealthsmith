/**
 * dcaWalkthroughSandbox — ALL THE DCA FLOWS ON ONE PAGE, to be tried by hand (Ashot, 2026-12-07).
 * Opened at /swap-walkthrough?dca.
 *
 * A PRETEND WALLET you can change — its USDC, the BTC / ETH added by hand, prices, the plan, the clock — feeding the
 * REAL pipeline: deriveRailSuggestions builds the rail, the real suggestions rail and reviews render it, and the
 * contribution period lives in the real store (its own scope, saved in this browser like a wallet's, so a page reload
 * keeps the progress). Nothing here is a mock-up of a card: change the wallet and the same code a connected wallet
 * runs decides what shows.
 *
 * "Swap USDC for SOL" runs the live swap flow against the walkthrough's pretend wallet and server (the page provides that seam);
 * when it lands, this sandbox moves the USDC into SOL a moment later, as the next wallet read would.
 *
 * Every flow in the list below is a STARTING POINT built by the same pipeline, not a frozen picture: open one, then
 * keep going from there with the controls or the reviews.
 *
 * Review surface only. No real wallet, no network, nothing signed or sent.
 */
import { useEffect, useMemo, useState } from "react";
import type { WalletPosition } from "../wallet/walletPosition";
import type { SavedGoal } from "../types/goal";
import { clearManualAmount, setManualAmount, useManualAmounts } from "../wallet/manualAssetPositions";
import { deriveRailSuggestions, type RailSuggestions } from "../suggestions/useRailSuggestions";
import type { OccasionalRequest } from "../suggestions/occasionalContribution";
import { DEMO_GOAL } from "../suggestions/demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../suggestions/demoMarketConditions";
import { demoSwapQuoteFetcher } from "../suggestions/swapQuote/demoSwapQuote";
import {
  markSolBoughtInApp, markSolSwapSent, solSwapAwaitingConfirmation, SOL_SWAP_CONFIRM_WINDOW_MS, type ContributionPeriodRecord,
} from "../suggestions/contributionSchedule";
import {
  recordSolSwapSent, replaceContributionPeriodRecord, resetContributionPeriodRecords, saveContributionPeriodRecord, useContributionPeriodRecord, useOccasionalRequest,
} from "../suggestions/contributionPeriodStore";
import { dcaCountdownText } from "../suggestions/contributionSplitSuggestion";

/** The sandbox's own contribution period — kept in this browser like a wallet's, never under a real address. */
export const DCA_WALKTHROUGH_SCOPE = "dca-walkthrough";
const STORAGE_KEY = "wealthsmith.dcaWalkthrough.v1";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** The pretend swap server prices SOL at $250 (demoSwapQuote), so the wallet does too — one SOL figure everywhere. */
const SOL_PRICE_USD = 250;
const BTC_PRICE_USD = 90_000;
const ETH_PRICE_USD = 3_000;
/** $300 of each, as first added by hand. */
const BTC_START = "0.003333";
const ETH_START = "0.1";
const DAY_MS = 86_400_000;

export type DcaSwapOutcome = "lands" | "declined" | "unavailable";

export interface DcaSandboxState {
  /** USDC in the pretend wallet. The Safety Buffer target is $3,000 (three months of the sample goal's expenses). */
  usdcUsd: number;
  /**
   * USDC lent in Kamino SOL/BTC — it counts toward the Safety Buffer, and is never "available USDC" in the wallet.
   * AMENDED 2026-12-22: was `usdtUsd` ("Another stablecoin in the wallet — it can cover the Safety Buffer") — owner
   * decision 2026-12-22 ("Remove now", safetyBufferAssetsAmendment): wallet USDT no longer counts toward the buffer.
   */
  kaminoUsd: number;
  solUsd: number;
  btcPriceUsd: number;
  ethPriceUsd: number;
  monthlyUsd: number;
  frequency: string;
  /** The sandbox's clock, as an offset from the real one. */
  clockOffsetMs: number;
  /** How the pretend wallet and server answer the next "Swap USDC for SOL". */
  swapOutcome: DcaSwapOutcome;
  /** The flow last opened from the list. */
  flowKey: string | null;
}
export interface DcaSandboxManual { btc: string | null; eth: string | null }

const BASE: DcaSandboxState = {
  usdcUsd: 4200, kaminoUsd: 0, solUsd: 5400, btcPriceUsd: BTC_PRICE_USD, ethPriceUsd: ETH_PRICE_USD,
  monthlyUsd: 1000, frequency: "monthly", clockOffsetMs: 0, swapOutcome: "lands", flowKey: null,
};

const cents = (n: number): number => Math.round(n * 100) / 100;
const usdcRaw = (usd: number): string => String(Math.round(usd * 1e6));

function positionsOf(s: DcaSandboxState): WalletPosition[] {
  const token = (id: string, symbol: string, name: string, mint: string, usd: number) => ({
    id, source: "wallet", type: "token", symbol, name, mint, amount: usdcRaw(usd), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance",
  }) as unknown as WalletPosition;
  const solAmount = s.solUsd / SOL_PRICE_USD;
  return [
    { id: "sandbox-sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round(solAmount * 1e9)), uiAmount: solAmount, decimals: 9, priceUsd: SOL_PRICE_USD, valueUsd: s.solUsd, detection: "direct_wallet_balance" } as unknown as WalletPosition,
    ...(s.usdcUsd > 0 ? [token("sandbox-usdc", "USDC", "USD Coin", USDC_MINT, s.usdcUsd)] : []),
    // The vetted Kamino SOL/BTC lending position as the portfolio holds it (a protocol row), verified withdrawable.
    ...(s.kaminoUsd > 0 ? [{
      id: "sandbox-kamino-usdc", source: "kamino", type: "protocol", symbol: "USDC", name: "Kamino Direct USDC", mint: USDC_MINT, protocol: "Kamino",
      amount: usdcRaw(s.kaminoUsd), uiAmount: s.kaminoUsd, decimals: 6, priceUsd: 1, valueUsd: s.kaminoUsd, recognizedValueUsd: s.kaminoUsd, liquidValueUsd: s.kaminoUsd,
      detection: "protocol_api", side: "supplied", candidateId: "kamino_usdc_lending", existingPositionOnly: true, withdrawalState: "fully_withdrawable",
    } as unknown as WalletPosition] : []),
  ];
}

/** BTC / ETH exactly as External Holdings supplies them: the amount as entered, valued at the sandbox's price. */
function externalOf(manual: DcaSandboxManual, s: DcaSandboxState): WalletPosition[] {
  const one = (symbol: string, amount: string | null, price: number): WalletPosition[] => {
    const ui = amount == null ? Number.NaN : Number(amount);
    if (!Number.isFinite(ui) || ui <= 0) return [];
    return [{ id: `manual-${symbol.toLowerCase()}`, source: "wallet", type: "token", symbol, name: symbol, amount: amount as string, uiAmount: ui, decimals: 8, priceUsd: price, valueUsd: ui * price, detection: "manual_entry" } as unknown as WalletPosition];
  };
  return [...one("BTC", manual.btc, s.btcPriceUsd), ...one("ETH", manual.eth, s.ethPriceUsd)];
}

const goalOf = (s: DcaSandboxState): SavedGoal => ({ ...DEMO_GOAL, monthly_saving_goal: s.monthlyUsd, contribution_frequency: s.frequency } as SavedGoal);

/** The rail for a sandbox wallet at `nowMs` — the same call a connected wallet's rail makes. Pure. */
export function deriveDcaSandbox(s: DcaSandboxState, manual: DcaSandboxManual, record: ContributionPeriodRecord | null, nowMs: number, occasionalRequest: OccasionalRequest | null = null) {
  return deriveRailSuggestions({
    positions: positionsOf(s), pricedAsOf: nowMs, goal: goalOf(s), dataMode: "demo_fixture", externalMeasurementPositions: externalOf(manual, s),
    marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    contributionSchedule: { nowMs, record, occasionalRequest },
  });
}

/* ------------------------------------------------------------------ *
 * The flows
 * ------------------------------------------------------------------ */

export interface DcaWalkthroughFlow { key: string; group: string; label: string; note: string }

export const DCA_WALKTHROUGH_FLOWS: DcaWalkthroughFlow[] = [
  { key: "assets-none", group: "Eligible assets", label: "No BTC or ETH", note: "Nothing added by hand: the contribution is split between SOL and USDC only. The USDC part has already arrived, so SOL is the one thing left to buy." },
  { key: "assets-btc", group: "Eligible assets", label: "Only BTC", note: "BTC was added by hand, so it joins SOL and USDC. ETH does not." },
  { key: "assets-eth", group: "Eligible assets", label: "Only ETH", note: "ETH was added by hand, so it joins SOL and USDC. BTC does not." },
  { key: "assets-both", group: "Eligible assets", label: "BTC and ETH", note: "All four assets, each with its own action." },
  { key: "buffer-short", group: "Safety Buffer", label: "Buffer insufficient", note: "The Safety Buffer is $500 short: funding it is the only suggestion. No DCA, no Add USDC for Your Plan." },
  { key: "buffer-drops", group: "Safety Buffer", label: "Buffer drops mid-period", note: "BTC was already done when the wallet fell below the buffer. The DCA is withheld; add USDC back and it resumes with its progress." },
  { key: "usdc-none", group: "USDC", label: "No available USDC", note: "The wallet holds no USDC at all (the buffer is USDC lent in Kamino SOL/BTC). Add USDC for Your Plan asks for the whole Solana part; BTC can still be done." },
  { key: "usdc-buffer", group: "USDC", label: "All USDC is buffer", note: "Exactly $3,000 of USDC: every dollar is Safety Buffer, so none of it is counted for the DCA." },
  { key: "usdc-only-get", group: "USDC", label: "Only Add USDC for Your Plan", note: "SOL and USDC only, and not enough USDC for SOL: nothing in the DCA can be done yet, so only Add USDC for Your Plan shows. Press “Receive $500” twice and the DCA card comes back." },
  { key: "usdc-short", group: "USDC", label: "Insufficient USDC", note: "$100 above the buffer: Add USDC for Your Plan shows first (Top Pick). Swap USDC for SOL is disabled and says what is missing." },
  { key: "usdc-partial", group: "USDC", label: "Partially sufficient", note: "Enough USDC above the buffer for SOL, not for the USDC part: Swap USDC for SOL works, Add USDC for Your Plan asks for the rest. Use “Receive USDC” to see it clear." },
  { key: "usdc-funded", group: "USDC", label: "Sufficient USDC", note: "The standard DCA card with Review. Swap USDC for SOL runs the whole swap with the pretend wallet." },
  { key: "progress-btc-first", group: "Progress", label: "BTC done before SOL is funded", note: "Short on USDC, BTC already updated: it is done and counted while SOL and USDC still wait. ETH is still to do, so the DCA card stays below Add USDC for Your Plan — confirm ETH too and only Add USDC for Your Plan is left." },
  { key: "progress-partial", group: "Progress", label: "Partially completed", note: "BTC is done, SOL is still to buy: invested and remaining amounts, the progress bar, Review." },
  { key: "progress-confirming", group: "Progress", label: "SOL swap pending", note: "The SOL purchase left the wallet and is not confirmed. It cannot be sent twice. Use the SOL swap controls to make it land, or never land." },
  { key: "progress-completed", group: "Progress", label: "Completed", note: "Every part is done: the DCA card is gone and one compact card stands last, counting down to the next contribution." },
  { key: "schedule-next", group: "Schedule", label: "Next contribution due", note: "The clock is just past the next contribution date: a new DCA, split afresh, has replaced the completed card." },
];

/**
 * One flow's starting point: the wallet, the hand-added amounts and the period record — every record produced by
 * running the pipeline through the steps that lead there (never written by hand). `realNowMs` is the real clock.
 */
export function buildDcaWalkthroughFlow(key: string, realNowMs: number): { state: DcaSandboxState; manual: DcaSandboxManual; record: ContributionPeriodRecord | null } {
  const none: DcaSandboxManual = { btc: null, eth: null };
  const onlyBtc: DcaSandboxManual = { btc: BTC_START, eth: null };
  const btcRaised: DcaSandboxManual = { btc: String(Number(BTC_START) + 0.002), eth: null };
  const at = (patch: Partial<DcaSandboxState>): DcaSandboxState => ({ ...BASE, ...patch, flowKey: key });
  const recordOf = (s: DcaSandboxState, m: DcaSandboxManual, r: ContributionPeriodRecord | null, nowMs = realNowMs) => deriveDcaSandbox(s, m, r, nowMs).contributionPeriod?.record ?? r;

  // The period every "progress" flow grows from: enough USDC, BTC added by hand, then BTC raised by 0.002.
  const funded = at({ usdcUsd: 4200 });
  const opened = recordOf(funded, onlyBtc, null);
  const partial = recordOf(funded, btcRaised, opened);
  const solUsd = partial?.legs.find((l) => l.targetId === "sol")?.usd ?? 0;
  const afterBuying = at({ usdcUsd: cents(4200 - solUsd), solUsd: 5400 + solUsd });
  const completed = partial
    ? recordOf(afterBuying, btcRaised, markSolBoughtInApp(partial, { walletUsdcRawBefore: usdcRaw(4200), nowMs: realNowMs, executedUsd: solUsd }))
    : null;

  switch (key) {
    case "assets-none": {
      // Opened while short (so the split has a USDC part), then the missing $900 arrived.
      const record = recordOf(at({ usdcUsd: 3100 }), none, null);
      return { state: at({ usdcUsd: 4000 }), manual: none, record };
    }
    case "usdc-only-get": return { state: at({ usdcUsd: 3100 }), manual: none, record: null };
    case "assets-btc": return { state: at({ usdcUsd: 3100 }), manual: onlyBtc, record: null };
    case "assets-eth": return { state: at({ usdcUsd: 3100 }), manual: { btc: null, eth: ETH_START }, record: null };
    case "assets-both": return { state: at({ usdcUsd: 3100 }), manual: { btc: BTC_START, eth: ETH_START }, record: null };
    case "buffer-short": return { state: at({ usdcUsd: 2500 }), manual: onlyBtc, record: null };
    case "buffer-drops": return { state: at({ usdcUsd: 2500 }), manual: btcRaised, record: partial };
    case "usdc-none": return { state: at({ usdcUsd: 0, kaminoUsd: 3000 }), manual: onlyBtc, record: null };
    case "usdc-buffer": return { state: at({ usdcUsd: 3000 }), manual: onlyBtc, record: null };
    case "usdc-short": return { state: at({ usdcUsd: 3100 }), manual: onlyBtc, record: null };
    case "usdc-partial": {
      // Opened while short, so the split has a USDC part; then exactly the SOL amount and $50 more arrive.
      const short = at({ usdcUsd: 3100 });
      const record = recordOf(short, onlyBtc, null);
      const sol = record?.legs.find((l) => l.targetId === "sol")?.usd ?? 0;
      return { state: at({ usdcUsd: 3000 + sol + 50 }), manual: onlyBtc, record };
    }
    case "progress-btc-first": {
      // BTC and ETH added by hand, then BTC raised; ETH is still to do, so there is something in the card besides USDC.
      const short = at({ usdcUsd: 3100 });
      const both: DcaSandboxManual = { btc: BTC_START, eth: ETH_START };
      const raised: DcaSandboxManual = { btc: btcRaised.btc, eth: ETH_START };
      return { state: short, manual: raised, record: recordOf(short, raised, recordOf(short, both, null)) };
    }
    case "progress-partial": return { state: funded, manual: btcRaised, record: partial };
    case "progress-confirming":
      return { state: funded, manual: btcRaised, record: partial ? markSolSwapSent(partial, { walletUsdcRawBefore: usdcRaw(4200), nowMs: realNowMs, usd: solUsd }) : null };
    case "progress-completed": return { state: afterBuying, manual: btcRaised, record: completed };
    case "schedule-next": {
      const due = completed?.nextDueAtMs ?? realNowMs;
      return { state: { ...afterBuying, clockOffsetMs: due - realNowMs + 60_000 }, manual: btcRaised, record: completed };
    }
    default: return { state: at({ usdcUsd: 4200 }), manual: onlyBtc, record: null };
  }
}

/* ------------------------------------------------------------------ *
 * The sandbox
 * ------------------------------------------------------------------ */

function writeManual(manual: DcaSandboxManual): void {
  if (manual.btc) setManualAmount("btc", manual.btc); else clearManualAmount("btc");
  if (manual.eth) setManualAmount("eth", manual.eth); else clearManualAmount("eth");
}

/** What the last visit left (a page reload continues where it stopped) — or the first flow's start. */
function loadSandbox(): DcaSandboxState {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    const saved = raw ? (JSON.parse(raw) as { state?: Partial<DcaSandboxState>; manual?: DcaSandboxManual }) : null;
    if (saved?.state && typeof saved.state.usdcUsd === "number") {
      // The hand-added amounts go back first, so the first rail is built from the same wallet as before the reload.
      writeManual({ btc: saved.manual?.btc ?? null, eth: saved.manual?.eth ?? null });
      return { ...BASE, ...saved.state };
    }
  } catch {
    // Unreadable: start afresh.
  }
  const first = buildDcaWalkthroughFlow("usdc-funded", Date.now());
  writeManual(first.manual);
  replaceContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE, first.record);
  return first.state;
}

export function useDcaSandbox() {
  const [state, setState] = useState<DcaSandboxState>(loadSandbox);
  const amounts = useManualAmounts();
  const btc = amounts.btc ?? null;
  const eth = amounts.eth ?? null;
  const record = useContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE);
  // An occasional plan: Start New Investment on "Invest When You're Ready", or Discard Plan / Skip Remaining, for the next derivation.
  const occasionalRequest = useOccasionalRequest(DCA_WALKTHROUGH_SCOPE);

  // The rail, from the wallet as it is now and the sandbox's clock — the pipeline a connected wallet runs.
  const derived = useMemo(() => {
    const nowMs = Date.now() + state.clockOffsetMs;
    // The request carries the real clock; the sandbox's clock may be moved, so it is brought onto the sandbox's.
    const request = occasionalRequest ? { ...occasionalRequest, atMs: occasionalRequest.atMs + state.clockOffsetMs } : null;
    return { nowMs, data: deriveDcaSandbox(state, { btc, eth }, record, nowMs, request) };
  }, [state, btc, eth, record, occasionalRequest]);
  const { nowMs, data } = derived;

  // Keep what the rail answered with, as the app does for a wallet.
  const period = data.contributionPeriod;
  useEffect(() => {
    if (period?.changed && period.record) saveContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE, period.record);
  }, [period]);

  // A page reload continues from here.
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, manual: { btc, eth } })); } catch { /* storage refused: this visit only */ }
  }, [state, btc, eth]);

  // THE SOL PURCHASE LANDED (the review recorded it): a moment later the wallet read shows it — USDC down, SOL up.
  const pendingSpend = record?.pendingSwapSpend ?? null;
  useEffect(() => {
    if (pendingSpend == null || usdcRaw(state.usdcUsd) !== pendingSpend.walletUsdcRawBefore) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, usdcUsd: cents(s.usdcUsd - pendingSpend.usd), solUsd: s.solUsd + pendingSpend.usd })), 1200);
    return () => clearTimeout(timer);
  }, [pendingSpend, state.usdcUsd]);

  const rail: RailSuggestions = useMemo(
    () => ({ ...data, loading: false, dcaPeriodScope: DCA_WALKTHROUGH_SCOPE, swapQuoteFetcher: demoSwapQuoteFetcher }),
    [data],
  );

  const attempt = solSwapAwaitingConfirmation(record) ? record?.solSwapAttempt ?? null : null;
  const patch = (p: Partial<DcaSandboxState>) => setState((s) => ({ ...s, ...p }));
  return {
    state, manual: { btc, eth } as DcaSandboxManual, record, data, rail, nowMs, attempt,
    openFlow: (key: string) => {
      const flow = buildDcaWalkthroughFlow(key, Date.now());
      writeManual(flow.manual);
      replaceContributionPeriodRecord(DCA_WALKTHROUGH_SCOPE, flow.record);
      setState(flow.state);
    },
    setUsdc: (usd: number) => patch({ usdcUsd: Math.max(0, cents(usd)) }),
    toggleManual: (chain: "btc" | "eth") => {
      if (chain === "btc") { if (btc) clearManualAmount("btc"); else setManualAmount("btc", BTC_START); }
      else if (eth) clearManualAmount("eth"); else setManualAmount("eth", ETH_START);
    },
    scalePrices: (factor: number) => patch({ btcPriceUsd: Math.round(state.btcPriceUsd * factor), ethPriceUsd: Math.round(state.ethPriceUsd * factor) }),
    resetPrices: () => patch({ btcPriceUsd: BTC_PRICE_USD, ethPriceUsd: ETH_PRICE_USD }),
    setMonthly: (usd: number) => patch({ monthlyUsd: usd }),
    setFrequency: (frequency: string) => patch({ frequency }),
    setSwapOutcome: (swapOutcome: DcaSwapOutcome) => patch({ swapOutcome }),
    /** The SOL purchase leaves the wallet and is NOT confirmed — recorded exactly as the review records "sent". */
    sendSolUnconfirmed: () => recordSolSwapSent(DCA_WALKTHROUGH_SCOPE, usdcRaw(state.usdcUsd), undefined, nowMs),
    /** …and the next wallet read shows the USDC gone: it landed after all. */
    attemptLands: () => { if (attempt) patch({ usdcUsd: cents(state.usdcUsd - attempt.usd), solUsd: state.solUsd + attempt.usd }); },
    /** …or the confirmation window passes with the USDC still there: it did not land. */
    attemptNeverLands: () => patch({ clockOffsetMs: state.clockOffsetMs + SOL_SWAP_CONFIRM_WINDOW_MS + 5_000 }),
    advanceClock: (ms: number) => patch({ clockOffsetMs: state.clockOffsetMs + ms }),
    jumpToNextDue: () => { const due = period?.period?.nextDueAtMs; if (due != null) patch({ clockOffsetMs: due - Date.now() + 60_000 }); },
    clockToToday: () => patch({ clockOffsetMs: 0 }),
    /** "Close and reopen the app": what is in memory is forgotten; what was saved for this wallet is read back. */
    newSession: () => resetContributionPeriodRecords(),
  };
}
export type DcaSandbox = ReturnType<typeof useDcaSandbox>;

/* ------------------------------------------------------------------ *
 * The controls
 * ------------------------------------------------------------------ */

const usd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const day = (ms: number): string => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const HOW: Record<string, string> = { in_app_swap: "bought in the app", manual_entry: "updated by hand", usdc_arrived: "USDC arrived", usdc_held: "already in the wallet" };

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <nav className="swap-walkthrough__outcomes" aria-label={title}>
      <span className="swap-walkthrough__group">{title}</span>
      {children}
    </nav>
  );
}
function Chip({ label, onClick, current, disabled }: { label: string; onClick: () => void; current?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className={`swap-walkthrough__outcome${current ? " swap-walkthrough__outcome--current" : ""}`} aria-pressed={current || undefined} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
}

export function DcaSandboxPanel({ sandbox }: { sandbox: DcaSandbox }) {
  const { state, manual, record, data, nowMs, attempt } = sandbox;
  const flow = DCA_WALKTHROUGH_FLOWS.find((f) => f.key === state.flowKey) ?? null;
  const funding = data.dcaUsdcFunding;
  const progress = data.contributionPeriod?.progress ?? null;
  const groups = [...new Set(DCA_WALKTHROUGH_FLOWS.map((f) => f.group))];
  const solOpen = record?.legs.some((l) => l.targetId === "sol" && l.completedAtMs == null) === true;
  return (
    <div className="dca-walkthrough__panel">
      <section aria-label="Flows">
        <h2 className="dash-section__title">Start from a flow</h2>
        {groups.map((group) => (
          <Group key={group} title={group}>
            {DCA_WALKTHROUGH_FLOWS.filter((f) => f.group === group).map((f) => (
              <Chip key={f.key} label={f.label} current={f.key === state.flowKey} onClick={() => sandbox.openFlow(f.key)} />
            ))}
          </Group>
        ))}
        <p className="modal__intro">{flow ? <><strong>{flow.label}.</strong> {flow.note}</> : "Changed by hand since the last flow was opened."}</p>
      </section>

      <section aria-label="Change the wallet">
        <h2 className="dash-section__title">Then change anything</h2>
        <Group title="Wallet USDC">
          <span className="dca-walkthrough__value">{usd(state.usdcUsd)}</span>
          <Chip label="Receive $100" onClick={() => sandbox.setUsdc(state.usdcUsd + 100)} />
          <Chip label="Receive $500" onClick={() => sandbox.setUsdc(state.usdcUsd + 500)} />
          <Chip label="Send away $500" onClick={() => sandbox.setUsdc(state.usdcUsd - 500)} />
          <Chip label="Exactly the buffer ($3,000)" onClick={() => sandbox.setUsdc(3000)} />
        </Group>
        <Group title="Added by hand">
          <Chip label={manual.btc ? `BTC ${manual.btc} — remove` : "Add BTC"} current={manual.btc != null} onClick={() => sandbox.toggleManual("btc")} />
          <Chip label={manual.eth ? `ETH ${manual.eth} — remove` : "Add ETH"} current={manual.eth != null} onClick={() => sandbox.toggleManual("eth")} />
          <span className="dca-walkthrough__hint">Confirm a buy from the review (Record BTC Buy / Record ETH Buy) — Undo takes it back.</span>
        </Group>
        <Group title="Prices">
          <span className="dca-walkthrough__value">BTC {usd(state.btcPriceUsd)} · ETH {usd(state.ethPriceUsd)}</span>
          <Chip label="+50%" onClick={() => sandbox.scalePrices(1.5)} />
          <Chip label="−50%" onClick={() => sandbox.scalePrices(0.5)} />
          <Chip label="Reset" onClick={sandbox.resetPrices} />
        </Group>
        <Group title="Plan">
          {[500, 1000, 2000].map((n) => <Chip key={n} label={`${usd(n)} a month`} current={state.monthlyUsd === n} onClick={() => sandbox.setMonthly(n)} />)}
          {["weekly", "biweekly", "monthly", "quarterly", "occasional"].map((f) => <Chip key={f} label={f} current={state.frequency === f} onClick={() => sandbox.setFrequency(f)} />)}
        </Group>
        <Group title="Swap USDC for SOL will">
          <Chip label="Land" current={state.swapOutcome === "lands"} onClick={() => sandbox.setSwapOutcome("lands")} />
          <Chip label="Be declined in the wallet" current={state.swapOutcome === "declined"} onClick={() => sandbox.setSwapOutcome("declined")} />
          <Chip label="Fail to prepare" current={state.swapOutcome === "unavailable"} onClick={() => sandbox.setSwapOutcome("unavailable")} />
        </Group>
        <Group title="SOL swap pending">
          <Chip label="Send it, leave it unconfirmed" disabled={!solOpen || attempt != null} onClick={sandbox.sendSolUnconfirmed} />
          <Chip label="…it lands" disabled={attempt == null} onClick={sandbox.attemptLands} />
          <Chip label="…it never lands (3 min pass)" disabled={attempt == null} onClick={sandbox.attemptNeverLands} />
        </Group>
        <Group title="Clock">
          <span className="dca-walkthrough__value">{day(nowMs)} UTC</span>
          <Chip label="+1 day" onClick={() => sandbox.advanceClock(DAY_MS)} />
          <Chip label="+1 hour" onClick={() => sandbox.advanceClock(3_600_000)} />
          <Chip label="To the next contribution date" onClick={sandbox.jumpToNextDue} />
          <Chip label="Back to today" current={state.clockOffsetMs === 0} onClick={sandbox.clockToToday} />
        </Group>
        <Group title="Session">
          <Chip label="Close and reopen the app" onClick={sandbox.newSession} />
          <span className="dca-walkthrough__hint">Or reload this page: the progress is read back from this browser.</span>
        </Group>
      </section>

      <section aria-label="What the app holds">
        <h2 className="dash-section__title">What the app holds</h2>
        <dl className="dca-walkthrough__facts">
          <div><dt>Period</dt><dd>{record ? `${record.periodId} — ${record.status.replace("_", " ")}` : "none open"}</dd></div>
          <div><dt>Progress</dt><dd>{progress ? `${usd(progress.completedUsd)} invested · ${usd(progress.remainingUsd)} remaining · ${progress.percent}%` : "—"}</dd></div>
          <div><dt>USDC above the buffer</dt><dd>{funding ? `${usd(funding.availableEligibleUsd)} available · ${usd(funding.requiredUsd)} needed · ${usd(funding.shortfallUsd)} short` : "—"}</dd></div>
          <div><dt>Next contribution</dt><dd>{record == null ? "—" : record.frequency === "occasional" ? "No schedule — opens when USDC arrives or Start New Investment is pressed" : `${day(record.nextDueAtMs)} UTC — ${dcaCountdownText(record.nextDueAtMs, nowMs)}`}</dd></div>
          <div><dt>SOL swap</dt><dd>{attempt ? `sent ${usd(attempt.usd)}, not confirmed` : record?.pendingSwapSpend ? "landed — waiting for the wallet read" : "nothing in flight"}</dd></div>
          <div><dt>Feed order</dt><dd>{data.cards.map((c) => `${c.title}${c.is_top_pick ? " (Top Pick)" : ""}`).join(" → ") || "no suggestions"}</dd></div>
        </dl>
        {record && (
          <table className="dca-walkthrough__records">
            <caption>Execution record of each asset</caption>
            <thead><tr><th scope="col">Asset</th><th scope="col">Planned</th><th scope="col">Recorded</th><th scope="col">State</th></tr></thead>
            <tbody>
              {record.legs.map((l) => (
                <tr key={l.targetId}>
                  <th scope="row">{l.targetId.toUpperCase()}</th>
                  <td>{usd(l.usd)}</td>
                  <td>{l.executedUsd != null ? usd(l.executedUsd) : "—"}</td>
                  <td>{l.completedBy ? `done — ${HOW[l.completedBy] ?? l.completedBy}` : l.targetId === "sol" && attempt ? "being confirmed" : "to do"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
