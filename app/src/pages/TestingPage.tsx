/**
 * TestingPage — a HIDDEN, fixture-only QA surface at `/testing`. Step 21G rebuilt it as a clean
 * suggestion-card GALLERY: one accessible tab per suggestion category (in product order), each showing
 * ONLY the states that actually render a card, through the SAME shared `SuggestionCard` +
 * `SuggestionReviewModal` real wallet mode uses.
 *
 * Every visible card is PRODUCTION-DERIVED — each category runs its canonical production assessment/rule +
 * card mapper (or, for Stable Yield / DCA, the production presentation pipeline) and renders the resulting
 * card. There are no hand-built card objects, no tables, no gate/readiness/raw-state inspectors, and no
 * "no-card" cells: this page shows finished cards and their Review modal, nothing else. Visually-identical
 * scenarios are de-duplicated so each tab shows only meaningfully-different cards.
 *
 * SAFETY: fixture-only, read-only. It never connects a wallet, reads real wallet data, mutates live/Demo
 * suggestions, or enables a transaction. It is not linked in navigation and not imported by any live page;
 * reachable only by opening the URL directly (and only when the route is enabled — see isTestingPageEnabled()).
 *
 * The hand-built card fixtures in `testingPageFixtures.ts` are intentionally NOT rendered here anymore; they
 * are retained ONLY as automated-suite fixtures (the Node fixtures runner still imports them). Nothing about
 * the automated fixture/regression coverage depends on what this page renders.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import SuggestionCard from "../components/SuggestionCard";
import SuggestionReviewModal from "../components/SuggestionReviewModal";
import { runAllContributionSplitTestingCases } from "./contributionSplitTestingFixtures";
import SwapQuoteGalleryStates, { GALLERY_MODAL_PRESETS, GALLERY_NOW } from "./swapQuoteTestingFixtures";
import { END_TO_END_SCENARIOS } from "./endToEndTestingFixtures";
import { SWAP_CONFIRM_GALLERY_CASES } from "./swapConfirmTestingFixtures";
import RealWalletSuggestionsRail from "../components/RealWalletSuggestionsRail";
import type { SuggestionCardState } from "../types/dashboard";
import { TESTING_PREVIEW_NOT_LIVE } from "./testingPageFixtures";
import { runAllContributionTestingScenarios } from "../suggestions/contributionTestingScenarios";
import { toSuggestionCard } from "../suggestions/toSuggestionCard";
import { STABLE_YIELD_TESTING_CARD_FIXTURES, STABLE_YIELD_TESTING_FIXTURES } from "../suggestions/stableYieldTestingFixtures";
import { buildStableYieldPlanPresentation } from "../suggestions/yieldStrategyPlanPresentation";
import { getRebalanceTestingFixtures } from "./rebalanceTestingFixtures";
import { getTrimTestingFixtures } from "./trimTestingFixtures";
import { getPositionOptimizationTestingFixtures } from "./positionOptimizationTestingFixtures";
import { getSafetyBufferTestingFixtures } from "./safetyBufferTestingFixtures";
import { BUFFER_MOVE_STATES, bufferMoveWalkthroughSeam } from "./bufferMoveWalkthroughFixtures";
import { LendExecutionSeamContext } from "../components/lend/lendExecutionSeam";
import { getOnTrackTestingFixtures } from "./onTrackTestingFixtures";
import { getStakingTestingFixtures } from "./capitalEfficiencyStakingTestingFixtures";
import { LEFT_OUT_GALLERY_CASES } from "./leftOutTestingFixtures";
import { WALLET_READ_GALLERY_CASES } from "./walletReadTestingFixtures";
import { HUBBLE_GALLERY_CASES } from "./hubbleTestingFixtures";
import { RWA_TARGET_GALLERY_CASES } from "./rwaTargetTestingFixtures";
import LendReviewModal from "../components/lend/LendReviewModal";
import { yieldPositionMenuItems } from "../components/yieldPositionActions";
import type { LendReviewModelData } from "../suggestions/lendExecution/lendReviewModels";
import ToastHost, { type ToastData } from "../components/ToastHost";
import { DISMISS_DURATION_OPTIONS } from "../state/dismissedSuggestions";
import { dismissedToastText } from "../state/approvedCopy";
import "./testingPage.css";

/** The mounted suggestion categories, in the existing product order. Step 24A — the generic Capital
 * Efficiency tab was removed (no mounted "Review Idle Assets" suggestion remains). */
const TABS = [
  { id: "safety_buffer", label: "Safety Buffer" },
  { id: "rebalance", label: "Rebalance" },
  { id: "trim", label: "Trim" },
  { id: "staking", label: "Staking" },
  { id: "stable_yield", label: "Stable Yield" },
  { id: "dca", label: "DCA" },
  { id: "position_optimization", label: "Position Optimization" },
  { id: "on_track", label: "On Track" },
  // Runs the REAL pipeline rather than a preset — see endToEndTestingFixtures.
  { id: "end_to_end", label: "End-to-End" },
  // Phase 4: every state of the in-app confirm sheet, rendered directly from props.
  { id: "swap_confirm", label: "Swap Confirm" },
  // Trim and Burn of tokens WealthSmith does not count (2026-12-02): rails, steps and the token drawers.
  { id: "left_out", label: "Uncounted Tokens" },
  // What the Dashboard and Portfolio show when a wallet read fails (2026-12-14). Open directly: /testing?tab=wallet_read
  { id: "wallet_read", label: "Wallet Read" },
  // What a Hubble holder sees in Yield Strategies (2026-12-14). Open directly: /testing?tab=hubble
  { id: "hubble", label: "Hubble" },
  // Every route-comparison state, as the Review modal's route section draws it — including a Rebalance with several
  // swaps where one finds no route (2026-12-14). Open directly: /testing?tab=routes
  { id: "routes", label: "Routes" },
  // The Dashboard allocation card in every RWA-target state (2026-12-23), drawn with the gold class on for the preview
  // only — the product's switch stays off. Open directly: /testing?tab=rwa_target
  { id: "rwa_target", label: "RWA Target" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** One card to render in the gallery: a production card + a short Testing-only state label above it. */
interface GalleryEntry {
  key: string;
  stateLabel: string;
  card: SuggestionCardState;
  /** Present only when the card supports Review (opens the shared production modal). */
  onReview?: () => void;
}

/**
 * A visual signature of a card's FACE (what the user sees in the gallery, outside the modal). Two entries
 * with the same signature are visually identical and only the first is kept — so each tab shows only
 * meaningfully-different cards (differing title / description / amount+label / status / severity / Top Pick /
 * actionability / CTA).
 */
function cardFaceSignature(c: SuggestionCardState): string {
  return [
    c.title,
    c.description,
    c.impact_text,
    c.status,
    c.actionability,
    c.severity,
    String(c.is_top_pick),
    c.cta?.label ?? "",
    c.cta?.action ?? "",
  ].join("§");
}

function dedupeByCardFace(entries: GalleryEntry[]): GalleryEntry[] {
  const seenFace = new Set<string>();
  return entries.filter((e) => {
    const sig = cardFaceSignature(e.card);
    if (seenFace.has(sig)) return false;
    seenFace.add(sig);
    return true;
  });
}

export default function TestingPage() {
  // ---- Production-derived gallery sources (each runs the canonical assessment/rule + card mapper). ----
  const safetyBufferFixtures = useMemo(() => getSafetyBufferTestingFixtures(), []);
  const bufferMoveGallerySeam = useMemo(() => bufferMoveWalkthroughSeam(BUFFER_MOVE_STATES[0]), []);
  const rebalanceFixtures = useMemo(() => getRebalanceTestingFixtures(), []);
  const trimFixtures = useMemo(() => getTrimTestingFixtures(), []);
  const stakingFixtures = useMemo(() => getStakingTestingFixtures(), []);
  const positionOptimizationFixtures = useMemo(() => getPositionOptimizationTestingFixtures(), []);
  const onTrackFixtures = useMemo(() => getOnTrackTestingFixtures(), []);
  // Step 15H — the DCA scenarios run the REAL contribution pipeline (no hand-built cards).
  const contributionScenarios = useMemo(() => runAllContributionTestingScenarios(), []);
  // The multi-asset contribution SPLIT cards (Build SOL / BTC / ETH Gradually + the
  // stable leg) — the cards a real wallet actually renders.
  const splitCases = useMemo(() => runAllContributionSplitTestingCases(), []);

  // A tab can be opened directly: /testing?tab=<id>.
  const [active, setActive] = useState<TabId>(() => {
    const asked = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : null;
    return TABS.find((t) => t.id === asked)?.id ?? "safety_buffer";
  });

  // Per-category Review selection. Switching tabs closes any open modal (see selectTab).
  // A Safety Buffer review can be opened directly: /testing?open=<state id> (e.g. position_no_amount) — for review links.
  const askedOpen = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("open") : null;
  const askedBuffer = askedOpen != null && active === "safety_buffer" ? safetyBufferFixtures.find((f) => f.id === askedOpen && f.card?.action_kind === "review_only") : undefined;
  const [selectedSafetyBufferId, setSelectedSafetyBufferId] = useState<string | null>(askedBuffer?.id ?? null);
  // Try Again in the gallery: no wallet to read, so it spins for a moment and then fails (state 33; 33b opens failed).
  const [galleryReadRetry, setGalleryReadRetry] = useState<"idle" | "checking" | "failed">(askedBuffer?.readRetryPreset === "failed" ? "failed" : "idle");
  const galleryRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (galleryRetryTimer.current) clearTimeout(galleryRetryTimer.current); }, []);
  const openSafetyBuffer = (id: string | null) => {
    if (galleryRetryTimer.current) { clearTimeout(galleryRetryTimer.current); galleryRetryTimer.current = null; }
    setGalleryReadRetry(id != null && safetyBufferFixtures.find((f) => f.id === id)?.readRetryPreset === "failed" ? "failed" : "idle");
    setSelectedSafetyBufferId(id);
  };
  const onGalleryRetryRead = () => {
    setGalleryReadRetry("checking");
    galleryRetryTimer.current = setTimeout(() => { galleryRetryTimer.current = null; setGalleryReadRetry("failed"); }, 1500);
  };
  const [selectedRebalanceId, setSelectedRebalanceId] = useState<string | null>(null);
  const [selectedTrimId, setSelectedTrimId] = useState<string | null>(null);
  const [selectedStakingId, setSelectedStakingId] = useState<string | null>(null);
  const [selectedStableYieldId, setSelectedStableYieldId] = useState<string | null>(null);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
  /** Split cards are keyed by BOTH the case and the card, since a case emits several. */
  const [selectedSplitKey, setSelectedSplitKey] = useState<string | null>(null);
  const [selectedPositionOptimizationId, setSelectedPositionOptimizationId] = useState<string | null>(null);
  // Review Yield Positions' Kamino Deposit / Withdraw, opened from a position's More menu — Demo Mode (nothing is sent).
  const [positionLend, setPositionLend] = useState<LendReviewModelData | null>(null);
  const [dismissToasts, setDismissToasts] = useState<ToastData[]>([]);

  const selectedSafetyBuffer = selectedSafetyBufferId ? safetyBufferFixtures.find((f) => f.id === selectedSafetyBufferId && f.card && f.card.action_kind === "review_only") : undefined;
  const selectedRebalance = selectedRebalanceId ? rebalanceFixtures.find((f) => f.id === selectedRebalanceId && f.card) : undefined;
  const selectedTrim = selectedTrimId ? trimFixtures.find((f) => f.id === selectedTrimId && f.card) : undefined;
  const selectedStaking = selectedStakingId ? stakingFixtures.find((f) => f.id === selectedStakingId && f.card) : undefined;
  const selectedPositionOptimization = selectedPositionOptimizationId ? positionOptimizationFixtures.find((f) => f.id === selectedPositionOptimizationId && f.card) : undefined;
  const selectedScenario = selectedScenarioId ? contributionScenarios.find((s) => s.id === selectedScenarioId) : undefined;
  const selectedSplitReview = (() => {
    if (!selectedSplitKey) return undefined;
    const [caseId, cardId] = selectedSplitKey.split("::");
    return splitCases.find((c) => c.id === caseId)?.reviewById[cardId];
  })();
  const selectedStableYield = selectedStableYieldId ? STABLE_YIELD_TESTING_FIXTURES.find((f) => f.id === selectedStableYieldId) : undefined;
  const selectedStableYieldReview = selectedStableYield?.suggestion ? buildStableYieldPlanPresentation(selectedStableYield.suggestion).review : null;

  // ---- Build one gallery-entry list per tab (card-producing states only, de-duplicated). ----
  const safetyBufferEntries = useMemo<GalleryEntry[]>(() => {
    const base = safetyBufferFixtures
      .filter((f) => f.card)
      .map((f) => {
        const isDefinite = f.card!.action_kind === "review_only";
        return {
          key: f.id,
          stateLabel: f.label,
          card: toSuggestionCard(f.card!),
          onReview: isDefinite ? () => openSafetyBuffer(f.id) : undefined,
        };
      });
    // 33b differs from 33 only in its review (opened after a failed Try Again), so its card face is the same: kept.
    const retryKeys = new Set(safetyBufferFixtures.filter((f) => f.readRetryPreset != null).map((f) => f.id));
    const deduped = dedupeByCardFace(base.filter((e) => !retryKeys.has(e.key)));
    const retryOf = (key: string) => base.filter((e) => retryKeys.has(e.key) && e.key.startsWith(`${key}_`));
    const withRetry = deduped.flatMap((e) => [e, ...retryOf(e.key)]);
    // ONE explicit Top Pick variant — the SAME production definite card with the engine's is_top_pick flag
    // set (exactly what selectTopPick does), so the gallery shows the Top Pick visual treatment once.
    const definite = safetyBufferFixtures.find((f) => f.card && f.card.action_kind === "review_only");
    const topPick: GalleryEntry[] = definite
      ? [{
          key: `${definite.id}__top_pick`,
          stateLabel: "Selected suggestion (Top Pick treatment)",
          card: toSuggestionCard({ ...definite.card!, is_top_pick: true }),
          onReview: () => openSafetyBuffer(definite.id),
        }]
      : [];
    return [...topPick, ...withRetry];
  }, [safetyBufferFixtures]);

  const rebalanceEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(rebalanceFixtures.filter((f) => f.card).map((f) => ({
      key: f.id,
      stateLabel: f.label,
      card: toSuggestionCard(f.card!),
      onReview: () => setSelectedRebalanceId(f.id),
    }))),
    [rebalanceFixtures]
  );

  const trimEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(trimFixtures.filter((f) => f.card).map((f) => ({
      key: f.id,
      stateLabel: f.label,
      card: toSuggestionCard(f.card!),
      onReview: () => setSelectedTrimId(f.id),
    }))),
    [trimFixtures]
  );

  const stakingEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(stakingFixtures.filter((f) => f.card).map((f) => ({
      key: f.id,
      stateLabel: f.label,
      card: toSuggestionCard(f.card!),
      onReview: () => setSelectedStakingId(f.id),
    }))),
    [stakingFixtures]
  );

  const stableYieldEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(STABLE_YIELD_TESTING_CARD_FIXTURES.filter((f) => f.card).map((f) => ({
      key: f.id,
      stateLabel: f.label,
      card: f.card!,
      onReview: () => setSelectedStableYieldId(f.id),
    }))),
    []
  );

  const dcaEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(contributionScenarios.flatMap((s) => {
      const p = s.pipeline;
      if (p.status !== "ready" || !p.suggestion || p.suggestion.category !== "dca") return [];
      return [{
        key: s.id,
        stateLabel: s.name,
        card: toSuggestionCard(p.suggestion),
        onReview: () => setSelectedScenarioId(s.id),
      }];
    })),
    [contributionScenarios]
  );

  // The contribution SPLIT cards join the DCA tab: same family, and they are what a
  // real wallet renders. One case emits several cards, so each gets its own entry.
  const splitEntries = useMemo<GalleryEntry[]>(
    () => splitCases.flatMap((c) => c.cards.map((card) => ({
      key: `${c.id}__${card.id}`,
      stateLabel: `${c.label} — ${c.note}`,
      card,
      onReview: () => setSelectedSplitKey(`${c.id}::${card.id}`),
    }))),
    [splitCases]
  );

  const positionOptimizationEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(positionOptimizationFixtures.filter((f) => f.card).map((f) => ({
      key: f.id,
      stateLabel: f.label,
      card: toSuggestionCard(f.card!),
      onReview: () => setSelectedPositionOptimizationId(f.id),
    }))),
    [positionOptimizationFixtures]
  );

  // On Track is INFORMATIONAL: no Review control, no modal — the scoped claim is on the card itself. Each eligible
  // state now emits up to three cards (Goal Check / Expense Benchmark / Safety Buffer); flatten them into entries.
  const onTrackEntries = useMemo<GalleryEntry[]>(
    () => dedupeByCardFace(onTrackFixtures.flatMap((f) => f.cards.map((c) => ({
      key: `${f.id}__${c.id}`,
      stateLabel: f.label,
      card: toSuggestionCard(c),
    })))),
    [onTrackFixtures]
  );

  const entriesByTab: Record<TabId, GalleryEntry[]> = {
    // End-to-End renders rails, not gallery cards, so it contributes no entries.
    end_to_end: [],
    // Swap Confirm renders the sheet directly, likewise no suggestion cards.
    swap_confirm: [],
    // Uncounted Tokens renders its own cases (rails, steps, the table), likewise no gallery cards.
    left_out: [],
    // Wallet Read renders whole page bodies, likewise no gallery cards.
    wallet_read: [],
    hubble: [],
    routes: [],
    // RWA Target renders whole Dashboard bodies, likewise no gallery cards.
    rwa_target: [],
    safety_buffer: safetyBufferEntries,
    rebalance: rebalanceEntries,
    trim: trimEntries,
    staking: stakingEntries,
    stable_yield: stableYieldEntries,
    dca: dedupeByCardFace([...dcaEntries, ...splitEntries]),
    position_optimization: positionOptimizationEntries,
    on_track: onTrackEntries,
  };

  // ---- Tab selection (also closes any open Review modal — the modal belongs to the previous tab). ----
  function selectTab(id: TabId) {
    setActive(id);
    setSelectedSafetyBufferId(null);
    setSelectedRebalanceId(null);
    setSelectedTrimId(null);
    setSelectedStakingId(null);
    setSelectedStableYieldId(null);
    setSelectedScenarioId(null);
    setSelectedSplitKey(null);
    setSelectedPositionOptimizationId(null);
  }

  // Roving-tabindex keyboard navigation across the tab list (arrow keys + Home/End).
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  function onTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    selectTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  }

  const entries = entriesByTab[active];

  return (
    <main className="testing-page">
      <header className="testing-page__header">
        <p className="testing-page__eyebrow">{TESTING_PREVIEW_NOT_LIVE}</p>
        <h1 className="testing-page__title">Suggestion Card Gallery</h1>
        <p className="testing-page__subtext">
          Production-derived suggestion cards for UI review, one tab per category. Fixture-only — not real
          wallet data. No wallet is connected and no transaction is created.
        </p>
      </header>

      <div className="testing-page__filters" role="tablist" aria-label="Suggestion categories" aria-orientation="horizontal">
        {TABS.map((t, i) => {
          const isActive = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => { tabRefs.current[i] = el; }}
              type="button"
              role="tab"
              id={`testing-tab-${t.id}`}
              aria-selected={isActive}
              aria-controls={`testing-panel-${t.id}`}
              tabIndex={isActive ? 0 : -1}
              className={`testing-page__filter${isActive ? " testing-page__filter--active" : ""}`}
              onClick={() => selectTab(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <section
        role="tabpanel"
        id={`testing-panel-${active}`}
        aria-labelledby={`testing-tab-${active}`}
        tabIndex={0}
        className="testing-page__grid testing-page__tabpanel"
      >
        {active === "wallet_read" || active === "hubble" || active === "rwa_target" ? (
          (active === "hubble" ? HUBBLE_GALLERY_CASES : active === "rwa_target" ? RWA_TARGET_GALLERY_CASES : WALLET_READ_GALLERY_CASES).map((c) => (
            <div key={c.key} className="testing-page__cell" style={{ gridColumn: "1 / -1" }}>
              <p className="testing-page__cell-label"><strong>{c.label}</strong></p>
              <p className="testing-page__cell-label">{c.when}</p>
              {c.node}
            </div>
          ))
        ) : active === "left_out" ? (
          LEFT_OUT_GALLERY_CASES.map((c) => (
            <div key={c.key} className="testing-page__cell" style={c.wide ? { gridColumn: "1 / -1" } : undefined}>
              <p className="testing-page__cell-label">{c.label}</p>
              {c.node}
            </div>
          ))
        ) : active === "routes" ? (
          <SwapQuoteGalleryStates />
        ) : active === "swap_confirm" ? (
          // Rendered from props rather than driven by the machine: states like `confirm_timeout`
          // only occur after a real submission, and waiting for one is how they go unreviewed.
          SWAP_CONFIRM_GALLERY_CASES.map((c) => (
            <div key={c.key} className="testing-page__cell">
              <p className="testing-page__cell-label">{c.label}</p>
              {c.node}
            </div>
          ))
        ) : active === "end_to_end" ? (
          // The production rail component, fed by a rail the real pipeline built. Review
          // therefore opens with `rail.swapActionById[card.id]` — the readiness the app
          // derived — not a preset. An empty rail here means the derivation is broken.
          END_TO_END_SCENARIOS.map((sc) => (
            <div key={sc.key} className="testing-page__cell">
              <p className="testing-page__cell-label">{sc.label}</p>
              <p className="testing-page__cell-label">
                Expected: {sc.expectation} — cards {sc.rail.cards.length}, swap actions{" "}
                {Object.keys(sc.rail.swapActionById ?? {}).length}
              </p>
              <RealWalletSuggestionsRail rail={sc.rail} railLabel={sc.label} />
            </div>
          ))
        ) : entries.map((e) => (
          <div key={e.key} className="testing-page__cell">
            <p className="testing-page__cell-label">{e.stateLabel}</p>
            {/* SuggestionCard derives its DOM element id from `card.id`; several states of one category share a
                stable suggestion id, so we override it with the unique gallery key to keep every DOM id unique. */}
            <SuggestionCard card={{ ...e.card, id: e.key }} onReview={e.onReview} />
          </div>
        ))}
      </section>

      {/* Shared PRODUCTION review modals — one per category, fed by production reviewDetails / presentation.
          Only the active tab's cards can open one, and switching tabs closes it (selectTab resets selection). */}
      {selectedSafetyBuffer?.card?.reviewDetails && (
        // The Move card's two steps run on the walkthrough's pretend seam — never a real wallet or route here
        // (every step screen: /swap-walkthrough?bufferMove=…).
        <LendExecutionSeamContext.Provider value={bufferMoveGallerySeam}>
          <SuggestionReviewModal
            details={selectedSafetyBuffer.card.reviewDetails}
            lendAction={selectedSafetyBuffer.lendReview}
            showGuardrails
            onRetryRead={onGalleryRetryRead}
            readRetry={galleryReadRetry}
            onClose={() => openSafetyBuffer(null)}
          />
        </LendExecutionSeamContext.Provider>
      )}

      {selectedRebalance?.card?.reviewDetails && (
        <SuggestionReviewModal
          details={selectedRebalance.card.reviewDetails}
          showGuardrails
          swapAction={selectedRebalance.source.requiresPriorWithdrawal
            /* Kamino-sourced two-step: production gates the quote until the USDC is withdrawn — the gallery must not fake an in-wallet route. */
            ? { status: "not_ready_for_quote", reasons: ["usdc_source_requires_prior_withdrawal"] }
            : GALLERY_MODAL_PRESETS.rebalance.readiness}
          swapQuotePresetAssessments={GALLERY_MODAL_PRESETS.rebalance.presets}
          swapQuoteNowMs={GALLERY_NOW}
          onClose={() => setSelectedRebalanceId(null)}
        />
      )}

      {selectedTrim?.card?.reviewDetails && (
        <SuggestionReviewModal
          details={selectedTrim.card.reviewDetails}
          showGuardrails
          swapAction={GALLERY_MODAL_PRESETS.trim.readiness}
          swapQuotePresetAssessments={GALLERY_MODAL_PRESETS.trim.presets}
          swapQuoteNowMs={GALLERY_NOW}
          onClose={() => setSelectedTrimId(null)}
        />
      )}

      {selectedStaking?.card?.reviewDetails && (
        <SuggestionReviewModal
          details={selectedStaking.card.reviewDetails}
          showGuardrails
          onClose={() => setSelectedStakingId(null)}
        />
      )}

      {selectedStableYieldReview && (
        <SuggestionReviewModal
          stableYieldReview={selectedStableYieldReview}
          showGuardrails
          onClose={() => setSelectedStableYieldId(null)}
        />
      )}

      {selectedScenario?.review && (
        <SuggestionReviewModal
          contributionReview={selectedScenario.review}
          showGuardrails
          {...(selectedScenario.pipeline?.suggestion?.contributionPlan?.planKind === "staged_excess_usdc_dca"
            ? { swapAction: GALLERY_MODAL_PRESETS.dca.readiness, swapQuoteIsDca: true, swapQuotePresetAssessments: GALLERY_MODAL_PRESETS.dca.presets, swapQuoteNowMs: GALLERY_NOW }
            : {})}
          onClose={() => setSelectedScenarioId(null)}
        />
      )}

      {selectedSplitReview && (
        <SuggestionReviewModal
          contributionReview={selectedSplitReview}
          showGuardrails
          onClose={() => setSelectedSplitKey(null)}
        />
      )}

      {dismissToasts.length > 0 && <ToastHost toasts={dismissToasts} onDismiss={(id) => setDismissToasts((t) => t.filter((x) => x.id !== id))} />}
      {selectedPositionOptimization?.card?.reviewDetails && positionLend && (
        <LendReviewModal review={positionLend} onClose={() => setPositionLend(null)} demo />
      )}
      {selectedPositionOptimization?.card?.reviewDetails && !positionLend && (
        <SuggestionReviewModal
          details={selectedPositionOptimization.card.reviewDetails}
          showGuardrails
          // The More menu and Dismiss, as on the real rail (2026-12-07). Sample wallet figures: 3,500 USDC in the
          // wallet, 500 of it above the Safety Buffer, 15,000 USDC withdrawable. Dismiss here only closes.
          positionActions={(p) => yieldPositionMenuItems(p, { walletUsdcRaw: "3500000000", aboveBufferRaw: "500000000", positionRaw: "15000000000", apyPct: null, priceUsd: 1 }, setPositionLend)}
          onDismiss={(_until, duration) => {
            setSelectedPositionOptimizationId(null);
            const label = duration === "forever" ? null : DISMISS_DURATION_OPTIONS.find((o) => o.duration === duration)?.label ?? null;
            setDismissToasts((t) => [...t, { id: Date.now(), message: dismissedToastText(label), variant: "success" }]);
          }}
          onClose={() => setSelectedPositionOptimizationId(null)}
        />
      )}
    </main>
  );
}
