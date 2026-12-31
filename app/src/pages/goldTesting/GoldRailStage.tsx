/**
 * GoldRailStage — the Dashboard as a wallet would see it with every gold switch on: the real body, the real suggestions panel
 * and the real reviews, for one pretend wallet and month (/testing/gold). Buying, selling, skipping, closing and coming back
 * all run the product's own code; only the outside world is pretend (goldEdges.ts).
 *
 * THE SWITCHES STAY OFF IN THE PRODUCT. The gold class, the purchase button and the sale suggestion are on only inside the
 * `with…` scopes, for the synchronous derivations below. While a real wallet is connected nothing is drawn: the body's own live
 * hooks run inside that scope and must never read it (the same rule as rwaTargetTestingFixtures.tsx).
 */
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import DashboardBody from "../../components/DashboardBody";
import RealWalletSuggestionsRail from "../../components/RealWalletSuggestionsRail";
import ToastHost, { type ToastData } from "../../components/ToastHost";
import { LendExecutionSeamContext } from "../../components/lend/lendExecutionSeam";
import { useLendWallet } from "../../components/lend/useLendWallet";
import { SwapExecutionSeamContext } from "../../components/swapExecution/swapExecutionSeam";
import { SWAP_CONFIRM_EXPIRED_TOAST } from "../../state/approvedCopy";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../../suggestions/demoMarketConditions";
import { DEMO_GOAL } from "../../suggestions/demoContributionScenario";
import type { ContributionPeriodRecord } from "../../suggestions/contributionSchedule";
import {
  goalKnownAt, replaceContributionPeriodRecord, saveDerivedContributionPeriodRecord, setContributionPeriodRemote,
  useContributionPeriodReady, useContributionPeriodRecord, useOccasionalRequest,
} from "../../suggestions/contributionPeriodStore";
import type { OccasionalRequest } from "../../suggestions/occasionalContribution";
import { simWait } from "../swapLiveSimulation";
import { forgetGoldTopUpsSent } from "../../suggestions/goldPurchaseSent";
import { clearGoldSaleSent, goldTopUpKey } from "../../suggestions/goldSaleSent";
import { GOLD_SALE_SUGGESTION_ID } from "../../suggestions/goldSaleSuggestion";
import { forgetRebalancesSent } from "../../suggestions/rebalanceSent";
import { noteSaleUsdc } from "../../suggestions/saleUsdc";
import { forgetWalletAsked } from "../../suggestions/sentSwaps";
import { forgetSolPurchasesSent } from "../../suggestions/solPurchaseSent";
import { withGoldPurchaseButton } from "../../suggestions/swapQuote/goldPurchaseSwapRule";
import { withGoldSaleSuggestion } from "../../suggestions/swapQuote/goldSaleSwapRule";
import type { MarketConditionsCacheState } from "../../suggestions/railTargetContext";
import { deriveRailSuggestions, type RailSuggestions } from "../../suggestions/useRailSuggestions";
import type { SavedGoal } from "../../types/goal";
import { buildLeftOutCleanupRail, withLeftOutCleanup, type LeftOutDisposition } from "../../tokenCleanup/leftOutCleanupRail";
import { withGoldClass } from "../../wallet/goldClass";
import { clearManualAmount, setManualAmount, useManualAmounts } from "../../wallet/manualAssetPositions";
import type { WalletPosition } from "../../wallet/walletPosition";
import { rwaGalleryPaxg, rwaGallerySol, rwaGalleryUsdc } from "../rwaTargetTestingScenarios";
import { sizeFromFixtureCost, type FixtureCost } from "../rwaSaleTestingScenarios";
import { buildGoldWorld, buildMonthServer, GOLD_TEST_PAXG_USD, GOLD_TEST_SOL_USD, type GoldEdges } from "./goldEdges";
import { moveGoldClock, onGoldClockMoved } from "./goldClock";

export interface GoldWallet {
  solUsd: number;
  usdcUsd: number;
  /** Whole tokens of PAXG ($3,600 each). */
  paxg?: number;
  paxgPriced?: boolean;
  /** Anything else held. */
  others?: WalletPosition[];
}

/** Medium, 5 Years, $1,000 a month, RWA on: target 4%, so $40 of a month goes to PAXG. */
export const GOLD_GOAL: SavedGoal = { ...DEMO_GOAL, rwa_opt_in: true };
/** The same user, RWA never switched on. */
export const NO_GOLD_GOAL: SavedGoal = DEMO_GOAL;

export function goldPositions(w: GoldWallet): WalletPosition[] {
  return [
    ...(w.solUsd > 0 ? [rwaGallerySol(w.solUsd)] : []),
    ...(w.usdcUsd > 0 ? [rwaGalleryUsdc(w.usdcUsd)] : []),
    ...(w.paxg ? rwaGalleryPaxg(w.paxg, w.paxgPriced !== false).map((p) => ({ ...p, withdrawalState: "fully_withdrawable", liquidValueUsd: p.valueUsd ?? null })) : []),
    ...(w.others ?? []),
  ];
}

const HAND_PRICES = { btc: 90_000, eth: 3_000 };
function handPositions(btc: string | undefined, eth: string | undefined): WalletPosition[] {
  const one = (symbol: "BTC" | "ETH", amount: string | undefined, price: number): WalletPosition[] => (amount && Number(amount) > 0
    ? [{ id: `manual-${symbol.toLowerCase()}`, source: "wallet", type: "token", symbol, name: symbol, amount, uiAmount: Number(amount), decimals: 8, priceUsd: price, valueUsd: Number(amount) * price, detection: "manual_entry" } as unknown as WalletPosition] : []);
  return [...one("BTC", btc, HAND_PRICES.btc), ...one("ETH", eth, HAND_PRICES.eth)];
}

export interface DeriveOptions {
  goal?: SavedGoal;
  btc?: string;
  eth?: string;
  buyingOn?: boolean;
  walletReadPartial?: boolean;
  /** The token check says "Can't sell" about PAXG. */
  goldSellBlocked?: boolean;
  /** Our quote server has refused the PAXG purchase on this visit (suggestions/goldPurchaseRefused.ts). */
  goldPurchaseRefused?: boolean;
  countedRwaUnvalued?: boolean;
  goalKnownAtMs?: number;
  occasionalRequest?: OccasionalRequest | null;
  /** "checking": the sale's quotes have not come back. */
  sale?: FixtureCost | "checking" | "off";
  marketMissing?: boolean;
  /** The market figures are in this state, with none to read ("loading", "failed"…). */
  marketState?: MarketConditionsCacheState;
  /** No goal has been saved yet. */
  noGoal?: boolean;
  recordPending?: boolean;
  /** The wallet was read, but no price came with it: nothing has a value, and the month is not asked about (useRailSuggestions). */
  pricesFailed?: boolean;
  /** When the wallet was read. Default: `nowMs`. */
  readAtMs?: number;
}
const withoutPrices = (all: WalletPosition[]): WalletPosition[] => all.map((p) => ({ ...p, priceUsd: undefined, valueUsd: undefined, liquidValueUsd: null }));
/** The real rail for a wallet and month, every gold switch on. Pure. */
export function deriveGoldRail(wallet: GoldWallet, record: ContributionPeriodRecord | null, nowMs: number, o: DeriveOptions = {}): Omit<RailSuggestions, "loading"> {
  const saleOn = o.sale !== "off";
  const run = (sizing?: Parameters<typeof deriveRailSuggestions>[0]["goldSaleSizing"]) => withGoldClass(true, () => withGoldPurchaseButton(o.buyingOn !== false, () => withGoldSaleSuggestion(saleOn, () => deriveRailSuggestions({
    positions: o.pricesFailed ? withoutPrices(goldPositions(wallet)) : goldPositions(wallet), pricedAsOf: o.pricesFailed ? undefined : o.readAtMs ?? nowMs, goal: o.noGoal ? undefined : o.goal ?? GOLD_GOAL, dataMode: "real_wallet", externalMeasurementPositions: handPositions(o.btc, o.eth),
    marketConditionsCacheInput: o.marketMissing || o.marketState ? null : buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: o.marketState ?? (o.marketMissing ? "missing" : DEMO_MARKET_CACHE_STATE), targetGeneratedAt: nowMs,
    ...(o.recordPending ? { contributionPeriodPending: true } : o.pricesFailed ? {} : { contributionSchedule: { nowMs, record, occasionalRequest: o.occasionalRequest ?? null } }),
    ...(o.walletReadPartial ? { walletReadPartial: true } : {}),
    ...(o.goldSellBlocked ? { goldSellBlocked: true } : {}),
    ...(o.goldPurchaseRefused ? { goldPurchaseRefused: true } : {}),
    ...(o.countedRwaUnvalued ? { countedRwaUnvalued: true } : {}),
    ...(o.goalKnownAtMs != null ? { goalKnownAtMs: o.goalKnownAtMs } : {}),
    ...(sizing ? { goldSaleSizing: sizing } : {}),
  }))));
  const first = run(saleOn ? { forKey: "", outcome: "checking" } : undefined);
  if (!saleOn || o.sale === "checking" || !first.goldSaleRequest) return first;
  return run(sizeFromFixtureCost(first.goldSaleRequest, (o.sale as FixtureCost | undefined) ?? RISING_COST).sizing);
}
/** Rises with size and passes 1% at about $5,333 (the cost of cases "Selling"). */
export const RISING_COST: FixtureCost = (usd) => 0.52 + (usd / 1000) * 0.09;

const monthStart = (ms: number, back = 0) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1); };
/** Last month, finished, its $40 of PAXG bought: the usual start of a buying case. With `addedUp`: no PAXG part yet, that much waits. */
export function lastMonth(nowMs: number, addedUp?: { beforeUsd: number; ownUsd: number }): ContributionPeriodRecord {
  const from = monthStart(nowMs, 1), to = monthStart(nowMs), done = from + 2 * 86_400_000;
  const bought = (targetId: "sol" | "paxg", usd: number) => ({ targetId, usd, completedAtMs: done, completedBy: "in_app_swap" as const, executedUsd: usd });
  return {
    schemaVersion: 1, status: "completed", periodId: `monthly:${new Date(from).toISOString().slice(0, 10)}`, frequency: "monthly", dueAtMs: from, nextDueAtMs: to, contributionUsd: 1000,
    legs: addedUp ? [bought("sol", 1000)] : [bought("sol", 960), bought("paxg", 40)],
    baseline: { walletUsdcRaw: "0", manualBtc: null, manualEth: null }, openedAtMs: done, goldPlan: { sharePct: 4, ...(addedUp ?? { beforeUsd: 0, ownUsd: 40 }) },
  };
}
/** The month as the app itself opens it for this wallet: the record to save. */
export function openedMonth(wallet: GoldWallet, before: ContributionPeriodRecord | null, nowMs: number, o: DeriveOptions = {}): ContributionPeriodRecord | null {
  return deriveGoldRail(wallet, before, nowMs, o).contributionPeriod?.record ?? before;
}

/** A button by its words, pressed as soon as it can be. Or: once `when` is on screen (for `afterMs`), press a button and / or do something. */
export type PressStep = string | { when: string; afterMs?: number; press?: string; run?: (c: GoldStageControls) => void };

export interface GoldStageSetup extends DeriveOptions {
  wallet: GoldWallet;
  /** The month as kept before this page opened. Built once, at the frame's own "now". Default: none. */
  record?: (nowMs: number) => ContributionPeriodRecord | null;
  edges?: GoldEdges;
  /** The month's PAXG purchase is known by its transaction ID: the blockchain is asked about it. true: no answer until `chainSays`. */
  followed?: true | "confirmed" | "failed";
  /** Refresh, pressed this many times, brings the missing prices back. Default 1. */
  refreshTries?: number;
  /** What the wallet holds the next time it is read: something was bought elsewhere meanwhile. */
  nextRead?: GoldWallet;
  /** The first swaps that land, this many, do not show until the wallet is read again (`readWallet`) or a later one lands. Default 0. */
  unreadLandings?: number;
  /** Which review opens by itself: the month's plan, the gold sale, or a card by its id. */
  open?: "plan" | "sale" | { cardId: string };
  /** Buttons pressed by the page itself, in order, each as soon as it can be: the words on the button (or its spoken name). */
  press?: PressStep[];
  /** Extra buttons under the case, for what the reviewer cannot do in the product. */
  pretend?: Array<{ label: string; run: (c: GoldStageControls) => void }>;
  /** Hide the Dashboard body (reviews and panel only). */
  railOnly?: boolean;
  /** The wallet read is still running. */
  loading?: boolean;
  /** The Dashboard's own cards are still loading too. The case must keep the BTC and ETH prices from arriving (dashboardCases.tsx). */
  bodyLoading?: boolean;
  /** The page opens scrolled to this Dashboard section, by its title. */
  scrollTo?: string;
  /** …and with the hover box of this bar open, by the start of its spoken text ("Current RWA"). */
  focusOn?: string;
  /** Another page body in place of the Dashboard's (GoldPortfolioStage.tsx). Called inside the gold scope: a plain function, no hooks. */
  body?: (at: { positions: WalletPosition[]; completeness: RailSuggestions["portfolioCompleteness"]; loading: boolean }) => ReactNode;
  /** Tokens the app does not count, and what its clean-up card offers for each (by mint). They are not in `wallet`. */
  leftOut?: { positions: WalletPosition[]; dispositions: ReadonlyMap<string, LeftOutDisposition> };
}
export interface GoldStageControls {
  setWallet: (change: (w: GoldWallet) => GoldWallet) => void;
  setGoal: (change: (g: SavedGoal) => SavedGoal) => void;
  setOptions: (o: Partial<DeriveOptions>) => void;
  /** Moves this frame's clock on and reads the wallet again. */
  wait: (ms: number) => void;
  readWallet: () => void;
  /** The blockchain's answer about the `followed` purchase. Heard within a few seconds. */
  chainSays: (answer: "confirmed" | "failed") => void;
}

/** One per case: two frames open at once (two tabs, the checker) would otherwise pass each other's month through the browser's storage. */
const SCOPE = `gold-testing:${typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("frame") ?? ""}`;
const FOLLOWED = "the-months-purchase";
const nameOf = (b: Element) => (b.getAttribute("aria-label") || b.textContent || "").trim();
const canPress = (b: HTMLButtonElement) => !b.disabled && b.getAttribute("aria-disabled") !== "true" && b.getAttribute("aria-busy") !== "true" && b.offsetParent !== null;

const textOnScreen = () => {
  const own = document.querySelector<HTMLElement>(".gold-testing__pretend")?.innerText ?? "";
  return own ? document.body.innerText.replace(own, "") : document.body.innerText;
};

/** Works through the case's steps one after another, each once it is there and enabled. A step that never comes stops the list. */
function useAutoPress(press: PressStep[] | undefined, controls: GoldStageControls): string | null {
  const say = (s: PressStep | undefined) => (s == null ? null : typeof s === "string" ? `This page presses “${s}” by itself. Wait a moment.` : `This page waits for “${s.when}” and goes on by itself. Wait a moment.`);
  const [doing, setDoing] = useState<string | null>(say(press?.[0]));
  const controlsRef = useRef(controls);
  controlsRef.current = controls;
  useEffect(() => {
    if (!press || press.length === 0) return;
    let i = 0, seenAt: number | null = null;
    const timer = setInterval(() => {
      const step = press[i], wanted = typeof step === "string" ? step : step.press;
      if (typeof step !== "string") {
        if (!textOnScreen().includes(step.when)) { seenAt = null; return; }
        seenAt ??= performance.now();
        if (performance.now() - seenAt < (step.afterMs ?? 0)) return;
      }
      if (wanted != null) {
        const found = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => canPress(b) && (nameOf(b) === wanted || b.textContent?.trim() === wanted)).pop();
        if (!found) return;
        found.click();
      }
      if (typeof step !== "string") step.run?.(controlsRef.current);
      i += 1;
      seenAt = null;
      setDoing(say(press[i]));
      if (i >= press.length) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [press]);
  return doing;
}

/** Puts an element in the middle of the frame. Not scrollIntoView: that also scrolls the page around the frame, and cuts the case off. */
export function scrollToMiddle(el: Element | null | undefined): void {
  if (!el) return;
  const box = el.getBoundingClientRect();
  window.scrollTo(0, window.scrollY + box.top - Math.max(0, (window.innerHeight - box.height) / 2));
}
/** Scrolls to a section of the Dashboard and opens a bar's hover box, once the page has been laid out. */
function useShowAt(scrollTo: string | undefined, focusOn: string | undefined): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      if (scrollTo) scrollToMiddle(document.querySelector(`section[aria-label="${scrollTo}"]`));
      if (focusOn) document.querySelector<HTMLElement>(`[tabindex="0"][aria-label^="${focusOn}"]`)?.focus({ preventScroll: true });
    }, 500);
    return () => clearTimeout(timer);
  }, [scrollTo, focusOn]);
}

/** The guard: nothing is drawn while a real wallet is connected. */
export default function GoldRailStage({ setup }: { setup: GoldStageSetup }) {
  const { sessionPublicKey } = useLendWallet(useContext(LendExecutionSeamContext));
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // This frame's month and hand-added coins, from nothing: what an earlier case left is dropped.
    let record = setup.record?.(Date.now()) ?? null;
    if (setup.followed && record?.goldSwapAttempt) record = { ...record, goldSwapAttempt: { ...record.goldSwapAttempt, txs: [{ signature: FOLLOWED, lastValidBlockHeight: 1 }] } };
    if (setup.btc) setManualAmount("btc", setup.btc); else clearManualAmount("btc");
    if (setup.eth) setManualAmount("eth", setup.eth); else clearManualAmount("eth");
    replaceContributionPeriodRecord(SCOPE, record);
    clearGoldSaleSent(SCOPE);
    clearGoldSaleSent(goldTopUpKey(SCOPE));
    forgetGoldTopUpsSent(SCOPE);
    // Main's own stores too (2026-12-29): a SOL purchase or a Rebalance still followed, or asked of the wallet, by an earlier visit.
    forgetSolPurchasesSent(SCOPE);
    forgetRebalancesSent(SCOPE);
    forgetWalletAsked(SCOPE);
    // …and the USDC of a PAXG sale an earlier case made (saleUsdc.ts).
    noteSaleUsdc(SCOPE, null);
    setContributionPeriodRemote(buildMonthServer(record, setup.edges?.monthServer));
    setReady(true);
  }, [setup]);
  if (sessionPublicKey) return <p className="testing-page__cell-label">Disconnect your wallet to see this case. It is drawn with the gold switches on and must never read a real wallet.</p>;
  return ready ? <Stage setup={setup} /> : null;
}

function Stage({ setup }: { setup: GoldStageSetup }) {
  const [wallet, setWallet] = useState(setup.wallet);
  const [goal, setGoal] = useState(setup.goal ?? GOLD_GOAL);
  const [options, setOptions] = useState<Partial<DeriveOptions>>({});
  const [readAtMs, setReadAtMs] = useState(() => Date.now());
  const [linkOpen, setLinkOpen] = useState(setup.edges?.link == null || setup.edges.link === "linked");
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const landed = useRef<Array<(w: GoldWallet) => GoldWallet>>([]), landings = useRef(0);
  const readWallet = () => { const changes = landed.current.splice(0); if (changes.length > 0) setWallet((w) => changes.reduce((x, c) => c(x), w)); setReadAtMs(Date.now()); };
  useEffect(() => onGoldClockMoved(readWallet), []);
  const amounts = useManualAmounts();
  const btc = amounts.btc ?? undefined, eth = amounts.eth ?? undefined;
  const record = useContributionPeriodRecord(SCOPE);
  const monthReady = useContributionPeriodReady(SCOPE);
  const occasionalRequest = useOccasionalRequest(SCOPE);

  // A swap that landed: the wallet changes, and the next read shows it a moment later.
  const world = useMemo(() => buildGoldWorld({ ...setup.edges, saleCostPct: (usd) => RISING_COST(usd) ?? 0.3, costPct: setup.edges?.costPct ?? (typeof setup.sale === "function" ? (usd) => (setup.sale as FixtureCost)(usd) ?? 0.3 : undefined) }, (terms) => {
    const usd = terms.inputAmountUsd ?? 0, got = terms.expectedOutputUsd ?? usd;
    const change = (w: GoldWallet, symbol: string, by: number): GoldWallet => symbol === "SOL" ? { ...w, solUsd: w.solUsd + by } : symbol === "USDC" ? { ...w, usdcUsd: Math.round((w.usdcUsd + by) * 100) / 100 } : symbol === "PAXG" ? { ...w, paxg: Math.max(0, Number(((w.paxg ?? 0) + by / GOLD_TEST_PAXG_USD).toFixed(6))) } : w;
    landed.current.push((w) => change(change(w, terms.inputSymbol, -usd), terms.outputSymbol, got));
    landings.current += 1;
    if (landings.current > (setup.unreadLandings ?? 0)) setTimeout(readWallet, 1_500);
  }), [setup]);
  const chainAnswer = useRef<"confirmed" | "failed" | null>(setup.followed === true ? null : setup.followed ?? null);
  const seam = useMemo(() => {
    const own = world.seam({ open: linkOpen, reopen: () => setLinkOpen(true) });
    const ask: typeof own.confirmationFetcher = async (signature, opts) => (await simWait(700), signature === FOLLOWED ? { ok: true, state: chainAnswer.current ?? "pending" } : own.confirmationFetcher(signature, opts));
    return { ...own, confirmationFetcher: ask };
  }, [world, linkOpen]);

  const data = useMemo(() => deriveGoldRail(wallet, record, Math.max(readAtMs, Date.now()), {
    ...setup, ...options, goal, btc, eth, occasionalRequest, recordPending: !monthReady || setup.recordPending,
    // A swapped card stays hidden until the next read, so here a read must keep its own time (RealWalletSuggestionsRail `acted`).
    ...(setup.unreadLandings ? { readAtMs } : {}),
    goalKnownAtMs: options.goalKnownAtMs ?? setup.goalKnownAtMs ?? goalKnownAt(goal),
  }), [wallet, record, readAtMs, setup, options, goal, btc, eth, occasionalRequest, monthReady]);
  // Keep what the rail answered with, as the app does (useRailSuggestions).
  const toKeep = data.contributionPeriod?.changed && data.contributionPeriod.record ? JSON.stringify(data.contributionPeriod.record) : null;
  useEffect(() => { if (toKeep) saveDerivedContributionPeriodRecord(SCOPE, JSON.parse(toKeep) as ContributionPeriodRecord, `${readAtMs}:${JSON.stringify(goal)}:${btc}:${eth}`); }, [toKeep, readAtMs, goal, btc, eth]);

  // "Refresh" in the review: the wallet is read again for a moment, and the prices are there or not.
  const [refreshing, setRefreshing] = useState(false);
  const tries = useRef(0);
  const refreshWallet = () => {
    setRefreshing(true);
    setTimeout(() => {
      tries.current += 1;
      if (tries.current >= (setup.refreshTries ?? 1)) { tries.current = 0; setOptions((p) => ({ ...p, pricesFailed: false })); }
      if (setup.nextRead) setWallet(setup.nextRead);
      readWallet();
      setRefreshing(false);
    }, 1_500);
  };
  const rail: RailSuggestions = useMemo(() => {
    const own = { ...data, loading: setup.loading === true || refreshing, dcaPeriodScope: SCOPE, goldSaleScope: SCOPE, goldTopUpScope: SCOPE, swapQuoteFetcher: world.quoteFetcher };
    return setup.leftOut ? withLeftOutCleanup(own, buildLeftOutCleanupRail({ leftOut: setup.leftOut.positions, dispositions: setup.leftOut.dispositions, solPriceUsd: GOLD_TEST_SOL_USD, generatedAt: new Date(readAtMs).toISOString() })) : own;
  }, [data, world, setup, readAtMs, refreshing]);
  const openId = setup.open === "sale" ? GOLD_SALE_SUGGESTION_ID : setup.open === "plan" ? Object.keys(data.dcaReviewById ?? {})[0] : setup.open?.cardId;
  // The body's own function, called inside the scope, so its arithmetic reads the gold class as on (rwaTargetTestingFixtures.tsx).
  const pageBody = setup.body;
  const body = setup.railOnly ? null : pageBody ? withGoldClass(true, () => pageBody({ positions: goldPositions(wallet), completeness: data.portfolioCompleteness, loading: setup.loading === true })) : <BodyInScope goal={setup.noGoal ? undefined : goal} loading={setup.bodyLoading} positions={options.pricesFailed ? withoutPrices(goldPositions(wallet)) : goldPositions(wallet)} pricedAsOf={options.pricesFailed ? undefined : readAtMs} targetSummary={rail.targetSummary} />;
  const controls: GoldStageControls = { setWallet, setGoal, setOptions: (o) => setOptions((p) => ({ ...p, ...o })), wait: moveGoldClock, readWallet, chainSays: (answer) => { chainAnswer.current = answer; } };
  useShowAt(setup.scrollTo, setup.focusOn);
  const waitingFor = useAutoPress(setup.press, controls);
  return (
    <SwapExecutionSeamContext.Provider value={seam}>
      {(setup.pretend || waitingFor) && (
        <div className="gold-testing__pretend" role="region" aria-label="Pretend">
          {setup.pretend?.map((p) => <button key={p.label} type="button" className="testing-page__filter" onClick={() => p.run(controls)}>{p.label}</button>)}
          {waitingFor && <span role="status">{waitingFor}</span>}
        </div>
      )}
      <div className="dashboard">
        <main className="dashboard__main">{body}</main>
        <RealWalletSuggestionsRail
          rail={rail}
          railLabel="Smith AI Suggestions"
          autoOpenId={openId}
          refreshWallet={refreshWallet}
          onNavigate={() => setToasts((t) => [...t, { id: Date.now(), message: "Test page: the Goal page opens here.", variant: "info" }])}
          onSwapQuoteGaveUp={() => setToasts((t) => [...t, { id: Date.now(), message: SWAP_CONFIRM_EXPIRED_TOAST, variant: "info" }])}
          onConnectWallet={() => setToasts((t) => [...t, { id: Date.now(), message: "Test page: the Connect Wallet dialog opens here.", variant: "info" }])}
        />
      </div>
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </SwapExecutionSeamContext.Provider>
  );
}

function BodyInScope({ goal, loading, positions, pricedAsOf, targetSummary }: { goal: SavedGoal | undefined; loading?: boolean; positions: WalletPosition[]; pricedAsOf: number | undefined; targetSummary: RailSuggestions["targetSummary"] }) {
  return <>{withGoldClass(true, () => withGoldSaleSuggestion(true, () => DashboardBody({ goal, demo: loading ? undefined : { positions, pricedAsOf: pricedAsOf as number, netContributionsUsd: 0, targetSummary } })))}</>;
}

export { GOLD_TEST_PAXG_USD, GOLD_TEST_SOL_USD };
