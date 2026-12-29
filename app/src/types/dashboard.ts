/**
 * Types for the slices of the page-state fixture the Dashboard renders.
 * Mirrors templates/page-state-template.json and
 * examples/dashboard/dashboard-connected-wallet-state.json.
 *
 * The UI renders this state. It never computes, ranks, or invents any of it.
 */

export interface NavItem {
  id: string;
  label: string;
  href: string;
  active: boolean;
  disabled: boolean;
}

export interface GlobalNavState {
  variant: string;
  logo: { asset: string; width_px: number; height_px: number; alt: string };
  nav_items: NavItem[];
  right_actions: {
    // `label`/`action` are optional so both the connected and demo fixtures
    // fit (the demo fixture marks these actions not-visible with no label).
    try_demo_mode: { visible: boolean; label?: string; action?: string };
    connect_wallet: { visible: boolean; label?: string; action?: string };
    wallet_pill: { visible: boolean; label?: string; action?: string; value?: string | null };
    ask_smith_ai: {
      visible: boolean;
      label: string;
      action: string;
      accessibility_label: string;
    };
  };
}

export interface WalletState {
  status: string;
  provider: string;
  provider_id: string;
  address: string;
  address_short: string;
  show_wallet_pill: boolean;
  wallet_pill: {
    label: string;
    accessibility_label: string;
  };
  copy: {
    connected_toast: string;
  };
}

export interface SnapshotMetric {
  id: string;
  label: string;
  value: string;
  source: string;
  /** Optional unavailable-state helper (approved metric-card copy). */
  note?: string;
}

export interface SafetyBufferState {
  title: string;
  status: string;
  severity: string;
  display: {
    primary_value: string;
    secondary_value: string;
    caption: string;
  };
  progress: {
    value_percent: number;
    accessibility_label: string;
  };
}

export interface ChartPoint {
  year: number;
  value_usd: number;
  /** Optional x-axis label (falls back to "Year {year}"). */
  label?: string;
}

export interface ProjectedGrowthState {
  title: string;
  status: string;
  display: { show_estimated_label: boolean; caption: string };
  series: Array<{
    id: string;
    label: string;
    type: string;
    points: ChartPoint[];
  }>;
}

export interface AllocationSlice {
  label: string;
  value_percent: number;
}

export interface AllocationState {
  title: string;
  status: string;
  current_allocation: AllocationSlice[];
  recommended_allocation: AllocationSlice[];
  display: { caption: string };
}

export interface DashboardAlertState {
  visible: boolean;
  linked_suggestion_id: string;
  severity: string;
  title: string;
  description: string;
  action: { label: string; target: string };
}

export interface ProtocolDecision {
  destination_protocol_id: string;
  destination_label: string;
  destination_url: string;
  handoff_type: string;
  cta_label: string;
  eligibility_status: string;
}

/**
 * The CARD's vocabulary for `category` — deliberately NOT the engine's
 * `SuggestionCategory`. The two overlap in spelling for some values and differ
 * for others (engine `buffer` → card "safety_buffer", `dca` →
 * "contribution_plan", `stable_yield` → "yield_opportunity"), so comparing a
 * card against an engine value silently never matches and the branch is dead.
 * Typing it makes that a compile error instead of a quiet wrong answer.
 *
 * Note this mapping is LOSSY: engine `trim`, `position_optimization` and
 * `on_track` all become "portfolio_health". To tell those apart, match on
 * `CardType`, which is one-to-one with the engine category.
 *
 * suggestions/toSuggestionCard.ts owns both mappings and must stay total.
 */
export type CardCategory =
  | "safety_buffer"
  | "allocation"
  | "capital_efficiency"
  | "portfolio_health"
  | "staked_assets"
  | "yield_opportunity"
  | "contribution_plan";

/** One asset of a consolidated DCA card: "SOL · 20% · $200". Engine-owned text — the card computes nothing. */
export interface SuggestionAllocationRow {
  symbol: string;
  /** Token icon file ("sol.svg"), resolved through the approved icon registry. */
  icon: string;
  /** The asset's share of the contribution: "20%" (kept for the review; the card itself shows no %). */
  shareText: string;
  /** The asset's amount: "$200". */
  amountText: string;
  /** This period's contribution for the asset is already done. */
  done?: boolean;
  /** Once the period is partly done: "Remaining" or "Completed", shown after the amount. */
  statusText?: string;
}

/** Progress of a partially completed DCA: what is invested, what remains, and how far along. Engine-owned text. */
export interface SuggestionCardProgress {
  /** Whole percent done, 0–100. */
  percent: number;
  /** "$430 invested" */
  completedText: string;
  /** "$570 remaining" */
  remainingText: string;
}

export interface SuggestionCardState {
  id: string;
  title: string;
  /** Stable engine type id. Open-ended: the engine may supply a cardTypeOverride
   *  (the On Track multi-card family, buffer_position_review), so this is not a
   *  closed union. It is still one-to-one per family where CardCategory is lossy. */
  type: string;
  category: CardCategory;
  badge: string;
  is_top_pick: boolean;
  status: string;
  actionability: string;
  severity: string;
  description: string;
  impact_text: string;
  disabled_reason_text?: string;
  /** The reason is the greyed button's tooltip, not a line on the card. */
  disabled_reason_on_hover?: boolean;
  /**
   * Step 15H — optional visible tag for plan-backed contribution suggestions
   * ("Safety First" / "Allocation" / "DCA"). Engine-owned deterministic copy from
   * contributionPlanPresentation; the card renders it as a neutral badge. Absent for
   * every existing suggestion family.
   */
  tag?: string;
  /**
   * The consolidated DCA card (2026-12-07): every eligible asset with its share and amount, listed under the
   * description. Absent for every other suggestion family.
   */
  allocationRows?: SuggestionAllocationRow[];
  /** A partially completed DCA (2026-12-07): invested, remaining and a progress indicator, above the asset rows. */
  progress?: SuggestionCardProgress;
  /**
   * The completed DCA's compact card: when the next contribution is due (ms). The card shows the countdown to it
   * ("Next DCA in 25 days") and keeps it current by itself — the time left is never stored as text.
   */
  nextDcaAtMs?: number;
  /** Step 15H — accessible CTA name for plan-backed cards (e.g. "Review plan: …"). */
  accessibleCtaLabel?: string;
  /**
   * Engine-owned signature of the CONDITION behind an informational card, so the
   * user can acknowledge it ("reviewed, I'm fine with it") without silencing it
   * forever: the signature changes when the situation materially changes, and the
   * card returns on its own. Present only on dismissible informational cards —
   * an actionable suggestion has a real action and is never dismissible.
   * See state/dismissedSuggestions.ts.
   */
  dismissalSignature?: string;
  cta: {
    label: string;
    action: string | null;
    protocol_id?: string;
    handoff_type?: string;
    executes_transaction: boolean;
    requires_wallet_signature: boolean;
    completion_on_click: boolean;
  };
  protocol_decision?: ProtocolDecision;
  apy?: { status: string; display: string };
  /** Stable Yield: estimated annual income chip (e.g. "+$170/year (5.20% APY)"). */
  apyIncomeChip?: string;
  /** On Track Safety Buffer card: success status chip (e.g. "Protected"), rendered with a shield-check icon. */
  statusChip?: string;
  /**
   * Optional protocol-display fields shared by Demo Mode (now) and real wallet
   * mode (later). Real wallet mode must NOT populate them until production
   * selection gates pass; the UI renders them only when present. Copy uses
   * "Suggested protocol to review", never "best"/"recommended protocol".
   */
  demoLabel?: string;
  suggestedProtocolLabel?: string;
  protocolName?: string;
  /** Show this protocol's logo as the card's icon (EngineSuggestion.iconProtocolId). Display only. */
  iconProtocolId?: string;
  /** The token's own logo (EngineSuggestion.iconUrl), when there is no protocol logo. Display only. */
  iconUrl?: string;
  lstSymbol?: string;
  protocolStatusLabel?: string;
  protocolSelectionDisplay?: {
    label: string;
    protocolName: string;
    assetSymbol: string;
    mode: "demo_preview" | "production";
  };
}

export interface RightRailState {
  title: string;
  description: string;
  state: { status: string };
  summary: { suggestions_count: number; top_pick_id: string };
  cards: SuggestionCardState[];
}

export interface PageHeaderState {
  title: string;
  description?: string;
}

export interface AccessibilityState {
  page_title: string;
  global_nav_label: string;
  wallet_pill_label: string;
  right_rail_label: string;
  safety_buffer_progress_label: string;
  ask_smith_ai_label: string;
}

export interface SmithAiState {
  available: boolean;
  entry_label: string;
  suggested_prompts: string[];
  approved_sample_response: string;
}

/**
 * Content injected into the (mode-agnostic) Ask Smith AI panel. Both connected
 * and demo modes build this from their own approved fixtures; the panel renders
 * it and generates nothing. `responses` maps a prompt to its approved answer;
 * anything not in the map falls back to `fallback`.
 */
export interface SmithAiContent {
  panelLabel: string;
  entryLabel: string;
  opener: string;
  prompts: string[];
  responses: Record<string, string>;
  fallback: string;
}

export interface StateTransitions {
  open_protocol_handoff: { copy: { toast: string } };
  disconnect_wallet: { copy: { toast: string; helper: string } };
}

export interface DashboardPageState {
  global_nav: GlobalNavState;
  wallet: WalletState;
  page_header: PageHeaderState;
  financial_snapshot: { title: string; metrics: SnapshotMetric[] };
  safety_buffer: SafetyBufferState;
  projected_growth: ProjectedGrowthState;
  allocation: AllocationState;
  dashboard_alert: DashboardAlertState;
  right_rail: RightRailState;
  smith_ai: SmithAiState;
  transitions: StateTransitions;
  accessibility: AccessibilityState;
}

/* ---------- Demo Mode (examples/demo-mode/*, rules/demo-mode-rules.md) ---------- */

/** Wallet in Demo Mode: always disconnected, never a pill (no address). */
export interface DemoWalletState {
  status: "disconnected";
  show_wallet_pill: false;
}

/** Announcement banner shown above Global Nav while demo data is active. */
export interface DemoBannerState {
  visible: boolean;
  title: string;
  description: string;
  primary_action: { label: string; action: "exit_demo" };
  secondary_action: { label: string; action: "open_connect_wallet_modal" };
  dismissible: false;
  accessibility_label: string;
}

/**
 * Demo Smith AI panel context. Unlike the connected SmithAiState there is no
 * single approved_sample_response — demo responses come from the demo
 * suggestion output and demo-smith-ai-responses.md via state/demoSmithAi.ts.
 */
export interface DemoSmithAiState {
  available: boolean;
  entry_label: string;
  context_mode: "demo";
  suggested_prompts: string[];
  required_demo_phrasing: string[];
  must_not_say: string[];
}

export interface DemoStateTransitions {
  exit_demo: { copy: { toast: string } };
  connect_wallet: { copy: { helper: string } };
}

/**
 * Demo Dashboard page state.
 *
 * Screen chrome (nav, banner, header, snapshot, charts, rail cards, Smith AI,
 * accessibility) comes from examples/demo-mode/dashboard-demo-state.json.
 * `dashboard_alert` and each card's `protocol_decision` are rendered from the
 * demo suggestion output (examples/demo-mode/demo-suggestions.json) — the
 * canonical demo suggestion source — not invented by the page.
 */
export interface DemoDashboardPageState {
  mode: "demo";
  is_sample_data: true;
  demo_banner: DemoBannerState;
  global_nav: GlobalNavState;
  wallet: DemoWalletState;
  page_header: PageHeaderState;
  financial_snapshot: { title: string; metrics: SnapshotMetric[] };
  safety_buffer: SafetyBufferState;
  projected_growth: ProjectedGrowthState;
  allocation: AllocationState;
  /** From demo-suggestions.json (demo Top Pick / suggestion output). */
  dashboard_alert: DashboardAlertState;
  right_rail: RightRailState;
  smith_ai: DemoSmithAiState;
  transitions: DemoStateTransitions;
  accessibility: AccessibilityState;
}
