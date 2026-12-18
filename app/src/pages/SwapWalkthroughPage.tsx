/**
 * SwapWalkthroughPage — the swap confirm flow end to end, in the app rather than in a gallery.
 *
 * WHY THIS EXISTS. Every other review surface shows the confirm sheet as a picture: states
 * rendered from props, one per cell. That is the right way to compare copy and layout, and the
 * wrong way to answer "does this feel right to use". Three bugs found in one day were
 * interaction bugs — a dropped event, a blanking renewal, a footer that jumped — and none of
 * them were visible in a still.
 *
 * So this is the real thing: the real dashboard chrome, the real suggestion rail, the real
 * review modal, the real confirm sheet, fed by the real pipeline. Click the card and the whole
 * flow runs.
 *
 * WHY NOT DEMO MODE ITSELF. The canonical Demo portfolio produces a buffer/yield story and no
 * swap-capable suggestion at all, and its cards are pinned by fixtures. Changing it to show a
 * Rebalance would rewrite what every demo visitor sees — a product decision, not a review
 * convenience. This page takes the same engine and feeds it a crypto-heavy portfolio instead,
 * leaving Demo Mode untouched. If the flow should ship into Demo Mode later, that is one line
 * in DemoDashboardPage plus a changed portfolio.
 *
 * WHY DEMO MODE AT ALL. There is no wallet here, so the live path cannot run — and must not:
 * a review surface with a real submitter is one stray click from a real mainnet swap. In Demo
 * Mode the sheet opens, the terms are the demo quote's own, and Approve is visibly unavailable
 * with the reason. Nothing on this page can reach the execution endpoint.
 *
 * LIVE SIMULATION (`?sim=…`). Demo Mode shows each ending at rest; it cannot show the flow
 * MOVING, because it bypasses the plan hook, the wallet and the submitter. The simulation runs
 * the LIVE branch instead — same hook, state machine and sheet a connected wallet gets — with a
 * pretend wallet and a pretend server (see swapLiveSimulation.ts). It still cannot move money:
 * with the seam provided the real wallet adapter is not used at all.
 *
 * Gated behind the same build-time flag as /testing, so a public build never registers it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RealWalletSuggestionsRail from "../components/RealWalletSuggestionsRail";
import SuggestionReviewModal from "../components/SuggestionReviewModal";
import { BUFFER_MOVE_CARD_ID, BUFFER_MOVE_STATES, buildBufferMoveRail, bufferMoveWalkthroughSeam } from "./bufferMoveWalkthroughFixtures";
import ToastHost, { type ToastData } from "../components/ToastHost";
import { DcaSandboxPanel, useDcaSandbox } from "./dcaWalkthroughSandbox";
import { DcaClockOffsetContext } from "../components/DcaCountdown";
import { demoSwapQuoteFetcher } from "../suggestions/swapQuote/demoSwapQuote";
import { SWAP_USDC } from "../suggestions/swapQuote/swapActionContext";
import { END_TO_END_SCENARIOS, buildTrimWalkthroughRail, trimWalkthroughPositions, BONK_MINT, WIF_MINT, MOBY_MINT, PENGU_MINT, FARTCOIN_MINT } from "./endToEndTestingFixtures";
import type { TrimFlowPreset } from "../components/trim/TrimFlowSection";
import type { TrimResult } from "../suggestions/swapExecution/trimFlow";
import { DEMO_OUTCOMES, DEMO_SIGNATURE } from "../suggestions/swapExecution/demoOutcomes";
import { PORT_DEPLOYMENT_TITLE, PORT_YIELD_CAPTION, PORT_YIELD_TITLE, PROTOCOL_OPENED_TOAST, SWAP_CONFIRM_EXPIRED_TOAST } from "../state/approvedCopy";
import PortfolioStakedAssets from "../components/PortfolioStakedAssets";
import { stakeRowWalkthroughReview } from "./stakeWalkthroughFixtures";
import EarningAssetsCard from "../components/EarningAssetsCard";
import { SwapExecutionSeamContext } from "../components/swapExecution/swapExecutionSeam";
import { SwapFlowEventsContext, type SwapFlowEvent } from "../components/swapExecution/swapFlowEvents";
import {
  buildLiveSimulationSeam,
  noRouteQuoteFetcher,
  shortLivedFirstQuoteFetcher,
  slowedQuoteFetcher,
  trimSimQuoteFetcher,
  simWait,
  SIM_RECONNECT_DELAY_MS,
} from "./swapLiveSimulation";
import LendReviewModal from "../components/lend/LendReviewModal";
import PortfolioYieldStrategies from "../components/PortfolioYieldStrategies";
import { MeteoraWithdrawSeamContext } from "../components/meteora/meteoraWithdrawSeam";
import { METEORA_STATES, METEORA_WALKTHROUGH_ABOVE_BUFFER_RAW, METEORA_WALKTHROUGH_ROWS, METEORA_WALKTHROUGH_WALLET, meteoraWalkthroughSeam } from "./meteoraWalkthroughFixtures";
import { HubbleSeamContext } from "../components/hubble/hubbleSeam";
import { HUBBLE_STATES, HUBBLE_WALKTHROUGH_ROWS, hubbleWalkthroughSeam, hubbleWalkthroughWallet } from "./hubbleWalkthroughFixtures";
import { OrcaSeamContext } from "../components/orca/orcaSeam";
import { ORCA_STATES, ORCA_WALKTHROUGH_ABOVE_BUFFER_RAW, ORCA_WALKTHROUGH_ROWS, ORCA_WALKTHROUGH_WALLET, orcaWalkthroughSeam } from "./orcaWalkthroughFixtures";
import { LendExecutionSeamContext } from "../components/lend/lendExecutionSeam";
import { KAMINO_DEPOSIT_CARD_ID, LEND_STATES, WALKTHROUGH_KAMINO_ROW, buildKaminoCardWalkthroughRail, buildKaminoRebalanceWalkthroughRail, lendWalkthroughReview, lendWalkthroughSeam, walkthroughLendPlan } from "./lendWalkthroughFixtures";
import StakeReviewModal from "../components/stake/StakeReviewModal";
import { StakeExecutionSeamContext } from "../components/stake/stakeExecutionSeam";
import { STAKE_STATES, SANCTUM_GROUP, HUBBLE_EXIT_GROUP, ORCA_EXIT_GROUP, buildStakeWalkthroughRail, stakeWalkthroughReview, stakeWalkthroughSeam, walkthroughStakePlan } from "./stakeWalkthroughFixtures";
import { DEMO_LIVE_MARKET_FIGURES } from "../suggestions/marketData/demoMarketFigures";
import { LidoBackingOverrideContext } from "../components/lst/lidoBackingOverride";
import { STAKING_SUGGESTION_ID } from "../suggestions/stakingSuggestion";
import { REBALANCE_SUGGESTION_ID } from "../suggestions/rebalanceSuggestion";
import GlobalNav from "../components/GlobalNav";
import PageHeader from "../components/PageHeader";
import DashboardBody from "../components/DashboardBody";
import { dashboardState } from "../state/dashboardState";
import { portfolioState } from "../state/portfolioState";
import { DEMO_GOAL, DEMO_PRICED_AS_OF } from "../suggestions/demoContributionScenario";
import { demoWalletPositions, DEMO_NET_CONTRIBUTIONS_USD } from "../state/demoWalletPositions";
import LiquidAssetsCard from "../components/LiquidAssetsCard";
import { TokenCleanupSeamContext } from "../components/tokenCleanup/tokenCleanupSeam";
import { JupStakeSeamContext } from "../components/jupStake/jupStakeSeam";
import {
  JUP_STAKE_FLOW_STATES, JUP_STAKE_STATES, JUP_STAKE_WALKTHROUGH_NOW, jupStakeWalkthroughSeam, jupStakeWalkthroughState, jupStakeWalkthroughWalletJup,
  type JupStakeFlowWalkthroughState,
} from "./jupStakeWalkthroughFixtures";
import { CLEANUP_STATES, buildCleanupWalkthroughRail, cleanupWalkthroughQuoteFetcher, cleanupWalkthroughSeam } from "./cleanupWalkthroughFixtures";
import { DEMO_TOKEN_CHECK_LEFT_OUT } from "../suggestions/tokenCheck/demoTokenCheckPositions";
import { getLiquidPositions } from "../wallet/walletSummary";
import {
  SANCTUM_EXIT_CARD_ID, SANCTUM_STATES, SANCTUM_WALKTHROUGH_SOL_PRICE_USD, buildSanctumWalkthroughRail, sanctumWalkthroughQuoteFetcher, sanctumWalkthroughSeam,
  type SanctumWalkthroughState,
} from "./sanctumWalkthroughFixtures";

/** The live-simulation variants. Each runs the real (non-demo) flow against stand-ins. */
const SIMULATIONS = [
  { key: "swap", label: "Full swap", note: "The whole live flow: Review waits for the route, Swap waits in place for terms, Approve hands to a pretend wallet, and the swap lands." },
  { key: "expired-quote", label: "Aged quote", note: "The route comparison goes stale a moment after the review opens. Wait three seconds, then press Swap: it re-runs the comparison first, still spinning in place." },
  { key: "no-route", label: "No route", note: "No route meets the limits. The review says so in a banner under its title and offers Close and Check Again — no Swap, and no link out. Check Again spins in place and, here, finds nothing new." },
  { key: "route-returns", label: "Route returns", note: "No route when the review opens. Press Check Again: this time one is found, the banner goes, and the review shows the route with Cancel and Swap." },
  { key: "no-wallet", label: "After a refresh", note: "Signed in, but the wallet link is gone — what every page refresh leaves behind. Swap is a normal button: pressing it reopens the link, spinning in place, and carries on to the terms." },
  { key: "wallet-declined", label: "Reconnect declined", note: "Same start, but the wallet declines the first request. Swap is replaced by Reconnect Wallet; press it and the link opens, and Swap returns." },
  { key: "trim", label: "Trim: three tokens", note: "A Trim naming three tokens. Press Trim: the selector ticks the two that can be sold (WIF has one route only, and is offered like any other) and shows why MOBY cannot. Trim 2 Tokens runs them one at a time — terms, approval, result — and ends on a summary." },
  { key: "trim-fail", label: "Trim: one fails", note: "Same Trim, but WIF's swap cannot be prepared the first time. The run carries on, the summary says which token failed, and Try Again runs only that one." },
  { key: "trim-decline", label: "Trim: one declined", note: "Same Trim, but the wallet declines WIF's approval. BONK stays swapped; the summary says WIF was canceled, and — because that was the user's own choice — offers no Try Again." },
  { key: "trim-single", label: "Trim: one token", note: "A Trim naming a single token. No selector: Trim goes straight to that token's terms." },
  { key: "wallet-unknown", label: "No wallet known", note: "No wallet is known to reconnect to. Swap is replaced by Connect Wallet, which closes the review and opens the app's Connect Wallet dialog. A moment later a wallet is 'connected' and the same review reopens, now with Swap." },
] as const;
type SimulationKey = (typeof SIMULATIONS)[number]["key"];

/**
 * EVERY TRIM STATE, each opened directly (`?trim=…`).
 *
 * The simulations above show a Trim in motion; reaching its fifth screen means running four.
 * These open the same real review already AT a state — the selector, a token's terms, each
 * kind of summary — so all of them can be read side by side, one click each. The review opens
 * by itself. Everything is still the production components on the pretend wallet and server:
 * where a state has a button (Trim, Approve, Try Again), pressing it carries on for real.
 */
const SIG = DEMO_SIGNATURE;
const got = (receivedTokens: string | null): TrimResult => ({ status: "confirmed", receivedTokens, signature: SIG });
const failed = (failure: "plan_unavailable" | "declined" | "confirm_timeout" | "submit_failed", sent = false): TrimResult =>
  ({ status: "failed", failure, signature: sent ? SIG : null });
const TRIM_STATES: Array<{
  key: string;
  group: string;
  label: string;
  note: string;
  rail: "three" | "one" | "listed" | "frozen";
  /** Tokens whose sale is refused for price impact. Default: MOBY only. */
  blocked?: "all";
  preset?: TrimFlowPreset;
}> = [
  { key: "review", group: "Start", label: "Review", rail: "three", note: "The suggestion's review. The footer is Cancel and Trim; Trim spins in place while the routes are checked." },
  { key: "single", group: "Start", label: "One token", rail: "one", note: "A Trim naming a single token. There is no selector: Trim goes straight to that token's terms." },
  { key: "listed", group: "Start", label: "Verified meme coins", rail: "listed", note: "Two meme coins outside our approved list, verified and tagged meme by Jupiter, beside BONK. They are named and pictured by their listing." },

  { key: "select", group: "Choose tokens", label: "Selector", rail: "three", preset: { stage: "select" }, note: "Every token the Trim names. The two that can be sold are ticked; MOBY cannot, and says why. The button counts what is ticked." },
  { key: "select-listed", group: "Choose tokens", label: "Selector, verified meme coins", rail: "listed", preset: { stage: "select" }, note: "The same selector with verified meme coins from outside our list." },
  { key: "select-frozen", group: "Choose tokens", label: "A token that can't be moved", rail: "frozen", preset: { stage: "select" }, note: "FRZN is frozen in the wallet. It stays in the list, greyed, with the reason, so the total still adds up." },
  { key: "select-none", group: "Choose tokens", label: "Nothing can be sold", rail: "three", blocked: "all", preset: { stage: "select" }, note: "No token has a route inside our limits right now. Every row says why and the button stays greyed." },

  { key: "run-first", group: "Swapping", label: "Terms, 1 of 2", rail: "three", preset: { stage: "run", chosen: ["BONK", "WIF"] }, note: "The first token's terms, with the list of chosen tokens above. Approve hands it to the (pretend) wallet." },
  { key: "run-second", group: "Swapping", label: "Terms, 2 of 2", rail: "three", preset: { stage: "run", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16") } }, note: "BONK has landed and shows what arrived; WIF's terms are up." },

  { key: "done-all", group: "Summary", label: "Completed", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: got("799.44") } }, note: "Every chosen token was swapped. The total is the sum of what the chain says arrived." },
  { key: "done-unread", group: "Summary", label: "Completed, an amount unread", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: got(null) } }, note: "Both landed but one delivered amount could not be read: the summary says how many were swapped and gives no figure." },
  { key: "partly-failed", group: "Summary", label: "Partly: one failed", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: failed("plan_unavailable") } }, note: "WIF could not be prepared. BONK stays swapped; Try Again runs only WIF." },
  { key: "partly-declined", group: "Summary", label: "Partly: one declined", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: failed("declined") } }, note: "WIF was declined in the wallet. That was the user's choice, so there is no Try Again." },
  { key: "partly-stopped", group: "Summary", label: "Partly: stopped with Cancel", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: { status: "not_started" } } }, note: "Cancel was pressed after BONK landed. WIF was never started; no Try Again." },
  { key: "partly-reverted", group: "Summary", label: "Partly: one didn't go through", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: failed("submit_failed", true) } }, note: "WIF was sent and failed on-chain. It links to the transaction; Try Again runs it again." },
  { key: "partly-pending", group: "Summary", label: "Partly: one still pending", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: got("1199.16"), WIF: failed("confirm_timeout", true) } }, note: "WIF was sent and not confirmed in time. It may still land, so it is not called a failure and is not retried." },
  { key: "none-failed", group: "Summary", label: "Nothing: couldn't prepare", rail: "three", preset: { stage: "summary", chosen: ["BONK", "WIF"], results: { BONK: failed("plan_unavailable"), WIF: failed("plan_unavailable") } }, note: "Neither swap could be prepared. The banner says nothing moved; Try Again runs both." },
  { key: "none-declined", group: "Summary", label: "Nothing: declined", rail: "three", preset: { stage: "summary", chosen: ["WIF"], results: { WIF: failed("declined") } }, note: "The only chosen token was declined in the wallet. Banner, and Close alone." },
  { key: "none-pending", group: "Summary", label: "Nothing: still pending", rail: "three", preset: { stage: "summary", chosen: ["WIF"], results: { WIF: failed("confirm_timeout", true) } }, note: "The only swap was sent and not confirmed. The banner does NOT say nothing moved — it may yet land." },
];

/**
 * The crypto-heavy scenario the End-to-End tab already lists, reused rather than rebuilt.
 *
 * A second hand-written portfolio here would be a second thing to keep in step with the
 * pipeline — and the first attempt at one silently produced zero swap actions because it was
 * missing `uiAmount`, `decimals` and a mint, which looks identical to a broken derivation.
 * Taking the scenario itself means this page and that tab can never disagree about what the
 * engine does with this wallet.
 */
const CRYPTO_HEAVY = END_TO_END_SCENARIOS.find((s) => s.key === "e2e-crypto-heavy");

/**
 * ALL THE DCA FLOWS ON ONE PAGE (`?dca`): a pretend wallet to change by hand on the left, the real suggestions rail
 * built from it on the right (dcaWalkthroughSandbox). "Buy SOL" runs the live swap flow on this page's pretend wallet
 * and server — land, be declined, or fail to prepare, as chosen in the controls.
 */
function DcaFlowsWalkthrough() {
  const sandbox = useDcaSandbox();
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const outcome = sandbox.state.swapOutcome;
  // The pretend wallet and swap server. Each fault fires once, so trying again afterwards goes through.
  const seam = useMemo(
    () => buildLiveSimulationSeam({
      quoteFetcher: demoSwapQuoteFetcher,
      walletConnected: true,
      failPlanOnce: outcome === "unavailable" ? [SWAP_USDC.mint] : undefined,
      declineOnce: outcome === "declined" ? [SWAP_USDC.mint] : undefined,
    }),
    [outcome],
  );
  return (
    <div className="app-shell dca-walkthrough">
      <div className="swap-walkthrough__testbar" role="region" aria-label="Testing environment">
        <nav className="swap-walkthrough__outcomes" aria-label="Back">
          <span className="swap-walkthrough__group">Testing · DCA</span>
          <a href="?" className="swap-walkthrough__outcome">All states</a>
        </nav>
        <p className="modal__intro">
          <strong>Every DCA flow, on a pretend wallet.</strong> Open a flow, then keep going: change the wallet on the left, act in the
          suggestions on the right. The cards and reviews are the real ones, built by the real pipeline. Nothing is signed or sent anywhere.
        </p>
      </div>
      <div className="dca-walkthrough__body">
        <DcaSandboxPanel sandbox={sandbox} />
        <SwapExecutionSeamContext.Provider value={seam}>
          <DcaClockOffsetContext.Provider value={sandbox.state.clockOffsetMs}>
            <RealWalletSuggestionsRail
              rail={sandbox.rail}
              railLabel="Smith AI Suggestions"
              onSwapQuoteGaveUp={() => setToasts((t) => [...t, { id: Date.now(), message: SWAP_CONFIRM_EXPIRED_TOAST, variant: "info" }])}
            />
          </DcaClockOffsetContext.Provider>
        </SwapExecutionSeamContext.Provider>
      </div>
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}

/**
 * EVERY SANCTUM CONVERT / ADD STATE (`?sanctum=…`, 2026-12-15) — the Hubble group's way: the Portfolio's own rows (and,
 * for the exit card, the rail) on the PRETEND swap seam (sanctumWalkthroughFixtures): a pretend quote source, server,
 * wallet and chain. The LIVE branch (no `demo`, except the Demo Mode state): the seam is what keeps it away from a real
 * wallet and a real route. The amount screen or the exit card's review opens by itself.
 */
function SanctumWalkthrough({ state }: { state: SanctumWalkthroughState }) {
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const pushToast = (message: string) => setToasts((t) => [...t, { id: Date.now(), message, variant: "info" }]);
  const [log, setLog] = useState<string[]>([]);
  const [flowEvents, setFlowEvents] = useState<SwapFlowEvent[]>([]);
  const recordFlowEvent = useCallback((e: SwapFlowEvent) => setFlowEvents((prev) => [...prev, e]), []);
  const seam = useMemo(() => sanctumWalkthroughSeam(state), [state]);
  // The quotes the screens show, after a realistic round trip; the pretend server prices its plan from the same source.
  const quotes = useMemo(() => slowedQuoteFetcher(sanctumWalkthroughQuoteFetcher(state)), [state]);
  const exitRail = useMemo(() => (state.open === "exit" ? buildSanctumWalkthroughRail(state, quotes) : null), [state, quotes]);
  // The rail's other cards act on their own pretend seams — never a real wallet.
  const railStakeSeam = useMemo(() => stakeWalkthroughSeam(STAKE_STATES.find((x) => x.key === "card") ?? STAKE_STATES[0]), []);
  const railMeteoraSeam = useMemo(() => meteoraWalkthroughSeam(METEORA_STATES[0]), []);
  const railHubbleSeam = useMemo(() => hubbleWalkthroughSeam(HUBBLE_STATES.find((x) => x.key === "close") ?? HUBBLE_STATES[0]), []);
  // …and anything on the rail that withdraws from Orca does it on the pretend Orca seam — never a real wallet.
  const railOrcaSeam = useMemo(() => orcaWalkthroughSeam(ORCA_STATES.find((x) => x.key === "withdraw-max") ?? ORCA_STATES[0]), []);
  const s = dashboardState;
  return (
    <div className="app-shell">
      <div className="swap-walkthrough__testbar" role="region" aria-label="Testing environment">
        {[...new Set(SANCTUM_STATES.map((x) => x.group))].map((group) => (
          <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Sanctum states: ${group}`}>
            <span className="swap-walkthrough__group">Testing · {group}</span>
            {SANCTUM_STATES.filter((x) => x.group === group).map((x) => (
              <a key={x.key} href={`?sanctum=${x.key}`} className={`swap-walkthrough__outcome${x.key === state.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === state.key ? "page" : undefined}>{x.label}</a>
            ))}
          </nav>
        ))}
        <nav className="swap-walkthrough__outcomes" aria-label="Back"><a href="?" className="swap-walkthrough__outcome">All states</a></nav>
        <p className="modal__intro">
          <strong>{state.label}.</strong> {state.note} A pretend quote source, server, wallet and chain: nothing is signed or sent anywhere.
          {log.length > 0 && <>{" "}<em>Reported to the page — shown here only; the app shows no message for these:</em> {log.join(" → ")}.</>}
        </p>
      </div>
      <GlobalNav
        mode="connected"
        nav={s.global_nav}
        wallet={s.wallet}
        navLabel={s.accessibility.global_nav_label}
        walletPillLabel={s.accessibility.wallet_pill_label}
        askSmithAiLabel={s.global_nav.right_actions.ask_smith_ai.accessibility_label}
        askAvailable
        activePage="portfolio"
        onRefreshPortfolio={() => {}}
      />
      <SwapExecutionSeamContext.Provider value={seam}>
       {/* stSOL's review row (2026-12-18): the sample backing, or none when the state's read failed — never the live one. */}
       <LidoBackingOverrideContext.Provider value={state.lidoBacking === "unread" ? null : DEMO_LIVE_MARKET_FIGURES.lidoBacking ?? null}>
       <SwapFlowEventsContext.Provider value={recordFlowEvent}>
        <div className="dashboard">
          <main className="dashboard__main">
            <PageHeader header={portfolioState.page_header} />
            <section className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE}>
              <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>
              <PortfolioStakedAssets
                key={state.key}
                positions={state.rows}
                onManageOpen={() => pushToast(PROTOCOL_OPENED_TOAST)}
                onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
                onClosedAfterSend={() => setLog((l) => [...l, "the amount screen was closed after a swap was sent (the app re-reads the wallet here)"])}
                epochSeconds={DEMO_LIVE_MARKET_FIGURES.network?.epochSeconds ?? null}
                epochEndsInSeconds={DEMO_LIVE_MARKET_FIGURES.epochEndsInSeconds ?? null}
                walletSol={{ lamports: BigInt(state.walletSolLamports), priceUsd: SANCTUM_WALKTHROUGH_SOL_PRICE_USD }}
                lstQuoteFetcher={quotes}
                initialLstSwap={state.open !== "exit" ? state.open : null}
                demo={state.demo === true}
              />
            </section>
            <details className="walkthrough-events" open={flowEvents.length > 0}>
              <summary>Analytics events ({flowEvents.length}) — shown here only, sent nowhere</summary>
              <ol>
                {flowEvents.map((e, i) => {
                  const { name, ...props } = e;
                  return <li key={i}><code>{name}</code> {Object.keys(props).length > 0 ? <code>{JSON.stringify(props)}</code> : null}</li>;
                })}
              </ol>
            </details>
          </main>
          {exitRail && (
            <StakeExecutionSeamContext.Provider value={railStakeSeam}>
             <MeteoraWithdrawSeamContext.Provider value={railMeteoraSeam}>
             <HubbleSeamContext.Provider value={railHubbleSeam}>
             <OrcaSeamContext.Provider value={railOrcaSeam}>
              <RealWalletSuggestionsRail
                key={state.key}
                rail={exitRail}
                railLabel={s.accessibility.right_rail_label}
                autoOpenId={SANCTUM_EXIT_CARD_ID}
                onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
                {...(state.demo ? { demo: true } : {})}
              />
             </OrcaSeamContext.Provider>
             </HubbleSeamContext.Provider>
             </MeteoraWithdrawSeamContext.Provider>
            </StakeExecutionSeamContext.Provider>
          )}
        </div>
       </SwapFlowEventsContext.Provider>
       </LidoBackingOverrideContext.Provider>
      </SwapExecutionSeamContext.Provider>
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}

/** The staked-JUP walkthrough's links, by group: the row's states, its stake drawer (2026-12-18), then the dialogs and the endings (2026-12-17). */
const JUP_STAKE_WALKTHROUGH_GROUPS: Array<{ group: string; items: Array<{ key: string; label: string }> }> = [
  { group: "Staked JUP: the row", items: [...JUP_STAKE_STATES, ...JUP_STAKE_FLOW_STATES.filter((x) => x.group === "Staked JUP: the row")] },
  { group: "Staked JUP: the drawer", items: JUP_STAKE_FLOW_STATES.filter((x) => x.group === "Staked JUP: the drawer") },
  { group: "Staked JUP: the dialogs", items: JUP_STAKE_FLOW_STATES.filter((x) => x.group === "Staked JUP: the dialogs") },
  { group: "Staked JUP: endings", items: JUP_STAKE_FLOW_STATES.filter((x) => x.group === "Staked JUP: endings") },
];

/**
 * STAKED JUP (`?jupStake=<key>`, 2026-12-17): the Portfolio row of a wallet that already has some, in every state, and every
 * dialog and ending of its Add / Unstake / Cancel Unstaking / Withdraw — the real Staked Assets table on a Portfolio page,
 * for a made-up wallet, with the clock held still, on the PRETEND server and wallet (JupStakeSeamContext). Nothing here
 * reaches a real wallet or our server.
 */
function JupStakeWalkthrough({ state }: { state: JupStakeFlowWalkthroughState }) {
  const [toasts, setToasts] = useState<ToastData[]>([]);
  // One pretend seam for the life of the state (the component is keyed by it): it counts the plans it was asked for.
  const [seam] = useState(() => jupStakeWalkthroughSeam(state));
  // What the table tells its host — as the staked-SOL Portfolio states show it (2026-12-18).
  const [hostLog, setHostLog] = useState<string[]>([]);
  const s = dashboardState;
  return (
    <div className="app-shell">
      <div className="swap-walkthrough__testbar" role="region" aria-label="Testing environment">
        {JUP_STAKE_WALKTHROUGH_GROUPS.map(({ group, items }) => (
          <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Staked JUP states: ${group}`}>
            <span className="swap-walkthrough__group">Testing · {group}</span>
            {items.map((x) => (
              <a key={x.key} href={`?jupStake=${x.key}`} className={`swap-walkthrough__outcome${x.key === state.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === state.key ? "page" : undefined}>{x.label}</a>
            ))}
            {/* The way back sits in the open state's own group, as on the staked-SOL Portfolio states. */}
            {group === state.group && <a href="?" className="swap-walkthrough__outcome">All states</a>}
          </nav>
        ))}
        <p className="modal__intro">
          <strong>{state.label}.</strong> {state.note} A made-up wallet and a pretend server; sample prices.
          {hostLog.length > 0 && <>{" "}<em>Reported to the page — shown here only; the app shows no message for these:</em> {hostLog.join(" → ")}.</>}
        </p>
      </div>
      <GlobalNav
        mode="connected"
        nav={s.global_nav}
        wallet={s.wallet}
        navLabel={s.accessibility.global_nav_label}
        walletPillLabel={s.accessibility.wallet_pill_label}
        askSmithAiLabel={s.global_nav.right_actions.ask_smith_ai.accessibility_label}
        askAvailable
        activePage="portfolio"
        onRefreshPortfolio={() => {}}
      />
      <div className="dashboard">
        <main className="dashboard__main">
          <PageHeader header={portfolioState.page_header} />
          <section className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE}>
            <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>
            <JupStakeSeamContext.Provider value={seam}>
              <PortfolioStakedAssets
                positions={[state.row]}
                onManageOpen={() => setToasts((t) => [...t, { id: Date.now(), message: PROTOCOL_OPENED_TOAST, variant: "info" }])}
                onConnectWallet={() => setToasts((t) => [...t, { id: Date.now(), message: "The Connect Wallet dialog opens here.", variant: "info" }])}
                onClosedAfterSend={() => setHostLog((log) => [...log, "a dialog was closed after a transaction was sent (the app re-reads the wallet here)"])}
                epochSeconds={DEMO_LIVE_MARKET_FIGURES.network?.epochSeconds ?? null}
                epochEndsInSeconds={DEMO_LIVE_MARKET_FIGURES.epochEndsInSeconds ?? null}
                nowSeconds={JUP_STAKE_WALKTHROUGH_NOW}
                walletJup={jupStakeWalkthroughWalletJup(state)}
                initialJupStake={state.action}
                initialJupStakeDrawer={state.drawer === true}
                demo={state.demo === true}
              />
            </JupStakeSeamContext.Provider>
          </section>
        </main>
      </div>
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}

export default function SwapWalkthroughPage() {
  const [toasts, setToasts] = useState<ToastData[]>([]);
  // Chosen in the URL so a particular walkthrough can be linked to and returned to.
  const outcomeKey = typeof window === "undefined" ? "ready" : (new URLSearchParams(window.location.search).get("outcome") ?? "ready");
  const outcome = DEMO_OUTCOMES.find((o) => o.key === outcomeKey) ?? DEMO_OUTCOMES[0];
  // A swap ending picked in the URL opens the Rebalance review by itself (2026-12-15): press Swap to reach that ending.
  const outcomeChosen = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("outcome");
  const pushToast = (message: string, helper?: string) =>
    setToasts((t) => [...t, { id: Date.now(), message, helper, variant: "info" }]);

  // The simulation's analytics receiver: a list on the page. See the events panel under the rail.
  const [flowEvents, setFlowEvents] = useState<SwapFlowEvent[]>([]);
  const recordFlowEvent = useCallback((e: SwapFlowEvent) => setFlowEvents((prev) => [...prev, e]), []);

  // RECORDING VIEW (`&clean=1`): the same flows with none of this page's own text, test navigation or
  // debug lists on screen — only the suggestions rail and the review. For screen recordings.
  // DASHBOARD VIEW (`&dash=1`): the recording view INSIDE the connected dashboard's own chrome — the
  // real nav and the real four cards, drawn from the same sample wallet the rail was built from — so
  // a still of a flow has the dashboard behind it. Sample data throughout; the nav's buttons do nothing.
  const dash = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("dash");
  const clean = dash || (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("clean"));
  const simKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("sim");
  const simulation = SIMULATIONS.find((x) => x.key === simKey) ?? null;

  // A Trim state opened directly. It runs on the same live branch as a simulation.
  const trimKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("trim");
  const trimState = simulation == null ? TRIM_STATES.find((x) => x.key === trimKey) ?? null : null;
  // A Kamino deposit / withdraw state: its own modal over the page, on a seam of pretend edges.
  const lendKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("lend");
  const lendState = LEND_STATES.find((x) => x.key === lendKey) ?? null;
  // METEORA WITHDRAW (2026-12-11): every state, on a pretend server and wallet — never a real one.
  const meteoraKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("meteora");
  const meteoraState = METEORA_STATES.find((x) => x.key === meteoraKey) ?? null;
  const meteoraSeam = useMemo(() => (meteoraState ? meteoraWalkthroughSeam(meteoraState) : null), [meteoraState]);
  // The staking rail's Meteora exit card (2026-12-12) withdraws on the pretend Meteora seam too — never a real wallet.
  const railMeteoraSeam = useMemo(() => meteoraWalkthroughSeam(METEORA_STATES[0]), []);
  // HUBBLE (2026-12-15): Repay / Withdraw / Close, every state, on a pretend server and wallet — never a real one.
  const hubbleKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("hubble");
  const hubbleState = HUBBLE_STATES.find((x) => x.key === hubbleKey) ?? null;
  const hubbleSeam = useMemo(() => (hubbleState ? hubbleWalkthroughSeam(hubbleState) : null), [hubbleState]);
  const hubbleWallet = useMemo(() => (hubbleState ? hubbleWalkthroughWallet(hubbleState) : null), [hubbleState]);
  // The rail's Hubble exit card closes the loan on the pretend Hubble seam too — never a real wallet.
  const railHubbleSeam = useMemo(() => hubbleWalkthroughSeam(HUBBLE_STATES.find((x) => x.key === "close") ?? HUBBLE_STATES[0]), []);
  // …and anything on the rail that withdraws from Orca does it on the pretend Orca seam — never a real wallet.
  const railOrcaSeam = useMemo(() => orcaWalkthroughSeam(ORCA_STATES.find((x) => x.key === "withdraw-max") ?? ORCA_STATES[0]), []);
  // ORCA (2026-12-15): Withdraw / Add and the row itself, every state, on a pretend server and wallet — never a real one.
  const orcaKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("orca");
  const orcaState = ORCA_STATES.find((x) => x.key === orcaKey) ?? null;
  const orcaSeam = useMemo(() => (orcaState ? orcaWalkthroughSeam(orcaState) : null), [orcaState]);
  // The pretend wallet link of a lend state: reopened by the review's own button, kept here so that
  // opening it hands the review a new seam (one with a wallet) without losing the attempt count.
  const [lendLinked, setLendLinked] = useState(false);
  const lendLinkAttempts = useRef(0);
  const lendSeam = useMemo(
    () => (lendState ? lendWalkthroughSeam(lendState, { linked: lendLinked, attempts: lendLinkAttempts, onLinked: () => setLendLinked(true) }) : null),
    [lendState, lendLinked],
  );
  const lendPreset = useMemo(() => (lendState?.preset ? lendState.preset(walkthroughLendPlan(lendState.tx, Date.now())) : undefined), [lendState]);
  // The "Portfolio row" state starts on the table; its Withdraw button opens the review.
  const [lendOpen, setLendOpen] = useState(true);
  // A Rebalance-withdrawal state: the rail of a wallet whose USDC sits in Kamino, built by the real pipeline.
  const kaminoRail = useMemo(
    () => (lendState?.card ? buildKaminoCardWalkthroughRail(lendState.card, Date.now()) : lendState?.rail ? buildKaminoRebalanceWalkthroughRail() : null),
    [lendState],
  );
  // A card state opens the deposit card's review — when the pipeline produced the card at all.
  const kaminoCardInRail = kaminoRail?.cards.some((c) => c.id === KAMINO_DEPOSIT_CARD_ID) === true;
  // What the modal reports to the page behind it. The app shows NOTHING at these moments — it hides
  // the card and re-reads the wallet when the modal closes — so here they are a note, never a toast.
  const [lendHostLog, setLendHostLog] = useState<string[]>([]);

  // A native-staking state (stake / unstake / withdraw): its own modal over the page, on a seam of pretend edges.
  const stakeKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("stake");
  const stakeState = STAKE_STATES.find((x) => x.key === stakeKey) ?? null;
  const [stakeLinked, setStakeLinked] = useState(false);
  const stakeLinkAttempts = useRef(0);
  const stakeSeam = useMemo(
    () => (stakeState ? stakeWalkthroughSeam(stakeState, { linked: stakeLinked, attempts: stakeLinkAttempts, onLinked: () => setStakeLinked(true) }) : null),
    [stakeState, stakeLinked],
  );
  const stakePreset = useMemo(() => (stakeState?.preset ? stakeState.preset(walkthroughStakePlan(stakeState.tx, Date.now())) : undefined), [stakeState]);
  const stakeReview = useMemo(() => (stakeState ? stakeWalkthroughReview(stakeState) : null), [stakeState]);
  // A "from the card" state: the rail of a wallet with idle SOL, built by the real pipeline.
  const stakeRail = useMemo(() => {
    if (!stakeState?.rail) return null;
    const built = buildStakeWalkthroughRail(stakeState.market, stakeState.extraPositions, stakeState.orcaExitCardEnabled === true ? { orcaExitCardEnabled: true } : undefined);
    // The stSOL exit states (2026-12-18): pretend quotes at stSOL's market, not the live server's.
    return stakeState.quotes ? { ...built, swapQuoteFetcher: stakeState.quotes } : built;
  }, [stakeState]);
  const stakeCardInRail = stakeRail?.cards.some((c) => c.id === STAKING_SUGGESTION_ID) === true;
  // (A Portfolio state used to scroll its tables into view below the long list of states. It is now a
  // Portfolio page of its own — see the branch before the gallery's return — so nothing needs scrolling.)
  // A state whose whole point is that NO card is shown opens no review, and its explanation sits below
  // the long list of states — so the page looked as if nothing had happened. Bring the note (and the
  // rail under it) into view instead.
  useEffect(() => {
    const noCard = (stakeState?.rail != null && stakeState.rail !== false && !stakeCardInRail) || (lendState?.card != null && !kaminoCardInRail);
    if (noCard) document.getElementById("walkthrough-note")?.scrollIntoView({ block: "start" });
  }, [stakeState, lendState, stakeCardInRail, kaminoCardInRail]);
  const [stakeOpen, setStakeOpen] = useState(true);
  const [stakeHostLog, setStakeHostLog] = useState<string[]>([]);

  // THE SAFETY BUFFER MOVE (2026-12-17): the card and every step, on a pretend server and wallet — never a real one.
  const bufferMoveKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("bufferMove");
  const bufferMoveState = BUFFER_MOVE_STATES.find((x) => x.key === bufferMoveKey) ?? null;
  const bufferMoveRail = useMemo(
    () => (bufferMoveState ? buildBufferMoveRail(bufferMoveState.wallet ?? { walletUsd: 400, vaultUsd: 5000 }, Date.now()) : null),
    [bufferMoveState],
  );
  const bufferMoveSeam = useMemo(() => (bufferMoveState ? bufferMoveWalkthroughSeam(bufferMoveState) : null), [bufferMoveState]);
  const bufferMovePreset = useMemo(() => bufferMoveState?.preset?.(Date.now()), [bufferMoveState]);
  const [bufferMoveOpen, setBufferMoveOpen] = useState(true);
  const [bufferMoveHostLog, setBufferMoveHostLog] = useState<string[]>([]);

  // The scenario already carries the offline demo fetcher; the live client is never used here.
  const isTrimSim = trimState != null || (simulation != null && simulation.key.startsWith("trim"));
  const trimRailKind = trimState?.rail ?? (simulation?.key === "trim-single" ? "one" : "three");
  const baseRail = useMemo(
    () => (isTrimSim ? buildTrimWalkthroughRail(trimRailKind) : CRYPTO_HEAVY?.rail ?? null),
    [isTrimSim, trimRailKind],
  );
  // The offline quote source: the scenario's own, or — for a Trim — pretend quotes per token.
  const blockAll = trimState?.blocked === "all";
  const innerFetcher = useMemo(
    () => (isTrimSim
      ? trimSimQuoteFetcher({ singleRoute: [WIF_MINT], blocked: blockAll ? [BONK_MINT, WIF_MINT, MOBY_MINT, PENGU_MINT, FARTCOIN_MINT] : [MOBY_MINT] })
      : baseRail?.swapQuoteFetcher),
    [isTrimSim, baseRail, blockAll],
  );
  // In a simulation the same offline quotes arrive after a realistic delay, shaped per variant.
  // A Trim state is opened to be LOOKED at, so its quotes are not slowed.
  const simParts = useMemo(() => {
    const inner = innerFetcher;
    if (baseRail == null || inner == null) return null;
    if (trimState != null) return { rail: { ...baseRail, swapQuoteFetcher: inner } };
    if (simulation == null) return null;
    const variant: SimulationKey = simulation.key;
    const shaped =
      variant === "expired-quote" ? shortLivedFirstQuoteFetcher(inner)
        : variant === "no-route" ? noRouteQuoteFetcher(inner)
          : variant === "route-returns" ? noRouteQuoteFetcher(inner, 2)
            : inner;
    return { rail: { ...baseRail, swapQuoteFetcher: slowedQuoteFetcher(shaped) } };
  }, [baseRail, simulation, trimState, innerFetcher]);
  // The Trim card of this rail — the one a Trim state opens by itself.
  const trimCardId = useMemo(() => {
    const entry = Object.entries(baseRail?.swapActionById ?? {}).find(([, a]) => a.status === "ready" && a.legs[0]?.suggestionCategory === "trim");
    return entry?.[0];
  }, [baseRail]);
  const rail = simParts?.rail ?? baseRail;

  // The pretend wallet link. It starts closed in the wallet variants and is opened by the
  // flow's own reconnect — kept apart from the rail above so that opening it does not rebuild
  // the suggestions under an open review.
  const startsUnlinked = simulation?.key === "no-wallet" || simulation?.key === "wallet-declined" || simulation?.key === "wallet-unknown";
  const [walletLinked, setWalletLinked] = useState(false);
  const reconnectAttempts = useRef(0);
  const seam = useMemo(() => {
    const inner = innerFetcher;
    if ((simulation == null && trimState == null) || inner == null) return null;
    const variant: SimulationKey | null = simulation?.key ?? null;
    return buildLiveSimulationSeam({
      failPlanOnce: variant === "trim-fail" ? [WIF_MINT] : undefined,
      declineOnce: variant === "trim-decline" ? [WIF_MINT] : undefined,
      // The plan's terms come from the UNSHAPED quotes: a simulated plan service always answers.
      quoteFetcher: inner,
      walletConnected: !startsUnlinked || walletLinked,
      reconnect: variant === "wallet-unknown" ? undefined : async () => {
        await simWait(SIM_RECONNECT_DELAY_MS);
        reconnectAttempts.current += 1;
        // The first request is declined in this variant; the retry goes through.
        if (variant === "wallet-declined" && reconnectAttempts.current === 1) return false;
        setWalletLinked(true);
        return true;
      },
    });
  }, [innerFetcher, simulation, trimState, startsUnlinked, walletLinked]);

  // TRIM / BURN OF UNCOUNTED TOKENS (`?cleanup=…`): the live flow on a pretend wallet, server and chain. The sales
  // run on the swap walkthrough's pretend swap server; the burn / close step on its own seam.
  const cleanupKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("cleanup");
  const cleanupState = CLEANUP_STATES.find((x) => x.key === cleanupKey) ?? null;
  const cleanupSeam = useMemo(() => (cleanupState ? cleanupWalkthroughSeam(cleanupState) : null), [cleanupState]);
  const cleanupSwapSeam = useMemo(
    () => (cleanupState ? buildLiveSimulationSeam({ quoteFetcher: cleanupWalkthroughQuoteFetcher, walletConnected: true }) : null),
    [cleanupState],
  );
  const cleanupRail = useMemo(() => (cleanupState?.card ? buildCleanupWalkthroughRail(cleanupState.card) : null), [cleanupState]);
  // Every Trim now ends with Close Accounts: the Trim states and simulations close on the same pretend server.
  const trimCloseSeam = useMemo(() => cleanupWalkthroughSeam({ key: "trim-close", group: "", label: "", note: "", view: "card" }), []);

  // What the flow WOULD send to analytics, in order. Nothing leaves the page: the walkthrough has no
  // analytics, so this list is the only receiver. It is here so the events can be read — and their
  // contents checked — alongside the screens. Hidden in the recording view.
  const eventsPanel = clean ? null : (
    <details className="walkthrough-events" open={flowEvents.length > 0}>
      <summary>Analytics events ({flowEvents.length}) — shown here only, sent nowhere</summary>
      <ol>
        {flowEvents.map((e, i) => {
          const { name, ...props } = e;
          return <li key={i}><code>{name}</code> {Object.keys(props).length > 0 ? <code>{JSON.stringify(props)}</code> : null}</li>;
        })}
      </ol>
    </details>
  );

  // A Trim / Burn state of uncounted tokens: the Portfolio's chrome, its Liquid Assets table (each uncounted token's
  // drawer has Trim or Burn) and, for a card state, the Smith AI rail with that card's review opened by itself.
  if (cleanupState && cleanupSeam && cleanupSwapSeam) {
    const s = dashboardState;
    return (
      <div className="app-shell">
        <div className="swap-walkthrough__testbar" role="region" aria-label="Testing environment">
          {[...new Set(CLEANUP_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Uncounted tokens: ${group}`}>
              <span className="swap-walkthrough__group">Testing · {group}</span>
              {CLEANUP_STATES.filter((x) => x.group === group).map((x) => (
                <a key={x.key} href={`?cleanup=${x.key}`} className={`swap-walkthrough__outcome${x.key === cleanupState.key ? " swap-walkthrough__outcome--current" : ""}`} aria-current={x.key === cleanupState.key ? "page" : undefined}>
                  {x.label}
                </a>
              ))}
            </nav>
          ))}
          <nav className="swap-walkthrough__outcomes" aria-label="Back"><a href="?" className="swap-walkthrough__outcome">All states</a></nav>
          <p className="modal__intro"><strong>{cleanupState.label}.</strong> {cleanupState.note} The pretend wallet never signs and nothing is sent anywhere.</p>
        </div>
        <GlobalNav
          mode="connected"
          nav={s.global_nav}
          wallet={s.wallet}
          navLabel={s.accessibility.global_nav_label}
          walletPillLabel={s.accessibility.wallet_pill_label}
          askSmithAiLabel={s.global_nav.right_actions.ask_smith_ai.accessibility_label}
          askAvailable
          activePage="portfolio"
          onRefreshPortfolio={() => {}}
        />
        <SwapExecutionSeamContext.Provider value={cleanupSwapSeam}>
          <TokenCleanupSeamContext.Provider value={cleanupSeam}>
            <div className="dashboard">
              <main className="dashboard__main">
                <PageHeader header={portfolioState.page_header} />
                <section className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE}>
                  <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>
                  <LiquidAssetsCard positions={getLiquidPositions(demoWalletPositions)} leftOut={[...DEMO_TOKEN_CHECK_LEFT_OUT]} tokenCheckDemo cleanupOnSeam />
                </section>
              </main>
              {cleanupRail && (
                <RealWalletSuggestionsRail key={cleanupState.key} rail={cleanupRail.rail} railLabel="Smith AI Suggestions" autoOpenId={cleanupRail.openId} />
              )}
            </div>
          </TokenCleanupSeamContext.Provider>
        </SwapExecutionSeamContext.Provider>
      </div>
    );
  }

  // Every Sanctum Convert / Add state — its own component, on the pretend swap seam (2026-12-15).
  const sanctumKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("sanctum");
  const sanctumState = SANCTUM_STATES.find((x) => x.key === sanctumKey) ?? null;
  if (sanctumState) return <SanctumWalkthrough key={sanctumState.key} state={sanctumState} />;

  // Every state of the staked-JUP row — its own component (2026-12-17).
  const jupStakeKey = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("jupStake");
  const jupStakeState = jupStakeWalkthroughState(jupStakeKey);
  if (jupStakeState) return <JupStakeWalkthrough key={jupStakeState.key} state={jupStakeState} />;

  // Every DCA flow on one page — its own component, with its own pretend wallet and clock.
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("dca")) return <DcaFlowsWalkthrough />;

  if (rail == null) {
    return <p className="modal__intro">The e2e-crypto-heavy scenario is missing — it was renamed or removed.</p>;
  }
  const swapActions = Object.keys(rail.swapActionById ?? {}).length;

  if (dash && simParts && seam) {
    const s = dashboardState;
    return (
      <div className="app-shell">
        <GlobalNav
          mode="connected"
          nav={s.global_nav}
          wallet={s.wallet}
          navLabel={s.accessibility.global_nav_label}
          walletPillLabel={s.accessibility.wallet_pill_label}
          askSmithAiLabel={s.global_nav.right_actions.ask_smith_ai.accessibility_label}
          askAvailable
          activePage="dashboard"
          onRefreshPortfolio={() => {}}
        />
        <div className="dashboard">
          <main className="dashboard__main">
            <PageHeader header={{ ...s.page_header, description: undefined }} />
            <DashboardBody
              goal={DEMO_GOAL}
              demo={{
                positions: isTrimSim ? trimWalkthroughPositions(trimRailKind) : demoWalletPositions,
                pricedAsOf: DEMO_PRICED_AS_OF,
                // Below the sample wallet's value, so the still does not read as a loss.
                netContributionsUsd: isTrimSim ? 14_000 : DEMO_NET_CONTRIBUTIONS_USD,
                targetSummary: simParts.rail.targetSummary,
              }}
            />
          </main>
          <SwapExecutionSeamContext.Provider value={seam}>
           <TokenCleanupSeamContext.Provider value={trimCloseSeam}>
            <RealWalletSuggestionsRail
              rail={simParts.rail}
              railLabel={s.accessibility.right_rail_label}
              autoOpenId={trimState != null ? trimCardId : undefined}
              trimPreset={trimState?.preset}
              onSwapQuoteGaveUp={() => pushToast(SWAP_CONFIRM_EXPIRED_TOAST)}
            />
           </TokenCleanupSeamContext.Provider>
          </SwapExecutionSeamContext.Provider>
        </div>
        <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      </div>
    );
  }

  // PORTFOLIO ROWS are shown on a Portfolio PAGE — the app's own shell, navigation, page header and
  // two-column layout — because full-width tables on the gallery page looked nothing like the product
  // (Ashot, 2026-12-01). Still the testing environment: a testing bar on top keeps this group's states,
  // the note and the way back, and the tables run on the stake seam (pretend server, pretend wallet).
  if (stakeState?.portfolio && stakeSeam) {
    const s = dashboardState;
    return (
      <div className="app-shell">
        <div className="swap-walkthrough__testbar" role="region" aria-label="Testing environment">
          <nav className="swap-walkthrough__outcomes" aria-label={`Staking states: ${stakeState.group}`}>
            <span className="swap-walkthrough__group">Testing · {stakeState.group}</span>
            {STAKE_STATES.filter((x) => x.group === stakeState.group).map((x) => (
              <a
                key={x.key}
                href={`?stake=${x.key}`}
                className={`swap-walkthrough__outcome${x.key === stakeState.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === stakeState.key ? "page" : undefined}
              >
                {x.label}
              </a>
            ))}
            <a href="?" className="swap-walkthrough__outcome">All states</a>
          </nav>
          <p className="modal__intro">
            <strong>{stakeState.label}.</strong> {stakeState.note}
            {stakeHostLog.length > 0 && <>{" "}<em>Reported to the page — shown here only; the app shows no message for these:</em> {stakeHostLog.join(" → ")}.</>}
          </p>
        </div>
        <GlobalNav
          mode="connected"
          nav={s.global_nav}
          wallet={s.wallet}
          navLabel={s.accessibility.global_nav_label}
          walletPillLabel={s.accessibility.wallet_pill_label}
          askSmithAiLabel={s.global_nav.right_actions.ask_smith_ai.accessibility_label}
          askAvailable
          activePage="portfolio"
          onRefreshPortfolio={() => {}}
        />
        <div className="dashboard">
          <main className="dashboard__main">
            <PageHeader header={portfolioState.page_header} />
            {/* The Portfolio's own tables. The staked one is the component the Portfolio itself renders, on
                the stake seam: its Unstake / Withdraw run the real flow against the pretend server and wallet. */}
            <StakeExecutionSeamContext.Provider value={stakeSeam}>
             <SwapFlowEventsContext.Provider value={recordFlowEvent}>
              <section id="walkthrough-portfolio" className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE}>
                <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>
                <PortfolioStakedAssets
                  positions={stakeState.portfolio.staked}
                  onManageOpen={() => pushToast(PROTOCOL_OPENED_TOAST)}
                  onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
                  onClosedAfterSend={() => setStakeHostLog((log) => [...log, "a review was closed after a transaction was sent (the app re-reads the wallet here)"])}
                  // The walkthrough has no server: the epoch length comes from the sample figures.
                  epochSeconds={DEMO_LIVE_MARKET_FIGURES.network?.epochSeconds ?? null}
                  epochEndsInSeconds={DEMO_LIVE_MARKET_FIGURES.epochEndsInSeconds ?? null}
                  initialStakeListId={stakeState.portfolio.openStakeList ?? null}
                  initialLstDrawerId={stakeState.portfolio.openLstDrawer ?? null}
                  // With the wallet's SOL, the Jupiter row offers Stake More (2026-12-05).
                  {...(stakeState.portfolio.walletSolLamports != null ? { walletSol: { lamports: BigInt(stakeState.portfolio.walletSolLamports), priceUsd: 150 } } : {})}
                  initialReview={stakeRowWalkthroughReview(stakeState)}
                  // LST Add / Convert here run in Demo Mode: this page provides no pretend swap wallet for these states.
                  demo
                />
                <EarningAssetsCard
                  title={PORT_YIELD_TITLE}
                  caption={PORT_YIELD_CAPTION}
                  valueHeader="Value"
                  positions={stakeState.portfolio.yieldRows}
                  onManageOpen={() => pushToast(PROTOCOL_OPENED_TOAST)}
                />
              </section>
             </SwapFlowEventsContext.Provider>
            </StakeExecutionSeamContext.Provider>
            {eventsPanel}
          </main>
          <RealWalletSuggestionsRail
            rail={rail}
            railLabel={s.accessibility.right_rail_label}
            demo
            demoOutcome={outcome.outcome}
            onSwapQuoteGaveUp={() => pushToast(SWAP_CONFIRM_EXPIRED_TOAST)}
          />
        </div>
        <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      </div>
    );
  }

  return (
    <div className="dashboard-page">
      <main className="dashboard-page__main">
        {!clean && <header className="dashboard-page__header">
          <h1 className="dashboard-page__title">Swap flow walkthrough</h1>
          <p className="modal__intro">
            The real rail, review modal and confirm sheet, fed by the real pipeline on a
            crypto-heavy sample portfolio. Open the <strong>Rebalance</strong> suggestion on the
            right, read the route comparison, then press <strong>Swap</strong> to reach the
            confirm step. Approve is unavailable because there is no wallet — hover it for the
            reason. Nothing here can reach the execution endpoint.
          </p>
          {/* Every Sanctum-list / liquid staking token case in one place, for testing (2026-12-15). */}
          <p className="modal__intro">
            <strong>Sanctum &amp; liquid staking tokens — every case in one place.</strong> Each opens directly; nothing is sent.
            The first group runs in Demo Mode; <strong>Sanctum: Convert / Add</strong> and <strong>Sanctum: endings</strong> run
            the live flow on a pretend wallet and server (Approve works and lands nowhere). Also changed in this round: the Vetting page (Trust → Vetting: groups, sorting, search),
            the Support search field, and the <a href="/testing?tab=routes">route comparison states</a> (Est. total cost,
            the no-route banner, a failed swap among several).
          </p>
          <nav className="swap-walkthrough__outcomes" aria-label={`Staking states: ${SANCTUM_GROUP}`}>
            <span className="swap-walkthrough__group">{SANCTUM_GROUP}</span>
            {STAKE_STATES.filter((x) => x.group === SANCTUM_GROUP).map((x) => (
              <a
                key={x.key}
                href={`?stake=${x.key}`}
                className={`swap-walkthrough__outcome${x.key === stakeState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === stakeState?.key ? "page" : undefined}
              >
                {x.label}
              </a>
            ))}
          </nav>
          {/* Every Sanctum Convert / Add state, each opened directly on the pretend swap seam (2026-12-15). */}
          {[...new Set(SANCTUM_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Sanctum states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {SANCTUM_STATES.filter((x) => x.group === group).map((x) => (
                <a key={x.key} href={`?sanctum=${x.key}`} className="swap-walkthrough__outcome">{x.label}</a>
              ))}
            </nav>
          ))}
          {/* The staked-JUP row in every state, and every dialog and ending of its actions (2026-12-17). */}
          {JUP_STAKE_WALKTHROUGH_GROUPS.map(({ group, items }) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Staked JUP states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {items.map((x) => (
                <a key={x.key} href={`?jupStake=${x.key}`} className="swap-walkthrough__outcome">{x.label}</a>
              ))}
            </nav>
          ))}
          <nav className="swap-walkthrough__outcomes" aria-label="Walkthrough outcome">
            {DEMO_OUTCOMES.map((o) => (
              <a
                key={o.key}
                href={`?outcome=${o.key}`}
                className={`swap-walkthrough__outcome${simulation == null && trimState == null && o.key === outcome.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={simulation == null && trimState == null && o.key === outcome.key ? "page" : undefined}
              >
                {o.label}
              </a>
            ))}
          </nav>
          <nav className="swap-walkthrough__outcomes" aria-label="DCA flows">
            <span className="swap-walkthrough__group">DCA</span>
            <a href="?dca" className="swap-walkthrough__outcome">All DCA flows on one page</a>
          </nav>
          <p className="modal__intro">
            <strong>Live simulation</strong> — the real flow in motion, with a pretend wallet and
            a pretend server. Nothing is sent anywhere.
          </p>
          <nav className="swap-walkthrough__outcomes" aria-label="Live simulation">
            {SIMULATIONS.map((x) => (
              <a
                key={x.key}
                href={`?sim=${x.key}`}
                className={`swap-walkthrough__outcome${x.key === simulation?.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === simulation?.key ? "page" : undefined}
              >
                {x.label}
              </a>
            ))}
          </nav>
          <p className="modal__intro">
            <strong>Trim states</strong> — every state of a Trim, each opened directly. The
            review opens by itself; buttons still work and carry on in the pretend wallet.
          </p>
          {[...new Set(TRIM_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Trim states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {TRIM_STATES.filter((x) => x.group === group).map((x) => (
                <a
                  key={x.key}
                  href={`?trim=${x.key}`}
                  className={`swap-walkthrough__outcome${x.key === trimState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                  aria-current={x.key === trimState?.key ? "page" : undefined}
                >
                  {x.label}
                </a>
              ))}
            </nav>
          ))}
          <p className="modal__intro">
            <strong>Meteora Withdraw states</strong> — every state, each opened directly. A pretend server and wallet:
            nothing is sent anywhere.
          </p>
          <nav className="swap-walkthrough__outcomes" aria-label="Meteora Withdraw states">
            <span className="swap-walkthrough__group">Meteora: Withdraw</span>
            {METEORA_STATES.map((x) => (
              <a key={x.key} href={`?meteora=${x.key}`} className={`swap-walkthrough__outcome${x.key === meteoraState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === meteoraState?.key ? "page" : undefined}>{x.label}</a>
            ))}
          </nav>
          <p className="modal__intro">
            <strong>Hubble states</strong> — Repay, Withdraw and Close on a Hubble loan; every state, each opened directly. A
            pretend server and wallet: nothing is sent anywhere.
          </p>
          {[...new Set(HUBBLE_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Hubble states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {HUBBLE_STATES.filter((x) => x.group === group).map((x) => (
                <a key={x.key} href={`?hubble=${x.key}`} className={`swap-walkthrough__outcome${x.key === hubbleState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                  aria-current={x.key === hubbleState?.key ? "page" : undefined}>{x.label}</a>
              ))}
            </nav>
          ))}
          {/* The Hubble exit card (2026-12-15): the production rail on the pretend Hubble seam, its review open. */}
          <nav className="swap-walkthrough__outcomes" aria-label={`Hubble states: ${HUBBLE_EXIT_GROUP}`}>
            <span className="swap-walkthrough__group">{HUBBLE_EXIT_GROUP}</span>
            {STAKE_STATES.filter((x) => x.group === HUBBLE_EXIT_GROUP).map((x) => (
              <a key={x.key} href={`?stake=${x.key}`} className={`swap-walkthrough__outcome${x.key === stakeState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === stakeState?.key ? "page" : undefined}>{x.label}</a>
            ))}
          </nav>
          <p className="modal__intro">
            <strong>Orca states</strong> — Withdraw and Add on an Orca Whirlpool position, and the row itself; every state, each
            opened directly. A pretend server and wallet: nothing is sent anywhere.
          </p>
          {[...new Set(ORCA_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Orca states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {ORCA_STATES.filter((x) => x.group === group).map((x) => (
                <a key={x.key} href={`?orca=${x.key}`} className={`swap-walkthrough__outcome${x.key === orcaState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                  aria-current={x.key === orcaState?.key ? "page" : undefined}>{x.label}</a>
              ))}
            </nav>
          ))}
          {/* The Orca exit card (2026-12-15): the production rail on the pretend Orca seam, its review open. In production the card is
              hidden until Orca is switched on (orcaExecutionDecision.exitCard.enabled); these states ask the engine for it explicitly. */}
          <nav className="swap-walkthrough__outcomes" aria-label={`Orca states: ${ORCA_EXIT_GROUP}`}>
            <span className="swap-walkthrough__group">{ORCA_EXIT_GROUP}</span>
            {STAKE_STATES.filter((x) => x.group === ORCA_EXIT_GROUP).map((x) => (
              <a key={x.key} href={`?stake=${x.key}`} className={`swap-walkthrough__outcome${x.key === stakeState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                aria-current={x.key === stakeState?.key ? "page" : undefined}>{x.label}</a>
            ))}
          </nav>
          <p className="modal__intro">
            <strong>Safety Buffer move (Kamino vault → Kamino SOL/BTC)</strong> — the card, its review and every step, each opened
            directly. NEW WORDING for review (2026-12-17). The pretend wallet never signs and nothing is sent anywhere.
          </p>
          {[...new Set(BUFFER_MOVE_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Safety Buffer move: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {BUFFER_MOVE_STATES.filter((x) => x.group === group).map((x) => (
                <a
                  key={x.key}
                  href={`?bufferMove=${x.key}`}
                  className={`swap-walkthrough__outcome${x.key === bufferMoveState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                  aria-current={x.key === bufferMoveState?.key ? "page" : undefined}
                >
                  {x.label}
                </a>
              ))}
            </nav>
          ))}
          <p className="modal__intro">
            <strong>Kamino deposit and withdraw states</strong> — every state, each opened directly.
            The pretend wallet never signs and nothing is sent anywhere.
          </p>
          {[...new Set(LEND_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Kamino states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {LEND_STATES.filter((x) => x.group === group).map((x) => (
                <a
                  key={x.key}
                  href={`?lend=${x.key}`}
                  className={`swap-walkthrough__outcome${x.key === lendState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                  aria-current={x.key === lendState?.key ? "page" : undefined}
                >
                  {x.label}
                </a>
              ))}
            </nav>
          ))}
          <p className="modal__intro">
            <strong>Native SOL staking states</strong> — stake, unstake and withdraw; every state, each opened directly.
            The pretend wallet never signs and nothing is sent anywhere.
          </p>
          {[...new Set(STAKE_STATES.map((x) => x.group))].filter((group) => group !== SANCTUM_GROUP && group !== HUBBLE_EXIT_GROUP && group !== ORCA_EXIT_GROUP).map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Staking states: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {STAKE_STATES.filter((x) => x.group === group).map((x) => (
                <a
                  key={x.key}
                  href={`?stake=${x.key}`}
                  className={`swap-walkthrough__outcome${x.key === stakeState?.key ? " swap-walkthrough__outcome--current" : ""}`}
                  aria-current={x.key === stakeState?.key ? "page" : undefined}
                >
                  {x.label}
                </a>
              ))}
            </nav>
          ))}
          <p className="modal__intro">
            <strong>Trim and Burn of uncounted tokens</strong> — the Smith AI cards and the token drawers' buttons, run live
            on a pretend wallet, server and chain.
          </p>
          {[...new Set(CLEANUP_STATES.map((x) => x.group))].map((group) => (
            <nav key={group} className="swap-walkthrough__outcomes" aria-label={`Uncounted tokens: ${group}`}>
              <span className="swap-walkthrough__group">{group}</span>
              {CLEANUP_STATES.filter((x) => x.group === group).map((x) => (
                <a key={x.key} href={`?cleanup=${x.key}`} className="swap-walkthrough__outcome">{x.label}</a>
              ))}
            </nav>
          ))}
          {bufferMoveState
            ? <p id="walkthrough-note" className="modal__intro"><strong>{bufferMoveState.label}.</strong> {bufferMoveState.note}{" "}
                {!bufferMoveOpen && !bufferMoveState.rail && <button type="button" className="review-modal__tertiary-action" onClick={() => setBufferMoveOpen(true)}>Open again</button>}
                {bufferMoveHostLog.length > 0 && <><br /><em>Reported to the page — shown here only; the app shows no message for these:</em> {bufferMoveHostLog.join(" → ")}.</>}</p>
            : stakeState
            ? <p id="walkthrough-note" className="modal__intro"><strong>{stakeState.label}.</strong> {stakeState.note}{" "}
                {!stakeOpen && <button type="button" className="review-modal__tertiary-action" onClick={() => setStakeOpen(true)}>Open again</button>}
                {stakeHostLog.length > 0 && <><br /><em>Reported to the page — shown here only; the app shows no message for these:</em> {stakeHostLog.join(" → ")}.</>}</p>
            : lendState
            ? <p id="walkthrough-note" className="modal__intro"><strong>{lendState.label}.</strong> {lendState.note}{" "}
                {!lendOpen && <button type="button" className="review-modal__tertiary-action" onClick={() => setLendOpen(true)}>Open again</button>}
                {lendHostLog.length > 0 && <><br /><em>Reported to the page — shown here only; the app shows no message for these:</em> {lendHostLog.join(" → ")}.</>}</p>
            : trimState
            ? <p className="modal__intro"><strong>{trimState.label}.</strong> {trimState.note}</p>
            : simulation
              ? <p className="modal__intro"><strong>{simulation.label}.</strong> {simulation.note}</p>
              : <p className="modal__intro"><strong>{outcome.label}.</strong> {outcome.note}{outcomeChosen ? " The Rebalance review is open: press Swap to see this ending." : ""}</p>}
          {/* THE METEORA ROWS (2026-12-11): the Yield Strategies table on the pretend Meteora seam — never a real wallet. */}
          {meteoraState && meteoraSeam && (
            <MeteoraWithdrawSeamContext.Provider value={meteoraSeam}>
              <p className="modal__intro"><strong>{meteoraState.label}.</strong> {meteoraState.note}</p>
              <PortfolioYieldStrategies
                key={meteoraState.key}
                title={PORT_YIELD_TITLE}
                caption={PORT_YIELD_CAPTION}
                positions={METEORA_WALKTHROUGH_ROWS}
                walletUsdc={{ raw: 0n, priceUsd: 1 }}
                aboveBufferRaw={meteoraState.aboveBufferRaw ?? METEORA_WALKTHROUGH_ABOVE_BUFFER_RAW}
                walletPositions={METEORA_WALKTHROUGH_WALLET}
                demo={meteoraState.demo === true}
                initialMeteoraRowId={meteoraState.add ? null : meteoraState.rowId}
                initialMeteoraAddRowId={meteoraState.add ? meteoraState.rowId : null}
                onClosedAfterSend={() => pushToast("The app re-reads the wallet here.")}
              />
            </MeteoraWithdrawSeamContext.Provider>
          )}
          {/* THE HUBBLE ROWS (2026-12-15): the Yield Strategies table on the pretend Hubble seam — never a real wallet. */}
          {hubbleState && hubbleSeam && hubbleWallet && (
            <HubbleSeamContext.Provider value={hubbleSeam}>
             <SwapFlowEventsContext.Provider value={recordFlowEvent}>
              <p className="modal__intro"><strong>{hubbleState.label}.</strong> {hubbleState.note}</p>
              <PortfolioYieldStrategies
                key={hubbleState.key}
                title={PORT_YIELD_TITLE}
                caption={PORT_YIELD_CAPTION}
                positions={HUBBLE_WALKTHROUGH_ROWS}
                walletUsdc={{ raw: hubbleWallet.usdcRaw, priceUsd: 1 }}
                aboveBufferRaw={null}
                walletPositions={hubbleWallet.positions}
                demo={hubbleState.demo === true}
                initialHubble={hubbleState.action ? { rowId: hubbleState.rowId, action: hubbleState.action } : null}
                onClosedAfterSend={() => pushToast("The app re-reads the wallet here.")}
              />
             </SwapFlowEventsContext.Provider>
            </HubbleSeamContext.Provider>
          )}
          {/* THE ORCA ROWS (2026-12-15): the Yield Strategies table on the pretend Orca seam — never a real wallet. */}
          {orcaState && orcaSeam && (
            <OrcaSeamContext.Provider value={orcaSeam}>
             <SwapFlowEventsContext.Provider value={recordFlowEvent}>
              <p className="modal__intro"><strong>{orcaState.label}.</strong> {orcaState.note}</p>
              <PortfolioYieldStrategies
                key={orcaState.key}
                title={PORT_YIELD_TITLE}
                caption={PORT_YIELD_CAPTION}
                positions={ORCA_WALKTHROUGH_ROWS}
                walletUsdc={{ raw: 0n, priceUsd: 1 }}
                aboveBufferRaw={orcaState.aboveBufferRaw ?? ORCA_WALKTHROUGH_ABOVE_BUFFER_RAW}
                walletPositions={ORCA_WALKTHROUGH_WALLET}
                demo={orcaState.demo === true}
                initialOrcaRowId={orcaState.action === "withdraw" ? orcaState.rowId : null}
                initialOrcaBps={orcaState.bps ?? null}
                initialOrcaAddRowId={orcaState.action === "add" ? orcaState.rowId : null}
                onClosedAfterSend={() => pushToast("The app re-reads the wallet here.")}
              />
             </SwapFlowEventsContext.Provider>
            </OrcaSeamContext.Provider>
          )}
          {/* THE KAMINO ROW (2026-12-04): the Yield Strategies table on the pretend lend seam — never a real wallet. */}
          {lendState?.menu && lendSeam && (
            <LendExecutionSeamContext.Provider value={lendSeam}>
             <SwapFlowEventsContext.Provider value={recordFlowEvent}>
              <PortfolioYieldStrategies
                title={PORT_YIELD_TITLE}
                caption={PORT_YIELD_CAPTION}
                positions={[lendState.menu === "ready" ? WALKTHROUGH_KAMINO_ROW : { ...WALKTHROUGH_KAMINO_ROW, kaminoAccountHeld: undefined }]}
                walletUsdc={lendState.menu === "ready" ? { raw: 3_500_000_000n, priceUsd: 1 } : { raw: 500_000n, priceUsd: 1 }}
                aboveBufferRaw="500000000"
                onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
                onClosedAfterSend={() => setLendHostLog((log) => [...log, "a review was closed after a transaction was sent (the app re-reads the wallet here)"])}
              />
             </SwapFlowEventsContext.Provider>
            </LendExecutionSeamContext.Provider>
          )}
          <p className="modal__intro">
            Pipeline produced <strong>{rail.cards.length}</strong> card(s) and{" "}
            <strong>{swapActions}</strong> swap action(s).
            {swapActions === 0 && " — no swap action means the derivation is broken."}
          </p>
        </header>}
      </main>
      <aside className="dashboard-page__rail">
        {bufferMoveState?.rail && bufferMoveRail && bufferMoveSeam ? (
          // The Safety Buffer card's review, opened on the rail. The LIVE branch (no `demo`): the seam keeps it away
          // from a real wallet and a real route.
          <LendExecutionSeamContext.Provider value={bufferMoveSeam}>
           <SwapFlowEventsContext.Provider value={recordFlowEvent}>
            <RealWalletSuggestionsRail
              rail={bufferMoveRail}
              railLabel="Suggestions"
              autoOpenId={BUFFER_MOVE_CARD_ID}
              onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
            />
            {eventsPanel}
           </SwapFlowEventsContext.Provider>
          </LendExecutionSeamContext.Provider>
        ) : stakeState?.rail && stakeRail && stakeSeam ? (
          // The staking card's own review, opened by itself, with the stake as its footer. The LIVE
          // branch (no `demo`): the stake seam is what keeps it away from a real wallet and a real route.
          <StakeExecutionSeamContext.Provider value={stakeSeam}>
           <MeteoraWithdrawSeamContext.Provider value={railMeteoraSeam}>
           <HubbleSeamContext.Provider value={railHubbleSeam}>
           <OrcaSeamContext.Provider value={railOrcaSeam}>
           <SwapFlowEventsContext.Provider value={recordFlowEvent}>
           {/* stSOL's review row (2026-12-18): the backing the state's card was built with (none when its read failed). */}
           <LidoBackingOverrideContext.Provider value={(stakeState.market ?? DEMO_LIVE_MARKET_FIGURES).lidoBacking ?? null}>
            <RealWalletSuggestionsRail
              rail={stakeRail}
              railLabel="Suggestions"
              // With no live rate there is no staking card, so there is nothing to open.
              autoOpenId={stakeState.openId ?? (stakeCardInRail ? STAKING_SUGGESTION_ID : undefined)}
              onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
              // A JitoSOL card's review ends in a swap, which the stake seam does not cover: Demo Mode keeps it away
              // from a real wallet.
              {...(stakeState.demo ? { demo: true } : {})}
            />
           </LidoBackingOverrideContext.Provider>
            {eventsPanel}
           </SwapFlowEventsContext.Provider>
           </OrcaSeamContext.Provider>
           </HubbleSeamContext.Provider>
           </MeteoraWithdrawSeamContext.Provider>
          </StakeExecutionSeamContext.Provider>
        ) : lendState?.rail && kaminoRail && lendSeam ? (
          // The Rebalance review, opened by itself, with the withdrawal as its footer. The LIVE branch
          // (no `demo`): the lend seam is what keeps it away from a real wallet and a real route.
          <LendExecutionSeamContext.Provider value={lendSeam}>
           <SwapFlowEventsContext.Provider value={recordFlowEvent}>
            <RealWalletSuggestionsRail
              rail={kaminoRail}
              railLabel="Suggestions"
              autoOpenId={lendState.card ? (kaminoCardInRail ? KAMINO_DEPOSIT_CARD_ID : undefined) : REBALANCE_SUGGESTION_ID}
              onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
            />
            {eventsPanel}
           </SwapFlowEventsContext.Provider>
          </LendExecutionSeamContext.Provider>
        ) : simParts && seam ? (
          // LIVE branch, stand-in edges. `demo` is NOT passed: this is the path a connected
          // wallet takes, and the seam is what keeps it away from a real one.
          <SwapExecutionSeamContext.Provider value={seam}>
           <TokenCleanupSeamContext.Provider value={trimCloseSeam}>
           <SwapFlowEventsContext.Provider value={recordFlowEvent}>
            <RealWalletSuggestionsRail
              rail={simParts.rail}
              railLabel="Suggestions"
              // A Trim state opens its own review, already at that state.
              autoOpenId={trimState != null ? trimCardId : undefined}
              trimPreset={trimState?.preset}
              onSwapQuoteGaveUp={() => pushToast(SWAP_CONFIRM_EXPIRED_TOAST)}
              // The walkthrough has no Connect Wallet dialog of its own. This marks where it
              // opens, then reports a (pretend) wallet connected, as the app does when its
              // dialog closes with one — so the review can be seen reopening itself.
              onConnectWallet={(onConnected) => {
                pushToast("The Connect Wallet dialog opens here.");
                void simWait(SIM_RECONNECT_DELAY_MS).then(() => { setWalletLinked(true); onConnected?.(); });
              }}
            />
            {/* What the flow WOULD send to analytics, in order. Nothing leaves the page: the
                walkthrough has no analytics, so this list is the only receiver. It is here so
                the events can be read — and their contents checked — alongside the screens. */}
            {eventsPanel}
           </SwapFlowEventsContext.Provider>
           </TokenCleanupSeamContext.Provider>
          </SwapExecutionSeamContext.Provider>
        ) : (
          <>
            <RealWalletSuggestionsRail
              rail={rail}
              railLabel="Suggestions"
              demo
              demoOutcome={outcome.outcome}
              autoOpenId={outcomeChosen && !lendState && !stakeState ? REBALANCE_SUGGESTION_ID : undefined}
              onSwapQuoteGaveUp={() => pushToast(SWAP_CONFIRM_EXPIRED_TOAST)}
            />
            {/* A Kamino state's review is opened over this rail; its events are listed here. */}
            {(lendState || stakeState) && eventsPanel}
          </>
        )}
      </aside>
      {lendState && !lendState.rail && !lendState.menu && lendSeam && lendOpen && (
        <LendExecutionSeamContext.Provider value={lendSeam}>
         <SwapFlowEventsContext.Provider value={recordFlowEvent}>
          <LendReviewModal
            review={lendWalkthroughReview(lendState)}
            onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
            onClose={() => setLendOpen(false)}
            onProgress={(progress) => setLendHostLog((log) => [...log, progress === "landed" ? "the deposit or withdrawal landed (on close: hide the card, re-read the wallet)" : "a transaction was sent"])}
            preset={lendPreset}
          />
         </SwapFlowEventsContext.Provider>
        </LendExecutionSeamContext.Provider>
      )}
      {bufferMoveState && !bufferMoveState.rail && bufferMoveRail && bufferMoveSeam && bufferMoveOpen && bufferMoveRail.reviewDetailsById[BUFFER_MOVE_CARD_ID] && (
        <LendExecutionSeamContext.Provider value={bufferMoveSeam}>
         <SwapFlowEventsContext.Provider value={recordFlowEvent}>
          <SuggestionReviewModal
            details={bufferMoveRail.reviewDetailsById[BUFFER_MOVE_CARD_ID]}
            lendAction={bufferMoveRail.lendReviewById?.[BUFFER_MOVE_CARD_ID]}
            lendMovePreset={bufferMovePreset}
            onLendProgress={(progress) => setBufferMoveHostLog((log) => [...log, progress === "landed" ? "a step landed (on close: hide the card, re-read the wallet)" : "a transaction was sent"])}
            onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
            onClose={() => setBufferMoveOpen(false)}
          />
         </SwapFlowEventsContext.Provider>
        </LendExecutionSeamContext.Provider>
      )}
      {stakeState && !stakeState.rail && !stakeState.portfolio && stakeSeam && stakeReview && stakeOpen && (
        <StakeExecutionSeamContext.Provider value={stakeSeam}>
         <SwapFlowEventsContext.Provider value={recordFlowEvent}>
          <StakeReviewModal
            review={stakeReview}
            onConnectWallet={() => pushToast("The Connect Wallet dialog opens here.")}
            onClose={() => setStakeOpen(false)}
            onProgress={(progress) => setStakeHostLog((log) => [...log, progress === "landed" ? "the transaction landed (on close: re-read the wallet)" : "a transaction was sent"])}
            preset={stakePreset}
          />
         </SwapFlowEventsContext.Provider>
        </StakeExecutionSeamContext.Provider>
      )}
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}
